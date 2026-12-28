import { ensureOwnTransferable } from '../../utils/transferables';
import type { LiveSnapshotPayload } from '../sfmReconstructProtocol';
import { toErrorMessage } from '../workerUtils';
import { tryInitReconstructionWasm } from './pnp';
import { runKeystoneRoundsAsync } from './refiner';
import {
  createKeystoneSceneState,
  type KeystoneOptions,
  type KeystoneProgress,
  type KeystoneResult,
  type KeystoneSerializedState,
} from './types';

export interface KeystoneWorkerRequest {
  readonly id: number;
  readonly type: 'refine';
  readonly state: KeystoneSerializedState;
  readonly options?: KeystoneOptions;
  readonly minRegInliers?: number;
}

export type KeystoneWorkerResponse =
  | {
      readonly id: number;
      readonly type: 'progress';
      readonly progress: KeystoneProgress;
    }
  | {
      readonly id: number;
      readonly type: 'snapshot';
      readonly snapshot: LiveSnapshotPayload;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'refine';
      readonly result: KeystoneResult;
    }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<KeystoneWorkerRequest>) => void) | null;
  postMessage(message: KeystoneWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event: MessageEvent<KeystoneWorkerRequest>) => {
  void handleRequest(event.data);
};

async function handleRequest(msg: KeystoneWorkerRequest): Promise<void> {
  if (!msg || msg.type !== 'refine') return;
  let gpuDevice: GPUDevice | null = null;
  try {
    // Opportunistically load websfm-core's WASM reconstruction module for P3P solve_pnp.
    await tryInitReconstructionWasm();

    if (typeof navigator !== 'undefined' && navigator.gpu) {
      try {
        const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (adapter) gpuDevice = await adapter.requestDevice();
      } catch {
        gpuDevice = null;
      }
    }

    const state = createKeystoneSceneState(msg.state, msg.options);
    const result = await runKeystoneRoundsAsync(state, msg.options, {
      gpuDevice,
      minRegInliers: msg.minRegInliers,
      onProgress: (progress) => {
        workerScope.postMessage({ id: msg.id, type: 'progress', progress });
      },
      onLiveSnapshot: (snapshot) => {
        const transfer = new Set<ArrayBuffer>();
        const pos = ensureOwnTransferable(snapshot.pos, transfer);
        const col = snapshot.col ? ensureOwnTransferable(snapshot.col, transfer) : null;
        workerScope.postMessage(
          {
            id: msg.id,
            type: 'snapshot',
            snapshot: { cameras: snapshot.cameras, pos, col },
          },
          [...transfer],
        );
      },
    });

    const transfer = new Set<ArrayBuffer>();
    const pts = result.points;
    const transferableResult: KeystoneResult = {
      status: result.status,
      cameras: result.cameras,
      points: {
        pos: ensureOwnTransferable(pts.pos, transfer),
        col: pts.col ? ensureOwnTransferable(pts.col, transfer) : null,
        colorMask: pts.colorMask ? ensureOwnTransferable(pts.colorMask, transfer) : null,
        errors: pts.errors ? ensureOwnTransferable(pts.errors, transfer) : null,
        viewUuids: [...pts.viewUuids],
        vcount: ensureOwnTransferable(pts.vcount, transfer),
        vcam: ensureOwnTransferable(pts.vcam, transfer),
        vkp: ensureOwnTransferable(pts.vkp, transfer),
        vx: pts.vx ? ensureOwnTransferable(pts.vx, transfer) : null,
        vy: pts.vy ? ensureOwnTransferable(pts.vy, transfer) : null,
      },
      report: result.report,
    };

    workerScope.postMessage(
      { id: msg.id, ok: true, type: 'refine', result: transferableResult },
      [...transfer],
    );
  } catch (error) {
    workerScope.postMessage({
      id: msg.id,
      ok: false,
      error: toErrorMessage(error),
    });
  } finally {
    try {
      gpuDevice?.destroy();
    } catch {
      // Ignore destroy errors during worker teardown.
    }
  }
}
