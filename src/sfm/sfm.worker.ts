import { installEnglishErrors, renderEnglish } from 'websfm-core/i18n-en';
import { reconstruct } from 'websfm-core/sfm';
import { makePackedPoints as makePackedPointsTyped } from 'websfm-core/src/core/sfm/resultCodec.js';
import { wrapPackedMatches as wrapPackedMatchesTyped } from 'websfm-core/src/core/sfm/matchCodec.js';
import { ensureOwnTransferable } from '../utils/transferables';
import type {
  MatchVerifyWorkerRequest,
  MatchVerifyWorkerResponse,
  RetrievalTaskRequest,
} from './matchVerifyProtocol';
import type {
  LiveSnapshotPayload,
  PackedSparsePointColumns,
  SerializedReconstructResult,
  SerializedSecondaryModel,
  SerializedSfmCamera,
  SfmReconstructWorkerRequest,
  SfmReconstructWorkerResponse,
} from './sfmReconstructProtocol';
import { toErrorMessage } from './workerUtils';

export type {
  LiveSnapshotPayload,
  PackedSparsePointColumns,
  RetrievalTaskRequest,
  SerializedReconstructResult,
  SerializedSecondaryModel,
  SerializedSfmCamera,
  SfmReconstructWorkerRequest,
  SfmReconstructWorkerResponse,
};

/** Legacy union aliases kept for backwards compatibility with existing imports. */
export type SfmWorkerRequest = MatchVerifyWorkerRequest | SfmReconstructWorkerRequest;
export type SfmWorkerResponse = MatchVerifyWorkerResponse | SfmReconstructWorkerResponse;

installEnglishErrors();

function formatSfmText(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    const rendered = renderEnglish(value);
    if (typeof rendered === 'string') return rendered;
  } catch {
    // Fall through to safe string coercion.
  }
  return value == null ? '' : String(value);
}

const DEFAULT_SNAPSHOT_INTERVAL_MS = 250;

interface SparsePointsLike {
  columns(): PackedSparsePointColumns;
}

function extractPointColumns(points: unknown, transferSet: Set<ArrayBuffer>): PackedSparsePointColumns {
  if (points && typeof (points as SparsePointsLike).columns === 'function') {
    const c = (points as SparsePointsLike).columns();
    return {
      pos: ensureOwnTransferable(c.pos, transferSet),
      col: c.col ? ensureOwnTransferable(c.col, transferSet) : null,
      colorMask: c.colorMask ? ensureOwnTransferable(c.colorMask, transferSet) : null,
      viewUuids: [...c.viewUuids],
      vcount: ensureOwnTransferable(c.vcount, transferSet),
      vcam: ensureOwnTransferable(c.vcam, transferSet),
      vkp: ensureOwnTransferable(c.vkp, transferSet),
      vx: c.vx ? ensureOwnTransferable(c.vx, transferSet) : null,
      vy: c.vy ? ensureOwnTransferable(c.vy, transferSet) : null,
    };
  }
  return {
    pos: ensureOwnTransferable(new Float64Array(0), transferSet),
    col: null,
    colorMask: null,
    viewUuids: [],
    vcount: ensureOwnTransferable(new Uint32Array(0), transferSet),
    vcam: ensureOwnTransferable(new Uint32Array(0), transferSet),
    vkp: ensureOwnTransferable(new Uint32Array(0), transferSet),
    vx: null,
    vy: null,
  };
}

function normalizeCameras(raw: unknown): SerializedSfmCamera[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const cam = entry as SerializedSfmCamera;
    return {
      uuid: cam.uuid,
      R: cam.R.map((row) => [...row]),
      t: [cam.t[0], cam.t[1], cam.t[2]],
      K: { fx: cam.K.fx, fy: cam.K.fy, cx: cam.K.cx, cy: cam.K.cy },
      ...(cam.rs !== undefined ? { rs: cam.rs } : {}),
    };
  });
}

function rehydrateReconstructInput(rawInput: Record<string, unknown>): Record<string, unknown> {
  const input: Record<string, unknown> = { ...rawInput };
  if (Array.isArray(input.pairs)) {
    wrapPackedMatchesTyped(input.pairs);
  }
  if (input.base && typeof input.base === 'object') {
    const base = input.base as Record<string, unknown>;
    const rawPoints = base.points as PackedSparsePointColumns | undefined;
    if (rawPoints && rawPoints.pos instanceof Float64Array && rawPoints.vcount instanceof Uint32Array) {
      input.base = {
        ...base,
        points: makePackedPointsTyped(rawPoints),
      };
    }
  }
  return input;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<SfmReconstructWorkerRequest>) => void) | null;
  postMessage(message: SfmReconstructWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event: MessageEvent<SfmReconstructWorkerRequest>) => {
  void handleMessage(event.data);
};

async function handleMessage(msg: SfmReconstructWorkerRequest): Promise<void> {
  if (!msg) return;

  try {
    if (msg.type === 'reconstruct') {
      const input = rehydrateReconstructInput(msg.input);
      const rawSettings =
        input.settings && typeof input.settings === 'object'
          ? (input.settings as Record<string, unknown>)
          : {};
      const existingBaSolver =
        rawSettings.baSolver && typeof rawSettings.baSolver === 'object'
          ? (rawSettings.baSolver as Record<string, unknown>)
          : {};
      const maxBaThreads = Math.min(
        12,
        Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 4) - 1),
      );
      if (
        globalThis.crossOriginIsolated === true &&
        typeof SharedArrayBuffer !== 'undefined'
      ) {
        try {
          // @ts-expect-error websfm-core/src/core/sfm/reconstruction.js has no declaration in src/types/websfmCore.d.ts
          const { startThreadPool } = (await import('websfm-core/src/core/sfm/reconstruction.js')) as {
            startThreadPool: (cap: number) => Promise<number>;
          };
          await startThreadPool(maxBaThreads);
        } catch {
          // Single-threaded fallback is handled cleanly inside websfm-core.
        }
      }
      input.settings = {
        ...rawSettings,
        baSolver: {
          ...existingBaSolver,
          threads: maxBaThreads,
        },
      };
      const enableSnapshots = msg.liveSnapshots !== false;
      const snapshotIntervalMs = msg.snapshotIntervalMs ?? DEFAULT_SNAPSHOT_INTERVAL_MS;
      let lastSnapshotAt = -Infinity;

      const rawResult = await reconstruct(input, {
        onProgress: (done: number, total: number, label: unknown) => {
          const event: SfmReconstructWorkerResponse = {
            id: msg.id,
            type: 'progress',
            done,
            total,
            label: formatSfmText(label),
          };
          workerScope.postMessage(event);
        },
        onLog: (message: unknown, level: string, category: string) => {
          const event: SfmReconstructWorkerResponse = {
            id: msg.id,
            type: 'log',
            message: formatSfmText(message),
            level,
            category,
          };
          workerScope.postMessage(event);
        },
        onSnapshot: enableSnapshots
          ? (snap: LiveSnapshotPayload) => {
              const now = Date.now();
              if (now - lastSnapshotAt < snapshotIntervalMs) return;
              lastSnapshotAt = now;
              const transferSet = new Set<ArrayBuffer>();
              const pos = ensureOwnTransferable(snap.pos, transferSet);
              const col = snap.col ? ensureOwnTransferable(snap.col, transferSet) : null;
              const event: SfmReconstructWorkerResponse = {
                id: msg.id,
                type: 'snapshot',
                snapshot: {
                  cameras: normalizeCameras(snap.cameras),
                  pos,
                  col,
                },
              };
              workerScope.postMessage(event, [...transferSet]);
            }
          : undefined,
      });

      const transferSet = new Set<ArrayBuffer>();
      const rawSecondary = Array.isArray(rawResult.secondaryModels) ? rawResult.secondaryModels : [];
      const secondaryModels: SerializedSecondaryModel[] = rawSecondary.map((model: unknown) => {
        const m = model as Record<string, unknown>;
        return {
          name: typeof m.name === 'string' ? m.name : undefined,
          cameras: normalizeCameras(m.cameras),
          points: extractPointColumns(m.points, transferSet),
          componentImageUuids: Array.isArray(m.componentImageUuids)
            ? m.componentImageUuids.filter((u): u is string => typeof u === 'string')
            : [],
          summary:
            m.summary && typeof m.summary === 'object'
              ? (m.summary as Record<string, unknown>)
              : null,
          alignment:
            m.alignment && typeof m.alignment === 'object'
              ? (m.alignment as Record<string, unknown>)
              : undefined,
        };
      });

      const result: SerializedReconstructResult = {
        status: typeof rawResult.status === 'string' ? rawResult.status : 'error',
        reason: rawResult.reason !== undefined ? formatSfmText(rawResult.reason) : undefined,
        cameras: normalizeCameras(rawResult.cameras),
        points: extractPointColumns(rawResult.points, transferSet),
        summary:
          rawResult.summary && typeof rawResult.summary === 'object'
            ? (rawResult.summary as Record<string, unknown>)
            : null,
        secondaryModels,
      };

      const response: SfmReconstructWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'reconstruct',
        result,
      };
      workerScope.postMessage(response, [...transferSet]);
    }
  } catch (error) {
    const response: SfmReconstructWorkerResponse = {
      id: msg.id,
      ok: false,
      error: toErrorMessage(error),
    };
    workerScope.postMessage(response);
  }
}
