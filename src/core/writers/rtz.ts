// RTZ writer for v1.0 and v1.2. Unsupported model fields are reported.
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

  for (const [index, wp] of route.waypoints.entries()) {
    if (index === 0 && wp.leg && (
      wp.leg.portsideXtdNm !== undefined ||
      wp.leg.starboardXtdNm !== undefined ||
      wp.leg.speedMinKn !== undefined ||
      wp.leg.speedMaxKn !== undefined ||
      wp.leg.plannedSpeedKn !== undefined
    )) {
      warnings.push({
        code: 'FIELD_DROPPED',
        severity: 'warning',
        field: 'leg',
        waypointIndex: index,
        message: 'The first RTZ waypoint has no incoming leg; its leg fields were not exported.',
      });
    }
    if (wp.etaIso && version === '1.0') {
      warnings.push({
        code: 'FIELD_DROPPED',
        severity: 'warning',
        field: 'etaIso',
        waypointIndex: index,
        message: `RTZ ${version} export does not include the application ETA field.`,
      });
    }
    if (wp.leg?.plannedSpeedKn !== undefined && version === '1.0') {
      warnings.push({
        code: 'FIELD_DROPPED',
        severity: 'warning',
        field: 'plannedSpeedKn',
        waypointIndex: index,
        message: `RTZ ${version} export does not include the application planned-speed field.`,
      });
    }
  }

  const namespace = version === '1.2' ? 'http://www.cirm.org/RTZ/1/2' : 'http://www.cirm.org/RTZ/1/0';
  const lines: string[] = [];
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  lines.push(`<route version="${version}" xmlns="${namespace}">`);
  lines.push(`  <routeInfo routeName="${esc(route.meta.routeName)}"${route.meta.author !== undefined ? ` routeAuthor="${esc(route.meta.author)}"` : ''} />`);
  lines.push('  <waypoints>');
  for (const [index, wp] of route.waypoints.entries()) {
    const lat = Number.isFinite(wp.lat) ? wp.lat.toFixed(6) : '';
    const lon = Number.isFinite(wp.lon) ? wp.lon.toFixed(6) : '';
    const revision = wp.revision ?? 0;
    lines.push(`    <waypoint id="${wp.id}" revision="${revision}" name="${esc(wp.name)}"${wp.turnRadiusNm !== undefined ? ` radius="${opt(wp.turnRadiusNm)}"` : ''}>`);
    lines.push(`      <position lat="${lat}" lon="${lon}" />`);
    const leg = index > 0 ? wp.leg : undefined;
    if (leg) {
      const legAttrs: string[] = [`geometryType="${leg.geometry}"`];
      if (leg.portsideXtdNm !== undefined) legAttrs.push(`portsideXTD="${opt(leg.portsideXtdNm)}"`);
      if (leg.starboardXtdNm !== undefined) legAttrs.push(`starboardXTD="${opt(leg.starboardXtdNm)}"`);
      if (leg.speedMinKn !== undefined) legAttrs.push(`speedMin="${opt(leg.speedMinKn)}"`);
      if (leg.speedMaxKn !== undefined) legAttrs.push(`speedMax="${opt(leg.speedMaxKn)}"`);
      lines.push(`      <leg ${legAttrs.join(' ')} />`);
    }
    lines.push('    </waypoint>');
  }
  lines.push('  </waypoints>');

  if (version === '1.2') {
    const scheduled = route.waypoints.filter((wp) =>
      wp.etaIso !== undefined || wp.leg?.plannedSpeedKn !== undefined,
    );
    if (scheduled.length > 0) {
      lines.push('  <schedules>');
      lines.push('    <schedule id="1" name="Manual">');
      lines.push('      <manual>');
      for (const wp of scheduled) {
        const attrs = [`waypointId="${wp.id}"`];
        if (wp.etaIso !== undefined) attrs.push(`eta="${esc(wp.etaIso)}"`);
        if (wp.leg?.plannedSpeedKn !== undefined) attrs.push(`speed="${opt(wp.leg.plannedSpeedKn)}"`);
        lines.push(`        <scheduleElement ${attrs.join(' ')} />`);
      }
      lines.push('      </manual>');
      lines.push('    </schedule>');
      lines.push('  </schedules>');
    }
  }

  lines.push('</route>');

  return {
    bytes: enc.encode(lines.join('\n')),
    filename: `${route.meta.routeName.replace(/[^\w.-]+/g, '_') || 'route'}.rtz`,
    mimeType: 'application/xml',
    warnings,
  };
}

export function waypointLabel(wp: Waypoint): string {
  return wp.name || `WP${wp.id}`;
}
