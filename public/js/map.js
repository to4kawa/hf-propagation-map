const MapControl = {
  map: null,
  layers: [],
  COLORS: ['#e6194B', '#3cb44b', '#4363d8'],
  init(id) {
    this.map = L.map(id, { preferCanvas: true, worldCopyJump: true }).setView([35.6762, 139.6503], 3);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.map);
  },
  clearAll() {
    this.layers.forEach(({ polygon, marker }) => {
      if (polygon) this.map.removeLayer(polygon);
      if (marker) this.map.removeLayer(marker);
    });
    this.layers = [];
  },
  /**
   * Unwrap longitudes so consecutive ring points stay continuous around the TX.
   * Prevents Leaflet from drawing a world-spanning band across the antimeridian
   * (common for Japan-centered coverage that crosses ±180°).
   */
  unwrapLon(lon, centerLon) {
    let x = lon;
    while (x - centerLon > 180) x -= 360;
    while (x - centerLon < -180) x += 360;
    return x;
  },
  ringLatLngs(coverageData) {
    const centerLon = coverageData.txLocation.lon;
    return coverageData.coveragePoints.map((p) => [
      p.lat,
      this.unwrapLon(p.lon, centerLon),
    ]);
  },
  drawCoverage(coverageData, index) {
    if (!coverageData.maxDistanceKm || coverageData.coveragePoints.length < 3) {
      // Still show TX marker when there is no coverage
      const color = this.COLORS[index % this.COLORS.length];
      const marker = L.circleMarker(
        [coverageData.txLocation.lat, coverageData.txLocation.lon],
        { radius: 6, color, fillColor: color, fillOpacity: 1, weight: 2 }
      ).addTo(this.map);
      marker.bindPopup(this.popupHtml(coverageData, index));
      this.layers.push({ polygon: null, marker });
      return;
    }
    const color = this.COLORS[index % this.COLORS.length];
    const pts = this.ringLatLngs(coverageData);
    const polygon = L.polygon(pts, {
      color,
      fillColor: color,
      fillOpacity: 0.22,
      weight: 2,
    }).addTo(this.map);
    const marker = L.circleMarker(
      [coverageData.txLocation.lat, coverageData.txLocation.lon],
      { radius: 6, color, fillColor: color, fillOpacity: 1, weight: 2 }
    ).addTo(this.map);
    marker.bindPopup(this.popupHtml(coverageData, index));
    this.layers.push({ polygon, marker });
  },
  popupHtml(coverageData, index) {
    return (
      `<b>地点${index + 1}</b><br>` +
      `緯度: ${coverageData.txLocation.lat.toFixed(4)}°<br>` +
      `経度: ${coverageData.txLocation.lon.toFixed(4)}°<br>` +
      `周波数: ${coverageData.frequency} MHz<br>` +
      `最大到達距離: ${coverageData.maxDistanceKm.toFixed(0)} km<br>` +
      `最小到達距離: ${coverageData.minDistanceKm.toFixed(0)} km`
    );
  },
  fitBounds() {
    if (!this.layers.length) return;
    const bounds = L.latLngBounds([]);
    this.layers.forEach(({ polygon, marker }) => {
      if (polygon) bounds.extend(polygon.getBounds());
      if (marker) bounds.extend(marker.getLatLng());
    });
    if (bounds.isValid()) this.map.fitBounds(bounds.pad(0.15));
  },
};
globalThis.MapControl = MapControl;
