import type { Camera, Image } from '../../types/colmap';
import { readPhotoMetadata, type ImageDimensions } from '../../utils/imageDimensions';
import { decodeRasterBitmap, isTiffBlob } from '../../utils/rasterDecode';
import type { TrainingView } from './inputs';
import { computeTrainingTargetSize, packCamera, planPhoto, rectifyPhoto, type PhotoPlan } from './trainingCamera';
import { createTrainingBitmap } from './trainingJpeg';

export interface PhotoRequest extends Pick<Image, 'qvec' | 'tvec'> {
  mode?: undefined;
  file: File;
  camera: Camera;
  maxPixels: number;
  maxImageSize: number;
}
export interface PrewarmPhotoRequest {
  mode: 'prewarm';
  file: File;
  maxPixels: number;
  maxImageSize: number;
}
export type WorkerPhotoRequest = PhotoRequest | PrewarmPhotoRequest;

export interface PrewarmPhotoResponse {
  mode: 'prewarm';
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  rgba: Uint8Array;
}
export type PhotoResponse = TrainingView | { error: string };
export type WorkerPhotoResponse = PhotoResponse | PrewarmPhotoResponse;

const scope = self as unknown as {
  onmessage: (event: MessageEvent<WorkerPhotoRequest>) => void;
  postMessage(message: WorkerPhotoResponse, transfer?: Transferable[]): void;
};

// A worker handles one immutable scene, one photo at a time. Keep a small LRU
// cache of recent lens maps to cover multi-camera rigs without unbounded RAM.
const MAX_PLAN_CACHE = 8;
const planCache = new Map<string, PhotoPlan>();
let context: OffscreenCanvasRenderingContext2D | null = null;

async function decodeCanvasPixels(
  file: File,
  size: ImageDimensions,
  target: ImageDimensions,
  canScaleJpeg: boolean,
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const { width, height } = target;
  if (!context) {
    context = new OffscreenCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true });
    if (!context) throw new Error('Training needs a browser with OffscreenCanvas 2D support.');
  }
  if (context.canvas.width !== width) context.canvas.width = width;
  if (context.canvas.height !== height) context.canvas.height = height;
  const bitmap = await isTiffBlob(file)
    ? await decodeRasterBitmap(file, { imageOrientation: 'none' })
    : await createTrainingBitmap(file, size, target, canScaleJpeg);
  try {
    if (file.type !== 'image/jpeg' && !canScaleJpeg) context.clearRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }
  return context.getImageData(0, 0, width, height).data;
}

async function readValidatedMetadata(file: File) {
  const metadata = await readPhotoMetadata(file);
  const { size, orientation } = metadata;
  if (!size) throw new Error('Unreadable photo header. Use JPEG, PNG or WebP photos.');
  if (size.width * size.height > 64_000_000) throw new Error('Photo exceeds 64 megapixels. Downsample it without cropping.');
  if (orientation !== 1) {
    throw new Error('Normalize the EXIF orientation and match the calibrated pixel coordinates before training.');
  }
  return { size, canScaleJpeg: metadata.canScaleJpeg };
}

async function decodePrewarm(request: PrewarmPhotoRequest) {
  const { file, maxPixels, maxImageSize } = request;
  const { size, canScaleJpeg } = await readValidatedMetadata(file);
  const target = computeTrainingTargetSize(size, maxPixels, maxImageSize);
  const pixels = await decodeCanvasPixels(file, size, target, canScaleJpeg);
  const rgba = new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength);
  scope.postMessage({
    mode: 'prewarm',
    width: target.width,
    height: target.height,
    sourceWidth: size.width,
    sourceHeight: size.height,
    rgba,
  }, [rgba.buffer]);
}

async function decode(request: PhotoRequest) {
  const { file, camera, maxPixels, maxImageSize } = request;
  const { size, canScaleJpeg } = await readValidatedMetadata(file);
  const key = `${camera.cameraId}:${size.width}x${size.height}`;
  let plan = planCache.get(key);
  if (plan) {
    planCache.delete(key);
    planCache.set(key, plan);
  } else {
    plan = planPhoto(camera, size, maxPixels, maxImageSize);
    if (planCache.size >= MAX_PLAN_CACHE) {
      const oldest = planCache.keys().next().value;
      if (oldest !== undefined) planCache.delete(oldest);
    }
    planCache.set(key, plan);
  }
  const pose = packCamera(request, plan);
  const pixels = await decodeCanvasPixels(file, size, plan, canScaleJpeg);
  const rgba = rectifyPhoto(plan, pixels);
  scope.postMessage({ width: plan.width, height: plan.height, camera: pose, rgba }, [pose.buffer, rgba.buffer]);
}

scope.onmessage = ({ data }) => {
  const work = data.mode === 'prewarm' ? decodePrewarm(data) : decode(data);
  void work.catch((error: unknown) => {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  });
};
