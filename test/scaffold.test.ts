import { describe, expect, it } from "vitest";
import worker from "../src/index";
import type { Env } from "../src/env";
import { usesFixtures } from "../src/env";
import trainInformation from "../fixtures/odpt/train-information.json";
import railways from "../fixtures/odpt/railway.json";
import stations from "../fixtures/odpt/station.json";
import facilities from "../fixtures/odpt/station-facility.json";

function env(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: { fetch: async () => new Response("asset") } as unknown as Fetcher,
    ODPT_BASE_URL: "https://api.odpt.org/api/v4/",
    ODPT_CHALLENGE_BASE_URL: "https://api-challenge.odpt.org/api/v4/",
    GTFS_API_BASE_URL: "https://api.gtfs-data.jp/v2/",
    CONTACT_EMAIL: "contact@example.com",
    DATA_MODE: "fixtures",
    ...overrides,
  };
}

describe("worker scaffold", () => {
  it("reports sample data without a key", async () => {
    const res = await worker.fetch(new Request("https://x/api/health"), env({ DATA_MODE: "live" }));
    expect(await res.json()).toEqual({ ok: true, source: "sample" });
  });

  it("uses live data only with a key in live mode", () => {
    expect(usesFixtures(env({ DATA_MODE: "live", ODPT_CONSUMER_KEY: "k" }))).toBe(false);
    expect(usesFixtures(env({ DATA_MODE: "fixtures", ODPT_CONSUMER_KEY: "k" }))).toBe(true);
  });

  it("serves the fixture status labelled as sample data", async () => {
    const res = await worker.fetch(new Request("https://x/api/status"), env());
    const body = (await res.json()) as { label: string; items: unknown[] };
    expect(body.label).toBe("sample data");
    expect(body.items.length).toBe(trainInformation.length);
  });

  it("returns 404 for unknown api routes and assets otherwise", async () => {
    expect((await worker.fetch(new Request("https://x/api/nope"), env())).status).toBe(404);
    expect(await (await worker.fetch(new Request("https://x/"), env())).text()).toBe("asset");
  });
});

describe("fixtures", () => {
  it("contain one suspension on a Metro line and one delay on a Toei line", () => {
    const byRailway = new Map(trainInformation.map((t) => [t["odpt:railway"], t]));
    const marunouchi = byRailway.get("odpt.Railway:TokyoMetro.Marunouchi");
    expect(marunouchi?.["odpt:trainInformationStatus"]?.en).toBe("Operation suspended");
    expect(marunouchi?.["odpt:resumeEstimate"]).toBe("2026-11-10T09:30:00+09:00");
    // Toei publishes Japanese text only, without a status field.
    const mita = byRailway.get("odpt.Railway:Toei.Mita");
    expect(mita?.["odpt:trainInformationText"].ja).toContain("遅れ");
    expect(mita?.["odpt:trainInformationText"]).not.toHaveProperty("en");
    expect(trainInformation.filter((t) => t["odpt:trainInformationStatus"]).length).toBe(1);
  });

  it("cover about 60 central Tokyo stations, all referenced by a railway", () => {
    const unique = new Set(stations.map((s) => s["odpt:stationTitle"].ja));
    expect(unique.size).toBeGreaterThanOrEqual(55);
    const ids = new Set(stations.map((s) => s["owl:sameAs"]));
    for (const r of railways) for (const o of r["odpt:stationOrder"]) expect(ids.has(o["odpt:station"])).toBe(true);
  });

  it("link platform transfers to barrier-free facility ids that exist", () => {
    for (const f of facilities) {
      const ids = new Set(f["odpt:barrierfreeFacility"].map((b) => b["owl:sameAs"]));
      for (const p of f["odpt:platformInformation"]) for (const id of p["odpt:barrierfreeFacility"]) expect(ids.has(id)).toBe(true);
    }
  });
});
