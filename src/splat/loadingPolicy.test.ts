import { describe, expect, it } from 'vitest';
import {
  getSplatAutoLoadDecision,
  getSplatDeviceHint,
  SPLAT_AUTO_LOAD_MAX_BYTES,
  SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH,
} from './loadingPolicy';

describe('getSplatAutoLoadDecision', () => {
  it('auto-loads a single candidate within the desktop budget', () => {
    expect(
      getSplatAutoLoadDecision([{ path: 'splats/scene.spz', size: 40_000_000 }], { isTouchDevice: false })
    ).toEqual({
      autoLoad: true,
      budgetBytes: SPLAT_AUTO_LOAD_MAX_BYTES,
      oversizedCandidate: null,
    });
  });

  it('declines a single candidate above the desktop budget and reports it as oversized', () => {
    const candidate = { path: 'splats/bigsur_v2.ply', size: 1_040_000_634 };

    expect(getSplatAutoLoadDecision([candidate], { isTouchDevice: false })).toEqual({
      autoLoad: false,
      budgetBytes: SPLAT_AUTO_LOAD_MAX_BYTES,
      oversizedCandidate: candidate,
    });
  });

  it('applies the stricter touch budget on touch devices', () => {
    const candidate = { path: 'splats/scene.spz', size: 60_000_000 };

    expect(getSplatAutoLoadDecision([candidate], { isTouchDevice: false }).autoLoad).toBe(true);
    expect(getSplatAutoLoadDecision([candidate], { isTouchDevice: true })).toEqual({
      autoLoad: false,
      budgetBytes: SPLAT_AUTO_LOAD_MAX_BYTES_TOUCH,
      oversizedCandidate: candidate,
    });
  });

  it('auto-loads a single candidate with unknown size (static hosts may block HEAD)', () => {
    expect(
      getSplatAutoLoadDecision([{ path: 'scene.spz', size: 0 }], { isTouchDevice: true }).autoLoad
    ).toBe(true);
  });

  it('never auto-loads when there is not exactly one candidate', () => {
    const small = { path: 'a.spz', size: 1_000 };
    const alsoSmall = { path: 'b.spz', size: 2_000 };

    expect(getSplatAutoLoadDecision([], { isTouchDevice: false })).toEqual({
      autoLoad: false,
      budgetBytes: SPLAT_AUTO_LOAD_MAX_BYTES,
      oversizedCandidate: null,
    });
    expect(getSplatAutoLoadDecision([small, alsoSmall], { isTouchDevice: false })).toEqual({
      autoLoad: false,
      budgetBytes: SPLAT_AUTO_LOAD_MAX_BYTES,
      oversizedCandidate: null,
    });
  });
});

describe('SOG budgets', () => {
  it.each([null, 5_000_000])('auto-loads a lone paged SOG through the touch byte limit (count: %s)', splatCount => {
    const source = { path: 'scene.sog', size: 50_000_000, splatCount };
    expect(getSplatDeviceHint(source, { isTouchDevice: true })).toBe('paged');
    expect(getSplatAutoLoadDecision([source], { isTouchDevice: true }).autoLoad).toBe(true);
  });

  it('keeps a larger SOG selectable without downloading it on touch, but auto-loads it on desktop', () => {
    const source = { path: 'scene.sog', size: 50_000_001 };
    expect(getSplatDeviceHint(source, { isTouchDevice: true })).toBe('paged');
    expect(getSplatAutoLoadDecision([source], { isTouchDevice: true })).toMatchObject({
      autoLoad: false, oversizedCandidate: source,
    });
    expect(getSplatAutoLoadDecision([source], { isTouchDevice: false }).autoLoad).toBe(true);
  });
});

describe('splat device assessment', () => {
  it.each(['ply', 'spz', 'sog'])('offers a large %s in pages, even with an exact count over the touch ceiling', extension => {
    const source = { path: `tiles/scene.${extension}`, size: 1_040_000_634, splatCount: 10_000_000 };
    expect(getSplatDeviceHint(source, { isTouchDevice: true })).toBe('paged');
    expect(getSplatDeviceHint(source, { isTouchDevice: false })).toBeNull();
  });

  it('uses a known count for tightly packed PLY and leaves sparse and unknown input alone', () => {
    const source = { path: 'packed.ply', size: 56_000_000 };
    expect(getSplatDeviceHint({ ...source, splatCount: 3_500_000 }, { isTouchDevice: true })).toBe('paged');
    expect(getSplatDeviceHint({ ...source, splatCount: 500_000 }, { isTouchDevice: true })).toBe('memory');
    expect(getSplatDeviceHint({ path: 'mystery.ply' }, { isTouchDevice: true })).toBeNull();
  });
});
