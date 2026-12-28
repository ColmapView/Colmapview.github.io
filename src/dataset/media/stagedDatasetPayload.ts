import type { ColmapManifest } from '../../types/manifest';
import type { CameraDatasetImportContext, CameraDatasetSource } from './importerTypes';

/**
 * Physical layout hint for native COLMAP reconstructions whose canonical model
 * keys omit or relocate the original image/mask source layout.
 */
export interface NativeMediaHint {
  source: CameraDatasetSource;
  modelDir: string;
  /** Complete physical listing for inference; explicit manifest prefixes may omit it. */
  paths?: readonly string[];
  /** A manifest's explicit image list declares roles, not a complete directory listing. */
  imagePaths?: readonly string[];
  /** Explicit camera-only launches must not infer photos or warn about their deliberate absence. */
  imagesDisabled?: boolean;
  overrides?: Readonly<Record<string, string>>;
  /** Explicit manifests may declare URL prefixes without a server directory listing. */
  declaredImageRoot?: string;
  declaredMaskRoot?: string;
  maskOverrides?: Readonly<Record<string, string>>;
  maskRole?: 'validity' | 'foreground' | 'unknown';
  maskPaths?: readonly string[];
}

export interface StagedManifestMediaDiscovery {
  baseUrl: string;
  modelDir: string;
  paths: readonly string[];
  overrides?: Readonly<Record<string, string>>;
}

export interface StagedPhotoOnlyFolder {
  readonly kind: 'huggingface' | 'bucket';
  readonly baseUrl: string;
  readonly filePaths: readonly string[];
}

/**
 * Typed envelope replacing side-channel WeakMaps keyed on `Map<string, File>`
 * during dataset staging and loading.
 */
export interface StagedDatasetPayload<TMediaArchives = unknown> {
  readonly files: Map<string, File>;
  cameraImport?: CameraDatasetImportContext;
  nativeMediaHint?: NativeMediaHint;
  videoManifest?: ColmapManifest;
  mediaArchives?: TMediaArchives;
  nativeManifestMedia?: StagedManifestMediaDiscovery;
  photoOnlyManifestFolders?: StagedPhotoOnlyFolder;
}

export type StagedDatasetTarget = StagedDatasetPayload | ReadonlyMap<string, File>;

type PayloadMetadata = Omit<StagedDatasetPayload, 'files'>;

/**
 * Single private WeakMap backing backwards-compatible callers that still pass
 * bare `Map<string, File>` instances outside the envelope.
 */
const legacyMetadata = new WeakMap<ReadonlyMap<string, File>, PayloadMetadata>();

export function isStagedDatasetPayload(value: unknown): value is StagedDatasetPayload {
  return (
    value !== null
    && typeof value === 'object'
    && 'files' in value
    && (value as StagedDatasetPayload).files instanceof Map
  );
}

export function createStagedDatasetPayload<TMediaArchives = unknown>(
  files: Map<string, File>,
  init?: Partial<Omit<StagedDatasetPayload<TMediaArchives>, 'files'>>,
): StagedDatasetPayload<TMediaArchives> {
  const existing = legacyMetadata.get(files);
  return {
    ...(existing ? (existing as Partial<Omit<StagedDatasetPayload<TMediaArchives>, 'files'>>) : undefined),
    ...init,
    files,
  };
}

export function getStagedFiles(target: StagedDatasetTarget): ReadonlyMap<string, File> {
  return isStagedDatasetPayload(target) ? target.files : target;
}

function getOrCreateMetadata(target: StagedDatasetTarget): PayloadMetadata {
  if (isStagedDatasetPayload(target)) {
    return target;
  }
  let meta = legacyMetadata.get(target);
  if (!meta) {
    meta = {};
    legacyMetadata.set(target, meta);
  }
  return meta;
}

function readMetadata(target: StagedDatasetTarget): PayloadMetadata | undefined {
  return isStagedDatasetPayload(target) ? target : legacyMetadata.get(target);
}

export function attachCameraImport(target: StagedDatasetTarget, context: CameraDatasetImportContext): void {
  getOrCreateMetadata(target).cameraImport = context;
}

export function readCameraImport(target: StagedDatasetTarget): CameraDatasetImportContext | undefined {
  return readMetadata(target)?.cameraImport;
}

export function attachNativeMediaHint(target: StagedDatasetTarget, hint: NativeMediaHint): void {
  getOrCreateMetadata(target).nativeMediaHint = hint;
}

export function readNativeMediaHint(target: StagedDatasetTarget): NativeMediaHint | undefined {
  return readMetadata(target)?.nativeMediaHint;
}

export function attachVideoManifest(target: StagedDatasetTarget, manifest: ColmapManifest): void {
  if (manifest.videoImages) {
    getOrCreateMetadata(target).videoManifest = manifest;
  }
}

export function readVideoManifest(target: StagedDatasetTarget): ColmapManifest | undefined {
  return readMetadata(target)?.videoManifest;
}

export function attachMediaArchives<TMediaArchives>(
  target: StagedDatasetPayload<TMediaArchives> | ReadonlyMap<string, File>,
  archives: TMediaArchives,
): void {
  getOrCreateMetadata(target).mediaArchives = archives;
}

export function readMediaArchives<TMediaArchives = unknown>(
  target: StagedDatasetPayload<TMediaArchives> | ReadonlyMap<string, File>,
): TMediaArchives | undefined {
  return readMetadata(target)?.mediaArchives as TMediaArchives | undefined;
}

export function attachNativeManifestMedia(
  target: StagedDatasetTarget,
  media: StagedManifestMediaDiscovery,
): void {
  getOrCreateMetadata(target).nativeManifestMedia = media;
}

export function readNativeManifestMedia(
  target: StagedDatasetTarget,
): StagedManifestMediaDiscovery | undefined {
  return readMetadata(target)?.nativeManifestMedia;
}

export function attachPhotoOnlyManifestFolder(
  target: StagedDatasetTarget,
  folder: StagedPhotoOnlyFolder,
): void {
  getOrCreateMetadata(target).photoOnlyManifestFolders = folder;
}

export function readPhotoOnlyManifestFolder(
  target: StagedDatasetTarget,
): StagedPhotoOnlyFolder | undefined {
  return readMetadata(target)?.photoOnlyManifestFolders;
}
