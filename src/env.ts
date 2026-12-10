export interface Env {
  ASSETS: Fetcher;
  AI?: Ai;
  CACHE?: KVNamespace;
  ODPT_CONSUMER_KEY?: string;
  ODPT_CHALLENGE_KEY?: string;
  ODPT_BASE_URL: string;
  /** Keyless mirror for open-licence data such as Toei; defaults to https://api-public.odpt.org/api/v4/. */
  ODPT_PUBLIC_BASE_URL?: string;
  ODPT_CHALLENGE_BASE_URL: string;
  GTFS_API_BASE_URL: string;
  CONTACT_EMAIL: string;
  DATA_MODE: "live" | "fixtures";
}

/**
 * True when the Worker must serve the recorded fixtures instead of calling ODPT: no key, fixtures
 * mode, or a bundled network that was itself built from the fixtures (live status would not fit it).
 */
export function usesFixtures(env: Env, dataSource?: string): boolean {
  return env.DATA_MODE === "fixtures" || !env.ODPT_CONSUMER_KEY || dataSource === "fixtures";
}
