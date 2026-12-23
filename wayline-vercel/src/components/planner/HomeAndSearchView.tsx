'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowUpDown,
  Briefcase,
  CheckCircle2,
  GraduationCap,
  Home,
  Loader2,
  Navigation,
  RotateCcw,
} from 'lucide-react';
import { MODE_LABELS, MONITORING_CONFIG } from '@/domain/constants';
import type { Location, SavedPlaceCategory } from '@/domain/types';
import { waylineApi } from '@/lib/api-client';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import { RouteVisualiser } from '@/components/visualisation/RouteVisualiser';
import { LocationSearchCombobox } from './LocationSearchCombobox';
import { TransportPreferencesBar } from './TransportPreferencesBar';

export function HomeAndSearchView() {
  const origin = useWaylineStore((s) => s.origin);
  const destination = useWaylineStore((s) => s.destination);
  const preferences = useWaylineStore((s) => s.preferences);
  const disambiguation = useWaylineStore((s) => s.disambiguation);
  const isPlanning = useWaylineStore((s) => s.isPlanning);
  const planError = useWaylineStore((s) => s.planError);
  const suggestedWiderModes = useWaylineStore((s) => s.suggestedWiderModes);
  const savedPlaces = useWaylineStore((s) => s.savedPlaces);
  const recentLocations = useWaylineStore((s) => s.recentLocations);
  const history = useWaylineStore((s) => s.history);
  const settings = useWaylineStore((s) => s.settings);
  const recommendedJourney = useWaylineStore((s) => s.recommendedJourney);

  const setOrigin = useWaylineStore((s) => s.setOrigin);
  const setDestination = useWaylineStore((s) => s.setDestination);
  const swapEndpoints = useWaylineStore((s) => s.swapEndpoints);
  const setProfile = useWaylineStore((s) => s.setProfile);
  const toggleAllowedMode = useWaylineStore((s) => s.toggleAllowedMode);
  const updatePreferences = useWaylineStore((s) => s.updatePreferences);
  const setPlanningState = useWaylineStore((s) => s.setPlanningState);
  const setDisambiguation = useWaylineStore((s) => s.setDisambiguation);
  const setPlannedResults = useWaylineStore((s) => s.setPlannedResults);
  const setActiveTab = useWaylineStore((s) => s.setActiveTab);
  const upsertSavedPlace = useWaylineStore((s) => s.upsertSavedPlace);

  const [quickSetupCategory, setQuickSetupCategory] =
    useState<SavedPlaceCategory | null>(null);
  const [quickSetupLocation, setQuickSetupLocation] = useState<Location | null>(
    null
  );

  // Lightweight local London service summary pill on Home screen (Section 29 & 41)
  const statusQuery = useQuery({
    queryKey: ['network-status-pill'],
    queryFn: ({ signal }) => waylineApi.getServiceStatus(signal),
    refetchInterval: MONITORING_CONFIG.networkStatusRefreshMs,
    staleTime: 45_000,
  });

  const executePlan = async (
    nextOrigin = origin,
    nextDest = destination,
    nextPrefs = preferences
  ) => {
    if (!nextOrigin || !nextDest) {
      setPlanningState(
        false,
        !nextOrigin
          ? 'Enter a starting station, bus stop, postcode, or use your current GPS.'
          : 'Enter where you are going in London.'
      );
      return;
    }

    if (
      nextOrigin.id.trim().toLowerCase() === nextDest.id.trim().toLowerCase() &&
      nextOrigin.name.trim().toLowerCase() === nextDest.name.trim().toLowerCase()
    ) {
      setPlanningState(
        false,
        'Your starting location and destination are the same. Choose two different places.'
      );
      return;
    }

    setPlanningState(true, null);
    try {
      const res = await waylineApi.planJourney({
        origin: nextOrigin,
        destination: nextDest,
        preferences: nextPrefs,
      });

      if (res.status === 'disambiguation' && res.disambiguation) {
        setDisambiguation(res.disambiguation);
        return;
      }

      setPlannedResults({
        recommended: res.recommended,
        alternatives: res.alternatives,
        suggestedWiderModes: res.suggestedWiderModes,
        errorMessage: res.message,
      });
    } catch (err) {
      setPlanningState(
        false,
        err instanceof Error
          ? err.message
          : 'Unable to plan your journey right now. Please try again.'
      );
    }
  };

  const handleQuickCommute = (category: 'home' | 'university' | 'work') => {
    const place = savedPlaces.find((p) => p.category === category);
    if (!place) {
      setQuickSetupCategory(category);
      setQuickSetupLocation(null);
      return;
    }
    setDestination(place.location);
    const nextPrefs = place.preferredProfile
      ? { ...preferences, profile: place.preferredProfile }
      : preferences;
    if (place.preferredProfile) setProfile(place.preferredProfile);

    if (origin) {
      void executePlan(origin, place.location, nextPrefs);
    }
  };

  const handleRepeatLastJourney = () => {
    const last = history[0];
    if (!last) return;
    setOrigin(last.origin);
    setDestination(last.destination);
    setProfile(last.preferenceProfile);
    const nextPrefs = {
      ...preferences,
      profile: last.preferenceProfile,
    };
    void executePlan(last.origin, last.destination, nextPrefs);
  };

  const disruptedLinesCount =
    statusQuery.data?.lines.filter((l) => l.statusSeverity !== 10).length ?? 0;

  return (
    <div className="grid gap-5 lg:grid-cols-12 lg:items-start">
      {/* Left column: Decision-first Journey Planner */}
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-3xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-5 shadow-xl sm:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h1 className="font-display text-2xl font-bold tracking-tight text-[var(--wl-text)] sm:text-3xl">
                Where are you going?
              </h1>
              <p className="mt-1 text-xs text-[var(--wl-muted)] sm:text-sm">
                One recommended London route. Live stop-closure protection.
              </p>
            </div>

            {statusQuery.data && (
              <button
                type="button"
                onClick={() => setActiveTab('disruptions')}
                className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  disruptedLinesCount > 0
                    ? 'border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300'
                    : 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-300'
                }`}
              >
                {disruptedLinesCount > 0 ? (
                  <>
                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {disruptedLinesCount}{' '}
                      {disruptedLinesCount === 1 ? 'line' : 'lines'} affected
                    </span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Good rail service</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Quick Commute Actions (Section 18 & 29) */}
          <div
            role="group"
            aria-label="Quick commute destinations"
            className="mb-4 flex flex-wrap gap-2"
          >
            <button
              type="button"
              onClick={() => handleQuickCommute('home')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] transition-colors hover:border-cyan-400/60"
            >
              <Home className="h-3.5 w-3.5 text-cyan-500" aria-hidden="true" />
              <span>Take me home</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickCommute('university')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] transition-colors hover:border-cyan-400/60"
            >
              <GraduationCap
                className="h-3.5 w-3.5 text-cyan-500"
                aria-hidden="true"
              />
              <span>Go to university</span>
            </button>
            <button
              type="button"
              onClick={() => handleQuickCommute('work')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] transition-colors hover:border-cyan-400/60"
            >
              <Briefcase
                className="h-3.5 w-3.5 text-cyan-500"
                aria-hidden="true"
              />
              <span>Go to work</span>
            </button>
            {history.length > 0 && (
              <button
                type="button"
                onClick={handleRepeatLastJourney}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-semibold text-[var(--wl-text)] transition-colors hover:border-cyan-400/60"
              >
                <RotateCcw
                  className="h-3.5 w-3.5 text-cyan-500"
                  aria-hidden="true"
                />
                <span>Repeat last journey</span>
              </button>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void executePlan();
            }}
            className="space-y-4"
          >
            <div className="relative space-y-3">
              <LocationSearchCombobox
                id="wl-origin-input"
                label="Starting from"
                placeholder="London station, bus stop, postcode or address"
                value={origin}
                onChange={setOrigin}
                allowCurrentLocation
                locationEnabled={settings.locationEnabled}
                savedPlaces={savedPlaces}
                recentLocations={recentLocations}
                onLocationError={(msg) => setPlanningState(false, msg)}
              />

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={swapEndpoints}
                  aria-label="Swap starting location and destination"
                  className="-my-1 inline-flex min-h-8 items-center gap-1 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1 text-xs font-semibold text-[var(--wl-muted)] transition-colors hover:border-cyan-400/60 hover:text-[var(--wl-text)]"
                >
                  <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Swap</span>
                </button>
              </div>

              <LocationSearchCombobox
                id="wl-destination-input"
                label="Destination"
                placeholder="Where in London? (e.g. Stratford, SW1A 1AA, British Museum)"
                value={destination}
                onChange={setDestination}
                savedPlaces={savedPlaces}
                recentLocations={recentLocations}
              />
            </div>

            <TransportPreferencesBar
              preferences={preferences}
              onSelectProfile={setProfile}
              onToggleMode={toggleAllowedMode}
              onUpdatePreferences={updatePreferences}
            />

            {/* Location Disambiguation Picker (Section 8 & 30) */}
            {disambiguation && (
              <div
                role="region"
                aria-label="Confirm exact London location"
                className="space-y-3 rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-4"
              >
                <p className="text-xs font-bold text-cyan-800 dark:text-cyan-200">
                  Multiple places share that name — choose the exact one:
                </p>

                {disambiguation.originOptions.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--wl-muted)]">
                      Starting location
                    </span>
                    {disambiguation.originOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setOrigin(opt);
                          const remainingDest = disambiguation.destinationOptions;
                          if (remainingDest.length === 0) {
                            void executePlan(opt, destination);
                          } else {
                            setDisambiguation({
                              originOptions: [],
                              destinationOptions: remainingDest,
                            });
                          }
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3 py-2 text-left text-xs transition-colors hover:border-cyan-400"
                      >
                        <div>
                          <div className="font-bold text-[var(--wl-text)]">
                            {opt.name}
                          </div>
                          {opt.area && (
                            <div className="text-[11px] text-[var(--wl-muted)]">
                              {opt.area}
                            </div>
                          )}
                        </div>
                        <span className="font-semibold text-cyan-600 dark:text-cyan-300">
                          Select
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                {disambiguation.destinationOptions.length > 0 && (
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-bold uppercase tracking-wide text-[var(--wl-muted)]">
                      Destination
                    </span>
                    {disambiguation.destinationOptions.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setDestination(opt);
                          const remainingOrig = disambiguation.originOptions;
                          if (remainingOrig.length === 0) {
                            void executePlan(origin, opt);
                          } else {
                            setDisambiguation({
                              originOptions: remainingOrig,
                              destinationOptions: [],
                            });
                          }
                        }}
                        className="flex w-full items-center justify-between rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3 py-2 text-left text-xs transition-colors hover:border-cyan-400"
                      >
                        <div>
                          <div className="font-bold text-[var(--wl-text)]">
                            {opt.name}
                          </div>
                          {opt.area && (
                            <div className="text-[11px] text-[var(--wl-muted)]">
                              {opt.area}
                            </div>
                          )}
                        </div>
                        <span className="font-semibold text-cyan-600 dark:text-cyan-300">
                          Select
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Actionable Error & Wider Mode Recovery (Section 47) */}
            {planError && (
              <div
                role="alert"
                className="space-y-2 rounded-2xl border border-red-500/40 bg-red-500/12 p-3.5 text-xs text-red-800 dark:text-red-200"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <p className="font-medium leading-relaxed">{planError}</p>
                </div>

                {suggestedWiderModes && suggestedWiderModes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextPrefs = {
                        ...preferences,
                        profile: 'fastest' as const,
                        allowedModes: [],
                      };
                      updatePreferences(nextPrefs);
                      void executePlan(origin, destination, nextPrefs);
                    }}
                    className="min-h-9 rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-cyan-300"
                  >
                    Allow{' '}
                    {suggestedWiderModes.map((m) => MODE_LABELS[m]).join(' + ')}{' '}
                    for an open route
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isPlanning}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-cyan-400 px-5 py-3 font-display text-base font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition-colors hover:bg-cyan-300 disabled:opacity-60"
            >
              {isPlanning ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                  <span>Checking routes &amp; stop closures…</span>
                </>
              ) : (
                <>
                  <Navigation className="h-5 w-5" aria-hidden="true" />
                  <span>Find my route</span>
                </>
              )}
            </button>
          </form>
        </div>

        {/* Recent destinations quick tap list */}
        {recentLocations.length > 0 && (
          <div className="rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4">
            <h2 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-[var(--wl-muted)]">
              Recent places
            </h2>
            <div className="flex flex-wrap gap-2">
              {recentLocations.slice(0, 5).map((loc) => (
                <button
                  key={loc.id}
                  type="button"
                  onClick={() => setDestination(loc)}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-xs font-medium text-[var(--wl-text)] hover:border-cyan-400/60"
                >
                  <span>{loc.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right column: Interactive 3D London environment / 2D Map */}
      <div className="space-y-3 lg:col-span-6">
        <RouteVisualiser
          journey={recommendedJourney}
          heightClass="h-72 sm:h-96 lg:h-[31rem]"
        />
        <p className="px-1 text-xs text-[var(--wl-muted)]">
          Real TfL Unified API journey planning across Underground, London Buses,
          Elizabeth line, Overground, DLR, Tram and National Rail.
        </p>
      </div>

      {/* Quick setup dialog when user taps "Take me home / university / work" before saving it */}
      <NativeModalDialog
        open={quickSetupCategory !== null}
        onClose={() => setQuickSetupCategory(null)}
        title={`Save your ${quickSetupCategory || 'place'}`}
        subtitle="Set it once for one-tap London journey planning."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!quickSetupCategory || !quickSetupLocation) return;
            const labels: Record<SavedPlaceCategory, string> = {
              home: 'Home',
              university: 'University',
              work: 'Work',
              custom: quickSetupLocation.name,
            };
            upsertSavedPlace({
              label: labels[quickSetupCategory],
              category: quickSetupCategory,
              location: quickSetupLocation,
              preferredProfile: preferences.profile,
            });
            setDestination(quickSetupLocation);
            setQuickSetupCategory(null);
          }}
          className="space-y-4"
        >
          <LocationSearchCombobox
            id="wl-quick-save-place"
            label={`Search ${quickSetupCategory || 'place'} address, postcode or station`}
            placeholder="e.g. Mile End, WC1E 6BT, Imperial College"
            value={quickSetupLocation}
            onChange={setQuickSetupLocation}
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setQuickSetupCategory(null)}
              className="min-h-10 rounded-xl border border-[var(--wl-border)] px-4 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!quickSetupLocation}
              className="min-h-10 rounded-xl bg-cyan-400 px-4 text-xs font-bold text-slate-950 disabled:opacity-50"
            >
              Save &amp; select
            </button>
          </div>
        </form>
      </NativeModalDialog>
    </div>
  );
}
