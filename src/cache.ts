// Response cache: Workers KV in production, an in-memory map offline (wrangler.offline.jsonc has no KV).

export interface CacheStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, ttlSeconds: number): Promise<void>;
}

/** KV rejects TTLs under 60 s. */
const KV_MIN_TTL = 60;

export function kvCache(kv: KVNamespace): CacheStore {
  return {
    get: (key) => kv.get(key),
    // A failed write (KV rate limit or daily quota) must not lose the value that was just fetched.
    put: async (key, value, ttlSeconds) => {
      try {
        await kv.put(key, value, { expirationTtl: Math.max(KV_MIN_TTL, ttlSeconds) });
      } catch {
        // served uncached this time
      }
    },
  };
}

export class MemoryCache implements CacheStore {
  private readonly items = new Map<string, { value: string; expires: number }>();
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  async get(key: string): Promise<string | null> {
    const hit = this.items.get(key);
    if (!hit) return null;
    if (hit.expires <= this.now()) {
      this.items.delete(key);
      return null;
    }
    return hit.value;
  }

  async put(key: string, value: string, ttlSeconds: number): Promise<void> {
    this.items.set(key, { value, expires: this.now() + ttlSeconds * 1000 });
  }
}

/** Shared per isolate, so the offline server keeps its cache between requests. */
const isolateCache = new MemoryCache();

export function cacheFor(env: { CACHE?: KVNamespace }): CacheStore {
  return env.CACHE ? kvCache(env.CACHE) : isolateCache;
}
