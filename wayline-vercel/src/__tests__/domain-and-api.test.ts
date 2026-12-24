import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_PREFERENCES } from '@/domain/constants';
import { classifyDisruption } from '@/domain/disruptions';
import { evaluateLiveGpsProgress } from '@/domain/geo';
import { resolveReplanOrigin } from '@/domain/rerouting';
import { POST as planRouteHandler } from '@/app/api/journeys/plan/route';
import { POST as replanRouteHandler } from '@/app/api/journeys/replan/route';
import { GET as searchPlacesHandler } from '@/app/api/places/search/route';
import { GET as statusHandler } from '@/app/api/status/route';
import { GET as nearbyStopsHandler } from '@/app/api/stops/nearby/route';
import { GET as stopBoardHandler } from '@/app/api/stops/[id]/board/route';
import {
  planJourneys,
  replanActiveJourney,
  searchPlaces,
  toTflJourneyPlannerMode,
} from '@/server/journey-service';
import {
  FIXTURE_STOPS,
  makeBusJourneysPayload,
  makeTubeAndBusJourneysPayload,
} from './fixtures/tfl-fixtures';

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Wayline Domain, TfL Integration & Internal API Scenarios', () => {
  // Scenario 1: Planning a journey between two valid London locations
  it('1. plans a genuine journey between two valid London hubs and injects API key server-side', async () => {
    const requestedUrls: URL[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      requestedUrls.push(url);

      if (url.pathname === '/StopPoint/HUBKGX') {
        return jsonResponse(FIXTURE_STOPS.kingsCrossHub);
      }
      if (url.pathname === '/StopPoint/HUBLBG') {
        return jsonResponse(FIXTURE_STOPS.londonBridgeHub);
      }
      if (url.pathname.startsWith('/Journey/JourneyResults/')) {
        return jsonResponse(makeTubeAndBusJourneysPayload());
      }
      if (url.pathname.includes('/Status')) {
        return jsonResponse([
          {
            id: 'northern',
            name: 'Northern',
            lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }],
          },
          {
            id: 'victoria',
            name: 'Victoria',
            lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }],
          },
          {
            id: 'jubilee',
            name: 'Jubilee',
            lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }],
          },
        ]);
      }
      if (url.pathname.endsWith('/Disruption')) {
        return jsonResponse([]);
      }
      if (url.pathname.startsWith('/StopPoint/')) {
        return jsonResponse([
          { id: '940GZZLUKSX', naptanId: '940GZZLUKSX', commonName: "King's Cross", modes: ['tube'] },
          { id: '940GZZLULNB', naptanId: '940GZZLULNB', commonName: 'London Bridge', modes: ['tube'] },
          { id: '940GZZLUGPK', naptanId: '940GZZLUGPK', commonName: 'Green Park', modes: ['tube'] },
        ]);
      }
      return jsonResponse({});
    });

    const res = await planJourneys(
      {
        origin: { id: 'HUBKGX', name: "King's Cross St. Pancras", type: 'hub' },
        destination: { id: 'HUBLBG', name: 'London Bridge', type: 'hub' },
        preferences: DEFAULT_PREFERENCES,
      },
      { TFL_API_KEY: 'secret-server-tfl-key' }
    );

    expect(res.status).toBe('ok');
    expect(res.recommended).not.toBeNull();
    expect(res.recommended?.estimatedDurationMinutes).toBe(16);
    expect(res.recommended?.primaryReason).toMatch(/Fastest available route/i);
    expect(res.alternatives).toHaveLength(1);
    expect(res.alternatives[0].comparisonWithRecommended?.durationDeltaMinutes).toBe(8);
    // Verify GeoJSON [lon, lat] normalization
    expect(res.recommended?.legs[0].geometry.coordinates[0]).toEqual([-0.1238, 51.5308]);
    // Verify server key sent upstream and never leaked into response
    expect(requestedUrls.every((u) => u.searchParams.get('app_key') === 'secret-server-tfl-key')).toBe(
      true
    );
    expect(JSON.stringify(res)).not.toContain('secret-server-tfl-key');
  });

  // Scenario 2: Searching using a postcode
  it('2. resolves London postcodes with borough disambiguation and filters out non-London towns', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.hostname === 'api.postcodes.io') {
        return jsonResponse({
          result: [
            {
              postcode: 'SW1A 1AA',
              admin_district: 'Westminster',
              region: 'London',
              latitude: 51.501009,
              longitude: -0.141588,
            },
          ],
        });
      }
      if (url.pathname.startsWith('/StopPoint/Search/')) {
        return jsonResponse({
          matches: [
            {
              id: 'HUBSRA',
              name: 'Stratford',
              zone: '2/3',
              lat: 51.5415,
              lon: -0.0024,
              modes: ['tube', 'elizabeth-line', 'dlr', 'bus'],
            },
            {
              // Non-London station that must be excluded!
              id: '910GSOAV',
              name: 'Stratford-upon-Avon Rail Station',
              lat: 52.1942,
              lon: -1.7162,
              modes: ['national-rail'],
            },
          ],
        });
      }
      return jsonResponse({ matches: [] });
    });

    const pcRes = await searchPlaces('SW1A 1AA');
    expect(pcRes.matches[0].name).toBe('SW1A 1AA');
    expect(pcRes.matches[0].type).toBe('postcode');
    expect(pcRes.matches[0].area).toContain('Westminster');

    const stratfordRes = await searchPlaces('Stratford');
    expect(stratfordRes.matches.some((m) => m.id === 'HUBSRA')).toBe(true);
    expect(stratfordRes.matches.some((m) => m.id === '910GSOAV')).toBe(false);
  });

  // Scenario 3: Resolving ambiguous station or destination names
  it('3. returns structured disambiguation choices when multiple London locations match', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse(
        {
          toLocationDisambiguation: {
            matchStatus: 'list',
            disambiguationOptions: [
              {
                parameterValue: '1000105',
                matchQuality: 980,
                place: {
                  commonName: ' Hammersmith & Fulham, Hammersmith (Dist&Picc Line)',
                  placeType: 'StopPoint',
                  lat: 51.4927,
                  lon: -0.2237,
                  modes: ['tube'],
                },
              },
              {
                parameterValue: '1000106',
                matchQuality: 975,
                place: {
                  commonName: 'Hammersmith & Fulham, Hammersmith (H&C Line)',
                  placeType: 'StopPoint',
                  lat: 51.4936,
                  lon: -0.2251,
                  modes: ['tube'],
                },
              },
            ],
          },
        },
        300
      )
    );

    const res = await planJourneys({
      origin: { id: '51.5308,-0.1238', name: "King's Cross", type: 'station' },
      destination: { id: 'Hammersmith', name: 'Hammersmith', type: 'station' },
      preferences: DEFAULT_PREFERENCES,
    });

    expect(res.status).toBe('disambiguation');
    expect(res.disambiguation?.destinationOptions).toHaveLength(2);
    expect(res.disambiguation?.destinationOptions[0].area).toContain('Hammersmith');
  });

  // Scenario 4 & 5: Planning a bus-only journey & enforcing selected transport preferences
  it('4 & 5. maps Bus-Only to verified TfL mode=bus and strictly rejects Underground/rail candidates', async () => {
    expect(toTflJourneyPlannerMode('public-bus')).toBe('bus');
    expect(toTflJourneyPlannerMode('train')).toBe('national-rail');

    let capturedModeParam = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname.startsWith('/Journey/JourneyResults/')) {
        capturedModeParam = url.searchParams.get('mode') || '';
        return jsonResponse({
          journeys: [
            // Even if upstream returned a mixed Tube journey, Bus-Only must filter it out
            ...makeTubeAndBusJourneysPayload().journeys,
            ...makeBusJourneysPayload().journeys,
          ],
        });
      }
      if (url.pathname.endsWith('/Disruption')) return jsonResponse([]);
      if (url.pathname.includes('/Status')) return jsonResponse([]);
      if (url.pathname.startsWith('/StopPoint/')) {
        return jsonResponse([
          FIXTURE_STOPS.stratfordBusStopA,
          {
            ...FIXTURE_STOPS.stratfordBusStopC,
            lines: [
              { id: '25', name: '25' },
              { id: '86', name: '86' },
            ],
          },
          {
            ...FIXTURE_STOPS.ilfordStopL,
            lines: [
              { id: '25', name: '25' },
              { id: '86', name: '86' },
            ],
          },
        ]);
      }
      return jsonResponse({});
    });

    const res = await planJourneys({
      origin: { id: '51.5425,-0.0042', name: 'Stratford', type: 'station' },
      destination: { id: '51.5584,0.0706', name: 'Ilford Broadway', type: 'bus_stop' },
      preferences: {
        ...DEFAULT_PREFERENCES,
        profile: 'bus-only',
        allowedModes: ['public-bus'],
      },
    });

    expect(capturedModeParam).toContain('bus');
    expect(capturedModeParam).not.toContain('public-bus');
    expect(res.recommended).not.toBeNull();
    expect(
      res.recommended?.legs.every((l) => l.mode === 'public-bus' || l.mode === 'walking')
    ).toBe(true);
  });

  // Scenario 6: Rejecting a journey affected by a confirmed essential stop closure & verifying replacement stop
  it('6. rejects a bus journey whose boarding stop is reported closed and recommends an open route + verified Stop C', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname.startsWith('/Journey/JourneyResults/')) {
        return jsonResponse(makeBusJourneysPayload());
      }
      if (url.pathname.endsWith('/Disruption')) {
        return jsonResponse([
          {
            atcoCode: '490000226A',
            type: 'Closure',
            description: 'Bus Stop Closed - Stratford Bus Station Stop A temporarily closed',
            fromDate: '2026-01-01T00:00:00Z',
            toDate: '2027-12-31T23:59:00Z',
            concernedLines: [{ id: '25', direction: 'outbound' }],
          },
        ]);
      }
      if (url.pathname.includes('/Route/Sequence/outbound')) {
        return jsonResponse({
          stopPointSequences: [
            {
              stopPoint: [
                {
                  id: '490000226A',
                  name: 'Stratford Bus Station',
                  stopLetter: 'A',
                  lat: 51.5416,
                  lon: -0.0034,
                  lines: [{ id: '25' }],
                },
                {
                  id: '490000226C',
                  name: 'Stratford High Street',
                  stopLetter: 'C',
                  towards: 'Ilford',
                  lat: 51.5398,
                  lon: -0.0018,
                  lines: [{ id: '25' }, { id: '86' }],
                },
              ],
            },
          ],
        });
      }
      if (url.pathname.includes('/Status')) return jsonResponse([]);
      if (url.pathname.startsWith('/StopPoint/')) {
        return jsonResponse([
          FIXTURE_STOPS.stratfordBusStopA,
          {
            ...FIXTURE_STOPS.stratfordBusStopC,
            lines: [
              { id: '25', name: '25' },
              { id: '86', name: '86' },
            ],
          },
          {
            ...FIXTURE_STOPS.ilfordStopL,
            lines: [
              { id: '25', name: '25' },
              { id: '86', name: '86' },
            ],
          },
        ]);
      }
      return jsonResponse({});
    });

    const res = await planJourneys({
      origin: { id: '51.5425,-0.0042', name: 'Stratford Plaza', type: 'station' },
      destination: { id: '51.5584,0.0706', name: 'Ilford Broadway', type: 'bus_stop' },
      preferences: { ...DEFAULT_PREFERENCES, profile: 'bus-only', allowedModes: ['public-bus'] },
    });

    // Route 1 (Bus 25 from closed Stop A) must be rejected; Route 2 (Bus 86 from open Stop C) wins!
    expect(res.status).toBe('ok');
    expect(res.rejectedBlockedCount).toBe(1);
    expect(res.recommended?.legs[1].serviceName).toBe('86');
    expect(res.recommended?.recommendationReasons).toContain(
      'Avoids a reported bus stop closure'
    );
  });

  // Scenario 7: Handling an unknown stop status
  it('7. marks stops as status_unavailable (never open) when the TfL stop disruption feed fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname.startsWith('/Journey/JourneyResults/')) {
        return jsonResponse(makeBusJourneysPayload());
      }
      if (url.pathname.endsWith('/Disruption')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (url.pathname.includes('/Status')) return jsonResponse([]);
      if (url.pathname.startsWith('/StopPoint/')) {
        return jsonResponse([
          FIXTURE_STOPS.stratfordBusStopA,
          FIXTURE_STOPS.stratfordBusStopC,
          FIXTURE_STOPS.ilfordStopL,
        ]);
      }
      return jsonResponse({});
    });

    const res = await planJourneys({
      origin: { id: '51.5425,-0.0042', name: 'Stratford Plaza', type: 'station' },
      destination: { id: '51.5584,0.0706', name: 'Ilford Broadway', type: 'bus_stop' },
      preferences: { ...DEFAULT_PREFERENCES, profile: 'bus-only' },
    });

    expect(res.recommended?.hasUncertainStops).toBe(true);
    expect(res.recommended?.freshness.hasIncompleteDisruptionData).toBe(true);
    const transitLeg = res.recommended?.legs.find((l) => l.mode === 'public-bus');
    expect(transitLeg?.boardingStopStatus?.category).toBe('status_unavailable');
  });

  // Scenario 8: Handling station closure & disruption scopes accurately
  it('8. differentiates pass-through non-stopping, lift step-free failures, and full station closures', () => {
    // Non-stopping blocks boarding, but does NOT block passing straight through
    const nonStopBoard = classifyDisruption({
      rawText: 'Northern line trains are not stopping at Angel station.',
      role: 'boarding',
      mode: 'tube',
    });
    const nonStopPass = classifyDisruption({
      rawText: 'Northern line trains are not stopping at Angel station.',
      role: 'passthrough',
      mode: 'tube',
    });
    expect(nonStopBoard.blocksLeg).toBe(true);
    expect(nonStopPass.blocksLeg).toBe(false);

    // Lift failure does NOT block standard users, DOES block step-free users
    const liftStandard = classifyDisruption({
      rawText: 'No step-free access due to lift out of order at Green Park.',
      role: 'interchange',
      mode: 'tube',
      stepFreeRequired: false,
    });
    const liftStepFree = classifyDisruption({
      rawText: 'No step-free access due to lift out of order at Green Park.',
      role: 'interchange',
      mode: 'tube',
      stepFreeRequired: true,
    });
    expect(liftStandard.blocksLeg).toBe(false);
    expect(liftStepFree.blocksLeg).toBe(true);
  });

  // Scenarios 11, 12 & 13: Detecting a new disruption, mid-vehicle next-stop replanning & preserving preferences
  it('11, 12 & 13. detects a newly reported closure during active travel, picks next practical alighting stop, and preserves Bus-Only preference', async () => {
    let replanModeParam = '';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = new URL(typeof input === 'string' ? input : input.toString());
      if (url.pathname.startsWith('/Journey/JourneyResults/')) {
        replanModeParam = url.searchParams.get('mode') || '';
        return jsonResponse(makeBusJourneysPayload());
      }
      if (url.pathname.endsWith('/Disruption')) {
        // Stop A is now closed!
        return jsonResponse([
          {
            atcoCode: '490000226A',
            type: 'Closure',
            description: 'Stop A closed due to emergency roadworks',
            concernedLines: [{ id: '25', direction: 'outbound' }],
          },
        ]);
      }
      if (url.pathname.includes('/Status')) return jsonResponse([]);
      if (url.pathname.startsWith('/StopPoint/')) {
        return jsonResponse([
          FIXTURE_STOPS.stratfordBusStopA,
          {
            ...FIXTURE_STOPS.stratfordBusStopC,
            lines: [{ id: '25' }, { id: '86' }],
          },
          {
            ...FIXTURE_STOPS.ilfordStopL,
            lines: [{ id: '25' }, { id: '86' }],
          },
        ]);
      }
      return jsonResponse({});
    });

    // Verify mid-vehicle resolveReplanOrigin selects next practical upcoming stop rather than raw tunnel/road GPS
    const activeOrigin = resolveReplanOrigin(
      {
        id: 'old-bus-25-journey',
        origin: { id: 'start', name: 'Stratford', type: 'station' },
        destination: { id: 'end', name: 'Ilford', type: 'bus_stop' },
        departureTime: '2026-12-13T19:00:00',
        estimatedArrivalTime: '2026-12-13T19:28:00',
        estimatedDurationMinutes: 28,
        walkingDurationMinutes: 4,
        walkingDistanceMetres: 280,
        changesCount: 0,
        legs: [
          {
            id: 'bus-leg',
            mode: 'public-bus',
            startLocation: { id: '490000226A', name: 'Stratford Stop A', type: 'bus_stop' },
            endLocation: { id: '490008465L', name: 'Ilford Broadway', type: 'bus_stop' },
            intermediateStops: [
              {
                id: '490000226C',
                naptanId: '490000226C',
                name: 'Stratford High Street',
                stopLetter: 'C',
                coordinates: { lat: 51.5398, lon: -0.0018 },
                modes: ['public-bus'],
                lines: ['25'],
              },
            ],
            serviceId: '25',
            serviceName: '25',
            instructionSummary: 'Bus 25',
            detailedSteps: [],
            departureTime: '2026-12-13T19:04:00',
            arrivalTime: '2026-12-13T19:28:00',
            estimatedDurationMinutes: 24,
            geometry: { type: 'LineString', coordinates: [] },
            disruptions: [],
            obstacles: [],
            isBlocked: false,
          },
        ],
        geometry: { type: 'LineString', coordinates: [] },
        disruptions: [],
        recommendationReasons: [],
        primaryReason: '',
        score: 0,
        isBlocked: false,
        hasUncertainStops: false,
        stepFreeCompliant: true,
        accessibilityNotes: [],
        freshness: {
          fetchedAt: '2026-12-13T19:00:00Z',
          lineStatusCheckedAt: null,
          stopStatusCheckedAt: null,
          isCached: false,
          isOfflineFallback: false,
          hasIncompleteDisruptionData: false,
        },
      },
      {
        currentLegIndex: 0,
        phase: 'in_transit',
        completedLegIndices: [],
        startedAt: '2026-12-13T19:00:00Z',
        confirmations: [],
      }
    );

    expect(activeOrigin.id).toBe('490000226C');
    expect(activeOrigin.name).toContain('Stop C');

    const replanned = await replanActiveJourney({
      currentJourneyId: 'public-bus:25:490000226A:490008465L:outbound',
      destination: { id: '51.5584,0.0706', name: 'Ilford Broadway', type: 'bus_stop' },
      preferences: { ...DEFAULT_PREFERENCES, profile: 'bus-only', allowedModes: ['public-bus'] },
      currentLegIndex: 0,
      phase: 'wait_to_board',
      replanOrigin: activeOrigin,
    });

    expect(replanModeParam).toContain('bus');
    expect(replanned.reroute?.triggered).toBe(true);
    expect(replanned.reroute?.replacementJourney?.legs[1].serviceName).toBe('86');
    expect(
      replanned.reroute?.replacementJourney?.legs.every(
        (l) => l.mode === 'public-bus' || l.mode === 'walking'
      )
    ).toBe(true);
  });

  // Scenario 15 & 20: Handling malformed/HTML/empty API responses & Vercel route handler contracts
  it('15 & 20. handles malformed HTML/empty upstream responses gracefully and validates Next.js API Route Handlers', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<html>502 Bad Gateway</html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      })
    );

    const badStatusRes = await statusHandler(
      new Request('https://wayline-wayline-vercel.vercel.app/api/status')
    );
    expect(badStatusRes.status).toBe(502);
    const badJson = await badStatusRes.json();
    expect(badJson.code).toBe('MALFORMED_RESPONSE');

    // Validation check on POST /api/journeys/plan
    const sameEndpointsReq = new Request(
      'https://wayline-wayline-vercel.vercel.app/api/journeys/plan',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          origin: { id: 'HUBSRA', name: 'Stratford', type: 'hub' },
          destination: { id: 'HUBSRA', name: 'Stratford', type: 'hub' },
        }),
      }
    );
    const validationRes = await planRouteHandler(sameEndpointsReq);
    expect(validationRes.status).toBe(400);

    // Short query check on GET /api/places/search
    const shortSearch = await searchPlacesHandler(
      new Request('https://wayline-wayline-vercel.vercel.app/api/places/search?q=a')
    );
    expect(shortSearch.status).toBe(200);
    expect((await shortSearch.json()).matches).toEqual([]);

    // Malformed JSON check on POST /api/journeys/replan
    const malformedReplan = await replanRouteHandler(
      new Request('https://wayline-wayline-vercel.vercel.app/api/journeys/replan', {
        method: 'POST',
        body: '{invalid-json',
      })
    );
    expect(malformedReplan.status).toBe(400);
  });

  // Scenario 22: Real TfL fare parsing + structured street-level walking turns
  it('22. parses real TfL PAYG fares and street-level walking turn steps without fabricating missing fares', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Journey/JourneyResults/')) {
        return jsonResponse({
          journeys: [
            {
              startDateTime: '2026-12-23T10:00:00Z',
              arrivalDateTime: '2026-12-23T10:18:00Z',
              duration: 18,
              fare: {
                totalCost: 300,
                fares: [
                  {
                    lowZone: 1,
                    highZone: 1,
                    cost: 300,
                    isHopperFare: false,
                    chargeLevel: 'Off Peak',
                    peak: 310,
                    offPeak: 300,
                  },
                ],
              },
              legs: [
                {
                  duration: 6,
                  distance: 420,
                  mode: { id: 'walking', name: 'walking' },
                  departureTime: '2026-12-23T10:00:00Z',
                  arrivalTime: '2026-12-23T10:06:00Z',
                  instruction: {
                    summary: 'Walk to Waterloo Station',
                    steps: [
                      {
                        description: 'The Balcony for 22 metres',
                        descriptionHeading: 'Continue along ',
                        turnDirection: 'STRAIGHT',
                        streetName: 'The Balcony',
                        distance: 22,
                        cumulativeDistance: 22,
                      },
                      {
                        description: 'for 11 metres',
                        descriptionHeading: 'Take a slight right',
                        turnDirection: 'SLIGHT_RIGHT',
                        streetName: '',
                        distance: 11,
                        cumulativeDistance: 33,
                      },
                      {
                        description: 'on to York Road, continue for 264 metres',
                        descriptionHeading: 'Turn left',
                        turnDirection: 'LEFT',
                        streetName: 'York Road',
                        distance: 264,
                        cumulativeDistance: 264,
                        skyDirection: 117,
                        latitude: 51.50396,
                        longitude: -0.1141,
                      },
                      {
                        description: 'on to Leake Street, continue for 156 metres',
                        descriptionHeading: 'Turn right',
                        turnDirection: 'RIGHT',
                        streetName: 'Leake Street',
                        distance: 156,
                        cumulativeDistance: 420,
                        skyDirection: 185,
                        latitude: 51.50232,
                        longitude: -0.11633,
                      },
                      {
                        description: 'on to enter Underground Bakerloo, continue for 1 metres',
                        descriptionHeading: 'Continue along ',
                        turnDirection: 'UNKNOWN',
                        streetName: 'enter Underground Bakerloo',
                        distance: 1,
                        cumulativeDistance: 421,
                      },
                    ],
                  },
                  departurePoint: { commonName: 'Start', lat: 51.5045, lon: -0.1128 },
                  arrivalPoint: { commonName: 'Waterloo Underground Station', naptanId: '940GZZLUWLO', lat: 51.5032, lon: -0.1148 },
                  path: { lineString: '[[51.5045,-0.1128],[51.50396,-0.1141],[51.5032,-0.1148]]' },
                },
                {
                  duration: 12,
                  mode: { id: 'tube', name: 'tube' },
                  departureTime: '2026-12-23T10:06:00Z',
                  arrivalTime: '2026-12-23T10:18:00Z',
                  routeOptions: [{ name: 'Bakerloo', direction: 'inbound', lineIdentifier: { id: 'bakerloo', name: 'Bakerloo' } }],
                  departurePoint: { commonName: 'Waterloo Underground Station', naptanId: '940GZZLUWLO', lat: 51.5032, lon: -0.1148 },
                  arrivalPoint: { commonName: 'Oxford Circus Underground Station', naptanId: '940GZZLUOXC', lat: 51.5152, lon: -0.1419 },
                  path: { lineString: '[[51.5032,-0.1148],[51.5152,-0.1419]]', stopPoints: [] },
                },
              ],
            },
          ],
        });
      }
      if (url.includes('/StopPoint/') && url.includes('/Disruption')) return jsonResponse([]);
      if (url.includes('/StopPoint/')) return jsonResponse([]);
      if (url.includes('/Line/')) return jsonResponse([]);
      return jsonResponse({});
    });

    const res = await planJourneys({
      origin: { id: '51.5045,-0.1128', name: 'Current location', type: 'gps', coordinates: { lat: 51.5045, lon: -0.1128 } },
      destination: { id: '940GZZLUOXC', name: 'Oxford Circus Underground Station', type: 'station' },
      preferences: DEFAULT_PREFERENCES,
    });

    expect(res.status).toBe('ok');
    expect(res.recommended?.fare?.formattedCost).toBe('£3.00');
    expect(res.recommended?.fare?.chargeLevel).toBe('Off Peak');
    expect(res.recommended?.fare?.lowZone).toBe(1);

    const walkSteps = res.recommended?.legs[0].walkSteps ?? [];
    expect(walkSteps).toHaveLength(4); // synthetic 1m UNKNOWN gate stub filtered out
    expect(walkSteps[0].description).toBe('Continue along The Balcony');
    expect(walkSteps[1].streetName).toBe('');
    expect(walkSteps[1].description).toBe('Take a slight right');
    expect(walkSteps[2].turnDirection).toBe('LEFT');
    expect(walkSteps[2].streetName).toBe('York Road');
    expect(walkSteps[2].description).toBe('Turn left onto York Road');
    expect(walkSteps[3].turnDirection).toBe('RIGHT');
  });

  // Scenario 23: Urban-canyon GPS accuracy rejection prevents false stage flips & bogus off-route strikes
  it('23. ignores noisy >45m urban-canyon GPS fixes while advancing walk turn steps on accurate fixes', () => {
    const journey = {
      id: 'walk-test',
      origin: { id: 'o', name: 'Start', type: 'gps' as const, coordinates: { lat: 51.5045, lon: -0.1128 } },
      destination: { id: 'd', name: 'Waterloo', type: 'station' as const, coordinates: { lat: 51.50232, lon: -0.11633 } },
      departureTime: '2026-12-23T10:00:00Z',
      estimatedArrivalTime: '2026-12-23T10:06:00Z',
      estimatedDurationMinutes: 6,
      walkingDurationMinutes: 6,
      walkingDistanceMetres: 420,
      changesCount: 0,
      legs: [
        {
          id: 'walk-0',
          mode: 'walking' as const,
          startLocation: { id: 'o', name: 'Start', type: 'gps' as const },
          endLocation: { id: 'd', name: 'Waterloo', type: 'station' as const },
          intermediateStops: [],
          serviceName: 'Walk',
          instructionSummary: 'Walk to Waterloo',
          detailedSteps: [],
          walkSteps: [
            {
              heading: 'Turn left',
              streetName: 'York Road',
              description: 'Turn left onto York Road',
              turnDirection: 'LEFT' as const,
              distanceMetres: 180,
              cumulativeDistanceMetres: 180,
              coordinates: { lat: 51.50396, lon: -0.1141 },
            },
            {
              heading: 'Turn right',
              streetName: 'Leake Street',
              description: 'Turn right onto Leake Street',
              turnDirection: 'RIGHT' as const,
              distanceMetres: 240,
              cumulativeDistanceMetres: 420,
              coordinates: { lat: 51.50232, lon: -0.11633 },
            },
          ],
          departureTime: '2026-12-23T10:00:00Z',
          arrivalTime: '2026-12-23T10:06:00Z',
          estimatedDurationMinutes: 6,
          distanceMetres: 420,
          geometry: {
            type: 'LineString' as const,
            coordinates: [
              [-0.1128, 51.5045],
              [-0.1141, 51.50396],
              [-0.11633, 51.50232],
            ] as [number, number][],
          },
          disruptions: [],
          obstacles: [],
          isBlocked: false,
        },
      ],
      geometry: {
        type: 'LineString' as const,
        coordinates: [
          [-0.1128, 51.5045],
          [-0.1141, 51.50396],
          [-0.11633, 51.50232],
        ] as [number, number][],
      },
      disruptions: [],
      recommendationReasons: ['Fastest'],
      primaryReason: 'Fastest',
      score: 6,
      isBlocked: false,
      hasUncertainStops: false,
      stepFreeCompliant: true,
      accessibilityNotes: [],
      freshness: {
        fetchedAt: '2026-12-23T10:00:00Z',
        lineStatusCheckedAt: null,
        stopStatusCheckedAt: null,
        isCached: false,
        isOfflineFallback: false,
        hasIncompleteDisruptionData: false,
      },
    };

    const initialProgress = {
      currentLegIndex: 0,
      phase: 'walking_leg' as const,
      completedLegIndices: [],
      startedAt: '2026-12-23T10:00:00Z',
      confirmations: [],
    };

    // Noisy 80m urban canyon bounce far off route must NOT trigger off-route strike or false arrival
    const noisyDecision = evaluateLiveGpsProgress(journey, initialProgress, {
      lat: 51.509,
      lon: -0.105,
      accuracy: 80,
    });
    expect(noisyDecision.autoFinished).toBe(false);
    expect(noisyDecision.triggerOffRouteReplan).toBe(false);
    expect(noisyDecision.nextProgress.gpsLowAccuracy).toBe(true);
    expect(noisyDecision.nextProgress.offRouteStrikes ?? 0).toBe(0);

    // Accurate 12m fix past the 180m first turn should advance activeWalkStepIndex to 1 (Leake Street)
    const accurateDecision = evaluateLiveGpsProgress(journey, noisyDecision.nextProgress, {
      lat: 51.5032,
      lon: -0.1151,
      accuracy: 12,
    });
    expect(accurateDecision.nextProgress.gpsLowAccuracy).toBe(false);
    expect(accurateDecision.nextProgress.activeWalkStepIndex).toBe(1);
  });

  // Scenario 24: Photon + Nominatim London POI / venue search alongside TfL stops
  it('24. resolves everyday London venues and campuses via Photon and Nominatim bounded to Greater London', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/StopPoint/Search/')) {
        return jsonResponse({ matches: [] });
      }
      if (url.includes('photon.komoot.io')) {
        if (url.toLowerCase().includes('ucl')) {
          return jsonResponse({
            features: [
              {
                geometry: { coordinates: [-0.13348, 51.52567] },
                properties: {
                  name: "Students' Union UCL",
                  osm_key: 'amenity',
                  osm_value: 'university',
                  district: 'Bloomsbury',
                  postcode: 'WC1H 0AY',
                },
              },
            ],
          });
        }
        return jsonResponse({ features: [] });
      }
      if (url.includes('/Journey/JourneyResults/')) {
        return jsonResponse({ fromLocationDisambiguation: { disambiguationOptions: [] } });
      }
      if (url.includes('nominatim.openstreetmap.org')) {
        return jsonResponse([
          {
            place_id: 901,
            name: 'Dishoom',
            display_name: 'Dishoom, 7 Boundary Street, Shoreditch, London',
            lat: '51.5245',
            lon: '-0.0766',
            category: 'amenity',
            type: 'restaurant',
            address: { suburb: 'Shoreditch' },
          },
        ]);
      }
      return jsonResponse({});
    });

    const ucl = await searchPlaces('UCL Student Centre');
    expect(ucl.matches.length).toBeGreaterThanOrEqual(1);
    expect(ucl.matches[0].name).toContain('UCL');
    expect(ucl.matches[0].type).toBe('poi');

    const dishoom = await searchPlaces('Dishoom Shoreditch');
    expect(dishoom.matches.length).toBeGreaterThanOrEqual(1);
    expect(dishoom.matches[0].name).toBe('Dishoom');
    expect(dishoom.matches[0].area).toContain('Shoreditch');
  });

  // Scenario 25: Nearby London stops & live tap-a-stop departure board with closure status
  it('25. serves nearby London stops sorted by distance and live departure boards with closure status', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/StopPoint?lat=')) {
        return jsonResponse({
          stopPoints: [
            {
              naptanId: '940GZZLUOXC',
              commonName: 'Oxford Circus Underground Station',
              lat: 51.5152,
              lon: -0.1419,
              distance: 72,
              modes: ['tube'],
              lines: [{ id: 'bakerloo', name: 'Bakerloo' }, { id: 'victoria', name: 'Victoria' }],
            },
            {
              naptanId: '490000173RG',
              commonName: 'Oxford Circus / Regent Street',
              stopLetter: 'RG',
              lat: 51.5154,
              lon: -0.1416,
              distance: 48,
              modes: ['bus'],
              lines: [{ id: '12', name: '12' }, { id: '159', name: '159' }],
            },
          ],
        });
      }
      if (url.includes('/StopPoint/490000173RG/Arrivals')) {
        return jsonResponse([
          {
            id: 'arr-1',
            naptanId: '490000173RG',
            stationName: 'Oxford Circus / Regent Street',
            lineId: '159',
            lineName: '159',
            modeName: 'bus',
            destinationName: 'Streatham',
            timeToStation: 130,
            expectedArrival: '2026-12-23T12:02:10Z',
          },
        ]);
      }
      if (url.includes('/StopPoint/490000173RG/Disruption')) {
        return jsonResponse([]);
      }
      if (url.includes('/StopPoint/490000173RG')) {
        return jsonResponse({
          naptanId: '490000173RG',
          commonName: 'Oxford Circus / Regent Street',
          stopLetter: 'RG',
          lat: 51.5154,
          lon: -0.1416,
          modes: ['bus'],
          lines: [{ id: '159', name: '159' }],
        });
      }
      return jsonResponse({});
    });

    const nearbyRes = await nearbyStopsHandler(
      new Request('https://wayline-wayline-vercel.vercel.app/api/stops/nearby?lat=51.5152&lon=-0.1419')
    );
    expect(nearbyRes.status).toBe(200);
    const nearbyJson = await nearbyRes.json();
    expect(nearbyJson.stops).toHaveLength(2);
    expect(nearbyJson.stops[0].stopLetter).toBe('RG');
    expect(nearbyJson.stops[0].distanceMetres).toBe(48);

    const boardRes = await stopBoardHandler(
      new Request('https://wayline-wayline-vercel.vercel.app/api/stops/490000173RG/board'),
      { params: Promise.resolve({ id: '490000173RG' }) }
    );
    expect(boardRes.status).toBe(200);
    const boardJson = await boardRes.json();
    expect(boardJson.stop.stopLetter).toBe('RG');
    expect(boardJson.stop.status.category).toBe('no_reported_disruption');
    expect(boardJson.arrivals).toHaveLength(1);
    expect(boardJson.arrivals[0].lineName).toBe('159');
  });

  // Scenario 26: Hydrates real coordinates on rail/Tube intermediateStops via cached /StopPoint/{ids} batch
  it('26. hydrates real coordinates on rail/Tube intermediateStops via cached /StopPoint/{ids} batch', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Journey/JourneyResults/')) {
        return jsonResponse({
          journeys: [
            {
              startDateTime: '2026-12-24T09:00:00Z',
              arrivalDateTime: '2026-12-24T09:10:00Z',
              duration: 10,
              legs: [
                {
                  duration: 10,
                  mode: { id: 'tube', name: 'tube' },
                  departureTime: '2026-12-24T09:00:00Z',
                  arrivalTime: '2026-12-24T09:10:00Z',
                  departurePoint: {
                    naptanId: '940GZZLUVIC',
                    commonName: 'Victoria Underground Station',
                    lat: 51.4965,
                    lon: -0.1447,
                  },
                  arrivalPoint: {
                    naptanId: '940GZZLUKSX',
                    commonName: "King's Cross St. Pancras Underground Station",
                    lat: 51.5308,
                    lon: -0.1238,
                  },
                  routeOptions: [
                    {
                      name: 'Victoria',
                      lineIdentifier: { id: 'victoria', name: 'Victoria' },
                      directions: ['Walthamstow Central'],
                    },
                  ],
                  path: {
                    lineString: '[[51.4965,-0.1447],[51.5067,-0.1428],[51.5152,-0.1419],[51.5246,-0.1381],[51.5308,-0.1238]]',
                    // Real TfL JourneyResults returns Identifier objects without lat/lon
                    stopPoints: [
                      { id: '940GZZLUOXC', name: 'Oxford Circus Underground Station' },
                      { id: '940GZZLUWRR', name: 'Warren Street Underground Station' },
                    ],
                  },
                },
              ],
            },
          ],
        });
      }
      if (url.includes('/Line/victoria/Status')) {
        return jsonResponse([{ id: 'victoria', name: 'Victoria', lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }] }]);
      }
      if (url.includes('/StopPoint/') && url.includes('/Disruption')) {
        return jsonResponse([]);
      }
      if (url.includes('/StopPoint/')) {
        const items = [];
        if (url.includes('940GZZLUVIC')) {
          items.push({ naptanId: '940GZZLUVIC', commonName: 'Victoria Underground Station', lat: 51.4965, lon: -0.1447, modes: ['tube'] });
        }
        if (url.includes('940GZZLUKSX')) {
          items.push({ naptanId: '940GZZLUKSX', commonName: "King's Cross St. Pancras Underground Station", lat: 51.5308, lon: -0.1238, modes: ['tube'] });
        }
        if (url.includes('940GZZLUOXC')) {
          items.push({ naptanId: '940GZZLUOXC', commonName: 'Oxford Circus Underground Station', lat: 51.5152, lon: -0.1419, modes: ['tube'] });
        }
        if (url.includes('940GZZLUWRR')) {
          items.push({ naptanId: '940GZZLUWRR', commonName: 'Warren Street Underground Station', lat: 51.5246, lon: -0.1381, modes: ['tube'] });
        }
        return jsonResponse(items);
      }
      return jsonResponse({});
    });

    const planned = await planJourneys({
      origin: { id: '940GZZLUVIC', name: 'Victoria', type: 'station', coordinates: { lat: 51.4965, lon: -0.1447 } },
      destination: { id: '940GZZLUKSX', name: "King's Cross", type: 'station', coordinates: { lat: 51.5308, lon: -0.1238 } },
      preferences: DEFAULT_PREFERENCES,
    });

    const tubeLeg = planned.recommended?.legs.find((l) => l.mode === 'tube');
    expect(tubeLeg).toBeDefined();
    expect(tubeLeg!.intermediateStops).toHaveLength(2);
    expect(tubeLeg!.intermediateStops[0].coordinates).toEqual({ lat: 51.5152, lon: -0.1419 });
    expect(tubeLeg!.intermediateStops[1].coordinates).toEqual({ lat: 51.5246, lon: -0.1381 });
  });

  // Scenario 27: Graceful degradation when intermediate /StopPoint lookup fails (never fabricates coordinates)
  it('27. keeps journey planning intact and omits coordinates (never fabricating them) when intermediate /StopPoint lookup fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/Journey/JourneyResults/')) {
        return jsonResponse({
          journeys: [
            {
              startDateTime: '2026-12-24T09:00:00Z',
              arrivalDateTime: '2026-12-24T09:10:00Z',
              duration: 10,
              legs: [
                {
                  duration: 10,
                  mode: { id: 'tube', name: 'tube' },
                  departureTime: '2026-12-24T09:00:00Z',
                  arrivalTime: '2026-12-24T09:10:00Z',
                  departurePoint: { naptanId: '940GZZLUVIC', commonName: 'Victoria', lat: 51.4965, lon: -0.1447 },
                  arrivalPoint: { naptanId: '940GZZLUKSX', commonName: "King's Cross", lat: 51.5308, lon: -0.1238 },
                  routeOptions: [{ name: 'Victoria', lineIdentifier: { id: 'victoria', name: 'Victoria' } }],
                  path: {
                    lineString: '[[51.4965,-0.1447],[51.5152,-0.1419],[51.5308,-0.1238]]',
                    stopPoints: [{ id: '940GZZLUOXC', name: 'Oxford Circus Underground Station' }],
                  },
                },
              ],
            },
          ],
        });
      }
      if (url.includes('/Line/victoria/Status')) {
        return jsonResponse([{ id: 'victoria', name: 'Victoria', lineStatuses: [{ statusSeverity: 10, statusSeverityDescription: 'Good Service' }] }]);
      }
      if (url.includes('/StopPoint/') && url.includes('/Disruption')) {
        return jsonResponse([]);
      }
      if (url.includes('940GZZLUOXC')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      if (url.includes('/StopPoint/')) {
        return jsonResponse([
          { naptanId: '940GZZLUVIC', commonName: 'Victoria', lat: 51.4965, lon: -0.1447, modes: ['tube'] },
          { naptanId: '940GZZLUKSX', commonName: "King's Cross", lat: 51.5308, lon: -0.1238, modes: ['tube'] },
        ]);
      }
      return jsonResponse({});
    });

    const planned = await planJourneys({
      origin: { id: '940GZZLUVIC', name: 'Victoria', type: 'station', coordinates: { lat: 51.4965, lon: -0.1447 } },
      destination: { id: '940GZZLUKSX', name: "King's Cross", type: 'station', coordinates: { lat: 51.5308, lon: -0.1238 } },
      preferences: DEFAULT_PREFERENCES,
    });

    const tubeLeg = planned.recommended?.legs.find((l) => l.mode === 'tube');
    expect(tubeLeg).toBeDefined();
    expect(tubeLeg!.intermediateStops).toHaveLength(1);
    expect(tubeLeg!.intermediateStops[0].coordinates).toBeUndefined();
  });
});
