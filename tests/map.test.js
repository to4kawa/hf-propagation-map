import test from 'node:test';
import assert from 'node:assert/strict';

// Minimal Leaflet stub so map.js can load under Node
globalThis.L = {
  map() {
    return {};
  },
  tileLayer() {
    return { addTo() { return this; } };
  },
  polygon() {
    return { addTo() { return this; }, bindPopup() { return this; } };
  },
  polyline() {
    return { addTo() { return this; }, bindPopup() { return this; }, getLatLngs() { return []; } };
  },
  circleMarker() {
    return { addTo() { return this; }, bindPopup() { return this; } };
  },
  latLngBounds() {
    return { extend() { return this; }, isValid() { return false; }, pad() { return this; } };
  },
};

import '../public/js/geo.js';
import '../public/js/propagation.js';
import '../public/js/map.js';

const { Propagation, MapControl } = globalThis;

test('Hokkaido hop2 outer encloses north pole; inner may not', () => {
  const lat = 45.41896;
  const lon = 141.667391;
  const r = Propagation.calculateCoverage({
    lat,
    lon,
    freqMHz: 2.6,
    isDaytime: false,
    sunspotNumber: 70,
  });
  const hop2 = r.zones.find((z) => z.hop === 2);
  assert.ok(hop2?.reachable);
  assert.equal(MapControl.ringEnclosesPole(lat, hop2.maxKm), true);
  assert.equal(MapControl.canCenterUnwrap(hop2.outerRing, lat, hop2.maxKm, lon), false);
});

test('pole-encircling hop2 splits into antimeridian-safe paths', () => {
  const lat = 45.41896;
  const lon = 141.667391;
  const r = Propagation.calculateCoverage({
    lat,
    lon,
    freqMHz: 2.6,
    isDaytime: false,
    sunspotNumber: 70,
  });
  const hop2 = r.zones.find((z) => z.hop === 2);
  const dense = MapControl.densifyRing(lat, lon, hop2.maxKm, hop2.outerRing);
  const paths = MapControl.splitRingAtAntimeridian(dense);
  assert.ok(paths.length >= 2, 'expected dateline split');
  for (const path of paths) {
    assert.ok(path.length >= 2);
    // no successive jump near 360° (world chord)
    for (let i = 0; i < path.length - 1; i++) {
      const dlon = Math.abs(path[i + 1][1] - path[i][1]);
      assert.ok(dlon < 30, `successive lon jump ${dlon} too large`);
    }
  }
});

test('Tokyo daytime hop2 can use center unwrap', () => {
  const r = Propagation.calculateCoverage({
    lat: 35.6762,
    lon: 139.6503,
    freqMHz: 14,
    isDaytime: true,
  });
  const hop2 = r.zones.find((z) => z.hop === 2);
  if (!hop2?.reachable) return;
  assert.equal(MapControl.ringEnclosesPole(35.6762, hop2.maxKm), false);
  assert.equal(MapControl.canCenterUnwrap(hop2.outerRing, 35.6762, hop2.maxKm, 139.6503), true);
});
