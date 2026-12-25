import type { Point2D, Point3D, Point3DId } from './colmap';

/** Structural contract over the WASM reconstruction wrapper used by stateless COLMAP codecs. */
export interface WasmReconstructionLike {
  readonly pointCount: number;
  hasPoints(): boolean;
  getImagePoints2DArray(imageId: number): Point2D[];
  getErrors(): Float32Array | null;
  getTrackOffsets(): Uint32Array | null;
  getTrackImageIds(): Uint32Array | null;
  getTrackPoint2DIdxs(): Uint32Array | null;
  getPoint3DIds(): BigUint64Array | null;
  buildPoints3DMap(): Map<Point3DId, Point3D>;
}
