import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { DEFAULT_PREFERENCES, DEFAULT_SETTINGS } from '@/domain/constants';
import type { Journey, RerouteResult } from '@/domain/types';
import { useWaylineStore } from '@/store/wayline-store';
import { NativeModalDialog } from '@/components/common/NativeDialog';
import { WaylineApp } from '@/components/WaylineApp';

vi.mock('@/components/visualisation/LondonMapCanvas', () => ({
  default: (props: { is3D: boolean }) => (
    <div data-testid="london-map-canvas" data-mode={props.is3D ? '3d' : '2d'}>
      Map
    </div>
  ),
}));

function makeRealJourney(id: string, duration = 24): Journey {
  return {
    id,
    origin: { id: 'HUBWLO', name: 'Waterloo', type: 'hub', coordinates: { lat: 51.5032, lon: -0.1123 } },
    destination: { id: 'HUBKGX', name: "King's Cross", type: 'hub', coordinates: { lat: 51.5308, lon: -0.1238 } },
    departureTime: '2026-12-24T20:00:00Z',
    estimatedArrivalTime: '2026-12-24T20:24:00Z',
    estimatedDurationMinutes: duration,
    walkingDurationMinutes: 4,
    walkingDistanceMetres: 280,
    changesCount: 0,
    legs: [
      {
        id: `${id}-walk`,
        mode: 'walking',
        startLocation: { id: 'HUBWLO', name: 'Waterloo', type: 'hub' },
        endLocation: { id: '940GZZLUWLO', name: 'Waterloo Underground Station', type: 'station' },
        intermediateStops: [],
        serviceName: 'Walk',
        instructionSummary: 'Walk to Waterloo',
        detailedSteps: [],
        departureTime: '2026-12-24T20:00:00Z',
        arrivalTime: '2026-12-24T20:04:00Z',
        estimatedDurationMinutes: 4,
        distanceMetres: 280,
        geometry: { type: 'LineString', coordinates: [[-0.1123, 51.5032], [-0.1133, 51.5036]] },
        disruptions: [],
        obstacles: [],
        isBlocked: false,
      },
      {
        id: `${id}-tube`,
        mode: 'tube',
        startLocation: { id: '940GZZLUWLO', name: 'Waterloo Underground Station', type: 'station' },
        endLocation: { id: '940GZZLUKSX', name: "King's Cross St. Pancras", type: 'station' },
        boardingStopId: '940GZZLUWLO',
        alightingStopId: '940GZZLUKSX',
        intermediateStops: [
          { id: '940GZZLUEMB', name: 'Embankment', modes: ['tube'], lines: ['bakerloo'] },
          { id: '940GZZLUCHX', name: 'Charing Cross', modes: ['tube'], lines: ['bakerloo'] },
          { id: '940GZZLUPCC', name: 'Piccadilly Circus', modes: ['tube'], lines: ['bakerloo'] },
        ],
        serviceId: 'bakerloo',
        serviceName: 'Bakerloo',
        instructionSummary: 'Take Bakerloo line',
        detailedSteps: [],
        departureTime: '2026-12-24T20:04:00Z',
        arrivalTime: '2026-12-24T20:24:00Z',
        estimatedDurationMinutes: 20,
        geometry: {
          type: 'LineString',
          coordinates: [
            [-0.1133, 51.5036],
            [-0.1223, 51.5074],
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
        [-0.1123, 51.5032],
        [-0.1133, 51.5036],
        [-0.1223, 51.5074],
        [-0.1238, 51.5308],
      ],
    },
    disruptions: [],
    recommendationReasons: ['Fastest available route'],
    primaryReason: 'Fastest available route',
    score: duration,
    isBlocked: false,
    hasUncertainStops: false,
    stepFreeCompliant: false,
    accessibilityNotes: [],
    freshness: {
      fetchedAt: '2026-12-24T20:00:00Z',
      lineStatusCheckedAt: '2026-12-24T20:00:00Z',
      stopStatusCheckedAt: '2026-12-24T20:00:00Z',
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
    if (url.includes('/api/places/search')) {
      return new Response(
        JSON.stringify({ places: [] }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ stops: [], arrivals: [], ok: true }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });
}

describe('P3-A Critical Web & Backend Ship-Blockers', () => {
  beforeEach(() => {
    localStorage.clear();
    mockBaselineApis();
    useWaylineStore.setState({
      hydrated: true,
      isOffline: false,
      activeTab: 'explore',
      screen: 'home',
      origin: { id: '51.5032,-0.1123', name: 'Current location', type: 'gps' },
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
      liveGps: { lat: 51.5032, lon: -0.1123 },
      liveHeadingDeg: null,
      gpsOutsideLondon: false,
      hasLocationPermission: true,
      customOriginOverride: false,
      pendingOffRouteReplan: false,
      savedPlaces: [],
      recentLocations: [],
      history: [],
      settings: { ...DEFAULT_SETTINGS, locationEnabled: false },
    });
  });

  it('1. preserves trailing spaces while typing multi-word destination and origin queries', async () => {
    render(<WaylineApp />);

    // Open search screen
    fireEvent.click(screen.getByRole('button', { name: /Where to\?/i }));

    const destInput = screen.getByPlaceholderText(/Where to\?/i) as HTMLInputElement;
    fireEvent.change(destInput, { target: { value: "King's " } });
    expect(destInput.value).toBe("King's ");

    fireEvent.change(destInput, { target: { value: "King's Cross " } });
    expect(destInput.value).toBe("King's Cross ");

    // Switch to manual origin editing and test trailing space in origin input too
    fireEvent.click(screen.getByRole('button', { name: /From current location/i }));
    const originInput = screen.getByPlaceholderText(/Start station or postcode/i) as HTMLInputElement;
    fireEvent.change(originInput, { target: { value: 'SW1A ' } });
    expect(originInput.value).toBe('SW1A ');
  });

  it('2. keeps target NativeModalDialog open across modal-to-modal switch when close event fires asynchronously', async () => {
    const origClose = HTMLDialogElement.prototype.close;
    HTMLDialogElement.prototype.close = function () {
      this.removeAttribute('open');
      // Matches HTML Living Standard: <dialog>.close() queues an async `close` event task
      setTimeout(() => {
        this.dispatchEvent(new Event('close'));
      }, 0);
    };

    try {
      function DualModalHarness() {
        const [overlay, setOverlay] = useState<'none' | 'nearby' | 'stop-board'>('nearby');
        return (
          <div>
            <div data-testid="overlay-state">{overlay}</div>
            <NativeModalDialog
              open={overlay === 'nearby'}
              onClose={() => setOverlay('none')}
              title="Nearby stops"
            >
              <button type="button" onClick={() => setOverlay('stop-board')}>
                Open Stop Board
              </button>
            </NativeModalDialog>
            <NativeModalDialog
              open={overlay === 'stop-board'}
              onClose={() => setOverlay('none')}
              title="Live departures"
            >
              <div>Board body</div>
            </NativeModalDialog>
          </div>
        );
      }

      render(<DualModalHarness />);

      // NativeModalDialog should use <h2> (not duplicate <h1>)
      expect(screen.queryAllByRole('heading', { level: 1 })).toHaveLength(0);
      expect(screen.getByRole('heading', { level: 2, name: 'Nearby stops' })).toBeInTheDocument();

      fireEvent.click(screen.getByRole('button', { name: 'Open Stop Board' }));

      // Wait past async close event task from NearbyStops dialog
      await new Promise((r) => setTimeout(r, 30));

      expect(screen.getByTestId('overlay-state')).toHaveTextContent('stop-board');
      const liveHeading = screen.getByRole('heading', { level: 2, name: 'Live departures' });
      expect(liveHeading.closest('dialog')).toHaveAttribute('open');
    } finally {
      HTMLDialogElement.prototype.close = origClose;
    }
  });

  it('3. preserves real previous journey & progress on reroute and clears stale leg progress fields', () => {
    const original = makeRealJourney('orig-bakerloo', 24);
    const replacement = makeRealJourney('alt-elizabeth', 21);
    const emptySyntheticPrevious: Journey = {
      ...original,
      id: original.id,
      legs: [
        {
          ...original.legs[0],
          id: 'previous-blocked-leg',
          geometry: { type: 'LineString', coordinates: [] },
        },
      ],
      geometry: { type: 'LineString', coordinates: [] },
    };

    useWaylineStore.setState({ recommendedJourney: original });
    useWaylineStore.getState().startActiveJourney(true);

    // Put active session into mid-journey underground progress state
    const started = useWaylineStore.getState().activeSession!;
    useWaylineStore.setState({
      activeSession: {
        ...started,
        progress: {
          ...started.progress,
          currentLegIndex: 1,
          phase: 'in_transit',
          completedLegIndices: [0],
          legBoardedAt: 1_766_606_700_000,
          confirmedStopIndex: 2,
          confirmedStopAt: 1_766_606_940_000,
          travelledLegCoords: [[-0.1133, 51.5036], [-0.1223, 51.5074]],
          remainingLegCoords: [[-0.1223, 51.5074], [-0.1238, 51.5308]],
          legProgressFraction: 0.62,
          positionSource: 'estimated_underground',
          liveRemainingMetres: 420,
          liveRemainingStops: 2,
          offRouteStrikes: 2,
        },
      },
    });

    const reroute: RerouteResult = {
      triggered: true,
      reason: 'major_delay',
      headline: 'Your route has changed.',
      explanation: 'A faster route is available.',
      nextAction: 'Walk to station',
      recoveryFailed: false,
      previousJourney: emptySyntheticPrevious,
      replacementJourney: replacement,
      durationDeltaMinutes: -3,
      occurredAt: '2026-12-24T20:10:00Z',
    };

    useWaylineStore.getState().applyRerouteResult(reroute);

    const afterApply = useWaylineStore.getState();
    // Stale leg progress must be cleared on replacement
    expect(afterApply.activeSession?.progress.currentLegIndex).toBe(0);
    expect(afterApply.activeSession?.progress.legBoardedAt).toBeUndefined();
    expect(afterApply.activeSession?.progress.confirmedStopIndex).toBeUndefined();
    expect(afterApply.activeSession?.progress.confirmedStopAt).toBeUndefined();
    expect(afterApply.activeSession?.progress.travelledLegCoords).toBeUndefined();
    expect(afterApply.activeSession?.progress.remainingLegCoords).toBeUndefined();
    expect(afterApply.activeSession?.progress.legProgressFraction).toBeUndefined();
    expect(afterApply.activeSession?.progress.positionSource).toBeUndefined();
    expect(afterApply.activeSession?.progress.liveRemainingMetres).toBeUndefined();
    expect(afterApply.activeSession?.progress.liveRemainingStops).toBeUndefined();
    expect(afterApply.activeSession?.progress.offRouteStrikes).toBe(0);

    // Muted previous journey must retain real original geometry, NOT empty syntheticPrevious
    expect(afterApply.mutedPreviousJourney?.geometry.coordinates.length).toBeGreaterThan(2);

    // Clicking "Keep previous" must restore BOTH real geometry AND prior progress
    useWaylineStore.getState().revertRerouteToPrevious();
    const afterRevert = useWaylineStore.getState();
    expect(afterRevert.activeSession?.journey.id).toBe('orig-bakerloo');
    expect(afterRevert.activeSession?.journey.geometry.coordinates.length).toBeGreaterThan(2);
    expect(afterRevert.activeSession?.progress.currentLegIndex).toBe(1);
    expect(afterRevert.activeSession?.progress.phase).toBe('in_transit');
    expect(afterRevert.activeSession?.progress.confirmedStopIndex).toBe(2);
  });

  it('4. sw.js returns real offline error on cache miss, avoids caching 500s, skips RSC requests, and uses network-first for maplibre worker', async () => {
    const swPath = path.resolve(process.cwd(), 'public/sw.js');
    const swSource = fs.readFileSync(swPath, 'utf8');

    const listeners: Record<string, (ev: unknown) => void> = {};
    const store = new Map<string, Response>();

    const mockCache = {
      addAll: vi.fn(async () => {}),
      put: vi.fn(async (key: string | Request, res: Response) => {
        const k = typeof key === 'string' ? key : key.url;
        store.set(k, res);
      }),
    };

    const mockCaches = {
      open: vi.fn(async () => mockCache),
      keys: vi.fn(async () => []),
      delete: vi.fn(async () => true),
      match: vi.fn(async (key: string | Request) => {
        const k = typeof key === 'string' ? key : key.url;
        return store.get(k);
      }),
    };

    const mockFetch = vi.fn();

    const sandbox = {
      self: {
        location: { origin: 'https://wayline.test' },
        addEventListener: (type: string, fn: (ev: unknown) => void) => {
          listeners[type] = fn;
        },
        skipWaiting: vi.fn(),
        clients: { claim: vi.fn() },
      },
      caches: mockCaches,
      fetch: mockFetch,
      URL,
      Response,
      Headers,
    };

    vm.runInNewContext(swSource, sandbox);
    const onFetch = listeners.fetch;
    expect(onFetch).toBeTypeOf('function');

    // A) Offline navigate when cache is empty must NOT resolve to undefined
    mockFetch.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    let navOfflinePromise: Promise<Response> | null = null;
    onFetch({
      request: {
        method: 'GET',
        mode: 'navigate',
        url: 'https://wayline.test/',
        headers: new Headers(),
      },
      respondWith: (p: Promise<Response>) => {
        navOfflinePromise = p;
      },
    });
    expect(navOfflinePromise).not.toBeNull();
    const offlineResp = await navOfflinePromise!;
    expect(offlineResp).toBeInstanceOf(Response);

    // B) Online navigate returning 500 must NOT poison '/' cache
    mockFetch.mockResolvedValueOnce(
      new Response('Server Error', { status: 500, headers: { 'content-type': 'text/html' } })
    );
    let nav500Promise: Promise<Response> | null = null;
    onFetch({
      request: {
        method: 'GET',
        mode: 'navigate',
        url: 'https://wayline.test/',
        headers: new Headers(),
      },
      respondWith: (p: Promise<Response>) => {
        nav500Promise = p;
      },
    });
    await nav500Promise!;
    await new Promise((r) => setTimeout(r, 10));
    expect(store.has('/')).toBe(false);

    // C) Next.js App Router RSC flight requests must NOT be intercepted
    let rscIntercepted = false;
    onFetch({
      request: {
        method: 'GET',
        mode: 'cors',
        url: 'https://wayline.test/?_rsc=abc123',
        headers: new Headers({ RSC: '1' }),
      },
      respondWith: () => {
        rscIntercepted = true;
      },
    });
    expect(rscIntercepted).toBe(false);

    // D) /maplibre-gl-worker.js should prefer fresh network over stale cache when online
    store.set('https://wayline.test/maplibre-gl-worker.js', new Response('stale-worker', { status: 200 }));
    mockFetch.mockResolvedValueOnce(new Response('fresh-worker', { status: 200 }));
    let workerPromise: Promise<Response> | null = null;
    onFetch({
      request: {
        method: 'GET',
        mode: 'same-origin',
        url: 'https://wayline.test/maplibre-gl-worker.js',
        headers: new Headers(),
      },
      respondWith: (p: Promise<Response>) => {
        workerPromise = p;
      },
    });
    expect(workerPromise).not.toBeNull();
    const workerResp = await workerPromise!;
    expect(await workerResp.text()).toBe('fresh-worker');
  });
});
