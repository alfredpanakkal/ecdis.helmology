// Generic CSV writer and Furuno-format CSV writer. Both warn on dropped fields.
import type { ConversionWarning, Route, Waypoint } from '../model';

function csvField(s: string): string {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function writeCsv(route: Route): {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  warnings: ConversionWarning[];
} {
  const warnings: ConversionWarning[] = [];
  const enc = new TextEncoder();
  const droppedFields = new Set<string>();

  if (route.meta.author !== undefined) droppedFields.add('route author');
  for (const wp of route.waypoints) {
    if (wp.turnRadiusNm !== undefined) droppedFields.add('turn radius');
    if (wp.etaIso !== undefined) droppedFields.add('ETA');
    if (wp.leg?.portsideXtdNm !== undefined || wp.leg?.starboardXtdNm !== undefined) droppedFields.add('XTD');
    if (wp.leg?.speedMinKn !== undefined || wp.leg?.speedMaxKn !== undefined) droppedFields.add('speed limits');
    if (wp.leg?.plannedSpeedKn !== undefined) droppedFields.add('planned speed');
    if (wp.leg !== undefined) droppedFields.add('leg geometry');
    if ((wp as Waypoint & { revision?: number }).revision !== undefined) droppedFields.add('waypoint revision');
  }
  if (droppedFields.size > 0) {
    warnings.push({
      code: 'FIELD_DROPPED',
      severity: 'warning',
      message: `Generic CSV export drops: ${[...droppedFields].join(', ')}.`,
    });
  }

  const lines: string[] = ['Name,Latitude,Longitude'];
  for (const wp of route.waypoints) {
    const lat = Number.isFinite(wp.lat) ? wp.lat.toFixed(6) : '';
    const lon = Number.isFinite(wp.lon) ? wp.lon.toFixed(6) : '';
    lines.push([csvField(wp.name), lat, lon].join(','));
  }

  return {
    bytes: enc.encode(lines.join('\n')),
    filename: `${route.meta.routeName.replace(/[^\w.-]+/g, '_') || 'route'}.csv`,
    mimeType: 'text/csv',
    warnings,
  };
}

// Furuno-style CSV writer, same unverified-layout caveat as the parser.
export function writeFuruno(route: Route): {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  warnings: ConversionWarning[];
  unverified: true;
} {
  const warnings: ConversionWarning[] = [];
  warnings.push({
    code: 'PARSER_UNVERIFIED',
    severity: 'warning',
    message: 'Furuno layout is unverified: verify this export on your ECDIS before use.',
  });
  const enc = new TextEncoder();
  for (const [index, wp] of route.waypoints.entries()) {
    const dropped: string[] = [];
    if (wp.etaIso !== undefined) dropped.push('ETA');
    if (wp.leg?.plannedSpeedKn !== undefined) dropped.push('planned speed');
    if ((wp as Waypoint & { revision?: number }).revision !== undefined) dropped.push('waypoint revision');
    if (dropped.length > 0) {
      warnings.push({ code: 'FIELD_DROPPED', severity: 'warning', waypointIndex: index, field: dropped.join(', '), message: `Furuno CSV export drops ${dropped.join(', ')} for waypoint ${wp.name}.` });
    }
  }
  if (route.meta.author !== undefined) {
    warnings.push({ code: 'FIELD_DROPPED', severity: 'warning', field: 'author', message: 'Furuno CSV export drops the route author.' });
  }
  const lines: string[] = [
    'No,Name,Lat,Long,XTD Port,XTD Stbd,Turn Radius,Speed Min,Speed Max,Geometry',
  ];
  for (const wp of route.waypoints) {
    const lat = Number.isFinite(wp.lat) ? `${Math.abs(wp.lat).toFixed(5)}${wp.lat >= 0 ? 'N' : 'S'}` : '';
    const lon = Number.isFinite(wp.lon) ? `${Math.abs(wp.lon).toFixed(5).padStart(9, '0')}${wp.lon >= 0 ? 'E' : 'W'}` : '';
    lines.push([
      String(wp.id),
      csvField(wp.name),
      lat,
      lon,
      wp.leg?.portsideXtdNm !== undefined ? String(wp.leg.portsideXtdNm) : '',
      wp.leg?.starboardXtdNm !== undefined ? String(wp.leg.starboardXtdNm) : '',
      wp.turnRadiusNm !== undefined ? String(wp.turnRadiusNm) : '',
      wp.leg?.speedMinKn !== undefined ? String(wp.leg.speedMinKn) : '',
      wp.leg?.speedMaxKn !== undefined ? String(wp.leg.speedMaxKn) : '',
      wp.leg?.geometry ?? '',
    ].join(','));
  }
  return {
    bytes: enc.encode(lines.join('\n')),
    filename: `${route.meta.routeName.replace(/[^\w.-]+/g, '_') || 'route'}_furuno.csv`,
    mimeType: 'text/csv',
    warnings,
    unverified: true,
  };
}
