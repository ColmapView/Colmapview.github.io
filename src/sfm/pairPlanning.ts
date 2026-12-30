import { sequentialPairs } from 'websfm-core/features/sequentialPairs';
import {
  positionsForProximity,
  preselectPairs,
} from 'websfm-core/features/preselect';
import { retrievalPairs } from 'websfm-core/features/retrieval';
import { pairCacheKey } from './cache';
import type { PreparedSfmPhoto } from './inputs';
import { topKSimilarSymmetric } from './retrievalMath';
import {
  SIFT_DESC_LEN,
  planPairStrategy,
  sampleImageRowsU8,
} from './siftParse';
import type { SfmPairMatchRecord, SfmProgress } from './types';
import type { MatchSession } from './matchSession';
import type { LoadedDescriptors, MatchPairDescriptor, SfmWorkerPool } from './workerPool';

const GPU_VLAD_BATCH_SIZE = 64;
const GPU_VLAD_MIN_IMAGES = 16;

export { topKSimilarSymmetric };

let nextCodebookId = 1;
const MAX_BRIDGE_DOT_PAIRS = 65_536;

export const DEFAULT_RETRIEVAL_WORDS = 64;
export const DEFAULT_RETRIEVAL_TOP_K = 20;
export const DEFAULT_RETRIEVAL_SPREAD_OUT = 1;
export const DEFAULT_RETRIEVAL_DIVERSE_POOL = 200;
export const DEFAULT_SEQUENTIAL_REVISIT_K = 6;
export const DEFAULT_RETRIEVAL_TRAIN_SAMPLES = 20_000;
export const MAX_RETRIEVAL_TRAIN_IMAGES = 128;
export const DEFAULT_RETRIEVAL_SEED = 1;
export const BRIDGE_PAIRS_PER_COMPONENT = 32;
export const MAX_BRIDGE_REPAIR_PAIRS = 128;
export const LOW_DEGREE_THRESHOLD = 3;
export const LOW_DEGREE_VLAD_NEIGHBORS = 12;
export const LOW_DEGREE_SEQ_NEIGHBORS = 10;

function vectorDot(vectors: Float32Array, len: number, a: number, b: number): number {
  const oa = a * len;
  const ob = b * len;
  const lim = len & ~3;
  let d0 = 0;
  let d1 = 0;
  let d2 = 0;
  let d3 = 0;
  let d = 0;
  for (; d < lim; d += 4) {
    d0 += vectors[oa + d] * vectors[ob + d];
    d1 += vectors[oa + d + 1] * vectors[ob + d + 1];
    d2 += vectors[oa + d + 2] * vectors[ob + d + 2];
    d3 += vectors[oa + d + 3] * vectors[ob + d + 3];
  }
  let s = (d0 + d1) + (d2 + d3);
  for (; d < len; d++) s += vectors[oa + d] * vectors[ob + d];
  return s;
}

/**
 * Apply websfm-core's `diverseSimilar` greedy cross-ring selection over an already
 * ranked similarity pool (top-`k` kept verbatim, plus up to `extra` spread-out picks
 * from `rankedIndex[i, k..poolK-1]`).
 */
export function selectDiverseRetrievalIndex(
  vectors: Float32Array,
  vecLen: number,
  rankedIndex: Int32Array,
  rankedScore: Float32Array | null,
  n: number,
  k: number,
  extra: number,
  poolK: number,
  similarityMatrix?: Float32Array | null,
): { index: Int32Array; width: number } {
  const width = k + extra;
  const index = new Int32Array(n * width).fill(-1);
  if (n <= 0 || width <= 0 || extra <= 0 || poolK <= k) {
    for (let i = 0; i < n; i++) {
      const dstBase = i * width;
      const srcBase = i * poolK;
      const copyCount = Math.min(k, poolK);
      for (let q = 0; q < copyCount; q++) index[dstBase + q] = rankedIndex[srcBase + q];
    }
    return { index, width };
  }

  const hasSimMatrix =
    similarityMatrix != null && similarityMatrix.length >= n * n;
  const dot = (a: number, b: number): number =>
    hasSimMatrix ? similarityMatrix[a * n + b] : vectorDot(vectors, vecLen, a, b);

  const taken = new Int32Array(extra);
  const hasScores = rankedScore !== null && rankedScore.length >= n * poolK;
  for (let i = 0; i < n; i++) {
    const dstBase = i * width;
    const srcBase = i * poolK;
    for (let q = 0; q < k; q++) index[dstBase + q] = rankedIndex[srcBase + q];
    let have = 0;
    for (let q = k; q < poolK && have < extra; q++) {
      const c = rankedIndex[srcBase + q];
      if (c < 0) break;
      const sRaw = hasScores ? rankedScore[srcBase + q] : Number.NaN;
      const toQuery = Number.isFinite(sRaw) ? sRaw : dot(i, c);
      let covered = false;
      for (let t = 0; t < have && !covered; t++) {
        covered = dot(c, taken[t]) > toQuery;
      }
      if (covered) continue;
      taken[have] = c;
      index[dstBase + k + have++] = c;
    }
  }
  return { index, width };
}

const FILENAME_NUMBER_RE = /^(.*?)(\d+)([^0-9]*)$/;

export function baseFileName(registeredName: string): string {
  const slash = Math.max(registeredName.lastIndexOf('/'), registeredName.lastIndexOf('\\'));
  return slash >= 0 ? registeredName.slice(slash + 1) : registeredName;
}

export function sortPhotosByName(photos: readonly Pick<PreparedSfmPhoto, 'registeredName'>[]): number[] {
  return Array.from({ length: photos.length }, (_, i) => i).sort((a, b) =>
    baseFileName(photos[a].registeredName).localeCompare(
      baseFileName(photos[b].registeredName),
      undefined,
      { numeric: true, sensitivity: 'base' },
    ),
  );
}

/**
 * Detect whether >= 80% of filenames share a common prefix/suffix pattern with a
 * monotonic trailing/embedded numeric sequence (e.g. `_DSC8679.JPG.._DSC8873.JPG`).
 */
export function hasSequentialCaptureOrder(
  photos: readonly Pick<PreparedSfmPhoto, 'registeredName'>[],
): boolean {
  const n = photos.length;
  if (n < 3) return false;

  const sortedNames = photos
    .map((p) => baseFileName(p.registeredName))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

  const groups = new Map<string, number[]>();
  for (const name of sortedNames) {
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const match = FILENAME_NUMBER_RE.exec(stem);
    if (!match) continue;
    const key = `${match[1].toLowerCase()}\0${match[3].toLowerCase()}`;
    let list = groups.get(key);
    if (!list) {
      list = [];
      groups.set(key, list);
    }
    const num = Number(match[2]);
    if (Number.isSafeInteger(num)) list.push(num);
  }

  let bestSeqLen = 0;
  for (const nums of groups.values()) {
    if (nums.length < 3) continue;
    let strictlyIncreasing = 0;
    const diffs: number[] = [];
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] > nums[i - 1]) {
        strictlyIncreasing++;
        diffs.push(nums[i] - nums[i - 1]);
      }
    }
    if (strictlyIncreasing < 2) continue;
    diffs.sort((a, b) => a - b);
    const medianStep = diffs[diffs.length >>> 1];
    if (medianStep <= 50 && strictlyIncreasing + 1 > bestSeqLen) {
      bestSeqLen = strictlyIncreasing + 1;
    }
  }

  return bestSeqLen / n >= 0.8;
}

export function extractGpsCoords(photo: PreparedSfmPhoto): { lat: number; lon: number } | null {
  const lat = photo.metadata.gpsLat ?? photo.metadata.latitude;
  const lon = photo.metadata.gpsLon ?? photo.metadata.longitude;
  if (typeof lat === 'number' && Number.isFinite(lat) && typeof lon === 'number' && Number.isFinite(lon)) {
    return { lat, lon };
  }
  return null;
}

export const SEQUENTIAL_MULTI_SCALE_HOPS = [15, 22, 32, 48] as const;

/**
 * Append multi-scale exponential temporal hops (15, 22, 32, 48) for sequential
 * video pairing, skipping hops too large relative to the sequence length.
 */
export function appendSequentialMultiScaleHops(
  uuids: readonly string[],
  pushPair: (a: string, b: string) => void,
): void {
  const n = uuids.length;
  const maxHop = Math.max(16, Math.floor(n * 0.6));
  for (const hop of SEQUENTIAL_MULTI_SCALE_HOPS) {
    if (hop >= maxHop) continue;
    for (let i = 0; i + hop < n; i++) {
      pushPair(uuids[i], uuids[i + hop]);
    }
  }
}

/**
 * Filter a ranked retrieval pool (`n * poolK`) to keep up to `k` visually similar
 * neighbors strictly outside the sequential temporal window (including circular
 * wraparound when `n >= 24`).
 */
export function filterRetrievalIndexExcludingWindow(
  topIndex: Int32Array,
  n: number,
  poolK: number,
  k: number,
  excludeWindow: number,
): Int32Array {
  const out = new Int32Array(n * k).fill(-1);
  if (n <= 0 || k <= 0 || poolK <= 0) return out;
  const checkWrap = n >= 24;
  for (let i = 0; i < n; i++) {
    const srcBase = i * poolK;
    const dstBase = i * k;
    let kept = 0;
    for (let q = 0; q < poolK && kept < k; q++) {
      const c = topIndex[srcBase + q];
      if (c < 0 || c === i) continue;
      const dist = Math.abs(i - c);
      if (dist <= excludeWindow) continue;
      if (checkWrap && n - dist <= excludeWindow) continue;
      out[dstBase + kept++] = c;
    }
  }
  return out;
}

export function buildEarlyAdjacency(
  prePhotoRefs: readonly Pick<PreparedSfmPhoto, 'uuid' | 'registeredName'>[],
  preStrategy: ReturnType<typeof planPairStrategy>,
  preSequentialOrder: boolean,
  baseRegisteredSet: ReadonlySet<string> | null,
): Map<string, string[]> {
  const preUuids = prePhotoRefs.map((p) => p.uuid);
  const earlyAdj = new Map<string, string[]>();
  if (preUuids.length < 2) return earlyAdj;

  const addEdge = (a: string, b: string) => {
    if (a === b) return;
    if (baseRegisteredSet && baseRegisteredSet.has(a) && baseRegisteredSet.has(b)) return;
    let la = earlyAdj.get(a);
    if (!la) {
      la = [];
      earlyAdj.set(a, la);
    }
    if (!la.includes(b)) la.push(b);
    let lb = earlyAdj.get(b);
    if (!lb) {
      lb = [];
      earlyAdj.set(b, lb);
    }
    if (!lb.includes(a)) lb.push(a);
  };

  if (preStrategy === 'exhaustive') {
    for (let i = 0; i < preUuids.length; i++) {
      for (let j = i + 1; j < preUuids.length; j++) {
        addEdge(preUuids[i], preUuids[j]);
      }
    }
  } else if (preStrategy === 'sequential') {
    const seq = sequentialPairs(preUuids, { overlap: 10, loopClosure: preUuids.length >= 24 });
    for (const [a, b] of seq) addEdge(a, b);
    appendSequentialMultiScaleHops(preUuids, addEdge);
  } else if (preStrategy === 'retrieval' && preSequentialOrder) {
    const sortedPreUuids = sortPhotosByName(prePhotoRefs).map((i) => prePhotoRefs[i].uuid);
    const seq = sequentialPairs(sortedPreUuids, {
      overlap: 6,
      loopClosure: preUuids.length >= 16,
    });
    for (const [a, b] of seq) addEdge(a, b);
  }

  return earlyAdj;
}

export function selectStratifiedTrainIndices(
  uuids: readonly string[],
  maxTrainImages: number = MAX_RETRIEVAL_TRAIN_IMAGES,
  targetTotalSamples: number = DEFAULT_RETRIEVAL_TRAIN_SAMPLES,
): { trainIndexByUuid: Map<string, number>; perImageSamples: number } {
  const trainCount = Math.min(uuids.length, maxTrainImages);
  const perImageSamples = Math.max(
    64,
    Math.ceil(targetTotalSamples / Math.max(1, trainCount)),
  );
  const trainIndexByUuid = new Map<string, number>();
  if (uuids.length > 1) {
    if (trainCount === uuids.length) {
      for (let i = 0; i < uuids.length; i++) trainIndexByUuid.set(uuids[i], i);
    } else {
      for (let s = 0; s < trainCount; s++) {
        const idx = Math.floor((s * uuids.length) / trainCount);
        trainIndexByUuid.set(uuids[idx], idx);
      }
    }
  }
  return { trainIndexByUuid, perImageSamples };
}

export interface ConnectedComponentsResult {
  readonly components: string[][];
  readonly degreeByUuid: Map<string, number>;
  readonly indexByUuid: Map<string, number>;
}

export function computeConnectedComponents(
  uuids: readonly string[],
  verifiedMatches: readonly SfmPairMatchRecord[],
): ConnectedComponentsResult {
  const indexByUuid = new Map<string, number>();
  const adj = new Map<string, string[]>();
  const degreeByUuid = new Map<string, number>();
  for (let i = 0; i < uuids.length; i++) {
    const u = uuids[i];
    indexByUuid.set(u, i);
    adj.set(u, []);
    degreeByUuid.set(u, 0);
  }

  for (const m of verifiedMatches) {
    if (m.inlierCount <= 0 || m.weak) continue;
    const listA = adj.get(m.idA);
    const listB = adj.get(m.idB);
    if (!listA || !listB) continue;
    listA.push(m.idB);
    listB.push(m.idA);
    degreeByUuid.set(m.idA, (degreeByUuid.get(m.idA) ?? 0) + 1);
    degreeByUuid.set(m.idB, (degreeByUuid.get(m.idB) ?? 0) + 1);
  }

  const visited = new Set<string>();
  const components: string[][] = [];
  for (const u of uuids) {
    if (visited.has(u)) continue;
    const comp: string[] = [];
    const queue = [u];
    let head = 0;
    visited.add(u);
    while (head < queue.length) {
      const cur = queue[head++];
      comp.push(cur);
      for (const next of adj.get(cur) ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    components.push(comp);
  }
  components.sort((a, b) => b.length - a.length);
  return { components, degreeByUuid, indexByUuid };
}

export function planBridgeRepairPairs(
  photos: readonly Pick<PreparedSfmPhoto, 'uuid' | 'registeredName'>[],
  verifiedMatches: readonly SfmPairMatchRecord[],
  verifiedPairKeys: ReadonlySet<string>,
  vladVectors: Float32Array | null,
  vladVecLen: number,
  useSequentialOrder: boolean,
  simTopIndex?: Int32Array | null,
  simTopK = 0,
  similarityMatrix?: Float32Array | null,
): MatchPairDescriptor[] {
  const n = photos.length;
  if (n < 2) return [];

  const { components, degreeByUuid, indexByUuid } = computeConnectedComponents(
    photos.map((p) => p.uuid),
    verifiedMatches,
  );

  const lowDegreeUuids = photos
    .map((p) => p.uuid)
    .filter((u) => (degreeByUuid.get(u) ?? 0) < LOW_DEGREE_THRESHOLD);

  if (components.length <= 1 && lowDegreeUuids.length === 0) {
    return [];
  }

  const hasSimMatrix =
    similarityMatrix != null && similarityMatrix.length >= n * n;
  const hasVlad =
    hasSimMatrix ||
    (vladVectors !== null && vladVecLen > 0 && vladVectors.length >= n * vladVecLen);
  const hasSimTop =
    simTopIndex != null && simTopK > 0 && simTopIndex.length >= n * simTopK;
  const vladDot = (idxA: number, idxB: number): number => {
    if (hasSimMatrix && similarityMatrix) return similarityMatrix[idxA * n + idxB];
    if (!vladVectors || vladVecLen <= 0) return 0;
    return vectorDot(vladVectors, vladVecLen, idxA, idxB);
  };

  const addedKeys = new Set<string>();
  const out: MatchPairDescriptor[] = [];
  const pushBridge = (a: string, b: string) => {
    if (a === b || out.length >= MAX_BRIDGE_REPAIR_PAIRS) return;
    const key = pairCacheKey(a, b);
    if (verifiedPairKeys.has(key) || addedKeys.has(key)) return;
    addedKeys.add(key);
    out.push(a <= b ? { idA: a, idB: b } : { idA: b, idB: a });
  };

  const seqOrder = useSequentialOrder ? sortPhotosByName(photos) : [];
  const seqPosByUuid = new Map<string, number>();
  for (let pos = 0; pos < seqOrder.length; pos++) {
    seqPosByUuid.set(photos[seqOrder[pos]].uuid, pos);
  }

  // Reusable bounded top-K insertion helper (avoids allocating/sorting all |A|*|B| pairs).
  const insertTopK = <T extends { score: number }>(top: T[], maxK: number, item: T): void => {
    const len = top.length;
    if (len >= maxK && item.score <= top[len - 1].score) return;
    let pos = len < maxK ? len : maxK - 1;
    while (pos > 0 && item.score > top[pos - 1].score) {
      if (pos < maxK) top[pos] = top[pos - 1];
      pos--;
    }
    top[pos] = item;
  };

  // Map image index -> component id for O(1) cross-component checks when using simTopIndex.
  const compOfIdx = new Int32Array(n).fill(-1);
  for (let ci = 0; ci < components.length; ci++) {
    for (const u of components[ci]) compOfIdx[indexByUuid.get(u)!] = ci;
  }

  // 1. Bridge distinct multi-camera components (largest component vs each smaller first).
  // Isolated cameras (< 2) are handled by section 2 below.
  for (let ci = 0; ci < components.length && out.length < MAX_BRIDGE_REPAIR_PAIRS; ci++) {
    const compA = components[ci];
    if (compA.length < 2) continue;
    for (let cj = ci + 1; cj < components.length && out.length < MAX_BRIDGE_REPAIR_PAIRS; cj++) {
      const compB = components[cj];
      if (compB.length < 2) continue;
      let addedForPair = 0;
      const remaining = BRIDGE_PAIRS_PER_COMPONENT - addedForPair;

      // 1a. When VLAD vectors or full similarity matrix are available, select the
      // globally top cross-component pairs across ALL (a in compA, b in compB) so
      // compA[0] alone cannot monopolize the budget when simTopK >= n - 1.
      if (hasVlad) {
        const top: Array<{ a: string; b: string; score: number }> = [];
        const totalPairs = compA.length * compB.length;
        const maxSideA =
          totalPairs > MAX_BRIDGE_DOT_PAIRS
            ? Math.max(1, Math.min(compA.length, Math.floor(Math.sqrt(MAX_BRIDGE_DOT_PAIRS * (compA.length / compB.length)))))
            : compA.length;
        const maxSideB =
          totalPairs > MAX_BRIDGE_DOT_PAIRS
            ? Math.max(1, Math.min(compB.length, Math.floor(MAX_BRIDGE_DOT_PAIRS / maxSideA)))
            : compB.length;
        const stepA = compA.length / maxSideA;
        const stepB = compB.length / maxSideB;
        for (let si = 0; si < maxSideA; si++) {
          const a = compA[maxSideA === compA.length ? si : Math.min(compA.length - 1, Math.floor(si * stepA))];
          const ia = indexByUuid.get(a)!;
          for (let sj = 0; sj < maxSideB; sj++) {
            const b = compB[maxSideB === compB.length ? sj : Math.min(compB.length - 1, Math.floor(sj * stepB))];
            const key = pairCacheKey(a, b);
            if (verifiedPairKeys.has(key) || addedKeys.has(key)) continue;
            insertTopK(top, remaining, { a, b, score: vladDot(ia, indexByUuid.get(b)!) });
          }
        }
        for (let k = 0; k < top.length && out.length < MAX_BRIDGE_REPAIR_PAIRS; k++) {
          const before = out.length;
          pushBridge(top[k].a, top[k].b);
          if (out.length > before) addedForPair++;
        }
      } else if (hasSimTop) {
        // Without VLAD vectors/matrix, rank cross-component candidates across ALL
        // members of both components by best retrieval rank k (score = -k).
        const top: Array<{ a: string; b: string; score: number }> = [];
        const bestRankByKey = new Map<string, { a: string; b: string; rank: number }>();
        const scanComp = (srcComp: string[], targetCompId: number) => {
          for (const a of srcComp) {
            const ia = indexByUuid.get(a)!;
            const base = ia * simTopK;
            for (let k = 0; k < simTopK; k++) {
              const ib = simTopIndex[base + k];
              if (ib < 0 || ib >= n || compOfIdx[ib] !== targetCompId) continue;
              const b = photos[ib].uuid;
              const key = pairCacheKey(a, b);
              if (verifiedPairKeys.has(key) || addedKeys.has(key)) continue;
              const prev = bestRankByKey.get(key);
              if (!prev || k < prev.rank) {
                bestRankByKey.set(key, { a, b, rank: k });
              }
              break;
            }
          }
        };
        scanComp(compA, cj);
        scanComp(compB, ci);
        for (const item of bestRankByKey.values()) {
          insertTopK(top, remaining, { a: item.a, b: item.b, score: -item.rank });
        }
        for (let k = 0; k < top.length && out.length < MAX_BRIDGE_REPAIR_PAIRS; k++) {
          const before = out.length;
          pushBridge(top[k].a, top[k].b);
          if (out.length > before) addedForPair++;
        }
      } else {
        for (const a of compA) {
          for (const b of compB) {
            if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT || out.length >= MAX_BRIDGE_REPAIR_PAIRS) break;
            const before = out.length;
            pushBridge(a, b);
            if (out.length > before) addedForPair++;
          }
          if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT || out.length >= MAX_BRIDGE_REPAIR_PAIRS) break;
        }
      }

      // 1b. If sequential order is available and budget remains, add closest
      // cross-component sequential boundary pairs (|seqPos(a) - seqPos(b)| <= 4).
      if (useSequentialOrder && addedForPair < BRIDGE_PAIRS_PER_COMPONENT && out.length < MAX_BRIDGE_REPAIR_PAIRS) {
        const seqLeft = BRIDGE_PAIRS_PER_COMPONENT - addedForPair;
        const seqTop: Array<{ a: string; b: string; score: number }> = [];
        for (const a of compA) {
          const pa = seqPosByUuid.get(a);
          if (pa === undefined) continue;
          for (const b of compB) {
            const pb = seqPosByUuid.get(b);
            if (pb === undefined) continue;
            const dist = Math.abs(pa - pb);
            if (dist > 4) continue;
            const key = pairCacheKey(a, b);
            if (verifiedPairKeys.has(key) || addedKeys.has(key)) continue;
            insertTopK(seqTop, seqLeft, { a, b, score: -dist });
          }
        }
        for (let k = 0; k < seqTop.length && out.length < MAX_BRIDGE_REPAIR_PAIRS; k++) {
          const before = out.length;
          pushBridge(seqTop[k].a, seqTop[k].b);
          if (out.length > before) addedForPair++;
        }
      }
    }
  }

  // 2. Rescue low-degree cameras with additional VLAD and sequential ±1..±10 neighbors.
  for (const u of lowDegreeUuids) {
    if (out.length >= MAX_BRIDGE_REPAIR_PAIRS) break;
    const iu = indexByUuid.get(u)!;
    let addedLowDeg = 0;
    if (hasSimTop) {
      const base = iu * simTopK;
      for (let k = 0; k < simTopK && addedLowDeg < LOW_DEGREE_VLAD_NEIGHBORS && out.length < MAX_BRIDGE_REPAIR_PAIRS; k++) {
        const ib = simTopIndex[base + k];
        if (ib < 0 || ib >= n || ib === iu) continue;
        const before = out.length;
        pushBridge(u, photos[ib].uuid);
        if (out.length > before) addedLowDeg++;
      }
    }
    if (hasVlad && addedLowDeg < LOW_DEGREE_VLAD_NEIGHBORS && out.length < MAX_BRIDGE_REPAIR_PAIRS) {
      const remaining = LOW_DEGREE_VLAD_NEIGHBORS - addedLowDeg;
      const top: Array<{ other: string; score: number }> = [];
      for (let j = 0; j < n; j++) {
        if (j === iu) continue;
        const other = photos[j].uuid;
        const key = pairCacheKey(u, other);
        if (verifiedPairKeys.has(key) || addedKeys.has(key)) continue;
        insertTopK(top, remaining, { other, score: vladDot(iu, j) });
      }
      for (let k = 0; k < top.length && out.length < MAX_BRIDGE_REPAIR_PAIRS; k++) {
        pushBridge(u, top[k].other);
      }
    }
    if (useSequentialOrder && out.length < MAX_BRIDGE_REPAIR_PAIRS) {
      const pos = seqPosByUuid.get(u);
      if (pos !== undefined) {
        for (let offset = 1; offset <= LOW_DEGREE_SEQ_NEIGHBORS && out.length < MAX_BRIDGE_REPAIR_PAIRS; offset++) {
          if (pos - offset >= 0) pushBridge(u, photos[seqOrder[pos - offset]].uuid);
          if (pos + offset < seqOrder.length) pushBridge(u, photos[seqOrder[pos + offset]].uuid);
        }
      }
    }
  }

  return out;
}

export interface SelectPairsResult {
  readonly pairs: MatchPairDescriptor[];
  readonly vladVectors: Float32Array | null;
  readonly vladVecLen: number;
  readonly simTopIndex?: Int32Array | null;
  readonly simTopK?: number;
  readonly similarityMatrix?: Float32Array | null;
}

export async function selectPairs(
  photos: readonly PreparedSfmPhoto[],
  strategy: ReturnType<typeof planPairStrategy>,
  loadDescriptors: (uuid: string) => Promise<LoadedDescriptors | null>,
  pool: SfmWorkerPool,
  onProgress?: (progress: SfmProgress) => void,
  sequentialOrderHint = false,
  precomputedSamples?: ReadonlyMap<string, Float32Array>,
  matchSession?: MatchSession | null,
): Promise<SelectPairsResult> {
  const n = photos.length;
  if (n < 2) return { pairs: [], vladVectors: null, vladVecLen: 0 };

  const uuidByIndex = photos.map((p) => p.uuid);
  const pairSet = new Set<string>();
  const degreeByUuid = new Map<string, number>();
  for (const uuid of uuidByIndex) degreeByUuid.set(uuid, 0);
  const result: MatchPairDescriptor[] = [];
  let retainedVladVectors: Float32Array | null = null;
  let retainedVladVecLen = 0;
  let retainedSimTopIndex: Int32Array | null = null;
  let retainedSimTopK = 0;
  let retainedSimMatrix: Float32Array | null = null;

  const pushPair = (a: string, b: string) => {
    if (a === b) return;
    const key = pairCacheKey(a, b);
    if (pairSet.has(key)) return;
    pairSet.add(key);
    result.push(a <= b ? { idA: a, idB: b } : { idA: b, idB: a });
    degreeByUuid.set(a, (degreeByUuid.get(a) ?? 0) + 1);
    degreeByUuid.set(b, (degreeByUuid.get(b) ?? 0) + 1);
  };

  const addRetrievalPairs = async (
    touchingUuids?: ReadonlySet<string>,
    topKOverride?: number,
    retainVlad = false,
    excludeSequentialWindow?: number,
  ): Promise<void> => {
    const trainCount = Math.min(n, MAX_RETRIEVAL_TRAIN_IMAGES);
    const trainIndices: number[] =
      trainCount === n
        ? Array.from({ length: n }, (_, i) => i)
        : Array.from({ length: trainCount }, (_, s) => Math.floor((s * n) / trainCount));
    const perImageSamples = Math.max(
      64,
      Math.ceil(DEFAULT_RETRIEVAL_TRAIN_SAMPLES / Math.max(1, trainIndices.length)),
    );
    const sampleChunks: Float32Array[] = new Array(trainIndices.length);
    let sampledDone = 0;
    let sampleCursor = 0;
    const sampleConcurrency = Math.max(1, Math.min(pool.concurrency, trainIndices.length));
    await Promise.all(
      Array.from({ length: sampleConcurrency }, async () => {
        for (;;) {
          const sIdx = sampleCursor++;
          if (sIdx >= trainIndices.length) return;
          const imgIdx = trainIndices[sIdx];
          const trainUuid = uuidByIndex[imgIdx];
          const preSample = precomputedSamples?.get(trainUuid);
          if (preSample && preSample.length > 0) {
            sampleChunks[sIdx] = preSample;
          } else {
            const loaded = await loadDescriptors(trainUuid);
            const descU8 = loaded?.desc instanceof Uint8Array ? loaded.desc : null;
            if (descU8 && descU8.length >= SIFT_DESC_LEN) {
              sampleChunks[sIdx] = sampleImageRowsU8(
                descU8,
                SIFT_DESC_LEN,
                perImageSamples,
                DEFAULT_RETRIEVAL_SEED,
                imgIdx,
              );
            }
          }
          sampledDone++;
          onProgress?.({
            stage: 'selecting-pairs',
            label: `Sampling descriptors (${sampledDone}/${trainIndices.length})`,
            completed: sampledDone,
            total: trainIndices.length + n,
          });
        }
      }),
    );

    let totalSampleFloats = 0;
    for (const chunk of sampleChunks) {
      if (chunk && chunk.length > 0) totalSampleFloats += chunk.length;
    }

    if (totalSampleFloats < SIFT_DESC_LEN * 2) {
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          const a = uuidByIndex[i];
          const b = uuidByIndex[j];
          if (touchingUuids && !touchingUuids.has(a) && !touchingUuids.has(b)) continue;
          pushPair(a, b);
        }
      }
      return;
    }

    const samples = new Float32Array(totalSampleFloats);
    let offset = 0;
    for (const chunk of sampleChunks) {
      if (chunk && chunk.length > 0) {
        samples.set(chunk, offset);
        offset += chunk.length;
      }
    }

    onProgress?.({
      stage: 'selecting-pairs',
      label: `Training visual codebook (${Math.floor(totalSampleFloats / SIFT_DESC_LEN)} samples)`,
      completed: trainIndices.length,
      total: trainIndices.length + n,
    });

    const sampleCount = Math.floor(totalSampleFloats / SIFT_DESC_LEN);
    let trained: { codebook: Float32Array; words: number; iterations: number } | null = null;
    if (matchSession?.isGpuActive && matchSession.trainCodebookGpu && sampleCount >= 1024) {
      try {
        trained = await matchSession.trainCodebookGpu(
          samples,
          SIFT_DESC_LEN,
          DEFAULT_RETRIEVAL_WORDS,
          undefined,
          DEFAULT_RETRIEVAL_SEED,
        );
      } catch {
        trained = null;
      }
    }
    if (!trained) {
      trained =
        pool.runParallelKmeans && pool.concurrency > 1 && sampleCount >= 1024
          ? await pool.runParallelKmeans(
              samples,
              SIFT_DESC_LEN,
              DEFAULT_RETRIEVAL_WORDS,
              undefined,
              DEFAULT_RETRIEVAL_SEED,
            )
          : await pool.runRetrieval<{ codebook: Float32Array; words: number; iterations: number }>({
              op: 'trainCodebook',
              samples,
              dim: SIFT_DESC_LEN,
              words: DEFAULT_RETRIEVAL_WORDS,
              seed: DEFAULT_RETRIEVAL_SEED,
            });
    }

    const codebookId = nextCodebookId++;
    const vecLen = trained.words * SIFT_DESC_LEN;
    const vectors = new Float32Array(n * vecLen);
    const encodedMask = new Uint8Array(n);
    let encodedDone = 0;
    const canGpuVlad = Boolean(
      matchSession?.isGpuActive &&
      matchSession.encodeVladBatchGpu &&
      n >= GPU_VLAD_MIN_IMAGES,
    );
    let gpuVladFailed = false;
    if (canGpuVlad) {
      // Send the full resident batch once when supported so GPU VLAD reuses the cached codebook
      // and avoids per-64-image round-trip overhead.
      const resBatchSize = matchSession?.encodeVladResidentBatchGpu ? n : GPU_VLAD_BATCH_SIZE;
      for (let start = 0; start < n; start += resBatchSize) {
        const end = Math.min(n, start + resBatchSize);
        const batchIds = Array.from({ length: end - start }, (_, k) => uuidByIndex[start + k]);
        const missingOffsets: number[] = [];
        if (matchSession?.encodeVladResidentBatchGpu) {
          const residentVecs = await matchSession.encodeVladResidentBatchGpu(
            batchIds,
            trained.codebook,
            SIFT_DESC_LEN,
            trained.words,
          );
          if (residentVecs && residentVecs.length === batchIds.length) {
            for (let k = 0; k < batchIds.length; k++) {
              const vec = residentVecs[k];
              if (vec && vec.length >= vecLen) {
                vectors.set(vec.subarray(0, vecLen), (start + k) * vecLen);
                encodedMask[start + k] = 1;
                encodedDone++;
              } else {
                missingOffsets.push(k);
              }
            }
          } else {
            for (let k = 0; k < batchIds.length; k++) missingOffsets.push(k);
          }
        } else {
          for (let k = 0; k < batchIds.length; k++) missingOffsets.push(k);
        }
        // Chunk cache-missing descriptors to bound peak RAM instead of loading all n at once.
        for (let mStart = 0; mStart < missingOffsets.length; mStart += GPU_VLAD_BATCH_SIZE) {
          const chunkOffsets = missingOffsets.slice(mStart, mStart + GPU_VLAD_BATCH_SIZE);
          const batchIndices: number[] = [];
          const batchDescs: Uint8Array[] = [];
          const loadedChunk = await Promise.all(
            chunkOffsets.map((k) => loadDescriptors(uuidByIndex[start + k])),
          );
          let allU8 = true;
          for (let m = 0; m < chunkOffsets.length; m++) {
            const loaded = loadedChunk[m];
            if (!loaded || loaded.desc.length < SIFT_DESC_LEN) continue;
            if (!(loaded.desc instanceof Uint8Array)) {
              allU8 = false;
              break;
            }
            batchIndices.push(start + chunkOffsets[m]);
            batchDescs.push(loaded.desc);
          }
          if (!allU8) {
            gpuVladFailed = true;
            break;
          }
          if (batchDescs.length > 0) {
            const encodedBatch = await matchSession!.encodeVladBatchGpu!(
              batchDescs,
              trained.codebook,
              SIFT_DESC_LEN,
              trained.words,
            );
            if (!encodedBatch || encodedBatch.length < batchIndices.length * vecLen) {
              gpuVladFailed = true;
              break;
            }
            for (let b = 0; b < batchIndices.length; b++) {
              const imgIdx = batchIndices[b];
              vectors.set(encodedBatch.subarray(b * vecLen, (b + 1) * vecLen), imgIdx * vecLen);
              encodedMask[imgIdx] = 1;
              encodedDone++;
            }
          }
        }
        if (gpuVladFailed) break;
        onProgress?.({
          stage: 'selecting-pairs',
          label: `Encoding visual signatures (${encodedDone}/${n})`,
          completed: trainIndices.length + encodedDone,
          total: trainIndices.length + n,
        });
      }
    }
    if (!canGpuVlad || gpuVladFailed) {
      const remaining: number[] = [];
      for (let i = 0; i < n; i++) {
        if (!encodedMask[i]) remaining.push(i);
      }
      let remCursor = 0;
      const encodeConcurrency = Math.max(1, Math.min(pool.concurrency, remaining.length));
      await Promise.all(
        Array.from({ length: encodeConcurrency }, async () => {
          for (;;) {
            const pos = remCursor++;
            if (pos >= remaining.length) return;
            const i = remaining[pos];
            const loaded = await loadDescriptors(uuidByIndex[i]);
            if (loaded && loaded.desc.length >= SIFT_DESC_LEN) {
              const desc =
                loaded.owned &&
                loaded.desc.byteOffset === 0 &&
                loaded.desc.byteLength === loaded.desc.buffer.byteLength
                  ? loaded.desc
                  : loaded.desc.slice();
              const encoded = await pool.runRetrieval<{ vector: Float32Array }>({
                op: 'vladEncode',
                desc,
                dim: SIFT_DESC_LEN,
                codebook: trained.codebook,
                codebookId,
                words: trained.words,
              });
              vectors.set(encoded.vector, i * vecLen);
            }
            encodedDone++;
            onProgress?.({
              stage: 'selecting-pairs',
              label: `Encoding visual signatures (${encodedDone}/${n})`,
              completed: trainIndices.length + encodedDone,
              total: trainIndices.length + n,
            });
          }
        }),
      );
    }

    onProgress?.({
      stage: 'selecting-pairs',
      label: `Finding similar image pairs (${n} images)`,
      completed: trainIndices.length + n,
      total: trainIndices.length + n,
    });

    const k = Math.min(topKOverride ?? DEFAULT_RETRIEVAL_TOP_K, n - 1);
    const excludeWin =
      excludeSequentialWindow && excludeSequentialWindow > 0 ? excludeSequentialWindow : 0;
    const useDiverse = topKOverride === undefined && excludeWin === 0 && n > k + 1;
    const extra = useDiverse
      ? Math.min(Math.max(0, Math.round(k * DEFAULT_RETRIEVAL_SPREAD_OUT)), n - 1 - k)
      : 0;
    const poolK = excludeWin > 0
      ? Math.min(n - 1, Math.max(k + 2 * excludeWin + 8, 48))
      : extra > 0
        ? Math.min(Math.max(k + extra, DEFAULT_RETRIEVAL_DIVERSE_POOL), n - 1)
        : k;
    let topIndex: Int32Array;
    let topScore: Float32Array | null = null;
    let simMatrix: Float32Array | null = null;
    const gpuTopK =
      matchSession?.isGpuActive &&
      matchSession.topKVladGpu &&
      n >= GPU_VLAD_MIN_IMAGES
        ? await matchSession.topKVladGpu(vectors, n, vecLen, poolK)
        : null;
    if (gpuTopK) {
      topIndex = gpuTopK.index;
      topScore = gpuTopK.score;
      simMatrix = gpuTopK.similarity ?? null;
    } else {
      const sliceCount = n <= 256 || pool.concurrency <= 2
        ? 1
        : Math.min(4, pool.concurrency);
      if (sliceCount > 1) {
        const sliceSize = Math.ceil(n / sliceCount);
        topIndex = new Int32Array(n * poolK);
        topScore = extra > 0 ? new Float32Array(n * poolK).fill(Number.NaN) : null;
        await Promise.all(
          Array.from({ length: sliceCount }, async (_, s) => {
            const from = s * sliceSize;
            const to = Math.min(n, from + sliceSize);
            if (from >= to) return;
            const partial = await pool.runRetrieval<{
              index: Int32Array;
              score?: Float32Array;
              k: number;
            }>({
              op: 'topKSimilar',
              vectors,
              len: vecLen,
              k: poolK,
              from,
              to,
            });
            topIndex.set(partial.index.subarray(0, (to - from) * poolK), from * poolK);
            if (topScore && partial.score && partial.score.length >= (to - from) * poolK) {
              topScore.set(partial.score.subarray(0, (to - from) * poolK), from * poolK);
            }
          }),
        );
      } else {
        const top = await pool.runRetrieval<{
          index: Int32Array;
          score?: Float32Array;
          k: number;
        }>({
          op: 'topKSimilar',
          vectors,
          len: vecLen,
          k: poolK,
          ...(retainVlad || extra > 0 ? {} : { transferVectors: true }),
        });
        topIndex = top.index;
        topScore = top.score ?? null;
      }
    }

    if (retainVlad) {
      retainedVladVectors = vectors;
      retainedVladVecLen = vecLen;
      retainedSimTopIndex = topIndex;
      retainedSimTopK = poolK;
      retainedSimMatrix = simMatrix;
    }

    const pairSelection =
      excludeWin > 0
        ? { index: filterRetrievalIndexExcludingWindow(topIndex, n, poolK, k, excludeWin), width: k }
        : extra > 0
          ? selectDiverseRetrievalIndex(vectors, vecLen, topIndex, topScore, n, k, extra, poolK, simMatrix)
          : { index: topIndex, width: poolK };
    const pairs = retrievalPairs(pairSelection.index, pairSelection.width);
    for (const [ia, ib] of pairs) {
      const a = uuidByIndex[ia];
      const b = uuidByIndex[ib];
      if (touchingUuids && !touchingUuids.has(a) && !touchingUuids.has(b)) continue;
      pushPair(a, b);
    }
  };

  if (strategy === 'exhaustive') {
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        pushPair(uuidByIndex[i], uuidByIndex[j]);
      }
    }
    return { pairs: result, vladVectors: null, vladVecLen: 0 };
  }

  if (strategy === 'sequential') {
    const seq = sequentialPairs(uuidByIndex, { overlap: 10, loopClosure: n >= 24 });
    for (const [a, b] of seq) {
      pushPair(a, b);
    }
    appendSequentialMultiScaleHops(uuidByIndex, pushPair);
    if (n > 30) {
      await addRetrievalPairs(undefined, DEFAULT_SEQUENTIAL_REVISIT_K, true, 10);
    }
    return {
      pairs: result,
      vladVectors: retainedVladVectors,
      vladVecLen: retainedVladVecLen,
      simTopIndex: retainedSimTopIndex,
      simTopK: retainedSimTopK,
      similarityMatrix: retainedSimMatrix,
    };
  }

  if (strategy === 'preselect') {
    const gpsItems: { uuid: string; pos: [number, number] }[] = [];
    const noGpsUuids = new Set<string>();
    for (const photo of photos) {
      const gps = extractGpsCoords(photo);
      if (gps) {
        gpsItems.push({ uuid: photo.uuid, pos: [gps.lon, gps.lat] });
      } else {
        noGpsUuids.add(photo.uuid);
      }
    }
    if (gpsItems.length >= 2) {
      const projected = positionsForProximity(gpsItems, 'EPSG:4326');
      const keep = preselectPairs(projected, { maxNeighbors: 10 });
      for (const key of keep) {
        // Upstream preselectPairs returns '--'-separated keys.
        const [a, b] = key.split('--');
        if (a && b) pushPair(a, b);
      }
      if (result.length > 0) {
        if (noGpsUuids.size > 0) {
          await addRetrievalPairs(noGpsUuids, undefined, true);
          const unlinked = uuidByIndex.filter((u) => (degreeByUuid.get(u) ?? 0) === 0);
          if (unlinked.length > 0) {
            const seq = sequentialPairs(uuidByIndex, { overlap: 10, loopClosure: false });
            const unlinkedSet = new Set(unlinked);
            for (const [a, b] of seq) {
              if (unlinkedSet.has(a) || unlinkedSet.has(b)) {
                pushPair(a, b);
              }
            }
          }
        }
        return {
          pairs: result,
          vladVectors: retainedVladVectors,
          vladVecLen: retainedVladVecLen,
          simTopIndex: retainedSimTopIndex,
          simTopK: retainedSimTopK,
          similarityMatrix: retainedSimMatrix,
        };
      }
    }
    const fallback = sequentialPairs(uuidByIndex, { overlap: 10, loopClosure: false });
    for (const [a, b] of fallback) {
      pushPair(a, b);
    }
    return { pairs: result, vladVectors: null, vladVecLen: 0 };
  }

  await addRetrievalPairs(undefined, undefined, true);
  if (sequentialOrderHint) {
    const sortedUuids = sortPhotosByName(photos).map((i) => uuidByIndex[i]);
    const seq = sequentialPairs(sortedUuids, { overlap: 6, loopClosure: n >= 16 });
    for (const [a, b] of seq) {
      pushPair(a, b);
    }
  }
  return {
    pairs: result,
    vladVectors: retainedVladVectors,
    vladVecLen: retainedVladVecLen,
    simTopIndex: retainedSimTopIndex,
    simTopK: retainedSimTopK,
    similarityMatrix: retainedSimMatrix,
  };
}
