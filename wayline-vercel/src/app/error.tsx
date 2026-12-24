'use client';

export default function WaylineErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex min-h-[100dvh] w-full items-center justify-center bg-[var(--wl-bg)] p-6 text-[var(--wl-text)]">
      <div className="flex w-full max-w-sm flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5 shadow-2xl">
        <h1 className="font-display text-lg font-bold tracking-tight">
          Wayline hit an unexpected snag
        </h1>
        <p className="text-xs leading-relaxed text-[var(--wl-muted)]">
          {error?.message || 'Live transport rendering was interrupted. Your saved places remain safe on this device.'}
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => reset()}
            className="flex h-11 flex-1 items-center justify-center rounded-2xl font-display text-sm font-bold"
            style={{
              backgroundColor: 'var(--wl-action-bg)',
              color: 'var(--wl-action-text)',
            }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex h-11 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] px-4 text-xs font-bold text-[var(--wl-text)]"
          >
            Reload
          </button>
        </div>
      </div>
    </main>
  );
}
