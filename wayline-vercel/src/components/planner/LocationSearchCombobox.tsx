'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Bookmark, Clock, Crosshair, Loader2, MapPin, X } from 'lucide-react';
import type { Location, SavedPlace } from '@/domain/types';
import { waylineApi } from '@/lib/api-client';

export interface LocationSearchComboboxProps {
  id: string;
  label: string;
  placeholder: string;
  value: Location | null;
  onChange: (location: Location | null) => void;
  allowCurrentLocation?: boolean;
  locationEnabled?: boolean;
  savedPlaces?: SavedPlace[];
  recentLocations?: Location[];
  onLocationError?: (msg: string) => void;
}

const TYPE_BADGES: Record<Location['type'], string> = {
  hub: 'Hub',
  station: 'Station',
  bus_stop: 'Bus stop',
  postcode: 'Postcode',
  address: 'Address',
  poi: 'Landmark',
  gps: 'GPS',
  saved: 'Saved',
};

export function LocationSearchCombobox({
  id,
  label,
  placeholder,
  value,
  onChange,
  allowCurrentLocation = false,
  locationEnabled = true,
  savedPlaces = [],
  recentLocations = [],
  onLocationError,
}: LocationSearchComboboxProps) {
  const listboxId = useId();
  const [query, setQuery] = useState(value?.name ?? '');
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [matches, setMatches] = useState<Location[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const abortRef = useRef<AbortController | null>(null);
  const confirmedNameRef = useRef<string>(
    value && value.id !== value.name ? value.name : ''
  );

  // Keep input text synchronized with external value changes (e.g. swap or quick action)
  useEffect(() => {
    const nextName = value?.name ?? '';
    setQuery(nextName);
    if (value && (value.id !== value.name || value.type !== 'address')) {
      confirmedNameRef.current = nextName;
    }
  }, [value]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!isOpen) return;

    if (trimmed.length < 2 || trimmed === confirmedNameRef.current) {
      setMatches([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const res = await waylineApi.searchPlaces(trimmed, controller.signal);
        setMatches(res.matches);
        setActiveIndex(res.matches.length > 0 ? 0 : -1);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        setMatches([]);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      abortRef.current?.abort();
    };
  }, [query, isOpen]);

  const quickFallbackItems: Location[] =
    query.trim().length < 2
      ? [
          ...savedPlaces.map((sp) => ({
            ...sp.location,
            name: `${sp.label} (${sp.location.name})`,
            area: sp.location.area || 'Saved place',
            type: 'saved' as const,
          })),
          ...recentLocations.slice(0, 4),
        ].slice(0, 6)
      : [];

  const displayedOptions = matches.length > 0 ? matches : quickFallbackItems;

  const selectOption = (loc: Location) => {
    // Unwrap saved place display label back to clean underlying location name if needed
    const matchedSaved = savedPlaces.find(
      (sp) => `${sp.label} (${sp.location.name})` === loc.name
    );
    const cleanLoc = matchedSaved ? matchedSaved.location : loc;
    confirmedNameRef.current = cleanLoc.name;
    setQuery(cleanLoc.name);
    onChange(cleanLoc);
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const handleUseGps = () => {
    if (!locationEnabled) {
      onLocationError?.(
        'Location services are disabled in Wayline Settings. Enable them or enter a stop/postcode manually.'
      );
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onLocationError?.(
        'GPS is not available on this browser. Enter a London station, bus stop, or postcode.'
      );
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setIsLocating(false);
        if (coords.accuracy > 400) {
          onLocationError?.(
            'Your GPS fix is too approximate (>400m). Please enter your nearest station, bus stop, or postcode.'
          );
          return;
        }
        const gpsLoc: Location = {
          id: `${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`,
          name: 'Current location',
          area: `GPS (±${Math.round(coords.accuracy)}m)`,
          type: 'gps',
          coordinates: { lat: coords.latitude, lon: coords.longitude },
        };
        setQuery(gpsLoc.name);
        onChange(gpsLoc);
        setIsOpen(false);
      },
      (err) => {
        setIsLocating(false);
        const msg =
          err.code === 1
            ? 'Location permission was denied. Enter a starting station, bus stop, or postcode instead.'
            : 'Unable to determine your GPS location right now. Enter a starting stop or postcode.';
        onLocationError?.(msg);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 20_000 }
    );
  };

  return (
    <div className="relative">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]"
        >
          {label}
        </label>
        {allowCurrentLocation && (
          <button
            type="button"
            onClick={handleUseGps}
            disabled={isLocating}
            className="inline-flex min-h-6 items-center gap-1 rounded-md px-1.5 text-xs font-semibold text-cyan-600 transition-colors hover:underline dark:text-cyan-300 disabled:opacity-50"
          >
            {isLocating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{isLocating ? 'Locating…' : 'Use current GPS'}</span>
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 transition-colors focus-within:border-cyan-400 focus-within:ring-2 focus-within:ring-cyan-400/25">
        <MapPin
          className="h-4 w-4 shrink-0 text-cyan-500 dark:text-cyan-400"
          aria-hidden="true"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen && displayedOptions.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={
            isOpen && activeIndex >= 0 && displayedOptions[activeIndex]
              ? `${listboxId}-opt-${activeIndex}`
              : undefined
          }
          autoComplete="off"
          placeholder={placeholder}
          value={query}
          maxLength={100}
          onFocus={() => setIsOpen(true)}
          onBlur={() => {
            setTimeout(() => setIsOpen(false), 150);
          }}
          onChange={(e) => {
            const nextVal = e.target.value;
            confirmedNameRef.current = '';
            setQuery(nextVal);
            setIsOpen(true);
            if (!nextVal.trim()) {
              onChange(null);
            } else {
              // Allow direct free-text entry while keeping live autocomplete active
              onChange({
                id: nextVal.trim(),
                name: nextVal.trim(),
                type: 'address',
              });
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setIsOpen(false);
              return;
            }
            if (!displayedOptions.length) return;
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIsOpen(true);
              setActiveIndex((prev) => (prev + 1) % displayedOptions.length);
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIsOpen(true);
              setActiveIndex((prev) =>
                prev <= 0 ? displayedOptions.length - 1 : prev - 1
              );
            } else if (e.key === 'Enter' && isOpen && activeIndex >= 0) {
              e.preventDefault();
              selectOption(displayedOptions[activeIndex]);
            }
          }}
          className="min-h-11 w-full bg-transparent text-sm font-medium text-[var(--wl-text)] placeholder:text-[var(--wl-muted)] focus:outline-none"
        />

        {isLoading && (
          <Loader2
            className="h-4 w-4 shrink-0 animate-spin text-[var(--wl-muted)]"
            aria-hidden="true"
          />
        )}

        {query.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              onChange(null);
              setMatches([]);
            }}
            aria-label={`Clear ${label}`}
            className="inline-flex min-h-7 min-w-7 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[var(--wl-text)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>

      {isOpen && displayedOptions.length > 0 && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={`${label} suggestions`}
          className="absolute inset-x-0 top-full z-30 mt-1.5 max-h-72 overflow-y-auto rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-1.5 shadow-2xl"
        >
          {displayedOptions.map((opt, idx) => {
            const selected = idx === activeIndex;
            return (
              <li
                key={`${opt.id}-${idx}`}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={selected}
                onPointerDown={(e) => {
                  e.preventDefault();
                  selectOption(opt);
                }}
                className={`flex cursor-pointer items-start justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition-colors ${
                  selected
                    ? 'bg-cyan-500/15 text-[var(--wl-text)]'
                    : 'hover:bg-[var(--wl-surface-subtle)]'
                }`}
              >
                <div className="flex min-w-0 items-start gap-2.5">
                  {opt.type === 'saved' ? (
                    <Bookmark
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400"
                      aria-hidden="true"
                    />
                  ) : matches.length === 0 ? (
                    <Clock
                      className="mt-0.5 h-4 w-4 shrink-0 text-[var(--wl-muted)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <MapPin
                      className="mt-0.5 h-4 w-4 shrink-0 text-cyan-500"
                      aria-hidden="true"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-[var(--wl-text)]">
                      {opt.name}
                    </div>
                    {opt.area && (
                      <div className="truncate text-xs text-[var(--wl-muted)]">
                        {opt.area}
                      </div>
                    )}
                  </div>
                </div>
                <span className="shrink-0 rounded-md border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--wl-muted)]">
                  {TYPE_BADGES[opt.type]}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
