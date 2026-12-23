import { beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_PREFERENCES, DEFAULT_SETTINGS } from '@/domain/constants';
import type { Journey } from '@/domain/types';
import { useWaylineStore } from '@/store/wayline-store';
import { HomeAndSearchView } from '@/components/planner/HomeAndSearchView';
import { ActiveNavigationView } from '@/components/navigation/ActiveNavigationView';
import { JourneyCompletionView } from '@/components/navigation/JourneyCompletionView';
import { SavedAndHistoryTab } from '@/components/tabs/SavedAndHistoryTab';
import { RouteVisualiser } from '@/components/visualisation/RouteVisualiser';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

// Mock heavy WebGL / MapLibre canvases inside jsdom unit tests while testing 3D <-> 2D mode switch & WebGL fallback
vi.mock('@/components/visualisation/LondonScene3D', () => ({
  default: () => <div data-testid="london-scene-3d">3D London Scene</div>,
}));
vi.mock('@/components/visualisation/LondonMap2D', () => ({
  default: () => <div data-testid="london-map-2d">2D London Map</div>,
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
    legs: [
      {
        id: 'walk-1',
        mode: 'walking',
        startLocation: { id: 'HUBSRA', name: 'Stratford', type: 'hub' },
        endLocation: {
          id: '490000226A',
          name: 'Stratford Bus Station (Stop A)',
          type: 'bus_stop',
        },
        intermediateStops: [],
        serviceName: 'Walk',
        instructionSummary: 'Walk to Stratford Bus Station',
        detailedSteps: ['Head east towards Great Eastern Road'],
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
          name: 'Stratford Bus Station (Stop A)',
          type: 'bus_stop',
        },
        endLocation: { id: '490008465L', name: 'Ilford Broadway (Stop L)', type: 'bus_stop' },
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

function renderWithQuery(ui: React.ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

describe('Wayline UI, Navigation Progress, Geolocation, Offline, 3D/2D & Saved Places Scenarios', () => {
  beforeEach(() => {
    localStorage.clear();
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
      savedPlaces: [],
      recentLocations: [],
      history: [],
      settings: DEFAULT_SETTINGS,
    });
  });

  // Scenario 9, 10 & 19: Starting a journey, updating journey progress manually, and completing a journey
  it('9, 10 & 19. starts active navigation, advances through walk -> board bus -> alight, and completes journey', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ arrivals: [], checkedAt: new Date().toISOString(), isCached: false }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const sample = makeSampleJourney();
    useWaylineStore.setState({ recommendedJourney: sample });
    useWaylineStore.getState().startActiveJourney(false);

    expect(useWaylineStore.getState().screen).toBe('active');
    expect(useWaylineStore.getState().activeSession?.isActive).toBe(true);

    const { rerender } = renderWithQuery(<ActiveNavigationView />);

    // Stage 1: Walk to Stratford Bus Station
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Walk to Stratford Bus Station/i
    );
    expect(screen.getByText(/280 metres/i)).toBeInTheDocument();

    // Confirm Arrived at stop -> advances to Stage 2 (Board Bus 25)
    fireEvent.click(screen.getByRole('button', { name: /Arrived at stop/i }));
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ActiveNavigationView />
      </QueryClientProvider>
    );

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Take Bus 25 towards Ilford/i
    );

    // Confirm Boarded bus -> moves to in_transit phase ("Stay on Bus 25")
    fireEvent.click(screen.getByRole('button', { name: /Boarded bus/i }));
    rerender(
      <QueryClientProvider client={new QueryClient()}>
        <ActiveNavigationView />
      </QueryClientProvider>
    );
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Stay on Bus 25/i
    );

    // Confirm Got off (Arrived) -> completes journey & records completionSummary!
    fireEvent.click(screen.getByRole('button', { name: /Got off \(Arrived\)/i }));

    expect(useWaylineStore.getState().screen).toBe('completion');
    expect(useWaylineStore.getState().activeSession).toBeNull();
    expect(useWaylineStore.getState().completionSummary?.journey.destination.name).toBe(
      'Ilford Broadway'
    );
    expect(useWaylineStore.getState().history[0]?.status).toBe('completed');

    renderWithQuery(<JourneyCompletionView />);
    expect(screen.getByText(/Welcome to Ilford Broadway/i)).toBeInTheDocument();
  });

  // Scenario 14: Handling missing / denied GPS permissions gracefully
  it('14. displays an actionable recovery message when geolocation permission is denied', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify({ ok: true, lines: [], activeDisruptionsCount: 0, checkedAt: new Date().toISOString() }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: unknown, error: (err: { code: number }) => void) => {
          error({ code: 1 }); // PERMISSION_DENIED
        },
      },
    });

    renderWithQuery(<HomeAndSearchView />);
    fireEvent.click(screen.getByRole('button', { name: /Use current GPS/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        /Location permission was denied/i
      );
    });
  });

  // Scenario 16: Recovering from a network failure & preserving active journey instructions offline
  it('16. marks live updates as paused while offline while keeping active navigation instructions readable', () => {
    const sample = makeSampleJourney();
    useWaylineStore.setState({ recommendedJourney: sample, isOffline: true });
    useWaylineStore.getState().startActiveJourney(false);

    renderWithQuery(<ActiveNavigationView />);
    expect(screen.getByText(/Offline — live checks paused/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      /Walk to Stratford Bus Station/i
    );

    // Recover online
    useWaylineStore.getState().setOffline(false);
    expect(useWaylineStore.getState().isOffline).toBe(false);
  });

  // Scenario 17: Switching from 3D to 2D mode (and automatic 2D fallback when WebGL is unavailable)
  it('17. switches cleanly between 3D City and 2D Map and falls back to 2D automatically if WebGL is unsupported', async () => {
    const sample = makeSampleJourney();

    // Mock WebGL context available
    const getContextSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({} as unknown as RenderingContext);

    renderWithQuery(<RouteVisualiser journey={sample} />);

    const btn2d = screen.getByRole('button', { name: /2D Map/i });
    const btn3d = screen.getByRole('button', { name: /3D City/i });
    expect(btn3d).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(btn2d);
    expect(useWaylineStore.getState().settings.mapMode).toBe('2d');
    expect(btn2d).toHaveAttribute('aria-pressed', 'true');

    // Now simulate a device without WebGL support
    cleanup();
    getContextSpy.mockReturnValue(null);
    useWaylineStore.getState().updateSettings({ mapMode: '3d' });
    renderWithQuery(<RouteVisualiser journey={sample} />);

    await waitFor(() => {
      expect(
        screen.getByText(/3D unavailable on this browser · Using 2D Map/i)
      ).toBeInTheDocument();
    });
  });

  // Scenario 18: Loading saved destinations & quick commute actions
  it('18. loads saved places (Home, University, Work) and populates destination on one tap', () => {
    useWaylineStore.getState().upsertSavedPlace({
      label: 'University',
      category: 'university',
      location: {
        id: '940GZZLUSSQ',
        name: 'South Kensington',
        area: 'Zone 1 · Underground',
        type: 'station',
      },
      preferredProfile: 'rail-only',
    });

    const persisted = JSON.parse(
      localStorage.getItem('wayline:saved-places:v1') || '[]'
    );
    expect(persisted).toHaveLength(1);
    expect(persisted[0].location.name).toBe('South Kensington');

    renderWithQuery(<SavedAndHistoryTab />);
    expect(screen.getByText('South Kensington')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Go to University/i }));
    expect(useWaylineStore.getState().destination?.name).toBe('South Kensington');
    expect(useWaylineStore.getState().preferences.profile).toBe('rail-only');
  });

  // Scenario 21: Live 5–10s GPS progress splitting, stage auto-advance, and off-route detection
  it('21. auto-populates origin from London GPS, splits route geometry, auto-advances stages, and flags off-route', () => {
    const sample = makeSampleJourney();
    // 1. Live London GPS automatically populates origin without manual typing
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5425, lon: -0.0042, accuracy: 10 });
    expect(useWaylineStore.getState().origin?.name).toBe('Current location');
    expect(useWaylineStore.getState().gpsOutsideLondon).toBe(false);

    // 2. Start active journey and simulate live GPS moving to the boarding stop
    useWaylineStore.setState({ recommendedJourney: sample });
    useWaylineStore.getState().startActiveJourney(true);

    // Mid-walk GPS splits travelled vs remaining leg
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5421, lon: -0.0038, accuracy: 10 });
    const midProgress = useWaylineStore.getState().activeSession?.progress;
    expect(midProgress?.remainingLegCoords?.length).toBeGreaterThanOrEqual(2);
    expect((midProgress?.liveRemainingMetres ?? 999)).toBeLessThan(120);

    // Reaching within 55m of Stratford Bus Station auto-advances to wait_to_board on Bus 25
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5416, lon: -0.0034, accuracy: 8 });
    const atStop = useWaylineStore.getState().activeSession?.progress;
    expect(atStop?.currentLegIndex).toBe(1);
    expect(atStop?.phase).toBe('wait_to_board');

    // Moving >100m along Bus 25 corridor auto-advances to in_transit
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5450, lon: 0.0110, accuracy: 12 });
    expect(useWaylineStore.getState().activeSession?.progress.phase).toBe('in_transit');

    // Two consecutive off-route readings flag automatic replanning
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5550, lon: 0.0110, accuracy: 12 });
    expect(useWaylineStore.getState().pendingOffRouteReplan).toBe(false);
    useWaylineStore.getState().onLiveGpsCoordinate({ lat: 51.5560, lon: 0.0110, accuracy: 12 });
    expect(useWaylineStore.getState().pendingOffRouteReplan).toBe(true);
  });
});

function cleanupAndRerender(sample: Journey) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouteVisualiser journey={sample} />
    </QueryClientProvider>
  );
}
