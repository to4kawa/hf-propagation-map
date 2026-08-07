const Propagation = {
  EARTH_RADIUS_KM: 6371,
  IONO_HEIGHT_KM: 300,
  REFLECTION_LOSS_DB_PER_HOP: 3,
  /** Extra loss for each hop beyond the first (multi-hop penalty). */
  MULTI_HOP_EXTRA_DB: 12,
  PATH_STRETCH_PER_EXTRA_HOP: 0.35,
  STEP_KM: 25,

  /** 1-hop maximum ground range at zero elevation (F2 virtual height). ~3836 km for h=300 km */
  maxOneHopKm() {
    const R = this.EARTH_RADIUS_KM;
    const h = this.IONO_HEIGHT_KM;
    return 2 * R * Math.acos(R / (R + h));
  },

  /**
   * 1-hop ground distance for takeoff elevation θ (deg).
   * Geometry: ray from ground at elevation θ meets virtual ionosphere at height h.
   */
  hopDistance(elevationDeg) {
    const θ = (Math.max(0, elevationDeg) * Math.PI) / 180;
    const R = this.EARTH_RADIUS_KM;
    const h = this.IONO_HEIGHT_KM;
    const cosTerm = (R / (R + h)) * Math.cos(θ);
    if (cosTerm >= 1) return 0;
    const β = Math.acos(cosTerm) - θ;
    if (β <= 0) return 0;
    return 2 * R * β;
  },

  estimateFoF2(isDaytime, sunspotNumber = 70) {
    return isDaytime ? 0.5 * (1 + 0.01 * sunspotNumber) * 10 : 3;
  },

  mufForDistance(foF2, distanceKm) {
    const hopMax = this.maxOneHopKm();
    const x = Math.min(Math.max(distanceKm / hopMax, 0), 1);
    return foF2 * (1 + 2.2 * x);
  },

  freeSpaceLoss(distanceKm, freqMHz) {
    if (distanceKm <= 0) return Infinity;
    return 20 * Math.log10(distanceKm) + 20 * Math.log10(freqMHz) + 32.44;
  },

  wattsToDbm(w) {
    return 10 * Math.log10(w * 1000);
  },

  /**
   * Adaptive ring resolution: denser samples for larger radii (fewer long chords).
   * Extra density when the ring approaches a pole (high |lat| + large radius),
   * where longitude jumps explode and Leaflet draws world-crossing chords.
   */
  azimuthStepsForDistance(distanceKm, txLat = 0) {
    if (!(distanceKm > 0)) return 96;
    let steps = Math.min(256, Math.max(96, Math.round(distanceKm / 25)));
    const angularDeg = (distanceKm / this.EARTH_RADIUS_KM) * (180 / Math.PI);
    const peakLat = Math.min(90, Math.abs(txLat) + angularDeg);
    if (peakLat > 80) steps = Math.min(360, Math.round(steps * 1.5));
    if (peakLat > 85) steps = Math.min(360, Math.round(steps * 1.25));
    return steps;
  },

  /**
   * Received power for multi-hop skywave.
   * FSPL uses path stretch; absorption, reflection, and extra multi-hop loss scale with hop.
   */
  calculateReceivedPower({
    txPowerW,
    txGainDbi,
    distanceKm,
    freqMHz,
    isDaytime,
    hop = 1,
    rxGainDbi = 0,
  }) {
    const n = Math.max(1, hop | 0);
    const pathKm = distanceKm * (1 + this.PATH_STRETCH_PER_EXTRA_HOP * (n - 1));
    const fspl = this.freeSpaceLoss(pathKm, freqMHz);
    const absPerHop = isDaytime ? 10 : 3;
    const absorption = absPerHop * n;
    const reflection = this.REFLECTION_LOSS_DB_PER_HOP * n;
    const multiHopExtra = this.MULTI_HOP_EXTRA_DB * (n - 1);
    return (
      this.wattsToDbm(txPowerW) +
      txGainDbi +
      rxGainDbi -
      fspl -
      absorption -
      reflection -
      multiHopExtra
    );
  },

  isReachable(rxDbm, sensitivityDbm = -120) {
    return rxDbm >= sensitivityDbm;
  },

  /** Sample a closed great-circle ring around TX at fixed distance. */
  sampleRing(lat, lon, distanceKm, azimuthSteps) {
    const steps = azimuthSteps || this.azimuthStepsForDistance(distanceKm, lat);
    const points = [];
    if (!(distanceKm > 0) || typeof Geo === 'undefined') return points;
    for (let i = 0; i < steps; i++) {
      const bearing = (i * 360) / steps;
      const dest = Geo.destinationPoint(lat, lon, bearing, distanceKm);
      points.push({
        bearing,
        distanceKm,
        lat: dest.lat,
        lon: dest.lon,
      });
    }
    return points;
  },

  /**
   * Scan distances in [dMin, dMax] for hop n; return first/last reachable km.
   * MUF is evaluated on the per-hop segment length ≈ totalD / hop.
   */
  scanHopBand({
    hop,
    dMin,
    dMax,
    freqMHz,
    txPowerW,
    txGainDbi,
    isDaytime,
    foF2,
    rxSensitivityDbm,
  }) {
    const step = this.STEP_KM;
    let first = 0;
    let best = 0;
    const start = Math.max(step, Math.ceil(dMin / step) * step);
    const end = Math.floor(dMax);
    for (let d = start; d <= end; d += step) {
      const segmentKm = d / hop;
      const muf = this.mufForDistance(foF2, segmentKm);
      if (freqMHz > muf) continue;
      const rx = this.calculateReceivedPower({
        txPowerW,
        txGainDbi,
        distanceKm: d,
        freqMHz,
        isDaytime,
        hop,
      });
      if (this.isReachable(rx, rxSensitivityDbm)) {
        if (!first) first = d;
        best = d;
      }
    }
    return {
      hop,
      minKm: best ? first : 0,
      maxKm: best,
      reachable: best > 0,
    };
  },

  /**
   * Build hop=1 and hop=2 annular zones (scale model, option 1).
   */
  calculateCoverage(params) {
    const {
      lat,
      lon,
      freqMHz,
      txPowerW = 100,
      txGainDbi = 0,
      isDaytime = true,
      sunspotNumber = 70,
      rxSensitivityDbm = -120,
    } = params;

    const foF2 = this.estimateFoF2(isDaytime, sunspotNumber);
    const oneHopMax = this.maxOneHopKm();
    const oneHopMinFloor = Math.max(50, this.hopDistance(60));

    const hop1 = this.scanHopBand({
      hop: 1,
      dMin: oneHopMinFloor,
      dMax: oneHopMax,
      freqMHz,
      txPowerW,
      txGainDbi,
      isDaytime,
      foF2,
      rxSensitivityDbm,
    });

    const hop2GeomMin = oneHopMax + oneHopMinFloor;
    const hop2GeomMax = 2 * oneHopMax;
    const hop2 = this.scanHopBand({
      hop: 2,
      dMin: hop2GeomMin,
      dMax: hop2GeomMax,
      freqMHz,
      txPowerW,
      txGainDbi,
      isDaytime,
      foF2,
      rxSensitivityDbm,
    });

    const zones = [hop1, hop2];
    const reachable = zones.filter((z) => z.reachable);
    const minDistanceKm = reachable.length ? Math.min(...reachable.map((z) => z.minKm)) : 0;
    const maxDistanceKm = reachable.length ? Math.max(...reachable.map((z) => z.maxKm)) : 0;

    const coveragePoints = this.sampleRing(lat, lon, maxDistanceKm);

    for (const z of zones) {
      if (!z.reachable) {
        z.outerRing = [];
        z.innerRing = [];
        continue;
      }
      z.outerRing = this.sampleRing(lat, lon, z.maxKm);
      z.innerRing = this.sampleRing(lat, lon, z.minKm);
    }

    return {
      txLocation: { lat, lon },
      frequency: freqMHz,
      foF2,
      zones,
      coveragePoints,
      minDistanceKm,
      maxDistanceKm,
      params: {
        txPowerW,
        txGainDbi,
        isDaytime,
        sunspotNumber,
        rxSensitivityDbm,
      },
    };
  },
};
globalThis.Propagation = Propagation;
if (typeof module !== 'undefined' && module.exports) module.exports = Propagation;
