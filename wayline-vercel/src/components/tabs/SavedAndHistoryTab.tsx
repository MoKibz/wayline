'use client';

import { useState } from 'react';
import {
  BookmarkPlus,
  Briefcase,
  Clock,
  GraduationCap,
  Home,
  MapPin,
  Navigation,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { PREFERENCE_PROFILES } from '@/domain/constants';
import type {
  Location,
  PreferenceProfile,
  SavedPlaceCategory,
} from '@/domain/types';
import { formatFriendlyDateTime } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import { ModeBadge } from '@/components/common/TransportBadges';
import { LocationSearchCombobox } from '@/components/planner/LocationSearchCombobox';

/**
 * Saved Places & Local Journey History Tab (Sections 18 & 19).
 * Works completely without account creation; stores locally on device.
 */
export function SavedAndHistoryTab() {
  const savedPlaces = useWaylineStore((s) => s.savedPlaces);
  const history = useWaylineStore((s) => s.history);
  const upsertSavedPlace = useWaylineStore((s) => s.upsertSavedPlace);
  const removeSavedPlace = useWaylineStore((s) => s.removeSavedPlace);
  const deleteHistoryEntry = useWaylineStore((s) => s.deleteHistoryEntry);
  const clearAllHistory = useWaylineStore((s) => s.clearAllHistory);
  const setOrigin = useWaylineStore((s) => s.setOrigin);
  const setDestination = useWaylineStore((s) => s.setDestination);
  const setProfile = useWaylineStore((s) => s.setProfile);
  const setScreen = useWaylineStore((s) => s.setScreen);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [category, setCategory] = useState<SavedPlaceCategory>('home');
  const [customLabel, setCustomLabel] = useState('');
  const [selectedLoc, setSelectedLoc] = useState<Location | null>(null);
  const [preferredProfile, setPreferredProfile] =
    useState<PreferenceProfile>('fastest');

  const categoryIcon = (cat: SavedPlaceCategory) => {
    switch (cat) {
      case 'home':
        return <Home className="h-4 w-4 text-cyan-500" aria-hidden="true" />;
      case 'university':
        return (
          <GraduationCap className="h-4 w-4 text-cyan-500" aria-hidden="true" />
        );
      case 'work':
        return <Briefcase className="h-4 w-4 text-cyan-500" aria-hidden="true" />;
      default:
        return <MapPin className="h-4 w-4 text-cyan-500" aria-hidden="true" />;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--wl-text)] sm:text-3xl">
            Saved Places &amp; History
          </h1>
          <p className="mt-1 text-xs text-[var(--wl-muted)] sm:text-sm">
            Stored privately on this device — no account required.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCategory('custom');
            setCustomLabel('');
            setSelectedLoc(null);
            setDialogOpen(true);
          }}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-2xl bg-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-md hover:bg-cyan-300"
        >
          <BookmarkPlus className="h-4 w-4" aria-hidden="true" />
          <span>Add saved place</span>
        </button>
      </div>

      {/* Saved Places Grid (Section 18) */}
      <section aria-labelledby="wl-saved-heading" className="space-y-3">
        <h2
          id="wl-saved-heading"
          className="font-display text-base font-bold text-[var(--wl-text)]"
        >
          Commute &amp; favourite places
        </h2>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(['home', 'university', 'work'] as const).map((slot) => {
            const existing = savedPlaces.find((p) => p.category === slot);
            const title = slot.charAt(0).toUpperCase() + slot.slice(1);
            return (
              <div
                key={slot}
                className="flex flex-col justify-between rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {categoryIcon(slot)}
                    <span className="font-display text-sm font-bold text-[var(--wl-text)]">
                      {title}
                    </span>
                  </div>
                  {existing && (
                    <button
                      type="button"
                      onClick={() => removeSavedPlace(existing.id)}
                      aria-label={`Remove saved ${title}`}
                      className="rounded-lg p-1 text-[var(--wl-muted)] hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {existing ? (
                  <>
                    <div className="my-3">
                      <div className="text-sm font-semibold text-[var(--wl-text)]">
                        {existing.location.name}
                      </div>
                      {existing.location.area && (
                        <div className="text-xs text-[var(--wl-muted)]">
                          {existing.location.area}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setDestination(existing.location);
                        if (existing.preferredProfile) {
                          setProfile(existing.preferredProfile);
                        }
                        setScreen('home');
                      }}
                      className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-700 hover:bg-cyan-500/25 dark:text-cyan-200"
                    >
                      <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Go to {title}</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCategory(slot);
                      setCustomLabel(title);
                      setSelectedLoc(null);
                      setDialogOpen(true);
                    }}
                    className="mt-4 min-h-9 rounded-xl border border-dashed border-[var(--wl-border)] px-3 py-2 text-xs font-semibold text-[var(--wl-muted)] hover:border-cyan-400 hover:text-[var(--wl-text)]"
                  >
                    + Set {title} location
                  </button>
                )}
              </div>
            );
          })}

          {savedPlaces
            .filter((p) => p.category === 'custom')
            .map((place) => (
              <div
                key={place.id}
                className="flex flex-col justify-between rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {categoryIcon('custom')}
                    <span className="font-display text-sm font-bold text-[var(--wl-text)]">
                      {place.label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => removeSavedPlace(place.id)}
                    aria-label={`Remove ${place.label}`}
                    className="rounded-lg p-1 text-[var(--wl-muted)] hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <div className="my-3">
                  <div className="text-xs font-medium text-[var(--wl-muted)]">
                    {place.location.name}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDestination(place.location);
                    if (place.preferredProfile) setProfile(place.preferredProfile);
                    setScreen('home');
                  }}
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-700 hover:bg-cyan-500/25 dark:text-cyan-200"
                >
                  <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Plan route here</span>
                </button>
              </div>
            ))}
        </div>
      </section>

      {/* Local Journey History (Section 19) */}
      <section aria-labelledby="wl-history-heading" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            id="wl-history-heading"
            className="font-display text-base font-bold text-[var(--wl-text)]"
          >
            Recent journeys ({history.length})
          </h2>
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => void clearAllHistory()}
              className="text-xs font-semibold text-red-600 hover:underline dark:text-red-300"
            >
              Clear all history
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-6 text-xs text-[var(--wl-muted)]">
            Your recent planned and completed London journeys will appear here.
          </div>
        ) : (
          <ul role="list" className="space-y-2.5">
            {history.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4"
              >
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--wl-muted)]">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{formatFriendlyDateTime(item.date)}</span>
                    <span>·</span>
                    <span>
                      {item.actualDurationMinutes
                        ? `Completed in ${item.actualDurationMinutes} min`
                        : `Est. ${item.estimatedDurationMinutes} min`}
                    </span>
                  </div>
                  <div className="text-sm font-bold text-[var(--wl-text)]">
                    {item.origin.name} → {item.destination.name}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {item.modes.map((m) => (
                      <ModeBadge key={m} mode={m} />
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOrigin(item.origin);
                      setDestination(item.destination);
                      setProfile(item.preferenceProfile);
                      setScreen('home');
                    }}
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-bold text-[var(--wl-text)] hover:border-cyan-400/60"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
                    <span>Repeat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      upsertSavedPlace({
                        label: item.destination.name,
                        category: 'custom',
                        location: item.destination,
                        preferredProfile: item.preferenceProfile,
                      })
                    }
                    className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] hover:border-cyan-400/60"
                  >
                    <BookmarkPlus
                      className="h-3.5 w-3.5 text-cyan-500"
                      aria-hidden="true"
                    />
                    <span>Save</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteHistoryEntry(item.id)}
                    aria-label={`Delete journey to ${item.destination.name}`}
                    className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-[var(--wl-border)] text-[var(--wl-muted)] hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Add Saved Place Modal */}
      <NativeModalDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Save a London place"
        subtitle="Add Home, University, Work or a custom destination with your preferred travel mode."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!selectedLoc) return;
            const defaultLabel =
              category === 'custom'
                ? customLabel.trim() || selectedLoc.name
                : category.charAt(0).toUpperCase() + category.slice(1);
            upsertSavedPlace({
              label: defaultLabel,
              category,
              location: selectedLoc,
              preferredProfile,
            });
            setDialogOpen(false);
          }}
          className="space-y-4"
        >
          <fieldset>
            <legend className="mb-1.5 text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
              Category
            </legend>
            <div className="grid grid-cols-4 gap-1.5">
              {(['home', 'university', 'work', 'custom'] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={category === c}
                  onClick={() => setCategory(c)}
                  className={`min-h-9 rounded-xl border px-2 py-1.5 text-xs font-bold capitalize ${
                    category === c
                      ? 'border-cyan-400 bg-cyan-500/15 text-cyan-700 dark:text-cyan-200'
                      : 'border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-muted)]'
                  }`}
                >
                  {c}
                </button>
              ))}
            </div>
          </fieldset>

          {category === 'custom' && (
            <div>
              <label
                htmlFor="wl-custom-place-label"
                className="mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]"
              >
                Custom label
              </label>
              <input
                id="wl-custom-place-label"
                type="text"
                placeholder="e.g. Gym, St Thomas’ Hospital, Mum’s"
                value={customLabel}
                onChange={(e) => setCustomLabel(e.target.value)}
                maxLength={50}
                className="min-h-11 w-full rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 text-sm text-[var(--wl-text)]"
              />
            </div>
          )}

          <LocationSearchCombobox
            id="wl-save-place-combobox"
            label="London station, bus stop, postcode or landmark"
            placeholder="Search Greater London…"
            value={selectedLoc}
            onChange={setSelectedLoc}
          />

          <div>
            <label
              htmlFor="wl-save-place-profile"
              className="mb-1 block text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]"
            >
              Preferred route style for this place
            </label>
            <select
              id="wl-save-place-profile"
              value={preferredProfile}
              onChange={(e) =>
                setPreferredProfile(e.target.value as PreferenceProfile)
              }
              className="min-h-10 w-full rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 text-xs font-semibold text-[var(--wl-text)]"
            >
              {PREFERENCE_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} — {p.shortDescription}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDialogOpen(false)}
              className="min-h-10 rounded-xl border border-[var(--wl-border)] px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!selectedLoc}
              className="min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              Save place
            </button>
          </div>
        </form>
      </NativeModalDialog>
    </div>
  );
}
