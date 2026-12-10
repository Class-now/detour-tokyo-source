import { afterEach, describe, expect, it, vi } from "vitest";
import { kvCache, MemoryCache } from "../src/cache";
import { OdptClient, OdptError } from "../src/odpt";
import type { Env } from "../src/env";
import { loadTrainStatus } from "../src/data";
import { fixtureRaw } from "../src/fixtures";

const KEY = "FAKE_TEST_KEY";
const CHALLENGE_KEY = "FAKE_CHALLENGE_KEY";

function env(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response("") } as unknown as Fetcher,
    ODPT_BASE_URL: "https://api.odpt.org/api/v4/",
    ODPT_PUBLIC_BASE_URL: "https://api-public.odpt.org/api/v4/",
    ODPT_CHALLENGE_BASE_URL: "https://api-challenge.odpt.org/api/v4/",
    GTFS_API_BASE_URL: "https://api.gtfs-data.jp/v2/",
    CONTACT_EMAIL: "contact@example.com",
    DATA_MODE: "live",
    ODPT_CONSUMER_KEY: KEY,
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

afterEach(() => vi.restoreAllMocks());

describe("OdptClient", () => {
  it("adds the key to the request and parses the array", async () => {
    const fetch = vi.fn(async (_url: string) => jsonResponse(fixtureRaw.trainInformation));
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch });
    const body = await client.query("odpt:TrainInformation", { "odpt:operator": "odpt.Operator:TokyoMetro" });
    expect(body).toHaveLength(8);
    const url = new URL(fetch.mock.calls[0]![0]);
    expect(url.origin + url.pathname).toBe("https://api.odpt.org/api/v4/odpt:TrainInformation");
    expect(url.searchParams.get("acl:consumerKey")).toBe(KEY);
    expect(url.searchParams.get("odpt:operator")).toBe("odpt.Operator:TokyoMetro");
  });

  it("uses the keyless public host for Toei and the challenge key for challenge operators", async () => {
    const urls: string[] = [];
    const fetch = async (url: string) => {
      urls.push(url);
      return jsonResponse([]);
    };
    const client = new OdptClient(env({ ODPT_CHALLENGE_KEY: CHALLENGE_KEY }), { fetch: fetch as unknown as typeof globalThis.fetch });
    await client.trainInformation(["odpt.Operator:Toei", "odpt.Operator:Tokyu"]);
    const toei = urls.find((u) => u.includes("Toei"))!;
    expect(toei.startsWith("https://api-public.odpt.org/api/v4/odpt:TrainInformation?")).toBe(true);
    expect(toei).not.toContain("consumerKey");
    const tokyu = new URL(urls.find((u) => u.includes("Tokyu"))!);
    expect(tokyu.host).toBe("api-challenge.odpt.org");
    expect(tokyu.searchParams.get("acl:consumerKey")).toBe(CHALLENGE_KEY);
  });

  it("caches responses under a key without the consumer key", async () => {
    const cache = new MemoryCache();
    const put = vi.spyOn(cache, "put");
    const fetch = vi.fn(async () => jsonResponse([{ a: 1 }]));
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch, cache });
    await client.query("odpt:Railway", { "odpt:operator": "x" }, { ttlSeconds: 60 });
    await client.query("odpt:Railway", { "odpt:operator": "x" }, { ttlSeconds: 60 });
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(put.mock.calls[0]![0]).not.toContain(KEY);
    expect(put.mock.calls[0]![2]).toBe(60);
  });

  it("expires cached entries after the TTL", async () => {
    let now = 0;
    const cache = new MemoryCache(() => now);
    const fetch = vi.fn(async () => jsonResponse([]));
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch, cache });
    await client.query("odpt:TrainInformation", {}, { ttlSeconds: 60 });
    now = 59_000;
    await client.query("odpt:TrainInformation", {}, { ttlSeconds: 60 });
    expect(fetch).toHaveBeenCalledTimes(1);
    now = 61_000;
    await client.query("odpt:TrainInformation", {}, { ttlSeconds: 60 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("retries once on a 5xx, then succeeds", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(jsonResponse({}, 503)).mockResolvedValueOnce(jsonResponse([1]));
    const client = new OdptClient(env(), { fetch, retryDelayMs: 0 });
    expect(await client.query("odpt:Station")).toEqual([1]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("does not retry a 403 and never leaks the key in errors or logs", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetch = vi.fn(async () => jsonResponse(`403 Require acl:consumerKey.`, 403));
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch, retryDelayMs: 0 });
    const err = await client.query("odpt:Station").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OdptError);
    expect((err as OdptError).status).toBe(403);
    expect(fetch).toHaveBeenCalledTimes(1);
    const text = `${(err as Error).message} ${(err as Error).stack} ${JSON.stringify(err)}`;
    expect(text).not.toContain(KEY);
    expect(text).not.toContain("api.odpt.org");
    for (const call of [...warn.mock.calls, ...error.mock.calls]) expect(JSON.stringify(call)).not.toContain(KEY);
  });

  it("hides the URL when the network fails with a message that contains it", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn(async (url: string) => {
      throw new TypeError(`fetch failed for ${url}`);
    });
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch, retryDelayMs: 0 });
    const err = (await client.query("odpt:Station").catch((e: unknown) => e)) as OdptError;
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(err.message).toBe("ODPT odpt:Station request to standard host failed: network error");
    expect(err.message + err.stack).not.toContain(KEY);
    for (const call of warn.mock.calls) expect(JSON.stringify(call)).not.toContain(KEY);
  });

  it("times out a hanging request and retries once", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_, reject) => init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
    );
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch, timeoutMs: 10, retryDelayMs: 0 });
    const err = (await client.query("odpt:Station").catch((e: unknown) => e)) as OdptError;
    expect(err.message).toContain("timeout after 10 ms");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("refuses keyed hosts without a key and reports skipped operators", async () => {
    const fetch = vi.fn(async () => jsonResponse((fixtureRaw.trainInformation as { "odpt:operator": string }[]).filter((t) => t["odpt:operator"] === "odpt.Operator:Toei")));
    const client = new OdptClient(env({ ODPT_CONSUMER_KEY: undefined }), { fetch: fetch as unknown as typeof globalThis.fetch, now: () => Date.parse("2026-11-10T08:16:00+09:00") });
    await expect(client.query("odpt:Station")).rejects.toThrow("no access token configured");
    const result = await client.trainInformation(["odpt.Operator:Toei", "odpt.Operator:TokyoMetro", "odpt.Operator:Tokyu"]);
    expect(result.items.map((t) => t.railway)).toEqual(["odpt.Railway:Toei.Mita", "odpt.Railway:Toei.Shinjuku", "odpt.Railway:Toei.Oedo"]);
    expect(result.skipped.map((s) => s.operator)).toEqual(["odpt.Operator:TokyoMetro", "odpt.Operator:Tokyu"]);
  });

  it("drops train information past dct:valid", async () => {
    const fetch = async () => jsonResponse(fixtureRaw.trainInformation);
    const client = new OdptClient(env(), { fetch: fetch as unknown as typeof globalThis.fetch, now: () => Date.parse("2026-11-10T08:30:00+09:00") });
    const result = await client.trainInformation(["odpt.Operator:TokyoMetro"]);
    expect(result.items).toEqual([]);
  });
});

describe("kvCache", () => {
  it("keeps the fetched value when the KV write fails", async () => {
    const kv = { get: async () => null, put: async () => Promise.reject(new Error("429 Too Many Requests")) } as unknown as KVNamespace;
    await expect(kvCache(kv).put("k", "v", 60)).resolves.toBeUndefined();
  });
});

describe("loadTrainStatus", () => {
  it("serves labelled fixtures without a key", async () => {
    const result = await loadTrainStatus(env({ ODPT_CONSUMER_KEY: undefined }));
    expect(result).toMatchObject({ source: "sample", label: "sample data" });
    expect(result.items.find((t) => t.state === "suspended")?.railway).toBe("odpt.Railway:TokyoMetro.Marunouchi");
  });

  it("uses the live client with a key", async () => {
    const fetch = vi.fn(async () => jsonResponse([]));
    const result = await loadTrainStatus(env(), { fetch: fetch as unknown as typeof globalThis.fetch }, "odpt");
    expect(result.source).toBe("odpt");
    expect(fetch).toHaveBeenCalled();
  });

  it("stays on the sample status when the bundled network is the sample one", async () => {
    const fetch = vi.fn(async () => jsonResponse([]));
    const result = await loadTrainStatus(env(), { fetch: fetch as unknown as typeof globalThis.fetch }, "fixtures");
    expect(result).toMatchObject({ source: "sample", label: "sample data" });
    expect(fetch).not.toHaveBeenCalled();
  });
});
