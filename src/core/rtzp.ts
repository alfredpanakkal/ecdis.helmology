// RTZP: a ZIP container holding exactly one .rtz file.
// Extraction is streamed and bounded; unrelated archive entries are never extracted.
import { Unzip, UnzipInflate } from 'fflate';
import type { ConversionWarning, FormatId, Route } from './model';
import { parseRtz } from './parsers/rtz';

export const MAX_UNZIPPED_BYTES = 1 * 1024 * 1024; // IEC RTZ uncompressed-file limit
export const MAX_COMPRESSED_BYTES = 10 * 1024 * 1024; // 10 MB archive input
const MAX_ARCHIVE_ENTRIES = 100;

export function parseRtzp(zipBytes: Uint8Array, sourceFormat: FormatId = 'rtzp'): {
  route: Route;
  warnings: ConversionWarning[];
} {
  if (zipBytes.byteLength > MAX_COMPRESSED_BYTES) {
    throw new Error('RTZP archive exceeds the compressed size limit.');
  }

  const chunks: Uint8Array[] = [];
  let extractedBytes = 0;
  let entryCount = 0;
  let rtzCount = 0;
  let failure: Error | undefined;
  const unzipper = new Unzip();
  unzipper.register(UnzipInflate);

  unzipper.onfile = (file) => {
    entryCount += 1;
    if (entryCount > MAX_ARCHIVE_ENTRIES) {
      throw new Error('RTZP archive contains too many entries.');
    }

    if (!file.name.toLowerCase().endsWith('.rtz')) return;

    rtzCount += 1;
    if (rtzCount > 1) {
      throw new Error('Invalid RTZP file: multiple .rtz files inside the container, exactly one expected.');
    }
    if (
      file.name.includes('..') ||
      file.name.startsWith('/') ||
      file.name.startsWith('\\\\') ||
      /^[a-z]:/i.test(file.name)
    ) {
      throw new Error('Invalid RTZP file: unsafe path inside the container.');
    }
    if (file.originalSize !== undefined && file.originalSize > MAX_UNZIPPED_BYTES) {
      throw new Error('RTZP file exceeds the unzipped size limit.');
    }

    file.ondata = (err, chunk) => {
      if (err) {
        failure = new Error('Invalid RTZP file: unable to extract the route.');
        file.terminate?.();
        return;
      }
      extractedBytes += chunk.byteLength;
      if (extractedBytes > MAX_UNZIPPED_BYTES) {
        failure = new Error('RTZP file exceeds the unzipped size limit.');
        file.terminate?.();
        return;
      }
      chunks.push(chunk);
    };
    file.start();
  };

  try {
    unzipper.push(zipBytes, true);
  } catch (err) {
    if (err instanceof Error && /unsafe path|multiple \.rtz|too many entries|size limit/.test(err.message)) {
      throw err;
    }
    throw new Error('Invalid RTZP file: not a readable ZIP container.');
  }

  if (failure) throw failure;
  if (rtzCount === 0) {
    throw new Error('Invalid RTZP file: no .rtz file inside the container.');
  }

  const data = new Uint8Array(extractedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    data.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let xmlText: string;
  try {
    xmlText = new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw new Error('Invalid RTZP file: route entry is not valid UTF-8.');
  }
  const parsed = parseRtz(xmlText, sourceFormat);
  parsed.route.meta.sourceFormat = 'rtzp';
  return parsed;
}
