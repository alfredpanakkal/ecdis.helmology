// Core model types. Zero DOM / React / Preact imports allowed in src/core/.

export type FormatId =
  | 'rtz' | 'rtzp' | 'furuno-csv' | 'furuno-txt'
  | 'jrc-csv' | 'gpx' | 'kml' | 'csv';

export type LegGeometry = 'Loxodrome' | 'Orthodrome'; // RL | GC

export type GeometrySource = 'explicit' | 'inferred';

export interface ConversionWarning {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  waypointIndex?: number;
  field?: string;
}

export interface Waypoint {
  id: number;
  revision?: number; // RTZ waypoint revision; new waypoints start at 0
  name: string;
  lat: number; // [-90, 90]
  lon: number; // [-180, 180]
  turnRadiusNm?: number;
  leg?: {
    geometry: LegGeometry;
    geometrySource?: GeometrySource;
    portsideXtdNm?: number;
    starboardXtdNm?: number;
    speedMinKn?: number;
    speedMaxKn?: number;
    plannedSpeedKn?: number;
  };
  etaIso?: string; // ISO-8601 UTC
}

export interface Route {
  meta: {
    routeName: string;
    version?: string;
    author?: string;
    sourceFormat: FormatId;
  };
  waypoints: Waypoint[];
}

export interface ConvertOptions {
  targetFormat: FormatId;
  rtzVersion?: '1.0' | '1.2';
  densifyGcStepNm?: number; // undefined = do not densify
  coordPrecision?: number; // default 6
}

export interface ConvertResponse {
  route: Route;
  outputBytes: Uint8Array;
  filename: string;
  mimeType: string;
  warnings: ConversionWarning[];
  stats: { waypointCount: number; totalDistanceNm: number; durationMs: number };
}
