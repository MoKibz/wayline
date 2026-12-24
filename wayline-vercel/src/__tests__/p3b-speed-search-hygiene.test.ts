import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '@/domain/constants';
import { shortenStationName } from '@/domain/disruptions';
import { useWaylineStore } from '@/store/wayline-store';
import { getLondonDateTimeStrings } from '@/components/docks/SchedulePickerPanel';
import {
  getNetworkStatusAndDisruptions,
  getStopDepartureBoard,
  planJourneys,
  searchPlaces,
} from '@/server/journey-service';
import { GET as getStatusRoute } from '@/app/api/status/route';
import { serverCache } from '@/server/cache';

describe('P3-B Speed, Search, Data Hygiene & Filter Fixes', () => {
  beforeEach(() => {
    serverCache.clear();
    useWaylineStore.setState({ preferences: { ...DEFAULT_PREFERENCES } });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('1. filters non-London National Rail operators out of London Status and cleans raw URL explanations', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Line/Mode/')) {
        return new Response(
          JSON.stringify([
            {
              id: 'bakerloo',
              name: 'Bakerloo',
              modeName: 'tube',
              lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }],
            },
            {
              id: 'thameslink',
              name: 'Thameslink',
              modeName: 'national-rail',
              lineStatuses: [
                {
                  statusSeverity: 0,
                  statusSeverityDescription: 'Special Service',
                  reason: 'https://www.nationalrail.co.uk/service-disruptions/thameslink-20261224/',
                },
              ],
            },
            {
              id: 'scotrail',
              name: 'ScotRail',
              modeName: 'national-rail',
              lineStatuses: [
                {
                  statusSeverity: 0,
                  statusSeverityDescription: 'Special Service',
                  reason: 'https://www.nationalrail.co.uk/service-disruptions/scotrail-glasgow/',
                },
              ],
            },
            {
              id: 'merseyrail',
              name: 'Merseyrail',
              modeName: 'national-rail',
              lineStatuses: [
                {
                  statusSeverity: 0,
                  statusSeverityDescription: 'Special Service',
                  reason: 'Liverpool engineering works',
                },
              ],
            },
            {
              id: 'transpennine-express',
              name: 'TransPennine Express',
              modeName: 'national-rail',
              lineStatuses: [{ statusSeverity: 0, statusSeverityDescription: 'Special Service' }],
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const status = await getNetworkStatusAndDisruptions();
    const lineIds = status.lines.map((l) => l.id);

    expect(lineIds).toContain('bakerloo');
    expect(lineIds).toContain('thameslink');
    expect(lineIds).not.toContain('scotrail');
    expect(lineIds).not.toContain('merseyrail');
    expect(lineIds).not.toContain('transpennine-express');

    // No raw bare URL should leak as plainExplanation
    const thameslinkDisruption = status.disruptions.find((d) => d.lineId === 'thameslink');
    expect(thameslinkDisruption).toBeDefined();
    expect(thameslinkDisruption!.plainExplanation).not.toMatch(/^https?:\/\//i);
  });

  it('2. ranks exact venue matches ("Dishoom Shoreditch") above fuzzy partial matches and deduplicates identical bus stops', async () => {
    let nominatimCalled = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/StopPoint/Search/Dishoom')) {
        return new Response(JSON.stringify({ matches: [] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.includes('photon.komoot.io')) {
        return new Response(
          JSON.stringify({
            features: [
              {
                geometry: { coordinates: [-0.0751, 51.5234] },
                properties: {
                  name: 'Sushi Show Shoreditch',
                  osm_key: 'amenity',
                  osm_value: 'restaurant',
                  district: 'Shoreditch',
                },
              },
              {
                geometry: { coordinates: [-0.0772, 51.5241] },
                properties: {
                  name: 'Shoreditch Grind',
                  osm_key: 'amenity',
                  osm_value: 'cafe',
                  district: 'Shoreditch',
                },
              },
              {
                geometry: { coordinates: [-0.076, 51.5255] },
                properties: {
                  name: 'Shoreditch Boxpark',
                  osm_key: 'shop',
                  osm_value: 'mall',
                  district: 'Shoreditch',
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('nominatim.openstreetmap.org')) {
        nominatimCalled = true;
        return new Response(
          JSON.stringify([
            {
              place_id: 101,
              name: 'Dishoom',
              display_name: 'Dishoom, 7 Boundary Street, Shoreditch, London, E2 7JE, UK',
              lat: '51.5245',
              lon: '-0.0766',
              type: 'restaurant',
              category: 'amenity',
              address: { neighbourhood: 'Shoreditch', road: 'Boundary Street', postcode: 'E2 7JE' },
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/StopPoint/Search/Waterloo')) {
        return new Response(
          JSON.stringify({
            matches: [
              { id: '490G00001', name: 'Waterloo Road', lat: 51.501, lon: -0.111, modes: ['bus'] },
              { id: '490G00002', name: 'Waterloo Road', lat: 51.503, lon: -0.111, modes: ['bus'] },
              { id: '490G00003', name: 'Waterloo Road', lat: 51.505, lon: -0.111, modes: ['bus'] },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ matches: [], journeys: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const dishoomRes = await searchPlaces('Dishoom Shoreditch');
    expect(nominatimCalled).toBe(true);
    expect(dishoomRes.matches[0]?.name).toMatch(/Dishoom/i);

    const waterlooRes = await searchPlaces('Waterloo');
    const identicalWaterlooRoads = waterlooRes.matches.filter(
      (m) => m.name === 'Waterloo Road' && !m.stopLetter
    );
    expect(identicalWaterlooRoads.length).toBeLessThanOrEqual(1);
  });

  it('3. sanitizes raw TfL walking step artifacts ("Continue along enter Bus 68" and bare "Continue along")', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Journey/JourneyResults/')) {
        return new Response(
          JSON.stringify({
            journeys: [
              {
                startDateTime: '2026-12-24T20:00:00',
                arrivalDateTime: '2026-12-24T20:06:00',
                duration: 6,
                legs: [
                  {
                    duration: 6,
                    distance: 320,
                    departureTime: '2026-12-24T20:00:00',
                    arrivalTime: '2026-12-24T20:06:00',
                    mode: { id: 'walking', name: 'walking' },
                    departurePoint: { commonName: 'Waterloo', lat: 51.5032, lon: -0.1123 },
                    arrivalPoint: { commonName: 'Waterloo Bridge', lat: 51.5055, lon: -0.1155 },
                    instruction: {
                      summary: 'Walk to Waterloo Bridge',
                      steps: [
                        {
                          descriptionHeading: 'Continue along',
                          streetName: '',
                          description: 'for 45 metres',
                          turnDirection: 'STRAIGHT',
                          distance: 45,
                        },
                        {
                          descriptionHeading: 'Continue along',
                          streetName: 'enter Bus 68',
                          description: 'enter Bus 68',
                          turnDirection: 'STRAIGHT',
                          distance: 13,
                        },
                      ],
                    },
                    path: { lineString: '[[51.5032,-0.1123],[51.5055,-0.1155]]' },
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const planned = await planJourneys({
      origin: { id: '51.5032,-0.1123', name: 'Waterloo', type: 'gps', coordinates: { lat: 51.5032, lon: -0.1123 } },
      destination: { id: '51.5055,-0.1155', name: 'Waterloo Bridge', type: 'address', coordinates: { lat: 51.5055, lon: -0.1155 } },
      preferences: DEFAULT_PREFERENCES,
    });

    const steps = planned.recommended?.legs[0]?.walkSteps ?? [];
    expect(steps.length).toBe(2);
    expect(steps[0].description).toBe('Continue straight');
    expect(steps[1].description).not.toMatch(/continue along enter/i);
    expect(steps[1].description).toMatch(/Bus 68/i);
  });

  it('4. selects same-direction inbound replacement bus stop when closed stop is inbound', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/StopPoint/490009999B/Disruption')) {
        return new Response(
          JSON.stringify([
            {
              atcoCode: '490009999B',
              commonName: 'Stratford Broadway',
              type: 'Closure',
              description: 'Stop closed due to roadworks.',
            },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/StopPoint/490009999B/Arrivals')) {
        return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      if (url.includes('/StopPoint/490009999B')) {
        return new Response(
          JSON.stringify({
            id: '490009999B',
            naptanId: '490009999B',
            commonName: 'Stratford Broadway',
            stopLetter: 'B',
            lat: 51.541,
            lon: -0.002,
            modes: ['bus'],
            lines: [{ id: '25', name: '25' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/Line/25/Route/Sequence/outbound')) {
        return new Response(
          JSON.stringify({
            stopPointSequences: [
              {
                stopPoint: [
                  { id: '490009999A', name: 'Stratford Broadway', stopLetter: 'A', lat: 51.5411, lon: -0.0021 },
                  { id: '490009998A', name: 'Stratford East Outbound', stopLetter: 'E', lat: 51.5415, lon: -0.001 },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.includes('/Line/25/Route/Sequence/inbound')) {
        return new Response(
          JSON.stringify({
            stopPointSequences: [
              {
                stopPoint: [
                  { id: '490009999B', name: 'Stratford Broadway', stopLetter: 'B', lat: 51.541, lon: -0.002 },
                  { id: '490009998B', name: 'Stratford West Inbound', stopLetter: 'D', lat: 51.5406, lon: -0.0032 },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
    });

    const board = await getStopDepartureBoard('490009999B');
    expect(board.stop.status?.replacementStop?.stopId).toBe('490009998B');
    expect(board.stop.status?.replacementStop?.direction).toBe('inbound');
  });

  it('5. formats midnight London time as 00:05 instead of 24:05', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-25T00:05:00Z'));

    const dt = getLondonDateTimeStrings(0);
    expect(dt.date).toBe('2026-12-25');
    expect(dt.time).toBe('00:05');
  });

  it('6. clears stepFree and allowedModes cleanly when switching preference profiles', () => {
    useWaylineStore.getState().setProfile('step-free');
    expect(useWaylineStore.getState().preferences.stepFree).toBe(true);

    useWaylineStore.getState().setProfile('fastest');
    expect(useWaylineStore.getState().preferences.stepFree).toBe(false);

    useWaylineStore.getState().setProfile('bus-only');
    expect(useWaylineStore.getState().preferences.allowedModes).toEqual(['public-bus']);

    useWaylineStore.getState().setProfile('fewest-changes');
    expect(useWaylineStore.getState().preferences.allowedModes).toEqual([]);

    useWaylineStore.getState().setProfile('bus-only');
    useWaylineStore.getState().setProfile('step-free');
    expect(useWaylineStore.getState().preferences.allowedModes).toEqual([]);
    expect(useWaylineStore.getState().preferences.stepFree).toBe(true);
  });

  it('7. omits authenticatedTier from public GET /api/status response', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    );

    const req = new Request('https://wayline.test/api/status');
    const res = await getStatusRoute(req);
    const body = (await res.json()) as Record<string, unknown>;
    expect(res.status).toBe(200);
    expect(body).not.toHaveProperty('authenticatedTier');
  });

  it('8. shortens verbose TfL station suffixes cleanly for 390px mobile pills', () => {
    expect(shortenStationName('Charing Cross Underground Station')).toBe('Charing Cross');
    expect(shortenStationName('Waterloo Rail Station')).toBe('Waterloo');
    expect(shortenStationName('Stratford DLR Station')).toBe('Stratford');
    expect(shortenStationName('Stratford Bus Station')).toBe('Stratford Bus Station');
    expect(shortenStationName('London Bridge')).toBe('London Bridge');
  });
});
