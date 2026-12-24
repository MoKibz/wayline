import { MODE_LABELS, RAIL_MODES } from './constants';
import type {
  AlternativeComparison,
  Journey,
  JourneyLeg,
  JourneyPreferences,
  TransportMode,
} from './types';

export function isTransitLeg(leg: Pick<JourneyLeg, 'mode'>): boolean {
  return leg.mode !== 'walking' && leg.mode !== 'cycle';
}

/**
 * Counts actual traversed stops on a transit leg without double-counting boarding/alighting stops
 * that TfL frequently includes inside `leg.path.stopPoints`.
 */
export function countLegStops(leg: JourneyLeg): number {
  if (!isTransitLeg(leg)) return 0;
  const boardId = (leg.boardingStopId || leg.boardingStop?.naptanId || leg.boardingStop?.id || '').toUpperCase();
  const alightId = (leg.alightingStopId || leg.alightingStop?.naptanId || leg.alightingStop?.id || '').toUpperCase();
  const strictlyIntermediate = leg.intermediateStops.filter((s) => {
    const sid = (s.naptanId || s.id || '').toUpperCase();
    if (!sid) return true;
    return sid !== boardId && sid !== alightId;
  });
  return strictlyIntermediate.length + 1;
}

/**
 * Identifies trivial 1-stop / ultra-short transit micro-hops (e.g. boarding a bus for 1 stop / 1 min
 * instead of walking 2 extra minutes).
 */
export function isTrivialMicroHopLeg(leg: JourneyLeg): boolean {
  if (!isTransitLeg(leg)) return false;
  const stops = countLegStops(leg);
  const dur = leg.estimatedDurationMinutes;
  if (leg.mode === 'public-bus') {
    return (stops <= 1 && dur <= 3) || (stops === 2 && dur <= 2);
  }
  return stops <= 1 && dur <= 2;
}

export function hasTrivialMicroHop(journey: Journey): boolean {
  return journey.legs.some(isTrivialMicroHopLeg);
}

/**
 * Resolves the effective set of permitted transit modes from the user's preference profile
 * and optional mode filter toggles. Walking is always permitted as connector segments.
 */
export function resolveAllowedTransitModes(preferences: JourneyPreferences): Set<TransportMode> | null {
  if (preferences.profile === 'bus-only') {
    return new Set<TransportMode>(['public-bus']);
  }
  if (preferences.profile === 'rail-only') {
    const railSet = new Set<TransportMode>(RAIL_MODES);
    if (preferences.allowedModes.length > 0) {
      const intersection = preferences.allowedModes.filter((m) => railSet.has(m));
      if (intersection.length > 0) return new Set<TransportMode>(intersection);
    }
    return railSet;
  }
  if (preferences.allowedModes.length > 0) {
    return new Set<TransportMode>(preferences.allowedModes);
  }
  return null; // All modes permitted
}

/**
 * Checks whether a normalized journey strictly complies with the user's transport mode preferences.
 */
export function isJourneyModeEligible(journey: Journey, preferences: JourneyPreferences): boolean {
  const allowedTransit = resolveAllowedTransitModes(preferences);
  if (!allowedTransit) return true;

  return journey.legs.every((leg) => {
    if (leg.mode === 'walking') return true;
    return allowedTransit.has(leg.mode);
  });
}

export interface ScoringWeights {
  durationWeight: number;
  walkingWeight: number;
  changePenaltyMinutes: number;
  majorDisruptionRiskMinutes: number;
  warningDisruptionRiskMinutes: number;
  uncertainStopPenaltyMinutes: number;
}

const PROFILE_WEIGHTS: Record<JourneyPreferences['profile'], ScoringWeights> = {
  fastest: {
    durationWeight: 1.0,
    walkingWeight: 0.15,
    changePenaltyMinutes: 2.0,
    majorDisruptionRiskMinutes: 7.0,
    warningDisruptionRiskMinutes: 2.5,
    uncertainStopPenaltyMinutes: 1.5,
  },
  'bus-only': {
    durationWeight: 1.0,
    walkingWeight: 0.25,
    changePenaltyMinutes: 3.5,
    majorDisruptionRiskMinutes: 6.0,
    warningDisruptionRiskMinutes: 2.5,
    uncertainStopPenaltyMinutes: 2.0,
  },
  'rail-only': {
    durationWeight: 1.0,
    walkingWeight: 0.2,
    changePenaltyMinutes: 2.5,
    majorDisruptionRiskMinutes: 7.0,
    warningDisruptionRiskMinutes: 2.5,
    uncertainStopPenaltyMinutes: 1.5,
  },
  'fewest-changes': {
    durationWeight: 0.75,
    walkingWeight: 0.2,
    changePenaltyMinutes: 16.0,
    majorDisruptionRiskMinutes: 7.0,
    warningDisruptionRiskMinutes: 2.5,
    uncertainStopPenaltyMinutes: 1.5,
  },
  'least-walking': {
    durationWeight: 0.75,
    walkingWeight: 2.6,
    changePenaltyMinutes: 3.0,
    majorDisruptionRiskMinutes: 7.0,
    warningDisruptionRiskMinutes: 2.5,
    uncertainStopPenaltyMinutes: 1.5,
  },
  'step-free': {
    durationWeight: 0.85,
    walkingWeight: 0.9,
    changePenaltyMinutes: 6.0,
    majorDisruptionRiskMinutes: 8.0,
    warningDisruptionRiskMinutes: 3.0,
    uncertainStopPenaltyMinutes: 2.5,
  },
};

/**
 * Computes a deterministic route cost score (lower is better) without double-counting
 * delays already reflected in TfL's scheduled vs predicted leg durations.
 */
export function scoreJourney(journey: Journey, preferences: JourneyPreferences): number {
  const weights = PROFILE_WEIGHTS[preferences.profile];

  // Blocked journeys or step-free violations get an insurmountable penalty so they never win
  const blockedPenalty =
    journey.isBlocked || (preferences.stepFree && !journey.stepFreeCompliant) ? 100_000 : 0;

  // Check if TfL already baked delay minutes into predicted vs scheduled times
  const upstreamBakedDelay = journey.legs.some((leg) => {
    if (!leg.scheduledArrivalTime || !leg.arrivalTime) return false;
    const diff = Date.parse(leg.arrivalTime) - Date.parse(leg.scheduledArrivalTime);
    return Number.isFinite(diff) && diff >= 120_000;
  });

  // Only add disruption reliability risk when not already reflected in TfL's predicted duration
  const riskMultiplier = upstreamBakedDelay ? 0.35 : 1.0;

  let disruptionPenalty = 0;
  for (const d of journey.disruptions) {
    if (d.severity === 'major') {
      disruptionPenalty += weights.majorDisruptionRiskMinutes * riskMultiplier;
    } else if (d.severity === 'warning') {
      disruptionPenalty += weights.warningDisruptionRiskMinutes * riskMultiplier;
    }
  }

  const uncertaintyPenalty = journey.hasUncertainStops ? weights.uncertainStopPenaltyMinutes : 0;

  // Penalize trivial 1-stop / ultra-short bus or rail micro-hops and real boarding/wait friction
  // unless the user explicitly requested minimum walking or step-free accessibility.
  let microHopAndBoardingPenalty = 0;
  const respectShortHops =
    preferences.profile === 'least-walking' ||
    preferences.profile === 'step-free' ||
    preferences.stepFree;

  if (!respectShortHops) {
    const baseBoardingFriction = preferences.profile === 'bus-only' ? 0.5 : 1.5;
    for (const leg of journey.legs) {
      if (!isTransitLeg(leg)) continue;
      microHopAndBoardingPenalty += baseBoardingFriction;
      const stops = countLegStops(leg);
      const dur = leg.estimatedDurationMinutes;

      if (leg.mode === 'public-bus') {
        if (stops <= 1 && dur <= 3) {
          microHopAndBoardingPenalty += 8.0;
        } else if (stops === 2 && dur <= 3) {
          microHopAndBoardingPenalty += 4.5;
        } else if (stops <= 3 && dur <= 4) {
          microHopAndBoardingPenalty += 2.5;
        }
      } else if (stops <= 1 && dur <= 2) {
        microHopAndBoardingPenalty += 6.0;
      }
    }
  }

  return (
    blockedPenalty +
    journey.estimatedDurationMinutes * weights.durationWeight +
    journey.walkingDurationMinutes * weights.walkingWeight +
    journey.changesCount * weights.changePenaltyMinutes +
    disruptionPenalty +
    uncertaintyPenalty +
    microHopAndBoardingPenalty
  );
}

/**
 * Ranks all candidate journeys, generates truthful human-readable recommendation reasons,
 * and attaches comparison summaries to alternatives.
 */
export function rankAndExplainJourneys(
  candidates: Journey[],
  preferences: JourneyPreferences
): {
  recommended: Journey | null;
  alternatives: Journey[];
  rejectedBlocked: Journey[];
} {
  const eligible = candidates.filter((j) => isJourneyModeEligible(j, preferences));
  const scored = eligible
    .map((j) => ({
      ...j,
      score: Number(scoreJourney(j, preferences).toFixed(2)),
    }))
    .sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      const arrDiff = Date.parse(a.estimatedArrivalTime) - Date.parse(b.estimatedArrivalTime);
      if (Number.isFinite(arrDiff) && arrDiff !== 0) return arrDiff;
      return a.changesCount - b.changesCount;
    });

  const usable = scored.filter(
    (j) => !j.isBlocked && (!preferences.stepFree || j.stepFreeCompliant)
  );
  const rejectedBlocked = scored.filter(
    (j) => j.isBlocked || (preferences.stepFree && !j.stepFreeCompliant)
  );

  if (usable.length === 0) {
    return {
      recommended: null,
      alternatives: [],
      rejectedBlocked,
    };
  }

  const winner = usable[0];
  const others = usable.slice(1);

  const reasons: string[] = [];

  // Explain avoided closures/suspensions if other candidates were blocked!
  const avoidedBusClosure = rejectedBlocked.some((b) =>
    b.disruptions.some((d) => d.scope === 'bus_stop_closure' && d.blocksLeg)
  );
  const avoidedSuspension = rejectedBlocked.some((b) =>
    b.disruptions.some(
      (d) =>
        (d.scope === 'line_suspended' ||
          d.scope === 'full_station_closure' ||
          d.scope === 'trains_non_stopping' ||
          d.scope === 'industrial_action') &&
        d.blocksLeg
    )
  );

  if (avoidedBusClosure) {
    reasons.push('Avoids a reported bus stop closure');
  }
  if (avoidedSuspension) {
    reasons.push('Avoids a suspended or closed service');
  }

  // Compare against other usable routes
  const minDuration = Math.min(...usable.map((u) => u.estimatedDurationMinutes));
  const minChanges = Math.min(...usable.map((u) => u.changesCount));
  const minWalking = Math.min(...usable.map((u) => u.walkingDurationMinutes));
  const winnerIsPureWalk = winner.legs.length > 0 && winner.legs.every((l) => l.mode === 'walking');
  const avoidedMicroHop = !hasTrivialMicroHop(winner) && others.some(hasTrivialMicroHop);

  if (avoidedMicroHop && winnerIsPureWalk) {
    reasons.push('Walk directly — avoids a 1-stop hop');
  } else if (avoidedMicroHop) {
    reasons.push('Avoids an unnecessary 1-stop hop');
  } else if (preferences.profile === 'bus-only') {
    reasons.push(
      winner.estimatedDurationMinutes === minDuration
        ? 'Fastest available bus route'
        : 'Most reliable bus route'
    );
  } else if (preferences.profile === 'rail-only') {
    reasons.push(
      winner.estimatedDurationMinutes === minDuration
        ? 'Fastest available rail route'
        : 'Most reliable rail route'
    );
  } else if (preferences.profile === 'fewest-changes' && winner.changesCount === minChanges) {
    reasons.push(
      winner.changesCount === 0
        ? 'Direct route with no changes'
        : `Fewest changes (${winner.changesCount} ${winner.changesCount === 1 ? 'change' : 'changes'})`
    );
  } else if (preferences.profile === 'least-walking' && winner.walkingDurationMinutes === minWalking) {
    reasons.push(`Least walking (${winner.walkingDurationMinutes} min walk)`);
  } else if (preferences.profile === 'step-free' && winner.stepFreeCompliant) {
    reasons.push('Step-free route avoiding reported lift closures');
  } else if (winner.estimatedDurationMinutes === minDuration) {
    reasons.push('Fastest available route');
  }

  if (
    winner.disruptions.length === 0 &&
    others.some((o) => o.disruptions.some((d) => d.severity === 'major' || d.severity === 'warning'))
  ) {
    reasons.push('Clear of reported line delays');
  }

  if (
    winner.changesCount === 0 &&
    !reasons.some((r) => r.toLowerCase().includes('change') || r.toLowerCase().includes('direct'))
  ) {
    reasons.push('Direct service (no changes)');
  } else if (
    others.length > 0 &&
    winner.changesCount < Math.min(...others.map((o) => o.changesCount)) &&
    !reasons.some((r) => r.toLowerCase().includes('change'))
  ) {
    reasons.push('Fewer changes');
  }

  if (
    others.length > 0 &&
    winner.walkingDurationMinutes + 3 <= Math.min(...others.map((o) => o.walkingDurationMinutes)) &&
    !reasons.some((r) => r.toLowerCase().includes('walking'))
  ) {
    reasons.push('Less walking');
  }

  if (reasons.length === 0) {
    reasons.push('Best overall balance of speed and reliability');
  }

  const enrichedWinner: Journey = {
    ...winner,
    recommendationReasons: reasons.slice(0, 3),
    primaryReason: reasons[0],
  };

  const enrichedAlternatives: Journey[] = others.map((alt) => ({
    ...alt,
    recommendationReasons: buildAlternativeTags(alt, enrichedWinner),
    primaryReason: buildAlternativeTags(alt, enrichedWinner)[0] || 'Alternative option',
    comparisonWithRecommended: compareWithRecommended(alt, enrichedWinner),
  }));

  return {
    recommended: enrichedWinner,
    alternatives: enrichedAlternatives,
    rejectedBlocked,
  };
}

function buildAlternativeTags(alt: Journey, recommended: Journey): string[] {
  const tags: string[] = [];
  if (alt.changesCount < recommended.changesCount) tags.push('Fewer changes');
  if (alt.walkingDurationMinutes < recommended.walkingDurationMinutes) tags.push('Less walking');
  if (alt.estimatedDurationMinutes < recommended.estimatedDurationMinutes) tags.push('Shorter nominal time');
  const modes = [...new Set(alt.legs.filter(isTransitLeg).map((l) => MODE_LABELS[l.mode]))];
  if (modes.length) tags.push(`Via ${modes.join(' + ')}`);
  return tags;
}

export function compareWithRecommended(
  alternative: Journey,
  recommended: Journey
): AlternativeComparison {
  const durationDelta = alternative.estimatedDurationMinutes - recommended.estimatedDurationMinutes;
  const changesDelta = alternative.changesCount - recommended.changesCount;
  const walkingDelta = alternative.walkingDurationMinutes - recommended.walkingDurationMinutes;

  const parts: string[] = [];
  if (durationDelta > 0) parts.push(`+${durationDelta} min slower`);
  else if (durationDelta < 0) parts.push(`${Math.abs(durationDelta)} min faster`);
  else parts.push('Same duration');

  if (changesDelta < 0) {
    const c = Math.abs(changesDelta);
    parts.push(`${c} fewer ${c === 1 ? 'change' : 'changes'}`);
  } else if (changesDelta > 0) {
    parts.push(`+${changesDelta} ${changesDelta === 1 ? 'change' : 'changes'}`);
  }

  if (walkingDelta <= -2) parts.push(`${Math.abs(walkingDelta)} min less walking`);
  else if (walkingDelta >= 2) parts.push(`+${walkingDelta} min more walking`);

  return {
    durationDeltaMinutes: durationDelta,
    changesDelta,
    walkingDeltaMinutes: walkingDelta,
    summaryText: parts.join(' · '),
  };
}
