'use client';

import { useRef } from 'react';
import { Download, Trash2 } from 'lucide-react';
import type {
  AppSettings,
  Coordinates,
  JourneyHistoryEntry,
  PreferenceProfile,
  SavedPlace,
  SavedPlaceCategory,
} from '@/domain/types';
import { NativeModalDialog } from '@/components/common/NativeDialog';

const PROFILE_FILTERS: Array<{ id: PreferenceProfile; label: string }> = [
  { id: 'fastest', label: 'Fastest' },
  { id: 'bus-only', label: 'Bus' },
  { id: 'rail-only', label: 'Rail' },
  { id: 'fewest-changes', label: 'Direct' },
  { id: 'least-walking', label: 'Less walk' },
  { id: 'step-free', label: 'Step-free' },
];

export function SettingsAndSavedDialog({
  open,
  settings,
  is3D,
  reducedMotion,
  hasLocationPermission,
  gpsOutsideLondon,
  liveGps,
  savedPlaces,
  history,
  canInstall,
  onClose,
  onUpdateSettings,
  onRequestGps,
  onEditSavedSlot,
  onSelectSavedPlace,
  onRemoveSavedPlace,
  onRepeatHistory,
  onDeleteHistory,
  onInstallApp,
  onClearAllData,
  onOpenCreatorMenu,
}: {
  open: boolean;
  settings: AppSettings;
  is3D: boolean;
  reducedMotion: boolean;
  hasLocationPermission: boolean;
  gpsOutsideLondon: boolean;
  liveGps: Coordinates | null;
  savedPlaces: SavedPlace[];
  history: JourneyHistoryEntry[];
  canInstall: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onRequestGps: () => void;
  onEditSavedSlot: (cat: SavedPlaceCategory) => void;
  onSelectSavedPlace: (place: SavedPlace) => void;
  onRemoveSavedPlace: (id: string) => void;
  onRepeatHistory: (entry: JourneyHistoryEntry) => void;
  onDeleteHistory: (id: string) => void;
  onInstallApp: () => void;
  onClearAllData: () => void;
  onOpenCreatorMenu?: () => void;
}) {
  const tapCountRef = useRef(0);
  const lastTapMsRef = useRef(0);

  const handleAttributionTap = () => {
    if (!onOpenCreatorMenu) return;
    const now = Date.now();
    if (now - lastTapMsRef.current > 2500) {
      tapCountRef.current = 1;
    } else {
      tapCountRef.current += 1;
    }
    lastTapMsRef.current = now;
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      onOpenCreatorMenu();
    }
  };

  return (
    <NativeModalDialog open={open} onClose={onClose} title="Settings & saved">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[var(--wl-muted)]">Appearance</span>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['dark', 'Dark'],
                ['light', 'Light'],
                ['system', 'Auto'],
              ] as const
            ).map(([mode, label]) => {
              const selected = settings.theme === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: mode })}
                  className="h-10 rounded-xl text-xs font-bold transition-colors"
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
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onUpdateSettings({ mapMode: is3D ? '2d' : '3d' })}
            className="h-10 rounded-xl text-xs font-bold transition-colors"
            style={{
              backgroundColor: is3D ? 'var(--wl-action-bg)' : 'var(--wl-surface-subtle)',
              color: is3D ? 'var(--wl-action-text)' : 'var(--wl-muted)',
            }}
          >
            3D Buildings: {is3D ? 'On' : 'Off'}
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ reducedMotion: reducedMotion ? 'off' : 'on' })
            }
            className="h-10 rounded-xl text-xs font-bold transition-colors"
            style={{
              backgroundColor: reducedMotion
                ? 'var(--wl-action-bg)'
                : 'var(--wl-surface-subtle)',
              color: reducedMotion ? 'var(--wl-action-text)' : 'var(--wl-muted)',
            }}
          >
            Reduced motion: {reducedMotion ? 'On' : 'Off'}
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[var(--wl-muted)]">
            Default route preference
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {PROFILE_FILTERS.map((f) => {
              const selected = settings.defaultProfile === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdateSettings({ defaultProfile: f.id })}
                  className="h-9 shrink-0 rounded-[10px] px-3 text-xs font-bold transition-colors"
                  style={{
                    backgroundColor: selected
                      ? 'var(--wl-action-bg)'
                      : 'var(--wl-surface-subtle)',
                    color: selected ? 'var(--wl-action-text)' : 'var(--wl-muted)',
                  }}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          onClick={onRequestGps}
          className="flex w-full items-center justify-between rounded-xl bg-[var(--wl-surface-subtle)] px-3.5 py-3 text-left"
        >
          <div>
            <div className="text-sm font-medium text-[var(--wl-text)]">Location tracking</div>
            <div className="text-xs text-[var(--wl-muted)]">
              {!hasLocationPermission
                ? 'Permission needed · tap to enable'
                : gpsOutsideLondon
                  ? 'Active · currently outside Greater London'
                  : liveGps
                    ? 'Live GPS active (5–10s updates)'
                    : 'Waiting for GPS lock'}
            </div>
          </div>
          <span
            className="h-2.5 w-2.5 shrink-0 rounded-full"
            style={{
              backgroundColor:
                hasLocationPermission && !gpsOutsideLondon ? '#0ea5e9' : '#d97706',
            }}
          />
        </button>

        <div className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold text-[var(--wl-muted)]">Saved places</span>
          {(
            [
              ['home', 'Home'],
              ['university', 'Uni'],
              ['work', 'Work'],
            ] as const
          ).map(([cat, label]) => {
            const existing = savedPlaces.find((p) => p.category === cat);
            return (
              <div
                key={cat}
                className="flex items-center justify-between rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => onEditSavedSlot(cat)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="text-[11px] font-semibold text-[var(--wl-muted)]">{label}</div>
                  <div
                    className={`truncate text-sm font-medium ${
                      existing ? 'text-[var(--wl-text)]' : 'text-[var(--wl-muted)]'
                    }`}
                  >
                    {existing ? existing.location.name : 'Tap to set'}
                  </div>
                </button>
                {existing && (
                  <button
                    type="button"
                    onClick={() => onRemoveSavedPlace(existing.id)}
                    aria-label={`Remove ${label}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[#dc2626]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}

          {savedPlaces
            .filter((p) => p.category === 'custom')
            .map((sp) => (
              <div
                key={sp.id}
                className="flex items-center justify-between rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => onSelectSavedPlace(sp)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-sm font-medium text-[var(--wl-text)]">
                    {sp.location.name}
                  </div>
                  <div className="text-[11px] text-[var(--wl-muted)]">Tap to route here</div>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveSavedPlace(sp.id)}
                  aria-label={`Remove ${sp.location.name}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[#dc2626]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
        </div>

        {history.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[var(--wl-muted)]">Recent trips</span>
            {history.slice(0, 6).map((trip) => (
              <div
                key={trip.id}
                className="flex items-center justify-between rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-2"
              >
                <button
                  type="button"
                  onClick={() => onRepeatHistory(trip)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate text-sm font-medium text-[var(--wl-text)]">
                    {trip.destination.name}
                  </div>
                  <div className="truncate text-[11px] text-[var(--wl-muted)]">
                    From {trip.origin.name} · {trip.estimatedDurationMinutes}m
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteHistory(trip.id)}
                  aria-label={`Delete recent trip to ${trip.destination.name}`}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[#dc2626]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}

        {canInstall && (
          <button
            type="button"
            onClick={onInstallApp}
            className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--wl-gps-surface)] text-xs font-bold text-[#0ea5e9]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Install Wayline app
          </button>
        )}

        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            onClick={handleAttributionTap}
            data-testid="settings-attribution-footer"
            className="select-none bg-transparent p-0 text-left text-[11px] text-[var(--wl-muted)]"
          >
            Powered by TfL Open Data · OpenFreeMap
          </button>
          {(savedPlaces.length > 0 || history.length > 0) && (
            <button
              type="button"
              onClick={onClearAllData}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-[#dc2626] hover:bg-[var(--wl-closed-surface)]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Clear data
            </button>
          )}
        </div>
      </div>
    </NativeModalDialog>
  );
}
