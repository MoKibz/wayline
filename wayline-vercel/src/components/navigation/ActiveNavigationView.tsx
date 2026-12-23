'use client';

import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Compass,
  Crosshair,
  Flag,
  Loader2,
  MapPin,
  RefreshCw,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import {
  buildNextActionInstruction,
  resolveReplanOrigin,
} from '@/domain/rerouting';
import { isTransitLeg } from '@/domain/scoring';
import type { Location, ManualConfirmationAction } from '@/domain/types';
import { waylineApi } from '@/lib/api-client';
import { formatLondonTime } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import {
  JourneyStageStrip,
  ModeBadge,
  StopStatusBadge,
} from '@/components/common/TransportBadges';
import { LocationSearchCombobox } from '@/components/planner/LocationSearchCombobox';
import { RouteVisualiser } from '@/components/visualisation/RouteVisualiser';
import { LiveArrivalsCard } from './LiveArrivalsCard';

export function ActiveNavigationView() {
  const session = useWaylineStore((s) => s.activeSession);
  const mutedPreviousJourney = useWaylineStore((s) => s.mutedPreviousJourney);
  const settings = useWaylineStore((s) => s.settings);
  const isOffline = useWaylineStore((s) => s.isOffline);

  const confirmJourneyAction = useWaylineStore((s) => s.confirmJourneyAction);
  const setLiveLocationTracking = useWaylineStore(
    (s) => s.setLiveLocationTracking
  );
  const applyRerouteResult = useWaylineStore((s) => s.applyRerouteResult);
  const endActiveJourney = useWaylineStore((s) => s.endActiveJourney);
  const updateSettings = useWaylineStore((s) => s.updateSettings);
  const setScreen = useWaylineStore((s) => s.setScreen);

  const [manualStopDialogOpen, setManualStopDialogOpen] = useState(false);
  const [manualStopLocation, setManualStopLocation] = useState<Location | null>(
    null
  );
  const [isReplanning, setIsReplanning] = useState(false);
  const [replanError, setReplanError] = useState<string | null>(null);

  if (!session) {
    return (
      <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-6 text-center">
        <p className="text-sm text-[var(--wl-muted)]">
          No active journey in progress.
        </p>
        <button
          type="button"
          onClick={() => setScreen('home')}
          className="mt-4 min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950"
        >
          Start a new search
        </button>
      </div>
    );
  }

  const { journey, progress } = session;
  const nextStep = buildNextActionInstruction(journey, progress);
  const currentLeg = nextStep.currentLeg;
  const remainingLegs = journey.legs.slice(progress.currentLegIndex);
  const remainingMinutes = remainingLegs.reduce(
    (sum, l) => sum + l.estimatedDurationMinutes,
    0
  );
  const isFinalLeg = progress.currentLegIndex >= journey.legs.length - 1;

  const triggerManualReplan = async (
    customOrigin?: Location,
    reason: 'manual_request' | 'missed_stop' = 'manual_request'
  ) => {
    setIsReplanning(true);
    setReplanError(null);
    try {
      const originToUse =
        customOrigin ||
        resolveReplanOrigin(journey, progress, progress.lastKnownGps);

      const res = await waylineApi.replanJourney({
        currentJourneyId: journey.id,
        destination: journey.destination,
        preferences: session.preferences,
        currentLegIndex: progress.currentLegIndex,
        phase: progress.phase,
        replanOrigin: originToUse,
        explicitReason: reason,
        lastReroutedAt: null,
      });

      if (res.reroute) {
        applyRerouteResult(res.reroute);
      } else if (res.recommended) {
        applyRerouteResult({
          triggered: true,
          reason,
          headline: 'Route refreshed',
          explanation: `Updated directions from ${originToUse.name}.`,
          nextAction: buildNextActionInstruction(res.recommended).headline,
          previousJourney: journey,
          replacementJourney: res.recommended,
          durationDeltaMinutes:
            res.recommended.estimatedDurationMinutes -
            journey.estimatedDurationMinutes,
          occurredAt: new Date().toISOString(),
          recoveryFailed: false,
        });
      } else {
        setReplanError(
          'No alternative routes are currently available matching your preferences.'
        );
      }
    } catch (err) {
      setReplanError(
        err instanceof Error
          ? err.message
          : 'Could not recalculate route right now.'
      );
    } finally {
      setIsReplanning(false);
    }
  };

  // Determine explicit manual confirmation buttons for current stage (Section 14)
  const confirmationButtons: Array<{
    action: ManualConfirmationAction;
    label: string;
    primary?: boolean;
  }> = [];

  if (currentLeg) {
    if (currentLeg.mode === 'walking') {
      if (isFinalLeg) {
        confirmationButtons.push({
          action: 'arrived_destination',
          label: 'Confirm arrival at destination',
          primary: true,
        });
      } else {
        confirmationButtons.push({
          action: 'arrived_at_stop',
          label: 'Arrived at stop',
          primary: true,
        });
        confirmationButtons.push({
          action: 'completed_walk',
          label: 'Completed walking segment',
        });
      }
    } else if (progress.phase === 'wait_to_board' || progress.phase === 'walk_to_stop') {
      confirmationButtons.push({
        action: 'boarded_service',
        label:
          currentLeg.mode === 'public-bus' ? 'Boarded bus' : 'Boarded train',
        primary: true,
      });
    } else if (progress.phase === 'in_transit') {
      confirmationButtons.push({
        action: 'alighted_service',
        label: isFinalLeg ? 'Got off (Arrived)' : 'Got off service',
        primary: true,
      });
    }
  }

  return (
    <div className="space-y-4">
      {/* Top status bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-500/35 bg-cyan-500/10 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-bold text-cyan-800 dark:text-cyan-200">
          <Compass className="h-4 w-4" aria-hidden="true" />
          <span>
            Active Navigation · Stage {progress.currentLegIndex + 1} of{' '}
            {journey.legs.length}
          </span>
          {isOffline && (
            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-800 dark:text-amber-200">
              Offline — live checks paused
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={settings.voiceGuidance}
            onClick={() =>
              updateSettings({ voiceGuidance: !settings.voiceGuidance })
            }
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--wl-text)]"
          >
            {settings.voiceGuidance ? (
              <Volume2 className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5 text-[var(--wl-muted)]" aria-hidden="true" />
            )}
            <span>{settings.voiceGuidance ? 'Voice on' : 'Voice off'}</span>
          </button>

          <button
            type="button"
            aria-pressed={session.useLiveLocation}
            onClick={() => setLiveLocationTracking(!session.useLiveLocation)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 py-1 text-xs font-semibold text-[var(--wl-text)]"
          >
            <Crosshair
              className={`h-3.5 w-3.5 ${
                session.useLiveLocation
                  ? 'text-emerald-500'
                  : 'text-[var(--wl-muted)]'
              }`}
              aria-hidden="true"
            />
            <span>{session.useLiveLocation ? 'GPS active' : 'Enable GPS'}</span>
          </button>

          <button
            type="button"
            onClick={() => endActiveJourney(false)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-300"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>End journey</span>
          </button>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
        {/* Left column: Prominent Immediate Next Action & Controls */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-3xl border-2 border-cyan-400/50 bg-[var(--wl-surface)] p-5 shadow-xl sm:p-6">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold uppercase tracking-widest text-cyan-600 dark:text-cyan-300">
                Next step
              </span>
              <span className="text-xs font-bold text-[var(--wl-muted)]">
                ~{remainingMinutes} min left · Est. arrival{' '}
                {formatLondonTime(journey.estimatedArrivalTime)}
              </span>
            </div>

            <h1 className="font-display text-2xl font-bold leading-tight text-[var(--wl-text)] sm:text-3xl">
              {nextStep.headline}
            </h1>
            <p className="mt-1.5 text-sm font-semibold text-[var(--wl-muted)]">
              {nextStep.subline}
            </p>

            {currentLeg && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <ModeBadge
                  mode={currentLeg.mode}
                  label={currentLeg.serviceName}
                  colour={currentLeg.lineColour}
                />
                {currentLeg.towards && (
                  <span className="text-xs font-semibold text-[var(--wl-muted)]">
                    Towards {currentLeg.towards}
                  </span>
                )}
                {currentLeg.boardingStopStatus && (
                  <StopStatusBadge status={currentLeg.boardingStopStatus} />
                )}
              </div>
            )}

            {nextStep.thenText && (
              <div className="mt-4 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3.5 py-2.5 text-xs text-[var(--wl-muted)]">
                <strong className="text-[var(--wl-text)]">Then:</strong>{' '}
                {nextStep.thenText}
              </div>
            )}

            {/* Current leg disruption warning */}
            {currentLeg && currentLeg.disruptions.length > 0 && (
              <div
                role="alert"
                className="mt-4 rounded-2xl border border-amber-500/45 bg-amber-500/12 p-3 text-xs text-amber-900 dark:text-amber-200"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div>
                    <div className="font-bold">
                      {currentLeg.disruptions[0].title}
                    </div>
                    <p className="mt-0.5">
                      {currentLeg.disruptions[0].plainExplanation}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Manual Stage Confirmation Controls (Section 14: never rely on underground GPS alone!) */}
            <div className="mt-5 flex flex-wrap gap-2.5">
              {confirmationButtons.map((btn) => (
                <button
                  key={btn.action}
                  type="button"
                  onClick={() => confirmJourneyAction(btn.action)}
                  className={
                    btn.primary
                      ? 'inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-4 py-2.5 font-display text-sm font-bold text-slate-950 shadow-md hover:bg-cyan-300'
                      : 'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-4 py-2.5 text-xs font-bold text-[var(--wl-text)] hover:border-cyan-400/60'
                  }
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  <span>{btn.label}</span>
                </button>
              ))}

              <button
                type="button"
                onClick={() => endActiveJourney(true)}
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-500/20"
              >
                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                <span>I’ve arrived</span>
              </button>
            </div>

            {/* Missed stop / Manual position update / Force recalculate */}
            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--wl-border)] pt-3.5">
              <button
                type="button"
                disabled={isReplanning || isOffline}
                onClick={() => void triggerManualReplan(undefined, 'missed_stop')}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] hover:border-cyan-400/60 disabled:opacity-50"
              >
                {isReplanning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                )}
                <span>Missed stop / Replan</span>
              </button>

              <button
                type="button"
                disabled={isOffline}
                onClick={() => {
                  setManualStopLocation(null);
                  setManualStopDialogOpen(true);
                }}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] hover:border-cyan-400/60 disabled:opacity-50"
              >
                <MapPin className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                <span>Update my stop manually</span>
              </button>
            </div>

            {replanError && (
              <p
                role="alert"
                className="mt-2.5 text-xs font-medium text-red-600 dark:text-red-300"
              >
                {replanError}
              </p>
            )}
          </div>

          {/* Live Arrivals Card when waiting for or approaching a transit leg (Section 16) */}
          {currentLeg && isTransitLeg(currentLeg) && (
            <LiveArrivalsCard leg={currentLeg} />
          )}

          {/* Animated Journey Timeline & Expandable Full Route */}
          <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
              Journey progress to {journey.destination.name}
            </h2>
            <JourneyStageStrip journey={journey} progress={progress} />

            <details className="mt-4 border-t border-[var(--wl-border)] pt-3">
              <summary className="text-xs font-bold text-cyan-600 dark:text-cyan-300">
                Show all remaining instructions ({remainingLegs.length}{' '}
                {remainingLegs.length === 1 ? 'stage' : 'stages'})
              </summary>
              <ol role="list" className="mt-3 space-y-3 text-xs">
                {journey.legs.map((leg, idx) => {
                  const done = idx < progress.currentLegIndex;
                  const active = idx === progress.currentLegIndex;
                  return (
                    <li
                      key={`${leg.id}-${idx}`}
                      className={`rounded-xl border p-3 ${
                        active
                          ? 'border-cyan-400/60 bg-cyan-500/10'
                          : done
                            ? 'border-[var(--wl-border)] opacity-55'
                            : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-bold">
                        <span>
                          {idx + 1}. {leg.instructionSummary}
                        </span>
                        <span>{formatLondonTime(leg.departureTime)}</span>
                      </div>
                      <div className="mt-1 text-[var(--wl-muted)]">
                        {leg.startLocation.name} → {leg.endLocation.name} (
                        {leg.estimatedDurationMinutes} min)
                      </div>
                    </li>
                  );
                })}
              </ol>
            </details>
          </div>
        </div>

        {/* Right column: Journey-focused 3D / 2D Map */}
        <div className="lg:col-span-6">
          <RouteVisualiser
            journey={journey}
            mutedPreviousJourney={mutedPreviousJourney}
            activeLegIndex={progress.currentLegIndex}
            userGps={progress.lastKnownGps || null}
            heightClass="h-72 sm:h-[26rem] lg:h-[33rem]"
          />
        </div>
      </div>

      {/* Underground / manual stop override dialog */}
      <NativeModalDialog
        open={manualStopDialogOpen}
        onClose={() => setManualStopDialogOpen(false)}
        title="Update your current stop"
        subtitle="Useful underground or inside stations where phone GPS is unavailable."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualStopLocation) return;
            setManualStopDialogOpen(false);
            void triggerManualReplan(manualStopLocation, 'manual_request');
          }}
          className="space-y-4"
        >
          <LocationSearchCombobox
            id="wl-manual-current-stop"
            label="Station, bus stop or postcode you are currently at"
            placeholder="e.g. Bank, Holborn, E15 1AZ"
            value={manualStopLocation}
            onChange={setManualStopLocation}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setManualStopDialogOpen(false)}
              className="min-h-10 rounded-xl border border-[var(--wl-border)] px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!manualStopLocation}
              className="min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              Replan from here
            </button>
          </div>
        </form>
      </NativeModalDialog>
    </div>
  );
}
