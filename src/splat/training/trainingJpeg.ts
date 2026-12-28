import type { ImageDimensions } from '../../utils/imageDimensions';

let jpegSupported: boolean | undefined;

function isCodecError(error: unknown) {
  // Older browsers may reject a VideoFrame source or a buffer transfer.
  return error instanceof TypeError || (error instanceof DOMException && (
    error.name === 'NotSupportedError' || error.name === 'DataCloneError'
    || error.name === 'EncodingError' || error.name === 'InvalidStateError'
  ));
}

export async function supportsJpegDecode(): Promise<boolean> {
  if (typeof ImageDecoder === 'undefined') return false;
  try {
    jpegSupported ??= await ImageDecoder.isTypeSupported?.('image/jpeg') ?? true;
  } catch (error) {
    if (!isCodecError(error)) throw error;
    jpegSupported = false;
  }
  return jpegSupported;
}

export async function createTrainingBitmap(
  file: File, size: ImageDimensions, { width, height }: ImageDimensions, canScaleJpeg: boolean,
): Promise<ImageBitmap> {
  if (width === size.width && height === size.height) return createImageBitmap(file);
  const resize: ImageBitmapOptions = { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' };
  // Exact halving keeps pixel centers aligned. Leave the last 2x reduction
  // to the high-quality filter rather than decoding JPEG directly at 1/4.
  if (canScaleJpeg && size.width % 2 === 0 && size.height % 2 === 0
    && width <= Math.round(size.width / 4) && height <= Math.round(size.height / 4)
    && await supportsJpegDecode()) {
    const data = await file.arrayBuffer();
    const desiredWidth = size.width / 2, desiredHeight = size.height / 2;
    let decoder: ImageDecoder | undefined;
    let frame: VideoFrame | undefined;
    try {
      decoder = new ImageDecoder({
        type: 'image/jpeg', data, transfer: [data], desiredWidth, desiredHeight, colorSpaceConversion: 'default',
      });
      const result = await decoder.decode({ completeFramesOnly: true });
      frame = result.image;
      if (frame.displayWidth !== desiredWidth || frame.displayHeight !== desiredHeight) {
        // Don't decode every photo twice if this browser ignores the size hint.
        jpegSupported = false;
      } else if (result.complete) {
        return await createImageBitmap(frame, resize);
      }
    } catch (error) {
      if (!isCodecError(error)) throw error;
    } finally {
      frame?.close();
      decoder?.close();
    }
  }
  try {
    return await createImageBitmap(file, resize);
  } catch (error) {
    if (!isCodecError(error)) throw error;
    return createImageBitmap(file);
  }
}
