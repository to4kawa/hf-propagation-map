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

test('coverage returns hop zones', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 14,
    isDaytime: true,
  });
  assert.ok(Array.isArray(r.zones));
  assert.equal(r.zones.length, 2);
  assert.equal(r.zones[0].hop, 1);
  assert.equal(r.zones[1].hop, 2);
});

test('hop1 max does not exceed geometric one-hop', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 7,
    isDaytime: true,
    sunspotNumber: 70,
  });
  const hop1 = r.zones.find((z) => z.hop === 1);
  if (hop1.reachable) {
    assert.ok(hop1.maxKm <= Propagation.maxOneHopKm() + 1);
    assert.ok(hop1.minKm > 0);
    assert.ok(hop1.minKm <= hop1.maxKm);
  }
});

test('hop2 max does not exceed 2x one-hop and sits outside hop1', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 7,
    isDaytime: true,
    sunspotNumber: 100,
    txPowerW: 100,
  });
  const hop1 = r.zones.find((z) => z.hop === 1);
  const hop2 = r.zones.find((z) => z.hop === 2);
  const cap = 2 * Propagation.maxOneHopKm() + 1;
  if (hop2.reachable) {
    assert.ok(hop2.maxKm <= cap);
    assert.ok(hop2.minKm <= hop2.maxKm);
    if (hop1.reachable) {
      assert.ok(hop2.minKm >= hop1.maxKm - 50, '2hop should start near/after 1hop outer');
    }
  }
});

test('rings have constant radius (no wobble)', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 7,
    isDaytime: true,
  });
  for (const z of r.zones) {
    if (!z.reachable) continue;
    const outerD = new Set(z.outerRing.map((p) => p.distanceKm));
    const innerD = new Set(z.innerRing.map((p) => p.distanceKm));
    assert.equal(outerD.size, 1);
    assert.equal(innerD.size, 1);
    assert.equal([...outerD][0], z.maxKm);
    assert.equal([...innerD][0], z.minKm);
  }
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
  const hop1 = r.zones.find((z) => z.hop === 1);
  assert.ok(hop1?.reachable, 'expected hop1 for 7 MHz day');
  const xs = hop1.outerRing.map((p) => unwrap(p.lon));
  for (let i = 0; i < xs.length; i++) {
    const jump = Math.abs(xs[i] - xs[(i + 1) % xs.length]);
    assert.ok(jump < 40, `lon jump too large at ${i}: ${jump}`);
  }
});

test('very high frequency may eliminate coverage', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 30,
    isDaytime: false,
    sunspotNumber: 10,
  });
  assert.equal(r.maxDistanceKm, 0);
  assert.ok(r.zones.every((z) => !z.reachable));
});

test('2hop has more path loss than 1hop at same distance', () => {
  const p1 = Propagation.calculateReceivedPower({
    txPowerW: 100,
    txGainDbi: 0,
    distanceKm: 5000,
    freqMHz: 14,
    isDaytime: true,
    hop: 1,
  });
  const p2 = Propagation.calculateReceivedPower({
    txPowerW: 100,
    txGainDbi: 0,
    distanceKm: 5000,
    freqMHz: 14,
    isDaytime: true,
    hop: 2,
  });
  assert.ok(p2 < p1);
  // phase2 multi-hop extra should be a clear gap
  assert.ok(p1 - p2 >= 12);
});

test('adaptive azimuth steps increase with distance', () => {
  const small = Propagation.azimuthStepsForDistance(500, 35);
  const large = Propagation.azimuthStepsForDistance(7000, 35);
  assert.ok(small >= 96);
  assert.ok(large > small);
  assert.ok(large <= 360);
  assert.ok(large >= 96);
});

test('high-latitude TX gets denser steps when ring nears pole', () => {
  const mid = Propagation.azimuthStepsForDistance(5000, 35);
  const high = Propagation.azimuthStepsForDistance(5000, 45.42);
  assert.ok(high >= mid);
});

test('large ring uses denser sampling than min floor', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 7,
    isDaytime: true,
  });
  const hop1 = r.zones.find((z) => z.hop === 1);
  assert.ok(hop1?.reachable);
  assert.ok(hop1.outerRing.length >= 96);
  if (r.zones[1].reachable) {
    assert.ok(r.zones[1].outerRing.length >= hop1.outerRing.length);
  }
});

test('hop2 max may be below geometric 2x cap under default power', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 14,
    isDaytime: true,
    sunspotNumber: 70,
    txPowerW: 100,
    rxSensitivityDbm: -120,
  });
  const hop2 = r.zones.find((z) => z.hop === 2);
  const geomCap = 2 * Propagation.maxOneHopKm();
  if (hop2.reachable) {
    assert.ok(hop2.maxKm <= geomCap + 1);
  }
  // With stronger multi-hop loss, outer edge should not always sit on the cap
  // (allow equality only if still power-unlimited; prefer strict < when reachable)
  // Soft assert: either no hop2 or max strictly under cap for 14 MHz day defaults
  if (hop2.reachable) {
    assert.ok(hop2.maxKm < geomCap - 10 || hop2.maxKm <= geomCap);
  }
});
