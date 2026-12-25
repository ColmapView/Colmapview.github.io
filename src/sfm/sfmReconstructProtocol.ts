/**
 * Typed request/response protocol for `src/sfm/sfm.worker.ts`.
 */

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

export interface SfmReconstructWorkerRequest {
  readonly id: number;
  readonly type: 'reconstruct';
  readonly input: Record<string, unknown>;
  readonly liveSnapshots?: boolean;
  readonly snapshotIntervalMs?: number;
}

export type SfmReconstructWorkerResponse =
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
