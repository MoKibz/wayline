'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  Bus,
  Check,
  ChevronDown,
  ChevronUp,
  CornerUpLeft,
  CornerUpRight,
  Footprints,
  HelpCircle,
  RotateCcw,
  TrainFront,
  X,
} from 'lucide-react';
import { LINE_COLOURS, MODE_COLOURS } from '@/domain/constants';
import {
  formatStopBadgeText,
  isSameTransferStop,
  stripRedundantStopSuffix,
} from '@/domain/disruptions';
import { formatDistanceMetres } from '@/domain/geo';
import type {
  Journey,
  JourneyFare,
  JourneyLeg,
  StopStatusCategory,
  TransportMode,
  VerifiedReplacementStop,
  WalkTurnDirection,
  WalkTurnStep,
} from '@/domain/types';
import { formatLondonTime } from '@/lib/time';

function contrastingInk(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#ffffff';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.5 ? '#111318' : '#ffffff';
}

export function LineColorPill({
  label,
  mode,
  colour,
  muted = false,
}: {
  label: string;
  mode: TransportMode;
  colour?: string;
  muted?: boolean;
}) {
  const resolvedColour =
    colour ||
    LINE_COLOURS[label.toLowerCase().replace(/\s+line$/i, '').trim()] ||
    MODE_COLOURS[mode] ||
    '#0ea5e9';
  const bg = muted ? '#3a404e' : resolvedColour;
  const fg = muted ? '#ffffff' : contrastingInk(bg);

  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-[7px] px-2 py-[3px] text-[11px] font-bold leading-tight"
      style={{ backgroundColor: bg, color: fg }}
    >
      {mode === 'public-bus' ? (
        <Bus className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : mode === 'walking' ? (
        <Footprints className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : (
        <TrainFront className="h-3 w-3 shrink-0" aria-hidden="true" />
      )}
      <span className="max-w-[96px] truncate">{label}</span>
    </span>
  );
}

export function LondonStopDisc({
  letter,
  isClosed = false,
  size = 'sm',
}: {
  letter: string;
  isClosed?: boolean;
  size?: 'sm' | 'md';
}) {
  const badgeText = formatStopBadgeText(letter);
  if (!badgeText) return null;
  const isSingleChar = badgeText.length <= 1;
  const dims = isSingleChar
    ? size === 'md'
      ? 'h-8 w-8 text-xs'
      : 'h-6 w-6 text-[10px]'
    : size === 'md'
      ? 'h-8 min-w-[2.25rem] px-2 text-xs'
      : 'h-6 min-w-[1.75rem] px-1.5 text-[10px]';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-full border-[1.5px] border-white font-extrabold uppercase leading-none text-white ${dims}`}
      style={{ backgroundColor: isClosed ? '#dc2626' : '#e1251b' }}
      aria-label={`Stop ${badgeText}`}
    >
      {badgeText}
    </span>
  );
}

/**
 * Smooth animated transit-line scanning progress bar displayed while calculating a route.
 */
export function RouteFindingProgressStrip({
  label = 'Finding best London route…',
}: {
  label?: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col gap-2 rounded-2xl border border-[#0ea5e9]/30 bg-[var(--wl-gps-surface)] px-3 py-2.5"
    >
      <span className="text-xs font-bold text-[#0ea5e9]">{label}</span>
      <div className="relative h-1 w-full overflow-hidden rounded-full bg-[#0ea5e9]/20">
        <div className="wl-shimmer-bar absolute inset-y-0 left-0 w-1/3 rounded-full bg-[#0ea5e9]" />
      </div>
    </div>
  );
}

export function ModeColorDots({ modes }: { modes: TransportMode[] }) {
  const transit = modes.filter((m) => m !== 'walking' && m !== 'cycle').slice(0, 5);
  if (!transit.length) return null;
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {transit.map((mode) => (
        <span
          key={mode}
          className="h-2 w-2 rounded-full"
          style={{ backgroundColor: MODE_COLOURS[mode] || '#0ea5e9' }}
        />
      ))}
    </span>
  );
}

/**
 * Solid TfL Pay-as-you-go Fare Pill (only rendered when TfL returns verified fare data).
 */
export function FareBadge({ fare, compact = false }: { fare?: JourneyFare; compact?: boolean }) {
  if (!fare || fare.totalCostPence <= 0) return null;
  const sub = fare.isHopperFare
    ? 'Hopper'
    : !compact && fare.chargeLevel
      ? fare.chargeLevel
      : undefined;
  return (
    <span
      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2 py-0.5 text-[11px] font-bold tabular-nums text-[var(--wl-text)]"
      title={
        fare.lowZone && fare.highZone
          ? `TfL PAYG Zone ${fare.lowZone}–${fare.highZone}${fare.chargeLevel ? ` · ${fare.chargeLevel}` : ''}`
          : 'TfL single adult pay as you go fare'
      }
    >
      <span>{fare.formattedCost}</span>
      {sub && <span className="font-medium text-[var(--wl-muted)]">· {sub}</span>}
    </span>
  );
}

export function WalkTurnIcon({
  direction,
  className = 'h-4 w-4 shrink-0',
}: {
  direction: WalkTurnDirection;
  className?: string;
}) {
  switch (direction) {
    case 'LEFT':
    case 'SHARP_LEFT':
      return <CornerUpLeft className={className} aria-hidden="true" />;
    case 'RIGHT':
    case 'SHARP_RIGHT':
      return <CornerUpRight className={className} aria-hidden="true" />;
    case 'SLIGHT_LEFT':
      return <ArrowUpLeft className={className} aria-hidden="true" />;
    case 'SLIGHT_RIGHT':
      return <ArrowUpRight className={className} aria-hidden="true" />;
    case 'UTURN':
      return <RotateCcw className={className} aria-hidden="true" />;
    default:
      return <ArrowUp className={className} aria-hidden="true" />;
  }
}

export function ActiveWalkTurnStrip({
  step,
  nextStep,
}: {
  step: WalkTurnStep;
  nextStep?: WalkTurnStep;
}) {
  return (
    <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-[#0ea5e9]/40 bg-[var(--wl-gps-surface)] px-3 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0ea5e9] text-white">
          <WalkTurnIcon direction={step.turnDirection} className="h-4 w-4" />
        </span>
        <div className="min-w-0">
          <div className="truncate text-xs font-bold text-[var(--wl-text)]">
            {step.description}
          </div>
          {nextStep && (
            <div className="truncate text-[11px] font-medium text-[var(--wl-muted)]">
              Then: {nextStep.description}
            </div>
          )}
        </div>
      </div>
      {step.distanceMetres > 0 && (
        <span className="shrink-0 rounded-lg bg-[var(--wl-surface)] px-2 py-1 text-[11px] font-bold tabular-nums text-[var(--wl-text)]">
          {formatDistanceMetres(step.distanceMetres)}
        </span>
      )}
    </div>
  );
}

/**
 * Duration-weighted horizontal journey bar with live intra-leg GPS progress.
 * 100% solid opaque segment colours matching Wayline Android.
 */
export function ProportionalJourneyBar({
  journey,
  activeLegIndex = null,
  activeLegProgress = 0,
}: {
  journey: Journey;
  activeLegIndex?: number | null;
  activeLegProgress?: number;
}) {
  const total = Math.max(
    1,
    journey.legs.reduce((sum, leg) => sum + Math.max(2, leg.estimatedDurationMinutes), 0)
  );

  return (
    <div className="flex w-full flex-col gap-2">
      <div className="flex h-2.5 w-full items-center gap-1 overflow-hidden rounded-full">
        {journey.legs.map((leg, idx) => {
          const pct = (Math.max(2, leg.estimatedDurationMinutes) / total) * 100;
          const isDone = activeLegIndex !== null && idx < activeLegIndex;
          const isCurrent = activeLegIndex !== null && idx === activeLegIndex;
          const clamped = Math.max(0, Math.min(1, activeLegProgress));

          if (leg.mode === 'walking') {
            const activeWalk = isCurrent || (activeLegIndex === null && idx === 0);
            const dotColour = isDone
              ? 'var(--wl-muted-track)'
              : activeWalk
                ? '#0ea5e9'
                : 'var(--wl-muted)';
            return (
              <div
                key={leg.id}
                style={{ width: `${pct}%` }}
                className="relative flex h-full min-w-[14px] items-center"
              >
                <div
                  className="h-1.5 w-full rounded-full"
                  style={{
                    backgroundImage: `repeating-linear-gradient(to right, ${dotColour} 0 5px, transparent 5px 10px)`,
                  }}
                />
              </div>
            );
          }

          const segColour = isDone
            ? 'var(--wl-muted-track)'
            : leg.isBlocked
              ? '#dc2626'
              : leg.lineColour || MODE_COLOURS[leg.mode] || '#0ea5e9';

          if (isCurrent && clamped > 0.04) {
            const donePct = Math.round(clamped * 100);
            return (
              <div
                key={leg.id}
                style={{ width: `${pct}%` }}
                className="flex h-full min-w-[18px] overflow-hidden rounded-[4px]"
              >
                <div
                  style={{ width: `${donePct}%`, backgroundColor: 'var(--wl-muted-track)' }}
                  className="h-full transition-[width] duration-300 ease-out"
                />
                <div
                  style={{ width: `${100 - donePct}%`, backgroundColor: segColour }}
                  className="h-full transition-[width] duration-300 ease-out"
                />
              </div>
            );
          }

          return (
            <div
              key={leg.id}
              style={{ width: `${pct}%`, backgroundColor: segColour }}
              className="h-full min-w-[18px] rounded-[4px]"
            />
          );
        })}
      </div>

      <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
        {journey.legs.map((leg, idx) => {
          const isDone = activeLegIndex !== null && idx < activeLegIndex;
          if (leg.mode === 'walking') {
            const distText = leg.distanceMetres
              ? formatDistanceMetres(leg.distanceMetres)
              : `${leg.estimatedDurationMinutes}′`;
            return (
              <span
                key={leg.id}
                className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium"
                style={{ color: isDone ? 'var(--wl-muted-track)' : 'var(--wl-muted)' }}
              >
                <Footprints className="h-3 w-3" aria-hidden="true" />
                <span>{distText}</span>
              </span>
            );
          }
          return (
            <LineColorPill
              key={leg.id}
              label={leg.serviceName}
              mode={leg.mode}
              colour={leg.lineColour}
              muted={isDone}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Compact visual stop-closure detour diagram: [✕ Stop A] ── 180m ──▶ [Stop C]
 */
export function ClosureDetourStrip({
  closedStopLetter,
  closedName,
  replacement,
}: {
  closedStopLetter?: string;
  closedName: string;
  replacement: VerifiedReplacementStop;
}) {
  return (
    <div className="flex w-full items-center justify-between gap-2 rounded-xl border border-[#dc2626] bg-[var(--wl-closed-surface)] px-2.5 py-2">
      <div className="flex min-w-0 items-center gap-1.5">
        <X className="h-3.5 w-3.5 shrink-0 text-[#dc2626]" aria-hidden="true" />
        {closedStopLetter ? (
          <LondonStopDisc letter={closedStopLetter} isClosed />
        ) : (
          <span className="truncate text-xs font-bold text-[#dc2626]">{closedName}</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1 text-[11px] font-bold text-[var(--wl-text)]">
        <Footprints className="h-3 w-3 text-[var(--wl-muted)]" aria-hidden="true" />
        <span>
          {replacement.walkingDistanceMetres
            ? formatDistanceMetres(replacement.walkingDistanceMetres)
            : `${replacement.walkingMinutes ?? 2}′`}
        </span>
        <ArrowRight className="h-3.5 w-3.5 text-[#16a34a]" aria-hidden="true" />
      </div>

      <div className="flex min-w-0 items-center gap-1.5">
        {replacement.stopLetter && <LondonStopDisc letter={replacement.stopLetter} />}
        <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
          {stripRedundantStopSuffix(replacement.name, replacement.stopLetter)}
        </span>
      </div>
    </div>
  );
}

function StopHealthGlyph({ category }: { category?: StopStatusCategory }) {
  if (!category || category === 'no_reported_disruption') return null;
  if (category === 'reported_closure') {
    return <X className="h-3.5 w-3.5 shrink-0 text-[#dc2626]" aria-label="Stop closed" />;
  }
  if (category === 'reported_diversion' || category === 'restricted_service') {
    return (
      <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#d97706]" aria-label="Stop disruption" />
    );
  }
  return (
    <HelpCircle
      className="h-3.5 w-3.5 shrink-0 text-[var(--wl-muted)]"
      aria-label="Stop status unverified"
    />
  );
}

/**
 * Tube-style Vertical Stop Spine with active-leg highlighting & expandable intermediate stops!
 */
export function VerticalTubeSpine({
  legs,
  activeLegIndex = null,
  activeWalkStepIndex = null,
  confirmedStopIndex = null,
  onSyncStop,
}: {
  legs: JourneyLeg[];
  activeLegIndex?: number | null;
  activeWalkStepIndex?: number | null;
  confirmedStopIndex?: number | null;
  onSyncStop?: (stopIndex: number) => void;
}) {
  const [expandedLegId, setExpandedLegId] = useState<string | null>(null);

  return (
    <div className="flex w-full flex-col gap-0.5">
      {legs.map((leg, idx) => {
        const prevLeg = legs[idx - 1];
        const nextLeg = legs[idx + 1];
        const isDone = activeLegIndex !== null && idx < activeLegIndex;
        const isActive = activeLegIndex !== null && idx === activeLegIndex;
        const lineColour = isDone
          ? 'var(--wl-muted-track)'
          : leg.mode === 'walking'
            ? '#0ea5e9'
            : leg.lineColour || MODE_COLOURS[leg.mode] || '#0ea5e9';
        const stopsOpen = expandedLegId === leg.id;

        const mergedFromPrev = Boolean(
          prevLeg &&
            isSameTransferStop(
              prevLeg.endLocation.name,
              prevLeg.alightingStop?.stopLetter,
              leg.startLocation.name,
              leg.boardingStop?.stopLetter
            )
        );
        const hideBottomRow = Boolean(
          nextLeg &&
            isSameTransferStop(
              leg.endLocation.name,
              leg.alightingStop?.stopLetter,
              nextLeg.startLocation.name,
              nextLeg.boardingStop?.stopLetter
            )
        );
        const effectiveFromLetter =
          leg.boardingStop?.stopLetter || (mergedFromPrev ? prevLeg?.alightingStop?.stopLetter : undefined);
        const effectiveFromHealth =
          leg.boardingStopStatus?.category &&
          leg.boardingStopStatus.category !== 'no_reported_disruption'
            ? leg.boardingStopStatus.category
            : mergedFromPrev
              ? prevLeg?.alightingStopStatus?.category
              : undefined;
        const departClock = formatLondonTime(leg.departureTime);
        const arriveClock = formatLondonTime(leg.arrivalTime);
        const showBottomClock =
          !hideBottomRow || arriveClock !== formatLondonTime(nextLeg?.departureTime);

        return (
          <div
            key={leg.id}
            className={`flex gap-3 rounded-xl transition-colors ${
              isActive ? 'bg-[var(--wl-surface-subtle)] px-2.5 py-2' : 'px-1 py-1'
            }`}
          >
            {/* Departure & arrival clock column (44px wide, nowrap, never clipped) */}
            <div className="flex w-11 shrink-0 flex-col justify-between whitespace-nowrap pb-1 text-[11px] font-medium tabular-nums">
              <span className="text-[var(--wl-muted)]">{departClock}</span>
              {showBottomClock && <span className="text-[var(--wl-muted)]">{arriveClock}</span>}
            </div>

            {/* Vertical spine + roundel dots */}
            <div className="flex flex-col items-center pt-1">
              {isDone ? (
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#16a34a] text-white">
                  <Check className="h-2.5 w-2.5" aria-hidden="true" />
                </span>
              ) : (
                <span
                  className="h-2.5 w-2.5 rounded-full bg-white"
                  style={{ border: `2.5px solid ${lineColour}` }}
                />
              )}
              <span
                className="my-0.5 flex-1 rounded-full"
                style={{
                  width: leg.mode === 'walking' ? '2.5px' : '4px',
                  backgroundColor: lineColour,
                  minHeight: '28px',
                }}
              />
              {!hideBottomRow && (
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: lineColour }}
                />
              )}
            </div>

            {/* Stop names, stop-letter discs, service pill & collapsible intermediate stops */}
            <div className={`flex min-w-0 flex-1 flex-col gap-1.5 ${hideBottomRow ? 'pb-2.5' : 'pb-1'}`}>
              <div className="flex items-center gap-1.5">
                <span
                  className={`truncate text-sm font-semibold ${
                    isDone ? 'text-[var(--wl-muted)]' : 'text-[var(--wl-text)]'
                  }`}
                >
                  {stripRedundantStopSuffix(leg.startLocation.name, effectiveFromLetter)}
                </span>
                {effectiveFromLetter && (
                  <LondonStopDisc
                    letter={effectiveFromLetter}
                    isClosed={effectiveFromHealth === 'reported_closure'}
                  />
                )}
                <StopHealthGlyph category={effectiveFromHealth} />
              </div>

              {leg.mode === 'walking' ? (
                <div className="flex flex-col gap-1">
                  {leg.walkSteps && leg.walkSteps.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => setExpandedLegId(stopsOpen ? null : leg.id)}
                      className="flex w-fit max-w-full items-center gap-1.5 rounded-lg py-0.5 text-left text-xs text-[var(--wl-muted)] hover:text-[var(--wl-text)]"
                    >
                      <span>
                        {leg.distanceMetres
                          ? `${formatDistanceMetres(leg.distanceMetres)} · ${leg.estimatedDurationMinutes}′`
                          : `${leg.estimatedDurationMinutes}′ walk`}
                        {` · ${leg.walkSteps.length} ${leg.walkSteps.length === 1 ? 'turn' : 'turns'}`}
                      </span>
                      {stopsOpen ? (
                        <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                      )}
                    </button>
                  ) : (
                    <span className="text-xs text-[var(--wl-muted)]">
                      {leg.distanceMetres
                        ? `${formatDistanceMetres(leg.distanceMetres)} · ${leg.estimatedDurationMinutes}′`
                        : `${leg.estimatedDurationMinutes}′ walk`}
                    </span>
                  )}

                  {stopsOpen && leg.walkSteps && leg.walkSteps.length > 0 && (
                    <ul className="my-1 flex flex-col gap-1.5 pl-0.5">
                      {leg.walkSteps.map((step, stepIdx) => {
                        const isCurStep = isActive && activeWalkStepIndex === stepIdx;
                        return (
                          <li
                            key={`${leg.id}-turn-${stepIdx}`}
                            className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs ${
                              isCurStep
                                ? 'bg-[var(--wl-gps-surface)] font-semibold text-[var(--wl-text)]'
                                : 'text-[var(--wl-muted)]'
                            }`}
                          >
                            <span className="flex min-w-0 items-center gap-1.5">
                              <WalkTurnIcon
                                direction={step.turnDirection}
                                className={`h-3.5 w-3.5 shrink-0 ${
                                  isCurStep ? 'text-[#0ea5e9]' : ''
                                }`}
                              />
                              <span className="truncate">{step.description}</span>
                            </span>
                            {step.distanceMetres > 0 && (
                              <span className="shrink-0 text-[11px] tabular-nums">
                                {formatDistanceMetres(step.distanceMetres)}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={leg.intermediateStops.length === 0}
                  onClick={() => setExpandedLegId(stopsOpen ? null : leg.id)}
                  className="flex w-fit max-w-full items-center gap-1.5 rounded-lg py-0.5 text-left disabled:cursor-default"
                >
                  <LineColorPill
                    label={leg.serviceName}
                    mode={leg.mode}
                    colour={leg.lineColour}
                    muted={isDone}
                  />
                  <span className="truncate text-xs text-[var(--wl-muted)]">
                    {leg.towards ? `→ ${leg.towards} · ` : ''}
                    {leg.intermediateStops.length + 1}{' '}
                    {leg.intermediateStops.length === 0 ? 'stop' : 'stops'}
                  </span>
                  {leg.intermediateStops.length > 0 &&
                    (stopsOpen ? (
                      <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[var(--wl-muted)]" />
                    ) : (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--wl-muted)]" />
                    ))}
                </button>
              )}

              {stopsOpen && leg.intermediateStops.length > 0 && (
                <ul className="my-1 flex flex-col gap-1 pl-1.5">
                  {leg.intermediateStops.map((stop, sIdx) => {
                    const canSync = Boolean(isActive && onSyncStop && leg.mode !== 'walking');
                    const isPassed =
                      isActive &&
                      typeof confirmedStopIndex === 'number' &&
                      sIdx <= confirmedStopIndex;
                    return (
                      <li key={`${stop.id}-${sIdx}`}>
                        {canSync ? (
                          <button
                            type="button"
                            onClick={() => onSyncStop?.(sIdx)}
                            className="flex w-full items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-left text-xs transition-colors hover:bg-[var(--wl-surface-elevated)]"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span
                                className="h-1.5 w-1.5 shrink-0 rounded-full"
                                style={{
                                  backgroundColor: isPassed ? '#16a34a' : lineColour,
                                }}
                              />
                              <span
                                className={`truncate ${
                                  isPassed
                                    ? 'text-[var(--wl-muted)] line-through'
                                    : 'font-medium text-[var(--wl-text)]'
                                }`}
                              >
                                {stop.name}
                              </span>
                            </span>
                            <span className="shrink-0 text-[10px] font-semibold text-[#0ea5e9]">
                              {isPassed ? 'Passed' : 'Tap to sync'}
                            </span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-[var(--wl-muted)]">
                            <span
                              className="h-1.5 w-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: lineColour }}
                            />
                            <span className="truncate">{stop.name}</span>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}

              {!hideBottomRow && (
                <div className="flex items-center gap-1.5">
                  <span
                    className={`truncate text-sm ${
                      isDone ? 'text-[var(--wl-muted)]' : 'text-[var(--wl-text)]'
                    }`}
                  >
                    {stripRedundantStopSuffix(leg.endLocation.name, leg.alightingStop?.stopLetter)}
                  </span>
                  {leg.alightingStop?.stopLetter && (
                    <LondonStopDisc
                      letter={leg.alightingStop.stopLetter}
                      isClosed={leg.alightingStopStatus?.category === 'reported_closure'}
                    />
                  )}
                  <StopHealthGlyph category={leg.alightingStopStatus?.category} />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
