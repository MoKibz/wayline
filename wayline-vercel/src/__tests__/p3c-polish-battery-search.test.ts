import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { detectRouteDeviation } from '@/domain/rerouting';
import type { Journey, JourneyProgress, TransportMode } from '@/domain/types';
import { serverCache } from '@/server/cache';
import { searchPlaces } from '@/server/journey-service';

function makeTransitJourney(mode: TransportMode): Journey {
  return {
    id: `j-${mode}`,
    origin: { id: 'A', name: 'Origin', type: 'station' },
    destination: { id: 'B', name: 'Destination', type: 'station' },
    departureTime: '2026-12-24T20:00:00Z',
    estimatedArrivalTime: '2026-12-24T20:20:00Z',
    estimatedDurationMinutes: 20,
    walkingDurationMinutes: 0,
    walkingDistanceMetres: 0,
    changesCount: 0,
    legs: [
      {
        id: `leg-${mode}`,
        mode,
        startLocation: { id: 'A', name: 'Origin', type: 'station' },
        endLocation: { id: 'B', name: 'Destination', type: 'station' },
        intermediateStops: [],
        serviceName: mode,
        instructionSummary: `Take ${mode}`,
        detailedSteps: [],
        departureTime: '2026-12-24T20:00:00Z',
        arrivalTime: '2026-12-24T20:20:00Z',
        estimatedDurationMinutes: 20,
        geometry: {
          type: 'LineString',
          coordinates: [
            [-0.12, 51.51],
            [-0.08, 51.515],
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
        [-0.12, 51.51],
        [-0.08, 51.515],
      ],
    },
    disruptions: [],
    recommendationReasons: ['Fastest'],
    primaryReason: 'Fastest',
    score: 20,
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

describe('P3-C Venue+Neighbourhood Search & Tunnel Off-Route Hardening', () => {
  beforeEach(() => {
    serverCache.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('1. resolves "Dishoom Shoreditch" via venue+neighbourhood proximity fallback when combined OSM query returns empty', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      const parsed = new URL(rawUrl);

      if (parsed.hostname.includes('photon.komoot.io')) {
        const q = (parsed.searchParams.get('q') || '').toLowerCase();
        if (q === 'dishoom shoreditch') {
          // Exact live OSM behaviour: combined string returns empty
          return new Response(JSON.stringify({ features: [] }), {
            status: 200,
            headers: { 'content-type': 'application/json' },
          });
        }
        if (q === 'dishoom') {
          return new Response(
            JSON.stringify({
              features: [
                {
                  geometry: { coordinates: [-0.1269, 51.5124] },
                  properties: {
                    name: 'Dishoom',
                    osm_key: 'amenity',
                    osm_value: 'restaurant',
                    street: "Upper St Martin's Lane",
                    district: 'Covent Garden',
                    postcode: 'WC2H 9FB',
                  },
                },
                {
                  geometry: { coordinates: [-0.0766, 51.5245] },
                  properties: {
                    name: 'Dishoom',
                    osm_key: 'amenity',
                    osm_value: 'restaurant',
                    street: 'Boundary Street',
                    district: 'Whitechapel',
                    postcode: 'E2 7JE',
                  },
                },
                {
                  geometry: { coordinates: [-0.1397, 51.5131] },
                  properties: {
                    name: 'Dishoom',
                    osm_key: 'amenity',
                    osm_value: 'restaurant',
                    street: 'Kingly Street',
                    district: 'Soho',
                    postcode: 'W1B 5QP',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        if (q === 'shoreditch') {
          return new Response(
            JSON.stringify({
              features: [
                {
                  geometry: { coordinates: [-0.078, 51.5255] },
                  properties: {
                    name: 'Shoreditch',
                    osm_key: 'place',
                    osm_value: 'suburb',
                    district: 'Hackney',
                  },
                },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
      }

      if (parsed.hostname.includes('nominatim.openstreetmap.org')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ matches: [], journeys: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const res = await searchPlaces('Dishoom Shoreditch');
    expect(res.matches.length).toBeGreaterThan(0);
    expect(res.matches[0].name).toBe('Dishoom');
    expect(res.matches[0].coordinates?.lat).toBeCloseTo(51.5245, 3);
    expect(res.matches[0].coordinates?.lon).toBeCloseTo(-0.0766, 3);
  });

  it('2. suppresses unreliable underground tunnel off-route alerts for Elizabeth line, DLR, and Overground while keeping surface bus active', () => {
    const offRouteGps = { lat: 51.535, lon: -0.15, accuracy: 25 };
    const progress: JourneyProgress = {
      currentLegIndex: 0,
      phase: 'in_transit',
      completedLegIndices: [],
      startedAt: '2026-12-24T20:00:00Z',
      confirmations: [],
    };

    expect(detectRouteDeviation(makeTransitJourney('tube'), progress, offRouteGps)).toBe(false);
    expect(detectRouteDeviation(makeTransitJourney('elizabeth-line'), progress, offRouteGps)).toBe(false);
    expect(detectRouteDeviation(makeTransitJourney('dlr'), progress, offRouteGps)).toBe(false);
    expect(detectRouteDeviation(makeTransitJourney('overground'), progress, offRouteGps)).toBe(false);
    expect(detectRouteDeviation(makeTransitJourney('public-bus'), progress, offRouteGps)).toBe(true);
  });
});
