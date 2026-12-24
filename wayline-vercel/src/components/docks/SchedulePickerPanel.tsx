'use client';

import type { JourneyPreferences } from '@/domain/types';

export function getLondonDateTimeStrings(offsetMinutes = 0): { date: string; time: string } {
  const target = new Date(Date.now() + offsetMinutes * 60_000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(target);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

export function getTomorrowLondonDate(): string {
  return getLondonDateTimeStrings(24 * 60).date;
}

export function formatScheduleChipLabel(prefs: {
  departureMode: 'now' | 'depart-at' | 'arrive-by';
  date?: string;
  time?: string;
}): string {
  if (prefs.departureMode === 'now' || !prefs.time) return 'Leave now';
  const today = getLondonDateTimeStrings(0).date;
  const tomorrow = getTomorrowLondonDate();
  const dayPrefix =
    !prefs.date || prefs.date === today
      ? ''
      : prefs.date === tomorrow
        ? 'Tom '
        : `${prefs.date.slice(5)} `;
  const verb = prefs.departureMode === 'arrive-by' ? 'Arrive' : 'Depart';
  return `${verb} ${dayPrefix}${prefs.time}`;
}

export function SchedulePickerPanel({
  preferences,
  onUpdate,
  onClose,
}: {
  preferences: JourneyPreferences;
  onUpdate: (patch: Partial<JourneyPreferences>) => void;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] p-2.5">
      <div className="grid grid-cols-3 gap-1.5">
        {(
          [
            ['now', 'Leave now'],
            ['depart-at', 'Depart at'],
            ['arrive-by', 'Arrive by'],
          ] as const
        ).map(([mode, label]) => {
          const active = preferences.departureMode === mode;
          return (
            <button
              key={mode}
              type="button"
              onClick={() => {
                if (mode === 'now') {
                  onUpdate({ departureMode: 'now' });
                  onClose();
                } else {
                  const def = getLondonDateTimeStrings(15);
                  onUpdate({
                    departureMode: mode,
                    date: preferences.date || def.date,
                    time: preferences.time || def.time,
                  });
                }
              }}
              className="h-8 rounded-xl text-[11px] font-bold transition-colors"
              style={{
                backgroundColor: active ? 'var(--wl-action-bg)' : 'var(--wl-surface)',
                color: active ? 'var(--wl-action-text)' : 'var(--wl-muted)',
              }}
            >
              {label}
            </button>
          );
        })}
      </div>

      {preferences.departureMode !== 'now' && (
        <>
          <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { label: '+15m', apply: () => getLondonDateTimeStrings(15) },
                { label: '+30m', apply: () => getLondonDateTimeStrings(30) },
                { label: '+1h', apply: () => getLondonDateTimeStrings(60) },
                {
                  label: 'Tom 08:30',
                  apply: () => ({ date: getTomorrowLondonDate(), time: '08:30' }),
                },
              ] as const
            ).map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  const next = preset.apply();
                  onUpdate({ date: next.date, time: next.time });
                }}
                className="h-7 shrink-0 rounded-lg bg-[var(--wl-surface)] px-2.5 text-[11px] font-semibold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-[var(--wl-muted)]">
              <span>Date (London)</span>
              <input
                type="date"
                value={preferences.date || getLondonDateTimeStrings(0).date}
                onChange={(e) => onUpdate({ date: e.target.value })}
                className="h-9 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 text-xs font-semibold text-[var(--wl-text)]"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-[var(--wl-muted)]">
              <span>Time</span>
              <input
                type="time"
                value={preferences.time || getLondonDateTimeStrings(15).time}
                onChange={(e) => onUpdate({ time: e.target.value })}
                className="h-9 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 text-xs font-semibold text-[var(--wl-text)]"
              />
            </label>
          </div>
        </>
      )}
    </div>
  );
}
