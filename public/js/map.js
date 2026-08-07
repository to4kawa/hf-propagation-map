const MapControl = {
  map: null,
  layers: [],
  COLORS: ['#e6194B', '#3cb44b', '#4363d8'],
  HOP_STYLE: {
    1: { fillOpacity: 0.28, weight: 2, dashArray: null },
    2: { fillOpacity: 0.12, weight: 1.5, dashArray: '6 4' },
  },

  init(id) {
    this.map = L.map(id, { preferCanvas: true, worldCopyJump: true }).setView([35.6762, 139.6503], 3);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.map);
  },

  clearAll() {
    this.layers.forEach(({ polygons, marker }) => {
      (polygons || []).forEach((p) => this.map.removeLayer(p));
      if (marker) this.map.removeLayer(marker);
    });
    this.layers = [];
  },

  /**
   * Unwrap longitudes so consecutive ring points stay continuous around the TX.
   * Prevents a world-spanning band across the antimeridian (Japan/Pacific).
   */
  unwrapLon(lon, centerLon) {
    let x = lon;
    while (x - centerLon > 180) x -= 360;
    while (x - centerLon < -180) x += 360;
    return x;
  },

  pointsToLatLngs(points, centerLon) {
    return points.map((p) => [p.lat, this.unwrapLon(p.lon, centerLon)]);
  },

  /**
   * Annulus: outer ring CCW, inner ring reversed (hole) for Leaflet polygon.
   * If inner ≈ 0 or missing, draws a filled disk.
   */
  drawAnnulus(centerLon, outerPoints, innerPoints, style) {
    if (!outerPoints || outerPoints.length < 3) return null;
    const outer = this.pointsToLatLngs(outerPoints, centerLon);
    const rings = [outer];
    if (innerPoints && innerPoints.length >= 3) {
      const inner = this.pointsToLatLngs(innerPoints, centerLon).slice().reverse();
      rings.push(inner);
    }
    return L.polygon(rings, style).addTo(this.map);
  },

  drawCoverage(coverageData, index) {
    const color = this.COLORS[index % this.COLORS.length];
    const centerLon = coverageData.txLocation.lon;
    const polygons = [];
    const zones = coverageData.zones || [];

    for (const z of zones) {
      if (!z.reachable || !z.outerRing || z.outerRing.length < 3) continue;
      const hopStyle = this.HOP_STYLE[z.hop] || this.HOP_STYLE[1];
      const poly = this.drawAnnulus(centerLon, z.outerRing, z.innerRing, {
        color,
        fillColor: color,
        fillOpacity: hopStyle.fillOpacity,
        weight: hopStyle.weight,
        dashArray: hopStyle.dashArray || undefined,
      });
      if (poly) {
        poly.bindPopup(
          `<b>地点${index + 1} · ${z.hop}ホップ</b><br>` +
            `${z.minKm.toFixed(0)} – ${z.maxKm.toFixed(0)} km<br>` +
            `周波数: ${coverageData.frequency} MHz`
        );
        polygons.push(poly);
      }
    }

    const marker = L.circleMarker(
      [coverageData.txLocation.lat, coverageData.txLocation.lon],
      { radius: 6, color, fillColor: color, fillOpacity: 1, weight: 2 }
    ).addTo(this.map);
    marker.bindPopup(this.popupHtml(coverageData, index));
    this.layers.push({ polygons, marker });
  },

  popupHtml(coverageData, index) {
    const zoneLines = (coverageData.zones || [])
      .map((z) =>
        z.reachable
          ? `${z.hop}hop: ${z.minKm.toFixed(0)}–${z.maxKm.toFixed(0)} km`
          : `${z.hop}hop: 到達なし`
      )
      .join('<br>');
    return (
      `<b>地点${index + 1}</b><br>` +
      `緯度: ${coverageData.txLocation.lat.toFixed(4)}°<br>` +
      `経度: ${coverageData.txLocation.lon.toFixed(4)}°<br>` +
      `周波数: ${coverageData.frequency} MHz<br>` +
      `foF2: ${coverageData.foF2.toFixed(2)} MHz<br>` +
      (zoneLines || '到達なし')
    );
  },

  fitBounds() {
    if (!this.layers.length) return;
    const bounds = L.latLngBounds([]);
    this.layers.forEach(({ polygons, marker }) => {
      (polygons || []).forEach((p) => bounds.extend(p.getBounds()));
      if (marker) bounds.extend(marker.getLatLng());
    });
    if (bounds.isValid()) this.map.fitBounds(bounds.pad(0.15));
  },
};
globalThis.MapControl = MapControl;
