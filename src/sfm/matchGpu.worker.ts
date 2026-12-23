import {
  beginGpuMatchRun,
  endGpuMatchRun,
  matchDescriptorsGpu,
  type GpuMatchBeginResult,
} from 'websfm-core/gpu-match';
import { packMatchPairs, toErrorMessage } from './workerUtils';

export type GpuMatchWorkerRequest =
  | {
      readonly id: number;
      readonly type: 'begin';
      readonly runId: string;
      readonly cacheBudgetBytes: number;
    }
  | {
      readonly id: number;
      readonly type: 'match';
      readonly runId: string;
      readonly idA: string | null;
      readonly idB: string | null;
      readonly descA: Float32Array | Uint8Array | null;
      readonly descB: Float32Array | Uint8Array | null;
      readonly dim: number;
      readonly ratioThreshold: number;
      readonly crossCheck: boolean;
    }
  | {
      readonly id: number;
      readonly type: 'end';
      readonly runId: string;
    };

export type GpuMatchWorkerResponse =
  | { readonly id: number; readonly ok: true; readonly type: 'begin'; readonly result: GpuMatchBeginResult }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'match';
      readonly needs?: readonly string[];
      readonly pairs?: Uint32Array;
      readonly distances?: Float32Array;
      readonly count?: number;
    }
  | { readonly id: number; readonly ok: true; readonly type: 'end' }
  | { readonly id: number; readonly ok: false; readonly error: string };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<GpuMatchWorkerRequest>) => void) | null;
  postMessage(message: GpuMatchWorkerResponse, transfer?: Transferable[]): void;
};

/**
 * Ephemeral WebGPU matcher worker.
 * Callers MUST terminate this worker in a `finally` block after each matching
 * run so upstream `device.js`'s cached singleton GPU device releases VRAM.
 */
workerScope.onmessage = (event: MessageEvent<GpuMatchWorkerRequest>) => {
  void handleMessage(event.data);
};

async function handleMessage(msg: GpuMatchWorkerRequest): Promise<void> {
  if (!msg) return;

  try {
    if (msg.type === 'begin') {
      const result = await beginGpuMatchRun({
        runId: msg.runId,
        cacheBudgetBytes: msg.cacheBudgetBytes,
      });
      const response: GpuMatchWorkerResponse = { id: msg.id, ok: true, type: 'begin', result };
      workerScope.postMessage(response);
      return;
    }

    if (msg.type === 'match') {
      const result = await matchDescriptorsGpu({
        runId: msg.runId,
        idA: msg.idA,
        idB: msg.idB,
        descA: msg.descA,
        descB: msg.descB,
        dim: msg.dim,
        ratioThreshold: msg.ratioThreshold,
        crossCheck: msg.crossCheck,
      });

      if ('needs' in result) {
        const response: GpuMatchWorkerResponse = {
          id: msg.id,
          ok: true,
          type: 'match',
          needs: result.needs,
        };
        workerScope.postMessage(response);
        return;
      }

      const { pairs, distances, count } = packMatchPairs(result.matches);

      const response: GpuMatchWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'match',
        pairs,
        distances,
        count,
      };
      workerScope.postMessage(response, [pairs.buffer, distances.buffer]);
      return;
    }

    if (msg.type === 'end') {
      endGpuMatchRun({ runId: msg.runId });
      const response: GpuMatchWorkerResponse = { id: msg.id, ok: true, type: 'end' };
      workerScope.postMessage(response);
    }
  } catch (error) {
    const response: GpuMatchWorkerResponse = {
      id: msg.id,
      ok: false,
      error: toErrorMessage(error),
    };
    workerScope.postMessage(response);
  }
}
