'use client';

import { useState } from 'react';
import {
  Accessibility,
  AlertTriangle,
  ArrowLeft,
  BookmarkPlus,
  CheckCircle2,
  Clock,
  Footprints,
  HelpCircle,
  Layers,
  Play,
  Sparkles,
} from 'lucide-react';
import { isTransitLeg } from '@/domain/scoring';
import { formatAgeLabel, formatLondonTime } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import {
  JourneyStageStrip,
  ModeBadge,
  StopStatusBadge,
} from '@/components/common/TransportBadges';
import { RouteVisualiser } from '@/components/visualisation/RouteVisualiser';

export function RecommendedJourneyView() {
  const journey = useWaylineStore((s) => s.recommendedJourney);
  const alternatives = useWaylineStore((s) => s.alternativeJourneys);
  const preferences = useWaylineStore((s) => s.preferences);
  const isOffline = useWaylineStore((s) => s.isOffline);

  const setScreen = useWaylineStore((s) => s.setScreen);
  const startActiveJourney = useWaylineStore((s) => s.startActiveJourney);
  const selectAlternativeJourney = useWaylineStore(
    (s) => s.selectAlternativeJourney
  );
  const upsertSavedPlace = useWaylineStore((s) => s.upsertSavedPlace);

  const [alternativesOpen, setAlternativesOpen] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  if (!journey) {
    return (
      <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-6 text-center">
        <p className="text-sm text-[var(--wl-muted)]">
          No journey currently selected.
        </p>
        <button
          type="button"
          onClick={() => setScreen('home')}
          className="mt-4 min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950"
        >
          Plan a journey
        </button>
      </div>
    );
  }

  // Collect any verified replacement bus stop advice across legs (Section 12)
  const replacementAdvisories = journey.legs
    .map((l) => l.boardingStopStatus?.replacementStop)
    .filter((r): r is NonNullable<typeof r> => Boolean(r));

  return (
    <div className="space-y-5">
      {/* Top back bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setScreen('home')}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--wl-text)] hover:border-cyan-400/60"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Edit search</span>
        </button>

        <div className="flex items-center gap-2 text-xs text-[var(--wl-muted)]">
          <span>
            {isOffline
              ? 'Offline — showing last fetched route'
              : formatAgeLabel(journey.freshness.fetchedAt)}
          </span>
          <button
            type="button"
            onClick={() => {
              upsertSavedPlace({
                label: journey.destination.name,
                category: 'custom',
                location: journey.destination,
                preferredProfile: preferences.profile,
              });
              setSavedToast(true);
              setTimeout(() => setSavedToast(false), 2600);
            }}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3 py-1 font-semibold text-[var(--wl-text)] hover:border-cyan-400/60"
          >
            <BookmarkPlus className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
            <span>{savedToast ? 'Saved!' : 'Save destination'}</span>
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left: Decision-first Recommended Route Summary & Steps */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5 shadow-xl sm:p-6">
            {/* Recommendation explanation header (Section 7, 10, 31) */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/40 bg-cyan-500/15 px-3 py-1 text-xs font-bold text-cyan-800 dark:text-cyan-200">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Recommended · {journey.primaryReason}</span>
              </span>
              {journey.recommendationReasons.slice(1).map((reason) => (
                <span
                  key={reason}
                  className="inline-flex items-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--wl-muted)]"
                >
                  {reason}
                </span>
              ))}
            </div>

            {/* Duration & Estimated Arrival (never presented as guaranteed! Section 10) */}
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-[var(--wl-border)] pb-4">
              <div>
                <div className="font-display text-4xl font-bold tracking-tight text-[var(--wl-text)] sm:text-5xl">
                  {journey.estimatedDurationMinutes}{' '}
                  <span className="text-xl font-semibold text-[var(--wl-muted)]">
                    min
                  </span>
                </div>
                <p className="mt-1 text-xs text-[var(--wl-muted)]">
                  {journey.origin.name} → {journey.destination.name}
                </p>
              </div>
              <div className="text-right">
                <div className="inline-flex items-center gap-1.5 font-display text-lg font-bold text-[var(--wl-text)]">
                  <Clock className="h-4 w-4 text-cyan-500" aria-hidden="true" />
                  <span>
                    Est. arrival {formatLondonTime(journey.estimatedArrivalTime)}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-[var(--wl-muted)]">
                  Departs ~{formatLondonTime(journey.departureTime)} · Estimate based on
                  live TfL data
                </p>
              </div>
            </div>

            {/* Key stats bar */}
            <div className="my-4 flex flex-wrap items-center gap-3 text-xs font-semibold text-[var(--wl-muted)]">
              <span>
                {journey.changesCount === 0
                  ? 'Direct (0 changes)'
                  : `${journey.changesCount} ${
                      journey.changesCount === 1 ? 'change' : 'changes'
                    }`}
              </span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Footprints className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {journey.walkingDurationMinutes} min walking
                  {journey.walkingDistanceMetres > 0
                    ? ` (${journey.walkingDistanceMetres}m)`
                    : ''}
                </span>
              </span>
              {journey.stepFreeCompliant && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                    <Accessibility className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>No stairs reported</span>
                  </span>
                </>
              )}
            </div>

            {/* Animated Stage Strip */}
            <div className="mb-4">
              <JourneyStageStrip journey={journey} />
            </div>

            {/* Verified replacement bus stop banner if applicable */}
            {replacementAdvisories.map((rep) => (
              <div
                key={rep.stopId}
                role="alert"
                className="mb-3 rounded-2xl border border-amber-500/45 bg-amber-500/15 p-3.5 text-xs text-amber-900 dark:text-amber-200"
              >
                <p className="font-bold">{rep.instruction}</p>
              </div>
            ))}

            {/* Relevant disruption warnings */}
            {journey.disruptions.length > 0 && (
              <div className="mb-4 space-y-2">
                {journey.disruptions.map((d) => (
                  <div
                    key={d.id}
                    className={`rounded-2xl border p-3.5 text-xs ${
                      d.severity === 'blocking'
                        ? 'border-red-500/45 bg-red-500/12 text-red-900 dark:text-red-200'
                        : 'border-amber-500/45 bg-amber-500/12 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <AlertTriangle
                        className="mt-0.5 h-4 w-4 shrink-0"
                        aria-hidden="true"
                      />
                      <div>
                        <div className="font-bold">{d.title}</div>
                        <p className="mt-0.5 opacity-90">{d.plainExplanation}</p>
                        <p className="mt-1 font-semibold">{d.actionableAdvice}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Uncertainty disclosure when stop disruption feed could not confirm every stop (Section 12) */}
            {(journey.hasUncertainStops ||
              journey.freshness.hasIncompleteDisruptionData) && (
              <div className="mb-4 flex items-start gap-2 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3 text-xs text-[var(--wl-muted)]">
                <HelpCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                  aria-hidden="true"
                />
                <span>
                  Closure status could not be confirmed by TfL for one or more
                  stops on this route. Check on-street signage when boarding.
                </span>
              </div>
            )}

            {/* Primary & Secondary CTAs (Sections 11 & 31) */}
            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="button"
                onClick={() => startActiveJourney()}
                className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-5 py-3 font-display text-base font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition-colors hover:bg-cyan-300"
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Start journey</span>
              </button>

              {alternatives.length > 0 && (
                <button
                  type="button"
                  onClick={() => setAlternativesOpen(true)}
                  className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-4 py-3 text-sm font-bold text-[var(--wl-text)] transition-colors hover:border-cyan-400/60"
                >
                  <Layers className="h-4 w-4 text-cyan-500" aria-hidden="true" />
                  <span>View alternative routes ({alternatives.length})</span>
                </button>
              )}
            </div>
          </div>

          {/* Detailed Leg-by-Leg Instructions & Stop Statuses */}
          <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5">
            <h2 className="mb-4 font-display text-base font-bold text-[var(--wl-text)]">
              Step-by-step instructions
            </h2>
            <ol role="list" className="space-y-4">
              {journey.legs.map((leg, idx) => (
                <li
                  key={`${leg.id}-${idx}`}
                  className="relative border-l-2 border-cyan-500/40 pl-4"
                >
                  <span
                    className="absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 border-[var(--wl-surface)] bg-cyan-400"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <ModeBadge
                      mode={leg.mode}
                      label={leg.serviceName}
                      colour={leg.lineColour}
                    />
                    <span className="text-xs font-semibold text-[var(--wl-muted)]">
                      {formatLondonTime(leg.departureTime)} →{' '}
                      {formatLondonTime(leg.arrivalTime)} (
                      {leg.estimatedDurationMinutes} min)
                    </span>
                  </div>

                  <p className="mt-1.5 text-sm font-bold text-[var(--wl-text)]">
                    {leg.instructionSummary}
                    {leg.towards ? ` · towards ${leg.towards}` : ''}
                  </p>

                  {isTransitLeg(leg) ? (
                    <div className="mt-2 space-y-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Board:</strong> {leg.startLocation.name}
                        </span>
                        <StopStatusBadge status={leg.boardingStopStatus} />
                      </div>
                      {leg.intermediateStops.length > 0 && (
                        <div className="text-[11px] text-[var(--wl-muted)]">
                          {leg.intermediateStops.length} intermediate{' '}
                          {leg.intermediateStops.length === 1 ? 'stop' : 'stops'}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>Get off:</strong> {leg.endLocation.name}
                        </span>
                        <StopStatusBadge status={leg.alightingStopStatus} />
                      </div>
                    </div>
                  ) : (
                    leg.distanceMetres !== undefined && (
                      <p className="mt-1 text-xs text-[var(--wl-muted)]">
                        Walking distance: {leg.distanceMetres} metres
                      </p>
                    )
                  )}

                  {leg.detailedSteps.length > 0 && (
                    <details className="mt-2 text-xs text-[var(--wl-muted)]">
                      <summary className="font-semibold text-cyan-600 dark:text-cyan-300">
                        Walking turn-by-turn ({leg.detailedSteps.length} steps)
                      </summary>
                      <ul className="mt-1.5 list-disc space-y-1 pl-4">
                        {leg.detailedSteps.map((st, sIdx) => (
                          <li key={sIdx}>{st}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Right: Interactive 3D / 2D Route Visualisation */}
        <div className="lg:col-span-6">
          <RouteVisualiser
            journey={journey}
            heightClass="h-80 sm:h-[26rem] lg:h-[34rem]"
          />
        </div>
      </div>

      {/* Secondary Action Modal: "View alternative routes" (Section 11) */}
      <NativeModalDialog
        open={alternativesOpen}
        onClose={() => setAlternativesOpen(false)}
        title="Alternative routes"
        subtitle="Compared against Wayline’s recommended journey."
      >
        <div className="space-y-3">
          {alternatives.map((alt) => (
            <div
              key={alt.id}
              className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-display text-xl font-bold text-[var(--wl-text)]">
                  {alt.estimatedDurationMinutes} min
                  <span className="ml-2 text-xs font-semibold text-[var(--wl-muted)]">
                    Est. arrival {formatLondonTime(alt.estimatedArrivalTime)}
                  </span>
                </div>
                {alt.comparisonWithRecommended && (
                  <span className="rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 py-0.5 text-xs font-semibold text-[var(--wl-muted)]">
                    {alt.comparisonWithRecommended.summaryText}
                  </span>
                )}
              </div>

              <div className="mt-2.5">
                <JourneyStageStrip journey={alt} />
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-[var(--wl-muted)]">
                <span>
                  {alt.changesCount === 0
                    ? 'Direct'
                    : `${alt.changesCount} ${
                        alt.changesCount === 1 ? 'change' : 'changes'
                      }`}
                </span>
                <span>·</span>
                <span>{alt.walkingDurationMinutes} min walking</span>
              </div>

              {alt.disruptions.length > 0 && (
                <div className="mt-2.5 flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-800 dark:text-amber-200">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{alt.disruptions[0].title}</span>
                </div>
              )}

              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    selectAlternativeJourney(alt);
                    setAlternativesOpen(false);
                  }}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Use this route</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </NativeModalDialog>
    </div>
  );
}
