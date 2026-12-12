import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRoadSegment, timeBucket } from '../src/safety/scoring.js';

test('safety score is bounded and explains contributing features', () => {
  const result = scoreRoadSegment({ incidentCount: 2, communityReports: 1, lighting: 0.8, footfall: 0.7, dataSource: 'synthetic' }, new Date('2026-12-12T12:00:00'));
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.equal(result.timeBucket, 'day');
  assert.ok(result.explanation.includes('street-lighting'));
  assert.ok(result.contributions.incidentRisk <= 0);
  assert.equal(result.advisoryOnly, true);
});

test('time buckets distinguish evening and night', () => {
  assert.equal(timeBucket(new Date('2026-12-12T18:00:00')), 'evening');
  assert.equal(timeBucket(new Date('2026-12-12T23:00:00')), 'night');
});
