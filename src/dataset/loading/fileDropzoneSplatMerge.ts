import type { ClearAllOptions } from '../../cache';
import { classifyPlyFile, type PlyCloudKind } from '../../parsers';
import type { LoadedFiles, Reconstruction, SplatFileSource } from '../../types/colmap';
import type { UrlLoadProgress } from '../../types/manifest';
import type { PublishedViewerState } from '../../types/viewerConfig';
import type { ReconstructionSource } from '../../reconstruction/reconstructionService';
import { findSplatFileSources } from '../../utils/fileClassification';
import { classifyRegisteredPagedSplat } from '../../utils/splatPagingPolicy';
import { runPointCloudOnlyLoad } from './fileDropzonePointCloudOnly';
import { runSplatOnlyLoad } from './fileDropzoneSplatOnly';

type ClearCaches = (options?: ClearAllOptions) => void;
type ClassifyPlyFile = typeof classifyPlyFile;

export type PointCloudPlySource = SplatFileSource & {
  kind: 'point-cloud';
};

/** A splat dropped onto an open scene replaces only that scene's splat; a Reload rebuilds the scene instead. */
export function updateLoadedSplatFile(
  splatFile: File,
  splatFiles: File[],
  splatFileSources: SplatFileSource[],
  deps: {
    addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
    clearSplatPsnr?: () => void;
    getLoadedFiles: () => LoadedFiles | null;
    setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
    setUrlProgress: (progress: UrlLoadProgress | null) => void;
  },
  mapProgress: (localPercent: number) => number,
  log: (message: string) => void,
): boolean {
  const loadedFiles = deps.getLoadedFiles();
  if (!loadedFiles) {
    return false;
  }

  deps.clearSplatPsnr?.();
  deps.setLoadedFiles({
    ...loadedFiles,
    splatFile,
    splatFiles,
    splatFileSources,
  });
  deps.setUrlProgress({
    percent: mapProgress(100),
    message: 'Splat file updated',
    currentFile: splatFile.name,
  });
  deps.addNotification('info', `Updated splat file: ${splatFile.name}`, 4000);
  log(`[Splats] Updated splat file: ${splatFile.name}`);
  return true;
}

export function withoutSplatChoice(state: PublishedViewerState): PublishedViewerState {
  if (state.config.splat?.activeSourceId === undefined) return state;
  const splat = { ...state.config.splat };
  delete splat.activeSourceId;
  return { ...state, config: { ...state.config, splat } };
}

export function runNewSplatOnlyLoad(
  files: Map<string, File>,
  splatState: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>,
  deps: {
    clearSplatPsnr?: () => void;
    setDroppedFiles: (files: Map<string, File>) => void;
    setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
    setReconstruction: (reconstruction: Reconstruction) => void;
    setWasmReconstruction: (wasm: ReconstructionSource | null) => void;
    setUrlProgress: (progress: UrlLoadProgress | null) => void;
    resetView: () => void;
  },
  clearCaches: ClearCaches,
  mapProgress: (localPercent: number) => number,
  log: (message: string) => void,
): void {
  deps.setDroppedFiles(files);
  runSplatOnlyLoad({
    ...splatState,
    mapProgress,
    setUrlProgress: deps.setUrlProgress,
    setLoadedFiles: (loadedFiles) => { deps.setLoadedFiles(loadedFiles); deps.setWasmReconstruction(null); },
    clearSplatPsnr: deps.clearSplatPsnr,
    clearCaches,
    setReconstruction: deps.setReconstruction,
    resetView: deps.resetView,
    log,
  });
}

export async function runNewPointCloudOnlyLoad(
  files: Map<string, File>,
  pointCloudFile: File,
  deps: {
    addNotification: (type: 'info' | 'warning', message: string, duration?: number) => void;
    clearSplatPsnr?: () => void;
    showUntrackedPointCloud?: () => void;
    setDroppedFiles: (files: Map<string, File>) => void;
    setLoadedFiles: (files: LoadedFiles, options?: { noneChosen?: boolean }) => void;
    setReconstruction: (reconstruction: Reconstruction) => void;
    setWasmReconstruction: (wasm: ReconstructionSource | null) => void;
    setUrlProgress: (progress: UrlLoadProgress | null) => void;
    resetView: () => void;
  },
  clearCaches: ClearCaches,
  mapProgress: (localPercent: number) => number,
  log: (message: string) => void,
  signal?: AbortSignal,
  onSceneReplaced?: () => void,
  beforeCommit?: () => Promise<void>,
): Promise<void> {
  await runPointCloudOnlyLoad({
    signal,
    beforeCommit,
    pointCloudFile,
    mapProgress,
    setUrlProgress: deps.setUrlProgress,
    setLoadedFiles: (loadedFiles) => {
      onSceneReplaced?.();
      deps.setDroppedFiles(files);
      deps.setLoadedFiles(loadedFiles);
    },
    setWasmReconstruction: deps.setWasmReconstruction,
    clearSplatPsnr: deps.clearSplatPsnr,
    clearCaches,
    setReconstruction: deps.setReconstruction,
    resetView: deps.resetView,
    addNotification: deps.addNotification,
    log,
  });
  deps.showUntrackedPointCloud?.();
}

export async function splitSplatAndPointCloudPlySources(
  files: Map<string, File>,
  classify: ClassifyPlyFile,
  signal: AbortSignal,
  companion?: File,
): Promise<{
  splatFileSources: SplatFileSource[];
  pointCloudPlySources: PointCloudPlySource[];
}> {
  const candidateSources = findSplatFileSources(files);
  const splatFileSources: SplatFileSource[] = [];
  const pointCloudPlySources: PointCloudPlySource[] = [];

  for (const source of candidateSources) {
    signal.throwIfAborted();
    if (source.file && source.path.toLowerCase().endsWith('.ply')) {
      const kind: PlyCloudKind = source.file === companion ? 'point-cloud' : await classify(source.file);
      if (kind === 'point-cloud') {
        pointCloudPlySources.push({ ...source, kind });
        continue;
      }
    }
    if (source.file) await classifyRegisteredPagedSplat(source.file, signal);
    splatFileSources.push(source);
  }

  return { splatFileSources, pointCloudPlySources };
}
