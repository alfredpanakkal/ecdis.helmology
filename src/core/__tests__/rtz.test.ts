import { describe, it, expect } from 'vitest';
import { parseRtz } from '../parsers/rtz';
import { writeRtz } from '../writers/rtz';
import { validateRoute } from '../validator';
import { zipSync } from 'fflate';
import { parseRtzp } from '../rtzp';
import type { Route, Waypoint } from '../model';

const sampleRtz = `<?xml version="1.0" encoding="UTF-8"?>
<route version="1.2">
  <routeInfo routeName="Test Route" routeAuthor="Alfred" />
  <waypoints>
    <waypoint id="1" name="007">
      <position lat="12.500000" lon="-45.250000" />
      <leg geometryType="Orthodrome" portsideXTD="0.2" starboardXTD="0.2" speedMin="5" speedMax="15" />
      <schedule eta="2026-12-01T10:00:00Z" />
    </waypoint>
    <waypoint id="2" name="WP2">
      <position lat="13.000000" lon="-45.000000" />
      <leg geometryType="Loxodrome" radius="0.5" />
    </waypoint>
  </waypoints>
</route>`;

describe('parseRtz', () => {
  it('parses waypoints, keeps "007" as a string', () => {
    const { route, warnings } = parseRtz(sampleRtz);
    expect(route.waypoints).toHaveLength(2);
    expect(route.waypoints[0].name).toBe('007');
    expect(route.waypoints[0].leg?.geometry).toBe('Orthodrome');
    expect(route.waypoints[0].leg?.geometrySource).toBe('explicit');
    expect(route.waypoints[0].leg?.portsideXtdNm).toBeCloseTo(0.2);
    expect(route.waypoints[0].etaIso).toBe('2026-12-01T10:00:00Z');
    expect(warnings).toHaveLength(0);
  });

  it('flags missing geometryType as inferred with a warning, never silently defaults', () => {
    const xml = sampleRtz.replace('<leg geometryType="Orthodrome" portsideXTD="0.2" starboardXTD="0.2" speedMin="5" speedMax="15" />', '<leg />');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[0].leg?.geometrySource).toBe('inferred');
    expect(warnings.some((w) => w.code === 'GEOMETRY_INFERRED' && w.waypointIndex === 0)).toBe(true);
  });

  it('flags out-of-range coordinates as errors, never clamps', () => {
    const xml = sampleRtz.replace('lat="13.000000"', 'lat="91.000000"');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].lat).toBe(91); // flagged, untouched
    expect(warnings.some((w) => w.code === 'INVALID_COORD' && w.severity === 'error')).toBe(true);
  });

  it('flags non-numeric coordinates as errors', () => {
    const xml = sampleRtz.replace('lon="-45.000000"', 'lon="abc"');
    const { warnings } = parseRtz(xml);
    expect(warnings.some((w) => w.code === 'INVALID_COORD')).toBe(true);
  });
});

describe('writeRtz round trip', () => {
  const baseWp: Waypoint = {
    id: 1, name: '007', lat: 12.5, lon: -45.25, turnRadiusNm: 0.5,
    leg: { geometry: 'Orthodrome', geometrySource: 'explicit', portsideXtdNm: 0.2, starboardXtdNm: 0.2, speedMinKn: 5, speedMaxKn: 15 },
    etaIso: '2026-12-01T10:00:00Z',
  };

  it('has zero coordinate drift and preserves XTD, radius, geometry (v1.2)', () => {
    const route: Route = { meta: { routeName: 'RT', sourceFormat: 'rtz' }, waypoints: [baseWp, { ...baseWp, id: 2, name: 'WP2', lat: 13, lon: -45, leg: { ...baseWp.leg!, geometry: 'Loxodrome' } }] };
    const w = writeRtz(route, '1.2');
    const xml = new TextDecoder().decode(w.bytes);
    const parsed = parseRtz(xml);
    expect(parsed.warnings.some((x) => x.severity === 'error')).toBe(false);
    for (let i = 0; i < route.waypoints.length; i++) {
      const orig = route.waypoints[i];
      const back = parsed.route.waypoints[i];
      expect(back.lat).toBeCloseTo(orig.lat, 6);
      expect(back.lon).toBeCloseTo(orig.lon, 6);
      expect(back.name).toBe(orig.name);
      expect(back.turnRadiusNm).toBe(orig.turnRadiusNm);
      expect(back.leg?.geometry).toBe(orig.leg?.geometry);
      expect(back.leg?.portsideXtdNm).toBe(orig.leg?.portsideXtdNm);
      expect(back.leg?.starboardXtdNm).toBe(orig.leg?.starboardXtdNm);
      expect(back.leg?.speedMinKn).toBe(orig.leg?.speedMinKn);
      expect(back.leg?.speedMaxKn).toBe(orig.leg?.speedMaxKn);
      expect(back.etaIso).toBe(orig.etaIso);
    }
  });

  it('warns when v1.0 drops the ETA', () => {
    const route: Route = { meta: { routeName: 'RT', sourceFormat: 'rtz' }, waypoints: [baseWp] };
    const w = writeRtz(route, '1.0');
    expect(w.warnings.some((x) => x.code === 'FIELD_DROPPED' && x.field === 'etaIso')).toBe(true);
  });

  it('round trip passes validation cleanly', () => {
    const route: Route = { meta: { routeName: 'RT', sourceFormat: 'rtz' }, waypoints: [baseWp, { ...baseWp, id: 2, name: 'WP2', lat: 13, lon: -45 }] };
    const w = writeRtz(route, '1.2');
    const parsed = parseRtz(new TextDecoder().decode(w.bytes));
    expect(validateRoute(parsed.route)).toHaveLength(0);
  });
});

describe('parseRtzp', () => {
  it('parses a container holding exactly one .rtz', () => {
    const zip = zipSync({ 'route.rtz': new TextEncoder().encode(sampleRtz) });
    const { route } = parseRtzp(zip);
    expect(route.meta.routeName).toBe('Test Route');
    expect(route.meta.sourceFormat).toBe('rtzp');
  });

  it('rejects a container with no .rtz', () => {
    const zip = zipSync({ 'readme.txt': new TextEncoder().encode('hi') });
    expect(() => parseRtzp(zip)).toThrow(/no \.rtz/);
  });

  it('rejects a container with two .rtz files', () => {
    const zip = zipSync({
      'a.rtz': new TextEncoder().encode(sampleRtz),
      'b.rtz': new TextEncoder().encode(sampleRtz),
    });
    expect(() => parseRtzp(zip)).toThrow(/exactly one/);
  });

  it('rejects an RTZ entry whose streamed output exceeds the limit', () => {
    const oversized = new TextEncoder().encode('x'.repeat(10 * 1024 * 1024 + 1));
    const zip = zipSync({ 'route.rtz': oversized });
    expect(() => parseRtzp(zip)).toThrow(/unzipped size limit/);
  });

  it('rejects archives with excessive entry counts', () => {
    const entries = Object.fromEntries(
      Array.from({ length: 101 }, (_, i) => [`file-${i}.txt`, new Uint8Array([1])]),
    );
    const zip = zipSync(entries);
    expect(() => parseRtzp(zip)).toThrow(/too many entries/);
  });

  it('rejects unsafe paths', () => {
    const zip = zipSync({ '../evil.rtz': new TextEncoder().encode(sampleRtz) });
    expect(() => parseRtzp(zip)).toThrow(/unsafe path/);
  });
});
