'use client';

import {
  AlertTriangle,
  ArrowRight,
  Bike,
  Bus,
  CheckCircle2,
  Footprints,
  GitBranch,
  HelpCircle,
  TrainFront,
  TramFront,
  XOctagon,
} from 'lucide-react';
import { MODE_COLOURS, MODE_LABELS } from '@/domain/constants';
import type {
  Journey,
  JourneyProgress,
  StopStatus,
  StopStatusCategory,
  TransportMode,
} from '@/domain/types';

export function ModeIcon({
  mode,
  className = 'h-4 w-4',
}: {
  mode: TransportMode;
  className?: string;
}) {
  switch (mode) {
    case 'public-bus':
      return <Bus className={className} aria-hidden="true" />;
    case 'tram':
      return <TramFront className={className} aria-hidden="true" />;
    case 'walking':
      return <Footprints className={className} aria-hidden="true" />;
    case 'cycle':
      return <Bike className={className} aria-hidden="true" />;
    default:
      return <TrainFront className={className} aria-hidden="true" />;
  }
}

export function ModeBadge({
  mode,
  label,
  colour,
}: {
  mode: TransportMode;
  label?: string;
  colour?: string;
}) {
  const accent = colour || MODE_COLOURS[mode] || '#38bdf8';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--wl-text)]">
      <span
        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: accent }}
        aria-hidden="true"
      />
      <ModeIcon mode={mode} className="h-3.5 w-3.5 shrink-0 opacity-85" />
      <span>{label || MODE_LABELS[mode]}</span>
    </span>
  );
}

/**
 * Five-state StopStatus badge — never relies on colour alone (Sections 12 & 48).
 */
export function StopStatusBadge({ status }: { status?: StopStatus }) {
  if (!status) return null;

  const styles: Record<
    StopStatusCategory,
    { classes: string; Icon: typeof CheckCircle2 }
  > = {
    no_reported_disruption: {
      classes:
        'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
      Icon: CheckCircle2,
    },
    reported_closure: {
      classes: 'border-red-500/45 bg-red-500/15 text-red-700 dark:text-red-300',
      Icon: XOctagon,
    },
    restricted_service: {
      classes:
        'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300',
      Icon: AlertTriangle,
    },
    reported_diversion: {
      classes:
        'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:text-amber-300',
      Icon: GitBranch,
    },
    status_unavailable: {
      classes:
        'border-slate-400/40 bg-slate-500/15 text-slate-700 dark:text-slate-300',
      Icon: HelpCircle,
    },
  };

  const { classes, Icon } = styles[status.category];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{status.label}</span>
    </span>
  );
}

/**
 * Animated Journey Progress Strip: Walking -> Bus -> Underground -> Destination (Section 24).
 */
export function JourneyStageStrip({
  journey,
  progress,
}: {
  journey: Journey;
  progress?: JourneyProgress;
}) {
  const currentIdx = progress?.currentLegIndex ?? -1;
  const completedSet = new Set(progress?.completedLegIndices ?? []);

  return (
    <ol
      role="list"
      aria-label="Journey stages"
      className="flex flex-wrap items-center gap-1.5 text-xs"
    >
      {journey.legs.map((leg, idx) => {
        const isDone = completedSet.has(idx) || (currentIdx >= 0 && idx < currentIdx);
        const isCurrent = idx === currentIdx;
        const hasAlert = leg.disruptions.length > 0;

        return (
          <li key={`${leg.id}-${idx}`} className="flex items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold transition-colors ${
                isCurrent
                  ? 'border-cyan-400 bg-cyan-500/15 text-cyan-800 dark:text-cyan-200 ring-2 ring-cyan-400/30'
                  : isDone
                    ? 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-muted)] opacity-65'
                    : hasAlert
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-200'
                      : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]'
              }`}
            >
              {isDone ? (
                <CheckCircle2
                  className="h-3.5 w-3.5 text-emerald-500"
                  aria-hidden="true"
                />
              ) : (
                <ModeIcon mode={leg.mode} className="h-3.5 w-3.5" />
              )}
              <span>
                {leg.mode === 'walking'
                  ? `Walk ${leg.estimatedDurationMinutes}m`
                  : leg.serviceName}
              </span>
              {isCurrent && <span className="sr-only">(current stage)</span>}
              {isDone && <span className="sr-only">(completed)</span>}
            </span>
            <ArrowRight
              className="h-3.5 w-3.5 text-[var(--wl-muted)] opacity-60"
              aria-hidden="true"
            />
          </li>
        );
      })}
      <li>
        <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-1 font-semibold text-emerald-800 dark:text-emerald-300">
          <span>{journey.destination.name}</span>
        </span>
      </li>
    </ol>
  );
}
