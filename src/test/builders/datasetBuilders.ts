import type { DatasetState } from '../../dataset/media/types';

export function buildDatasetState(overrides: Partial<DatasetState> = {}): DatasetState {
  return {
    sourceType: null,
    imageUrlBase: null,
    maskUrlBase: null,
    imageNameToUrl: null,
    loadedFiles: null,
    ...overrides,
  };
}
