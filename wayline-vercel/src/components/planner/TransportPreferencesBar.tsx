'use client';

import { useState } from 'react';
import { Accessibility, ChevronDown, Clock, SlidersHorizontal } from 'lucide-react';
import {
  FILTERABLE_TRANSIT_MODES,
  MODE_LABELS,
  PREFERENCE_PROFILES,
} from '@/domain/constants';
import type { JourneyPreferences, PreferenceProfile, TransportMode } from '@/domain/types';
import { getNowLondonTime, getTodayLondonDate } from '@/lib/time';

export interface TransportPreferencesBarProps {
  preferences: JourneyPreferences;
  onSelectProfile: (profile: PreferenceProfile) => void;
  onToggleMode: (mode: TransportMode) => void;
  onUpdatePreferences: (patch: Partial<JourneyPreferences>) => void;
}

export function TransportPreferencesBar({
  preferences,
  onSelectProfile,
  onToggleMode,
  onUpdatePreferences,
}: TransportPreferencesBarProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="space-y-3">
      {/* Primary preference pills (Section 9) */}
      <div>
        <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
          Route preference
        </span>
        <div
          role="group"
          aria-label="Primary journey preference"
          className="flex flex-wrap gap-1.5"
        >
          {PREFERENCE_PROFILES.map((prof) => {
            const active = preferences.profile === prof.id;
            return (
              <button
                key={prof.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectProfile(prof.id)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                  active
                    ? 'border-cyan-400 bg-cyan-400 text-slate-950 shadow-sm'
                    : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:border-cyan-400/50'
                }`}
              >
                {prof.id === 'step-free' && (
                  <Accessibility className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{prof.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Progressive disclosure for individual mode filters & departure time */}
      <div className="rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)]">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((e) => !e)}
          className="flex min-h-10 w-full items-center justify-between gap-2 px-3.5 py-2 text-left text-xs font-semibold text-[var(--wl-text)]"
        >
          <span className="inline-flex items-center gap-2">
            <SlidersHorizontal
              className="h-3.5 w-3.5 text-cyan-500"
              aria-hidden="true"
            />
            <span>Transport filters &amp; departure time</span>
          </span>
          <span className="inline-flex items-center gap-1.5 text-[var(--wl-muted)]">
            <span>
              {preferences.departureMode === 'now'
                ? 'Leave now'
                : `${
                    preferences.departureMode === 'arrive-by'
                      ? 'Arrive by'
                      : 'Depart'
                  } ${preferences.time || ''}`}
              {preferences.allowedModes.length > 0
                ? ` · ${preferences.allowedModes.length} modes`
                : ''}
            </span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${
                expanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {expanded && (
          <div className="space-y-4 border-t border-[var(--wl-border)] px-3.5 py-3.5">
            {/* Departure timing */}
            <fieldset>
              <legend className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-[var(--wl-muted)]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>When are you travelling? (London time)</span>
              </legend>
              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    ['now', 'Leave now'],
                    ['depart-at', 'Depart at'],
                    ['arrive-by', 'Arrive by'],
                  ] as const
                ).map(([mode, text]) => (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={preferences.departureMode === mode}
                    onClick={() =>
                      onUpdatePreferences({
                        departureMode: mode,
                        date: preferences.date || getTodayLondonDate(),
                        time: preferences.time || getNowLondonTime(),
                      })
                    }
                    className={`min-h-9 rounded-lg border px-2.5 py-1.5 text-xs font-semibold ${
                      preferences.departureMode === mode
                        ? 'border-cyan-400 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200'
                        : 'border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-muted)]'
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>

              {preferences.departureMode !== 'now' && (
                <div className="mt-2.5 grid grid-cols-2 gap-2">
                  <div>
                    <label
                      htmlFor="wl-plan-date"
                      className="mb-1 block text-[11px] font-semibold text-[var(--wl-muted)]"
                    >
                      Date
                    </label>
                    <input
                      id="wl-plan-date"
                      type="date"
                      min={getTodayLondonDate()}
                      value={preferences.date || getTodayLondonDate()}
                      onChange={(e) =>
                        onUpdatePreferences({ date: e.target.value })
                      }
                      className="min-h-10 w-full rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 text-xs text-[var(--wl-text)]"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="wl-plan-time"
                      className="mb-1 block text-[11px] font-semibold text-[var(--wl-muted)]"
                    >
                      Time (GMT/BST)
                    </label>
                    <input
                      id="wl-plan-time"
                      type="time"
                      value={preferences.time || getNowLondonTime()}
                      onChange={(e) =>
                        onUpdatePreferences({ time: e.target.value })
                      }
                      className="min-h-10 w-full rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 text-xs text-[var(--wl-text)]"
                    />
                  </div>
                </div>
              )}
            </fieldset>

            {/* Transport mode checkboxes / chips */}
            <fieldset>
              <legend className="mb-1.5 text-xs font-bold text-[var(--wl-muted)]">
                Allowed transport services (Walking always included)
              </legend>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  aria-pressed={
                    preferences.allowedModes.length === 0 &&
                    preferences.profile !== 'bus-only'
                  }
                  onClick={() =>
                    onUpdatePreferences({
                      allowedModes: [],
                      profile:
                        preferences.profile === 'bus-only'
                          ? 'fastest'
                          : preferences.profile,
                    })
                  }
                  className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                    preferences.allowedModes.length === 0 &&
                    preferences.profile !== 'bus-only'
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200'
                      : 'border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-muted)]'
                  }`}
                >
                  All modes
                </button>
                {FILTERABLE_TRANSIT_MODES.map((m) => {
                  const selected =
                    preferences.allowedModes.includes(m) ||
                    (preferences.profile === 'bus-only' && m === 'public-bus');
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => onToggleMode(m)}
                      className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                        selected
                          ? 'border-cyan-400 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200'
                          : 'border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-muted)]'
                      }`}
                    >
                      {MODE_LABELS[m]}
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {/* Step-free accessibility toggle */}
            <div className="flex items-center justify-between gap-3 pt-1">
              <label
                htmlFor="wl-step-free-toggle"
                className="flex items-center gap-2 text-xs font-semibold text-[var(--wl-text)]"
              >
                <Accessibility
                  className="h-4 w-4 text-cyan-500"
                  aria-hidden="true"
                />
                <span>Require step-free access &amp; working lifts</span>
              </label>
              <input
                id="wl-step-free-toggle"
                type="checkbox"
                checked={preferences.stepFree || preferences.profile === 'step-free'}
                onChange={(e) =>
                  onUpdatePreferences({
                    stepFree: e.target.checked,
                    profile:
                      !e.target.checked && preferences.profile === 'step-free'
                        ? 'fastest'
                        : preferences.profile,
                  })
                }
                className="h-5 w-5 rounded accent-cyan-400"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
