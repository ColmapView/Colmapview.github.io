export interface Canvas2DLike {
  width: number;
  height: number;
  getContext(
    contextId: '2d',
    options?: CanvasRenderingContext2DSettings,
  ): CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  convertToBlob?(options?: { type?: string; quality?: number }): Promise<Blob>;
  toBlob?(callback: BlobCallback, type?: string, quality?: number): void;
}

/**
 * Creates an OffscreenCanvas when available, falling back to an HTMLCanvasElement.
 */
export function createCanvas2D(
  width: number,
  height: number,
  errorContext = '2D canvas operations',
): Canvas2DLike {
  if (typeof OffscreenCanvas === 'function') {
    return new OffscreenCanvas(width, height);
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }
  throw new Error(`No 2D canvas implementation is available for ${errorContext}.`);
}

/**
 * Encodes a 2D canvas to a Blob via `convertToBlob` or `toBlob`.
 * Passes `quality` only for lossy formats (`image/jpeg` and `image/webp`).
 */
export async function encodeCanvasToBlob(
  canvas: Pick<Canvas2DLike, 'convertToBlob' | 'toBlob'>,
  mimeType: string,
  quality?: number,
): Promise<Blob> {
  const passQuality =
    quality !== undefined && (mimeType === 'image/jpeg' || mimeType === 'image/webp');
  if (typeof canvas.convertToBlob === 'function') {
    return passQuality
      ? canvas.convertToBlob({ type: mimeType, quality })
      : canvas.convertToBlob({ type: mimeType });
  }
  if (typeof canvas.toBlob === 'function') {
    return new Promise<Blob>((resolve, reject) => {
      const handleBlob = (blob: Blob | null) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`Failed to encode canvas as ${mimeType}.`));
        }
      };
      if (passQuality) {
        canvas.toBlob!(handleBlob, mimeType, quality);
      } else {
        canvas.toBlob!(handleBlob, mimeType);
      }
    });
  }
  throw new Error('Canvas does not support convertToBlob or toBlob.');
}

/**
 * Releases backing memory for a temporary 2D canvas.
 */
export function releaseCanvas2D(canvas: Pick<Canvas2DLike, 'width' | 'height'>): void {
  canvas.width = 0;
  canvas.height = 0;
}
