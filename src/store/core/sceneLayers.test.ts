import { describe, expect, it } from 'vitest';
import {
  createEmptyMediaLayer,
  getActiveMediaEntries,
  invalidateSfmSessionExtendability,
  markMediaDeleted,
  markMediaRegistration,
  pruneDeletedFromSfmSession,
  setMediaEffectiveCopy,
} from './sceneLayers';
import type { MediaEntry, MediaLayer, SfmSessionLayer } from './sceneLayers';
import type { SfmSettings } from '../../sfm/types';
import type { VfsPath } from '../../vfs/types';

function makeEntry(
  path: string,
  overrides: Partial<MediaEntry> = {},
): MediaEntry {
  return {
    path: path as VfsPath,
    registeredName: path,
    orientation: 1,
    sourceKind: 'photo',
    registrationStatus: 'unposed',
    ...overrides,
  };
}

function makeLayer(entries: readonly MediaEntry[], hasMasks = false): MediaLayer {
  const map = new Map<VfsPath, MediaEntry>();
  const order: VfsPath[] = [];
  for (const entry of entries) {
    map.set(entry.path, entry);
    order.push(entry.path);
  }
  return {
    entries: map,
    order,
    hasMasks,
    pendingVideos: [],
  };
}

function makeSfmSession(
  paths: readonly [uuid: string, path: string][],
  overrides: Partial<SfmSessionLayer> = {},
): SfmSessionLayer {
  const uuidToPath = new Map<string, VfsPath>();
  const pathToUuid = new Map<VfsPath, string>();
  const cameras: Array<{ uuid: string }> = [];
  for (const [uuid, path] of paths) {
    uuidToPath.set(uuid, path as VfsPath);
    pathToUuid.set(path as VfsPath, uuid);
    cameras.push({ uuid });
  }
  return {
    opfsDirectoryName: 'session-1',
    detectSettingsFingerprint: 'fp-1',
    settings: {} as SfmSettings,
    uuidToPath,
    pathToUuid,
    baseSnapshot: { cameras, points: [] },
    secondaryModels: [],
    extendable: true,
    ...overrides,
  };
}

describe('createEmptyMediaLayer', () => {
  it('creates an empty MediaLayer', () => {
    const layer = createEmptyMediaLayer();
    expect(layer.entries.size).toBe(0);
    expect(layer.order).toEqual([]);
    expect(layer.hasMasks).toBe(false);
    expect(layer.pendingVideos).toEqual([]);
  });
});

describe('markMediaRegistration', () => {
  it('marks present paths as registered and absent paths as unregistered', () => {
    const layer = makeLayer([
      makeEntry('a.jpg', { registrationStatus: 'unposed' }),
      makeEntry('b.jpg', { registrationStatus: 'registered' }),
      makeEntry('c.jpg', { registrationStatus: 'unregistered' }),
    ]);

    const next = markMediaRegistration(layer, new Set(['a.jpg' as VfsPath]));

    expect(next.entries.get('a.jpg' as VfsPath)?.registrationStatus).toBe('registered');
    expect(next.entries.get('b.jpg' as VfsPath)?.registrationStatus).toBe('unregistered');
    expect(next.entries.get('c.jpg' as VfsPath)?.registrationStatus).toBe('unregistered');
    expect(layer.entries.get('a.jpg' as VfsPath)?.registrationStatus).toBe('unposed');
  });

  it('returns the same reference when no registration status changes', () => {
    const layer = makeLayer([
      makeEntry('a.jpg', { registrationStatus: 'registered' }),
      makeEntry('b.jpg', { registrationStatus: 'unregistered' }),
    ]);

    const next = markMediaRegistration(layer, new Set(['a.jpg' as VfsPath]));
    expect(next).toBe(layer);
  });
});

describe('markMediaDeleted', () => {
  it('marks target entries deleted without mutating original layer', () => {
    const layer = makeLayer([
      makeEntry('a.jpg'),
      makeEntry('b.jpg'),
    ]);

    const next = markMediaDeleted(layer, new Set(['b.jpg' as VfsPath]));

    expect(next.entries.get('a.jpg' as VfsPath)?.deleted).toBeUndefined();
    expect(next.entries.get('b.jpg' as VfsPath)?.deleted).toBe(true);
    expect(layer.entries.get('b.jpg' as VfsPath)?.deleted).toBeUndefined();
  });

  it('returns the same reference for empty deleted set or already-deleted entries', () => {
    const layer = makeLayer([makeEntry('a.jpg', { deleted: true })]);

    expect(markMediaDeleted(layer, new Set())).toBe(layer);
    expect(markMediaDeleted(layer, new Set(['a.jpg' as VfsPath]))).toBe(layer);
  });
});

describe('setMediaEffectiveCopy', () => {
  it('records effectivePath, effectiveName, orientation 1, width, and height', () => {
    const layer = makeLayer([makeEntry('raw/0001.jpg', { orientation: 6 })]);

    const next = setMediaEffectiveCopy(
      layer,
      'raw/0001.jpg' as VfsPath,
      'effective/0001.jpg' as VfsPath,
      '0001.jpg',
      1920,
      1080,
    );

    expect(next.entries.get('raw/0001.jpg' as VfsPath)).toEqual({
      path: 'raw/0001.jpg',
      registeredName: 'raw/0001.jpg',
      effectivePath: 'effective/0001.jpg',
      effectiveName: '0001.jpg',
      orientation: 1,
      originalOrientation: 6,
      width: 1920,
      height: 1080,
      sourceKind: 'photo',
      registrationStatus: 'unposed',
    });
  });

  it('returns the same reference when path is not present', () => {
    const layer = makeLayer([makeEntry('a.jpg')]);
    const next = setMediaEffectiveCopy(
      layer,
      'missing.jpg' as VfsPath,
      'effective/missing.jpg' as VfsPath,
      'missing.jpg',
      100,
      100,
    );
    expect(next).toBe(layer);
  });
});

describe('pruneDeletedFromSfmSession', () => {
  it('returns session unchanged when null, deleted set is empty, or no UUIDs match', () => {
    const session = makeSfmSession([
      ['u1', 'a.jpg'],
      ['u2', 'b.jpg'],
    ]);

    expect(pruneDeletedFromSfmSession(null, new Set(['a.jpg' as VfsPath]))).toBeNull();
    expect(pruneDeletedFromSfmSession(session, new Set())).toBe(session);
    expect(pruneDeletedFromSfmSession(session, new Set(['other.jpg' as VfsPath]))).toBe(session);
  });

  it('removes deleted UUIDs from maps and baseSnapshot.cameras while keeping extendability when >= 2 remain', () => {
    const session = makeSfmSession([
      ['u1', 'a.jpg'],
      ['u2', 'b.jpg'],
      ['u3', 'c.jpg'],
    ]);

    const next = pruneDeletedFromSfmSession(session, new Set(['b.jpg' as VfsPath]));

    expect(next).not.toBeNull();
    expect([...next!.uuidToPath.entries()]).toEqual([
      ['u1', 'a.jpg'],
      ['u3', 'c.jpg'],
    ]);
    expect([...next!.pathToUuid.entries()]).toEqual([
      ['a.jpg', 'u1'],
      ['c.jpg', 'u3'],
    ]);
    expect((next!.baseSnapshot as { cameras: Array<{ uuid: string }> }).cameras).toEqual([
      { uuid: 'u1' },
      { uuid: 'u3' },
    ]);
    expect(next!.extendable).toBe(true);
    expect(next!.nonExtendableReason).toBeUndefined();
  });

  it('transitions extendable to false with a default reason when fewer than 2 cameras remain', () => {
    const session = makeSfmSession([
      ['u1', 'a.jpg'],
      ['u2', 'b.jpg'],
    ]);

    const next = pruneDeletedFromSfmSession(session, new Set(['a.jpg' as VfsPath]));

    expect(next!.uuidToPath.size).toBe(1);
    expect(next!.extendable).toBe(false);
    expect(next!.nonExtendableReason).toContain('Fewer than two registered cameras');
  });

  it('preserves an existing nonExtendableReason when already non-extendable', () => {
    const session = makeSfmSession(
      [
        ['u1', 'a.jpg'],
        ['u2', 'b.jpg'],
      ],
      { extendable: false, nonExtendableReason: 'Settings changed' },
    );

    const next = pruneDeletedFromSfmSession(session, new Set(['a.jpg' as VfsPath]));

    expect(next!.extendable).toBe(false);
    expect(next!.nonExtendableReason).toBe('Settings changed');
  });

  it('handles sessions whose baseSnapshot does not have a cameras array', () => {
    const session = makeSfmSession(
      [
        ['u1', 'a.jpg'],
        ['u2', 'b.jpg'],
      ],
      { baseSnapshot: null },
    );

    const next = pruneDeletedFromSfmSession(session, new Set(['a.jpg' as VfsPath]));

    expect(next!.uuidToPath.size).toBe(1);
    expect(next!.baseSnapshot).toBeNull();
    expect(next!.extendable).toBe(false);
  });

  it('prunes deleted camera views from packed baseSnapshot.points and drops points with < 2 surviving views', () => {
    const session = makeSfmSession(
      [
        ['u1', 'a.jpg'],
        ['u2', 'b.jpg'],
        ['u3', 'c.jpg'],
      ],
      {
        baseSnapshot: {
          cameras: [{ uuid: 'u1' }, { uuid: 'u2' }, { uuid: 'u3' }],
          points: {
            pos: new Float64Array([1, 2, 3, 4, 5, 6]),
            col: new Uint8Array([10, 20, 30, 40, 50, 60]),
            colorMask: new Uint8Array([1, 0]),
            viewUuids: ['u1', 'u2', 'u3'],
            // Point 0 seen by u1, u2 (becomes 1 view -> dropped when u2 deleted)
            // Point 1 seen by u1, u2, u3 (becomes 2 views [u1, u3] -> kept & remapped to [0, 1])
            vcount: new Uint32Array([2, 3]),
            vcam: new Uint32Array([0, 1, 0, 1, 2]),
            vkp: new Uint32Array([11, 22, 33, 44, 55]),
            vx: new Float32Array([1, 2, 3, 4, 5]),
            vy: new Float32Array([6, 7, 8, 9, 10]),
          },
        },
      },
    );

    const next = pruneDeletedFromSfmSession(session, new Set(['b.jpg' as VfsPath]))!;
    const pts = (next.baseSnapshot as {
      points: {
        pos: Float64Array;
        col: Uint8Array;
        colorMask: Uint8Array;
        viewUuids: string[];
        vcount: Uint32Array;
        vcam: Uint32Array;
        vkp: Uint32Array;
        vx: Float32Array;
        vy: Float32Array;
      };
    }).points;

    expect(Array.from(pts.pos)).toEqual([4, 5, 6]);
    expect(Array.from(pts.col)).toEqual([40, 50, 60]);
    expect(Array.from(pts.colorMask)).toEqual([0]);
    expect(pts.viewUuids).toEqual(['u1', 'u3']);
    expect(Array.from(pts.vcount)).toEqual([2]);
    expect(Array.from(pts.vcam)).toEqual([0, 1]);
    expect(Array.from(pts.vkp)).toEqual([33, 55]);
    expect(Array.from(pts.vx)).toEqual([3, 5]);
    expect(Array.from(pts.vy)).toEqual([8, 10]);
    expect(next.extendable).toBe(true);
  });

  it('marks session non-extendable when pruning leaves 2+ cameras but 0 surviving multi-view points', () => {
    const session = makeSfmSession(
      [
        ['u1', 'a.jpg'],
        ['u2', 'b.jpg'],
        ['u3', 'c.jpg'],
      ],
      {
        baseSnapshot: {
          cameras: [{ uuid: 'u1' }, { uuid: 'u2' }, { uuid: 'u3' }],
          points: {
            pos: new Float64Array([1, 2, 3]),
            col: null,
            colorMask: null,
            viewUuids: ['u1', 'u2', 'u3'],
            vcount: new Uint32Array([2]),
            vcam: new Uint32Array([0, 1]),
            vkp: new Uint32Array([11, 22]),
            vx: new Float32Array([1, 2]),
            vy: new Float32Array([3, 4]),
          },
        },
      },
    );

    const next = pruneDeletedFromSfmSession(session, new Set(['b.jpg' as VfsPath]))!;
    expect(next.extendable).toBe(false);
    expect(next.nonExtendableReason).toMatch(/multi-view sparse points/i);
  });
});

describe('invalidateSfmSessionExtendability', () => {
  it('returns null for null session', () => {
    expect(invalidateSfmSessionExtendability(null, 'reason')).toBeNull();
  });

  it('sets extendable false and stores reason', () => {
    const session = makeSfmSession([
      ['u1', 'a.jpg'],
      ['u2', 'b.jpg'],
    ]);

    const next = invalidateSfmSessionExtendability(session, 'Detector changed');

    expect(next!.extendable).toBe(false);
    expect(next!.nonExtendableReason).toBe('Detector changed');
  });

  it('returns the same reference when already non-extendable with the same reason', () => {
    const session = makeSfmSession(
      [
        ['u1', 'a.jpg'],
        ['u2', 'b.jpg'],
      ],
      { extendable: false, nonExtendableReason: 'Detector changed' },
    );

    expect(invalidateSfmSessionExtendability(session, 'Detector changed')).toBe(session);
  });
});

describe('getActiveMediaEntries', () => {
  it('returns empty array for null layer', () => {
    expect(getActiveMediaEntries(null)).toEqual([]);
  });

  it('returns non-deleted entries in layer.order', () => {
    const layer = makeLayer([
      makeEntry('a.jpg'),
      makeEntry('b.jpg', { deleted: true }),
      makeEntry('c.jpg'),
    ]);

    const active = getActiveMediaEntries(layer);
    expect(active.map(e => e.path)).toEqual(['a.jpg', 'c.jpg']);
  });
});
