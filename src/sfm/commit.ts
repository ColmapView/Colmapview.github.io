import { shouldPageReconstruction } from '../paging/policy';
import { writeCamerasBinary } from '../parsers/colmapBinaryWriters';
import {
  CameraModelId,
  UNMATCHED_POINT3D_ID,
  type Camera,
  type CameraId,
  type Image as ColmapImage,
  type ImageId,
  type Point2D,
  type Point3D,
  type Point3DId,
  type TrackElement,
} from '../types/colmap';
import { assertVfsPath, joinVfsPath } from '../vfs/paths';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import { rotationToQuat } from './math';
import type {
  SfmCommitResult,
  SfmLensModel,
  SfmSolvedCamera,
  SfmSolvedDistortion,
  SfmSolvedPoint,
} from './types';

export { rotationToQuat };

/**
 * Forward Brown-Conrady distortion in normalized camera coordinates.
 * Matches `websfm-core/src/core/sfm/distortion.js:distortBrown`.
 */
export function distortNormalizedPoint(
  x: number,
  y: number,
  d?: SfmSolvedDistortion | null,
): [number, number] {
  if (!d) return [x, y];
  const k1 = d.k1 ?? 0;
  const k2 = d.k2 ?? 0;
  const k3 = d.k3 ?? 0;
  const p1 = d.p1 ?? 0;
  const p2 = d.p2 ?? 0;
  if (k1 === 0 && k2 === 0 && k3 === 0 && p1 === 0 && p2 === 0) return [x, y];
  const r2 = x * x + y * y;
  const radial = 1 + r2 * (k1 + r2 * (k2 + r2 * k3));
  const xy = x * y;
  return [
    x * radial + 2 * p1 * xy + p2 * (r2 + 2 * x * x),
    y * radial + p1 * (r2 + 2 * y * y) + 2 * p2 * xy,
  ];
}

/**
 * Forward Brown-Conrady distortion from ideal pinhole pixels to distorted pixels.
 * Matches `websfm-core/src/core/sfm/distortion.js:distortPixel`.
 */
export function distortPixelPoint(
  u: number,
  v: number,
  cam: Pick<SfmSolvedCamera, 'K' | 'distortion'>,
): [number, number] {
  if (!cam.distortion) return [u, v];
  const { fx, fy, cx, cy } = cam.K;
  if (!(fx > 0) || !(fy > 0)) return [u, v];
  const [xd, yd] = distortNormalizedPoint((u - cx) / fx, (v - cy) / fy, cam.distortion);
  return [fx * xd + cx, fy * yd + cy];
}

const COLMAP_PIXEL_CENTER_SHIFT = 0.5;
const SQUARE_PIXEL_EPS = 1e-9;
const DISTORTION_EPS = 1e-12;
const DEFAULT_OUTPUT_PREFIX = 'sfm/sparse' as VfsPath;
const KEYPOINT_STRIDE = 5;

export interface SelectColmapCameraResult {
  readonly modelId: CameraModelId;
  readonly params: number[];
}

export interface BuildColmapFromWebSfmPhoto {
  readonly uuid: string;
  readonly path: VfsPath;
  readonly registeredName: string;
}

export type RawKeypointsInput = Float32Array | readonly (readonly [number, number])[];

export interface BuildColmapFromWebSfmParams {
  readonly solvedCameras: readonly SfmSolvedCamera[];
  readonly solvedPoints: readonly SfmSolvedPoint[];
  readonly photos: readonly BuildColmapFromWebSfmPhoto[];
  /**
   * Raw distorted 2D keypoints per image UUID:
   * - `Float32Array` matching `SfmFeatureRecord.xyScaleRespAngle` (stride 5: x, y, scale, response, angle)
   * - OR array of `[x, y]` pairs in native pixel coordinates.
   */
  readonly rawKeypointsByUuid?: ReadonlyMap<string, RawKeypointsInput>;
  /**
   * When true, fallback `view.x` / `view.y` coordinates (used when `rawKeypointsByUuid`
   * does not cover a view's `featureIdx`) are already in distorted pixel space and
   * must NOT be forward-distorted again.
   */
  readonly viewsAlreadyDistorted?: boolean;
  readonly lensModel: SfmLensModel;
  readonly overlay: WritableVfsOverlay;
  readonly signal?: AbortSignal;
  readonly outputPrefix?: VfsPath;
}

function assertFinite(value: number, label: string): number {
  if (!Number.isFinite(value)) {
    throw new Error(`COLMAP commit: non-finite ${label} (${String(value)}).`);
  }
  return value;
}

function clampByte(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(255, Math.round(value)));
}

/**
 * Select the minimal COLMAP perspective camera model that faithfully represents
 * the solved WebSfM calibration without dropping distortion or affinity-free
 * aspect ratio differences. Applies the `+0.5` pixel-center shift to `cx` and `cy`
 * and always emits zero affinity/skew (`b1 = b2 = 0`).
 */
export function selectColmapCameraModel(
  cam: SfmSolvedCamera,
  requestedLens: SfmLensModel,
): SelectColmapCameraResult {
  const fx = assertFinite(cam.K.fx, 'K.fx');
  const fy = assertFinite(cam.K.fy, 'K.fy');
  const cx = assertFinite(cam.K.cx, 'K.cx') + COLMAP_PIXEL_CENTER_SHIFT;
  const cy = assertFinite(cam.K.cy, 'K.cy') + COLMAP_PIXEL_CENTER_SHIFT;

  const k1 = assertFinite(cam.distortion?.k1 ?? 0, 'distortion.k1');
  const k2 = assertFinite(cam.distortion?.k2 ?? 0, 'distortion.k2');
  const k3 = assertFinite(cam.distortion?.k3 ?? 0, 'distortion.k3');
  const p1 = assertFinite(cam.distortion?.p1 ?? 0, 'distortion.p1');
  const p2 = assertFinite(cam.distortion?.p2 ?? 0, 'distortion.p2');

  const squarePixels = Math.abs(fx - fy) <= SQUARE_PIXEL_EPS;

  if (requestedLens === 'full_opencv' || Math.abs(k3) > DISTORTION_EPS) {
    return {
      modelId: CameraModelId.FULL_OPENCV,
      params: [fx, fy, cx, cy, k1, k2, p1, p2, k3, 0, 0, 0],
    };
  }

  if (
    requestedLens === 'opencv' ||
    Math.abs(p1) > DISTORTION_EPS ||
    Math.abs(p2) > DISTORTION_EPS ||
    (!squarePixels && (
      requestedLens === 'radial' ||
      requestedLens === 'radial2' ||
      Math.abs(k1) > DISTORTION_EPS ||
      Math.abs(k2) > DISTORTION_EPS
    ))
  ) {
    return {
      modelId: CameraModelId.OPENCV,
      params: [fx, fy, cx, cy, k1, k2, p1, p2],
    };
  }

  if (requestedLens === 'radial2' || Math.abs(k2) > DISTORTION_EPS) {
    return {
      modelId: CameraModelId.RADIAL,
      params: [fx, cx, cy, k1, k2],
    };
  }

  if (requestedLens === 'radial' || Math.abs(k1) > DISTORTION_EPS) {
    return {
      modelId: CameraModelId.SIMPLE_RADIAL,
      params: [fx, cx, cy, k1],
    };
  }

  return {
    modelId: CameraModelId.PINHOLE,
    params: [fx, fy, cx, cy],
  };
}

const UTF8_ENCODER = new TextEncoder();
const INITIAL_CHUNK_SIZE = 64 * 1024;
const MAX_CHUNK_SIZE = 4 * 1024 * 1024;

class FastBinaryWriter {
  private chunks: Uint8Array<ArrayBuffer>[] = [];
  private chunkBytes = 0;
  private currentBuffer: ArrayBuffer = new ArrayBuffer(INITIAL_CHUNK_SIZE);
  private currentView: DataView = new DataView(this.currentBuffer);
  private offset = 0;
  private chunkSize = INITIAL_CHUNK_SIZE;

  private ensureCapacity(bytes: number): void {
    if (this.offset + bytes > this.currentBuffer.byteLength) {
      if (this.offset > 0) {
        this.chunks.push(new Uint8Array(this.currentBuffer, 0, this.offset));
        this.chunkBytes += this.offset;
      }
      this.chunkSize = Math.min(MAX_CHUNK_SIZE, this.chunkSize * 2);
      const nextSize = Math.max(this.chunkSize, bytes);
      this.currentBuffer = new ArrayBuffer(nextSize);
      this.currentView = new DataView(this.currentBuffer);
      this.offset = 0;
    }
  }

  writeUint8(value: number): void {
    this.ensureCapacity(1);
    this.currentView.setUint8(this.offset, value);
    this.offset += 1;
  }

  writeUint32(value: number): void {
    this.ensureCapacity(4);
    this.currentView.setUint32(this.offset, value, true);
    this.offset += 4;
  }

  writeUint64Pair(lo: number, hi: number): void {
    this.ensureCapacity(8);
    this.currentView.setUint32(this.offset, lo, true);
    this.currentView.setUint32(this.offset + 4, hi, true);
    this.offset += 8;
  }

  writeUint64FromNumber(value: number): void {
    const lo = value >>> 0;
    const hi = Math.floor(value / 0x100000000) >>> 0;
    this.writeUint64Pair(lo, hi);
  }

  writeFloat64(value: number): void {
    this.ensureCapacity(8);
    this.currentView.setFloat64(this.offset, value, true);
    this.offset += 8;
  }

  writeString(str: string): void {
    const encoded = UTF8_ENCODER.encode(str);
    this.ensureCapacity(encoded.byteLength + 1);
    new Uint8Array(this.currentBuffer, this.offset, encoded.byteLength).set(encoded);
    this.offset += encoded.byteLength;
    this.currentView.setUint8(this.offset, 0);
    this.offset += 1;
  }

  toArrayBuffer(): ArrayBuffer {
    const totalSize = this.chunkBytes + this.offset;
    const result = new ArrayBuffer(totalSize);
    const resultView = new Uint8Array(result);
    let position = 0;
    for (const chunk of this.chunks) {
      resultView.set(chunk, position);
      position += chunk.byteLength;
    }
    if (this.offset > 0) {
      resultView.set(new Uint8Array(this.currentBuffer, 0, this.offset), position);
    }
    return result;
  }
}

interface FlatImageBuffer {
  readonly imageId: ImageId;
  readonly qvec: readonly [number, number, number, number];
  readonly tvec: readonly [number, number, number];
  readonly cameraId: CameraId;
  readonly name: string;
  readonly baseCount: number;
  xs: Float64Array;
  ys: Float64Array;
  /** 0 represents UNMATCHED_POINT3D_ID; matched IDs are 1-based uint32 values. */
  point3DIds: Uint32Array;
  extraXs: number[];
  extraYs: number[];
  extraPoint3DIds: number[];
}

function buildFlatImageBuffer(
  imageId: ImageId,
  qvec: readonly [number, number, number, number],
  tvec: readonly [number, number, number],
  cameraId: CameraId,
  name: string,
  raw: RawKeypointsInput | undefined,
): FlatImageBuffer {
  let count = 0;
  let xs: Float64Array;
  let ys: Float64Array;
  if (!raw) {
    xs = new Float64Array(0);
    ys = new Float64Array(0);
  } else if (raw instanceof Float32Array) {
    count = Math.floor(raw.length / KEYPOINT_STRIDE);
    xs = new Float64Array(count);
    ys = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const offset = i * KEYPOINT_STRIDE;
      xs[i] = assertFinite(raw[offset], `keypoint[${i}].x`) + COLMAP_PIXEL_CENTER_SHIFT;
      ys[i] = assertFinite(raw[offset + 1], `keypoint[${i}].y`) + COLMAP_PIXEL_CENTER_SHIFT;
    }
  } else {
    count = raw.length;
    xs = new Float64Array(count);
    ys = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      xs[i] = assertFinite(raw[i][0], `keypoint[${i}].x`) + COLMAP_PIXEL_CENTER_SHIFT;
      ys[i] = assertFinite(raw[i][1], `keypoint[${i}].y`) + COLMAP_PIXEL_CENTER_SHIFT;
    }
  }
  const point3DIds = new Uint32Array(count);
  return {
    imageId,
    qvec,
    tvec,
    cameraId,
    name,
    baseCount: count,
    xs,
    ys,
    point3DIds,
    extraXs: [],
    extraYs: [],
    extraPoint3DIds: [],
  };
}

function writeImagesBinaryFromFlat(images: ReadonlyMap<ImageId, FlatImageBuffer>): ArrayBuffer {
  const writer = new FastBinaryWriter();
  writer.writeUint64FromNumber(images.size);

  const ids: ImageId[] = [];
  let prev = -Infinity;
  let sorted = true;
  for (const id of images.keys()) {
    if (id < prev) sorted = false;
    prev = id;
    ids.push(id);
  }
  if (!sorted) ids.sort((a, b) => a - b);

  for (let k = 0; k < ids.length; k++) {
    const imageId = ids[k];
    const img = images.get(imageId)!;
    writer.writeUint32(imageId);
    writer.writeFloat64(img.qvec[0]);
    writer.writeFloat64(img.qvec[1]);
    writer.writeFloat64(img.qvec[2]);
    writer.writeFloat64(img.qvec[3]);
    writer.writeFloat64(img.tvec[0]);
    writer.writeFloat64(img.tvec[1]);
    writer.writeFloat64(img.tvec[2]);
    writer.writeUint32(img.cameraId);
    writer.writeString(img.name);

    const extraLen = img.extraXs.length;
    writer.writeUint64FromNumber(img.baseCount + extraLen);
    for (let i = 0; i < img.baseCount; i++) {
      writer.writeFloat64(img.xs[i]);
      writer.writeFloat64(img.ys[i]);
      const pid = img.point3DIds[i];
      if (pid === 0) {
        writer.writeUint64Pair(0xffffffff, 0xffffffff);
      } else {
        writer.writeUint64Pair(pid, 0);
      }
    }
    for (let i = 0; i < extraLen; i++) {
      writer.writeFloat64(img.extraXs[i]);
      writer.writeFloat64(img.extraYs[i]);
      writer.writeUint64Pair(img.extraPoint3DIds[i], 0);
    }
  }
  return writer.toArrayBuffer();
}

function writePoints3DBinaryFast(points3D: ReadonlyMap<Point3DId, Point3D>): ArrayBuffer {
  const writer = new FastBinaryWriter();
  writer.writeUint64FromNumber(points3D.size);

  let prevId = -1n;
  let monotonic = true;
  for (const id of points3D.keys()) {
    if (id < prevId) {
      monotonic = false;
      break;
    }
    prevId = id;
  }

  const writeOne = (pt: Point3D): void => {
    const pid = pt.point3DId;
    writer.writeUint64Pair(Number(pid & 0xffffffffn), Number((pid >> 32n) & 0xffffffffn));
    writer.writeFloat64(pt.xyz[0]);
    writer.writeFloat64(pt.xyz[1]);
    writer.writeFloat64(pt.xyz[2]);
    writer.writeUint8(pt.rgb[0]);
    writer.writeUint8(pt.rgb[1]);
    writer.writeUint8(pt.rgb[2]);
    writer.writeFloat64(pt.error);

    writer.writeUint64FromNumber(pt.track.length);
    for (let i = 0; i < pt.track.length; i++) {
      const trackEl = pt.track[i];
      writer.writeUint32(trackEl.imageId);
      writer.writeUint32(trackEl.point2DIdx);
    }
  };

  if (monotonic) {
    for (const pt of points3D.values()) {
      writeOne(pt);
    }
  } else {
    const sortedIds = [...points3D.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    for (let i = 0; i < sortedIds.length; i++) {
      writeOne(points3D.get(sortedIds[i])!);
    }
  }

  return writer.toArrayBuffer();
}

function flatImageBufferToColmapImage(buf: FlatImageBuffer): ColmapImage {
  const extraLen = buf.extraXs.length;
  const total = buf.baseCount + extraLen;
  const points2D: Point2D[] = new Array(total);
  for (let i = 0; i < buf.baseCount; i++) {
    const pid = buf.point3DIds[i];
    points2D[i] = {
      xy: [buf.xs[i], buf.ys[i]],
      point3DId: pid === 0 ? UNMATCHED_POINT3D_ID : BigInt(pid),
    };
  }
  for (let i = 0; i < extraLen; i++) {
    points2D[buf.baseCount + i] = {
      xy: [buf.extraXs[i], buf.extraYs[i]],
      point3DId: BigInt(buf.extraPoint3DIds[i]),
    };
  }
  return {
    imageId: buf.imageId,
    qvec: [buf.qvec[0], buf.qvec[1], buf.qvec[2], buf.qvec[3]],
    tvec: [buf.tvec[0], buf.tvec[1], buf.tvec[2]],
    cameraId: buf.cameraId,
    name: buf.name,
    points2D,
    numPoints2D: total,
  };
}

async function writeAndOpenBinary(
  overlay: WritableVfsOverlay,
  path: VfsPath,
  filename: string,
  buffer: ArrayBuffer,
  signal?: AbortSignal,
): Promise<File> {
  const bytes = new Uint8Array(buffer);
  await overlay.remove(path, signal);
  await overlay.write(path, bytes, signal);
  const seekable = await overlay.openSeekableFile(path, { signal });
  if (seekable) return seekable;
  return new File([bytes], filename, { type: 'application/octet-stream' });
}

/**
 * Translate a solved WebSfM reconstruction into COLMAP binary sparse files
 * (`cameras.bin`, `images.bin`, `points3D.bin`) written into the VFS overlay.
 *
 * Guarantees:
 * - `+0.5` pixel-center shift on `cx`, `cy`, and every 2D observation `(x, y)`
 * - Shared `cameraId` deduplication by `groupKey ?? uuid` and calibration
 * - Raw distorted keypoint coordinates preserved from `rawKeypointsByUuid`
 * - 100% reciprocal `Image.points2D` ↔ `Point3D.track` links
 */
export async function buildColmapFromWebSfm(
  params: BuildColmapFromWebSfmParams,
): Promise<SfmCommitResult> {
  const {
    solvedCameras,
    solvedPoints,
    photos,
    rawKeypointsByUuid,
    viewsAlreadyDistorted = false,
    lensModel,
    overlay,
    signal,
  } = params;

  signal?.throwIfAborted();

  const photoByUuid = new Map<string, BuildColmapFromWebSfmPhoto>();
  for (const photo of photos) {
    photoByUuid.set(photo.uuid, photo);
  }

  const cameras = new Map<CameraId, Camera>();
  const images = new Map<ImageId, FlatImageBuffer>();
  const points3D = new Map<Point3DId, Point3D>();

  const cameraIdBySignature = new Map<string, CameraId>();
  const imageIdByUuid = new Map<string, ImageId>();
  const solvedCameraByUuid = new Map<string, SfmSolvedCamera>();
  const registeredUuids = new Set<string>();

  let nextCameraId = 1;
  let nextImageId = 1;

  for (const cam of solvedCameras) {
    signal?.throwIfAborted();
    solvedCameraByUuid.set(cam.uuid, cam);

    const selected = selectColmapCameraModel(cam, lensModel);
    const groupKey = cam.groupKey ?? cam.uuid;
    const signature = `${groupKey}|${cam.width}x${cam.height}|${selected.modelId}|${selected.params.join(',')}`;

    let cameraId = cameraIdBySignature.get(signature);
    if (cameraId === undefined) {
      cameraId = nextCameraId++;
      cameraIdBySignature.set(signature, cameraId);
      cameras.set(cameraId, {
        cameraId,
        modelId: selected.modelId,
        width: cam.width,
        height: cam.height,
        params: selected.params,
      });
    }

    const imageId = nextImageId++;
    imageIdByUuid.set(cam.uuid, imageId);
    registeredUuids.add(cam.uuid);

    const qvec = rotationToQuat(cam.R);
    const tvec: [number, number, number] = [
      assertFinite(cam.t[0], 't[0]'),
      assertFinite(cam.t[1], 't[1]'),
      assertFinite(cam.t[2], 't[2]'),
    ];
    const photo = photoByUuid.get(cam.uuid);
    const name = photo?.registeredName ?? cam.uuid;

    images.set(
      imageId,
      buildFlatImageBuffer(imageId, qvec, tvec, cameraId, name, rawKeypointsByUuid?.get(cam.uuid)),
    );
  }

  let nextPoint3DNum = 1;
  for (const pt of solvedPoints) {
    const point3DNum = nextPoint3DNum;
    const uniqueViews: Array<{ view: SfmSolvedPoint['views'][number]; imageId: ImageId }> = [];
    const seenImageIds = new Set<ImageId>();

    for (const view of pt.views) {
      const imageId = imageIdByUuid.get(view.uuid);
      if (imageId === undefined || seenImageIds.has(imageId)) continue;
      seenImageIds.add(imageId);
      uniqueViews.push({ view, imageId });
    }

    if (uniqueViews.length < 2) continue;

    const track: TrackElement[] = [];
    for (const { view, imageId } of uniqueViews) {
      const img = images.get(imageId)!;
      const idx = view.featureIdx;
      let point2DIdx: number;

      if (Number.isInteger(idx) && idx >= 0 && idx < img.baseCount) {
        if (img.point3DIds[idx] === 0) {
          img.point3DIds[idx] = point3DNum;
          point2DIdx = idx;
        } else {
          // Preserve reciprocity for both points by allocating a fresh slot with the raw distorted pixel.
          point2DIdx = img.baseCount + img.extraXs.length;
          img.extraXs.push(img.xs[idx]);
          img.extraYs.push(img.ys[idx]);
          img.extraPoint3DIds.push(point3DNum);
        }
      } else {
        const vx = assertFinite(view.x, 'view.x');
        const vy = assertFinite(view.y, 'view.y');
        let dx = vx;
        let dy = vy;
        if (!viewsAlreadyDistorted) {
          const cam = solvedCameraByUuid.get(view.uuid)!;
          [dx, dy] = distortPixelPoint(vx, vy, cam);
        }
        point2DIdx = img.baseCount + img.extraXs.length;
        img.extraXs.push(dx + COLMAP_PIXEL_CENTER_SHIFT);
        img.extraYs.push(dy + COLMAP_PIXEL_CENTER_SHIFT);
        img.extraPoint3DIds.push(point3DNum);
      }

      track.push({ imageId, point2DIdx });
    }

    const point3DId = BigInt(point3DNum);
    points3D.set(point3DId, {
      point3DId,
      xyz: [
        assertFinite(pt.xyz[0], 'point.xyz[0]'),
        assertFinite(pt.xyz[1], 'point.xyz[1]'),
        assertFinite(pt.xyz[2], 'point.xyz[2]'),
      ],
      rgb: [clampByte(pt.rgb[0]), clampByte(pt.rgb[1]), clampByte(pt.rgb[2])],
      error: Number.isFinite(pt.error) ? pt.error : 0,
      track,
    });
    nextPoint3DNum += 1;
  }

  const registeredPaths: VfsPath[] = [];
  const unregisteredPaths: VfsPath[] = [];
  for (const photo of photos) {
    if (registeredUuids.has(photo.uuid)) {
      registeredPaths.push(photo.path);
    } else {
      unregisteredPaths.push(photo.path);
    }
  }

  const outputPrefix = assertVfsPath(params.outputPrefix ?? DEFAULT_OUTPUT_PREFIX);
  const camerasPath = joinVfsPath(outputPrefix, 'cameras.bin')!;
  const imagesPath = joinVfsPath(outputPrefix, 'images.bin')!;
  const points3DPath = joinVfsPath(outputPrefix, 'points3D.bin')!;

  signal?.throwIfAborted();

  const camerasBuffer = writeCamerasBinary(cameras);
  const imagesBuffer = writeImagesBinaryFromFlat(images);
  const points3DBuffer = writePoints3DBinaryFast(points3D);

  const [camerasFile, imagesFile, points3DFile] = await Promise.all([
    writeAndOpenBinary(overlay, camerasPath, 'cameras.bin', camerasBuffer, signal),
    writeAndOpenBinary(overlay, imagesPath, 'images.bin', imagesBuffer, signal),
    writeAndOpenBinary(overlay, points3DPath, 'points3D.bin', points3DBuffer, signal),
  ]);

  let directModel: SfmCommitResult['directModel'];
  if (!shouldPageReconstruction({ camerasFile, imagesFile, points3DFile })) {
    const directImages = new Map<ImageId, ColmapImage>();
    for (const [imageId, buf] of images) {
      directImages.set(imageId, flatImageBufferToColmapImage(buf));
    }
    directModel = { cameras, images: directImages, points3D };
  }

  return {
    camerasFile,
    imagesFile,
    points3DFile,
    registeredPaths,
    unregisteredPaths,
    cameraCount: images.size,
    pointCount: points3D.size,
    ...(directModel ? { directModel } : {}),
  };
}
