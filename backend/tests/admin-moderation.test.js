import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMedianTurnaroundHours } from '../src/routes/admin.js';

test('computeMedianTurnaroundHours handles empty, odd, and even moderated report sets', () => {
  assert.deepEqual(computeMedianTurnaroundHours([]), {
    count: 0,
    medianHours: null,
    within24hPct: null
  });

  const odd = computeMedianTurnaroundHours([
    { createdAt: '2026-12-12T00:00:00Z', moderatedAt: '2026-12-12T02:00:00Z' },
    { createdAt: '2026-12-12T00:00:00Z', moderatedAt: '2026-12-12T06:00:00Z' },
    { createdAt: '2026-12-12T00:00:00Z', moderatedAt: '2026-12-13T12:00:00Z' }
  ]);
  assert.equal(odd.count, 3);
  assert.equal(odd.medianHours, 6);
  assert.equal(odd.within24hPct, 66.7);

  const even = computeMedianTurnaroundHours([
    { createdAt: '2026-12-12T00:00:00Z', moderatedAt: '2026-12-12T02:00:00Z' },
    { createdAt: '2026-12-12T00:00:00Z', moderatedAt: '2026-12-12T04:00:00Z' }
  ]);
  assert.equal(even.count, 2);
  assert.equal(even.medianHours, 3);
  assert.equal(even.within24hPct, 100);
});
