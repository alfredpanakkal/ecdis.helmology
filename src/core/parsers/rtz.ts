// RTZ v1.0 / v1.2 parser. Draft from spec, with the Phase 2 fixes applied.
import { XMLParser } from 'fast-xml-parser';
import type { ConversionWarning, FormatId, LegGeometry, Route, Waypoint } from '../model';
import { isValidCoord } from '../geodetic';

export const RTZ_VERSIONS = ['1.0', '1.2'] as const;
export type RtzVersion = (typeof RTZ_VERSIONS)[number];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false, // numbers parsed explicitly: a waypoint named "007" stays a string
  isArray: (name) => name === 'waypoint',
});

export function parseRtz(xmlText: string, sourceFormat: FormatId = 'rtz'): {
  route: Route;
  warnings: ConversionWarning[];
} {
  const warnings: ConversionWarning[] = [];
  let doc: any;
  try {
    doc = xmlParser.parse(xmlText);
  } catch {
    throw new Error('Invalid RTZ file: not well-formed XML.');
  }
  const root = doc?.route;
  if (!root) throw new Error('Invalid RTZ file: missing <route> root element.');

  const version = String(root['@_version'] ?? '1.0');
  const routeInfo = root.routeInfo ?? {};
  const defaults = root.waypoints?.defaultWaypoint ?? {};
  const rawWps: any[] = Array.isArray(root.waypoints?.waypoint)
    ? root.waypoints.waypoint
    : root.waypoints?.waypoint
      ? [root.waypoints.waypoint]
      : [];

  const defaultLeg = defaults.leg ?? {};

  const waypoints: Waypoint[] = rawWps.map((wp, idx) => {
    const pos = wp.position ?? {};
    const lat = toNum(pos['@_lat']);
    const lon = toNum(pos['@_lon']);

    if (lat === undefined || lon === undefined || !isValidCoord(lat, false) || !isValidCoord(lon, true)) {
      warnings.push({
        code: 'INVALID_COORD',
        severity: 'error',
        waypointIndex: idx,
        field: 'position',
        message: `Waypoint ${idx + 1} has invalid or out-of-range coordinates. It is flagged, not corrected.`,
      });
    }

    // Geometry: explicit only when present. Missing geometryType is recorded
    // as 'inferred' with a warning, never silently defaulted.
    const rawGeom = legNodeGeom(wp.leg) ?? legNodeGeom(defaultLeg);
    let geometry: LegGeometry = 'Loxodrome';
    if (rawGeom !== undefined) {
      const up = rawGeom.toUpperCase();
      geometry = up.includes('ORTHO') || up === 'GC' ? 'Orthodrome' : 'Loxodrome';
    }

    const legNode = wp.leg ?? {};
    const leg: Waypoint['leg'] = {
      geometry,
      geometrySource: rawGeom !== undefined ? 'explicit' : 'inferred',
      portsideXtdNm: toNum(legNode['@_portsideXTD'] ?? defaultLeg['@_portsideXTD']),
      starboardXtdNm: toNum(legNode['@_starboardXTD'] ?? defaultLeg['@_starboardXTD']),
      speedMinKn: toNum(legNode['@_speedMin'] ?? defaultLeg['@_speedMin']),
      speedMaxKn: toNum(legNode['@_speedMax'] ?? defaultLeg['@_speedMax']),
    };
    if (rawGeom === undefined) {
      warnings.push({
        code: 'GEOMETRY_INFERRED',
        severity: 'warning',
        waypointIndex: idx,
        field: 'geometryType',
        message: `Waypoint ${idx + 1}: no leg geometryType in the file. Loxodrome recorded as inferred, verify on ECDIS.`,
      });
    }

    // Schedule data (ETA, planned speed) when present.
    let etaIso: string | undefined;
    const sched = Array.isArray(wp.schedule) ? wp.schedule[0] : wp.schedule;
    if (sched && sched['@_eta'] !== undefined) {
      etaIso = String(sched['@_eta']);
    }
    if (sched?.leg?.['@_speed'] !== undefined) {
      leg.plannedSpeedKn = toNum(sched.leg['@_speed']);
    }

    return {
      id: toNum(wp['@_id']) ?? idx + 1,
      name: String(wp['@_name'] ?? `WP${idx + 1}`),
      lat: lat ?? Number.NaN,
      lon: lon ?? Number.NaN,
      turnRadiusNm: toNum(wp['@_radius'] ?? defaults['@_radius']),
      leg,
      etaIso,
    };
  });

  return {
    route: {
      meta: {
        routeName: String(routeInfo['@_routeName'] ?? 'Untitled Route'),
        version,
        author: routeInfo['@_routeAuthor'] !== undefined ? String(routeInfo['@_routeAuthor']) : undefined,
        sourceFormat,
      },
      waypoints,
    },
    warnings,
  };
}

function legNodeGeom(leg: any): string | undefined {
  return leg !== undefined && leg['@_geometryType'] !== undefined
    ? String(leg['@_geometryType'])
    : undefined;
}

function toNum(v: unknown): number | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}
