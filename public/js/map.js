const MapControl = {
  map: null,
  layers: [],
  COLORS: ['#e6194B', '#3cb44b', '#4363d8'],
  init(id){
    this.map = L.map(id, { preferCanvas: true, worldCopyJump: true }).setView([35.6762, 139.6503], 3);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(this.map);
  },
  clearAll(){
    this.layers.forEach(({ polygon, marker }) => { if (polygon) this.map.removeLayer(polygon); if (marker) this.map.removeLayer(marker); });
    this.layers = [];
  },
  drawCoverage(coverageData, index){
    const color = this.COLORS[index % this.COLORS.length];
    const pts = coverageData.coveragePoints.map(p => [p.lat, p.lon]);
    if (pts.length < 3) return;
    const polygon = L.polygon(pts, { color, fillColor: color, fillOpacity: 0.22, weight: 2 }).addTo(this.map);
    const marker = L.circleMarker([coverageData.txLocation.lat, coverageData.txLocation.lon], { radius: 6, color, fillColor: color, fillOpacity: 1, weight: 2 }).addTo(this.map);
    marker.bindPopup(`<b>地点${index + 1}</b><br>緯度: ${coverageData.txLocation.lat.toFixed(4)}°<br>経度: ${coverageData.txLocation.lon.toFixed(4)}°<br>周波数: ${coverageData.frequency} MHz<br>最大到達距離: ${coverageData.maxDistanceKm.toFixed(0)} km<br>最小到達距離: ${coverageData.minDistanceKm.toFixed(0)} km`);
    this.layers.push({ polygon, marker });
  },
  fitBounds(){
    if (!this.layers.length) return;
    const bounds = L.latLngBounds([]);
    this.layers.forEach(({ polygon, marker }) => { bounds.extend(polygon.getBounds()); bounds.extend(marker.getLatLng()); });
    this.map.fitBounds(bounds.pad(0.15));
  }
};
