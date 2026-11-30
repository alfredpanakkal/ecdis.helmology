// Format auto-detection. Never guesses: if it cannot decide, it errors.
import type { FormatId } from '../model';
import { parseRtz } from './rtz';
import { parseFuruno } from './furuno';
import { parseJrc } from './jrc';
import { parseRtzp } from '../rtzp';

export interface ParseResult {
  route: import('../model').Route;
  warnings: import('../model').ConversionWarning[];
  unverified: boolean;
}

export function detectFormat(filename: string, bytes: Uint8Array): FormatId {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.rtzp')) return 'rtzp';
  if (lower.endsWith('.rtz')) return 'rtz';
  if (lower.endsWith('.gpx')) return 'gpx';
  if (lower.endsWith('.kml')) return 'kml';
  if (lower.endsWith('.csv')) return 'csv';
  if (lower.endsWith('.txt')) return 'furuno-txt';

  // No useful extension: sniff the content.
  const head = new TextDecoder().decode(bytes.slice(0, 512)).trimStart();
  if (head.startsWith('PK')) return 'rtzp';
  if (head.startsWith('<')) {
    if (head.includes('<gpx')) return 'gpx';
    if (head.includes('<kml')) return 'kml';
    if (head.includes('<route')) return 'rtz';
  }
  throw new Error('Unknown format: cannot determine the file type. Rename the file with its proper extension.');
}

export function parseRoute(
  bytes: Uint8Array,
  filename: string,
  sourceFormat?: FormatId,
): ParseResult {
  const format = sourceFormat ?? detectFormat(filename, bytes);

  switch (format) {
    case 'rtz':
    case 'gpx':
    case 'kml':
    case 'csv': {
      // gpx/kml parsing is Phase 3 scope only as writers; if handed a gpx/kml
      // as source, we explicitly say it is unsupported as input.
      if (format !== 'rtz') {
        throw new Error(`${format.toUpperCase()} is not supported as an input format.`);
      }
      const xmlText = new TextDecoder().decode(bytes);
      const r = parseRtz(xmlText, format);
      return { route: r.route, warnings: r.warnings, unverified: false };
    }
    case 'rtzp': {
      const r = parseRtzp(bytes, format);
      return { route: r.route, warnings: r.warnings, unverified: false };
    }
    case 'furuno-csv':
    case 'furuno-txt': {
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        throw new Error('Invalid Furuno file: content is not valid UTF-8.');
      }
      const r = parseFuruno(text, format);
      return { route: r.route, warnings: r.warnings, unverified: r.unverified };
    }
    case 'jrc-csv': {
      let text: string;
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      } catch {
        throw new Error('Invalid JRC file: content is not valid UTF-8.');
      }
      const r = parseJrc(text, format);
      return { route: r.route, warnings: r.warnings, unverified: r.unverified };
    }
    default: {
      const never: never = format;
      throw new Error(`Unsupported format: ${String(never)}`);
    }
  }
}
