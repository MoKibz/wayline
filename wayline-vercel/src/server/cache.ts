interface CacheEntry<T> {
  value: T;
  fetchedAt: string;
  expiresAt: number;
}

export interface CachedResult<T> {
  data: T;
  fetchedAt: string;
  isCached: boolean;
}

export class TieredCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<CachedResult<unknown>>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 350) {
    this.maxEntries = maxEntries;
  }

  get<T>(key: string): CachedResult<T> | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return {
      data: entry.value as T,
      fetchedAt: entry.fetchedAt,
      isCached: true,
    };
  }

  set<T>(key: string, value: T, ttlSeconds: number): CachedResult<T> {
    const fetchedAt = new Date().toISOString();
    if (ttlSeconds > 0) {
      if (this.store.size >= this.maxEntries) {
        const oldestKey = this.store.keys().next().value;
        if (oldestKey !== undefined) {
          this.store.delete(oldestKey);
        }
      }
      this.store.set(key, {
        value,
        fetchedAt,
        expiresAt: Date.now() + ttlSeconds * 1000,
      });
    }
    return { data: value, fetchedAt, isCached: false };
  }

  /**
   * Returns a cached entry if fresh, coalesces concurrent identical requests,
   * or executes `loader` and caches its result for `ttlSeconds`.
   */
  async getOrLoad<T>(
    key: string,
    ttlSeconds: number,
    loader: () => Promise<T>
  ): Promise<CachedResult<T>> {
    const cached = this.get<T>(key);
    if (cached) return cached;

    const pending = this.inflight.get(key);
    if (pending) {
      return (await pending) as CachedResult<T>;
    }

    const task = (async (): Promise<CachedResult<T>> => {
      const fresh = await loader();
      return this.set(key, fresh, ttlSeconds);
    })();

    this.inflight.set(key, task as Promise<CachedResult<unknown>>);
    try {
      return await task;
    } finally {
      this.inflight.delete(key);
    }
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}

export const serverCache = new TieredCache(400);

export const CACHE_TTL = {
  ARRIVALS_SECONDS: 15,
  JOURNEY_SECONDS: 25,
  DISRUPTIONS_SECONDS: 25,
  LINE_STATUS_SECONDS: 45,
  PLACE_SEARCH_SECONDS: 180,
  STOP_METADATA_SECONDS: 900,
  ROUTE_SEQUENCE_SECONDS: 900,
} as const;
