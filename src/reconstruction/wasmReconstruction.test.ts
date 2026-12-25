import { describe, expect, it, vi } from 'vitest';
import { writeImagesBinary } from '../parsers/colmapBinaryWriters';
import * as lazyImageFile from '../parsers/lazyImageFile';
import { buildImage, buildPoint2D } from '../test/builders';
import { WasmReconstructionWrapper } from './wasmReconstruction';
import type { WasmReconstruction } from '../wasm/types';

function createMockWrapper(overrides: Partial<WasmReconstruction> = {}) {
  const reconstruction: WasmReconstruction = {
    parsePoints3D: vi.fn(() => true),
    parseImages: vi.fn(() => true),
    parseImagesLite: vi.fn(() => true),
    parseImagesLazy: vi.fn(() => true),
    parseCameras: vi.fn(() => true),
    parseRigs: vi.fn(() => true),
    parseFrames: vi.fn(() => true),
    loadImagePoints2DFromBuffer: vi.fn(() => null),
    isLazyMode: vi.fn(() => true),
    getPointCount: vi.fn(() => 0),
    getImageCount: vi.fn(() => 0),
    getCameraCount: vi.fn(() => 0),
    getRigCount: vi.fn(() => 0),
    getFrameCount: vi.fn(() => 0),
    getPositions: vi.fn(() => null),
    getColors: vi.fn(() => null),
    getErrors: vi.fn(() => null),
    getTrackLengths: vi.fn(() => null),
    getImageQuaternions: vi.fn(() => null),
    getImageTranslations: vi.fn(() => null),
    getTrackOffsets: vi.fn(() => null),
    getTrackImageIds: vi.fn(() => null),
    getTrackPoint2DIdxs: vi.fn(() => null),
    getPoint3DIds: vi.fn(() => null),
    getPoints2DXY: vi.fn(() => null),
    getPoints2DPoint3DIds: vi.fn(() => null),
    getPoints2DOffsets: vi.fn(() => null),
    getNumPoints2DPerImage: vi.fn(() => null),
    getImagePoints2D: vi.fn(() => null),
    getCameraInfo: vi.fn(() => null),
    getImageInfo: vi.fn(() => null),
    getAllCameras: vi.fn(() => ({})),
    getAllImageInfos: vi.fn(() => []),
    getRig: vi.fn(() => null),
    getFrame: vi.fn(() => null),
    getAllRigs: vi.fn(() => ({})),
    getAllFrames: vi.fn(() => ({})),
    hasRigData: vi.fn(() => false),
    getBoundingBox: vi.fn(() => ({ minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 })),
    getStats: vi.fn(() => ({
      numPoints: 0,
      numImages: 0,
      numCameras: 0,
      totalObservations: 0,
      meanTrackLength: 0,
      meanReprojectionError: 0,
      boundingBox: { minX: 0, minY: 0, minZ: 0, maxX: 0, maxY: 0, maxZ: 0 },
    })),
    clear: vi.fn(),
    delete: vi.fn(),
    ...overrides,
  };
  const wrapper = new WasmReconstructionWrapper();
  (wrapper as unknown as { reconstruction: WasmReconstruction }).reconstruction = reconstruction;
  return { wrapper, reconstruction };
}

describe('WasmReconstructionWrapper JS imagesBuffer indexing', () => {
  it('indexes imagesBuffer once and serves float64 xy and unsigned uint64 IDs without calling Embind', () => {
    const highId = 0x8000000000000001n;
    const preciseX = 123.123456789;
    const preciseY = 456.987654321;
    const buffer = writeImagesBinary(new Map([
      [1, buildImage({
        imageId: 1,
        points2D: [
          buildPoint2D({ xy: [preciseX, preciseY], point3DId: highId }),
          buildPoint2D({ xy: [10, 20], point3DId: -1n }),
        ],
      })],
      [2, buildImage({
        imageId: 2,
        points2D: [buildPoint2D({ xy: [3, 4], point3DId: 42n })],
      })],
    ]));

    const indexSpy = vi.spyOn(lazyImageFile, 'indexImageBuffer');
    const { wrapper, reconstruction } = createMockWrapper();
    expect(wrapper.parseImagesLazy(buffer)).toBe(true);

    const points1 = wrapper.getImagePoints2DArray(1);
    const points2 = wrapper.getImagePoints2DArray(2);
    const data1 = wrapper.loadImagePoints2D(1);

    expect(indexSpy).toHaveBeenCalledTimes(1);
    expect(reconstruction.loadImagePoints2DFromBuffer).not.toHaveBeenCalled();
    expect(points1).toEqual([
      { xy: [preciseX, preciseY], point3DId: highId },
      { xy: [10, 20], point3DId: -1n },
    ]);
    expect(points1[0].xy[0]).not.toBe(Math.fround(preciseX));
    expect(points2).toEqual([{ xy: [3, 4], point3DId: 42n }]);
    expect(data1?.count).toBe(2);
    expect(wrapper.getImagePoints2DArray(999)).toEqual([]);
    expect(wrapper.loadImagePoints2D(999)).toBeNull();

    indexSpy.mockRestore();
  });

  it('invalidates the JS index when imagesBuffer is replaced, cleared, or disposed', () => {
    const bufferA = writeImagesBinary(new Map([
      [1, buildImage({ imageId: 1, points2D: [buildPoint2D({ xy: [1, 2], point3DId: 10n })] })],
    ]));
    const bufferB = writeImagesBinary(new Map([
      [1, buildImage({ imageId: 1, points2D: [buildPoint2D({ xy: [3, 4], point3DId: 20n })] })],
    ]));

    const { wrapper } = createMockWrapper();
    wrapper.parseImagesLazy(bufferA);
    expect(wrapper.getImagePoints2DArray(1)).toEqual([{ xy: [1, 2], point3DId: 10n }]);

    wrapper.parseImagesLazy(bufferB);
    expect(wrapper.getImagePoints2DArray(1)).toEqual([{ xy: [3, 4], point3DId: 20n }]);

    wrapper.clear();
    expect(wrapper.loadImagePoints2D(1)).toBeNull();
    expect(wrapper.getImagePoints2DArray(1)).toEqual([]);

    wrapper.parseImagesLazy(bufferA);
    expect(wrapper.getImagePoints2DArray(1)).toEqual([{ xy: [1, 2], point3DId: 10n }]);
    wrapper.dispose();
    expect(wrapper.loadImagePoints2D(1)).toBeNull();
    expect(wrapper.getImagePoints2DArray(1)).toEqual([]);
  });
});
