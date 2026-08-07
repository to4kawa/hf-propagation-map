let lastResults = [];

document.addEventListener('DOMContentLoaded', () => {
  MapControl.init('map');
  document.getElementById('btn-calculate').addEventListener('click', calculate);
  document.getElementById('btn-csv').addEventListener('click', () => exportCoverageCSV(lastResults));

  document.getElementById('lat1').value = '35.6762';
  document.getElementById('lon1').value = '139.6503';
  document.getElementById('freq1').value = '14';
  document.getElementById('lat2').value = '51.5074';
  document.getElementById('lon2').value = '-0.1278';
  document.getElementById('freq2').value = '7';
  document.getElementById('lat3').value = '40.7128';
  document.getElementById('lon3').value = '-74.0060';
  document.getElementById('freq3').value = '21';

  bindDisplayToggles();
  calculate();
});

function bindDisplayToggles() {
  const ids = [
    ['show-hop1', () => ({ hops: { 1: document.getElementById('show-hop1').checked } })],
    ['show-hop2', () => ({ hops: { 2: document.getElementById('show-hop2').checked } })],
    ['show-site1', () => ({ sites: { 0: document.getElementById('show-site1').checked } })],
    ['show-site2', () => ({ sites: { 1: document.getElementById('show-site2').checked } })],
    ['show-site3', () => ({ sites: { 2: document.getElementById('show-site3').checked } })],
  ];
  for (const [id] of ids) {
    const el = document.getElementById(id);
    if (!el) continue;
    el.addEventListener('change', applyDisplayToggles);
  }
}

function applyDisplayToggles() {
  MapControl.setVisibility({
    hops: {
      1: document.getElementById('show-hop1').checked,
      2: document.getElementById('show-hop2').checked,
    },
    sites: {
      0: document.getElementById('show-site1').checked,
      1: document.getElementById('show-site2').checked,
      2: document.getElementById('show-site3').checked,
    },
  });
  MapControl.redrawAll(lastResults);
}

function zoneRow(label, zone) {
  if (!zone || !zone.reachable) {
    return `<tr><td>${label}</td><td>到達なし</td></tr>`;
  }
  return `<tr><td>${label}</td><td>${zone.minKm.toFixed(0)} – ${zone.maxKm.toFixed(0)} km</td></tr>`;
}

function resultHtml(siteIndex, result) {
  const hop1 = result.zones?.find((z) => z.hop === 1);
  const hop2 = result.zones?.find((z) => z.hop === 2);
  const skipKm = hop1?.reachable ? hop1.minKm : 0;
  return (
    `<div class="result-item"><h3>地点${siteIndex}</h3><table>` +
    `<tr><td>周波数</td><td>${result.frequency} MHz</td></tr>` +
    `<tr><td>foF2</td><td>${result.foF2.toFixed(2)} MHz</td></tr>` +
    `<tr><td>スキップ（目安）</td><td>${skipKm > 0 ? `0 – ${skipKm.toFixed(0)} km` : '—'}</td></tr>` +
    zoneRow('1ホップ到達帯', hop1) +
    zoneRow('2ホップ到達帯', hop2) +
    `<tr><td>最遠到達</td><td>${result.maxDistanceKm.toFixed(0)} km</td></tr>` +
    `</table></div>`
  );
}

function calculate() {
  lastResults = [];
  MapControl.clearAll();
  const isDaytime = document.getElementById('time-day').checked;
  const txPowerW = parseFloat(document.getElementById('tx-power').value) || 100;
  const txGainDbi = parseFloat(document.getElementById('tx-gain').value) || 0;
  const sunspotNumber = parseInt(document.getElementById('sunspot').value, 10) || 70;
  const rxSensitivityDbm = parseFloat(document.getElementById('sensitivity').value) || -120;
  const rows = [];

  // Keep toggle state in MapControl before draw
  applyDisplayTogglesFromDomOnly();

  for (let i = 1; i <= 3; i++) {
    const lat = parseFloat(document.getElementById(`lat${i}`).value);
    const lon = parseFloat(document.getElementById(`lon${i}`).value);
    const freqMHz = parseFloat(document.getElementById(`freq${i}`).value);
    if ([lat, lon, freqMHz].some(Number.isNaN)) continue;
    const result = Propagation.calculateCoverage({
      lat,
      lon,
      freqMHz,
      txPowerW,
      txGainDbi,
      isDaytime,
      sunspotNumber,
      rxSensitivityDbm,
    });
    lastResults.push(result);
    rows.push(resultHtml(i, result));
  }

  document.getElementById('results').innerHTML = rows.join('');
  MapControl.redrawAll(lastResults);
}

function applyDisplayTogglesFromDomOnly() {
  MapControl.setVisibility({
    hops: {
      1: document.getElementById('show-hop1').checked,
      2: document.getElementById('show-hop2').checked,
    },
    sites: {
      0: document.getElementById('show-site1').checked,
      1: document.getElementById('show-site2').checked,
      2: document.getElementById('show-site3').checked,
    },
  });
}
