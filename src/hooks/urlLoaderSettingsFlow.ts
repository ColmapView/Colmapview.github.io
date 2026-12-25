import type { PublishedViewerState, SharedViewerOverrides } from '../types/viewerConfig';
import type { RemoteSplatCandidate } from '../splat/loadingPolicy';
import type { UrlLoadProgress } from '../types/manifest';
import { useReconstructionStore } from '../store';
import { startOptionalDatasetViewerSettings, type OptionalViewerSettingsRequest } from '../dataset/loading/urlLoaderViewerState';

type ReconstructionState = ReturnType<typeof useReconstructionStore.getState>;

export interface UrlLoadOptions {
  /** Preserve choices made while an outer UI job reads a manifest or yields to paint. */
  initialSplatSelectionRevision?: number;
}

export interface UrlLoadContext {
  onViewerState: (state: PublishedViewerState) => Promise<void>;
  onOptionalSettingsTimeout: () => void;
  onSplatListTimeout: () => void;
  onRemoteSplatCatalog: (catalog: RemoteSplatCandidate[], baseUrl?: string) => void;
  onAutoSplatSource: (sourceId: string) => void;
  signal: AbortSignal;
  assertCurrent: () => void;
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>;
  processFiles: (
    files: Map<string, File>,
    range?: { start: number; end: number },
    options?: {
      signal?: AbortSignal;
      initialSplatSelectionRevision?: number;
      deferPointFilterWarning?: boolean;
      onViewerState?: (state: PublishedViewerState) => void | Promise<void>;
      onSceneReplaced?: () => void;
      beforeSceneCommit?: () => Promise<void>;
      throwOnError?: boolean;
      replaceSplatScene?: boolean;
    },
  ) => Promise<boolean>;
  setSourceInfo: ReconstructionState['setSourceInfo'];
  setUrlProgress: (progress: UrlLoadProgress | null) => void;
  hasEmbeddedViewerSettings: boolean;
  remoteCatalogMerged: boolean;
  /** This load committed its own file map (not a splat merged into the open scene). */
  sceneReplaced: boolean;
}

/** Settings beside a directly loaded file or archive; a timeout keeps defaults and says so. */
async function applyOptionalSettingsBeside(
  request: OptionalViewerSettingsRequest,
  load: UrlLoadContext,
): Promise<void> {
  const settings = await request.settle();
  if (settings.timedOut) load.onOptionalSettingsTimeout();
  if (settings.state) await load.onViewerState(settings.state);
}

/**
 * The settings beside `url`, read once. `start` asks for them as soon as the load knows it needs them
 * (the load's end aborts a request it never used). Their deadline starts when the load needs them: just
 * before its scene appears, so the restore lands with the scene, and again afterwards for a load that
 * merged rather than replaced.
 */
export function settingsBesideOnce(url: string, load: UrlLoadContext) {
  let request: OptionalViewerSettingsRequest | undefined;
  const start = () => request ??= startOptionalDatasetViewerSettings(url, load.fetchImpl, true, load.signal);
  let settled: Promise<void> | undefined;
  const settle = () => settled ??= applyOptionalSettingsBeside(start(), load);
  return {
    start,
    beforeSceneCommit: () => {
      load.setUrlProgress({ percent: 90, message: 'Loading saved view settings...' });
      return settle();
    },
    settle,
  };
}

/**
 * A load starts with only its own splat request: the viewer URL's choice, None included, which its
 * commit applies. One left by the previous dataset would otherwise pick a same-named splat here. With
 * a scene open the request would apply to that scene, so the restore applies the URL's choice instead.
 */
export function requestSplatForLoad(shared: SharedViewerOverrides | null): void {
  const store = useReconstructionStore.getState();
  store.setRequestedSplatSourceId(store.loadedFiles ? null : shared?.config?.splat?.activeSourceId ?? null);
}
