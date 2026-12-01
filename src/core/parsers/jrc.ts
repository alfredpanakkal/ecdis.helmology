// JRC CSV parser.
//
// UNVERIFIED: the exact JRC column layout is not in the spec and no real
// sample file has been confirmed. The layout below is the documented
// assumption and must be checked against a real file from a ship before
// production use. Parsed routes from this parser must be labelled
// "unverified" in the UI.
//
// Assumed layout (header row, comma separated):
//   WP,Name,Latitude,Longitude,Geometry,XTD Port,XTD Stbd,Speed Min,Speed Max,Turn Radius
import type { ConversionWarning, FormatId, LegGeometry, Route, Waypoint } from '../model';
import { parseCoordinate, isValidCoord } from '../geodetic';

export function parseJrc(text: string, sourceFormat: FormatId = 'jrc-csv'): {
  route: Route;
  warnings: ConversionWarning[];
  unverified: true;
} {
  const warnings: ConversionWarning[] = [];
  warnings.push({
    code: 'PARSER_UNVERIFIED',
    severity: 'warning',
    message: 'JRC layout is unverified: confirm this parse against a real route file on your ECDIS.',
  });

  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = clean.split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) throw new Error('JRC file is empty.');

  const header = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const col = (...names: string[]): number =>
    header.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));

  const iName = col('name');
  const iLat = col('latitude', 'lat');
  const iLon = col('longitude', 'long');
  const iGeom = col('geometry');
  const iXTDP = col('xtd port');
  const iXTDS = col('xtd stbd');
  const iSpeedMin = col('speed min');
  const iSpeedMax = col('speed max');
  const iRadius = col('turn radius');

  if (iLat < 0 || iLon < 0) {
    throw new Error('JRC file: cannot find Latitude / Longitude columns. Layout is unverified.');
  }

  const waypoints: Waypoint[] = lines.slice(1).map((line, idx) => {
    const cells = line.split(',').map((c) => c.trim());
    const lat = parseCoordinate(cells[iLat] ?? '', false);
    const lon = parseCoordinate(cells[iLon] ?? '', true);
    if (lat === null || lon === null ||
        !isValidCoord(lat, false) || !isValidCoord(lon, true)) {
      warnings.push({
        code: 'INVALID_COORD',
        severity: 'error',
        waypointIndex: idx,
        field: 'position',
        message: `Waypoint ${idx + 1}: invalid or unparseable coordinates in JRC file.`,
      });
    }
    const rawGeom = iGeom >= 0 ? cells[iGeom]?.toUpperCase() : undefined;
    const geometry: LegGeometry =
      rawGeom === 'GC' || rawGeom?.includes('ORTHO') ? 'Orthodrome' : 'Loxodrome';
    const optNum = (i: number, field: string): number | undefined => {
      if (i < 0 || cells[i] === undefined || cells[i] === '') return undefined;
      const value = Number(cells[i]);
      if (!Number.isFinite(value)) {
        warnings.push({
          code: 'INVALID_OPTIONAL_NUMBER',
          severity: 'warning',
          waypointIndex: idx,
          field,
          message: `Waypoint ${idx + 1}: invalid numeric value for ${field} in JRC file; value was not imported.`,
        });
        return undefined;
      }
      return value;
    };
    return {
      id: idx + 1,
      name: cells[iName >= 0 ? iName : 0] || `WP${idx + 1}`,
      lat: lat ?? Number.NaN,
      lon: lon ?? Number.NaN,
      turnRadiusNm: optNum(iRadius, 'turnRadiusNm'),
      leg: {
        geometry,
        geometrySource: rawGeom !== undefined ? 'explicit' : 'inferred',
        portsideXtdNm: optNum(iXTDP, 'portsideXtdNm'),
        starboardXtdNm: optNum(iXTDS, 'starboardXtdNm'),
        speedMinKn: optNum(iSpeedMin, 'speedMinKn'),
        speedMaxKn: optNum(iSpeedMax, 'speedMaxKn'),
      },
    };
  });

  return {
    route: { meta: { routeName: 'JRC import', sourceFormat }, waypoints },
    warnings,
    unverified: true,
  };
}
