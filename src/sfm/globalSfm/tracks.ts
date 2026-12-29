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
  undistortFn?: (imgIdx: number, u: number, v: number) => readonly [number, number] | null,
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
  const imgSeenEpoch = new Int32Array(numImages);
  const imgConflictEpoch = new Int32Array(numImages);
  let epoch = 0;
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    if (list.length === 2) {
      if (kpImg[list[0]] !== kpImg[list[1]]) validTracks.push(list);
      continue;
    }
    epoch += 1;
    let hasConflict = false;
    for (let k = 0; k < list.length; k++) {
      const img = kpImg[list[k]];
      if (imgSeenEpoch[img] === epoch) {
        imgConflictEpoch[img] = epoch;
        hasConflict = true;
      } else {
        imgSeenEpoch[img] = epoch;
      }
    }
    if (!hasConflict) {
      validTracks.push(list);
      continue;
    }
    const clean: number[] = [];
    for (let k = 0; k < list.length; k++) {
      if (imgConflictEpoch[kpImg[list[k]]] !== epoch) {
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

  // Cap track count prioritizing longer tracks (and true image-index spread: max - min).
  let selectedTracks = validTracks;
  if (validTracks.length > maxTracks) {
    const spreads = new Int32Array(validTracks.length);
    const order = new Int32Array(validTracks.length);
    for (let i = 0; i < validTracks.length; i++) {
      order[i] = i;
      const list = validTracks[i];
      let minImg = kpImg[list[0]];
      let maxImg = minImg;
      for (let k = 1; k < list.length; k++) {
        const img = kpImg[list[k]];
        if (img < minImg) minImg = img;
        if (img > maxImg) maxImg = img;
      }
      spreads[i] = maxImg - minImg;
    }
    order.sort((ia, ib) => {
      const lenDiff = validTracks[ib].length - validTracks[ia].length;
      if (lenDiff !== 0) return lenDiff;
      return spreads[ib] - spreads[ia];
    });
    selectedTracks = new Array<number[]>(maxTracks);
    for (let i = 0; i < maxTracks; i++) {
      selectedTracks[i] = validTracks[order[i]];
    }
  }

  let totalObs = 0;
  for (let i = 0; i < selectedTracks.length; i++) totalObs += selectedTracks[i].length;

  const numTracksMax = selectedTracks.length;
  const trackPtr = new Uint32Array(numTracksMax + 1);
  const obsImg = new Uint32Array(totalObs);
  const obsNormXY = new Float32Array(totalObs * 2);
  const obsPxXY = new Float32Array(totalObs * 2);
  const obsKp = new Uint32Array(totalObs);

  let outTracks = 0;
  let cursor = 0;
  for (let t = 0; t < numTracksMax; t++) {
    const list = selectedTracks[t];
    const trackStart = cursor;
    for (let k = 0; k < list.length; k++) {
      const g = list[k];
      const img = kpImg[g];
      const kp = g - imgOffset[img];
      const xy = images[img].xy;
      const u = xy[kp * 2];
      const v = xy[kp * 2 + 1];
      let xn: number;
      let yn: number;
      if (undistortFn) {
        const und = undistortFn(img, u, v);
        if (!und) continue;
        xn = und[0];
        yn = und[1];
      } else {
        const invF = 1.0 / focals[img];
        xn = (u - images[img].cx) * invF;
        yn = (v - images[img].cy) * invF;
      }
      obsImg[cursor] = img;
      obsKp[cursor] = kp;
      obsPxXY[cursor * 2] = u;
      obsPxXY[cursor * 2 + 1] = v;
      obsNormXY[cursor * 2] = xn;
      obsNormXY[cursor * 2 + 1] = yn;
      cursor += 1;
    }
    if (cursor - trackStart >= 2) {
      trackPtr[outTracks] = trackStart;
      outTracks += 1;
    } else {
      cursor = trackStart;
    }
  }
  if (outTracks === 0) {
    return emptyTracksCSR();
  }
  trackPtr[outTracks] = cursor;

  return {
    numTracks: outTracks,
    numObs: cursor,
    trackPtr: outTracks === numTracksMax ? trackPtr : trackPtr.subarray(0, outTracks + 1),
    obsImg: cursor === totalObs ? obsImg : obsImg.subarray(0, cursor),
    obsNormXY: cursor === totalObs ? obsNormXY : obsNormXY.subarray(0, cursor * 2),
    obsPxXY: cursor === totalObs ? obsPxXY : obsPxXY.subarray(0, cursor * 2),
    obsKp: cursor === totalObs ? obsKp : obsKp.subarray(0, cursor),
  };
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
