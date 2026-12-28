import { readPhotoMetadata, type ImageDimensions } from '../../utils/imageDimensions';
import { decodeRasterBitmap, isTiffBlob } from '../../utils/rasterDecode';
import { computeTrainingTargetSize, packCamera, planPhoto, rectifyPhoto, type PhotoPlan } from './trainingCamera';
import { createTrainingBitmap } from './trainingJpeg';
import type {
  PhotoRequest,
  PhotoResponse,
  PrewarmPhotoRequest,
  PrewarmPhotoResponse,
  RectifyPhotoRequest,
  WorkerPhotoRequest,
  WorkerPhotoResponse,
} from './types';

export type {
  PhotoRequest,
  PhotoResponse,
  PrewarmPhotoRequest,
  PrewarmPhotoResponse,
  RectifyPhotoRequest,
  WorkerPhotoRequest,
  WorkerPhotoResponse,
};

const scope = self as unknown as {
  onmessage: (event: MessageEvent<WorkerPhotoRequest>) => void;
  postMessage(message: WorkerPhotoResponse, transfer?: Transferable[]): void;
};

// A worker handles one immutable scene, one photo at a time. Keep a small LRU
// cache of recent lens maps to cover multi-camera rigs without unbounded RAM.
const MAX_PLAN_CACHE = 8;
const planCache = new Map<string, PhotoPlan>();
let context: OffscreenCanvasRenderingContext2D | null = null;
let contextHasAlpha = false;

class MainThreadFallbackError extends Error {
  readonly fallbackMainThread = true;
  constructor(message: string) {
    super(message);
  }
}

async function decodeCanvasPixels(
  file: File,
  size: ImageDimensions,
  target: ImageDimensions,
  canScaleJpeg: boolean,
): Promise<Uint8ClampedArray<ArrayBuffer>> {
  const { width, height } = target;
  if (typeof OffscreenCanvas === 'undefined') {
    throw new MainThreadFallbackError('OffscreenCanvas is unavailable in worker.');
  }
  if (!context) {
    const canvas = new OffscreenCanvas(width, height);
    context = canvas.getContext('2d', { alpha: false, willReadFrequently: true });
    contextHasAlpha = false;
    if (!context) {
      context = canvas.getContext('2d', { willReadFrequently: true });
      contextHasAlpha = true;
    }
    if (!context) throw new MainThreadFallbackError('Training needs a browser with OffscreenCanvas 2D support.');
  }
  if (context.canvas.width !== width) context.canvas.width = width;
  if (context.canvas.height !== height) context.canvas.height = height;
  const isTiff = await isTiffBlob(file);
  const bitmap = isTiff
    ? await decodeRasterBitmap(file, { imageOrientation: 'none' })
    : await createTrainingBitmap(file, size, target, canScaleJpeg);
  try {
    if (contextHasAlpha || (file.type !== 'image/jpeg' && !canScaleJpeg)) {
      context.fillStyle = '#000';
      context.fillRect(0, 0, width, height);
    }
    if (isTiff) {
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = 'high';
    }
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

function getPlan(camera: PhotoRequest['camera'], size: ImageDimensions, maxPixels: number, maxImageSize: number): PhotoPlan {
  const key = `${camera.cameraId}:${size.width}x${size.height}`;
  let plan = planCache.get(key);
  if (plan) {
    planCache.delete(key);
    planCache.set(key, plan);
    return plan;
  }
  plan = planPhoto(camera, size, maxPixels, maxImageSize);
  if (planCache.size >= MAX_PLAN_CACHE) {
    const oldest = planCache.keys().next().value;
    if (oldest !== undefined) planCache.delete(oldest);
  }
  planCache.set(key, plan);
  return plan;
}

async function rectify(request: RectifyPhotoRequest) {
  const { camera, sourceWidth, sourceHeight, maxPixels, maxImageSize, rgba } = request;
  const plan = getPlan(camera, { width: sourceWidth, height: sourceHeight }, maxPixels, maxImageSize);
  const pose = packCamera(request, plan);
  const pixels = new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
  const out = rectifyPhoto(plan, pixels);
  scope.postMessage({ width: plan.width, height: plan.height, camera: pose, rgba: out }, [pose.buffer, out.buffer]);
}

async function decode(request: PhotoRequest) {
  const { file, camera, maxPixels, maxImageSize } = request;
  const { size, canScaleJpeg } = await readValidatedMetadata(file);
  const plan = getPlan(camera, size, maxPixels, maxImageSize);
  const pose = packCamera(request, plan);
  const pixels = await decodeCanvasPixels(file, size, plan, canScaleJpeg);
  const rgba = rectifyPhoto(plan, pixels);
  scope.postMessage({ width: plan.width, height: plan.height, camera: pose, rgba }, [pose.buffer, rgba.buffer]);
}

scope.onmessage = ({ data }) => {
  const work = data.mode === 'prewarm'
    ? decodePrewarm(data)
    : data.mode === 'rectify'
      ? rectify(data)
      : decode(data);
  void work.catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof MainThreadFallbackError) {
      scope.postMessage({ error: message, fallbackMainThread: true });
    } else {
      scope.postMessage({ error: message });
    }
  });
};
