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
    { id: 2, name: 'WP2', lat: 13, lon: -45 },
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


const optionalNumericFields = [
  { header: 'XTD Port', field: 'portsideXtdNm' },
  { header: 'XTD Stbd', field: 'starboardXtdNm' },
  { header: 'Turn Radius', field: 'turnRadiusNm' },
  { header: 'Speed Min', field: 'speedMinKn' },
  { header: 'Speed Max', field: 'speedMaxKn' },
] as const;

function optionalNumberInput(
  format: 'furuno' | 'jrc',
  values: string[],
  includeOptionalColumns = true,
): string {
  const optionalHeaders = includeOptionalColumns
    ? optionalNumericFields.map(({ header }) => header)
    : [];
  const headers = format === 'furuno'
    ? ['No', 'Name', 'Lat', 'Long', ...optionalHeaders, 'Geometry']
    : ['WP', 'Name', 'Latitude', 'Longitude', 'Geometry', ...optionalHeaders];
  const row = format === 'furuno'
    ? ['1', 'WP1', '12', '-45', ...(includeOptionalColumns ? values : []), 'RL']
    : ['1', 'WP1', '12', '-45', 'RL', ...(includeOptionalColumns ? values : [])];
  return `${headers.join(',')}\n${row.join(',')}\n`;
}

describe('optional numeric fields in manufacturer parsers', () => {
  for (const format of ['furuno', 'jrc'] as const) {
    const parse = format === 'furuno' ? parseFuruno : parseJrc;

    it(`${format} warns for malformed and non-finite optional numeric values`, () => {
      const invalidValues = ['not-a-number', 'Infinity', 'NaN', 'invalid', '-Infinity'];
      const { route: parsed, warnings } = parse(optionalNumberInput(format, invalidValues));
      const numericWarnings = warnings.filter((warning) => warning.code === 'INVALID_OPTIONAL_NUMBER');

      expect(numericWarnings).toHaveLength(optionalNumericFields.length);
      expect(numericWarnings.map((warning) => warning.field).sort()).toEqual(
        optionalNumericFields.map(({ field }) => field).sort(),
      );
      expect(numericWarnings.every((warning) =>
        warning.severity === 'warning' && warning.waypointIndex === 0,
      )).toBe(true);
      expect(optionalNumericFields.every(({ field }) => {
        const waypoint = parsed.waypoints[0];
        return field === 'turnRadiusNm'
          ? waypoint.turnRadiusNm === undefined
          : waypoint.leg?.[field] === undefined;
      })).toBe(true);
    });

    it(`${format} preserves valid zero values without numeric warnings`, () => {
      const { route: parsed, warnings } = parse(optionalNumberInput(format, ['0', '0', '0', '0', '0']));
      const waypoint = parsed.waypoints[0];

      expect(waypoint.turnRadiusNm).toBe(0);
      expect(waypoint.leg?.portsideXtdNm).toBe(0);
      expect(waypoint.leg?.starboardXtdNm).toBe(0);
      expect(waypoint.leg?.speedMinKn).toBe(0);
      expect(waypoint.leg?.speedMaxKn).toBe(0);
      expect(warnings.some((warning) => warning.code === 'INVALID_OPTIONAL_NUMBER')).toBe(false);
    });

    it(`${format} treats blank, absent, and truncated optional values as missing`, () => {
      const blank = parse(optionalNumberInput(format, ['', '', '', '', '']));
      const absent = parse(optionalNumberInput(format, [], false));
      const truncated = parse(format === 'furuno'
        ? 'No,Name,Lat,Long,XTD Port,XTD Stbd,Turn Radius,Speed Min,Speed Max,Geometry\n1,WP1,12,-45\n'
        : 'WP,Name,Latitude,Longitude,Geometry,XTD Port,XTD Stbd,Speed Min,Speed Max,Turn Radius\n1,WP1,12,-45,RL\n');

      for (const result of [blank, absent, truncated]) {
        expect(result.warnings.some((warning) => warning.code === 'INVALID_OPTIONAL_NUMBER')).toBe(false);
        expect(result.route.waypoints[0].turnRadiusNm).toBeUndefined();
        expect(result.route.waypoints[0].leg?.portsideXtdNm).toBeUndefined();
        expect(result.route.waypoints[0].leg?.starboardXtdNm).toBeUndefined();
        expect(result.route.waypoints[0].leg?.speedMinKn).toBeUndefined();
        expect(result.route.waypoints[0].leg?.speedMaxKn).toBeUndefined();
      }
    });
  }
});
