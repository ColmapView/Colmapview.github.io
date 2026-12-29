import {
  readDescriptorsDirectFromOpfs,
  readFeaturesDirectFromOpfs,
  type SfmCache,
} from './cache';
import { computeDetectFingerprint } from './settings';
import type { SfmFeatureRecord, SfmSettings } from './types';
import type { LoadedDescriptors } from './workerPool';

export const KEYPOINTS_RESIDENT_MAX_BYTES = 256 * 1024 * 1024;

export interface ResidentKeypoints {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly count: number;
  readonly xyScaleRespAngle: Float32Array;
  readonly rgb: Uint8Array;
}

export interface FeatureMeta {
  readonly width: number;
  readonly height: number;
  readonly detectScale: number;
  readonly count: number;
}

export function estimateKeypointsBytes(kp: Pick<ResidentKeypoints, 'xyScaleRespAngle' | 'rgb'>): number {
  return kp.xyScaleRespAngle.byteLength + kp.rgb.byteLength;
}

export function estimateFeatureBytes(feat: SfmFeatureRecord): number {
  return feat.xyScaleRespAngle.byteLength + feat.rgb.byteLength + feat.descriptorsU8.byteLength;
}

export function featureCacheKey(fingerprint: string, uuid: string): string {
  return `${fingerprint}__${uuid}`;
}

export function getFeatureLruMaxBytes(): number {
  const memGb =
    typeof navigator !== 'undefined'
      ? ((navigator as { deviceMemory?: number }).deviceMemory ?? 0)
      : 0;
  return memGb >= 8 ? 128 * 1024 * 1024 : 64 * 1024 * 1024;
}

export interface SfmFeatureStoreOptions {
  readonly cache: SfmCache;
  readonly opfsDirectoryName: string | null;
  readonly fingerprint: string;
  readonly signal: AbortSignal;
  readonly onLog?: (message: string, level: string, category: string) => void;
  readonly featureLruMaxBytes?: number;
  readonly keypointsLruMaxBytes?: number;
}

/**
 * Owns byte-bounded LRU caches for full features and lightweight keypoints/RGB,
 * with in-flight load coalescing and zero-copy OPFS descriptor ownership tracking.
 */
export class SfmFeatureStore {
  private readonly cache: SfmCache;
  private readonly opfsDirectoryName: string | null;
  private readonly fingerprint: string;
  private readonly signal: AbortSignal;
  private readonly onLog?: (message: string, level: string, category: string) => void;
  private readonly useBoundedLru: boolean;
  private readonly featureLruMaxBytes: number;
  private readonly keypointsLruMaxBytes: number;

  private readonly featuresByUuid = new Map<string, SfmFeatureRecord>();
  private featuresLruBytes = 0;
  private readonly keypointsByUuid = new Map<string, ResidentKeypoints>();
  private keypointsLruBytes = 0;
  readonly featureMetaByUuid = new Map<string, FeatureMeta>();
  private readonly featureKeyByUuid = new Map<string, string>();
  private readonly inFlightFeatureLoads = new Map<string, Promise<SfmFeatureRecord | null>>();
  private readonly inFlightDescLoads = new Map<
    string,
    { shared: boolean; promise: Promise<Uint8Array | null> | null }
  >();

  constructor(options: SfmFeatureStoreOptions) {
    this.cache = options.cache;
    this.opfsDirectoryName = options.opfsDirectoryName;
    this.fingerprint = options.fingerprint;
    this.signal = options.signal;
    this.onLog = options.onLog;
    this.useBoundedLru = options.opfsDirectoryName !== null;
    this.featureLruMaxBytes = options.featureLruMaxBytes ?? getFeatureLruMaxBytes();
    this.keypointsLruMaxBytes = options.keypointsLruMaxBytes ?? KEYPOINTS_RESIDENT_MAX_BYTES;
  }

  getFeatureKey(uuid: string): string {
    return this.featureKeyByUuid.get(uuid) ?? featureCacheKey(this.fingerprint, uuid);
  }

  setFeatureKey(uuid: string, key: string): void {
    this.featureKeyByUuid.set(uuid, key);
  }

  ensureFeatureKeyForSettings(uuid: string, settings: SfmSettings, maskFingerprint: string): string {
    const existing = this.featureKeyByUuid.get(uuid);
    if (existing) return existing;
    const key = featureCacheKey(computeDetectFingerprint(settings, maskFingerprint), uuid);
    this.featureKeyByUuid.set(uuid, key);
    return key;
  }

  setFeatureMeta(uuid: string, meta: FeatureMeta): void {
    this.featureMetaByUuid.set(uuid, meta);
  }

  getFeatureMeta(uuid: string): FeatureMeta | undefined {
    return this.featureMetaByUuid.get(uuid);
  }

  getResidentFeatureBytes(): number {
    return this.featuresLruBytes;
  }

  getResidentKeypointBytes(): number {
    return this.keypointsLruBytes;
  }

  hasFeatures(uuid: string): boolean {
    return this.featuresByUuid.has(uuid);
  }

  hasKeypoints(uuid: string): boolean {
    return this.keypointsByUuid.has(uuid);
  }

  rememberKeypoints(uuid: string, kp: ResidentKeypoints): void {
    const prev = this.keypointsByUuid.get(uuid);
    if (prev) {
      this.keypointsLruBytes -= estimateKeypointsBytes(prev);
      this.keypointsByUuid.delete(uuid);
    }
    const nextBytes = estimateKeypointsBytes(kp);
    if (nextBytes <= this.keypointsLruMaxBytes) {
      this.keypointsByUuid.set(uuid, kp);
      this.keypointsLruBytes += nextBytes;
      while (this.keypointsLruBytes > this.keypointsLruMaxBytes && this.keypointsByUuid.size > 2) {
        const oldestKey = this.keypointsByUuid.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = this.keypointsByUuid.get(oldestKey)!;
        this.keypointsLruBytes -= estimateKeypointsBytes(oldest);
        this.keypointsByUuid.delete(oldestKey);
      }
    }
    this.featureMetaByUuid.set(uuid, {
      width: kp.width,
      height: kp.height,
      detectScale: kp.detectScale,
      count: kp.count,
    });
  }

  rememberFeatures(uuid: string, feat: SfmFeatureRecord): void {
    const prev = this.featuresByUuid.get(uuid);
    if (prev) {
      this.featuresLruBytes -= estimateFeatureBytes(prev);
      this.featuresByUuid.delete(uuid);
    }
    this.featuresByUuid.set(uuid, feat);
    this.featuresLruBytes += estimateFeatureBytes(feat);
    const descBuf = feat.descriptorsU8.buffer;
    // Detach lightweight keypoint/RGB slices from zero-copy SFMF buffers so evicting
    // descriptorsU8 actually frees the ~1.28 MB descriptor payload per photo.
    const xyScaleRespAngle =
      feat.xyScaleRespAngle.buffer === descBuf
        ? feat.xyScaleRespAngle.slice()
        : feat.xyScaleRespAngle;
    const rgb = feat.rgb.buffer === descBuf ? feat.rgb.slice() : feat.rgb;
    this.rememberKeypoints(uuid, {
      width: feat.width,
      height: feat.height,
      detectScale: feat.detectScale,
      count: feat.count,
      xyScaleRespAngle,
      rgb,
    });
    if (this.useBoundedLru) {
      while (this.featuresLruBytes > this.featureLruMaxBytes && this.featuresByUuid.size > 2) {
        const oldestKey = this.featuresByUuid.keys().next().value;
        if (oldestKey === undefined) break;
        const oldest = this.featuresByUuid.get(oldestKey)!;
        this.featuresLruBytes -= estimateFeatureBytes(oldest);
        this.featuresByUuid.delete(oldestKey);
      }
    }
  }

  readonly loadFeatures = async (uuid: string): Promise<SfmFeatureRecord | null> => {
    const mem = this.featuresByUuid.get(uuid);
    if (mem) {
      // Touch LRU order.
      if (this.useBoundedLru) {
        this.featuresByUuid.delete(uuid);
        this.featuresByUuid.set(uuid, mem);
      }
      return mem;
    }
    const inFlight = this.inFlightFeatureLoads.get(uuid);
    if (inFlight) {
      return inFlight;
    }
    const loadPromise = (async (): Promise<SfmFeatureRecord | null> => {
      const key = this.getFeatureKey(uuid);
      if (this.opfsDirectoryName !== null) {
        try {
          const direct = await readFeaturesDirectFromOpfs(this.opfsDirectoryName, key, this.signal);
          if (direct) {
            this.rememberFeatures(uuid, direct);
            return direct;
          }
        } catch (err) {
          if (this.signal.aborted) throw err;
          // Treat truncated/corrupt OPFS feature cache files (e.g. from hard abort) as cache misses.
          this.onLog?.(
            `Recovering corrupt cached features for ${uuid}; re-detecting.`,
            'info',
            'Cache',
          );
        }
        // When OPFS direct access is active, do not double-probe cache.readFeatures on a miss.
        return null;
      }
      try {
        const cached = await this.cache.readFeatures(key, this.signal);
        if (cached) {
          this.rememberFeatures(uuid, cached);
          return cached;
        }
      } catch (err) {
        if (this.signal.aborted) throw err;
      }
      return null;
    })();
    this.inFlightFeatureLoads.set(uuid, loadPromise);
    try {
      return await loadPromise;
    } finally {
      this.inFlightFeatureLoads.delete(uuid);
    }
  };

  readonly loadKeypoints = async (uuid: string): Promise<ResidentKeypoints | null> => {
    const kp = this.keypointsByUuid.get(uuid);
    if (kp) {
      this.keypointsByUuid.delete(uuid);
      this.keypointsByUuid.set(uuid, kp);
      return kp;
    }
    const mem = this.featuresByUuid.get(uuid);
    if (mem) {
      const descBuf = mem.descriptorsU8.buffer;
      const entry: ResidentKeypoints = {
        width: mem.width,
        height: mem.height,
        detectScale: mem.detectScale,
        count: mem.count,
        xyScaleRespAngle:
          mem.xyScaleRespAngle.buffer === descBuf
            ? mem.xyScaleRespAngle.slice()
            : mem.xyScaleRespAngle,
        rgb: mem.rgb.buffer === descBuf ? mem.rgb.slice() : mem.rgb,
      };
      this.rememberKeypoints(uuid, entry);
      return entry;
    }
    const feat = await this.loadFeatures(uuid);
    if (!feat) return null;
    return (
      this.keypointsByUuid.get(uuid) ?? {
        width: feat.width,
        height: feat.height,
        detectScale: feat.detectScale,
        count: feat.count,
        xyScaleRespAngle: feat.xyScaleRespAngle,
        rgb: feat.rgb,
      }
    );
  };

  readonly loadDescriptors = async (uuid: string): Promise<LoadedDescriptors | null> => {
    const mem = this.featuresByUuid.get(uuid);
    if (mem) {
      if (this.useBoundedLru) {
        this.featuresByUuid.delete(uuid);
        this.featuresByUuid.set(uuid, mem);
      }
      return { desc: mem.descriptorsU8, owned: false };
    }
    if (this.opfsDirectoryName !== null) {
      let entry = this.inFlightDescLoads.get(uuid);
      if (entry) {
        entry.shared = true;
      } else {
        const key = this.getFeatureKey(uuid);
        const knownCount = this.keypointsByUuid.get(uuid)?.count ?? this.featureMetaByUuid.get(uuid)?.count;
        const created: { shared: boolean; promise: Promise<Uint8Array | null> | null } = {
          shared: false,
          promise: null,
        };
        created.promise = (async () => {
          try {
            return await readDescriptorsDirectFromOpfs(this.opfsDirectoryName!, key, this.signal, knownCount);
          } catch (err) {
            if (this.signal.aborted) throw err;
            return null;
          } finally {
            if (this.inFlightDescLoads.get(uuid) === created) {
              this.inFlightDescLoads.delete(uuid);
            }
          }
        })();
        entry = created;
        this.inFlightDescLoads.set(uuid, created);
      }
      const direct = await entry.promise;
      if (direct) {
        return { desc: direct, owned: !entry.shared };
      }
    }
    const feat = await this.loadFeatures(uuid);
    return feat ? { desc: feat.descriptorsU8, owned: false } : null;
  };

  /**
   * Release resident keypoints/features for a photo while returning its data for
   * zero-copy transfer assembly into WebSfM.
   */
  async takeForAssembly(uuid: string): Promise<{
    kpSource: ResidentKeypoints | null;
    loadedDesc: LoadedDescriptors | null;
    fullFeature: SfmFeatureRecord | null;
  }> {
    const resKp = this.keypointsByUuid.get(uuid);
    if (resKp) {
      // Evict resident keypoints and full feature cache entry first so OPFS direct
      // reads transfer a standalone byteOffset === 0 ArrayBuffer with owned: true (zero copy).
      this.keypointsByUuid.delete(uuid);
      this.keypointsLruBytes = Math.max(0, this.keypointsLruBytes - estimateKeypointsBytes(resKp));
      const cachedFeat = this.featuresByUuid.get(uuid);
      if (cachedFeat) {
        this.featuresByUuid.delete(uuid);
        this.featuresLruBytes = Math.max(0, this.featuresLruBytes - estimateFeatureBytes(cachedFeat));
      }
      const loadedDesc =
        this.opfsDirectoryName !== null
          ? await this.loadDescriptors(uuid)
          : cachedFeat
            ? { desc: cachedFeat.descriptorsU8, owned: false }
            : await this.loadDescriptors(uuid);
      return { kpSource: resKp, loadedDesc, fullFeature: null };
    }
    const feat = await this.loadFeatures(uuid);
    if (feat) {
      this.featuresByUuid.delete(uuid);
      this.featuresLruBytes = Math.max(0, this.featuresLruBytes - estimateFeatureBytes(feat));
      const evictedKp = this.keypointsByUuid.get(uuid);
      if (evictedKp) {
        this.keypointsByUuid.delete(uuid);
        this.keypointsLruBytes = Math.max(0, this.keypointsLruBytes - estimateKeypointsBytes(evictedKp));
      }
      return { kpSource: feat, loadedDesc: null, fullFeature: feat };
    }
    return { kpSource: null, loadedDesc: null, fullFeature: null };
  }
}
