import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/js/input.js';

const { Input } = globalThis;

test('Google Maps high-precision lat/lon rounds to 6 dp', () => {
  const lat = Input.normalizeLat(45.418960004543855);
  const lon = Input.normalizeLon(141.66739117514243);
  assert.equal(lat, 45.41896);
  assert.equal(lon, 141.667391);
});

test('parseNumber accepts comma decimal', () => {
  assert.equal(Input.parseNumber('45,41896'), 45.41896);
});

test('parseLatLonField splits pair paste', () => {
  const r = Input.parseLatLonField('45.418960004543855, 141.66739117514243', 'lat');
  assert.equal(r.lat, 45.41896);
  assert.equal(r.lon, 141.667391);
});

test('clamp lat to [-90, 90]', () => {
  assert.equal(Input.normalizeLat(95), 90);
  assert.equal(Input.normalizeLat(-100), -90);
});

test('lon wraps past 180', () => {
  assert.equal(Input.normalizeLon(190), -170);
});
