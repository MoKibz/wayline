'use client';

import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Navigation,
  RefreshCw,
} from 'lucide-react';
import { formatDistanceMetres } from '@/domain/geo';
import type { Location, NearbyStop, StopDepartureBoard } from '@/domain/types';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import {
  ClosureDetourStrip,
  LineColorPill,
  LondonStopDisc,
  ModeColorDots,
} from '@/components/common/VisualTransitAtoms';

function formatArrivalCountdown(seconds: number): string {
  if (seconds < 45) return 'Due';
  if (seconds < 90) return '1m';
  return `${Math.round(seconds / 60)}m`;
}

export function NearbyStopsDialog({
  open,
  stops,
  isLoading,
  isFetching,
  hasLiveLondonGps,
  onRefresh,
  onSelectStop,
  onClose,
}: {
  open: boolean;
  stops: NearbyStop[];
  isLoading: boolean;
  isFetching: boolean;
  hasLiveLondonGps: boolean;
  onRefresh: () => void;
  onSelectStop: (stopId: string, stopName: string) => void;
  onClose: () => void;
}) {
  return (
    <NativeModalDialog
      open={open}
      onClose={onClose}
      title="Nearby stops"
      subtitle={
        hasLiveLondonGps
          ? 'Sorted by walking distance from your live GPS'
          : 'Central London stops · enable GPS for stops near you'
      }
      headerAction={
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh nearby stops"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'wl-spin' : ''}`} aria-hidden="true" />
        </button>
      }
    >
      <div className="flex flex-col gap-2">
        {isLoading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="wl-spin h-5 w-5 text-[var(--wl-muted)]" aria-hidden="true" />
          </div>
        ) : stops.length === 0 ? (
          <p className="py-6 text-center text-sm text-[var(--wl-muted)]">
            No London stops found within 450m.
          </p>
        ) : (
          stops.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSelectStop(s.id, s.name)}
              className="flex w-full items-center justify-between gap-2.5 rounded-2xl bg-[var(--wl-surface-subtle)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--wl-surface-elevated)]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {s.stopLetter ? (
                  <LondonStopDisc letter={s.stopLetter} />
                ) : (
                  <ModeColorDots modes={s.modes} />
                )}
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-[var(--wl-text)]">
                    {s.name}
                  </div>
                  <div className="truncate text-[11px] text-[var(--wl-muted)]">
                    {s.towards
                      ? `→ ${s.towards}`
                      : s.lines.slice(0, 5).join(' · ') || 'Tap for live board'}
                  </div>
                </div>
              </div>
              <span className="shrink-0 text-xs font-bold tabular-nums text-[var(--wl-muted)]">
                {formatDistanceMetres(s.distanceMetres)}
              </span>
            </button>
          ))
        )}
      </div>
    </NativeModalDialog>
  );
}

export function StopDepartureBoardDialog({
  open,
  board,
  fallbackName,
  isLoading,
  isFetching,
  isOffline,
  updatedLabel,
  onRefresh,
  onRouteHere,
  onClose,
}: {
  open: boolean;
  board?: StopDepartureBoard;
  fallbackName: string;
  isLoading: boolean;
  isFetching: boolean;
  isOffline: boolean;
  updatedLabel: string;
  onRefresh: () => void;
  onRouteHere: (loc: Location) => void;
  onClose: () => void;
}) {
  const [lineFilter, setLineFilter] = useState<string>('all');

  const statusCat = board?.stop.status?.category;
  const isClosed = statusCat === 'reported_closure';
  const isWarn = statusCat === 'reported_diversion' || statusCat === 'restricted_service';
  const isUnknown = !statusCat || statusCat === 'status_unavailable';
  const lineNames = [
    ...new Set((board?.arrivals ?? []).map((a) => a.lineName).filter(Boolean)),
  ].slice(0, 8);
  const activeFilter = lineFilter === 'all' || lineNames.includes(lineFilter) ? lineFilter : 'all';
  const visibleArrivals =
    activeFilter === 'all'
      ? board?.arrivals ?? []
      : (board?.arrivals ?? []).filter((a) => a.lineName === activeFilter);

  return (
    <NativeModalDialog
      open={open}
      onClose={onClose}
      title={board?.stop.name || fallbackName || 'Live departures'}
      subtitle={isOffline ? 'Offline · reconnect for live countdowns' : updatedLabel}
      headerAction={
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh departure board"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? 'wl-spin' : ''}`} aria-hidden="true" />
        </button>
      }
    >
      {isLoading && !board ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="wl-spin h-5 w-5 text-[var(--wl-muted)]" aria-hidden="true" />
        </div>
      ) : !board ? (
        <p className="py-6 text-center text-sm text-[var(--wl-muted)]">
          Could not load live departures for this stop right now.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {board.stop.stopLetter && (
                <LondonStopDisc letter={board.stop.stopLetter} isClosed={isClosed} size="md" />
              )}
              <span
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold"
                style={{
                  backgroundColor: isClosed
                    ? 'var(--wl-closed-surface)'
                    : isWarn
                      ? 'var(--wl-warn-surface)'
                      : isUnknown
                        ? 'var(--wl-surface-subtle)'
                        : 'var(--wl-clear-surface)',
                  color: isClosed
                    ? '#dc2626'
                    : isWarn
                      ? '#d97706'
                      : isUnknown
                        ? 'var(--wl-muted)'
                        : '#16a34a',
                }}
              >
                {isClosed ? (
                  <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : isWarn ? (
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : isUnknown ? (
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {board.stop.status?.label || 'Status unverified'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                onRouteHere({
                  id: board.stop.id,
                  name: board.stop.name,
                  type:
                    board.stop.modes.includes('public-bus') && board.stop.modes.length === 1
                      ? 'bus_stop'
                      : 'station',
                  coordinates: board.stop.coordinates,
                  modes: board.stop.modes,
                  stopLetter: board.stop.stopLetter,
                  icsId: board.stop.icsId,
                });
              }}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-bold"
              style={{
                backgroundColor: 'var(--wl-action-bg)',
                color: 'var(--wl-action-text)',
              }}
            >
              <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
              Route here
            </button>
          </div>

          {board.stop.status?.replacementStop && (
            <ClosureDetourStrip
              closedStopLetter={board.stop.stopLetter}
              closedName={board.stop.name}
              replacement={board.stop.status.replacementStop}
            />
          )}

          {board.disruptions.length > 0 && !board.stop.status?.replacementStop && (
            <div className="rounded-xl border border-[#d97706] bg-[var(--wl-warn-surface)] px-3 py-2 text-xs text-[var(--wl-text)]">
              <div className="font-bold text-[#d97706]">{board.disruptions[0].title}</div>
              <p className="mt-0.5 text-[11px]">{board.disruptions[0].plainExplanation}</p>
            </div>
          )}

          {lineNames.length > 1 && (
            <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              <button
                type="button"
                onClick={() => setLineFilter('all')}
                className="h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold"
                style={{
                  backgroundColor:
                    activeFilter === 'all' ? 'var(--wl-action-bg)' : 'var(--wl-surface-subtle)',
                  color: activeFilter === 'all' ? 'var(--wl-action-text)' : 'var(--wl-muted)',
                }}
              >
                All
              </button>
              {lineNames.map((ln) => {
                const sel = activeFilter === ln;
                return (
                  <button
                    key={ln}
                    type="button"
                    onClick={() => setLineFilter(ln)}
                    className="h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold"
                    style={{
                      backgroundColor: sel ? 'var(--wl-action-bg)' : 'var(--wl-surface-subtle)',
                      color: sel ? 'var(--wl-action-text)' : 'var(--wl-muted)',
                    }}
                  >
                    {ln}
                  </button>
                );
              })}
            </div>
          )}

          {visibleArrivals.length === 0 ? (
            <p className="py-5 text-center text-xs text-[var(--wl-muted)]">
              No live departures predicted right now. Check stop signage — empty countdowns do not
              confirm closure.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {visibleArrivals.map((arr) => (
                <div
                  key={arr.id}
                  className="flex items-center justify-between gap-2.5 rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <LineColorPill label={arr.lineName} mode={arr.mode} />
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-[var(--wl-text)]">
                        {arr.destinationName}
                      </div>
                      {arr.platformName && (
                        <div className="truncate text-[11px] text-[var(--wl-muted)]">
                          {arr.platformName}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 font-display text-sm font-extrabold text-[#16a34a]">
                    {formatArrivalCountdown(arr.timeToStationSeconds)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </NativeModalDialog>
  );
}
