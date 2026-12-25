import type { PublishedViewerState } from '../types/viewerConfig';

type ViewerSettingsResolver = (
  files: Map<string, File>,
  bound?: PublishedViewerState | null,
) => Promise<PublishedViewerState | null>;

let resolver: ViewerSettingsResolver | null = null;

export function registerDatasetViewerSettingsResolver(next: ViewerSettingsResolver | null): void {
  resolver = next;
}

export async function resolveRegisteredDatasetViewerSettings(
  files: Map<string, File>,
  bound?: PublishedViewerState | null,
): Promise<PublishedViewerState | null> {
  return resolver ? resolver(files, bound) : (bound ?? null);
}
