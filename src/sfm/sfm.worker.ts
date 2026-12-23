import { installEnglishErrors, renderEnglish } from 'websfm-core/i18n-en';
import { reconstruct } from 'websfm-core/sfm';
import { makePackedPoints as makePackedPointsTyped } from 'websfm-core/src/core/sfm/resultCodec.js';
import { wrapPackedMatches as wrapPackedMatchesTyped } from 'websfm-core/src/core/sfm/matchCodec.js';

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

export interface PackedSparsePointColumns {
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
  readonly colorMask: Uint8Array | null;
  readonly viewUuids: readonly string[];
  readonly vcount: Uint32Array;
  readonly vcam: Uint32Array;
  readonly vkp: Uint32Array;
  readonly vx: Float32Array | null;
  readonly vy: Float32Array | null;
}

export interface SerializedSfmCamera {
  readonly uuid: string;
  readonly R: readonly (readonly number[])[];
  readonly t: readonly [number, number, number];
  readonly K: {
    readonly fx: number;
    readonly fy: number;
    readonly cx: number;
    readonly cy: number;
  };
  readonly rs?: unknown;
}

export interface SerializedSecondaryModel {
  readonly name?: string;
  readonly cameras: readonly SerializedSfmCamera[];
  readonly points: PackedSparsePointColumns;
  readonly componentImageUuids: readonly string[];
  readonly summary?: Record<string, unknown> | null;
  readonly alignment?: Record<string, unknown>;
}

export interface SerializedReconstructResult {
  readonly status: string;
  readonly reason?: string;
  readonly cameras: readonly SerializedSfmCamera[];
  readonly points: PackedSparsePointColumns;
  readonly summary: Record<string, unknown> | null;
  readonly secondaryModels: readonly SerializedSecondaryModel[];
}

export interface LiveSnapshotPayload {
  readonly cameras: readonly SerializedSfmCamera[];
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
}

export type RetrievalTaskRequest =
  | {
      readonly op: 'trainCodebook';
      readonly samples: Float32Array | Uint8Array;
      readonly dim: number;
      readonly words?: number;
      readonly iterations?: number;
      readonly seed?: number;
    }
  | {
      readonly op: 'vladEncode';
      readonly desc: Float32Array | Uint8Array;
      readonly dim: number;
      readonly codebook: Float32Array;
      readonly words: number;
    }
  | {
      readonly op: 'topKSimilar';
      readonly vectors: Float32Array;
      readonly len: number;
      readonly k: number;
      readonly from?: number;
      readonly to?: number;
      readonly transferVectors?: boolean;
    };

export type SfmWorkerRequest =
  | {
      readonly id: number;
      readonly type: 'matchWasm';
      readonly descA: Float32Array | Uint8Array;
      readonly descB: Float32Array | Uint8Array;
      readonly dim: number;
      readonly ratioThreshold: number;
      readonly crossCheck: boolean;
    }
  | {
      readonly id: number;
      readonly type: 'verify';
      readonly ptsA: Float32Array;
      readonly ptsB: Float32Array;
      readonly ransacThreshPx?: number;
      readonly maxIters?: number;
      readonly hSkipBelow?: number;
      readonly verifier?: 'ransac' | 'magsac';
      readonly order?: Uint32Array | null;
      readonly distances?: Float32Array | null;
    }
  | {
      readonly id: number;
      readonly type: 'retrieval';
      readonly task: RetrievalTaskRequest;
    }
  | {
      readonly id: number;
      readonly type: 'reconstruct';
      readonly input: Record<string, unknown>;
      readonly liveSnapshots?: boolean;
      readonly snapshotIntervalMs?: number;
    };

export type SfmWorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'matchWasm';
      readonly pairs: Uint32Array;
      readonly distances: Float32Array;
      readonly count: number;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'verify';
      readonly result: {
        readonly F: readonly (readonly number[])[];
        readonly inlierMask: Float32Array;
        readonly inlierCount: number;
        readonly hInlierCount: number | null;
        readonly spread?: {
          readonly count: number;
          readonly uniqueA: number;
          readonly uniqueB: number;
          readonly extentA: number;
          readonly extentB: number;
        };
      } | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'retrieval';
      readonly result: Record<string, unknown>;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'reconstruct';
      readonly result: SerializedReconstructResult;
    }
  | {
      readonly id: number;
      readonly type: 'progress';
      readonly done: number;
      readonly total: number;
      readonly label: string;
    }
  | {
      readonly id: number;
      readonly type: 'log';
      readonly message: string;
      readonly level: string;
      readonly category: string;
    }
  | {
      readonly id: number;
      readonly type: 'snapshot';
      readonly snapshot: LiveSnapshotPayload;
    }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };

const DEFAULT_SNAPSHOT_INTERVAL_MS = 250;

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function ownBuffer<T extends ArrayBufferView>(view: T, transferSet: Set<ArrayBuffer>): T {
  const buf = view.buffer;
  if (buf instanceof ArrayBuffer && view.byteOffset === 0 && view.byteLength === buf.byteLength) {
    transferSet.add(buf);
    return view;
  }
  const sliced = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength);
  if (sliced instanceof ArrayBuffer) {
    transferSet.add(sliced);
  }
  const Ctor = view.constructor as new (buffer: ArrayBufferLike) => T;
  return new Ctor(sliced);
}

interface SparsePointsLike {
  columns(): PackedSparsePointColumns;
}

function extractPointColumns(points: unknown, transferSet: Set<ArrayBuffer>): PackedSparsePointColumns {
  if (points && typeof (points as SparsePointsLike).columns === 'function') {
    const c = (points as SparsePointsLike).columns();
    return {
      pos: ownBuffer(c.pos, transferSet),
      col: c.col ? ownBuffer(c.col, transferSet) : null,
      colorMask: c.colorMask ? ownBuffer(c.colorMask, transferSet) : null,
      viewUuids: [...c.viewUuids],
      vcount: ownBuffer(c.vcount, transferSet),
      vcam: ownBuffer(c.vcam, transferSet),
      vkp: ownBuffer(c.vkp, transferSet),
      vx: c.vx ? ownBuffer(c.vx, transferSet) : null,
      vy: c.vy ? ownBuffer(c.vy, transferSet) : null,
    };
  }
  return {
    pos: ownBuffer(new Float64Array(0), transferSet),
    col: null,
    colorMask: null,
    viewUuids: [],
    vcount: ownBuffer(new Uint32Array(0), transferSet),
    vcam: ownBuffer(new Uint32Array(0), transferSet),
    vkp: ownBuffer(new Uint32Array(0), transferSet),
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
  onmessage: ((event: MessageEvent<SfmWorkerRequest>) => void) | null;
  postMessage(message: SfmWorkerResponse, transfer?: Transferable[]): void;
};

workerScope.onmessage = (event: MessageEvent<SfmWorkerRequest>) => {
  void handleMessage(event.data);
};

async function handleMessage(msg: SfmWorkerRequest): Promise<void> {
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
          const event: SfmWorkerResponse = {
            id: msg.id,
            type: 'progress',
            done,
            total,
            label: formatSfmText(label),
          };
          workerScope.postMessage(event);
        },
        onLog: (message: unknown, level: string, category: string) => {
          const event: SfmWorkerResponse = {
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
              const pos = ownBuffer(snap.pos, transferSet);
              const col = snap.col ? ownBuffer(snap.col, transferSet) : null;
              const event: SfmWorkerResponse = {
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

      const response: SfmWorkerResponse = {
        id: msg.id,
        ok: true,
        type: 'reconstruct',
        result,
      };
      workerScope.postMessage(response, [...transferSet]);
    }
  } catch (error) {
    const response: SfmWorkerResponse = {
      id: msg.id,
      ok: false,
      error: toErrorMessage(error),
    };
    workerScope.postMessage(response);
  }
}
