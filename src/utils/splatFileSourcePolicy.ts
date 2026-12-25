import type { LoadedFiles, SplatFileSource } from '../types/colmap';
import { joinManifestUrlPath } from './urlUtils';

export function normalizeSplatSourceId(sourceId: string): string {
  return sourceId.replace(/\\/g, '/').replace(/^\/+/, '');
}

/**
 * Cycle to the next splat source id over ALL sources (including lazy ones that
 * are not downloaded yet), so cycling can reach every tile, not just the ones
 * already in memory.
 */
export function getNextSplatSourceId(
  sources: readonly SplatFileSource[],
  activeId: string | null
): string | null {
  if (sources.length <= 1) {
    return null;
  }
  const activeIndex = activeId ? sources.findIndex((source) => source.id === activeId) : -1;
  return sources[(activeIndex + 1) % sources.length].id;
}

/** Find a splat source by id, path, or downloaded file name. */
export function findSplatSourceById(
  loadedFiles: Pick<LoadedFiles, 'splatFileSources'> | null,
  sourceId: string
): SplatFileSource | undefined {
  const target = normalizeSplatSourceId(sourceId);
  return loadedFiles?.splatFileSources?.find((source) =>
    [source.id, source.path, source.file?.name].some(
      (id) => id !== undefined && normalizeSplatSourceId(id) === target
    )
  );
}

/**
 * Make `sourceId` the active splat, attaching its freshly-fetched `file`, and
 * offload the splat we are switching away from when it can be re-fetched (has a
 * url). Keeps non-re-fetchable (local) splats in memory. Returns updated files;
 * the renderer disposes the previous SplatMesh when splatFile changes.
 */
export function applyActiveSplatFile(
  loadedFiles: LoadedFiles,
  sourceId: string,
  file: File
): LoadedFiles {
  const previousActiveFile = loadedFiles.splatFile;
  const sources = (loadedFiles.splatFileSources ?? []).map((source) => {
    if (source.id === sourceId) {
      return { ...source, file };
    }
    if (source.file && source.file === previousActiveFile && source.url) {
      return { ...source, url: source.url, file: undefined };
    }
    return source;
  });
  const splatFiles = sources
    .map((source) => source.file)
    .filter((candidate): candidate is File => Boolean(candidate));

  return { ...loadedFiles, splatFileSources: sources, splatFile: file, splatFiles };
}

/**
 * Merge a discovered remote splat catalog into the loaded files so every tile is
 * listed as a source. Tiles already downloaded (by path) keep their `file`;
 * the rest become lazy sources with a `url` for on-demand fetching. Catalog
 * order is preserved. `splatFile` (the active tile) is left unchanged.
 */
export function mergeRemoteSplatCatalog(
  loadedFiles: LoadedFiles,
  catalog: ReadonlyArray<{ path: string; size: number; splatCount?: number | null }>,
  baseUrl: string
): LoadedFiles {
  const existingByPath = new Map(
    (loadedFiles.splatFileSources ?? []).map((source) => [normalizeSplatSourceId(source.path), source])
  );

  const sources: SplatFileSource[] = catalog.map((entry) => {
    const existing = existingByPath.get(normalizeSplatSourceId(entry.path));
    return {
      id: existing?.id ?? entry.path,
      path: entry.path,
      url: joinManifestUrlPath(baseUrl, entry.path),
      size: entry.size,
      file: existing?.file,
      // Preserve a previously known count when the incoming entry lacks one.
      splatCount: entry.splatCount ?? existing?.splatCount ?? null,
    };
  });

  // Preserve any existing sources not present in the catalog (e.g. local files).
  const catalogPaths = new Set(catalog.map((entry) => normalizeSplatSourceId(entry.path)));
  for (const source of loadedFiles.splatFileSources ?? []) {
    if (!catalogPaths.has(normalizeSplatSourceId(source.path))) {
      sources.push(source);
    }
  }

  const splatFiles = sources
    .map((source) => source.file)
    .filter((file): file is File => Boolean(file));

  return { ...loadedFiles, splatFileSources: sources, splatFiles };
}

/**
 * Deactivate the splat ("COLMAP only") - clears the active splat and offloads
 * its bytes when re-fetchable. The renderer disposes the SplatMesh when
 * splatFile becomes undefined.
 */
export function clearActiveSplatFile(loadedFiles: LoadedFiles): LoadedFiles {
  const previousActiveFile = loadedFiles.splatFile;
  if (!previousActiveFile) {
    return loadedFiles;
  }
  const sources = (loadedFiles.splatFileSources ?? []).map((source): SplatFileSource =>
    source.file && source.file === previousActiveFile && source.url
      ? { ...source, url: source.url, file: undefined }
      : source
  );
  const splatFiles = sources
    .map((source) => source.file)
    .filter((candidate): candidate is File => Boolean(candidate));

  return { ...loadedFiles, splatFileSources: sources, splatFile: undefined, splatFiles };
}

export function getLoadedFilesWithActiveSplatSource(
  loadedFiles: LoadedFiles,
  requestedSplatSourceId: string
): LoadedFiles {
  const target = normalizeSplatSourceId(requestedSplatSourceId);
  const splatFiles = getLoadedSplatFiles(loadedFiles);
  const sourceMatch = loadedFiles.splatFileSources?.find((source) => {
    const ids = [source.id, source.path, source.file?.name];
    return ids.some((id) => id !== undefined && normalizeSplatSourceId(id) === target);
  });
  const fallbackMatch = splatFiles.find((file) => normalizeSplatSourceId(file.name) === target);
  const nextSplatFile = sourceMatch?.file ?? fallbackMatch;

  if (!nextSplatFile || nextSplatFile === loadedFiles.splatFile) {
    return loadedFiles;
  }

  return {
    ...loadedFiles,
    splatFile: nextSplatFile,
  };
}

/**
 * Whether a loaded dataset carries any splat at all — an active splat file, a
 * bundled list, or a (possibly lazy/not-yet-downloaded) pickable source. A dataset
 * with only lazy sources still counts, since the user can activate one. Single
 * source of truth for both the load-time color-mode downgrade (reconstructionStore)
 * and hiding the point-cloud panel's splat color options, so the two can't drift.
 */
export function loadedFilesHaveSplatData(loadedFiles: LoadedFiles | null): boolean {
  if (!loadedFiles) {
    return false;
  }
  return Boolean(loadedFiles.splatFile)
    || (loadedFiles.splatFiles?.length ?? 0) > 0
    || (loadedFiles.splatFileSources?.length ?? 0) > 0;
}

/** A local file outside the catalog does not inherit a same-named remote tile's URL. */
export function getActiveSplatSource(loadedFiles: LoadedFiles | null): SplatFileSource | undefined {
  if (!loadedFiles?.splatFile) return undefined;
  const file = loadedFiles.splatFile;
  return loadedFiles.splatFileSources?.find(source => source.file === file)
    ?? { id: file.name, path: file.name, file };
}

export function getActiveSplatSourceId(loadedFiles: LoadedFiles | null): string | null {
  return getActiveSplatSource(loadedFiles)?.id ?? null;
}

/**
 * The splat a share link or a dataset load reads as the choice for the scene on screen: the one showing,
 * '' when None was chosen, or null for no choice. A splat list that timed out, a splat that failed and a
 * picker not answered yet are no choice, so a recipient keeps the dataset's own default.
 */
export function getShareActiveSplatSourceId(loadedFiles: LoadedFiles | null, noneChosen: boolean): string | null {
  if (!loadedFiles) return null;
  return getActiveSplatSourceId(loadedFiles) ?? (noneChosen ? '' : null);
}

/**
 * A reload re-reads the dataset's own files, which never contain remote (url-bearing) splat tiles,
 * and keeps the splat state on screen. Remote tiles carry over with any downloaded bytes. The splat
 * that was showing stays: a reloaded local source with its id or path (local files of the same path
 * win over a remote copy), or a carried remote tile. Nothing
 * showing stays nothing, even when the files contain splats; a splat that is no longer listed gives
 * way to the files' default.
 */
export function carryOverSplatState(
  current: LoadedFiles | null,
  reloaded: Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'>
): Pick<LoadedFiles, 'splatFile' | 'splatFiles' | 'splatFileSources'> {
  const reloadedSources = reloaded.splatFileSources ?? [];
  const reloadedPaths = new Set(reloadedSources.map((source) => normalizeSplatSourceId(source.path)));
  const carried = (current?.splatFileSources ?? []).filter((source) =>
    Boolean(source.url) && !reloadedPaths.has(normalizeSplatSourceId(source.path)));
  const splatFile = getSplatFileKeptOnReload(current, reloadedSources, carried, reloaded.splatFile);
  if (!carried.length && splatFile === reloaded.splatFile) {
    return reloaded;
  }
  const sources = [...reloadedSources, ...carried];
  return {
    splatFileSources: sources,
    splatFiles: sources.map((source) => source.file).filter((file): file is File => Boolean(file)),
    splatFile,
  };
}

function getSplatFileKeptOnReload(
  current: LoadedFiles | null,
  reloadedSources: SplatFileSource[],
  carried: readonly SplatFileSource[],
  defaultFile: File | undefined
): File | undefined {
  if (!current) return defaultFile;
  const activeId = getActiveSplatSourceId(current);
  if (activeId === null) return undefined;
  if (carried.some((source) => source.id === activeId)) return current.splatFile;
  return findSplatSourceById({ splatFileSources: reloadedSources }, activeId)?.file ?? defaultFile;
}

function getLoadedSplatFiles(loadedFiles: LoadedFiles): readonly File[] {
  return loadedFiles.splatFiles ?? (loadedFiles.splatFile ? [loadedFiles.splatFile] : []);
}
