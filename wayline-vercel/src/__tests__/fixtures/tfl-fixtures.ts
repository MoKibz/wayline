// ============================================================================
// Deterministic Test Fixtures for Automated Testing Only (Section 49)
// Strictly isolated from production code.
// ============================================================================

export const FIXTURE_STOPS = {
  kingsCrossHub: {
    id: 'HUBKGX',
    icsId: '1000129',
    name: "King's Cross St. Pancras",
    lat: 51.5308,
    lon: -0.1238,
    zone: '1',
    modes: ['tube', 'national-rail', 'bus'],
  },
  londonBridgeHub: {
    id: 'HUBLBG',
    icsId: '1000139',
    name: 'London Bridge',
    lat: 51.5054,
    lon: -0.0865,
    zone: '1',
    modes: ['tube', 'national-rail', 'bus'],
  },
  stratfordBusStopA: {
    id: '490000226A',
    naptanId: '490000226A',
    stationNaptan: '490G000226',
    commonName: 'Stratford Bus Station',
    stopLetter: 'A',
    indicator: 'Stop A',
    lat: 51.5416,
    lon: -0.0034,
    modes: ['bus'],
    lines: [{ id: '25', name: '25' }],
  },
  stratfordBusStopC: {
    id: '490000226C',
    naptanId: '490000226C',
    stationNaptan: '490G000226',
    commonName: 'Stratford High Street',
    stopLetter: 'C',
    indicator: 'Stop C',
    towards: 'Ilford',
    lat: 51.5398,
    lon: -0.0018,
    modes: ['bus'],
    lines: [{ id: '25', name: '25' }],
  },
  ilfordStopL: {
    id: '490008465L',
    naptanId: '490008465L',
    stationNaptan: '490G000604',
    commonName: 'Ilford Broadway',
    stopLetter: 'L',
    lat: 51.5584,
    lon: 0.0706,
    modes: ['bus'],
    lines: [{ id: '25', name: '25' }],
  },
};

export function makeTubeAndBusJourneysPayload() {
  return {
    journeys: [
      {
        startDateTime: '2026-12-13T19:00:00',
        arrivalDateTime: '2026-12-13T19:16:00',
        duration: 16,
        legs: [
          {
            duration: 16,
            departureTime: '2026-12-13T19:00:00',
            arrivalTime: '2026-12-13T19:16:00',
            mode: { id: 'tube', name: 'tube' },
            instruction: { summary: 'Northern line towards Morden' },
            departurePoint: {
              id: '940GZZLUKSX',
              naptanId: '940GZZLUKSX',
              commonName: "King's Cross St. Pancras Underground Station",
              lat: 51.5308,
              lon: -0.1238,
            },
            arrivalPoint: {
              id: '940GZZLULNB',
              naptanId: '940GZZLULNB',
              commonName: 'London Bridge Underground Station',
              lat: 51.5054,
              lon: -0.0865,
            },
            routeOptions: [
              {
                name: 'Northern',
                directions: ['Morden'],
                lineIdentifier: { id: 'northern', name: 'Northern' },
              },
            ],
            path: {
              lineString: '[[51.5308,-0.1238],[51.5186,-0.0885],[51.5054,-0.0865]]',
              stopPoints: [
                {
                  id: '940GZZLUAGT',
                  naptanId: '940GZZLUAGT',
                  commonName: 'Angel Underground Station',
                  lat: 51.5322,
                  lon: -0.1058,
                },
                {
                  id: '940GZZLUBNK',
                  naptanId: '940GZZLUBNK',
                  commonName: 'Bank Underground Station',
                  lat: 51.5133,
                  lon: -0.0886,
                },
              ],
            },
            disruptions: [],
            obstacles: [],
          },
        ],
      },
      {
        startDateTime: '2026-12-13T19:00:00',
        arrivalDateTime: '2026-12-13T19:24:00',
        duration: 24,
        legs: [
          {
            duration: 10,
            departureTime: '2026-12-13T19:00:00',
            arrivalTime: '2026-12-13T19:10:00',
            mode: { id: 'tube' },
            instruction: { summary: 'Victoria line to Green Park' },
            departurePoint: {
              id: '940GZZLUKSX',
              naptanId: '940GZZLUKSX',
              commonName: "King's Cross St. Pancras Underground Station",
              lat: 51.5308,
              lon: -0.1238,
            },
            arrivalPoint: {
              id: '940GZZLUGPK',
              naptanId: '940GZZLUGPK',
              commonName: 'Green Park Underground Station',
              lat: 51.5067,
              lon: -0.1428,
            },
            routeOptions: [
              {
                name: 'Victoria',
                directions: ['Brixton'],
                lineIdentifier: { id: 'victoria', name: 'Victoria' },
              },
            ],
            path: {
              lineString: '[[51.5308,-0.1238],[51.5067,-0.1428]]',
              stopPoints: [],
            },
          },
          {
            duration: 14,
            departureTime: '2026-12-13T19:10:00',
            arrivalTime: '2026-12-13T19:24:00',
            mode: { id: 'tube' },
            instruction: { summary: 'Jubilee line to London Bridge' },
            departurePoint: {
              id: '940GZZLUGPK',
              naptanId: '940GZZLUGPK',
              commonName: 'Green Park Underground Station',
              lat: 51.5067,
              lon: -0.1428,
            },
            arrivalPoint: {
              id: '940GZZLULNB',
              naptanId: '940GZZLULNB',
              commonName: 'London Bridge Underground Station',
              lat: 51.5054,
              lon: -0.0865,
            },
            routeOptions: [
              {
                name: 'Jubilee',
                directions: ['Stratford'],
                lineIdentifier: { id: 'jubilee', name: 'Jubilee' },
              },
            ],
            path: {
              lineString: '[[51.5067,-0.1428],[51.5054,-0.0865]]',
              stopPoints: [],
            },
          },
        ],
      },
    ],
  };
}

export function makeBusJourneysPayload() {
  return {
    journeys: [
      {
        startDateTime: '2026-12-13T19:00:00',
        arrivalDateTime: '2026-12-13T19:28:00',
        duration: 28,
        legs: [
          {
            duration: 4,
            distance: 280,
            departureTime: '2026-12-13T19:00:00',
            arrivalTime: '2026-12-13T19:04:00',
            mode: { id: 'walking' },
            instruction: { summary: 'Walk to Stratford Bus Station' },
            departurePoint: { commonName: 'Stratford Plaza', lat: 51.5425, lon: -0.0042 },
            arrivalPoint: FIXTURE_STOPS.stratfordBusStopA,
            path: { lineString: '[[51.5425,-0.0042],[51.5416,-0.0034]]' },
          },
          {
            duration: 24,
            departureTime: '2026-12-13T19:04:00',
            arrivalTime: '2026-12-13T19:28:00',
            mode: { id: 'bus' },
            instruction: { summary: '25 bus towards Ilford' },
            departurePoint: FIXTURE_STOPS.stratfordBusStopA,
            arrivalPoint: FIXTURE_STOPS.ilfordStopL,
            routeOptions: [
              {
                name: '25',
                direction: 'outbound',
                directions: ['Ilford'],
                lineIdentifier: { id: '25', name: '25' },
              },
            ],
            path: {
              lineString: '[[51.5416,-0.0034],[51.5584,0.0706]]',
              stopPoints: [FIXTURE_STOPS.stratfordBusStopC],
            },
          },
        ],
      },
      {
        startDateTime: '2026-12-13T19:00:00',
        arrivalDateTime: '2026-12-13T19:33:00',
        duration: 33,
        legs: [
          {
            duration: 6,
            distance: 410,
            departureTime: '2026-12-13T19:00:00',
            arrivalTime: '2026-12-13T19:06:00',
            mode: { id: 'walking' },
            instruction: { summary: 'Walk to Stratford High Street (Stop C)' },
            departurePoint: { commonName: 'Stratford Plaza', lat: 51.5425, lon: -0.0042 },
            arrivalPoint: FIXTURE_STOPS.stratfordBusStopC,
            path: { lineString: '[[51.5425,-0.0042],[51.5398,-0.0018]]' },
          },
          {
            duration: 27,
            departureTime: '2026-12-13T19:06:00',
            arrivalTime: '2026-12-13T19:33:00',
            mode: { id: 'bus' },
            instruction: { summary: '86 bus towards Romford' },
            departurePoint: {
              ...FIXTURE_STOPS.stratfordBusStopC,
              lines: [
                { id: '25', name: '25' },
                { id: '86', name: '86' },
              ],
            },
            arrivalPoint: {
              ...FIXTURE_STOPS.ilfordStopL,
              lines: [
                { id: '25', name: '25' },
                { id: '86', name: '86' },
              ],
            },
            routeOptions: [
              {
                name: '86',
                direction: 'outbound',
                directions: ['Romford Station'],
                lineIdentifier: { id: '86', name: '86' },
              },
            ],
            path: {
              lineString: '[[51.5398,-0.0018],[51.5584,0.0706]]',
              stopPoints: [],
            },
          },
        ],
      },
    ],
  };
}
