import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getCandidateRoutes as getStubRoutes } from '../src/routing/providers/stub.js';
import { parseOsrmResponse, getCandidateRoutes as getOsrmRoutes } from '../src/routing/providers/osrm.js';
import { scoreRoute, segmentColour } from '../src/routing/routeScoring.js';
import { deduplicateRoutes, selectRoutes } from '../src/routing/selection.js';
import { buildRouteExplanation } from '../src/routing/explain.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('stub provider is deterministic and produces 3 distinct routes with grid segmentIds', async () => {
  const origin = { lat: 12.9716, lon: 77.5946 };
  const dest = { lat: 12.9816, lon: 77.6046 };
  const first = await getStubRoutes(origin, dest);
  const second = await getStubRoutes(origin, dest);

  assert.equal(first.length, 3);
  assert.deepEqual(first, second);
  for (const route of first) {
    assert.ok(route.segments.length >= 3);
    assert.ok(route.segments.every((s) => s.segmentId.startsWith('seg-') && s.lengthM > 0 && s.lengthM <= 300));
  }
});

test('OSRM parser converts [lon, lat] fixture coordinates to { lat, lon } and builds segments', async () => {
  const raw = await fs.readFile(path.join(__dirname, 'fixtures/osrm-sample.json'), 'utf8');
  const fixture = JSON.parse(raw);
  const routes = parseOsrmResponse(fixture);

  assert.equal(routes.length, 2);
  assert.deepEqual(routes[0].coordinates[0], { lat: 12.9716, lon: 77.5946 });
  assert.equal(routes[0].durationSec, 420);
  assert.equal(routes[0].distanceM, 1650);
  assert.ok(routes[0].segments.length > 0);
  assert.equal(routes[0].synthetic, false);
});

test('OSRM provider falls back to stub with warning when unreachable', async () => {
  const res = await getOsrmRoutes(
    { lat: 12.9716, lon: 77.5946 },
    { lat: 12.9816, lon: 77.6046 },
    {
      osrmUrl: 'http://127.0.0.1:59999',
      fetchImpl: async () => {
        throw new Error('ECONNREFUSED');
      }
    }
  );
  assert.equal(res.provider, 'stub');
  assert.equal(res.syntheticData, true);
  assert.ok(res.warning.includes('OSRM unreachable'));
  assert.equal(res.routes.length, 3);
});

test('segmentColour applies red <40, amber 40-69, green >=70 thresholds', () => {
  assert.equal(segmentColour(0), 'red');
  assert.equal(segmentColour(39), 'red');
  assert.equal(segmentColour(40), 'amber');
  assert.equal(segmentColour(69), 'amber');
  assert.equal(segmentColour(70), 'green');
  assert.equal(segmentColour(100), 'green');
});

test('scoreRoute applies length-weighted average and capped worst-segment penalty', () => {
  const scored = scoreRoute([
    {
      segmentId: 'seg-1',
      from: { lat: 12.97, lon: 77.59 },
      to: { lat: 12.971, lon: 77.59 },
      lengthM: 300,
      score: 80,
      contributions: { streetLighting: 16, nearbyActivity: 10 }
    },
    {
      segmentId: 'seg-2',
      from: { lat: 12.971, lon: 77.59 },
      to: { lat: 12.972, lon: 77.59 },
      lengthM: 100,
      score: 20,
      contributions: { streetLighting: 4, communityReports: -20 }
    }
  ]);

  // avg = (80*300 + 20*100)/400 = 65; penalty = 0.25*(65 - 20) = 11.25; score = round(53.75) = 54
  assert.equal(scored.score, 54);
  assert.equal(scored.segments[0].colour, 'green');
  assert.equal(scored.segments[1].colour, 'red');
  assert.ok(scored.topFactors.length > 0);

  // Verify penalty cap at 20: avg ~99, min 0 -> 0.25*99 = 24.75 -> capped at 20
  const capped = scoreRoute([
    { segmentId: 'a', from: { lat: 0, lon: 0 }, to: { lat: 0, lon: 0.01 }, lengthM: 9900, score: 100, contributions: {} },
    { segmentId: 'b', from: { lat: 0, lon: 0.01 }, to: { lat: 0, lon: 0.011 }, lengthM: 100, score: 0, contributions: {} }
  ]);
  assert.equal(capped.score, 79);
});

test('deduplicateRoutes and selectRoutes pick FASTEST, SAFEST, BALANCED and handle <3 distinct routes', () => {
  const rA = { id: 'a', durationSec: 300, distanceM: 1000, score: 50, coordinates: [{ lat: 12.97, lon: 77.59 }, { lat: 12.98, lon: 77.60 }], contributions: { streetLighting: 5 } };
  const rADup = { ...rA, id: 'a-dup' };
  const rB = { id: 'b', durationSec: 600, distanceM: 1500, score: 90, coordinates: [{ lat: 12.97, lon: 77.59 }, { lat: 12.985, lon: 77.60 }], contributions: { streetLighting: 18 } };
  const rC = { id: 'c', durationSec: 400, distanceM: 1200, score: 80, coordinates: [{ lat: 12.97, lon: 77.59 }, { lat: 12.975, lon: 77.605 }], contributions: { streetLighting: 14 } };

  assert.equal(deduplicateRoutes([rA, rADup, rB]).length, 2);

  const twoOnly = selectRoutes([rA, rADup, rB]);
  assert.equal(twoOnly.selected.length, 2);
  assert.ok(twoOnly.note && twoOnly.note.includes('fewer than 3'));

  const three = selectRoutes([rA, rB, rC]);
  assert.equal(three.selected.length, 3);
  assert.equal(three.note, null);
  assert.equal(three.selected.find((r) => r.label === 'FASTEST').id, 'a');
  assert.equal(three.selected.find((r) => r.label === 'SAFEST').id, 'b');
  assert.equal(three.selected.find((r) => r.label === 'BALANCED').id, 'c');

  const explanation = buildRouteExplanation(three.selected.find((r) => r.label === 'SAFEST'), three.selected);
  assert.ok(explanation.includes('SAFEST'));
  assert.ok(explanation.includes('5 min longer'));
});
