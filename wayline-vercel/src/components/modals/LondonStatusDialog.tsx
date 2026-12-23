'use client';

import { useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import type { TransportMode } from '@/domain/types';
import { NativeModalDialog } from '@/components/common/NativeDialog';

export type StatusTab = 'all' | 'disrupted' | 'tube' | 'rail' | 'bus';

export interface StatusBoardItem {
  id: string;
  name: string;
  mode: TransportMode;
  colour: string;
  severity: number;
  isGood: boolean;
  statusTag: string;
  detail: string;
  affectsRoute: boolean;
}

export function LondonStatusDialog({
  open,
  items,
  isOffline,
  isFetching,
  updatedLabel,
  onRefresh,
  onClose,
}: {
  open: boolean;
  items: StatusBoardItem[];
  isOffline: boolean;
  isFetching: boolean;
  updatedLabel: string;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [expandedStatusId, setExpandedStatusId] = useState<string | null>(null);

  const filtered = items.filter((item) => {
    if (statusTab === 'disrupted') return !item.isGood;
    if (statusTab === 'tube') return item.mode === 'tube';
    if (statusTab === 'rail') {
      return (
        item.mode === 'elizabeth-line' ||
        item.mode === 'overground' ||
        item.mode === 'dlr' ||
        item.mode === 'tram' ||
        item.mode === 'train'
      );
    }
    if (statusTab === 'bus') return item.mode === 'public-bus';
    return true;
  });

  return (
    <NativeModalDialog
      open={open}
      onClose={onClose}
      title="London status"
      subtitle={isOffline ? 'Offline · showing last snapshot' : updatedLabel}
      headerAction={
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh London status"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]"
        >
          <RefreshCw
            className={`h-4 w-4 ${isFetching ? 'wl-spin' : ''}`}
            aria-hidden="true"
          />
        </button>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
          {(
            [
              ['all', 'All'],
              ['disrupted', 'Disrupted'],
              ['tube', 'Tube'],
              ['rail', 'Rail'],
              ['bus', 'Bus'],
            ] as const
          ).map(([tab, label]) => {
            const selected = statusTab === tab;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusTab(tab)}
                className="h-9 shrink-0 rounded-[10px] px-3 text-xs font-bold transition-colors"
                style={{
                  backgroundColor: selected
                    ? 'var(--wl-action-bg)'
                    : 'var(--wl-surface-subtle)',
                  color: selected ? 'var(--wl-action-text)' : 'var(--wl-muted)',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        {filtered.length === 0 ? (
          <p className="py-8 text-center text-sm text-[var(--wl-muted)]">
            {statusTab === 'disrupted'
              ? 'No active disruptions reported'
              : 'No status items for this mode'}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            {filtered.map((item) => {
              const isOpen = expandedStatusId === item.id;
              const statusColor = item.isGood
                ? '#16a34a'
                : item.severity <= 4
                  ? '#dc2626'
                  : '#d97706';
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={!item.detail}
                  onClick={() => setExpandedStatusId(isOpen ? null : item.id)}
                  className="flex w-full flex-col rounded-2xl bg-[var(--wl-surface-subtle)] px-3.5 py-3 text-left transition-colors hover:bg-[var(--wl-surface-elevated)] disabled:cursor-default"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className="h-5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.colour }}
                      />
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-[var(--wl-text)]">
                          {item.name}
                        </div>
                        {item.affectsRoute && !item.isGood && (
                          <div className="text-[11px] font-bold text-[#d97706]">
                            Affects your current route
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-bold"
                      style={{ color: statusColor }}
                    >
                      {item.isGood ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : item.severity <= 4 ? (
                        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {item.statusTag}
                    </span>
                  </div>
                  {isOpen && item.detail && (
                    <p className="mt-2 text-xs leading-relaxed text-[var(--wl-muted)]">
                      {item.detail}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </NativeModalDialog>
  );
}
