import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceMeters, distanceToRouteMeters, geohash } from '../src/utils/geo.js';
import { decayedWeight } from '../src/utils/decay.js';

test('geohash returns deterministic base32 cell key', () => {
  assert.equal(geohash(12.9716, 77.5946), geohash(12.9716, 77.5946));
  assert.match(geohash(12.9716, 77.5946), /^[0123456789bcdefghjkmnpqrstuvwxyz]{7}$/);
});
test('distance calculation is zero for same point and positive for different points', () => {
  assert.equal(distanceMeters(12, 77, 12, 77), 0);
  assert.ok(distanceMeters(12, 77, 12.001, 77) > 100);
});
test('route distance is near zero for a point on the route', () => {
  const route = [{ lat: 12, lon: 77 }, { lat: 12, lon: 77.01 }];
  assert.ok(distanceToRouteMeters({ lat: 12, lon: 77.005 }, route) < 1);
  assert.ok(distanceToRouteMeters({ lat: 12.01, lon: 77.005 }, route) > 900);
});
test('report weight halves after one half-life', () => {
  assert.equal(decayedWeight(0, 30), 1);
  assert.equal(decayedWeight(30, 30), 0.5);
  assert.equal(decayedWeight(60, 30), 0.25);
});
