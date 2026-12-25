import { STOP_STATUS_LABELS } from './constants';
import { estimateWalkMinutes, haversineMetres, isValidCoordinates } from './geo';
import type {
  Disruption,
  DisruptionSeverity,
  JourneyLeg,
  StationDisruptionScope,
  Stop,
  StopStatus,
  StopStatusCategory,
  TransportMode,
  VerifiedReplacementStop,
} from './types';

const REOPENED_REGEX = /\b(reopened|now open|no longer closed|normal service resumed|good service)\b/i;
const STRIKE_REGEX = /\b(strike|industrial action)\b/i;
const PLANNED_WORK_REGEX = /\b(planned work|engineering work|weekend closure|track work)\b/i;
const LIFT_STEP_FREE_REGEX =
  /\b(step[- ]?free|lift[s]?\s+(?:out of order|unavailable|closed|not working|failure)|no lift|wheelchair)\b/i;
const NON_STOPPING_REGEX =
  /\b(non[- ]?stop|not stopping|will not stop|do not stop|trains (?:are )?not calling|will not call)\b/i;
const EXIT_ONLY_REGEX = /\b(exit[- ]only|no entry)\b/i;
const ENTRY_ONLY_REGEX = /\b(entry[- ]only|no exit)\b/i;
const NO_INTERCHANGE_REGEX = /\b(no interchange|interchange closed)\b/i;
const DIVERSION_REGEX = /\b(divert|diversion|on diversion|rerouted)\b/i;
const FULL_CLOSURE_REGEX =
  /\b(station (?:is )?closed|fully closed|stop[ -]?closed|bus stop closed|temporarily closed|suspended|out[- ]of[- ]service|not served|no service|cancelled)\b/i;

export function cleanTflText(raw: string | undefined | null): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/\\n/g, ' ')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[A-Za-z0-9 &'-]+\s+Line:\s*/i, '')
    .trim();
  if (/^https?:\/\/\S+$/i.test(cleaned)) {
    return 'Service alteration reported — check operator signage and live updates.';
  }
  const withoutTrailingUrl = cleaned.replace(/\s+https?:\/\/\S+$/i, '').trim();
  return withoutTrailingUrl || 'Service alteration reported — check operator signage and live updates.';
}

export function shortenStationName(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .replace(
      /\s+(Underground Station|Rail Station|DLR Station|Overground Station|Tram Stop|Underground)$/i,
      ''
    )
    .trim();
}

const STOP_PREFIX_RE = /^Stop\s+/i;
const TRAILING_STOP_SUFFIX_RE = /\s*(?:\(\s*Stop\s+([^)]+)\s*\)|,\s*Stop\s+([^,]+))\s*$/i;

export function formatStopBadgeText(raw?: string | null): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(STOP_PREFIX_RE, '')
    .replace(/->/g, '→')
    .replace(/<-/g, '←')
    .trim()
    .toUpperCase()
    .slice(0, 5);
}

export function stripRedundantStopSuffix(
  stopName: string,
  stopLetter?: string | null
): string {
  const trimmed = stopName.trim();
  const badge = formatStopBadgeText(stopLetter);
  if (!badge) return trimmed;
  const match = TRAILING_STOP_SUFFIX_RE.exec(trimmed);
  if (!match) return trimmed;
  const token = match[1] || match[2] || '';
  if (formatStopBadgeText(token) === badge) {
    return trimmed.slice(0, match.index).trim();
  }
  return trimmed;
}

export function isSameTransferStop(
  legToName: string,
  legToStopLetter: string | null | undefined,
  nextFromName: string,
  nextFromStopLetter: string | null | undefined
): boolean {
  const normTo = shortenStationName(legToName).trim().toLowerCase();
  const normFrom = shortenStationName(nextFromName).trim().toLowerCase();
  const badgeTo = formatStopBadgeText(legToStopLetter);
  const badgeFrom = formatStopBadgeText(nextFromStopLetter);
  if (badgeTo && badgeFrom && badgeTo !== badgeFrom) {
    return false;
  }
  if (normTo === normFrom) {
    return true;
  }
  if (badgeTo && badgeTo === badgeFrom) {
    return (
      stripRedundantStopSuffix(normTo, badgeTo).toLowerCase() ===
      stripRedundantStopSuffix(normFrom, badgeFrom).toLowerCase()
    );
  }
  return false;
}

/**
 * Resolves target state (expanded vs collapsed) after a live vertical slide gesture.
 * Negative velocity = sliding upward (expand); positive velocity = sliding downward (collapse).
 */
export function resolveSheetSnapExpanded(
  wasExpanded: boolean,
  currentHeightPx: number,
  maxHeightPx: number,
  velocityPxPerSec: number
): boolean {
  if (maxHeightPx <= 0) return wasExpanded;
  if (velocityPxPerSec <= -450) return true;
  if (velocityPxPerSec >= 450) return false;
  const fraction = Math.max(0, Math.min(1, currentHeightPx / maxHeightPx));
  return wasExpanded ? fraction > 0.72 : fraction >= 0.25;
}

/**
 * Caps map bottom padding when the sheet expands tall so route markers never collide with the Top HUD.
 */
export function capMapBottomPaddingPx(
  dockHeightPx: number,
  viewportHeightPx: number,
  isCardExpandedTall: boolean,
  extraPaddingPx: number
): number {
  const raw = Math.max(0, dockHeightPx + extraPaddingPx);
  if (viewportHeightPx <= 0) return raw;
  const maxFraction = isCardExpandedTall ? 0.46 : 0.55;
  return Math.min(raw, Math.round(viewportHeightPx * maxFraction));
}

/**
 * Computes bottom-anchored drawer height from fixed-bottom-edge coordinates
 * so growing/shrinking the sheet upward never causes feedback oscillation.
 */
export function computeInvariantSlideHeightPx(
  startDrawerPx: number,
  startFixedBottomDistPx: number,
  currentFixedBottomDistPx: number,
  maxDrawerPx: number
): number {
  if (maxDrawerPx <= 0) return 0;
  const deltaUp = currentFixedBottomDistPx - startFixedBottomDistPx;
  return Math.max(0, Math.min(maxDrawerPx, startDrawerPx + deltaUp));
}

export function formatStopDisplayName(stop?: Partial<Stop> | null): string {
  if (!stop) return 'Stop';
  const rawName = (stop.commonName || stop.name || 'Stop')
    .replace(/\s+(Underground Station|Rail Station|DLR Station|Overground Station|Underground)$/i, '')
    .trim();
  const letter =
    stop.stopLetter ||
    /^Stop\s+([A-Za-z0-9-]+)$/i.exec(stop.indicator || stop.platformName || '')?.[1];
  if (letter && !rawName.toLowerCase().includes(`stop ${letter.toLowerCase()}`)) {
    return `${rawName} (Stop ${letter})`;
  }
  return rawName;
}

export function normalizeStopId(
  stop?: (Partial<Stop> & { individualStopId?: string }) | null
): string {
  if (!stop) return '';
  const candidates = [
    stop.naptanId,
    stop.individualStopId,
    stop.id,
    stop.stationNaptan,
  ];
  const found = candidates.find((id) => typeof id === 'string' && /^[a-z0-9-]{4,36}$/i.test(id));
  return found ? found.toUpperCase() : '';
}

export function normalizeDirection(value?: string | null): 'inbound' | 'outbound' | '' {
  if (!value) return '';
  const v = value.trim().toLowerCase();
  if (v === 'inbound' || v === 'outbound') return v;
  return '';
}

export interface ClassificationContext {
  rawText: string;
  severityLabel?: string;
  categoryLabel?: string;
  mode?: TransportMode;
  role?: 'boarding' | 'alighting' | 'interchange' | 'passthrough' | 'line';
  stepFreeRequired?: boolean;
}

/**
 * Classifies a raw TfL disruption description into an exact operational scope,
 * plain-language explanation, actionable advice, and whether it blocks this specific leg role.
 */
export function classifyDisruption(ctx: ClassificationContext): {
  scope: StationDisruptionScope;
  severity: DisruptionSeverity;
  blocksLeg: boolean;
  title: string;
  plainExplanation: string;
  actionableAdvice: string;
  isStrike: boolean;
  isPlannedWork: boolean;
} {
  const cleaned = cleanTflText(ctx.rawText);
  const combined = `${ctx.severityLabel || ''} ${ctx.categoryLabel || ''} ${cleaned}`;
  const reopened = REOPENED_REGEX.test(cleaned);
  const isStrike = STRIKE_REGEX.test(combined);
  const isPlannedWork = PLANNED_WORK_REGEX.test(combined) || /PlannedWork/i.test(ctx.categoryLabel || '');
  const role = ctx.role || 'line';

  if (reopened) {
    return {
      scope: 'general_info',
      severity: 'info',
      blocksLeg: false,
      title: 'Service reopened',
      plainExplanation: cleaned || 'Normal access has resumed.',
      actionableAdvice: 'You can continue on this route as planned.',
      isStrike: false,
      isPlannedWork: false,
    };
  }

  // 1. Step-free / lift failures (Section 13: do NOT exclude standard journeys!)
  if (LIFT_STEP_FREE_REGEX.test(combined) && !/\bstation (?:is )?closed\b/i.test(combined)) {
    const blocks = Boolean(ctx.stepFreeRequired && role !== 'passthrough');
    return {
      scope: 'step_free_unavailable',
      severity: blocks ? 'blocking' : 'info',
      blocksLeg: blocks,
      title: 'Step-free access reduced',
      plainExplanation: cleaned || 'Lift or step-free access is currently unavailable at this station.',
      actionableAdvice: blocks
        ? 'Wayline will avoid this station because step-free routing is enabled.'
        : 'Stairs or escalators are required at this station.',
      isStrike,
      isPlannedWork,
    };
  }

  // 2. Directional entrance / exit / interchange restrictions
  if (EXIT_ONLY_REGEX.test(combined)) {
    const blocks = role === 'boarding';
    return {
      scope: 'entrance_or_interchange_restriction',
      severity: blocks ? 'blocking' : 'warning',
      blocksLeg: blocks,
      title: 'Station is exit-only',
      plainExplanation: cleaned || 'Passengers cannot enter this station right now.',
      actionableAdvice: blocks
        ? 'Use a nearby station to start your journey.'
        : 'You can still alight and exit here.',
      isStrike,
      isPlannedWork,
    };
  }

  if (ENTRY_ONLY_REGEX.test(combined)) {
    const blocks = role === 'alighting';
    return {
      scope: 'entrance_or_interchange_restriction',
      severity: blocks ? 'blocking' : 'warning',
      blocksLeg: blocks,
      title: 'Station is entry-only',
      plainExplanation: cleaned || 'Passengers cannot exit at this station right now.',
      actionableAdvice: blocks
        ? 'Alight at an adjacent open station instead.'
        : 'You can still board your train here.',
      isStrike,
      isPlannedWork,
    };
  }

  if (NO_INTERCHANGE_REGEX.test(combined)) {
    const blocks = role === 'interchange';
    return {
      scope: 'entrance_or_interchange_restriction',
      severity: blocks ? 'blocking' : 'warning',
      blocksLeg: blocks,
      title: 'Interchange restricted',
      plainExplanation: cleaned || 'Changing lines is currently restricted at this station.',
      actionableAdvice: blocks
        ? 'Change lines at an alternative interchange station.'
        : 'Direct journeys not changing here remain unaffected.',
      isStrike,
      isPlannedWork,
    };
  }

  // 3. Trains passing through without stopping
  if (NON_STOPPING_REGEX.test(combined)) {
    const blocks = role === 'boarding' || role === 'alighting' || role === 'interchange';
    return {
      scope: 'trains_non_stopping',
      severity: blocks ? 'blocking' : 'info',
      blocksLeg: blocks,
      title: 'Trains not stopping here',
      plainExplanation: cleaned || 'Trains on this line are passing through without stopping.',
      actionableAdvice: blocks
        ? 'Use an adjacent station or alternative service.'
        : 'Your train passes straight through this station without delay.',
      isStrike,
      isPlannedWork,
    };
  }

  // 4. Bus diversions & bus stop closures
  if (ctx.mode === 'public-bus') {
    if (FULL_CLOSURE_REGEX.test(combined) || /\bClosure\b/i.test(ctx.categoryLabel || '')) {
      const blocks = role === 'boarding' || role === 'alighting' || role === 'interchange';
      return {
        scope: 'bus_stop_closure',
        severity: blocks ? 'blocking' : 'warning',
        blocksLeg: blocks,
        title: 'Bus stop temporarily closed',
        plainExplanation: cleaned || 'This bus stop is temporarily closed or suspended.',
        actionableAdvice: 'Use the recommended replacement stop or alternative route.',
        isStrike,
        isPlannedWork,
      };
    }
    if (DIVERSION_REGEX.test(combined)) {
      return {
        scope: 'bus_diversion',
        severity: 'warning',
        blocksLeg: false,
        title: 'Bus route on diversion',
        plainExplanation: cleaned || 'This bus route is diverted along part of its path.',
        actionableAdvice: 'Check live arrivals at your boarding stop and allow extra time.',
        isStrike,
        isPlannedWork,
      };
    }
  }

  // 5. Line suspensions / part closures / full station closures
  if (
    /\b(Suspended|Part Suspended|Service Closed|Closure|Part Closure)\b/i.test(ctx.severityLabel || '') ||
    FULL_CLOSURE_REGEX.test(combined)
  ) {
    if (isStrike) {
      return {
        scope: 'industrial_action',
        severity: 'blocking',
        blocksLeg: true,
        title: 'Strike disruption',
        plainExplanation: cleaned || 'Services are suspended or heavily reduced due to strike action.',
        actionableAdvice: 'Switch to an unaffected transport mode.',
        isStrike: true,
        isPlannedWork,
      };
    }

    const isStationClosure = /\bstation (?:is )?closed\b/i.test(combined) && role !== 'line';
    // Note: if a station is closed for access, trains on an open line may still pass through!
    const blocks = isStationClosure ? role !== 'passthrough' : true;
    return {
      scope: isStationClosure
        ? 'full_station_closure'
        : isPlannedWork
          ? 'planned_engineering_works'
          : 'line_suspended',
      severity: blocks ? 'blocking' : 'warning',
      blocksLeg: blocks,
      title: isStationClosure
        ? 'Station closed'
        : isPlannedWork
          ? 'Planned engineering closure'
          : 'Service suspended',
      plainExplanation: cleaned || 'This service or station is currently closed.',
      actionableAdvice: blocks
        ? 'Follow Wayline’s alternative route avoiding this closure.'
        : 'Your train passes through without needing station access.',
      isStrike,
      isPlannedWork,
    };
  }

  // 6. Strike warning without total suspension
  if (isStrike) {
    return {
      scope: 'industrial_action',
      severity: 'major',
      blocksLeg: false,
      title: 'Industrial action affecting services',
      plainExplanation: cleaned || 'Industrial action is causing reduced frequencies or crowding.',
      actionableAdvice: 'Check live departures before travelling and allow extra time.',
      isStrike: true,
      isPlannedWork,
    };
  }

  // 7. Operational with delays (Severe / Minor / Reduced Service)
  if (/\b(Severe Delays)\b/i.test(ctx.severityLabel || '') || /\bsevere delays\b/i.test(combined)) {
    return {
      scope: 'operational_with_delays',
      severity: 'major',
      blocksLeg: false,
      title: 'Severe delays',
      plainExplanation: cleaned || 'Trains are running with severe delays on this line.',
      actionableAdvice: 'Service is still operating, or check alternatives if time-critical.',
      isStrike,
      isPlannedWork,
    };
  }

  if (
    /\b(Minor Delays|Reduced Service|Bus Service Disruption)\b/i.test(ctx.severityLabel || '') ||
    /\b(delay|slower|reduced service)\b/i.test(combined)
  ) {
    return {
      scope: 'operational_with_delays',
      severity: 'warning',
      blocksLeg: false,
      title: 'Minor delays',
      plainExplanation: cleaned || 'Expect minor delays on this service.',
      actionableAdvice: 'Your route remains usable; allow a few extra minutes.',
      isStrike,
      isPlannedWork,
    };
  }

  return {
    scope: isPlannedWork ? 'planned_engineering_works' : 'general_info',
    severity: 'info',
    blocksLeg: false,
    title: isPlannedWork ? 'Planned works notice' : 'Travel notice',
    plainExplanation: cleaned || 'TfL has published an advisory for this route.',
    actionableAdvice: 'Check station signage while travelling.',
    isStrike,
    isPlannedWork,
  };
}

export interface RawTflStopDisruption {
  atcoCode?: string;
  stationAtcoCode?: string;
  fromDate?: string;
  toDate?: string;
  description?: string;
  closureText?: string;
  additionalInformation?: string;
  commonName?: string;
  type?: string;
  mode?: string;
  appearance?: string;
  concernedLines?: Array<{
    id?: string;
    name?: string;
    direction?: string;
  }>;
}

/**
 * Evaluates a specific boarding or alighting stop against TfL stop metadata + disruption reports.
 * Never claims a stop is "definitely open" — returns 'no_reported_disruption' or 'status_unavailable'.
 */
export function evaluateStopStatus(params: {
  stop: Stop | undefined;
  role: 'boarding' | 'alighting' | 'interchange';
  leg: Pick<JourneyLeg, 'mode' | 'serviceId' | 'serviceName' | 'direction' | 'departureTime' | 'arrivalTime'>;
  stopRecordConfirmed: boolean;
  disruptionFeedConfirmed: boolean;
  reports: RawTflStopDisruption[];
  stepFreeRequired: boolean;
  checkedAt: string | null;
}): { status: StopStatus; disruptions: Disruption[]; needsDirectionLookup: boolean } {
  const {
    stop,
    role,
    leg,
    stopRecordConfirmed,
    disruptionFeedConfirmed,
    reports,
    stepFreeRequired,
    checkedAt,
  } = params;

  const stopId = normalizeStopId(stop);
  if (!stop || !stopId || !stopRecordConfirmed || !disruptionFeedConfirmed) {
    return {
      status: {
        stopId: stopId || 'unknown',
        category: 'status_unavailable',
        label: STOP_STATUS_LABELS.status_unavailable,
        summary: 'TfL could not confirm live disruption data for this stop.',
        feedConfirmed: false,
        checkedAt,
      },
      disruptions: [],
      needsDirectionLookup: false,
    };
  }

  // For London buses, verify the stop actually lists this bus line if stop lines are populated
  if (
    leg.mode === 'public-bus' &&
    leg.serviceId &&
    stop.lines.length > 0 &&
    !stop.lines.some((line) => line.toLowerCase() === leg.serviceId!.toLowerCase())
  ) {
    return {
      status: {
        stopId,
        category: 'status_unavailable',
        label: STOP_STATUS_LABELS.status_unavailable,
        summary: `Stop record could not confirm bus ${leg.serviceId.toUpperCase()} calls here.`,
        feedConfirmed: false,
        checkedAt,
      },
      disruptions: [],
      needsDirectionLookup: false,
    };
  }

  const whenMs = Date.parse(role === 'alighting' ? leg.arrivalTime : leg.departureTime);
  const matchingDisruptions: Disruption[] = [];
  let uncertainDueToDirection = false;
  let needsDirectionLookup = false;

  for (const report of reports) {
    const reportStopId = (report.atcoCode || '').toUpperCase();
    const reportStationId = (report.stationAtcoCode || '').toUpperCase();
    const stopStationId = (stop.stationNaptan || '').toUpperCase();

    // Exact stop match for buses; stop or parent station match for rail/Underground
    const idMatches =
      leg.mode === 'public-bus'
        ? reportStopId === stopId || (!reportStopId && reportStationId === stopId)
        : reportStopId === stopId ||
          reportStationId === stopId ||
          (Boolean(stopStationId) &&
            (reportStopId === stopStationId || reportStationId === stopStationId));

    if (!idMatches) continue;

    // Check validity window
    if (Number.isFinite(whenMs)) {
      const fromMs = report.fromDate ? Date.parse(report.fromDate) : NaN;
      const toMs = report.toDate ? Date.parse(report.toDate) : NaN;
      if (Number.isFinite(fromMs) && fromMs > whenMs) continue;
      if (Number.isFinite(toMs) && toMs < whenMs) continue;
    }

    // Check concernedLines & direction scoping
    const concerned = report.concernedLines || [];
    if (concerned.length > 0 && leg.serviceId) {
      const matchingServices = concerned.filter(
        (c) => c.id?.toLowerCase() === leg.serviceId!.toLowerCase()
      );
      if (matchingServices.length === 0) continue;

      const allDirectionScoped = matchingServices.every((c) => Boolean(normalizeDirection(c.direction)));
      if (allDirectionScoped) {
        if (!leg.direction) {
          uncertainDueToDirection = true;
          needsDirectionLookup = true;
          continue;
        }
        const dirMatch = matchingServices.some(
          (c) => normalizeDirection(c.direction) === leg.direction
        );
        if (!dirMatch) continue;
      }
    }

    const rawText =
      report.closureText ||
      report.description ||
      report.additionalInformation ||
      'TfL reports a disruption at this stop.';
    const categoryLabel = [report.type, report.appearance, report.closureText]
      .filter(Boolean)
      .join(' ');

    const classified = classifyDisruption({
      rawText,
      categoryLabel,
      mode: leg.mode,
      role,
      stepFreeRequired,
    });

    matchingDisruptions.push({
      id: `stop-${stopId}-${matchingDisruptions.length}`,
      source: 'stop_disruption',
      scope: classified.scope,
      severity: classified.severity,
      blocksLeg: classified.blocksLeg,
      title: `${formatStopDisplayName(stop)}: ${classified.title}`,
      plainExplanation: classified.plainExplanation,
      actionableAdvice: classified.actionableAdvice,
      rawDescription: rawText,
      mode: leg.mode,
      lineId: leg.serviceId,
      lineName: leg.serviceName,
      stopId,
      stopName: formatStopDisplayName(stop),
      fromDate: report.fromDate,
      toDate: report.toDate,
      isStrike: classified.isStrike,
      isPlannedWork: classified.isPlannedWork,
    });
  }

  if (matchingDisruptions.some((d) => d.blocksLeg || d.scope === 'bus_stop_closure' || d.scope === 'full_station_closure')) {
    const primary = matchingDisruptions.find((d) => d.blocksLeg) || matchingDisruptions[0];
    return {
      status: {
        stopId,
        category: 'reported_closure',
        label: STOP_STATUS_LABELS.reported_closure,
        summary: primary.plainExplanation,
        feedConfirmed: true,
        checkedAt,
      },
      disruptions: matchingDisruptions,
      needsDirectionLookup,
    };
  }

  if (matchingDisruptions.some((d) => d.scope === 'bus_diversion')) {
    return {
      status: {
        stopId,
        category: 'reported_diversion',
        label: STOP_STATUS_LABELS.reported_diversion,
        summary: matchingDisruptions[0].plainExplanation,
        feedConfirmed: true,
        checkedAt,
      },
      disruptions: matchingDisruptions,
      needsDirectionLookup,
    };
  }

  if (matchingDisruptions.length > 0) {
    return {
      status: {
        stopId,
        category: 'restricted_service',
        label: STOP_STATUS_LABELS.restricted_service,
        summary: matchingDisruptions[0].plainExplanation,
        feedConfirmed: true,
        checkedAt,
      },
      disruptions: matchingDisruptions,
      needsDirectionLookup,
    };
  }

  if (uncertainDueToDirection) {
    return {
      status: {
        stopId,
        category: 'status_unavailable',
        label: STOP_STATUS_LABELS.status_unavailable,
        summary: 'A directional disruption exists at this stop; direction could not be verified.',
        feedConfirmed: false,
        checkedAt,
      },
      disruptions: [],
      needsDirectionLookup,
    };
  }

  return {
    status: {
      stopId,
      category: 'no_reported_disruption',
      label: STOP_STATUS_LABELS.no_reported_disruption,
      summary: 'No active disruptions reported by TfL for this stop.',
      feedConfirmed: true,
      checkedAt,
    },
    disruptions: [],
    needsDirectionLookup: false,
  };
}

export interface SequenceStopCandidate {
  id: string;
  name: string;
  stopLetter?: string;
  towards?: string;
  lat?: number;
  lon?: number;
  lines?: Array<{ id?: string; name?: string }>;
}

/**
 * Given a closed bus stop and the ordered stop sequence for that exact bus line & direction,
 * verifies the closest open stop (next stop or previous stop within 750m) that has no reported closure.
 */
export function findVerifiedReplacementBusStop(params: {
  closedStop: Stop;
  lineId: string;
  lineName: string;
  direction: 'inbound' | 'outbound';
  sequenceStops: SequenceStopCandidate[];
  closedStopIds: Set<string>;
}): VerifiedReplacementStop | undefined {
  const { closedStop, lineId, lineName, direction, sequenceStops, closedStopIds } = params;
  const targetId = normalizeStopId(closedStop);
  if (!targetId || !sequenceStops.length) return undefined;

  const idx = sequenceStops.findIndex((s) => s.id?.toUpperCase() === targetId);
  const candidatePool: SequenceStopCandidate[] = [];

  if (idx >= 0) {
    // Prefer the next stop along the direction of travel, then the preceding stop
    if (sequenceStops[idx + 1]) candidatePool.push(sequenceStops[idx + 1]);
    if (sequenceStops[idx - 1]) candidatePool.push(sequenceStops[idx - 1]);
    if (sequenceStops[idx + 2]) candidatePool.push(sequenceStops[idx + 2]);
  } else if (isValidCoordinates(closedStop.coordinates)) {
    // Fallback: closest stop in the same ordered directional sequence
    const sorted = [...sequenceStops]
      .filter((s) => typeof s.lat === 'number' && typeof s.lon === 'number')
      .sort(
        (a, b) =>
          haversineMetres(closedStop.coordinates!, { lat: a.lat!, lon: a.lon! }) -
          haversineMetres(closedStop.coordinates!, { lat: b.lat!, lon: b.lon! })
      );
    candidatePool.push(...sorted.slice(0, 3));
  }

  for (const candidate of candidatePool) {
    const cid = (candidate.id || '').toUpperCase();
    if (!cid || cid === targetId || closedStopIds.has(cid)) continue;

    // Verify candidate serves the required line when lines array is present
    if (
      candidate.lines?.length &&
      !candidate.lines.some((l) => l.id?.toLowerCase() === lineId.toLowerCase())
    ) {
      continue;
    }

    const candCoords =
      typeof candidate.lat === 'number' && typeof candidate.lon === 'number'
        ? { lat: candidate.lat, lon: candidate.lon }
        : undefined;

    const distance =
      isValidCoordinates(closedStop.coordinates) && isValidCoordinates(candCoords)
        ? haversineMetres(closedStop.coordinates, candCoords)
        : undefined;

    if (distance !== undefined && distance > 850) continue;

    const walkMins = distance !== undefined ? estimateWalkMinutes(distance) : undefined;
    const stopLabel = candidate.stopLetter
      ? `Stop ${candidate.stopLetter} (${candidate.name})`
      : candidate.name;
    const distanceText = distance !== undefined ? ` (${distance}m, ~${walkMins} min walk)` : '';
    const towardsText = candidate.towards ? ` towards ${candidate.towards}` : '';

    return {
      stopId: cid,
      name: candidate.name,
      stopLetter: candidate.stopLetter,
      towards: candidate.towards,
      coordinates: candCoords,
      walkingDistanceMetres: distance,
      walkingMinutes: walkMins,
      lineId,
      lineName,
      direction,
      instruction: `Your planned bus stop is temporarily closed. Walk to ${stopLabel}${distanceText} for bus ${lineName.toUpperCase()}${towardsText} instead.`,
    };
  }

  return undefined;
}
