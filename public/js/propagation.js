const Propagation = {
  EARTH_RADIUS_KM: 6371,
  IONO_HEIGHT_KM: 300,
  hopDistance(elevationDeg){
    const θ = elevationDeg * Math.PI / 180;
    const R = this.EARTH_RADIUS_KM, h = this.IONO_HEIGHT_KM;
    const min = Math.sqrt((R + h) ** 2 - R ** 2) - R;
    const groundHalfAngle = Math.acos(R / (R + h)) * Math.cos(θ);
    return Math.max(0, 2 * R * groundHalfAngle);
  },
  estimateFoF2(isDaytime, sunspotNumber = 70){
    return isDaytime ? 0.5 * (1 + 0.01 * sunspotNumber) * 10 : 3;
  },
  mufForDistance(foF2, distanceKm){
    const x = Math.min(Math.max(distanceKm / 1000, 0), 1.2);
    return foF2 * (1 + 2.2 * x);
  },
  freeSpaceLoss(distanceKm, freqMHz){
    if (distanceKm <= 0) return 0;
    return 20 * Math.log10(distanceKm) + 20 * Math.log10(freqMHz) + 32.44;
  },
  wattsToDbm(w){ return 10 * Math.log10(w * 1000); },
  calculateReceivedPower({ txPowerW, txGainDbi, distanceKm, freqMHz, isDaytime, rxGainDbi = 0 }){
    const fspl = this.freeSpaceLoss(distanceKm, freqMHz);
    const abs = isDaytime ? 10 : 3;
    return this.wattsToDbm(txPowerW) + txGainDbi + rxGainDbi - fspl - abs;
  },
  isReachable(rxDbm, sensitivityDbm = -120){ return rxDbm >= sensitivityDbm; },
  coverageRadius({ freqMHz, txPowerW = 100, txGainDbi = 0, isDaytime = true, sunspotNumber = 70, rxSensitivityDbm = -120 }){
    const foF2 = this.estimateFoF2(isDaytime, sunspotNumber);
    let best = 0;
    for (let d = 50; d <= 5000; d += 25) {
      const muf = this.mufForDistance(foF2, d);
      if (freqMHz > muf) continue;
      const rx = this.calculateReceivedPower({ txPowerW, txGainDbi, distanceKm: d, freqMHz, isDaytime });
      if (this.isReachable(rx, rxSensitivityDbm)) best = d;
    }
    return { foF2, maxDistanceKm: best, minDistanceKm: best ? 50 : 0 };
  },
  calculateCoverage(params){
    const { lat, lon, freqMHz, txPowerW = 100, txGainDbi = 0, isDaytime = true, sunspotNumber = 70, rxSensitivityDbm = -120, azimuthSteps = 72 } = params;
    const base = this.coverageRadius({ freqMHz, txPowerW, txGainDbi, isDaytime, sunspotNumber, rxSensitivityDbm });
    const coveragePoints = [];
    for (let i = 0; i < azimuthSteps; i++) {
      const bearing = i * 360 / azimuthSteps;
      const wobble = 0.9 + 0.2 * Math.sin((i / azimuthSteps) * Math.PI * 2);
      const distanceKm = base.maxDistanceKm * wobble;
      const dest = (typeof Geo !== 'undefined') ? Geo.destinationPoint(lat, lon, bearing, distanceKm) : { lat, lon };
      coveragePoints.push({ bearing, distanceKm, lat: dest.lat, lon: dest.lon });
    }
    const distances = coveragePoints.map(p => p.distanceKm);
    return {
      txLocation: { lat, lon },
      frequency: freqMHz,
      coveragePoints,
      foF2: base.foF2,
      minDistanceKm: Math.min(...distances),
      maxDistanceKm: Math.max(...distances),
      params: { txPowerW, txGainDbi, isDaytime, sunspotNumber, rxSensitivityDbm }
    };
  }
};
globalThis.Propagation = Propagation;
if (typeof module !== 'undefined' && module.exports) module.exports = Propagation;
