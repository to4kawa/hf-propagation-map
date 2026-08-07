function exportCoverageCSV(results) {
  if (!results || !results.length) return;
  let csv = '地点,周波数MHz,送信緯度,送信経度,方位deg,距離km,到達点緯度,到達点経度,foF2MHz,送信電力W,昼夜\n';
  results.forEach((r, i) => {
    r.coveragePoints.forEach((p) => {
      csv += `${i + 1},${r.frequency},${r.txLocation.lat.toFixed(6)},${r.txLocation.lon.toFixed(6)},${p.bearing.toFixed(1)},${p.distanceKm.toFixed(1)},${p.lat.toFixed(6)},${p.lon.toFixed(6)},${r.foF2.toFixed(2)},${r.params.txPowerW},${r.params.isDaytime ? 'Day' : 'Night'}\n`;
    });
  });
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'hf-propagation-results.csv';
  a.click();
  URL.revokeObjectURL(url);
}
globalThis.exportCoverageCSV = exportCoverageCSV;
