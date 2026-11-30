// RTZ v1.0 / v1.2 parser. Supports the route, waypoint and basic schedule fields
// represented by the application model; unsupported schedule fields are warned.
import { XMLParser, XMLValidator } from 'fast-xml-parser';
import type { ConversionWarning, FormatId, LegGeometry, Route, Waypoint } from '../model';
import { isValidCoord } from '../geodetic';

export const MAX_RTZ_BYTES = 1 * 1024 * 1024; // IEC RTZ uncompressed-file limit
export const RTZ_VERSIONS = ['1.0', '1.2'] as const;
export type RtzVersion = (typeof RTZ_VERSIONS)[number];

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  parseAttributeValue: false,
  isArray: (name) => ['waypoint', 'schedule', 'scheduleElement', 'sheduleElement'].includes(name),
});

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

export function parseRtz(xmlText: string, sourceFormat: FormatId = 'rtz'): {
  route: Route;
  warnings: ConversionWarning[];
} {
  const warnings: ConversionWarning[] = [];
  if (new TextEncoder().encode(xmlText).byteLength > MAX_RTZ_BYTES) {
    throw new Error('RTZ file exceeds the 1 MB uncompressed size limit.');
  }
  const xmlValidation = XMLValidator.validate(xmlText);
  if (xmlValidation !== true) {
    throw new Error('Invalid RTZ file: not well-formed XML.');
  }

  const doc = xmlParser.parse(xmlText);
  const root = doc?.route;
  if (!root || typeof root !== 'object') {
    throw new Error('Invalid RTZ file: missing <route> root element.');
  }

  const version = String(root['@_version'] ?? '');
  if (!(RTZ_VERSIONS as readonly string[]).includes(version)) {
    throw new Error(`Unsupported or missing RTZ version "${version || '(missing)'}". Supported versions: 1.0 and 1.2.`);
  }

  const routeInfo = root.routeInfo ?? {};
  const routeName = routeInfo['@_routeName'];
  if (typeof routeName !== 'string' || routeName.length === 0) {
    throw new Error('Invalid RTZ file: <routeInfo> must contain routeName.');
  }

  const waypointsNode = root.waypoints;
  if (!waypointsNode) throw new Error('Invalid RTZ file: missing <waypoints>.');
  const defaults = waypointsNode.defaultWaypoint ?? {};
  const defaultLeg = defaults.leg ?? {};
  const rawWps = asArray<any>(waypointsNode.waypoint);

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
    if (rawGeom === undefined && idx > 0) {
      warnings.push({
        code: 'GEOMETRY_INFERRED',
        severity: 'warning',
        waypointIndex: idx,
        field: 'geometryType',
        message: `Waypoint ${idx + 1}: no leg geometryType in the file. Loxodrome recorded as inferred, verify on ECDIS.`,
      });
    }

    return {
      id: toNum(wp['@_id']) ?? idx + 1,
      revision: toNum(wp['@_revision']),
      name: String(wp['@_name'] ?? `WP${idx + 1}`),
      lat: lat ?? Number.NaN,
      lon: lon ?? Number.NaN,
      turnRadiusNm: toNum(wp['@_radius'] ?? defaults['@_radius']),
      leg: idx === 0 ? undefined : leg,
    };
  });

  // RTZ schedules are route-level structures. The model supports one ETA and
  // planned speed per waypoint, so prefer manual values and fall back to
  // calculated values. Other schedule attributes are explicitly reported.
  const schedules = asArray<any>(root.schedules?.schedule);
  if (schedules.length > 1) {
    warnings.push({
      code: 'SCHEDULES_PARTIALLY_SUPPORTED',
      severity: 'warning',
      message: 'This route contains multiple RTZ schedules; the application model can retain only one ETA and planned speed per waypoint.',
    });
  }

  const scheduleElements = (node: any): any[] => {
    if (!node) return [];
    return [
      ...asArray(node.scheduleElement),
      ...asArray(node.sheduleElement),
    ];
  };
  const scheduleValues = new Map<number, { etaIso?: string; plannedSpeedKn?: number }>();
  const applySchedule = (entries: any[]) => {
    for (const entry of entries) {
      const waypointId = toNum(entry['@_waypointId']);
      const waypoint = waypoints.find((wp) => wp.id === waypointId);
      if (!waypoint) {
        warnings.push({
          code: 'SCHEDULE_WAYPOINT_NOT_FOUND',
          severity: 'warning',
          message: `RTZ schedule refers to unknown waypoint id ${String(entry['@_waypointId'] ?? '(missing)')}.`,
        });
        continue;
      }
      const value = scheduleValues.get(waypoint.id) ?? {};
      if (entry['@_eta'] !== undefined && value.etaIso === undefined) value.etaIso = String(entry['@_eta']);
      if (entry['@_speed'] !== undefined && value.plannedSpeedKn === undefined) {
        value.plannedSpeedKn = toNum(entry['@_speed']);
      }
      scheduleValues.set(waypoint.id, value);

      const unsupported = Object.keys(entry).filter((key) =>
        key.startsWith('@_') && !['@_waypointId', '@_eta', '@_speed'].includes(key),
      );
      if (unsupported.length > 0) {
        warnings.push({
          code: 'SCHEDULE_FIELDS_UNSUPPORTED',
          severity: 'warning',
          waypointIndex: waypoints.indexOf(waypoint),
          message: `RTZ schedule fields not represented by this application were not retained: ${unsupported.map((key) => key.slice(2)).join(', ')}.`,
        });
      }
    }
  };

  for (const schedule of schedules) {
    // Manual values take precedence; calculated values fill gaps only.
    applySchedule(scheduleElements(schedule.manual));
    applySchedule(scheduleElements(schedule.calculated));
  }

  for (const waypoint of waypoints) {
    const value = scheduleValues.get(waypoint.id);
    if (value && (value.etaIso !== undefined || value.plannedSpeedKn !== undefined)) {
      waypoint.etaIso = value.etaIso;
      if (waypoint.leg) waypoint.leg.plannedSpeedKn = value.plannedSpeedKn;
      else if (value.plannedSpeedKn !== undefined) {
        warnings.push({
          code: 'SCHEDULE_SPEED_UNMAPPED',
          severity: 'warning',
          waypointIndex: waypoints.indexOf(waypoint),
          field: 'plannedSpeedKn',
          message: 'A schedule speed is attached to the first waypoint, which has no incoming leg in the application model; it was not retained.',
        });
      }
    }
  }

  return {
    route: {
      meta: {
        routeName,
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
