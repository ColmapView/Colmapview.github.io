import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getSfmPreview, subscribeSfmPreview } from '../../sfm/previewChannel';
import type { SfmLivePreviewFrame, SfmPreviewCamera } from '../../sfm/types';
import { flyToCameraView, getCameraFov } from '../../store/selectors/cameraSelectors';
import type { CameraViewState } from '../../store/core/types';
import { CAMERA } from '../../theme';
import { getAutoCameraScale } from '../../utils/cameraAutoScale';
import { percentile } from '../../utils/mathUtils';

const DEFAULT_FRUSTUM_SCALE = 0.25;
const DEFAULT_FOV_Y = 50;
const DEFAULT_ASPECT = 4 / 3;
const FLOATS_PER_FRUSTUM = 48; // 8 segments × 2 vertices × 3 coordinates
const MIN_FIT_RADIUS = 0.25;
const FIT_MARGIN = 1.4;
const MAX_SAMPLE_POINTS = 8192;
const MAX_PREVIEW_RADIUS = CAMERA.farPlane * 0.5;

export interface PreviewBounds {
  center: [number, number, number];
  radius: number;
}

function writeSegment(
  positions: Float32Array,
  offset: number,
  start: THREE.Vector3,
  end: THREE.Vector3,
): void {
  positions[offset + 0] = start.x;
  positions[offset + 1] = start.y;
  positions[offset + 2] = start.z;
  positions[offset + 3] = end.x;
  positions[offset + 4] = end.y;
  positions[offset + 5] = end.z;
}

/**
 * Build line-segment vertices for live WebSfM preview camera frustums.
 *
 * Each camera emits 8 segments (16 vertices × 3 floats = 48 floats): apex to
 * each of the 4 image-plane corners plus the 4 rectangle edges. Cameras look
 * down `+Z` in the OpenCV/COLMAP world pose returned by `getImageWorldPose`,
 * matching `CameraFrustums`.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function buildPreviewFrustumSegments(cameras: readonly SfmPreviewCamera[]): Float32Array {
  const segments = new Float32Array(cameras.length * FLOATS_PER_FRUSTUM);
  if (cameras.length === 0) return segments;

  const camPositions: [number, number, number][] = cameras.map((cam) => [
    cam.position[0],
    cam.position[1],
    cam.position[2],
  ]);
  const autoScale = getAutoCameraScale(camPositions);
  const scale = autoScale ? autoScale.scale * Number(autoScale.factor) : DEFAULT_FRUSTUM_SCALE;

  const apex = new THREE.Vector3();
  const bl = new THREE.Vector3();
  const br = new THREE.Vector3();
  const tr = new THREE.Vector3();
  const tl = new THREE.Vector3();
  const position = new THREE.Vector3();
  const quaternion = new THREE.Quaternion();

  for (let i = 0; i < cameras.length; i++) {
    const cam = cameras[i];
    const [px, py, pz] = cam.position;
    const [qx, qy, qz, qw] = cam.quaternion;
    if (
      !Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)
      || !Number.isFinite(qx) || !Number.isFinite(qy) || !Number.isFinite(qz) || !Number.isFinite(qw)
    ) {
      continue;
    }

    const rawFovY = Number.isFinite(cam.fovY) && cam.fovY > 0 ? cam.fovY : DEFAULT_FOV_Y;
    const fovY = Math.min(175, Math.max(1, rawFovY));
    const aspect = Number.isFinite(cam.aspect) && cam.aspect > 0 ? cam.aspect : DEFAULT_ASPECT;

    const halfHeight = Math.tan((fovY * Math.PI) / 360) * scale;
    const halfWidth = halfHeight * aspect;

    position.set(px, py, pz);
    quaternion.set(qx, qy, qz, qw).normalize();

    apex.set(0, 0, 0).applyQuaternion(quaternion).add(position);
    bl.set(-halfWidth, -halfHeight, scale).applyQuaternion(quaternion).add(position);
    br.set(halfWidth, -halfHeight, scale).applyQuaternion(quaternion).add(position);
    tr.set(halfWidth, halfHeight, scale).applyQuaternion(quaternion).add(position);
    tl.set(-halfWidth, halfHeight, scale).applyQuaternion(quaternion).add(position);

    const offset = i * FLOATS_PER_FRUSTUM;
    writeSegment(segments, offset + 0, apex, bl);
    writeSegment(segments, offset + 6, apex, br);
    writeSegment(segments, offset + 12, apex, tr);
    writeSegment(segments, offset + 18, apex, tl);
    writeSegment(segments, offset + 24, bl, br);
    writeSegment(segments, offset + 30, br, tr);
    writeSegment(segments, offset + 36, tr, tl);
    writeSegment(segments, offset + 42, tl, bl);
  }

  return segments;
}

/**
 * Compute outlier-rejected bounds (5th–95th percentile per axis) over preview
 * cameras and sparse points, clamped to `CAMERA.farPlane * 0.5`.
 * Returns `null` when no finite positions exist.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function computePreviewBounds(frame: SfmLivePreviewFrame): PreviewBounds | null {
  const xs: number[] = [];
  const ys: number[] = [];
  const zs: number[] = [];

  for (let i = 0; i < frame.cameras.length; i++) {
    const [x, y, z] = frame.cameras[i].position;
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      xs.push(x);
      ys.push(y);
      zs.push(z);
    }
  }

  const pos = frame.positions;
  const pointCount = Math.floor(pos.length / 3);
  const stride = Math.max(1, Math.ceil(pointCount / MAX_SAMPLE_POINTS));
  for (let i = 0; i < pointCount; i += stride) {
    const offset = i * 3;
    const x = pos[offset];
    const y = pos[offset + 1];
    const z = pos[offset + 2];
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      xs.push(x);
      ys.push(y);
      zs.push(z);
    }
  }

  if (xs.length === 0) return null;

  xs.sort((a, b) => a - b);
  ys.sort((a, b) => a - b);
  zs.sort((a, b) => a - b);

  const minX = percentile(xs, 5);
  const maxX = percentile(xs, 95);
  const minY = percentile(ys, 5);
  const maxY = percentile(ys, 95);
  const minZ = percentile(zs, 5);
  const maxZ = percentile(zs, 95);

  const rawRadius = Math.hypot(maxX - minX, maxY - minY, maxZ - minZ) / 2;
  const radius = Number.isFinite(rawRadius)
    ? Math.min(Math.max(rawRadius, 0), MAX_PREVIEW_RADIUS)
    : MAX_PREVIEW_RADIUS;

  return {
    center: [(minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2],
    radius,
  };
}

/**
 * Compute a `CameraViewState` that frames `bounds` cleanly within `CAMERA.farPlane * 0.5`.
 */
// eslint-disable-next-line react-refresh/only-export-components
export function computePreviewFitViewState(
  bounds: PreviewBounds,
  fovDeg: number = CAMERA.fov,
): CameraViewState {
  const [cx, cy, cz] = bounds.center;
  const radius = Math.min(Math.max(bounds.radius, MIN_FIT_RADIUS), MAX_PREVIEW_RADIUS);
  const clampedFov = Number.isFinite(fovDeg) && fovDeg > 0 && fovDeg < 180 ? fovDeg : CAMERA.fov;
  const halfFovRad = THREE.MathUtils.degToRad(clampedFov) / 2;
  const sinHalfFov = Math.sin(halfFovRad);
  const distance = Math.min(
    sinHalfFov > 1e-4 ? (radius / sinHalfFov) * FIT_MARGIN : radius * 3,
    MAX_PREVIEW_RADIUS,
  );
  return {
    position: [cx, cy, cz + distance],
    quaternion: [0, 0, 0, 1],
    target: [cx, cy, cz],
    distance,
  };
}

function writeNormalizedVertexColors(
  target: Float32Array,
  colors: Uint8Array,
  pointCount: number,
): void {
  const length = Math.min(colors.length, pointCount * 3, target.length);
  for (let i = 0; i < length; i++) {
    target[i] = colors[i] / 255;
  }
}

function createPointsGeometry(capacity: number): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(Math.max(1, capacity) * 3), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const colAttr = new THREE.BufferAttribute(new Float32Array(Math.max(1, capacity) * 3), 3);
  colAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setAttribute('color', colAttr);
  geo.setDrawRange(0, 0);
  return geo;
}

function createFrustumsGeometry(floatCapacity: number): THREE.BufferGeometry {
  const safeFloats = Math.max(3, Math.ceil(floatCapacity / 3) * 3);
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(safeFloats), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', posAttr);
  geo.setDrawRange(0, 0);
  return geo;
}

export function SfmLivePreview({
  hasReconstruction = false,
  bounds: providedBounds,
}: {
  hasReconstruction?: boolean;
  bounds?: PreviewBounds | null;
}) {
  const frame = useSyncExternalStore(subscribeSfmPreview, getSfmPreview);
  const { camera, invalidate } = useThree();
  const fittedSignalRef = useRef<AbortSignal | null>(null);
  const pointsCapacityRef = useRef(0);
  const frustumsCapacityRef = useRef(0);

  // Grow-only geometries: never overwrite attributes via setAttribute on an existing
  // BufferGeometry (Three.js leaks the replaced WebGL VBO). Instead swap and dispose.
  const [pointsGeometry, setPointsGeometry] = useState<THREE.BufferGeometry>(() => createPointsGeometry(0));
  const [frustumsGeometry, setFrustumsGeometry] = useState<THREE.BufferGeometry>(() => createFrustumsGeometry(0));

  useEffect(() => () => { pointsGeometry.dispose(); }, [pointsGeometry]);
  useEffect(() => () => { frustumsGeometry.dispose(); }, [frustumsGeometry]);

  const hasVertexColors = Boolean(
    frame && frame.colors !== null && frame.colors.length >= frame.pointCount * 3 && frame.pointCount > 0,
  );

  useEffect(() => {
    if (!frame) {
      fittedSignalRef.current = null;
      pointsGeometry.setDrawRange(0, 0);
      frustumsGeometry.setDrawRange(0, 0);
      invalidate();
      return;
    }

    const pointCount = Math.min(frame.pointCount, Math.floor(frame.positions.length / 3));
    if (pointCount > 0) {
      if (pointCount > pointsCapacityRef.current) {
        const nextCapacity = Math.max(pointCount, pointsCapacityRef.current * 2, 1024);
        pointsCapacityRef.current = nextCapacity;
        const nextGeometry = createPointsGeometry(nextCapacity);
        const posAttr = nextGeometry.getAttribute('position') as THREE.BufferAttribute;
        (posAttr.array as Float32Array).set(frame.positions.subarray(0, pointCount * 3));
        posAttr.needsUpdate = true;
        if (frame.colors !== null && frame.colors.length >= pointCount * 3) {
          const colAttr = nextGeometry.getAttribute('color') as THREE.BufferAttribute;
          writeNormalizedVertexColors(colAttr.array as Float32Array, frame.colors, pointCount);
          colAttr.needsUpdate = true;
        }
        nextGeometry.setDrawRange(0, pointCount);
        setPointsGeometry(nextGeometry);
      } else {
        const posAttr = pointsGeometry.getAttribute('position') as THREE.BufferAttribute;
        (posAttr.array as Float32Array).set(frame.positions.subarray(0, pointCount * 3));
        posAttr.needsUpdate = true;
        if (frame.colors !== null && frame.colors.length >= pointCount * 3) {
          const colAttr = pointsGeometry.getAttribute('color') as THREE.BufferAttribute;
          writeNormalizedVertexColors(colAttr.array as Float32Array, frame.colors, pointCount);
          colAttr.needsUpdate = true;
        }
        pointsGeometry.setDrawRange(0, pointCount);
      }
    } else {
      pointsGeometry.setDrawRange(0, 0);
    }

    const frustumSegments = buildPreviewFrustumSegments(frame.cameras);
    if (frustumSegments.length > 0) {
      const vertexCount = frustumSegments.length / 3;
      if (frustumSegments.length > frustumsCapacityRef.current) {
        const nextCapacity = Math.max(frustumSegments.length, frustumsCapacityRef.current * 2, FLOATS_PER_FRUSTUM * 16);
        frustumsCapacityRef.current = nextCapacity;
        const nextGeometry = createFrustumsGeometry(nextCapacity);
        const posAttr = nextGeometry.getAttribute('position') as THREE.BufferAttribute;
        (posAttr.array as Float32Array).set(frustumSegments);
        posAttr.needsUpdate = true;
        nextGeometry.setDrawRange(0, vertexCount);
        setFrustumsGeometry(nextGeometry);
      } else {
        const posAttr = frustumsGeometry.getAttribute('position') as THREE.BufferAttribute;
        (posAttr.array as Float32Array).set(frustumSegments);
        posAttr.needsUpdate = true;
        frustumsGeometry.setDrawRange(0, vertexCount);
      }
    } else {
      frustumsGeometry.setDrawRange(0, 0);
    }

    if (!hasReconstruction && frame.cameraCount >= 2 && fittedSignalRef.current !== frame.signal) {
      const bounds = providedBounds !== undefined ? providedBounds : computePreviewBounds(frame);
      if (bounds) {
        fittedSignalRef.current = frame.signal;
        const fov = camera instanceof THREE.PerspectiveCamera
          ? camera.fov
          : getCameraFov();
        flyToCameraView(computePreviewFitViewState(bounds, fov));
      }
    }

    invalidate();
  }, [frame, hasReconstruction, providedBounds, pointsGeometry, frustumsGeometry, camera, invalidate]);

  if (!frame) return null;

  return (
    <group name="sfm-live-preview">
      <points geometry={pointsGeometry} frustumCulled={false}>
        <pointsMaterial
          key={hasVertexColors ? 'rgb' : 'flat'}
          size={3}
          sizeAttenuation={false}
          vertexColors={hasVertexColors}
          color={hasVertexColors ? '#ffffff' : '#60a5fa'}
        />
      </points>
      <lineSegments geometry={frustumsGeometry} frustumCulled={false}>
        <lineBasicMaterial color="#38bdf8" transparent opacity={0.85} />
      </lineSegments>
    </group>
  );
}
