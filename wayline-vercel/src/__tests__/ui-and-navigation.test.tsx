import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_PREFERENCES, DEFAULT_SETTINGS } from '@/domain/constants';
import type { Journey } from '@/domain/types';
import { useWaylineStore } from '@/store/wayline-store';
import { WaylineApp } from '@/components/WaylineApp';

// Mock the WebGL MapLibre canvas inside jsdom while verifying live mapMode & stop callbacks
vi.mock('@/components/visualisation/LondonMapCanvas', () => ({
  default: (props: { is3D: boolean }) => (
    <div data-testid="london-map-canvas" data-mode={props.is3D ? '3d' : '2d'}>
      London Map Canvas ({props.is3D ? '3D' : '2D'})
    </div>
  ),
}));

function makeSampleJourney(): Journey {
  return {
    id: 'test-journey-stratford-ilford',
    origin: { id: 'HUBSRA', name: 'Stratford', type: 'hub' },
    destination: { id: '490008465L', name: 'Ilford Broadway', type: 'bus_stop' },
    departureTime: '2026-12-13T19:00:00Z',
    estimatedArrivalTime: '2026-12-13T19:28:00Z',
    estimatedDurationMinutes: 28,
    walkingDurationMinutes: 4,
    walkingDistanceMetres: 280,
    changesCount: 0,
    fare: {
      totalCostPence: 175,
      formattedCost: '£1.75',
      isHopperFare: true,
    },
    legs: [
      {
        id: 'walk-1',
        mode: 'walking',
        startLocation: { id: 'HUBSRA', name: 'Stratford', type: 'hub' },
        endLocation: {
          id: '490000226A',
          name: 'Stratford Bus Station',
          type: 'bus_stop',
        },
        intermediateStops: [],
        serviceName: 'Walk',
        instructionSummary: 'Walk to Stratford Bus Station',
        detailedSteps: ['Head east towards Great Eastern Road'],
        walkSteps: [
          {
            heading: 'Turn right',
            streetName: 'Great Eastern Road',
            description: 'Turn right onto Great Eastern Road',
            turnDirection: 'RIGHT',
            distanceMetres: 280,
            cumulativeDistanceMetres: 280,
          },
        ],
        departureTime: '2026-12-13T19:00:00Z',
        arrivalTime: '2026-12-13T19:04:00Z',
        estimatedDurationMinutes: 4,
        distanceMetres: 280,
        geometry: {
          type: 'LineString',
          coordinates: [
            [-0.0042, 51.5425],
            [-0.0034, 51.5416],
          ],
        },
        disruptions: [],
        obstacles: [],
        isBlocked: false,
      },
      {
        id: 'bus-25',
        mode: 'public-bus',
        startLocation: {
          id: '490000226A',
          name: 'Stratford Bus Station',
          type: 'bus_stop',
        },
        endLocation: { id: '490008465L', name: 'Ilford Broadway', type: 'bus_stop' },
        boardingStopId: '490000226A',
        alightingStopId: '490008465L',
        intermediateStops: [],
        serviceId: '25',
        serviceName: '25',
        towards: 'Ilford',
        direction: 'outbound',
        instructionSummary: 'Take Bus 25 towards Ilford',
        detailedSteps: [],
        departureTime: '2026-12-13T19:04:00Z',
        arrivalTime: '2026-12-13T19:28:00Z',
        estimatedDurationMinutes: 24,
        geometry: {
          type: 'LineString',
          coordinates: [
            [-0.0034, 51.5416],
            [0.0706, 51.5584],
          ],
        },
        disruptions: [],
        obstacles: [],
        isBlocked: false,
      },
    ],
    geometry: {
      type: 'LineString',
      coordinates: [
        [-0.0042, 51.5425],
        [-0.0034, 51.5416],
        [0.0706, 51.5584],
      ],
    },
    disruptions: [],
    recommendationReasons: ['Fastest available bus route'],
    primaryReason: 'Fastest available bus route',
    score: 28,
    isBlocked: false,
    hasUncertainStops: false,
    stepFreeCompliant: true,
    accessibilityNotes: [],
    freshness: {
      fetchedAt: '2026-12-13T19:00:00Z',
      lineStatusCheckedAt: '2026-12-13T19:00:00Z',
      stopStatusCheckedAt: '2026-12-13T19:00:00Z',
      isCached: false,
      isOfflineFallback: false,
      hasIncompleteDisruptionData: false,
    },
  };
}

function mockBaselineApis() {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    if (url.includes('/api/disruptions')) {
      return new Response(
        JSON.stringify({ lines: [], disruptions: [], checkedAt: new Date().toISOString(), timezone: 'Europe/London' }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('/api/stops/nearby')) {
      return new Response(
        JSON.stringify({ stops: [], fetchedAt: new Date().toISOString() }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    if (url.includes('/arrivals')) {
      return new Response(
        JSON.stringify({ arrivals: [], checkedAt: new Date().toISOString(), isCached: false }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

describe('Wayline Production UI, Navigation Progress, Geolocation, Offline, 3D/2D & Saved Places', () => {
  beforeEach(() => {
    localStorage.clear();
    mockBaselineApis();
    useWaylineStore.setState({
      hydrated: true,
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
      activeSession: null,
      completionSummary: null,
      liveGps: null,
      liveHeadingDeg: null,
      gpsOutsideLondon: false,
      hasLocationPermission: false,
      customOriginOverride: false,
      pendingOffRouteReplan: false,
      savedPlaces: [],
      recentLocations: [],
      history: [],
      settings: { ...DEFAULT_SETTINGS, locationEnabled: false },
    });
  });

  // Scenario 9, 10 & 19: Starting a journey, viewing fare & walk turns, advancing stages, completing trip
  it('9, 10 & 19. displays fare & walk turns in production WaylineApp and advances walk -> board -> alight -> complete', async () => {
    const sample = makeSampleJourney();
    useWaylineStore.setState({ recommendedJourney: sample, screen: 'recommended' });

    render(<WaylineApp />);

    // Preview dock renders real TfL fare badge (£1.75) and Go CTA
    expect(screen.getByText('£1.75')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Go$/i }));

    // Stage 1: Active walk leg shows live street turn banner
    expect(useWaylineStore.getState().screen).toBe('active');
    expect(screen.getByText(/Turn right onto Great Eastern Road/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Stratford Bus Station/i);

    // Advance: At stop -> Wait to board Bus 25
    fireEvent.click(screen.getByRole('button', { name: /^At stop$/i }));
    expect(screen.getByRole('button', { name: /^On board$/i })).toBeInTheDocument();

    // Advance: On board -> In transit on Bus 25 towards Ilford Broadway
    fireEvent.click(screen.getByRole('button', { name: /^On board$/i }));
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Ilford Broadway/i);

    // Advance: Arrived -> Completion screen + history recorded
    fireEvent.click(screen.getByRole('button', { name: /^Arrived$/i }));
    expect(useWaylineStore.getState().screen).toBe('completion');
    expect(useWaylineStore.getState().activeSession).toBeNull();
    expect(useWaylineStore.getState().history[0]?.status).toBe('completed');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Ilford Broadway/i);
  });

  // Scenario 14: Handling missing / denied GPS permissions gracefully
  it('14. displays a clear recovery message when geolocation permission is denied', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: unknown, error: (err: { code: number }) => void) => {
          error({ code: 1 });
        },
        watchPosition: () => 1,
        clearWatch: () => {},
      },
    });

    render(<WaylineApp />);
    fireEvent.click(screen.getByRole('button', { name: /Follow my location/i }));

    await waitFor(() => {
      expect(useWaylineStore.getState().planError).toMatch(/Location permission denied/i);
    });
  });

  // Scenario 16: Offline status banner while preserving active journey instructions
  it('16. marks live updates as offline while keeping active navigation instructions readable', async () => {
    const sample = makeSampleJourney();
    useWaylineStore.setState({ recommendedJourney: sample });
    useWaylineStore.getState().startActiveJourney(false);

    render(<WaylineApp />);
    fireEvent(window, new Event('offline'));

    await waitFor(() => {
      expect(screen.getByText('Offline')).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Stratford Bus Station/i);

    fireEvent(window, new Event('online'));
    await waitFor(() => {
      expect(useWaylineStore.getState().isOffline).toBe(false);
    });
  });

  // Scenario 17: Switching live between 3D and 2D map rendering
  it('17. switches cleanly between 3D and 2D map mode from the map rail', async () => {
    render(<WaylineApp />);

    const toggleBtn = screen.getByRole('button', { name: /Switch to 2D map/i });
    expect(toggleBtn).toHaveTextContent('3D');

    fireEvent.click(toggleBtn);
    expect(useWaylineStore.getState().settings.mapMode).toBe('2d');
    expect(screen.getByRole('button', { name: /Switch to 3D map/i })).toHaveTextContent('2D');
  });

  // Scenario 18: Loading saved destinations & quick commute actions
  it('18. persists saved places and triggers quick route planning from the Home/Uni/Work chips', () => {
    useWaylineStore.getState().upsertSavedPlace({
      label: 'Uni',
      category: 'university',
      location: {
        id: '940GZZLUSSQ',
        name: 'South Kensington',
        area: 'Zone 1 · Underground',
        type: 'station',
      },
      preferredProfile: 'rail-only',
    });

    const persisted = JSON.parse(localStorage.getItem('wayline:saved-places:v1') || '[]');
    expect(persisted).toHaveLength(1);
    expect(persisted[0].location.name).toBe('South Kensington');

    render(<WaylineApp />);
    fireEvent.click(screen.getByRole('button', { name: /^Uni$/i }));
    expect(useWaylineStore.getState().destination?.name).toBe('South Kensington');
  });

  // Scenario 21: Live 5–10s GPS progress splitting, stage auto-advance, and off-route detection
  it('21. auto-populates origin from London GPS, splits route geometry, auto-advances stages, and flags off-route', () => {
    const sample = makeSampleJourney();
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5425, lon: -0.0042, accuracy: 10 });
    expect(useWaylineStore.getState().origin?.name).toBe('Current location');
    expect(useWaylineStore.getState().gpsOutsideLondon).toBe(false);

    useWaylineStore.setState({ recommendedJourney: sample });
    useWaylineStore.getState().startActiveJourney(true);

    // Mid-walk GPS splits travelled vs remaining leg
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5421, lon: -0.0038, accuracy: 10 });
    const midProgress = useWaylineStore.getState().activeSession?.progress;
    expect(midProgress?.remainingLegCoords?.length).toBeGreaterThanOrEqual(2);
    expect(midProgress?.liveRemainingMetres ?? 999).toBeLessThan(120);

    // Reaching within 45m of Stratford Bus Station auto-advances to wait_to_board on Bus 25
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5416, lon: -0.0034, accuracy: 8 });
    const atStop = useWaylineStore.getState().activeSession?.progress;
    expect(atStop?.currentLegIndex).toBe(1);
    expect(atStop?.phase).toBe('wait_to_board');

    // Moving >120m along Bus 25 corridor auto-advances to in_transit
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5450, lon: 0.0110, accuracy: 12 });
    expect(useWaylineStore.getState().activeSession?.progress.phase).toBe('in_transit');

    // Two consecutive off-route readings flag automatic replanning
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5550, lon: 0.0110, accuracy: 12 });
    expect(useWaylineStore.getState().pendingOffRouteReplan).toBe(false);
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5560, lon: 0.0110, accuracy: 12 });
    expect(useWaylineStore.getState().pendingOffRouteReplan).toBe(true);
  });

  // Scenario 25: Underground Tube HUD shows Tunnel est. badge & supports 1-tap station sync
  it('25. shows Tunnel est. badge and supports 1-tap station sync when underground on a Tube leg', async () => {
    const tubeJourney: Journey = {
      ...makeSampleJourney(),
      id: 'test-tube-victoria',
      origin: { id: '940GZZLUVIC', name: 'Victoria', type: 'station', coordinates: { lat: 51.4965, lon: -0.1447 } },
      destination: { id: '940GZZLUKSX', name: "King's Cross", type: 'station', coordinates: { lat: 51.5308, lon: -0.1238 } },
      estimatedDurationMinutes: 10,
      walkingDurationMinutes: 0,
      walkingDistanceMetres: 0,
      legs: [
        {
          id: 'tube-vic-1',
          mode: 'tube',
          startLocation: { id: '940GZZLUVIC', name: 'Victoria', type: 'station', coordinates: { lat: 51.4965, lon: -0.1447 } },
          endLocation: { id: '940GZZLUKSX', name: "King's Cross", type: 'station', coordinates: { lat: 51.5308, lon: -0.1238 } },
          boardingStopId: '940GZZLUVIC',
          alightingStopId: '940GZZLUKSX',
          intermediateStops: [
            { id: '940GZZLUOXC', name: 'Oxford Circus', coordinates: { lat: 51.5152, lon: -0.1419 }, modes: ['tube'], lines: ['victoria'] },
            { id: '940GZZLUWRR', name: 'Warren Street', coordinates: { lat: 51.5246, lon: -0.1381 }, modes: ['tube'], lines: ['victoria'] },
          ],
          serviceId: 'victoria',
          serviceName: 'Victoria',
          lineColour: '#0098D8',
          towards: 'Walthamstow Central',
          instructionSummary: 'Take Victoria line towards Walthamstow Central',
          detailedSteps: [],
          departureTime: '2026-12-24T09:00:00Z',
          arrivalTime: '2026-12-24T09:10:00Z',
          estimatedDurationMinutes: 10,
          geometry: {
            type: 'LineString',
            coordinates: [
              [-0.1447, 51.4965],
              [-0.1419, 51.5152],
              [-0.1381, 51.5246],
              [-0.1238, 51.5308],
            ],
          },
          disruptions: [],
          obstacles: [],
          isBlocked: false,
        },
      ],
      geometry: {
        type: 'LineString',
        coordinates: [
          [-0.1447, 51.4965],
          [-0.1419, 51.5152],
          [-0.1381, 51.5246],
          [-0.1238, 51.5308],
        ],
      },
    };

    const boardedAt = Date.now() - 60_000;
    useWaylineStore.setState({
      recommendedJourney: tubeJourney,
      screen: 'active',
      liveGps: null,
      activeSession: {
        id: 'sess-tube-1',
        journey: tubeJourney,
        alternatives: [],
        preferences: DEFAULT_PREFERENCES,
        progress: {
          currentLegIndex: 0,
          phase: 'in_transit',
          completedLegIndices: [],
          startedAt: new Date(boardedAt).toISOString(),
          legBoardedAt: boardedAt,
          positionSource: 'estimated_underground',
          legProgressFraction: 0.1,
          liveRemainingStops: 3,
          confirmations: [],
        },
        isActive: true,
        useLiveLocation: false,
        lastCheckedAt: new Date().toISOString(),
        lastReroutedAt: null,
        activeRerouteAlert: null,
      },
    });

    render(<WaylineApp />);

    expect(screen.getByText(/Tunnel est\./i)).toBeInTheDocument();
    const syncBtn = screen.getByRole('button', { name: /At Oxford Circus/i });
    fireEvent.click(syncBtn);

    await waitFor(() => {
      const progress = useWaylineStore.getState().activeSession?.progress;
      expect(progress?.confirmedStopIndex).toBe(0);
      expect(progress?.phase).toBe('in_transit');
      expect(progress?.legProgressFraction ?? 0).toBeGreaterThan(0.4);
    });
  });
});
