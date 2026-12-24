import { expect, test, type Page } from '@playwright/test';

const MOCK_DISRUPTIONS = {
  lines: [
    {
      id: 'bakerloo',
      name: 'Bakerloo',
      mode: 'tube',
      colour: '#B26300',
      statusSeverity: 10,
      statusDescription: 'Good Service',
      disruptions: [],
    },
    {
      id: 'central',
      name: 'Central',
      mode: 'tube',
      colour: '#DC241F',
      statusSeverity: 9,
      statusDescription: 'Minor Delays',
      reason: 'Minor delays due to train cancellations.',
      disruptions: [
        {
          id: 'net-central-1',
          source: 'network',
          scope: 'operational_with_delays',
          severity: 'warning',
          blocksLeg: false,
          title: 'Central: Minor Delays',
          plainExplanation: 'Minor delays due to train cancellations.',
          actionableAdvice: 'Allow a few extra minutes.',
          rawDescription: 'Minor delays due to train cancellations.',
          mode: 'tube',
          lineId: 'central',
          lineName: 'Central',
        },
      ],
    },
  ],
  disruptions: [],
  checkedAt: '2026-12-24T20:00:00Z',
  timezone: 'Europe/London',
};

const MOCK_NEARBY_STOPS = {
  stops: [
    {
      id: '490000254E',
      name: 'Waterloo Station / York Road',
      stopLetter: 'E',
      towards: 'Oxford Circus',
      distanceMetres: 120,
      coordinates: { lat: 51.5036, lon: -0.1142 },
      modes: ['public-bus'],
      lines: ['68', '168'],
    },
  ],
  fetchedAt: '2026-12-24T20:00:00Z',
};

const MOCK_STOP_BOARD = {
  stop: {
    id: '490000254E',
    naptanId: '490000254E',
    name: 'Waterloo Station / York Road',
    stopLetter: 'E',
    towards: 'Oxford Circus',
    modes: ['public-bus'],
    lines: ['68'],
    coordinates: { lat: 51.5036, lon: -0.1142 },
    status: {
      category: 'no_reported_disruption',
      label: 'No reported disruption',
      disruptions: [],
      checkedAt: '2026-12-24T20:00:00Z',
    },
  },
  arrivals: [
    {
      id: 'arr-68-1',
      lineId: '68',
      lineName: '68',
      mode: 'public-bus',
      destinationName: 'Euston',
      timeToStationSeconds: 180,
      expectedArrival: '2026-12-24T20:03:00Z',
      isLivePrediction: true,
    },
  ],
  disruptions: [],
  checkedAt: '2026-12-24T20:00:00Z',
  isCached: false,
};

const MOCK_PLANNED_JOURNEY = {
  status: 'ok',
  recommended: {
    id: 'e2e-bakerloo-1',
    origin: { id: '940GZZLUWLO', name: 'Waterloo', type: 'station', coordinates: { lat: 51.5032, lon: -0.1123 } },
    destination: { id: '940GZZLUOXC', name: 'Oxford Circus', type: 'station', coordinates: { lat: 51.5154, lon: -0.1419 } },
    departureTime: '2026-12-24T20:00:00Z',
    estimatedArrivalTime: '2026-12-24T20:14:00Z',
    estimatedDurationMinutes: 14,
    walkingDurationMinutes: 3,
    walkingDistanceMetres: 210,
    changesCount: 0,
    fare: { totalCostPence: 300, formattedCost: '£3.00', lowZone: 1, highZone: 1 },
    legs: [
      {
        id: 'walk-1',
        mode: 'walking',
        startLocation: { id: '51.5032,-0.1123', name: 'Current location', type: 'gps' },
        endLocation: { id: '940GZZLUWLO', name: 'Waterloo Underground Station', type: 'station' },
        intermediateStops: [],
        serviceName: 'Walk',
        instructionSummary: 'Walk to Waterloo',
        detailedSteps: ['Turn right onto York Road'],
        walkSteps: [
          {
            heading: 'Turn right',
            streetName: 'York Road',
            description: 'Turn right onto York Road',
            turnDirection: 'RIGHT',
            distanceMetres: 210,
          },
        ],
        departureTime: '2026-12-24T20:00:00Z',
        arrivalTime: '2026-12-24T20:03:00Z',
        estimatedDurationMinutes: 3,
        distanceMetres: 210,
        geometry: { type: 'LineString', coordinates: [[-0.1123, 51.5032], [-0.1133, 51.5036]] },
        disruptions: [],
        obstacles: [],
        isBlocked: false,
      },
      {
        id: 'tube-1',
        mode: 'tube',
        startLocation: { id: '940GZZLUWLO', name: 'Waterloo Underground Station', type: 'station' },
        endLocation: { id: '940GZZLUOXC', name: 'Oxford Circus Underground Station', type: 'station' },
        boardingStopId: '940GZZLUWLO',
        alightingStopId: '940GZZLUOXC',
        intermediateStops: [
          { id: '940GZZLUEMB', name: 'Embankment', modes: ['tube'], lines: ['bakerloo'], coordinates: { lat: 51.5074, lon: -0.1223 } },
          { id: '940GZZLUCHX', name: 'Charing Cross Underground Station', modes: ['tube'], lines: ['bakerloo'], coordinates: { lat: 51.508, lon: -0.1247 } },
        ],
        serviceId: 'bakerloo',
        serviceName: 'Bakerloo',
        lineColour: '#B26300',
        towards: 'Harrow & Wealdstone',
        instructionSummary: 'Take Bakerloo line',
        detailedSteps: [],
        departureTime: '2026-12-24T20:03:00Z',
        arrivalTime: '2026-12-24T20:14:00Z',
        estimatedDurationMinutes: 11,
        geometry: {
          type: 'LineString',
          coordinates: [
            [-0.1133, 51.5036],
            [-0.1223, 51.5074],
            [-0.1247, 51.508],
            [-0.1419, 51.5154],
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
        [-0.1247, 51.508],
        [-0.1419, 51.5154],
      ],
    },
    disruptions: [],
    recommendationReasons: ['Fastest available route'],
    primaryReason: 'Direct',
    score: 14,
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
  },
  alternatives: [],
  rejectedBlockedCount: 0,
  freshness: {
    fetchedAt: '2026-12-24T20:00:00Z',
    lineStatusCheckedAt: '2026-12-24T20:00:00Z',
    stopStatusCheckedAt: '2026-12-24T20:00:00Z',
    isCached: false,
    isOfflineFallback: false,
    hasIncompleteDisruptionData: false,
  },
};

async function setupDeterministicWayline(page: Page) {
  await page.addInitScript(() => {
    try {
      sessionStorage.setItem('wl-launched', '1');
    } catch {}
  });

  await page.context().grantPermissions(['geolocation']);
  await page.context().setGeolocation({ latitude: 51.5032, longitude: -0.1123, accuracy: 12 });

  await page.route('**/api/disruptions**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_DISRUPTIONS) })
  );
  await page.route('**/api/stops/nearby**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_NEARBY_STOPS) })
  );
  await page.route('**/api/stops/*/board**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_STOP_BOARD) })
  );
  await page.route('**/api/stops/*/arrivals**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ arrivals: MOCK_STOP_BOARD.arrivals, checkedAt: '2026-12-24T20:00:00Z', isCached: false }),
    })
  );
  await page.route('**/api/places/search**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        matches: [
          {
            id: '940GZZLUOXC',
            name: 'Oxford Circus Underground Station',
            area: 'Zone 1 · Underground',
            type: 'station',
            coordinates: { lat: 51.5154, lon: -0.1419 },
          },
        ],
        fetchedAt: '2026-12-24T20:00:00Z',
      }),
    })
  );
  await page.route('**/api/journeys/plan**', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_PLANNED_JOURNEY) })
  );
}

test.describe('Wayline Mobile E2E Flows', () => {
  test('1. Nearby stops -> Stop Departure Board modal transition stays open & 3D/2D toggles cleanly', async ({ page }) => {
    await setupDeterministicWayline(page);
    await page.goto('/');

    // Toggle 3D -> 2D -> 3D
    await page.getByRole('button', { name: /Switch to 2D map/i }).click();
    await expect(page.getByRole('button', { name: /Switch to 3D map/i })).toBeVisible();
    await page.getByRole('button', { name: /Switch to 3D map/i }).click();
    await expect(page.getByRole('button', { name: /Switch to 2D map/i })).toBeVisible();

    // Open Nearby stops and transition directly into Stop Departure Board
    await page.getByRole('button', { name: /^Nearby$/i }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'Nearby stops' })).toBeVisible();

    await page.getByRole('button', { name: /Waterloo Station \/ York Road/i }).click();
    await expect(page.getByRole('heading', { level: 2, name: /Waterloo Station \/ York Road/i })).toBeVisible();
    await expect(page.getByText('Euston')).toBeVisible();
  });

  test('2. Multi-word search preserves spaces, plans route, and navigates Walk -> Tube X-Ray -> Arrived', async ({ page }) => {
    await setupDeterministicWayline(page);
    await page.goto('/');

    // Open Search and verify spaces are preserved while typing
    await page.getByRole('button', { name: /Where to\?/i }).click();
    const destInput = page.getByRole('textbox', { name: 'Destination' });
    await destInput.fill('Oxford ');
    await expect(destInput).toHaveValue('Oxford ');
    await destInput.fill('Oxford Circus');

    // Pick suggestion -> Recommended route card with £3.00 fare
    await page.getByRole('button', { name: /Oxford Circus Underground Station/i }).click();
    await expect(page.getByText('£3.00')).toBeVisible();
    await expect(page.getByRole('button', { name: /^Go$/i })).toBeVisible();

    // Start active navigation: Walk -> At stop -> On board -> Arrived -> Done
    await page.getByRole('button', { name: /^Go$/i }).click();
    await expect(page.getByText(/Turn right onto York Road/i)).toBeVisible();

    await page.getByRole('button', { name: /^At stop$/i }).click();
    await expect(page.getByRole('button', { name: /^On board$/i })).toBeVisible();

    await page.getByRole('button', { name: /^On board$/i }).click();
    await expect(page.getByRole('button', { name: /^Arrived$/i })).toBeVisible();

    await page.getByRole('button', { name: /^Arrived$/i }).click();
    await expect(page.getByText(/min trip/i)).toBeVisible();
    await page.getByRole('button', { name: /^Done$/i }).click();
    await expect(page.getByRole('button', { name: /Where to\?/i })).toBeVisible();
  });
});
