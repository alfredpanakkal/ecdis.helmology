// Furuno CSV/TXT parser.
//
// UNVERIFIED: the exact Furuno column layout is not in the spec and no real
// sample file has been confirmed. The layout below is the documented
// assumption and must be checked against a real file from a ship before
// production use. Parsed routes from this parser must be labelled
// "unverified" in the UI.
//
// Assumed layout (header row, comma or tab separated):
//   No,Name,Lat,Long,XTD Port,XTD Stbd,Turn Radius,Speed Min,Speed Max,Geometry
// Coordinates go through parseCoordinate: out-of-range or ambiguous values
// are flagged with errors, never clamped or guessed.
import type { ConversionWarning, FormatId, LegGeometry, Route, Waypoint } from '../model';
import { parseCoordinate, isValidCoord } from '../geodetic';
import { parseDelimitedRows } from '../delimited';

export function parseFuruno(text: string, sourceFormat: FormatId = 'furuno-csv'): {
  route: Route;
  warnings: ConversionWarning[];
  unverified: true;
} {
  const warnings: ConversionWarning[] = [];
  warnings.push({
    code: 'PARSER_UNVERIFIED',
    severity: 'warning',
    message: 'Furuno layout is unverified: confirm this parse against a real route file on your ECDIS.',
  });

  const clean = text.replace(/^\uFEFF/, '');
  const firstLine = clean.split(/[\r\n]/, 1)[0] ?? '';
  const delim = firstLine.includes('\t') ? '\t' : ',';
  const rows = parseDelimitedRows(clean, delim);
  if (rows.length === 0) throw new Error('Furuno file is empty.');

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]): number =>
    header.findIndex((h) => names.some((n) => h === n || h.startsWith(n)));

  const iName = col('name');
  const iLat = col('lat');
  const iLon = col('long', 'lon');
  const iXTDP = col('xtd port');
  const iXTDS = col('xtd stbd');
  const iRadius = col('turn radius');
  const iSpeedMin = col('speed min');
  const iSpeedMax = col('speed max');
  const iGeom = col('geometry');

  if (iLat < 0 || iLon < 0) {
    throw new Error('Furuno file: cannot find Lat / Long columns. Layout is unverified.');
  }

  const waypoints: Waypoint[] = rows.slice(1).map((row, idx) => {
    const cells = row.map((c) => c.trim());
    const lat = parseCoordinate(cells[iLat] ?? '', false);
    const lon = parseCoordinate(cells[iLon] ?? '', true);
    if (lat === null || lon === null ||
        !isValidCoord(lat, false) || !isValidCoord(lon, true)) {
      warnings.push({
        code: 'INVALID_COORD',
        severity: 'error',
        waypointIndex: idx,
        field: 'position',
        message: `Waypoint ${idx + 1}: invalid or unparseable coordinates in Furuno file.`,
      });
    }
    const rawGeom = iGeom >= 0 && cells[iGeom]?.trim() ? cells[iGeom].toUpperCase() : undefined;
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
          message: `Waypoint ${idx + 1}: invalid numeric value for ${field} in Furuno file; value was not imported.`,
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
    route: { meta: { routeName: 'Furuno import', sourceFormat }, waypoints },
    warnings,
    unverified: true,
  };
}
