import { describe, expect, it } from 'vitest';
import { evaluateLiveGpsProgress } from '@/domain/geo';
import {
  buildExtrusionScene,
  computeChaseCamera,
  dampBearingDeg,
  isRailMode,
  projectStopFractionOnLeg,
  resolveActiveVehiclePose,
  samplePolylineAtDistance,
  samplePolylineByFraction,
  shouldAutoEngageOnBoardChaseView,
  shouldUseXRayMode,
} from '@/domain/navigation-3d';
import { applyManualConfirmation } from '@/domain/rerouting';
import type { Journey, JourneyLeg, JourneyProgress } from '@/domain/types';
import { useWaylineStore } from '@/store/wayline-store';

function makeLeg(overrides: Partial<JourneyLeg> = {}): JourneyLeg {
  return {
    id: 'leg-tube-1',
    mode: 'tube',
    startLocation: {
      id: '940GZZLUVIC',
      name: 'Victoria',
      type: 'station',
      coordinates: { lat: 51.4965, lon: -0.1447 },
    },
    endLocation: {
      id: '940GZZLUKSX',
      name: "King's Cross",
      type: 'station',
      coordinates: { lat: 51.5308, lon: -0.1238 },
    },
    boardingStop: {
      id: '940GZZLUVIC',
      name: 'Victoria',
      coordinates: { lat: 51.4965, lon: -0.1447 },
      modes: ['tube'],
      lines: ['victoria'],
    },
    alightingStop: {
      id: '940GZZLUKSX',
      name: "King's Cross",
      coordinates: { lat: 51.5308, lon: -0.1238 },
      modes: ['tube'],
      lines: ['victoria'],
    },
    boardingStopId: '940GZZLUVIC',
    alightingStopId: '940GZZLUKSX',
    intermediateStops: [
      {
        id: '940GZZLUOXC',
        name: 'Oxford Circus',
        coordinates: { lat: 51.5152, lon: -0.1419 },
        modes: ['tube'],
        lines: ['victoria'],
      },
      {
        id: '940GZZLUWRR',
        name: 'Warren Street',
        coordinates: { lat: 51.5246, lon: -0.1381 },
        modes: ['tube'],
        lines: ['victoria'],
      },
    ],
    serviceId: 'victoria',
    serviceName: 'Victoria',
    lineColour: '#0098D8',
    direction: 'outbound',
    instructionSummary: 'Victoria line towards Walthamstow Central',
    detailedSteps: [],
    departureTime: '2026-12-24T09:00:00Z',
    arrivalTime: '2026-12-24T09:10:00Z',
    estimatedDurationMinutes: 10,
    geometry: {
      type: 'LineString',
      coordinates: [
        [-0.1447, 51.4965],
        [-0.1428, 51.5067],
        [-0.1419, 51.5152],
        [-0.1381, 51.5246],
        [-0.1238, 51.5308],
      ],
    },
    disruptions: [],
    obstacles: [],
    isBlocked: false,
    ...overrides,
  };
}

describe('Mode-Aware 3D Navigation Geometry, Vehicles & Chase Camera', () => {
  it('handles empty or 1-point polylines safely without NaN', () => {
    expect(samplePolylineAtDistance([], 10)).toBeNull();
    expect(samplePolylineAtDistance([[-0.12, 51.51]], 10)).toBeNull();
    expect(samplePolylineByFraction([], 0.5)).toBeNull();
    expect(samplePolylineByFraction([[-0.12, 51.51]], 0.5)).toBeNull();
  });

  it('takes shortest angular path across 355° <-> 5° wraparound and respects 4° deadzone', () => {
    const cw = dampBearingDeg(355, 5, 0.2, 4);
    expect(cw).toBeCloseTo(357, 1);

    const ccw = dampBearingDeg(5, 355, 0.2, 4);
    expect(ccw).toBeCloseTo(3, 1);

    // Within 4° deadzone -> stays locked
    expect(dampBearingDeg(120, 123, 0.2, 4)).toBe(120);
    // Null current -> snaps directly
    expect(dampBearingDeg(null, 275, 0.2, 4)).toBe(275);
  });

  it('builds 3 articulated train carriages that bend independently around an L-shaped Tube curve and stays safe on short <48m polylines', () => {
    // 60m east, then 60m north around Central London
    const lCurve: [number, number][] = [
      [-0.13, 51.51],
      [-0.12913, 51.51], // ~60m east
      [-0.12913, 51.51054], // ~60m north
    ];
    const leg = makeLeg({
      geometry: { type: 'LineString', coordinates: lCurve },
    });
    const pose = samplePolylineAtDistance(lCurve, 80)!;
    expect(pose).not.toBeNull();

    const scene = buildExtrusionScene({
      leg,
      pose: {
        ...pose,
        source: 'estimated_underground',
        nextStopIndex: 0,
        nextStopName: 'Oxford Circus',
        remainingStops: 2,
      },
      phase: 'in_transit',
      is3D: true,
      isDark: true,
    });

    const bodies = scene.vehicles.features.filter((f) => f.properties?.part === 'train-body');
    expect(bodies).toHaveLength(3);
    const headings = bodies.map((f) => f.properties?.bearingDeg as number);
    // Lead car is heading ~0° (North), trailing car is still on eastbound segment (~90° East)
    expect(Math.abs(headings[0] - headings[2])).toBeGreaterThan(45);
    // Every vertex must be finite valid WGS84
    for (const feat of scene.vehicles.features) {
      const ring = (feat.geometry as GeoJSON.Polygon).coordinates[0];
      for (const [lon, lat] of ring) {
        expect(Number.isFinite(lon)).toBe(true);
        expect(Number.isFinite(lat)).toBe(true);
      }
    }

    // Short 25m polyline -> clamps cleanly without NaN
    const shortLine: [number, number][] = [
      [-0.13, 51.51],
      [-0.12964, 51.51],
    ];
    const shortPose = samplePolylineByFraction(shortLine, 0.5)!;
    const shortScene = buildExtrusionScene({
      leg: makeLeg({ geometry: { type: 'LineString', coordinates: shortLine } }),
      pose: {
        ...shortPose,
        source: 'estimated_underground',
        nextStopIndex: null,
        nextStopName: null,
        remainingStops: 1,
      },
      phase: 'in_transit',
      is3D: true,
      isDark: true,
    });
    expect(shortScene.vehicles.features.length).toBeGreaterThan(0);
    for (const feat of shortScene.vehicles.features) {
      const ring = (feat.geometry as GeoJSON.Polygon).coordinates[0];
      for (const [lon, lat] of ring) {
        expect(Number.isFinite(lon)).toBe(true);
        expect(Number.isFinite(lat)).toBe(true);
      }
    }
  });

  it('builds multi-deck London double-decker bus extrusions (lower/upper deck, windows, roof, nose, shadow)', () => {
    const busLeg = makeLeg({
      mode: 'public-bus',
      serviceId: '25',
      serviceName: '25',
      lineColour: '#E1251B',
    });
    const pose = samplePolylineByFraction(busLeg.geometry.coordinates, 0.4)!;
    const scene = buildExtrusionScene({
      leg: busLeg,
      pose: {
        ...pose,
        source: 'gps',
        nextStopIndex: 0,
        nextStopName: 'Stop B',
        remainingStops: 2,
      },
      phase: 'in_transit',
      is3D: true,
      isDark: true,
    });

    expect(scene.shadows.features).toHaveLength(1);
    expect(scene.vehicles.features.length).toBeGreaterThanOrEqual(6);
    const maxHeight = Math.max(
      ...scene.vehicles.features.map((f) => Number(f.properties?.height ?? 0))
    );
    expect(maxHeight).toBeCloseTo(4.7, 2);
    const colors = scene.vehicles.features.map((f) => String(f.properties?.color));
    expect(colors).toContain('#DC241F');
    expect(colors).toContain('#E1251B');
  });

  it('uses the unified 60° rear-top 3D chase camera (zoom 16.6, pitch 60°, lead 52m) by default when on board any bus, Tube, or train', () => {
    const basePose = {
      point: { lat: 51.5152, lon: -0.1419 },
      bearingDeg: 45,
      fraction: 0.4,
      distanceFromStartM: 1200,
      totalLengthM: 3000,
      source: 'gps' as const,
      nextStopIndex: 0,
      nextStopName: 'Oxford Circus',
      remainingStops: 2,
    };

    const walkCam = computeChaseCamera({
      pose: basePose,
      mode: 'walking',
      phase: 'walking_leg',
      is3D: true,
      compassHeadingDeg: 45,
      previousBearingDeg: null,
    });
    expect(walkCam.pitch).toBe(58);
    expect(walkCam.zoom).toBe(17.4);
    expect(walkCam.leadMetres).toBe(24);

    // Every transit mode on board (Bus, Tube, Elizabeth, Overground, DLR, Tram, Rail) shares the exact rear-top 3D chase view
    const transitModes = [
      'public-bus',
      'tube',
      'elizabeth-line',
      'overground',
      'dlr',
      'tram',
      'train',
    ] as const;
    for (const mode of transitModes) {
      const cam = computeChaseCamera({
        pose: {
          ...basePose,
          source: mode === 'public-bus' ? 'gps' : 'estimated_underground',
        },
        mode,
        phase: 'in_transit',
        is3D: true,
        previousBearingDeg: null,
      });
      expect(cam.pitch).toBe(60);
      expect(cam.zoom).toBe(16.6);
      expect(cam.leadMetres).toBe(52);
      expect(cam.bearing).toBe(45);
    }

    const waitCam = computeChaseCamera({
      pose: basePose,
      mode: 'public-bus',
      phase: 'wait_to_board',
      is3D: true,
      previousBearingDeg: null,
    });
    expect(waitCam.pitch).toBe(54);
    expect(waitCam.zoom).toBe(16.8);

    const flat2DCam = computeChaseCamera({
      pose: basePose,
      mode: 'public-bus',
      phase: 'in_transit',
      is3D: false,
      previousBearingDeg: null,
    });
    expect(flat2DCam.pitch).toBe(0);
    expect(flat2DCam.bearing).toBe(0);
    expect(flat2DCam.leadMetres).toBe(0);

    // Auto-engage helper fires strictly when entering in_transit on any bus/train (not walking or already on board)
    expect(shouldAutoEngageOnBoardChaseView('wait_to_board', 'in_transit', 'public-bus')).toBe(true);
    expect(shouldAutoEngageOnBoardChaseView('wait_to_board', 'in_transit', 'tube')).toBe(true);
    expect(shouldAutoEngageOnBoardChaseView('walk_to_stop', 'in_transit', 'elizabeth-line')).toBe(true);
    expect(shouldAutoEngageOnBoardChaseView('in_transit', 'in_transit', 'tube')).toBe(false);
    expect(shouldAutoEngageOnBoardChaseView('walking_leg', 'walking_leg', 'walking')).toBe(false);
  });

  it('auto-engages default 3D chase follow view when boarding a bus or train in WaylineStore', () => {
    const leg = makeLeg({ mode: 'tube' });
    const journey: Journey = {
      id: 'j-board-chase',
      origin: leg.startLocation,
      destination: leg.endLocation,
      departureTime: leg.departureTime,
      estimatedArrivalTime: leg.arrivalTime,
      estimatedDurationMinutes: 10,
      walkingDurationMinutes: 0,
      walkingDistanceMetres: 0,
      changesCount: 0,
      legs: [leg],
      geometry: leg.geometry,
      disruptions: [],
      recommendationReasons: ['Fastest'],
      primaryReason: 'Fastest',
      score: 10,
      isBlocked: false,
      hasUncertainStops: false,
      stepFreeCompliant: true,
      accessibilityNotes: [],
      freshness: {
        fetchedAt: '2026-12-25T01:00:00Z',
        lineStatusCheckedAt: '2026-12-25T01:00:00Z',
        stopStatusCheckedAt: '2026-12-25T01:00:00Z',
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };

    const store = useWaylineStore.getState();
    store.setPlannedResults({ recommended: journey, alternatives: [] });
    store.startActiveJourney(false);
    // Simulate user panning away, expanding sheet, and switching to 2D while waiting at the platform
    useWaylineStore.setState((s) => ({
      followUser: false,
      activeExpanded: true,
      settings: { ...s.settings, mapMode: '2d' },
    }));
    const prevTick = useWaylineStore.getState().recenterTick;

    // Tap "On board" -> must engage 3D rear-top chase default cleanly
    useWaylineStore.getState().confirmJourneyAction('boarded_service');
    const after = useWaylineStore.getState();
    expect(after.activeSession?.progress.phase).toBe('in_transit');
    expect(after.followUser).toBe(true);
    expect(after.activeExpanded).toBe(false);
    expect(after.settings.mapMode).toBe('3d');
    expect(after.recenterTick).toBeGreaterThan(prevTick);
  });

  it('uses real GPS on rail only when accurate (<=45m), fresh (<=20s), and in-corridor (<=180m); falls back to honest underground estimate clamped to [0.03, 0.96]', () => {
    const leg = makeLeg();
    const boardedAt = 1_700_000_000_000;
    const baseProgress: JourneyProgress = {
      currentLegIndex: 0,
      phase: 'in_transit',
      completedLegIndices: [],
      startedAt: new Date(boardedAt).toISOString(),
      legBoardedAt: boardedAt,
      confirmations: [],
    };

    // 1. Fresh, accurate, on-corridor GPS -> source === 'gps'
    const gpsPose = resolveActiveVehiclePose({
      leg,
      progress: baseProgress,
      liveGps: { lat: 51.5152, lon: -0.1419 },
      liveGpsAccuracyM: 12,
      liveGpsTimestampMs: boardedAt + 60_000,
      nowMs: boardedAt + 65_000,
    })!;
    expect(gpsPose.source).toBe('gps');
    expect(gpsPose.fraction).toBeGreaterThan(0.35);

    // 2. Stale (>20s), inaccurate (>45m), or far off-corridor (>180m) GPS -> estimated_underground
    const stalePose = resolveActiveVehiclePose({
      leg,
      progress: baseProgress,
      liveGps: { lat: 51.5152, lon: -0.1419 },
      liveGpsAccuracyM: 12,
      liveGpsTimestampMs: boardedAt,
      nowMs: boardedAt + 35_000,
    })!;
    expect(stalePose.source).toBe('estimated_underground');

    const noisyPose = resolveActiveVehiclePose({
      leg,
      progress: baseProgress,
      liveGps: { lat: 51.5152, lon: -0.1419 },
      liveGpsAccuracyM: 65,
      liveGpsTimestampMs: boardedAt + 60_000,
      nowMs: boardedAt + 65_000,
    })!;
    expect(noisyPose.source).toBe('estimated_underground');

    const offCorridorPose = resolveActiveVehiclePose({
      leg,
      progress: baseProgress,
      liveGps: { lat: 51.5152, lon: -0.135 }, // ~480m away from corridor
      liveGpsAccuracyM: 10,
      liveGpsTimestampMs: boardedAt + 60_000,
      nowMs: boardedAt + 65_000,
    })!;
    expect(offCorridorPose.source).toBe('estimated_underground');

    // 3. Overtime (999% elapsed) -> clamped strictly to 0.96 (never auto-alights!)
    const overtimePose = resolveActiveVehiclePose({
      leg,
      progress: baseProgress,
      liveGps: null,
      nowMs: boardedAt + 60 * 60_000,
    })!;
    expect(overtimePose.source).toBe('estimated_underground');
    expect(overtimePose.fraction).toBeCloseTo(0.96, 4);

    // 4. Tap-to-sync re-anchors fraction from confirmed intermediate stop forward
    const stop1Frac = projectStopFractionOnLeg(leg, 1);
    const syncedPose = resolveActiveVehiclePose({
      leg,
      progress: {
        ...baseProgress,
        confirmedStopIndex: 1,
        confirmedStopAt: boardedAt + 120_000,
      },
      liveGps: null,
      nowMs: boardedAt + 120_000,
    })!;
    expect(syncedPose.source).toBe('estimated_underground');
    expect(syncedPose.fraction).toBeCloseTo(stop1Frac, 2);
  });

  it('enforces X-Ray trigger matrix strictly', () => {
    expect(isRailMode('tube')).toBe(true);
    expect(isRailMode('public-bus')).toBe(false);
    expect(shouldUseXRayMode({ is3D: true, phase: 'in_transit', mode: 'tube', source: 'gps' })).toBe(true);
    expect(shouldUseXRayMode({ is3D: true, phase: 'in_transit', mode: 'elizabeth-line', source: 'gps' })).toBe(true);
    expect(shouldUseXRayMode({ is3D: true, phase: 'in_transit', mode: 'overground', source: 'gps' })).toBe(false);
    expect(shouldUseXRayMode({ is3D: true, phase: 'in_transit', mode: 'overground', source: 'estimated_underground' })).toBe(true);
    expect(shouldUseXRayMode({ is3D: true, phase: 'wait_to_board', mode: 'tube', source: 'estimated_underground' })).toBe(false);
    expect(shouldUseXRayMode({ is3D: false, phase: 'in_transit', mode: 'tube', source: 'estimated_underground' })).toBe(false);
  });

  it('renders 3D station pillars only for stations with real coordinates (never fabricating missing stops)', () => {
    const leg = makeLeg({
      intermediateStops: [
        {
          id: '940GZZLUOXC',
          name: 'Oxford Circus',
          coordinates: { lat: 51.5152, lon: -0.1419 },
          modes: ['tube'],
          lines: ['victoria'],
        },
        {
          id: '940GZZLUWRR',
          name: 'Warren Street',
          // coordinates intentionally omitted!
          modes: ['tube'],
          lines: ['victoria'],
        },
      ],
    });
    const pose = samplePolylineByFraction(leg.geometry.coordinates, 0.2)!;
    const scene = buildExtrusionScene({
      leg,
      pose: {
        ...pose,
        source: 'estimated_underground',
        nextStopIndex: 0,
        nextStopName: 'Oxford Circus',
        remainingStops: 3,
      },
      phase: 'in_transit',
      is3D: true,
      isDark: true,
    });

    // Located stations: boarding (1) + Oxford Circus (1 base + 1 white cap since it's next) + alighting (1 green) = 4 features
    const pillarBases = scene.stations.features.filter((f) => f.properties?.part === 'station-pillar');
    expect(pillarBases).toHaveLength(3); // boarding + Oxford Circus + alighting (Warren Street skipped!)
    const alightingPillar = pillarBases.find((f) => f.properties?.role === 'alighting');
    expect(alightingPillar?.properties?.color).toBe('#16A34A');
  });

  it('stamps legBoardedAt on boarded_service, advances underground state on tick, re-anchors on tap-to-sync, and resets on alighted_service', () => {
    const tubeLeg = makeLeg();
    const walkLeg = makeLeg({
      id: 'leg-walk-2',
      mode: 'walking',
      serviceId: undefined,
      serviceName: 'Walk',
      lineColour: undefined,
      intermediateStops: [],
      estimatedDurationMinutes: 4,
      geometry: {
        type: 'LineString',
        coordinates: [
          [-0.1238, 51.5308],
          [-0.1225, 51.5318],
        ],
      },
    });
    const journey: Journey = {
      id: 'j-tube-walk',
      origin: tubeLeg.startLocation,
      destination: walkLeg.endLocation,
      departureTime: '2026-12-24T09:00:00Z',
      estimatedArrivalTime: '2026-12-24T09:14:00Z',
      estimatedDurationMinutes: 14,
      walkingDurationMinutes: 4,
      walkingDistanceMetres: 280,
      changesCount: 0,
      legs: [tubeLeg, walkLeg],
      geometry: {
        type: 'LineString',
        coordinates: [...tubeLeg.geometry.coordinates, ...walkLeg.geometry.coordinates],
      },
      disruptions: [],
      recommendationReasons: ['Fastest'],
      primaryReason: 'Fastest',
      score: 95,
      isBlocked: false,
      hasUncertainStops: false,
      stepFreeCompliant: true,
      accessibilityNotes: [],
      freshness: {
        fetchedAt: '2026-12-24T09:00:00Z',
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };

    useWaylineStore.setState({
      recommendedJourney: journey,
      alternativeJourneys: [],
      activeSession: null,
      liveGps: null,
    });
    useWaylineStore.getState().startActiveJourney(false);
    useWaylineStore.getState().confirmJourneyAction('boarded_service');

    const afterBoard = useWaylineStore.getState().activeSession!;
    expect(afterBoard.progress.phase).toBe('in_transit');
    expect(typeof afterBoard.progress.legBoardedAt).toBe('number');

    const boardedAt = afterBoard.progress.legBoardedAt!;
    useWaylineStore.getState().tickUndergroundProgress(boardedAt + 5 * 60_000);
    const afterTick = useWaylineStore.getState().activeSession!;
    expect(afterTick.progress.positionSource).toBe('estimated_underground');
    expect(afterTick.progress.legProgressFraction).toBeGreaterThan(0.45);
    expect(afterTick.progress.legProgressFraction).toBeLessThanOrEqual(0.96);
    expect(afterTick.progress.travelledLegCoords?.length).toBeGreaterThanOrEqual(2);
    expect(afterTick.progress.remainingLegCoords?.length).toBeGreaterThanOrEqual(2);
    expect(afterTick.progress.liveRemainingStops).toBeGreaterThanOrEqual(1);

    // Out-of-order / forward tap-to-sync on Warren Street (index 1)
    const stop1Frac = projectStopFractionOnLeg(tubeLeg, 1);
    useWaylineStore.getState().syncUndergroundStop(1);
    const afterSync = useWaylineStore.getState().activeSession!;
    expect(afterSync.progress.confirmedStopIndex).toBe(1);
    expect(typeof afterSync.progress.confirmedStopAt).toBe('number');
    expect(afterSync.progress.legProgressFraction).toBeCloseTo(stop1Frac, 2);
    expect(afterSync.progress.phase).toBe('in_transit'); // never auto-alights!

    // Advancing off the Tube leg clears underground anchor state
    useWaylineStore.getState().confirmJourneyAction('alighted_service');
    const afterAlight = useWaylineStore.getState().activeSession!;
    expect(afterAlight.progress.currentLegIndex).toBe(1);
    expect(afterAlight.progress.confirmedStopIndex).toBeUndefined();
    expect(afterAlight.progress.legBoardedAt).toBeUndefined();
  });

  it('repro #1 & #7: tap-to-sync stays anchored even with a fresh <20s GPS fix and handles backward out-of-order sync (1 -> 0)', () => {
    const tubeLeg = makeLeg();
    const journey: Journey = {
      id: 'j-vic-sync',
      origin: tubeLeg.startLocation,
      destination: tubeLeg.endLocation,
      departureTime: '2026-12-24T09:00:00Z',
      estimatedArrivalTime: '2026-12-24T09:10:00Z',
      estimatedDurationMinutes: 10,
      walkingDurationMinutes: 0,
      walkingDistanceMetres: 0,
      changesCount: 0,
      legs: [tubeLeg],
      geometry: tubeLeg.geometry,
      disruptions: [],
      recommendationReasons: ['Fastest'],
      primaryReason: 'Fastest',
      score: 95,
      isBlocked: false,
      hasUncertainStops: false,
      stepFreeCompliant: true,
      accessibilityNotes: [],
      freshness: {
        fetchedAt: '2026-12-24T09:00:00Z',
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };
    const now = Date.now();
    useWaylineStore.setState({
      recommendedJourney: journey,
      liveGps: { lat: 51.4965, lon: -0.1447 },
      activeSession: {
        id: 'sess-sync-gps',
        journey,
        alternatives: [],
        preferences: useWaylineStore.getState().preferences,
        progress: {
          currentLegIndex: 0,
          phase: 'in_transit',
          completedLegIndices: [],
          startedAt: new Date(now - 60_000).toISOString(),
          legBoardedAt: now - 60_000,
          lastKnownGps: { lat: 51.4965, lon: -0.1447, accuracy: 10, timestamp: now - 4_000 },
          positionSource: 'gps',
          confirmations: [],
        },
        isActive: true,
        useLiveLocation: true,
        lastCheckedAt: new Date(now).toISOString(),
        lastReroutedAt: null,
        activeRerouteAlert: null,
      },
    });

    // User taps "At Warren Street" (index 1) while a 4s-old Victoria GPS fix is still present
    const stop1Frac = projectStopFractionOnLeg(tubeLeg, 1);
    useWaylineStore.getState().syncUndergroundStop(1);
    // Subsequent 1s tick must NOT revert back to the stale-relative-to-sync Victoria GPS!
    useWaylineStore.getState().tickUndergroundProgress(Date.now() + 1_000);
    const afterTick = useWaylineStore.getState().activeSession!.progress;
    expect(afterTick.positionSource).toBe('estimated_underground');
    expect(afterTick.confirmedStopIndex).toBe(1);
    expect(afterTick.legProgressFraction ?? 0).toBeGreaterThanOrEqual(stop1Frac - 0.01);

    // Backward out-of-order tap (1 -> 0, Oxford Circus) re-anchors cleanly
    const stop0Frac = projectStopFractionOnLeg(tubeLeg, 0);
    useWaylineStore.getState().syncUndergroundStop(0);
    const afterBack = useWaylineStore.getState().activeSession!.progress;
    expect(afterBack.confirmedStopIndex).toBe(0);
    expect(afterBack.legProgressFraction ?? 0).toBeCloseTo(stop0Frac, 2);
    expect(afterBack.legProgressFraction ?? 0).toBeGreaterThanOrEqual(0.03);
    expect(afterBack.legProgressFraction ?? 0).toBeLessThanOrEqual(0.96);
  });

  it('repro #2: GPS auto-boarding stamps legBoardedAt and GPS/manual leg advances clear underground anchors', () => {
    const walkLeg = makeLeg({
      id: 'walk-0',
      mode: 'walking',
      serviceId: undefined,
      serviceName: 'Walk',
      intermediateStops: [],
      geometry: {
        type: 'LineString',
        coordinates: [
          [-0.1460, 51.4960],
          [-0.1447, 51.4965],
        ],
      },
    });
    const tubeLeg = makeLeg();
    const journey: Journey = {
      id: 'j-auto-board',
      origin: walkLeg.startLocation,
      destination: tubeLeg.endLocation,
      departureTime: '2026-12-24T09:00:00Z',
      estimatedArrivalTime: '2026-12-24T09:15:00Z',
      estimatedDurationMinutes: 15,
      walkingDurationMinutes: 5,
      walkingDistanceMetres: 150,
      changesCount: 0,
      legs: [walkLeg, tubeLeg],
      geometry: {
        type: 'LineString',
        coordinates: [...walkLeg.geometry.coordinates, ...tubeLeg.geometry.coordinates],
      },
      disruptions: [],
      recommendationReasons: ['Fastest'],
      primaryReason: 'Fastest',
      score: 95,
      isBlocked: false,
      hasUncertainStops: false,
      stepFreeCompliant: true,
      accessibilityNotes: [],
      freshness: {
        fetchedAt: '2026-12-24T09:00:00Z',
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };

    // Auto-board from wait_to_board onto Tube leg via GPS 300m along track
    const boardDecision = evaluateLiveGpsProgress(
      journey,
      {
        currentLegIndex: 1,
        phase: 'wait_to_board',
        completedLegIndices: [0],
        startedAt: '2026-12-24T09:00:00Z',
        confirmations: [],
      },
      { lat: 51.5005, lon: -0.1439, accuracy: 12, speedMps: 6 }
    );
    expect(boardDecision.nextProgress.phase).toBe('in_transit');
    expect(typeof boardDecision.nextProgress.legBoardedAt).toBe('number');

    // Manual arrived_at_stop advancing from walking -> transit clears any stale anchors
    const manualWait = applyManualConfirmation(
      journey,
      {
        currentLegIndex: 0,
        phase: 'walking_leg',
        completedLegIndices: [],
        startedAt: '2026-12-24T09:00:00Z',
        confirmedStopIndex: 1,
        confirmedStopAt: 12345,
        legBoardedAt: 12345,
        positionSource: 'estimated_underground',
        confirmations: [],
      },
      'arrived_at_stop'
    );
    expect(manualWait.currentLegIndex).toBe(1);
    expect(manualWait.confirmedStopIndex).toBeUndefined();
    expect(manualWait.legBoardedAt).toBeUndefined();
    expect(manualWait.positionSource).toBeUndefined();
  });

  it('repro #3: accurate GPS fix >180m off rail corridor does not flip underground positionSource to gps', () => {
    const tubeLeg = makeLeg();
    const journey: Journey = {
      id: 'j-corridor',
      origin: tubeLeg.startLocation,
      destination: tubeLeg.endLocation,
      departureTime: '2026-12-24T09:00:00Z',
      estimatedArrivalTime: '2026-12-24T09:10:00Z',
      estimatedDurationMinutes: 10,
      walkingDurationMinutes: 0,
      walkingDistanceMetres: 0,
      changesCount: 0,
      legs: [tubeLeg],
      geometry: tubeLeg.geometry,
      disruptions: [],
      recommendationReasons: ['Fastest'],
      primaryReason: 'Fastest',
      score: 95,
      isBlocked: false,
      hasUncertainStops: false,
      stepFreeCompliant: true,
      accessibilityNotes: [],
      freshness: {
        fetchedAt: '2026-12-24T09:00:00Z',
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };
    const now = Date.now();
    useWaylineStore.setState({
      recommendedJourney: journey,
      activeSession: {
        id: 'sess-corridor',
        journey,
        alternatives: [],
        preferences: useWaylineStore.getState().preferences,
        progress: {
          currentLegIndex: 0,
          phase: 'in_transit',
          completedLegIndices: [],
          startedAt: new Date(now - 120_000).toISOString(),
          legBoardedAt: now - 120_000,
          positionSource: 'estimated_underground',
          confirmations: [],
        },
        isActive: true,
        useLiveLocation: true,
        lastCheckedAt: new Date(now).toISOString(),
        lastReroutedAt: null,
        activeRerouteAlert: null,
      },
    });

    // Accurate (12m) Wi-Fi/urban-canyon fix ~480m off the Victoria line corridor
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5152, lon: -0.135, accuracy: 12 });
    expect(useWaylineStore.getState().activeSession!.progress.positionSource).toBe(
      'estimated_underground'
    );
  });

  it('repro #6: preserves floating-point arc length on dense <0.4m curved polylines', () => {
    const dense: [number, number][] = [];
    // 100 steps of ~0.35m north (total ~35m)
    for (let i = 0; i <= 100; i++) {
      dense.push([-0.13, 51.51 + (i * 0.35) / 111_320]);
    }
    const endSample = samplePolylineByFraction(dense, 1)!;
    expect(endSample.totalLengthM).toBeGreaterThan(33);
    expect(endSample.totalLengthM).toBeLessThan(37);
  });
});
