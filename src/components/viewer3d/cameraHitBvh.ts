import * as THREE from 'three';

const DEFAULT_LEAF_SIZE = 8;

/**
 * Flat-array BVH over N item AABBs for O(log N) camera hit-testing.
 * Uses iterative traversal with zero per-ray heap allocations.
 */
export interface CameraHitBvh {
  readonly count: number;
  readonly nodeCount: number;
  /** Tight AABB per node: [minX, minY, minZ, maxX, maxY, maxZ] * nodeCount. */
  readonly bounds: Float32Array;
  /** Internal: left child index (>= 0). Leaf: -(start + 1). */
  readonly leftOrNegStart: Int32Array;
  /** Internal: right child index. Leaf: item count (> 0). */
  readonly rightOrCount: Int32Array;
  /** Leaf-ordered item indices mapping into the caller's frustum array. */
  readonly indices: Int32Array;
}

/** Per-item [minX, minY, minZ, maxX, maxY, maxZ] bounds buffer for N items. */
export function buildCameraHitBvh(
  itemBounds: Float32Array,
  count: number,
  leafSize: number = DEFAULT_LEAF_SIZE,
): CameraHitBvh {
  if (count <= 0) {
    return {
      count: 0,
      nodeCount: 0,
      bounds: new Float32Array(0),
      leftOrNegStart: new Int32Array(0),
      rightOrCount: new Int32Array(0),
      indices: new Int32Array(0),
    };
  }

  const maxNodes = Math.max(1, count * 2 - 1);
  const bounds = new Float32Array(maxNodes * 6);
  const leftOrNegStart = new Int32Array(maxNodes);
  const rightOrCount = new Int32Array(maxNodes);
  const indices = new Int32Array(count);
  const centroids = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    indices[i] = i;
    const b = i * 6;
    const c = i * 3;
    centroids[c] = (itemBounds[b] + itemBounds[b + 3]) * 0.5;
    centroids[c + 1] = (itemBounds[b + 1] + itemBounds[b + 4]) * 0.5;
    centroids[c + 2] = (itemBounds[b + 2] + itemBounds[b + 5]) * 0.5;
  }

  let nodeCount = 0;

  function buildNode(start: number, end: number): number {
    const nodeIdx = nodeCount++;
    const nb = nodeIdx * 6;

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    let cMinX = Infinity, cMinY = Infinity, cMinZ = Infinity;
    let cMaxX = -Infinity, cMaxY = -Infinity, cMaxZ = -Infinity;

    for (let i = start; i < end; i++) {
      const idx = indices[i];
      const b = idx * 6;
      const c = idx * 3;
      const bx0 = itemBounds[b], by0 = itemBounds[b + 1], bz0 = itemBounds[b + 2];
      const bx1 = itemBounds[b + 3], by1 = itemBounds[b + 4], bz1 = itemBounds[b + 5];
      if (bx0 < minX) minX = bx0;
      if (by0 < minY) minY = by0;
      if (bz0 < minZ) minZ = bz0;
      if (bx1 > maxX) maxX = bx1;
      if (by1 > maxY) maxY = by1;
      if (bz1 > maxZ) maxZ = bz1;

      const cx = centroids[c], cy = centroids[c + 1], cz = centroids[c + 2];
      if (cx < cMinX) cMinX = cx;
      if (cy < cMinY) cMinY = cy;
      if (cz < cMinZ) cMinZ = cz;
      if (cx > cMaxX) cMaxX = cx;
      if (cy > cMaxY) cMaxY = cy;
      if (cz > cMaxZ) cMaxZ = cz;
    }

    bounds[nb] = minX;
    bounds[nb + 1] = minY;
    bounds[nb + 2] = minZ;
    bounds[nb + 3] = maxX;
    bounds[nb + 4] = maxY;
    bounds[nb + 5] = maxZ;

    const span = end - start;
    if (span <= leafSize) {
      leftOrNegStart[nodeIdx] = -(start + 1);
      rightOrCount[nodeIdx] = span;
      return nodeIdx;
    }

    const ex = cMaxX - cMinX;
    const ey = cMaxY - cMinY;
    const ez = cMaxZ - cMinZ;
    let axis = 0;
    let midVal = (cMinX + cMaxX) * 0.5;
    if (ey > ex && ey >= ez) {
      axis = 1;
      midVal = (cMinY + cMaxY) * 0.5;
    } else if (ez > ex && ez > ey) {
      axis = 2;
      midVal = (cMinZ + cMaxZ) * 0.5;
    }

    // Hoare partition around centroid midpoint.
    let lo = start;
    let hi = end - 1;
    while (lo <= hi) {
      while (lo <= hi && centroids[indices[lo] * 3 + axis] < midVal) lo++;
      while (lo <= hi && centroids[indices[hi] * 3 + axis] >= midVal) hi--;
      if (lo < hi) {
        const tmp = indices[lo];
        indices[lo] = indices[hi];
        indices[hi] = tmp;
        lo++;
        hi--;
      }
    }

    let split = lo;
    if (split <= start || split >= end) {
      split = start + (span >> 1);
    }

    const left = buildNode(start, split);
    const right = buildNode(split, end);
    leftOrNegStart[nodeIdx] = left;
    rightOrCount[nodeIdx] = right;
    return nodeIdx;
  }

  buildNode(0, count);

  return {
    count,
    nodeCount,
    bounds: bounds.subarray(0, nodeCount * 6),
    leftOrNegStart: leftOrNegStart.subarray(0, nodeCount),
    rightOrCount: rightOrCount.subarray(0, nodeCount),
    indices,
  };
}

/**
 * Slab ray-AABB test returning nearest non-negative distance <= maxDist, or Infinity on miss.
 */
function intersectRayAabb(
  ox: number, oy: number, oz: number,
  ix: number, iy: number, iz: number,
  bounds: Float32Array,
  offset: number,
  minDist: number,
  maxDist: number,
): number {
  const tx1 = (bounds[offset] - ox) * ix;
  const tx2 = (bounds[offset + 3] - ox) * ix;
  let tmin = tx1 < tx2 ? tx1 : tx2;
  let tmax = tx1 > tx2 ? tx1 : tx2;

  const ty1 = (bounds[offset + 1] - oy) * iy;
  const ty2 = (bounds[offset + 4] - oy) * iy;
  const tymin = ty1 < ty2 ? ty1 : ty2;
  const tymax = ty1 > ty2 ? ty1 : ty2;
  if (tymin > tmin) tmin = tymin;
  if (tymax < tmax) tmax = tymax;

  const tz1 = (bounds[offset + 2] - oz) * iz;
  const tz2 = (bounds[offset + 5] - oz) * iz;
  const tzmin = tz1 < tz2 ? tz1 : tz2;
  const tzmax = tz1 > tz2 ? tz1 : tz2;
  if (tzmin > tmin) tmin = tzmin;
  if (tzmax < tmax) tmax = tzmax;

  if (tmax < 0 || tmin > tmax || tmin > maxDist || tmax < minDist) {
    return Infinity;
  }
  return tmin >= minDist ? tmin : minDist;
}

const traversalStack = new Int32Array(128);

/**
 * Queries the closest hit in the BVH using a caller-supplied exact leaf test.
 * `testLeaf(itemIndex, closestDist)` returns the exact hit distance if
 * `minDist <= d < closestDist`, otherwise `Infinity`.
 */
export function raycastCameraHitBvh(
  bvh: CameraHitBvh,
  ray: THREE.Ray,
  near: number,
  far: number,
  testLeaf: (itemIndex: number, closestDist: number) => number,
): { instanceId: number; distance: number } | null {
  if (bvh.nodeCount === 0) return null;

  const ox = ray.origin.x, oy = ray.origin.y, oz = ray.origin.z;
  const ix = 1 / ray.direction.x;
  const iy = 1 / ray.direction.y;
  const iz = 1 / ray.direction.z;
  const { bounds, leftOrNegStart, rightOrCount, indices } = bvh;

  let closestDist = far;
  let closestIdx = -1;

  if (intersectRayAabb(ox, oy, oz, ix, iy, iz, bounds, 0, near, closestDist) === Infinity) {
    return null;
  }

  let sp = 0;
  traversalStack[sp++] = 0;

  while (sp > 0) {
    const nodeIdx = traversalStack[--sp];
    const leftOrNeg = leftOrNegStart[nodeIdx];
    if (leftOrNeg < 0) {
      const start = -leftOrNeg - 1;
      const count = rightOrCount[nodeIdx];
      for (let i = 0; i < count; i++) {
        const itemIdx = indices[start + i];
        const dist = testLeaf(itemIdx, closestDist);
        if (dist >= near && dist < closestDist) {
          closestDist = dist;
          closestIdx = itemIdx;
        }
      }
      continue;
    }

    const left = leftOrNeg;
    const right = rightOrCount[nodeIdx];
    const dLeft = intersectRayAabb(ox, oy, oz, ix, iy, iz, bounds, left * 6, near, closestDist);
    const dRight = intersectRayAabb(ox, oy, oz, ix, iy, iz, bounds, right * 6, near, closestDist);

    // Push farther child first so the nearer child is popped and tightens closestDist sooner.
    if (dLeft <= dRight) {
      if (dRight < closestDist && sp < traversalStack.length) traversalStack[sp++] = right;
      if (dLeft < closestDist && sp < traversalStack.length) traversalStack[sp++] = left;
    } else {
      if (dLeft < closestDist && sp < traversalStack.length) traversalStack[sp++] = left;
      if (dRight < closestDist && sp < traversalStack.length) traversalStack[sp++] = right;
    }
  }

  return closestIdx >= 0 ? { instanceId: closestIdx, distance: closestDist } : null;
}

/**
 * Collects all item indices whose AABBs overlap `ray` within `[near, far]`.
 */
export function collectCameraHitBvhCandidates(
  bvh: CameraHitBvh,
  ray: THREE.Ray,
  near: number,
  far: number,
  out: number[],
): void {
  out.length = 0;
  if (bvh.nodeCount === 0) return;

  const ox = ray.origin.x, oy = ray.origin.y, oz = ray.origin.z;
  const ix = 1 / ray.direction.x;
  const iy = 1 / ray.direction.y;
  const iz = 1 / ray.direction.z;
  const { bounds, leftOrNegStart, rightOrCount, indices } = bvh;

  if (intersectRayAabb(ox, oy, oz, ix, iy, iz, bounds, 0, near, far) === Infinity) {
    return;
  }

  let sp = 0;
  traversalStack[sp++] = 0;

  while (sp > 0) {
    const nodeIdx = traversalStack[--sp];
    const leftOrNeg = leftOrNegStart[nodeIdx];
    if (leftOrNeg < 0) {
      const start = -leftOrNeg - 1;
      const count = rightOrCount[nodeIdx];
      for (let i = 0; i < count; i++) {
        out.push(indices[start + i]);
      }
      continue;
    }
    const left = leftOrNeg;
    const right = rightOrCount[nodeIdx];
    if (intersectRayAabb(ox, oy, oz, ix, iy, iz, bounds, right * 6, near, far) < Infinity && sp < traversalStack.length) {
      traversalStack[sp++] = right;
    }
    if (intersectRayAabb(ox, oy, oz, ix, iy, iz, bounds, left * 6, near, far) < Infinity && sp < traversalStack.length) {
      traversalStack[sp++] = left;
    }
  }
}

/**
 * Exact ray-sphere distance test (nearest hit >= near and < maxDist, else Infinity).
 */
export function intersectRaySphere(
  ray: THREE.Ray,
  center: THREE.Vector3,
  radius: number,
  near: number,
  maxDist: number,
): number {
  const lx = center.x - ray.origin.x;
  const ly = center.y - ray.origin.y;
  const lz = center.z - ray.origin.z;
  const tca = lx * ray.direction.x + ly * ray.direction.y + lz * ray.direction.z;
  const d2 = lx * lx + ly * ly + lz * lz - tca * tca;
  const r2 = radius * radius;
  if (d2 > r2) return Infinity;
  const thc = Math.sqrt(r2 - d2);
  let t0 = tca - thc;
  if (t0 < near) t0 = tca + thc;
  return t0 >= near && t0 < maxDist ? t0 : Infinity;
}

const invMatScratch = new THREE.Matrix4();
const localOriginScratch = new THREE.Vector3();
const localDirScratch = new THREE.Vector3();

/**
 * Exact double-sided ray test against a unit quad [-0.5, 0.5]^2 transformed by `worldMatrix`.
 */
export function intersectRayUnitQuad(
  ray: THREE.Ray,
  worldMatrix: THREE.Matrix4,
  near: number,
  maxDist: number,
): number {
  invMatScratch.copy(worldMatrix).invert();
  localOriginScratch.copy(ray.origin).applyMatrix4(invMatScratch);
  localDirScratch.copy(ray.direction).transformDirection(invMatScratch);
  // transformDirection normalizes; compute world-space distance directly after scaling.
  const dz = localDirScratch.z;
  if (Math.abs(dz) < 1e-8) return Infinity;

  // Recover unnormalized local direction length for world-space t conversion.
  const e = invMatScratch.elements;
  const ux = e[0] * ray.direction.x + e[4] * ray.direction.y + e[8] * ray.direction.z;
  const uy = e[1] * ray.direction.x + e[5] * ray.direction.y + e[9] * ray.direction.z;
  const uz = e[2] * ray.direction.x + e[6] * ray.direction.y + e[10] * ray.direction.z;
  if (Math.abs(uz) < 1e-10) return Infinity;

  const t = -localOriginScratch.z / uz;
  if (t < near || t >= maxDist) return Infinity;

  const hx = localOriginScratch.x + t * ux;
  const hy = localOriginScratch.y + t * uy;
  if (hx < -0.5 || hx > 0.5 || hy < -0.5 || hy > 0.5) return Infinity;
  return t;
}

/**
 * Writes the world-space AABB of a unit quad [-0.5, 0.5]^2 transformed by `matrix` into `out[offset..offset+5]`.
 */
export function writeUnitQuadWorldBounds(
  matrix: THREE.Matrix4,
  out: Float32Array,
  offset: number,
): void {
  const e = matrix.elements;
  const cx = e[12], cy = e[13], cz = e[14];
  const ex = (Math.abs(e[0]) + Math.abs(e[4])) * 0.5;
  const ey = (Math.abs(e[1]) + Math.abs(e[5])) * 0.5;
  const ez = (Math.abs(e[2]) + Math.abs(e[6])) * 0.5;
  out[offset] = cx - ex;
  out[offset + 1] = cy - ey;
  out[offset + 2] = cz - ez;
  out[offset + 3] = cx + ex;
  out[offset + 4] = cy + ey;
  out[offset + 5] = cz + ez;
}

/**
 * Writes the world-space AABB of a sphere into `out[offset..offset+5]`.
 */
export function writeSphereWorldBounds(
  center: THREE.Vector3,
  radius: number,
  out: Float32Array,
  offset: number,
): void {
  out[offset] = center.x - radius;
  out[offset + 1] = center.y - radius;
  out[offset + 2] = center.z - radius;
  out[offset + 3] = center.x + radius;
  out[offset + 4] = center.y + radius;
  out[offset + 5] = center.z + radius;
}
