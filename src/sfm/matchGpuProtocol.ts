import type { GpuMatchBeginResult } from 'websfm-core/gpu-match';
import type { GpuVerifyPairInput, GpuVerifyPairResult } from './gpuVerify';
import type { GpuVladTopKResult } from './gpuVlad';
import type {
  GlobalSfmImageInput,
  GlobalSfmOptions,
  GlobalSfmPairInput,
  GlobalSfmResult,
} from './sfmReconstructProtocol';

/**
 * Typed request/response protocol for `src/sfm/workers/matchGpu.worker.ts`.
 */

export interface GpuSiftWorkerOutput {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly count: number;
  readonly xyScaleRespAngle: Float32Array;
  readonly rgb: Uint8Array;
  readonly descriptorsU8: Uint8Array;
  readonly ms: number;
  readonly cachedOnGpu: boolean;
  readonly prewarmRgba?: Uint8Array<ArrayBuffer>;
  readonly prewarmWidth?: number;
  readonly prewarmHeight?: number;
}

export interface GpuUploadResult {
  readonly ok: true;
  readonly n: number;
  readonly dim: number;
  readonly bytes: number;
  readonly isU8: boolean;
  readonly cached: true;
}

export interface GpuMatchBatchPairInput {
  readonly idA: string | null;
  readonly idB: string | null;
  readonly descA: Float32Array | Uint8Array | null;
  readonly descB: Float32Array | Uint8Array | null;
  readonly dim: number;
  readonly ratioThreshold: number;
  readonly crossCheck: boolean;
}

export interface GpuMatchBatchItemResult {
  readonly index: number;
  readonly pairs: Uint32Array;
  readonly distances: Float32Array;
  readonly count: number;
  readonly nA: number;
  readonly nB: number;
  readonly gpuMs: number;
  readonly overflowFallback?: boolean;
}

export interface GpuMatchBatchResult {
  readonly needs: readonly string[];
  readonly results: readonly (GpuMatchBatchItemResult | null)[];
}

export type GpuMatchWorkerRequest =
  | {
      readonly id: number;
      readonly type: 'begin';
      readonly runId: string;
      readonly cacheBudgetBytes: number;
    }
  | {
      readonly id: number;
      readonly type: 'upload';
      readonly runId: string;
      readonly key: string;
      readonly desc: Float32Array | Uint8Array;
      readonly dim: number;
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
      readonly type: 'matchBatch';
      readonly runId: string;
      readonly pairs: readonly GpuMatchBatchPairInput[];
    }
  | {
      readonly id: number;
      readonly type: 'vladEncodeBatch';
      readonly runId: string;
      readonly images: readonly Uint8Array[];
      readonly codebook: Float32Array;
      readonly dim: number;
      readonly words: number;
    }
  | {
      readonly id: number;
      readonly type: 'vladTopK';
      readonly runId: string;
      readonly vectors: Float32Array;
      readonly count: number;
      readonly dim: number;
      readonly k: number;
    }
  | {
      readonly id: number;
      readonly type: 'vladTrainCodebook';
      readonly runId: string;
      readonly samples: Float32Array;
      readonly dim: number;
      readonly words: number;
      readonly iterations?: number;
      readonly seed?: number;
    }
  | {
      readonly id: number;
      readonly type: 'verifyBatch';
      readonly runId: string;
      readonly pairs: readonly GpuVerifyPairInput[];
    }
  | {
      readonly id: number;
      readonly type: 'vladEncodeResidentBatch';
      readonly runId: string;
      readonly ids: readonly string[];
      readonly codebook: Float32Array;
      readonly dim: number;
      readonly words: number;
    }
  | {
      readonly id: number;
      readonly type: 'runGlobalSfm';
      readonly runId: string;
      readonly images: readonly GlobalSfmImageInput[];
      readonly pairs: readonly GlobalSfmPairInput[];
      readonly options?: Omit<GlobalSfmOptions, 'onLog' | 'onProgress'>;
    }
  | {
      readonly id: number;
      readonly type: 'detectGpu';
      readonly runId: string;
      readonly uuid: string;
      readonly blob: Blob;
      readonly bitmap?: ImageBitmap;
      readonly maxImageSize: number;
      readonly contrastThreshold?: number;
      readonly maxKeypoints?: number;
      readonly maxOrientations?: number;
      readonly faintRetry?: boolean;
      readonly prewarmTarget?: { readonly targetWidth: number; readonly targetHeight: number } | null;
    }
  | {
      readonly id: number;
      readonly type: 'end';
      readonly runId: string;
    };

export type GpuMatchWorkerResponse =
  | { readonly id: number; readonly ok: true; readonly type: 'begin'; readonly result: GpuMatchBeginResult }
  | { readonly id: number; readonly ok: true; readonly type: 'upload'; readonly result: GpuUploadResult }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'match';
      readonly needs?: readonly string[];
      readonly pairs?: Uint32Array;
      readonly distances?: Float32Array;
      readonly count?: number;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'matchBatch';
      readonly needs: readonly string[];
      readonly results: readonly (GpuMatchBatchItemResult | null)[];
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'vladEncodeBatch';
      readonly vectors: Float32Array | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'vladEncodeResidentBatch';
      readonly vectors: readonly (Float32Array | null)[] | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'runGlobalSfm';
      readonly result: GlobalSfmResult | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'vladTopK';
      readonly result: GpuVladTopKResult | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'vladTrainCodebook';
      readonly result: { readonly codebook: Float32Array; readonly words: number; readonly iterations: number } | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'verifyBatch';
      readonly results: readonly (GpuVerifyPairResult | null)[] | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'detectGpu';
      readonly result: GpuSiftWorkerOutput | null;
    }
  | { readonly id: number; readonly ok: true; readonly type: 'end' }
  | { readonly id: number; readonly ok: false; readonly error: string };
