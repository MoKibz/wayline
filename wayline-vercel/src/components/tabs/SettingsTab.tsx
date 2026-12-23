'use client';

import { useState } from 'react';
import {
  Accessibility,
  Box,
  CheckCircle2,
  ExternalLink,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
} from 'lucide-react';
import { PREFERENCE_PROFILES } from '@/domain/constants';
import type { PreferenceProfile } from '@/domain/types';
import { useWaylineStore } from '@/store/wayline-store';

/**
 * Settings, Accessibility, Privacy & Data Attribution Screen (Sections 35, 45, 48).
 * Exposes explicit 3-state color-scheme control ("System", "Dark", "Light") inside Settings
 * as recommended by modern-web-guidance `dark-mode-toggle`.
 */
export function SettingsTab() {
  const settings = useWaylineStore((s) => s.settings);
  const historyCount = useWaylineStore((s) => s.history.length);
  const savedCount = useWaylineStore((s) => s.savedPlaces.length);
  const updateSettings = useWaylineStore((s) => s.updateSettings);
  const clearAllHistory = useWaylineStore((s) => s.clearAllHistory);
  const clearAllSavedPlaces = useWaylineStore((s) => s.clearAllSavedPlaces);

  const [privacyNotice, setPrivacyNotice] = useState<string | null>(null);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--wl-text)] sm:text-3xl">
          Settings &amp; Privacy
        </h1>
        <p className="mt-1 text-xs text-[var(--wl-muted)] sm:text-sm">
          Customise appearance, 3D visualisation, accessibility, and UK privacy
          controls.
        </p>
      </div>

      {/* Appearance & 3D Map Preference */}
      <section className="space-y-4 rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5">
        <h2 className="font-display text-base font-bold text-[var(--wl-text)]">
          Appearance &amp; Visualisation
        </h2>

        <div>
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
            Colour theme
          </span>
          <div
            role="group"
            aria-label="Colour theme"
            className="grid grid-cols-3 gap-2"
          >
            {(
              [
                ['system', 'System'],
                ['dark', 'Dark'],
                ['light', 'Light'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={settings.theme === val}
                onClick={() => updateSettings({ theme: val })}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                  settings.theme === val
                    ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                    : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]'
                }`}
              >
                {val === 'dark' && <Moon className="h-3.5 w-3.5" aria-hidden="true" />}
                {val === 'light' && <Sun className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
            Default route visualiser
          </span>
          <div
            role="group"
            aria-label="Default map mode"
            className="grid grid-cols-2 gap-2"
          >
            {(
              [
                ['3d', '3D London Miniature'],
                ['2d', '2D Vector Street Map'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={settings.mapMode === val}
                onClick={() => updateSettings({ mapMode: val })}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold ${
                  settings.mapMode === val
                    ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                    : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]'
                }`}
              >
                <Box className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Default Transport & Accessibility */}
      <section className="space-y-4 rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5">
        <div className="flex items-center gap-2">
          <Accessibility className="h-4 w-4 text-cyan-500" aria-hidden="true" />
          <h2 className="font-display text-base font-bold text-[var(--wl-text)]">
            Accessibility &amp; Travel Defaults
          </h2>
        </div>

        <div>
          <label
            htmlFor="wl-default-profile-select"
            className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]"
          >
            Default journey preference
          </label>
          <select
            id="wl-default-profile-select"
            value={settings.defaultProfile}
            onChange={(e) =>
              updateSettings({
                defaultProfile: e.target.value as PreferenceProfile,
              })
            }
            className="min-h-11 w-full rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 text-xs font-semibold text-[var(--wl-text)]"
          >
            {PREFERENCE_PROFILES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} — {p.shortDescription}
              </option>
            ))}
          </select>
        </div>

        <div>
          <span className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
            Reduced motion &amp; animation
          </span>
          <div
            role="group"
            aria-label="Reduced motion preference"
            className="grid grid-cols-3 gap-2"
          >
            {(
              [
                ['system', 'Follow OS'],
                ['on', 'Reduce motion'],
                ['off', 'Full motion'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={settings.reducedMotion === val}
                onClick={() => updateSettings({ reducedMotion: val })}
                className={`min-h-10 rounded-xl border px-3 py-2 text-xs font-bold ${
                  settings.reducedMotion === val
                    ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                    : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--wl-border)] pt-3">
          <label
            htmlFor="wl-settings-stepfree"
            className="text-xs font-semibold text-[var(--wl-text)]"
          >
            Always prefer step-free routes &amp; working lifts
          </label>
          <input
            id="wl-settings-stepfree"
            type="checkbox"
            checked={settings.defaultStepFree}
            onChange={(e) =>
              updateSettings({ defaultStepFree: e.target.checked })
            }
            className="h-5 w-5 rounded accent-cyan-400"
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--wl-border)] pt-3">
          <label
            htmlFor="wl-settings-voice"
            className="text-xs font-semibold text-[var(--wl-text)]"
          >
            Spoken voice guidance during active journeys
          </label>
          <input
            id="wl-settings-voice"
            type="checkbox"
            checked={settings.voiceGuidance}
            onChange={(e) =>
              updateSettings({ voiceGuidance: e.target.checked })
            }
            className="h-5 w-5 rounded accent-cyan-400"
          />
        </div>
      </section>

      {/* Privacy & Location Services (Section 45) */}
      <section className="space-y-4 rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5">
        <div className="flex items-center gap-2">
          <ShieldCheck
            className="h-4 w-4 text-emerald-500"
            aria-hidden="true"
          />
          <h2 className="font-display text-base font-bold text-[var(--wl-text)]">
            Privacy &amp; Location Controls
          </h2>
        </div>

        <p className="text-xs leading-relaxed text-[var(--wl-muted)]">
          Wayline requests GPS access only when you tap &ldquo;Use current
          GPS&rdquo; or enable live tracking during an active trip. Continuous
          location trails are never stored or sent to analytics servers.
        </p>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--wl-border)] pt-3">
          <label
            htmlFor="wl-settings-location"
            className="text-xs font-semibold text-[var(--wl-text)]"
          >
            Allow GPS location requests in Wayline
          </label>
          <input
            id="wl-settings-location"
            type="checkbox"
            checked={settings.locationEnabled}
            onChange={(e) =>
              updateSettings({ locationEnabled: e.target.checked })
            }
            className="h-5 w-5 rounded accent-cyan-400"
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--wl-border)] pt-3">
          <label
            htmlFor="wl-settings-history"
            className="text-xs font-semibold text-[var(--wl-text)]"
          >
            Save recent journeys locally on this device
          </label>
          <input
            id="wl-settings-history"
            type="checkbox"
            checked={settings.retainHistory}
            onChange={(e) =>
              updateSettings({ retainHistory: e.target.checked })
            }
            className="h-5 w-5 rounded accent-cyan-400"
          />
        </div>

        <div className="flex flex-wrap gap-2.5 border-t border-[var(--wl-border)] pt-4">
          <button
            type="button"
            disabled={historyCount === 0}
            onClick={async () => {
              await clearAllHistory();
              setPrivacyNotice('Journey history deleted from this device.');
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Delete journey history ({historyCount})</span>
          </button>

          <button
            type="button"
            disabled={savedCount === 0}
            onClick={() => {
              clearAllSavedPlaces();
              setPrivacyNotice(
                'Saved places and recent destinations cleared from this device.'
              );
            }}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-1.5 text-xs font-bold text-red-700 dark:text-red-300 disabled:opacity-40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Clear saved places ({savedCount})</span>
          </button>
        </div>

        {privacyNotice && (
          <div
            role="status"
            className="flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>{privacyNotice}</span>
          </div>
        )}
      </section>

      {/* Open Data Attribution (Section 35) */}
      <section className="space-y-2 rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5 text-xs text-[var(--wl-muted)]">
        <h2 className="font-display text-sm font-bold text-[var(--wl-text)]">
          Data attribution
        </h2>
        <p className="leading-relaxed">
          Powered by TfL Open Data. Contains OS data © Crown copyright and
          database rights 2026 and Geomni UK Map data © and database rights
          [2026]. 2D vector cartography © OpenFreeMap / OpenMapTiles and ©
          OpenStreetMap contributors. Postcode lookup powered by postcodes.io
          (OGL v3.0).
        </p>
        <a
          href="https://tfl.gov.uk/info-for/open-data-users/"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
        >
          <span>Transport for London Open Data terms</span>
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
      </section>
    </div>
  );
}
