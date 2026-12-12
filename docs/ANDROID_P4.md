# Android P4 Implementation: Anonymous Reporting, Safe Routes & Hotspots

## What Was Added
All new P4 Android code lives in `app/src/main/java/com/suraksha/app/p4/`:
- `ApiClient.kt`: `HttpURLConnection` + `org.json` client (10s connect/read timeouts, `Dispatchers.IO`, `ApiResult` sealed class), HTTP error mapper, and pure JSON builders/parsers.
- `SessionStore.kt`: App-private `SharedPreferences` storage for the OTP access token and phone number (with a note that production should use `EncryptedSharedPreferences`).
- `Validation.kt`: E.164 phone validation and coordinate bounds validation.
- `LoginScreen.kt`: OTP request (`POST /api/auth/otp/request`), optional dev OTP hint display, OTP verify (`POST /api/auth/otp/verify`), and logout.
- `ReportScreen.kt`: Anonymous incident reporting (`POST /api/reports`, **no `Authorization` header**), 5 category chips, read-only pre-fill from P3's `OfflineLocationCache`, 500-char description counter, double-submit prevention, and clear anonymity notice.
- `RouteScreen.kt`: Safe route suggestions (`POST /api/routes/suggest` with Bearer token), Compose `Canvas` colour-coded route segments (`red` < 40, `amber` 40–69, `green` >= 70), advisory disclaimer, `"Synthetic data"` badge when `syntheticData` is true, and a prominent **"Call 112"** (`Intent.ACTION_DIAL`) button.
- `HotspotScreen.kt`: Public hotspot scatter plot (`GET /api/hotspots`) on Compose `Canvas` + cell list + disclaimer + empty state.
- `app/src/test/java/com/suraksha/app/p4/P4UnitTest.kt` + `app/src/test/resources/*.json`: Unit tests for validation, JSON parsing, HTTP error mapping, and report anonymity.

Minimal edits to existing files:
- `app/src/main/res/xml/network_security_config.xml`: Cleartext allowed **only** for `10.0.2.2` and `localhost`; HTTPS everywhere else.
- `app/src/main/AndroidManifest.xml`: Added `INTERNET` permission and `android:networkSecurityConfig`.
- `app/build.gradle.kts`: Enabled `buildConfig = true` and added `BuildConfig.API_BASE_URL` (default `"http://10.0.2.2:8080"`).
- `app/src/main/java/com/suraksha/app/MainActivity.kt`: Added a 5-tab `NavigationBar` (`SOS`, `Report`, `Routes`, `Hotspots`, `Login`); `SafetyHomeScreen()` is unchanged.

## Running Against the Local Backend

### 1. Android Emulator (default)
`BuildConfig.API_BASE_URL` defaults to `"http://10.0.2.2:8080"`, which maps to `localhost:8080` on the host machine.
1. Start the backend (`cd backend && npm run dev`).
2. Run the app in Android Studio on an emulator.

### 2. Physical Android Phone on the Same Wi-Fi
1. Find your computer's LAN IP (e.g. `192.168.1.42` via `ipconfig` / `ifconfig`).
2. Update `buildConfigField("String", "API_BASE_URL", "\"http://192.168.1.42:8080\"")` in `app/build.gradle.kts` **and** add `<domain includeSubdomains="false">192.168.1.42</domain>` to `app/src/main/res/xml/network_security_config.xml` (or use HTTPS in production).
3. Ensure Windows/macOS firewall allows inbound TCP port `8080` on your private Wi-Fi network.

### Logging In with the Dev OTP
When the backend runs with `OTP_DEV_MODE=true`:
1. Open the **Login** tab, enter an E.164 phone number (e.g. `+919876543210`), and tap **Send OTP**.
2. The UI displays the dev OTP hint returned by `/api/auth/otp/request` (default `123456`).
3. Enter the 6-digit code and tap **Verify**.

## Screens & Endpoints Used
- **Login**: `POST /api/auth/otp/request`, `POST /api/auth/otp/verify`
- **Report**: `POST /api/reports` (no `Authorization` header)
- **Routes**: `POST /api/routes/suggest` (`Authorization: Bearer <token>`)
- **Hotspots**: `GET /api/hotspots` (no `Authorization` header)

## Known Limitations
- **Schematic visuals (no map tiles):** Route polylines and hotspot scatter plots are drawn on Compose `Canvas` scaled to the bounding box, without OpenStreetMap tiles.
- **Plain `SharedPreferences` for token:** `SessionStore` uses `Context.MODE_PRIVATE` `SharedPreferences`; production should migrate to `EncryptedSharedPreferences`.
- **Unit test `org.json` note:** Android's `org.json` is stubbed in local JVM unit tests unless `testImplementation("org.json:json:20240303")` is added to `app/build.gradle.kts` (left out to avoid adding unapproved dependencies).

## Manual Test Checklist
1. **SOS intact:** Launch app on SOS tab -> tap SOS -> "SOS ACTIVE" & "Cancel Emergency" work identically to before.
2. **Anonymous report:** Open **Report** tab while logged out -> select category, enter coordinates + description -> tap **Submit Anonymous Report** -> verify 201 success message and form clears; verify backend `Report` row has no user/device link.
3. **Hotspots:** Open **Hotspots** tab -> verify empty state if `< 2` approved reports in a cell, or scatter plot + cell list + disclaimer when `>= 2` approved reports exist.
4. **Routes (unauthenticated):** Open **Routes** tab while logged out -> verify `"Log in first"` card and button to **Login** tab.
5. **Routes (authenticated):** Log in via **Login** tab -> return to **Routes** -> tap **Find routes** -> verify up to 3 route cards with colours, scores, explanations, disclaimer, `"Synthetic data"` badge, and **Call 112** opening the dialer.
