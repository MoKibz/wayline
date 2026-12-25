import { MODE_COLOURS } from '@/domain/constants';
import { haversineMetres, isValidCoordinates } from '@/domain/geo';
import type {
  Coordinates,
  JourneyLeg,
  JourneyProgress,
  JourneyStagePhase,
  TransportMode,
} from '@/domain/types';

export type PositionSource = 'gps' | 'estimated_underground';

export interface PolylineSample {
  point: Coordinates;
  bearingDeg: number;
  distanceFromStartM: number;
  totalLengthM: number;
  fraction: number;
}

export interface ActiveVehiclePose {
  point: Coordinates;
  bearingDeg: number;
  fraction: number;
  distanceFromStartM: number;
  totalLengthM: number;
  source: PositionSource;
  nextStopIndex: number | null;
  nextStopName: string | null;
  remainingStops: number | null;
}

export interface ChaseCameraTarget {
  center: Coordinates;
  zoom: number;
  pitch: number;
  bearing: number;
  leadMetres: number;
}

export interface ExtrusionSceneData {
  vehicles: GeoJSON.FeatureCollection;
  shadows: GeoJSON.FeatureCollection;
  stations: GeoJSON.FeatureCollection;
}

const METRES_PER_DEG_LAT = 111_320;
const MIN_UNDERGROUND_FRACTION = 0.03;
const MAX_UNDERGROUND_FRACTION = 0.96;
const FRESH_GPS_MAX_AGE_MS = 20_000;
const ACCURATE_GPS_MAX_M = 45;
const RAIL_CORRIDOR_MAX_DIST_M = 180;

const RAIL_MODES = new Set<TransportMode>([
  'tube',
  'elizabeth-line',
  'overground',
  'dlr',
  'tram',
  'train',
]);

export function isRailMode(mode: TransportMode): boolean {
  return RAIL_MODES.has(mode);
}

/**
 * Returns true on the exact transition into `in_transit` (On board) for any bus, Tube, or rail mode,
 * so the 3D rear-top chase view activates automatically as default without fighting later user pans/toggles.
 */
export function shouldAutoEngageOnBoardChaseView(
  prevPhase: JourneyStagePhase,
  nextPhase: JourneyStagePhase,
  mode: TransportMode
): boolean {
  if (prevPhase === 'in_transit' || nextPhase !== 'in_transit') return false;
  return mode !== 'walking' && mode !== 'cycle';
}

export function shouldUseXRayMode(params: {
  is3D: boolean;
  phase: JourneyStagePhase;
  mode: TransportMode;
  source: PositionSource;
}): boolean {
  if (!params.is3D) return false;
  if (params.phase !== 'in_transit') return false;
  if (params.mode === 'tube' || params.mode === 'elizabeth-line') return true;
  return isRailMode(params.mode) && params.source === 'estimated_underground';
}

export function normalizeBearingDeg(deg: number): number {
  const m = deg % 360;
  return m < 0 ? m + 360 : m;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let delta = ((toDeg - fromDeg) % 360 + 540) % 360 - 180;
  if (delta <= -180) delta += 360;
  return delta;
}

export function dampBearingDeg(
  currentDeg: number | null,
  targetDeg: number,
  alpha = 0.18,
  deadzoneDeg = 4
): number {
  const target = normalizeBearingDeg(targetDeg);
  if (currentDeg === null || !Number.isFinite(currentDeg)) return target;
  const current = normalizeBearingDeg(currentDeg);
  const delta = shortestAngleDeltaDeg(current, target);
  if (Math.abs(delta) < deadzoneDeg) return current;
  return normalizeBearingDeg(current + delta * Math.max(0, Math.min(1, alpha)));
}

export function computeSegmentBearingDeg(a: Coordinates, b: Coordinates): number {
  const cosLat = Math.max(0.2, Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));
  const dEast = (b.lon - a.lon) * cosLat;
  const dNorth = b.lat - a.lat;
  if (Math.abs(dEast) < 1e-12 && Math.abs(dNorth) < 1e-12) return 0;
  const rad = Math.atan2(dEast, dNorth);
  return normalizeBearingDeg((rad * 180) / Math.PI);
}

export function offsetPointMetres(
  origin: Coordinates,
  bearingDeg: number,
  distanceM: number
): Coordinates {
  if (Math.abs(distanceM) < 1e-6) return origin;
  const rad = (normalizeBearingDeg(bearingDeg) * Math.PI) / 180;
  const northM = Math.cos(rad) * distanceM;
  const eastM = Math.sin(rad) * distanceM;
  const cosLat = Math.max(0.2, Math.cos((origin.lat * Math.PI) / 180));
  return {
    lat: origin.lat + northM / METRES_PER_DEG_LAT,
    lon: origin.lon + eastM / (METRES_PER_DEG_LAT * cosLat),
  };
}

function segmentLengthMetres(a: Coordinates, b: Coordinates): number {
  const cosLat = Math.max(0.2, Math.cos((((a.lat + b.lat) / 2) * Math.PI) / 180));
  const dx = (b.lon - a.lon) * METRES_PER_DEG_LAT * cosLat;
  const dy = (b.lat - a.lat) * METRES_PER_DEG_LAT;
  const d = Math.hypot(dx, dy);
  return Number.isFinite(d) ? d : 0;
}

function buildCumulativeLengths(coords: [number, number][]): number[] {
  const cum: number[] = [0];
  for (let i = 1; i < coords.length; i++) {
    const prev = { lat: coords[i - 1][1], lon: coords[i - 1][0] };
    const curr = { lat: coords[i][1], lon: coords[i][0] };
    cum.push(cum[i - 1] + segmentLengthMetres(prev, curr));
  }
  return cum;
}

export function samplePolylineAtDistance(
  coords: [number, number][],
  distanceM: number
): PolylineSample | null {
  if (!coords || coords.length < 2) return null;
  const cum = buildCumulativeLengths(coords);
  const totalLengthM = cum[cum.length - 1];
  if (!Number.isFinite(totalLengthM) || totalLengthM <= 0.01) {
    const first = { lat: coords[0][1], lon: coords[0][0] };
    const last = { lat: coords[coords.length - 1][1], lon: coords[coords.length - 1][0] };
    return {
      point: first,
      bearingDeg: computeSegmentBearingDeg(first, last),
      distanceFromStartM: 0,
      totalLengthM: 0,
      fraction: 0,
    };
  }

  const targetD = Math.max(0, Math.min(totalLengthM, Number.isFinite(distanceM) ? distanceM : 0));
  let segIdx = 0;
  while (segIdx < cum.length - 2 && cum[segIdx + 1] < targetD) {
    segIdx++;
  }
  const segStartD = cum[segIdx];
  const segEndD = cum[segIdx + 1];
  const segLen = Math.max(1e-6, segEndD - segStartD);
  const t = Math.max(0, Math.min(1, (targetD - segStartD) / segLen));

  const a: Coordinates = { lat: coords[segIdx][1], lon: coords[segIdx][0] };
  const b: Coordinates = { lat: coords[segIdx + 1][1], lon: coords[segIdx + 1][0] };
  const point: Coordinates = {
    lat: a.lat + (b.lat - a.lat) * t,
    lon: a.lon + (b.lon - a.lon) * t,
  };

  // Look slightly ahead (~12m) if possible for smoother tangent bearing across tiny vertices
  let bearingDeg = computeSegmentBearingDeg(a, b);
  const lookAheadD = Math.min(totalLengthM, targetD + 12);
  if (lookAheadD > targetD + 0.5) {
    let aheadIdx = segIdx;
    while (aheadIdx < cum.length - 2 && cum[aheadIdx + 1] < lookAheadD) {
      aheadIdx++;
    }
    const aLen = Math.max(1e-6, cum[aheadIdx + 1] - cum[aheadIdx]);
    const aT = Math.max(0, Math.min(1, (lookAheadD - cum[aheadIdx]) / aLen));
    const aheadPt: Coordinates = {
      lat: coords[aheadIdx][1] + (coords[aheadIdx + 1][1] - coords[aheadIdx][1]) * aT,
      lon: coords[aheadIdx][0] + (coords[aheadIdx + 1][0] - coords[aheadIdx][0]) * aT,
    };
    if (segmentLengthMetres(point, aheadPt) >= 0.5) {
      bearingDeg = computeSegmentBearingDeg(point, aheadPt);
    }
  }

  return {
    point,
    bearingDeg,
    distanceFromStartM: targetD,
    totalLengthM,
    fraction: totalLengthM > 0 ? targetD / totalLengthM : 0,
  };
}

export function samplePolylineByFraction(
  coords: [number, number][],
  fraction: number
): PolylineSample | null {
  if (!coords || coords.length < 2) return null;
  const cum = buildCumulativeLengths(coords);
  const totalLengthM = cum[cum.length - 1];
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  return samplePolylineAtDistance(coords, totalLengthM * clamped);
}

export function splitPolylineByFraction(
  coords: [number, number][],
  fraction: number
): { travelled: [number, number][]; remaining: [number, number][]; snapped: Coordinates } | null {
  if (!coords || coords.length < 2) return null;
  const cum = buildCumulativeLengths(coords);
  const total = cum[cum.length - 1];
  const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const targetD = total * clamped;

  let segIdx = 0;
  while (segIdx < cum.length - 2 && cum[segIdx + 1] < targetD) {
    segIdx++;
  }
  const segLen = Math.max(1e-6, cum[segIdx + 1] - cum[segIdx]);
  const t = Math.max(0, Math.min(1, (targetD - cum[segIdx]) / segLen));
  const splitCoord: [number, number] = [
    coords[segIdx][0] + (coords[segIdx + 1][0] - coords[segIdx][0]) * t,
    coords[segIdx][1] + (coords[segIdx + 1][1] - coords[segIdx][1]) * t,
  ];

  const travelled = [...coords.slice(0, segIdx + 1), splitCoord];
  const remaining = [splitCoord, ...coords.slice(segIdx + 1)];
  return {
    travelled,
    remaining,
    snapped: { lat: splitCoord[1], lon: splitCoord[0] },
  };
}

function projectPointOntoPolyline(
  coords: [number, number][],
  target: Coordinates
): { distanceFromPolylineM: number; distanceAlongM: number; totalLengthM: number; fraction: number } | null {
  if (!coords || coords.length < 2 || !isValidCoordinates(target)) return null;
  const cum = buildCumulativeLengths(coords);
  const totalLengthM = cum[cum.length - 1];
  const cosLat = Math.max(0.2, Math.cos((target.lat * Math.PI) / 180));

  let bestDistM = Number.POSITIVE_INFINITY;
  let bestAlongM = 0;

  for (let i = 0; i < coords.length - 1; i++) {
    const ax = (coords[i][0] - target.lon) * METRES_PER_DEG_LAT * cosLat;
    const ay = (coords[i][1] - target.lat) * METRES_PER_DEG_LAT;
    const bx = (coords[i + 1][0] - target.lon) * METRES_PER_DEG_LAT * cosLat;
    const by = (coords[i + 1][1] - target.lat) * METRES_PER_DEG_LAT;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lenSq)) : 0;
    const px = ax + dx * t;
    const py = ay + dy * t;
    const dist = Math.hypot(px, py);
    if (dist < bestDistM) {
      bestDistM = dist;
      bestAlongM = cum[i] + (cum[i + 1] - cum[i]) * t;
    }
  }

  return {
    distanceFromPolylineM: bestDistM,
    distanceAlongM: bestAlongM,
    totalLengthM,
    fraction: totalLengthM > 0.01 ? bestAlongM / totalLengthM : 0,
  };
}

export function projectStopFractionOnLeg(leg: JourneyLeg, stopIndex: number): number {
  const totalStops = leg.intermediateStops.length;
  if (totalStops === 0) return 0.5;
  const clampedIdx = Math.max(0, Math.min(totalStops - 1, stopIndex));
  const stop = leg.intermediateStops[clampedIdx];
  if (stop?.coordinates && isValidCoordinates(stop.coordinates) && leg.geometry.coordinates.length >= 2) {
    const proj = projectPointOntoPolyline(leg.geometry.coordinates, stop.coordinates);
    if (proj && proj.totalLengthM > 1) {
      return Math.max(MIN_UNDERGROUND_FRACTION, Math.min(MAX_UNDERGROUND_FRACTION, proj.fraction));
    }
  }
  const fallback = (clampedIdx + 1) / (totalStops + 1);
  return Math.max(MIN_UNDERGROUND_FRACTION, Math.min(MAX_UNDERGROUND_FRACTION, fallback));
}

export function resolveActiveVehiclePose(params: {
  leg: JourneyLeg;
  progress: JourneyProgress;
  liveGps: Coordinates | null;
  liveGpsAccuracyM?: number | null;
  liveGpsTimestampMs?: number | null;
  nowMs: number;
}): ActiveVehiclePose | null {
  const { leg, progress, liveGps, liveGpsAccuracyM, liveGpsTimestampMs, nowMs } = params;
  const coords = leg.geometry.coordinates;
  if (!coords || coords.length < 2) return null;

  const rail = isRailMode(leg.mode);
  const inTransit = progress.phase === 'in_transit';

  let source: PositionSource = 'gps';
  let fraction = progress.legProgressFraction ?? 0;

  const gpsAgeMs =
    typeof liveGpsTimestampMs === 'number' && Number.isFinite(liveGpsTimestampMs)
      ? Math.max(0, nowMs - liveGpsTimestampMs)
      : Number.POSITIVE_INFINITY;
  const gpsAccurate =
    typeof liveGpsAccuracyM === 'number' && Number.isFinite(liveGpsAccuracyM)
      ? liveGpsAccuracyM <= ACCURATE_GPS_MAX_M
      : true;

  if (rail && inTransit) {
    const gpsNewerThanSync =
      typeof progress.confirmedStopAt !== 'number' ||
      (typeof liveGpsTimestampMs === 'number' && liveGpsTimestampMs > progress.confirmedStopAt);
    const proj =
      gpsNewerThanSync && liveGps && isValidCoordinates(liveGps)
        ? projectPointOntoPolyline(coords, liveGps)
        : null;
    const hasFreshCorridorGps =
      proj !== null &&
      gpsAccurate &&
      gpsAgeMs <= FRESH_GPS_MAX_AGE_MS &&
      proj.distanceFromPolylineM <= RAIL_CORRIDOR_MAX_DIST_M;

    if (hasFreshCorridorGps && proj) {
      source = 'gps';
      fraction = Math.max(0, Math.min(1, proj.fraction));
    } else {
      source = 'estimated_underground';
      const totalDurMs = Math.max(60_000, (leg.estimatedDurationMinutes || 1) * 60_000);
      if (
        typeof progress.confirmedStopIndex === 'number' &&
        progress.confirmedStopIndex >= 0 &&
        progress.confirmedStopIndex < leg.intermediateStops.length
      ) {
        const anchorFrac = projectStopFractionOnLeg(leg, progress.confirmedStopIndex);
        const anchorAt = progress.confirmedStopAt ?? progress.legBoardedAt ?? nowMs;
        const elapsedSinceSyncMs = Math.max(0, nowMs - anchorAt);
        const remainingEstMs = Math.max(30_000, totalDurMs * Math.max(0.08, 1 - anchorFrac));
        const raw = anchorFrac + (1 - anchorFrac) * (elapsedSinceSyncMs / remainingEstMs);
        fraction = Math.max(MIN_UNDERGROUND_FRACTION, Math.min(MAX_UNDERGROUND_FRACTION, raw));
      } else {
        const boardedAt =
          progress.legBoardedAt ?? (Date.parse(progress.startedAt) || nowMs);
        const elapsedMs = Math.max(0, nowMs - boardedAt);
        const raw = elapsedMs / totalDurMs;
        fraction = Math.max(MIN_UNDERGROUND_FRACTION, Math.min(MAX_UNDERGROUND_FRACTION, raw));
      }
    }
  } else if (progress.phase === 'wait_to_board') {
    source = 'gps';
    fraction = 0;
  } else {
    // Walk or Bus: always surface GPS anchored, never extrapolated beyond live fix
    source = 'gps';
    if (liveGps && isValidCoordinates(liveGps)) {
      const proj = projectPointOntoPolyline(coords, liveGps);
      if (proj) {
        fraction = Math.max(0, Math.min(1, proj.fraction));
      }
    }
  }

  const sampled = samplePolylineByFraction(coords, fraction);
  if (!sampled) return null;

  // Resolve next stop index, name & remaining stops
  let nextStopIndex: number | null = null;
  let nextStopName: string | null = null;
  let remainingStops: number | null = null;

  if (leg.mode !== 'walking') {
    const inter = leg.intermediateStops;
    let foundIdx: number | null = null;
    for (let i = 0; i < inter.length; i++) {
      const stopFrac = projectStopFractionOnLeg(leg, i);
      const passedBySync =
        typeof progress.confirmedStopIndex === 'number' && i <= progress.confirmedStopIndex;
      if (!passedBySync && stopFrac > sampled.fraction + 0.015) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx !== null) {
      nextStopIndex = foundIdx;
      nextStopName = inter[foundIdx].name;
      remainingStops = inter.length - foundIdx + 1;
    } else {
      nextStopIndex = null;
      nextStopName = leg.endLocation.name;
      remainingStops = 1;
    }
  }

  return {
    point: sampled.point,
    bearingDeg: sampled.bearingDeg,
    fraction: sampled.fraction,
    distanceFromStartM: sampled.distanceFromStartM,
    totalLengthM: sampled.totalLengthM,
    source,
    nextStopIndex,
    nextStopName,
    remainingStops,
  };
}

export function computeChaseCamera(params: {
  pose: ActiveVehiclePose;
  mode: TransportMode;
  phase: JourneyStagePhase;
  is3D: boolean;
  compassHeadingDeg?: number | null;
  previousBearingDeg: number | null;
  isStationary?: boolean;
}): ChaseCameraTarget {
  const { pose, mode, phase, is3D, compassHeadingDeg, previousBearingDeg, isStationary } = params;

  if (!is3D) {
    return {
      center: pose.point,
      zoom: mode === 'walking' ? 16.2 : 14.8,
      pitch: 0,
      bearing: 0,
      leadMetres: 0,
    };
  }

  let zoom = 16.8;
  let pitch = 58;
  let leadMetres = 24;

  if (phase === 'wait_to_board') {
    zoom = 16.8;
    pitch = 54;
    leadMetres = 14;
  } else if (mode === 'walking') {
    zoom = 17.4;
    pitch = 58;
    leadMetres = 24;
  } else {
    // Unified signature rear-top 3rd-person chase view for Bus, Underground, Elizabeth, Overground, DLR, Tram & Rail
    zoom = 16.6;
    pitch = 60;
    leadMetres = 52;
  }

  // Compute desired heading: route-aligned on Bus/Tube; blended route+compass on Walk
  let desiredBearing = pose.bearingDeg;
  if (
    mode === 'walking' &&
    typeof compassHeadingDeg === 'number' &&
    Number.isFinite(compassHeadingDeg)
  ) {
    if (isStationary) {
      desiredBearing = normalizeBearingDeg(compassHeadingDeg);
    } else {
      const diff = shortestAngleDeltaDeg(pose.bearingDeg, compassHeadingDeg);
      desiredBearing = normalizeBearingDeg(pose.bearingDeg + diff * 0.35);
    }
  }

  const bearing = dampBearingDeg(previousBearingDeg, desiredBearing, 0.18, 4);
  const center = offsetPointMetres(pose.point, bearing, leadMetres);

  return {
    center,
    zoom,
    pitch: Math.min(60, pitch),
    bearing,
    leadMetres,
  };
}

export function buildRotatedBoxPolygon(
  center: Coordinates,
  bearingDeg: number,
  widthM: number,
  lengthM: number,
  forwardOffsetM = 0,
  rightOffsetM = 0
): [number, number][] {
  const rad = (normalizeBearingDeg(bearingDeg) * Math.PI) / 180;
  const fEast = Math.sin(rad);
  const fNorth = Math.cos(rad);
  const rEast = Math.cos(rad);
  const rNorth = -Math.sin(rad);

  const cosLat = Math.max(0.2, Math.cos((center.lat * Math.PI) / 180));
  const hw = widthM / 2;
  const hl = lengthM / 2;

  const corners: Array<[number, number]> = [
    [forwardOffsetM + hl, rightOffsetM - hw], // front-left
    [forwardOffsetM + hl, rightOffsetM + hw], // front-right
    [forwardOffsetM - hl, rightOffsetM + hw], // rear-right
    [forwardOffsetM - hl, rightOffsetM - hw], // rear-left
  ];

  const ring: [number, number][] = corners.map(([f, r]) => {
    const eastM = f * fEast + r * rEast;
    const northM = f * fNorth + r * rNorth;
    return [
      center.lon + eastM / (METRES_PER_DEG_LAT * cosLat),
      center.lat + northM / METRES_PER_DEG_LAT,
    ];
  });
  ring.push(ring[0]);
  return ring;
}

export function buildOctagonPolygon(center: Coordinates, radiusM: number): [number, number][] {
  const cosLat = Math.max(0.2, Math.cos((center.lat * Math.PI) / 180));
  const ring: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const angle = (i * Math.PI) / 4 + Math.PI / 8;
    const eastM = Math.sin(angle) * radiusM;
    const northM = Math.cos(angle) * radiusM;
    ring.push([
      center.lon + eastM / (METRES_PER_DEG_LAT * cosLat),
      center.lat + northM / METRES_PER_DEG_LAT,
    ]);
  }
  ring.push(ring[0]);
  return ring;
}

function makeExtrusionFeature(
  ring: [number, number][],
  base: number,
  height: number,
  color: string,
  extraProps: Record<string, string | number> = {}
): GeoJSON.Feature {
  return {
    type: 'Feature',
    properties: { base, height, color, ...extraProps },
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

function makeShadowFeature(ring: [number, number][]): GeoJSON.Feature {
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'Polygon', coordinates: [ring] },
  };
}

export function buildExtrusionScene(params: {
  leg: JourneyLeg;
  pose: ActiveVehiclePose;
  phase: JourneyStagePhase;
  is3D: boolean;
  isDark: boolean;
}): ExtrusionSceneData {
  const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
  if (!params.is3D) {
    return { vehicles: empty, shadows: empty, stations: empty };
  }

  const { leg, pose, phase } = params;
  const vehicleFeatures: GeoJSON.Feature[] = [];
  const shadowFeatures: GeoJSON.Feature[] = [];
  const stationFeatures: GeoJSON.Feature[] = [];

  if (leg.mode === 'walking' || phase === 'wait_to_board') {
    // 3D floating pedestrian navigation beacon puck + crisp white crown + contact shadow
    shadowFeatures.push(makeShadowFeature(buildOctagonPolygon(pose.point, 3.2)));
    vehicleFeatures.push(
      makeExtrusionFeature(buildOctagonPolygon(pose.point, 2.5), 0.4, 2.8, '#0EA5E9', {
        part: 'walk-puck',
      }),
      makeExtrusionFeature(buildOctagonPolygon(pose.point, 1.9), 2.8, 3.3, '#FFFFFF', {
        part: 'walk-crown',
      })
    );
  } else if (leg.mode === 'public-bus') {
    // Multi-deck 3D London Double-Decker Bus aligned along real road bearing
    const b = pose.bearingDeg;
    shadowFeatures.push(makeShadowFeature(buildRotatedBoxPolygon(pose.point, b, 4.1, 14.8)));
    vehicleFeatures.push(
      // Lower deck London Red body
      makeExtrusionFeature(buildRotatedBoxPolygon(pose.point, b, 3.4, 14.0), 0.45, 2.35, '#DC241F', {
        part: 'bus-lower',
      }),
      // Lower deck dark window band
      makeExtrusionFeature(buildRotatedBoxPolygon(pose.point, b, 3.48, 12.2, 0.2), 1.35, 2.15, '#111827', {
        part: 'bus-lower-windows',
      }),
      // Upper deck bright London Red body
      makeExtrusionFeature(buildRotatedBoxPolygon(pose.point, b, 3.36, 13.8), 2.35, 4.45, '#E1251B', {
        part: 'bus-upper',
      }),
      // Upper deck panoramic tinted windows
      makeExtrusionFeature(buildRotatedBoxPolygon(pose.point, b, 3.44, 12.6, 0.2), 2.85, 3.85, '#111827', {
        part: 'bus-upper-windows',
      }),
      // Roof crown
      makeExtrusionFeature(buildRotatedBoxPolygon(pose.point, b, 3.0, 12.8), 4.45, 4.7, '#F87171', {
        part: 'bus-roof',
      }),
      // Bright white front windshield / headlight accent so travel direction reads cleanly
      makeExtrusionFeature(buildRotatedBoxPolygon(pose.point, b, 2.8, 0.7, 6.75), 1.4, 2.1, '#FFFFFF', {
        part: 'bus-nose',
      })
    );
  } else if (isRailMode(leg.mode)) {
    // 3-carriage articulated London Tube / Overground / Elizabeth / DLR / Rail train
    const livery = leg.lineColour || MODE_COLOURS[leg.mode] || '#0098D8';
    const coords = leg.geometry.coordinates;
    const carOffsets = [0, 16.5, 33.0];

    carOffsets.forEach((backOffset, carIdx) => {
      const carDist = Math.max(0, pose.distanceFromStartM - backOffset);
      const carSample = samplePolylineAtDistance(coords, carDist) ?? {
        point: pose.point,
        bearingDeg: pose.bearingDeg,
        distanceFromStartM: carDist,
        totalLengthM: pose.totalLengthM,
        fraction: pose.fraction,
      };
      const cb = carSample.bearingDeg;

      shadowFeatures.push(makeShadowFeature(buildRotatedBoxPolygon(carSample.point, cb, 4.2, 15.2)));
      vehicleFeatures.push(
        // Aluminum body shell
        makeExtrusionFeature(
          buildRotatedBoxPolygon(carSample.point, cb, 3.4, 14.5),
          0.4,
          3.1,
          '#E2E8F0',
          { part: 'train-body', carriage: carIdx, bearingDeg: cb }
        ),
        // Official TfL line livery stripe along upper carriage
        makeExtrusionFeature(
          buildRotatedBoxPolygon(carSample.point, cb, 3.5, 13.9),
          2.35,
          2.85,
          livery,
          { part: 'train-livery', carriage: carIdx }
        )
      );

      if (carIdx === 0) {
        // Leading cab dark windshield + white headlight bar
        vehicleFeatures.push(
          makeExtrusionFeature(
            buildRotatedBoxPolygon(carSample.point, cb, 3.1, 1.8, 6.45),
            1.4,
            2.95,
            '#0F172A',
            { part: 'train-cab' }
          ),
          makeExtrusionFeature(
            buildRotatedBoxPolygon(carSample.point, cb, 2.5, 0.6, 7.1),
            0.7,
            1.25,
            '#FFFFFF',
            { part: 'train-headlight' }
          )
        );
      }
      if (carIdx === carOffsets.length - 1) {
        // Rear carriage subtle red tail light cap
        vehicleFeatures.push(
          makeExtrusionFeature(
            buildRotatedBoxPolygon(carSample.point, cb, 2.5, 0.55, -7.05),
            0.9,
            1.45,
            '#EF4444',
            { part: 'train-taillight' }
          )
        );
      }
    });

    // 3D Station Platform Portals strictly for stations with genuine WGS84 coordinates
    const addPortal = (
      pt: Coordinates | undefined,
      role: 'boarding' | 'passed' | 'next' | 'upcoming' | 'alighting'
    ) => {
      if (!pt || !isValidCoordinates(pt)) return;
      const color =
        role === 'alighting'
          ? '#16A34A'
          : role === 'next'
            ? livery
            : role === 'upcoming'
              ? livery
              : '#64748B';
      const height =
        role === 'alighting' ? 20 : role === 'next' ? 18 : role === 'upcoming' ? 12 : 6;
      const radius = role === 'next' || role === 'alighting' ? 7.5 : 6.0;
      stationFeatures.push(
        makeExtrusionFeature(buildOctagonPolygon(pt, radius), 0, height, color, {
          part: 'station-pillar',
          role,
        })
      );
      if (role === 'next' || role === 'alighting') {
        stationFeatures.push(
          makeExtrusionFeature(buildOctagonPolygon(pt, radius * 0.72), height, height + 1.4, '#FFFFFF', {
            part: 'station-cap',
            role,
          })
        );
      }
    };

    const boardPt = leg.boardingStop?.coordinates ?? leg.startLocation.coordinates;
    addPortal(boardPt, 'boarding');

    leg.intermediateStops.forEach((stop, idx) => {
      if (!stop.coordinates || !isValidCoordinates(stop.coordinates)) return;
      const role =
        pose.nextStopIndex === idx
          ? 'next'
          : pose.nextStopIndex !== null && idx < pose.nextStopIndex
            ? 'passed'
            : pose.nextStopIndex === null
              ? 'passed'
              : 'upcoming';
      addPortal(stop.coordinates, role);
    });

    const alightPt = leg.alightingStop?.coordinates ?? leg.endLocation.coordinates;
    addPortal(alightPt, 'alighting');
  }

  return {
    vehicles: { type: 'FeatureCollection', features: vehicleFeatures },
    shadows: { type: 'FeatureCollection', features: shadowFeatures },
    stations: { type: 'FeatureCollection', features: stationFeatures },
  };
}
