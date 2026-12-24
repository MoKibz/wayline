import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '@/domain/constants';
import { rankAndExplainJourneys } from '@/domain/scoring';
import type { Journey, JourneyLeg, JourneyPreferences } from '@/domain/types';
import { serverCache } from '@/server/cache';
import { planJourneys } from '@/server/journey-service';

function makeLeg(partial: Partial<JourneyLeg> & Pick<JourneyLeg, 'id' | 'mode' | 'estimatedDurationMinutes'>): JourneyLeg {
  return {
    startLocation: { id: 'start', name: 'Start', type: 'station' },
    endLocation: { id: 'end', name: 'End', type: 'station' },
    intermediateStops: [],
    serviceName: partial.mode === 'walking' ? 'Walk' : '68',
    instructionSummary: partial.mode === 'walking' ? 'Walk' : 'Take Bus 68',
    detailedSteps: [],
    departureTime: '2026-12-24T20:00:00Z',
    arrivalTime: '2026-12-24T20:10:00Z',
    geometry: { type: 'LineString', coordinates: [[-0.12, 51.5174], [-0.127, 51.5194]] },
    disruptions: [],
    obstacles: [],
    isBlocked: false,
    ...partial,
  };
}

function makeJourney(id: string, duration: number, walkingMins: number, legs: JourneyLeg[]): Journey {
  const transitCount = legs.filter((l) => l.mode !== 'walking').length;
  return {
    id,
    origin: { id: '51.5174,-0.1200', name: 'Holborn', type: 'gps', coordinates: { lat: 51.5174, lon: -0.12 } },
    destination: { id: '51.5194,-0.1270', name: 'British Museum', type: 'poi', coordinates: { lat: 51.5194, lon: -0.127 } },
    departureTime: '2026-12-24T20:00:00Z',
    estimatedArrivalTime: new Date(Date.parse('2026-12-24T20:00:00Z') + duration * 60_000).toISOString(),
    estimatedDurationMinutes: duration,
    walkingDurationMinutes: walkingMins,
    walkingDistanceMetres: walkingMins * 75,
    changesCount: Math.max(0, transitCount - 1),
    legs,
    geometry: { type: 'LineString', coordinates: [[-0.12, 51.5174], [-0.127, 51.5194]] },
    disruptions: [],
    recommendationReasons: [],
    primaryReason: '',
    score: 0,
    isBlocked: false,
    hasUncertainStops: false,
    stepFreeCompliant: true,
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

describe('Smart Routing — Avoid Trivial 1-Stop Bus Micro-Hops', () => {
  beforeEach(() => {
    serverCache.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. recommends walking 2 extra minutes instead of boarding a 1-stop 1-min bus (including TfL alighting stop in path.stopPoints)', () => {
    const oneStopBus = makeJourney('bus-1-stop', 12, 11, [
      makeLeg({ id: 'w1', mode: 'walking', estimatedDurationMinutes: 5 }),
      makeLeg({
        id: 'b1',
        mode: 'public-bus',
        serviceName: '68',
        boardingStopId: '490000100A',
        alightingStopId: '490000101B',
        // Real TfL response puts the alighting stop itself inside path.stopPoints (length 1)
        intermediateStops: [{ id: '490000101B', naptanId: '490000101B', name: 'Museum Street', modes: ['public-bus'], lines: ['68'] }],
        estimatedDurationMinutes: 1,
      }),
      makeLeg({ id: 'w2', mode: 'walking', estimatedDurationMinutes: 6 }),
    ]);

    const directWalk = makeJourney('direct-walk', 14, 14, [
      makeLeg({ id: 'w-all', mode: 'walking', estimatedDurationMinutes: 14 }),
    ]);

    const ranked = rankAndExplainJourneys([oneStopBus, directWalk], DEFAULT_PREFERENCES);
    expect(ranked.recommended?.id).toBe('direct-walk');
    expect(ranked.recommended?.primaryReason.toLowerCase()).toMatch(/walk|1-stop|hop/);
    expect(ranked.alternatives.map((a) => a.id)).toContain('bus-1-stop');
  });

  it('2. recommends Tube + walking 3 extra minutes instead of Tube + changing onto a 1-stop 1-min bus', () => {
    const tubePlusMicroBus = makeJourney('tube-plus-1stop-bus', 25, 6, [
      makeLeg({
        id: 't1',
        mode: 'tube',
        serviceName: 'Central',
        estimatedDurationMinutes: 18,
        intermediateStops: [
          { id: 's1', name: 'Mile End', modes: ['tube'], lines: ['central'] },
          { id: 's2', name: 'Bethnal Green', modes: ['tube'], lines: ['central'] },
          { id: 's3', name: 'Liverpool Street', modes: ['tube'], lines: ['central'] },
        ],
      }),
      makeLeg({ id: 'w1', mode: 'walking', estimatedDurationMinutes: 2 }),
      makeLeg({
        id: 'b1',
        mode: 'public-bus',
        serviceName: '25',
        boardingStopId: '490001',
        alightingStopId: '490002',
        intermediateStops: [{ id: '490002', naptanId: '490002', name: 'Next Stop', modes: ['public-bus'], lines: ['25'] }],
        estimatedDurationMinutes: 1,
      }),
      makeLeg({ id: 'w2', mode: 'walking', estimatedDurationMinutes: 4 }),
    ]);

    const tubePlusWalk = makeJourney('tube-plus-walk', 28, 10, [
      makeLeg({
        id: 't2',
        mode: 'tube',
        serviceName: 'Central',
        estimatedDurationMinutes: 18,
        intermediateStops: [
          { id: 's1', name: 'Mile End', modes: ['tube'], lines: ['central'] },
          { id: 's2', name: 'Bethnal Green', modes: ['tube'], lines: ['central'] },
          { id: 's3', name: 'Liverpool Street', modes: ['tube'], lines: ['central'] },
        ],
      }),
      makeLeg({ id: 'w-end', mode: 'walking', estimatedDurationMinutes: 10 }),
    ]);

    const ranked = rankAndExplainJourneys([tubePlusMicroBus, tubePlusWalk], DEFAULT_PREFERENCES);
    expect(ranked.recommended?.id).toBe('tube-plus-walk');
    expect(ranked.alternatives.map((a) => a.id)).toContain('tube-plus-1stop-bus');
  });

  it('3. still recommends a real multi-stop bus when it meaningfully beats walking (17m 5-stop bus vs 24m walk)', () => {
    const realBus = makeJourney('bus-5-stops', 17, 11, [
      makeLeg({ id: 'w1', mode: 'walking', estimatedDurationMinutes: 6 }),
      makeLeg({
        id: 'b1',
        mode: 'public-bus',
        serviceName: '139',
        boardingStopId: '490010',
        alightingStopId: '490015',
        intermediateStops: [
          { id: '490011', name: 'Stop 1', modes: ['public-bus'], lines: ['139'] },
          { id: '490012', name: 'Stop 2', modes: ['public-bus'], lines: ['139'] },
          { id: '490013', name: 'Stop 3', modes: ['public-bus'], lines: ['139'] },
          { id: '490014', name: 'Stop 4', modes: ['public-bus'], lines: ['139'] },
          { id: '490015', name: 'Stop 5', modes: ['public-bus'], lines: ['139'] },
        ],
        estimatedDurationMinutes: 6,
      }),
      makeLeg({ id: 'w2', mode: 'walking', estimatedDurationMinutes: 5 }),
    ]);

    const longWalk = makeJourney('walk-24m', 24, 24, [
      makeLeg({ id: 'w-all', mode: 'walking', estimatedDurationMinutes: 24 }),
    ]);

    const ranked = rankAndExplainJourneys([realBus, longWalk], DEFAULT_PREFERENCES);
    expect(ranked.recommended?.id).toBe('bus-5-stops');
  });

  it('4. preserves 1-stop bus recommendation when user explicitly selects least-walking or step-free', () => {
    const oneStopBus = makeJourney('bus-1-stop', 11, 5, [
      makeLeg({ id: 'w1', mode: 'walking', estimatedDurationMinutes: 3 }),
      makeLeg({
        id: 'b1',
        mode: 'public-bus',
        serviceName: '68',
        boardingStopId: '490000100A',
        alightingStopId: '490000101B',
        intermediateStops: [],
        estimatedDurationMinutes: 2,
      }),
      makeLeg({ id: 'w2', mode: 'walking', estimatedDurationMinutes: 2 }),
    ]);
    const walkRoute = makeJourney('direct-walk', 13, 13, [
      makeLeg({ id: 'w-all', mode: 'walking', estimatedDurationMinutes: 13 }),
    ]);

    const leastWalkPrefs: JourneyPreferences = { ...DEFAULT_PREFERENCES, profile: 'least-walking' };
    expect(rankAndExplainJourneys([oneStopBus, walkRoute], leastWalkPrefs).recommended?.id).toBe('bus-1-stop');

    const stepFreePrefs: JourneyPreferences = { ...DEFAULT_PREFERENCES, profile: 'step-free', stepFree: true };
    expect(rankAndExplainJourneys([oneStopBus, walkRoute], stepFreePrefs).recommended?.id).toBe('bus-1-stop');
  });

  it('5. proactively fetches a walking alternative in planJourneys when TfL returns only a 1-stop 1-min bus trip', async () => {
    let sawAlternativeWalkingFlag = false;
    let sawWalkingFallbackProbe = false;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url);

      if (url.pathname.startsWith('/Journey/JourneyResults/')) {
        if (url.searchParams.get('alternativeWalking') === 'true') {
          sawAlternativeWalkingFlag = true;
        }
        if (url.searchParams.get('mode') === 'walking') {
          sawWalkingFallbackProbe = true;
          return new Response(
            JSON.stringify({
              journeys: [
                {
                  startDateTime: '2026-12-24T20:00:00',
                  arrivalDateTime: '2026-12-24T20:14:00',
                  duration: 14,
                  legs: [
                    {
                      duration: 14,
                      distance: 980,
                      departureTime: '2026-12-24T20:00:00',
                      arrivalTime: '2026-12-24T20:14:00',
                      mode: { id: 'walking', name: 'walking' },
                      departurePoint: { commonName: 'Holborn', lat: 51.5174, lon: -0.12 },
                      arrivalPoint: { commonName: 'British Museum', lat: 51.5194, lon: -0.127 },
                      instruction: { summary: 'Walk to British Museum', steps: [] },
                      path: { lineString: '[[51.5174,-0.12],[51.5194,-0.127]]' },
                    },
                  ],
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }

        // Initial TfL query omits the pure walk and ONLY returns a silly 1-stop 1-min bus
        return new Response(
          JSON.stringify({
            journeys: [
              {
                startDateTime: '2026-12-24T20:00:00',
                arrivalDateTime: '2026-12-24T20:12:00',
                duration: 12,
                legs: [
                  {
                    duration: 5,
                    distance: 350,
                    departureTime: '2026-12-24T20:00:00',
                    arrivalTime: '2026-12-24T20:05:00',
                    mode: { id: 'walking', name: 'walking' },
                    departurePoint: { commonName: 'Holborn', lat: 51.5174, lon: -0.12 },
                    arrivalPoint: { id: '490000100A', naptanId: '490000100A', commonName: 'Holborn Stop A', lat: 51.518, lon: -0.122 },
                    instruction: { summary: 'Walk to Holborn Stop A', steps: [] },
                    path: { lineString: '[[51.5174,-0.12],[51.518,-0.122]]' },
                  },
                  {
                    duration: 1,
                    departureTime: '2026-12-24T20:05:00',
                    arrivalTime: '2026-12-24T20:06:00',
                    mode: { id: 'bus', name: 'bus' },
                    departurePoint: { id: '490000100A', naptanId: '490000100A', commonName: 'Holborn Stop A', lat: 51.518, lon: -0.122 },
                    arrivalPoint: { id: '490000101B', naptanId: '490000101B', commonName: 'Museum St Stop B', lat: 51.5185, lon: -0.124 },
                    routeOptions: [{ name: '68', lineIdentifier: { id: '68', name: '68' } }],
                    instruction: { summary: '68 Bus towards Euston' },
                    path: {
                      lineString: '[[51.518,-0.122],[51.5185,-0.124]]',
                      stopPoints: [{ id: '490000101B', naptanId: '490000101B', commonName: 'Museum St Stop B', lat: 51.5185, lon: -0.124 }],
                    },
                  },
                  {
                    duration: 6,
                    distance: 420,
                    departureTime: '2026-12-24T20:06:00',
                    arrivalTime: '2026-12-24T20:12:00',
                    mode: { id: 'walking', name: 'walking' },
                    departurePoint: { id: '490000101B', naptanId: '490000101B', commonName: 'Museum St Stop B', lat: 51.5185, lon: -0.124 },
                    arrivalPoint: { commonName: 'British Museum', lat: 51.5194, lon: -0.127 },
                    instruction: { summary: 'Walk to British Museum', steps: [] },
                    path: { lineString: '[[51.5185,-0.124],[51.5194,-0.127]]' },
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname.startsWith('/StopPoint/') && !url.pathname.endsWith('/Disruption')) {
        return new Response(
          JSON.stringify([
            { id: '490000100A', naptanId: '490000100A', commonName: 'Holborn Stop A', lat: 51.518, lon: -0.122, modes: ['bus'] },
            { id: '490000101B', naptanId: '490000101B', commonName: 'Museum St Stop B', lat: 51.5185, lon: -0.124, modes: ['bus'] },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const planned = await planJourneys({
      origin: { id: '51.5174,-0.1200', name: 'Holborn', type: 'gps', coordinates: { lat: 51.5174, lon: -0.12 } },
      destination: { id: '51.5194,-0.1270', name: 'British Museum', type: 'poi', coordinates: { lat: 51.5194, lon: -0.127 } },
      preferences: DEFAULT_PREFERENCES,
    });

    expect(sawAlternativeWalkingFlag).toBe(true);
    expect(sawWalkingFallbackProbe).toBe(true);
    expect(planned.recommended?.legs.every((l) => l.mode === 'walking')).toBe(true);
    expect(planned.alternatives.some((a) => a.legs.some((l) => l.mode === 'public-bus'))).toBe(true);
  });
});
