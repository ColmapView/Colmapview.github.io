import type { SceneBudget } from '../paging/policy';
import type { SpatialView } from '../paging/spatial';

export type SplatPageBudget = Pick<SceneBudget, 'cacheBytes' | 'splatLimit'>;

// A dedicated worker serves one file and one outstanding view at a time.
export type SplatReadRequest = SpatialView & { type: 'read'; file?: File; budget?: SplatPageBudget };
export type PagedSplatRequest = SplatReadRequest | { type: 'dispose' };
export type SplatReadResult = { type: 'page'; page: File | null } | { type: 'unchanged' };
export type PagedSplatResponse = SplatReadResult
  | { type: 'preview'; page: File }
  | { type: 'disposed' }
  | { type: 'error'; message: string };
