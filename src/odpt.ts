// ODPT API v4 client for the Worker. The consumer key only ever goes into the outgoing request:
// cache keys, errors and log lines are built from the type, host and status, never from the URL.

import type { Env } from "./env";
import type { CacheStore } from "./cache";
import { parseTrainInformation, type TrainStatus } from "./odpt-parse";

export type OdptHost = "public" | "standard" | "challenge";

export const DEFAULT_PUBLIC_BASE_URL = "https://api-public.odpt.org/api/v4/";

/**
 * Where each operator's train information lives (docs/odpt-api-notes.md §3). Only operators with a line in the
 * route network: Tama Monorail lies outside the area (scripts/build-data.mjs AREA), and Odakyu and Yurikamome
 * return no train information on either host (checked 2026-12-10).
 */
export const OPERATOR_HOSTS: Record<string, OdptHost> = {
  "odpt.Operator:Toei": "public",
  "odpt.Operator:TokyoMetro": "standard",
  "odpt.Operator:TWR": "standard",
  "odpt.Operator:MIR": "standard",
  "odpt.Operator:jre-is": "challenge",
  "odpt.Operator:Tokyu": "challenge",
  "odpt.Operator:Keio": "challenge",
  "odpt.Operator:Seibu": "challenge",
  "odpt.Operator:Tobu": "challenge",
  "odpt.Operator:Keikyu": "challenge",
};

/** Cache lifetimes in seconds: train information 60 s, static data 24 h. */
export const TTL = { dynamic: 60, static: 24 * 60 * 60 } as const;

export class OdptError extends Error {
  readonly type: string;
  readonly host: OdptHost;
  readonly status?: number;

  constructor(type: string, host: OdptHost, reason: string, status?: number) {
    super(`ODPT ${type} request to ${host} host failed: ${reason}`);
    this.name = "OdptError";
    this.type = type;
    this.host = host;
    this.status = status;
  }
}

export interface OdptClientOptions {
  fetch?: typeof fetch;
  cache?: CacheStore;
  timeoutMs?: number;
  retryDelayMs?: number;
  now?: () => number;
}

export interface QueryOptions {
  host?: OdptHost;
  ttlSeconds?: number;
}

export interface TrainInformationResult {
  items: TrainStatus[];
  /** Operators that could not be fetched (no key for their host, or a failed request). */
  skipped: { operator: string; reason: string }[];
}

export class OdptClient {
  private readonly env: Env;
  private readonly fetchImpl: typeof fetch;
  private readonly cache?: CacheStore;
  private readonly timeoutMs: number;
  private readonly retryDelayMs: number;
  private readonly now: () => number;

  constructor(env: Env, options: OdptClientOptions = {}) {
    this.env = env;
    this.fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
    this.cache = options.cache;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.retryDelayMs = options.retryDelayMs ?? 300;
    this.now = options.now ?? Date.now;
  }

  /** Whether requests to this host can be made (the public host needs no key). */
  canUse(host: OdptHost): boolean {
    return host === "public" || !!this.keyFor(host);
  }

  private keyFor(host: OdptHost): string | undefined {
    if (host === "standard") return this.env.ODPT_CONSUMER_KEY || undefined;
    if (host === "challenge") return this.env.ODPT_CHALLENGE_KEY || undefined;
    return undefined;
  }

  private baseFor(host: OdptHost): string {
    if (host === "public") return this.env.ODPT_PUBLIC_BASE_URL || DEFAULT_PUBLIC_BASE_URL;
    if (host === "challenge") return this.env.ODPT_CHALLENGE_BASE_URL;
    return this.env.ODPT_BASE_URL;
  }

  /** Search API: GET {base}{type}?params. Returns the JSON array (cached by type, host and params). */
  async query(type: string, params: Record<string, string> = {}, options: QueryOptions = {}): Promise<unknown[]> {
    const host = options.host ?? "standard";
    const ttl = options.ttlSeconds ?? TTL.static;
    const sorted = Object.entries(params).sort(([a], [b]) => a.localeCompare(b));
    const cacheKey = `odpt:v1:${host}:${type}?${sorted.map(([k, v]) => `${k}=${v}`).join("&")}`;

    const cached = await this.cache?.get(cacheKey);
    if (cached) return JSON.parse(cached) as unknown[];

    const key = this.keyFor(host);
    if (host !== "public" && !key) throw new OdptError(type, host, "no access token configured");
    const url = new URL(`./${type}`, this.baseFor(host));
    for (const [k, v] of sorted) url.searchParams.set(k, v);
    if (key) url.searchParams.set("acl:consumerKey", key);

    const body = await this.fetchWithRetry(url, type, host);
    await this.cache?.put(cacheKey, JSON.stringify(body), ttl);
    return body;
  }

  private async fetchWithRetry(url: URL, type: string, host: OdptHost): Promise<unknown[]> {
    let last: OdptError | undefined;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, this.retryDelayMs));
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await this.fetchImpl(url.toString(), { signal: controller.signal, headers: { accept: "application/json" } });
        if (res.ok) {
          const body: unknown = await res.json();
          if (!Array.isArray(body)) throw new OdptError(type, host, "response is not a JSON array", res.status);
          return body;
        }
        last = new OdptError(type, host, `HTTP ${res.status}`, res.status);
        // Client errors (bad key, unknown type) will not change on retry; 429 and 5xx may.
        if (res.status < 500 && res.status !== 429) throw last;
      } catch (err) {
        if (err instanceof OdptError && (err.status === undefined || (err.status < 500 && err.status !== 429))) throw err;
        if (!(err instanceof OdptError)) {
          // Never pass the original message on: some runtimes include the request URL in it.
          last = new OdptError(type, host, controller.signal.aborted ? `timeout after ${this.timeoutMs} ms` : "network error");
        }
      } finally {
        clearTimeout(timer);
      }
    }
    console.warn(`odpt: ${type} on ${host} host failed after retry (${last?.status ?? "no status"})`);
    throw last!;
  }

  /**
   * Train information for the given operators, fetched in parallel. Operators whose host has no
   * key, or whose request fails, are reported in `skipped`. Records past dct:valid are dropped, as
   * the ODPT developer guideline requires.
   */
  async trainInformation(operators: string[] = Object.keys(OPERATOR_HOSTS)): Promise<TrainInformationResult> {
    const skipped: TrainInformationResult["skipped"] = [];
    const results = await Promise.all(
      operators.map(async (operator) => {
        const host = OPERATOR_HOSTS[operator] ?? "standard";
        if (!this.canUse(host)) {
          skipped.push({ operator, reason: `no access token for the ${host} host` });
          return [];
        }
        try {
          const raw = await this.query("odpt:TrainInformation", { "odpt:operator": operator }, { host, ttlSeconds: TTL.dynamic });
          return parseTrainInformation(raw);
        } catch (err) {
          skipped.push({ operator, reason: err instanceof OdptError ? err.message : "unexpected error" });
          return [];
        }
      }),
    );
    const now = this.now();
    const items = results.flat().filter((t) => !t.validUntil || Date.parse(t.validUntil) >= now);
    return { items, skipped };
  }
}
