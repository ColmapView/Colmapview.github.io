import type { PendingVideoEntry } from '../../../store/core/sceneLayers';
import type { VfsPath } from '../../../vfs/types';

export function getPendingVideoDisplayLabels(pendingVideos: readonly PendingVideoEntry[]): Map<VfsPath, string> {
  const nameCounts = new Map<string, number>();
  for (const video of pendingVideos) {
    nameCounts.set(video.name, (nameCounts.get(video.name) ?? 0) + 1);
  }
  const labels = new Map<VfsPath, string>();
  for (const video of pendingVideos) {
    const hasCollision = (nameCounts.get(video.name) ?? 0) > 1;
    labels.set(video.path, hasCollision ? video.path : video.name);
  }
  return labels;
}
