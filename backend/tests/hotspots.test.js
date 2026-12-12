import test from 'node:test';
import assert from 'node:assert/strict';
import { heatmapToGeoJson } from '../src/services/hotspots.js';

test('heatmapToGeoJson converts points to GeoJSON FeatureCollection with [lon, lat] order and normalized intensity', () => {
  const input = [
    {
      geohash: 'tdr1y',
      count: 4,
      riskWeight: 2.5,
      center: { lat: 12.9716, lon: 77.5946 },
      categories: { HARASSMENT: 1.5, POOR_LIGHTING: 1.0 }
    },
    {
      geohash: 'tdr1z',
      count: 2,
      riskWeight: 1.25,
      center: { lat: 12.98, lon: 77.6 },
      categories: { ISOLATED_AREA: 1.25 }
    }
  ];

  const geojson = heatmapToGeoJson(input);
  assert.equal(geojson.type, 'FeatureCollection');
  assert.ok(typeof geojson.disclaimer === 'string' && geojson.disclaimer.length > 0);
  assert.equal(geojson.features.length, 2);

  const [first, second] = geojson.features;
  assert.equal(first.type, 'Feature');
  assert.equal(first.geometry.type, 'Point');
  assert.deepEqual(first.geometry.coordinates, [77.5946, 12.9716]);
  assert.equal(first.properties.geohash, 'tdr1y');
  assert.equal(first.properties.count, 4);
  assert.equal(first.properties.riskWeight, 2.5);
  assert.equal(first.properties.topCategory, 'HARASSMENT');
  assert.equal(first.properties.intensity, 1);

  assert.deepEqual(second.geometry.coordinates, [77.6, 12.98]);
  assert.equal(second.properties.topCategory, 'ISOLATED_AREA');
  assert.equal(second.properties.intensity, 0.5);
});

test('heatmapToGeoJson handles empty input and zero weights safely', () => {
  const empty = heatmapToGeoJson([]);
  assert.equal(empty.type, 'FeatureCollection');
  assert.deepEqual(empty.features, []);
  assert.ok(empty.disclaimer);

  const zero = heatmapToGeoJson([
    { geohash: 'tdr1y', count: 2, riskWeight: 0, center: { lat: 12.97, lon: 77.59 }, categories: {} }
  ]);
  assert.equal(zero.features[0].properties.intensity, 0);
  assert.equal(zero.features[0].properties.topCategory, null);
});

test('heatmapToGeoJson never leaks descriptions, timestamps, or report ids', () => {
  const input = [
    {
      id: 'secret-report-id',
      description: 'Should never appear in public hotspots',
      occurredAt: '2026-12-12T10:00:00Z',
      createdAt: '2026-12-12T10:05:00Z',
      geohash: 'tdr1y',
      count: 3,
      riskWeight: 1.8,
      center: { lat: 12.97, lon: 77.59 },
      categories: { STALKING: 1.8 }
    }
  ];

  const geojson = heatmapToGeoJson(input);
  const serialized = JSON.stringify(geojson);
  assert.ok(!serialized.includes('secret-report-id'));
  assert.ok(!serialized.includes('Should never appear'));
  assert.ok(!serialized.includes('occurredAt'));
  assert.ok(!serialized.includes('createdAt'));
  assert.deepEqual(Object.keys(geojson.features[0].properties).sort(), [
    'count',
    'geohash',
    'intensity',
    'riskWeight',
    'topCategory'
  ]);
});
