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
  isArray: (name) => ['waypoint', 'schedule', 'Schedule', 'scheduleElement', 'ScheduleElement', 'sheduleElement', 'SheduleElement'].includes(name),
});

function asArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

function warnUnsupportedAttributes(
  node: any,
  supported: readonly string[],
  warnings: ConversionWarning[],
  field: string,
  waypointIndex?: number,
): void {
  if (!node || typeof node !== 'object') return;
  const unsupported = Object.keys(node).filter((key) =>
    key.startsWith('@_') && !supported.includes(key),
  );
  if (unsupported.length > 0) {
    warnings.push({
      code: 'FIELDS_UNSUPPORTED',
      severity: 'warning',
      field,
      waypointIndex,
      message: `RTZ ${field} attributes were not retained: ${unsupported.map((key) => key.slice(2)).join(', ')}.`,
    });
  }
}

function warnUnretainedExtensions(node: any, warnings: ConversionWarning[], field: string, waypointIndex?: number): void {
  if (node?.extensions !== undefined) {
    warnings.push({
      code: 'EXTENSIONS_UNSUPPORTED',
      severity: 'warning',
      field,
      waypointIndex,
      message: `RTZ ${field} extensions are not retained by this application.`,
    });
  }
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

  const expectedNamespace = version === '1.2'
    ? 'http://www.cirm.org/RTZ/1/2'
    : 'http://www.cirm.org/RTZ/1/0';
  if (root['@_xmlns'] !== expectedNamespace) {
    throw new Error(`Invalid RTZ file: version ${version} requires namespace ${expectedNamespace}.`);
  }
  if (version === '1.2') {
    warnings.push({
      code: 'XSD_VALIDATION_NOT_PERFORMED',
      severity: 'warning',
      message: 'RTZ 1.2 requires schema validation by the standard. This importer checks XML syntax and selected structural constraints, but does not perform full XSD validation.',
    });
  }

  const routeInfo = root.routeInfo ?? {};
  warnUnsupportedAttributes(routeInfo, ['@_routeName', '@_routeAuthor'], warnings, 'routeInfo');
  warnUnretainedExtensions(routeInfo, warnings, 'routeInfo');
  warnUnretainedExtensions(root, warnings, 'route');
  const routeName = routeInfo['@_routeName'];
  if (typeof routeName !== 'string' || routeName.length === 0) {
    throw new Error('Invalid RTZ file: <routeInfo> must contain routeName.');
  }

  const waypointsNode = root.waypoints;
  if (!waypointsNode) throw new Error('Invalid RTZ file: missing <waypoints>.');
  const defaults = waypointsNode.defaultWaypoint ?? {};
  const defaultLeg = defaults.leg ?? {};
  warnUnsupportedAttributes(defaults, ['@_radius'], warnings, 'defaultWaypoint');
  warnUnsupportedAttributes(defaultLeg, ['@_geometryType', '@_portsideXTD', '@_starboardXTD', '@_speedMin', '@_speedMax'], warnings, 'defaultWaypoint.leg');
  warnUnretainedExtensions(defaults, warnings, 'defaultWaypoint');
  warnUnretainedExtensions(defaultLeg, warnings, 'defaultWaypoint.leg');
  warnUnretainedExtensions(waypointsNode, warnings, 'waypoints');
  if (defaultLeg['@_geometryType'] !== undefined) {
    warnings.push({
      code: 'DEFAULT_GEOMETRY_IGNORED',
      severity: 'warning',
      field: 'geometryType',
      message: 'RTZ defaultWaypoint geometryType is not applied to legs; each incoming leg must specify its geometry.',
    });
  }
  const rawWps = asArray<any>(waypointsNode.waypoint);

  const seenWaypointIds = new Set<number>();
  const waypoints: Waypoint[] = rawWps.map((wp, idx) => {
    const id = toNum(wp['@_id']);
    if (id === undefined || !Number.isInteger(id) || id < 0) {
      throw new Error(`Invalid RTZ file: waypoint ${idx + 1} must have a non-negative integer id.`);
    }
    if (seenWaypointIds.has(id)) {
      throw new Error(`Invalid RTZ file: duplicate waypoint id ${id}.`);
    }
    seenWaypointIds.add(id);

    const revisionRaw = wp['@_revision'];
    const revision = toNum(revisionRaw);
    if (revisionRaw !== undefined && (revision === undefined || !Number.isInteger(revision) || revision < 0)) {
      throw new Error(`Invalid RTZ file: waypoint ${idx + 1} revision must be a non-negative integer.`);
    }
    if (version === '1.2' && revision === undefined) {
      throw new Error(`Invalid RTZ 1.2 file: waypoint ${idx + 1} must have a non-negative integer revision.`);
    }

    const pos = wp.position ?? {};
    warnUnsupportedAttributes(wp, ['@_id', '@_revision', '@_name', '@_radius'], warnings, 'waypoint', idx);
    warnUnsupportedAttributes(pos, ['@_lat', '@_lon'], warnings, 'position', idx);
    warnUnsupportedAttributes(wp.leg, ['@_geometryType', '@_portsideXTD', '@_starboardXTD', '@_speedMin', '@_speedMax'], warnings, 'leg', idx);
    warnUnretainedExtensions(wp, warnings, 'waypoint', idx);
    warnUnretainedExtensions(wp.leg, warnings, 'leg', idx);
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

    // RTZ defaultWaypoint values apply to leg attributes except geometryType.
    // Geometry must be explicitly supplied for each incoming leg.
    const rawGeom = legNodeGeom(wp.leg);
    const normalizedGeom = rawGeom?.trim().toLowerCase();
    const geometryIsKnown = normalizedGeom === 'orthodrome' || normalizedGeom === 'loxodrome';
    const geometry: LegGeometry = normalizedGeom === 'orthodrome' ? 'Orthodrome' : 'Loxodrome';
    const geometrySource = geometryIsKnown ? 'explicit' : 'inferred';
    if (rawGeom !== undefined && !geometryIsKnown && idx > 0) {
      warnings.push({
        code: 'GEOMETRY_UNSUPPORTED',
        severity: 'warning',
        waypointIndex: idx,
        field: 'geometryType',
        message: `Waypoint ${idx + 1}: unsupported geometryType "${rawGeom}". Loxodrome recorded as inferred; verify on ECDIS.`,
      });
    }

    const legNode = wp.leg ?? {};
    const leg: Waypoint['leg'] = {
      geometry,
      geometrySource,
      portsideXtdNm: toNum(legNode['@_portsideXTD'] ?? defaultLeg['@_portsideXTD']),
      starboardXtdNm: toNum(legNode['@_starboardXTD'] ?? defaultLeg['@_starboardXTD']),
      speedMinKn: toNum(legNode['@_speedMin'] ?? defaultLeg['@_speedMin']),
      speedMaxKn: toNum(legNode['@_speedMax'] ?? defaultLeg['@_speedMax']),
    };
    if (idx === 0 && wp.leg !== undefined) {
      warnings.push({
        code: 'FIRST_WAYPOINT_LEG_IGNORED',
        severity: 'warning',
        waypointIndex: idx,
        field: 'leg',
        message: 'The first RTZ waypoint has no incoming leg; its leg element is not imported.',
      });
    }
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
      id,
      revision,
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
  const schedulesNode = root.schedules ?? root.Schedules;
  const schedules = asArray<any>(schedulesNode?.schedule ?? schedulesNode?.Schedule);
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
      ...asArray(node.ScheduleElement),
      ...asArray(node.sheduleElement),
      ...asArray(node.SheduleElement),
    ];
  };
  const scheduleValues = new Map<number, { etaIso?: string; plannedSpeedKn?: number }>();
  const applySchedule = (entries: any[]) => {
    for (const entry of entries) {
      const waypointId = toNum(entry['@_waypointId'] ?? entry['@_id']);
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
      if (entry['@_eta'] !== undefined) {
        const eta = String(entry['@_eta']);
        if (value.etaIso === undefined) value.etaIso = eta;
        else if (value.etaIso !== eta) {
          warnings.push({
            code: 'SCHEDULE_VALUE_CONFLICT',
            severity: 'warning',
            waypointIndex: waypoints.indexOf(waypoint),
            field: 'eta',
            message: 'Multiple RTZ schedule values specify different ETAs for this waypoint; the first value was retained.',
          });
        }
      }
      if (entry['@_speed'] !== undefined) {
        const speed = toNum(entry['@_speed']);
        if (speed === undefined) {
          warnings.push({
            code: 'INVALID_SCHEDULE_SPEED',
            severity: 'warning',
            waypointIndex: waypoints.indexOf(waypoint),
            field: 'speed',
            message: 'RTZ schedule speed is not numeric and was not imported.',
          });
        } else if (value.plannedSpeedKn === undefined) {
          value.plannedSpeedKn = speed;
        } else if (value.plannedSpeedKn !== speed) {
          warnings.push({
            code: 'SCHEDULE_VALUE_CONFLICT',
            severity: 'warning',
            waypointIndex: waypoints.indexOf(waypoint),
            field: 'speed',
            message: 'Multiple RTZ schedule values specify different speeds for this waypoint; the first value was retained.',
          });
        }
      }
      warnUnretainedExtensions(entry, warnings, 'scheduleElement', waypoints.indexOf(waypoint));
      scheduleValues.set(waypoint.id, value);

      const unsupported = Object.keys(entry).filter((key) =>
        key.startsWith('@_') && !['@_waypointId', '@_id', '@_eta', '@_speed'].includes(key),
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
    warnUnsupportedAttributes(schedule, [], warnings, 'schedule');
    warnUnretainedExtensions(schedule, warnings, 'schedule');
    const manual = schedule.manual ?? schedule.Manual;
    const calculated = schedule.calculated ?? schedule.Calculated;
    warnUnretainedExtensions(manual, warnings, 'schedule.manual');
    warnUnretainedExtensions(calculated, warnings, 'schedule.calculated');
    // Manual values take precedence; calculated values fill gaps only.
    applySchedule(scheduleElements(manual));
    applySchedule(scheduleElements(calculated));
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
