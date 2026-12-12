# P3 location, offline and safety engine additions

These files were added without editing any pre-existing project file.

## Android additions (`app/src/main/java/com/suraksha/app/safety/`)

- `LocationTrackingEngine.kt`: requests GPS/network fixes every 5 seconds while SOS is active and every 30 seconds for a trip. Stop it when the session ends. The 30-second trip interval is within the PRD's 30-60 second range; a battery-aware caller may choose a 60-second cadence by adapting this class.
- `OfflineLocationCache.kt`: caches only the latest location fix locally and provides a Google Maps URL.
- `OfflineAlertQueue.kt`: persists queued SMS messages in app-private SharedPreferences; retries with exponential backoff (5 seconds upward, capped at 6 hours), and exposes queued/sent/delivered/failed statuses. Call `retryDue()` when connectivity returns and from a periodic scheduler. Call `markDelivered(id)` only after an SMS delivery receipt is observed; `sent` means handed to Android's SMS service, not confirmed delivered.
- `OfflineSosDispatcher.kt`: creates one fallback SMS per supplied emergency-contact number using the cached coordinates.

### Android integration requirements

The existing `MainActivity.kt`, `AndroidManifest.xml`, and Gradle files were intentionally not changed. To activate the additions in the app, the host app must request runtime `ACCESS_FINE_LOCATION` (and optionally `ACCESS_COARSE_LOCATION`) and `SEND_SMS` permissions, declare them in the manifest, and call the classes from the SOS/trip lifecycle. SMS is subject to Android/Google Play policy and device/carrier restrictions. Do not send SMS without explicit user consent and permission. For production-grade persistent retries, schedule `OfflineAlertQueue.retryDue()` using WorkManager or a connectivity callback; no new dependency was added because existing Gradle files were left untouched.

## Backend additions

- `src/safety/scoring.js`: explainable 0-100 weighted area-level score with incident density, time bucket, OSM-derived lighting, nearby activity proxy and community reports. Returns feature contributions, plain-language explanation and confidence/advisory fields.
- `src/routes/safety.js`: `POST /api/safety/score` and `GET /api/safety/model-card` router.
- `data/synthetic_incidents.example.json`: explicitly labelled synthetic demo records, never real crime data.

The new router is deliberately not mounted because `src/server.js` was not modified. To expose it, a maintainer can add `import safetyRoutes from './routes/safety.js'` and `app.use('/api/safety', safetyRoutes)` in the server bootstrap. Existing auth routes are not required for the prototype scoring endpoint; protect it with authentication/rate limits before public deployment.

### Safety engine data source handling (PRD Section 8)

Normalize public aggregated incident counts and moderated community reports per road segment/geohash. From OpenStreetMap, derive a lighting indicator from relevant `lit`/street-light features and a footfall proxy from nearby shops, transit stops, hospitals and other POIs. Normalize lighting and footfall to 0..1 before calling `scoreRoadSegment`. The sample JSON is synthetic and must remain labelled as synthetic in any UI/demo. Do not infer personal characteristics or produce person-level scores.

## Existing functionality reused: F8.1

The original `backend/src/routes/trips.js` already implements `POST /api/trips`: it validates a destination and a route polyline and persists both in the `Trip` record. The existing trip evaluator also monitors deviation and long stops. No duplicate implementation was added. Existing `POST /api/trips/:id/location` accepts location points for monitoring.

## API examples

`POST /api/safety/score` body:

```json
{
  "segmentId": "demo-segment-001",
  "incidentCount": 2,
  "communityReports": 1,
  "lighting": 0.8,
  "footfall": 0.7,
  "dataSource": "synthetic"
}
```

`GET /api/safety/model-card` describes features, sources, limitations and bias mitigations.

## Validation

Run backend tests from `backend/` with `npm test`. Existing code was not edited. Android compilation still needs the project's normal Android SDK/Gradle environment; the additive Android classes require the permission/integration steps above before runtime use.
