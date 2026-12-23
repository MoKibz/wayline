'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Bookmark,
  Briefcase,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Crosshair,
  Download,
  Footprints,
  GraduationCap,
  HelpCircle,
  Home,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_LONDON_CENTER } from '@/domain/constants';
import { formatDistanceMetres } from '@/domain/geo';
import { resolveReplanOrigin } from '@/domain/rerouting';
import type {
  Journey,
  Location,
  NearbyStop,
  PreferenceProfile,
  SavedPlaceCategory,
  TransportMode,
} from '@/domain/types';
import { waylineApi } from '@/lib/api-client';
import { applyColorSchemeToDocument } from '@/lib/persistence';
import { formatLondonTime } from '@/lib/time';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import {
  ActiveWalkTurnStrip,
  ClosureDetourStrip,
  FareBadge,
  LineColorPill,
  LondonStopDisc,
  ModeColorDots,
  ProportionalJourneyBar,
  VerticalTubeSpine,
} from '@/components/common/VisualTransitAtoms';
import { ActiveJourneyMonitor } from '@/components/navigation/ActiveJourneyMonitor';

const LondonMapCanvas = dynamic(
  () => import('@/components/visualisation/LondonMapCanvas'),
  { ssr: false }
);

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type OverlayModal = 'none' | 'alternatives' | 'status' | 'settings' | 'nearby' | 'stop-board';
type StatusTab = 'all' | 'disrupted' | 'tube' | 'rail' | 'bus';

function getLondonDateTimeStrings(offsetMinutes = 0): { date: string; time: string } {
  const target = new Date(Date.now() + offsetMinutes * 60_000);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(target);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${get('hour')}:${get('minute')}`,
  };
}

function getTomorrowLondonDate(): string {
  return getLondonDateTimeStrings(24 * 60).date;
}

function formatScheduleChipLabel(prefs: {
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

const PROFILE_FILTERS: Array<{ id: PreferenceProfile; label: string }> = [
  { id: 'fastest', label: 'Fastest' },
  { id: 'bus-only', label: 'Bus' },
  { id: 'rail-only', label: 'Rail' },
  { id: 'fewest-changes', label: 'Direct' },
  { id: 'least-walking', label: 'Less walk' },
  { id: 'step-free', label: 'Step-free' },
];

function formatClockNow(isoOrMs?: string | number | null): string {
  if (!isoOrMs) return 'now';
  const d = typeof isoOrMs === 'number' ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return 'now';
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Europe/London',
  }).format(d);
}

function formatArrivalCountdown(seconds: number): string {
  if (seconds < 45) return 'Due';
  if (seconds < 90) return '1m';
  return `${Math.round(seconds / 60)}m`;
}

function WaylineWorkspace() {
  const screen = useWaylineStore((s) => s.screen);
  const isOffline = useWaylineStore((s) => s.isOffline);
  const origin = useWaylineStore((s) => s.origin);
  const destination = useWaylineStore((s) => s.destination);
  const preferences = useWaylineStore((s) => s.preferences);
  const disambiguation = useWaylineStore((s) => s.disambiguation);
  const isPlanning = useWaylineStore((s) => s.isPlanning);
  const planError = useWaylineStore((s) => s.planError);
  const recommendedJourney = useWaylineStore((s) => s.recommendedJourney);
  const alternativeJourneys = useWaylineStore((s) => s.alternativeJourneys);
  const mutedPreviousJourney = useWaylineStore((s) => s.mutedPreviousJourney);
  const activeSession = useWaylineStore((s) => s.activeSession);
  const completionSummary = useWaylineStore((s) => s.completionSummary);
  const savedPlaces = useWaylineStore((s) => s.savedPlaces);
  const history = useWaylineStore((s) => s.history);
  const settings = useWaylineStore((s) => s.settings);

  const liveGps = useWaylineStore((s) => s.liveGps);
  const liveHeadingDeg = useWaylineStore((s) => s.liveHeadingDeg);
  const gpsOutsideLondon = useWaylineStore((s) => s.gpsOutsideLondon);
  const hasLocationPermission = useWaylineStore((s) => s.hasLocationPermission);
  const customOriginOverride = useWaylineStore((s) => s.customOriginOverride);
  const followUser = useWaylineStore((s) => s.followUser);
  const recenterTick = useWaylineStore((s) => s.recenterTick);
  const replayTick = useWaylineStore((s) => s.replayTick);
  const zoomStepTick = useWaylineStore((s) => s.zoomStepTick);
  const zoomStepDelta = useWaylineStore((s) => s.zoomStepDelta);
  const previewExpanded = useWaylineStore((s) => s.previewExpanded);
  const activeExpanded = useWaylineStore((s) => s.activeExpanded);

  const hydrateFromStorage = useWaylineStore((s) => s.hydrateFromStorage);
  const setOffline = useWaylineStore((s) => s.setOffline);
  const setScreen = useWaylineStore((s) => s.setScreen);
  const setOrigin = useWaylineStore((s) => s.setOrigin);
  const setDestination = useWaylineStore((s) => s.setDestination);
  const swapEndpoints = useWaylineStore((s) => s.swapEndpoints);
  const updatePreferences = useWaylineStore((s) => s.updatePreferences);
  const setProfile = useWaylineStore((s) => s.setProfile);
  const setPlanningState = useWaylineStore((s) => s.setPlanningState);
  const setDisambiguation = useWaylineStore((s) => s.setDisambiguation);
  const setPlannedResults = useWaylineStore((s) => s.setPlannedResults);
  const selectAlternativeJourney = useWaylineStore((s) => s.selectAlternativeJourney);
  const startActiveJourney = useWaylineStore((s) => s.startActiveJourney);
  const confirmJourneyAction = useWaylineStore((s) => s.confirmJourneyAction);
  const applyRerouteResult = useWaylineStore((s) => s.applyRerouteResult);
  const acceptRerouteAndContinue = useWaylineStore((s) => s.acceptRerouteAndContinue);
  const revertRerouteToPrevious = useWaylineStore((s) => s.revertRerouteToPrevious);
  const endActiveJourney = useWaylineStore((s) => s.endActiveJourney);
  const upsertSavedPlace = useWaylineStore((s) => s.upsertSavedPlace);
  const removeSavedPlace = useWaylineStore((s) => s.removeSavedPlace);
  const clearAllSavedPlaces = useWaylineStore((s) => s.clearAllSavedPlaces);
  const deleteHistoryEntry = useWaylineStore((s) => s.deleteHistoryEntry);
  const clearAllHistory = useWaylineStore((s) => s.clearAllHistory);
  const updateSettings = useWaylineStore((s) => s.updateSettings);
  const onLiveGpsCoordinate = useWaylineStore((s) => s.onLiveGpsCoordinate);
  const setLocationPermission = useWaylineStore((s) => s.setLocationPermission);
  const useLiveOrigin = useWaylineStore((s) => s.useLiveOrigin);
  const setFollowUser = useWaylineStore((s) => s.setFollowUser);
  const triggerRecenter = useWaylineStore((s) => s.triggerRecenter);
  const triggerReplay = useWaylineStore((s) => s.triggerReplay);
  const stepZoom = useWaylineStore((s) => s.stepZoom);
  const setPreviewExpanded = useWaylineStore((s) => s.setPreviewExpanded);
  const setActiveExpanded = useWaylineStore((s) => s.setActiveExpanded);

  // Local UI interaction state
  const [overlay, setOverlay] = useState<OverlayModal>('none');
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [expandedStatusId, setExpandedStatusId] = useState<string | null>(null);
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedStopFallbackName, setSelectedStopFallbackName] = useState<string>('');
  const [stopBoardLineFilter, setStopBoardLineFilter] = useState<string>('all');
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [pendingSaveCategory, setPendingSaveCategory] = useState<SavedPlaceCategory | null>(null);
  const [editingOrigin, setEditingOrigin] = useState(false);
  const [activeField, setActiveField] = useState<'origin' | 'destination'>('destination');
  const [originQuery, setOriginQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Location[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [savedSlotFeedback, setSavedSlotFeedback] = useState<SavedPlaceCategory | null>(null);
  const [isManualReplanning, setIsManualReplanning] = useState(false);
  const [manualRerouteError, setManualRerouteError] = useState<string | null>(null);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [osDark, setOsDark] = useState(false);
  const [osReducedMotion, setOsReducedMotion] = useState(false);

  // Real measured HUD heights so MapLibre framing & right-edge rail NEVER overlap any card
  const topHudRef = useRef<HTMLDivElement>(null);
  const bottomDockRef = useRef<HTMLDivElement>(null);
  const destInputRef = useRef<HTMLInputElement>(null);
  const dragStartYRef = useRef<number | null>(null);
  const [topHudHeight, setTopHudHeight] = useState(76);
  const [bottomDockHeight, setBottomDockHeight] = useState(190);

  // Hydrate persisted state, OS preferences, online status & PWA SW
  useEffect(() => {
    void hydrateFromStorage();
    setOffline(!navigator.onLine);

    const onOnline = () => setOffline(false);
    const onOffline = () => setOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'color-scheme') {
        const val = e.newValue;
        applyColorSchemeToDocument(val === 'dark' || val === 'light' ? val : 'system');
      }
    };
    window.addEventListener('storage', onStorage);

    const darkMql = window.matchMedia('(prefers-color-scheme: dark)');
    setOsDark(darkMql.matches);
    const onDark = (e: MediaQueryListEvent) => setOsDark(e.matches);
    darkMql.addEventListener('change', onDark);

    const motionMql = window.matchMedia('(prefers-reduced-motion: reduce)');
    setOsReducedMotion(motionMql.matches);
    const onMotion = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    motionMql.addEventListener('change', onMotion);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', onBeforeInstall);

    if ('serviceWorker' in navigator && process.env.NODE_ENV === 'production') {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', onStorage);
      darkMql.removeEventListener('change', onDark);
      motionMql.removeEventListener('change', onMotion);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [hydrateFromStorage, setOffline]);

  // Measure real top & bottom HUD dimensions dynamically
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      if (topHudRef.current) setTopHudHeight(topHudRef.current.offsetHeight);
      if (bottomDockRef.current) setBottomDockHeight(bottomDockRef.current.offsetHeight);
    });
    if (topHudRef.current) obs.observe(topHudRef.current);
    if (bottomDockRef.current) obs.observe(bottomDockRef.current);
    return () => obs.disconnect();
  }, [screen, previewExpanded, activeExpanded]);

  // Sync text inputs when store origin/destination update
  useEffect(() => {
    if (origin && origin.type !== 'gps') setOriginQuery(origin.name);
    else if (origin?.type === 'gps') setOriginQuery('Current location');
  }, [origin]);

  useEffect(() => {
    if (destination) setDestQuery(destination.name);
  }, [destination]);

  // Update page title dynamically
  useEffect(() => {
    const titles: Record<string, string> = {
      home: 'Wayline | London Transport Navigation',
      search: 'Search London | Wayline',
      recommended: 'Recommended Route | Wayline',
      active: 'Active Navigation | Wayline',
      recovery: 'Route Changed | Wayline',
      completion: 'Arrived | Wayline',
    };
    document.title = titles[screen] || 'Wayline | London Transport Navigation';
  }, [screen]);

  const isDark = settings.theme === 'dark' || (settings.theme === 'system' && osDark);
  const reducedMotion =
    settings.reducedMotion === 'on' || (settings.reducedMotion === 'system' && osReducedMotion);
  const is3D = settings.mapMode === '3d';
  const hasLiveLondonOrigin = Boolean(liveGps && !gpsOutsideLondon && !customOriginOverride);

  // Live London Network Disruptions query (refreshes every 75s when online)
  const networkQuery = useQuery({
    queryKey: ['wayline-network-disruptions'],
    queryFn: ({ signal }) => waylineApi.getNetworkDisruptions(undefined, signal),
    enabled: !isOffline,
    refetchInterval: 75_000,
    staleTime: 40_000,
  });

  // Nearby London stops around live GPS (or central London when browsing) for map dots & departure boards
  const nearbyAnchor = liveGps && !gpsOutsideLondon ? liveGps : DEFAULT_LONDON_CENTER;
  const nearbyKeyLat = nearbyAnchor.lat.toFixed(3);
  const nearbyKeyLon = nearbyAnchor.lon.toFixed(3);
  const nearbyStopsQuery = useQuery({
    queryKey: ['wayline-nearby-stops', nearbyKeyLat, nearbyKeyLon],
    queryFn: ({ signal }) =>
      waylineApi.getNearbyStops(Number(nearbyKeyLat), Number(nearbyKeyLon), 450, signal),
    enabled: !isOffline,
    staleTime: 60_000,
  });

  // Live 15s Stop Departure Board when user taps any map stop or nearby stop
  const stopBoardQuery = useQuery({
    queryKey: ['wayline-stop-board', selectedStopId],
    queryFn: ({ signal }) => waylineApi.getStopBoard(selectedStopId!, signal),
    enabled: Boolean(selectedStopId && overlay === 'stop-board' && !isOffline),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  const openStopBoard = useCallback((stopId: string, fallbackName?: string) => {
    setSelectedStopId(stopId);
    setSelectedStopFallbackName(fallbackName || '');
    setStopBoardLineFilter('all');
    setOverlay('stop-board');
  }, []);

  // Live Arrivals query for active boarding stop (refreshes every 15s when online)
  const activeLeg = activeSession?.isActive
    ? activeSession.journey.legs[activeSession.progress.currentLegIndex]
    : null;
  const activeBoardingStopId =
    activeLeg &&
    activeLeg.mode !== 'walking' &&
    activeSession?.progress.phase !== 'in_transit'
      ? activeLeg.boardingStopId || activeLeg.boardingStop?.id
      : undefined;

  const arrivalsQuery = useQuery({
    queryKey: [
      'wayline-arrivals',
      activeBoardingStopId,
      activeLeg?.serviceId,
      activeLeg?.direction,
    ],
    queryFn: ({ signal }) =>
      waylineApi.getStopArrivals(
        activeBoardingStopId!,
        { lineId: activeLeg?.serviceId, direction: activeLeg?.direction || '' },
        signal
      ),
    enabled: Boolean(activeBoardingStopId && !isOffline),
    refetchInterval: 15_000,
    staleTime: 10_000,
  });

  // Debounced TfL place autocomplete
  const activeSearchQuery = activeField === 'origin' ? originQuery : destQuery;
  useEffect(() => {
    if (screen !== 'search') return;
    const trimmed = activeSearchQuery.trim();
    if (trimmed.length < 2 || (activeField === 'origin' && origin?.type === 'gps' && trimmed === 'Current location')) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }
    if (isOffline) {
      setSuggestions([]);
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await waylineApi.searchPlaces(trimmed, controller.signal);
        setSuggestions(res.matches);
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setIsSearching(false);
      }
    }, 180);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeSearchQuery, activeField, screen, isOffline, origin?.type]);

  // Core route planning action
  const executePlan = useCallback(
    async (
      origOverride?: Location | null,
      destOverride?: Location | null,
      profileOverride?: PreferenceProfile
    ) => {
      const store = useWaylineStore.getState();
      if (store.isOffline) {
        setPlanningState(false, 'Offline — connect to plan a new route');
        return;
      }

      const liveOrig: Location | null =
        store.liveGps && !store.gpsOutsideLondon && !store.customOriginOverride
          ? {
              id: `${store.liveGps.lat.toFixed(6)},${store.liveGps.lon.toFixed(6)}`,
              name: 'Current location',
              area: 'Live GPS',
              type: 'gps',
              coordinates: store.liveGps,
            }
          : null;

      const orig = origOverride !== undefined ? origOverride : liveOrig || store.origin;
      const dest = destOverride !== undefined ? destOverride : store.destination;

      if (!orig) {
        setEditingOrigin(true);
        setActiveField('origin');
        setPlanningState(false, 'Pick start station or enable GPS');
        return;
      }
      if (!dest) {
        setActiveField('destination');
        setPlanningState(false, 'Pick destination');
        return;
      }

      const nextPrefs = profileOverride
        ? {
            ...store.preferences,
            profile: profileOverride,
            stepFree: profileOverride === 'step-free' ? true : store.preferences.stepFree,
            allowedModes:
              profileOverride === 'bus-only'
                ? (['public-bus'] as TransportMode[])
                : ([] as TransportMode[]),
          }
        : store.preferences;

      setPlanningState(true, null);
      setSuggestions([]);
      try {
        const res = await waylineApi.planJourney({
          origin: orig,
          destination: dest,
          preferences: nextPrefs,
        });

        if (res.disambiguation) {
          setDisambiguation(res.disambiguation);
          if (res.disambiguation.originOptions.length > 0) setEditingOrigin(true);
          return;
        }

        setPreviewExpanded(false);
        setPlannedResults({
          recommended: res.recommended,
          alternatives: res.alternatives,
          suggestedWiderModes: res.suggestedWiderModes,
          errorMessage: res.message,
        });
      } catch (err) {
        setPlanningState(
          false,
          err instanceof Error ? err.message : 'Unable to plan journey right now'
        );
      }
    },
    [setDisambiguation, setPlannedResults, setPlanningState, setPreviewExpanded]
  );

  const requestBrowserGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setPlanningState(false, 'Geolocation unavailable — pick a start stop');
      setEditingOrigin(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocationPermission(true);
        onLiveGpsCoordinate({
          lat: coords.latitude,
          lon: coords.longitude,
          accuracy: coords.accuracy,
        });
        useLiveOrigin();
        setEditingOrigin(false);
        triggerRecenter();
      },
      (err) => {
        setLocationPermission(false);
        setEditingOrigin(true);
        setPlanningState(
          false,
          err.code === 1
            ? 'Location permission denied — pick a start stop'
            : 'GPS unavailable — pick a start stop'
        );
      },
      { enableHighAccuracy: true, timeout: 9_000, maximumAge: 5_000 }
    );
  }, [onLiveGpsCoordinate, setLocationPermission, setPlanningState, triggerRecenter, useLiveOrigin]);

  const openSearchSurface = useCallback(
    (saveCategory: SavedPlaceCategory | null = null) => {
      setOverlay('none');
      setPendingSaveCategory(saveCategory);
      setSuggestions([]);
      const needsOrigin = !origin && !liveGps && !saveCategory;
      setEditingOrigin(needsOrigin);
      setActiveField(needsOrigin ? 'origin' : 'destination');
      setScreen('search');
      window.setTimeout(() => destInputRef.current?.focus(), 60);
    },
    [origin, liveGps, setScreen]
  );

  const handleSelectSuggestion = (place: Location) => {
    if (pendingSaveCategory) {
      const labelMap: Record<SavedPlaceCategory, string> = {
        home: 'Home',
        university: 'Uni',
        work: 'Work',
        custom: place.name,
      };
      upsertSavedPlace({
        label: labelMap[pendingSaveCategory],
        category: pendingSaveCategory,
        location: place,
      });
      setPendingSaveCategory(null);
      setDestination(place);
      setDestQuery(place.name);
      setSuggestions([]);
      if (origin || (liveGps && !gpsOutsideLondon)) {
        void executePlan(undefined, place);
      } else {
        setEditingOrigin(true);
        setActiveField('origin');
      }
      return;
    }

    if (activeField === 'origin') {
      setOrigin(place, true);
      setOriginQuery(place.name);
      setEditingOrigin(false);
      setActiveField('destination');
      setSuggestions([]);
      if (destination) {
        void executePlan(place, destination);
      }
    } else {
      setDestination(place);
      setDestQuery(place.name);
      setSuggestions([]);
      if (origin || (liveGps && !gpsOutsideLondon)) {
        void executePlan(undefined, place);
      } else {
        setEditingOrigin(true);
        setActiveField('origin');
      }
    }
  };

  const handleTapQuickSlot = (cat: SavedPlaceCategory) => {
    const saved = savedPlaces.find((p) => p.category === cat);
    if (!saved) {
      openSearchSurface(cat);
      return;
    }
    setDestination(saved.location);
    setDestQuery(saved.location.name);
    if (saved.preferredProfile) setProfile(saved.preferredProfile);
    if (origin || (liveGps && !gpsOutsideLondon)) {
      void executePlan(undefined, saved.location, saved.preferredProfile);
    } else {
      openSearchSurface(null);
    }
  };

  const handleRepeatHistory = (entry: (typeof history)[number]) => {
    setOverlay('none');
    setDestination(entry.destination);
    setDestQuery(entry.destination.name);
    setProfile(entry.preferenceProfile);
    const liveOrig = liveGps && !gpsOutsideLondon ? undefined : entry.origin;
    if (liveOrig) setOrigin(liveOrig, true);
    void executePlan(liveOrig, entry.destination, entry.preferenceProfile);
  };

  const handleManualReplan = async () => {
    if (!activeSession) return;
    if (isOffline) {
      setManualRerouteError('Offline — reconnect to check live alternatives');
      return;
    }
    setIsManualReplanning(true);
    setManualRerouteError(null);
    try {
      const replanOrigin = resolveReplanOrigin(
        activeSession.journey,
        activeSession.progress,
        activeSession.progress.lastKnownGps || liveGps || undefined
      );
      const res = await waylineApi.replanJourney({
        currentJourneyId: activeSession.journey.id,
        destination: activeSession.journey.destination,
        preferences: activeSession.preferences,
        currentLegIndex: activeSession.progress.currentLegIndex,
        phase: activeSession.progress.phase,
        replanOrigin,
        explicitReason: 'manual_request',
        lastReroutedAt: null,
      });
      if (res.reroute) {
        applyRerouteResult(res.reroute);
        acceptRerouteAndContinue();
        if (res.reroute.recoveryFailed) {
          setManualRerouteError(res.reroute.explanation);
        }
      }
    } catch (err) {
      setManualRerouteError(
        err instanceof Error ? err.message : 'Unable to recalculate right now'
      );
    } finally {
      setIsManualReplanning(false);
    }
  };

  // Deduplicated quick recent destinations (matching Android FR-2 fix!)
  const uniqueRecentHistory = useMemo(() => {
    const seen = new Set<string>();
    return history.filter((entry) => {
      const key = entry.destination.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [history]);

  // Tube/Rail-first ordered London status board + deduplicated bus closures
  const statusItems = useMemo(() => {
    const activeLineIds = new Set(
      (activeSession?.journey || recommendedJourney)?.legs
        .map((l) => l.serviceId?.toLowerCase())
        .filter((x): x is string => Boolean(x)) ?? []
    );

    const lines = (networkQuery.data?.lines ?? []).map((line) => ({
      id: `line-${line.id}`,
      name: line.name.replace(/\s+line$/i, ''),
      mode: line.mode,
      colour: line.colour,
      severity: line.statusSeverity,
      isGood: line.statusSeverity === 10,
      statusTag: line.statusDescription || 'Good Service',
      detail: line.reason || line.disruptions[0]?.plainExplanation || '',
      affectsRoute: activeLineIds.has(line.id.toLowerCase()),
    }));

    const seenBus = new Set<string>();
    const busStops = (networkQuery.data?.disruptions ?? [])
      .filter((d) => d.mode === 'public-bus')
      .filter((d) => {
        const key = (d.stopName || d.title).toLowerCase();
        if (seenBus.has(key)) return false;
        seenBus.add(key);
        return true;
      })
      .slice(0, 18)
      .map((d) => ({
        id: `bus-${d.id}`,
        name: d.stopName || d.title,
        mode: 'public-bus' as TransportMode,
        colour: '#e1251b',
        severity: d.blocksLeg ? 2 : 6,
        isGood: false,
        statusTag: d.blocksLeg ? 'Stop closed' : 'Diverted',
        detail: d.plainExplanation || d.rawDescription,
        affectsRoute: Boolean(d.affectsActiveJourney),
      }));

    const all = [...lines, ...busStops].sort((a, b) => {
      if (a.affectsRoute !== b.affectsRoute) return a.affectsRoute ? -1 : 1;
      const aBus = a.mode === 'public-bus';
      const bBus = b.mode === 'public-bus';
      if (aBus !== bBus) return aBus ? 1 : -1;
      if (a.isGood !== b.isGood) return a.isGood ? 1 : -1;
      if (a.severity !== b.severity) return a.severity - b.severity;
      return a.name.localeCompare(b.name);
    });

    return all;
  }, [networkQuery.data, activeSession?.journey, recommendedJourney]);

  const disruptedRailCount = useMemo(
    () => statusItems.filter((i) => i.mode !== 'public-bus' && !i.isGood).length,
    [statusItems]
  );

  const filteredStatusItems = useMemo(() => {
    switch (statusTab) {
      case 'disrupted':
        return statusItems.filter((i) => !i.isGood);
      case 'tube':
        return statusItems.filter((i) => i.mode === 'tube');
      case 'rail':
        return statusItems.filter((i) =>
          ['elizabeth-line', 'overground', 'dlr', 'tram', 'train'].includes(i.mode)
        );
      case 'bus':
        return statusItems.filter((i) => i.mode === 'public-bus');
      default:
        return statusItems;
    }
  }, [statusItems, statusTab]);

  const displayedJourney =
    activeSession?.isActive
      ? activeSession.journey
      : screen === 'recommended' || screen === 'completion'
        ? recommendedJourney
        : null;

  const isCardExpandedTall =
    (screen === 'recommended' && previewExpanded) ||
    ((screen === 'active' || screen === 'recovery') && activeExpanded);

  // Remaining minutes for active navigation adjusted by live GPS intra-leg progress
  const activeRemainingMinutes = useMemo(() => {
    if (!activeSession) return 0;
    const legs = activeSession.journey.legs;
    const idx = activeSession.progress.currentLegIndex;
    const cur = legs[idx];
    if (!cur) return 0;
    const frac = Math.min(0.92, Math.max(0, activeSession.progress.legProgressFraction ?? 0));
    const curRem = Math.max(1, Math.round(cur.estimatedDurationMinutes * (1 - frac)));
    const after = legs
      .slice(idx + 1)
      .reduce((sum, l) => sum + l.estimatedDurationMinutes, 0);
    return curRem + after;
  }, [activeSession]);

  const handleDragStart = (e: React.PointerEvent) => {
    dragStartYRef.current = e.clientY;
  };
  const handleDragEnd = (
    e: React.PointerEvent,
    setter: (expanded: boolean) => void
  ) => {
    if (dragStartYRef.current === null) return;
    const delta = e.clientY - dragStartYRef.current;
    dragStartYRef.current = null;
    if (delta < -26) setter(true);
    else if (delta > 26) setter(false);
  };

  const liveArrivals = arrivalsQuery.data?.arrivals ?? [];

  return (
    <div className="relative h-[100dvh] w-full overflow-hidden bg-[var(--wl-bg)] text-[var(--wl-text)] select-none">
      <a href="#main-dock" className="visually-hidden wl-skip-link">
        Skip to navigation controls
      </a>

      <ActiveJourneyMonitor />

      {/* 1. 100% FULL-BLEED 3D/2D LONDON CANVAS */}
      <div className="absolute inset-0 z-0">
        <LondonMapCanvas
          journey={displayedJourney}
          activeSession={activeSession}
          mutedPreviousJourney={mutedPreviousJourney}
          nearbyStops={nearbyStopsQuery.data?.stops ?? []}
          liveGps={liveGps}
          liveHeadingDeg={liveHeadingDeg}
          followUser={followUser}
          is3D={is3D}
          isDark={isDark}
          reducedMotion={reducedMotion}
          recenterTick={recenterTick}
          replayTick={replayTick}
          zoomStepTick={zoomStepTick}
          zoomStepDelta={zoomStepDelta}
          topPaddingPx={topHudHeight + 18}
          bottomPaddingPx={bottomDockHeight + 22}
          onUserDrag={() => setFollowUser(false)}
          onSelectStop={openStopBoard}
        />
      </div>

      {/* 2. TOP SOLID HEADER BAR + GLOBAL ERROR BANNER (Hidden during Search) */}
      {screen !== 'search' && (
        <div
          ref={topHudRef}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[540px] flex-col gap-2 px-3.5 pt-3.5"
        >
          <div className="flex items-center justify-between gap-2.5">
            {activeSession?.isActive ? (
              <div className="pointer-events-auto flex min-w-0 items-center gap-2 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3 py-2 shadow-lg">
                {activeLeg && activeLeg.mode !== 'walking' ? (
                  <>
                    <LineColorPill
                      label={activeLeg.serviceName}
                      mode={activeLeg.mode}
                      colour={activeLeg.lineColour}
                    />
                    <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
                      {activeLeg.towards || activeLeg.endLocation.name}
                    </span>
                  </>
                ) : (
                  <>
                    <Footprints className="h-4 w-4 shrink-0 text-[#0ea5e9]" aria-hidden="true" />
                    <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
                      {activeLeg?.endLocation.name || activeSession.journey.destination.name}
                    </span>
                  </>
                )}

                {isOffline ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--wl-warn-surface)] px-2 py-0.5 text-[11px] font-bold text-[#d97706]">
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    Offline
                  </span>
                ) : (
                  liveArrivals.length > 0 && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--wl-clear-surface)] px-2 py-0.5 text-[11px] font-bold text-[#16a34a]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" />
                      {liveArrivals
                        .slice(0, 2)
                        .map((a) => formatArrivalCountdown(a.timeToStationSeconds))
                        .join(' · ')}
                    </span>
                  )
                )}
              </div>
            ) : screen === 'recommended' && recommendedJourney ? (
              <button
                type="button"
                onClick={() => openSearchSurface(null)}
                className="pointer-events-auto flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3.5 py-2 text-left shadow-lg transition-colors hover:bg-[var(--wl-surface-subtle)]"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      recommendedJourney.origin.type === 'gps' ? '#0ea5e9' : 'var(--wl-muted)',
                  }}
                />
                <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
                  {recommendedJourney.origin.name.split(',')[0]} →{' '}
                  {recommendedJourney.destination.name.split(',')[0]}
                </span>
              </button>
            ) : (
              <div className="pointer-events-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setOverlay('status')}
                  aria-label="London line status and disruptions"
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3.5 py-2 text-xs font-bold text-[var(--wl-text)] shadow-lg transition-colors hover:bg-[var(--wl-surface-subtle)]"
                >
                  {disruptedRailCount === 0 ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#16a34a]" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-[#d97706]" aria-hidden="true" />
                  )}
                  <span>{disruptedRailCount === 0 ? 'TfL' : disruptedRailCount}</span>
                </button>

                {isOffline ? (
                  <span
                    role="status"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#d97706] bg-[var(--wl-warn-surface)] px-3 py-2 text-xs font-bold text-[#d97706] shadow-lg"
                  >
                    <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                    Offline
                  </span>
                ) : (
                  liveGps &&
                  !gpsOutsideLondon && (
                    <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3 py-2 text-xs font-bold text-[var(--wl-text)] shadow-lg">
                      <span className="h-2 w-2 rounded-full bg-[#0ea5e9]" />
                      Live
                    </span>
                  )
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setOverlay('settings')}
              aria-label="Saved places and settings"
              className="pointer-events-auto inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] text-[var(--wl-text)] shadow-lg transition-colors hover:bg-[var(--wl-surface-subtle)]"
            >
              <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {planError && (
            <div
              role="alert"
              className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-[#dc2626] bg-[var(--wl-closed-surface)] px-3 py-2.5 shadow-lg"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-[#dc2626]" aria-hidden="true" />
              <span className="flex-1 text-xs font-semibold text-[var(--wl-text)]">
                {planError}
              </span>
              {origin && destination && (
                <button
                  type="button"
                  onClick={() => void executePlan()}
                  className="rounded-lg bg-[#dc2626] px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  Retry
                </button>
              )}
              <button
                type="button"
                onClick={() => setPlanningState(false, null)}
                aria-label="Dismiss error"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[var(--wl-text)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* 3. RIGHT-EDGE VERTICAL MAP CONTROL RAIL (3D/2D, +, -, Follow GPS) */}
      {screen !== 'search' && !isCardExpandedTall && (
        <div
          className="pointer-events-none fixed right-3.5 z-20 flex flex-col items-center gap-2 transition-all duration-200"
          style={{ bottom: `${bottomDockHeight + 16}px` }}
        >
          <button
            type="button"
            onClick={() => updateSettings({ mapMode: is3D ? '2d' : '3d' })}
            aria-label={is3D ? 'Switch to 2D map' : 'Switch to 3D map'}
            className="pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] text-xs font-extrabold text-[var(--wl-text)] shadow-lg transition-colors hover:bg-[var(--wl-surface-subtle)]"
          >
            {is3D ? '3D' : '2D'}
          </button>

          <div className="pointer-events-auto flex flex-col items-center overflow-hidden rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] shadow-lg">
            <button
              type="button"
              onClick={() => stepZoom(1.1)}
              aria-label="Zoom in"
              className="inline-flex h-11 w-11 items-center justify-center text-[var(--wl-text)] hover:bg-[var(--wl-surface-subtle)]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="h-px w-6 bg-[var(--wl-border)]" />
            <button
              type="button"
              onClick={() => stepZoom(-1.1)}
              aria-label="Zoom out"
              className="inline-flex h-11 w-11 items-center justify-center text-[var(--wl-text)] hover:bg-[var(--wl-surface-subtle)]"
            >
              <Minus className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              if (!hasLocationPermission || !liveGps) requestBrowserGps();
              else triggerRecenter();
            }}
            aria-label="Follow my location"
            className="pointer-events-auto inline-flex h-11 w-11 items-center justify-center rounded-full border shadow-lg transition-colors"
            style={{
              backgroundColor:
                followUser && liveGps && !gpsOutsideLondon
                  ? 'var(--wl-gps-surface)'
                  : 'var(--wl-surface)',
              borderColor:
                followUser && liveGps && !gpsOutsideLondon ? '#0ea5e9' : 'var(--wl-border)',
              color:
                followUser && liveGps && !gpsOutsideLondon ? '#0ea5e9' : 'var(--wl-text)',
            }}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* 4. SOLID OPAQUE FLOATING DOCK / SEARCH PANEL */}
      <main
        id="main-dock"
        tabIndex={-1}
        className={`pointer-events-none absolute inset-x-0 z-30 mx-auto max-w-[500px] px-3 focus:outline-none ${
          screen === 'search' ? 'top-3' : 'bottom-3'
        }`}
      >
        <div ref={bottomDockRef} className="pointer-events-auto select-text">
          {/* STATE 1: IDLE DOCK */}
          {screen === 'home' && (
            <section
              aria-label="Plan a journey"
              className="flex flex-col gap-2.5 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-3.5 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => openSearchSurface(null)}
                className="flex h-[52px] w-full items-center justify-between gap-2 rounded-2xl bg-[var(--wl-surface-subtle)] px-4 text-left transition-colors hover:bg-[var(--wl-surface-elevated)]"
              >
                <span className="flex items-center gap-2.5">
                  <Search className="h-5 w-5 text-[var(--wl-muted)]" aria-hidden="true" />
                  <span className="font-display text-base font-bold text-[var(--wl-text)]">
                    Where to?
                  </span>
                </span>
                {isPlanning ? (
                  <Loader2 className="wl-spin h-4 w-4 text-[var(--wl-text)]" aria-hidden="true" />
                ) : (
                  hasLiveLondonOrigin && (
                    <span className="inline-flex items-center gap-1.5 rounded-[10px] bg-[var(--wl-gps-surface)] px-2.5 py-1 text-[11px] font-bold text-[#0ea5e9]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#0ea5e9]" />
                      From here
                    </span>
                  )
                )}
              </button>

              <div className="wl-no-scrollbar flex items-center gap-2 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setOverlay('nearby')}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--wl-gps-surface)] px-3 text-xs font-bold text-[#0ea5e9] hover:opacity-90"
                >
                  <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                  Nearby
                </button>
                <button
                  type="button"
                  onClick={() => handleTapQuickSlot('home')}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--wl-surface-subtle)] px-3 text-xs font-semibold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                >
                  <Home className="h-3.5 w-3.5" aria-hidden="true" />
                  Home
                </button>
                <button
                  type="button"
                  onClick={() => handleTapQuickSlot('university')}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--wl-surface-subtle)] px-3 text-xs font-semibold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                >
                  <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
                  Uni
                </button>
                <button
                  type="button"
                  onClick={() => handleTapQuickSlot('work')}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--wl-surface-subtle)] px-3 text-xs font-semibold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                >
                  <Briefcase className="h-3.5 w-3.5" aria-hidden="true" />
                  Work
                </button>

                {uniqueRecentHistory.slice(0, 3).map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => handleRepeatHistory(entry)}
                    className="inline-flex h-10 shrink-0 items-center rounded-xl bg-[var(--wl-surface-subtle)] px-3 text-xs font-medium text-[var(--wl-muted)] hover:bg-[var(--wl-surface-elevated)] hover:text-[var(--wl-text)]"
                  >
                    <span className="max-w-[140px] truncate">{entry.destination.name}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* STATE 2: DESTINATION-FIRST SOLID SEARCH PANEL */}
          {screen === 'search' && (
            <section
              aria-label="Destination search"
              className="flex flex-col gap-2.5 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-3.5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPendingSaveCategory(null);
                      setScreen(recommendedJourney ? 'recommended' : 'home');
                    }}
                    aria-label="Back"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>

                  {pendingSaveCategory ? (
                    <span className="font-display text-base font-bold text-[var(--wl-text)]">
                      Set{' '}
                      {pendingSaveCategory === 'university'
                        ? 'Uni'
                        : pendingSaveCategory === 'home'
                          ? 'Home'
                          : pendingSaveCategory === 'work'
                            ? 'Work'
                            : 'Saved place'}
                    </span>
                  ) : (
                    !editingOrigin &&
                    origin && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingOrigin(true);
                          setActiveField('origin');
                          if (origin.type === 'gps') setOriginQuery('');
                        }}
                        className="inline-flex min-h-9 min-w-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors"
                        style={{
                          backgroundColor:
                            origin.type === 'gps'
                              ? 'var(--wl-gps-surface)'
                              : 'var(--wl-surface-subtle)',
                          color: origin.type === 'gps' ? '#0ea5e9' : 'var(--wl-text)',
                        }}
                      >
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{
                            backgroundColor:
                              origin.type === 'gps' ? '#0ea5e9' : 'var(--wl-muted)',
                          }}
                        />
                        <span className="truncate">
                          {origin.type === 'gps'
                            ? 'From current location'
                            : `From ${origin.name}`}
                        </span>
                        <Pencil
                          className="h-3 w-3 shrink-0 text-[var(--wl-muted)]"
                          aria-hidden="true"
                        />
                      </button>
                    )
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {(isSearching || isPlanning) && (
                    <Loader2 className="wl-spin h-4 w-4 text-[var(--wl-text)]" aria-hidden="true" />
                  )}
                  {(editingOrigin || customOriginOverride) && !pendingSaveCategory && (
                    <button
                      type="button"
                      onClick={requestBrowserGps}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--wl-gps-surface)] px-3 text-xs font-bold text-[#0ea5e9]"
                    >
                      <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
                      Live GPS
                    </button>
                  )}
                </div>
              </div>

              {pendingSaveCategory || (!editingOrigin && origin) ? (
                <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3.5 py-2.5">
                  <Search className="h-4 w-4 shrink-0 text-[var(--wl-muted)]" aria-hidden="true" />
                  <input
                    ref={destInputRef}
                    type="text"
                    value={destQuery}
                    onFocus={() => setActiveField('destination')}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDestQuery(val);
                      setActiveField('destination');
                      setDestination(
                        val.trim()
                          ? { id: val.trim(), name: val.trim(), type: 'address' }
                          : null
                      );
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void executePlan();
                    }}
                    placeholder={
                      pendingSaveCategory
                        ? 'Station, venue, or postcode'
                        : 'Where to? (station, venue, postcode)'
                    }
                    className="w-full bg-transparent text-sm font-medium text-[var(--wl-text)] placeholder:text-[var(--wl-muted)] focus:outline-none"
                  />
                  {destQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setDestQuery('');
                        setDestination(null);
                        setSuggestions([]);
                      }}
                      aria-label="Clear destination"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[var(--wl-text)]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-3 py-2.5">
                  <div className="flex flex-col items-center gap-1" aria-hidden="true">
                    <span className="h-2 w-2 rounded-full border-2 border-[#0ea5e9]" />
                    <span className="h-5 w-0.5 bg-[var(--wl-border)]" />
                    <span className="h-2 w-2 bg-[var(--wl-text)]" />
                  </div>
                  <div className="flex flex-1 flex-col gap-2">
                    <input
                      type="text"
                      value={originQuery}
                      onFocus={() => setActiveField('origin')}
                      onChange={(e) => {
                        const val = e.target.value;
                        setOriginQuery(val);
                        setActiveField('origin');
                        setOrigin(
                          val.trim()
                            ? { id: val.trim(), name: val.trim(), type: 'address' }
                            : null,
                          true
                        );
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void executePlan();
                      }}
                      placeholder="Start station or postcode"
                      className="w-full bg-transparent text-sm font-medium text-[var(--wl-text)] placeholder:text-[var(--wl-muted)] focus:outline-none"
                    />
                    <div className="h-px w-full bg-[var(--wl-border)]" />
                    <input
                      ref={destInputRef}
                      type="text"
                      value={destQuery}
                      onFocus={() => setActiveField('destination')}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDestQuery(val);
                        setActiveField('destination');
                        setDestination(
                          val.trim()
                            ? { id: val.trim(), name: val.trim(), type: 'address' }
                            : null
                        );
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void executePlan();
                      }}
                      placeholder="Where to?"
                      className="w-full bg-transparent text-sm font-medium text-[var(--wl-text)] placeholder:text-[var(--wl-muted)] focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      swapEndpoints();
                      const tmp = originQuery;
                      setOriginQuery(destQuery);
                      setDestQuery(tmp);
                    }}
                    aria-label="Swap stops"
                    className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[var(--wl-muted)] hover:bg-[var(--wl-surface-elevated)] hover:text-[var(--wl-text)]"
                  >
                    <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

              {!pendingSaveCategory && (
                <div className="flex flex-col gap-2">
                  <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                    <button
                      type="button"
                      onClick={() => {
                        if (!showSchedulePicker && preferences.departureMode === 'now') {
                          const def = getLondonDateTimeStrings(15);
                          updatePreferences({ date: preferences.date || def.date, time: preferences.time || def.time });
                        }
                        setShowSchedulePicker((v) => !v);
                      }}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border px-3 text-xs font-bold transition-colors"
                      style={{
                        backgroundColor:
                          preferences.departureMode !== 'now'
                            ? 'var(--wl-gps-surface)'
                            : 'var(--wl-surface-subtle)',
                        borderColor:
                          preferences.departureMode !== 'now' || showSchedulePicker
                            ? '#0ea5e9'
                            : 'transparent',
                        color:
                          preferences.departureMode !== 'now' ? '#0ea5e9' : 'var(--wl-text)',
                      }}
                    >
                      <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{formatScheduleChipLabel(preferences)}</span>
                    </button>

                    {PROFILE_FILTERS.map((f) => {
                      const selected = preferences.profile === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setProfile(f.id);
                            if ((origin || liveGps) && destination && suggestions.length === 0) {
                              void executePlan(undefined, undefined, f.id);
                            }
                          }}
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

                  {/* Compact Depart at / Arrive by Schedule Picker (native OS date/time inputs) */}
                  {showSchedulePicker && (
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
                                  updatePreferences({ departureMode: 'now' });
                                  setShowSchedulePicker(false);
                                } else {
                                  const def = getLondonDateTimeStrings(15);
                                  updatePreferences({
                                    departureMode: mode,
                                    date: preferences.date || def.date,
                                    time: preferences.time || def.time,
                                  });
                                }
                              }}
                              className="h-8 rounded-xl text-[11px] font-bold transition-colors"
                              style={{
                                backgroundColor: active
                                  ? 'var(--wl-action-bg)'
                                  : 'var(--wl-surface)',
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
                                  updatePreferences({ date: next.date, time: next.time });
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
                                onChange={(e) => updatePreferences({ date: e.target.value })}
                                className="h-9 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 text-xs font-semibold text-[var(--wl-text)]"
                              />
                            </label>
                            <label className="flex flex-col gap-0.5 text-[10px] font-semibold text-[var(--wl-muted)]">
                              <span>Time</span>
                              <input
                                type="time"
                                value={preferences.time || getLondonDateTimeStrings(15).time}
                                onChange={(e) => updatePreferences({ time: e.target.value })}
                                className="h-9 rounded-xl border border-[var(--wl-border)] bg-[var(--wl-surface)] px-2.5 text-xs font-semibold text-[var(--wl-text)]"
                              />
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}

              {planError && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-xl bg-[var(--wl-closed-surface)] px-3 py-2 text-xs font-semibold text-[#dc2626]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{planError}</span>
                </div>
              )}

              {/* Disambiguation or Live TfL Suggestions */}
              {(() => {
                const disambigList =
                  disambiguation?.originOptions.length
                    ? disambiguation.originOptions
                    : disambiguation?.destinationOptions.length
                      ? disambiguation.destinationOptions
                      : [];
                const list = disambigList.length ? disambigList : suggestions;

                if (list.length > 0) {
                  return (
                    <ul className="flex max-h-[42dvh] flex-col divide-y divide-[var(--wl-border)]/40 overflow-y-auto">
                      {list.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            onClick={() => {
                              if (disambiguation?.originOptions.length) setActiveField('origin');
                              else if (disambiguation?.destinationOptions.length)
                                setActiveField('destination');
                              handleSelectSuggestion(item);
                            }}
                            className="flex min-h-12 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--wl-surface-subtle)]"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {item.stopLetter && <LondonStopDisc letter={item.stopLetter} />}
                              <span className="truncate text-sm font-medium text-[var(--wl-text)]">
                                {item.name}
                              </span>
                            </span>
                            <span className="flex shrink-0 items-center gap-2">
                              {item.modes && <ModeColorDots modes={item.modes} />}
                              {(item.zone || item.area) && (
                                <span className="text-[11px] font-semibold text-[var(--wl-muted)]">
                                  {item.zone ? `Z${item.zone}` : item.area}
                                </span>
                              )}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  );
                }

                if (!pendingSaveCategory && (origin || liveGps) && destination) {
                  return (
                    <button
                      type="button"
                      disabled={isPlanning}
                      onClick={() => void executePlan()}
                      className="flex h-12 w-full items-center justify-center rounded-2xl font-display text-sm font-bold shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--wl-action-bg)',
                        color: 'var(--wl-action-text)',
                      }}
                    >
                      {isPlanning ? 'Finding route…' : 'Find route'}
                    </button>
                  );
                }
                return null;
              })()}
            </section>
          )}

          {/* STATE 3: FULLY EXPANDABLE ROUTE PREVIEW DOCK */}
          {screen === 'recommended' && recommendedJourney && (
            <section
              aria-label="Recommended route"
              className="flex flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] px-4 pb-4 pt-2 shadow-2xl"
            >
              {/* Drag / tap handle */}
              <button
                type="button"
                onClick={() => setPreviewExpanded(!previewExpanded)}
                onPointerDown={handleDragStart}
                onPointerUp={(e) => handleDragEnd(e, setPreviewExpanded)}
                aria-label={previewExpanded ? 'Collapse stops' : 'Expand full stops'}
                className="flex h-6 w-full items-center justify-center"
              >
                <span className="h-1 w-10 rounded-full bg-[var(--wl-border)]" />
              </button>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => openSearchSurface(null)}
                    aria-label="Edit route"
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                  >
                    <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  </button>
                  <div className="flex items-baseline gap-1">
                    <span className="font-display text-3xl font-extrabold leading-none text-[var(--wl-text)]">
                      {recommendedJourney.estimatedDurationMinutes}
                    </span>
                    <span className="text-sm font-semibold text-[var(--wl-muted)]">min</span>
                  </div>
                  <span className="pb-0.5 text-sm font-medium text-[var(--wl-muted)]">
                    · {formatLondonTime(recommendedJourney.estimatedArrivalTime)}
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  {preferences.departureMode !== 'now' && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowSchedulePicker(true);
                        openSearchSurface(null);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--wl-gps-surface)] px-2 py-1 text-[11px] font-bold text-[#0ea5e9]"
                    >
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      {formatScheduleChipLabel(preferences)}
                    </button>
                  )}
                  <FareBadge fare={recommendedJourney.fare} compact />
                  <span className="rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2.5 py-1 text-[11px] font-bold text-[var(--wl-text)]">
                    {recommendedJourney.primaryReason.length > 20
                      ? recommendedJourney.changesCount === 0
                        ? 'Direct'
                        : 'Fastest'
                      : recommendedJourney.primaryReason}
                  </span>
                  <button
                    type="button"
                    onClick={triggerReplay}
                    aria-label="Replay route preview"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--wl-surface-subtle)] text-[var(--wl-muted)] hover:text-[var(--wl-text)]"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>

              <ProportionalJourneyBar journey={recommendedJourney} />

              {/* Visual Stop-Closure Detour Diagram */}
              {(() => {
                const closedLeg = recommendedJourney.legs.find(
                  (l) => l.boardingStopStatus?.replacementStop
                );
                const rep = closedLeg?.boardingStopStatus?.replacementStop;
                if (closedLeg && rep) {
                  return (
                    <ClosureDetourStrip
                      closedStopLetter={closedLeg.boardingStop?.stopLetter}
                      closedName={closedLeg.startLocation.name}
                      replacement={rep}
                    />
                  );
                }
                const firstAlert = recommendedJourney.disruptions[0];
                if (firstAlert) {
                  return (
                    <div className="flex items-center gap-2 rounded-xl border border-[#d97706] bg-[var(--wl-warn-surface)] px-3 py-2 text-xs">
                      <AlertTriangle
                        className="h-4 w-4 shrink-0 text-[#d97706]"
                        aria-hidden="true"
                      />
                      <span className="shrink-0 font-bold text-[#d97706]">
                        {firstAlert.lineName || firstAlert.title}
                      </span>
                      <span className="truncate text-[var(--wl-text)]">
                        {firstAlert.plainExplanation}
                      </span>
                    </div>
                  );
                }
                return null;
              })()}

              {recommendedJourney.hasUncertainStops && (
                <div className="flex items-center gap-2 rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-1.5 text-[11px] text-[var(--wl-muted)]">
                  <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Live stop status unverified · check stop signage</span>
                </div>
              )}

              {/* Full Expandable Vertical Tube Spine (up to 54dvh!) */}
              {previewExpanded && (
                <div className="max-h-[52dvh] overflow-y-auto py-1">
                  <VerticalTubeSpine legs={recommendedJourney.legs} />
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewExpanded(!previewExpanded)}
                  className="inline-flex h-12 items-center gap-1 rounded-2xl bg-[var(--wl-surface-subtle)] px-3.5 text-xs font-semibold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                >
                  {previewExpanded ? (
                    <ChevronUp className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{previewExpanded ? 'Hide' : 'Stops'}</span>
                </button>

                {alternativeJourneys.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setOverlay('alternatives')}
                    className="inline-flex h-12 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] px-4 text-xs font-bold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                  >
                    +{alternativeJourneys.length}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => startActiveJourney(Boolean(liveGps && !gpsOutsideLondon))}
                  className="inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-display text-sm font-bold shadow-sm transition-opacity hover:opacity-95"
                  style={{
                    backgroundColor: 'var(--wl-action-bg)',
                    color: 'var(--wl-action-text)',
                  }}
                >
                  <Navigation className="h-4 w-4" aria-hidden="true" />
                  <span>Go</span>
                </button>
              </div>
            </section>
          )}

          {/* STATE 4: FULLY EXPANDABLE ACTIVE TURN-BY-TURN HUD */}
          {(screen === 'active' || screen === 'recovery') && activeSession && activeLeg && (
            <section
              aria-label="Active turn-by-turn navigation"
              className="flex flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] px-4 pb-4 pt-2 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => setActiveExpanded(!activeExpanded)}
                onPointerDown={handleDragStart}
                onPointerUp={(e) => handleDragEnd(e, setActiveExpanded)}
                aria-label={activeExpanded ? 'Collapse full journey' : 'Expand full journey'}
                className="flex h-6 w-full items-center justify-center"
              >
                <span className="h-1 w-10 rounded-full bg-[var(--wl-border)]" />
              </button>

              {/* Actionable 1-Tap Disruption Swap Diff / Failure Recovery Panel */}
              {(activeSession.activeRerouteAlert || manualRerouteError) && (() => {
                const alert = activeSession.activeRerouteAlert;
                const isFailure = Boolean(manualRerouteError || alert?.recoveryFailed);
                const replacement = alert?.replacementJourney;
                const deltaMins = alert?.durationDeltaMinutes;
                const deltaStr =
                  typeof deltaMins === 'number'
                    ? deltaMins === 0
                      ? 'Same ETA'
                      : `${deltaMins > 0 ? '+' : ''}${deltaMins}m`
                    : null;
                const wasBlocking = Boolean(alert?.previousJourney?.isBlocked);

                return (
                  <div
                    className="flex flex-col gap-2 rounded-2xl border px-3 py-2.5"
                    style={{
                      backgroundColor: isFailure
                        ? 'var(--wl-warn-surface)'
                        : 'var(--wl-clear-surface)',
                      borderColor: isFailure ? '#d97706' : '#16a34a',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="flex min-w-0 items-center gap-1.5 text-xs font-bold"
                        style={{ color: isFailure ? '#d97706' : '#16a34a' }}
                      >
                        {isFailure ? (
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        <span className="truncate">
                          {manualRerouteError ? 'Route check unavailable' : alert?.headline}
                        </span>
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {deltaStr && (
                          <span className="rounded-md bg-[var(--wl-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--wl-text)]">
                            {deltaStr}
                          </span>
                        )}
                        {replacement?.fare && <FareBadge fare={replacement.fare} compact />}
                        <button
                          type="button"
                          onClick={() => {
                            setManualRerouteError(null);
                            acceptRerouteAndContinue();
                          }}
                          aria-label="Dismiss route notice"
                          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[var(--wl-text)]"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs text-[var(--wl-text)]">
                      {manualRerouteError || alert?.explanation}
                    </p>

                    {!isFailure && replacement && (
                      <div className="rounded-xl bg-[var(--wl-surface)] p-2">
                        <ProportionalJourneyBar journey={replacement} />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {isFailure ? (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleManualReplan()}
                            className="rounded-xl bg-[var(--wl-surface)] px-3 py-1.5 text-[11px] font-bold text-[var(--wl-text)]"
                          >
                            Retry
                          </button>
                          {alternativeJourneys.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setOverlay('alternatives')}
                              className="rounded-xl bg-[var(--wl-surface)] px-3 py-1.5 text-[11px] font-bold text-[var(--wl-text)]"
                            >
                              Alternatives
                            </button>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setManualRerouteError(null);
                              acceptRerouteAndContinue();
                            }}
                            className="rounded-xl bg-[#16a34a] px-3 py-1.5 text-[11px] font-bold text-white"
                          >
                            Use new route
                          </button>
                          {mutedPreviousJourney && !wasBlocking && (
                            <button
                              type="button"
                              onClick={() => {
                                setManualRerouteError(null);
                                revertRerouteToPrevious();
                              }}
                              className="rounded-xl bg-[var(--wl-surface)] px-3 py-1.5 text-[11px] font-bold text-[var(--wl-text)]"
                            >
                              Keep previous
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })()}

              {/* Primary Next Action Row */}
              {(() => {
                const phase = activeSession.progress.phase;
                const isLast =
                  activeSession.progress.currentLegIndex >=
                  activeSession.journey.legs.length - 1;
                const stopLetter =
                  phase === 'wait_to_board'
                    ? activeLeg.boardingStop?.stopLetter
                    : activeLeg.alightingStop?.stopLetter;
                const primaryTitle =
                  phase === 'wait_to_board'
                    ? activeLeg.startLocation.name
                    : activeLeg.endLocation.name;
                const liveMetres =
                  activeSession.progress.liveRemainingMetres ?? activeLeg.distanceMetres;
                const liveStops =
                  activeSession.progress.liveRemainingStops ??
                  activeLeg.intermediateStops.length + 1;
                const metricSub =
                  phase === 'walking_leg' || phase === 'walk_to_stop'
                    ? liveMetres
                      ? `${formatDistanceMetres(liveMetres)} remaining${liveGps ? ' · Live GPS' : ''}`
                      : `${activeLeg.estimatedDurationMinutes}′ walk`
                    : phase === 'wait_to_board'
                      ? `${liveMetres && liveMetres > 35 ? `${formatDistanceMetres(liveMetres)} · ` : ''}${
                          activeLeg.towards
                            ? `→ ${activeLeg.towards}`
                            : `Board ${activeLeg.serviceName}`
                        }`
                      : `${liveStops} ${liveStops === 1 ? 'stop' : 'stops'} left${
                          liveMetres && liveMetres > 60
                            ? ` · ${formatDistanceMetres(liveMetres)}`
                            : ''
                        }`;

                const actionLabel =
                  phase === 'walking_leg' || phase === 'walk_to_stop'
                    ? isLast
                      ? 'Arrived'
                      : 'At stop'
                    : phase === 'wait_to_board'
                      ? 'On board'
                      : isLast
                        ? 'Arrived'
                        : 'Got off';

                const nextConfirmAction =
                  phase === 'walking_leg' || phase === 'walk_to_stop'
                    ? isLast
                      ? 'arrived_destination'
                      : 'arrived_at_stop'
                    : phase === 'wait_to_board'
                      ? 'boarded_service'
                      : isLast
                        ? 'arrived_destination'
                        : 'alighted_service';

                return (
                  <>
                    <div
                      onClick={() => setActiveExpanded(!activeExpanded)}
                      className="flex cursor-pointer items-center justify-between gap-2.5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        {stopLetter ? (
                          <LondonStopDisc letter={stopLetter} size="md" />
                        ) : (
                          <LineColorPill
                            label={activeLeg.serviceName}
                            mode={activeLeg.mode}
                            colour={activeLeg.lineColour}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <h1 className="truncate font-display text-lg font-bold text-[var(--wl-text)]">
                            {primaryTitle}
                          </h1>
                          <p
                            className="truncate text-xs font-semibold"
                            style={{ color: liveGps ? '#0ea5e9' : 'var(--wl-muted)' }}
                          >
                            {metricSub}
                          </p>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <div className="font-display text-lg font-extrabold text-[var(--wl-text)]">
                          {activeRemainingMinutes}′
                        </div>
                        <div className="text-[11px] font-medium text-[var(--wl-muted)]">
                          {formatLondonTime(activeSession.journey.estimatedArrivalTime)}
                        </div>
                      </div>
                    </div>

                    {/* Live Walking Turn-by-Turn Street Instruction */}
                    {activeLeg.mode === 'walking' &&
                      activeLeg.walkSteps &&
                      activeLeg.walkSteps.length > 0 && (() => {
                        const stepIdx = Math.min(
                          activeLeg.walkSteps.length - 1,
                          activeSession.progress.activeWalkStepIndex ?? 0
                        );
                        return (
                          <ActiveWalkTurnStrip
                            step={activeLeg.walkSteps[stepIdx]}
                            nextStep={activeLeg.walkSteps[stepIdx + 1]}
                          />
                        );
                      })()}

                    {/* Urban-canyon weak GPS notice when accuracy > 45m */}
                    {activeSession.progress.gpsLowAccuracy &&
                      activeSession.progress.lastKnownGps && (
                        <div className="flex items-center gap-1.5 rounded-xl bg-[var(--wl-warn-surface)] px-3 py-1.5 text-[11px] font-semibold text-[#d97706]">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            Weak GPS (±{Math.round(activeSession.progress.lastKnownGps.accuracy)}m) · confirm steps manually if underground
                          </span>
                        </div>
                      )}

                    <ProportionalJourneyBar
                      journey={activeSession.journey}
                      activeLegIndex={activeSession.progress.currentLegIndex}
                      activeLegProgress={activeSession.progress.legProgressFraction ?? 0}
                    />

                    {/* Expandable Full Active Journey & Live Arrivals Drawer (up to 52dvh!) */}
                    {activeExpanded && (
                      <div className="flex max-h-[52dvh] flex-col gap-3 overflow-y-auto py-1">
                        {activeLeg.mode !== 'walking' && phase !== 'in_transit' && (
                          <div className="flex flex-col gap-2 rounded-2xl bg-[var(--wl-surface-subtle)] p-3">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-[var(--wl-text)]">
                                Live arrivals
                              </span>
                              <span
                                className="text-[11px] font-medium"
                                style={{ color: isOffline ? '#d97706' : 'var(--wl-muted)' }}
                              >
                                {isOffline
                                  ? 'Offline · outdated'
                                  : arrivalsQuery.data?.checkedAt
                                    ? `Updated ${formatClockNow(arrivalsQuery.data.checkedAt)}`
                                    : 'Checking TfL…'}
                              </span>
                            </div>
                            {liveArrivals.length === 0 ? (
                              <p className="text-xs text-[var(--wl-muted)]">
                                {isOffline
                                  ? 'Reconnect for live countdowns'
                                  : 'No live countdown available right now'}
                              </p>
                            ) : (
                              <div className="flex flex-col gap-2">
                                {liveArrivals.slice(0, 4).map((arr) => (
                                  <div
                                    key={arr.id}
                                    className="flex items-center justify-between gap-2"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <LineColorPill
                                        label={arr.lineName}
                                        mode={arr.mode}
                                      />
                                      <span className="truncate text-xs font-medium text-[var(--wl-text)]">
                                        {arr.destinationName}
                                      </span>
                                    </div>
                                    <span className="shrink-0 text-xs font-bold text-[#16a34a]">
                                      {formatArrivalCountdown(arr.timeToStationSeconds)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <VerticalTubeSpine
                          legs={activeSession.journey.legs}
                          activeLegIndex={activeSession.progress.currentLegIndex}
                          activeWalkStepIndex={activeSession.progress.activeWalkStepIndex ?? null}
                        />
                      </div>
                    )}

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowEndConfirm(true)}
                        aria-label="End trip"
                        className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] text-[var(--wl-muted)] hover:bg-[var(--wl-surface-elevated)] hover:text-[var(--wl-text)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        disabled={isManualReplanning}
                        onClick={() => void handleManualReplan()}
                        aria-label="Recalculate route"
                        className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)] disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${isManualReplanning ? 'wl-spin' : ''}`}
                          aria-hidden="true"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveExpanded(!activeExpanded)}
                        aria-label={activeExpanded ? 'Hide full journey' : 'Show full journey'}
                        className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                      >
                        {activeExpanded ? (
                          <ChevronDown className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="h-5 w-5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => confirmJourneyAction(nextConfirmAction)}
                        className="flex h-12 flex-1 items-center justify-center rounded-2xl font-display text-sm font-bold shadow-sm transition-opacity hover:opacity-95"
                        style={{
                          backgroundColor: 'var(--wl-action-bg)',
                          color: 'var(--wl-action-text)',
                        }}
                      >
                        {actionLabel}
                      </button>
                    </div>
                  </>
                );
              })()}
            </section>
          )}

          {/* STATE 5: ARRIVED MINIMAL CARD */}
          {screen === 'completion' && completionSummary && (
            <section
              aria-label="Destination reached"
              className="flex flex-col gap-3.5 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4.5 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--wl-clear-surface)] text-[#16a34a]">
                    <Check className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <h1 className="truncate font-display text-lg font-bold text-[var(--wl-text)]">
                    {completionSummary.journey.destination.name}
                  </h1>
                </div>
                <span className="shrink-0 text-sm font-semibold text-[var(--wl-muted)]">
                  {completionSummary.actualDurationMinutes}m
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['home', 'Home'],
                    ['university', 'Uni'],
                    ['work', 'Work'],
                    ['custom', 'Save'],
                  ] as const
                ).map(([cat, label]) => {
                  const active = savedSlotFeedback === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setSavedSlotFeedback(cat);
                        upsertSavedPlace({
                          label:
                            cat === 'custom'
                              ? completionSummary.journey.destination.name
                              : label,
                          category: cat,
                          location: completionSummary.journey.destination,
                        });
                      }}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition-colors"
                      style={{
                        backgroundColor: active
                          ? 'var(--wl-clear-surface)'
                          : 'var(--wl-surface-subtle)',
                        color: active ? '#16a34a' : 'var(--wl-text)',
                      }}
                    >
                      {active ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Bookmark className="h-3.5 w-3.5 text-[var(--wl-muted)]" aria-hidden="true" />
                      )}
                      {label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSavedSlotFeedback(null);
                  setScreen('home');
                }}
                className="flex h-12 w-full items-center justify-center rounded-2xl font-display text-sm font-bold"
                style={{
                  backgroundColor: 'var(--wl-action-bg)',
                  color: 'var(--wl-action-text)',
                }}
              >
                Done
              </button>
            </section>
          )}
        </div>
      </main>

      {/* 5. FULL-EXPANSION NATIVE <dialog> MODAL SHEETS */}
      {/* OVERLAY 1: ALTERNATIVE ROUTES */}
      <NativeModalDialog
        open={overlay === 'alternatives'}
        onClose={() => setOverlay('none')}
        title="Alternative routes"
      >
        <div className="flex flex-col gap-3">
          {alternativeJourneys.map((alt) => (
            <button
              key={alt.id}
              type="button"
              onClick={() => {
                selectAlternativeJourney(alt);
                setOverlay('none');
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
                  <span className="font-bold text-[#d97706]">
                    · {alt.disruptions[0].title}
                  </span>
                )}
              </div>

              <ProportionalJourneyBar journey={alt} />
            </button>
          ))}
        </div>
      </NativeModalDialog>

      {/* OVERLAY 2: LIVE LONDON STATUS BOARD */}
      <NativeModalDialog
        open={overlay === 'status'}
        onClose={() => setOverlay('none')}
        title="London status"
        subtitle={
          isOffline
            ? 'Offline · showing last snapshot'
            : networkQuery.data?.checkedAt
              ? `Updated ${formatClockNow(networkQuery.data.checkedAt)}`
              : 'Live TfL network'
        }
        headerAction={
          <button
            type="button"
            onClick={() => void networkQuery.refetch()}
            aria-label="Refresh London status"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]"
          >
            <RefreshCw
              className={`h-4 w-4 ${networkQuery.isFetching ? 'wl-spin' : ''}`}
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

          {filteredStatusItems.length === 0 ? (
            <p className="py-8 text-center text-sm text-[var(--wl-muted)]">
              {statusTab === 'disrupted'
                ? 'No active disruptions reported'
                : 'No status items for this mode'}
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {filteredStatusItems.map((item) => {
                const open = expandedStatusId === item.id;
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
                    onClick={() => setExpandedStatusId(open ? null : item.id)}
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
                    {open && item.detail && (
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

      {/* OVERLAY 3: SETTINGS & SAVED SHEET */}
      <NativeModalDialog
        open={overlay === 'settings'}
        onClose={() => setOverlay('none')}
        title="Settings & saved"
      >
        <div className="flex flex-col gap-4">
          {/* Appearance */}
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
                    onClick={() => updateSettings({ theme: mode })}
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

          {/* 3D & Reduced Motion */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => updateSettings({ mapMode: is3D ? '2d' : '3d' })}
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
                updateSettings({ reducedMotion: reducedMotion ? 'off' : 'on' })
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

          {/* Default Route Preference */}
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-semibold text-[var(--wl-muted)]">
              Default route preference
            </span>
            <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
              {PROFILE_FILTERS.map((f) => {
                const selected = settings.defaultProfile === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => updateSettings({ defaultProfile: f.id })}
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

          {/* Location Tracking Status */}
          <button
            type="button"
            onClick={requestBrowserGps}
            className="flex w-full items-center justify-between rounded-xl bg-[var(--wl-surface-subtle)] px-3.5 py-3 text-left"
          >
            <div>
              <div className="text-sm font-medium text-[var(--wl-text)]">
                Location tracking
              </div>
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

          {/* Saved Places */}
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
                    onClick={() => openSearchSurface(cat)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="text-[11px] font-semibold text-[var(--wl-muted)]">
                      {label}
                    </div>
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
                      onClick={() => removeSavedPlace(existing.id)}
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
                  <span className="truncate text-sm font-medium text-[var(--wl-text)]">
                    {sp.location.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeSavedPlace(sp.id)}
                    aria-label={`Remove ${sp.location.name}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[#dc2626]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
          </div>

          {/* Recent Trips */}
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
                    onClick={() => handleRepeatHistory(trip)}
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
                    onClick={() => deleteHistoryEntry(trip.id)}
                    aria-label={`Delete recent trip to ${trip.destination.name}`}
                    className="inline-flex h-10 w-10 items-center justify-center rounded-full text-[var(--wl-muted)] hover:text-[#dc2626]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {installPrompt && (
            <button
              type="button"
              onClick={async () => {
                await installPrompt.prompt();
                setInstallPrompt(null);
              }}
              className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--wl-gps-surface)] text-xs font-bold text-[#0ea5e9]"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              Install Wayline app
            </button>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="text-[11px] text-[var(--wl-muted)]">
              Powered by TfL Open Data · OpenFreeMap
            </span>
            {(savedPlaces.length > 0 || history.length > 0) && (
              <button
                type="button"
                onClick={() => {
                  clearAllSavedPlaces();
                  void clearAllHistory();
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-semibold text-[#dc2626] hover:bg-[var(--wl-closed-surface)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear data
              </button>
            )}
          </div>
        </div>
      </NativeModalDialog>

      {/* OVERLAY 4: END ACTIVE JOURNEY CONFIRMATION */}
      <NativeModalDialog
        open={showEndConfirm}
        onClose={() => setShowEndConfirm(false)}
        title="End active journey?"
        subtitle="Live tracking and turn-by-turn updates for this trip will stop."
      >
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowEndConfirm(false)}
            className="h-11 rounded-xl bg-[var(--wl-surface-subtle)] px-4 text-xs font-bold text-[var(--wl-text)]"
          >
            Keep going
          </button>
          <button
            type="button"
            onClick={() => {
              setShowEndConfirm(false);
              endActiveJourney(false);
              setScreen('home');
            }}
            className="h-11 rounded-xl bg-[#dc2626] px-4 text-xs font-bold text-white"
          >
            End trip
          </button>
        </div>
      </NativeModalDialog>

      {/* OVERLAY 5: NEARBY LONDON STOPS LIST */}
      <NativeModalDialog
        open={overlay === 'nearby'}
        onClose={() => setOverlay('none')}
        title="Nearby stops"
        subtitle={
          liveGps && !gpsOutsideLondon
            ? 'Sorted by walking distance from your live GPS'
            : 'Central London stops · enable GPS for stops near you'
        }
        headerAction={
          <button
            type="button"
            onClick={() => void nearbyStopsQuery.refetch()}
            aria-label="Refresh nearby stops"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]"
          >
            <RefreshCw
              className={`h-4 w-4 ${nearbyStopsQuery.isFetching ? 'wl-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        }
      >
        <div className="flex flex-col gap-2">
          {nearbyStopsQuery.isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="wl-spin h-5 w-5 text-[var(--wl-muted)]" aria-hidden="true" />
            </div>
          ) : (nearbyStopsQuery.data?.stops ?? []).length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--wl-muted)]">
              No London stops found within 450m.
            </p>
          ) : (
            (nearbyStopsQuery.data?.stops ?? []).map((s: NearbyStop) => (
              <button
                key={s.id}
                type="button"
                onClick={() => openStopBoard(s.id, s.name)}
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
                      {s.towards ? `→ ${s.towards}` : s.lines.slice(0, 5).join(' · ') || 'Tap for live board'}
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

      {/* OVERLAY 6: LIVE TAP-A-STOP DEPARTURE BOARD */}
      <NativeModalDialog
        open={overlay === 'stop-board'}
        onClose={() => setOverlay('none')}
        title={stopBoardQuery.data?.stop.name || selectedStopFallbackName || 'Live departures'}
        subtitle={
          isOffline
            ? 'Offline · reconnect for live countdowns'
            : stopBoardQuery.data?.checkedAt
              ? `Live TfL board · updated ${formatClockNow(stopBoardQuery.data.checkedAt)}`
              : 'Checking live departures…'
        }
        headerAction={
          <button
            type="button"
            onClick={() => void stopBoardQuery.refetch()}
            aria-label="Refresh departure board"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] text-[var(--wl-text)]"
          >
            <RefreshCw
              className={`h-4 w-4 ${stopBoardQuery.isFetching ? 'wl-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        }
      >
        {(() => {
          const board = stopBoardQuery.data;
          if (stopBoardQuery.isLoading && !board) {
            return (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="wl-spin h-5 w-5 text-[var(--wl-muted)]" aria-hidden="true" />
              </div>
            );
          }
          if (!board) {
            return (
              <p className="py-6 text-center text-sm text-[var(--wl-muted)]">
                Could not load live departures for this stop right now.
              </p>
            );
          }

          const statusCat = board.stop.status?.category;
          const isClosed = statusCat === 'reported_closure';
          const isWarn = statusCat === 'reported_diversion' || statusCat === 'restricted_service';
          const isUnknown = !statusCat || statusCat === 'status_unavailable';
          const lineNames = [
            ...new Set(board.arrivals.map((a) => a.lineName).filter(Boolean)),
          ].slice(0, 8);
          const visibleArrivals =
            stopBoardLineFilter === 'all'
              ? board.arrivals
              : board.arrivals.filter((a) => a.lineName === stopBoardLineFilter);

          return (
            <div className="flex flex-col gap-3">
              {/* Stop meta + 5-state health status */}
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
                    const targetLoc: Location = {
                      id: board.stop.id,
                      name: board.stop.name,
                      type: board.stop.modes.includes('public-bus') && board.stop.modes.length === 1 ? 'bus_stop' : 'station',
                      coordinates: board.stop.coordinates,
                      modes: board.stop.modes,
                      stopLetter: board.stop.stopLetter,
                      icsId: board.stop.icsId,
                    };
                    setDestination(targetLoc);
                    setDestQuery(targetLoc.name);
                    setOverlay('none');
                    void executePlan(undefined, targetLoc);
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

              {/* Line filter pills */}
              {lineNames.length > 1 && (
                <div className="wl-no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setStopBoardLineFilter('all')}
                    className="h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold"
                    style={{
                      backgroundColor:
                        stopBoardLineFilter === 'all'
                          ? 'var(--wl-action-bg)'
                          : 'var(--wl-surface-subtle)',
                      color:
                        stopBoardLineFilter === 'all'
                          ? 'var(--wl-action-text)'
                          : 'var(--wl-muted)',
                    }}
                  >
                    All
                  </button>
                  {lineNames.map((ln) => {
                    const sel = stopBoardLineFilter === ln;
                    return (
                      <button
                        key={ln}
                        type="button"
                        onClick={() => setStopBoardLineFilter(ln)}
                        className="h-8 shrink-0 rounded-lg px-2.5 text-[11px] font-bold"
                        style={{
                          backgroundColor: sel
                            ? 'var(--wl-action-bg)'
                            : 'var(--wl-surface-subtle)',
                          color: sel ? 'var(--wl-action-text)' : 'var(--wl-muted)',
                        }}
                      >
                        {ln}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live countdown list */}
              {visibleArrivals.length === 0 ? (
                <p className="py-5 text-center text-xs text-[var(--wl-muted)]">
                  No live departures predicted right now. Check stop signage — empty countdowns do not confirm closure.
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
          );
        })()}
      </NativeModalDialog>
    </div>
  );
}

export function WaylineApp() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: true,
            retry: 1,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <WaylineWorkspace />
    </QueryClientProvider>
  );
}
