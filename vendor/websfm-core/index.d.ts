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

declare module 'websfm-core/features/*' {
  const mod: Record<string, (...args: never[]) => unknown>;
  export = mod;
}

declare module 'websfm-core/gpu-match' {
  export const MATCH_GPU_GEOMETRY: Record<string, unknown>;
  export function beginGpuMatchRun(...args: unknown[]): Promise<unknown>;
  export function endGpuMatchRun(...args: unknown[]): Promise<void>;
  export function matchDescriptorsGpu(...args: unknown[]): Promise<unknown>;
}

declare module 'websfm-core/video-frames' {
  export const VIDEO_ANALYSIS: Record<string, unknown>;
  export function isVideoFile(file: File | { name?: string; type?: string }): boolean;
  export function frameTimestamp(index: number, fps: number): number;
  export function frameFileName(prefix: string, index: number, ext?: string): string;
  export function estimateFps(...args: unknown[]): number;
  export function intervalTimes(...args: unknown[]): number[];
  export function analysisTimes(...args: unknown[]): number[];
  export function lumaOf(...args: unknown[]): Uint8ClampedArray;
  export function fitSize(width: number, height: number, maxDim: number): { width: number; height: number };
  export function laplacianVariance(...args: unknown[]): number;
  export function scoreFrame(...args: unknown[]): Record<string, unknown>;
  export function motionPyramid(...args: unknown[]): unknown;
  export function measureMotion(...args: unknown[]): number;
  export function createMotionTracker(...args: unknown[]): Record<string, unknown>;
  export function relativeSharpness(...args: unknown[]): number;
  export function selectKeyframes(...args: unknown[]): unknown[];
}

declare module 'websfm-core/metadata' {
  export const FIELD_DEFS: Record<string, unknown>;
  export function tagNumber(...args: unknown[]): number | null;
  export function bandMetadata(...args: unknown[]): Record<string, unknown> | null;
  export function droneYprToOpk(...args: unknown[]): Record<string, number> | null;
  export function orientationNumber(...args: unknown[]): number;
  export function opkForOrientation(...args: unknown[]): Record<string, number> | null;
  export function normalizeExifMetadata(...args: unknown[]): Record<string, unknown>;
  export function extractMetadata(file: Blob | ArrayBuffer | Uint8Array, ...args: unknown[]): Promise<Record<string, unknown>>;
  export function formatExposure(...args: unknown[]): string;
}

declare module 'websfm-core/sensor' {
  export const FIDUCIAL_ROLES: unknown;
  export const SENSOR_ROLES: unknown;
  export function guessMapping(...args: unknown[]): Record<string, unknown>;
  export function guessFocalUnit(...args: unknown[]): string;
  export function buildSensors(...args: unknown[]): unknown[];
  export function planSensorImport(...args: unknown[]): Record<string, unknown>;
  export function sensorImportImageIds(...args: unknown[]): string[];
  export function exifSignature(...args: unknown[]): string;
  export function rollOf(...args: unknown[]): unknown;
  export function sensorGroupOf(...args: unknown[]): string;
  export function sameScanFormat(...args: unknown[]): boolean;
  export function exifLabel(...args: unknown[]): string;
  export function sensorFromExif(...args: unknown[]): Record<string, unknown> | null;
  export function sniffDelimiter(text: string): string;
  export function parseRows(text: string, ...args: unknown[]): unknown[][];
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

declare module 'websfm-core/wasm/detection' {
  export * from './src/wasm/detection/sift';
  import init from './src/wasm/detection/sift';
  export default init;
}

declare module 'websfm-core/wasm/matching' {
  export * from './src/wasm/matching/matching';
  import init from './src/wasm/matching/matching';
  export default init;
}

declare module 'websfm-core/wasm/reconstruction' {
  export * from './src/wasm/reconstruction/reconstruction';
  import init from './src/wasm/reconstruction/reconstruction';
  export default init;
}

declare module 'websfm-core/wasm/reconstruction-mt' {
  export * from './src/wasm/reconstruction-mt/reconstruction';
  import init from './src/wasm/reconstruction-mt/reconstruction';
  export default init;
}

declare module 'websfm-core/wasm/imagecodec' {
  export * from './src/wasm/imagecodec/imagecodec';
  import init from './src/wasm/imagecodec/imagecodec';
  export default init;
}

declare module 'websfm-core/src/*' {
  const mod: unknown;
  export default mod;
}
