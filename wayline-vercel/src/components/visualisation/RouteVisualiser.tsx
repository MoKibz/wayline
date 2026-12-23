'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Box, Map as MapIcon } from 'lucide-react';
import { MODE_LABELS } from '@/domain/constants';
import type { Coordinates, Journey } from '@/domain/types';
import { useWaylineStore } from '@/store/wayline-store';
import { detectWebGLSupport } from './webgl-detect';

const LondonScene3D = dynamic(() => import('./LondonScene3D'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-950/60 text-xs font-medium text-slate-400">
      Loading 3D London environment…
    </div>
  ),
});

const LondonMap2D = dynamic(() => import('./LondonMap2D'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-slate-950/60 text-xs font-medium text-slate-400">
      Loading 2D London map…
    </div>
  ),
});

export interface RouteVisualiserProps {
  journey: Journey | null;
  mutedPreviousJourney?: Journey | null;
  activeLegIndex?: number | null;
  userGps?: Coordinates | null;
  heightClass?: string;
}

export function RouteVisualiser({
  journey,
  mutedPreviousJourney,
  activeLegIndex = null,
  userGps = null,
  heightClass = 'h-64 sm:h-80',
}: RouteVisualiserProps) {
  const settings = useWaylineStore((s) => s.settings);
  const updateSettings = useWaylineStore((s) => s.updateSettings);

  const [webglAvailable, setWebglAvailable] = useState(true);
  const [osDark, setOsDark] = useState(true);
  const [osReducedMotion, setOsReducedMotion] = useState(false);

  useEffect(() => {
    setWebglAvailable(detectWebGLSupport());

    const darkMql = window.matchMedia('(prefers-color-scheme: dark)');
    const motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsDark(darkMql.matches);
    setOsReducedMotion(motionMql.matches);

    const onDarkChange = (e: MediaQueryListEvent) => setOsDark(e.matches);
    const onMotionChange = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    darkMql.addEventListener('change', onDarkChange);
    motionMql.addEventListener('change', onMotionChange);

    return () => {
      darkMql.removeEventListener('change', onDarkChange);
      motionMql.removeEventListener('change', onMotionChange);
    };
  }, []);

  const isDark =
    settings.theme === 'dark' || (settings.theme === 'system' && osDark);
  const reducedMotion =
    settings.reducedMotion === 'on' ||
    (settings.reducedMotion === 'system' && osReducedMotion);

  const effectiveMode =
    settings.mapMode === '3d' && webglAvailable ? '3d' : '2d';

  const accessibleRouteSummary = journey
    ? `Route visualisation from ${journey.origin.name} to ${
        journey.destination.name
      }, ${journey.estimatedDurationMinutes} minutes via ${journey.legs
        .map((l) => `${MODE_LABELS[l.mode]} (${l.serviceName})`)
        .join(' then ')}.`
    : 'Interactive London transport map ready for your destination.';

  return (
    <figure
      className={`relative w-full overflow-hidden rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-elevated)] shadow-lg ${heightClass}`}
    >
      <figcaption className="sr-only">{accessibleRouteSummary}</figcaption>

      {/* Top-left 3D / 2D Switcher (Section 26 & 28) */}
      <div
        role="group"
        aria-label="Map visualisation mode"
        className="absolute left-3 top-3 z-10 inline-flex rounded-full border border-white/15 bg-slate-950/80 p-1 text-xs font-semibold backdrop-blur-md"
      >
        <button
          type="button"
          disabled={!webglAvailable}
          aria-pressed={effectiveMode === '3d'}
          onClick={() => updateSettings({ mapMode: '3d' })}
          className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
            effectiveMode === '3d'
              ? 'bg-cyan-400 text-slate-950'
              : 'text-slate-200 hover:text-white'
          } disabled:cursor-not-allowed disabled:opacity-45`}
        >
          <Box className="h-3.5 w-3.5" aria-hidden="true" />
          <span>3D City</span>
        </button>
        <button
          type="button"
          aria-pressed={effectiveMode === '2d'}
          onClick={() => updateSettings({ mapMode: '2d' })}
          className={`inline-flex min-h-7 items-center gap-1.5 rounded-full px-3 py-1 transition-colors ${
            effectiveMode === '2d'
              ? 'bg-cyan-400 text-slate-950'
              : 'text-slate-200 hover:text-white'
          }`}
        >
          <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <span>2D Map</span>
        </button>
      </div>

      {!webglAvailable && settings.mapMode === '3d' && (
        <div
          role="status"
          className="absolute right-3 top-3 z-10 rounded-full border border-amber-400/30 bg-slate-950/85 px-3 py-1 text-[11px] font-medium text-amber-200 backdrop-blur-md"
        >
          3D unavailable on this browser · Using 2D Map
        </div>
      )}

      <div className="h-full w-full" aria-hidden="true">
        {effectiveMode === '3d' ? (
          <LondonScene3D
            journey={journey}
            mutedPreviousJourney={mutedPreviousJourney}
            activeLegIndex={activeLegIndex}
            isDark={isDark}
            reducedMotion={reducedMotion}
            onWebGLFailure={() => setWebglAvailable(false)}
          />
        ) : (
          <LondonMap2D
            journey={journey}
            mutedPreviousJourney={mutedPreviousJourney}
            activeLegIndex={activeLegIndex}
            userGps={userGps}
            isDark={isDark}
            reducedMotion={reducedMotion}
          />
        )}
      </div>
    </figure>
  );
}
