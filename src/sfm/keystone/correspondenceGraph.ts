import type { GaugeConstraint, KeystoneVerifiedPair } from './types';

export interface CSRCorrespondenceGraph {
  readonly corrPtr: Int32Array;
  readonly corrTarget: Int32Array;
  readonly pairImages: Int32Array;
  readonly matchPtr: Int32Array;
  readonly matchKpA: Int32Array;
  readonly matchKpB: Int32Array;
  /** Per-image connected component id (`-1` if isolated). */
  readonly component: Int32Array;
  readonly numComponents: number;
  /** Per-component sorted list of image indices. */
  readonly components: number[][];
}

// ---------------------------------------------------------------------------
// Union-Find for connected components
// ---------------------------------------------------------------------------

class UnionFind {
  readonly parent: Int32Array;
  readonly rank: Int32Array;

  constructor(n: number) {
    this.parent = new Int32Array(n);
    this.rank = new Int32Array(n);
    for (let i = 0; i < n; i++) this.parent[i] = i;
  }

  find(x: number): number {
    let r = x;
    while (this.parent[r] !== r) r = this.parent[r];
    let cur = x;
    while (cur !== r) {
      const next = this.parent[cur];
      this.parent[cur] = r;
      cur = next;
    }
    return r;
  }

  union(a: number, b: number): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra === rb) return;
    if (this.rank[ra] < this.rank[rb]) {
      this.parent[ra] = rb;
    } else if (this.rank[ra] > this.rank[rb]) {
      this.parent[rb] = ra;
    } else {
      this.parent[rb] = ra;
      this.rank[ra] += 1;
    }
  }
}

// ---------------------------------------------------------------------------
// Correspondence graph builder
// ---------------------------------------------------------------------------

/**
 * Build a bidirectional CSR correspondence graph and connected components from
 * verified image pairs.
 */
export function buildCorrespondenceGraph(
  numImages: number,
  imageOffset: Int32Array,
  pairs: readonly KeystoneVerifiedPair[],
): CSRCorrespondenceGraph {
  const numKeypoints = imageOffset[numImages];
  const degree = new Int32Array(numKeypoints);
  const uf = new UnionFind(numImages);
  const hasEdge = new Uint8Array(numImages);

  let totalMatches = 0;
  const validPairs: KeystoneVerifiedPair[] = [];
  for (let p = 0; p < pairs.length; p++) {
    const pair = pairs[p];
    const iA = pair.imageA;
    const iB = pair.imageB;
    if (iA < 0 || iA >= numImages || iB < 0 || iB >= numImages || iA === iB) continue;
    const mCount = pair.inliers.length >>> 1;
    if (mCount === 0) continue;
    const offA = imageOffset[iA];
    const lenA = imageOffset[iA + 1] - offA;
    const offB = imageOffset[iB];
    const lenB = imageOffset[iB + 1] - offB;

    let pairValid = 0;
    for (let m = 0; m < mCount; m++) {
      const la = pair.inliers[m * 2];
      const lb = pair.inliers[m * 2 + 1];
      if (la >= lenA || lb >= lenB) continue;
      degree[offA + la] += 1;
      degree[offB + lb] += 1;
      pairValid += 1;
    }
    if (pairValid > 0) {
      validPairs.push(pair);
      totalMatches += pairValid;
      uf.union(iA, iB);
      hasEdge[iA] = 1;
      hasEdge[iB] = 1;
    }
  }

  const corrPtr = new Int32Array(numKeypoints + 1);
  for (let k = 0; k < numKeypoints; k++) {
    corrPtr[k + 1] = corrPtr[k] + degree[k];
  }
  const corrTarget = new Int32Array(corrPtr[numKeypoints]);
  const writePos = new Int32Array(corrPtr.subarray(0, numKeypoints));

  const pairImages = new Int32Array(validPairs.length * 2);
  const matchPtr = new Int32Array(validPairs.length + 1);
  const matchKpA = new Int32Array(totalMatches);
  const matchKpB = new Int32Array(totalMatches);

  let mWrite = 0;
  for (let p = 0; p < validPairs.length; p++) {
    const pair = validPairs[p];
    const iA = pair.imageA;
    const iB = pair.imageB;
    pairImages[p * 2] = iA;
    pairImages[p * 2 + 1] = iB;
    const offA = imageOffset[iA];
    const lenA = imageOffset[iA + 1] - offA;
    const offB = imageOffset[iB];
    const lenB = imageOffset[iB + 1] - offB;
    const mCount = pair.inliers.length >>> 1;

    for (let m = 0; m < mCount; m++) {
      const la = pair.inliers[m * 2];
      const lb = pair.inliers[m * 2 + 1];
      if (la >= lenA || lb >= lenB) continue;
      const gA = offA + la;
      const gB = offB + lb;
      corrTarget[writePos[gA]++] = gB;
      corrTarget[writePos[gB]++] = gA;
      matchKpA[mWrite] = gA;
      matchKpB[mWrite] = gB;
      mWrite += 1;
    }
    matchPtr[p + 1] = mWrite;
  }

  // Build compact connected component labels in ascending image index order.
  const rootToComp = new Map<number, number>();
  const component = new Int32Array(numImages).fill(-1);
  const components: number[][] = [];
  for (let i = 0; i < numImages; i++) {
    if (!hasEdge[i]) continue;
    const root = uf.find(i);
    let compId = rootToComp.get(root);
    if (compId === undefined) {
      compId = components.length;
      rootToComp.set(root, compId);
      components.push([]);
    }
    component[i] = compId;
    components[compId].push(i);
  }

  return {
    corrPtr,
    corrTarget,
    pairImages,
    matchPtr,
    matchKpA,
    matchKpB,
    component,
    numComponents: components.length,
    components,
  };
}

/**
 * Derive verified pairwise matches directly from existing 3D tracks (used when
 * refining an existing COLMAP reconstruction that already has track links but
 * no separate match table).
 */
export function buildVerifiedPairsFromTracks(
  numImages: number,
  imageOffset: Int32Array,
  pointCount: number,
  pointOf: Int32Array,
  imageOf: Int32Array,
  alive: Uint8Array,
): KeystoneVerifiedPair[] {
  // Collect observations per live point.
  const counts = new Int32Array(pointCount);
  for (let kp = 0; kp < pointOf.length; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) counts[p] += 1;
  }
  const ptr = new Int32Array(pointCount + 1);
  for (let p = 0; p < pointCount; p++) ptr[p + 1] = ptr[p] + counts[p];
  const obs = new Int32Array(ptr[pointCount]);
  const write = new Int32Array(ptr.subarray(0, pointCount));
  for (let kp = 0; kp < pointOf.length; kp++) {
    const p = pointOf[kp];
    if (p >= 0 && alive[p]) obs[write[p]++] = kp;
  }

  const pairMap = new Map<number, number[]>();
  const addPairEdge = (kpA: number, kpB: number): void => {
    const imgA = imageOf[kpA];
    const imgB = imageOf[kpB];
    if (imgA === imgB) return;
    const loImg = imgA < imgB ? imgA : imgB;
    const hiImg = imgA < imgB ? imgB : imgA;
    const loKp = imgA < imgB ? kpA - imageOffset[imgA] : kpB - imageOffset[imgB];
    const hiKp = imgA < imgB ? kpB - imageOffset[imgB] : kpA - imageOffset[imgA];
    const key = loImg * numImages + hiImg;
    let arr = pairMap.get(key);
    if (!arr) {
      arr = [];
      pairMap.set(key, arr);
    }
    arr.push(loKp, hiKp);
  };

  for (let p = 0; p < pointCount; p++) {
    if (!alive[p]) continue;
    const start = ptr[p];
    const end = ptr[p + 1];
    const len = end - start;
    if (len < 2) continue;
    if (len <= 32) {
      for (let a = start; a < end; a++) {
        const kpA = obs[a];
        for (let b = a + 1; b < end; b++) {
          addPairEdge(kpA, obs[b]);
        }
      }
    } else {
      // Bounded strided ring + chord graph for long tracks (O(L) vs O(L^2)).
      const q = Math.max(1, len >>> 2);
      const h = len >>> 1;
      const strides = [1, 2, 4, 8, q, h];
      for (let i = 0; i < len; i++) {
        const kpA = obs[start + i];
        let prevStride = 0;
        for (let sIdx = 0; sIdx < strides.length; sIdx++) {
          const s = strides[sIdx];
          if (s <= 0 || s >= len || s === prevStride) continue;
          // Deduplicate duplicate stride values already seen earlier.
          let dup = false;
          for (let prev = 0; prev < sIdx; prev++) {
            if (strides[prev] === s) {
              dup = true;
              break;
            }
          }
          if (dup) continue;
          prevStride = s;
          const j = (i + s) % len;
          // When s === len / 2 on even len, only emit once (i < j).
          if (s * 2 === len && i >= j) continue;
          addPairEdge(kpA, obs[start + j]);
        }
      }
    }
  }

  const out: KeystoneVerifiedPair[] = [];
  for (const [key, arr] of pairMap.entries()) {
    const imageA = Math.floor(key / numImages);
    const imageB = key % numImages;
    out.push({
      imageA,
      imageB,
      inliers: new Uint32Array(arr),
      planarFallback: false,
    });
  }
  return out;
}

/**
 * Compute camera-to-camera baseline vector `t_a - R_a * R_b^T * t_b` in camera `a`'s frame.
 */
function baselineMaxCoord(
  rotation: Float64Array,
  translation: Float64Array,
  imgA: number,
  imgB: number,
): { readonly maxAbs: number; readonly argMax: 0 | 1 | 2; readonly norm: number } {
  const ra = imgA * 9;
  const rb = imgB * 9;
  const ta = imgA * 3;
  const tb = imgB * 3;
  // c_b = R_b^T * t_b
  const cb0 = rotation[rb] * translation[tb] + rotation[rb + 3] * translation[tb + 1] + rotation[rb + 6] * translation[tb + 2];
  const cb1 = rotation[rb + 1] * translation[tb] + rotation[rb + 4] * translation[tb + 1] + rotation[rb + 7] * translation[tb + 2];
  const cb2 = rotation[rb + 2] * translation[tb] + rotation[rb + 5] * translation[tb + 1] + rotation[rb + 8] * translation[tb + 2];
  // b = t_a - R_a * c_b
  const b0 = translation[ta] - (rotation[ra] * cb0 + rotation[ra + 1] * cb1 + rotation[ra + 2] * cb2);
  const b1 = translation[ta + 1] - (rotation[ra + 3] * cb0 + rotation[ra + 4] * cb1 + rotation[ra + 5] * cb2);
  const b2 = translation[ta + 2] - (rotation[ra + 6] * cb0 + rotation[ra + 7] * cb1 + rotation[ra + 8] * cb2);
  const a0 = Math.abs(b0);
  const a1 = Math.abs(b1);
  const a2 = Math.abs(b2);
  let argMax: 0 | 1 | 2 = 0;
  let maxAbs = a0;
  if (a1 > maxAbs) {
    maxAbs = a1;
    argMax = 1;
  }
  if (a2 > maxAbs) {
    maxAbs = a2;
    argMax = 2;
  }
  return { maxAbs, argMax, norm: Math.hypot(b0, b1, b2) };
}

/**
 * Select per-component 7-DoF `TWO_CAMS_FROM_WORLD` gauge constraints matching COLMAP/Keystone:
 * - Pick the pair of observed registered images in each component with maximal
 *   co-visibility / baseline score (or first two observed images when co-visibility ties).
 * - Fix the entire 6-DoF pose of the first image (`constantPose[first] = 1`).
 * - Fix the largest baseline coordinate of the second image (`fixedTranslation`).
 */
export function selectGlobalGauge(
  numImages: number,
  component: Int32Array,
  observed: Uint8Array,
  rotation: Float64Array,
  translation: Float64Array,
  covisibilityCounts?: ReadonlyMap<number, number> | Int32Array,
): GaugeConstraint {
  const constantPose = new Uint8Array(numImages);
  const fixedTranslation: Array<{ readonly image: number; readonly axis: 0 | 1 | 2 }> = [];

  const byComp = new Map<number, number[]>();
  for (let i = 0; i < numImages; i++) {
    if (!observed[i]) continue;
    const c = component[i];
    if (c < 0) continue;
    let list = byComp.get(c);
    if (!list) {
      list = [];
      byComp.set(c, list);
    }
    list.push(i);
  }

  const isFlatCovis = covisibilityCounts instanceof Int32Array;
  const hasCovis = covisibilityCounts !== undefined && (isFlatCovis ? covisibilityCounts.length > 0 : covisibilityCounts.size > 0);

  interface CovisCandidate {
    readonly first: number;
    readonly second: number;
    readonly axis: 0 | 1 | 2;
    readonly cov: number;
    readonly norm: number;
  }

  const pickBestCovis = (
    cands: readonly CovisCandidate[],
  ): { first: number; second: number; axis: 0 | 1 | 2 } | null => {
    if (cands.length === 0) return null;
    let medianBaseline = cands[0].norm;
    if (cands.length > 1) {
      const norms = cands.map((c) => c.norm).sort((a, b) => a - b);
      const mid = norms.length >>> 1;
      medianBaseline =
        (norms.length & 1) === 1 ? norms[mid] : 0.5 * (norms[mid - 1] + norms[mid]);
    }
    const minBaselineRef = Math.max(1e-6, medianBaseline * 0.25);
    let best = cands[0];
    let bestScore = best.cov * Math.min(1, best.norm / minBaselineRef);
    for (let i = 1; i < cands.length; i++) {
      const cand = cands[i];
      const score = cand.cov * Math.min(1, cand.norm / minBaselineRef);
      if (score > bestScore) {
        bestScore = score;
        best = cand;
      }
    }
    return { first: best.first, second: best.second, axis: best.axis };
  };

  // When given a sparse Map<a * numImages + b, count>, scan its entries once per component
  // instead of an O(n^2) all-pairs loop.
  const candsByComp = new Map<number, CovisCandidate[]>();
  if (hasCovis && !isFlatCovis) {
    for (const [key, cov] of covisibilityCounts.entries()) {
      if (cov <= 0) continue;
      const a = Math.floor(key / numImages);
      const b = key - a * numImages;
      if (a < 0 || b < 0 || a >= numImages || b >= numImages || a === b) continue;
      if (!observed[a] || !observed[b]) continue;
      const c = component[a];
      if (c < 0 || component[b] !== c) continue;
      const base = baselineMaxCoord(rotation, translation, b, a);
      if (base.maxAbs <= 1e-9) continue;
      let list = candsByComp.get(c);
      if (!list) {
        list = [];
        candsByComp.set(c, list);
      }
      list.push({ first: a, second: b, axis: base.argMax, cov, norm: base.norm });
    }
  }

  for (const [compId, images] of byComp.entries()) {
    if (images.length < 2) continue;

    let bestFirst = images[0];
    let bestSecond = -1;
    let bestAxis: 0 | 1 | 2 = 0;
    let bestFallbackScore = -1;

    if (hasCovis) {
      if (!isFlatCovis) {
        const list = candsByComp.get(compId);
        const hit = list ? pickBestCovis(list) : null;
        if (hit) {
          bestFirst = hit.first;
          bestSecond = hit.second;
          bestAxis = hit.axis;
        }
      } else {
        const cands: CovisCandidate[] = [];
        for (let i = 0; i < images.length; i++) {
          const a = images[i];
          for (let j = i + 1; j < images.length; j++) {
            const b = images[j];
            const base = baselineMaxCoord(rotation, translation, b, a);
            if (base.maxAbs <= 1e-9) continue;
            const key = a * numImages + b;
            const cov = covisibilityCounts[key];
            if (cov > 0) {
              cands.push({ first: a, second: b, axis: base.argMax, cov, norm: base.norm });
            } else if (base.norm * 1e-6 > bestFallbackScore) {
              bestFallbackScore = base.norm * 1e-6;
              bestFirst = a;
              bestSecond = b;
              bestAxis = base.argMax;
            }
          }
        }
        const hit = pickBestCovis(cands);
        if (hit) {
          bestFirst = hit.first;
          bestSecond = hit.second;
          bestAxis = hit.axis;
        }
      }
    }

    if (bestSecond < 0) {
      bestFirst = images[0];
      for (let j = 1; j < images.length; j++) {
        const candidate = images[j];
        const base = baselineMaxCoord(rotation, translation, candidate, bestFirst);
        if (base.maxAbs > 1e-9) {
          bestSecond = candidate;
          bestAxis = base.argMax;
          break;
        }
      }
    }

    constantPose[bestFirst] = 1;
    if (bestSecond >= 0) {
      fixedTranslation.push({ image: bestSecond, axis: bestAxis });
    }
  }

  return { constantPose, fixedTranslation };
}

/**
 * Select per-component 7-DoF `TWO_CAMS_FROM_WORLD` gauge constraints for the
 * shared-intrinsics cross-component bundle adjustment pass (delegates to
 * `selectGlobalGauge` to avoid over-constraining 12 DoF per component).
 */
export function selectSharedIntrinsicsGauge(
  numImages: number,
  component: Int32Array,
  observed: Uint8Array,
  rotation: Float64Array,
  translation: Float64Array,
  covisibilityCounts?: ReadonlyMap<number, number> | Int32Array,
): GaugeConstraint {
  return selectGlobalGauge(
    numImages,
    component,
    observed,
    rotation,
    translation,
    covisibilityCounts,
  );
}
