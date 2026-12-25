/**
 * Pure snapshot pruning helpers for SfM sessions.
 *
 * Extracted from `src/store/sceneLayers.ts` so SfM snapshot compaction logic
 * lives in the `sfm` layer and can be unit-tested independently.
 */

export interface PrunablePackedPoints {
  readonly pos: Float64Array;
  readonly col: Uint8Array | null;
  readonly colorMask: Uint8Array | null;
  readonly viewUuids: readonly string[];
  readonly vcount: Uint32Array;
  readonly vcam: Uint32Array;
  readonly vkp: Uint32Array;
  readonly vx: Float32Array | null;
  readonly vy: Float32Array | null;
}

export interface PrunableBaseSnapshot {
  cameras?: ReadonlyArray<{ uuid?: string }>;
  points?: unknown;
  [key: string]: unknown;
}

export function isPrunablePackedPoints(value: unknown): value is PrunablePackedPoints {
  if (!value || typeof value !== 'object') return false;
  const p = value as Partial<PrunablePackedPoints>;
  return (
    p.pos instanceof Float64Array &&
    Array.isArray(p.viewUuids) &&
    p.vcount instanceof Uint32Array &&
    p.vcam instanceof Uint32Array &&
    p.vkp instanceof Uint32Array
  );
}

/**
 * Compact packed SfM points after removing camera UUIDs.
 * Drops observations referencing removed cameras and drops any 3D point with
 * fewer than 2 surviving observations.
 */
export function prunePointsByRemovedUuids(
  points: PrunablePackedPoints,
  removedUuids: ReadonlySet<string>,
): PrunablePackedPoints {
  const newViewUuids: string[] = [];
  const camRemap = new Int32Array(points.viewUuids.length);
  for (let i = 0; i < points.viewUuids.length; i++) {
    const u = points.viewUuids[i];
    if (removedUuids.has(u)) {
      camRemap[i] = -1;
    } else {
      camRemap[i] = newViewUuids.length;
      newViewUuids.push(u);
    }
  }

  const numPts = points.vcount.length;
  const hasCol = points.col !== null && points.col.length >= numPts * 3;
  const hasColorMask = points.colorMask !== null && points.colorMask.length >= numPts;
  const hasVx = points.vx !== null;
  const hasVy = points.vy !== null;

  // Pass 1: count surviving points and view entries without boxed number[] accumulators.
  let keptPoints = 0;
  let keptViewsTotal = 0;
  let slot = 0;
  for (let i = 0; i < numPts; i++) {
    const count = points.vcount[i];
    const startSlot = slot;
    slot += count;

    let keptViews = 0;
    for (let v = 0; v < count; v++) {
      const oldCam = points.vcam[startSlot + v];
      if (oldCam < camRemap.length && camRemap[oldCam] >= 0) {
        keptViews++;
      }
    }
    if (keptViews < 2) continue;
    keptPoints++;
    keptViewsTotal += keptViews;
  }

  const outPos = new Float64Array(keptPoints * 3);
  const outCol = hasCol ? new Uint8Array(keptPoints * 3) : null;
  const outColorMask = hasColorMask ? new Uint8Array(keptPoints) : null;
  const outVcount = new Uint32Array(keptPoints);
  const outVcam = new Uint32Array(keptViewsTotal);
  const outVkp = new Uint32Array(keptViewsTotal);
  const outVx = hasVx ? new Float32Array(keptViewsTotal) : null;
  const outVy = hasVy ? new Float32Array(keptViewsTotal) : null;

  // Pass 2: populate exact-sized TypedArrays directly.
  let outPt = 0;
  let outView = 0;
  slot = 0;
  for (let i = 0; i < numPts; i++) {
    const count = points.vcount[i];
    const startSlot = slot;
    slot += count;

    let keptViews = 0;
    for (let v = 0; v < count; v++) {
      const oldCam = points.vcam[startSlot + v];
      if (oldCam < camRemap.length && camRemap[oldCam] >= 0) {
        keptViews++;
      }
    }
    if (keptViews < 2) continue;

    const srcBase = i * 3;
    const dstBase = outPt * 3;
    outPos[dstBase] = points.pos[srcBase];
    outPos[dstBase + 1] = points.pos[srcBase + 1];
    outPos[dstBase + 2] = points.pos[srcBase + 2];
    if (outCol) {
      outCol[dstBase] = points.col![srcBase];
      outCol[dstBase + 1] = points.col![srcBase + 1];
      outCol[dstBase + 2] = points.col![srcBase + 2];
    }
    if (outColorMask) {
      outColorMask[outPt] = points.colorMask![i];
    }
    outVcount[outPt] = keptViews;
    outPt++;

    for (let v = 0; v < count; v++) {
      const s = startSlot + v;
      const oldCam = points.vcam[s];
      const newCam = oldCam < camRemap.length ? camRemap[oldCam] : -1;
      if (newCam < 0) continue;
      outVcam[outView] = newCam;
      outVkp[outView] = points.vkp[s];
      if (outVx) outVx[outView] = points.vx![s];
      if (outVy) outVy[outView] = points.vy![s];
      outView++;
    }
  }

  return {
    pos: outPos,
    col: outCol,
    colorMask: outColorMask,
    viewUuids: newViewUuids,
    vcount: outVcount,
    vcam: outVcam,
    vkp: outVkp,
    vx: outVx,
    vy: outVy,
  };
}
