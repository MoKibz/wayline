import { get, put } from '@vercel/blob';
import { EMPTY_REWARD_CONFIG, isValidWaitUntilTime, type RewardLiveConfig } from '@/domain/reward-zone';

const BLOB_PATH = 'reward/config.json';

let memoryConfig: RewardLiveConfig = { ...EMPTY_REWARD_CONFIG };

function normalizeConfig(raw: unknown): RewardLiveConfig {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_REWARD_CONFIG };
  const obj = raw as Record<string, unknown>;
  const waitUntil =
    typeof obj.waitUntil === 'string' && isValidWaitUntilTime(obj.waitUntil.trim())
      ? obj.waitUntil.trim()
      : null;
  const customText =
    typeof obj.customText === 'string' ? obj.customText.trim().slice(0, 280) : '';
  const updatedAt = typeof obj.updatedAt === 'string' ? obj.updatedAt : null;
  return { waitUntil, customText, updatedAt };
}

function hasBlobCredentials(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function readRewardLiveConfig(): Promise<RewardLiveConfig> {
  if (!hasBlobCredentials()) {
    return { ...memoryConfig };
  }
  try {
    const result = await get(BLOB_PATH, {
      access: 'private',
      useCache: false,
    });
    if (!result || result.statusCode !== 200 || !result.stream) {
      return { ...EMPTY_REWARD_CONFIG };
    }
    const text = await new Response(result.stream).text();
    const parsed = JSON.parse(text);
    const normalized = normalizeConfig(parsed);
    memoryConfig = normalized;
    return normalized;
  } catch {
    return { ...memoryConfig };
  }
}

export async function writeRewardLiveConfig(patch: {
  waitUntil?: string | null;
  customText?: string;
}): Promise<RewardLiveConfig> {
  const next: RewardLiveConfig = {
    waitUntil:
      typeof patch.waitUntil === 'string' && isValidWaitUntilTime(patch.waitUntil.trim())
        ? patch.waitUntil.trim()
        : null,
    customText:
      typeof patch.customText === 'string' ? patch.customText.trim().slice(0, 280) : '',
    updatedAt: new Date().toISOString(),
  };

  memoryConfig = next;

  if (hasBlobCredentials()) {
    await put(BLOB_PATH, JSON.stringify(next), {
      access: 'private',
      contentType: 'application/json',
      allowOverwrite: true,
      addRandomSuffix: false,
    });
  }

  return next;
}

export function resetMemoryRewardConfigForTests(): void {
  memoryConfig = { ...EMPTY_REWARD_CONFIG };
}
