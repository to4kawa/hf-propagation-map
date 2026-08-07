const Propagation = {
  EARTH_RADIUS_KM: 6371,
  IONO_HEIGHT_KM: 300,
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
    const θ = Math.max(0, elevationDeg) * Math.PI / 180;
    const R = this.EARTH_RADIUS_KM;
    const h = this.IONO_HEIGHT_KM;
    // half central angle β: cos(θ+β) = R/(R+h) * cos(θ)  → from law of sines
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
    // sec(φ) style boost with distance (oblique incidence)
    return foF2 * (1 + 2.2 * x);
  },
  freeSpaceLoss(distanceKm, freqMHz) {
    if (distanceKm <= 0) return 0;
    return 20 * Math.log10(distanceKm) + 20 * Math.log10(freqMHz) + 32.44;
  },
  wattsToDbm(w) {
    return 10 * Math.log10(w * 1000);
  },
  calculateReceivedPower({ txPowerW, txGainDbi, distanceKm, freqMHz, isDaytime, rxGainDbi = 0 }) {
    const fspl = this.freeSpaceLoss(distanceKm, freqMHz);
    const abs = isDaytime ? 10 : 3;
    return this.wattsToDbm(txPowerW) + txGainDbi + rxGainDbi - fspl - abs;
  },
  isReachable(rxDbm, sensitivityDbm = -120) {
    return rxDbm >= sensitivityDbm;
  },
  coverageRadius({
    freqMHz,
    txPowerW = 100,
    txGainDbi = 0,
    isDaytime = true,
    sunspotNumber = 70,
    rxSensitivityDbm = -120,
  }) {
    const foF2 = this.estimateFoF2(isDaytime, sunspotNumber);
    const hopMax = this.maxOneHopKm();
    // High-angle short skip lower bound (~ vertical incidence floor)
    const minHop = Math.max(50, this.hopDistance(60));
    let best = 0;
    let first = 0;
    for (let d = Math.floor(minHop); d <= hopMax; d += 25) {
      const muf = this.mufForDistance(foF2, d);
      if (freqMHz > muf) continue;
      const rx = this.calculateReceivedPower({
        txPowerW,
        txGainDbi,
        distanceKm: d,
        freqMHz,
        isDaytime,
      });
      if (this.isReachable(rx, rxSensitivityDbm)) {
        if (!first) first = d;
        best = d;
      }
    }
    return {
      foF2,
      maxDistanceKm: best,
      minDistanceKm: best ? first : 0,
    };
  },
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
      azimuthSteps = 72,
    } = params;
    const base = this.coverageRadius({
      freqMHz,
      txPowerW,
      txGainDbi,
      isDaytime,
      sunspotNumber,
      rxSensitivityDbm,
    });
    const coveragePoints = [];
    // True circle: same great-circle radius on every azimuth (no artificial wobble)
    const distanceKm = base.maxDistanceKm;
    for (let i = 0; i < azimuthSteps; i++) {
      const bearing = (i * 360) / azimuthSteps;
      const dest =
        typeof Geo !== 'undefined' && distanceKm > 0
          ? Geo.destinationPoint(lat, lon, bearing, distanceKm)
          : { lat, lon };
      coveragePoints.push({
        bearing,
        distanceKm,
        lat: dest.lat,
        lon: dest.lon,
      });
    }
    return {
      txLocation: { lat, lon },
      frequency: freqMHz,
      coveragePoints,
      foF2: base.foF2,
      minDistanceKm: base.minDistanceKm,
      maxDistanceKm: base.maxDistanceKm,
      params: { txPowerW, txGainDbi, isDaytime, sunspotNumber, rxSensitivityDbm },
    };
  },
};
globalThis.Propagation = Propagation;
if (typeof module !== 'undefined' && module.exports) module.exports = Propagation;
