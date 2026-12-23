'use client';

import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  RotateCcw,
} from 'lucide-react';
import { MODE_LABELS } from '@/domain/constants';
import { waylineApi } from '@/lib/api-client';
import { formatLondonTime } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { JourneyStageStrip } from '@/components/common/TransportBadges';
import { RouteVisualiser } from '@/components/visualisation/RouteVisualiser';

/**
 * Dedicated Disruption Recovery Screen (Sections 25 & 33).
 * Plain-language explanation of what happened, how it affects the traveller,
 * what they should do next, and animated muted-old vs illuminated-new route comparison.
 */
export function DisruptionRecoveryView() {
  const session = useWaylineStore((s) => s.activeSession);
  const mutedPreviousJourney = useWaylineStore((s) => s.mutedPreviousJourney);
  const acceptRerouteAndContinue = useWaylineStore(
    (s) => s.acceptRerouteAndContinue
  );
  const updatePreferences = useWaylineStore((s) => s.updatePreferences);
  const applyRerouteResult = useWaylineStore((s) => s.applyRerouteResult);
  const setScreen = useWaylineStore((s) => s.setScreen);

  const alert = session?.activeRerouteAlert;

  if (!session || !alert) {
    return (
      <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-6 text-center">
        <button
          type="button"
          onClick={() => setScreen(session ? 'active' : 'home')}
          className="min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950"
        >
          Return to navigation
        </button>
      </div>
    );
  }

  const replacement = alert.replacementJourney;

  const handleWidenModesAndRetry = async () => {
    const widerPrefs = {
      ...session.preferences,
      profile: 'fastest' as const,
      allowedModes: [],
    };
    updatePreferences(widerPrefs);
    const res = await waylineApi.planJourney({
      origin: alert.previousJourney.origin,
      destination: session.journey.destination,
      preferences: widerPrefs,
    });
    if (res.recommended) {
      applyRerouteResult({
        ...alert,
        replacementJourney: res.recommended,
        recoveryFailed: false,
        nextAction: `Follow ${res.recommended.legs[0]?.instructionSummary || 'updated route'}`,
        durationDeltaMinutes:
          res.recommended.estimatedDurationMinutes -
          alert.previousJourney.estimatedDurationMinutes,
      });
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-3xl border-2 border-amber-500/50 bg-[var(--wl-surface)] p-5 shadow-2xl sm:p-6">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
            <span>Disruption recovery</span>
          </div>

          <h1 className="font-display text-2xl font-bold text-[var(--wl-text)] sm:text-3xl">
            {alert.headline}
          </h1>

          {/* Plain language explanation */}
          <div className="mt-4 space-y-3 text-sm">
            <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--wl-muted)]">
                What happened
              </span>
              <p className="mt-1 font-medium text-[var(--wl-text)]">
                {alert.explanation}
              </p>
            </div>

            <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-3.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                What to do next
              </span>
              <p className="mt-1 font-bold text-[var(--wl-text)]">
                {alert.nextAction}
              </p>
            </div>
          </div>

          {replacement && !alert.recoveryFailed ? (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3.5 text-xs">
                <div>
                  <span className="text-[var(--wl-muted)]">Updated duration</span>
                  <div className="font-display text-xl font-bold text-[var(--wl-text)]">
                    {replacement.estimatedDurationMinutes} min
                    {alert.durationDeltaMinutes !== null &&
                      alert.durationDeltaMinutes !== 0 && (
                        <span
                          className={`ml-2 text-xs font-semibold ${
                            alert.durationDeltaMinutes > 0
                              ? 'text-amber-600 dark:text-amber-300'
                              : 'text-emerald-600 dark:text-emerald-300'
                          }`}
                        >
                          (
                          {alert.durationDeltaMinutes > 0
                            ? `+${alert.durationDeltaMinutes}`
                            : alert.durationDeltaMinutes}{' '}
                          min)
                        </span>
                      )}
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[var(--wl-muted)]">Updated arrival</span>
                  <div className="inline-flex items-center gap-1 font-display text-lg font-bold text-[var(--wl-text)]">
                    <Clock className="h-4 w-4 text-cyan-500" aria-hidden="true" />
                    <span>
                      ~{formatLondonTime(replacement.estimatedArrivalTime)}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
                  New route overview
                </span>
                <JourneyStageStrip journey={replacement} />
              </div>

              <button
                type="button"
                onClick={acceptRerouteAndContinue}
                className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-5 py-3 font-display text-base font-bold text-slate-950 shadow-lg hover:bg-cyan-300"
              >
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span>Continue with updated route</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="mt-5 space-y-3">
              {alert.suggestedWiderModes &&
                alert.suggestedWiderModes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleWidenModesAndRetry()}
                    className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-cyan-300"
                  >
                    <span>
                      Allow{' '}
                      {alert.suggestedWiderModes
                        .map((m) => MODE_LABELS[m])
                        .join(' + ')}{' '}
                      for an open route
                    </span>
                  </button>
                )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setScreen('home')}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-4 text-xs font-bold text-[var(--wl-text)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Edit search or preferences</span>
                </button>
                <button
                  type="button"
                  onClick={acceptRerouteAndContinue}
                  className="inline-flex min-h-10 items-center justify-center rounded-xl border border-[var(--wl-border)] px-4 text-xs font-semibold text-[var(--wl-muted)]"
                >
                  Keep current instructions
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Right: 3D/2D Disruption Animation (muted red dashed old route vs bright replacement route) */}
      <div className="space-y-2 lg:col-span-6">
        <RouteVisualiser
          journey={replacement || session.journey}
          mutedPreviousJourney={mutedPreviousJourney || alert.previousJourney}
          heightClass="h-72 sm:h-96 lg:h-[31rem]"
        />
        <p className="px-1 text-xs text-[var(--wl-muted)]">
          Dashed coral path indicates the disrupted previous route; solid
          illuminated path shows your updated open route.
        </p>
      </div>
    </div>
  );
}
