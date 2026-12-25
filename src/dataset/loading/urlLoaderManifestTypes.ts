import type { RemoteSplatCandidate } from '../../utils/splatLoadingPolicy';
import type { ColmapManifest, UrlLoadProgress } from '../../types/manifest';
import type { PublishedViewerState } from '../../config/publishedViewerState';
import type { setActiveZipArchive } from '../../archive/zipArchiveState';
import type { ManifestLoadSource } from './urlLoaderPolicy';

export type ProcessFiles = (
  files: Map<string, File>,
  progressRange?: { start: number; end: number },
  options?: {
    throwOnError?: boolean;
    signal?: AbortSignal;
    onSceneReplaced?: () => void;
    beforeSceneCommit?: () => Promise<void>;
  }
) => Promise<void | boolean>;

export type FetchColmapFiles = (manifest: ColmapManifest) => Promise<Map<string, File>>;

export type SetSourceInfo = (
  type: ManifestLoadSource['type'],
  url?: string | null,
  imageUrlBase?: string | null,
  maskUrlBase?: string | null,
  manifest?: ColmapManifest | null,
  imageNameToUrl?: Record<string, string> | null,
  sourceName?: string | null
) => void;

export type SetUrlProgress = (progress: UrlLoadProgress | null) => void;

export type Log = (...args: unknown[]) => void;

export interface LoadManifestSourceDeps {
  signal?: AbortSignal;
  assertCurrent?: () => void;
  isTouchDevice?: boolean;
  onViewerState?: (state: PublishedViewerState) => void | Promise<void>;
  /** Optional dataset settings did not arrive in time; defaults stay in effect. */
  onOptionalSettingsTimeout?: () => void;
  /** The splat listing stopped answering, or outlasted SPLAT_DISCOVERY_LIMIT_MS; the scene appears without its splats. */
  onSplatListTimeout?: () => void;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
  /** Archive transport belongs to the installed scene, not the initial URL load claim. */
  mediaFetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
  fetchColmapFiles?: FetchColmapFiles;
  setActiveArchive?: typeof setActiveZipArchive;
  discoverSplatCatalog?: (manifest: ColmapManifest) => Promise<RemoteSplatCandidate[]>;
  log?: Log;
  processFiles: ProcessFiles;
  /** Also records the manifest's name for upload defaults: URL manifests are not stored, so their name would be lost. */
  setSourceInfo: SetSourceInfo;
  setUrlProgress: SetUrlProgress;
  /** Installs discovered sources after parsing, before restoring viewer settings. */
  onRemoteSplatCatalog?: (catalog: RemoteSplatCandidate[]) => void;
  /** Legacy single-tile autoload is decided only after saved/shared settings are known. */
  onAutoSplatSource?: (sourceId: string) => void;
}
