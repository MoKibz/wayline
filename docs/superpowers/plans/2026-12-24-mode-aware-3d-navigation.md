# Mode-Aware 3D Active Navigation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver mode-aware 3D active navigation (Walk chase, 3D double-decker Bus chase, and X-Ray 3D Tube with 3-car curving train, real TfL 3D station pillars, and tap-to-sync underground progress) on both Wayline Web PWA and Wayline Android with zero extra 3D engines or dependencies.

**Architecture:** Build pure, deterministic geometry/pose/camera modules (`navigation-3d.ts` on Web and `Navigation3DEngine.kt` on Android) that convert live GPS or honest underground schedule/tap-sync progress into MapLibre `fill-extrusion` 3D vehicles, 3D station portals, and damped rear-top chase cameras (`54°–60°` pitch). Hydrate optional `intermediateStops[].coordinates` on rail/Tube legs via the existing 6-hour-cached TfL `/StopPoint/{ids}` batch helper, sync underground progress into unified trip state via a foreground-only 1 Hz ticker, and dynamically reorder `wayline-3d-buildings` above vehicles/stations during X-Ray Tube mode (`0.24` glass) so MapLibre's shared 3D depth buffer never clips the train.

**Tech Stack:** TypeScript, Next.js 16, React 19, Zustand, MapLibre GL JS `6.22.0`, Vitest, Kotlin `2.3`, Jetpack Compose, MapLibre Android SDK `11.11.0`, JUnit 4.

**Spec:** [docs/superpowers/specs/2026-12-24-mode-aware-3d-navigation-design.md](../../specs/2026-12-24-mode-aware-3d-navigation-design.md)

## Global Constraints

- Zero new npm or Gradle dependencies (no Three.js, no GLB loaders, no second WebGL/OpenGL context).
- Chase camera pitch strictly capped at `60°` on both platforms (`Walk: 58°`, `Bus: 60°`, `Tube/Rail: 58°`, `At stop: 54°`).
- Underground positioning never fabricates live GPS, clamps estimated progress to `[0.03, 0.96]`, never auto-alights the user, and displays an explicit `Tunnel est.` indicator whenever `positionSource` is underground-estimated.
- Walk & Bus interpolation runs only for `650ms` per new GPS fix (0% idle CPU, zero forward extrapolation); underground Tube updates run at 1 Hz (state) / 4 Hz (smooth glide) only while the app/tab is foreground visible, and snap cleanly (`0 Hz` glide) when `reducedMotion` is enabled.
- Dragging the map immediately yields chase control (`followUser = false`); toggling `2D` (`is3D = false`) immediately hides 3D vehicle/station extrusions and flattens pitch to `0°`.
- All backend API response contracts remain backward-compatible (only populating existing optional `intermediateStops[].coordinates`).

## Review Focus

1. **Degenerate or short leg polylines (0–1 points, or shorter than the 48 m 3-car train):** Polyline sampling and 3-car train builders must return safe empty/clamped geometry without `NaN` or division-by-zero (pinned in Tasks 2 & 5).
2. **North bearing wraparound (`355° → 5°` and `5° → 355°`):** `dampBearingDeg` must interpolate across `0°` via the shortest `±10°` arc rather than spinning the camera 350° backwards (pinned in Tasks 2 & 5).
3. **Out-of-order tap-to-sync and leg transitions:** Tapping any station must re-anchor progress monotonically within `[0.03, 0.96]` without negative elapsed math or auto-alighting, and advancing legs must clear `confirmedStopIndex` / `confirmedStopAt` / `legBoardedAt` (pinned in Tasks 3 & 6).
4. **Partial TfL `/StopPoint/{ids}` failure or missing intermediate coordinates:** Backend enrichment must never fail `planJourneys` or invent fake coordinates; unlocated intermediate stops simply omit 3D portals while keeping `"Next: <Station>"` accurate (pinned in Tasks 1, 2 & 5).
5. **Noisy / stale / off-corridor GPS while underground:** GPS fixes older than `20s`, less accurate than `45m`, or farther than `180m` from the rail polyline must stay in `ESTIMATED_UNDERGROUND` rather than jumping the train onto a wrong street, while fresh accurate in-corridor GPS cleanly restores `GPS` (pinned in Tasks 2 & 5).

---

### Task 1: Backend Intermediate Station Coordinate Enrichment

**Files:**
- Modify: `wayline-vercel/src/server/journey-service.ts:1158-1260` and `:1530-1670`
- Test: `wayline-vercel/src/__tests__/domain-and-api.test.ts`

**Interfaces:**
- Consumes: Existing `fetchTflJson`, `CACHE_TTL.STOP_METADATA_SECONDS`, `mapRawStopToDomain`, `normalizeStopId` in `wayline-vercel/src/server/journey-service.ts`.
- Produces: Populated `Stop.coordinates` on `JourneyLeg.intermediateStops` for rail/Tube modes (`tube`, `elizabeth-line`, `overground`, `dlr`, `tram`, `train`) returned by `planJourneys()`.

- [ ] **Step 1: Write the failing tests in `wayline-vercel/src/__tests__/domain-and-api.test.ts`**

Add two tests covering real enrichment and graceful failure:
```ts
it('23. hydrates real coordinates on rail/Tube intermediateStops via cached /StopPoint/{ids} batch', async () => {
  // Mock /Journey/JourneyResults returning a Victoria line leg with 2 intermediate stopPoints lacking lat/lon
  // Mock /StopPoint/{ids} returning valid lat/lon for those 2 NaPTAN IDs
  // Assert planned.recommended.legs[tubeIdx].intermediateStops[0].coordinates equals { lat: 51.5152, lon: -0.1419 }
  // Assert planned.recommended.legs[tubeIdx].intermediateStops[1].coordinates equals { lat: 51.5246, lon: -0.1381 }
});

it('24. keeps journey planning intact and omits coordinates (never fabricating them) when intermediate /StopPoint lookup fails', async () => {
  // Mock intermediate /StopPoint/{ids} batch rejecting with 503
  // Assert planJourneys still returns recommended journey cleanly
  // Assert intermediateStops remain present with coordinates === undefined
});
```

- [ ] **Step 2: Run the new tests to verify they fail**

Run: `npx vitest run src/__tests__/domain-and-api.test.ts -t "23\.|24\."` (from `wayline-vercel`)
Expected: FAIL on test 23 (`intermediateStops[0].coordinates` is `undefined`).

- [ ] **Step 3: Implement cached intermediate rail stop coordinate enrichment in `wayline-vercel/src/server/journey-service.ts`**

Inside `planJourneys()`:
- After `initialJourneys` are parsed, collect unique valid NaPTAN IDs (`^[a-z0-9-]{4,36}$/i`, uppercased) from `intermediateStops` lacking `coordinates` on rail legs (`mode` in `tube`, `elizabeth-line`, `overground`, `dlr`, `tram`, `train`) across the top 2 candidate journeys (excluding IDs already in `endpointStopIds`), capped at 40 IDs (at most 2 batches of 20).
- Fetch `/StopPoint/${joined}` ONLY (no `/Disruption` request) using `CACHE_TTL.STOP_METADATA_SECONDS` inside `Promise.allSettled` alongside the existing stop/line status requests so it adds zero extra round-trip latency and never throws if TfL returns an error.
- Merge resolved `Stop` entries into `stopRecordMap`, and during leg enrichment hydrate each `intermediateStops` entry's `coordinates` from `stopRecordMap` when missing. Leave `coordinates` `undefined` if TfL did not return valid London coordinates.

- [ ] **Step 4: Run full Web domain & API tests**

Run: `npx vitest run src/__tests__/domain-and-api.test.ts` (from `wayline-vercel`)
Expected: PASS (all existing + scenarios 23 & 24 green).

---

### Task 2: Web Pure 3D Geometry, Vehicle & Chase-Camera Engine

**Files:**
- Create: `wayline-vercel/src/domain/navigation-3d.ts`
- Test: `wayline-vercel/src/__tests__/navigation-3d.test.ts`

**Interfaces:**
- Consumes: `Coordinates`, `JourneyLeg`, `JourneyProgress`, `JourneyStagePhase`, `TransportMode` from `@/domain/types`; `haversineMetres`, `isValidCoordinates` from `@/domain/geo`; `MODE_COLOURS` from `@/domain/constants`.
- Produces (exact exports from `wayline-vercel/src/domain/navigation-3d.ts`):
  - `export type PositionSource = 'gps' | 'estimated_underground';`
  - `export interface PolylineSample { point: Coordinates; bearingDeg: number; distanceFromStartM: number; totalLengthM: number; fraction: number; }`
  - `export interface ActiveVehiclePose { point: Coordinates; bearingDeg: number; fraction: number; distanceFromStartM: number; totalLengthM: number; source: PositionSource; nextStopIndex: number | null; nextStopName: string | null; remainingStops: number | null; }`
  - `export interface ChaseCameraTarget { center: Coordinates; zoom: number; pitch: number; bearing: number; leadMetres: number; }`
  - `export interface ExtrusionSceneData { vehicles: GeoJSON.FeatureCollection; shadows: GeoJSON.FeatureCollection; stations: GeoJSON.FeatureCollection; }`
  - `export function isRailMode(mode: TransportMode): boolean`
  - `export function shouldUseXRayMode(params: { is3D: boolean; phase: JourneyStagePhase; mode: TransportMode; source: PositionSource }): boolean`
  - `export function dampBearingDeg(currentDeg: number | null, targetDeg: number, alpha?: number, deadzoneDeg?: number): number`
  - `export function samplePolylineAtDistance(coords: [number, number][], distanceM: number): PolylineSample | null`
  - `export function samplePolylineByFraction(coords: [number, number][], fraction: number): PolylineSample | null`
  - `export function projectStopFractionOnLeg(leg: JourneyLeg, stopIndex: number): number`
  - `export function resolveActiveVehiclePose(params: { leg: JourneyLeg; progress: JourneyProgress; liveGps: Coordinates | null; liveGpsAccuracyM?: number | null; liveGpsTimestampMs?: number | null; nowMs: number }): ActiveVehiclePose | null`
  - `export function computeChaseCamera(params: { pose: ActiveVehiclePose; mode: TransportMode; phase: JourneyStagePhase; is3D: boolean; compassHeadingDeg?: number | null; previousBearingDeg: number | null; isStationary?: boolean }): ChaseCameraTarget`
  - `export function buildExtrusionScene(params: { leg: JourneyLeg; pose: ActiveVehiclePose; phase: JourneyStagePhase; is3D: boolean; isDark: boolean }): ExtrusionSceneData`

- [ ] **Step 1: Write the failing unit tests in `wayline-vercel/src/__tests__/navigation-3d.test.ts`**

Include assertions pinning every spec constant and Review Focus case:
```ts
it('handles empty or 1-point polylines safely without NaN', () => {
  expect(samplePolylineAtDistance([], 10)).toBeNull();
  expect(samplePolylineAtDistance([[-0.12, 51.51]], 10)).toBeNull();
});

it('takes shortest angular path across 355° <-> 5° wraparound and respects 4° deadzone', () => {
  const cw = dampBearingDeg(355, 5, 0.2, 4);
  expect(cw).toBeCloseTo(357, 1);
  const ccw = dampBearingDeg(5, 355, 0.2, 4);
  expect(ccw).toBeCloseTo(3, 1);
  expect(dampBearingDeg(120, 123, 0.2, 4)).toBe(120);
});

it('builds 3 articulated train carriages that bend independently around an L-shaped Tube curve', () => {
  // L-shaped polyline turning 90° east-to-north; sample at d=70m
  // Assert 3 carriage body features have distinct headings reflecting the curve and valid London WGS84 coords
  // Also test short 25m polyline -> clamps cleanly without NaN
});

it('builds multi-deck London double-decker bus extrusions (lower/upper deck, windows, roof, shadow)', () => {
  // Assert shadows has 1 feature; vehicles has >= 6 extrusion parts with max height === 4.7 and red body #DC241F / #E1251B
});

it('enforces 60° max chase pitch across Walk (58°), Bus (60°), Tube (58°), At Stop (54°), and 0° in 2D', () => {
  // Assert exact pitch, zoom, and leadMetres for each mode and 2D fallback
});

it('uses real GPS on rail only when accurate (<=45m), fresh (<=20s), and in-corridor (<=180m); falls back to honest underground estimate clamped to [0.03, 0.96]', () => {
  // Fresh accurate GPS on polyline -> source === 'gps'
  // Stale (25s), inaccurate (60m), or off-corridor (300m) GPS -> source === 'estimated_underground'
  // Elapsed 999% of leg duration -> fraction === 0.96 (never 1.0 / never auto-alights)
  // Tap-to-sync confirmedStopIndex re-anchors fraction from that stop forward
});

it('enforces X-Ray trigger matrix strictly', () => {
  // Tube ON_BOARD + is3D -> true; Elizabeth ON_BOARD + is3D -> true
  // Overground ON_BOARD + GPS -> false; Overground ON_BOARD + estimated_underground -> true
  // Tube wait_to_board -> false; Tube ON_BOARD + 2D -> false
});

it('renders 3D station pillars only for stations with real coordinates (skipping unlocated stops)', () => {
  // Leg with boarding coords, 1 located intermediate stop, 1 unlocated intermediate stop, alighting coords
  // Assert station pillars emitted strictly for located stops (no fabricated coords), with alighting pillar green #16A34A
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/navigation-3d.test.ts` (from `wayline-vercel`)
Expected: FAIL (`Cannot find module '@/domain/navigation-3d'`).

- [ ] **Step 3: Implement `wayline-vercel/src/domain/navigation-3d.ts`**

Implement all exported functions matching exact spec values:
- London metric offset projection (`dLat = northM / 111_320`, `dLon = eastM / (111_320 * cos(latRad))`).
- `buildWalkBeacon3D` (octagonal puck `0.4m..2.8m` + white crown `2.8m..3.3m` + shadow).
- `buildDoubleDeckerBus3D` (`3.4m × 14.0m` footprint: lower `#DC241F` `0.45..2.35m`, lower window `#111827` `1.35..2.15m`, upper `#E1251B` `2.35..4.45m`, upper window `#111827` `2.85..3.85m`, roof `#F87171` `4.45..4.70m`, front white nose bar `1.4..2.1m`, ground shadow).
- `buildRailTrain3D` (3 carriages at `d`, `max(0, d - 16.5)`, `max(0, d - 33.0)` each `3.4m × 14.5m`: aluminum body `#E2E8F0` `0.4..3.1m`, TfL livery stripe `2.35..2.85m`, lead cab nose `#0F172A` + white headlight cap `#FFFFFF`, rear red tail cap `#EF4444`, shadows).
- `buildStationPortals3D` (octagonal pillars `r = 7m`: passed muted `#64748b` `6m`, next/current line colour `18m` + white cap `18..19.2m`, alighting `#16A34A` `20m`).
- `computeChaseCamera` (`Walk: z=17.4, pitch=58, lead=24m`; `Bus: z=16.6, pitch=60, lead=52m`; `Rail/Tube: z=15.6, pitch=58, lead=125m`; `AtStop: z=16.8, pitch=54, lead=14m`; `is3D=false: pitch=0, bearing=0, lead=0`).

- [ ] **Step 4: Run tests to verify pass**

Run: `npx vitest run src/__tests__/navigation-3d.test.ts` (from `wayline-vercel`)
Expected: PASS (all assertions green).

---

### Task 3: Web Unified Underground Progress & Tap-to-Sync State

**Files:**
- Modify: `wayline-vercel/src/domain/types.ts:340-375`
- Modify: `wayline-vercel/src/domain/rerouting.ts` (`applyManualConfirmation` around `boarded_service` & leg transitions)
- Modify: `wayline-vercel/src/store/wayline-store.ts` (add `syncUndergroundStop` and `tickUndergroundProgress`)
- Modify: `wayline-vercel/src/components/navigation/ActiveJourneyMonitor.tsx` (add foreground-only 1 Hz underground rail ticker)
- Test: `wayline-vercel/src/__tests__/navigation-3d.test.ts`

**Interfaces:**
- Consumes: `resolveActiveVehiclePose`, `samplePolylineByFraction`, `isRailMode`, `PositionSource` from `@/domain/navigation-3d`.
- Produces:
  - `JourneyProgress` optional fields: `legBoardedAt?: number`, `confirmedStopIndex?: number`, `confirmedStopAt?: number`, `positionSource?: PositionSource`.
  - Store actions: `syncUndergroundStop: (stopIndex: number) => void` and `tickUndergroundProgress: (nowMs?: number) => void`.

- [ ] **Step 1: Write failing state tests in `wayline-vercel/src/__tests__/navigation-3d.test.ts`**

```ts
it('stamps legBoardedAt on boarded_service, advances underground state on tick, re-anchors on tap-to-sync, and resets on alighted_service', () => {
  // Start active journey on a 2-leg (Tube -> Walk) journey
  // confirmJourneyAction('boarded_service') -> legBoardedAt set, phase === 'in_transit'
  // tickUndergroundProgress(boardedAt + 5 * 60_000) -> positionSource === 'estimated_underground', legProgressFraction > 0.03 & <= 0.96, travelledLegCoords & remainingLegCoords populated, liveRemainingStops updated
  // syncUndergroundStop(1) -> confirmedStopIndex === 1, confirmedStopAt set, fraction jumps to stop 1 projection (never > 0.96)
  // confirmJourneyAction('alighted_service') -> advances to walk leg, confirmedStopIndex === undefined, legBoardedAt === undefined
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx vitest run src/__tests__/navigation-3d.test.ts -t "stamps legBoardedAt"` (from `wayline-vercel`)
Expected: FAIL (`syncUndergroundStop` not defined).

- [ ] **Step 3: Implement unified underground progress fields, actions, and foreground 1 Hz ticker**

- In `types.ts`: add `legBoardedAt?: number`, `confirmedStopIndex?: number`, `confirmedStopAt?: number`, `positionSource?: PositionSource` to `JourneyProgress`.
- In `rerouting.ts`: inside `applyManualConfirmation`, set `legBoardedAt: Date.now()` and clear `confirmedStopIndex`/`confirmedStopAt` when transitioning into `in_transit` (`boarded_service`), and reset `legBoardedAt`, `confirmedStopIndex`, `confirmedStopAt`, `positionSource`, `travelledLegCoords`, `remainingLegCoords`, `legProgressFraction` whenever advancing `currentLegIndex`.
- In `wayline-store.ts`:
  - Implement `syncUndergroundStop(stopIndex)`: validates active `in_transit` rail leg and `stopIndex` bounds, sets `confirmedStopIndex: stopIndex`, `confirmedStopAt: now`, then immediately recomputes split `travelledLegCoords`, `remainingLegCoords`, `legProgressFraction`, `liveRemainingStops`, and `positionSource` via `resolveActiveVehiclePose`.
  - Implement `tickUndergroundProgress(nowMs = Date.now())`: if active `in_transit` rail leg and `resolveActiveVehiclePose` yields `source === 'estimated_underground'`, splits the leg polyline at `pose.fraction` into `travelledLegCoords` and `remainingLegCoords` and updates `legProgressFraction`, `liveRemainingStops`, and `positionSource` (never auto-alighting).
  - In `onLiveGpsCoordinate`: when a fresh accurate GPS fix (`<= 45m`) arrives on an active rail leg within corridor, mark `positionSource: 'gps'`.
- In `ActiveJourneyMonitor.tsx`: add a foreground-only `setInterval(..., 1000)` active ONLY when `activeSession?.isActive && activeSession.progress.phase === 'in_transit' && isRailMode(currentLeg.mode)` and `!document.hidden`, calling `tickUndergroundProgress()`.

- [ ] **Step 4: Run Web unit tests**

Run: `npx vitest run src/__tests__/navigation-3d.test.ts src/__tests__/domain-and-api.test.ts` (from `wayline-vercel`)
Expected: PASS.

---

### Task 4: Web MapLibre 3D Chase Camera, X-Ray Layer Stack & Tap-to-Sync HUD

**Files:**
- Modify: `wayline-vercel/src/components/visualisation/LondonMapCanvas.tsx`
- Modify: `wayline-vercel/src/components/common/VisualTransitAtoms.tsx` (`VerticalTubeSpine` tappable stop rows during active rail legs)
- Modify: `wayline-vercel/src/components/WaylineApp.tsx` (compact `Tunnel est. · Next: <Station>` + `At <Station>` sync button + wiring `onSyncStop`)
- Test: `wayline-vercel/src/__tests__/ui-and-navigation.test.tsx`

**Interfaces:**
- Consumes: `buildExtrusionScene`, `computeChaseCamera`, `resolveActiveVehiclePose`, `shouldUseXRayMode`, `isRailMode` from `@/domain/navigation-3d`; `syncUndergroundStop` from `useWaylineStore`.
- Produces: Live 3D Walk/Bus/X-Ray Tube chase visualization in `LondonMapCanvas` and tap-to-sync Tube HUD in `WaylineApp` & `VerticalTubeSpine`.

- [ ] **Step 1: Write failing UI test in `wayline-vercel/src/__tests__/ui-and-navigation.test.tsx`**

Add Scenario 25:
```tsx
it('25. shows Tunnel est. badge and supports 1-tap station sync when underground on a Tube leg', async () => {
  // Hydrate an active in_transit Tube journey with intermediateStops and no fresh GPS (estimated_underground)
  // Render WaylineApp
  // Assert "Tunnel est." indicator and "At <NextStation>" quick-sync button appear
  // Click "At <NextStation>" -> assert store confirmedStopIndex updates and progress bar advances without auto-alighting
});
```

- [ ] **Step 2: Run UI test to verify it fails**

Run: `npx vitest run src/__tests__/ui-and-navigation.test.tsx -t "25\."` (from `wayline-vercel`)
Expected: FAIL (`Unable to find element with text /Tunnel est\./i`).

- [ ] **Step 3: Implement MapLibre 3D layers, dynamic X-Ray ordering, event-driven glide & chase camera in `LondonMapCanvas.tsx`**

- Add GeoJSON sources `wayline-3d-shadows`, `wayline-3d-stations`, `wayline-3d-vehicles` and layers:
  - `wayline-tunnel-casing-layer` (subtle dark-navy `#0a1628` wide tube corridor underneath `wayline-transit-glow`, opacity `0.78` when `isXRay`, `0` otherwise).
  - `wayline-3d-shadow-layer` (`fill`, `#000000`, `fill-opacity: 0.30`).
  - `wayline-3d-stations-layer` (`fill-extrusion`, `height`, `base`, `color`, `fill-extrusion-opacity: 0.94`).
  - `wayline-3d-vehicles-layer` (`fill-extrusion`, `height`, `base`, `color`, `fill-extrusion-opacity: 0.98`).
- Implement `applyXRayVisualMode(map, isXRay, is3D, isDark)`:
  - When `isXRay` (`true`): move `wayline-3d-buildings` **above** `wayline-3d-vehicles-layer` (just below `wayline-stops-layer`) via `map.moveLayer('wayline-3d-buildings', 'wayline-stops-layer')`, set `fill-extrusion-opacity: 0.24`, tint `#24324a` (dark) / `#cbd5e1` (light), boost `wayline-transit-glow` (`width: 22`, `opacity: 0.48`), show `wayline-tunnel-casing-layer`.
  - When `!isXRay`: move `wayline-3d-buildings` **below** `wayline-muted-line` via `map.moveLayer('wayline-3d-buildings', 'wayline-muted-line')`, restore `fill-extrusion-opacity` (`0.85` at `z>=14.1` when `is3D`, else `0`), restore standard architectural colours and transit glow (`width: 16`, `opacity: 0.34`), hide tunnel casing.
- Implement active 3D vehicle glide & rear-top chase camera effect:
  - When `activeSession?.isActive && is3D`:
    - Surface Walk/Bus: interpolate smoothly from previous pose to new GPS pose over `650ms` via `requestAnimationFrame` (then stop completely — 0% idle CPU!).
    - Underground Tube (`estimated_underground`): tick at 4 Hz (`250ms` interval, suspended when `document.hidden` or `reducedMotion`) to smoothly advance the 3-car curving train along the polyline.
    - When `followUser` is true: compute `computeChaseCamera` and call `map.easeTo(...)` ONLY when distance delta `> 4m` or bearing delta `> 4°` (or mode/leg changed), preserving measured `topPaddingPx` / `bottomPaddingPx`.
  - When `!is3D` or `!activeSession?.isActive`: clear `wayline-3d-vehicles`, `wayline-3d-shadows`, `wayline-3d-stations` cleanly and restore overview framing.
- Hide the redundant flat `"You"` DOM dot while riding inside a 3D Bus or 3D Tube train (keep it visible during 2D mode, preview, and walking!).

- [ ] **Step 4: Wire compact `Tunnel est.` + `At <Station>` HUD & tappable `VerticalTubeSpine` in `VisualTransitAtoms.tsx` and `WaylineApp.tsx`**

- In `VisualTransitAtoms.tsx`: add optional `onSyncStop?: (stopIndex: number) => void` and `confirmedStopIndex?: number | null` props to `VerticalTubeSpine`. When `onSyncStop` is provided on an active rail leg, render intermediate stop rows as clean accessible `<button>`s with subtle `"Passed"` / `"Tap to sync"` indicators.
- In `WaylineApp.tsx`: when active leg is `in_transit` on rail and `positionSource === 'estimated_underground'`, show a compact single-line strip inside the active HUD (`Tunnel est. · Next: <NextStop>` + 1-tap `At <NextStop>` button calling `syncUndergroundStop`), and pass `onSyncStop` into `VerticalTubeSpine`.

- [ ] **Step 5: Run all Web checks (`tsc`, `vitest`, `next build`)**

Run: `npx tsc --noEmit; npm test; npm run build` (from `wayline-vercel`)
Expected: 0 TypeScript errors, all Vitest suites passing (including Scenario 25), clean `next build`.

---

### Task 5: Android Pure 3D Geometry, Vehicle & Chase-Camera Engine

**Files:**
- Create: `wayline-android/app/src/main/kotlin/uk/wayline/app/domain/Navigation3DEngine.kt`
- Test: `wayline-android/app/src/test/kotlin/uk/wayline/app/domain/Navigation3DEngineTest.kt`

**Interfaces:**
- Consumes: `ActiveTripState`, `GeoPoint`, `JourneyLegModel`, `TransportMode`, `TripPhase`, `PositionSource` from `uk.wayline.app.domain`.
- Produces (exact Kotlin mirror of Task 2):
  - `enum class PositionSource { GPS, ESTIMATED_UNDERGROUND }` (in `Models.kt`)
  - `data class PolylineSample(val point: GeoPoint, val bearingDeg: Double, val distanceFromStartM: Double, val totalLengthM: Double, val fraction: Float)`
  - `data class ActiveVehiclePose(val point: GeoPoint, val bearingDeg: Double, val fraction: Float, val distanceFromStartM: Double, val totalLengthM: Double, val source: PositionSource, val nextStopIndex: Int?, val nextStopName: String?, val remainingStops: Int?)`
  - `data class ChaseCameraTarget(val center: GeoPoint, val zoom: Double, val tilt: Double, val bearing: Double, val leadMetres: Double)`
  - `data class ExtrudedBoxSpec(val ring: List<GeoPoint>, val baseM: Float, val heightM: Float, val colorHex: String)`
  - `data class ShadowSpec(val ring: List<GeoPoint>)`
  - `data class ExtrusionSceneSpec(val vehicles: List<ExtrudedBoxSpec>, val shadows: List<ShadowSpec>, val stations: List<ExtrudedBoxSpec>)`
  - `object Navigation3DEngine` with `isRailMode`, `shouldUseXRayMode`, `dampBearingDeg`, `samplePolylineAtDistance`, `samplePolylineByFraction`, `projectStopFractionOnLeg`, `resolveActiveVehiclePose`, `computeChaseCamera`, `buildExtrusionScene`.

- [ ] **Step 1: Add `PositionSource` enum & underground fields to `wayline-android/app/src/main/kotlin/uk/wayline/app/domain/Models.kt`**

Add `enum class PositionSource { GPS, ESTIMATED_UNDERGROUND }` and optional defaults on `ActiveTripState`:
- `val legBoardedAtMs: Long? = null`
- `val lastGpsAtMs: Long? = null`
- `val confirmedStopIndex: Int? = null`
- `val confirmedStopAtMs: Long? = null`
- `val positionSource: PositionSource = PositionSource.GPS`

- [ ] **Step 2: Write failing JUnit tests in `wayline-android/app/src/test/kotlin/uk/wayline/app/domain/Navigation3DEngineTest.kt`**

Mirror all 8 Web tests + Review Focus assertions (empty/1-point polyline safety, `355° ↔ 5°` bearing wraparound, 3-car L-curve bending, double-decker bus `4.7m` height & London red decks, `60°` max tilt across Walk/Bus/Tube/AtStop/2D, GPS vs underground accuracy/staleness/corridor fallback & `[0.03, 0.96]` clamp, X-Ray trigger matrix, located-only 3D station pillars).

- [ ] **Step 3: Implement `wayline-android/app/src/main/kotlin/uk/wayline/app/domain/Navigation3DEngine.kt`**

Implement exact parity with `navigation-3d.ts` (same constants, heights, colours, lead distances, damping, and clamping).

- [ ] **Step 4: Run Android unit tests**

Run: `.\gradlew.bat testDebugUnitTest --console=plain` (from `wayline-android`)
Expected: `BUILD SUCCESSFUL` with all `Navigation3DEngineTest` cases passing.

---

### Task 6: Android Unified Underground Progress & Tap-to-Sync UI

**Files:**
- Modify: `wayline-android/app/src/main/kotlin/uk/wayline/app/ui/WaylineViewModel.kt`
- Modify: `wayline-android/app/src/main/kotlin/uk/wayline/app/ui/JourneyDocks.kt`
- Modify: `wayline-android/app/src/main/kotlin/uk/wayline/app/ui/components/VisualTransitAtoms.kt`
- Modify: `wayline-android/app/src/main/kotlin/uk/wayline/app/ui/WaylineScreen.kt`
- Test: `wayline-android/app/src/test/kotlin/uk/wayline/app/domain/Navigation3DEngineTest.kt`

**Interfaces:**
- Consumes: `Navigation3DEngine`, `PositionSource`, `ActiveTripState` underground fields from Task 5.
- Produces:
  - `WaylineViewModel.syncUndergroundStop(stopIndex: Int)`
  - `WaylineViewModel.setAppInForeground(inForeground: Boolean)` (pauses 1 Hz underground ticker when backgrounded)
  - Compact `Tunnel est. · Next: <Station>` + `At <Station>` button in `ActiveTurnHud` and tappable station rows in `VerticalTubeSpine`.

- [ ] **Step 1: Add pure underground state transition helper & test in `Navigation3DEngine.kt` / `Navigation3DEngineTest.kt`**

Add `Navigation3DEngine.applyUndergroundTick(trip: ActiveTripState, nowMs: Long): ActiveTripState` and `Navigation3DEngine.applyManualStopSync(trip: ActiveTripState, stopIndex: Int, nowMs: Long): ActiveTripState` and test:
- Advancing `travelledLegPath` / `remainingLegPath` / `legProgressFraction` / `liveRemainingStops` without auto-alighting (`<= 0.96`).
- Re-anchoring via `applyManualStopSync(trip, 1, nowMs)` jumps fraction & stops cleanly and does not break when tapped out-of-order.

- [ ] **Step 2: Wire `WaylineViewModel.kt`, `WaylineScreen.kt`, `JourneyDocks.kt`, and `VisualTransitAtoms.kt`**

- In `WaylineViewModel.kt`:
  - Record `lastGpsAtMs = System.currentTimeMillis()` whenever a valid GPS fix arrives (`onGpsLocationUpdate`) and set `positionSource = PositionSource.GPS` when accurate (`<= 45m`).
  - In `advanceTripStep()`: stamp `legBoardedAtMs = System.currentTimeMillis()` when transitioning `AT_STOP → ON_BOARD`; clear `legBoardedAtMs`, `confirmedStopIndex`, `confirmedStopAtMs`, `positionSource = PositionSource.GPS` on leg advance.
  - Add `syncUndergroundStop(stopIndex: Int)` calling `Navigation3DEngine.applyManualStopSync` and updating `syncTripNotification`.
  - Add a foreground-aware 1 Hz coroutine (`undergroundTickerJob`) running ONLY while `surface == DockSurface.ACTIVE_TRIP && trip.phase == TripPhase.ON_BOARD && Navigation3DEngine.isRailMode(leg.mode) && appInForeground`, updating derived underground progress and throttling notification refresh to every 10s (or on stop change).
- In `JourneyDocks.kt` (`ActiveTurnHud`): when `trip.phase == TripPhase.ON_BOARD && trip.positionSource == PositionSource.ESTIMATED_UNDERGROUND`, render a sleek compact strip showing `Tunnel est. · Next: <Station>` and a 1-tap `At <Station>` pill calling `onSyncStop`.
- In `VisualTransitAtoms.kt` (`VerticalTubeSpine`): add optional `confirmedStopIndex: Int? = null` and `onSyncStop: ((Int) -> Unit)? = null` so tapping any upcoming intermediate Tube station snaps the train immediately.
- In `WaylineScreen.kt`: observe `Lifecycle.Event.ON_RESUME` / `ON_PAUSE` to call `viewModel.setAppInForeground(...)` and wire `onSyncStop = viewModel::syncUndergroundStop`.

- [ ] **Step 3: Run Android unit tests**

Run: `.\gradlew.bat testDebugUnitTest --console=plain` (from `wayline-android`)
Expected: `BUILD SUCCESSFUL`.

---

### Task 7: Android MapLibre 3D Chase Camera, X-Ray Layer Stack & Full Verification

**Files:**
- Modify: `wayline-android/app/src/main/kotlin/uk/wayline/app/ui/map/LondonMapCanvas.kt`

**Interfaces:**
- Consumes: `Navigation3DEngine.resolveActiveVehiclePose`, `Navigation3DEngine.computeChaseCamera`, `Navigation3DEngine.buildExtrusionScene`, `Navigation3DEngine.shouldUseXRayMode` from Task 5; updated `ActiveTripState` from Task 6.
- Produces: Full mode-aware 3D Walk, 3D Bus, and X-Ray 3D Tube rendering & rear-top chase camera in native Android `LondonMapCanvas`.

- [ ] **Step 1: Add 3D vehicle, shadow, station portal, and tunnel casing sources/layers in `LondonMapCanvas.kt`**

- Add GeoJSON sources `wayline-3d-shadows-src`, `wayline-3d-stations-src`, `wayline-3d-vehicles-src`.
- Add layers:
  - `wayline-tunnel-casing-layer` (`LineLayer` referencing `wayline-transit-src`, `#0A1628`, `lineWidth(24f)`, `lineOpacity(0f)` toggled to `0.78f` in X-Ray).
  - `wayline-3d-shadow-layer` (`FillLayer`, `#000000`, `fillOpacity(0.30f)`).
  - `wayline-3d-stations-layer` (`FillExtrusionLayer`, `fillExtrusionBase(get("base"))`, `fillExtrusionHeight(get("height"))`, `fillExtrusionColor(get("color"))`, `fillExtrusionOpacity(0.94f)`).
  - `wayline-3d-vehicles-layer` (`FillExtrusionLayer`, `fillExtrusionBase(get("base"))`, `fillExtrusionHeight(get("height"))`, `fillExtrusionColor(get("color"))`, `fillExtrusionOpacity(0.98f)`).
- Implement `applyXRayVisualMode(style, isXRay, is3D, isDark)`:
  - Track `appliedXRay` state to avoid redundant layer churn.
  - When `isXRay` toggles, cleanly remove and re-add `wayline-3d-buildings`:
    - `isXRay == true`: add `wayline-3d-buildings` **above** `wayline-3d-vehicles-layer` (below `wayline-stops-layer`) with `fillExtrusionOpacity(0.24f)` and cool glass tint (`#24324A` dark / `#CBD5E1` light), boost `wayline-transit-glow` (`lineWidth(22f)`, `lineOpacity(0.48f)`), show `wayline-tunnel-casing-layer`.
    - `isXRay == false`: add `wayline-3d-buildings` **below** `wayline-muted-layer` with standard zoom-interpolated `0.85f` opacity (or `0f` in 2D) and sunlit architectural colour, restore `wayline-transit-glow`, hide tunnel casing.

- [ ] **Step 2: Implement event-driven vehicle interpolation & rear-top chase camera in `LondonMapCanvas.kt`**

- Add a lifecycle-aware `LaunchedEffect` driving active 3D scene rendering when `activeTrip != null && is3D`:
  - Surface Walk/Bus: smoothly interpolate from previous vehicle pose to new GPS pose over `650ms` (~30fps / 32ms frames) then exit the loop cleanly (0% idle CPU!).
  - Underground Tube (`ESTIMATED_UNDERGROUND`): tick every `250ms` (4 Hz) while `lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)` and `!reducedMotion` to glide the 3-car train along the curve cleanly.
  - Compute `computeChaseCamera` and apply via `applyCamera(..., 600)` ONLY when `followUser == true` and movement `> 4m` or bearing shift `> 4°` (shifting target cleanly for `topPaddingPx` / `bottomPaddingPx`), while suppressing the standard overview `frameViewportCleanly` camera overrides during active 3D chase!
  - Hide the flat blue GPS dot + `"You"` pill when rendering a 3D Bus or 3D Tube train (`ON_BOARD && is3D`); restore immediately in Walk, 2D, or preview modes.
  - Clear all 3D vehicle/shadow/station sources cleanly when `!is3D` or `activeTrip == null`.

- [ ] **Step 3: Run full cross-platform verification & rebuild signed Android Release APK**

Run Web verification (from `wayline-vercel`):
- `npx tsc --noEmit`
- `npm test`
- `npm run build`

Run Android verification (from `wayline-android`):
- `.\gradlew.bat testDebugUnitTest assembleDebug assembleRelease --console=plain`
- `zipalign -f -p 4` + `apksigner sign` + `apksigner verify --verbose` → updated `wayline-v1.0.0-release.apk`.

Expected: 0 TypeScript errors, all Web & Android unit tests passing, clean `next build`, `BUILD SUCCESSFUL` on Debug & R8 Release APKs + `lintVitalRelease`, v2/v3 signature verified.
