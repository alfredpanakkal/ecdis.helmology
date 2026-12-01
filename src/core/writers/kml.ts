// KML writer. Warns on every field it drops. XML-escapes names.
import type { ConversionWarning, Route, Waypoint } from '../model';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function writeKml(route: Route): {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  warnings: ConversionWarning[];
} {
  const warnings: ConversionWarning[] = [];
  const enc = new TextEncoder();

  for (const wp of route.waypoints) {
    const dropped: string[] = [];
    if (wp.turnRadiusNm !== undefined) dropped.push('turnRadius');
    if (wp.leg?.portsideXtdNm !== undefined || wp.leg?.starboardXtdNm !== undefined) dropped.push('XTD');
    if (wp.leg?.speedMinKn !== undefined || wp.leg?.speedMaxKn !== undefined) dropped.push('speed limits');
    if (wp.leg?.plannedSpeedKn !== undefined) dropped.push('planned speed');
    if (wp.etaIso !== undefined) dropped.push('ETA');
    if (wp.leg !== undefined) dropped.push('leg geometry');
    if ((wp as Waypoint & { revision?: number }).revision !== undefined) dropped.push('waypoint revision');
    if (dropped.length > 0) {
      warnings.push({
        code: 'FIELD_DROPPED',
        severity: 'warning',
        waypointIndex: route.waypoints.indexOf(wp),
        message: `KML export drops ${dropped.join(', ')} for waypoint ${wp.name}.`,
      });
    }
  }

  if (route.meta.author !== undefined) {
    warnings.push({ code: 'FIELD_DROPPED', severity: 'warning', field: 'author', message: 'KML export drops the route author.' });
  }

  const validWaypoints = route.waypoints.filter(
    (wp) => Number.isFinite(wp.lon) && Number.isFinite(wp.lat),
  );
  const coords = validWaypoints
    .map((wp) => `${wp.lon.toFixed(6)},${wp.lat.toFixed(6)},0`)
    .join(' ');

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<kml xmlns="http://www.opengis.net/kml/2.2"><Document>');
  lines.push(`  <name>${esc(route.meta.routeName)}</name>`);
  lines.push(`  <Placemark><name>${esc(route.meta.routeName)}</name><LineString><coordinates>${coords}</coordinates></LineString></Placemark>`);
  for (const wp of validWaypoints) {
    lines.push(`  <Placemark><name>${esc(wp.name)}</name><Point><coordinates>${wp.lon.toFixed(6)},${wp.lat.toFixed(6)},0</coordinates></Point></Placemark>`);
  }
  lines.push('</Document></kml>');

  return {
    bytes: enc.encode(lines.join('\n')),
    filename: `${route.meta.routeName.replace(/[^\w.-]+/g, '_') || 'route'}.kml`,
    mimeType: 'application/vnd.google-earth.kml+xml',
    warnings,
  };
}
