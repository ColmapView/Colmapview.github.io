import { describe, expect, it } from 'vitest';
import type { Point3D } from '../types/colmap';
import {
  ERROR_BINS,
  PSNR_HISTOGRAM_BIN_COUNT,
  TRACK_LENGTH_BINS,
  computeHistogramFromMap,
  computeHistogramFromPsnrMetrics,
  computeHistogramFromSsimMetrics,
  computeHistogramFromWasm,
  computeMeanPsnrFromMetrics,
  computeMeanSsimFromMetrics,
  countsToHistogramBins,
  getHistogramBinIndex,
} from './histogram';

function point(id: number, error: number, trackLength: number): Point3D {
  const xyz: [number, number, number] = [0, 0, 0];
  const rgb: [number, number, number] = [255, 255, 255];

  return {
    point3DId: BigInt(id),
    xyz,
    rgb,
    error,
    track: Array.from({ length: trackLength }, (_, index) => ({
      imageId: index + 1,
      point2DIdx: index,
    })),
  };
}

function binCount(bins: Array<{ label: string; count: number }>, label: string): number {
  return bins.find((bin) => bin.label === label)?.count ?? 0;
}

function binPercentage(bins: Array<{ label: string; percentage: number }>, label: string): number {
  return bins.find((bin) => bin.label === label)?.percentage ?? 0;
}

describe('histogram calculations', () => {
  it('computes mean PSNR from finite metric maps', () => {
    expect(computeMeanPsnrFromMetrics(new Map([[1, { psnr: 28 }], [2, { psnr: 32 }]]))).toBe(30);
    expect(computeMeanPsnrFromMetrics(new Map([[1, { psnr: NaN }]]))).toBeNull();
  });

  it('computes SSIM histograms from finite metrics', () => {
    const metrics = new Map([
      [1, { psnr: 20, ssim: 0.8 }],
      [2, { psnr: 21, ssim: 0.9 }],
      [3, { psnr: 22, ssim: 1 }],
      [4, { psnr: 23 }],
      [5, { psnr: 24, ssim: NaN }],
    ]);

    const histogram = computeHistogramFromSsimMetrics(metrics);

    expect(histogram.total).toBe(3);
    expect(histogram.mean).toBeCloseTo(0.9);
    expect(histogram.bins).toHaveLength(PSNR_HISTOGRAM_BIN_COUNT);
    expect(binCount(histogram.bins, '0.80')).toBe(1);
    expect(binCount(histogram.bins, '0.90')).toBe(1);
    expect(binCount(histogram.bins, '0.98')).toBe(1);
    expect(computeMeanSsimFromMetrics(metrics)).toBeCloseTo(0.9);
  });

  it('uses exclusive upper bounds when assigning values to bins', () => {
    expect(getHistogramBinIndex(2, TRACK_LENGTH_BINS)).toBe(0);
    expect(getHistogramBinIndex(3, TRACK_LENGTH_BINS)).toBe(1);
    expect(getHistogramBinIndex(21, TRACK_LENGTH_BINS)).toBe(11);
    expect(getHistogramBinIndex(-1, TRACK_LENGTH_BINS)).toBe(-1);

    expect(getHistogramBinIndex(0.25, ERROR_BINS)).toBe(1);
    expect(getHistogramBinIndex(5, ERROR_BINS)).toBe(11);
  });

  it('converts bin counts to percentages', () => {
    expect(countsToHistogramBins([1, 3], [
      { label: 'a', min: 0, max: 1 },
      { label: 'b', min: 1, max: 2 },
    ], 4)).toEqual([
      { label: 'a', count: 1, percentage: 25 },
      { label: 'b', count: 3, percentage: 75 },
    ]);
  });

  it('computes track-length histograms from WASM arrays', () => {
    const wasmSource: Parameters<typeof computeHistogramFromWasm>[0] = {
      getTrackLengths: () => new Uint32Array([2, 3, 3, 21]),
      getErrors: () => new Float32Array([0.1]),
    };

    const histogram = computeHistogramFromWasm(wasmSource, 'trackLength');

    expect(histogram.total).toBe(4);
    expect(histogram.mean).toBe(7.25);
    expect(binCount(histogram.bins, '2')).toBe(1);
    expect(binCount(histogram.bins, '3')).toBe(2);
    expect(binCount(histogram.bins, '21+')).toBe(1);
    expect(binPercentage(histogram.bins, '3')).toBe(50);
  });

  it('computes reprojection error histograms from point maps', () => {
    const points = new Map([
      [BigInt(1), point(1, 0.2, 2)],
      [BigInt(2), point(2, 0.5, 3)],
      [BigInt(3), point(3, 5.5, 4)],
    ]);

    const histogram = computeHistogramFromMap(points, 'error');

    expect(histogram.total).toBe(3);
    expect(histogram.mean).toBeCloseTo(2.0667, 4);
    expect(binCount(histogram.bins, '0-.25')).toBe(1);
    expect(binCount(histogram.bins, '.5-.75')).toBe(1);
    expect(binCount(histogram.bins, '5+')).toBe(1);
  });

  it('returns an empty histogram when the selected WASM array is unavailable', () => {
    const wasmSource: Parameters<typeof computeHistogramFromWasm>[0] = {
      getTrackLengths: () => null,
      getErrors: () => null,
    };

    const histogram = computeHistogramFromWasm(wasmSource, 'error');

    expect(histogram.total).toBe(0);
    expect(histogram.mean).toBe(0);
    expect(histogram.bins.every((bin) => bin.count === 0 && bin.percentage === 0)).toBe(true);
  });

  it('computes PSNR histograms as 10 dynamic min-max bins', () => {
    const metrics = new Map([
      [1, { psnr: 8 }],
      [2, { psnr: 18 }],
      [3, { psnr: 31 }],
      [4, { psnr: 42 }],
      [5, { psnr: NaN }],
      [6, { psnr: Infinity }],
    ]);

    const histogram = computeHistogramFromPsnrMetrics(metrics);

    expect(histogram.total).toBe(5);
    expect(histogram.mean).toBeCloseTo(39.8, 4);
    expect(histogram.bins).toHaveLength(PSNR_HISTOGRAM_BIN_COUNT);
    expect(histogram.bins.map((bin) => bin.label)).toEqual([
      '8',
      '17',
      '26',
      '36',
      '45',
      '54',
      '63',
      '72',
      '82',
      '91',
    ]);
    expect(binCount(histogram.bins, '8')).toBe(1);
    expect(binCount(histogram.bins, '17')).toBe(1);
    expect(binCount(histogram.bins, '26')).toBe(1);
    expect(binCount(histogram.bins, '36')).toBe(1);
    expect(binCount(histogram.bins, '91')).toBe(1);
  });

  it('excludes negative sentinel and non-finite errors from error histogram mean and total', () => {
    const errors = new Float32Array(2002);
    errors.fill(-1, 0, 1000);
    errors.fill(1.0, 1000, 2000);
    errors[2000] = NaN;
    errors[2001] = Infinity;
    const wasmSource: Parameters<typeof computeHistogramFromWasm>[0] = {
      getTrackLengths: () => new Uint32Array(0),
      getErrors: () => errors,
    };

    const histogram = computeHistogramFromWasm(wasmSource, 'error');

    expect(histogram.total).toBe(1000);
    expect(histogram.mean).toBe(1.0);
    expect(binCount(histogram.bins, '1-1.25')).toBe(1000);
    expect(binPercentage(histogram.bins, '1-1.25')).toBe(100);
  });

  it('filters trackLength < 2 so sum(bins.count) === total', () => {
    const wasmSource: Parameters<typeof computeHistogramFromWasm>[0] = {
      getTrackLengths: () => new Uint32Array([0, 1, 2, 3, 3]),
      getErrors: () => new Float32Array(0),
    };
    const wasmHist = computeHistogramFromWasm(wasmSource, 'trackLength');
    expect(wasmHist.total).toBe(3);
    expect(wasmHist.bins.reduce((s, b) => s + b.count, 0)).toBe(wasmHist.total);
    expect(wasmHist.mean).toBeCloseTo((2 + 3 + 3) / 3, 6);

    const map = new Map([
      [1n, point(1, 0.5, 0)],
      [2n, point(2, 0.5, 1)],
      [3n, point(3, 0.5, 2)],
      [4n, point(4, 0.5, 4)],
    ]);
    const mapHist = computeHistogramFromMap(map, 'trackLength');
    expect(mapHist.total).toBe(2);
    expect(mapHist.bins.reduce((s, b) => s + b.count, 0)).toBe(mapHist.total);
    expect(mapHist.mean).toBe(3);
  });

  it('clamps constant-value SSIM histogram bins within [-1, 1]', () => {
    const metrics = new Map([
      [1, { psnr: 30, ssim: 1.0 }],
      [2, { psnr: 32, ssim: 1.0 }],
    ]);
    const histogram = computeHistogramFromSsimMetrics(metrics);
    expect(histogram.total).toBe(2);
    for (const bin of histogram.bins) {
      const edge = Number(bin.label);
      expect(edge).toBeGreaterThanOrEqual(-1);
      expect(edge).toBeLessThanOrEqual(1);
    }
  });
});
