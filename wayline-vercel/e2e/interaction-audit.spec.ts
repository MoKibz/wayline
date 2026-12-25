import { expect, test, type Page } from '@playwright/test';

const MOCK_DISRUPTIONS = {
  lines: [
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
          id: 'd-central',
          title: 'Central: Minor Delays',
          plainExplanation: 'Minor delays due to train cancellations.',
          rawDescription: 'Central Line: Minor delays due to train cancellations.',
          mode: 'tube',
          blocksLeg: false,
        },
      ],
    },
    {
      id: 'victoria',
      name: 'Victoria',
      mode: 'tube',
      colour: '#0098D8',
      statusSeverity: 10,
      statusDescription: 'Good Service',
      disruptions: [],
    },
  ],
  disruptions: [
    {
      id: 'bus-stop-closed-1',
      title: 'Oxford Circus (Stop C)',
      stopName: 'Oxford Circus (Stop C)',
      mode: 'public-bus',
      blocksLeg: true,
      plainExplanation: 'Stop C is temporarily closed due to roadworks.',
      rawDescription: 'Stop C closed.',
    },
  ],
  checkedAt: '2026-12-25T01:00:00Z',
};

const MOCK_NEARBY = {
  stops: [
    {
      id: '490000254E',
      name: 'Waterloo Station / York Road',
      stopLetter: '->E1',
      modes: ['public-bus'],
      lines: ['211', '381'],
      towards: 'Westminster',
      distanceMetres: 85,
      coordinates: { lat: 51.5036, lon: -0.1143 },
    },
  ],
  fetchedAt: '2026-12-25T01:00:00Z',
};

const MOCK_STOP_BOARD = {
  stop: {
    id: '490000254E',
    name: 'Waterloo Station / York Road (Stop ->E1)',
    stopLetter: '->E1',
    modes: ['public-bus'],
    coordinates: { lat: 51.5036, lon: -0.1143 },
    status: {
      category: 'no_reported_disruption',
      label: 'No reported disruption',
    },
  },
  arrivals: [
    {
      id: 'arr-1',
      lineId: '211',
      lineName: '211',
      mode: 'public-bus',
      destinationName: 'Hammersmith',
      timeToStationSeconds: 120,
      platformName: 'Stop ->E1',
    },
    {
      id: 'arr-2',
      lineId: '381',
      lineName: '381',
      mode: 'public-bus',
      destinationName: 'County Hall',
      timeToStationSeconds: 300,
      platformName: 'Stop ->E1',
    },
  ],
  disruptions: [],
  checkedAt: '2026-12-25T01:00:00Z',
};

const MOCK_PLAN = {
  recommended: {
    id: 'j-rec',
    origin: { id: 'gps', name: 'Current location, Leytonstone', type: 'gps', coordinates: { lat: 51.568, lon: 0.008 } },
    destination: { id: 'dest-1', name: 'Topmast Point, Heron Quays', type: 'address', coordinates: { lat: 51.503, lon: -0.021 } },
    departureTime: '2026-12-25T01:00:00Z',
    estimatedArrivalTime: '2026-12-25T01:42:00Z',
    estimatedDurationMinutes: 42,
    walkingDurationMinutes: 8,
    changesCount: 1,
    primaryReason: 'Fastest',
    reasons: ['Fastest'],
    disruptions: [
      {
        id: 'notice-158',
        title: 'Travel notice',
        lineName: '158',
        plainExplanation: 'Route 158 has amended timetable tonight. Please allow extra time and check live departures at Stratford Bus Station before boarding.',
        severity: 'warning',
        blocksLeg: false,
      },
    ],
    isBlocked: false,
    hasUncertainStops: true,
    freshness: { fetchedAt: '2026-12-25T01:00:00Z', isStale: false, source: 'tfl_live' },
    geometry: { type: 'LineString', coordinates: [[0.008, 51.568], [0.009, 51.565], [-0.022, 51.504], [-0.021, 51.503]] },
    fare: { totalCostPence: 185, formattedCost: '£1.85', isHopperFare: true },
    legs: [
      {
        id: 'leg-walk-1',
        mode: 'walking',
        serviceName: 'Walk',
        startLocation: { id: 'gps', name: 'Current location, Leytonstone', type: 'gps', coordinates: { lat: 51.568, lon: 0.008 } },
        endLocation: { id: 'stop-c', name: 'Bourne Road (Stop C)', type: 'bus_stop', coordinates: { lat: 51.565, lon: 0.009 } },
        alightingStop: { id: 'stop-c', name: 'Bourne Road (Stop C)', stopLetter: 'C', modes: ['public-bus'] },
        departureTime: '2026-12-25T01:00:00Z',
        arrivalTime: '2026-12-25T01:05:00Z',
        estimatedDurationMinutes: 5,
        distanceMetres: 369,
        intermediateStops: [],
        walkSteps: [
          { description: 'Head south on High Road Leytonstone', turnDirection: 'STRAIGHT', distanceMetres: 200 },
          { description: 'Turn left onto Bourne Road', turnDirection: 'LEFT', distanceMetres: 169 },
        ],
        geometry: { type: 'LineString', coordinates: [[0.008, 51.568], [0.009, 51.565]] },
        disruptions: [],
      },
      {
        id: 'leg-bus-158',
        mode: 'public-bus',
        lineId: '158',
        serviceName: '158',
        lineColour: '#E1251B',
        towards: 'Stratford Bus Station',
        startLocation: { id: 'stop-c', name: 'Bourne Road (Stop C)', type: 'bus_stop', coordinates: { lat: 51.565, lon: 0.009 } },
        endLocation: { id: 'stop-e1', name: 'Heron Quays (Stop ->E1)', type: 'bus_stop', coordinates: { lat: 51.504, lon: -0.022 } },
        boardingStop: { id: 'stop-c', name: 'Bourne Road (Stop C)', stopLetter: 'C', modes: ['public-bus'] },
        alightingStop: { id: 'stop-e1', name: 'Heron Quays (Stop ->E1)', stopLetter: '->E1', modes: ['public-bus'] },
        alightingStopStatus: { category: 'status_unavailable', label: 'Status unverified' },
        departureTime: '2026-12-25T01:05:00Z',
        arrivalTime: '2026-12-25T01:35:00Z',
        estimatedDurationMinutes: 30,
        intermediateStops: [
          { id: 'mid-1', name: 'Drapers Field', coordinates: { lat: 51.555, lon: 0.005 } },
          { id: 'mid-2', name: 'Stratford Bus Station', coordinates: { lat: 51.541, lon: -0.003 } },
        ],
        geometry: { type: 'LineString', coordinates: [[0.009, 51.565], [0.005, 51.555], [-0.003, 51.541], [-0.022, 51.504]] },
        disruptions: [],
      },
      {
        id: 'leg-walk-2',
        mode: 'walking',
        serviceName: 'Walk',
        startLocation: { id: 'stop-e1', name: 'Heron Quays (Stop ->E1)', type: 'bus_stop', coordinates: { lat: 51.504, lon: -0.022 } },
        endLocation: { id: 'dest-1', name: 'Topmast Point, Heron Quays', type: 'address', coordinates: { lat: 51.503, lon: -0.021 } },
        boardingStop: { id: 'stop-e1', name: 'Heron Quays (Stop ->E1)', stopLetter: '->E1', modes: ['public-bus'] },
        departureTime: '2026-12-25T01:35:00Z',
        arrivalTime: '2026-12-25T01:42:00Z',
        estimatedDurationMinutes: 7,
        distanceMetres: 476,
        intermediateStops: [],
        walkSteps: [{ description: 'Walk along Bank Street', turnDirection: 'RIGHT', distanceMetres: 476 }],
        geometry: { type: 'LineString', coordinates: [[-0.022, 51.504], [-0.021, 51.503]] },
        disruptions: [],
      },
    ],
  },
  alternatives: [
    {
      id: 'j-alt-1',
      origin: { id: 'gps', name: 'Current location, Leytonstone', type: 'gps', coordinates: { lat: 51.568, lon: 0.008 } },
      destination: { id: 'dest-1', name: 'Topmast Point, Heron Quays', type: 'address', coordinates: { lat: 51.503, lon: -0.021 } },
      departureTime: '2026-12-25T01:02:00Z',
      estimatedArrivalTime: '2026-12-25T01:49:00Z',
      estimatedDurationMinutes: 47,
      walkingDurationMinutes: 6,
      changesCount: 0,
      primaryReason: 'Direct',
      reasons: ['Direct'],
      comparisonWithRecommended: { durationDeltaMinutes: 5 },
      disruptions: [],
      isBlocked: false,
      hasUncertainStops: false,
      freshness: { fetchedAt: '2026-12-25T01:00:00Z', isStale: false, source: 'tfl_live' },
      geometry: { type: 'LineString', coordinates: [[0.008, 51.568], [-0.003, 51.541], [-0.021, 51.503]] },
      fare: { totalCostPence: 290, formattedCost: '£2.90', isHopperFare: false },
      legs: [
        {
          id: 'alt-leg-1',
          mode: 'tube',
          lineId: 'central',
          serviceName: 'Central',
          lineColour: '#DC241F',
          towards: 'Ealing Broadway',
          startLocation: { id: 'ley', name: 'Leytonstone Underground Station', type: 'station', coordinates: { lat: 51.568, lon: 0.008 } },
          endLocation: { id: 'cw', name: 'Canary Wharf Underground Station', type: 'station', coordinates: { lat: 51.503, lon: -0.021 } },
          departureTime: '2026-12-25T01:02:00Z',
          arrivalTime: '2026-12-25T01:49:00Z',
          estimatedDurationMinutes: 47,
          intermediateStops: [
            { id: 'm1', name: 'Stratford', coordinates: { lat: 51.541, lon: -0.003 } },
          ],
          geometry: { type: 'LineString', coordinates: [[0.008, 51.568], [-0.003, 51.541], [-0.021, 51.503]] },
          disruptions: [],
        },
      ],
    },
  ],
  fetchedAt: '2026-12-25T01:00:00Z',
};

async function setupAuditMocks(page: Page) {
  await page.addInitScript(() => {
    window.sessionStorage.setItem('wayline_launch_seen_v1', '1');
    const mockGeo = {
      getCurrentPosition: (ok: (pos: GeolocationPosition) => void) =>
        ok({
          coords: {
            latitude: 51.568,
            longitude: 0.008,
            accuracy: 12,
            altitude: null,
            altitudeAccuracy: null,
            heading: 180,
            speed: 1.2,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        }),
      watchPosition: (ok: (pos: GeolocationPosition) => void) => {
        ok({
          coords: {
            latitude: 51.568,
            longitude: 0.008,
            accuracy: 12,
            altitude: null,
            altitudeAccuracy: null,
            heading: 180,
            speed: 1.2,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        });
        return 1;
      },
      clearWatch: () => {},
    };
    Object.defineProperty(navigator, 'geolocation', { value: mockGeo, configurable: true });
  });

  await page.route('**/tiles.openfreemap.org/**', (r) => r.abort());
  await page.route('**/basemaps.cartocdn.com/**', (r) => r.abort());
  await page.route('**/api/disruptions**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_DISRUPTIONS) })
  );
  await page.route('**/api/stops/nearby**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_NEARBY) })
  );
  await page.route('**/api/stops/*/board**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_STOP_BOARD) })
  );
  await page.route('**/api/stops/*/arrivals**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ arrivals: MOCK_STOP_BOARD.arrivals, checkedAt: '2026-12-25T01:00:00Z' }),
    })
  );
  await page.route('**/api/places/search**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        matches: [
          {
            id: 'dest-1',
            name: 'Topmast Point, Heron Quays',
            area: 'Canary Wharf · E14',
            type: 'address',
            coordinates: { lat: 51.503, lon: -0.021 },
          },
          {
            id: 'orig-2',
            name: 'Stratford Bus Station',
            area: 'Zone 2/3',
            type: 'station',
            modes: ['public-bus', 'tube'],
            coordinates: { lat: 51.541, lon: -0.003 },
          },
        ],
        fetchedAt: '2026-12-25T01:00:00Z',
      }),
    })
  );
  await page.route('**/api/journeys/plan**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(MOCK_PLAN) })
  );
  await page.route('**/api/journeys/replan**', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reroute: {
          reason: 'manual_request',
          occurredAt: '2026-12-25T01:02:00Z',
          headline: 'Faster route found',
          explanation: 'Central line saves 5 min.',
          durationDeltaMinutes: -5,
          previousJourney: MOCK_PLAN.recommended,
          replacementJourney: MOCK_PLAN.alternatives[0],
          recoveryFailed: false,
        },
      }),
    })
  );
}

test('Exhaustive every-button, modal, overflow, and smooth slide physics audit at 360px', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));

  await page.setViewportSize({ width: 360, height: 800 });
  await setupAuditMocks(page);
  await page.goto('/');

  // 1. HOME SCREEN: Top status pill -> London Status modal -> all tabs -> expand item -> refresh -> close
  await page.getByRole('button', { name: /London line status and disruptions/i }).click();
  await expect(page.getByRole('heading', { name: 'London status' })).toBeVisible();
  for (const tab of ['Disrupted', 'Tube', 'Rail', 'Bus', 'All']) {
    await page.getByRole('button', { name: new RegExp(`^${tab}$`, 'i') }).click();
  }
  await page.getByRole('button', { name: /Central/i }).first().click();
  await expect(page.getByText(/Minor delays due to train cancellations/i)).toBeVisible();
  await page.getByRole('button', { name: /Refresh London status/i }).click();
  await page.getByRole('button', { name: /^Close$/i }).click();
  await expect(page.getByRole('heading', { name: 'London status' })).not.toBeVisible();

  // 2. HOME SCREEN: Settings & Saved modal -> Dark/Light/Auto, 3D toggle, Reduced Motion, Default Prefs -> close
  await page.getByRole('button', { name: /Saved places and settings/i }).click();
  await expect(page.getByRole('heading', { name: 'Settings & saved' })).toBeVisible();
  await page.getByRole('button', { name: /^Dark$/i }).click();
  await page.getByRole('button', { name: /^Light$/i }).click();
  await page.getByRole('button', { name: /^Auto$/i }).click();
  await page.getByRole('button', { name: /3D Buildings:/i }).click();
  await page.getByRole('button', { name: /3D Buildings:/i }).click();
  await page.getByRole('button', { name: /Reduced motion:/i }).click();
  await page.getByRole('button', { name: /Reduced motion:/i }).click();
  await page.getByRole('button', { name: /^Bus$/i }).click();
  await page.getByRole('button', { name: /^Fastest$/i }).click();
  await page.getByRole('button', { name: /^Close$/i }).click();

  // 3. HOME SCREEN: Right rail controls (+, -, 3D/2D, Recenter)
  await page.getByRole('button', { name: /Zoom in/i }).click();
  await page.getByRole('button', { name: /Zoom out/i }).click();
  await page.getByRole('button', { name: /Switch to 2D map/i }).click();
  await page.getByRole('button', { name: /Switch to 3D map/i }).click();
  await page.getByRole('button', { name: /Follow my location/i }).click();

  // 4. HOME SCREEN: Nearby -> Stop Departure Board -> line filter -> Route here
  await page.getByRole('button', { name: /^Nearby$/i }).click();
  await expect(page.getByRole('heading', { name: 'Nearby stops' })).toBeVisible();
  await page.getByRole('button', { name: /Waterloo Station/i }).click();
  await expect(page.getByRole('heading', { name: /Waterloo Station/i })).toBeVisible();
  // Verify multi-char stop badge ->E1 is rendered as →E1 (not ->E) inside the open dialog
  await expect(page.locator('dialog[open]').getByText('→E1')).toBeVisible();
  await page.locator('dialog[open]').getByRole('button', { name: /^211$/i }).click();
  await expect(page.locator('dialog[open]').getByText('Hammersmith')).toBeVisible();
  await page.locator('dialog[open]').getByRole('button', { name: /^All$/i }).click();
  await page.locator('dialog[open]').getByRole('button', { name: /^Close$/i }).click();

  // 5. SEARCH SCREEN: Schedule picker, filters, origin edit, swap, clear, plan route
  await page.getByRole('button', { name: /Where to\?/i }).click();
  await page.getByRole('button', { name: /Leave now/i }).click();
  await page.getByRole('button', { name: /^Depart at$/i }).click();
  await page.getByRole('button', { name: /\+15m/i }).click();
  await page.getByRole('button', { name: /^Leave now$/i }).click();

  // Edit origin -> swap -> Live GPS
  await page.getByRole('button', { name: /From current location/i }).click();
  await page.getByRole('button', { name: /Swap stops/i }).click();
  await page.getByRole('button', { name: /Live GPS/i }).click();

  const dest = page.getByRole('textbox', { name: 'Destination' });
  await dest.fill('Topmast');
  await page.getByRole('button', { name: /Clear destination/i }).click();
  await expect(dest).toHaveValue('');
  await dest.fill('Topmast Point');
  await page.getByRole('button', { name: /Topmast Point, Heron Quays/i }).click();

  // 6. ROUTE PREVIEW SCREEN: Verify zero right-edge overflow on 360px, expandable travel notice, deduped stops, smooth slide open & close!
  await expect(page.getByRole('button', { name: /^Go$/i })).toBeVisible();

  // Check travel notice expands & collapses
  const noticeBtn = page.locator('section[aria-label="Recommended route"] button[aria-expanded]').first();
  await expect(noticeBtn).toHaveAttribute('aria-expanded', 'false');
  await noticeBtn.click();
  await expect(noticeBtn).toHaveAttribute('aria-expanded', 'true');
  await noticeBtn.click();

  // Check Replay button doesn't overflow 360px
  const replayBtn = page.getByRole('button', { name: /Replay route preview/i });
  const rBox = await replayBtn.boundingBox();
  expect((rBox?.x ?? 999) + (rBox?.width ?? 999)).toBeLessThanOrEqual(356);
  await replayBtn.click();

  // SLIDE GLITCH DETECTOR: Sample bottom section top-Y during slide UP & release AND slide DOWN & release!
  const previewCard = page.locator('section[aria-label="Recommended route"]');
  const handle = page.getByRole('separator', { name: /Slide up to expand route stops/i });
  const hBox = await handle.boundingBox();
  expect(hBox).not.toBeNull();
  const startTopY = (await previewCard.boundingBox())!.y;

  const cx = hBox!.x + hBox!.width / 2;
  const cy = hBox!.y + hBox!.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();

  const upSamples: number[] = [];
  for (let i = 1; i <= 10; i++) {
    await page.mouse.move(cx, cy - i * 18);
    upSamples.push((await previewCard.boundingBox())!.y);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  const expandedTopY = (await previewCard.boundingBox())!.y;

  // Verify card moved UP smoothly (y decreased monotonically during drag, no wild bounce back!)
  expect(expandedTopY).toBeLessThan(startTopY - 80);
  for (let i = 1; i < upSamples.length; i++) {
    // Allow tiny 2px rounding tolerance, NEVER jump downward during an upward slide!
    expect(upSamples[i]).toBeLessThanOrEqual(upSamples[i - 1] + 2);
  }

  // Verify deduped Bourne Road & →E1 pill inside expanded spine
  await expect(previewCard.getByText('Bourne Road')).toHaveCount(1);
  await expect(previewCard.getByText('→E1')).toBeVisible();

  // Slide DOWN slowly and sample top-Y BEFORE and RIGHT AFTER mouse.up() (catches 1-frame teleport glitch!)
  const collapseHandle = page.getByRole('separator', { name: /Slide down to collapse route stops/i });
  const cBox = await collapseHandle.boundingBox();
  const cx2 = cBox!.x + cBox!.width / 2;
  const cy2 = cBox!.y + cBox!.height / 2;
  await page.mouse.move(cx2, cy2);
  await page.mouse.down();

  const downSamples: number[] = [];
  for (let i = 1; i <= 8; i++) {
    await page.mouse.move(cx2, cy2 + i * 20);
    downSamples.push((await previewCard.boundingBox())!.y);
  }
  const justBeforeReleaseY = downSamples[downSamples.length - 1];
  await page.mouse.up();
  // Immediately sample bounding box before the 260ms CSS height glide finishes:
  // previously unmounting <VerticalTubeSpine> caused an instant frame-0 teleport straight to collapsedTopY!
  const rightAfterReleaseY = (await previewCard.boundingBox())!.y;
  await page.waitForTimeout(340);
  const collapsedTopY = (await previewCard.boundingBox())!.y;

  for (let i = 1; i < downSamples.length; i++) {
    expect(downSamples[i]).toBeGreaterThanOrEqual(downSamples[i - 1] - 2);
  }
  // Must not jump back UP after releasing downward drag, AND must smoothly animate instead of frame-0 teleporting!
  expect(rightAfterReleaseY).toBeGreaterThanOrEqual(justBeforeReleaseY - 4);
  if (collapsedTopY - justBeforeReleaseY > 40) {
    expect(rightAfterReleaseY).toBeLessThan(collapsedTopY - 2);
  }
  expect(collapsedTopY).toBeGreaterThan(expandedTopY + 80);

  // 7. ALTERNATIVES MODAL: Open +1 -> pick alternative -> switch back or start
  await page.getByRole('button', { name: /^\+1$/i }).click();
  await expect(page.locator('dialog[open]').getByRole('heading', { name: 'Alternative routes' })).toBeVisible();
  await page.locator('dialog[open]').getByRole('button', { name: /^Close$/i }).click();

  // 8. ACTIVE TRIP SCREEN: Go -> Expand/Collapse -> Recalculate -> Keep previous -> End trip cancel -> Advance to Arrived -> Save -> Done
  await page.getByRole('button', { name: /^Go$/i }).click();
  await expect(page.getByText(/Head south on High Road Leytonstone/i)).toBeVisible();

  await page.getByRole('button', { name: /Show full journey/i }).click();
  await expect(page.getByRole('button', { name: /Hide full journey/i })).toBeVisible();
  await page.getByRole('button', { name: /Hide full journey/i }).click();

  // Recalculate route -> Keep previous
  await page.getByRole('button', { name: /Recalculate route/i }).click();
  await expect(page.getByRole('button', { name: /Keep previous/i })).toBeVisible();
  await page.getByRole('button', { name: /Keep previous/i }).click();

  // End trip dialog -> Keep going
  await page.getByRole('button', { name: /End trip/i }).click();
  await expect(page.getByText(/End active journey\?/i)).toBeVisible();
  await page.getByRole('button', { name: /Keep going/i }).click();

  // Step through entire trip: Walk -> At stop -> On board -> Got off -> Arrived
  await page.getByRole('button', { name: /^At stop$/i }).click();
  await page.getByRole('button', { name: /^On board$/i }).click();
  await page.getByRole('button', { name: /^Got off$/i }).click();
  await page.getByRole('button', { name: /^Arrived$/i }).click();

  // 9. COMPLETION SCREEN: Save custom place + Done -> Verify Custom saved place is clickable in Settings!
  await expect(page.getByText(/Destination reached/i)).toBeVisible();
  await page.getByRole('button', { name: /^Save$/i }).click();
  await expect(page.getByRole('button', { name: /^Saved$/i })).toBeVisible();
  await page.getByRole('button', { name: /^Done$/i }).click();
  await expect(page.getByRole('button', { name: /Where to\?/i })).toBeVisible();

  // Open Settings & click the saved custom place to route directly there
  await page.getByRole('button', { name: /Saved places and settings/i }).click();
  await page
    .locator('dialog[open]')
    .getByRole('button', { name: /Topmast Point, Heron Quays.*Tap to route here/i })
    .click();
  await expect(page.getByRole('button', { name: /^Go$/i })).toBeVisible();

  // Check zero uncaught runtime errors (filter out expected aborted map tile requests)
  expect(pageErrors).toEqual([]);
  const realConsoleErrors = consoleErrors.filter(
    (e) =>
      !e.includes('openfreemap') &&
      !e.includes('cartocdn') &&
      !e.includes('Failed to fetch') &&
      !e.includes('net::ERR_FAILED')
  );
  expect(realConsoleErrors).toEqual([]);
});
