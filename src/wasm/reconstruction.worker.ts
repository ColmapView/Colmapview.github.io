import { ReconstructionAuthority } from './reconstructionAuthority';
import {
  isReconstructionCancellation, isReconstructionExportFiles, isReconstructionRequest, reconstructionResultTransfers,
  type ReconstructionLoadFiles, type ReconstructionOriginalExport, type ReconstructionResponse,
} from './reconstructionProtocol';
import { releaseTemporaryExports, temporaryExportsFor } from '../parsers/exportStorage';
import { appLogger } from '../utils/logger';
import { shouldPageReconstruction } from '../paging/policy';

const authority = new ReconstructionAuthority();
let generation: number | null = null;
let originals: ReconstructionLoadFiles | undefined;
let queue = Promise.resolve();
const pending = new Map<number, AbortController>();
const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage: (message: ReconstructionResponse, transfer?: ArrayBuffer[]) => void;
};

workerScope.onmessage = event => {
  const request = event.data;
  if (isReconstructionCancellation(request)) {
    if (request.generation === generation) pending.get(request.requestId)?.abort();
    return;
  }
  if (!isReconstructionRequest(request)) return;
  if (generation !== null && generation !== request.generation) return;
  generation = request.generation;
  const envelope = { requestId: request.requestId, generation: request.generation, operation: request.operation };
  if (request.operation === 'dispose') {
    // Do not enqueue cancellation behind the scan it needs to interrupt.
    for (const controller of pending.values()) controller.abort();
    originals = undefined;
    queue = Promise.all([queue, authority.dispose()]).then(
      () => workerScope.postMessage({ ...envelope, type: 'result', result: null }),
      error => workerScope.postMessage({ ...envelope, type: 'error', error: { code: 'operation', message: String(error) } }),
    );
    return;
  }
  const controller = new AbortController();
  pending.set(request.requestId, controller);
  // Serialize edits/exports with observation access; embind memory must have exactly one active owner.
  queue = queue.then(async () => {
    try {
      if (controller.signal.aborted) return;
      const source = originals;
      const result = await authority.execute(request, phase => workerScope.postMessage({ ...envelope, type: 'progress', phase }), controller.signal);
      if (request.operation === 'load' && !controller.signal.aborted) originals = shouldPageReconstruction(request.payload) ? request.payload : undefined;
      if (request.operation === 'export' && source && isReconstructionExportFiles(result)) {
        let originalExports: ReconstructionOriginalExport[] | undefined;
        if (result['images.bin'] === source.imagesFile) originalExports = ['images.bin'];
        if (result['points3D.bin'] === source.points3DFile) (originalExports ??= []).push('points3D.bin');
        const temporaryExports = temporaryExportsFor(result);
        let delivered = false;
        try {
          if (!controller.signal.aborted) {
            workerScope.postMessage({ ...envelope, type: 'result', result, originalExports, temporaryExports }, reconstructionResultTransfers(result));
            delivered = true;
          }
        } finally {
          // Locks are exclusive. Release after posting so UI adoption can
          // acquire them; an undelivered export has no consumer and is removed.
          if (temporaryExports) await releaseTemporaryExports(temporaryExports, delivered)
            .catch(error => appLogger.warn('[Reconstruction] Failed to release worker exports:', error));
        }
      } else if (!controller.signal.aborted) {
        workerScope.postMessage({ ...envelope, type: 'result', result }, reconstructionResultTransfers(result));
      }
    } catch (error) {
      if (!controller.signal.aborted) workerScope.postMessage({ ...envelope, type: 'error', error: {
        code: request.operation === 'load' ? 'input' : 'operation',
        message: error instanceof Error ? error.message : String(error),
      } });
    } finally {
      pending.delete(request.requestId);
    }
  });
};
