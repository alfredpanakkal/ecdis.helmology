// GPX 1.1 writer. Warns on every field it drops.
import type { ConversionWarning, Route } from '../model';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function writeGpx(route: Route): {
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
    if (wp.etaIso !== undefined) dropped.push('ETA');
    if (wp.leg?.geometry === 'Orthodrome') dropped.push('leg geometry (GC)');
    if (dropped.length > 0) {
      warnings.push({
        code: 'FIELD_DROPPED',
        severity: 'warning',
        waypointIndex: route.waypoints.indexOf(wp),
        message: `GPX export drops ${dropped.join(', ')} for waypoint ${wp.name}.`,
      });
    }
  }

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push('<gpx version="1.1" creator="ecdis.helmology.com" xmlns="http://www.topografix.com/GPX/1/1">');
  lines.push(`  <rte><name>${esc(route.meta.routeName)}</name>`);
  for (const wp of route.waypoints) {
    const lat = Number.isFinite(wp.lat) ? wp.lat.toFixed(6) : '';
    const lon = Number.isFinite(wp.lon) ? wp.lon.toFixed(6) : '';
    lines.push(`    <rtept lat="${lat}" lon="${lon}"><name>${esc(wp.name)}</name></rtept>`);
  }
  lines.push('  </rte>');
  lines.push('</gpx>');

  return {
    bytes: enc.encode(lines.join('\n')),
    filename: `${route.meta.routeName.replace(/[^\w.-]+/g, '_') || 'route'}.gpx`,
    mimeType: 'application/gpx+xml',
    warnings,
  };
}
