import type { Camera, Image } from '../../types/colmap';
import { readPhotoMetadata, type ImageDimensions } from '../../utils/imageDimensions';
import type { TrainingView } from './inputs';
import { packCamera, planPhoto, rectifyPhoto, type PhotoPlan } from './trainingCamera';
import { createTrainingBitmap } from './trainingJpeg';

export interface PhotoRequest extends Pick<Image, 'qvec' | 'tvec'> {
  file: File;
  camera: Camera;
  maxPixels: number;
  maxImageSize: number;
}
export type PhotoResponse = TrainingView | { error: string };

const scope = self as unknown as {
  onmessage: (event: MessageEvent<PhotoRequest>) => void;
  postMessage(message: PhotoResponse, transfer?: Transferable[]): void;
};

// A worker handles one immutable scene, one photo at a time. Cache only the
// most recent lens map; a reconstruction may have one camera per photograph.
let cache: { id: number; size: ImageDimensions; plan: PhotoPlan } | undefined;
let context: OffscreenCanvasRenderingContext2D | null = null;

async function decode(request: PhotoRequest) {
  const { file, camera, maxPixels, maxImageSize } = request;
  const { size, orientation, canScaleJpeg } = await readPhotoMetadata(file);
  if (!size) throw new Error('Unreadable photo header. Use JPEG, PNG or WebP photos.');
  if (size.width * size.height > 64_000_000) throw new Error('Photo exceeds 64 megapixels. Downsample it without cropping.');
  if (orientation !== 1) {
    throw new Error('Normalize the EXIF orientation and match the calibrated pixel coordinates before training.');
  }
  if (!cache || cache.id !== camera.cameraId || cache.size.width !== size.width || cache.size.height !== size.height) {
    cache = { id: camera.cameraId, size, plan: planPhoto(camera, size, maxPixels, maxImageSize) };
  }
  const { plan } = cache;
  const { width, height } = plan;
  const pose = packCamera(request, plan);
  if (!context) {
    context = new OffscreenCanvas(width, height).getContext('2d', { alpha: false, willReadFrequently: true });
    if (!context) throw new Error('Training needs a browser with OffscreenCanvas 2D support.');
  }
  if (context.canvas.width !== width) context.canvas.width = width;
  if (context.canvas.height !== height) context.canvas.height = height;
  const bitmap = await createTrainingBitmap(file, size, plan, canScaleJpeg);
  try {
    context.clearRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
  } finally {
    bitmap.close();
  }
  const rgba = rectifyPhoto(plan, context.getImageData(0, 0, width, height).data);
  scope.postMessage({ width, height, camera: pose, rgba }, [pose.buffer, rgba.buffer]);
}

scope.onmessage = ({ data }) => {
  void decode(data).catch((error: unknown) => {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) });
  });
};
