// RTZP: a ZIP container holding exactly one .rtz file.
// Guarded: zip-bomb size cap, path traversal rejected, no silent guessing.
import { unzipSync } from 'fflate';
import type { ConversionWarning, FormatId, Route } from './model';
import { parseRtz } from './parsers/rtz';

export const MAX_UNZIPPED_BYTES = 10 * 1024 * 1024; // 10 MB zip-bomb guard

export function parseRtzp(zipBytes: Uint8Array, sourceFormat: FormatId = 'rtzp'): {
  route: Route;
  warnings: ConversionWarning[];
} {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(zipBytes);
  } catch {
    throw new Error('Invalid RTZP file: not a readable ZIP container.');
  }

  const names = Object.keys(entries).filter((n) => n.toLowerCase().endsWith('.rtz'));
  if (names.length === 0) {
    throw new Error('Invalid RTZP file: no .rtz file inside the container.');
  }
  if (names.length > 1) {
    throw new Error(`Invalid RTZP file: ${names.length} .rtz files inside the container, exactly one expected.`);
  }

  const name = names[0];
  if (name.includes('..') || name.startsWith('/')) {
    throw new Error('Invalid RTZP file: unsafe path inside the container.');
  }

  const data = entries[name];
  if (data.byteLength > MAX_UNZIPPED_BYTES) {
    throw new Error('RTZP file exceeds the unzipped size limit.');
  }

  const xmlText = new TextDecoder().decode(data);
  const parsed = parseRtz(xmlText, sourceFormat);
  parsed.route.meta.sourceFormat = 'rtzp';
  return parsed;
}
