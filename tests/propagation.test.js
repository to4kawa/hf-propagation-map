import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/geo.js';
import '../public/js/propagation.js';

const { Geo, Propagation } = globalThis;

test('geo destinationPoint returns numeric coords', () => {
  const p = Geo.destinationPoint(35.6762, 139.6503, 90, 100);
  assert.equal(Number.isFinite(p.lat), true);
  assert.equal(Number.isFinite(p.lon), true);
});

test('coverage returns points', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 14,
  });
  assert.ok(r.coveragePoints.length > 0);
  assert.ok(r.maxDistanceKm >= 0);
});

test('daytime foF2 higher than night for same SSN', () => {
  const day = Propagation.estimateFoF2(true, 70);
  const night = Propagation.estimateFoF2(false, 70);
  assert.ok(day > night);
});

test('free space loss increases with distance', () => {
  const near = Propagation.freeSpaceLoss(100, 14);
  const far = Propagation.freeSpaceLoss(1000, 14);
  assert.ok(far > near);
});
