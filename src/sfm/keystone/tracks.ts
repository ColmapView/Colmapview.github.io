import {
  computeAngularError,
  computeSquaredReprojError,
  ensureViewingRays,
} from './cameraModels';
import {
  cameraCenterInto,
  estimatePointLoRansac,
  hasMinTriangulationAngle,
  MIN_RECURSIVE_TRACK_LENGTH,
  triangulateTwoViewMidpoint,
} from './triangulation';
import {
  DEPTH_EPSILON,
  type KeystoneSceneState,
  type PointObsCSR,
} from './types';

export const RE_MAX_ANGLE_ERROR_RAD = (5.0 * Math.PI) / 180.0;
export const RE_MIN_RATIO = 0.2;
export const COMPLETE_MAX_TRANSITIVITY = 5;

const MAX_MERGE_WAVES = 64;

// ---------------------------------------------------------------------------
// Point SoA & CSR helpers
// ---------------------------------------------------------------------------

export function ensurePointCapacity(state: KeystoneSceneState, needed: number): void {
  if (needed <= state.alive.length) return;
  let newCap = Math.max(64, state.alive.length);
  while (newCap < needed) newCap *= 2;

  const newXyz = new Float64Array(newCap * 3);
  newXyz.set(state.xyz.subarray(0, state.pointCount * 3));
  state.xyz = newXyz;

  const newRgb = new Uint8Array(newCap * 3);
  newRgb.set(state.rgb.subarray(0, state.pointCount * 3));
  state.rgb = newRgb;

  const newHasColor = new Uint8Array(newCap);
  newHasColor.set(state.hasColor.subarray(0, state.pointCount));
  state.hasColor = newHasColor;

  const newAlive = new Uint8Array(newCap);
  newAlive.set(state.alive.subarray(0, state.pointCount));
  state.alive = newAlive;
}

export function addPoint3D(
  state: KeystoneSceneState,
  x: number,
  y: number,
  z: number,
  r = 200,
  g = 200,
  b = 200,
  hasCol = 0,
): number {
  const id = state.pointCount;
  ensurePointCapacity(state, id + 1);
  state.xyz[id * 3] = x;
  state.xyz[id * 3 + 1] = y;
  state.xyz[id * 3 + 2] = z;
  state.rgb[id * 3] = r;
  state.rgb[id * 3 + 1] = g;
  state.rgb[id * 3 + 2] = b;
  state.hasColor[id] = hasCol;
  state.alive[id] = 1;
  state.pointCount = id + 1;
  return id;
}

export function countLivePointsAndObservations(state: KeystoneSceneState): {
  readonly numPoints: number;
  readonly numObservations: number;
} {
  let numPoints = 0;
  for (let p = 0; p < state.pointCount; p++) {
    if (state.alive[p]) numPoints += 1;
  }
  let numObservations = 0;
  for (let kp = 0; kp < state.numKeypoints; kp++) {
    const p = state.pointOf[kp];
    if (p >= 0 && state.alive[p]) numObservations += 1;
  }
  return { numPoints, numObservations };
}

export function buildPointObsCSR(state: KeystoneSceneState): PointObsCSR {
  const { pointCount, alive, numKeypoints, pointOf } = state;
  const counts = new Int32Array(pointCount);
  let numLivePoints = 0;
  for (let p = 0; p < pointCount; p++) {
    if (alive[p]) numLivePoints += 1;
  }
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) counts[p] += 1;
  }
  const ptPtr = new Int32Array(pointCount + 1);
  for (let p = 0; p < pointCount; p++) {
    ptPtr[p + 1] = ptPtr[p] + counts[p];
  }
  const totalObs = ptPtr[pointCount];
  const obsKp = new Int32Array(totalObs);
  const obsPt = new Int32Array(totalObs);
  const write = new Int32Array(ptPtr.subarray(0, pointCount));
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) {
      const slot = write[p]++;
      obsKp[slot] = kp;
      obsPt[slot] = p;
    }
  }
  return { numLivePoints, obsKp, obsPt, ptPtr };
}

function buildCameraCenters(state: KeystoneSceneState): Float64Array {
  const centers = new Float64Array(state.numImages * 3);
  for (let img = 0; img < state.numImages; img++) {
    if (!state.registered[img]) continue;
    cameraCenterInto(state.rotation, state.translation, img, centers, img * 3);
  }
  return centers;
}

function hasNonZeroRay(rays: Float64Array, kp: number): boolean {
  const ro = kp * 3;
  const rx = rays[ro];
  const ry = rays[ro + 1];
  const rz = rays[ro + 2];
  return rx * rx + ry * ry + rz * rz > 1e-12;
}

interface PointImageSet {
  has(ptId: number, img: number): boolean;
  add(ptId: number, img: number): void;
}

interface ImgDedupScratch {
  readonly stamp: Int32Array;
  readonly slot: Int32Array;
  readonly err: Float64Array;
  curStamp: number;
}

/**
 * Compact flat CSR + intrusive typed-array overflow list tracking which image IDs
 * already observe each live 3D point (avoids allocating one Set per point).
 */
function buildPointImageSet(state: KeystoneSceneState): PointImageSet {
  const { pointCount, alive, numKeypoints, pointOf, imageOf } = state;
  const counts = new Int32Array(pointCount);
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) counts[p] += 1;
  }
  const ptPtr = new Int32Array(pointCount + 1);
  for (let p = 0; p < pointCount; p++) {
    ptPtr[p + 1] = ptPtr[p] + counts[p];
  }
  const imgs = new Int32Array(ptPtr[pointCount]);
  const write = new Int32Array(ptPtr.subarray(0, pointCount));
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) {
      imgs[write[p]++] = imageOf[kp];
    }
  }

  let head = new Int32Array(Math.max(64, pointCount, alive.length));
  head.fill(-1);
  let ovNext = new Int32Array(256);
  let ovVal = new Int32Array(256);
  let ovCount = 0;

  return {
    has(ptId: number, img: number): boolean {
      if (ptId < pointCount) {
        const s = ptPtr[ptId];
        const e = ptPtr[ptId + 1];
        for (let k = s; k < e; k++) {
          if (imgs[k] === img) return true;
        }
      }
      if (ptId < head.length) {
        let idx = head[ptId];
        while (idx !== -1) {
          if (ovVal[idx] === img) return true;
          idx = ovNext[idx];
        }
      }
      return false;
    },
    add(ptId: number, img: number): void {
      if (ptId >= head.length) {
        const nextCap = Math.max(ptId + 1, head.length * 2);
        const nextHead = new Int32Array(nextCap);
        nextHead.fill(-1);
        nextHead.set(head);
        head = nextHead;
      }
      if (ovCount >= ovVal.length) {
        const nextCap = ovVal.length * 2;
        const nextNext = new Int32Array(nextCap);
        nextNext.set(ovNext);
        ovNext = nextNext;
        const nextVal = new Int32Array(nextCap);
        nextVal.set(ovVal);
        ovVal = nextVal;
      }
      const slot = ovCount++;
      ovVal[slot] = img;
      ovNext[slot] = head[ptId];
      head[ptId] = slot;
    },
  };
}

/**
 * Lightweight single-image membership set populated solely from `[imageOffset[img], imageOffset[img + 1])`.
 */
function buildSingleImagePointSet(state: KeystoneSceneState, singleImg: number): PointImageSet {
  let mask = new Uint8Array(Math.max(64, state.pointCount, state.alive.length));
  const { imageOffset, pointOf, alive } = state;
  const startKp = imageOffset[singleImg];
  const endKp = imageOffset[singleImg + 1];
  for (let kp = startKp; kp < endKp; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) {
      if (p >= mask.length) {
        const next = new Uint8Array(Math.max(p + 1, mask.length * 2));
        next.set(mask);
        mask = next;
      }
      mask[p] = 1;
    }
  }

  return {
    has(ptId: number, img: number): boolean {
      return img === singleImg && ptId < mask.length && mask[ptId] === 1;
    },
    add(ptId: number, img: number): void {
      if (img !== singleImg) return;
      if (ptId >= mask.length) {
        const next = new Uint8Array(Math.max(ptId + 1, mask.length * 2));
        next.set(mask);
        mask = next;
      }
      mask[ptId] = 1;
    },
  };
}

/**
 * Triangulate a single candidate set of untriangulated keypoints recursively:
 * any outlier subset of size `>= MIN_RECURSIVE_TRACK_LENGTH` (3) is triangulated again.
 */
function markFailedClusterMembers(
  state: KeystoneSceneState,
  curKp: Int32Array,
  curCount: number,
  seedKp: number | undefined,
  failedKp: Uint8Array,
  memberStamp: Int32Array,
  curStamp: number,
): void {
  if (seedKp !== undefined) failedKp[seedKp] = 1;
  const { corrPtr, corrTarget, imageOf, registered, pointOf, rays } = state;
  // A member m can only be safely memoized as failed if every registered,
  // untriangulated, nonzero-ray neighbor of m is already inside the failed cluster.
  for (let i = 0; i < curCount; i++) {
    const m = curKp[i];
    if (failedKp[m]) continue;
    const cStart = corrPtr[m];
    const cEnd = corrPtr[m + 1];
    let hasExternalNeighbor = false;
    for (let e = cStart; e < cEnd; e++) {
      const tgt = corrTarget[e];
      if (memberStamp[tgt] === curStamp) continue;
      if (!registered[imageOf[tgt]]) continue;
      if (pointOf[tgt] >= 0) continue;
      if (!hasNonZeroRay(rays, tgt)) continue;
      hasExternalNeighbor = true;
      break;
    }
    if (!hasExternalNeighbor) {
      failedKp[m] = 1;
    }
  }
}

function triangulateCandidateSet(
  state: KeystoneSceneState,
  centers: Float64Array,
  candidates: Int32Array,
  count: number,
  seed: number,
  imgDedup: ImgDedupScratch,
  seedKp?: number,
  failedKp?: Uint8Array,
  pointImageSet?: PointImageSet,
  memberStamp?: Int32Array,
  curMemberStamp = 0,
): number {
  let addedObs = 0;
  let curKp = candidates;
  let curCount = count;
  const inlierMask = new Uint8Array(Math.max(2, count));
  let attempt = 0;

  while (curCount >= 2) {
    const res = estimatePointLoRansac(
      state.rotation,
      state.translation,
      state.rays,
      state.imageOf,
      centers,
      curKp,
      curCount,
      state.maxAngleErrorRad,
      state.minTriangulationAngleRad,
      inlierMask,
      seed + attempt * 97,
    );
    if (!res.ok) {
      if (failedKp && attempt === 0) {
        if (memberStamp && curMemberStamp > 0) {
          markFailedClusterMembers(
            state,
            curKp,
            curCount,
            seedKp,
            failedKp,
            memberStamp,
            curMemberStamp,
          );
        } else {
          for (let i = 0; i < curCount; i++) failedKp[curKp[i]] = 1;
          if (seedKp !== undefined) failedKp[seedKp] = 1;
        }
      }
      break;
    }

    // Enforce unique imageOf per newly created 3D point (keep lowest angular error per image).
    // Compute angular error lazily only when two inliers collide on the same image.
    let cur = imgDedup.curStamp + 1;
    if (cur === 0x7fffffff) {
      imgDedup.stamp.fill(0);
      cur = 1;
    }
    imgDedup.curStamp = cur;
    let uniqueCount = 0;
    for (let i = 0; i < curCount; i++) {
      if (!inlierMask[i]) continue;
      const kp = curKp[i];
      const img = state.imageOf[kp];
      if (imgDedup.stamp[img] !== cur) {
        imgDedup.stamp[img] = cur;
        imgDedup.slot[img] = i;
        imgDedup.err[img] = -1;
        uniqueCount += 1;
      } else {
        const prevSlot = imgDedup.slot[img];
        let prevErr = imgDedup.err[img];
        if (prevErr < 0) {
          prevErr = computeAngularError(state, curKp[prevSlot], res.x, res.y, res.z);
          imgDedup.err[img] = prevErr;
        }
        const err = computeAngularError(state, kp, res.x, res.y, res.z);
        if (err < prevErr) {
          inlierMask[prevSlot] = 0;
          imgDedup.slot[img] = i;
          imgDedup.err[img] = err;
        } else {
          inlierMask[i] = 0;
        }
      }
    }
    if (uniqueCount < 2) {
      if (failedKp && attempt === 0) {
        if (memberStamp && curMemberStamp > 0) {
          markFailedClusterMembers(
            state,
            curKp,
            curCount,
            seedKp,
            failedKp,
            memberStamp,
            curMemberStamp,
          );
        } else {
          for (let i = 0; i < curCount; i++) failedKp[curKp[i]] = 1;
          if (seedKp !== undefined) failedKp[seedKp] = 1;
        }
      }
      break;
    }

    const ptId = addPoint3D(state, res.x, res.y, res.z);
    let remCount = 0;
    for (let i = 0; i < curCount; i++) {
      if (inlierMask[i]) {
        const kp = curKp[i];
        state.pointOf[kp] = ptId;
        if (pointImageSet) pointImageSet.add(ptId, state.imageOf[kp]);
        addedObs += 1;
      } else {
        remCount += 1;
      }
    }

    if (remCount < MIN_RECURSIVE_TRACK_LENGTH) break;
    const nextKp = new Int32Array(remCount);
    let w = 0;
    for (let i = 0; i < curCount; i++) {
      if (!inlierMask[i]) nextKp[w++] = curKp[i];
    }
    curKp = nextKp;
    curCount = remCount;
    attempt += 1;
  }

  return addedObs;
}

// ---------------------------------------------------------------------------
// 1. triangulateImages
// ---------------------------------------------------------------------------

/**
 * Triangulate all uninitialized multi-view tracks touching `imageMask`
 * (or all registered images if omitted).
 * For each reference keypoint:
 * 1. If untriangulated, try continuing an existing 3D point of its neighbors (`<= maxAngleError`).
 * 2. Gather untriangulated correspondences (+ self) and run LO-RANSAC multi-view DLT.
 */
export function triangulateImages(
  state: KeystoneSceneState,
  imageMask?: Uint8Array,
): number {
  ensureViewingRays(state);
  const centers = buildCameraCenters(state);
  const { registered, corrPtr, corrTarget, imageOf, pointOf, imageOffset, numImages, rays } = state;

  let singleImg = -1;
  if (imageMask) {
    let activeCount = 0;
    for (let i = 0; i < numImages; i++) {
      if (imageMask[i]) {
        activeCount += 1;
        singleImg = i;
        if (activeCount > 1) {
          singleImg = -1;
          break;
        }
      }
    }
    if (activeCount === 0) return 0;
  }

  const pointImageSet =
    singleImg >= 0 ? buildSingleImagePointSet(state, singleImg) : buildPointImageSet(state);
  const imgDedup: ImgDedupScratch = {
    stamp: new Int32Array(numImages),
    slot: new Int32Array(numImages),
    err: new Float64Array(numImages),
    curStamp: 0,
  };

  let addedObs = 0;
  let memberScratch = new Int32Array(32);
  const failedKp = new Uint8Array(state.numKeypoints);
  const dedupStamp = new Int32Array(state.numKeypoints);
  let curStamp = 0;

  for (let img = 0; img < numImages; img++) {
    if (!registered[img]) continue;
    if (imageMask && !imageMask[img]) continue;
    const startKp = imageOffset[img];
    const endKp = imageOffset[img + 1];

    for (let kp = startKp; kp < endKp; kp++) {
      const cStart = corrPtr[kp];
      const cEnd = corrPtr[kp + 1];
      if (cStart === cEnd) continue;
      if (!hasNonZeroRay(rays, kp)) continue;

      // Step 1: try continuing an existing track if this keypoint is untriangulated.
      if (pointOf[kp] < 0) {
        let bestPt = -1;
        let bestErr = state.maxAngleErrorRad;
        for (let e = cStart; e < cEnd; e++) {
          const tgt = corrTarget[e];
          const tImg = imageOf[tgt];
          if (!registered[tImg]) continue;
          const ptId = pointOf[tgt];
          if (ptId < 0 || !state.alive[ptId]) continue;
          if (pointImageSet.has(ptId, img)) continue;
          const po = ptId * 3;
          const err = computeAngularError(state, kp, state.xyz[po], state.xyz[po + 1], state.xyz[po + 2]);
          if (err <= bestErr) {
            bestErr = err;
            bestPt = ptId;
          }
        }
        if (bestPt >= 0) {
          pointOf[kp] = bestPt;
          pointImageSet.add(bestPt, img);
          addedObs += 1;
        }
      }

      // Skip untriangulable cluster seeds already marked failed in this round.
      if (failedKp[kp]) continue;

      // Step 2: triangulate untriangulated correspondences (+ self if untriangulated).
      curStamp += 1;
      if (curStamp === 0x7fffffff) {
        dedupStamp.fill(0);
        curStamp = 1;
      }
      let count = 0;
      const needSelf = pointOf[kp] < 0;
      const needed = (cEnd - cStart) + (needSelf ? 1 : 0);
      if (memberScratch.length < needed) {
        memberScratch = new Int32Array(Math.max(needed, memberScratch.length * 2));
      }
      if (needSelf) {
        memberScratch[count++] = kp;
        dedupStamp[kp] = curStamp;
      }
      for (let e = cStart; e < cEnd; e++) {
        const tgt = corrTarget[e];
        const tImg = imageOf[tgt];
        if (!registered[tImg]) continue;
        if (pointOf[tgt] >= 0) continue;
        if (!hasNonZeroRay(rays, tgt)) continue;
        if (dedupStamp[tgt] === curStamp) continue;
        dedupStamp[tgt] = curStamp;
        memberScratch[count++] = tgt;
      }

      if (count >= 2) {
        addedObs += triangulateCandidateSet(
          state,
          centers,
          memberScratch,
          count,
          kp,
          imgDedup,
          kp,
          failedKp,
          pointImageSet,
          dedupStamp,
          curStamp,
        );
      }
    }
  }

  return addedObs;
}

// ---------------------------------------------------------------------------
// 2. retriangulate
// ---------------------------------------------------------------------------

/**
 * Re-triangulate under-reconstructed verified image pairs (`existing / matches < 0.2`):
 * - One endpoint triangulated: continue existing track within `5°`.
 * - Neither endpoint triangulated: fast zero-alloc 2-view midpoint triangulation within `maxAngleError`.
 */
export function retriangulate(state: KeystoneSceneState): number {
  ensureViewingRays(state);
  const centers = buildCameraCenters(state);
  const {
    pairImages,
    matchPtr,
    matchKpA,
    matchKpB,
    registered,
    pointOf,
    alive,
    imageOf,
    rays,
    rotation,
    translation,
    maxAngleErrorRad,
    minTriangulationAngleRad,
  } = state;
  const pointImageSet = buildPointImageSet(state);
  const numPairs = pairImages.length >>> 1;
  const triOut = new Float64Array(3);

  const useFastAngle = maxAngleErrorRad > 0 && maxAngleErrorRad < Math.PI * 0.5;
  const cosMax = useFastAngle ? Math.cos(maxAngleErrorRad) : 0;
  const cosMaxSq = cosMax * cosMax;
  const cosMin =
    minTriangulationAngleRad > 0 && minTriangulationAngleRad <= Math.PI * 0.5
      ? Math.cos(minTriangulationAngleRad)
      : 1.0;
  const cosMinSq = cosMin * cosMin;

  let addedObs = 0;

  for (let p = 0; p < numPairs; p++) {
    const imgA = pairImages[p * 2];
    const imgB = pairImages[p * 2 + 1];
    if (!registered[imgA] || !registered[imgB]) continue;

    const mStart = matchPtr[p];
    const mEnd = matchPtr[p + 1];
    const total = mEnd - mStart;
    if (total === 0) continue;

    let sameTrack = 0;
    for (let m = mStart; m < mEnd; m++) {
      const pa = pointOf[matchKpA[m]];
      if (pa >= 0 && alive[pa] && pa === pointOf[matchKpB[m]]) {
        sameTrack += 1;
      }
    }
    if (sameTrack >= RE_MIN_RATIO * total) continue;

    const rAo = imgA * 9;
    const tAo = imgA * 3;
    const rBo = imgB * 9;
    const tBo = imgB * 3;
    const cAx = centers[tAo];
    const cAy = centers[tAo + 1];
    const cAz = centers[tAo + 2];
    const cBx = centers[tBo];
    const cBy = centers[tBo + 1];
    const cBz = centers[tBo + 2];

    for (let m = mStart; m < mEnd; m++) {
      const kpA = matchKpA[m];
      const kpB = matchKpB[m];
      const pa = pointOf[kpA] >= 0 && alive[pointOf[kpA]] ? pointOf[kpA] : -1;
      const pb = pointOf[kpB] >= 0 && alive[pointOf[kpB]] ? pointOf[kpB] : -1;

      if (pa >= 0 && pb >= 0) continue;

      if (pa >= 0 || pb >= 0) {
        const ptId = pa >= 0 ? pa : pb;
        const kpFree = pa >= 0 ? kpB : kpA;
        if (!hasNonZeroRay(rays, kpFree)) continue;
        const freeImg = imageOf[kpFree];
        if (pointImageSet.has(ptId, freeImg)) continue;
        const po = ptId * 3;
        const err = computeAngularError(state, kpFree, state.xyz[po], state.xyz[po + 1], state.xyz[po + 2]);
        if (err <= RE_MAX_ANGLE_ERROR_RAD) {
          pointOf[kpFree] = ptId;
          pointImageSet.add(ptId, freeImg);
          addedObs += 1;
        }
      } else {
        const iA = imageOf[kpA];
        const iB = imageOf[kpB];
        if (iA === iB) continue;
        const rxA = rays[kpA * 3];
        const ryA = rays[kpA * 3 + 1];
        const rzA = rays[kpA * 3 + 2];
        const rxB = rays[kpB * 3];
        const ryB = rays[kpB * 3 + 1];
        const rzB = rays[kpB * 3 + 2];
        if (
          rxA * rxA + ryA * ryA + rzA * rzA <= 1e-12 ||
          rxB * rxB + ryB * ryB + rzB * rzB <= 1e-12
        ) {
          continue;
        }
        if (
          !triangulateTwoViewMidpoint(
            rotation,
            centers,
            iA,
            rxA,
            ryA,
            rzA,
            iB,
            rxB,
            ryB,
            rzB,
            triOut,
            0,
          )
        ) {
          continue;
        }
        const px = triOut[0];
        const py = triOut[1];
        const pz = triOut[2];

        const usePairOrder = iA === imgA && iB === imgB;
        const ra = usePairOrder ? rAo : iA * 9;
        const ta = usePairOrder ? tAo : iA * 3;
        const rb = usePairOrder ? rBo : iB * 9;
        const tb = usePairOrder ? tBo : iB * 3;

        const zcA = rotation[ra + 6] * px + rotation[ra + 7] * py + rotation[ra + 8] * pz + translation[ta + 2];
        const zcB = rotation[rb + 6] * px + rotation[rb + 7] * py + rotation[rb + 8] * pz + translation[tb + 2];
        if (!(zcA > DEPTH_EPSILON && zcB > DEPTH_EPSILON)) continue;

        if (
          !hasMinTriangulationAngle(
            usePairOrder ? cAx : centers[ta],
            usePairOrder ? cAy : centers[ta + 1],
            usePairOrder ? cAz : centers[ta + 2],
            usePairOrder ? cBx : centers[tb],
            usePairOrder ? cBy : centers[tb + 1],
            usePairOrder ? cBz : centers[tb + 2],
            px,
            py,
            pz,
            cosMinSq,
            minTriangulationAngleRad,
          )
        ) {
          continue;
        }

        if (useFastAngle) {
          const xcA = rotation[ra] * px + rotation[ra + 1] * py + rotation[ra + 2] * pz + translation[ta];
          const ycA = rotation[ra + 3] * px + rotation[ra + 4] * py + rotation[ra + 5] * pz + translation[ta + 1];
          const normSqA = xcA * xcA + ycA * ycA + zcA * zcA;
          const dotA = rxA * xcA + ryA * ycA + rzA * zcA;
          if (!(normSqA > 1e-36 && dotA > 0 && dotA * dotA >= cosMaxSq * normSqA)) continue;

          const xcB = rotation[rb] * px + rotation[rb + 1] * py + rotation[rb + 2] * pz + translation[tb];
          const ycB = rotation[rb + 3] * px + rotation[rb + 4] * py + rotation[rb + 5] * pz + translation[tb + 1];
          const normSqB = xcB * xcB + ycB * ycB + zcB * zcB;
          const dotB = rxB * xcB + ryB * ycB + rzB * zcB;
          if (!(normSqB > 1e-36 && dotB > 0 && dotB * dotB >= cosMaxSq * normSqB)) continue;
        } else {
          if (computeAngularError(state, kpA, px, py, pz) > maxAngleErrorRad) continue;
          if (computeAngularError(state, kpB, px, py, pz) > maxAngleErrorRad) continue;
        }

        const ptId = addPoint3D(state, px, py, pz);
        pointOf[kpA] = ptId;
        pointOf[kpB] = ptId;
        pointImageSet.add(ptId, iA);
        pointImageSet.add(ptId, iB);
        addedObs += 2;
      }
    }
  }

  return addedObs;
}

// ---------------------------------------------------------------------------
// 3. completeTracks
// ---------------------------------------------------------------------------

/**
 * Breadth-first track completion up to `COMPLETE_MAX_TRANSITIVITY` (5) hops
 * along the correspondence graph. Adds untriangulated keypoints of registered
 * images whose reprojection error is `<= maxReprojectionErrorPx` and depth `> eps`.
 */
export function completeTracks(state: KeystoneSceneState): number {
  const { corrPtr, corrTarget, imageOf, registered, pointOf, alive, xyz, numKeypoints, numImages } = state;
  const maxSq = state.maxReprojectionErrorPx * state.maxReprojectionErrorPx;
  const pointImageSet = buildPointImageSet(state);

  let frontierKp: number[] = [];
  let frontierPt: number[] = [];
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p] && registered[imageOf[kp]]) {
      frontierKp.push(kp);
      frontierPt.push(p);
    }
  }

  const bestStamp = new Int32Array(numKeypoints);
  const bestPt = new Int32Array(numKeypoints);
  const bestErr = new Float64Array(numKeypoints);
  const touchedKps: number[] = [];

  let totalAdded = 0;
  for (let hop = 0; hop < COMPLETE_MAX_TRANSITIVITY && frontierKp.length > 0; hop++) {
    const curStamp = hop + 1;
    touchedKps.length = 0;

    for (let i = 0; i < frontierKp.length; i++) {
      const src = frontierKp[i];
      const ptId = frontierPt[i];
      const po = ptId * 3;
      const wx = xyz[po];
      const wy = xyz[po + 1];
      const wz = xyz[po + 2];

      const cStart = corrPtr[src];
      const cEnd = corrPtr[src + 1];
      for (let e = cStart; e < cEnd; e++) {
        const tgt = corrTarget[e];
        if (pointOf[tgt] >= 0) continue;
        const tImg = imageOf[tgt];
        if (!registered[tImg]) continue;
        if (pointImageSet.has(ptId, tImg)) continue;

        const sq = computeSquaredReprojError(state, tgt, wx, wy, wz);
        if (sq > maxSq) continue;

        if (bestStamp[tgt] !== curStamp) {
          bestStamp[tgt] = curStamp;
          bestPt[tgt] = ptId;
          bestErr[tgt] = sq;
          touchedKps.push(tgt);
        } else if (sq < bestErr[tgt]) {
          bestErr[tgt] = sq;
          bestPt[tgt] = ptId;
        }
      }
    }

    if (touchedKps.length === 0) break;

    // Enforce unique (ptId, imageOf) within the same hop by keeping lowest-error keypoint.
    const hopBest = new Map<number, number>();
    for (let i = 0; i < touchedKps.length; i++) {
      const kp = touchedKps[i];
      const ptId = bestPt[kp];
      const tImg = imageOf[kp];
      if (pointImageSet.has(ptId, tImg)) continue;
      const key = ptId * numImages + tImg;
      const prevKp = hopBest.get(key);
      if (prevKp === undefined || bestErr[kp] < bestErr[prevKp]) {
        hopBest.set(key, kp);
      }
    }

    const nextKp: number[] = [];
    const nextPt: number[] = [];
    for (const kp of hopBest.values()) {
      const ptId = bestPt[kp];
      pointOf[kp] = ptId;
      pointImageSet.add(ptId, imageOf[kp]);
      nextKp.push(kp);
      nextPt.push(ptId);
    }
    if (nextKp.length === 0) break;
    totalAdded += nextKp.length;
    frontierKp = nextKp;
    frontierPt = nextPt;
  }

  return totalAdded;
}

// ---------------------------------------------------------------------------
// 4. mergeTracks
// ---------------------------------------------------------------------------

/**
 * Wave-based conflict-free track merging:
 * Two distinct live 3D points connected by a correspondence merge to their
 * track-length weighted barycenter `(la*Xa + lb*Xb) / (la + lb)` if ALL
 * combined observations reproject within `maxReprojectionErrorPx` with positive depth.
 */
export function mergeTracks(
  state: KeystoneSceneState,
  existingCsr?: PointObsCSR,
): number {
  const { corrPtr, corrTarget, pointOf, alive, xyz, imageOf } = state;
  const maxSq = state.maxReprojectionErrorPx * state.maxReprojectionErrorPx;
  const csr = existingCsr ?? buildPointObsCSR(state);
  if (csr.numLivePoints < 2) return 0;
  const { obsKp, ptPtr } = csr;

  const stride = state.pointCount + 1;
  const tried = new Set<number>();
  const claimed = new Uint8Array(state.pointCount);
  const imgStamp = new Int32Array(state.numImages);
  let curImgStamp = 0;
  // Holds concatenated observations for points that absorbed another track in earlier waves
  // (or cleaned slices when reusing an existing CSR after deletions).
  const mergedObs = new Map<number, Int32Array>();
  let totalChangedObs = 0;

  const getPtObs = (p: number): Int32Array => {
    const ov = mergedObs.get(p);
    if (ov !== undefined) return ov;
    const s = ptPtr[p];
    const e = ptPtr[p + 1];
    if (!existingCsr) return obsKp.subarray(s, e);
    let stale = 0;
    for (let k = s; k < e; k++) {
      if (pointOf[obsKp[k]] !== p) stale += 1;
    }
    if (stale === 0) return obsKp.subarray(s, e);
    const cleaned = new Int32Array(e - s - stale);
    let w = 0;
    for (let k = s; k < e; k++) {
      const kp = obsKp[k];
      if (pointOf[kp] === p) cleaned[w++] = kp;
    }
    mergedObs.set(p, cleaned);
    return cleaned;
  };

  let activePts: number[] | null = null;
  let livePoints = csr.numLivePoints;

  for (let wave = 0; wave < MAX_MERGE_WAVES && livePoints >= 2; wave++) {
    const waveStamp = wave + 1;
    const merges: Array<{ readonly a: number; readonly b: number; readonly mx: number; readonly my: number; readonly mz: number; readonly lenSum: number }> = [];

    const checkPoint = (pa: number): void => {
      if (pa < 0 || !alive[pa] || claimed[pa] === waveStamp) return;
      const obsA = getPtObs(pa);
      const la = obsA.length;
      if (la === 0) return;

      for (let idx = 0; idx < la; idx++) {
        const src = obsA[idx];
        const cStart = corrPtr[src];
        const cEnd = corrPtr[src + 1];
        for (let e = cStart; e < cEnd; e++) {
          const tgt = corrTarget[e];
          const pb = pointOf[tgt];
          if (pb < 0 || pb === pa || !alive[pb] || claimed[pb] === waveStamp) continue;

          const lo = pa < pb ? pa : pb;
          const hi = pa < pb ? pb : pa;
          const key = lo * stride + hi;
          if (tried.has(key)) continue;
          tried.add(key);

          const obsLo = lo === pa ? obsA : getPtObs(lo);
          const obsHi = hi === pa ? obsA : getPtObs(hi);
          const lLo = obsLo.length;
          const lHi = obsHi.length;
          if (lLo === 0 || lHi === 0) continue;

          // Reject merge if the two tracks share any image ID.
          curImgStamp += 1;
          if (curImgStamp === 0x7fffffff) {
            imgStamp.fill(0);
            curImgStamp = 1;
          }
          let sharesImage = false;
          for (let k = 0; k < lLo; k++) {
            const img = imageOf[obsLo[k]];
            if (imgStamp[img] === curImgStamp) {
              sharesImage = true;
              break;
            }
            imgStamp[img] = curImgStamp;
          }
          if (!sharesImage) {
            for (let k = 0; k < lHi; k++) {
              const img = imageOf[obsHi[k]];
              if (imgStamp[img] === curImgStamp) {
                sharesImage = true;
                break;
              }
              imgStamp[img] = curImgStamp;
            }
          }
          if (sharesImage) continue;

          const invSum = 1.0 / (lLo + lHi);
          const mx = (lLo * xyz[lo * 3] + lHi * xyz[hi * 3]) * invSum;
          const my = (lLo * xyz[lo * 3 + 1] + lHi * xyz[hi * 3 + 1]) * invSum;
          const mz = (lLo * xyz[lo * 3 + 2] + lHi * xyz[hi * 3 + 2]) * invSum;

          // Verify ALL observations of both tracks pass reproj error & positive depth.
          let ok = true;
          for (let k = 0; k < lLo; k++) {
            if (computeSquaredReprojError(state, obsLo[k], mx, my, mz) > maxSq) {
              ok = false;
              break;
            }
          }
          if (ok) {
            for (let k = 0; k < lHi; k++) {
              if (computeSquaredReprojError(state, obsHi[k], mx, my, mz) > maxSq) {
                ok = false;
                break;
              }
            }
          }

          if (ok) {
            claimed[lo] = waveStamp;
            claimed[hi] = waveStamp;
            merges.push({ a: lo, b: hi, mx, my, mz, lenSum: lLo + lHi });
            return;
          }
        }
      }
    };

    if (activePts === null) {
      for (let pa = 0; pa < state.pointCount; pa++) {
        checkPoint(pa);
      }
    } else {
      for (let i = 0; i < activePts.length; i++) {
        checkPoint(activePts[i]);
      }
    }

    if (merges.length === 0) break;

    const nextActive: number[] = new Array(merges.length);
    for (let m = 0; m < merges.length; m++) {
      const { a, b, mx, my, mz, lenSum } = merges[m];
      const obsA = getPtObs(a);
      const obsB = getPtObs(b);
      const combined = new Int32Array(obsA.length + obsB.length);
      combined.set(obsA, 0);
      combined.set(obsB, obsA.length);
      mergedObs.set(a, combined);
      mergedObs.delete(b);

      // Merge into `a`, preserve color if present, deactivate `b`.
      state.xyz[a * 3] = mx;
      state.xyz[a * 3 + 1] = my;
      state.xyz[a * 3 + 2] = mz;
      if (!state.hasColor[a] && state.hasColor[b]) {
        state.rgb[a * 3] = state.rgb[b * 3];
        state.rgb[a * 3 + 1] = state.rgb[b * 3 + 1];
        state.rgb[a * 3 + 2] = state.rgb[b * 3 + 2];
        state.hasColor[a] = 1;
      }
      for (let k = 0; k < obsB.length; k++) {
        state.pointOf[obsB[k]] = a;
      }
      state.alive[b] = 0;
      livePoints -= 1;
      totalChangedObs += lenSum;
      nextActive[m] = a;
    }
    activePts = nextActive;
  }

  return totalChangedObs;
}

// ---------------------------------------------------------------------------
// 5. filterNegativeDepth & filterPoints
// ---------------------------------------------------------------------------

/**
 * Remove observations behind their camera (`zc <= DEPTH_EPSILON`).
 * Deletes any 3D point left with fewer than 2 observations.
 */
export function filterNegativeDepth(
  state: KeystoneSceneState,
  existingCsr?: PointObsCSR,
): number {
  const csr = existingCsr ?? buildPointObsCSR(state);
  const { obsKp, ptPtr } = csr;
  const { rotation, translation, imageOf, xyz, pointOf, alive } = state;
  let removedObs = 0;

  for (let p = 0; p < state.pointCount; p++) {
    if (!alive[p]) continue;
    const start = ptPtr[p];
    const end = ptPtr[p + 1];
    const len = end - start;
    if (len < 2) {
      for (let k = start; k < end; k++) pointOf[obsKp[k]] = -1;
      alive[p] = 0;
      removedObs += len;
      continue;
    }
    const px = xyz[p * 3];
    const py = xyz[p * 3 + 1];
    const pz = xyz[p * 3 + 2];
    let badCount = 0;
    for (let k = start; k < end; k++) {
      const kp = obsKp[k];
      const img = imageOf[kp];
      const ro = img * 9;
      const to = img * 3;
      const zc = rotation[ro + 6] * px + rotation[ro + 7] * py + rotation[ro + 8] * pz + translation[to + 2];
      if (!(zc > DEPTH_EPSILON)) {
        badCount += 1;
      }
    }
    if (badCount === 0) continue;
    if (len - badCount < 2) {
      for (let k = start; k < end; k++) pointOf[obsKp[k]] = -1;
      alive[p] = 0;
      removedObs += len;
    } else {
      for (let k = start; k < end; k++) {
        const kp = obsKp[k];
        const img = imageOf[kp];
        const ro = img * 9;
        const to = img * 3;
        const zc = rotation[ro + 6] * px + rotation[ro + 7] * py + rotation[ro + 8] * pz + translation[to + 2];
        if (!(zc > DEPTH_EPSILON)) {
          pointOf[kp] = -1;
          removedObs += 1;
        }
      }
    }
  }

  return removedObs;
}

/**
 * Filter observations with reprojection error `> maxReprojectionErrorPx`
 * (or non-finite / behind camera), then delete tracks with `< 2` observations
 * or maximal pairwise triangulation angle `< minTriangulationAngleRad`.
 * Single-pass CSR traversal using a reusable `Int32Array` for surviving observations
 * and fast squared-cosine triangulation angle checks.
 */
export function filterPoints(
  state: KeystoneSceneState,
  maxErrorPx?: number,
  minTriAngleRad?: number,
  existingCsr?: PointObsCSR,
): number {
  const maxPx = maxErrorPx ?? state.maxReprojectionErrorPx;
  const minAng = minTriAngleRad ?? state.minTriangulationAngleRad;
  const maxSq = maxPx * maxPx;
  const cosMin = minAng > 0 && minAng <= Math.PI * 0.5 ? Math.cos(minAng) : 1.0;
  const cosMinSq = cosMin * cosMin;

  const csr = existingCsr ?? buildPointObsCSR(state);
  const { obsKp, ptPtr } = csr;
  const { xyz, pointOf, alive, imageOf } = state;
  const centers = buildCameraCenters(state);
  const seenImgStamp = new Int32Array(state.numImages);
  const seenImgSlot = new Int32Array(state.numImages);
  const seenImgErr = new Float64Array(state.numImages);
  let curImgStamp = 0;
  let keptBuf = new Int32Array(32);
  let removedObs = 0;

  for (let p = 0; p < state.pointCount; p++) {
    if (!alive[p]) continue;
    const start = ptPtr[p];
    const end = ptPtr[p + 1];
    const len = end - start;
    if (!existingCsr && len < 2) {
      for (let k = start; k < end; k++) pointOf[obsKp[k]] = -1;
      alive[p] = 0;
      removedObs += len;
      continue;
    }
    const px = xyz[p * 3];
    const py = xyz[p * 3 + 1];
    const pz = xyz[p * 3 + 2];
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      let cleared = 0;
      for (let k = start; k < end; k++) {
        const kp = obsKp[k];
        if (!existingCsr || pointOf[kp] === p) {
          pointOf[kp] = -1;
          cleared += 1;
        }
      }
      alive[p] = 0;
      removedObs += cleared;
      continue;
    }

    if (keptBuf.length < len) {
      keptBuf = new Int32Array(Math.max(len, keptBuf.length * 2));
    }

    curImgStamp += 1;
    if (curImgStamp === 0x7fffffff) {
      seenImgStamp.fill(0);
      curImgStamp = 1;
    }

    // Pass 1: reprojection error filter, caching kept observations in keptBuf.
    // Enforce unique imageOf per 3D point by keeping only the lowest-error observation per image.
    let liveLen = 0;
    let kept = 0;
    for (let k = start; k < end; k++) {
      const kp = obsKp[k];
      if (existingCsr && pointOf[kp] !== p) continue;
      liveLen += 1;
      const errSq = computeSquaredReprojError(state, kp, px, py, pz);
      if (errSq <= maxSq) {
        const img = imageOf[kp];
        if (seenImgStamp[img] !== curImgStamp) {
          seenImgStamp[img] = curImgStamp;
          seenImgSlot[img] = kept;
          seenImgErr[img] = errSq;
          keptBuf[kept++] = kp;
        } else if (errSq < seenImgErr[img]) {
          pointOf[keptBuf[seenImgSlot[img]]] = -1;
          keptBuf[seenImgSlot[img]] = kp;
          seenImgErr[img] = errSq;
        } else {
          pointOf[kp] = -1;
        }
      } else {
        pointOf[kp] = -1;
      }
    }
    if (kept < 2) {
      for (let i = 0; i < kept; i++) pointOf[keptBuf[i]] = -1;
      alive[p] = 0;
      removedObs += liveLen;
      continue;
    }
    removedObs += liveLen - kept;

    // Inline minimum triangulation angle check across surviving observations.
    let hasAngle = false;
    for (let a = 0; a < kept && !hasAngle; a++) {
      const c1 = imageOf[keptBuf[a]] * 3;
      const c1x = centers[c1];
      const c1y = centers[c1 + 1];
      const c1z = centers[c1 + 2];
      for (let b = a + 1; b < kept; b++) {
        const c2 = imageOf[keptBuf[b]] * 3;
        if (
          hasMinTriangulationAngle(
            c1x,
            c1y,
            c1z,
            centers[c2],
            centers[c2 + 1],
            centers[c2 + 2],
            px,
            py,
            pz,
            cosMinSq,
            minAng,
          )
        ) {
          hasAngle = true;
          break;
        }
      }
    }
    if (!hasAngle) {
      for (let i = 0; i < kept; i++) pointOf[keptBuf[i]] = -1;
      alive[p] = 0;
      removedObs += kept;
    }
  }

  return removedObs;
}

/**
 * Mean pixel reprojection error over all live observations.
 */
export function computeMeanReprojectionError(state: KeystoneSceneState): number {
  const { numKeypoints, pointOf, alive, xyz } = state;
  let sum = 0;
  let count = 0;
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p < 0 || !alive[p]) continue;
    const sq = computeSquaredReprojError(state, kp, xyz[p * 3], xyz[p * 3 + 1], xyz[p * 3 + 2]);
    if (Number.isFinite(sq)) {
      sum += Math.sqrt(sq);
      count += 1;
    }
  }
  return count > 0 ? sum / count : 0;
}
