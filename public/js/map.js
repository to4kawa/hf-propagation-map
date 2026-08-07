const MapControl = {
  map: null,
  layers: [],
  COLORS: ['#e6194B', '#3cb44b', '#4363d8'],
  HOP_STYLE: {
    1: { fillOpacity: 0.28, weight: 2, dashArray: null },
    // Phase2: outline-only reference (no fill wash on hemisphere-scale 2hop)
    2: { fillOpacity: 0, weight: 2, dashArray: '6 4' },
  },
  /** { hops: {1:bool, 2:bool}, sites: {0:bool,1:bool,2:bool} } */
  visibility: {
    hops: { 1: true, 2: true },
    sites: { 0: true, 1: true, 2: true },
  },

  init(id) {
    this.map = L.map(id, { preferCanvas: true, worldCopyJump: true }).setView([35.6762, 139.6503], 3);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '© OpenStreetMap contributors',
    }).addTo(this.map);
  },

  setVisibility(partial) {
    if (partial.hops) Object.assign(this.visibility.hops, partial.hops);
    if (partial.sites) Object.assign(this.visibility.sites, partial.sites);
  },

  clearAll() {
    this.layers.forEach(({ polygons, marker }) => {
      (polygons || []).forEach((p) => this.map.removeLayer(p));
      if (marker) this.map.removeLayer(marker);
    });
    this.layers = [];
  },

  /**
   * Unwrap longitudes so consecutive ring points stay continuous.
   * Prefer walking the ring (prev-relative) so pole-encircling rings
   * (high-lat TX + large hop2) do not jump ±360° under TX-centered unwrap.
   */
  unwrapLon(lon, centerLon) {
    let x = lon;
    while (x - centerLon > 180) x -= 360;
    while (x - centerLon < -180) x += 360;
    return x;
  },

  /**
   * Convert ring samples to Leaflet latlngs with continuous longitude.
   */
  pointsToLatLngs(points, centerLon) {
    if (!points.length) return [];
    const out = [];
    let prev = this.unwrapLon(points[0].lon, centerLon);
    out.push([points[0].lat, prev]);
    for (let i = 1; i < points.length; i++) {
      let x = points[i].lon;
      while (x - prev > 180) x -= 360;
      while (x - prev < -180) x += 360;
      prev = x;
      out.push([points[i].lat, x]);
    }
    return out;
  },

  /**
   * Densify a ring in bearing space when consecutive lon jumps are large
   * (antimeridian or polar passages).
   */
  densifyRing(txLat, txLon, distanceKm, points, maxJumpDeg = 10) {
    if (!points || points.length < 3 || typeof Geo === 'undefined') return points || [];
    const out = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      out.push(a);

      // provisional consecutive unwrap
      let lonA = a.lon;
      let lonB = b.lon;
      while (lonB - lonA > 180) lonB -= 360;
      while (lonB - lonA < -180) lonB += 360;
      const jump = Math.abs(lonB - lonA);
      const nearPole = Math.abs(a.lat) > 82 || Math.abs(b.lat) > 82;
      if (jump <= maxJumpDeg && !nearPole) continue;

      let brg0 = a.bearing;
      let brg1 = b.bearing;
      if (brg1 <= brg0) brg1 += 360;
      const span = brg1 - brg0;
      const parts = Math.min(48, Math.max(2, Math.ceil(Math.max(jump, nearPole ? 20 : 0) / maxJumpDeg)));
      for (let k = 1; k < parts; k++) {
        const brg = (brg0 + (span * k) / parts) % 360;
        const dest = Geo.destinationPoint(txLat, txLon, brg, distanceKm);
        out.push({
          bearing: brg,
          distanceKm,
          lat: dest.lat,
          lon: dest.lon,
        });
      }
    }
    return out;
  },

  /**
   * Annulus: outer ring, inner ring reversed (hole) for Leaflet polygon.
   * hop2 with fillOpacity 0 still uses annulus so dashed outer+inner edges show the band.
   */
  drawAnnulus(txLat, txLon, outerPoints, innerPoints, style) {
    if (!outerPoints || outerPoints.length < 3) return null;
    const distOut = outerPoints[0].distanceKm;
    const denseOuter = this.densifyRing(txLat, txLon, distOut, outerPoints);
    const outer = this.pointsToLatLngs(denseOuter, txLon);
    const rings = [outer];
    if (innerPoints && innerPoints.length >= 3) {
      const distIn = innerPoints[0].distanceKm;
      const denseInner = this.densifyRing(txLat, txLon, distIn, innerPoints);
      const inner = this.pointsToLatLngs(denseInner, txLon).slice().reverse();
      rings.push(inner);
    }
    return L.polygon(rings, style).addTo(this.map);
  },

  drawCoverage(coverageData, index) {
    if (this.visibility.sites[index] === false) return;

    const color = this.COLORS[index % this.COLORS.length];
    const txLat = coverageData.txLocation.lat;
    const txLon = coverageData.txLocation.lon;
    const polygons = [];
    const zones = coverageData.zones || [];

    for (const z of zones) {
      if (!z.reachable || !z.outerRing || z.outerRing.length < 3) continue;
      if (this.visibility.hops[z.hop] === false) continue;

      const hopStyle = this.HOP_STYLE[z.hop] || this.HOP_STYLE[1];
      const poly = this.drawAnnulus(txLat, txLon, z.outerRing, z.innerRing, {
        color,
        fillColor: color,
        fillOpacity: hopStyle.fillOpacity,
        weight: hopStyle.weight,
        dashArray: hopStyle.dashArray || undefined,
        interactive: true,
      });
      if (poly) {
        poly.bindPopup(
          `<b>地点${index + 1} · ${z.hop}ホップ</b><br>` +
            `${z.minKm.toFixed(0)} – ${z.maxKm.toFixed(0)} km<br>` +
            `周波数: ${coverageData.frequency} MHz<br>` +
            `TX: ${txLat.toFixed(6)}, ${txLon.toFixed(6)}`
        );
        polygons.push(poly);
      }
    }

    const marker = L.circleMarker([txLat, txLon], {
      radius: 6,
      color,
      fillColor: color,
      fillOpacity: 1,
      weight: 2,
    }).addTo(this.map);
    marker.bindPopup(this.popupHtml(coverageData, index));
    this.layers.push({ polygons, marker, siteIndex: index });
  },

  /**
   * Redraw all sites from cached results using current visibility (no recompute).
   */
  redrawAll(results) {
    this.clearAll();
    (results || []).forEach((r, i) => this.drawCoverage(r, i));
    this.fitBounds();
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
