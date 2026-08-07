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

test('one-hop max is about 3800 km for 300 km ionosphere', () => {
  const d = Propagation.maxOneHopKm();
  assert.ok(d > 3500 && d < 4200);
});

test('coverage radius does not exceed one-hop max', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 2.6,
    isDaytime: false,
    sunspotNumber: 61,
  });
  assert.ok(r.maxDistanceKm <= Propagation.maxOneHopKm() + 1);
  assert.ok(r.maxDistanceKm === r.coveragePoints[0]?.distanceKm || r.maxDistanceKm === 0);
  // no artificial wobble: all azimuths same distance
  const dists = new Set(r.coveragePoints.map((p) => p.distanceKm));
  assert.equal(dists.size, 1);
});

test('Japan-centered ring longitudes unwrap continuously', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 7,
    isDaytime: true,
  });
  const center = 139.6503;
  const unwrap = (lon) => {
    let x = lon;
    while (x - center > 180) x -= 360;
    while (x - center < -180) x += 360;
    return x;
  };
  const xs = r.coveragePoints.map((p) => unwrap(p.lon));
  for (let i = 0; i < xs.length; i++) {
    const a = xs[i];
    const b = xs[(i + 1) % xs.length];
    const jump = Math.abs(a - b);
    // consecutive points on a ~3800 km circle must not jump halfway around the world
    assert.ok(jump < 40, `lon jump too large at ${i}: ${jump}`);
  }
});
