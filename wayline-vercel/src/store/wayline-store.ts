import { create } from 'zustand';
import { DEFAULT_PREFERENCES, DEFAULT_SETTINGS } from '@/domain/constants';
import { classifyLondonCoverage, evaluateLiveGpsProgress } from '@/domain/geo';
import {
  isRailMode,
  resolveActiveVehiclePose,
  shouldAutoEngageOnBoardChaseView,
  splitPolylineByFraction,
} from '@/domain/navigation-3d';
import { applyManualConfirmation } from '@/domain/rerouting';
import {
  EMPTY_REWARD_CONFIG,
  evaluateRewardZoneUpdate,
  type RewardLiveConfig,
} from '@/domain/reward-zone';
import { isTransitLeg } from '@/domain/scoring';
import type {
  AppSettings,
  Coordinates,
  Journey,
  JourneyHistoryEntry,
  JourneyPreferences,
  JourneyProgress,
  JourneySession,
  Location,
  ManualConfirmationAction,
  PreferenceProfile,
  RerouteResult,
  SavedPlace,
  SavedPlaceCategory,
  TransportMode,
} from '@/domain/types';
import {
  applyColorSchemeToDocument,
  clearPersistedHistory,
  clearRewardUnlockedZones,
  loadJourneyHistory,
  loadOfflineSession,
  loadRecentLocations,
  loadRewardUnlockedZones,
  loadSavedPlaces,
  loadSettings,
  persistJourneyHistory,
  persistOfflineSession,
  persistRecentLocations,
  persistRewardUnlockedZones,
  persistSavedPlaces,
  saveSettings,
} from '@/lib/persistence';

export type NavTab = 'explore' | 'disruptions' | 'saved' | 'settings';
export type ExploreScreen =
  | 'home'
  | 'search'
  | 'recommended'
  | 'active'
  | 'recovery'
  | 'completion';

export interface CompletionSummary {
  journey: Journey;
  startedAt: string;
  completedAt: string;
  actualDurationMinutes: number;
  estimatedDurationMinutes: number;
  modesUsed: TransportMode[];
}

export interface WaylineState {
  hydrated: boolean;
  isOffline: boolean;
  activeTab: NavTab;
  screen: ExploreScreen;

  // Search & Planner inputs
  origin: Location | null;
  destination: Location | null;
  preferences: JourneyPreferences;
  disambiguation: {
    originOptions: Location[];
    destinationOptions: Location[];
  } | null;
  isPlanning: boolean;
  planError: string | null;
  suggestedWiderModes: TransportMode[] | null;

  // Calculated route options
  recommendedJourney: Journey | null;
  alternativeJourneys: Journey[];
  mutedPreviousJourney: Journey | null;
  mutedPreviousProgress: JourneyProgress | null;

  // Active navigation & completion
  activeSession: JourneySession | null;
  completionSummary: CompletionSummary | null;

  // Live GPS & Map Control State (1:1 parity with Wayline Android)
  liveGps: Coordinates | null;
  liveHeadingDeg: number | null;
  gpsOutsideLondon: boolean;
  hasLocationPermission: boolean;
  customOriginOverride: boolean;
  followUser: boolean;
  recenterTick: number;
  replayTick: number;
  zoomStepTick: number;
  zoomStepDelta: number;
  previewExpanded: boolean;
  activeExpanded: boolean;
  pendingOffRouteReplan: boolean;

  // User data & settings
  savedPlaces: SavedPlace[];
  recentLocations: Location[];
  history: JourneyHistoryEntry[];
  settings: AppSettings;

  // Special British Library / E7 9DY arrival reward state
  rewardUnlockedZoneIds: string[];
  rewardActiveZoneId: string | null;
  rewardPopupVisible: boolean;
  rewardConfig: RewardLiveConfig;

  // Actions
  hydrateFromStorage: () => Promise<void>;
  setOffline: (offline: boolean) => void;
  setActiveTab: (tab: NavTab) => void;
  setScreen: (screen: ExploreScreen) => void;
  setOrigin: (origin: Location | null, manualOverride?: boolean) => void;
  setDestination: (destination: Location | null) => void;
  swapEndpoints: () => void;
  onLiveGpsCoordinate: (
    coords: Coordinates & { accuracy?: number; speedMps?: number; headingDeg?: number }
  ) => void;
  setLiveHeading: (deg: number | null) => void;
  setLocationPermission: (granted: boolean) => void;
  setCustomOriginOverride: (override: boolean) => void;
  useLiveOrigin: () => void;
  setFollowUser: (follow: boolean) => void;
  triggerRecenter: () => void;
  triggerReplay: () => void;
  stepZoom: (delta: number) => void;
  setPreviewExpanded: (expanded: boolean) => void;
  setActiveExpanded: (expanded: boolean) => void;
  clearOffRouteFlag: () => void;
  updatePreferences: (patch: Partial<JourneyPreferences>) => void;
  setProfile: (profile: PreferenceProfile) => void;
  toggleAllowedMode: (mode: TransportMode) => void;

  setPlanningState: (planning: boolean, error?: string | null) => void;
  setDisambiguation: (
    disambig: { originOptions: Location[]; destinationOptions: Location[] } | null
  ) => void;
  setPlannedResults: (params: {
    recommended: Journey | null;
    alternatives: Journey[];
    suggestedWiderModes?: TransportMode[];
    errorMessage?: string;
  }) => void;
  selectAlternativeJourney: (journey: Journey) => void;

  startActiveJourney: (useLiveLocation?: boolean) => void;
  confirmJourneyAction: (action: ManualConfirmationAction) => void;
  syncUndergroundStop: (stopIndex: number) => void;
  tickUndergroundProgress: (nowMs?: number) => void;
  setLiveLocationTracking: (enabled: boolean) => void;
  recordGpsFix: (coords: Coordinates & { accuracy: number }) => void;
  applyRerouteResult: (result: RerouteResult) => void;
  acceptRerouteAndContinue: () => void;
  revertRerouteToPrevious: () => void;
  endActiveJourney: (completed: boolean) => void;

  upsertSavedPlace: (place: {
    id?: string;
    label: string;
    category: SavedPlaceCategory;
    location: Location;
    preferredProfile?: PreferenceProfile;
  }) => void;
  removeSavedPlace: (id: string) => void;
  clearAllSavedPlaces: () => void;

  deleteHistoryEntry: (id: string) => void;
  clearAllHistory: () => Promise<void>;
  updateSettings: (patch: Partial<AppSettings>) => void;
  openRewardPopup: () => void;
  previewRewardPopup: () => void;
  dismissRewardPopup: () => void;
  setRewardConfig: (config: RewardLiveConfig) => void;
  resetRewardState: () => void;
}

function addRecent(existing: Location[], loc: Location | null): Location[] {
  if (!loc || loc.type === 'gps') return existing;
  const filtered = existing.filter(
    (item) => item.id !== loc.id && item.name.toLowerCase() !== loc.name.toLowerCase()
  );
  const updated = [loc, ...filtered].slice(0, 8);
  persistRecentLocations(updated);
  return updated;
}

export const useWaylineStore = create<WaylineState>((set, get) => ({
  hydrated: false,
  isOffline: false,
  activeTab: 'explore',
  screen: 'home',

  origin: null,
  destination: null,
  preferences: DEFAULT_PREFERENCES,
  disambiguation: null,
  isPlanning: false,
  planError: null,
  suggestedWiderModes: null,

  recommendedJourney: null,
  alternativeJourneys: [],
  mutedPreviousJourney: null,
  mutedPreviousProgress: null,

  activeSession: null,
  completionSummary: null,

  liveGps: null,
  liveHeadingDeg: null,
  gpsOutsideLondon: false,
  hasLocationPermission: false,
  customOriginOverride: false,
  followUser: true,
  recenterTick: 0,
  replayTick: 0,
  zoomStepTick: 0,
  zoomStepDelta: 0,
  previewExpanded: false,
  activeExpanded: false,
  pendingOffRouteReplan: false,

  savedPlaces: [],
  recentLocations: [],
  history: [],
  settings: DEFAULT_SETTINGS,

  rewardUnlockedZoneIds: [],
  rewardActiveZoneId: null,
  rewardPopupVisible: false,
  rewardConfig: EMPTY_REWARD_CONFIG,

  hydrateFromStorage: async () => {
    const settings = loadSettings();
    const savedPlaces = loadSavedPlaces();
    const recentLocations = loadRecentLocations();
    const rewardUnlockedZoneIds = loadRewardUnlockedZones();
    const [history, offlineSession] = await Promise.all([
      loadJourneyHistory(),
      loadOfflineSession(),
    ]);

    applyColorSchemeToDocument(settings.theme);
    const mergedUnlocked = [
      ...new Set([...rewardUnlockedZoneIds, ...get().rewardUnlockedZoneIds]),
    ];

    set({
      hydrated: true,
      settings,
      savedPlaces,
      recentLocations,
      rewardUnlockedZoneIds: mergedUnlocked,
      history,
      preferences: {
        ...DEFAULT_PREFERENCES,
        profile: settings.defaultProfile,
        stepFree: settings.defaultStepFree || settings.defaultProfile === 'step-free',
      },
      ...(offlineSession && offlineSession.isActive
        ? {
            activeSession: offlineSession,
            recommendedJourney: offlineSession.journey,
            alternativeJourneys: offlineSession.alternatives,
            origin: offlineSession.journey.origin,
            destination: offlineSession.journey.destination,
            screen: 'active' as ExploreScreen,
          }
        : {}),
    });
  },

  setOffline: (isOffline) => set({ isOffline }),

  setActiveTab: (activeTab) => set({ activeTab }),

  setScreen: (screen) => set({ screen, activeTab: 'explore' }),

  setOrigin: (origin, manualOverride) =>
    set({
      origin,
      customOriginOverride:
        manualOverride !== undefined
          ? manualOverride
          : origin !== null && origin.type !== 'gps',
      disambiguation: null,
      planError: null,
    }),

  setDestination: (destination) => set({ destination, disambiguation: null, planError: null }),

  swapEndpoints: () => {
    const { origin, destination } = get();
    set({
      origin: destination,
      destination: origin,
      customOriginOverride: true,
      disambiguation: null,
      planError: null,
    });
  },

  setLocationPermission: (hasLocationPermission) => set({ hasLocationPermission }),

  setLiveHeading: (liveHeadingDeg) => set({ liveHeadingDeg }),

  setCustomOriginOverride: (customOriginOverride) => set({ customOriginOverride }),

  useLiveOrigin: () => {
    const { liveGps, gpsOutsideLondon } = get();
    if (liveGps && !gpsOutsideLondon) {
      const gpsOrigin: Location = {
        id: `${liveGps.lat.toFixed(6)},${liveGps.lon.toFixed(6)}`,
        name: 'Current location',
        area: 'Live GPS',
        type: 'gps',
        coordinates: liveGps,
      };
      set({
        origin: gpsOrigin,
        customOriginOverride: false,
        planError: null,
      });
    } else {
      set({ customOriginOverride: false });
    }
  },

  setFollowUser: (followUser) => set({ followUser }),

  triggerRecenter: () =>
    set((s) => ({ followUser: true, recenterTick: s.recenterTick + 1 })),

  triggerReplay: () => set((s) => ({ replayTick: s.replayTick + 1 })),

  stepZoom: (delta) =>
    set((s) => ({ zoomStepDelta: delta, zoomStepTick: s.zoomStepTick + 1 })),

  setPreviewExpanded: (previewExpanded) => set({ previewExpanded }),

  setActiveExpanded: (activeExpanded) => set({ activeExpanded }),

  clearOffRouteFlag: () => set({ pendingOffRouteReplan: false }),

  onLiveGpsCoordinate: (coords) => {
    const coverage = classifyLondonCoverage(coords);
    if (coverage === 'outside') {
      set({ gpsOutsideLondon: true });
      return;
    }

    const pt: Coordinates = { lat: coords.lat, lon: coords.lon };
    const state = get();
    const rewardEval = evaluateRewardZoneUpdate({
      point: pt,
      accuracyMetres: coords.accuracy,
      unlockedZoneIds: state.rewardUnlockedZoneIds,
      popupVisible: state.rewardPopupVisible,
    });
    if (rewardEval.newlyTriggered) {
      persistRewardUnlockedZones(rewardEval.unlockedZoneIds);
    }
    const rewardPatch = {
      rewardUnlockedZoneIds: rewardEval.unlockedZoneIds,
      rewardActiveZoneId: rewardEval.activeZone?.id ?? state.rewardActiveZoneId,
      rewardPopupVisible: rewardEval.popupVisible,
    };
    const shouldAutoOrigin = !state.customOriginOverride;
    const gpsOrigin: Location = {
      id: `${pt.lat.toFixed(6)},${pt.lon.toFixed(6)}`,
      name: 'Current location',
      area: 'Live GPS',
      type: 'gps',
      coordinates: pt,
    };

    const session = state.activeSession;
    if (session?.isActive) {
      const decision = evaluateLiveGpsProgress(session.journey, session.progress, coords);
      if (decision.autoFinished) {
        set({
          liveGps: pt,
          gpsOutsideLondon: false,
          ...(shouldAutoOrigin ? { origin: gpsOrigin } : {}),
          activeSession: { ...session, progress: decision.nextProgress },
          ...rewardPatch,
        });
        get().endActiveJourney(true);
        return;
      }

      const curLeg = session.journey.legs[decision.nextProgress.currentLegIndex];
      let resolvedProgress = decision.nextProgress;
      if (curLeg && decision.nextProgress.phase === 'in_transit' && isRailMode(curLeg.mode)) {
        const nowMs = Date.now();
        const pose = resolveActiveVehiclePose({
          leg: curLeg,
          progress: decision.nextProgress,
          liveGps: pt,
          liveGpsAccuracyM: coords.accuracy ?? null,
          liveGpsTimestampMs: decision.nextProgress.lastKnownGps?.timestamp ?? nowMs,
          nowMs,
        });
        if (pose?.source === 'estimated_underground') {
          const split = splitPolylineByFraction(curLeg.geometry.coordinates, pose.fraction);
          resolvedProgress = {
            ...session.progress,
            lastKnownGps: decision.nextProgress.lastKnownGps,
            snappedPoint: split?.snapped ?? pose.point,
            travelledLegCoords: split?.travelled ?? session.progress.travelledLegCoords,
            remainingLegCoords: split?.remaining ?? session.progress.remainingLegCoords,
            legProgressFraction: pose.fraction,
            liveRemainingStops: pose.remainingStops ?? session.progress.liveRemainingStops,
            positionSource: 'estimated_underground',
          };
        } else {
          resolvedProgress = { ...decision.nextProgress, positionSource: 'gps' };
        }
      } else {
        resolvedProgress = {
          ...decision.nextProgress,
          positionSource:
            coords.accuracy !== undefined && coords.accuracy > 45
              ? session.progress.positionSource
              : 'gps',
        };
      }

      const updatedSession: JourneySession = {
        ...session,
        useLiveLocation: true,
        progress: resolvedProgress,
      };
      void persistOfflineSession(updatedSession);
      const engageChase = curLeg
        ? shouldAutoEngageOnBoardChaseView(
            session.progress.phase,
            resolvedProgress.phase,
            curLeg.mode
          )
        : false;
      const nextSettings =
        engageChase && state.settings.mapMode !== '3d'
          ? { ...state.settings, mapMode: '3d' as const }
          : state.settings;
      if (nextSettings !== state.settings) {
        saveSettings(nextSettings);
      }
      set({
        liveGps: pt,
        gpsOutsideLondon: false,
        ...(shouldAutoOrigin ? { origin: gpsOrigin } : {}),
        activeSession: updatedSession,
        pendingOffRouteReplan: decision.triggerOffRouteReplan || state.pendingOffRouteReplan,
        ...rewardPatch,
        ...(engageChase
          ? {
              followUser: true,
              activeExpanded: false,
              recenterTick: state.recenterTick + 1,
              settings: nextSettings,
            }
          : {}),
      });
      return;
    }

    set({
      liveGps: pt,
      gpsOutsideLondon: false,
      ...(shouldAutoOrigin ? { origin: gpsOrigin } : {}),
      ...rewardPatch,
    });
  },

  updatePreferences: (patch) =>
    set((state) => ({
      preferences: { ...state.preferences, ...patch },
      planError: null,
    })),

  setProfile: (profile) =>
    set((state) => ({
      preferences: {
        ...state.preferences,
        profile,
        stepFree: profile === 'step-free',
        allowedModes: profile === 'bus-only' ? ['public-bus'] : [],
      },
      planError: null,
    })),

  toggleAllowedMode: (mode) =>
    set((state) => {
      const exists = state.preferences.allowedModes.includes(mode);
      const nextModes = exists
        ? state.preferences.allowedModes.filter((m) => m !== mode)
        : [...state.preferences.allowedModes, mode];
      const nextProfile: PreferenceProfile =
        nextModes.length === 1 && nextModes[0] === 'public-bus'
          ? 'bus-only'
          : state.preferences.profile === 'bus-only'
            ? 'fastest'
            : state.preferences.profile;
      return {
        preferences: {
          ...state.preferences,
          profile: nextProfile,
          allowedModes: nextModes,
        },
      };
    }),

  setPlanningState: (isPlanning, planError = null) =>
    set({ isPlanning, ...(planError !== undefined ? { planError } : {}) }),

  setDisambiguation: (disambiguation) =>
    set({
      disambiguation,
      isPlanning: false,
      screen: 'search',
    }),

  setPlannedResults: ({ recommended, alternatives, suggestedWiderModes, errorMessage }) => {
    const state = get();
    let updatedRecent = state.recentLocations;
    if (recommended) {
      updatedRecent = addRecent(addRecent(updatedRecent, recommended.destination), recommended.origin);
    }

    // Record planned journey in local history if retainHistory is enabled
    let nextHistory = state.history;
    if (recommended && state.settings.retainHistory) {
      const modes = [
        ...new Set(recommended.legs.filter(isTransitLeg).map((l) => l.mode)),
      ];
      const entry: JourneyHistoryEntry = {
        id: `hist-${Date.now()}`,
        origin:
          recommended.origin.type === 'gps'
            ? { id: 'gps', name: 'Nearby starting location', type: 'address' }
            : recommended.origin,
        destination: recommended.destination,
        date: new Date().toISOString(),
        modes: modes.length ? modes : ['walking'],
        preferenceProfile: state.preferences.profile,
        estimatedDurationMinutes: recommended.estimatedDurationMinutes,
        status: 'planned',
      };
      nextHistory = [
        entry,
        ...state.history.filter(
          (h) =>
            !(
              h.origin.name === entry.origin.name &&
              h.destination.name === entry.destination.name &&
              Date.now() - Date.parse(h.date) < 120_000
            )
        ),
      ].slice(0, 30);
      void persistJourneyHistory(nextHistory);
    }

    set({
      isPlanning: false,
      disambiguation: null,
      recommendedJourney: recommended,
      alternativeJourneys: alternatives,
      mutedPreviousJourney: null,
      suggestedWiderModes: suggestedWiderModes ?? null,
      planError: recommended ? null : errorMessage || 'No suitable routes found.',
      recentLocations: updatedRecent,
      history: nextHistory,
      screen: recommended ? 'recommended' : state.screen,
      activeTab: 'explore',
    });
  },

  selectAlternativeJourney: (journey) => {
    const { recommendedJourney, alternativeJourneys, activeSession } = get();
    const pool = [
      ...(recommendedJourney ? [recommendedJourney] : []),
      ...alternativeJourneys,
    ];
    const remaining = pool.filter((item) => item.id !== journey.id);
    if (activeSession?.isActive) {
      const firstLeg = journey.legs[0];
      const updatedSession: JourneySession = {
        ...activeSession,
        journey,
        alternatives: remaining,
        progress: {
          currentLegIndex: 0,
          phase: firstLeg?.mode === 'walking' ? 'walking_leg' : 'wait_to_board',
          completedLegIndices: [],
          startedAt: activeSession.progress.startedAt,
          confirmations: activeSession.progress.confirmations,
          lastKnownGps: activeSession.progress.lastKnownGps,
          offRouteStrikes: 0,
        },
        activeRerouteAlert: null,
      };
      void persistOfflineSession(updatedSession);
      set({
        activeSession: updatedSession,
        recommendedJourney: journey,
        alternativeJourneys: remaining,
        mutedPreviousJourney: activeSession.journey,
        mutedPreviousProgress: activeSession.progress,
        screen: 'active',
      });
      return;
    }
    set({
      recommendedJourney: journey,
      alternativeJourneys: remaining,
      mutedPreviousJourney: null,
      screen: 'recommended',
    });
  },

  startActiveJourney: (useLiveLocation) => {
    const state = get();
    const journey = state.recommendedJourney;
    if (!journey) return;

    const firstLeg = journey.legs[0];
    const initialPhase =
      firstLeg?.mode === 'walking' ? 'walking_leg' : 'wait_to_board';
    const startedAt = new Date().toISOString();

    const session: JourneySession = {
      id: `session-${Date.now()}`,
      journey,
      alternatives: state.alternativeJourneys,
      preferences: state.preferences,
      progress: {
        currentLegIndex: 0,
        phase: initialPhase,
        completedLegIndices: [],
        lastConfirmedStop: journey.origin.type !== 'gps' ? journey.origin : undefined,
        startedAt,
        confirmations: [],
      },
      isActive: true,
      useLiveLocation:
        useLiveLocation ??
        (state.settings.locationEnabled && journey.origin.type === 'gps'),
      lastCheckedAt: journey.freshness?.fetchedAt || startedAt,
      lastReroutedAt: null,
      activeRerouteAlert: null,
    };

    void persistOfflineSession(session);

    set({
      activeSession: session,
      mutedPreviousJourney: null,
      screen: 'active',
      activeTab: 'explore',
    });
  },

  confirmJourneyAction: (action) => {
    const state = get();
    const session = state.activeSession;
    if (!session) return;

    const nextProgress = applyManualConfirmation(
      session.journey,
      session.progress,
      action
    );

    if (nextProgress.phase === 'completed') {
      get().endActiveJourney(true);
      return;
    }

    const updatedSession: JourneySession = {
      ...session,
      progress: nextProgress,
    };
    void persistOfflineSession(updatedSession);
    const nextLeg = session.journey.legs[nextProgress.currentLegIndex];
    const engageChase = nextLeg
      ? shouldAutoEngageOnBoardChaseView(
          session.progress.phase,
          nextProgress.phase,
          nextLeg.mode
        )
      : false;
    const nextSettings =
      engageChase && state.settings.mapMode !== '3d'
        ? { ...state.settings, mapMode: '3d' as const }
        : state.settings;
    if (nextSettings !== state.settings) {
      saveSettings(nextSettings);
    }
    set({
      activeSession: updatedSession,
      ...(engageChase
        ? {
            followUser: true,
            activeExpanded: false,
            recenterTick: state.recenterTick + 1,
            settings: nextSettings,
          }
        : {}),
    });
  },

  syncUndergroundStop: (stopIndex) => {
    const state = get();
    const session = state.activeSession;
    if (!session?.isActive) return;
    const leg = session.journey.legs[session.progress.currentLegIndex];
    if (!leg || session.progress.phase !== 'in_transit' || !isRailMode(leg.mode)) return;
    if (stopIndex < 0 || stopIndex >= leg.intermediateStops.length) return;

    const nowMs = Date.now();
    const anchoredProgress = {
      ...session.progress,
      confirmedStopIndex: stopIndex,
      confirmedStopAt: nowMs,
      legBoardedAt: session.progress.legBoardedAt ?? nowMs,
    };
    const pose = resolveActiveVehiclePose({
      leg,
      progress: anchoredProgress,
      liveGps: null,
      nowMs,
    });
    if (!pose) return;

    const split = splitPolylineByFraction(leg.geometry.coordinates, pose.fraction);
    const updatedSession: JourneySession = {
      ...session,
      progress: {
        ...anchoredProgress,
        snappedPoint: split?.snapped ?? pose.point,
        travelledLegCoords: split?.travelled,
        remainingLegCoords: split?.remaining,
        legProgressFraction: pose.fraction,
        liveRemainingStops: pose.remainingStops ?? undefined,
        positionSource: pose.source,
      },
    };
    void persistOfflineSession(updatedSession);
    set({ activeSession: updatedSession });
  },

  tickUndergroundProgress: (nowMs = Date.now()) => {
    const state = get();
    const session = state.activeSession;
    if (!session?.isActive) return;
    const leg = session.journey.legs[session.progress.currentLegIndex];
    if (!leg || session.progress.phase !== 'in_transit' || !isRailMode(leg.mode)) return;

    const lastGps = session.progress.lastKnownGps;
    const pose = resolveActiveVehiclePose({
      leg,
      progress: session.progress,
      liveGps: state.liveGps ?? (lastGps ? { lat: lastGps.lat, lon: lastGps.lon } : null),
      liveGpsAccuracyM: lastGps?.accuracy ?? null,
      liveGpsTimestampMs: lastGps?.timestamp ?? null,
      nowMs,
    });
    if (!pose || pose.source !== 'estimated_underground') {
      if (pose?.source === 'gps' && session.progress.positionSource !== 'gps') {
        set({
          activeSession: {
            ...session,
            progress: { ...session.progress, positionSource: 'gps' },
          },
        });
      }
      return;
    }

    const split = splitPolylineByFraction(leg.geometry.coordinates, pose.fraction);
    const updatedSession: JourneySession = {
      ...session,
      progress: {
        ...session.progress,
        snappedPoint: split?.snapped ?? pose.point,
        travelledLegCoords: split?.travelled,
        remainingLegCoords: split?.remaining,
        legProgressFraction: pose.fraction,
        liveRemainingStops: pose.remainingStops ?? undefined,
        positionSource: 'estimated_underground',
      },
    };
    set({ activeSession: updatedSession });
  },

  setLiveLocationTracking: (enabled) => {
    const session = get().activeSession;
    if (!session) return;
    const updated: JourneySession = {
      ...session,
      useLiveLocation: enabled,
      progress: enabled
        ? session.progress
        : { ...session.progress, lastKnownGps: undefined },
    };
    void persistOfflineSession(updated);
    set({ activeSession: updated });
  },

  recordGpsFix: (coords) => {
    const session = get().activeSession;
    if (!session || !session.useLiveLocation) return;
    set({
      activeSession: {
        ...session,
        progress: {
          ...session.progress,
          lastKnownGps: {
            lat: coords.lat,
            lon: coords.lon,
            accuracy: coords.accuracy,
            timestamp: Date.now(),
          },
        },
      },
    });
  },

  applyRerouteResult: (result) => {
    const state = get();
    const session = state.activeSession;
    if (!session) return;

    const replacement = result.replacementJourney;
    const firstLeg = replacement?.legs[0];
    // Always preserve the real active journey (with full geometry) rather than an empty synthetic fallback
    const preservedPreviousJourney =
      (session.journey.geometry?.coordinates?.length ?? 0) > 0
        ? session.journey
        : result.previousJourney;
    const preservedPreviousProgress: JourneyProgress = { ...session.progress };

    const resetProgress: JourneyProgress = replacement
      ? {
          currentLegIndex: 0,
          phase: firstLeg?.mode === 'walking' ? 'walking_leg' : 'wait_to_board',
          completedLegIndices: [],
          startedAt: session.progress.startedAt,
          confirmations: session.progress.confirmations,
          lastKnownGps: session.progress.lastKnownGps,
          offRouteStrikes: 0,
        }
      : session.progress;

    const updatedSession: JourneySession = {
      ...session,
      journey: replacement || session.journey,
      progress: resetProgress,
      lastCheckedAt: result.occurredAt,
      lastReroutedAt: result.occurredAt,
      activeRerouteAlert: result,
    };

    void persistOfflineSession(updatedSession);

    set({
      activeSession: updatedSession,
      recommendedJourney: replacement || state.recommendedJourney,
      mutedPreviousJourney: preservedPreviousJourney,
      mutedPreviousProgress: preservedPreviousProgress,
      screen: 'recovery',
      activeTab: 'explore',
    });
  },

  acceptRerouteAndContinue: () => {
    const session = get().activeSession;
    if (!session) {
      set({ screen: 'home' });
      return;
    }
    const updatedSession: JourneySession = {
      ...session,
      activeRerouteAlert: null,
    };
    void persistOfflineSession(updatedSession);
    set({
      activeSession: updatedSession,
      mutedPreviousJourney: null,
      mutedPreviousProgress: null,
      screen: 'active',
    });
  },

  revertRerouteToPrevious: () => {
    const { activeSession, mutedPreviousJourney, mutedPreviousProgress } = get();
    if (!activeSession || !mutedPreviousJourney) {
      get().acceptRerouteAndContinue();
      return;
    }
    const updatedSession: JourneySession = {
      ...activeSession,
      journey: mutedPreviousJourney,
      progress: mutedPreviousProgress || activeSession.progress,
      activeRerouteAlert: null,
    };
    void persistOfflineSession(updatedSession);
    set({
      activeSession: updatedSession,
      recommendedJourney: mutedPreviousJourney,
      mutedPreviousJourney: null,
      mutedPreviousProgress: null,
      screen: 'active',
    });
  },

  endActiveJourney: (completed) => {
    const state = get();
    const session = state.activeSession;
    void persistOfflineSession(null);

    if (!session) {
      set({ screen: 'home' });
      return;
    }

    const completedAt = new Date().toISOString();
    const elapsedMins = Math.max(
      1,
      Math.round((Date.parse(completedAt) - Date.parse(session.progress.startedAt)) / 60_000)
    );
    const modesUsed = [
      ...new Set(session.journey.legs.filter(isTransitLeg).map((l) => l.mode)),
    ];

    let nextHistory = state.history;
    if (state.settings.retainHistory) {
      const updatedEntry: JourneyHistoryEntry = {
        id: `hist-${Date.now()}`,
        origin:
          session.journey.origin.type === 'gps'
            ? { id: 'gps', name: 'Nearby starting location', type: 'address' }
            : session.journey.origin,
        destination: session.journey.destination,
        date: completedAt,
        modes: modesUsed.length ? modesUsed : ['walking'],
        preferenceProfile: session.preferences.profile,
        estimatedDurationMinutes: session.journey.estimatedDurationMinutes,
        actualDurationMinutes: completed ? elapsedMins : undefined,
        status: completed ? 'completed' : 'abandoned',
      };
      nextHistory = [updatedEntry, ...state.history.slice(0, 29)];
      void persistJourneyHistory(nextHistory);
    }

    set({
      activeSession: null,
      mutedPreviousJourney: null,
      mutedPreviousProgress: null,
      history: nextHistory,
      completionSummary: completed
        ? {
            journey: session.journey,
            startedAt: session.progress.startedAt,
            completedAt,
            actualDurationMinutes: elapsedMins,
            estimatedDurationMinutes: session.journey.estimatedDurationMinutes,
            modesUsed: modesUsed.length ? modesUsed : ['walking'],
          }
        : null,
      screen: completed ? 'completion' : 'recommended',
      activeTab: 'explore',
    });
  },

  upsertSavedPlace: ({ id, label, category, location, preferredProfile }) => {
    const state = get();
    // Singleton categories ('home', 'university', 'work') replace any existing entry of that category
    const filtered = state.savedPlaces.filter((p) => {
      if (id && p.id === id) return false;
      if (category !== 'custom' && p.category === category) return false;
      return true;
    });
    const nextPlace: SavedPlace = {
      id: id || `place-${Date.now()}`,
      label: label.trim() || location.name,
      category,
      location: { ...location, type: 'saved' },
      preferredProfile,
      createdAt: new Date().toISOString(),
    };
    const next = [nextPlace, ...filtered];
    persistSavedPlaces(next);
    set({ savedPlaces: next });
  },

  removeSavedPlace: (id) => {
    const next = get().savedPlaces.filter((p) => p.id !== id);
    persistSavedPlaces(next);
    set({ savedPlaces: next });
  },

  clearAllSavedPlaces: () => {
    persistSavedPlaces([]);
    set({ savedPlaces: [], recentLocations: [] });
    persistRecentLocations([]);
  },

  deleteHistoryEntry: (id) => {
    const next = get().history.filter((h) => h.id !== id);
    void persistJourneyHistory(next);
    set({ history: next });
  },

  clearAllHistory: async () => {
    await clearPersistedHistory();
    set({ history: [] });
  },

  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveSettings(next);
    set((state) => ({
      settings: next,
      preferences: {
        ...state.preferences,
        ...(patch.defaultProfile ? { profile: patch.defaultProfile } : {}),
        ...(patch.defaultStepFree !== undefined ? { stepFree: patch.defaultStepFree } : {}),
      },
    }));
  },

  openRewardPopup: () =>
    set((state) =>
      state.rewardUnlockedZoneIds.length > 0 ? { rewardPopupVisible: true } : state
    ),

  previewRewardPopup: () => set({ rewardPopupVisible: true }),

  dismissRewardPopup: () => set({ rewardPopupVisible: false }),

  setRewardConfig: (rewardConfig) => set({ rewardConfig }),

  resetRewardState: () => {
    clearRewardUnlockedZones();
    set({
      rewardUnlockedZoneIds: [],
      rewardActiveZoneId: null,
      rewardPopupVisible: false,
    });
  },
}));
