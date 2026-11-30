// Typed Promise client for the route worker, with timeout and termination.
import type { ConvertOptions, ConvertResponse, FormatId } from '../core/model';
import type { WorkerRequest, WorkerResponseOk, WorkerResponseErr } from './route.worker';

export class WorkerTimeoutError extends Error {
  constructor() {
    super('Conversion timed out.');
    this.name = 'WorkerTimeoutError';
  }
}

export function convertRoute(
  file: File,
  options: ConvertOptions,
  sourceFormat?: FormatId,
  timeoutMs = 30000,
): Promise<WorkerResponseOk['data'] & { densifiedPoints: Array<{ lat: number; lon: number }> }> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./route.worker.ts', import.meta.url), { type: 'module' });
    const id = crypto.randomUUID();

    const timer = setTimeout(() => {
      worker.terminate();
      reject(new WorkerTimeoutError());
    }, timeoutMs);

    const cleanup = () => {
      clearTimeout(timer);
      worker.terminate();
    };

    worker.onmessage = (ev: MessageEvent<WorkerResponseOk | WorkerResponseErr>) => {
      cleanup();
      if (ev.data.ok) {
        resolve({ ...ev.data.data, densifiedPoints: ev.data.densifiedPoints });
      } else {
        reject(new Error(ev.data.error));
      }
    };
    worker.onerror = (ev) => {
      cleanup();
      reject(new Error(ev.message || 'Conversion failed.'));
    };

    file.arrayBuffer().then((buf) => {
      const req: WorkerRequest = {
        id,
        fileBytes: new Uint8Array(buf),
        filename: file.name,
        sourceFormat,
        options,
      };
      worker.postMessage(req);
    }).catch(() => {
      cleanup();
      reject(new Error('Could not read the file.'));
    });
  });
}
