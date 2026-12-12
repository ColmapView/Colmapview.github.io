import { describe, expect, it } from 'vitest';
import {
  getEstimatedSplatCount,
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
  it('estimates SOG splat counts at 10 bytes per splat', () => {
    expect(getEstimatedSplatCount({ path: 'scene.sog', size: 25_000_000 })).toBe(2_500_000);
  });

  it('auto-loads a lone SOG on touch only when its estimated count fits the device', () => {
    const decide = (size: number, isTouchDevice: boolean) =>
      getSplatAutoLoadDecision([{ path: 'scene.sog', size, splatCount: null }], { isTouchDevice }).autoLoad;
    expect(decide(25_000_000, true)).toBe(true);   // ~2.5M splats
    expect(decide(40_000_000, true)).toBe(false);  // ~4M splats: over the 3M touch ceiling despite fitting 50 MB
    expect(decide(100_000_000, false)).toBe(true); // desktop keeps the 150 MB byte budget
  });

  it('offers a mid-size SOG in pages without opting the user into an automatic download', () => {
    const source = { path: 'scene.sog', size: 40_000_000 };
    expect(getSplatDeviceHint(source, { isTouchDevice: true })).toBe('paged');
    expect(getSplatAutoLoadDecision([source], { isTouchDevice: true }).autoLoad).toBe(false);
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
