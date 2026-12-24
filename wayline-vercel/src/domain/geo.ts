import { GREATER_LONDON_BOUNDS } from './constants';
import type {
  Coordinates,
  Journey,
  JourneyLeg,
  JourneyProgress,
  RouteGeometry,
} from './types';

const EARTH_RADIUS_METRES = 6_371_000;

export function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates distance in metres between two WGS84 coordinates.
 */
export function haversineMetres(a: Coordinates, b: Coordinates): number {
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const lat1 = toRadians(a.lat);
  const lat2 = toRadians(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLon = Math.sin(dLon / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return Math.round(2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h))));
}

/**
 * Estimates walking minutes at a comfortable urban pace (~78 m/min), minimum 1 min.
 */
export function estimateWalkMinutes(metres: number): number {
  return Math.max(1, Math.round(metres / 78));
}

export function isValidCoordinates(coords?: Partial<Coordinates> | null): coords is Coordinates {
  if (!coords) return false;
  const { lat, lon } = coords;
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180 &&
    !(lat === 0 && lon === 0)
  );
}

/**
 * Checks whether coordinates lie inside Greater London (core) or TfL extended network.
 */
export function classifyLondonCoverage(coords?: Coordinates): 'core' | 'extended' | 'outside' {
  if (!isValidCoordinates(coords)) return 'outside';
  if (
    coords.lat >= GREATER_LONDON_BOUNDS.coreMinLat &&
    coords.lat <= GREATER_LONDON_BOUNDS.coreMaxLat &&
    coords.lon >= GREATER_LONDON_BOUNDS.coreMinLon &&
    coords.lon <= GREATER_LONDON_BOUNDS.coreMaxLon
  ) {
    return 'core';
  }
  if (
    coords.lat >= GREATER_LONDON_BOUNDS.minLat &&
    coords.lat <= GREATER_LONDON_BOUNDS.maxLat &&
    coords.lon >= GREATER_LONDON_BOUNDS.minLon &&
    coords.lon <= GREATER_LONDON_BOUNDS.maxLon
  ) {
    return 'extended';
  }
  return 'outside';
}

/**
 * Normalizes TfL leg.path.lineString (which TfL sends as JSON stringified [[lat, lon], ...])
 * into standard GeoJSON [lon, lat] pairs.
 */
export function normalizeLineString(
  rawLineString: string | undefined | null,
  fallbackPoints: Array<Coordinates | undefined>
): RouteGeometry {
  if (rawLineString) {
    try {
      const parsed = JSON.parse(rawLineString);
      const rawPairs: unknown[] = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.coordinates)
          ? parsed.coordinates
          : [];
      const coords: [number, number][] = [];
      for (const pair of rawPairs) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const a = Number(pair[0]);
        const b = Number(pair[1]);
        if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
        // In the UK, latitude is ~51..53 and longitude is ~-2..1.
        const [lon, lat] = Math.abs(a) > 35 && Math.abs(b) < 15 ? [b, a] : [a, b];
        coords.push([lon, lat]);
      }
      if (coords.length >= 2) {
        return { type: 'LineString', coordinates: coords };
      }
    } catch {
      // Fall back to stop coordinates below
    }
  }

  const fallbackCoords: [number, number][] = fallbackPoints
    .filter(isValidCoordinates)
    .map((pt) => [pt.lon, pt.lat]);

  return { type: 'LineString', coordinates: fallbackCoords };
}

export interface GeoBounds {
  minLon: number;
  maxLon: number;
  minLat: number;
  maxLat: number;
  center: Coordinates;
  spanMetres: number;
}

export function computeRouteBounds(legs: JourneyLeg[]): GeoBounds | null {
  const allPoints: [number, number][] = legs.flatMap((l) => l.geometry.coordinates);
  if (allPoints.length === 0) return null;

  let minLon = Infinity;
  let maxLon = -Infinity;
  let minLat = Infinity;
  let maxLat = -Infinity;

  for (const [lon, lat] of allPoints) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }

  const center: Coordinates = {
    lat: (minLat + maxLat) / 2,
    lon: (minLon + maxLon) / 2,
  };

  const spanMetres = Math.max(
    400,
    haversineMetres({ lat: minLat, lon: minLon }, { lat: maxLat, lon: maxLon })
  );

  return { minLon, maxLon, minLat, maxLat, center, spanMetres };
}

/**
 * Projects a WGS84 [lon, lat] pair into local 3D world scene coordinates [x, y, z]
 * preserving real compass orientation (East = +X, North = -Z) and aspect ratio!
 */
export function projectGeoToScene(
  lon: number,
  lat: number,
  bounds: GeoBounds,
  targetRadius = 14
): [number, number, number] {
  const cosLat = Math.cos(toRadians(bounds.center.lat));
  const dxMetres = (lon - bounds.center.lon) * 111_320 * cosLat;
  const dyMetres = (lat - bounds.center.lat) * 110_574;
  const scale = (targetRadius * 2) / Math.max(bounds.spanMetres, 500);
  // East is +X, North is -Z in standard Three.js right-handed space
  return [dxMetres * scale, 0, -dyMetres * scale];
}

/**
 * Minimum distance in metres from a GPS point to any vertex/segment of a RouteGeometry.
 */
export function distanceToGeometryMetres(point: Coordinates, geometry: RouteGeometry): number {
  if (!geometry.coordinates.length) return Infinity;
  return projectPointOntoPolyline(point, geometry.coordinates).crossTrackMetres;
}

export function formatDistanceMetres(metres: number): string {
  if (metres >= 1000) {
    return `${(metres / 1000).toFixed(1)} km`;
  }
  return `${Math.max(10, Math.round(metres))} m`;
}

export interface PolylineProjection {
  snappedPoint: Coordinates;
  crossTrackMetres: number;
  segmentIndex: number;
  alongMetres: number;
  remainingMetres: number;
  progressFraction: number;
  travelledCoords: [number, number][];
  remainingCoords: [number, number][];
}

/**
 * Projects a live GPS point onto a GeoJSON [lon, lat][] polyline in local equirectangular metres,
 * splitting the active leg into travelled trail behind "You" vs active route ahead.
 */
export function projectPointOntoPolyline(
  point: Coordinates,
  coords: [number, number][]
): PolylineProjection {
  if (coords.length === 0) {
    return {
      snappedPoint: point,
      crossTrackMetres: 0,
      segmentIndex: 0,
      alongMetres: 0,
      remainingMetres: 0,
      progressFraction: 0,
      travelledCoords: [],
      remainingCoords: [[point.lon, point.lat]],
    };
  }
  if (coords.length === 1) {
    const target: Coordinates = { lat: coords[0][1], lon: coords[0][0] };
    const d = haversineMetres(point, target);
    return {
      snappedPoint: target,
      crossTrackMetres: d,
      segmentIndex: 0,
      alongMetres: 0,
      remainingMetres: d,
      progressFraction: 0,
      travelledCoords: [],
      remainingCoords: [[point.lon, point.lat], coords[0]],
    };
  }

  const cosLat = Math.max(0.45, Math.cos(toRadians(point.lat)));
  const mPerDegLat = 111_132;
  const mPerDegLon = 111_320 * cosLat;

  const segLengths: number[] = [];
  let totalLen = 0;
  for (let i = 0; i < coords.length - 1; i++) {
    const dx = (coords[i + 1][0] - coords[i][0]) * mPerDegLon;
    const dy = (coords[i + 1][1] - coords[i][1]) * mPerDegLat;
    const len = Math.sqrt(dx * dx + dy * dy);
    segLengths.push(len);
    totalLen += len;
  }

  let bestDistSq = Infinity;
  let bestSegIdx = 0;
  let bestT = 0;
  let bestSnap: Coordinates = { lat: coords[0][1], lon: coords[0][0] };

  const px = point.lon * mPerDegLon;
  const py = point.lat * mPerDegLat;

  for (let i = 0; i < coords.length - 1; i++) {
    const ax = coords[i][0] * mPerDegLon;
    const ay = coords[i][1] * mPerDegLat;
    const bx = coords[i + 1][0] * mPerDegLon;
    const by = coords[i + 1][1] * mPerDegLat;
    const vx = bx - ax;
    const vy = by - ay;
    const lenSq = vx * vx + vy * vy;
    const t =
      lenSq > 1e-6
        ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / lenSq))
        : 0;
    const sx = ax + vx * t;
    const sy = ay + vy * t;
    const distSq = (px - sx) * (px - sx) + (py - sy) * (py - sy);
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestSegIdx = i;
      bestT = t;
      bestSnap = {
        lon: coords[i][0] + (coords[i + 1][0] - coords[i][0]) * t,
        lat: coords[i][1] + (coords[i + 1][1] - coords[i][1]) * t,
      };
    }
  }

  let along = 0;
  for (let i = 0; i < bestSegIdx; i++) along += segLengths[i];
  along += segLengths[bestSegIdx] * bestT;

  const remainingOnLine = Math.max(0, totalLen - along);
  const crossTrack = Math.round(Math.sqrt(bestDistSq));
  const frac = totalLen > 5 ? Math.max(0, Math.min(1, along / totalLen)) : 0;

  const travelled: [number, number][] = [];
  for (let i = 0; i <= bestSegIdx; i++) travelled.push(coords[i]);
  const lastTrav = travelled[travelled.length - 1];
  if (!lastTrav || haversineMetres({ lat: lastTrav[1], lon: lastTrav[0] }, bestSnap) >= 4) {
    travelled.push([bestSnap.lon, bestSnap.lat]);
  }

  const remaining: [number, number][] = [];
  if (crossTrack >= 8 && crossTrack <= 135) {
    remaining.push([point.lon, point.lat]);
  }
  remaining.push([bestSnap.lon, bestSnap.lat]);
  for (let i = bestSegIdx + 1; i < coords.length; i++) {
    const prev = remaining[remaining.length - 1];
    if (
      haversineMetres({ lat: prev[1], lon: prev[0] }, { lat: coords[i][1], lon: coords[i][0] }) >= 4 ||
      i === coords.length - 1
    ) {
      remaining.push(coords[i]);
    }
  }

  const directLead = crossTrack <= 135 ? crossTrack : 0;
  return {
    snappedPoint: bestSnap,
    crossTrackMetres: crossTrack,
    segmentIndex: bestSegIdx,
    alongMetres: Math.round(along),
    remainingMetres: Math.round(remainingOnLine + directLead * 0.4),
    progressFraction: frac,
    travelledCoords: travelled,
    remainingCoords: remaining,
  };
}

function countRemainingStopsForLeg(leg: JourneyLeg, alongMetres: number): number {
  if (!leg.intermediateStops.length || leg.geometry.coordinates.length < 2) {
    return leg.intermediateStops.length + 1;
  }
  const ahead = leg.intermediateStops.filter((stop) => {
    if (!stop.coordinates) return true;
    return projectPointOntoPolyline(stop.coordinates, leg.geometry.coordinates).alongMetres > alongMetres + 35;
  }).length;
  return Math.max(1, ahead + 1);
}

export const GPS_MAX_TRUSTED_ACCURACY_METRES = 45;
export const GPS_HIGH_CONFIDENCE_ACCURACY_METRES = 35;

/**
 * Resolves the active upcoming walking turn step from the user's progress along the leg.
 */
export function resolveActiveWalkStepIndex(
  leg: JourneyLeg,
  gps: Coordinates,
  alongMetres: number
): number | undefined {
  const steps = leg.walkSteps;
  if (!steps || steps.length === 0) return undefined;

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    const cum = step.cumulativeDistanceMetres;
    if (typeof cum === 'number' && cum > alongMetres + 14) {
      return i;
    }
    if (step.coordinates && i < steps.length - 1) {
      const nextStep = steps[i + 1];
      if (nextStep.coordinates) {
        const dHere = haversineMetres(gps, step.coordinates);
        const dNext = haversineMetres(gps, nextStep.coordinates);
        if (dHere <= dNext && dHere <= 45) return i;
      }
    }
  }
  return steps.length - 1;
}

export interface LiveProgressDecision {
  nextProgress: JourneyProgress;
  phaseOrLegChanged: boolean;
  autoFinished: boolean;
  triggerOffRouteReplan: boolean;
}

/**
 * Evaluates every 5–10s live GPS reading against the active journey:
 * - Rejects noisy urban-canyon fixes (accuracy > 45m) from triggering false stage jumps or off-route reroutes
 * - Splits travelled vs remaining route, updates remaining metres, stops, and active walking turn step
 * - Auto-advances stages on high-confidence proximity, and flags persistent off-route deviations
 */
export function evaluateLiveGpsProgress(
  journey: Journey,
  progress: JourneyProgress,
  gps: Coordinates & { accuracy?: number; speedMps?: number; headingDeg?: number }
): LiveProgressDecision {
  const leg = journey.legs[progress.currentLegIndex];
  const accuracy =
    typeof gps.accuracy === 'number' && Number.isFinite(gps.accuracy) && gps.accuracy > 0
      ? Math.round(gps.accuracy)
      : 15;
  const gpsStamp = {
    lat: gps.lat,
    lon: gps.lon,
    accuracy,
    timestamp: Date.now(),
    ...(typeof gps.speedMps === 'number' && Number.isFinite(gps.speedMps) ? { speedMps: gps.speedMps } : {}),
    ...(typeof gps.headingDeg === 'number' && Number.isFinite(gps.headingDeg) ? { headingDeg: gps.headingDeg } : {}),
  };
  if (!leg) {
    return {
      nextProgress: { ...progress, lastKnownGps: gpsStamp, gpsLowAccuracy: accuracy > GPS_MAX_TRUSTED_ACCURACY_METRES },
      phaseOrLegChanged: false,
      autoFinished: false,
      triggerOffRouteReplan: false,
    };
  }

  // Urban-canyon noise rejection: keep the coarse GPS stamp for display,
  // but never auto-advance stages or accumulate off-route strikes on >45m error circles.
  if (accuracy > GPS_MAX_TRUSTED_ACCURACY_METRES) {
    return {
      nextProgress: {
        ...progress,
        lastKnownGps: gpsStamp,
        gpsLowAccuracy: true,
      },
      phaseOrLegChanged: false,
      autoFinished: false,
      triggerOffRouteReplan: false,
    };
  }

  const highConfidence = accuracy <= GPS_HIGH_CONFIDENCE_ACCURACY_METRES;
  const nextLeg = journey.legs[progress.currentLegIndex + 1];
  const isLastLeg = progress.currentLegIndex >= journey.legs.length - 1;
  const legCoords = leg.geometry.coordinates;
  const proj = projectPointOntoPolyline(gps, legCoords);
  const legEndCoord = legCoords[legCoords.length - 1];
  const distToLegEnd = legEndCoord
    ? haversineMetres(gps, { lat: legEndCoord[1], lon: legEndCoord[0] })
    : proj.remainingMetres;
  const activeWalkStepIndex =
    leg.mode === 'walking' ? resolveActiveWalkStepIndex(leg, gps, proj.alongMetres) : undefined;

  // 1. Check final destination arrival (requires high-confidence fix)
  const finalCoord = journey.geometry.coordinates[journey.geometry.coordinates.length - 1];
  const finalPt = finalCoord
    ? { lat: finalCoord[1], lon: finalCoord[0] }
    : journey.destination.coordinates;
  if (highConfidence && isLastLeg && finalPt && haversineMetres(gps, finalPt) <= 45) {
    return {
      nextProgress: {
        ...progress,
        phase: 'completed',
        completedAt: new Date().toISOString(),
        lastKnownGps: gpsStamp,
        snappedPoint: finalPt,
        legProgressFraction: 1,
        liveRemainingMetres: 0,
        offRouteStrikes: 0,
        gpsLowAccuracy: false,
      },
      phaseOrLegChanged: true,
      autoFinished: true,
      triggerOffRouteReplan: false,
    };
  }

  // 2. Check automatic phase/leg advancement (high-confidence fixes only)
  if (highConfidence && (progress.phase === 'walking_leg' || progress.phase === 'walk_to_stop')) {
    if (distToLegEnd <= 45) {
      if (!nextLeg) {
        return {
          nextProgress: {
            ...progress,
            phase: 'completed',
            completedAt: new Date().toISOString(),
            lastKnownGps: gpsStamp,
            legProgressFraction: 1,
            liveRemainingMetres: 0,
            gpsLowAccuracy: false,
          },
          phaseOrLegChanged: true,
          autoFinished: true,
          triggerOffRouteReplan: false,
        };
      }
      const nextProj = projectPointOntoPolyline(gps, nextLeg.geometry.coordinates);
      return {
        nextProgress: {
          ...progress,
          currentLegIndex: progress.currentLegIndex + 1,
          completedLegIndices: [...new Set([...progress.completedLegIndices, progress.currentLegIndex])],
          phase: nextLeg.mode === 'walking' ? 'walking_leg' : 'wait_to_board',
          lastKnownGps: gpsStamp,
          snappedPoint: nextProj.snappedPoint,
          travelledLegCoords: [],
          remainingLegCoords: nextProj.remainingCoords,
          liveRemainingMetres: nextProj.remainingMetres,
          liveRemainingStops: nextLeg.mode !== 'walking' ? nextLeg.intermediateStops.length + 1 : undefined,
          activeWalkStepIndex: nextLeg.mode === 'walking' ? 0 : undefined,
          legProgressFraction: 0,
          offRouteStrikes: 0,
          gpsLowAccuracy: false,
          legBoardedAt: undefined,
          confirmedStopIndex: undefined,
          confirmedStopAt: undefined,
          positionSource: undefined,
        },
        phaseOrLegChanged: true,
        autoFinished: false,
        triggerOffRouteReplan: false,
      };
    }

    if (nextLeg && nextLeg.mode !== 'walking' && nextLeg.geometry.coordinates.length >= 2) {
      const nextProj = projectPointOntoPolyline(gps, nextLeg.geometry.coordinates);
      const boardingThresholdAlong = (gps.speedMps ?? 0) >= 3.0 ? 90 : 125;
      if (nextProj.crossTrackMetres <= 50 && nextProj.alongMetres >= boardingThresholdAlong) {
        return {
          nextProgress: {
            ...progress,
            currentLegIndex: progress.currentLegIndex + 1,
            completedLegIndices: [...new Set([...progress.completedLegIndices, progress.currentLegIndex])],
            phase: 'in_transit',
            lastKnownGps: gpsStamp,
            snappedPoint: nextProj.snappedPoint,
            travelledLegCoords: nextProj.travelledCoords,
            remainingLegCoords: nextProj.remainingCoords,
            liveRemainingMetres: nextProj.remainingMetres,
            liveRemainingStops: countRemainingStopsForLeg(nextLeg, nextProj.alongMetres),
            activeWalkStepIndex: undefined,
            legProgressFraction: nextProj.progressFraction,
            offRouteStrikes: 0,
            gpsLowAccuracy: false,
            legBoardedAt: gpsStamp.timestamp,
            confirmedStopIndex: undefined,
            confirmedStopAt: undefined,
            positionSource: 'gps',
          },
          phaseOrLegChanged: true,
          autoFinished: false,
          triggerOffRouteReplan: false,
        };
      }
    }
  } else if (highConfidence && progress.phase === 'wait_to_board') {
    const boardingThresholdAlong = (gps.speedMps ?? 0) >= 3.0 ? 85 : 120;
    if (proj.crossTrackMetres <= 65 && proj.alongMetres >= boardingThresholdAlong) {
      return {
        nextProgress: {
          ...progress,
          phase: 'in_transit',
          lastKnownGps: gpsStamp,
          snappedPoint: proj.snappedPoint,
          travelledLegCoords: proj.travelledCoords,
          remainingLegCoords: proj.remainingCoords,
          liveRemainingMetres: proj.remainingMetres,
          liveRemainingStops: countRemainingStopsForLeg(leg, proj.alongMetres),
          activeWalkStepIndex: undefined,
          legProgressFraction: proj.progressFraction,
          offRouteStrikes: 0,
          gpsLowAccuracy: false,
          legBoardedAt: gpsStamp.timestamp,
          confirmedStopIndex: undefined,
          confirmedStopAt: undefined,
          positionSource: 'gps',
        },
        phaseOrLegChanged: true,
        autoFinished: false,
        triggerOffRouteReplan: false,
      };
    }
  } else if (highConfidence && progress.phase === 'in_transit') {
    if (distToLegEnd <= 65) {
      if (!nextLeg) {
        return {
          nextProgress: {
            ...progress,
            phase: 'completed',
            completedAt: new Date().toISOString(),
            lastKnownGps: gpsStamp,
            legProgressFraction: 1,
            liveRemainingMetres: 0,
            gpsLowAccuracy: false,
          },
          phaseOrLegChanged: true,
          autoFinished: true,
          triggerOffRouteReplan: false,
        };
      }
      const nextProj = projectPointOntoPolyline(gps, nextLeg.geometry.coordinates);
      return {
        nextProgress: {
          ...progress,
          currentLegIndex: progress.currentLegIndex + 1,
          completedLegIndices: [...new Set([...progress.completedLegIndices, progress.currentLegIndex])],
          phase: nextLeg.mode === 'walking' ? 'walking_leg' : 'wait_to_board',
          lastKnownGps: gpsStamp,
          snappedPoint: nextProj.snappedPoint,
          travelledLegCoords: [],
          remainingLegCoords: nextProj.remainingCoords,
          liveRemainingMetres: nextProj.remainingMetres,
          liveRemainingStops: nextLeg.mode !== 'walking' ? nextLeg.intermediateStops.length + 1 : undefined,
          activeWalkStepIndex: nextLeg.mode === 'walking' ? 0 : undefined,
          legProgressFraction: 0,
          offRouteStrikes: 0,
          gpsLowAccuracy: false,
          legBoardedAt: undefined,
          confirmedStopIndex: undefined,
          confirmedStopAt: undefined,
          positionSource: undefined,
        },
        phaseOrLegChanged: true,
        autoFinished: false,
        triggerOffRouteReplan: false,
      };
    }
  }

  // 3. Accuracy-buffered persistent off-route deviation strikes
  const boardCoord = legCoords[0];
  const distToBoard = boardCoord
    ? haversineMetres(gps, { lat: boardCoord[1], lon: boardCoord[0] })
    : 0;
  const accuracyBuffer = Math.round(accuracy * 0.5);
  const isOffRoute = highConfidence
    ? progress.phase === 'walking_leg' || progress.phase === 'walk_to_stop'
      ? proj.crossTrackMetres > 145 + accuracyBuffer
      : progress.phase === 'wait_to_board'
        ? distToBoard > 190 + accuracyBuffer && proj.crossTrackMetres > 160 + accuracyBuffer
        : progress.phase === 'in_transit'
          ? proj.crossTrackMetres > 350 + accuracyBuffer
          : false
    : false;

  const nextStrikes = isOffRoute ? (progress.offRouteStrikes ?? 0) + 1 : 0;

  return {
    nextProgress: {
      ...progress,
      lastKnownGps: gpsStamp,
      snappedPoint: proj.snappedPoint,
      travelledLegCoords: progress.phase === 'wait_to_board' ? [] : proj.travelledCoords,
      remainingLegCoords: proj.remainingCoords,
      liveRemainingMetres: progress.phase === 'wait_to_board' ? distToBoard : proj.remainingMetres,
      liveRemainingStops:
        leg.mode !== 'walking' ? countRemainingStopsForLeg(leg, proj.alongMetres) : undefined,
      activeWalkStepIndex,
      legProgressFraction: progress.phase === 'wait_to_board' ? 0 : proj.progressFraction,
      offRouteStrikes: nextStrikes,
      gpsLowAccuracy: false,
    },
    phaseOrLegChanged: false,
    autoFinished: false,
    triggerOffRouteReplan: nextStrikes >= 2,
  };
}
