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
// Lightweight 2-view verification helper (homography degeneracy fallback)
// ---------------------------------------------------------------------------

/**
 * Filter verified matches with a planar-homography degeneracy check matching
 * Keystone's `verify_pair`: when a homography explains `>= planarInlierRatio * epipolarInliers`,
 * keep the homography inliers instead of rejecting the pair as degenerate.
 */
export function selectVerifiedInliersWithPlanarFallback(
  epipolarInliers: Uint32Array,
  epipolarCount: number,
  homographyInliers: Uint32Array | null,
  homographyCount: number,
  minNumInliers: number,
  planarInlierRatio: number,
): { readonly inliers: Uint32Array; readonly planarFallback: boolean } | null {
  let chosen = epipolarInliers;
  let chosenCount = epipolarCount;
  let planarFallback = false;

  if (
    homographyInliers &&
    homographyCount > 0 &&
    homographyCount >= planarInlierRatio * epipolarCount
  ) {
    chosen = homographyInliers;
    chosenCount = homographyCount;
    planarFallback = true;
  }

  if (chosenCount < minNumInliers || chosen.length < chosenCount * 2) {
    return null;
  }
  return { inliers: chosen, planarFallback };
}

/**
 * Deduplicate and validate interleaved `[ia0, ib0, ...]` matches against keypoint bounds
 * and finiteness of `xy`.
 */
export function sanitizePairMatches(
  rawInliers: Uint32Array,
  xyA: Float64Array,
  xyB: Float64Array,
  countA: number,
  countB: number,
): Uint32Array {
  const numPairs = rawInliers.length >>> 1;
  const seen = new Set<string>();
  const kept: number[] = [];
  for (let i = 0; i < numPairs; i++) {
    const a = rawInliers[i * 2];
    const b = rawInliers[i * 2 + 1];
    if (a >= countA || b >= countB) continue;
    const ax = xyA[a * 2];
    const ay = xyA[a * 2 + 1];
    const bx = xyB[b * 2];
    const by = xyB[b * 2 + 1];
    if (!Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(bx) || !Number.isFinite(by)) {
      continue;
    }
    const key = `${a}:${b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(a, b);
  }
  return new Uint32Array(kept);
}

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
  for (let p = 0; p < pointCount; p++) {
    if (!alive[p]) continue;
    const start = ptr[p];
    const end = ptr[p + 1];
    if (end - start < 2) continue;
    for (let a = start; a < end; a++) {
      const kpA = obs[a];
      const imgA = imageOf[kpA];
      for (let b = a + 1; b < end; b++) {
        const kpB = obs[b];
        const imgB = imageOf[kpB];
        if (imgA === imgB) continue;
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

  for (const images of byComp.values()) {
    if (images.length < 2) continue;

    let bestFirst = images[0];
    let bestSecond = -1;
    let bestAxis: 0 | 1 | 2 = 0;
    let bestScore = -1;

    if (hasCovis) {
      for (let i = 0; i < images.length; i++) {
        const a = images[i];
        for (let j = i + 1; j < images.length; j++) {
          const b = images[j];
          const base = baselineMaxCoord(rotation, translation, a, b);
          if (base.maxAbs <= 1e-9) continue;
          const key = a * numImages + b;
          const cov = isFlatCovis ? covisibilityCounts[key] : (covisibilityCounts.get(key) ?? 0);
          const score = cov > 0 ? cov * (1 + Math.min(base.norm, 10) * 1e-3) : base.norm * 1e-6;
          if (score > bestScore) {
            bestScore = score;
            bestFirst = a;
            bestSecond = b;
            bestAxis = base.argMax;
          }
        }
      }
    }

    if (bestSecond < 0) {
      bestFirst = images[0];
      for (let j = 1; j < images.length; j++) {
        const candidate = images[j];
        const base = baselineMaxCoord(rotation, translation, bestFirst, candidate);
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
 * Fix the first two observed images of each component (6-DoF each) for the
 * shared-intrinsics cross-component bundle adjustment pass.
 */
export function selectSharedIntrinsicsGauge(
  numImages: number,
  component: Int32Array,
  observed: Uint8Array,
): GaugeConstraint {
  const constantPose = new Uint8Array(numImages);
  const countByComp = new Map<number, number>();
  for (let i = 0; i < numImages; i++) {
    if (!observed[i]) continue;
    const c = component[i];
    if (c < 0) continue;
    const cnt = countByComp.get(c) ?? 0;
    if (cnt < 2) {
      constantPose[i] = 1;
      countByComp.set(c, cnt + 1);
    }
  }
  return { constantPose, fixedTranslation: [] };
}
