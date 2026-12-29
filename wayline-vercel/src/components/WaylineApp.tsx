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
  WifiOff,
  X,
} from 'lucide-react';
import { DEFAULT_LONDON_CENTER } from '@/domain/constants';
import {
  capMapBottomPaddingPx,
  computeInvariantSlideHeightPx,
  resolveSheetSnapExpanded,
  shortenStationName,
  stripRedundantStopSuffix,
} from '@/domain/disruptions';
import { formatDistanceMetres, haversineMetres } from '@/domain/geo';
import { isRailMode, resolveActiveVehiclePose } from '@/domain/navigation-3d';
import { resolveReplanOrigin } from '@/domain/rerouting';
import type {
  Journey,
  Location,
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
  RouteFindingProgressStrip,
  VerticalTubeSpine,
} from '@/components/common/VisualTransitAtoms';
import {
  formatScheduleChipLabel,
  getLondonDateTimeStrings,
  SchedulePickerPanel,
} from '@/components/docks/SchedulePickerPanel';
import { AlternativeRoutesDialog } from '@/components/modals/AlternativeRoutesDialog';
import {
  LondonStatusDialog,
  type StatusBoardItem,
} from '@/components/modals/LondonStatusDialog';
import {
  NearbyStopsDialog,
  StopDepartureBoardDialog,
} from '@/components/modals/NearbyAndStopBoardDialogs';
import { CreatorRewardDialog } from '@/components/modals/CreatorRewardDialog';
import {
  RewardFloralPopup,
  RewardTopReopenPill,
} from '@/components/modals/RewardFloralPopup';
import { SettingsAndSavedDialog } from '@/components/modals/SettingsAndSavedDialog';
import {
  ActiveJourneyMonitor,
  requestIosCompassPermission,
} from '@/components/navigation/ActiveJourneyMonitor';

const LondonMapCanvas = dynamic(
  () => import('@/components/visualisation/LondonMapCanvas'),
  { ssr: false }
);

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type OverlayModal = 'none' | 'alternatives' | 'status' | 'settings' | 'nearby' | 'stop-board';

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
    hourCycle: 'h23',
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
  const rewardUnlockedZoneIds = useWaylineStore((s) => s.rewardUnlockedZoneIds);
  const rewardPopupVisible = useWaylineStore((s) => s.rewardPopupVisible);
  const rewardConfig = useWaylineStore((s) => s.rewardConfig);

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
  const syncUndergroundStop = useWaylineStore((s) => s.syncUndergroundStop);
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
  const openRewardPopup = useWaylineStore((s) => s.openRewardPopup);
  const previewRewardPopup = useWaylineStore((s) => s.previewRewardPopup);
  const dismissRewardPopup = useWaylineStore((s) => s.dismissRewardPopup);
  const setRewardConfig = useWaylineStore((s) => s.setRewardConfig);
  const resetRewardState = useWaylineStore((s) => s.resetRewardState);

  const rewardUnlocked = rewardUnlockedZoneIds.length > 0;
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
  const [showSchedulePicker, setShowSchedulePicker] = useState(false);
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [selectedStopFallbackName, setSelectedStopFallbackName] = useState<string>('');
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [showCreatorDialog, setShowCreatorDialog] = useState(false);
  const [pendingSaveCategory, setPendingSaveCategory] = useState<SavedPlaceCategory | null>(null);
  const [editingOrigin, setEditingOrigin] = useState(false);
  const [activeField, setActiveField] = useState<'origin' | 'destination'>('destination');
  const [originQuery, setOriginQuery] = useState('');
  const [destQuery, setDestQuery] = useState('');
  const [suggestions, setSuggestions] = useState<Location[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [savedSlotsFeedback, setSavedSlotsFeedback] = useState<SavedPlaceCategory[]>([]);
  const [isManualReplanning, setIsManualReplanning] = useState(false);
  const [manualRerouteError, setManualRerouteError] = useState<string | null>(null);
  const [routeUpToDateNotice, setRouteUpToDateNotice] = useState(false);

  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [osDark, setOsDark] = useState(false);
  const [osReducedMotion, setOsReducedMotion] = useState(false);

  // Real measured HUD heights so MapLibre framing & right-edge rail NEVER overlap any card
  const topHudRef = useRef<HTMLDivElement>(null);
  const bottomDockRef = useRef<HTMLDivElement>(null);
  const destInputRef = useRef<HTMLInputElement>(null);
  const inFlightPlanKeyRef = useRef<string | null>(null);
  const previewDrawerRef = useRef<HTMLDivElement>(null);
  const activeDrawerRef = useRef<HTMLDivElement>(null);
  const previewInnerRef = useRef<HTMLDivElement>(null);
  const activeInnerRef = useRef<HTMLDivElement>(null);
  const sheetDragRef = useRef<{
    active: boolean;
    kind: 'preview' | 'active';
    wasExpanded: boolean;
    startY: number;
    startHeight: number;
    currentHeight: number;
    lastY: number;
    lastTime: number;
    velocityPxPerSec: number;
    maxHeight: number;
  } | null>(null);
  const [dragState, setDragState] = useState<{
    kind: 'preview' | 'active';
    heightPx: number;
  } | null>(null);
  const [previewNaturalPx, setPreviewNaturalPx] = useState(320);
  const [activeNaturalPx, setActiveNaturalPx] = useState(340);
  const [viewportHeight, setViewportHeight] = useState(800);
  const [noticeExpanded, setNoticeExpanded] = useState(false);
  const [replaySpinning, setReplaySpinning] = useState(false);
  const [stepConfirmedFlash, setStepConfirmedFlash] = useState(false);
  const [topHudHeight, setTopHudHeight] = useState(76);
  const [bottomDockHeight, setBottomDockHeight] = useState(190);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncVp = () => setViewportHeight(window.innerHeight || 800);
    syncVp();
    window.addEventListener('resize', syncVp);
    return () => window.removeEventListener('resize', syncVp);
  }, []);

  useEffect(() => {
    setNoticeExpanded(false);
  }, [recommendedJourney?.id]);

  // Sync live remote creator timer & custom message (on mount, when popup/creator opens, and every 12s while popup is open)
  useEffect(() => {
    if (isOffline) return;
    let active = true;
    const pull = () => {
      void waylineApi
        .getRewardConfig()
        .then((res) => {
          if (active && res?.config) setRewardConfig(res.config);
        })
        .catch(() => {});
    };
    pull();
    if (!rewardPopupVisible) {
      return () => {
        active = false;
      };
    }
    const timer = window.setInterval(pull, 12_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [isOffline, rewardPopupVisible, showCreatorDialog, setRewardConfig]);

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

    // Signal the synchronous opening launch overlay that the interactive app shell is mounted
    const readyRaf = window.requestAnimationFrame(() => {
      window.dispatchEvent(new Event('wayline:ready'));
    });

    return () => {
      window.cancelAnimationFrame(readyRaf);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('storage', onStorage);
      darkMql.removeEventListener('change', onDark);
      motionMql.removeEventListener('change', onMotion);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
    };
  }, [hydrateFromStorage, setOffline]);

  // Measure real top & bottom HUD dimensions dynamically (skip during active slide drag to avoid 60Hz map thrash)
  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(() => {
      if (topHudRef.current) setTopHudHeight(topHudRef.current.offsetHeight);
      if (bottomDockRef.current && !sheetDragRef.current?.active) {
        setBottomDockHeight(bottomDockRef.current.offsetHeight);
      }
    });
    if (topHudRef.current) obs.observe(topHudRef.current);
    if (bottomDockRef.current) obs.observe(bottomDockRef.current);
    return () => obs.disconnect();
  }, [screen, previewExpanded, activeExpanded]);

  // Keep natural drawer heights accurately measured so opening/closing glides with zero deadzone or teleport
  useEffect(() => {
    const syncHeights = () => {
      const cap = Math.max(240, Math.min(480, Math.round(viewportHeight * 0.5)));
      if (previewInnerRef.current) {
        const h = previewInnerRef.current.scrollHeight;
        if (h > 20) setPreviewNaturalPx(Math.min(cap, h + 8));
      }
      if (activeInnerRef.current) {
        const h = activeInnerRef.current.scrollHeight;
        if (h > 20) setActiveNaturalPx(Math.min(cap, h + 8));
      }
    };
    syncHeights();
    if (typeof ResizeObserver === 'undefined') return;
    const obs = new ResizeObserver(syncHeights);
    if (previewInnerRef.current) obs.observe(previewInnerRef.current);
    if (activeInnerRef.current) obs.observe(activeInnerRef.current);
    return () => obs.disconnect();
  }, [screen, recommendedJourney?.id, activeSession?.journey.id, viewportHeight]);

  // Sync text inputs when store origin/destination update externally (selection, swap, GPS),
  // without stripping trailing spaces while the user is typing.
  useEffect(() => {
    if (origin && origin.type !== 'gps') {
      setOriginQuery((prev) => (prev.trim() === origin.name ? prev : origin.name));
    } else if (origin?.type === 'gps') {
      setOriginQuery('Current location');
    }
  }, [origin]);

  useEffect(() => {
    if (destination) {
      setDestQuery((prev) => (prev.trim() === destination.name ? prev : destination.name));
    }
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
            stepFree: profileOverride === 'step-free',
            allowedModes:
              profileOverride === 'bus-only'
                ? (['public-bus'] as TransportMode[])
                : ([] as TransportMode[]),
          }
        : store.preferences;

      const planSig = `${orig.id}|${dest.id}|${nextPrefs.profile}|${nextPrefs.stepFree}|${nextPrefs.departureMode}|${nextPrefs.date || ''}|${nextPrefs.time || ''}`;
      if (inFlightPlanKeyRef.current === planSig) {
        return;
      }
      inFlightPlanKeyRef.current = planSig;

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
      } finally {
        if (inFlightPlanKeyRef.current === planSig) {
          inFlightPlanKeyRef.current = null;
        }
      }
    },
    [setDisambiguation, setPlannedResults, setPlanningState, setPreviewExpanded]
  );

  const requestBrowserGps = useCallback(() => {
    requestIosCompassPermission();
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
        if (res.reroute.recoveryFailed) {
          acceptRerouteAndContinue();
          setManualRerouteError(res.reroute.explanation);
        }
      } else {
        setRouteUpToDateNotice(true);
        window.setTimeout(() => setRouteUpToDateNotice(false), 3000);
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

  const triggerHaptic = useCallback(() => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(12);
      } catch {
        // Ignore on unsupported platforms
      }
    }
  }, []);

  const maxSheetDrawerPx = Math.max(240, Math.min(480, Math.round(viewportHeight * 0.5)));

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
      dragCleanupRef.current = null;
    };
  }, []);

  const handleSheetPointerDown = useCallback(
    (
      e: React.PointerEvent<HTMLDivElement>,
      kind: 'preview' | 'active',
      isExpanded: boolean,
      setter: (expanded: boolean) => void
    ) => {
      if ((e.target as HTMLElement | null)?.closest('button, a, input, select, textarea')) {
        return;
      }
      dragCleanupRef.current?.();
      const innerEl = kind === 'preview' ? previewInnerRef.current : activeInnerRef.current;
      const fallbackNat = kind === 'preview' ? previewNaturalPx : activeNaturalPx;
      const measured = innerEl && innerEl.scrollHeight > 20
        ? Math.min(maxSheetDrawerPx, innerEl.scrollHeight + 8)
        : Math.min(maxSheetDrawerPx, fallbackNat);
      const effectiveMax = Math.max(80, measured);
      const startHeight = isExpanded ? effectiveMax : 0;
      const drag = {
        active: false,
        kind,
        wasExpanded: isExpanded,
        startY: e.clientY,
        startHeight,
        currentHeight: startHeight,
        lastY: e.clientY,
        lastTime: performance.now(),
        velocityPxPerSec: 0,
        maxHeight: effectiveMax,
      };
      sheetDragRef.current = drag;

      const onMove = (ev: PointerEvent) => {
        const cur = sheetDragRef.current;
        if (!cur) return;
        const dyFromStart = ev.clientY - cur.startY;
        if (!cur.active) {
          if (Math.abs(dyFromStart) < 6) return;
          cur.active = true;
        }
        const now = performance.now();
        const dt = Math.max(8, now - cur.lastTime);
        const stepDy = ev.clientY - cur.lastY;
        if (Math.abs(stepDy) > 0.5) {
          cur.velocityPxPerSec = (stepDy / dt) * 1000;
          cur.lastY = ev.clientY;
          cur.lastTime = now;
        }
        // Invariant viewport-relative slide height (negative dyFromStart = sliding upward)
        const nextHeight = computeInvariantSlideHeightPx(
          cur.startHeight,
          -cur.startY,
          -ev.clientY,
          cur.maxHeight
        );
        cur.currentHeight = nextHeight;
        setDragState({ kind: cur.kind, heightPx: nextHeight });
      };

      const finish = () => {
        cleanup();
        const cur = sheetDragRef.current;
        sheetDragRef.current = null;
        if (!cur || !cur.active) {
          setDragState(null);
          return;
        }
        const nextExpanded = resolveSheetSnapExpanded(
          cur.wasExpanded,
          cur.currentHeight,
          cur.maxHeight,
          cur.velocityPxPerSec
        );
        setDragState(null);
        if (nextExpanded !== cur.wasExpanded) {
          triggerHaptic();
        }
        setter(nextExpanded);
      };

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', finish);
        window.removeEventListener('pointercancel', finish);
        if (dragCleanupRef.current === cleanup) {
          dragCleanupRef.current = null;
        }
      };

      dragCleanupRef.current = cleanup;
      window.addEventListener('pointermove', onMove, { passive: true });
      window.addEventListener('pointerup', finish);
      window.addEventListener('pointercancel', finish);
    },
    [maxSheetDrawerPx, previewNaturalPx, activeNaturalPx, triggerHaptic]
  );

  const liveArrivals = arrivalsQuery.data?.arrivals ?? [];

  return (
    <div
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      className="relative h-[100dvh] w-full overflow-hidden bg-[var(--wl-bg)] text-[var(--wl-text)]"
    >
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
          topPaddingPx={topHudHeight + 28}
          bottomPaddingPx={capMapBottomPaddingPx(
            bottomDockHeight,
            viewportHeight,
            isCardExpandedTall,
            22
          )}
          onUserDrag={() => setFollowUser(false)}
          onSelectStop={openStopBoard}
        />
      </div>

      {/* 2. TOP SOLID HEADER BAR + PERSISTENT REWARD PILL + GLOBAL ERROR BANNER (Hidden during Search) */}
      {screen !== 'search' && (
        <div
          ref={topHudRef}
          className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto flex max-w-[540px] flex-col gap-2 px-3.5 pt-3.5"
        >
          {rewardUnlocked && !rewardPopupVisible && (
            <RewardTopReopenPill
              reducedMotion={reducedMotion}
              onClick={openRewardPopup}
            />
          )}

          <div className="flex items-center justify-between gap-2.5">
            {activeSession?.isActive ? (
              <div
                key="hud-active"
                className="wl-hud-morph-in pointer-events-auto flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3.5 py-2 shadow-lg"
              >
                {activeLeg && activeLeg.mode !== 'walking' ? (
                  <>
                    <LineColorPill
                      label={activeLeg.serviceName}
                      mode={activeLeg.mode}
                      colour={activeLeg.lineColour}
                    />
                    <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
                      {shortenStationName(activeLeg.towards || activeLeg.endLocation.name)}
                    </span>
                  </>
                ) : (
                  <>
                    <Footprints className="h-4 w-4 shrink-0 text-[#0ea5e9]" aria-hidden="true" />
                    <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
                      {shortenStationName(activeLeg?.endLocation.name || activeSession.journey.destination.name)}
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
                key="hud-preview"
                type="button"
                onClick={() => openSearchSurface(null)}
                className="wl-hud-morph-in wl-tactile pointer-events-auto flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-[var(--wl-border)] bg-[var(--wl-surface)] px-3.5 py-2 text-left shadow-lg hover:bg-[var(--wl-surface-subtle)]"
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      recommendedJourney.origin.type === 'gps' ? '#0ea5e9' : 'var(--wl-muted)',
                  }}
                />
                <span className="truncate text-xs font-semibold text-[var(--wl-text)]">
                  {shortenStationName(recommendedJourney.origin.name.split(',')[0])} →{' '}
                  {shortenStationName(recommendedJourney.destination.name.split(',')[0])}
                </span>
              </button>
            ) : (
              <div key="hud-idle" className="wl-hud-morph-in pointer-events-auto flex items-center gap-2">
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
      {screen !== 'search' && !isCardExpandedTall && !dragState && (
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
              key="dock-home"
              aria-label="Plan a journey"
              className="wl-dock-morph-in flex flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4 shadow-2xl"
            >
              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  openSearchSurface(null);
                }}
                className="wl-tactile flex h-[52px] w-full items-center justify-between gap-2 rounded-2xl bg-[var(--wl-surface-subtle)] px-4 text-left hover:bg-[var(--wl-surface-elevated)]"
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

              {isPlanning && <RouteFindingProgressStrip label="Finding best London route…" />}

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
            <div className="flex flex-col gap-2">
              {rewardUnlocked && !rewardPopupVisible && (
                <RewardTopReopenPill
                  reducedMotion={reducedMotion}
                  onClick={openRewardPopup}
                />
              )}
              <section
                key="dock-search"
                aria-label="Destination search"
                className="wl-dock-morph-in flex flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4 shadow-2xl"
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
                    aria-label="Destination"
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
                      aria-label="Starting location"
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
                      aria-label="Destination"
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
                    <SchedulePickerPanel
                      preferences={preferences}
                      onUpdate={updatePreferences}
                      onClose={() => setShowSchedulePicker(false)}
                    />
                  )}
                </div>
              )}

              {isPlanning && (
                <RouteFindingProgressStrip label="Calculating route & checking stops…" />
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
                      onClick={() => {
                        triggerHaptic();
                        void executePlan();
                      }}
                      className="wl-tactile flex h-12 w-full items-center justify-center gap-2 rounded-2xl font-display text-sm font-bold shadow-sm hover:opacity-95 disabled:opacity-60"
                      style={{
                        backgroundColor: 'var(--wl-action-bg)',
                        color: 'var(--wl-action-text)',
                      }}
                    >
                      {isPlanning && <Loader2 className="wl-spin h-4 w-4" aria-hidden="true" />}
                      <span>{isPlanning ? 'Finding route…' : 'Find route'}</span>
                    </button>
                  );
                }
                return null;
              })()}
              </section>
            </div>
          )}

          {/* STATE 3: FULLY SLIDEABLE ROUTE PREVIEW DOCK */}
          {screen === 'recommended' && recommendedJourney && (() => {
            const isDraggingPreview = dragState?.kind === 'preview';
            const previewDrawerH = isDraggingPreview
              ? dragState.heightPx
              : previewExpanded
                ? Math.min(maxSheetDrawerPx, previewNaturalPx)
                : 0;
            const summaryChipText = `${
              recommendedJourney.changesCount === 0
                ? 'Direct'
                : `${recommendedJourney.changesCount} ${
                    recommendedJourney.changesCount === 1 ? 'change' : 'changes'
                  }`
            }${
              recommendedJourney.walkingDurationMinutes > 0
                ? ` · ${recommendedJourney.walkingDurationMinutes}m walk`
                : ''
            }`;

            return (
              <section
                key="dock-recommended"
                aria-label="Recommended route"
                className="wl-dock-morph-in flex flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] px-4 pb-4 pt-2 shadow-2xl"
              >
                {/* Live vertical slide zone: grabber pill + clean 2-tier header */}
                <div
                  onPointerDown={(e) =>
                    handleSheetPointerDown(e, 'preview', previewExpanded, setPreviewExpanded)
                  }
                  className="flex touch-none select-none flex-col gap-3 cursor-grab active:cursor-grabbing"
                >
                  <div
                    role="separator"
                    aria-orientation="horizontal"
                    aria-label={
                      previewExpanded
                        ? 'Slide down to collapse route stops'
                        : 'Slide up to expand route stops'
                    }
                    className="flex h-5 w-full items-center justify-center"
                  >
                    <span
                      className={`h-1 rounded-full transition-all duration-150 ${
                        isDraggingPreview
                          ? 'w-14 bg-[#0ea5e9]'
                          : 'w-10 bg-[var(--wl-border)]'
                      }`}
                    />
                  </div>

                  {/* Tier 1: Back + Duration & ETA + Replay (never overflows!) */}
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        openSearchSurface(null);
                      }}
                      aria-label="Edit route"
                      className="wl-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                    >
                      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <div className="flex min-w-0 flex-1 items-baseline gap-1.5 whitespace-nowrap">
                      <span className="font-display text-3xl font-extrabold leading-none text-[var(--wl-text)]">
                        {recommendedJourney.estimatedDurationMinutes}
                      </span>
                      <span className="text-sm font-semibold text-[var(--wl-muted)]">min</span>
                      <span className="truncate text-sm font-medium text-[var(--wl-muted)]">
                        · {formatLondonTime(recommendedJourney.estimatedArrivalTime)}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setReplaySpinning(true);
                        triggerReplay();
                        window.setTimeout(() => setReplaySpinning(false), 480);
                      }}
                      aria-label="Replay route preview"
                      className="wl-tactile inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                    >
                      <RotateCcw
                        className={`h-4 w-4 ${replaySpinning ? 'wl-spin-once' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                  </div>

                  {/* Tier 2: Gracefully wrapping metadata chips */}
                  <div className="flex flex-wrap items-center gap-2">
                    <FareBadge fare={recommendedJourney.fare} compact />
                    <span className="whitespace-nowrap rounded-lg border border-[var(--wl-border)] bg-[var(--wl-surface-subtle)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--wl-text)]">
                      {recommendedJourney.primaryReason.length > 20
                        ? recommendedJourney.changesCount === 0
                          ? 'Direct'
                          : 'Fastest'
                        : recommendedJourney.primaryReason}
                    </span>
                    {preferences.departureMode !== 'now' && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSchedulePicker(true);
                          openSearchSurface(null);
                        }}
                        className="wl-tactile inline-flex items-center gap-1 rounded-lg bg-[var(--wl-gps-surface)] px-2.5 py-0.5 text-[11px] font-bold text-[#0ea5e9]"
                      >
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {formatScheduleChipLabel(preferences)}
                      </button>
                    )}
                    <span className="whitespace-nowrap rounded-lg bg-[var(--wl-surface-subtle)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--wl-muted)]">
                      {summaryChipText}
                    </span>
                  </div>

                  <ProportionalJourneyBar journey={recommendedJourney} />
                </div>

                {/* Visual Stop-Closure Detour Diagram or Tappable Expandable Travel Notice */}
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
                      <button
                        type="button"
                        onClick={() => setNoticeExpanded((v) => !v)}
                        aria-expanded={noticeExpanded}
                        className="flex w-full flex-col gap-1 rounded-xl border border-[#d97706] bg-[var(--wl-warn-surface)] px-3 py-2.5 text-left text-xs transition-colors"
                      >
                        <div className="flex w-full items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-1.5 font-bold text-[#d97706]">
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {firstAlert.lineName || firstAlert.title}
                            </span>
                          </span>
                          {noticeExpanded ? (
                            <ChevronUp className="h-4 w-4 shrink-0 text-[#d97706]" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-4 w-4 shrink-0 text-[#d97706]" aria-hidden="true" />
                          )}
                        </div>
                        {firstAlert.plainExplanation && (
                          <p
                            className={`text-[11px] leading-relaxed text-[var(--wl-text)] ${
                              noticeExpanded ? '' : 'line-clamp-2'
                            }`}
                          >
                            {firstAlert.plainExplanation}
                          </p>
                        )}
                      </button>
                    );
                  }
                  return null;
                })()}

                {recommendedJourney.hasUncertainStops && (
                  <div className="flex items-center gap-2 rounded-xl bg-[var(--wl-surface-subtle)] px-3 py-2 text-[11px] text-[var(--wl-muted)]">
                    <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Live stop status unverified · check stop signage</span>
                  </div>
                )}

                {/* Live Finger-Following Expandable Vertical Tube Spine (stays mounted during close for silky zero-teleport glide!) */}
                <div
                  ref={(el) => {
                    previewDrawerRef.current = el;
                    if (el) {
                      (el as HTMLDivElement & { inert: boolean }).inert =
                        !previewExpanded && !isDraggingPreview;
                    }
                  }}
                  aria-hidden={!previewExpanded && !isDraggingPreview}
                  style={{ height: `${previewDrawerH}px` }}
                  className={`${
                    previewExpanded && !isDraggingPreview
                      ? 'overflow-y-auto'
                      : 'overflow-hidden'
                  } ${
                    isDraggingPreview
                      ? 'transition-none'
                      : 'transition-[height] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                  }`}
                >
                  <div ref={previewInnerRef} className="py-1">
                    <VerticalTubeSpine legs={recommendedJourney.legs} />
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      setPreviewExpanded(!previewExpanded);
                    }}
                    className="wl-tactile inline-flex h-12 items-center gap-1.5 rounded-2xl bg-[var(--wl-surface-subtle)] px-3.5 text-xs font-semibold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                  >
                    {previewExpanded ? (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronUp className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{previewExpanded ? 'Hide' : 'Stops'}</span>
                  </button>

                  {alternativeJourneys.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setOverlay('alternatives');
                      }}
                      className="wl-tactile inline-flex h-12 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] px-4 text-xs font-bold text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                    >
                      +{alternativeJourneys.length}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic();
                      startActiveJourney(Boolean(liveGps && !gpsOutsideLondon));
                    }}
                    className="wl-tactile inline-flex h-12 flex-1 items-center justify-center gap-2 rounded-2xl font-display text-sm font-bold shadow-sm hover:opacity-95"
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
            );
          })()}

          {/* STATE 4: FULLY SLIDEABLE ACTIVE TURN-BY-TURN HUD */}
          {(screen === 'active' || screen === 'recovery') && activeSession && activeLeg && (() => {
            const isDraggingActive = dragState?.kind === 'active';
            const activeDrawerH = isDraggingActive
              ? dragState.heightPx
              : activeExpanded
                ? Math.min(maxSheetDrawerPx, activeNaturalPx)
                : 0;

            return (
              <section
                key="dock-active"
                aria-label="Active turn-by-turn navigation"
                className="wl-dock-morph-in flex flex-col gap-3 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] px-4 pb-4 pt-2 shadow-2xl"
              >
                {/* Live vertical slide grabber */}
                <div
                  onPointerDown={(e) =>
                    handleSheetPointerDown(e, 'active', activeExpanded, setActiveExpanded)
                  }
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label={
                    activeExpanded
                      ? 'Slide down to collapse full journey'
                      : 'Slide up to expand full journey'
                  }
                  className="flex h-6 w-full touch-none select-none items-center justify-center cursor-grab active:cursor-grabbing"
                >
                  <span
                    className={`h-1 rounded-full transition-all duration-150 ${
                      isDraggingActive
                        ? 'w-14 bg-[#0ea5e9]'
                        : 'w-10 bg-[var(--wl-border)]'
                    }`}
                  />
                </div>

              {routeUpToDateNotice && !activeSession.activeRerouteAlert && !manualRerouteError && (
                <div
                  role="status"
                  className="flex items-center justify-between gap-2 rounded-xl border border-[#16a34a]/40 bg-[var(--wl-clear-surface)] px-3 py-2 text-xs font-semibold text-[#16a34a]"
                >
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    Route is up to date
                  </span>
                  <button
                    type="button"
                    onClick={() => setRouteUpToDateNotice(false)}
                    aria-label="Dismiss"
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              )}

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
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className="flex min-w-0 items-center gap-1.5 text-xs font-bold"
                        style={{ color: isFailure ? '#d97706' : '#16a34a' }}
                      >
                        {isFailure ? (
                          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        <span className="break-words">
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
                const primaryTitle = stripRedundantStopSuffix(
                  shortenStationName(
                    phase === 'wait_to_board'
                      ? activeLeg.startLocation.name
                      : activeLeg.endLocation.name
                  ),
                  stopLetter
                );
                const liveMetres =
                  activeSession.progress.liveRemainingMetres ?? activeLeg.distanceMetres;
                const liveStops =
                  activeSession.progress.liveRemainingStops ??
                  activeLeg.intermediateStops.length + 1;
                const legAnchorCoord = activeLeg.geometry.coordinates[0];
                const gpsNearActiveLeg = Boolean(
                  liveGps &&
                    (!legAnchorCoord ||
                      haversineMetres(liveGps, {
                        lat: legAnchorCoord[1],
                        lon: legAnchorCoord[0],
                      }) <= 2500)
                );
                const metricSub =
                  phase === 'walking_leg' || phase === 'walk_to_stop'
                    ? liveMetres
                      ? `${formatDistanceMetres(liveMetres)} remaining${gpsNearActiveLeg ? ' · Live GPS' : ''}`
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
                      key={`${activeSession.progress.currentLegIndex}-${phase}`}
                      onPointerDown={(e) =>
                        handleSheetPointerDown(e, 'active', activeExpanded, setActiveExpanded)
                      }
                      className="wl-step-morph-in flex touch-none select-none cursor-grab items-center justify-between gap-2.5 active:cursor-grabbing"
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
                            style={{ color: gpsNearActiveLeg ? '#0ea5e9' : 'var(--wl-muted)' }}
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

                    {/* Honest Underground Rail Estimate + 1-Tap Station Sync Strip */}
                    {phase === 'in_transit' &&
                      isRailMode(activeLeg.mode) &&
                      activeSession.progress.positionSource === 'estimated_underground' && (() => {
                        const pose = resolveActiveVehiclePose({
                          leg: activeLeg,
                          progress: activeSession.progress,
                          liveGps: null,
                          nowMs: Date.now(),
                        });
                        const nextName = shortenStationName(
                          pose?.nextStopName || activeLeg.endLocation.name
                        );
                        const nextIdx = pose?.nextStopIndex ?? null;
                        return (
                          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#0ea5e9]/35 bg-[var(--wl-gps-surface)] px-3 py-1.5 text-[11px]">
                            <span className="min-w-0 flex-1 truncate font-semibold text-[var(--wl-text)]">
                              Tunnel est. · Next: {nextName}
                            </span>
                            {nextIdx !== null && (
                              <button
                                type="button"
                                onClick={() => syncUndergroundStop(nextIdx)}
                                className="max-w-[52%] shrink-0 truncate rounded-lg bg-[#0ea5e9] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90"
                              >
                                At {nextName}
                              </button>
                            )}
                          </div>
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

                    {/* Live Finger-Following Expandable Active Journey & Live Arrivals Drawer */}
                    <div
                      ref={(el) => {
                        activeDrawerRef.current = el;
                        if (el) {
                          (el as HTMLDivElement & { inert: boolean }).inert =
                            !activeExpanded && !isDraggingActive;
                        }
                      }}
                      aria-hidden={!activeExpanded && !isDraggingActive}
                      style={{ height: `${activeDrawerH}px` }}
                      className={`${
                        activeExpanded && !isDraggingActive
                          ? 'overflow-y-auto'
                          : 'overflow-hidden'
                      } ${
                        isDraggingActive
                          ? 'transition-none'
                          : 'transition-[height] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)]'
                      }`}
                    >
                      <div ref={activeInnerRef} className="flex flex-col gap-3 py-1">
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
                          confirmedStopIndex={activeSession.progress.confirmedStopIndex ?? null}
                          onSyncStop={
                            phase === 'in_transit' && isRailMode(activeLeg.mode)
                              ? syncUndergroundStop
                              : undefined
                          }
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          setShowEndConfirm(true);
                        }}
                        aria-label="End trip"
                        className="wl-tactile inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] text-[var(--wl-muted)] hover:bg-[var(--wl-surface-elevated)] hover:text-[var(--wl-text)]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>

                      <button
                        type="button"
                        disabled={isManualReplanning}
                        onClick={() => {
                          triggerHaptic();
                          void handleManualReplan();
                        }}
                        aria-label="Recalculate route"
                        className="wl-tactile inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)] disabled:opacity-60"
                      >
                        <RefreshCw
                          className={`h-4 w-4 ${isManualReplanning ? 'wl-spin' : ''}`}
                          aria-hidden="true"
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          setActiveExpanded(!activeExpanded);
                        }}
                        aria-label={activeExpanded ? 'Hide full journey' : 'Show full journey'}
                        className="wl-tactile inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--wl-surface-subtle)] text-[var(--wl-text)] hover:bg-[var(--wl-surface-elevated)]"
                      >
                        {activeExpanded ? (
                          <ChevronDown className="h-5 w-5" aria-hidden="true" />
                        ) : (
                          <ChevronUp className="h-5 w-5" aria-hidden="true" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic();
                          setStepConfirmedFlash(true);
                          confirmJourneyAction(nextConfirmAction);
                          window.setTimeout(() => setStepConfirmedFlash(false), 420);
                        }}
                        className="wl-tactile flex h-12 flex-1 items-center justify-center gap-1.5 rounded-2xl font-display text-sm font-bold shadow-sm hover:opacity-95"
                        style={{
                          backgroundColor: stepConfirmedFlash ? '#16a34a' : 'var(--wl-action-bg)',
                          color: stepConfirmedFlash ? '#ffffff' : 'var(--wl-action-text)',
                        }}
                      >
                        {stepConfirmedFlash && <Check className="h-4 w-4" aria-hidden="true" />}
                        <span>{actionLabel}</span>
                      </button>
                    </div>
                  </>
                );
              })()}
            </section>
            );
          })()}

          {/* STATE 5: ARRIVED MINIMAL CARD */}
          {screen === 'completion' && completionSummary && (
            <section
              key="dock-completion"
              aria-label="Destination reached"
              className="wl-dock-morph-in flex flex-col gap-3.5 rounded-[26px] border border-[var(--wl-border)] bg-[var(--wl-surface)] p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="wl-arrival-pop inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#16a34a]/40 bg-[var(--wl-clear-surface)] text-[#16a34a]">
                    <Check className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] font-bold text-[#16a34a]">Destination reached</div>
                    <h1 className="truncate font-display text-lg font-bold text-[var(--wl-text)]">
                      {completionSummary.journey.destination.name}
                    </h1>
                  </div>
                </div>
                <span className="shrink-0 text-xs font-bold text-[var(--wl-muted)]">
                  {completionSummary.actualDurationMinutes} min trip
                </span>
              </div>

              <div className="wl-no-scrollbar flex items-center gap-2 overflow-x-auto">
                {(
                  [
                    ['home', 'Home'],
                    ['university', 'Uni'],
                    ['work', 'Work'],
                    ['custom', 'Save'],
                  ] as const
                ).map(([cat, label]) => {
                  const active = savedSlotsFeedback.includes(cat);
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        triggerHaptic();
                        setSavedSlotsFeedback((prev) =>
                          prev.includes(cat) ? prev : [...prev, cat]
                        );
                        upsertSavedPlace({
                          label:
                            cat === 'custom'
                              ? completionSummary.journey.destination.name
                              : label,
                          category: cat,
                          location: completionSummary.journey.destination,
                        });
                      }}
                      className="wl-tactile inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl px-3.5 text-xs font-semibold"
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
                      {active ? 'Saved' : label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  triggerHaptic();
                  setSavedSlotsFeedback([]);
                  setScreen('home');
                }}
                className="wl-tactile flex h-12 w-full items-center justify-center rounded-2xl font-display text-sm font-bold"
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

      {/* 5. MODULAR NATIVE <dialog> SHEETS */}
      <AlternativeRoutesDialog
        open={overlay === 'alternatives'}
        alternatives={alternativeJourneys}
        onSelect={selectAlternativeJourney}
        onClose={() => setOverlay('none')}
      />

      <LondonStatusDialog
        open={overlay === 'status'}
        items={statusItems as StatusBoardItem[]}
        isOffline={isOffline}
        isFetching={networkQuery.isFetching}
        updatedLabel={
          networkQuery.data?.checkedAt
            ? `Updated ${formatClockNow(networkQuery.data.checkedAt)}`
            : 'Live TfL network'
        }
        onRefresh={() => void networkQuery.refetch()}
        onClose={() => setOverlay('none')}
      />

      <SettingsAndSavedDialog
        open={overlay === 'settings'}
        settings={settings}
        is3D={is3D}
        reducedMotion={reducedMotion}
        hasLocationPermission={hasLocationPermission}
        gpsOutsideLondon={gpsOutsideLondon}
        liveGps={liveGps}
        savedPlaces={savedPlaces}
        history={history}
        canInstall={Boolean(installPrompt)}
        onClose={() => setOverlay('none')}
        onUpdateSettings={updateSettings}
        onRequestGps={requestBrowserGps}
        onEditSavedSlot={(cat) => openSearchSurface(cat)}
        onSelectSavedPlace={(place) => {
          setOverlay('none');
          setDestination(place.location);
          setDestQuery(place.location.name);
          if (origin || (liveGps && !gpsOutsideLondon)) {
            void executePlan(undefined, place.location, place.preferredProfile);
          } else {
            openSearchSurface(null);
          }
        }}
        onRemoveSavedPlace={removeSavedPlace}
        onRepeatHistory={handleRepeatHistory}
        onDeleteHistory={deleteHistoryEntry}
        onInstallApp={async () => {
          if (!installPrompt) return;
          await installPrompt.prompt();
          setInstallPrompt(null);
        }}
        onClearAllData={() => {
          clearAllSavedPlaces();
          void clearAllHistory();
          resetRewardState();
        }}
        onOpenCreatorMenu={() => {
          setOverlay('none');
          setShowCreatorDialog(true);
        }}
      />

      <CreatorRewardDialog
        open={showCreatorDialog}
        currentConfig={rewardConfig}
        onConfigUpdated={setRewardConfig}
        onPreviewPopup={previewRewardPopup}
        onClose={() => setShowCreatorDialog(false)}
      />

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

      <NearbyStopsDialog
        open={overlay === 'nearby'}
        stops={nearbyStopsQuery.data?.stops ?? []}
        isLoading={nearbyStopsQuery.isLoading}
        isFetching={nearbyStopsQuery.isFetching}
        hasLiveLondonGps={Boolean(liveGps && !gpsOutsideLondon)}
        onRefresh={() => void nearbyStopsQuery.refetch()}
        onSelectStop={openStopBoard}
        onClose={() => setOverlay('none')}
      />

      <StopDepartureBoardDialog
        open={overlay === 'stop-board'}
        board={stopBoardQuery.data}
        fallbackName={selectedStopFallbackName}
        isLoading={stopBoardQuery.isLoading}
        isFetching={stopBoardQuery.isFetching}
        isOffline={isOffline}
        updatedLabel={
          stopBoardQuery.data?.checkedAt
            ? `Live TfL board · updated ${formatClockNow(stopBoardQuery.data.checkedAt)}`
            : 'Checking live departures…'
        }
        onRefresh={() => void stopBoardQuery.refetch()}
        onRouteHere={(targetLoc) => {
          setDestination(targetLoc);
          setDestQuery(targetLoc.name);
          setOverlay('none');
          void executePlan(undefined, targetLoc);
        }}
        onClose={() => setOverlay('none')}
      />
      <RewardFloralPopup
        open={rewardPopupVisible}
        config={rewardConfig}
        reducedMotion={reducedMotion}
        onDismiss={dismissRewardPopup}
      />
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
