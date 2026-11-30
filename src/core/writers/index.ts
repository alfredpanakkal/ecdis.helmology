// Writer dispatch. Unknown target format is an explicit error, never a guess.
import type { ConversionWarning, ConvertOptions, Route } from '../model';
import { writeRtz } from './rtz';
import { writeGpx } from './gpx';
import { writeKml } from './kml';
import { writeCsv, writeFuruno } from './csv';

export interface WriteResult {
  bytes: Uint8Array;
  filename: string;
  mimeType: string;
  warnings: ConversionWarning[];
  unverified?: boolean;
}

export function writeRoute(route: Route, options: ConvertOptions): WriteResult {
  switch (options.targetFormat) {
    case 'rtz': {
      const version = options.rtzVersion ?? '1.0';
      const r = writeRtz(route, version);
      return { ...r, unverified: false };
    }
    case 'gpx': {
      const r = writeGpx(route);
      return { ...r, unverified: false };
    }
    case 'kml': {
      const r = writeKml(route);
      return { ...r, unverified: false };
    }
    case 'csv': {
      const r = writeCsv(route);
      return { ...r, unverified: false };
    }
    case 'furuno-csv':
    case 'furuno-txt': {
      const r = writeFuruno(route);
      return { bytes: r.bytes, filename: r.filename, mimeType: r.mimeType, warnings: r.warnings, unverified: r.unverified };
    }
    case 'rtzp':
    case 'jrc-csv':
      throw new Error(`Writing ${options.targetFormat} is not supported.`);
    default: {
      const never: never = options.targetFormat;
      throw new Error(`Unsupported target format: ${String(never)}`);
    }
  }
}
