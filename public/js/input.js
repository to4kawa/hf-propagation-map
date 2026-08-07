/**
 * Coordinate / form value parsing for HF map UI.
 * Google Maps pastes often have >6 decimal places and may include "lat, lon".
 */
const Input = {
  /** Round to 6 decimal places (~0.1 m); enough for HF ±50 km model. */
  ROUND_DP: 6,

  clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  },

  round(n, dp = this.ROUND_DP) {
    if (!Number.isFinite(n)) return NaN;
    const f = 10 ** dp;
    return Math.round(n * f) / f;
  },

  /**
   * Parse a single numeric field. Accepts spaces, full-width digits-ish via Number,
   * and comma as decimal separator when there is only one comma and no dot.
   */
  parseNumber(raw) {
    if (raw == null) return NaN;
    let s = String(raw).trim();
    if (!s) return NaN;
    // full-width digits / minus / dot
    s = s.replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0));
    s = s.replace(/[−－]/g, '-').replace(/．/g, '.');
    // European decimal: "45,41896" without a dot
    if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
    const n = Number(s);
    return Number.isFinite(n) ? n : NaN;
  },

  /**
   * Parse lat or "lat, lon" / "lat lon" paste from Google Maps.
   * Returns { lat, lon } when pair detected, else { lat } or { lon } by kind.
   */
  parseLatLonField(raw, kind /* 'lat' | 'lon' */) {
    if (raw == null) return {};
    let s = String(raw).trim();
    if (!s) return {};

    // Pair: "45.41896, 141.66739" or tab-separated
    const pair = s.match(
      /^\s*([+-]?\d+(?:[.,]\d+)?)\s*[,，\t/\s]\s*([+-]?\d+(?:[.,]\d+)?)\s*$/
    );
    if (pair) {
      const a = this.parseNumber(pair[1]);
      const b = this.parseNumber(pair[2]);
      if (Number.isFinite(a) && Number.isFinite(b)) {
        // Heuristic: |first|<=90 and |second|>90 => lat,lon; if both <=90 prefer lat,lon order
        if (Math.abs(a) <= 90 && Math.abs(b) <= 180) {
          return { lat: this.normalizeLat(a), lon: this.normalizeLon(b) };
        }
      }
    }

    const n = this.parseNumber(s);
    if (!Number.isFinite(n)) return {};
    if (kind === 'lat') return { lat: this.normalizeLat(n) };
    return { lon: this.normalizeLon(n) };
  },

  normalizeLat(lat) {
    return this.round(this.clamp(lat, -90, 90));
  },

  normalizeLon(lon) {
    // wrap to [-180, 180]
    let x = lon;
    if (!Number.isFinite(x)) return NaN;
    x = ((((x + 180) % 360) + 360) % 360) - 180;
    return this.round(x);
  },

  /**
   * Read site i fields; supports pasting pair into either lat or lon box.
   * Writes normalized values back into the inputs.
   * @returns {{ lat: number, lon: number, freqMHz: number } | null}
   */
  readSite(i) {
    const latEl = document.getElementById(`lat${i}`);
    const lonEl = document.getElementById(`lon${i}`);
    const freqEl = document.getElementById(`freq${i}`);
    if (!latEl || !lonEl || !freqEl) return null;

    let lat;
    let lon;

    const fromLat = this.parseLatLonField(latEl.value, 'lat');
    const fromLon = this.parseLatLonField(lonEl.value, 'lon');

    if (fromLat.lat != null && fromLat.lon != null) {
      lat = fromLat.lat;
      lon = fromLat.lon;
    } else if (fromLon.lat != null && fromLon.lon != null) {
      lat = fromLon.lat;
      lon = fromLon.lon;
    } else {
      lat = fromLat.lat;
      lon = fromLon.lon;
    }

    let freqMHz = this.parseNumber(freqEl.value);
    if (Number.isFinite(freqMHz)) {
      freqMHz = this.round(this.clamp(freqMHz, 3, 30), 3);
    }

    if (![lat, lon, freqMHz].every(Number.isFinite)) return null;

    // Reflect normalized values (drops excess Google Maps digits; fixes step noise)
    latEl.value = String(lat);
    lonEl.value = String(lon);
    freqEl.value = String(freqMHz);

    return { lat, lon, freqMHz };
  },
};

globalThis.Input = Input;
