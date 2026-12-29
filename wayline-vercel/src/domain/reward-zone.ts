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

export const REWARD_MESSAGE =
  'welcome you are in the right place just a bit of time and you shall get ur reward';

export const MAX_ACCEPTED_ACCURACY_METRES = 150;

// Real property footprint of The British Library, 96 Euston Road, London NW1 2DB (data.gov.uk)
export const BRITISH_LIBRARY_ZONE: RewardZone = {
  id: 'british_library',
  label: 'The British Library',
  minLat: 51.528769,
  maxLat: 51.530749,
  minLon: -0.128918,
  maxLon: -0.126504,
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
