import { sequentialPairs } from 'websfm-core/features/sequentialPairs';
import {
  positionsForProximity,
  preselectPairs,
} from 'websfm-core/features/preselect';
import { retrievalPairs } from 'websfm-core/features/retrieval';
import { pairCacheKey } from './cache';
import type { PreparedSfmPhoto } from './inputs';
import {
  SIFT_DESC_LEN,
  planPairStrategy,
  sampleImageRowsU8,
} from './siftParse';
import type { SfmPairMatchRecord, SfmProgress } from './types';
import type { LoadedDescriptors, MatchPairDescriptor, SfmWorkerPool } from './workerPool';

export const DEFAULT_RETRIEVAL_WORDS = 32;
export const DEFAULT_RETRIEVAL_TOP_K = 20;
export const DEFAULT_SEQUENTIAL_REVISIT_K = 6;
export const DEFAULT_RETRIEVAL_TRAIN_SAMPLES = 20_000;
export const MAX_RETRIEVAL_TRAIN_IMAGES = 128;
export const DEFAULT_RETRIEVAL_SEED = 1;
export const BRIDGE_PAIRS_PER_COMPONENT = 8;
export const LOW_DEGREE_THRESHOLD = 3;
export const LOW_DEGREE_VLAD_NEIGHBORS = 12;
export const LOW_DEGREE_SEQ_NEIGHBORS = 10;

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
    if (m.inlierCount <= 0) continue;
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
  triedPairKeys: ReadonlySet<string>,
  vladVectors: Float32Array | null,
  vladVecLen: number,
  useSequentialOrder: boolean,
  simTopIndex?: Int32Array | null,
  simTopK = 0,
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

  const hasVlad =
    vladVectors !== null && vladVecLen > 0 && vladVectors.length >= n * vladVecLen;
  const hasSimTop =
    simTopIndex != null && simTopK > 0 && simTopIndex.length >= n * simTopK;
  const vladDot = (idxA: number, idxB: number): number => {
    if (!hasVlad || !vladVectors) return 0;
    const oa = idxA * vladVecLen;
    const ob = idxB * vladVecLen;
    let s = 0;
    for (let d = 0; d < vladVecLen; d++) s += vladVectors[oa + d] * vladVectors[ob + d];
    return s;
  };

  const addedKeys = new Set<string>();
  const out: MatchPairDescriptor[] = [];
  const pushBridge = (a: string, b: string) => {
    if (a === b) return;
    const key = pairCacheKey(a, b);
    if (triedPairKeys.has(key) || addedKeys.has(key)) return;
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

  // 1. Bridge every pair of distinct components (largest component vs each smaller first).
  for (let ci = 0; ci < components.length; ci++) {
    for (let cj = ci + 1; cj < components.length; cj++) {
      const compA = components[ci];
      const compB = components[cj];
      let addedForPair = 0;

      // Reuse precomputed similarity neighbor lists before falling back to dot products.
      if (hasSimTop) {
        const tryFromComp = (srcComp: string[], targetCompId: number) => {
          for (const a of srcComp) {
            if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT) break;
            const ia = indexByUuid.get(a)!;
            const base = ia * simTopK;
            for (let k = 0; k < simTopK; k++) {
              if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT) break;
              const ib = simTopIndex[base + k];
              if (ib < 0 || ib >= n || compOfIdx[ib] !== targetCompId) continue;
              const before = out.length;
              pushBridge(a, photos[ib].uuid);
              if (out.length > before) addedForPair++;
            }
          }
        };
        tryFromComp(compA, cj);
        tryFromComp(compB, ci);
        if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT) continue;
      }

      const remaining = BRIDGE_PAIRS_PER_COMPONENT - addedForPair;
      if (hasVlad) {
        const top: Array<{ a: string; b: string; score: number }> = [];
        for (const a of compA) {
          const ia = indexByUuid.get(a)!;
          for (const b of compB) {
            const key = pairCacheKey(a, b);
            if (triedPairKeys.has(key) || addedKeys.has(key)) continue;
            insertTopK(top, remaining, { a, b, score: vladDot(ia, indexByUuid.get(b)!) });
          }
        }
        for (let k = 0; k < top.length; k++) {
          pushBridge(top[k].a, top[k].b);
        }
      } else {
        for (const a of compA) {
          for (const b of compB) {
            if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT) break;
            const before = out.length;
            pushBridge(a, b);
            if (out.length > before) addedForPair++;
          }
          if (addedForPair >= BRIDGE_PAIRS_PER_COMPONENT) break;
        }
      }
    }
  }

  // 2. Rescue low-degree cameras with additional VLAD and sequential ±1..±10 neighbors.
  for (const u of lowDegreeUuids) {
    const iu = indexByUuid.get(u)!;
    let addedLowDeg = 0;
    if (hasSimTop) {
      const base = iu * simTopK;
      for (let k = 0; k < simTopK && addedLowDeg < LOW_DEGREE_VLAD_NEIGHBORS; k++) {
        const ib = simTopIndex[base + k];
        if (ib < 0 || ib >= n || ib === iu) continue;
        const before = out.length;
        pushBridge(u, photos[ib].uuid);
        if (out.length > before) addedLowDeg++;
      }
    }
    if (hasVlad && addedLowDeg < LOW_DEGREE_VLAD_NEIGHBORS) {
      const remaining = LOW_DEGREE_VLAD_NEIGHBORS - addedLowDeg;
      const top: Array<{ other: string; score: number }> = [];
      for (let j = 0; j < n; j++) {
        if (j === iu) continue;
        const other = photos[j].uuid;
        const key = pairCacheKey(u, other);
        if (triedPairKeys.has(key) || addedKeys.has(key)) continue;
        insertTopK(top, remaining, { other, score: vladDot(iu, j) });
      }
      for (let k = 0; k < top.length; k++) {
        pushBridge(u, top[k].other);
      }
    }
    if (useSequentialOrder) {
      const pos = seqPosByUuid.get(u);
      if (pos !== undefined) {
        for (let offset = 1; offset <= LOW_DEGREE_SEQ_NEIGHBORS; offset++) {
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
}

export async function selectPairs(
  photos: readonly PreparedSfmPhoto[],
  strategy: ReturnType<typeof planPairStrategy>,
  loadDescriptors: (uuid: string) => Promise<LoadedDescriptors | null>,
  pool: SfmWorkerPool,
  onProgress?: (progress: SfmProgress) => void,
  sequentialOrderHint = false,
  precomputedSamples?: ReadonlyMap<string, Float32Array>,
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

    const trained = await pool.runRetrieval<{ codebook: Float32Array; words: number; iterations: number }>({
      op: 'trainCodebook',
      samples,
      dim: SIFT_DESC_LEN,
      words: DEFAULT_RETRIEVAL_WORDS,
      seed: DEFAULT_RETRIEVAL_SEED,
    });

    const vecLen = trained.words * SIFT_DESC_LEN;
    const vectors = new Float32Array(n * vecLen);
    let encodedDone = 0;
    let encodeCursor = 0;
    const encodeConcurrency = Math.max(1, Math.min(pool.concurrency, n));
    await Promise.all(
      Array.from({ length: encodeConcurrency }, async () => {
        for (;;) {
          const i = encodeCursor++;
          if (i >= n) return;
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

    onProgress?.({
      stage: 'selecting-pairs',
      label: `Finding similar image pairs (${n} images)`,
      completed: trainIndices.length + n,
      total: trainIndices.length + n,
    });

    const k = Math.min(topKOverride ?? DEFAULT_RETRIEVAL_TOP_K, n - 1);
    let topIndex: Int32Array;
    const sliceCount = n <= 256 || pool.concurrency <= 1
      ? 1
      : Math.min(4, pool.concurrency);
    if (sliceCount > 1) {
      const sliceSize = Math.ceil(n / sliceCount);
      topIndex = new Int32Array(n * k);
      await Promise.all(
        Array.from({ length: sliceCount }, async (_, s) => {
          const from = s * sliceSize;
          const to = Math.min(n, from + sliceSize);
          if (from >= to) return;
          const partial = await pool.runRetrieval<{ index: Int32Array; k: number }>({
            op: 'topKSimilar',
            vectors,
            len: vecLen,
            k,
            from,
            to,
          });
          topIndex.set(partial.index.subarray(0, (to - from) * k), from * k);
        }),
      );
    } else {
      const top = await pool.runRetrieval<{ index: Int32Array; k: number }>({
        op: 'topKSimilar',
        vectors,
        len: vecLen,
        k,
        ...(retainVlad ? {} : { transferVectors: true }),
      });
      topIndex = top.index;
    }

    if (retainVlad) {
      retainedVladVectors = vectors;
      retainedVladVecLen = vecLen;
      retainedSimTopIndex = topIndex;
      retainedSimTopK = k;
    }

    const pairs = retrievalPairs(topIndex, k);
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
    if (n > 30) {
      await addRetrievalPairs(undefined, DEFAULT_SEQUENTIAL_REVISIT_K, true);
    }
    return {
      pairs: result,
      vladVectors: retainedVladVectors,
      vladVecLen: retainedVladVecLen,
      simTopIndex: retainedSimTopIndex,
      simTopK: retainedSimTopK,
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
  };
}
