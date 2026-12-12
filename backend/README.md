# Suraksha backend (P2: Backend and authentication)

This service adds the backend missing from the original Android-only starter project. It is a separate Node.js API and does not replace the Kotlin/Jetpack Compose application.

## Implemented scope

| Requirement | Implementation |
|---|---|
| OTP registration | `POST /api/auth/otp/request`, `POST /api/auth/otp/verify`; hashed OTP, expiry, attempt limit, per-phone request limit |
| Admin authentication | OTP-based `/api/auth/admin/login`; database-backed `ADMIN` / `MODERATOR` role checks |
| Alert creation | `POST /api/alerts`; active alert session, initial location, delivery records |
| F3.2 | SMS to opted-in emergency contacts, push to contacts who have Suraksha accounts/devices, tracking URL |
| F3.3–F3.4 | Public read-only tracking endpoint; random 256-bit URL token, only SHA-256 digest stored, expiry and owner cancellation |
| WebSocket pings | `/ws/tracking?token=...`; viewers can subscribe read-only; owner may publish when a matching bearer JWT is supplied in the WebSocket `Authorization` header |
| Push/SMS | Firebase Admin FCM adapter and Twilio SMS adapter; console SMS is development-only |
| F8.2 | Route deviation distance and dwell-time evaluator; check-in deadline; automatic alert after timeout |
| F8.3 | Stationary detection away from configured safe zones and destination |
| F8.4 | Per-trip deviation, stop and check-in thresholds; safe-zone and destination suppression |
| F10.3 | Anonymous report intake, profanity filtering, coarse hashed-IP rate limiting, moderation queue, approve/reject/merge and action audit |
| F10.4 | Approved-report heatmap grouped into coarse geohash cells; exponential half-life decay; minimum aggregation threshold |
| Analytics | Protected overview, daily report trends, category/status counts and aggregated heatmap |

## Architecture

- Node.js 20+, Express 5, WebSocket (`ws`)
- PostgreSQL 16 with PostGIS image; Prisma ORM
- JWT access tokens; bcrypt-hashed OTPs; SHA-256 tracking-token digests
- Firebase Admin SDK (optional) for push
- Twilio SMS adapter (optional); SMS provider interface can be extended for MSG91

The database stores report location/category/time but no reporter user ID. The report API stores only a one-way hash of a coarse network prefix for rate limiting, not the raw IP. Admin support views intentionally omit location pings and trip route history. A daily retention task deletes old GPS pings and completed trip route records, and clears old alert coordinates using `LOCATION_RETENTION_DAYS` (default 30). A daily retention task deletes old GPS pings and completed trip route records, and clears old alert coordinates using `LOCATION_RETENTION_DAYS` (default 30).

## Run locally

1. Install Node.js 20 or later and Docker Desktop/Engine.
2. Start PostgreSQL:

   ```bash
   cd backend
   docker compose up -d
   ```

3. Configure environment:

   ```bash
   cp .env.example .env
   ```

   Keep `OTP_DEV_MODE=true` only for local development. The local SMS adapter prints messages to the backend console; the development OTP is also returned by the request endpoint. Do not use either development behavior in production.

4. Install and prepare Prisma:

   ```bash
   npm install
   npm run prisma:generate
   npx prisma db push
   ```

5. Start the API:

   ```bash
   npm run dev
   ```

6. Verify `GET http://localhost:8080/health`.

For production, use a managed PostgreSQL/PostGIS database, HTTPS, a strong random `JWT_SECRET`, `OTP_DEV_MODE=false`, a configured SMS provider, Firebase service account, strict `CORS_ORIGIN`, and a proper Prisma migration (`npm run prisma:migrate` during development and `npm run prisma:deploy` at deployment). Set `TRACKING_BASE_URL` and `PUBLIC_API_URL` to the public HTTPS host.

## First admin account

1. Register a phone through OTP (`/api/auth/otp/request` then `/api/auth/otp/verify`).
2. Promote that existing account from a trusted deployment shell:

   ```bash
   npm run admin:promote -- +919876543210
   ```

3. Admin signs in using the same OTP flow through `POST /api/auth/admin/login`.

Never expose the promotion script or database credentials to app clients. Use a one-time bootstrap process and rotate/remove bootstrap access after setup.

## API quick reference

All authenticated endpoints require `Authorization: Bearer <accessToken>` unless noted.

### Authentication

- `POST /api/auth/otp/request` — `{ "phone": "+919876543210" }`
- `POST /api/auth/otp/verify` — `{ "phone": "+919876543210", "challengeId": "...", "code": "123456" }`
- `GET /api/auth/me`
- `POST /api/auth/admin/login` — same verification body; only ADMIN/MODERATOR roles receive a token
- `POST /api/auth/devices` — `{ "token": "FCM_DEVICE_TOKEN", "platform": "android" }`

### Emergency contacts

- `GET /api/contacts`
- `POST /api/contacts` — `{ "name": "Guardian", "phone": "+919876543210", "priority": 1 }`; contact must opt in using the SMS link before receiving alerts
- `DELETE /api/contacts/:id`
- `GET /api/contacts/consent/:token` — public opt-in link

### Alerts and tracking

- `POST /api/alerts` — optional `{ "lat": 12.97, "lon": 77.59, "battery": 80, "triggerType": "manual" }`
- `POST /api/alerts/:id/location` — `{ "lat": 12.97, "lon": 77.59, "accuracy": 8, "battery": 80 }`
- `POST /api/alerts/:id/cancel`
- `GET /api/alerts/:id/deliveries`
- `GET /track/:token` — public, read-only; returns current/last point, battery, status and expiry
- `WS /ws/tracking?token=<trackingToken>` — public read-only subscription; owner may publish JSON `{ "lat": 12.97, "lon": 77.59, "battery": 80 }` with a matching bearer JWT in the WebSocket `Authorization` header

### Trips

- `POST /api/trips` — `{ "destination": {"lat": 12.98, "lon": 77.60}, "route": [{"lat": 12.97, "lon": 77.59}, {"lat": 12.98, "lon": 77.60}], "thresholds": {"deviationMeters": 300, "deviationSeconds": 60, "stopSeconds": 300, "checkInTimeoutSeconds": 60}, "safeZones": [{"lat": 12.975, "lon": 77.595, "radiusM": 150}] }`
- `POST /api/trips/:id/location` — `{ "lat": 12.97, "lon": 77.59 }`; response may request a check-in
- `POST /api/trips/:id/check-in` — `{ "safe": true }` or `{ "safe": false }`
- `POST /api/trips/:id/complete`

The backend monitor checks overdue check-ins every five seconds even if the phone stops sending GPS. A timed-out check-in creates an alert and dispatches configured contact notifications.

### Community reports and moderation

- `POST /api/reports` — anonymous `{ "category": "HARASSMENT", "lat": 12.97, "lon": 77.59, "occurredAt": "2026-12-11T18:00:00Z", "description": "Optional details" }`
- `GET /api/reports/heatmap?sinceDays=180` — public aggregated heatmap
- `GET /api/reports/admin/queue?status=PENDING` — ADMIN/MODERATOR
- `POST /api/reports/admin/:id/moderate` — `{ "action": "APPROVE", "note": "Reviewed" }`; also supports `REJECT` and `MERGE` with `duplicateOf`

### Admin analytics

- `GET /api/admin/analytics/overview`
- `GET /api/admin/analytics/reports?days=30`
- `GET /api/admin/analytics/heatmap?days=180`
- `GET /api/admin/users/:id/support` — support summary without location history
- `PATCH /api/admin/users/:id/role` — ADMIN only; `{ "role": "MODERATOR" }`

## Important operational notes

- Twilio is implemented as the concrete SMS gateway. To use MSG91, add its provider adapter in `src/services/sms.js` and keep credentials in environment variables.
- FCM push is sent to contacts who have registered an account and saved an FCM device token. SMS is the fallback for opted-in phone contacts.
- `SENT` means the gateway accepted the SMS request. Delivery receipts/webhooks are not configured yet, so `DELIVERED` should not be interpreted as confirmed by the carrier.
- The current report heatmap is an area-level advisory score, not a predictive guarantee. It suppresses buckets with fewer than the configured minimum number of approved reports.
- The API cannot send SMS from a phone when that phone has no internet; true offline device-SMS fallback remains the Android app's responsibility and requires explicit Android SMS permissions.
- The PRD's F3.3 browser map UI is not part of this backend package; this service supplies the secure live-tracking JSON and WebSocket stream for that page to consume.
- This is a project implementation baseline. Before real-world deployment, complete security review, provider webhook signature validation, data-retention jobs, backup/restore drills, monitoring, and field tests.

## Tests

```bash
npm test
```

Unit tests cover geohash generation, route-distance calculations and decay weights. API/database integration tests should be run after PostgreSQL and dependencies are installed.
