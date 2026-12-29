import { computeMeanReprojectionError } from '../commit';
import type { SfmCameraDims } from '../previewChannel';
import type { SfmProgress, SfmSolvedCamera, SfmSolvedPoint, SfmStage } from '../types';
import { keystoneModelToColmap } from '../keystone/cameraModels';
import type { KeystonePackedPoints, KeystoneProgress, KeystoneSerializedCamera } from '../keystone/types';

export function mapKeystonePhase(phase: KeystoneProgress['phase']): SfmStage {
  switch (phase) {
    case 'features':
      return 'detecting';
    case 'matching':
      return 'matching';
    case 'correspondences':
      return 'selecting-pairs';
    case 'triangulation':
    case 'registration':
      return 'reconstructing';
    case 'refinement':
      return 'optimizing';
    case 'finalize':
      return 'finalizing';
  }
}

export function mapKeystoneProgress(progress: KeystoneProgress): SfmProgress {
  const clamped = Number.isFinite(progress.progress) ? Math.min(1, Math.max(0, progress.progress)) : 0;
  const label = progress.totalRounds > 1
    ? `Keystone (${progress.round}/${progress.totalRounds}): ${progress.message}`
    : `Keystone: ${progress.message}`;
  return {
    stage: mapKeystonePhase(progress.phase),
    label,
    completed: Math.round(clamped * 100),
    total: 100,
    registeredCameras: progress.registeredCameras,
    sparsePoints: progress.pointCount,
  };
}

export function mapKeystonePoints(
  points: KeystonePackedPoints,
  solvedCameras: readonly SfmSolvedCamera[],
): SfmSolvedPoint[] {
  const precomputedErrors = points.errors;
  const camByUuid = precomputedErrors ? null : new Map(solvedCameras.map((c) => [c.uuid, c]));
  const count = points.vcount.length;
  const out: SfmSolvedPoint[] = new Array(count);
  let slot = 0;
  for (let i = 0; i < count; i++) {
    const viewCount = points.vcount[i];
    const views: SfmSolvedPoint['views'][number][] = new Array(viewCount);
    for (let v = 0; v < viewCount; v++) {
      const s = slot++;
      views[v] = {
        uuid: points.viewUuids[points.vcam[s]] ?? '',
        featureIdx: points.vkp[s],
        x: points.vx ? points.vx[s] : Number.NaN,
        y: points.vy ? points.vy[s] : Number.NaN,
      };
    }
    const hasColor = points.col !== null && (!points.colorMask || points.colorMask[i] === 1);
    const rgb: readonly [number, number, number] = hasColor && points.col
      ? [points.col[i * 3], points.col[i * 3 + 1], points.col[i * 3 + 2]]
      : [200, 200, 200];
    const xyz: readonly [number, number, number] = [points.pos[i * 3], points.pos[i * 3 + 1], points.pos[i * 3 + 2]];
    out[i] = {
      xyz,
      rgb,
      error: precomputedErrors
        ? precomputedErrors[i]
        : computeMeanReprojectionError(xyz, views, camByUuid!, undefined, undefined, true),
      views,
    };
  }
  return out;
}

export function mapKeystoneCamera(
  cam: KeystoneSerializedCamera,
  dimsByUuid: ReadonlyMap<string, SfmCameraDims>,
): SfmSolvedCamera {
  const dims = dimsByUuid.get(cam.uuid);
  const camW = typeof cam.width === 'number' && Number.isFinite(cam.width) && cam.width > 0 ? Math.round(cam.width) : 0;
  const camH = typeof cam.height === 'number' && Number.isFinite(cam.height) && cam.height > 0 ? Math.round(cam.height) : 0;
  const width = camW > 0 ? camW : dims && dims.width > 0 ? dims.width : Math.round(cam.K.cx * 2 + 1);
  const height = camH > 0 ? camH : dims && dims.height > 0 ? dims.height : Math.round(cam.K.cy * 2 + 1);
  return {
    uuid: cam.uuid,
    width,
    height,
    R: cam.R,
    t: cam.t,
    K: cam.K,
    distortion: cam.distortion ?? null,
    ...(cam.groupKey !== undefined ? { groupKey: cam.groupKey } : {}),
    ...(cam.modelKind !== undefined ? { originalColmapModel: keystoneModelToColmap(cam.modelKind) } : {}),
  };
}
