'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Info,
  RefreshCw,
} from 'lucide-react';
import {
  FILTERABLE_TRANSIT_MODES,
  MODE_LABELS,
  MONITORING_CONFIG,
} from '@/domain/constants';
import type { Disruption, TransportMode } from '@/domain/types';
import { waylineApi } from '@/lib/api-client';
import { formatAgeLabel } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import { ModeBadge } from '@/components/common/TransportBadges';

/**
 * Live Disruption Explorer Tab (Section 17).
 * Distinguishes disruptions affecting the user's active/recommended journey from unrelated network disruptions,
 * supports filtering by transport mode, and lets users inspect practical consequences in plain language.
 */
export function DisruptionsExplorerTab() {
  const [selectedMode, setSelectedMode] = useState<TransportMode | 'all'>('all');
  const [selectedDisruption, setSelectedDisruption] =
    useState<Disruption | null>(null);

  const activeSession = useWaylineStore((s) => s.activeSession);
  const recommendedJourney = useWaylineStore((s) => s.recommendedJourney);
  const isOffline = useWaylineStore((s) => s.isOffline);

  const currentJourney = activeSession?.journey || recommendedJourney;

  const query = useQuery({
    queryKey: ['network-disruptions', selectedMode],
    enabled: !isOffline,
    queryFn: ({ signal }) =>
      waylineApi.getNetworkDisruptions(
        selectedMode === 'all' ? undefined : selectedMode,
        signal
      ),
    refetchInterval: MONITORING_CONFIG.networkStatusRefreshMs,
    staleTime: 40_000,
  });

  // Identify line IDs and stop IDs on the user's current route so we can badge affecting disruptions!
  const activeRouteIds = useMemo(() => {
    const lines = new Set<string>();
    const stops = new Set<string>();
    for (const leg of currentJourney?.legs || []) {
      if (leg.serviceId) lines.add(leg.serviceId.toLowerCase());
      if (leg.boardingStopId) stops.add(leg.boardingStopId.toUpperCase());
      if (leg.alightingStopId) stops.add(leg.alightingStopId.toUpperCase());
      for (const s of leg.intermediateStops) {
        if (s.id) stops.add(s.id.toUpperCase());
        if (s.naptanId) stops.add(s.naptanId.toUpperCase());
      }
    }
    return { lines, stops };
  }, [currentJourney]);

  const enrichedDisruptions = useMemo(() => {
    const list = query.data?.disruptions || [];
    return list
      .map((d) => {
        const lineHit =
          Boolean(d.lineId) && activeRouteIds.lines.has(d.lineId!.toLowerCase());
        const stopHit =
          (Boolean(d.stopId) && activeRouteIds.stops.has(d.stopId!.toUpperCase())) ||
          Boolean(d.affectedStopIds?.some((id) => activeRouteIds.stops.has(id)));
        return {
          ...d,
          affectsActiveJourney: lineHit || stopHit,
        };
      })
      .sort((a, b) => Number(b.affectsActiveJourney) - Number(a.affectsActiveJourney));
  }, [query.data?.disruptions, activeRouteIds]);

  const affectingCount = enrichedDisruptions.filter(
    (d) => d.affectsActiveJourney
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--wl-text)] sm:text-3xl">
            London Live Disruptions
          </h1>
          <p className="mt-1 text-xs text-[var(--wl-muted)] sm:text-sm">
            Underground, rail, Elizabeth line, DLR, Tram and London bus stop
            closures.
          </p>
        </div>

        <button
          type="button"
          disabled={isOffline || query.isFetching}
          onClick={() => void query.refetch()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--wl-text)] hover:border-cyan-400/60 disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${query.isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isOffline
              ? 'Offline'
              : query.data
                ? formatAgeLabel(query.data.checkedAt)
                : 'Loading…'}
          </span>
        </button>
      </div>

      {/* Mode filter chips */}
      <div
        role="group"
        aria-label="Filter disruptions by transport mode"
        className="flex flex-wrap gap-1.5"
      >
        <button
          type="button"
          aria-pressed={selectedMode === 'all'}
          onClick={() => setSelectedMode('all')}
          className={`min-h-9 rounded-full border px-3.5 py-1 text-xs font-bold ${
            selectedMode === 'all'
              ? 'border-cyan-400 bg-cyan-400 text-slate-950'
              : 'border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-text)]'
          }`}
        >
          All modes
        </button>
        {FILTERABLE_TRANSIT_MODES.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={selectedMode === m}
            onClick={() => setSelectedMode(m)}
            className={`min-h-9 rounded-full border px-3.5 py-1 text-xs font-bold ${
              selectedMode === m
                ? 'border-cyan-400 bg-cyan-400 text-slate-950'
                : 'border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-text)]'
            }`}
          >
            {MODE_LABELS[m]}
          </button>
        ))}
      </div>

      {/* Active journey impact summary banner */}
      {currentJourney && (
        <div
          className={`rounded-2xl border p-4 text-xs ${
            affectingCount > 0
              ? 'border-amber-500/45 bg-amber-500/12 text-amber-900 dark:text-amber-200'
              : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          {affectingCount > 0 ? (
            <p className="font-bold">
              {affectingCount} reported{' '}
              {affectingCount === 1 ? 'disruption touches' : 'disruptions touch'}{' '}
              a line or stop on your route ({currentJourney.origin.name} →{' '}
              {currentJourney.destination.name}).
            </p>
          ) : (
            <p className="font-bold">
              None of the network disruptions below affect your selected route (
              {currentJourney.origin.name} → {currentJourney.destination.name}).
            </p>
          )}
        </div>
      )}

      {isOffline && !query.data ? (
        <div className="rounded-3xl border border-amber-500/40 bg-amber-500/10 p-6 text-sm text-amber-900 dark:text-amber-200">
          You are currently offline. Live London network status cannot be
          refreshed until your connection returns.
        </div>
      ) : query.isError ? (
        <div
          role="alert"
          className="rounded-3xl border border-red-500/40 bg-red-500/10 p-6 text-sm text-red-900 dark:text-red-200"
        >
          {query.error instanceof Error
            ? query.error.message
            : 'Unable to fetch TfL network disruptions right now.'}
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          {/* Rail & Underground Line Status Board */}
          {selectedMode !== 'public-bus' && (query.data?.lines.length ?? 0) > 0 && (
            <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5 lg:col-span-5">
              <h2 className="mb-3 font-display text-base font-bold text-[var(--wl-text)]">
                Line status overview
              </h2>
              <ul role="list" className="divide-y divide-[var(--wl-border)] text-xs">
                {(query.data?.lines || []).map((line) => {
                  const good = line.statusSeverity === 10;
                  return (
                    <li
                      key={line.id}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="flex items-center gap-2.5 font-bold text-[var(--wl-text)]">
                        <span
                          className="inline-block h-3.5 w-1.5 rounded-full"
                          style={{ backgroundColor: line.colour }}
                          aria-hidden="true"
                        />
                        <span>{line.name}</span>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                          good
                            ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                        }`}
                      >
                        {good ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>{line.statusDescription}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Detailed Station, Line & Bus Stop Disruptions */}
          <div
            className={`space-y-3 ${
              selectedMode === 'public-bus' ? 'lg:col-span-12' : 'lg:col-span-7'
            }`}
          >
            <h2 className="font-display text-base font-bold text-[var(--wl-text)]">
              Active closures, diversions &amp; delays ({enrichedDisruptions.length})
            </h2>

            {enrichedDisruptions.length === 0 ? (
              <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-6 text-xs text-[var(--wl-muted)]">
                No active disruptions reported by TfL for this filter.
              </div>
            ) : (
              <ul role="list" className="space-y-2.5">
                {enrichedDisruptions.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedDisruption(d)}
                      className={`w-full rounded-2xl border p-4 text-left transition-colors hover:border-cyan-400/70 ${
                        d.affectsActiveJourney
                          ? 'border-amber-500/55 bg-amber-500/10'
                          : 'border-[var(--wl-border)] bg-[var(--wl-surface)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {d.mode && <ModeBadge mode={d.mode} label={d.lineName} />}
                          {d.affectsActiveJourney && (
                            <span className="rounded-full bg-amber-500 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide text-slate-950">
                              Affects your route
                            </span>
                          )}
                          {d.isStrike && (
                            <span className="rounded-full bg-red-500/20 px-2 py-0.5 text-[10px] font-bold text-red-700 dark:text-red-300">
                              Industrial action
                            </span>
                          )}
                          {d.isPlannedWork && (
                            <span className="rounded-full bg-slate-500/20 px-2 py-0.5 text-[10px] font-bold text-[var(--wl-muted)]">
                              Planned works
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-300">
                          What this means →
                        </span>
                      </div>

                      <h3 className="mt-2 text-sm font-bold text-[var(--wl-text)]">
                        {d.title}
                      </h3>
                      <p className="mt-1 line-clamp-2 text-xs text-[var(--wl-muted)]">
                        {d.plainExplanation}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="pt-2 text-xs text-[var(--wl-muted)]">
              <a
                href="https://tfl.gov.uk/status-updates/strikes"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-semibold text-cyan-600 hover:underline dark:text-cyan-300"
              >
                <span>Check official TfL strike &amp; industrial action calendar</span>
                <ExternalLink className="h-3 w-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Practical Consequence Drill-Down Dialog (Section 17) */}
      <NativeModalDialog
        open={selectedDisruption !== null}
        onClose={() => setSelectedDisruption(null)}
        title={selectedDisruption?.title || 'Disruption details'}
        subtitle="Practical impact on your London travel"
      >
        {selectedDisruption && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              {selectedDisruption.mode && (
                <ModeBadge
                  mode={selectedDisruption.mode}
                  label={selectedDisruption.lineName}
                />
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2.5 py-1 font-bold">
                {selectedDisruption.blocksLeg ? (
                  <AlertOctagon
                    className="h-3.5 w-3.5 text-red-500"
                    aria-hidden="true"
                  />
                ) : (
                  <Info
                    className="h-3.5 w-3.5 text-amber-500"
                    aria-hidden="true"
                  />
                )}
                <span>
                  {selectedDisruption.blocksLeg
                    ? 'Closure / Suspension'
                    : 'Operational advisory'}
                </span>
              </span>
            </div>

            <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-[var(--wl-muted)]">
                Summary
              </span>
              <p className="mt-1 leading-relaxed text-[var(--wl-text)]">
                {selectedDisruption.plainExplanation}
              </p>
            </div>

            <div className="rounded-2xl border border-cyan-500/35 bg-cyan-500/10 p-3.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                Practical guidance
              </span>
              <p className="mt-1 font-semibold leading-relaxed text-[var(--wl-text)]">
                {selectedDisruption.actionableAdvice}
              </p>
            </div>
          </div>
        )}
      </NativeModalDialog>
    </div>
  );
}
