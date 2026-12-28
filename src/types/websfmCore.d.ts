declare module 'websfm-core' {
  export function cloneSfmInput<T>(input: T): T;
  export function reconstruct(input: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function retriangulatePairs(...args: unknown[]): unknown;
  export function mergeSplitTracks(...args: unknown[]): unknown;
  export function pruneFinalTwoViewTracks(...args: unknown[]): unknown;
  export function completeTracks(...args: unknown[]): unknown;
  export function installEnglishErrors(): void;
  export function renderEnglish(message: unknown): string;
  export function msg(key: string, params?: Record<string, unknown>): { key: string; params?: Record<string, unknown> };
  export function scoped(prefix: string): (key: string, params?: Record<string, unknown>) => { key: string; params?: Record<string, unknown> };
  export function isMsg(value: unknown): value is { key: string; params?: Record<string, unknown> };
  export function setErrorRenderer(fn: ((message: { key: string; params?: Record<string, unknown> }) => string) | null): void;
  export function userError(message: { key: string; params?: Record<string, unknown> }): Error & { msg?: { key: string; params?: Record<string, unknown> } };
}

declare module 'websfm-core/sfm' {
  export function cloneSfmInput<T>(input: T): T;
  export function reconstruct(input: Record<string, unknown>, options?: Record<string, unknown>): Promise<Record<string, unknown>>;
  export function retriangulatePairs(...args: unknown[]): unknown;
  export function mergeSplitTracks(...args: unknown[]): unknown;
  export function pruneFinalTwoViewTracks(...args: unknown[]): unknown;
  export function completeTracks(...args: unknown[]): unknown;
}

declare module 'websfm-core/features/sift' {
  export function detectSift(
    data: Uint8ClampedArray | Uint8Array,
    width: number,
    height: number,
    options?: {
      contrastThreshold?: number;
      maxKeypoints?: number;
      maxOrientations?: number;
      subpixel?: boolean;
    },
  ): Promise<{ flat: Float32Array; ms: number }>;
}

declare module 'websfm-core/features/siftDescriptors' {
  export const SIFT_DESC_NORM: Readonly<{ L2: 'l2'; ROOT: 'root' }>;
  export const SIFT_U8_SCALE: number;
  export function rootSiftInPlace(desc: Float32Array, dim?: number): Float32Array;
  export function siftDescNorm(img: Record<string, unknown>): 'l2' | 'root' | null;
  export function toMatchSpace(desc: Float32Array | Uint8Array | null, img: Record<string, unknown>, dim?: number): Float32Array | Uint8Array | null;
  export function descriptorsAsFloat(desc: Float32Array | Uint8Array): Float32Array;
  export function descriptorsAsFloat(desc: Float32Array | Uint8Array | null): Float32Array | null;
  export function rootSiftToU8(d: Float32Array | Float64Array | Uint8Array | number[]): Uint8Array;
}

declare module 'websfm-core/features/bruteforce' {
  export function matchDescriptors(
    descA: Float32Array | Uint8Array,
    descB: Float32Array | Uint8Array,
    options?: { ratioThreshold?: number; crossCheck?: boolean; dim?: number },
  ): Promise<{
    readonly matches: readonly { readonly ia: number; readonly ib: number; readonly dist: number }[];
    readonly count: number;
  }>;
}

declare module 'websfm-core/features/verify' {
  export function packMatchedPoints(
    kpsA: unknown,
    kpsB: unknown,
    matches: ReadonlyArray<{ ia: number; ib: number }>,
  ): { ptsA: Float32Array; ptsB: Float32Array };
  export function verifyMatches(
    kpsA: unknown,
    kpsB: unknown,
    matches: ReadonlyArray<{ ia: number; ib: number }>,
    options?: Record<string, unknown>,
  ): Promise<{ F: number[][]; inlierMask: Float32Array; inlierCount: number; hInlierCount: number | null } | null>;
  export function verifyPointPairs(
    ptsA: Float32Array,
    ptsB: Float32Array,
    options?: {
      ransacThreshPx?: number;
      maxIters?: number;
      hSkipBelow?: number;
      verifier?: 'ransac' | 'magsac';
      order?: Uint32Array | null;
    },
  ): Promise<{
    readonly F: readonly (readonly number[])[];
    readonly inlierMask: Float32Array;
    readonly inlierCount: number;
    readonly hInlierCount: number | null;
  } | null>;
}

declare module 'websfm-core/features/sequentialPairs' {
  export function sequentialPairs<T>(
    items: readonly T[],
    options?: { overlap?: number; loopClosure?: boolean },
  ): [T, T][];
}

declare module 'websfm-core/features/preselect' {
  export function positionsForProximity(
    items: readonly { uuid: string; pos: [number, number] }[],
    crs: string,
  ): { uuid: string; pos: [number, number] }[];
  export function selectPairsByPosition(images: readonly unknown[], options?: Record<string, unknown>): Array<{ idA: string; idB: string }>;
  export function preselectPairs(
    items: readonly { uuid: string; pos: [number, number] }[],
    options?: { maxNeighbors?: number; maxDistance?: number },
  ): Set<string>;
  export const PRESELECT_DEFAULTS: Record<string, unknown>;
}

declare module 'websfm-core/features/retrieval' {
  export function sampleImageRows(
    desc: Float32Array | Uint8Array,
    dim: number,
    n: number,
    seed: number,
    i: number,
  ): Float32Array;
  export function sampleDescriptors(
    lists: readonly (Float32Array | Uint8Array)[],
    dim: number,
    options?: Record<string, unknown>,
  ): Float32Array;
  export function trainCodebook(
    samples: Float32Array,
    dim: number,
    opts?: { words?: number; iterations?: number; seed?: number },
  ): { readonly codebook: Float32Array; readonly words: number; readonly iterations: number };
  export function vladEncode(
    desc: Float32Array,
    dim: number,
    codebook: Float32Array,
    words: number,
  ): Float32Array;
  export function topKSimilar(
    vectors: Float32Array,
    len: number,
    k: number,
    from?: number,
    to?: number,
  ): { readonly index: Int32Array; readonly score: Float32Array; readonly k: number };
  export function spreadExtras(k: number): number;
  export function retrievalPairs(index: Int32Array, k: number): [number, number][];
  export function pairsFromNeighbors(ids: readonly string[], neighbors: readonly (readonly number[])[]): Array<{ idA: string; idB: string }>;
}

declare module 'websfm-core/gpu-match' {
  export const MATCH_GPU_GEOMETRY: Record<string, unknown>;
  export type GpuMatchBeginResult =
    | {
        readonly ok: true;
        readonly adapter: string;
        readonly budgetBytes: number;
      }
    | {
        readonly ok: false;
        readonly reason: string;
      };
  export type GpuMatchPairResult =
    | { readonly needs: readonly string[] }
    | {
        readonly matches: readonly { readonly ia: number; readonly ib: number; readonly dist: number }[];
        readonly count: number;
        readonly nA: number;
        readonly nB: number;
        readonly gpuMs: number;
        readonly selectMs: number;
        readonly chunks: number;
      };
  export function beginGpuMatchRun(args: {
    runId: string;
    cacheBudgetBytes: number;
  }): Promise<GpuMatchBeginResult>;
  export function endGpuMatchRun(args: { runId: string }): unknown;
  export function matchDescriptorsGpu(args: {
    runId: string;
    idA: string | null;
    idB: string | null;
    descA: Float32Array | Uint8Array | null;
    descB: Float32Array | Uint8Array | null;
    dim: number;
    ratioThreshold: number;
    crossCheck: boolean;
  }): Promise<GpuMatchPairResult>;
}

declare module 'websfm-core/video-frames' {
  export const VIDEO_ANALYSIS: Record<string, unknown>;
  export function isVideoFile(file: File | { name?: string; type?: string }): boolean;
  export function frameTimestamp(t: number, duration?: number): string;
  export function frameFileName(videoName: string, t: number, duration?: number, ext?: string): string;
  export function estimateFps(mediaTimes: readonly number[]): number | null;
  export function intervalTimes(duration: number, options?: Record<string, unknown>): number[];
  export function analysisTimes(duration: number, options?: Record<string, unknown>): number[];
  export function lumaOf(rgba: Uint8ClampedArray | Uint8Array, width: number, height: number): Float32Array;
  export function fitSize(width: number, height: number, maxDim: number): { width: number; height: number };
  export function laplacianVariance(luma: Float32Array | Uint8ClampedArray, width: number, height: number): number;
  export function scoreFrame(...args: unknown[]): Record<string, unknown>;
  export function motionPyramid(...args: unknown[]): unknown;
  export function measureMotion(...args: unknown[]): number;
  export function createMotionTracker(...args: unknown[]): Record<string, unknown>;
  export function relativeSharpness(...args: unknown[]): number;
  export function selectKeyframes(...args: unknown[]): unknown[];
}

declare module 'websfm-core/metadata' {
  export const FIELD_DEFS: Record<string, unknown>;
  export function tagNumber(value: unknown): number | null;
  export function bandMetadata(exif?: Record<string, unknown>): Record<string, unknown> | null;
  export function droneYprToOpk(...args: unknown[]): Record<string, number> | null;
  export function orientationNumber(value: unknown): number;
  export function opkForOrientation(...args: unknown[]): Record<string, number> | null;
  export function normalizeExifMetadata(exif: Record<string, unknown>, ...args: unknown[]): Record<string, unknown>;
  export function extractMetadata(file: Blob | ArrayBuffer | Uint8Array, ...args: unknown[]): Promise<Record<string, unknown>>;
  export function formatExposure(...args: unknown[]): string;
}

declare module 'websfm-core/sensor' {
  export function sensorGroupOf(meta: Record<string, unknown>, ...args: unknown[]): { key: string; roll: string | null } | string | null;
  export function sensorFromExif(meta: Record<string, unknown>, ...args: unknown[]): Record<string, unknown> | null;
  export function exifSignature(...args: unknown[]): string;
  export function exifLabel(...args: unknown[]): string;
}

declare module 'websfm-core/i18n' {
  export function msg(key: string, params?: Record<string, unknown>): { key: string; params?: Record<string, unknown> };
  export function scoped(prefix: string): (key: string, params?: Record<string, unknown>) => { key: string; params?: Record<string, unknown> };
  export function isMsg(value: unknown): value is { key: string; params?: Record<string, unknown> };
  export function setErrorRenderer(fn: ((message: { key: string; params?: Record<string, unknown> }) => string) | null): void;
  export function userError(message: { key: string; params?: Record<string, unknown> }): Error & { msg?: { key: string; params?: Record<string, unknown> } };
}

declare module 'websfm-core/i18n-en' {
  export const CATALOG: Record<string, string>;
  export function installEnglishErrors(): void;
  export function renderEnglish(message: unknown): string;
}

declare module 'websfm-core/src/core/sfm/resultCodec.js' {
  export function packReconstructionResult(result: Record<string, unknown>): { result: Record<string, unknown>; transfer: Transferable[] };
  export function unpackReconstructionResult(packed: Record<string, unknown>): Record<string, unknown>;
  export function packSparseCloud(model: Record<string, unknown>): { result: Record<string, unknown>; transfer: Transferable[] };
  export function makePackedPoints(raw: unknown): unknown;
}

declare module 'websfm-core/src/core/sfm/matchCodec.js' {
  export function wrapPackedMatches(pairs: unknown): unknown;
  export function asPairList(matches: unknown): unknown;
  export class Uint32PairList {
    constructor(data: Uint32Array);
    readonly length: number;
  }
}

declare module 'websfm-core/wasm/imagecodec' {
  export interface DecodedTiff {
    readonly width: number;
    readonly height: number;
    rgba(): Uint8Array;
    free(): void;
  }
  export function decode_tiff(bytes: Uint8Array): DecodedTiff;
  export default function init(moduleOrPath?: unknown): Promise<unknown>;
}

declare module 'websfm-core/src/core/sfm/essential.js' {
  export function fivePoint(
    x1: readonly (readonly [number, number])[],
    x2: readonly (readonly [number, number])[],
  ): Float64Array[];
  export function ransacEssential(
    x1: readonly (readonly [number, number])[],
    x2: readonly (readonly [number, number])[],
    options?: {
      thresh?: number;
      maxIters?: number;
      minIters?: number;
      confidence?: number;
      altFrac?: number;
      maxAlternatives?: number;
    },
  ): {
    readonly E: Float64Array;
    readonly inliers: Uint8Array;
    readonly count: number;
    readonly alternatives: readonly { readonly E: Float64Array; readonly count: number }[];
  } | null;
}
