# Wayline — System Architecture Documentation

## 1. Layered Architecture

Wayline separates concerns into seven independent layers so UI rendering and 3D graphics never contain transport business logic:

1. **Presentation Layer (`src/components/planner`, `src/components/journey`, `src/components/navigation`, `src/components/tabs`)**
   - Mobile-first Next.js App Router React 19 UI, WCAG 2.2 AA accessible comboboxes, native `<dialog closedby="any">` modals, ARIA live announcements, and native `color-scheme` (`light-dark()`) theming.
2. **3D & 2D Visualisation Layer (`src/components/visualisation`)**
   - `LondonScene3D.tsx`: Lazy-loaded React Three Fiber + Three.js miniature London cityscape projecting real WGS84 route coordinates into local metre space (`projectGeoToScene`), instanced architectural blocks, low-poly double-decker buses, Tube/rail trains, shelters, station portals, skippable route preview, and off-screen rendering suspension.
   - `LondonMap2D.tsx`: Interactive MapLibre GL JS 2D street map using OpenFreeMap vector styles (with CARTO fallback) and GeoJSON route/disruption overlays.
   - `RouteVisualiser.tsx`: WebGL capability & context-loss detector with seamless 3D ↔ 2D switching.
3. **Client State & Persistence Layer (`src/store/wayline-store.ts`, `src/lib/persistence.ts`)**
   - Zustand application state + TanStack Query adaptive foreground polling.
   - `localStorage` for lightweight settings and saved places (`Home`, `University`, `Work`, custom); `IndexedDB` (`idb-keyval`) for bounded local journey history and offline active-journey instruction persistence without retaining continuous GPS trails.
4. **Internal Application API (`src/app/api/*`)**
   - Decouples frontend components from raw TfL schemas:
     - `GET /api/places/search?q=...`
     - `POST /api/journeys/plan`
     - `POST /api/journeys/replan`
     - `GET /api/stops/[id]`
     - `GET /api/stops/[id]/arrivals`
     - `GET /api/stops/[id]/disruptions`
     - `GET /api/disruptions`
     - `GET /api/status`
5. **Backend Service Layer (`src/server/validation.ts`, `src/server/cache.ts`, `src/server/rate-limit.ts`, `src/server/api-response.ts`)**
   - Runtime Zod validation on all inputs, sliding-window per-IP rate limiting, bounded LRU/TTL caching (15s arrivals, 25s journeys/disruptions, 45s line status, 180s search, 900s stop metadata & route sequences), and concurrent in-flight request coalescing.
6. **Journey Domain Layer (`src/domain/*`)**
   - Pure deterministic TypeScript modules for WGS84 geometry (`geo.ts`), 5-state stop status & station disruption scope classification (`disruptions.ts`), multi-factor preference scoring without double-counting upstream TfL delays (`scoring.ts`), and stage-by-stage progress & cooldown-guarded mid-transit rerouting (`rerouting.ts`).
7. **Transport Integration Layer (`src/server/tfl-client.ts`, `src/server/journey-service.ts`)**
   - Server-side TfL Unified API client (`TFL_API_KEY` / `TFL_APP_KEY`), content-type & status validation prior to JSON parsing, transient 5xx retry with timeout protection, `HUB*` coordinate resolution, UK Postcodes open data lookup (`postcodes.io`), and Greater London street-address fallback.

---

## 2. Polling & Cost-Efficiency Strategy

| Data Stream | Client Poll Interval | Server Cache TTL | Behaviour When Tab Hidden / Offline |
| :--- | :--- | :--- | :--- |
| Stop Arrivals (`/api/stops/[id]/arrivals`) | 20s (active boarding leg only) | 15s + coalescing | Paused immediately |
| Active Journey Check (`/api/journeys/replan`) | 45s (exponential backoff on error) | 25s + coalescing | Paused; re-checks on `visibilitychange` |
| Network Status (`/api/disruptions`, `/api/status`) | 90s | 45s + coalescing | Paused immediately |
| Stop Metadata & Bus Route Sequences | On-demand | 900s (15 min) | Served from server cache |
