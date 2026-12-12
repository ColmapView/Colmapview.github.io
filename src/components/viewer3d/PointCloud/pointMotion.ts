import * as THREE from 'three';
import { detectTouchDevice } from '../../../hooks/useIsTouchDevice';
import { previewOrdinal } from '../../../paging/previewOrdinal';

const TOUCH_BUDGET = 250_000;
const DESKTOP_BUDGET = 500_000;
const SETTLE_MS = 120;

function sampleRows(count: number, budget: number): THREE.BufferAttribute {
  const rows = new Uint32Array(budget);
  for (let i = 0; i < budget; i++) rows[i] = previewOrdinal(i, count, budget);
  return new THREE.BufferAttribute(rows, 1);
}

/** One sample per geometry, created only if the camera actually moves. */
export function createPointMotion(count: number) {
  // Only switch if the indexed draw saves at least half the vertex work.
  if (count <= 2 * TOUCH_BUDGET) return null;
  const budget = detectTouchDevice() ? TOUCH_BUDGET : DESKTOP_BUDGET;
  if (count <= 2 * budget) return null;

  const world = new THREE.Matrix4();
  const projection = new THREE.Matrix4();
  let previous: THREE.Camera | null = null;
  let fullAt = 0;
  let index: THREE.BufferAttribute | null = null;

  return {
    get index() { return index; },
    reset() { previous = null; },
    /** Return the remaining sampled interval, or zero for an exact draw. */
    update(camera: THREE.Camera, now: number): number {
      camera.updateWorldMatrix(true, false);
      if (previous !== camera || !world.equals(camera.matrixWorld) || !projection.equals(camera.projectionMatrix)) {
        // Establish a baseline without reducing the first frame of a new view.
        fullAt = previous === camera ? now + SETTLE_MS : now;
        previous = camera;
        world.copy(camera.matrixWorld);
        projection.copy(camera.projectionMatrix);
      }
      if (now >= fullAt) return 0;
      index ??= sampleRows(count, budget);
      return fullAt - now;
    },
  };
}
