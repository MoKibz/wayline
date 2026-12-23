# Wayline — Production Readiness Report & Known Limitations

## 1. Executive Summary

Wayline has been transformed from its initial vanilla-script hackathon prototype into a layered, strictly typed **Next.js 16 + TypeScript + React 19 + React Three Fiber + MapLibre GL JS** production web application and installable **Progressive Web App (PWA)** targeting Greater London travellers.

All accidental production demo/simulation routes (`demoRoutes`, `demoBusRoutes`, fake sine-wave canvas rendering, and broken `mode=public-bus` / `mode=train` upstream parameters) have been eliminated and replaced with real, validated **Transport for London (TfL) Unified API** integrations and geographically referenced 3D and 2D route geometry.

---

## 2. Deliverable Verification Matrix

| Deliverable | Status | Implementation Summary |
| :--- | :--- | :--- |
| 1. Working application | Ready | Full mobile-first Next.js 16 production build verified locally and via live Chromium QA. |
| 2. Maintainable codebase | Ready | Strict TypeScript (`tsc --noEmit` 0 errors), separated into Domain, Server, API, Store, Visualisation, and Presentation layers. |
| 3. Functioning TfL integration | Ready | Verified against live `api.tfl.gov.uk` (`/StopPoint/Search`, `/Journey/JourneyResults`, `/Journey/Meta/Modes`, `/StopPoint/{id}`, `/Arrivals`, `/Disruption`, `/DirectionTo`, `/Line/{id}/Route/Sequence`, `/Line/Mode/.../Status`) + `postcodes.io`. |
| 4. Journey recommendation engine | Ready | Multi-factor route scorer (`src/domain/scoring.ts`) supporting `Fastest`, `Bus only`, `Rail only`, `Fewest changes`, `Least walking`, and `Step-free` without double-counting TfL delays, returning one recommended route + concise explanation badges + secondary alternatives modal. |
| 5. Stop & station disruption detection | Ready | 5-state `StopStatus` (`No reported disruption`, `Reported closure`, `Restricted service`, `Reported diversion`, `Status unavailable`), verified adjacent open bus stop lookup along `/Line/{id}/Route/Sequence/{direction}`, and granular station disruption scope classification. |
| 6. Active journey navigation | Ready | Prominent `NEXT STEP` navigation view, manual stage confirmations, live direction-filtered `/Arrivals` countdowns, underground manual stop override, and optional British English voice guidance. |
| 7. Dynamic rerouting | Ready | Foreground-aware 45s monitoring with 90s cooldowns, exponential backoff, mid-vehicle next-practical-alighting-stop origin resolution, and dedicated plain-language Disruption Recovery screen. |
| 8 & 9. 3D visualisation & transport motion graphics | Ready | Geographically projected React Three Fiber 3D London cityscape with low-poly double-decker buses, Tube/Elizabeth line trains, shelters, station portals, skippable route preview, disruption ghost-route animation, and `prefers-reduced-motion` support. |
| 10. Functional 2D fallback | Ready | Interactive MapLibre GL JS vector map (`LondonMap2D.tsx`) with dedicated public worker (`/maplibre-gl-worker.js`), CARTO/OpenFreeMap tile fallback, 1-tap 3D ↔ 2D switch, and automatic WebGL fallback. |
| 11 & 12. Responsive mobile UI & PWA | Ready | 4-tab bottom navigation (`Explore`, `Disruptions`, `Saved`, `Settings`), persistent floating Active Trip bar, `manifest.webmanifest`, vector icons, and `sw.js` offline shell caching with explicit offline outdated-data banners. |
| 13. Automated tests | Ready | Vitest unit, API, React UI, live TfL integration test suite, Playwright E2E spec, and GitHub Actions CI workflow (`.github/workflows/ci.yml`). |

---

## 3. Security, Accessibility & Performance Checks

- **API Key Protection**: `TFL_API_KEY` (and legacy `TFL_APP_KEY`) is injected exclusively in server-side route handlers (`src/server/tfl-client.ts`), never serialized to client payloads or logged.
- **Input Validation & Rate Limiting**: All 8 `/api/*` endpoints enforce Zod schema validation, content-type verification prior to JSON parsing, and per-IP sliding-window rate limiting (`src/server/rate-limit.ts`).
- **Security Headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and `Permissions-Policy: geolocation=(self)` configured in `vercel.json`.
- **Accessibility (WCAG 2.2 AA)**: Native `<dialog closedby="any">` modals with pointer-bounds light-dismiss fallback, accessible ARIA comboboxes, semantic landmarks & skip link, 3px `:focus-visible` outlines, coarse-pointer touch target sizing, non-colour-only 5-state status badges, screen-reader route descriptions, and reduced-motion compliance.
- **Privacy (UK GDPR Alignment)**: Zero account requirement, on-demand GPS permission requests only, zero persistent GPS breadcrumb trails, and 1-tap local history and saved-places deletion in Settings.

---

## 4. Known Limitations

1. **Upstream TfL Feed Latency & Unreported On-Street Closures**: Wayline can only detect bus stop closures, diversions, and lift failures once published to the TfL Unified API. Because sudden police incidents or unlogged roadworks may occur before TfL updates the feed, Wayline labels clear stops as `"No reported disruption"` (never `"Guaranteed open"`) and marks unreachable feeds as `"Status unavailable"`.
2. **Browser Background Execution & Underground GPS**: Mobile web browsers suspend JavaScript timers and `geolocation.watchPosition` when the browser is backgrounded or the phone screen locks, and GPS signals do not penetrate deep-level London Underground tunnels. Wayline pauses polling cleanly when hidden, immediately re-evaluates upon returning to the foreground, and provides explicit manual stage confirmation buttons (`Arrived at stop`, `Boarded`, `Got off`, `Update my stop manually`).
3. **Real-Time Vehicle Physical Coordinates**: TfL's `/Arrivals` API provides countdown predictions (`timeToStation`) and `currentLocation` text summaries rather than continuous sub-second GPS coordinates for every bus and train. Accordingly, 3D vehicle models animate along geographically accurate route splines to represent **journey stage progress** rather than claiming live physical vehicle GPS tracking.
4. **Geographical Coverage**: Optimised and bounded for **Greater London** and direct TfL rail extensions (such as Elizabeth line services to Reading/Shenfield and London Overground to Watford Junction). National journeys outside the Greater London / TfL network boundary are intentionally excluded from search suggestions.
5. **Serverless In-Memory Cache Scope**: The tiered TTL cache and sliding-window rate limiter (`src/server/cache.ts`, `src/server/rate-limit.ts`) run per Vercel serverless instance. At high multi-region concurrency, backing them with a shared Upstash Redis / Vercel KV store is a drop-in upgrade via the `TieredCache` interface.
