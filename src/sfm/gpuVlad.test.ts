import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('gpuVlad.wgsl safety & compute invariants', () => {
  const wgsl = readFileSync(resolve(__dirname, 'gpuVlad.wgsl'), 'utf8');

  it('removes Naga-unsafe dynamic var<function> arrays', () => {
    expect(wgsl).not.toContain('var descLocal:');
    expect(wgsl).not.toContain('var bestI:');
    expect(wgsl).not.toContain('var bestS:');
  });

  it('defines tiled symmetric similarity SGEMM with upper-triangle skip and NaN guard', () => {
    expect(wgsl).toContain('fn computeSimSymmetric(');
    expect(wgsl).toContain('if (wgId.y > wgId.x)');
    expect(wgsl).toContain('let clean = select(0.0, acc, acc == acc);');
    expect(wgsl).toContain('simOut[col * n + row] = clean;');
  });

  it('defines GPU kmeansUpdateCentroids for single-submit Lloyd iterations', () => {
    expect(wgsl).toContain('fn kmeansUpdateCentroids(');
    expect(wgsl).toContain('kmCentroidsOut[base + d] = val;');
    expect(wgsl).toContain('kmCentroidNormsOut[w] = wgSum[0u];');
  });
});
