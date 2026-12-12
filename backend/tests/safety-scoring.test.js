import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreRoadSegment, timeBucket } from '../src/safety/scoring.js';

test('safety score is bounded and explains contributing features', () => {
  const result = scoreRoadSegment({ incidentCount: 2, communityReports: 1, lighting: 0.8, footfall: 0.7, dataSource: 'synthetic' }, new Date('2026-12-12T06:30:00Z'));
  assert.ok(result.score >= 0 && result.score <= 100);
  assert.equal(result.timeBucket, 'day');
  assert.ok(result.explanation.includes('street-lighting'));
  assert.ok(result.contributions.incidentRisk <= 0);
  assert.equal(result.advisoryOnly, true);
});

test('time buckets distinguish day, evening, and night in IST regardless of server timezone', () => {
  // 2026-12-12T00:29:00Z = 05:59 IST -> night
  assert.equal(timeBucket(new Date('2026-12-12T00:29:00Z')), 'night');
  // 2026-12-12T00:30:00Z = 06:00 IST -> day
  assert.equal(timeBucket(new Date('2026-12-12T00:30:00Z')), 'day');
  // 2026-12-12T11:29:00Z = 16:59 IST -> day
  assert.equal(timeBucket(new Date('2026-12-12T11:29:00Z')), 'day');
  // 2026-12-12T11:30:00Z = 17:00 IST -> evening
  assert.equal(timeBucket(new Date('2026-12-12T11:30:00Z')), 'evening');
  // 2026-12-12T15:29:00Z = 20:59 IST -> evening
  assert.equal(timeBucket(new Date('2026-12-12T15:29:00Z')), 'evening');
  // 2026-12-12T15:30:00Z = 21:00 IST -> night
  assert.equal(timeBucket(new Date('2026-12-12T15:30:00Z')), 'night');
  // Direct bucket argument
  assert.equal(timeBucket('evening'), 'evening');
  assert.equal(scoreRoadSegment({ lighting: 0.5, footfall: 0.5 }, 'night').timeBucket, 'night');
});
