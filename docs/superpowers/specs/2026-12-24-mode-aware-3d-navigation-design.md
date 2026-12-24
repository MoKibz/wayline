# Mode-Aware 3D Active Navigation (Walk, Bus & X-Ray Tube)

**Date:** 2026-12-24  
**Platforms:** Wayline Android (`MapLibre 11.11` / Jetpack Compose) & Wayline Web PWA (`MapLibre GL JS 6.22` / React + Next.js)  
**Status:** Ready for approval

---

## 1. Intent & Why

Today, Wayline renders 3D extruded London buildings and real TfL route lines, but during active navigation the camera stays in a static `-10°` overview (`fitBounds`, max `52°` tilt) with a flat blue dot. Commuters get accurate directions, yet the map feels detached from how they are actually moving through London.

This feature turns active navigation into a **seamless, mode-aware 3D third-person chase experience** across every leg of a London journey—walking on the street, riding a London bus, and travelling underground on the Tube/rail—while staying **strictly optimised for low RAM, CPU, and battery** on mid-range mobile devices and remaining **100% honest about GPS availability underground**.

---

## 2. Goals, Non-Goals & Anti-Goals

### Goals
- **3D Walk Chase Mode:** Rear-top third-person chase camera looking forward down the street along the user's walking direction (mirroring the architectural clarity of the reference design), with a 3D floating directional beacon, glowing raised walking corridor, and smooth heading stabilization.
- **3D Bus Chase Mode:** Rear-top third-person chase camera following a stylized 3D London red double-decker bus aligned to the real TfL road polyline, smoothly gliding between GPS fixes and rotating around road corners.
- **3D Tube / Rail X-Ray Mode (Option A):** Keep the user grounded inside the real 3D London map during Underground/Elizabeth line/tunnelled legs by ghosting surface buildings into translucent architectural glass, illuminating the subsurface track corridor, placing 3D station pillars along the route at real TfL station coordinates (highlighting current/next station), and gliding a 3-carriage articulated 3D train in official TfL line livery that genuinely bends around track curves.
- **Honest Underground Positioning + Tap-to-Sync:** Use real GPS wherever valid signal exists (street walking, buses, open-air rail/Tube sections). When deep underground without fresh GPS (`>20s` stale or `>45m` accuracy), drive the 3D train from boarding time and scheduled TfL leg duration, and allow the user to tap any station in the expanded stop spine (or a quick *"At \<Station\>"* chip) to re-anchor the train & remaining progress immediately if the Tube runs fast or slows down. Explicitly badge underground progress as estimated (`Tunnel est.`), never claiming live underground GPS.
- **Unified Journey State:** Keep the 3D train/bus/beacon, travelled vs. remaining route split, `ProportionalJourneyBar`, estimated remaining stops/ETA, and Android foreground notification synchronized from the same derived state (without ever auto-alighting the user).
- **Seamless Transitions & User Control:** Smooth camera choreography across Walk → Wait at Stop → Board Bus/Tube → Alight → Final Walk. Dragging the map immediately yields control (`followUser = false`) with a one-tap `Follow` / recenter control to re-engage chase mode.
- **Minimal Resource Footprint:** Zero second 3D engine, zero external `.glb` downloads, `< 1 MB` incremental RAM, `0%` animation CPU when idle or backgrounded, automatic 2D flat fallback (`is3D = false`), and full `prefers-reduced-motion` / `ANIMATOR_DURATION_SCALE` compliance.

### Non-Goals
- No photorealistic textured 3D meshes, car/driving mode, AR camera beacon, or real-time TfL vehicle-telemetry fleet overlay (outside the user's own active journey).
- No breaking changes to internal API response schemas or journey ranking/scoring logic (backend work is limited strictly to populating the existing optional `intermediateStops[].coordinates` field on rail/Tube legs via cached TfL StopPoint metadata).

### Anti-Goals (Failure Conditions)
- Adding Three.js, Unity, or a second OpenGL/WebGL context that spikes RAM/battery or causes frame drops on mid-range Android devices.
- Spinning or jittering the chase camera violently due to noisy urban-canyon compass readings.
- Obscuring the route path or active vehicle behind tall buildings or depth-clipped translucent extrusions.
- Claiming or implying live underground GPS when none exists, or auto-alighting a user purely because a clock expired.

---

## 3. Approaches Considered

1. **Approach 1 — Native MapLibre 3D Extruded Vehicles + Chase Camera *(Selected)***
   - Build all 3D vehicles (multi-deck double-decker bus, 3-car curving Tube/rail train), 3D pedestrian beacon, 3D station portals, X-Ray translucent buildings, and rear-top chase camera directly inside MapLibre's existing GPU renderer via `fill-extrusion` GeoJSON layers and polyline math.
   - *Pros:* `< 1 MB` extra RAM, `0` extra bundle/APK dependencies, 100% shared math across Android (`MapLibre 11.11`) and Web (`MapLibre GL JS 6.22`), smooth 60fps on mid-range phones.
   - *Trade-off:* Clean miniature-city architectural aesthetic rather than curved photorealistic vehicle meshes.
2. **Approach 2 — Custom WebGL/OpenGL `.glb` Layer (`CustomLayerInterface` + Three.js / Android NDK)** *(Rejected)*
   - Higher visual curvature on vehicles, but reintroduces ~650 KB+ Three.js on Web, requires C++/NDK OpenGL ES plumbing on Android, raises GPU memory/battery usage, and introduces driver crash risks on Android.
3. **Approach 3 — 3D Chase Camera + Flat 2.5D Icon Sprites** *(Rejected)*
   - Simplest to implement, but vehicles look flat and pasted-on from a steep rear-top chase angle.

---

## 4. Technical Design

### 4.1 Pure Shared Geometry & Camera Engine (Zero UI Dependencies)
Create mirror pure-logic modules with full unit tests on both platforms:
- **Web:** `wayline-vercel/src/domain/navigation-3d.ts`
- **Android:** `wayline-android/app/src/main/kotlin/uk/wayline/app/domain/Navigation3DEngine.kt`

Responsibilities:
1. **Polyline Arc-Length Sampler (`samplePolylineAtDistance` & `samplePolylineByFraction`):**
   - Computes exact geographic position `(lat, lon)` and forward tangent bearing `(0..360°)` at any arc-length metre offset along a leg's WGS84 polyline.
   - Places 3-car train carriages independently (`d`, `d - 16.5m`, `d - 33m`) so the train genuinely bends around Tube curves.
2. **Local Metric-to-WGS84 Extrusion Builder (`buildRotatedBoxPolygon`):**
   - Projects local vehicle/station footprints `(widthMetres, lengthMetres, offsetForward, offsetRight)` around `(lat, lon)` rotated by `bearingDeg`, scaled accurately for `cos(lat)` at London's latitude (`~51.5° N`).
   - Emits GeoJSON `Polygon` features carrying `{ height, base, color }` properties for MapLibre `fill-extrusion` layers.
3. **3D Vehicle & Scene Generators:**
   - **3D Walk Beacon (`buildWalkBeacon3D`):** Floating glowing cyan/royal-blue octagonal puck (`base: 0.4m, height: 2.8m`) + white crown (`base: 2.8m, height: 3.3m`) + subtle ground shadow disc; paired with the existing directional compass cone and luminous sky-blue walking path.
   - **3D London Double-Decker Bus (`buildDoubleDeckerBus3D`):** Footprint scaled cleanly (`~3.4m × 14.0m` visual footprint for legibility at `z≈16.5` chase view):
     - Ground contact shadow (`fill` layer, `opacity: 0.30`).
     - Lower deck body (`base: 0.45m, height: 2.35m`, London red `#DC241F`).
     - Lower recessed dark window band (`base: 1.35m, height: 2.15m`, `#111827`).
     - Upper deck body (`base: 2.35m, height: 4.45m`, `#E1251B`).
     - Upper dark window band (`base: 2.85m, height: 3.85m`, `#111827`).
     - Roof crown (`base: 4.45m, height: 4.70m`, `#F87171`) + white front windshield/headlight bar (`#FFFFFF`) so forward direction is unmistakable from rear-top.
   - **3D Articulated Tube / Rail Train (`buildRailTrain3D`):** 3 articulated carriages (`width ~3.4m`, `length ~14.5m` each, `1.8m` coupler gap), each sampled individually along the track polyline:
     - Body shell (`base: 0.4m, height: 3.1m`, `#E2E8F0` aluminum silver-white).
     - Official TfL line livery stripe along upper body (`base: 2.35m, height: 2.85m`, leg's exact `lineColour` / `colorHex`).
     - Dark panoramic cab nose on leading carriage (`#0F172A`) + bright white front headlight cap (`#FFFFFF`) + red rear tail cap (`#EF4444`).
   - **3D Station Platform Portals (`buildStationPortals3D`):** Along active Tube/Rail legs, render 3D vertical octagonal station pillars (`r ≈ 7m`) at boarding, intermediate (where real coordinates exist), and alighting stations:
     - Passed stations: muted slate (`height: 6m`).
     - **Next / Current Station:** bright line-coloured pillar (`height: 18m`) with white cap ring.
     - Alighting destination station: emerald green pillar (`#16A34A`, `height: 20m`).
4. **Damped Rear-Top Third-Person Chase Camera (`computeChaseCamera`):** *(Builder call: capped at 60° max pitch across both platforms)*
   - **Why `60°` cap:** MapLibre Native Android 11.11 hardcodes `MAXIMUM_TILT = 60°`, and MapLibre GL JS `>60°` is experimental and multiplies horizon tile loads. Keeping both platforms within `54°–60°` gives 100% shared camera constants, identical framing, and minimal tile/battery cost.
   - **Bearing stabilization:** Shortest-angle exponential low-pass damping (`alpha = 0.18` per tick, `4°` deadzone) blending route-tangent bearing (primary during Bus & Tube; `65%` route + `35%` compass during Walk when moving, `100%` compass when stationary at a turn).
   - **Look-ahead camera framing** (keeps user/vehicle in the lower third of the open viewport between `topPaddingPx` and `bottomPaddingPx`):
     - **3D Walk (`WALKING` / `walk_to_stop` / `walking_leg`):** `zoom: 17.4`, `pitch: 58°`, lead `24m` forward.
     - **3D Bus (`ON_BOARD` / `in_transit` on bus):** `zoom: 16.6`, `pitch: 60°`, lead `52m` forward.
     - **3D Tube / Rail (`ON_BOARD` / `in_transit` on rail modes):** `zoom: 15.6`, `pitch: 58°`, lead `125m` forward.
     - **Waiting at Stop (`AT_STOP` / `wait_to_board`):** `zoom: 16.8`, `pitch: 54°`, framed on the boarding stop looking toward the departure direction.

### 4.2 Intermediate Station Coordinates (Backend Enrichment — Builder Call)
- **Why:** Live TfL `/Journey/JourneyResults` returns `leg.path.stopPoints` as `Identifier` objects (`id`, `name`) without `lat`/`lon`, so `intermediateStops` currently lack coordinates in production.
- **Solution:** In `wayline-vercel/src/server/journey-service.ts`, collect unpopulated `intermediateStops` IDs for **rail/Tube legs** (`tube`, `elizabeth-line`, `overground`, `dlr`, `tram`, `train`) on the recommended journey and resolve them via our existing 6-hour-cached TfL `/StopPoint/{ids}` batch helper (capped at 20 IDs per request; graceful fallback to skipping unlocated intermediate pillars if TfL omits coordinates—never fabricating fake station geography).
- Because `Stop.coordinates` (Web) and `StopNode.point` (Android) are already optional fields on the existing API contract, both clients automatically receive real intermediate station coordinates with zero breaking schema changes.

### 4.3 Honest Underground Progress + Tap-to-Sync Stop Confirmation
Add lightweight fields to active trip state (persisted in local session state):
- **Android (`ActiveTripState`):** `legBoardedAtMs: Long?`, `lastGpsAtMs: Long?`, `confirmedStopIndex: Int?`, `confirmedStopAtMs: Long?`, `positionSource: PositionSource` (`GPS` | `ESTIMATED_UNDERGROUND`).
- **Web (`JourneyProgress`):** `legBoardedAt?: number`, `confirmedStopIndex?: number`, `confirmedStopAt?: number`, `positionSource?: 'gps' | 'estimated_underground'`.

Position & progress resolution (`resolveActiveVehiclePose`):
- **Walk & Bus legs (surface):** Always anchored to the user's snapped live GPS along the leg polyline (`positionSource = GPS`). Between 5–10s GPS updates, smoothly interpolate visual render pose over `650ms` with **zero forward extrapolation** past the real GPS fix.
- **Tube & Rail legs (`ON_BOARD` / `in_transit`):**
  - **Fresh GPS available** (`gpsAccuracy <= 45m`, age `<= 20s`, within `180m` of the leg polyline): snap directly to real GPS (`positionSource = GPS`).
  - **Underground / no fresh GPS:** compute honest elapsed fraction anchored either from `legBoardedAt` (`0 → 1`) or—if the user tapped a station to sync—from `(confirmedStopFraction, confirmedStopAt)` across the remaining duration (`confirmedStopFraction + (1 - confirmedStopFraction) * elapsedSinceSync / remainingEstimatedMs`), clamped to `[0.03, 0.96]` so the app **never auto-alights** the user (`positionSource = ESTIMATED_UNDERGROUND`).
- **Tap-to-Sync UI (User Choice #1):**
  - In the active Tube/Rail HUD: show a compact, non-intrusive status chip **`Tunnel est. · Next: <Station>`** with a 1-tap **`At <Station>`** sync button when `positionSource == ESTIMATED_UNDERGROUND` and a next intermediate station exists.
  - Inside the expanded `VerticalTubeSpine` during an active Tube/Rail leg: each upcoming intermediate station row is tappable (`Tap to sync position`) to snap the 3D train, travelled/remaining track split, `ProportionalJourneyBar`, and remaining stops/ETA to that station immediately.
- **Unified Derived State (Builder Call):** A lightweight 1 Hz state ticker in `WaylineViewModel` / `ActiveJourneyMonitor` (active ONLY while `phase == ON_BOARD / in_transit` on rail with `positionSource == ESTIMATED_UNDERGROUND`, paused when backgrounded) updates the derived `legProgressFraction`, `travelledLegPath` / `remainingLegPath`, `liveRemainingStops`, and Android foreground notification, while the 3D map smoothly interpolates the train between ticks at 4 Hz (`250ms`) so UI, route track, and 3D train never disagree.

### 4.4 MapLibre Layer Stack & X-Ray Trigger Matrix (Builder Calls)
**Exact X-Ray Trigger Matrix:**
- **X-Ray Glass Mode is ON when:** `is3D == true` AND `phase == ON_BOARD / in_transit` AND (`mode == TUBE` OR `mode == ELIZABETH` OR `positionSource == ESTIMATED_UNDERGROUND`).
- **Surface Rail (`OVERGROUND`, `DLR`, `TRAM`, `RAIL`) with live GPS:** Normal surface 3D chase mode (`0.85` architectural buildings) with the 3-car 3D train riding above ground; automatically transitions to X-Ray Glass if GPS drops inside a tunnel (`positionSource == ESTIMATED_UNDERGROUND`).
- **`AT_STOP` / `wait_to_board`:** Always stays in normal opaque surface 3D mode (`0.85` buildings) until the user boards (`ON_BOARD` / `in_transit`).

**MapLibre Depth-Buffer & Layer-Order Rule (Verified against `maplibre-gl 6.22` & `maplibre-android 11.11`):**
Every `fill-extrusion` layer writes to the shared 3D depth buffer even at low opacity; placing translucent buildings *below* vehicles/stations causes translucent buildings to hard-clip anything behind them on Web and mis-composite on Android. Therefore, both platforms apply dynamic layer ordering on mode transition:
- **Walk / Bus / Surface Rail / Overview (`isXRay = false`):**
  1. `wayline-3d-buildings` (`fill-extrusion-opacity: 0.85`, sunlit architectural colour)
  2. Route lines (`muted` → `travelled` → `walk` / `active-walk` → `transit-glow` / `casing` / `line`)
  3. `wayline-3d-shadow-layer` (ground contact shadow `fill`)
  4. `wayline-3d-stations-layer` (surface rail stops if any)
  5. `wayline-3d-vehicles-layer` (3D walk beacon, 3D double-decker bus, or surface 3-car train)
  6. Stop dots, compass cone, callout pills
  *(Result: dramatic 3D towers rise cleanly on both sides of the street, while routes and the 3D bus are never clipped or hidden behind skyscrapers.)*
- **X-Ray Tube Mode (`isXRay = true`):**
  1. Subsurface dark-blue tunnel casing + boosted glowing TfL track (`line-width: 22`, `line-opacity: 0.48`)
  2. `wayline-3d-shadow-layer`
  3. `wayline-3d-stations-layer` (3D station pillars — passed/next/alighting)
  4. `wayline-3d-vehicles-layer` (3-car articulated 3D Tube train)
  5. **`wayline-3d-buildings` moved ABOVE vehicles/stations** with `fill-extrusion-opacity: 0.24` and cool glass tint (`#24324a` dark / `#cbd5e1` light)
  6. Floating station & destination callout pills above glass
  *(Result: translucent glass buildings composite cleanly OVER the glowing subsurface Tube corridor, 3D train, and station pillars without hard-erasing them!)*

### 4.5 Performance & Battery Safeguards (Non-Negotiable)
- **Single GPU Engine:** Zero extra WebGL/OpenGL contexts, zero extra dependencies.
- **0% Idle CPU:** Walk/Bus interpolation runs only for `650ms` after each GPS fix, then halts. Underground Tube updates run at 1 Hz (state) / 4 Hz (smooth train glide) ONLY while visible in foreground (`document.visibilityState === 'visible'` on Web; `Lifecycle.State.RESUMED` on Android).
- **Camera Economy:** `easeTo` / `animateCamera` (`~600ms`) triggers only when snapped position moves `> 4m` or damped bearing shifts `> 4°`.
- **2D Fallback & Reduced Motion:** Toggling `2D` immediately hides 3D vehicle/station extrusions (`pitch = 0°`) and falls back to the flat directional beacon; reduced motion disables smooth gliding/camera swoops and snaps cleanly per update.

### 4.6 Left to the Builder
- Micro-tuning of 3D bus/train polygon proportions, window-band insets, and directional light angles during visual verification on Android and Web.
- Exact compact layout of the `"Tunnel est."` + `"At <Station>"` controls inside `JourneyDocks.kt` (Android) and `WaylineApp.tsx` (Web) so bottom-sheet height does not grow.
- Automated unit tests covering polyline arc-length bending, London metric projection, bearing damping, underground schedule/tap-sync pose estimation, and backend intermediate stop coordinate hydration.
