// Geodetic engine. Pure math, no DOM.
// Spherical earth model: fine for a converter, not survey-grade.

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const EARTH_RADIUS_NM = 3440.065; // spherical approximation, do not use for surveying

export function isValidCoord(val: number, isLon: boolean): boolean {
  return Number.isFinite(val) && Math.abs(val) <= (isLon ? 180 : 90);
}

export function deltaLonRad(lon1Deg: number, lon2Deg: number): number {
  let dLon = (lon2Deg - lon1Deg) * DEG_TO_RAD;
  if (dLon > Math.PI) dLon -= 2 * Math.PI;
  if (dLon < -Math.PI) dLon += 2 * Math.PI;
  return dLon;
}

/**
 * Parse a coordinate string as decimal degrees, DMM or DMS.
 * Returns null for anything invalid. Never clamps, never guesses.
 *
 * Accepts: "12.5", "-12.5", "12 30.500N", "12-30-30.5S", "012°30'30.5\"E".
 * Rejects: |lat| > 90 or |lon| > 180; minutes or seconds >= 60; a sign
 * conflicting with the hemisphere letter ("-12S"); a hemisphere letter that
 * does not fit the axis (N/S on longitude, E/W on latitude); empty or
 * non-numeric input.
 */
export function parseCoordinate(raw: string, isLon: boolean): number | null {
  const s = raw.trim().toUpperCase();
  if (!s) return null;

  // Plain decimal degrees (optionally signed). No hemisphere letter present.
  if (/^[+-]?\d+(\.\d+)?$/.test(s)) {
    const val = Number(s);
    return isValidCoord(val, isLon) ? val : null;
  }

  // Hemisphere-aware forms.
  const hemiMatch = s.match(/[NSEW]/g);
  if (!hemiMatch) return null; // non-numeric garbage without hemisphere: reject
  if (hemiMatch.length > 1) return null; // ambiguous: more than one hemisphere letter
  const hemi = hemiMatch[0];
  // The hemisphere letter must sit at the start or the end of the string,
  // otherwise the format is ambiguous ("12 N 30").
  const hemiIdx = s.indexOf(hemi);
  if (hemiIdx !== 0 && hemiIdx !== s.length - 1) return null;

  const validHemi = isLon ? (hemi === 'E' || hemi === 'W') : (hemi === 'N' || hemi === 'S');
  if (!validHemi) return null; // hemisphere letter does not fit the axis

  const negativeHemi = hemi === 'S' || hemi === 'W';
  if (s.startsWith('-') || s.startsWith('+')) return null; // explicit sign conflicts with a hemisphere letter ("-12S", "+12S")

  const nums = s.match(/\d+(\.\d+)?/g);
  if (!nums || nums.length === 0) return null;

  const deg = Number(nums[0]);
  let minutes = 0;
  let seconds = 0;
  if (nums.length === 2) {
    minutes = Number(nums[1]);
  } else if (nums.length >= 3) {
    minutes = Number(nums[1]);
    seconds = Number(nums[2]);
  }
  if (nums.length > 3) return null; // too many components
  if (!Number.isFinite(deg) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  if (minutes >= 60 || seconds >= 60 || minutes < 0 || seconds < 0) return null;

  const dd = deg + minutes / 60 + seconds / 3600;
  const result = negativeHemi ? -dd : dd;
  return isValidCoord(result, isLon) ? result : null;
}

/**
 * Format as DDD°MM.mmm'(E/W) or DD°MM.mmm'(N/S).
 * Rounding carries into degrees: 59.9996 minutes prints as 00.000 of the
 * next degree, never as an invalid 60.000.
 */
export function formatDmm(dd: number, isLon: boolean): string {
  const hemi = isLon ? (dd >= 0 ? 'E' : 'W') : (dd >= 0 ? 'N' : 'S');
  const abs = Math.abs(dd);
  let deg = Math.floor(abs);
  let min = (abs - deg) * 60;
  const scale = 1000; // 3 decimal places on minutes
  const rounded = Math.round(min * scale);
  if (rounded >= 60 * scale) {
    deg += 1;
    min = 0;
  } else {
    min = rounded / scale;
  }
  const degStr = String(deg).padStart(isLon ? 3 : 2, '0');
  const minStr = min.toFixed(3).padStart(6, '0');
  return `${degStr}°${minStr}'${hemi}`;
}


/**
 * Format a validated geographic position as nautical degrees and decimal
 * minutes, e.g. 25° 54.71' N 065° 52.02' E.
 *
 * Invalid values are reported as N/A. Coordinates are never clamped,
 * normalised or inferred.
 */
export function formatPositionDisplay(lat: number, lon: number): string {
  if (!isValidCoord(lat, false) || !isValidCoord(lon, true)) return 'N/A';

  const format = (
    value: number,
    degreeWidth: number,
    positiveHemisphere: string,
    negativeHemisphere: string,
  ): string => {
    const absolute = Math.abs(value);
    let degrees = Math.floor(absolute);
    let minutes = Math.round((absolute - degrees) * 60 * 100) / 100;

    // Carry rounded 60.00 minutes into the next degree.
    if (minutes >= 60) {
      degrees += 1;
      minutes = 0;
    }

    const degreeText = String(degrees).padStart(degreeWidth, '0');
    const minuteText = minutes.toFixed(2).padStart(5, '0');
    const hemisphere = value >= 0 ? positiveHemisphere : negativeHemisphere;
    return `${degreeText}° ${minuteText}' ${hemisphere}`;
  };

  return `${format(lat, 2, 'N', 'S')} ${format(lon, 3, 'E', 'W')}`;
}

export function gcDistanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = (lat2 - lat1) * DEG_TO_RAD;
  const dLam = deltaLonRad(lon1, lon2);
  const a =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLam / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/**
 * Rhumb-line (loxodrome) distance on a sphere.
 * - Anti-meridian: deltaLonRad wraps the longitude difference into (-180, 180],
 *   so 179E to 179W is 2 degrees of longitude, not 358.
 * - East-west legs (dPsi ~ 0, e.g. along a parallel): q falls back to
 *   cos(phi1) so the parallel length is used instead of dividing by zero.
 * - Coincident points (dPhi = 0 and dLam = 0) return 0.
 */
export function rlDistanceNm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dPhi = phi2 - phi1;
  const dLam = deltaLonRad(lon1, lon2);
  const dPsi = Math.log(
    Math.tan(Math.PI / 4 + phi2 / 2) / Math.tan(Math.PI / 4 + phi1 / 2),
  );
  const q = Math.abs(dPsi) > 1e-12 ? dPhi / dPsi : Math.cos(phi1);
  return Math.hypot(dPhi, q * dLam) * EARTH_RADIUS_NM;
}

/**
 * Densify a great-circle leg into intermediate points (excluding endpoints).
 * Generated points are returned separately from the original waypoints.
 * Handles the anti-meridian by interpolating in unit-vector space.
 */
export function densifyGcNm(
  lat1: number, lon1: number, lat2: number, lon2: number, stepNm: number,
): Array<{ lat: number; lon: number }> {
  const total = gcDistanceNm(lat1, lon1, lat2, lon2);
  if (!(stepNm > 0) || total <= stepNm) return [];
  const n = Math.ceil(total / stepNm) - 1;
  const toVec = (lat: number, lon: number): [number, number, number] => {
    const phi = lat * DEG_TO_RAD;
    const lam = lon * DEG_TO_RAD;
    return [Math.cos(phi) * Math.cos(lam), Math.cos(phi) * Math.sin(lam), Math.sin(phi)];
  };
  const [x1, y1, z1] = toVec(lat1, lon1);
  const [x2, y2, z2] = toVec(lat2, lon2);
  const dot = x1 * x2 + y1 * y2 + z1 * z2;
  const omega = Math.acos(Math.min(1, Math.max(-1, dot)));
  const points: Array<{ lat: number; lon: number }> = [];
  for (let i = 1; i <= n; i++) {
    const f = i / (n + 1);
    const sinOmega = Math.sin(omega);
    let x: number, y: number, z: number;
    if (sinOmega < 1e-12) {
      x = x1 + (x2 - x1) * f;
      y = y1 + (y2 - y1) * f;
      z = z1 + (z2 - z1) * f;
    } else {
      const a = Math.sin((1 - f) * omega) / sinOmega;
      const b = Math.sin(f * omega) / sinOmega;
      x = a * x1 + b * x2;
      y = a * y1 + b * y2;
      z = a * z1 + b * z2;
    }
    const lat = Math.atan2(z, Math.hypot(x, y)) * RAD_TO_DEG;
    const lon = Math.atan2(y, x) * RAD_TO_DEG;
    points.push({ lat, lon });
  }
  return points;
}
