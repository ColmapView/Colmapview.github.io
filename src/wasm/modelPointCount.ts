export type ModelPointCountSource =
  | { readonly pointCount: number }
  | {
      readonly pointCount: number;
      readonly paged: boolean;
      readonly reconstruction: { readonly globalStats: { readonly totalPoints: number } };
    };

/** Render columns may be just a preview. Never use this total to index them. */
export function getModelPointCount(source: ModelPointCountSource): number {
  return 'paged' in source && source.paged
    ? source.reconstruction.globalStats.totalPoints
    : source.pointCount;
}
