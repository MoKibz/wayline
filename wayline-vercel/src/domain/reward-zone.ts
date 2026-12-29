import type { Coordinates } from '@/domain/types';

export interface RewardZone {
  id: 'british_library' | 'e7_9dy';
  label: string;
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  radiusMetres: number;
}

export interface RewardZoneEvaluation {
  activeZone: RewardZone | null;
  unlockedZoneIds: string[];
  popupVisible: boolean;
  newlyTriggered: boolean;
}

export interface RewardLiveConfig {
  /** Optional 24-hour Europe/London time string "HH:mm" (e.g. "15:30") */
  waitUntil: string | null;
  /** Optional custom note displayed beneath the timer */
  customText: string;
  /** ISO timestamp of last cloud update */
  updatedAt: string | null;
}

export const EMPTY_REWARD_CONFIG: RewardLiveConfig = {
  waitUntil: null,
  customText: '',
  updatedAt: null,
};

const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidWaitUntilTime(value?: string | null): boolean {
  if (!value) return false;
  return HH_MM_REGEX.test(value.trim());
}

export function formatWaitUntilHeading(waitUntil: string): string {
  return `wait until "${waitUntil.trim()}"`;
}

/**
 * Computes a warm human-readable countdown label for a 24-hour HH:mm target in Europe/London.
 */
export function computeWaitUntilCountdown(
  waitUntil?: string | null,
  nowMs: number = Date.now()
): string | null {
  if (!waitUntil || !isValidWaitUntilTime(waitUntil)) return null;
  const match = HH_MM_REGEX.exec(waitUntil.trim());
  if (!match) return null;
  const targetMin = Number(match[1]) * 60 + Number(match[2]);

  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/London',
  }).formatToParts(new Date(nowMs));
  const curH = Number(parts.find((p) => p.type === 'hour')?.value ?? '0');
  const curM = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  const nowMin = curH * 60 + curM;

  let diff = targetMin - nowMin;
  // Handle late-night wrap across midnight gently (e.g. 23:50 -> 00:15)
  if (diff < -720) diff += 1440;
  if (diff > 720) diff -= 1440;

  if (diff <= 0) return diff >= -240 ? "It's time ✦" : null;
  if (diff < 60) return `${diff} min remaining`;
  const hrs = Math.floor(diff / 60);
  const mins = diff % 60;
  return mins === 0 ? `${hrs} hr remaining` : `${hrs} hr ${mins} min remaining`;
}

export function getLondonTimePlusMinutes(offsetMinutes: number, nowMs: number = Date.now()): string {
  const d = new Date(nowMs + offsetMinutes * 60_000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Europe/London',
  }).formatToParts(d);
  const hh = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const mm = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${hh}:${mm}`;
}

export const REWARD_MESSAGE =
  'welcome you are in the right place just a bit of time and you shall get ur reward';

export const MAX_ACCEPTED_ACCURACY_METRES = 150;

// Exact user-specified British Library coordinate: 51°31'47.60"N 0°07'39.72"W (100m radius)
export const BRITISH_LIBRARY_ZONE: RewardZone = {
  id: 'british_library',
  label: 'The British Library',
  minLat: 51.529889,
  maxLat: 51.529889,
  minLon: -0.127700,
  maxLon: -0.127700,
  radiusMetres: 100,
};

// Official Ordnance Survey centroid for postcode E7 9DY (postcodes.io)
export const E7_9DY_ZONE: RewardZone = {
  id: 'e7_9dy',
  label: 'E7 9DY',
  minLat: 51.554635,
  maxLat: 51.554635,
  minLon: 0.015711,
  maxLon: 0.015711,
  radiusMetres: 100,
};

export const REWARD_TARGET_ZONES: readonly RewardZone[] = [
  BRITISH_LIBRARY_ZONE,
  E7_9DY_ZONE,
];

export function getRewardZoneById(id?: string | null): RewardZone | null {
  if (!id) return null;
  return REWARD_TARGET_ZONES.find((z) => z.id === id) ?? null;
}

function haversineExactMetres(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const earthRadiusM = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const sinLat = Math.sin(dLat / 2);
  const sinLon = Math.sin(dLon / 2);
  const a =
    sinLat * sinLat +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * sinLon * sinLon;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return earthRadiusM * c;
}

export function distanceToRewardZoneMetres(
  point: Coordinates,
  zone: RewardZone
): number {
  const clampedLat = Math.max(zone.minLat, Math.min(zone.maxLat, point.lat));
  const clampedLon = Math.max(zone.minLon, Math.min(zone.maxLon, point.lon));
  if (clampedLat === point.lat && clampedLon === point.lon) return 0;
  return haversineExactMetres(point.lat, point.lon, clampedLat, clampedLon);
}

export function findMatchingRewardZone(point: Coordinates): RewardZone | null {
  let bestZone: RewardZone | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const zone of REWARD_TARGET_ZONES) {
    const d = distanceToRewardZoneMetres(point, zone);
    if (d <= zone.radiusMetres && d < bestDist) {
      bestDist = d;
      bestZone = zone;
    }
  }
  return bestZone;
}

export function evaluateRewardZoneUpdate(params: {
  point: Coordinates;
  accuracyMetres?: number | null;
  unlockedZoneIds: string[];
  popupVisible: boolean;
}): RewardZoneEvaluation {
  if (
    typeof params.accuracyMetres === 'number' &&
    Number.isFinite(params.accuracyMetres) &&
    params.accuracyMetres > MAX_ACCEPTED_ACCURACY_METRES
  ) {
    return {
      activeZone: null,
      unlockedZoneIds: params.unlockedZoneIds,
      popupVisible: params.popupVisible,
      newlyTriggered: false,
    };
  }

  const matched = findMatchingRewardZone(params.point);
  if (!matched) {
    return {
      activeZone: null,
      unlockedZoneIds: params.unlockedZoneIds,
      popupVisible: params.popupVisible,
      newlyTriggered: false,
    };
  }

  const isNewUnlock = !params.unlockedZoneIds.includes(matched.id);
  const nextUnlocked = isNewUnlock
    ? [...params.unlockedZoneIds, matched.id]
    : params.unlockedZoneIds;

  return {
    activeZone: matched,
    unlockedZoneIds: nextUnlocked,
    popupVisible: isNewUnlock ? true : params.popupVisible,
    newlyTriggered: isNewUnlock,
  };
}
