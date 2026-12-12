#!/usr/bin/env bash
set -euo pipefail

BASE_URL="${BASE_URL:-http://localhost:8080}"
ADMIN_PHONE="${DEMO_ADMIN_PHONE:-+919999999999}"
PASS_COUNT=0
FAIL_COUNT=0

pass() {
  echo "PASS: $1"
  PASS_COUNT=$((PASS_COUNT + 1))
}

fail() {
  echo "FAIL: $1"
  FAIL_COUNT=$((FAIL_COUNT + 1))
  exit 1
}

json_get() {
  node -e "const d = JSON.parse(require('fs').readFileSync(0, 'utf8')); const fn = $1; const v = fn(d); if (v === undefined || v === null) process.exit(2); console.log(typeof v === 'object' ? JSON.stringify(v) : v);"
}

echo "Running P4 smoke test against $BASE_URL"

# 1. Admin login via OTP
OTP_REQ=$(curl -sf -X POST "$BASE_URL/api/auth/otp/request" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"$ADMIN_PHONE\"}") || fail "POST /api/auth/otp/request failed"

CHALLENGE_ID=$(echo "$OTP_REQ" | json_get 'd => d.challengeId') || fail "Missing challengeId"
OTP_CODE=$(echo "$OTP_REQ" | json_get 'd => d.developmentOtp || process.env.OTP_CODE' 2>/dev/null || echo "${OTP_CODE:-123456}")

LOGIN_RES=$(curl -sf -X POST "$BASE_URL/api/auth/admin/login" \
  -H "Content-Type: application/json" \
  -d "{\"phone\":\"$ADMIN_PHONE\",\"challengeId\":\"$CHALLENGE_ID\",\"code\":\"$OTP_CODE\"}") || fail "POST /api/auth/admin/login failed"

TOKEN=$(echo "$LOGIN_RES" | json_get 'd => d.accessToken') || fail "Missing accessToken"
pass "Admin login succeeded"

# 2. Baseline route suggestion
ROUTE_REQ='{"origin":{"lat":12.9716,"lon":77.5946},"destination":{"lat":12.9816,"lon":77.6046}}'
BASELINE_RES=$(curl -sf -X POST "$BASE_URL/api/routes/suggest" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "$ROUTE_REQ") || fail "Baseline POST /api/routes/suggest failed"

BASELINE_SCORE=$(echo "$BASELINE_RES" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0, 'utf8'));
  if (!d.advisoryOnly || d.emergencyNumber !== '112') process.exit(2);
  if (!Array.isArray(d.routes) || d.routes.length === 0 || d.routes.length > 3) process.exit(3);
  if (!d.routes.every(r => r.explanation && r.geojson && r.geojson.type === 'LineString')) process.exit(4);
  const fastest = d.routes.find(r => r.label === 'FASTEST') || d.routes[0];
  const mid = fastest.segments[Math.floor(fastest.segments.length / 2)];
  console.log(mid.score);
") || fail "Baseline route response invalid"
pass "Baseline /api/routes/suggest returned valid routes (midpoint segment score=$BASELINE_SCORE)"

# 3. Submit two anonymous reports at midpoint (ensures >= REPORT_MIN_AGGREGATION_COUNT=2 for hotspots)
REP_ID_1=$(curl -sf -X POST "$BASE_URL/api/reports" \
  -H "Content-Type: application/json" \
  -d '{"category":"HARASSMENT","lat":12.9766,"lon":77.5996,"description":"Smoke test anonymous report 1"}' \
  | json_get 'd => d.report && d.report.status === "PENDING" ? d.report.id : null') || fail "Anonymous report 1 submission failed"

REP_ID_2=$(curl -sf -X POST "$BASE_URL/api/reports" \
  -H "Content-Type: application/json" \
  -d '{"category":"HARASSMENT","lat":12.9766,"lon":77.5996,"description":"Smoke test anonymous report 2"}' \
  | json_get 'd => d.report && d.report.status === "PENDING" ? d.report.id : null') || fail "Anonymous report 2 submission failed"
pass "Anonymous reports submitted without Authorization ($REP_ID_1, $REP_ID_2)"

# 4. Verify appears PENDING in admin queue
QUEUE_HAS=$(curl -sf "$BASE_URL/api/reports/admin/queue?status=PENDING&limit=100" \
  -H "Authorization: Bearer $TOKEN" \
  | node -e "const d = JSON.parse(require('fs').readFileSync(0,'utf8')); console.log(d.reports.some(r => r.id === '$REP_ID_1') ? 'yes' : 'no')")
[ "$QUEUE_HAS" = "yes" ] || fail "Submitted report $REP_ID_1 not found in PENDING queue"
pass "Report appears PENDING in admin queue"

# 5. Approve both reports
curl -sf -X POST "$BASE_URL/api/reports/admin/$REP_ID_1/moderate" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"APPROVE","note":"Smoke test approve"}' >/dev/null || fail "Approve report 1 failed"
curl -sf -X POST "$BASE_URL/api/reports/admin/$REP_ID_2/moderate" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"APPROVE","note":"Smoke test approve"}' >/dev/null || fail "Approve report 2 failed"
pass "Reports approved via moderation endpoint"

# 6. Verify appears in public /api/hotspots without leaking description/id
HOTSPOTS=$(curl -sf "$BASE_URL/api/hotspots") || fail "GET /api/hotspots failed"
echo "$HOTSPOTS" | node -e "
  const d = JSON.parse(require('fs').readFileSync(0,'utf8'));
  if (d.type !== 'FeatureCollection' || !d.disclaimer || !Array.isArray(d.features) || d.features.length === 0) process.exit(2);
  const raw = JSON.stringify(d);
  if (raw.includes('Smoke test anonymous report') || raw.includes('$REP_ID_1')) process.exit(3);
" || fail "GET /api/hotspots missing features or leaked raw details"
pass "GET /api/hotspots returned GeoJSON FeatureCollection with no raw leaks"

# 7. Verify route suggestion reflects approved report on affected segment
AFTER_SCORE=$(curl -sf -X POST "$BASE_URL/api/routes/suggest" \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d "$ROUTE_REQ" \
  | node -e "
    const d = JSON.parse(require('fs').readFileSync(0,'utf8'));
    const fastest = d.routes.find(r => r.label === 'FASTEST') || d.routes[0];
    const mid = fastest.segments[Math.floor(fastest.segments.length / 2)];
    console.log(mid.score);
  ") || fail "Post-approval /api/routes/suggest failed"

if [ "$AFTER_SCORE" -lt "$BASELINE_SCORE" ]; then
  pass "Affected segment score changed after report approval ($BASELINE_SCORE -> $AFTER_SCORE)"
else
  fail "Affected segment score did not decrease ($BASELINE_SCORE -> $AFTER_SCORE)"
fi

echo "All $PASS_COUNT smoke test checks passed."
