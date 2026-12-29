import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isValidWaitUntilTime } from '@/domain/reward-zone';
import { readRewardLiveConfig, writeRewardLiveConfig } from '@/server/reward-config-store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const postBodySchema = z.object({
  pin: z.string().min(4).max(32),
  verifyOnly: z.boolean().optional(),
  waitUntil: z.string().nullable().optional(),
  customText: z.string().max(280).optional(),
});

// Simple per-IP brute-force guard (15 failed attempts per 5 minutes)
const failedAttempts = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const xff = req.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  return req.headers.get('x-real-ip') || 'local';
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) return false;
  return entry.count >= 15;
}

function recordFailure(ip: string): void {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(ip, { count: 1, resetAt: now + 5 * 60_000 });
  } else {
    entry.count += 1;
  }
}

function clearFailures(ip: string): void {
  failedAttempts.delete(ip);
}

function verifyCreatorPin(candidate: string): boolean {
  const configured =
    process.env.REWARD_CREATOR_PIN ||
    (process.env.NODE_ENV !== 'production' ? '513147' : '');
  if (!configured) return false;
  const a = Buffer.from(candidate.trim(), 'utf8');
  const b = Buffer.from(configured.trim(), 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET() {
  const config = await readRewardLiveConfig();
  return NextResponse.json(
    { ok: true, config },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      },
    }
  );
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  if (isRateLimited(ip)) {
    return NextResponse.json(
      { ok: false, error: 'Too many passcode attempts. Please wait a few minutes.' },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid request body.' }, { status: 400 });
  }

  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, error: 'Please enter a valid passcode and message.' },
      { status: 400 }
    );
  }

  if (!verifyCreatorPin(parsed.data.pin)) {
    recordFailure(ip);
    return NextResponse.json({ ok: false, error: 'Incorrect passcode.' }, { status: 401 });
  }

  clearFailures(ip);

  if (parsed.data.verifyOnly) {
    const config = await readRewardLiveConfig();
    return NextResponse.json(
      { ok: true, authorized: true, config },
      {
        status: 200,
        headers: { 'Cache-Control': 'no-store, max-age=0' },
      }
    );
  }

  const rawWait = parsed.data.waitUntil?.trim() ?? '';
  if (rawWait.length > 0 && !isValidWaitUntilTime(rawWait)) {
    return NextResponse.json(
      { ok: false, error: 'Time must be in 24-hour HH:mm format (e.g. 15:30).' },
      { status: 400 }
    );
  }

  const config = await writeRewardLiveConfig({
    waitUntil: rawWait.length > 0 ? rawWait : null,
    customText: parsed.data.customText ?? '',
  });

  return NextResponse.json(
    { ok: true, config },
    {
      status: 200,
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    }
  );
}
