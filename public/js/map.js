const MapControl = {
  map: null,
  layers: [],
  COLORS: ['#e6194B', '#3cb44b', '#4363d8'],
  HOP_STYLE: {
    1: { fillOpacity: 0.28, weight: 2, dashArray: null },
    // Outline-only reference (no fill wash on hemisphere-scale 2hop)
    2: { fillOpacity: 0, weight: 2, dashArray: '6 4' },
  },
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

  normalizeLon180(lon) {
    let x = lon;
    while (x > 180) x -= 360;
    while (x < -180) x += 360;
    return x;
  },

  unwrapLonToCenter(lon, centerLon) {
    let x = lon;
    while (x - centerLon > 180) x -= 360;
    while (x - centerLon < -180) x += 360;
    return x;
  },

  /** Ground distance from TX to nearest geographic pole (km). */
  distToNearestPoleKm(txLat) {
    const R = typeof Geo !== 'undefined' ? Geo.EARTH_RADIUS_KM : 6371;
    const toNorth = ((90 - txLat) * Math.PI) / 180 * R;
    const toSouth = ((90 + txLat) * Math.PI) / 180 * R;
    return Math.min(Math.abs(toNorth), Math.abs(toSouth));
  },

  /**
   * True when a geodesic circle of radius distanceKm around TX contains a pole.
   * Such rings wind ~360° in longitude; continuous unwrap spans the whole map.
   */
  ringEnclosesPole(txLat, distanceKm) {
    return distanceKm >= this.distToNearestPoleKm(txLat) - 1;
  },

  /**
   * Max |lon - center| after center-unwrap; if > ~170°, a single Leaflet
   * polygon will look like a world-spanning band (antimeridian artifact).
   */
  unwrappedLonSpan(points, centerLon) {
    if (!points.length) return 0;
    let min = Infinity;
    let max = -Infinity;
    for (const p of points) {
      const x = this.unwrapLonToCenter(p.lon, centerLon);
      if (x < min) min = x;
      if (x > max) max = x;
    }
    return max - min;
  },

  densifyRing(txLat, txLon, distanceKm, points, maxJumpDeg = 8) {
    if (!points || points.length < 3 || typeof Geo === 'undefined') return points || [];
    const out = [];
    const n = points.length;
    for (let i = 0; i < n; i++) {
      const a = points[i];
      const b = points[(i + 1) % n];
      out.push(a);

      let lonA = a.lon;
      let lonB = b.lon;
      while (lonB - lonA > 180) lonB -= 360;
      while (lonB - lonA < -180) lonB += 360;
      const jump = Math.abs(lonB - lonA);
      const nearPole = Math.abs(a.lat) > 80 || Math.abs(b.lat) > 80;
      if (jump <= maxJumpDeg && !nearPole) continue;

      let brg0 = a.bearing;
      let brg1 = b.bearing;
      if (brg1 <= brg0) brg1 += 360;
      const span = brg1 - brg0;
      const parts = Math.min(64, Math.max(2, Math.ceil(Math.max(jump, nearPole ? 24 : 0) / maxJumpDeg)));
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
   * Split a closed ring (lon in [-180,180], ordered by bearing) into open
   * paths that do not cross the antimeridian. Avoids world-spanning chords.
   */
  splitRingAtAntimeridian(points) {
    if (!points || points.length < 2) return [];
    const norm = points.map((p) => ({
      lat: p.lat,
      lon: this.normalizeLon180(p.lon),
      bearing: p.bearing,
      distanceKm: p.distanceKm,
    }));

    const paths = [];
    let cur = [[norm[0].lat, norm[0].lon]];

    for (let i = 0; i < norm.length; i++) {
      const a = norm[i];
      const b = norm[(i + 1) % norm.length];
      if (i > 0) cur.push([a.lat, a.lon]);

      let lon1 = a.lon;
      let lon2 = b.lon;
      // short-arc unwrap of b relative to a
      if (lon2 - lon1 > 180) lon2 -= 360;
      if (lon2 - lon1 < -180) lon2 += 360;

      if (Math.abs(lon2 - lon1) > 180 - 1e-9) {
        // should not happen after short-arc; treat as split at mid
        paths.push(cur);
        cur = [];
        continue;
      }

      // Segment crosses ±180 if short-arc lon passes outside [-180,180] relative to dateline
      const crosses =
        (lon1 < 180 && lon2 > 180) ||
        (lon1 > -180 && lon2 < -180) ||
        (lon1 <= 180 && lon2 > 180) ||
        Math.abs(a.lon - b.lon) > 180;

      if (crosses || Math.abs(a.lon - b.lon) > 180) {
        // Interpolate to dateline along short arc (lon1 → lon2 may be e.g. 170 → 190)
        const border = lon2 > lon1 ? 180 : -180;
        const t = (border - lon1) / (lon2 - lon1);
        const cLat = a.lat + t * (b.lat - a.lat);
        const edgeLon = border; // 180 or -180
        const otherLon = border > 0 ? -180 : 180;
        cur.push([cLat, this.normalizeLon180(edgeLon)]);
        paths.push(cur);
        cur = [[cLat, otherLon]];
      }
    }

    // Close: connect last point back — first path may need merge with last
    if (cur.length) paths.push(cur);

    // Merge last path into first if both ends meet at antimeridian seam (closed ring)
    if (paths.length >= 2) {
      const first = paths[0];
      const last = paths[paths.length - 1];
      const f0 = first[0];
      const lN = last[last.length - 1];
      // If last segment ends near where first starts (same side of dateline), join
      if (Math.abs(lN[1] - f0[1]) < 1e-6 && Math.abs(lN[0] - f0[0]) < 1e-3) {
        paths[0] = last.slice(0, -1).concat(first);
        paths.pop();
      } else if (Math.abs(Math.abs(lN[1]) - 180) < 1e-6 && Math.abs(Math.abs(f0[1]) - 180) < 1e-6) {
        // ends on opposite dateline copies — keep split
      }
    }

    return paths.filter((p) => p.length >= 2);
  },

  /**
   * Center-unwrapped latlng ring for simple (non pole-encircling, span < 180) cases.
   */
  centerUnwrappedLatLngs(points, centerLon) {
    return points.map((p) => [p.lat, this.unwrapLonToCenter(p.lon, centerLon)]);
  },

  /** Whether center-unwrap is safe (no world-band artifact). */
  canCenterUnwrap(points, txLat, distanceKm, centerLon) {
    if (this.ringEnclosesPole(txLat, distanceKm)) return false;
    return this.unwrappedLonSpan(points, centerLon) < 170;
  },

  drawPolylines(paths, style) {
    const layers = [];
    for (const path of paths) {
      if (path.length < 2) continue;
      const pl = L.polyline(path, {
        color: style.color,
        weight: style.weight,
        dashArray: style.dashArray || undefined,
        opacity: 0.95,
      }).addTo(this.map);
      layers.push(pl);
    }
    return layers;
  },

  /**
   * Draw a single geodesic distance ring (outer or inner edge).
   * Safe across antimeridian and pole-encircling cases.
   */
  drawRingEdge(txLat, txLon, points, style) {
    if (!points || points.length < 3) return [];
    const dist = points[0].distanceKm;
    const dense = this.densifyRing(txLat, txLon, dist, points);

    if (this.canCenterUnwrap(dense, txLat, dist, txLon)) {
      const ll = this.centerUnwrappedLatLngs(dense, txLon);
      // close ring
      if (ll.length) ll.push(ll[0]);
      return this.drawPolylines([ll], style);
    }

    // Pole-encircling or wide span: stay in [-180,180] and split at dateline
    const paths = this.splitRingAtAntimeridian(dense);
    return this.drawPolylines(paths, style);
  },

  /**
   * Filled annulus when safe; otherwise outline-only (both edges).
   */
  drawAnnulus(txLat, txLon, outerPoints, innerPoints, style) {
    const layers = [];
    if (!outerPoints || outerPoints.length < 3) return layers;

    const distOut = outerPoints[0].distanceKm;
    const denseOuter = this.densifyRing(txLat, txLon, distOut, outerPoints);
    const wantFill = (style.fillOpacity || 0) > 0;
    const safeFill =
      wantFill &&
      this.canCenterUnwrap(denseOuter, txLat, distOut, txLon) &&
      (!innerPoints ||
        !innerPoints.length ||
        this.canCenterUnwrap(
          this.densifyRing(txLat, txLon, innerPoints[0].distanceKm, innerPoints),
          txLat,
          innerPoints[0].distanceKm,
          txLon
        ));

    if (safeFill) {
      const outer = this.centerUnwrappedLatLngs(denseOuter, txLon);
      const rings = [outer];
      if (innerPoints && innerPoints.length >= 3) {
        const denseInner = this.densifyRing(txLat, txLon, innerPoints[0].distanceKm, innerPoints);
        const inner = this.centerUnwrappedLatLngs(denseInner, txLon).slice().reverse();
        rings.push(inner);
      }
      const poly = L.polygon(rings, {
        color: style.color,
        fillColor: style.fillColor || style.color,
        fillOpacity: style.fillOpacity,
        weight: style.weight,
        dashArray: style.dashArray || undefined,
      }).addTo(this.map);
      layers.push(poly);
      return layers;
    }

    // Unsafe for filled polygon (2hop near pole / dateline): edges only
    layers.push(...this.drawRingEdge(txLat, txLon, outerPoints, style));
    if (innerPoints && innerPoints.length >= 3) {
      layers.push(...this.drawRingEdge(txLat, txLon, innerPoints, style));
    }
    return layers;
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
      const drawn = this.drawAnnulus(txLat, txLon, z.outerRing, z.innerRing, {
        color,
        fillColor: color,
        fillOpacity: hopStyle.fillOpacity,
        weight: hopStyle.weight,
        dashArray: hopStyle.dashArray || undefined,
      });
      const popup =
        `<b>地点${index + 1} · ${z.hop}ホップ</b><br>` +
        `${z.minKm.toFixed(0)} – ${z.maxKm.toFixed(0)} km<br>` +
        `周波数: ${coverageData.frequency} MHz<br>` +
        `TX: ${txLat.toFixed(6)}, ${txLon.toFixed(6)}`;
      drawn.forEach((layer) => {
        if (layer.bindPopup) layer.bindPopup(popup);
        polygons.push(layer);
      });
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
      (polygons || []).forEach((p) => {
        if (p.getBounds) bounds.extend(p.getBounds());
        else if (p.getLatLngs) {
          const ll = p.getLatLngs();
          const flat = Array.isArray(ll[0]) && typeof ll[0][0] !== 'number' ? ll.flat(1) : ll;
          flat.forEach((pt) => {
            if (pt && typeof pt.lat === 'number') bounds.extend(pt);
            else if (Array.isArray(pt) && pt.length >= 2) bounds.extend([pt[0], pt[1]]);
          });
        }
      });
      if (marker) bounds.extend(marker.getLatLng());
    });
    if (bounds.isValid()) this.map.fitBounds(bounds.pad(0.15));
  },
};
globalThis.MapControl = MapControl;
