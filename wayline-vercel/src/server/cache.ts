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

function getUpstashConfig(env = process.env): { url: string; token: string } | null {
  if (env.VITEST === 'true' || env.NODE_ENV === 'test') return null;
  const url = env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url, token };
}

async function readUpstashJson<T>(
  key: string
): Promise<{ value: T; fetchedAt: string } | null> {
  const cfg = getUpstashConfig();
  if (!cfg) return null;
  try {
    const res = await fetch(`${cfg.url}/get/${encodeURIComponent(`wl:${key}`)}`, {
      headers: { Authorization: `Bearer ${cfg.token}` },
      signal: AbortSignal.timeout(650),
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { result?: string | null };
    if (!body.result) return null;
    const parsed = JSON.parse(body.result) as { value?: T; fetchedAt?: string };
    if (parsed && 'value' in parsed && parsed.fetchedAt) {
      return { value: parsed.value as T, fetchedAt: parsed.fetchedAt };
    }
    return null;
  } catch {
    return null;
  }
}

import { after } from 'next/server';

const MAX_UPSTASH_PAYLOAD_BYTES = 256 * 1024;

function scheduleBackground(task: () => Promise<void>): void {
  try {
    after(task);
  } catch {
    // Outside a Next.js request scope (e.g. unit tests / scripts)
    void task();
  }
}

function writeUpstashJson<T>(key: string, value: T, fetchedAt: string, ttlSeconds: number): void {
  const cfg = getUpstashConfig();
  if (!cfg || ttlSeconds <= 0) return;
  const payload = JSON.stringify({ value, fetchedAt });
  // Skip oversized responses (e.g. multi-MB bus disruption feeds) that exceed Upstash limits
  if (payload.length > MAX_UPSTASH_PAYLOAD_BYTES) return;

  scheduleBackground(async () => {
    try {
      await fetch(
        `${cfg.url}/set/${encodeURIComponent(`wl:${key}`)}?EX=${Math.max(1, Math.round(ttlSeconds))}`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.token}`,
            'Content-Type': 'text/plain; charset=utf-8',
          },
          body: payload,
          signal: AbortSignal.timeout(800),
        }
      );
    } catch {
      // Non-fatal: L1 memory + Edge CDN still serve requests
    }
  });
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

  set<T>(key: string, value: T, ttlSeconds: number, fetchedAtOverride?: string): CachedResult<T> {
    const fetchedAt = fetchedAtOverride || new Date().toISOString();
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
    return { data: value, fetchedAt, isCached: Boolean(fetchedAtOverride) };
  }

  /**
   * L1 process memory -> optional L2 Upstash Redis REST -> inflight deduplication -> upstream loader.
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
      if (ttlSeconds > 0) {
        const remote = await readUpstashJson<T>(key);
        if (remote) {
          return this.set(key, remote.value, Math.min(ttlSeconds, 20), remote.fetchedAt);
        }
      }
      const fresh = await loader();
      const stored = this.set(key, fresh, ttlSeconds);
      writeUpstashJson(key, fresh, stored.fetchedAt, ttlSeconds);
      return stored;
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
