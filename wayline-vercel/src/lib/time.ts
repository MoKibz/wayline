import { LONDON_TIMEZONE } from '@/domain/constants';

const londonClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: LONDON_TIMEZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const londonDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: LONDON_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const londonFriendlyDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: LONDON_TIMEZONE,
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function formatLondonTime(isoOrTime?: string | null): string {
  if (!isoOrTime) return '—';
  // TfL sometimes emits local London ISO strings without offset e.g. "2026-12-13T19:15:00"
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(isoOrTime)) {
    return isoOrTime.slice(11, 16);
  }
  const ms = Date.parse(isoOrTime);
  if (!Number.isFinite(ms)) return '—';
  return londonClock.format(new Date(ms));
}

export function formatFriendlyDateTime(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return londonFriendlyDate.format(new Date(ms));
}

export function getTodayLondonDate(now = new Date()): string {
  return londonDateFormatter.format(now);
}

export function getNowLondonTime(now = new Date()): string {
  return londonClock.format(now);
}

export function formatArrivalCountdown(seconds: number): string {
  if (seconds < 45) return 'Due';
  const mins = Math.round(seconds / 60);
  return mins <= 1 ? '1 min' : `${mins} min`;
}

export function formatAgeLabel(isoTimestamp?: string | null): string {
  if (!isoTimestamp) return 'Unknown update time';
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return 'Unknown update time';
  const diffSec = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (diffSec < 15) return 'Updated just now';
  if (diffSec < 60) return `Updated ${diffSec}s ago`;
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Updated ${mins}m ago`;
  return `Updated at ${formatLondonTime(isoTimestamp)}`;
}
