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

export function checkRateLimit(request: Request, env = process.env): RateLimitCheck {
  const configured = Number(env.WAYLINE_RATE_LIMIT_PER_MIN);
  const maxPerMinute = Number.isFinite(configured) && configured > 0 ? configured : 120;

  const now = Date.now();
  const key = getClientKey(request);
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

  // Periodic map pruning so memory stays bounded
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

export function resetRateLimiter(): void {
  buckets.clear();
}
