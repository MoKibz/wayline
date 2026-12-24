import { MONITORING_CONFIG } from './constants';
import { formatStopDisplayName, normalizeStopId } from './disruptions';
import { distanceToGeometryMetres, haversineMetres, isValidCoordinates } from './geo';
import { isTransitLeg } from './scoring';
import type {
  Coordinates,
  Journey,
  JourneyLeg,
  JourneyProgress,
  JourneyStagePhase,
  Location,
  ManualConfirmationAction,
  RerouteReason,
  RerouteResult,
} from './types';

/**
 * Formats a crystal-clear immediate next action instruction for the traveller.
 */
export function buildNextActionInstruction(
  journey: Journey,
  progress?: JourneyProgress
): {
  headline: string;
  subline: string;
  thenText?: string;
  currentLeg: JourneyLeg | null;
} {
  const idx = progress?.currentLegIndex ?? 0;
  const leg = journey.legs[idx] ?? null;
  if (!leg) {
    return {
      headline: `Arrive at ${journey.destination.name}`,
      subline: 'Journey complete',
      currentLeg: null,
    };
  }

  const nextLeg = journey.legs[idx + 1];
  const phase = progress?.phase ?? (leg.mode === 'walking' ? 'walking_leg' : 'wait_to_board');

  if (leg.mode === 'walking') {
    const distPart = leg.distanceMetres ? ` · ${Math.round(leg.distanceMetres)} metres` : '';
    const targetName = nextLeg?.boardingStop
      ? formatStopDisplayName(nextLeg.boardingStop)
      : leg.endLocation.name;
    const thenText = nextLeg
      ? formatTransitStepSummary(nextLeg)
      : `Arrive at ${journey.destination.name}`;

    return {
      headline: `Walk to ${targetName}`,
      subline: `${leg.estimatedDurationMinutes} min${distPart}`,
      thenText,
      currentLeg: leg,
    };
  }

  // Transit leg
  const boardName = leg.boardingStop
    ? formatStopDisplayName(leg.boardingStop)
    : leg.startLocation.name;
  const alightName = leg.alightingStop
    ? formatStopDisplayName(leg.alightingStop)
    : leg.endLocation.name;

  if (phase === 'wait_to_board' || phase === 'walk_to_stop') {
    return {
      headline: formatTransitStepSummary(leg),
      subline: `Board at ${boardName}`,
      thenText: `Get off at ${alightName}`,
      currentLeg: leg,
    };
  }

  return {
    headline: `Stay on ${formatServiceTitle(leg)}`,
    subline: `Get off at ${alightName}`,
    thenText: nextLeg ? formatLegBrief(nextLeg) : `Arrive at ${journey.destination.name}`,
    currentLeg: leg,
  };
}

export function formatServiceTitle(leg: JourneyLeg): string {
  if (leg.mode === 'public-bus') {
    const num = (leg.serviceId || leg.serviceName).toUpperCase();
    return num.startsWith('BUS ') ? num : `Bus ${num}`;
  }
  return leg.serviceName;
}

export function formatTransitStepSummary(leg: JourneyLeg): string {
  const service = formatServiceTitle(leg);
  const towards =
    leg.towards && !/^(towards|to)\s/i.test(leg.towards)
      ? ` towards ${leg.towards}`
      : leg.towards
        ? ` ${leg.towards}`
        : ` to ${leg.alightingStop ? formatStopDisplayName(leg.alightingStop) : leg.endLocation.name}`;
  return `Take ${service}${towards}`;
}

function formatLegBrief(leg: JourneyLeg): string {
  if (leg.mode === 'walking') {
    return `Walk ${leg.estimatedDurationMinutes} min to ${leg.endLocation.name}`;
  }
  return formatTransitStepSummary(leg);
}

/**
 * Advances journey progress deterministically in response to an explicit traveller confirmation.
 * Note: Never automatically assumes underground boarding/alighting from elapsed clock time alone!
 */
export function applyManualConfirmation(
  journey: Journey,
  progress: JourneyProgress,
  action: ManualConfirmationAction,
  nowIso = new Date().toISOString()
): JourneyProgress {
  const idx = progress.currentLegIndex;
  const leg = journey.legs[idx];
  const nextLeg = journey.legs[idx + 1];
  const nextConfirmations = [
    ...progress.confirmations,
    { legIndex: idx, action, timestamp: nowIso },
  ];

  if (!leg || action === 'arrived_destination') {
    return {
      ...progress,
      currentLegIndex: journey.legs.length - 1,
      phase: 'completed',
      completedLegIndices: journey.legs.map((_, i) => i),
      completedAt: nowIso,
      confirmations: nextConfirmations,
    };
  }

  if (action === 'completed_walk') {
    if (!nextLeg) {
      return {
        ...progress,
        phase: 'completed',
        completedLegIndices: [...new Set([...progress.completedLegIndices, idx])],
        completedAt: nowIso,
        confirmations: nextConfirmations,
      };
    }
    return {
      ...progress,
      currentLegIndex: idx + 1,
      phase: isTransitLeg(nextLeg) ? 'wait_to_board' : 'walking_leg',
      completedLegIndices: [...new Set([...progress.completedLegIndices, idx])],
      travelledLegCoords: undefined,
      remainingLegCoords: undefined,
      legProgressFraction: 0,
      legBoardedAt: undefined,
      confirmedStopIndex: undefined,
      confirmedStopAt: undefined,
      positionSource: undefined,
      lastConfirmedStop: nextLeg.boardingStop
        ? {
            id: normalizeStopId(nextLeg.boardingStop) || nextLeg.startLocation.id,
            name: formatStopDisplayName(nextLeg.boardingStop),
            type: nextLeg.mode === 'public-bus' ? 'bus_stop' : 'station',
            coordinates: nextLeg.boardingStop.coordinates,
          }
        : nextLeg.startLocation,
      confirmations: nextConfirmations,
    };
  }

  if (action === 'arrived_at_stop') {
    // If user is currently on a walking leg leading to a transit leg, move to transit leg wait_to_board
    if (leg.mode === 'walking' && nextLeg && isTransitLeg(nextLeg)) {
      return {
        ...progress,
        currentLegIndex: idx + 1,
        phase: 'wait_to_board',
        completedLegIndices: [...new Set([...progress.completedLegIndices, idx])],
        travelledLegCoords: undefined,
        remainingLegCoords: nextLeg.geometry.coordinates,
        legProgressFraction: 0,
        legBoardedAt: undefined,
        confirmedStopIndex: undefined,
        confirmedStopAt: undefined,
        positionSource: undefined,
        lastConfirmedStop: nextLeg.boardingStop
          ? {
              id: normalizeStopId(nextLeg.boardingStop) || nextLeg.startLocation.id,
              name: formatStopDisplayName(nextLeg.boardingStop),
              type: nextLeg.mode === 'public-bus' ? 'bus_stop' : 'station',
              coordinates: nextLeg.boardingStop.coordinates,
            }
          : nextLeg.startLocation,
        confirmations: nextConfirmations,
      };
    }
    return {
      ...progress,
      phase: 'wait_to_board',
      lastConfirmedStop: leg.boardingStop
        ? {
            id: normalizeStopId(leg.boardingStop) || leg.startLocation.id,
            name: formatStopDisplayName(leg.boardingStop),
            type: leg.mode === 'public-bus' ? 'bus_stop' : 'station',
            coordinates: leg.boardingStop.coordinates,
          }
        : leg.startLocation,
      confirmations: nextConfirmations,
    };
  }

  if (action === 'boarded_service') {
    const nowMs = Date.parse(nowIso) || Date.now();
    return {
      ...progress,
      phase: 'in_transit',
      legBoardedAt: nowMs,
      confirmedStopIndex: undefined,
      confirmedStopAt: undefined,
      legProgressFraction: 0,
      travelledLegCoords: undefined,
      remainingLegCoords: leg.geometry.coordinates,
      lastConfirmedStop: leg.boardingStop
        ? {
            id: normalizeStopId(leg.boardingStop) || leg.startLocation.id,
            name: formatStopDisplayName(leg.boardingStop),
            type: leg.mode === 'public-bus' ? 'bus_stop' : 'station',
            coordinates: leg.boardingStop.coordinates,
          }
        : leg.startLocation,
      confirmations: nextConfirmations,
    };
  }

  if (action === 'alighted_service') {
    const alightedLocation: Location = leg.alightingStop
      ? {
          id: normalizeStopId(leg.alightingStop) || leg.endLocation.id,
          name: formatStopDisplayName(leg.alightingStop),
          type: leg.mode === 'public-bus' ? 'bus_stop' : 'station',
          coordinates: leg.alightingStop.coordinates,
        }
      : leg.endLocation;

    if (!nextLeg) {
      return {
        ...progress,
        phase: 'completed',
        completedLegIndices: [...new Set([...progress.completedLegIndices, idx])],
        lastConfirmedStop: alightedLocation,
        completedAt: nowIso,
        confirmations: nextConfirmations,
      };
    }

    const nextPhase: JourneyStagePhase = isTransitLeg(nextLeg) ? 'wait_to_board' : 'walking_leg';
    return {
      ...progress,
      currentLegIndex: idx + 1,
      phase: nextPhase,
      completedLegIndices: [...new Set([...progress.completedLegIndices, idx])],
      travelledLegCoords: undefined,
      remainingLegCoords: nextLeg.geometry.coordinates,
      legProgressFraction: 0,
      liveRemainingStops: isTransitLeg(nextLeg) ? nextLeg.intermediateStops.length + 1 : undefined,
      legBoardedAt: undefined,
      confirmedStopIndex: undefined,
      confirmedStopAt: undefined,
      positionSource: undefined,
      lastConfirmedStop: alightedLocation,
      confirmations: nextConfirmations,
    };
  }

  return progress;
}

/**
 * Determines the practical origin for replanning an active journey (Section 15):
 * If the user is currently travelling ON a train or bus ('in_transit'), uses the next
 * practical upcoming alighting stop along that service rather than raw mid-ride coordinates!
 */
export function resolveReplanOrigin(
  journey: Journey,
  progress: JourneyProgress,
  freshGps?: Coordinates & { accuracy?: number }
): Location {
  const currentLeg = journey.legs[progress.currentLegIndex];

  if (currentLeg && isTransitLeg(currentLeg) && progress.phase === 'in_transit') {
    const upcomingStops = [
      ...currentLeg.intermediateStops,
      ...(currentLeg.alightingStop ? [currentLeg.alightingStop] : []),
    ].filter((s) => s.status?.category !== 'reported_closure');

    if (freshGps && isValidCoordinates(freshGps) && (freshGps.accuracy ?? 50) <= 250 && upcomingStops.length > 0) {
      // Find closest upcoming stop in the remaining sequence
      let bestStop = upcomingStops[0];
      let bestDist = Infinity;
      for (const stop of upcomingStops) {
        if (!isValidCoordinates(stop.coordinates)) continue;
        const d = haversineMetres(freshGps, stop.coordinates);
        if (d < bestDist) {
          bestDist = d;
          bestStop = stop;
        }
      }
      const stopIdx = upcomingStops.indexOf(bestStop);
      // Pick the stop ahead so the traveller has time to alight
      const practicalStop = upcomingStops[Math.min(upcomingStops.length - 1, stopIdx + 1)] || bestStop;
      return {
        id:
          normalizeStopId(practicalStop) ||
          (isValidCoordinates(practicalStop.coordinates)
            ? `${practicalStop.coordinates.lat.toFixed(6)},${practicalStop.coordinates.lon.toFixed(6)}`
            : currentLeg.endLocation.id),
        name: formatStopDisplayName(practicalStop),
        type: currentLeg.mode === 'public-bus' ? 'bus_stop' : 'station',
        coordinates: practicalStop.coordinates,
      };
    }

    // Without reliable GPS (e.g. Underground tunnel), use the first intermediate stop or planned alighting stop
    const fallbackStop = upcomingStops[0] || currentLeg.alightingStop;
    if (fallbackStop) {
      return {
        id:
          normalizeStopId(fallbackStop) ||
          (isValidCoordinates(fallbackStop.coordinates)
            ? `${fallbackStop.coordinates.lat.toFixed(6)},${fallbackStop.coordinates.lon.toFixed(6)}`
            : currentLeg.endLocation.id),
        name: formatStopDisplayName(fallbackStop),
        type: currentLeg.mode === 'public-bus' ? 'bus_stop' : 'station',
        coordinates: fallbackStop.coordinates,
      };
    }
  }

  // Not inside a moving transit vehicle: prefer accurate live GPS if permitted
  if (freshGps && isValidCoordinates(freshGps) && (freshGps.accuracy ?? 50) <= 180) {
    return {
      id: `${freshGps.lat.toFixed(6)},${freshGps.lon.toFixed(6)}`,
      name: 'Current location',
      type: 'gps',
      coordinates: { lat: freshGps.lat, lon: freshGps.lon },
    };
  }

  if (progress.lastConfirmedStop) {
    return progress.lastConfirmedStop;
  }

  return currentLeg?.startLocation || journey.origin;
}

/**
 * Checks whether a GPS update indicates the traveller has deviated meaningfully off-route.
 */
export function detectRouteDeviation(
  journey: Journey,
  progress: JourneyProgress,
  gps: Coordinates & { accuracy?: number }
): boolean {
  if (!isValidCoordinates(gps) || (gps.accuracy ?? 999) > 150) return false;
  if (progress.phase === 'in_transit') {
    // Underground/tunnel rail GPS jumps are unreliable; check surface modes (bus, tram, walk)
    const leg = journey.legs[progress.currentLegIndex];
    if (
      leg &&
      (leg.mode === 'tube' ||
        leg.mode === 'elizabeth-line' ||
        leg.mode === 'dlr' ||
        leg.mode === 'overground')
    ) {
      return false;
    }
  }
  const remainingLegs = journey.legs.slice(progress.currentLegIndex);
  if (!remainingLegs.length) return false;
  const minDist = Math.min(
    ...remainingLegs.map((leg) => distanceToGeometryMetres(gps, leg.geometry))
  );
  return minDist > MONITORING_CONFIG.offRouteDeviationMetres;
}

/**
 * Evaluates an active journey against freshly checked remaining-route status & replacement candidates,
 * enforcing cooldown periods and thresholds to avoid oscillation between similar routes.
 */
export function evaluateRerouteDecision(params: {
  currentJourney: Journey;
  refreshedCurrent: Journey | null;
  bestReplacement: Journey | null;
  progress: JourneyProgress;
  explicitReason?: RerouteReason;
  lastReroutedAt: string | null;
  nowMs?: number;
  suggestedWiderModes?: Journey['legs'][number]['mode'][];
}): RerouteResult | null {
  const {
    currentJourney,
    refreshedCurrent,
    bestReplacement,
    progress,
    explicitReason,
    lastReroutedAt,
    nowMs = Date.now(),
    suggestedWiderModes,
  } = params;

  const evaluatedCurrent = refreshedCurrent || currentJourney;
  const remainingLegs = evaluatedCurrent.legs.slice(progress.currentLegIndex);
  const blockingDisruption = remainingLegs
    .flatMap((l) => l.disruptions)
    .find((d) => d.blocksLeg);
  const currentIsBlocked = Boolean(blockingDisruption) || remainingLegs.some((l) => l.isBlocked);

  const inCooldown =
    Boolean(lastReroutedAt) &&
    nowMs - Date.parse(lastReroutedAt!) < MONITORING_CONFIG.rerouteCooldownMs;

  // Determine if reassessment is warranted
  let reason: RerouteReason | null = explicitReason || null;

  if (!reason && currentIsBlocked) {
    if (blockingDisruption?.scope === 'bus_stop_closure') {
      reason = 'stop_closed';
    } else if (
      blockingDisruption?.scope === 'full_station_closure' ||
      blockingDisruption?.scope === 'entrance_or_interchange_restriction' ||
      blockingDisruption?.scope === 'step_free_unavailable'
    ) {
      reason = 'station_inaccessible';
    } else {
      reason = 'service_suspended';
    }
  }

  // Non-blocking major delay check (respects cooldown + meaningful time gain threshold)
  if (!reason && !inCooldown && bestReplacement && bestReplacement.id !== currentJourney.id) {
    const hasMajorDelay = remainingLegs.some((l) =>
      l.disruptions.some((d) => d.severity === 'major')
    );
    const currentArriveMs = Date.parse(evaluatedCurrent.estimatedArrivalTime);
    const replacementArriveMs = Date.parse(bestReplacement.estimatedArrivalTime);
    const timeSavedMs = currentArriveMs - replacementArriveMs;

    if (
      hasMajorDelay &&
      Number.isFinite(timeSavedMs) &&
      timeSavedMs >= MONITORING_CONFIG.meaningfulImprovementMs
    ) {
      reason = 'major_delay';
    }
  }

  if (!reason) return null;

  // If no usable replacement exists
  if (!bestReplacement || bestReplacement.isBlocked) {
    return {
      triggered: true,
      reason,
      headline: 'Disruption detected on your route',
      explanation:
        blockingDisruption?.plainExplanation ||
        'A disruption is affecting your planned service and no automatic replacement matched your current transport filters.',
      nextAction:
        suggestedWiderModes && suggestedWiderModes.length > 0
          ? 'Allow additional transport modes or check nearby staff advice.'
          : 'Review manual options or adjust your transport preferences.',
      previousJourney: evaluatedCurrent,
      replacementJourney: null,
      durationDeltaMinutes: null,
      occurredAt: new Date(nowMs).toISOString(),
      recoveryFailed: true,
      suggestedWiderModes,
    };
  }

  // Avoid switching to the exact same route unless manually requested
  if (bestReplacement.id === currentJourney.id && reason !== 'manual_request' && reason !== 'missed_stop') {
    return null;
  }

  const nextStep = buildNextActionInstruction(bestReplacement);
  const deltaMinutes =
    bestReplacement.estimatedDurationMinutes - currentJourney.estimatedDurationMinutes;

  const explanationByReason: Record<RerouteReason, string> = {
    stop_closed:
      blockingDisruption?.plainExplanation ||
      'A bus stop ahead on your journey has been reported closed. Wayline found an open alternative.',
    station_inaccessible:
      blockingDisruption?.plainExplanation ||
      'A required station ahead is currently closed or inaccessible. We routed around it.',
    service_suspended:
      blockingDisruption?.plainExplanation ||
      'Your planned service has been suspended. Wayline has calculated an active replacement route.',
    major_delay:
      'Severe delays are affecting your current line. This replacement route gets you there faster.',
    missed_stop: 'Your route has been recalculated from your updated position.',
    deviation_detected: 'You moved away from the planned path, so we updated your directions.',
    manual_request: 'Here is the best updated route from your current position.',
  };

  return {
    triggered: true,
    reason,
    headline: 'Your route has changed',
    explanation: explanationByReason[reason],
    nextAction: `${nextStep.headline} (${nextStep.subline})`,
    previousJourney: evaluatedCurrent,
    replacementJourney: bestReplacement,
    durationDeltaMinutes: deltaMinutes,
    occurredAt: new Date(nowMs).toISOString(),
    recoveryFailed: false,
  };
}
