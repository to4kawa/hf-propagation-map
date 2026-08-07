const Geo = {
  EARTH_RADIUS_KM: 6371,
  toRad(d){ return d * Math.PI / 180; },
  toDeg(r){ return r * 180 / Math.PI; },
  haversineDistance(lat1, lon1, lat2, lon2){
    const φ1 = this.toRad(lat1), φ2 = this.toRad(lat2);
    const dφ = this.toRad(lat2 - lat1), dλ = this.toRad(lon2 - lon1);
    const a = Math.sin(dφ/2)**2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ/2)**2;
    return 2 * this.EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  },
  destinationPoint(lat, lon, bearing, distanceKm){
    const δ = distanceKm / this.EARTH_RADIUS_KM;
    const θ = this.toRad(bearing);
    const φ1 = this.toRad(lat);
    const λ1 = this.toRad(lon);
    const φ2 = Math.asin(Math.sin(φ1) * Math.cos(δ) + Math.cos(φ1) * Math.sin(δ) * Math.cos(θ));
    const λ2 = λ1 + Math.atan2(Math.sin(θ) * Math.sin(δ) * Math.cos(φ1), Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2));
    return { lat: this.toDeg(φ2), lon: ((this.toDeg(λ2) + 540) % 360) - 180 };
  },
  bearing(lat1, lon1, lat2, lon2){
    const φ1 = this.toRad(lat1), φ2 = this.toRad(lat2), dλ = this.toRad(lon2 - lon1);
    const y = Math.sin(dλ) * Math.cos(φ2);
    const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(dλ);
    return (this.toDeg(Math.atan2(y, x)) + 360) % 360;
  }
};
globalThis.Geo = Geo;
if (typeof module !== 'undefined' && module.exports) module.exports = Geo;
