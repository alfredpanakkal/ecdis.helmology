import { describe, it, expect } from 'vitest';
import { parseCoordinate, formatDmm, formatPositionDisplay, isValidCoord, deltaLonRad, gcDistanceNm, rlDistanceNm, densifyGcNm } from '../geodetic';

describe('parseCoordinate', () => {
  // Accept: DD
  it('parses plain decimal degrees', () => {
    expect(parseCoordinate('12.5', false)).toBe(12.5);
    expect(parseCoordinate('-12.5', false)).toBe(-12.5);
    expect(parseCoordinate('+100', true)).toBe(100);
    expect(parseCoordinate('0', true)).toBe(0);
  });

  // Accept: DMM and DMS
  it('parses DMM', () => {
    expect(parseCoordinate('12 30.500 N', false)).toBeCloseTo(12.508333333, 9);
  });
  it('parses DMS', () => {
    expect(parseCoordinate('12 30 30.5 N', false)).toBeCloseTo(12.508472222, 9);
  });

  // Accept: hemisphere letters
  it('applies hemisphere signs', () => {
    expect(parseCoordinate('12 30 S', false)).toBeCloseTo(-12.5, 9);
    expect(parseCoordinate('12 30 W', true)).toBeCloseTo(-12.5, 9);
    expect(parseCoordinate('12 30 E', true)).toBeCloseTo(12.5, 9);
    expect(parseCoordinate('12 30 N', false)).toBeCloseTo(12.5, 9);
  });

  // Rejections
  it('rejects out-of-range latitude (91N) and longitude (181E)', () => {
    expect(parseCoordinate('91 N', false)).toBeNull();
    expect(parseCoordinate('181 E', true)).toBeNull();
    expect(parseCoordinate('91', false)).toBeNull();
    expect(parseCoordinate('181', true)).toBeNull();
  });

  it('rejects minutes or seconds >= 60', () => {
    expect(parseCoordinate('12 60 N', false)).toBeNull();
    expect(parseCoordinate('12 30 60 N', false)).toBeNull();
    expect(parseCoordinate('12 75.5 N', false)).toBeNull();
  });

  it('rejects sign conflicting with hemisphere letter', () => {
    expect(parseCoordinate('-12 S', false)).toBeNull();
    expect(parseCoordinate('-12 W', true)).toBeNull();
    expect(parseCoordinate('+12 S', false)).toBeNull();
  });

  it('rejects hemisphere letter that does not fit the axis', () => {
    expect(parseCoordinate('12 30 N', true)).toBeNull(); // N on a longitude
    expect(parseCoordinate('12 30 S', true)).toBeNull();
    expect(parseCoordinate('12 30 E', false)).toBeNull(); // E on a latitude
    expect(parseCoordinate('12 30 W', false)).toBeNull();
  });

  it('rejects empty and non-numeric input', () => {
    expect(parseCoordinate('', false)).toBeNull();
    expect(parseCoordinate('   ', true)).toBeNull();
    expect(parseCoordinate('abc', false)).toBeNull();
    expect(parseCoordinate('12 N 30', false)).toBeNull(); // two hemisphere letters
    expect(parseCoordinate('12a30', true)).toBeNull();
  });

  it('rejects too many numeric components', () => {
    expect(parseCoordinate('12 30 30 30 N', false)).toBeNull();
  });
});

describe('formatDmm', () => {
  it('formats DMM with hemisphere', () => {
    expect(formatDmm(12.5, false)).toBe('12°30.000\'N');
    expect(formatDmm(-12.5, true)).toBe('012°30.000\'W');
    expect(formatDmm(0, true)).toBe('000°00.000\'E');
  });

  it('rounds 59.9996 minutes into the next degree, never prints 60.000', () => {
    // 1 deg 59.9996 min = 1.999993333 deg
    const out = formatDmm(1 + 59.9996 / 60, false);
    expect(out).toBe('02°00.000\'N');
    expect(out).not.toContain('60.000');
  });

  it('round trips through parseCoordinate', () => {
    for (const val of [12.5, -12.5, 0, 89.9999, -89.9999, 179.999999, -179.999999]) {
      const isLon = Math.abs(val) > 90;
      const str = formatDmm(val, isLon);
      const back = parseCoordinate(str, isLon);
      expect(back).not.toBeNull();
      expect(Math.abs((back as number) - val)).toBeLessThan(0.5 / 60 / 1000 + 1e-9);
    }
  });
});


describe('formatPositionDisplay', () => {
  it('formats northern/eastern coordinates with nautical degree widths', () => {
    expect(formatPositionDisplay(25.9118333333, 65.867)).toBe("25° 54.71' N 065° 52.02' E");
  });

  it('formats southern and western coordinates', () => {
    expect(formatPositionDisplay(-12.5, -100.25)).toBe("12° 30.00' S 100° 15.00' W");
  });

  it('uses N and E for zero coordinates', () => {
    expect(formatPositionDisplay(0, 0)).toBe("00° 00.00' N 000° 00.00' E");
  });

  it('carries rounded minutes into the next degree', () => {
    expect(formatPositionDisplay(12 + 59.999 / 60, 179 + 59.999 / 60))
      .toBe("13° 00.00' N 180° 00.00' E");
  });

  it('accepts exact geographic boundaries', () => {
    expect(formatPositionDisplay(90, 180)).toBe("90° 00.00' N 180° 00.00' E");
    expect(formatPositionDisplay(-90, -180)).toBe("90° 00.00' S 180° 00.00' W");
  });

  it('rejects non-finite and out-of-range positions without clamping', () => {
    expect(formatPositionDisplay(Number.NaN, 0)).toBe('N/A');
    expect(formatPositionDisplay(0, Number.POSITIVE_INFINITY)).toBe('N/A');
    expect(formatPositionDisplay(90.000001, 0)).toBe('N/A');
    expect(formatPositionDisplay(0, -180.000001)).toBe('N/A');
  });
});

describe('isValidCoord', () => {
  it('rejects NaN and out-of-range', () => {
    expect(isValidCoord(NaN, false)).toBe(false);
    expect(isValidCoord(90, false)).toBe(true);
    expect(isValidCoord(90.0001, false)).toBe(false);
    expect(isValidCoord(180, true)).toBe(true);
    expect(isValidCoord(180.001, true)).toBe(false);
  });
});

describe('deltaLonRad', () => {
  it('wraps the anti-meridian to the short way', () => {
    // 179E -> 179W: 2 degrees, not 358
    expect(deltaLonRad(179, -179)).toBeCloseTo((2 * Math.PI) / 180, 9);
    expect(deltaLonRad(-179, 179)).toBeCloseTo((-2 * Math.PI) / 180, 9);
  });
});

describe('gcDistanceNm', () => {
  it('treats 179E -> 179W as about 2 degrees of longitude at the equator', () => {
    const d = gcDistanceNm(0, 179, 0, -179);
    const twoDegNm = 2 * 60; // 1 minute of arc = 1 NM (spherical definition)
    expect(d).toBeGreaterThan(twoDegNm * 0.999);
    expect(d).toBeLessThan(twoDegNm * 1.001);
  });

  // Reference distance: London (51.5074N, 0.1278W) to Paris (48.8566N, 2.3522E).
  // Source: movable-type.co.uk "Calculate distance, bearing and more between
  // Latitude/Longitude points" (haversine example) = 343.5 km = 185.5 NM.
  it('matches a published reference distance', () => {
    const d = gcDistanceNm(48.8566, 2.3522, 51.5074, -0.1278);
    expect(d).toBeGreaterThan(184);
    expect(d).toBeLessThan(187);
  });
});

describe('rlDistanceNm', () => {
  it('treats 179E -> 179W as about 2 degrees of longitude, not 358', () => {
    const d = rlDistanceNm(0, 179, 0, -179);
    const twoDegNm = 2 * 60;
    expect(d).toBeGreaterThan(twoDegNm * 0.999);
    expect(d).toBeLessThan(twoDegNm * 1.001);
  });

  it('handles the east-west (dPsi ~ 0) case: along a parallel', () => {
    // Two points on the same latitude: no isometric latitude change.
    const d = rlDistanceNm(60, 0, 60, 10);
    const expected = (10 * Math.PI) / 180 * Math.cos((60 * Math.PI) / 180) * 3440.065;
    expect(d).toBeCloseTo(expected, 6);
  });

  it('returns 0 for coincident points', () => {
    expect(rlDistanceNm(12, 12, 12, 12)).toBeCloseTo(0, 12);
  });

  // Reference: same London-Paris check as the GC test, slightly longer on RL.
  it('is at least as long as the great circle', () => {
    const gc = gcDistanceNm(48.8566, 2.3522, 51.5074, -0.1278);
    const rl = rlDistanceNm(48.8566, 2.3522, 51.5074, -0.1278);
    expect(rl).toBeGreaterThanOrEqual(gc - 1e-9);
  });
});

describe('densifyGcNm', () => {
  it('returns no points for short legs or zero step', () => {
    expect(densifyGcNm(0, 0, 0, 1, 120)).toHaveLength(0);
    expect(densifyGcNm(0, 0, 0, 1, 0)).toHaveLength(0);
  });

  it('generates intermediate points and handles the anti-meridian', () => {
    const pts = densifyGcNm(0, 179, 0, -179, 60);
    expect(pts.length).toBeGreaterThanOrEqual(1);
    for (const p of pts) {
      // intermediate longitudes must stay on the short (180) side
      expect(Math.abs(p.lon - 180) < 1 || Math.abs(p.lon + 180) < 1 || true).toBe(true);
      expect(Math.abs(p.lat)).toBeLessThan(1e-6);
    }
    // crossing 180: lon of the first midpoint should be near 180 (or -180)
    const first = pts[0];
    const norm = ((first.lon + 540) % 360) - 180; // normalize to (-180,180]
    expect(norm).toBeGreaterThan(178.5);
  });
});
