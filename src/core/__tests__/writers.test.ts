import { describe, expect, it } from 'vitest';
import type { Route } from '../model';
import { writeCsv, writeFuruno } from '../writers/csv';
import { writeGpx } from '../writers/gpx';
import { writeKml } from '../writers/kml';

describe('writer data-loss warnings', () => {
  it('reports planned speed and Loxodrome loss in GPX/KML', () => {
    const waypoint = {
      id: 7, revision: 2, name: 'WP7', lat: 1, lon: 2,
      leg: { geometry: 'Loxodrome' as const, geometrySource: 'explicit' as const, plannedSpeedKn: 8 },
    } as Route['waypoints'][number] & { revision: number };
    const source: Route = {
      meta: { routeName: 'R', author: 'Bridge team', sourceFormat: 'rtz' },
      waypoints: [waypoint],
    };
    const gpx = writeGpx(source);
    const kml = writeKml(source);
    for (const result of [gpx, kml]) {
      const message = result.warnings.map((warning) => warning.message).join(' ');
      expect(message).toContain('planned speed');
      expect(message).toContain('leg geometry');
      expect(message).toContain('route author');
      expect(message).toContain('waypoint revision');
    }
  });

  it('reports only the fields actually dropped by generic CSV', () => {
    const waypoint = {
      id: 1, revision: 2, name: 'WP1', lat: 1, lon: 2,
      leg: { geometry: 'Loxodrome' as const, plannedSpeedKn: 8 },
    } as Route['waypoints'][number] & { revision: number };
    const source: Route = { meta: { routeName: 'R', sourceFormat: 'rtz' }, waypoints: [waypoint] };
    const warning = writeCsv(source).warnings[0];
    expect(warning.message).toContain('planned speed');
    expect(warning.message).toContain('leg geometry');
    expect(warning.message).toContain('waypoint revision');
    expect(warning.message).not.toContain('turn radius');
  });

  it('warns when Furuno CSV drops ETA, planned speed, revision and route author', () => {
    const waypoint = {
      id: 1, revision: 3, name: 'WP1', lat: 1, lon: 2,
      etaIso: '2026-12-01T10:00:00Z',
      leg: { geometry: 'Loxodrome' as const, plannedSpeedKn: 8 },
    } as Route['waypoints'][number] & { revision: number };
    const source: Route = {
      meta: { routeName: 'R', author: 'Bridge team', sourceFormat: 'rtz' },
      waypoints: [waypoint],
    };
    const warningText = writeFuruno(source).warnings.map((warning) => warning.message).join(' ');
    expect(warningText).toContain('ETA');
    expect(warningText).toContain('planned speed');
    expect(warningText).toContain('route author');
    expect(warningText).toContain('waypoint revision');
  });

  it('does not invent Loxodrome when a Furuno export has no leg geometry', () => {
    const source: Route = {
      meta: { routeName: 'R', sourceFormat: 'rtz' },
      waypoints: [{ id: 1, name: 'WP1', lat: 1, lon: 2 }],
    };
    const line = new TextDecoder().decode(writeFuruno(source).bytes).split('\n')[1];
    expect(line.split(',')[9]).toBe('');
  });
});
