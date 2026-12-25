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

function buildPointImageMap(state: KeystoneSceneState): Map<number, Set<number>> {
  const map = new Map<number, Set<number>>();
  const { numKeypoints, pointOf, alive, imageOf } = state;
  for (let kp = 0; kp < numKeypoints; kp++) {
    const p = pointOf[kp];
    if (p < 0 || !alive[p]) continue;
    let set = map.get(p);
    if (!set) {
      set = new Set();
      map.set(p, set);
    }
    set.add(imageOf[kp]);
  }
  return map;
}

function pointHasImage(
  pointImageMap: Map<number, Set<number>>,
  ptId: number,
  img: number,
): boolean {
  const set = pointImageMap.get(ptId);
  return set !== undefined && set.has(img);
}

function addPointImage(
  pointImageMap: Map<number, Set<number>>,
  ptId: number,
  img: number,
): void {
  let set = pointImageMap.get(ptId);
  if (!set) {
    set = new Set();
    pointImageMap.set(ptId, set);
  }
  set.add(img);
}

/**
 * Triangulate a single candidate set of untriangulated keypoints recursively:
 * any outlier subset of size `>= MIN_RECURSIVE_TRACK_LENGTH` (3) is triangulated again.
 */
function triangulateCandidateSet(
  state: KeystoneSceneState,
  centers: Float64Array,
  candidates: Int32Array,
  count: number,
  seed: number,
  seedKp?: number,
  failedKp?: Uint8Array,
  pointImageMap?: Map<number, Set<number>>,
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
      if (failedKp && seedKp !== undefined && attempt === 0) {
        failedKp[seedKp] = 1;
      }
      break;
    }

    // Enforce unique imageOf per newly created 3D point (keep lowest angular error per image).
    const bestByImg = new Map<number, { idx: number; err: number }>();
    for (let i = 0; i < curCount; i++) {
      if (!inlierMask[i]) continue;
      const kp = curKp[i];
      const img = state.imageOf[kp];
      const prev = bestByImg.get(img);
      if (!prev) {
        const err = computeAngularError(state, kp, res.x, res.y, res.z);
        bestByImg.set(img, { idx: i, err });
      } else {
        const err = computeAngularError(state, kp, res.x, res.y, res.z);
        if (err < prev.err) {
          inlierMask[prev.idx] = 0;
          prev.idx = i;
          prev.err = err;
        } else {
          inlierMask[i] = 0;
        }
      }
    }
    if (bestByImg.size < 2) {
      if (failedKp && seedKp !== undefined && attempt === 0) {
        failedKp[seedKp] = 1;
      }
      break;
    }

    const ptId = addPoint3D(state, res.x, res.y, res.z);
    let remCount = 0;
    for (let i = 0; i < curCount; i++) {
      if (inlierMask[i]) {
        const kp = curKp[i];
        state.pointOf[kp] = ptId;
        if (pointImageMap) addPointImage(pointImageMap, ptId, state.imageOf[kp]);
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
  const pointImageMap = buildPointImageMap(state);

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
          if (pointHasImage(pointImageMap, ptId, img)) continue;
          const po = ptId * 3;
          const err = computeAngularError(state, kp, state.xyz[po], state.xyz[po + 1], state.xyz[po + 2]);
          if (err <= bestErr) {
            bestErr = err;
            bestPt = ptId;
          }
        }
        if (bestPt >= 0) {
          pointOf[kp] = bestPt;
          addPointImage(pointImageMap, bestPt, img);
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
          kp,
          failedKp,
          pointImageMap,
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
 * - Neither endpoint triangulated: create 2-view track within `maxAngleError`.
 */
export function retriangulate(state: KeystoneSceneState): number {
  ensureViewingRays(state);
  const centers = buildCameraCenters(state);
  const { pairImages, matchPtr, matchKpA, matchKpB, registered, pointOf, alive, imageOf, rays } = state;
  const pointImageMap = buildPointImageMap(state);
  const numPairs = pairImages.length >>> 1;
  const twoKp = new Int32Array(2);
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
        if (pointHasImage(pointImageMap, ptId, freeImg)) continue;
        const po = ptId * 3;
        const err = computeAngularError(state, kpFree, state.xyz[po], state.xyz[po + 1], state.xyz[po + 2]);
        if (err <= RE_MAX_ANGLE_ERROR_RAD) {
          pointOf[kpFree] = ptId;
          addPointImage(pointImageMap, ptId, freeImg);
          addedObs += 1;
        }
      } else {
        if (imageOf[kpA] === imageOf[kpB]) continue;
        if (!hasNonZeroRay(rays, kpA) || !hasNonZeroRay(rays, kpB)) continue;
        twoKp[0] = kpA;
        twoKp[1] = kpB;
        addedObs += triangulateCandidateSet(state, centers, twoKp, 2, m, undefined, undefined, pointImageMap);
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
  const { corrPtr, corrTarget, imageOf, registered, pointOf, alive, xyz, numKeypoints } = state;
  const maxSq = state.maxReprojectionErrorPx * state.maxReprojectionErrorPx;
  const pointImageMap = buildPointImageMap(state);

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
        if (pointHasImage(pointImageMap, ptId, tImg)) continue;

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
    const hopBest = new Map<string, { kp: number; err: number }>();
    for (let i = 0; i < touchedKps.length; i++) {
      const kp = touchedKps[i];
      const ptId = bestPt[kp];
      const tImg = imageOf[kp];
      if (pointHasImage(pointImageMap, ptId, tImg)) continue;
      const key = `${ptId}:${tImg}`;
      const prev = hopBest.get(key);
      if (!prev || bestErr[kp] < prev.err) {
        hopBest.set(key, { kp, err: bestErr[kp] });
      }
    }

    const nextKp: number[] = [];
    const nextPt: number[] = [];
    for (const { kp } of hopBest.values()) {
      const ptId = bestPt[kp];
      pointOf[kp] = ptId;
      addPointImage(pointImageMap, ptId, imageOf[kp]);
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
export function mergeTracks(state: KeystoneSceneState): number {
  const { corrPtr, corrTarget, pointOf, alive, xyz, imageOf } = state;
  const maxSq = state.maxReprojectionErrorPx * state.maxReprojectionErrorPx;
  const csr = buildPointObsCSR(state);
  if (csr.numLivePoints < 2) return 0;
  const { obsKp, ptPtr } = csr;

  const stride = state.pointCount + 1;
  const tried = new Set<number>();
  const claimed = new Uint8Array(state.pointCount);
  const imgStamp = new Int32Array(state.numImages);
  let curImgStamp = 0;
  // Holds concatenated observations for points that absorbed another track in earlier waves.
  const mergedObs = new Map<number, Int32Array>();
  let totalChangedObs = 0;

  const getPtObs = (p: number): Int32Array => {
    const ov = mergedObs.get(p);
    if (ov !== undefined) return ov;
    return obsKp.subarray(ptPtr[p], ptPtr[p + 1]);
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
): number {
  const maxPx = maxErrorPx ?? state.maxReprojectionErrorPx;
  const minAng = minTriAngleRad ?? state.minTriangulationAngleRad;
  const maxSq = maxPx * maxPx;
  const cosMin = minAng > 0 && minAng <= Math.PI * 0.5 ? Math.cos(minAng) : 1.0;
  const cosMinSq = cosMin * cosMin;

  const csr = buildPointObsCSR(state);
  const { obsKp, ptPtr } = csr;
  const { xyz, pointOf, alive, imageOf } = state;
  const centers = buildCameraCenters(state);
  let keptBuf = new Int32Array(32);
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
    if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
      for (let k = start; k < end; k++) pointOf[obsKp[k]] = -1;
      alive[p] = 0;
      removedObs += len;
      continue;
    }

    if (keptBuf.length < len) {
      keptBuf = new Int32Array(Math.max(len, keptBuf.length * 2));
    }

    // Pass 1: reprojection error filter, caching kept observations in keptBuf.
    // Enforce unique imageOf per 3D point by keeping only the lowest-error observation per image.
    let kept = 0;
    const seenImgToSlot = new Map<number, { slot: number; errSq: number }>();
    for (let k = start; k < end; k++) {
      const kp = obsKp[k];
      const errSq = computeSquaredReprojError(state, kp, px, py, pz);
      if (errSq <= maxSq) {
        const img = imageOf[kp];
        const prev = seenImgToSlot.get(img);
        if (!prev) {
          seenImgToSlot.set(img, { slot: kept, errSq });
          keptBuf[kept++] = kp;
        } else if (errSq < prev.errSq) {
          pointOf[keptBuf[prev.slot]] = -1;
          keptBuf[prev.slot] = kp;
          prev.errSq = errSq;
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
      removedObs += len;
      continue;
    }
    removedObs += len - kept;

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
