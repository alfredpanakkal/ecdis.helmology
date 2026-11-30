// RTZ writer for v1.0 and v1.2. Warns on fields the target version drops.
import type { ConversionWarning, Route, Waypoint } from '../model';
import type { RtzVersion } from '../parsers/rtz';

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function opt(n: number | undefined): string {
  return n === undefined ? '' : String(n);
}

export function writeRtz(route: Route, version: RtzVersion): {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  warnings: ConversionWarning[];
} {
  const warnings: ConversionWarning[] = [];
  const enc = new TextEncoder();

  for (const wp of route.waypoints) {
    if (wp.etaIso && version === '1.0') {
      warnings.push({
        code: 'FIELD_DROPPED',
        severity: 'warning',
        field: 'etaIso',
        message: `RTZ ${version} export drops the ETA of waypoint ${wp.name}.`,
      });
    }
  }

  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(`<route version="${version}" xmlns="http://www.iec.ch/61174/2015/route">`);
  lines.push(`  <routeInfo routeName="${esc(route.meta.routeName)}"${route.meta.author !== undefined ? ` routeAuthor="${esc(route.meta.author)}"` : ''} />`);
  lines.push('  <waypoints>');
  const firstLeg = route.waypoints.find((w) => w.leg !== undefined)?.leg;
  if (firstLeg) {
    lines.push('    <defaultWaypoint>');
    lines.push(`      <leg geometryType="${firstLeg.geometry}" />`);
    lines.push('    </defaultWaypoint>');
  }
  for (const wp of route.waypoints) {
    const lat = Number.isFinite(wp.lat) ? wp.lat.toFixed(6) : '';
    const lon = Number.isFinite(wp.lon) ? wp.lon.toFixed(6) : '';
    const leg = wp.leg;
    const legAttrs: string[] = [`geometryType="${leg ? esc(leg.geometry) : 'Loxodrome'}"`];
    if (leg?.portsideXtdNm !== undefined) legAttrs.push(`portsideXTD="${opt(leg.portsideXtdNm)}"`);
    if (leg?.starboardXtdNm !== undefined) legAttrs.push(`starboardXTD="${opt(leg.starboardXtdNm)}"`);
    if (leg?.speedMinKn !== undefined) legAttrs.push(`speedMin="${opt(leg.speedMinKn)}"`);
    if (leg?.speedMaxKn !== undefined) legAttrs.push(`speedMax="${opt(leg.speedMaxKn)}"`);
    lines.push(`    <waypoint id="${wp.id}" name="${esc(wp.name)}"${wp.turnRadiusNm !== undefined ? ` radius="${opt(wp.turnRadiusNm)}"` : ''}>`);
    lines.push(`      <position lat="${lat}" lon="${lon}" />`);
    lines.push(`      <leg ${legAttrs.join(' ')} />`);
    if (wp.etaIso && version !== '1.0') {
      lines.push(`      <schedule eta="${esc(wp.etaIso)}" />`);
    }
    lines.push('    </waypoint>');
  }
  lines.push('  </waypoints>');
  lines.push('</route>');

  return {
    bytes: enc.encode(lines.join('\n')),
    filename: `${route.meta.routeName.replace(/[^\w.-]+/g, '_') || 'route'}.rtz`,
    mimeType: 'application/xml',
    warnings,
  };
}

// Helper exported for tests and other writers.
export function waypointLabel(wp: Waypoint): string {
  return wp.name || `WP${wp.id}`;
}
