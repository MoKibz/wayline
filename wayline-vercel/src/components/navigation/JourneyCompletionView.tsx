'use client';

import { useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  Home,
} from 'lucide-react';
import type { SavedPlaceCategory } from '@/domain/types';
import { formatLondonTime } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { ModeBadge } from '@/components/common/TransportBadges';
import { RouteVisualiser } from '@/components/visualisation/RouteVisualiser';

/**
 * Journey Completion Screen (Section 34).
 */
export function JourneyCompletionView() {
  const summary = useWaylineStore((s) => s.completionSummary);
  const upsertSavedPlace = useWaylineStore((s) => s.upsertSavedPlace);
  const setScreen = useWaylineStore((s) => s.setScreen);

  const [savedAs, setSavedAs] = useState<SavedPlaceCategory | null>(null);

  if (!summary) {
    return (
      <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-6 text-center">
        <button
          type="button"
          onClick={() => setScreen('home')}
          className="min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950"
        >
          Return home
        </button>
      </div>
    );
  }

  const { journey, actualDurationMinutes, estimatedDurationMinutes, modesUsed } =
    summary;

  return (
    <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-3xl border-2 border-emerald-500/45 bg-[var(--wl-surface)] p-6 shadow-2xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Destination reached</span>
          </div>

          <h1 className="font-display text-2xl font-bold text-[var(--wl-text)] sm:text-3xl">
            Welcome to {journey.destination.name}
          </h1>
          <p className="mt-1 text-xs text-[var(--wl-muted)]">
            Completed at {formatLondonTime(summary.completedAt)} from{' '}
            {journey.origin.name}
          </p>

          <div className="my-5 grid grid-cols-2 gap-3">
            <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--wl-muted)]">
                Measured time
              </span>
              <div className="mt-1 font-display text-2xl font-bold text-emerald-600 dark:text-emerald-300">
                {actualDurationMinutes} min
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--wl-muted)]">
                TfL estimate
              </span>
              <div className="mt-1 font-display text-2xl font-bold text-[var(--wl-text)]">
                {estimatedDurationMinutes} min
              </div>
            </div>
          </div>

          <div className="mb-5">
            <span className="mb-2 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
              Transport modes used
            </span>
            <div className="flex flex-wrap gap-1.5">
              {modesUsed.map((m) => (
                <ModeBadge key={m} mode={m} />
              ))}
            </div>
          </div>

          {/* Save destination quick actions */}
          <div className="mb-5 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[var(--wl-text)]">
              {savedAs ? (
                <>
                  <BookmarkCheck
                    className="h-4 w-4 text-emerald-500"
                    aria-hidden="true"
                  />
                  <span>Saved {journey.destination.name}!</span>
                </>
              ) : (
                <>
                  <BookmarkPlus
                    className="h-4 w-4 text-cyan-500"
                    aria-hidden="true"
                  />
                  <span>Save {journey.destination.name} for next time</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['home', 'Save as Home'],
                  ['university', 'Save as University'],
                  ['work', 'Save as Work'],
                  ['custom', 'Save to Places'],
                ] as const
              ).map(([cat, label]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    upsertSavedPlace({
                      label:
                        cat === 'custom'
                          ? journey.destination.name
                          : cat.charAt(0).toUpperCase() + cat.slice(1),
                      category: cat,
                      location: journey.destination,
                    });
                    setSavedAs(cat);
                  }}
                  className={`min-h-8 rounded-xl border px-3 py-1 text-xs font-semibold ${
                    savedAs === cat
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : 'border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-text)] hover:border-cyan-400/60'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setScreen('home')}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-5 py-3 font-display text-base font-bold text-slate-950 shadow-lg hover:bg-cyan-300"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Return home</span>
          </button>
        </div>
      </div>

      {/* Subtle 3D completion route overview */}
      <div className="lg:col-span-6">
        <RouteVisualiser journey={journey} heightClass="h-72 sm:h-96" />
      </div>
    </div>
  );
}
