# P4 Implementation: Reporting, Hotspots, Safe Routing & Admin Web

## What Was Built

### Task 0: Prerequisite Fixes (P2/P3 alignment)
- Added `MERGED` to `ReportStatus` in `prisma/schema.prisma` via migration `20261212000000_add_report_status_merged`.
- Updated `POST /api/reports/admin/:id/moderate` (`MERGE` now sets status `MERGED`) and `GET /api/reports/admin/queue` (supports `?status=MERGED` and `ALL`).
- Updated `GET /api/admin/analytics/overview` to include `reports.merged`.
- Fixed `timeBucket()` in `src/safety/scoring.js` to compute IST (`Asia/Kolkata`, UTC+05:30) regardless of server timezone and accept a `Date` or bucket string (`day` | `evening` | `night`).
- Mounted P3's safety router at `/api/safety` in `src/server.js`.

### Task 1: Anonymous Reporting & Public Hotspot Layer (F10.1, F10.2, F10.5)
- Verified `POST /api/reports` stores no `userId`, `deviceId`, or raw IP (coarse IP prefix is SHA-256 hashed for rate limiting only) and requires no `Authorization` header.
- Added `src/services/hotspots.js` (`heatmapToGeoJson(points)`) and `GET /api/hotspots` (`src/routes/hotspots.js`).
  - Public GeoJSON `FeatureCollection` built solely from `getHeatmap()`.
  - Each `Feature` is a `Point` with `[lon, lat]` coordinates and `properties: { geohash, count, riskWeight, topCategory, intensity }`.
  - Normalises `intensity` (`0..1`) across the response; never exposes `description`, `id`, or timestamps.
  - Supports `?sinceDays` (1..365) and `?category`. Includes top-level `disclaimer`.

### Task 2: Safe Route Alternatives (F6.1–F6.3)
- `src/routing/`:
  - `providers/stub.js` (default, `ROUTING_PROVIDER=stub`): deterministic synthetic alternatives (`stub-direct`, `stub-main-road`, `stub-quiet`) split into ~100–300 m segments with grid-based `seg-<geohash7>` IDs.
  - `providers/osrm.js` (`ROUTING_PROVIDER=osrm`, `OSRM_URL`): calls `/route/v1/driving/{lon,lat;lon,lat}?alternatives=3&geometries=geojson&overview=full&steps=true`, converts `[lon, lat]` to `{ lat, lon }`, and falls back to `stub` with a `warning` flag if unreachable.
  - `segmentScores.js`: combines `data/synthetic_segments.json` (with default fallback) and decay-weighted `APPROVED` reports (using `decayedWeight` from `src/utils/decay.js`) fetched in **one** Prisma query per request.
  - `routeScoring.js`: length-weighted segment average minus capped worst-segment penalty (`min(20, 0.25 * (avg - min))`), segment colours (`red` < 40, `amber` 40–69, `green` >= 70), and aggregated `topFactors`.
  - `selection.js`: de-duplicates identical routes and selects `FASTEST`, `SAFEST`, and `BALANCED` (`0.5 * normSafety + 0.5 * normSpeed`). Returns fewer than 3 with an explanatory `note` instead of fabricating duplicates.
  - `explain.js`: generates plain-language comparisons from real feature contributions and duration differences.
- `POST /api/routes/suggest` (`authenticate`, zod-validated, rejects > 50 km chord distance):
  - Request: `{ origin: { lat, lon }, destination: { lat, lon }, departAt? }`
  - Response: `{ routes: [{ label, durationSec, distanceM, score, polyline, geojson, segments, explanation, topFactors }], timeBucket, provider, syntheticData, advisoryOnly: true, confidence, disclaimer: "Advisory only. Always keep 112 available.", emergencyNumber: "112", note?, warning? }`

### Task 3: Admin Web Dashboard (`public/admin/`)
- Served same-origin at `/admin/` via `express.static` with Helmet CSP (`scriptSrc: ['self']`, `imgSrc: ['self', 'data:', 'https://*.tile.openstreetmap.org']`) and vendored Leaflet 1.9.4 in `public/vendor/leaflet/`.
- OTP login (`POST /api/auth/otp/request` -> `POST /api/auth/admin/login`), token stored in memory + `sessionStorage`, handles 401/403 with `"admin or moderator role required"`, logout.
- Moderation queue (`PENDING`, `APPROVED`, `REJECTED`, `MERGED`, `ALL`) with category badge, timestamps, spam/duplicate hints, `textContent`-only descriptions, mini Leaflet map pin, Approve/Reject/Merge (same-geohash approved targets), optimistic UI with rollback.
- Analytics screen: overview cards (`/api/admin/analytics/overview`), category bar chart & 30-day trend SVG (`/api/admin/analytics/reports`), hotspot map (`/api/admin/analytics/heatmap`), and moderation turnaround (`/api/admin/analytics/moderation` returning median hours `createdAt -> moderatedAt`).
- Visible synthetic/demo data banner; never exposes location pings, trip routes, or location history.

## How to Run

```bash
cd backend
cp .env.example .env
docker compose up -d
npx prisma migrate deploy
node scripts/seed-demo.js
npm run dev
```

Open `http://localhost:8080/admin/` and sign in with `+919999999999` (dev OTP shown in UI when `OTP_DEV_MODE=true`).

Run unit tests (no DB or network required):
```bash
cd backend
npm test
```

Run end-to-end smoke test (with server running):
```bash
cd backend
bash scripts/smoke-test.sh
```

## What Is Synthetic vs Real
- **Synthetic**: `data/synthetic_segments.json` (baseline `incidentCount`, `lighting`, `footfall`), `providers/stub.js` route geometry, and `scripts/seed-demo.js` seeded reports (all labelled `[SYNTHETIC DEMO]`).
- **Real (DB-backed)**: Anonymous report submission (`POST /api/reports`), moderation state transitions, decay-weighted `APPROVED` report aggregation in `/api/hotspots` and `/api/routes/suggest`, and admin analytics.

## Switching to OSRM
Set in `backend/.env`:
```env
ROUTING_PROVIDER=osrm
OSRM_URL=http://your-osrm-host:5000
```
If OSRM is unreachable or returns an error, the service automatically falls back to `stub` and sets `warning` and `syntheticData: true` in the response.

## Known Limitations
- `synthetic_segments.json` only covers a small demo area; unknown segments use neutral default lighting/footfall/incident values until OSM/public datasets are ingested.
- `GET /api/hotspots` suppresses cells with fewer than `REPORT_MIN_AGGREGATION_COUNT` (default `2`) approved reports to protect privacy.
- OpenStreetMap tiles in `/admin/` require browser internet access to `*.tile.openstreetmap.org`; Leaflet itself is vendored locally.
