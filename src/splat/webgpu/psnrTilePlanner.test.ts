import { describe, expect, it } from 'vitest';
import { buildCamera } from '../../test/builders';
import { CameraModelId } from '../../types/colmap';
import {
  SSIM_APRON_RADIUS,
  assertMetricBitmapSizeMatchesCamera,
  assertMetricMaskBitmapSizeMatchesCamera,
  assertMetricRenderSizeMatchesCamera,
  assertPinholeCamera,
  assertTiledOverflowSupported,
  createAxisTiles,
  createPsnrTiles,
  fitsSingleTexture,
} from './psnrTilePlanner';

describe('psnrTilePlanner', () => {
  it('partitions axes with SSIM_APRON_RADIUS = 5 and disjoint eval regions covering fullSize', () => {
    expect(SSIM_APRON_RADIUS).toBe(5);
    const slices = createAxisTiles(100, 32);
    expect(slices.length).toBeGreaterThan(1);
    let covered = 0;
    for (const s of slices) {
      expect(s.size).toBeLessThanOrEqual(32);
      expect(s.origin).toBeGreaterThanOrEqual(0);
      expect(s.origin + s.size).toBeLessThanOrEqual(100);
      expect(s.origin + s.evalOffset).toBe(covered);
      covered += s.evalSize;
    }
    expect(covered).toBe(100);
  });

  it('rejects maxDim smaller than 2 * SSIM_APRON_RADIUS + 1', () => {
    expect(() => createAxisTiles(100, 10)).toThrow(/maxTextureDimension2D >= 11/);
  });

  it('builds 2D tiles matching full image area', () => {
    const tiles = createPsnrTiles(50, 40, 24);
    expect(tiles.length).toBeGreaterThanOrEqual(4);
    const evalArea = tiles.reduce((sum, t) => sum + t.evalWidth * t.evalHeight, 0);
    expect(evalArea).toBe(50 * 40);
  });

  it('validates camera models, sizes, and tiled overflow preconditions', () => {
    const pinhole = buildCamera({ modelId: CameraModelId.PINHOLE, width: 64, height: 48 });
    expect(() => assertPinholeCamera(pinhole)).not.toThrow();
    expect(() => assertPinholeCamera(buildCamera({ modelId: CameraModelId.OPENCV }))).toThrow(/undistorted pinhole/);
    expect(() => assertMetricRenderSizeMatchesCamera({ camera: pinhole, width: 32, height: 48, imageName: 'a.png' })).toThrow();
    expect(() => assertMetricBitmapSizeMatchesCamera({ camera: pinhole, sourceWidth: 32, sourceHeight: 48, imageName: 'a.png' })).toThrow();
    expect(() => assertMetricMaskBitmapSizeMatchesCamera({ camera: pinhole, sourceWidth: 64, sourceHeight: 24, imageName: 'a.png' })).toThrow();
    expect(fitsSingleTexture(64, 64, 48, 64, 48)).toBe(true);
    expect(fitsSingleTexture(64, 65, 48, 65, 48)).toBe(false);
    expect(() => assertTiledOverflowSupported({ maxTextureDimension2D: 64, sourceWidth: 100, sourceHeight: 100, targetWidth: 80, targetHeight: 100 })).toThrow();
  });
});
