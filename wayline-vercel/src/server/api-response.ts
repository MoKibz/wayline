import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { checkRateLimit, checkRateLimitDistributed } from './rate-limit';
import { TflApiError } from './tfl-client';

export interface ApiCacheOptions {
  /** Shared Vercel Edge CDN TTL in seconds (0 / omitted => no-store) */
  sMaxAge?: number;
  /** Stale-while-revalidate window in seconds */
  staleWhileRevalidate?: number;
}

export function apiSuccess<T>(
  data: T,
  status = 200,
  cache?: ApiCacheOptions
): NextResponse {
  const cacheControl =
    cache?.sMaxAge && cache.sMaxAge > 0
      ? `public, max-age=0, s-maxage=${Math.round(cache.sMaxAge)}, stale-while-revalidate=${Math.round(
          cache.staleWhileRevalidate ?? cache.sMaxAge
        )}`
      : 'no-store';

  return NextResponse.json(data, {
    status,
    headers: {
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export function enforceApiRateLimit(request: Request): NextResponse | null {
  const check = checkRateLimit(request);
  if (!check.allowed) {
    return NextResponse.json(
      {
        error: 'Too many requests. Please wait a moment before trying again.',
        code: 'RATE_LIMITED',
        retryAfterSeconds: check.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(check.retryAfterSeconds),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }
  return null;
}

export async function enforceApiRateLimitAsync(
  request: Request,
  limitOverride?: number
): Promise<NextResponse | null> {
  const check = await checkRateLimitDistributed(request, process.env, limitOverride);
  if (!check.allowed) {
    return NextResponse.json(
      {
        error: 'Too many requests. Please wait a moment before trying again.',
        code: 'RATE_LIMITED',
        retryAfterSeconds: check.retryAfterSeconds,
      },
      {
        status: 429,
        headers: {
          'Retry-After': String(check.retryAfterSeconds),
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      }
    );
  }
  return null;
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return NextResponse.json(
      {
        error: firstIssue?.message || 'Invalid request parameters.',
        code: 'VALIDATION_ERROR',
      },
      {
        status: 400,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }

  if (error instanceof TflApiError) {
    return NextResponse.json(
      {
        error: error.message,
        code: error.code,
      },
      {
        status: error.httpStatus,
        headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      }
    );
  }

  return NextResponse.json(
    {
      error: 'Wayline encountered an unexpected transport service error. Please try again.',
      code: 'INTERNAL_ERROR',
    },
    {
      status: 500,
      headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    }
  );
}
