import { tryInitReconstructionWasm } from './bundleAdjust';
import { runKeystoneRounds } from './refiner';
import type { LiveSnapshotPayload } from '../sfm.worker';
import type {
  KeystoneOptions,
  KeystoneProgress,
  KeystoneResult,
  KeystoneSceneState,
  KeystoneSerializedState,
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

function ownBuffer<T extends ArrayBufferView>(view: T, transfer: Set<ArrayBuffer>): T {
  const buf = view.buffer;
  if (buf instanceof ArrayBuffer && view.byteOffset === 0 && view.byteLength === buf.byteLength) {
    transfer.add(buf);
    return view;
  }
  const copy = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
  transfer.add(copy);
  const Ctor = view.constructor as new (b: ArrayBuffer) => T;
  return new Ctor(copy);
}

function hydrateState(s: KeystoneSerializedState): KeystoneSceneState {
  return {
    ...s,
    rays: new Float64Array(s.numKeypoints * 3),
    raysDirty: true,
    maxAngleErrorRad: (2.0 * Math.PI) / 180.0,
    minTriangulationAngleRad: (1.5 * Math.PI) / 180.0,
    maxReprojectionErrorPx: 4.0,
  };
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<KeystoneWorkerRequest>) => void) | null;
  postMessage(message: KeystoneWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event: MessageEvent<KeystoneWorkerRequest>) => {
  void handleRequest(event.data);
};

async function handleRequest(msg: KeystoneWorkerRequest): Promise<void> {
  if (!msg || msg.type !== 'refine') return;
  try {
    // Opportunistically load websfm-core's WASM reconstruction module for P3P solve_pnp.
    await tryInitReconstructionWasm();

    const state = hydrateState(msg.state);
    const result = runKeystoneRounds(state, msg.options, {
      minRegInliers: msg.minRegInliers,
      onProgress: (progress) => {
        workerScope.postMessage({ id: msg.id, type: 'progress', progress });
      },
      onLiveSnapshot: (snapshot) => {
        const transfer = new Set<ArrayBuffer>();
        const pos = ownBuffer(snapshot.pos, transfer);
        const col = snapshot.col ? ownBuffer(snapshot.col, transfer) : null;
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
        pos: ownBuffer(pts.pos, transfer),
        col: pts.col ? ownBuffer(pts.col, transfer) : null,
        colorMask: pts.colorMask ? ownBuffer(pts.colorMask, transfer) : null,
        errors: pts.errors ? ownBuffer(pts.errors, transfer) : null,
        viewUuids: [...pts.viewUuids],
        vcount: ownBuffer(pts.vcount, transfer),
        vcam: ownBuffer(pts.vcam, transfer),
        vkp: ownBuffer(pts.vkp, transfer),
        vx: pts.vx ? ownBuffer(pts.vx, transfer) : null,
        vy: pts.vy ? ownBuffer(pts.vy, transfer) : null,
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
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
