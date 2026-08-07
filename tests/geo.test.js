import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/geo.js';

const { Geo } = globalThis;

test('haversine zero distance', () => {
  assert.equal(Geo.haversineDistance(0, 0, 0, 0), 0);
});

test('bearing north', () => {
  const b = Geo.bearing(0, 0, 1, 0);
  assert.ok(b < 1 || b > 359);
});

test('destinationPoint returns numeric coords', () => {
  const p = Geo.destinationPoint(35.6762, 139.6503, 90, 100);
  assert.equal(Number.isFinite(p.lat), true);
  assert.equal(Number.isFinite(p.lon), true);
});
