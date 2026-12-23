# Wayline

**Less thinking. More moving.**

Wayline is a disruption-aware public transport navigation application for Greater London, powered by the **Transport for London (TfL) Unified API**.

Instead of overwhelming travellers with a wall of route choices, Wayline recommends **one clear journey**, explains *why* it was chosen, verifies **bus stop and station closures** at the stop/direction level, visualises the route in an **interactive 3D London miniature** (with a full **2D MapLibre GL street map** toggle and automatic fallback), and continuously monitors active journeys to provide plain-language **disruption recovery**.

---

## Features

- **Decision-First Journey Planning**: Supports London stations, interchange hubs, bus stops, UK postcodes (`postcodes.io` + TfL), street addresses, and landmarks/POIs with area and mode disambiguation.
- **Transport Preferences & Strict Mode Enforcement**: `Fastest route`, `Bus only` (mapped to verified TfL `mode=bus`), `Rail only`, `Fewest changes`, `Least walking`, `Step-free` (`accessibilityPreference`), and granular per-mode filters (`Underground`, `Bus`, `Elizabeth line`, `Overground`, `DLR`, `Tram`, `National Rail`).
- **5-State Bus Stop Closure Detection**: Evaluates boarding, interchange, and alighting stops using unique NaPTAN/ATCO identifiers, line IDs, and `inbound`/`outbound` travel direction (`No reported disruption`, `Reported closure`, `Restricted service`, `Reported diversion`, `Status unavailable`). When a boarding bus stop is reported closed, verifies an open adjacent stop on `/Line/{id}/Route/Sequence/{direction}`.
- **Granular Station Disruption Scope Engine**: Differentiates full station closures, line suspensions, trains non-stopping (pass-through remains valid), entry-only/exit-only restrictions, and lift/step-free failures (only invalidating routes when step-free routing is requested).
- **Active Journey Navigation & Mid-Transit Rerouting**: Dedicated `NEXT STEP` navigation screen with walking distances, manual stage confirmations (`Arrived at stop`, `Boarded bus/train`, `Got off`, `I've arrived`), live `/StopPoint/{id}/Arrivals` predictions, cooldown-protected automatic rerouting (accounting for the next practical alighting stop when already aboard a bus or train), and spoken voice guidance.
- **Interactive 3D London Scene + 2D MapLibre Fallback**: Geographically projected React Three Fiber 3D cityscape with low-poly London double-decker buses, Tube/Elizabeth line trains, bus shelters, station portals, skippable/replayable route preview, disruption ghost-route crossfade, reduced-motion compliance, and 1-tap 2D MapLibre vector map switch.
- **Live Disruption Explorer, Saved Places, History & Installable PWA**: Mode-filtered London disruption board highlighting disruptions affecting your route, local `Home`/`University`/`Work`/custom places, IndexedDB journey history with UK privacy clear controls, native `color-scheme` dark/light/system theming, and offline active-journey retention.

---

## Environment Variables

Copy `.env.example` to `.env.local` inside `wayline-vercel/`:

| Variable | Scope | Required | Description |
| :--- | :--- | :--- | :--- |
| `TFL_API_KEY` | Server-only | Recommended | TfL Unified API subscription key from [api-portal.tfl.gov.uk](https://api-portal.tfl.gov.uk/) (500 req/min product). Legacy `TFL_APP_KEY` is also automatically accepted. Falls back to TfL's lower-limit anonymous tier if unset. |
| `TFL_API_BASE_URL` | Server-only | Optional | Defaults to `https://api.tfl.gov.uk`. |
| `WAYLINE_RATE_LIMIT_PER_MIN` | Server-only | Optional | Per-IP sliding-window API rate limit per 60 seconds (default: `120`). |
| `NEXT_PUBLIC_MAP_STYLE_DARK` | Public client | Optional | MapLibre GL dark vector style URL (defaults to OpenFreeMap `dark`, CARTO fallback). |
| `NEXT_PUBLIC_MAP_STYLE_LIGHT` | Public client | Optional | MapLibre GL light vector style URL (defaults to OpenFreeMap `positron`, CARTO fallback). |

> **Security**: `TFL_API_KEY` is read exclusively inside Next.js server route handlers and is never exposed to browser bundles or logs.

---

## Local Setup & Development

Requires **Node.js 20+**.

```bash
cd wayline-vercel
cp .env.example .env.local
# Add TFL_API_KEY=... to .env.local (optional for low-rate local testing)

npm install
npm run dev
```

Open `http://localhost:3000`.

### Testing & Verification Commands

```bash
# Strict TypeScript check
npm run typecheck

# Deterministic unit, domain, API & React UI test suite (Vitest)
npm test

# Live integration tests against https://api.tfl.gov.uk
# PowerShell:
$env:WAYLINE_LIVE_TFL="1"; npm run test:live
# Bash:
WAYLINE_LIVE_TFL=1 npm run test:live

# Production build check
npm run build

# Mobile Chrome end-to-end test (Playwright)
npm run test:e2e
```

---

## Deploying to Vercel

1. Push the repository to GitHub (`https://github.com/MoKibz/wayline.git`).
2. In Vercel Project Settings:
   - **Root Directory**: `wayline-vercel` (matches the existing `wayline-wayline-vercel.vercel.app` configuration).
   - **Framework Preset**: Next.js (also enforced automatically by `wayline-vercel/vercel.json`).
   - **Environment Variables**: Add `TFL_API_KEY` (or keep existing `TFL_APP_KEY`) for **Production** and **Preview**.
3. Deploy and verify `/api/status` returns `"ok": true` along with the live `lines` status array.

---

## Architecture & Known Limitations

See [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md) for full layer diagrams, internal API contracts, and caching tiers, and [docs/PRODUCTION_READINESS_REPORT.md](./docs/PRODUCTION_READINESS_REPORT.md) for test audit results and known upstream/platform limitations.
