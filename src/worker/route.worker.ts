// Web Worker entrypoint. No route file ever leaves the browser.
import type { ConvertOptions, ConvertResponse } from '../core/model';
import { parseRoute } from '../core/parsers';
import { writeRoute } from '../core/writers';
import { validateRoute } from '../core/validator';
import { gcDistanceNm, rlDistanceNm, densifyGcNm } from '../core/geodetic';

export const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB, confirm with route owner

export interface WorkerRequest {
  id: string;
  fileBytes: Uint8Array;
  filename: string;
  sourceFormat?: import('../core/model').FormatId;
  options: ConvertOptions;
}

export interface WorkerResponseOk { id: string; ok: true; data: ConvertResponse; densifiedPoints: Array<{ lat: number; lon: number }> }
export interface WorkerResponseErr { id: string; ok: false; error: string }

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const start = performance.now();
  const { id, fileBytes, filename, sourceFormat, options } = event.data;
  try {
    if (fileBytes.byteLength > MAX_FILE_BYTES) {
      throw new Error('File is larger than the 5 MB limit.');
    }
    if (fileBytes.byteLength === 0) {
      throw new Error('File is empty.');
    }

    const parsed = parseRoute(fileBytes, filename, sourceFormat);
    const valWarnings = validateRoute(parsed.route);
    const hasErrors = [...parsed.warnings, ...valWarnings].some((w) => w.severity === 'error');
    const written = writeRoute(parsed.route, options);

    // Densification only when explicitly requested. Generated points stay
    // separate from the original waypoints.
    const densifiedPoints: Array<{ lat: number; lon: number }> = [];
    if (options.densifyGcStepNm !== undefined && !hasErrors) {
      const wps = parsed.route.waypoints;
      for (let i = 0; i < wps.length - 1; i++) {
        if (wps[i + 1].leg?.geometry === 'Orthodrome') {
          densifiedPoints.push(
            ...densifyGcNm(wps[i].lat, wps[i].lon, wps[i + 1].lat, wps[i + 1].lon, options.densifyGcStepNm),
          );
        }
      }
      if (densifiedPoints.length > 0) {
        parsed.warnings.push({
          code: 'GC_DENSIFIED',
          severity: 'info',
          message: 'Great-circle densification ran: generated points are separate from the original waypoints.',
        });
      }
    }

    let totalDistanceNm: number | null = 0;
    const wps = parsed.route.waypoints;
    const inferredLegs: number[] = [];
    if (hasErrors) {
      // Never report a distance as if the route were valid.
      totalDistanceNm = null;
      parsed.warnings.push({
        code: 'DISTANCE_NOT_COMPUTED',
        severity: 'error',
        message: 'Total distance not computed: the route has error-level problems.',
      });
    } else {
      for (let i = 0; i < wps.length - 1; i++) {
        const leg = wps[i + 1].leg;
        if (leg?.geometrySource === 'inferred') inferredLegs.push(i + 1);
        totalDistanceNm! += leg?.geometry === 'Orthodrome'
          ? gcDistanceNm(wps[i].lat, wps[i].lon, wps[i + 1].lat, wps[i + 1].lon)
          : rlDistanceNm(wps[i].lat, wps[i].lon, wps[i + 1].lat, wps[i + 1].lon);
      }
      if (inferredLegs.length > 0) {
        parsed.warnings.push({
          code: 'GEOMETRY_INFERRED_LEGS',
          severity: 'warning',
          message: `Legs after waypoints ${inferredLegs.join(', ')} used inferred (not explicit) geometry for the distance.`,
        });
      }
    }

    const response: ConvertResponse = {
      route: parsed.route,
      outputBytes: written.bytes,
      filename: written.filename,
      mimeType: written.mimeType,
      warnings: [...parsed.warnings, ...valWarnings, ...written.warnings],
      stats: {
        waypointCount: wps.length,
        totalDistanceNm: totalDistanceNm === null ? NaN : Number(totalDistanceNm.toFixed(2)),
        durationMs: Number((performance.now() - start).toFixed(2)),
      },
    };
    const transfer = { buffer: response.outputBytes.buffer } satisfies Transferable;
    (self as unknown as Worker).postMessage({ id, ok: true, data: response, densifiedPoints }, [transfer.buffer]);
  } catch (err) {
    // User-safe message only, no stack traces.
    (self as unknown as Worker).postMessage({
      id,
      ok: false,
      error: err instanceof Error ? err.message : 'Unknown conversion error',
    });
  }
};
