import { describe, it, expect } from 'vitest';
import { parseFuruno } from '../parsers/furuno';
import { parseJrc } from '../parsers/jrc';
import { writeGpx } from '../writers/gpx';
import { writeKml } from '../writers/kml';
import { writeCsv, writeFuruno } from '../writers/csv';
import type { Route } from '../model';

const route: Route = {
  meta: { routeName: 'T<R', sourceFormat: 'rtz' },
  waypoints: [
    { id: 1, name: 'WP&1', lat: 12.5, lon: -45.25, turnRadiusNm: 0.5, etaIso: '2026-12-01T10:00:00Z',
      leg: { geometry: 'Orthodrome', geometrySource: 'explicit', portsideXtdNm: 0.2, starboardXtdNm: 0.2, speedMinKn: 5, speedMaxKn: 15 } },
    { id: 2, name: 'WP2', lat: 13, lon: -45, leg: { geometry: 'Loxodrome', geometrySource: 'explicit' } },
  ],
};

describe('parseFuruno (UNVERIFIED layout)', () => {
  const csv = 'No,Name,Lat,Long,XTD Port,XTD Stbd,Turn Radius,Speed Min,Speed Max,Geometry\n1,WP1,12 30.000N,045 15.000W,0.2,0.2,0.5,5,15,GC\n2,WP2,13,045.0W,,, ,,,RL\n';
  it('parses coordinates through parseCoordinate and flags unverified', () => {
    const { route: r, warnings, unverified } = parseFuruno(csv);
    expect(unverified).toBe(true);
    expect(warnings.some((w) => w.code === 'PARSER_UNVERIFIED')).toBe(true);
    expect(r.waypoints[0].lat).toBeCloseTo(12.5, 6);
    expect(r.waypoints[0].lon).toBeCloseTo(-45.25, 6);
    expect(r.waypoints[0].leg?.geometry).toBe('Orthodrome');
  });
  it('flags invalid coordinates as errors, never clamps', () => {
    const bad = 'No,Name,Lat,Long\n1,WP1,91N,181E\n';
    const { warnings } = parseFuruno(bad);
    expect(warnings.some((w) => w.code === 'INVALID_COORD' && w.severity === 'error')).toBe(true);
  });
});

describe('parseJrc (UNVERIFIED layout)', () => {
  const csv = 'WP,Name,Latitude,Longitude,Geometry\n1,WP1,12 30.000N,045 15.000W,RL\n2,WP2,13,-45,GC\n';
  it('parses and flags unverified', () => {
    const { route: r, warnings, unverified } = parseJrc(csv);
    expect(unverified).toBe(true);
    expect(warnings.some((w) => w.code === 'PARSER_UNVERIFIED')).toBe(true);
    expect(r.waypoints[0].lat).toBeCloseTo(12.5, 6);
  });
});

describe('writers warn on dropped fields and escape XML', () => {
  it('reports planned speed and Loxodrome loss in GPX/KML', () => {
    const source: Route = {
      meta: { routeName: 'R', author: 'Bridge team', sourceFormat: 'rtz' },
      waypoints: [{
        id: 7, revision: 2, name: 'WP7', lat: 1, lon: 2,
        leg: { geometry: 'Loxodrome', geometrySource: 'explicit', plannedSpeedKn: 8 },
      }],
    };
    const gpx = writeGpx(source);
    const kml = writeKml(source);
    for (const result of [gpx, kml]) {
      const message = result.warnings.map((warning) => warning.message).join(' ');
      expect(message).toContain('planned speed');
      expect(message).toContain('leg geometry');
      expect(message).toContain('waypoint revision');
      expect(message).toContain('route author');
    }
  });

  it('reports only the fields actually dropped by generic CSV', () => {
    const source: Route = {
      meta: { routeName: 'R', sourceFormat: 'rtz' },
      waypoints: [{
        id: 1, name: 'WP1', lat: 1, lon: 2,
        leg: { geometry: 'Loxodrome', plannedSpeedKn: 8 },
      }],
    };
    const warning = writeCsv(source).warnings[0];
    expect(warning.message).toContain('planned speed');
    expect(warning.message).toContain('leg geometry');
    expect(warning.message).not.toContain('turn radius');
  });

  it('warns when Furuno CSV drops ETA, planned speed, revision and author', () => {
    const source: Route = {
      meta: { routeName: 'R', author: 'Bridge team', sourceFormat: 'rtz' },
      waypoints: [{
        id: 1, revision: 3, name: 'WP1', lat: 1, lon: 2,
        etaIso: '2026-12-01T10:00:00Z',
        leg: { geometry: 'Loxodrome', plannedSpeedKn: 8 },
      }],
    };
    const warningText = writeFuruno(source).warnings.map((warning) => warning.message).join(' ');
    expect(warningText).toContain('ETA');
    expect(warningText).toContain('planned speed');
    expect(warningText).toContain('waypoint revision');
    expect(warningText).toContain('route author');
  });

  it('does not invent Loxodrome when a Furuno export has no leg geometry', () => {
    const source: Route = {
      meta: { routeName: 'R', sourceFormat: 'rtz' },
      waypoints: [{ id: 1, name: 'WP1', lat: 1, lon: 2 }],
    };
    const line = new TextDecoder().decode(writeFuruno(source).bytes).split('\\n')[1];
    expect(line.split(',')[9]).toBe('');
  });

  it('gpx drops XTD/radius/speed/ETA/GC and escapes names', () => {
    const w = writeGpx(route);
    const xml = new TextDecoder().decode(w.bytes);
    expect(w.warnings.filter((x) => x.code === 'FIELD_DROPPED')).toHaveLength(1);
    expect(xml).toContain('WP&amp;1');
    expect(xml).toContain('T&lt;R');
    expect(xml).not.toContain('2026-12-01');
  });
  it('kml drops fields and escapes names', () => {
    const w = writeKml(route);
    const xml = new TextDecoder().decode(w.bytes);
    expect(w.warnings.some((x) => x.code === 'FIELD_DROPPED')).toBe(true);
    expect(xml).toContain('WP&amp;1');
  });
  it('csv drops fields with a warning', () => {
    const w = writeCsv(route);
    expect(w.warnings.some((x) => x.code === 'FIELD_DROPPED')).toBe(true);
    expect(new TextDecoder().decode(w.bytes).split('\n')).toHaveLength(3);
  });
  it('furuno writer flags unverified and keeps structured fields', () => {
    const w = writeFuruno(route);
    expect(w.unverified).toBe(true);
    const lines = new TextDecoder().decode(w.bytes).split('\n');
    expect(lines[1]).toContain('12.50000N');
    expect(lines[1]).toContain('045.25000W');
  });
});
