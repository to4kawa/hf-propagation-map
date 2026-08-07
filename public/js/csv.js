function exportCoverageCSV(results) {
  if (!results || !results.length) return;

  let csv =
    '地点,hop,周波数MHz,送信緯度,送信経度,ring,方位deg,距離km,到達点緯度,到達点経度,foF2MHz,送信電力W,昼夜,minKm,maxKm\n';

  results.forEach((r, i) => {
    const site = i + 1;
    const day = r.params.isDaytime ? 'Day' : 'Night';
    const zones = r.zones || [];

    zones.forEach((z) => {
      if (!z.reachable) {
        csv += `${site},${z.hop},${r.frequency},${r.txLocation.lat.toFixed(6)},${r.txLocation.lon.toFixed(6)},none,,,,,,${r.foF2.toFixed(2)},${r.params.txPowerW},${day},0,0\n`;
        return;
      }
      const emit = (ringName, points) => {
        (points || []).forEach((p) => {
          csv +=
            `${site},${z.hop},${r.frequency},` +
            `${r.txLocation.lat.toFixed(6)},${r.txLocation.lon.toFixed(6)},` +
            `${ringName},${p.bearing.toFixed(1)},${p.distanceKm.toFixed(1)},` +
            `${p.lat.toFixed(6)},${p.lon.toFixed(6)},` +
            `${r.foF2.toFixed(2)},${r.params.txPowerW},${day},` +
            `${z.minKm.toFixed(0)},${z.maxKm.toFixed(0)}\n`;
        });
      };
      emit('outer', z.outerRing);
      emit('inner', z.innerRing);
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
