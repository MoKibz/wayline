'use client';

import { useQuery } from '@tanstack/react-query';
import { Radio, RefreshCw } from 'lucide-react';
import { MONITORING_CONFIG } from '@/domain/constants';
import type { JourneyLeg } from '@/domain/types';
import { waylineApi } from '@/lib/api-client';
import {
  formatAgeLabel,
  formatArrivalCountdown,
  formatLondonTime,
} from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';

/**
 * Live TfL arrival predictions for the current boarding stop (Section 16).
 * Strictly filters to the user's selected line & direction; never simulates data.
 */
export function LiveArrivalsCard({ leg }: { leg: JourneyLeg }) {
  const isOffline = useWaylineStore((s) => s.isOffline);
  const stopId = leg.boardingStopId;

  const query = useQuery({
    queryKey: ['stop-arrivals', stopId, leg.serviceId, leg.direction],
    enabled: Boolean(stopId) && !isOffline,
    queryFn: ({ signal }) =>
      waylineApi.getStopArrivals(
        stopId!,
        {
          lineId: leg.serviceId,
          direction:
            leg.direction === 'inbound' || leg.direction === 'outbound'
              ? leg.direction
              : undefined,
        },
        signal
      ),
    refetchInterval: MONITORING_CONFIG.arrivalsRefreshMs,
    refetchIntervalInBackground: false,
    retry: 2,
  });

  if (!stopId) return null;

  return (
    <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radio
            className={`h-4 w-4 ${
              isOffline ? 'text-amber-400' : 'text-emerald-400'
            }`}
            aria-hidden="true"
          />
          <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--wl-text)]">
            Live arrivals · {leg.startLocation.name}
          </h3>
        </div>
        <button
          type="button"
          disabled={isOffline || query.isFetching}
          onClick={() => void query.refetch()}
          aria-label="Refresh live arrivals"
          className="inline-flex min-h-7 items-center gap-1 rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2 py-1 text-[11px] font-semibold text-[var(--wl-muted)] hover:text-[var(--wl-text)] disabled:opacity-50"
        >
          <RefreshCw
            className={`h-3 w-3 ${query.isFetching ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>
            {isOffline
              ? 'Offline'
              : query.data
                ? formatAgeLabel(query.data.checkedAt)
                : 'Checking…'}
          </span>
        </button>
      </div>

      {isOffline ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          Live arrival countdowns are paused while offline. Scheduled leg
          departure: {formatLondonTime(leg.departureTime)}.
        </p>
      ) : query.isError ? (
        <p className="text-xs text-[var(--wl-muted)]">
          TfL live countdowns are temporarily unavailable for this stop. Check
          platform or bus stop displays.
        </p>
      ) : query.data && query.data.arrivals.length === 0 ? (
        <p className="text-xs text-[var(--wl-muted)]">
          No real-time predictions currently broadcast by TfL for{' '}
          {leg.serviceName}. (An empty prediction feed does not mean the stop is
          closed.)
        </p>
      ) : (
        <ul role="list" className="divide-y divide-[var(--wl-border)] text-xs">
          {(query.data?.arrivals || []).slice(0, 4).map((arr) => (
            <li
              key={arr.id}
              className="flex items-center justify-between gap-3 py-2"
            >
              <div className="min-w-0">
                <span className="inline-block rounded-md bg-cyan-500/15 px-2 py-0.5 font-bold text-cyan-800 dark:text-cyan-200">
                  {arr.lineName}
                </span>
                <span className="ml-2 font-semibold text-[var(--wl-text)]">
                  {arr.destinationName}
                </span>
                {arr.platformName && (
                  <span className="ml-1.5 text-[var(--wl-muted)]">
                    ({arr.platformName})
                  </span>
                )}
              </div>
              <div className="shrink-0 text-right">
                <div className="font-display text-sm font-bold text-cyan-600 dark:text-cyan-300">
                  {formatArrivalCountdown(arr.timeToStationSeconds)}
                </div>
                <div className="text-[10px] text-[var(--wl-muted)]">
                  ~{formatLondonTime(arr.expectedArrival)}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
