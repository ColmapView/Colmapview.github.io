/** Random-access source ordinal shared by floor/geometry previews, thinning
 * and motion draws. Disjoint strata preserve source order and both endpoints.
 * Multiplicative hashing breaks fixed-stride aliasing on interleaved surfaces. */
export function previewOrdinal(index: number, totalPoints: number, previewCount: number): number {
  if (totalPoints <= previewCount || index === 0) return index;
  if (index === previewCount - 1) return totalPoints - 1;
  const step = (totalPoints - 1) / (previewCount - 1);
  const start = Math.ceil((index - 0.5) * step);
  const end = Math.ceil((index + 0.5) * step);
  const jitter = Math.imul(index ^ (index >>> 8), 0x9e3779b1) >>> 0;
  return start + Math.floor(jitter / 2 ** 32 * (end - start));
}
