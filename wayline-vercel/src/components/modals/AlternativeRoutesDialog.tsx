'use client';

import type { Journey } from '@/domain/types';
import { formatLondonTime } from '@/lib/time';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import { FareBadge, ProportionalJourneyBar } from '@/components/common/VisualTransitAtoms';

export function AlternativeRoutesDialog({
  open,
  alternatives,
  onSelect,
  onClose,
}: {
  open: boolean;
  alternatives: Journey[];
  onSelect: (journey: Journey) => void;
  onClose: () => void;
}) {
  return (
    <NativeModalDialog open={open} onClose={onClose} title="Alternative routes">
      <div className="flex flex-col gap-3">
        {alternatives.map((alt) => (
          <button
            key={alt.id}
            type="button"
            onClick={() => {
              onSelect(alt);
              onClose();
            }}
            className="flex w-full flex-col gap-2.5 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-3.5 text-left transition-colors hover:bg-[var(--wl-surface-elevated)]"
          >
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1.5">
                <span className="font-display text-lg font-extrabold text-[var(--wl-text)]">
                  {alt.estimatedDurationMinutes} min
                </span>
                <span className="text-xs font-medium text-[var(--wl-muted)]">
                  · {formatLondonTime(alt.estimatedArrivalTime)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <FareBadge fare={alt.fare} compact />
                <span className="text-xs font-bold text-[var(--wl-text)]">
                  {alt.comparisonWithRecommended?.durationDeltaMinutes
                    ? `${alt.comparisonWithRecommended.durationDeltaMinutes > 0 ? '+' : ''}${alt.comparisonWithRecommended.durationDeltaMinutes}m`
                    : alt.primaryReason}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--wl-muted)]">
              <span>
                {alt.changesCount === 0
                  ? 'Direct'
                  : `${alt.changesCount} ${alt.changesCount === 1 ? 'change' : 'changes'}`}
              </span>
              <span>· {alt.walkingDurationMinutes}m walk</span>
              {alt.disruptions[0] && (
                <span className="font-bold text-[#d97706]">· {alt.disruptions[0].title}</span>
              )}
            </div>

            <ProportionalJourneyBar journey={alt} />
          </button>
        ))}
      </div>
    </NativeModalDialog>
  );
}
