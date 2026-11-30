import { describe, it, expect } from 'vitest';
import { validateRoute } from '../validator';
import type { Route, Waypoint } from '../model';

const wp = (over: Partial<Waypoint> = {}): Waypoint => ({
  id: 1,
  name: 'WP1',
  lat: 10,
  lon: 10,
  leg: { geometry: 'Loxodrome', geometrySource: 'explicit' },
  ...over,
});

const route = (waypoints: Waypoint[]): Route => ({
  meta: { routeName: 'Test', sourceFormat: 'rtz' },
  waypoints,
});

describe('validateRoute', () => {
  it('errors on fewer than 2 waypoints', () => {
    const w = validateRoute(route([wp()]));
    expect(w.some((x) => x.code === 'TOO_FEW_WAYPOINTS' && x.severity === 'error')).toBe(true);
  });

  it('errors on out-of-range latitude and never corrects it', () => {
    const r = route([wp({ lat: 91 }), wp()]);
    const w = validateRoute(r);
    const found = w.find((x) => x.code === 'LAT_OUT_OF_RANGE');
    expect(found?.severity).toBe('error');
    expect(r.waypoints[0].lat).toBe(91); // untouched
  });

  it('errors on NaN coordinates', () => {
    const w = validateRoute(route([wp({ lat: NaN, lon: NaN }), wp()]));
    expect(w.some((x) => x.code === 'LAT_OUT_OF_RANGE')).toBe(true);
    expect(w.some((x) => x.code === 'LON_OUT_OF_RANGE')).toBe(true);
  });

  it('errors on negative turn radius and negative XTD', () => {
    const w = validateRoute(route([
      wp({ turnRadiusNm: -1, leg: { geometry: 'Loxodrome', geometrySource: 'explicit', portsideXtdNm: -2, starboardXtdNm: -3 } }),
      wp(),
    ]));
    expect(w.some((x) => x.code === 'NEGATIVE_TURN_RADIUS')).toBe(true);
    expect(w.filter((x) => x.code === 'NEGATIVE_XTD')).toHaveLength(2);
  });

  it('errors on speedMin > speedMax', () => {
    const w = validateRoute(route([
      wp({ leg: { geometry: 'Loxodrome', geometrySource: 'explicit', speedMinKn: 20, speedMaxKn: 10 } }),
      wp(),
    ]));
    expect(w.some((x) => x.code === 'SPEED_RANGE_INVERTED')).toBe(true);
  });

  it('warns on consecutive duplicate positions', () => {
    const w = validateRoute(route([wp(), wp({ id: 2, name: 'WP2' })]));
    const found = w.find((x) => x.code === 'DUPLICATE_POSITION');
    expect(found?.severity).toBe('warning');
    expect(found?.waypointIndex).toBe(1);
  });

  it('returns no warnings for a clean route', () => {
    const w = validateRoute(route([wp(), wp({ id: 2, name: 'WP2', lat: 20, lon: 20 })]));
    expect(w).toHaveLength(0);
  });
});
