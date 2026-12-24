interface RateBucket {
  timestamps: number[];
}

const buckets = new Map<string, RateBucket>();
const WINDOW_MS = 60_000;

function getClientKey(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const firstIp = forwarded.split(',')[0]?.trim();
    if (firstIp) return firstIp;
  }
  const realIp = request.headers.get('x-real-ip');
  return realIp?.trim() || 'anonymous-local';
}

export interface RateLimitCheck {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  request: Request,
  env = process.env,
  limitOverride?: number
): RateLimitCheck {
  const configured = Number(env.WAYLINE_RATE_LIMIT_PER_MIN);
  const defaultLimit = Number.isFinite(configured) && configured > 0 ? configured : 120;
  const maxPerMinute =
    typeof limitOverride === 'number' && limitOverride > 0
      ? Math.min(limitOverride, defaultLimit)
      : defaultLimit;

  const now = Date.now();
  const key = `${getClientKey(request)}:${maxPerMinute}`;
  let bucket = buckets.get(key);

  if (!bucket) {
    bucket = { timestamps: [] };
    buckets.set(key, bucket);
  }

  bucket.timestamps = bucket.timestamps.filter((t) => now - t < WINDOW_MS);

  if (bucket.timestamps.length >= maxPerMinute) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000));
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  bucket.timestamps.push(now);

  if (buckets.size > 1500) {
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((t) => now - t >= WINDOW_MS)) {
        buckets.delete(k);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, maxPerMinute - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}

/**
 * Distributed fixed-window rate limiter backed by Upstash Redis REST when configured,
 * transparently falling back to local per-instance token bucket when unset or unreachable.
 */
export async function checkRateLimitDistributed(
  request: Request,
  env = process.env,
  limitOverride?: number
): Promise<RateLimitCheck> {
  const url = env.UPSTASH_REDIS_REST_URL?.trim().replace(/\/+$/, '');
  const token = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token || env.VITEST === 'true' || env.NODE_ENV === 'test') {
    return checkRateLimit(request, env, limitOverride);
  }

  const configured = Number(env.WAYLINE_RATE_LIMIT_PER_MIN);
  const defaultLimit = Number.isFinite(configured) && configured > 0 ? configured : 120;
  const maxPerMinute =
    typeof limitOverride === 'number' && limitOverride > 0
      ? Math.min(limitOverride, defaultLimit)
      : defaultLimit;
  const minuteBucket = Math.floor(Date.now() / WINDOW_MS);
  const redisKey = `wl:rl:${getClientKey(request)}:${maxPerMinute}:${minuteBucket}`;

  try {
    const res = await fetch(`${url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([
        ['INCR', redisKey],
        ['EXPIRE', redisKey, 65],
      ]),
      signal: AbortSignal.timeout(600),
    });
    if (!res.ok) return checkRateLimit(request, env);
    const data = (await res.json()) as Array<{ result?: number }>;
    const count = Number(data?.[0]?.result ?? 0);
    if (!Number.isFinite(count) || count <= 0) return checkRateLimit(request, env);

    if (count > maxPerMinute) {
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil(((minuteBucket + 1) * WINDOW_MS - Date.now()) / 1000)
      );
      return { allowed: false, remaining: 0, retryAfterSeconds };
    }
    return {
      allowed: true,
      remaining: Math.max(0, maxPerMinute - count),
      retryAfterSeconds: 0,
    };
  } catch {
    return checkRateLimit(request, env);
  }
}

export function resetRateLimiter(): void {
  buckets.clear();
}
