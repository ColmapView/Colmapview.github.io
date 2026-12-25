import { describe, expect, it } from 'vitest';
import {
  isPrunablePackedPoints,
  prunePointsByRemovedUuids,
  type PrunablePackedPoints,
} from './pruneSnapshot';

describe('pruneSnapshot', () => {
  it('detects prunable packed point structures', () => {
    const valid: PrunablePackedPoints = {
      pos: new Float64Array(3),
      col: null,
      colorMask: null,
      viewUuids: ['u1', 'u2'],
      vcount: new Uint32Array([2]),
      vcam: new Uint32Array([0, 1]),
      vkp: new Uint32Array([10, 20]),
      vx: null,
      vy: null,
    };
    expect(isPrunablePackedPoints(valid)).toBe(true);
    expect(isPrunablePackedPoints(null)).toBe(false);
    expect(isPrunablePackedPoints({ pos: [] })).toBe(false);
  });

  it('drops observations for removed cameras, drops points with < 2 surviving views, and remaps indices', () => {
    // 3 cameras: u0, u1 (removed), u2
    // Point 0: observed by u0, u1, u2 -> survives with u0, u2 (remapped to 0, 1)
    // Point 1: observed by u0, u1 -> dropped (only 1 view left)
    // Point 2: observed by u1, u2 -> dropped (only 1 view left)
    const points: PrunablePackedPoints = {
      pos: new Float64Array([1, 2, 3, 4, 5, 6, 7, 8, 9]),
      col: new Uint8Array([10, 20, 30, 40, 50, 60, 70, 80, 90]),
      colorMask: new Uint8Array([1, 0, 1]),
      viewUuids: ['u0', 'u1', 'u2'],
      vcount: new Uint32Array([3, 2, 2]),
      vcam: new Uint32Array([0, 1, 2, 0, 1, 1, 2]),
      vkp: new Uint32Array([100, 101, 102, 200, 201, 300, 301]),
      vx: new Float32Array([1, 2, 3, 4, 5, 6, 7]),
      vy: new Float32Array([11, 12, 13, 14, 15, 16, 17]),
    };

    const pruned = prunePointsByRemovedUuids(points, new Set(['u1']));
    expect(pruned.viewUuids).toEqual(['u0', 'u2']);
    expect(Array.from(pruned.vcount)).toEqual([2]);
    expect(Array.from(pruned.pos)).toEqual([1, 2, 3]);
    expect(Array.from(pruned.col!)).toEqual([10, 20, 30]);
    expect(Array.from(pruned.colorMask!)).toEqual([1]);
    expect(Array.from(pruned.vcam)).toEqual([0, 1]);
    expect(Array.from(pruned.vkp)).toEqual([100, 102]);
    expect(Array.from(pruned.vx!)).toEqual([1, 3]);
    expect(Array.from(pruned.vy!)).toEqual([11, 13]);
  });

  it('handles optional null col, colorMask, vx, and vy arrays', () => {
    const points: PrunablePackedPoints = {
      pos: new Float64Array([1, 2, 3]),
      col: null,
      colorMask: null,
      viewUuids: ['a', 'b'],
      vcount: new Uint32Array([2]),
      vcam: new Uint32Array([0, 1]),
      vkp: new Uint32Array([0, 1]),
      vx: null,
      vy: null,
    };
    const pruned = prunePointsByRemovedUuids(points, new Set(['missing']));
    expect(pruned.col).toBeNull();
    expect(pruned.colorMask).toBeNull();
    expect(pruned.vx).toBeNull();
    expect(pruned.vy).toBeNull();
    expect(Array.from(pruned.vcount)).toEqual([2]);
  });
});
