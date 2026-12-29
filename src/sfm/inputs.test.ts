import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEntry, MediaLayer } from '../store/core/sceneLayers';
import type { VfsPath, WritableVfsOverlay } from '../vfs/types';
import type { SfmProgress, SfmSettings } from './types';

const mockExtractMetadata = vi.fn();
const mockSensorGroupOf = vi.fn();
const mockSensorFromExif = vi.fn();

vi.mock('websfm-core/metadata', () => ({
  extractMetadata: (...args: unknown[]) => mockExtractMetadata(...args),
}));

vi.mock('websfm-core/sensor', () => ({
  sensorGroupOf: (...args: unknown[]) => mockSensorGroupOf(...args),
  sensorFromExif: (...args: unknown[]) => mockSensorFromExif(...args),
}));

import {
  createSfmBlobHandoffCache,
  prepareSfmMediaMetadata,
  probePngExifContainer,
  probeWebpExifContainer,
  SFM_MAX_PHOTO_BYTES,
  SFM_REMOTE_CONCURRENCY,
} from './inputs';

function makeSettings(overrides: Partial<SfmSettings> = {}): SfmSettings {
  return {
    maxImageSize: 1600,
    pairing: 'auto',
    lensModel: 'radial',
    cameraGrouping: 'auto',
    ...overrides,
  };
}

function makeMediaLayer(entries: MediaEntry[]): MediaLayer {
  const map = new Map<VfsPath, MediaEntry>();
  const order: VfsPath[] = [];
  for (const entry of entries) {
    map.set(entry.path, entry);
    order.push(entry.path);
  }
  return {
    entries: map,
    order,
    hasMasks: entries.some((entry) => entry.mask !== undefined),
    pendingVideos: [],
  };
}

function makeEntry(name: string, overrides: Partial<MediaEntry> = {}): MediaEntry {
  const path = `images/${name}` as VfsPath;
  return {
    path,
    registeredName: name,
    orientation: 1,
    width: 1000,
    height: 800,
    sourceKind: 'photo',
    registrationStatus: 'unposed',
    ...overrides,
  };
}

function makeFakeOverlay(): WritableVfsOverlay {
  return {
    id: 'test-overlay',
    kind: 'overlay',
    readonly: false,
    enumerable: true,
    opfsDirectoryName: null,
    list: async () => [],
    stat: async () => null,
    readFile: async () => null,
    readRange: async () => null,
    openSeekableFile: async () => null,
    write: async (path) => ({ path, size: 0, kind: 'file' }),
    remove: async () => {},
    removePrefix: async () => {},
    dispose: async () => {},
  };
}

function makeFile(name: string, size = 16): File {
  return new File([new Uint8Array(size)], name, { type: 'image/jpeg' });
}

describe('prepareSfmMediaMetadata', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExtractMetadata.mockImplementation(async (_file: File, _url: string, dims: { width: number; height: number } | null) => ({
      width: dims?.width ?? null,
      height: dims?.height ?? null,
      make: 'Sony',
      model: 'A7IV',
      focalLength: 24,
      gpsLat: null,
      gpsLon: null,
    }));
    mockSensorGroupOf.mockImplementation((meta: { make?: string; model?: string; width?: number; height?: number }) => ({
      key: `${meta.make ?? ''}|${meta.model ?? ''}|${meta.width}x${meta.height}`,
      roll: null,
    }));
    mockSensorFromExif.mockImplementation((meta: { width?: number; height?: number; focalLength?: number }) => ({
      label: 'Sony A7IV',
      width: meta.width ?? null,
      height: meta.height ?? null,
      focal: meta.focalLength ?? null,
    }));
  });

  it('skips deleted media entries and reports normalizing progress', async () => {
    const entries = [
      makeEntry('a.jpg'),
      makeEntry('deleted.jpg', { deleted: true }),
      makeEntry('b.jpg', {
        mask: { kind: 'file', path: 'masks/b.png' as VfsPath, role: 'validity', invert: false },
      }),
    ];
    const files = new Map<string, File>([
      ['a.jpg', makeFile('a.jpg')],
      ['b.jpg', makeFile('b.jpg')],
    ]);
    const getOriginalImage = vi.fn(async (name: string) => files.get(name) ?? null);
    const progressEvents: SfmProgress[] = [];

    const result = await prepareSfmMediaMetadata(
      makeMediaLayer(entries),
      { getOriginalImage, getSourceType: () => 'local' },
      makeFakeOverlay(),
      makeSettings(),
      {
        createUuid: (_entry, idx) => `u-${idx}`,
        readMetadata: async () => ({ size: { width: 1000, height: 800 }, orientation: 1 }),
        onProgress: (p) => progressEvents.push(p),
      },
    );

    expect(result.photos).toHaveLength(2);
    expect(result.photos.map((p) => p.registeredName)).toEqual(['a.jpg', 'b.jpg']);
    expect(result.photos[0].hasMask).toBe(false);
    expect(result.photos[1].hasMask).toBe(true);
    expect(result.photos[1].mask?.role).toBe('validity');
    expect(getOriginalImage).toHaveBeenCalledTimes(2);
    expect(getOriginalImage).not.toHaveBeenCalledWith('deleted.jpg', expect.anything());
    expect(result.uuidToPath.get('u-0')).toBe('images/a.jpg');
    expect(result.pathToUuid.get('images/b.jpg' as VfsPath)).toBe('u-1');
    expect(progressEvents[0]).toMatchObject({ stage: 'normalizing', completed: 0, total: 2 });
    expect(progressEvents[progressEvents.length - 1]).toMatchObject({ stage: 'normalizing', completed: 2, total: 2 });
  });

  it('bounds concurrency to SFM_REMOTE_CONCURRENCY for remote url sources', async () => {
    const entries = Array.from({ length: 7 }, (_, i) => makeEntry(`img_${i}.jpg`));
    let active = 0;
    let peak = 0;

    const result = await prepareSfmMediaMetadata(
      makeMediaLayer(entries),
      {
        getSourceType: () => 'url',
        getOriginalImage: async (name) => {
          active += 1;
          peak = Math.max(peak, active);
          await new Promise((resolve) => setTimeout(resolve, 10));
          active -= 1;
          return makeFile(name);
        },
      },
      makeFakeOverlay(),
      makeSettings(),
      {
        createUuid: (_entry, idx) => `u-${idx}`,
        readMetadata: async () => ({ size: { width: 800, height: 600 }, orientation: 1 }),
      },
    );

    expect(result.photos).toHaveLength(7);
    expect(peak).toBeLessThanOrEqual(SFM_REMOTE_CONCURRENCY);
    expect(peak).toBeGreaterThan(1);
  });

  it('rejects photos exceeding SFM_MAX_PHOTO_BYTES', async () => {
    const hugeFile = {
      name: 'huge.jpg',
      size: SFM_MAX_PHOTO_BYTES + 1,
      lastModified: 0,
      type: 'image/jpeg',
    } as File;

    await expect(
      prepareSfmMediaMetadata(
        makeMediaLayer([makeEntry('huge.jpg')]),
        {
          getSourceType: () => 'local',
          getOriginalImage: async () => hugeFile,
        },
        makeFakeOverlay(),
        makeSettings(),
      ),
    ).rejects.toThrow(/64 MiB/);
  });

  it('bakes rotated photos (orientation !== 1) and updates effectivePath and registeredName', async () => {
    const overlay = makeFakeOverlay();
    const bakePhoto = vi.fn(async (_file: File, args: { orientation: number; hashKey: string; overlay: WritableVfsOverlay }) => {
      expect(args.orientation).toBe(6);
      expect(args.hashKey.length).toBeGreaterThan(0);
      expect(args.overlay).toBe(overlay);
      const effectivePath = 'media/oriented/abc123.png' as VfsPath;
      return {
        effectivePath,
        file: makeFile('rotated.png'),
        width: 800,
        height: 1200,
        extension: 'png' as const,
        mimeType: 'image/png' as const,
      };
    });

    const result = await prepareSfmMediaMetadata(
      makeMediaLayer([makeEntry('sub/rotated.webp', { orientation: 6 })]),
      {
        getSourceType: () => 'local',
        getOriginalImage: async (name) => makeFile(name),
      },
      overlay,
      makeSettings(),
      {
        createUuid: () => 'u-rot',
        readMetadata: async () => ({ size: { width: 1200, height: 800 }, orientation: 6 }),
        bakePhoto,
      },
    );

    expect(bakePhoto).toHaveBeenCalledTimes(1);
    expect(result.photos[0].wasBaked).toBe(true);
    expect(result.photos[0].effectivePath).toBe('media/oriented/abc123.png');
    expect(result.photos[0].registeredName).toBe('sub/rotated.png');
    expect(result.photos[0].width).toBe(800);
    expect(result.photos[0].height).toBe(1200);
    expect(result.uuidToPath.get('u-rot')).toBe('images/sub/rotated.webp');
  });

  it('supports auto, shared, and per-image cameraGrouping modes', async () => {
    const entries = [
      makeEntry('a.jpg'),
      makeEntry('b.jpg'),
      makeEntry('c.jpg'),
    ];
    const dimsByName = new Map<string, { width: number; height: number }>([
      ['a.jpg', { width: 1000, height: 800 }],
      ['b.jpg', { width: 1000, height: 800 }],
      ['c.jpg', { width: 1200, height: 800 }],
    ]);
    const makeByName = new Map<string, string>([
      ['a.jpg', 'Sony'],
      ['b.jpg', 'Canon'],
      ['c.jpg', 'Canon'],
    ]);

    mockExtractMetadata.mockImplementation(async (file: File, _url: string, dims: { width: number; height: number }) => ({
      width: dims.width,
      height: dims.height,
      make: makeByName.get(file.name) ?? null,
      model: 'Body',
      focalLength: 24,
    }));

    const commonDataset = {
      getSourceType: () => 'local' as const,
      getOriginalImage: async (name: string) => makeFile(name),
    };
    const commonOpts = {
      createUuid: (_entry: MediaEntry, idx: number) => `u-${idx}`,
      readMetadata: async (blob: Blob) => ({
        size: dimsByName.get((blob as File).name) ?? { width: 1000, height: 800 },
        orientation: 1,
      }),
    };

    // auto: uses sensorGroupOf (a=Sony|1000x800, b=Canon|1000x800, c=Canon|1200x800 -> 3 sensors)
    const autoResult = await prepareSfmMediaMetadata(
      makeMediaLayer(entries),
      commonDataset,
      makeFakeOverlay(),
      makeSettings({ cameraGrouping: 'auto' }),
      commonOpts,
    );
    expect(autoResult.sensors.size).toBe(3);

    // auto fallback when sensorGroupOf returns null -> falls back to WxH
    mockSensorGroupOf.mockReturnValue(null);
    const autoFallback = await prepareSfmMediaMetadata(
      makeMediaLayer(entries),
      commonDataset,
      makeFakeOverlay(),
      makeSettings({ cameraGrouping: 'auto' }),
      commonOpts,
    );
    expect(autoFallback.sensors.size).toBe(2);
    expect(autoFallback.photos[0].sensorGroupKey).toBe('1000x800');
    expect(autoFallback.photos[1].sensorGroupKey).toBe('1000x800');
    expect(autoFallback.photos[2].sensorGroupKey).toBe('1200x800');

    // shared: groups strictly by WxH (a+b=1000x800, c=1200x800 -> 2 sensors)
    const sharedResult = await prepareSfmMediaMetadata(
      makeMediaLayer(entries),
      commonDataset,
      makeFakeOverlay(),
      makeSettings({ cameraGrouping: 'shared' }),
      commonOpts,
    );
    expect(sharedResult.sensors.size).toBe(2);
    expect(sharedResult.photos[0].sensorId).toBe(sharedResult.photos[1].sensorId);
    expect(sharedResult.photos[2].sensorId).not.toBe(sharedResult.photos[0].sensorId);

    // per-image: unique sensor per photo
    const perImageResult = await prepareSfmMediaMetadata(
      makeMediaLayer(entries),
      commonDataset,
      makeFakeOverlay(),
      makeSettings({ cameraGrouping: 'per-image' }),
      commonOpts,
    );
    expect(perImageResult.sensors.size).toBe(3);
    expect(perImageResult.photos.map((p) => p.sensorGroupKey)).toEqual([
      'image:u-0',
      'image:u-1',
      'image:u-2',
    ]);
  });

  it('aborts promptly when signal is cancelled', async () => {
    const controller = new AbortController();
    const entries = [makeEntry('a.jpg'), makeEntry('b.jpg'), makeEntry('c.jpg')];

    await expect(
      prepareSfmMediaMetadata(
        makeMediaLayer(entries),
        {
          getSourceType: () => 'local',
          getOriginalImage: async (name) => {
            if (name === 'a.jpg') {
              controller.abort(new DOMException('User cancelled', 'AbortError'));
            }
            return makeFile(name);
          },
        },
        makeFakeOverlay(),
        makeSettings(),
        {
          concurrency: 1,
          signal: controller.signal,
          readMetadata: async () => ({ size: { width: 100, height: 100 }, orientation: 1 }),
        },
      ),
    ).rejects.toThrow();
  });

  it('reads overlay effectivePath first and preserves upright dimensions when set', async () => {
    const bakedPath = 'media/oriented/baked.jpg' as VfsPath;
    const bakedFile = makeFile('baked.jpg', 32);
    const overlay = makeFakeOverlay();
    const readFile = vi.fn(async (p: VfsPath) => (p === bakedPath ? bakedFile : null));
    overlay.readFile = readFile;

    const getOriginalImage = vi.fn(async () => makeFile('orig.jpg', 16));
    const result = await prepareSfmMediaMetadata(
      makeMediaLayer([
        makeEntry('orig.jpg', {
          effectivePath: bakedPath,
          effectiveName: 'baked.jpg',
          width: 800,
          height: 1200,
          orientation: 1,
          originalOrientation: 6,
          rawExifMetadata: { make: 'Apple', model: 'iPhone', focalLength: 26 },
        }),
      ]),
      { getOriginalImage, getSourceType: () => 'local' },
      overlay,
      makeSettings(),
      {
        createUuid: () => 'u-baked',
        // Simulate a header reader returning pre-rotation dims; upright entry dims must win.
        readMetadata: async () => ({ size: { width: 1200, height: 800 }, orientation: 1 }),
      },
    );

    expect(readFile).toHaveBeenCalledWith(bakedPath, expect.anything());
    expect(getOriginalImage).not.toHaveBeenCalled();
    expect(result.photos[0].width).toBe(800);
    expect(result.photos[0].height).toBe(1200);
    expect(result.photos[0].metadata.width).toBe(800);
    expect(result.photos[0].metadata.height).toBe(1200);
  });

  it('does not treat width=0/height=0 (AVIF/HEIC/JXL fallback) as valid dimensions', async () => {
    mockSensorGroupOf.mockReturnValue(null);
    mockExtractMetadata.mockImplementation(async () => ({
      make: null,
      model: null,
    }));

    const result = await prepareSfmMediaMetadata(
      makeMediaLayer([makeEntry('shot.heic', { width: undefined, height: undefined })]),
      {
        getSourceType: () => 'local',
        getOriginalImage: async (name) => makeFile(name),
      },
      makeFakeOverlay(),
      makeSettings({ cameraGrouping: 'auto' }),
      {
        createUuid: () => 'u-heic',
        readMetadata: async () => ({ size: null, orientation: 1 }),
      },
    );

    expect(result.photos[0].width).toBe(0);
    expect(result.photos[0].height).toBe(0);
    expect(result.photos[0].metadata.width).toBeUndefined();
    expect(result.photos[0].metadata.height).toBeUndefined();
    expect(result.photos[0].sensorGroupKey).toBe('image:u-heic');
  });

  it('hands off fetched blobs for non-local sources within byte budget and skips local sources', async () => {
    const f1 = makeFile('a.jpg', 100);
    const f2 = makeFile('b.jpg', 100);
    const f3 = makeFile('c.jpg', 100);

    // Non-local (zip): bounded at 200 bytes -> f1 evicted when f3 is inserted.
    const zipHandoff = createSfmBlobHandoffCache(200);
    await prepareSfmMediaMetadata(
      makeMediaLayer([makeEntry('a.jpg'), makeEntry('b.jpg'), makeEntry('c.jpg')]),
      {
        getSourceType: () => 'zip',
        getOriginalImage: async (name) => (name === 'a.jpg' ? f1 : name === 'b.jpg' ? f2 : f3),
      },
      makeFakeOverlay(),
      makeSettings(),
      {
        concurrency: 1,
        blobHandoff: zipHandoff,
        readMetadata: async () => ({ size: { width: 100, height: 100 }, orientation: 1 }),
      },
    );
    expect(zipHandoff.totalBytes).toBe(200);
    expect(zipHandoff.take('images/a.jpg' as VfsPath)).toBeNull();
    expect(zipHandoff.take('images/b.jpg' as VfsPath)).toBe(f2);
    expect(zipHandoff.take('images/c.jpg' as VfsPath)).toBe(f3);
    expect(zipHandoff.totalBytes).toBe(0);

    // Local source: never retains blobs in handoff cache.
    const localHandoff = createSfmBlobHandoffCache(1024);
    await prepareSfmMediaMetadata(
      makeMediaLayer([makeEntry('a.jpg')]),
      {
        getSourceType: () => 'local',
        getOriginalImage: async () => f1,
      },
      makeFakeOverlay(),
      makeSettings(),
      {
        concurrency: 1,
        blobHandoff: localHandoff,
        readMetadata: async () => ({ size: { width: 100, height: 100 }, orientation: 1 }),
      },
    );
    expect(localHandoff.totalBytes).toBe(0);
    expect(localHandoff.take('images/a.jpg' as VfsPath)).toBeNull();
  });

  it('invokes onPhotoPrepared as each photo finishes Stage 1 prep with the loaded blob', async () => {
    const f1 = makeFile('a.jpg', 32);
    const f2 = makeFile('b.jpg', 48);
    const streamed: Array<{ uuid: string; name: string; blob: Blob | null }> = [];

    const result = await prepareSfmMediaMetadata(
      makeMediaLayer([makeEntry('a.jpg'), makeEntry('b.jpg')]),
      {
        getSourceType: () => 'local',
        getOriginalImage: async (name) => (name === 'a.jpg' ? f1 : f2),
      },
      makeFakeOverlay(),
      makeSettings(),
      {
        concurrency: 2,
        createUuid: (_e, idx) => `u-${idx}`,
        readMetadata: async () => ({ size: { width: 618, height: 411 }, orientation: 1 }),
        onPhotoPrepared: (photo, _idx, blob) => {
          streamed.push({ uuid: photo.uuid, name: photo.registeredName, blob });
        },
      },
    );

    expect(result.photos).toHaveLength(2);
    expect(streamed).toHaveLength(2);
    expect(streamed.find((s) => s.uuid === 'u-0')?.blob).toBe(f1);
    expect(streamed.find((s) => s.uuid === 'u-1')?.blob).toBe(f2);
  });
});

describe('container EXIF chunk probes', () => {
  it('reads trailing WebP EXIF chunk past 64 KiB via file.slice when VP8X EXIF bit is set', async () => {
    const vp8PayloadSize = 70_000;
    // Minimal little-endian TIFF header with Orientation = 6 (Rotate 90 CW)
    const exifPayload = new Uint8Array(26);
    const ev = new DataView(exifPayload.buffer);
    exifPayload.set([0x49, 0x49, 0x2a, 0x00], 0);
    ev.setUint32(4, 8, true);
    ev.setUint16(8, 1, true);
    ev.setUint16(10, 274, true); // Orientation tag
    ev.setUint16(12, 3, true); // SHORT
    ev.setUint32(14, 1, true);
    ev.setUint16(18, 6, true); // value = 6

    const totalSize = 12 + 18 + (8 + vp8PayloadSize) + (8 + exifPayload.byteLength);
    const webp = new Uint8Array(totalSize);
    const wv = new DataView(webp.buffer);
    webp.set([0x52, 0x49, 0x46, 0x46], 0); // RIFF
    wv.setUint32(4, totalSize - 8, true);
    webp.set([0x57, 0x45, 0x42, 0x50], 8); // WEBP
    webp.set([0x56, 0x50, 0x38, 0x58], 12); // VP8X
    wv.setUint32(16, 10, true);
    webp[20] = 0x08; // EXIF flag bit 3
    webp.set([0x56, 0x50, 0x38, 0x20], 30); // 'VP8 '
    wv.setUint32(34, vp8PayloadSize, true);
    const exifOff = 38 + vp8PayloadSize;
    webp.set([0x45, 0x58, 0x49, 0x46], exifOff); // EXIF
    wv.setUint32(exifOff + 4, exifPayload.byteLength, true);
    webp.set(exifPayload, exifOff + 8);

    const blob = new Blob([webp], { type: 'image/webp' });
    const sliceSpy = vi.spyOn(blob, 'slice');
    const head = webp.subarray(0, 64 * 1024);

    const container = await probeWebpExifContainer(blob, head);
    expect(container).not.toBeNull();
    expect(container!.byteLength).toBe(12 + 18 + 8 + exifPayload.byteLength);
    expect(new TextDecoder().decode(container!.subarray(30, 34))).toBe('EXIF');
    // Must not read the 70 KiB VP8 body.
    expect(sliceSpy.mock.calls.every(([s, e]) => Number(e) - Number(s) < 1024)).toBe(true);

    // Without VP8X EXIF flag, returns null immediately without slicing.
    const noFlagHead = head.slice();
    noFlagHead[20] = 0x00;
    sliceSpy.mockClear();
    expect(await probeWebpExifContainer(blob, noFlagHead)).toBeNull();
    expect(sliceSpy).not.toHaveBeenCalled();
  });

  it('skips PNG IDAT bodies via 8-byte header slices and finds trailing eXIf chunks', async () => {
    const idatLen = 80_000;
    const exifPayload = new Uint8Array([0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00]);
    const makePng = (withExif: boolean): Uint8Array => {
      const exifChunkLen = withExif ? 12 + exifPayload.byteLength : 0;
      const total = 8 + 25 + (12 + idatLen) + exifChunkLen + 12;
      const png = new Uint8Array(total);
      const pv = new DataView(png.buffer);
      png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
      pv.setUint32(8, 13, false);
      png.set([0x49, 0x48, 0x44, 0x52], 12); // IHDR
      pv.setUint32(16, 640, false);
      pv.setUint32(20, 480, false);
      let off = 8 + 25;
      pv.setUint32(off, idatLen, false);
      png.set([0x49, 0x44, 0x41, 0x54], off + 4); // IDAT
      off += 12 + idatLen;
      if (withExif) {
        pv.setUint32(off, exifPayload.byteLength, false);
        png.set([0x65, 0x58, 0x49, 0x66], off + 4); // eXIf
        png.set(exifPayload, off + 8);
        off += 12 + exifPayload.byteLength;
      }
      pv.setUint32(off, 0, false);
      png.set([0x49, 0x45, 0x4e, 0x44], off + 4); // IEND
      return png;
    };

    const pngNoExif = makePng(false);
    const blobNoExif = new Blob([pngNoExif as BlobPart], { type: 'image/png' });
    const spyNoExif = vi.spyOn(blobNoExif, 'slice');
    expect(await probePngExifContainer(blobNoExif, pngNoExif.subarray(0, 64 * 1024))).toBeNull();
    // Only 8-byte chunk header read past 64 KiB (IDAT body skipped).
    expect(spyNoExif).toHaveBeenCalledTimes(1);
    expect(Number(spyNoExif.mock.calls[0][1]) - Number(spyNoExif.mock.calls[0][0])).toBe(8);

    const pngWithExif = makePng(true);
    const blobWithExif = new Blob([pngWithExif as BlobPart], { type: 'image/png' });
    const spyWithExif = vi.spyOn(blobWithExif, 'slice');
    const container = await probePngExifContainer(blobWithExif, pngWithExif.subarray(0, 64 * 1024));
    expect(container).not.toBeNull();
    expect(new TextDecoder().decode(container!.subarray(12, 16))).toBe('IHDR');
    expect(new TextDecoder().decode(container!.subarray(37, 41))).toBe('eXIf');
    expect(spyWithExif.mock.calls.every(([s, e]) => Number(e) - Number(s) <= exifPayload.byteLength)).toBe(true);
  });
});
