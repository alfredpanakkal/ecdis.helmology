import { describe, it, expect } from 'vitest';
import { parseRtz, MAX_RTZ_BYTES } from '../parsers/rtz';
import { parseRoute } from '../parsers';
import { writeRtz } from '../writers/rtz';
import { validateRoute } from '../validator';
import { zipSync } from 'fflate';
import { parseRtzp } from '../rtzp';
import type { Route, Waypoint } from '../model';

const sampleRtz = `<?xml version="1.0" encoding="UTF-8"?>
<route version="1.2" xmlns="http://www.cirm.org/RTZ/1/2">
  <routeInfo routeName="Test Route" routeAuthor="Alfred" />
  <waypoints>
    <waypoint id="1" revision="0" name="007">
      <position lat="12.500000" lon="-45.250000" />
    </waypoint>
    <waypoint id="2" revision="3" name="WP2" radius="0.5">
      <position lat="13.000000" lon="-45.000000" />
      <leg geometryType="Orthodrome" portsideXTD="0.2" starboardXTD="0.2" speedMin="5" speedMax="15" />
    </waypoint>
  </waypoints>
  <schedules>
    <schedule id="1" name="Manual">
      <manual>
        <scheduleElement waypointId="2" eta="2026-12-01T10:00:00Z" speed="8.5" />
      </manual>
    </schedule>
  </schedules>
</route>`;

describe('parseRtz', () => {
  it('parses waypoint identity, incoming leg data and route-level schedules', () => {
    const { route, warnings } = parseRtz(sampleRtz);
    expect(route.waypoints).toHaveLength(2);
    expect(route.waypoints[0].name).toBe('007');
    expect(route.waypoints[0].revision).toBe(0);
    expect(route.waypoints[0].leg).toBeUndefined();
    expect(route.waypoints[1].revision).toBe(3);
    expect(route.waypoints[1].leg?.geometry).toBe('Orthodrome');
    expect(route.waypoints[1].leg?.geometrySource).toBe('explicit');
    expect(route.waypoints[1].leg?.portsideXtdNm).toBeCloseTo(0.2);
    expect(route.waypoints[1].leg?.plannedSpeedKn).toBeCloseTo(8.5);
    expect(route.waypoints[1].etaIso).toBe('2026-12-01T10:00:00Z');
    expect(warnings.some((w) => w.code === 'FIELDS_UNSUPPORTED' && w.field === 'schedule')).toBe(true);
    expect(warnings.some((w) => w.code === 'XSD_VALIDATION_NOT_PERFORMED')).toBe(true);
  });

  it('flags missing geometryType as inferred with a warning', () => {
    const xml = sampleRtz.replace('geometryType="Orthodrome" ', '');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].leg?.geometrySource).toBe('inferred');
    expect(warnings.some((w) => w.code === 'GEOMETRY_INFERRED' && w.waypointIndex === 1)).toBe(true);
  });

  it('does not inherit geometryType from defaultWaypoint, but applies its other defaults', () => {
    const xml = sampleRtz
      .replace('<waypoints>', '<waypoints><defaultWaypoint radius="0.8"><leg geometryType="Orthodrome" portsideXTD="0.4" starboardXTD="0.5" speedMin="3" speedMax="10" /></defaultWaypoint>')
      .replace('<leg geometryType="Orthodrome" portsideXTD="0.2" starboardXTD="0.2" speedMin="5" speedMax="15" />', '<leg />');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].leg?.geometry).toBe('Loxodrome');
    expect(route.waypoints[1].leg?.geometrySource).toBe('inferred');
    expect(route.waypoints[1].leg?.portsideXtdNm).toBe(0.4);
    expect(route.waypoints[1].leg?.starboardXtdNm).toBe(0.5);
    expect(route.waypoints[1].leg?.speedMinKn).toBe(3);
    expect(route.waypoints[1].leg?.speedMaxKn).toBe(10);
    expect(route.waypoints[1].turnRadiusNm).toBe(0.5);
    expect(warnings.some((w) => w.code === 'GEOMETRY_INFERRED')).toBe(true);
  });

  it('parses the legacy v1.0 Schedule/Manual/SheduleElement names', () => {
    const legacy = sampleRtz
      .replace('version="1.2"', 'version="1.0"')
      .replace('http://www.cirm.org/RTZ/1/2', 'http://www.cirm.org/RTZ/1/0')
      .replace('<scheduleElement ', '<sheduleElement ')
      .replace('</scheduleElement>', '</sheduleElement>');
    const { route } = parseRtz(legacy);
    expect(route.waypoints[1].etaIso).toBe('2026-12-01T10:00:00Z');
    expect(route.waypoints[1].leg?.plannedSpeedKn).toBeCloseTo(8.5);
  });

  it('warns when schedule values conflict or unsupported schedule fields are dropped', () => {
    const xml = sampleRtz.replace(
      '</manual>',
      '<scheduleElement waypointId="2" eta="2026-12-01T11:00:00Z" speed="9" etd="2026-12-01T08:00:00Z" /></manual>',
    );
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].etaIso).toBe('2026-12-01T10:00:00Z');
    expect(route.waypoints[1].leg?.plannedSpeedKn).toBeCloseTo(8.5);
    expect(warnings.some((w) => w.code === 'SCHEDULE_VALUE_CONFLICT')).toBe(true);
    expect(warnings.some((w) => w.code === 'SCHEDULE_FIELDS_UNSUPPORTED')).toBe(true);
  });

  it('rejects a namespace that does not match the declared schema version', () => {
    const wrongNamespace = sampleRtz.replace('http://www.cirm.org/RTZ/1/2', 'http://www.cirm.org/RTZ/1/0');
    expect(() => parseRtz(wrongNamespace)).toThrow(/requires namespace/);
  });

  it('requires v1.2 revisions, allows optional v1.0 revisions, and rejects invalid identities', () => {
    expect(() => parseRtz(sampleRtz.replace('id="1" ', ''))).toThrow(/non-negative integer id/);
    expect(() => parseRtz(sampleRtz.replace('revision="0" ', ''))).toThrow(/non-negative integer revision/);
    expect(() => parseRtz(sampleRtz.replace('id="2" ', 'id="1" '))).toThrow(/duplicate waypoint id/);

    const legacyWithoutRevisions = sampleRtz
      .replace('version="1.2"', 'version="1.0"')
      .replace('http://www.cirm.org/RTZ/1/2', 'http://www.cirm.org/RTZ/1/0')
      .replace(' revision="0"', '')
      .replace(' revision="3"', '');
    const parsed = parseRtz(legacyWithoutRevisions);
    expect(parsed.route.waypoints[0].revision).toBeUndefined();
    expect(parsed.route.waypoints[1].revision).toBeUndefined();
  });

  it('warns when unsupported RTZ attributes or extensions would be discarded', () => {
    const xml = sampleRtz
      .replace('routeAuthor="Alfred"', 'routeAuthor="Alfred" vesselName="MV Test"')
      .replace('speedMax="15"', 'speedMax="15" safetyDepth="10"')
      .replace(
        '<routeInfo routeName="Test Route" routeAuthor="Alfred" vesselName="MV Test" />',
        '<routeInfo routeName="Test Route" routeAuthor="Alfred" vesselName="MV Test"><extensions><extension manufacturer="Acme" name="extra" /></extensions></routeInfo>',
      );
    const { warnings } = parseRtz(xml);
    expect(warnings.some((w) => w.code === 'FIELDS_UNSUPPORTED' && w.field === 'routeInfo')).toBe(true);
    expect(warnings.some((w) => w.code === 'FIELDS_UNSUPPORTED' && w.field === 'leg')).toBe(true);
    expect(warnings.some((w) => w.code === 'EXTENSIONS_UNSUPPORTED' && w.field === 'routeInfo')).toBe(true);
  });

  it('warns and infers rather than treating unknown geometry as explicit Loxodrome', () => {
    const xml = sampleRtz.replace('geometryType="Orthodrome"', 'geometryType="Curved"');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].leg?.geometry).toBe('Loxodrome');
    expect(route.waypoints[1].leg?.geometrySource).toBe('inferred');
    expect(warnings.some((w) => w.code === 'GEOMETRY_UNSUPPORTED')).toBe(true);
  });

  it('flags out-of-range coordinates as errors, never clamps', () => {
    const xml = sampleRtz.replace('lat="13.000000"', 'lat="91.000000"');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].lat).toBe(91);
    expect(warnings.some((w) => w.code === 'INVALID_COORD' && w.severity === 'error')).toBe(true);
  });

  it('flags longitude 180 as invalid under the RTZ XSD upper-exclusive bound', () => {
    const xml = sampleRtz.replace('lon="-45.000000"', 'lon="180.000000"');
    const { route, warnings } = parseRtz(xml);
    expect(route.waypoints[1].lon).toBe(180);
    expect(warnings.some((w) => w.code === 'INVALID_COORD' && w.severity === 'error')).toBe(true);
  });

  it('rejects malformed XML rather than accepting a partial parse', () => {
    expect(() => parseRtz('<route version="1.2"><waypoints>')).toThrow(/not well-formed XML/);
  });

  it('rejects RTZ files above the 1 MB uncompressed limit', () => {
    expect(() => parseRtz(' '.repeat(MAX_RTZ_BYTES + 1))).toThrow(/1 MB uncompressed size limit/);
  });

  it('rejects invalid UTF-8 instead of replacing invalid bytes', () => {
    expect(() => parseRoute(new Uint8Array([0xc3, 0x28]), 'route.rtz', 'rtz')).toThrow(/not valid UTF-8/);
  });

  it('rejects missing and unsupported schema versions', () => {
    expect(() => parseRtz(sampleRtz.replace(' version="1.2"', ''))).toThrow(/Unsupported or missing RTZ version/);
    expect(() => parseRtz(sampleRtz.replace('version="1.2"', 'version="2.0"'))).toThrow(/Unsupported or missing RTZ version/);
  });

  it('rejects a route without the mandatory routeName', () => {
    expect(() => parseRtz(sampleRtz.replace('routeName="Test Route" ', ''))).toThrow(/routeInfo.*routeName/);
  });
});

describe('writeRtz round trip', () => {
  const firstWp: Waypoint = {
    id: 1, name: '007', lat: 12.5, lon: -45.25, turnRadiusNm: 0.5,
    etaIso: '2026-12-01T09:00:00Z',
  };
  const secondWp: Waypoint = {
    id: 2, name: 'WP2', lat: 13, lon: -45,
    leg: {
      geometry: 'Orthodrome', geometrySource: 'explicit',
      portsideXtdNm: 0.2, starboardXtdNm: 0.2,
      speedMinKn: 5, speedMaxKn: 15, plannedSpeedKn: 8.5,
    },
    etaIso: '2026-12-01T10:00:00Z',
  };

  it('writes RTZ structure and preserves represented fields (v1.2)', () => {
    const route: Route = { meta: { routeName: 'RT', author: 'Alfred', sourceFormat: 'rtz' }, waypoints: [firstWp, secondWp] };
    const written = writeRtz(route, '1.2');
    const xml = new TextDecoder().decode(written.bytes);
    expect(xml).toContain('xmlns="http://www.cirm.org/RTZ/1/2"');
    expect(xml).toContain('<waypoint id="1" revision="0"');
    const firstWaypointXml = xml.match(/<waypoint id="1"[^>]*>[\s\S]*?<\/waypoint>/)?.[0] ?? "";
    expect(firstWaypointXml).not.toContain("<leg");
    expect(xml).toContain('<schedules>');
    expect(xml).toContain('<scheduleElement waypointId="1" eta="2026-12-01T09:00:00Z"');
    expect(xml).toContain('<scheduleElement waypointId="2" eta="2026-12-01T10:00:00Z" speed="8.5"');

    const parsed = parseRtz(xml);
    expect(parsed.warnings.some((x) => x.severity === 'error')).toBe(false);
    expect(parsed.route.meta.author).toBe('Alfred');
    expect(parsed.route.waypoints[0].name).toBe('007');
    expect(parsed.route.waypoints[0].turnRadiusNm).toBe(0.5);
    expect(parsed.route.waypoints[0].etaIso).toBe(firstWp.etaIso);
    expect(parsed.route.waypoints[1].revision).toBe(0);
    expect(parsed.route.waypoints[1].leg?.geometry).toBe(secondWp.leg?.geometry);
    expect(parsed.route.waypoints[1].leg?.portsideXtdNm).toBe(secondWp.leg?.portsideXtdNm);
    expect(parsed.route.waypoints[1].leg?.starboardXtdNm).toBe(secondWp.leg?.starboardXtdNm);
    expect(parsed.route.waypoints[1].leg?.speedMinKn).toBe(secondWp.leg?.speedMinKn);
    expect(parsed.route.waypoints[1].leg?.speedMaxKn).toBe(secondWp.leg?.speedMaxKn);
    expect(parsed.route.waypoints[1].leg?.plannedSpeedKn).toBe(secondWp.leg?.plannedSpeedKn);
    expect(parsed.route.waypoints[1].etaIso).toBe(secondWp.etaIso);
  });

  it('writes and round trips v1.0 schedules using legacy element names', () => {
    const route: Route = { meta: { routeName: 'RT', sourceFormat: 'rtz' }, waypoints: [firstWp, secondWp] };
    const written = writeRtz(route, '1.0');
    const xml = new TextDecoder().decode(written.bytes);
    expect(xml).toContain('<schedule id="1"');
    expect(xml).toContain('<manual>');
    expect(xml).toContain('<sheduleElement waypointId="1" eta="2026-12-01T09:00:00Z"');
    expect(xml).toContain('<sheduleElement waypointId="2" eta="2026-12-01T10:00:00Z" speed="8.5"');
    expect(written.warnings.some((x) => x.field === 'etaIso' || x.field === 'plannedSpeedKn')).toBe(false);

    const parsed = parseRtz(xml);
    expect(parsed.route.waypoints[0].etaIso).toBe(firstWp.etaIso);
    expect(parsed.route.waypoints[1].etaIso).toBe(secondWp.etaIso);
    expect(parsed.route.waypoints[1].leg?.plannedSpeedKn).toBe(secondWp.leg?.plannedSpeedKn);
  });

  it('warns when the model contains leg data on the first waypoint', () => {
    const route: Route = {
      meta: { routeName: 'RT', sourceFormat: 'rtz' },
      waypoints: [{ ...firstWp, leg: { geometry: 'Loxodrome', geometrySource: 'explicit' } }, secondWp],
    };
    const written = writeRtz(route, '1.2');
    expect(written.warnings.some((x) => x.code === 'FIELD_DROPPED' && x.field === 'leg' && x.waypointIndex === 0)).toBe(true);
  });

  it('round trip passes validation cleanly', () => {
    const route: Route = { meta: { routeName: 'RT', sourceFormat: 'rtz' }, waypoints: [firstWp, secondWp] };
    const written = writeRtz(route, '1.2');
    const parsed = parseRtz(new TextDecoder().decode(written.bytes));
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

  it('rejects an RTZ entry whose streamed output exceeds the 1 MB RTZ limit', () => {
    const oversized = new TextEncoder().encode('x'.repeat(1 * 1024 * 1024 + 1));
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
