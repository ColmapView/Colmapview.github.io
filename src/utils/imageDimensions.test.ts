import { Blob as NodeBlob } from 'node:buffer';
import { describe, expect, it } from 'vitest';
import { bmpHeader, gifHeader, jpegExifHeader, jpegHeader, pngHeader, tiffHeader, webpHeader } from '../test/imageHeaders';
import { readImageDimensions, readImageOrientation, readPhotoMetadata } from './imageDimensions';

const blob = (...bytes: Uint8Array<ArrayBuffer>[]) => new NodeBlob(bytes) as unknown as Blob;

describe('photo metadata for decoding', () => {
  const jfif = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
  const frame = jpegHeader(4946, 3286).subarray(12);
  const scan = new Uint8Array([0xff, 0xda, 0, 12, 3, 1, 0, 2, 0x11, 3, 0x11, 0, 63, 0]);
  const size = { width: 4946, height: 3286 };

  it('allows scaled decoding only after reaching a scan in a plain baseline colour JPEG', async () => {
    await expect(readPhotoMetadata(blob(jfif, frame, scan))).resolves.toEqual({ size, orientation: 1, canScaleJpeg: true });
    await expect(readPhotoMetadata(blob(jfif, frame))).resolves.toEqual({ size, orientation: 1, canScaleJpeg: false });
  });

  it('does not opt in progressive, grayscale, ICC or Adobe JPEGs', async () => {
    const progressive = frame.slice(); progressive[1] = 0xc2;
    const gray = frame.slice(0, 13); gray[3] = 11; gray[9] = 1;
    const icc = new Uint8Array([0xff, 0xe2, 0, 16, ...new TextEncoder().encode('ICC_PROFILE\0'), 1, 1]);
    const adobe = new Uint8Array([0xff, 0xee, 0, 14, ...new TextEncoder().encode('Adobe'), 0, 100, 0, 0, 0, 0, 1]);
    for (const photo of [blob(jfif, progressive, scan), blob(jfif, gray, scan), blob(jfif, frame, icc, scan), blob(jfif, adobe, frame, scan)]) {
      await expect(readPhotoMetadata(photo)).resolves.toEqual({ size, orientation: 1, canScaleJpeg: false });
    }
  });

  it('keeps SOF dimensions and finds a distant Exif IFD after the frame, even across long segments', async () => {
    const comment = new Uint8Array(65537);
    comment.set([0xff, 0xfe, 0xff, 0xff]);
    const exif = new Uint8Array(65537), tiff = tiffHeader(160, 120, 6);
    exif.set([0xff, 0xe1, 0xff, 0xff, ...new TextEncoder().encode('Exif\0\0')]);
    exif.set(tiff.subarray(0, 8), 10);
    const table = exif.length - (tiff.length - 8);
    new DataView(exif.buffer).setUint32(14, table - 10, true);
    exif.set(tiff.subarray(8), table);
    const photo = blob(jfif, comment, frame, exif, scan);
    await expect(readPhotoMetadata(photo)).resolves.toEqual({ size, orientation: 6, canScaleJpeg: false });
    await expect(readImageDimensions(photo, { applyOrientation: true })).resolves.toEqual({ width: 3286, height: 4946 });
  });
});

describe('image dimensions from headers', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('reports JPEG orientation %i independently of the raw pixel dimensions', async orientation => {
    const image = blob(jpegExifHeader(800, 600, orientation));
    await expect(readImageOrientation(image)).resolves.toBe(orientation);
    await expect(readImageDimensions(image)).resolves.toEqual({ width: 800, height: 600 });
    await expect(readPhotoMetadata(image)).resolves.toEqual({ size: { width: 800, height: 600 }, orientation, canScaleJpeg: false });
  });
  it('reads WebP orientation with both raw TIFF and Exif-prefixed metadata', async () => {
    for (const prefix of [new Uint8Array(), new TextEncoder().encode('Exif\0\0')]) {
      const webp = webpHeader('VP8X', 800, 600), exif = tiffHeader(800, 600, 7);
      const metadata = new Uint8Array(8 + prefix.length + exif.length);
      metadata.set(new TextEncoder().encode('EXIF')); new DataView(metadata.buffer).setUint32(4, prefix.length + exif.length, true);
      metadata.set(prefix, 8); metadata.set(exif, 8 + prefix.length);
      const image = blob(webp, metadata);
      await expect(readImageOrientation(image)).resolves.toBe(7);
      await expect(readPhotoMetadata(image)).resolves.toEqual({ size: { width: 800, height: 600 }, orientation: 7, canScaleJpeg: false });
    }
  });
  it.each([
    ['PNG', pngHeader(30_000, 20_000), { width: 30_000, height: 20_000 }],
    ['JPEG after an Exif segment', jpegHeader(30_000, 20_000), { width: 30_000, height: 20_000 }],
    ['lossy WebP', webpHeader('VP8', 12_000, 9_000), { width: 12_000, height: 9_000 }],
    ['lossless WebP', webpHeader('VP8L', 12_000, 9_000), { width: 12_000, height: 9_000 }],
    ['extended WebP', webpHeader('VP8X', 30_000, 20_000), { width: 30_000, height: 20_000 }],
    ['GIF', gifHeader(30_000, 20_000), { width: 30_000, height: 20_000 }],
    ['BMP', bmpHeader(30_000, 20_000), { width: 30_000, height: 20_000 }],
    ['top-down BMP', bmpHeader(30_000, -20_000), { width: 30_000, height: 20_000 }],
    ['little-endian TIFF', tiffHeader(30_000, 20_000), { width: 30_000, height: 20_000 }],
    ['big-endian TIFF', tiffHeader(30_000, 20_000, 1, false), { width: 30_000, height: 20_000 }],
  ])('reads %s dimensions without decoding pixels', async (_format, bytes, expected) => {
    const image = blob(bytes);
    await expect(readImageDimensions(image)).resolves.toEqual(expected);
    await expect(readPhotoMetadata(image)).resolves.toEqual({ size: expected, orientation: 1, canScaleJpeg: false });
  });
  it.each([jpegExifHeader(1600, 800, 6), tiffHeader(1600, 800, 8)])('applies display orientation only when requested', async bytes => {
    await expect(readImageDimensions(blob(bytes))).resolves.toEqual({ width: 1600, height: 800 });
    await expect(readImageDimensions(blob(bytes), { applyOrientation: true })).resolves.toEqual({ width: 800, height: 1600 });
  });
  it('reads PNG orientation before pixel chunks and keeps WebP canvas dimensions independent of Exif', async () => {
    const exif = tiffHeader(1600, 800, 6);
    const png = pngHeader(1600, 800), pngChunk = new Uint8Array(12 + exif.length);
    new DataView(pngChunk.buffer).setUint32(0, exif.length); pngChunk.set(new TextEncoder().encode('eXIf'), 4); pngChunk.set(exif, 8);
    await expect(readImageDimensions(new NodeBlob([png, new Uint8Array(4), pngChunk]) as unknown as Blob, { applyOrientation: true }))
      .resolves.toEqual({ width: 800, height: 1600 });
    const idat = new Uint8Array(12); idat.set(new TextEncoder().encode('IDAT'), 4);
    await expect(readImageDimensions(new NodeBlob([png, new Uint8Array(4), idat, pngChunk]) as unknown as Blob, { applyOrientation: true }))
      .resolves.toEqual({ width: 1600, height: 800 });
    const webp = webpHeader('VP8X', 1600, 800); webp[20] |= 8;
    const webpChunk = new Uint8Array(14 + exif.length);
    webpChunk.set(new TextEncoder().encode('EXIF')); new DataView(webpChunk.buffer).setUint32(4, exif.length + 6, true);
    webpChunk.set(new TextEncoder().encode('Exif\0\0'), 8); webpChunk.set(exif, 14);
    await expect(readImageDimensions(new NodeBlob([webp, webpChunk]) as unknown as Blob, { applyOrientation: true }))
      .resolves.toEqual({ width: 1600, height: 800 });
  });
  it('bounds malformed TIFF offsets and metadata tables without reading image bodies', async () => {
    const bytes = tiffHeader(10, 10), view = new DataView(bytes.buffer);
    view.setUint32(4, 0xffffffff, true);
    await expect(readImageDimensions(blob(bytes))).resolves.toBeNull();
    view.setUint32(4, 8, true); view.setUint16(8, 65535, true);
    await expect(readImageDimensions(blob(bytes))).resolves.toBeNull();
  });

  it.each([
    ['unrecognized bytes', new TextEncoder().encode('not an image at all, just text')],
    ['a truncated PNG', pngHeader(10, 10).slice(0, 20)],
    ['a JPEG without a frame header', new Uint8Array([0xff, 0xd8, 0xff, 0xd9])],
    ['a zero-sized PNG', pngHeader(0, 10)],
  ])('returns null for %s', async (_case, bytes) => {
    await expect(readImageDimensions(blob(bytes))).resolves.toBeNull();
  });
});
