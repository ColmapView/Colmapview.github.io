/**
 * Shared types for point cloud hooks.
 */

import type * as THREE from 'three';
import type { Reconstruction } from '../../types/colmap';
import type { ColorMode } from '../../store/core/types';
import type { FloorColorMode } from '../../store/stores/floorPlaneStore';
import type { ReconstructionPointSource } from '../../reconstruction/reconstructionProtocol';

/**
 * Parameters for computing point cloud data (positions and colors).
 */
export interface PointCloudDataParams {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionPointSource | null;
  colorMode: ColorMode;
  minTrackLength: number;
  maxReprojectionError: number;
  selectedImageId: number | null;
  showSelectionHighlight: boolean;
  highlightColor: [number, number, number];
  floorColorMode: FloorColorMode;
  pointDistances: Float32Array | null;
  distanceThreshold: number;
}

/**
 * Map-like point id lookup for raycast hit indices.
 */
export interface Point3DIdLookup {
  get(index: number): bigint | undefined;
  findIndex?(pointId: bigint): number;
}

/**
 * Result from point cloud data computation.
 */
export interface PointCloudGeometry {
  positions: Float32Array;
  precisePositions?: Float64Array;
  point3DIds: BigUint64Array | null;
  order: Uint32Array | null | 'duplicates';
  sphere: { x: number; y: number; z: number; radius: number };
}

export interface PointCloudDataResult {
  positions: Float32Array | null;
  colors: Float32Array | null;
  sphere: PointCloudGeometry['sphere'] | null;
  renderStage: 'preview' | 'ready' | null;
  selectedPositions: Float32Array | null;
  selectedColors: Float32Array | null;
  indexToPoint3DId: Point3DIdLookup;
}

/**
 * Selected point data for point picking.
 */
export interface SelectedPointData {
  position: THREE.Vector3;
  point3DId: bigint;
}

/**
 * Screen position for modal placement.
 */
export interface ScreenPosition {
  x: number;
  y: number;
}
