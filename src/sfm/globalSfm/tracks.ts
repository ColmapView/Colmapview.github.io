import type {
  GlobalSfmImageInput,
  PackedTracksCSR,
  VerifiedPairRelPose,
} from './types';

// ---------------------------------------------------------------------------
// Fast Union-Find Track Builder with Same-Image Conflict Rejection & CSR Pack
// ---------------------------------------------------------------------------

const DEFAULT_MAX_TRACKS = 80_000;

/**
 * Build multi-view feature tracks over all verified inlier pairs whose endpoints
 * are inside `registeredMask` (local indices `0..numImages-1`).
 *
 * - Merges `(imgIdx, kpIdx)` observations via path-compressed Union-Find.
 * - Rejects conflicting observations from the same image inside a track
 *   (keeps first occurrence, drops conflicting duplicates).
 * - Requires `track.length >= 2`.
 * - Caps total track count to `maxTracks` keeping longest tracks first.
 */
export function buildTracks(
  images: readonly GlobalSfmImageInput[],
  edges: readonly VerifiedPairRelPose[],
  focals: Float64Array,
  registeredMask: Uint8Array,
  maxTracks = DEFAULT_MAX_TRACKS,
  undistortFn?: (imgIdx: number, u: number, v: number) => readonly [number, number],
): PackedTracksCSR {
  const numImages = images.length;
  // Map (imgIdx, kpIdx) -> global keypoint id in [0, totalKps).
  const imgOffset = new Uint32Array(numImages + 1);
  for (let i = 0; i < numImages; i++) {
    imgOffset[i + 1] = imgOffset[i] + (images[i].xy.length >>> 1);
  }
  const totalKps = imgOffset[numImages];
  if (totalKps === 0 || edges.length === 0) {
    return emptyTracksCSR();
  }

  // Only allocate UF entries lazily for keypoints that actually appear in inlier pairs.
  const parent = new Int32Array(totalKps).fill(-1);
  const rank = new Uint8Array(totalKps);
  const touched: number[] = [];

  const ensureNode = (id: number) => {
    if (parent[id] === -1) {
      parent[id] = id;
      touched.push(id);
    }
  };

  const find = (x: number): number => {
    let r = x;
    while (parent[r] !== r) r = parent[r];
    let curr = x;
    while (parent[curr] !== r) {
      const nxt = parent[curr];
      parent[curr] = r;
      curr = nxt;
    }
    return r;
  };

  const unite = (a: number, b: number) => {
    const ra = find(a);
    const rb = find(b);
    if (ra === rb) return;
    if (rank[ra] < rank[rb]) {
      parent[ra] = rb;
    } else if (rank[ra] > rank[rb]) {
      parent[rb] = ra;
    } else {
      parent[rb] = ra;
      rank[ra] += 1;
    }
  };

  // Pre-build kp -> imgIdx lookup (fast direct array for moderate sizes).
  const kpImg = new Uint32Array(totalKps);
  for (let i = 0; i < numImages; i++) {
    kpImg.fill(i, imgOffset[i], imgOffset[i + 1]);
  }

  for (let e = 0; e < edges.length; e++) {
    const edge = edges[e];
    if (!registeredMask[edge.idxA] || !registeredMask[edge.idxB]) continue;
    const offA = imgOffset[edge.idxA];
    const offB = imgOffset[edge.idxB];
    const nA = images[edge.idxA].xy.length >>> 1;
    const nB = images[edge.idxB].xy.length >>> 1;
    const inl = edge.inliers;
    for (let k = 0; k < inl.length; k += 2) {
      const kpA = inl[k];
      const kpB = inl[k + 1];
      if (kpA >= nA || kpB >= nB) continue;
      const gA = offA + kpA;
      const gB = offB + kpB;
      ensureNode(gA);
      ensureNode(gB);
      unite(gA, gB);
    }
  }

  if (touched.length === 0) {
    return emptyTracksCSR();
  }

  // Group touched nodes by root, then strip only observations from conflicting
  // images (count > 1 within the same connected component) so clean views survive.
  const groups = new Map<number, number[]>();
  for (let i = 0; i < touched.length; i++) {
    const g = touched[i];
    const r = find(g);
    let list = groups.get(r);
    if (!list) {
      list = [g];
      groups.set(r, list);
    } else {
      list.push(g);
    }
  }

  const validTracks: number[][] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    if (list.length === 2) {
      if (kpImg[list[0]] !== kpImg[list[1]]) validTracks.push(list);
      continue;
    }
    const imgCounts = new Map<number, number>();
    let hasConflict = false;
    for (let k = 0; k < list.length; k++) {
      const img = kpImg[list[k]];
      const next = (imgCounts.get(img) ?? 0) + 1;
      imgCounts.set(img, next);
      if (next > 1) hasConflict = true;
    }
    if (!hasConflict) {
      validTracks.push(list);
      continue;
    }
    const clean: number[] = [];
    for (let k = 0; k < list.length; k++) {
      if (imgCounts.get(kpImg[list[k]]) === 1) {
        clean.push(list[k]);
      }
    }
    if (clean.length >= 2) {
      validTracks.push(clean);
    }
  }

  if (validTracks.length === 0) {
    return emptyTracksCSR();
  }

  // Cap track count prioritizing longer tracks (and deterministic image-spread proxy).
  if (validTracks.length > maxTracks) {
    validTracks.sort((a, b) => {
      if (b.length !== a.length) return b.length - a.length;
      const spreadA = kpImg[a[a.length - 1]] - kpImg[a[0]];
      const spreadB = kpImg[b[b.length - 1]] - kpImg[b[0]];
      return spreadB - spreadA;
    });
    validTracks.length = maxTracks;
  }

  let totalObs = 0;
  for (let i = 0; i < validTracks.length; i++) totalObs += validTracks[i].length;

  const numTracks = validTracks.length;
  const trackPtr = new Uint32Array(numTracks + 1);
  const obsImg = new Uint32Array(totalObs);
  const obsNormXY = new Float32Array(totalObs * 2);
  const obsPxXY = new Float32Array(totalObs * 2);
  const obsKp = new Uint32Array(totalObs);

  let cursor = 0;
  for (let t = 0; t < numTracks; t++) {
    trackPtr[t] = cursor;
    const list = validTracks[t];
    for (let k = 0; k < list.length; k++) {
      const g = list[k];
      const img = kpImg[g];
      const kp = g - imgOffset[img];
      const xy = images[img].xy;
      const u = xy[kp * 2];
      const v = xy[kp * 2 + 1];
      const invF = 1.0 / focals[img];
      obsImg[cursor] = img;
      obsKp[cursor] = kp;
      obsPxXY[cursor * 2] = u;
      obsPxXY[cursor * 2 + 1] = v;
      if (undistortFn) {
        const [xn, yn] = undistortFn(img, u, v);
        obsNormXY[cursor * 2] = xn;
        obsNormXY[cursor * 2 + 1] = yn;
      } else {
        obsNormXY[cursor * 2] = (u - images[img].cx) * invF;
        obsNormXY[cursor * 2 + 1] = (v - images[img].cy) * invF;
      }
      cursor += 1;
    }
  }
  trackPtr[numTracks] = cursor;

  return { numTracks, numObs: totalObs, trackPtr, obsImg, obsNormXY, obsPxXY, obsKp };
}

function emptyTracksCSR(): PackedTracksCSR {
  return {
    numTracks: 0,
    numObs: 0,
    trackPtr: new Uint32Array(1),
    obsImg: new Uint32Array(0),
    obsNormXY: new Float32Array(0),
    obsPxXY: new Float32Array(0),
    obsKp: new Uint32Array(0),
  };
}
