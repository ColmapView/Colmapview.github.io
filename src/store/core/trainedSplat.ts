import type { LoadedFiles, SplatFileSource } from '../../types/colmap';
import type { Sim3d, Sim3dEuler } from '../../types/sim3d';
import { composeSim3d, createSim3dFromEuler, inverseSim3d, isIdentityEuler, sim3dToEuler } from '../../utils/sim3dTransforms';
import { applyActiveSplatFile } from '../../utils/splatFileSourcePolicy';

// A trained PLY already includes all edits baked into its input reconstruction. Keep
// the correction with its bytes, not the scene: the original tiles still need those edits.
const sourceFromTraining = new WeakMap<File, Sim3d>();

export function getSplatFileTransform(file: File | undefined, applied: Sim3dEuler): Sim3dEuler {
  const correction = file && sourceFromTraining.get(file);
  return correction ? sim3dToEuler(composeSim3d(createSim3dFromEuler(applied), correction)) : applied;
}

function localSource(file: File): SplatFileSource {
  return { id: file.name, path: file.name, size: file.size, file };
}

export function withTrainedSplat(
  files: LoadedFiles,
  file: File,
  splatCount: number | undefined,
  applied: Sim3dEuler,
): LoadedFiles {
  if (!isIdentityEuler(applied)) sourceFromTraining.set(file, inverseSim3d(createSim3dFromEuler(applied)));

  // Some scenes have local files but no picker catalog. Promote those files before
  // activation, which rebuilds the available files from the sources and evicts remote bytes.
  const sources = files.splatFileSources?.length ? [...files.splatFileSources] : (files.splatFiles ?? []).map(localSource);
  if (files.splatFile && !sources.some(source => source.file === files.splatFile)) {
    sources.push(localSource(files.splatFile));
  }
  sources.push({ ...localSource(file), splatCount });
  return applyActiveSplatFile({ ...files, splatFileSources: sources }, file.name, file);
}
