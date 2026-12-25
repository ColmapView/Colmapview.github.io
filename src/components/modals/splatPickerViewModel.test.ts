import { afterEach, describe, it, expect, vi } from 'vitest';
import { sceneBudget } from '../../paging/policy';
import { stubSpatialStorage } from '../../test/spatialStorage';
import {
  formatSplatSize,
  getSplatPickerDescription,
  getSplatPickerItems,
  getSplatPickerOverlayStyle,
  getSplatPickerPanelStyle,
  SPLAT_PICKER_NONE_ROW_CLASS,
  SPLAT_PICKER_ROW_CLASS,
  SPLAT_PICKER_SIZE_CLASS,
} from './splatPickerViewModel';
import { Z_INDEX } from '../../theme/zIndex';

describe('formatSplatSize', () => {
  it('formats MB and GB sizes', () => {
    expect(formatSplatSize(91_129_131)).toBe('91 MB');
    expect(formatSplatSize(4_302_304_393)).toBe('4.3 GB');
    expect(formatSplatSize(500_000)).toBe('500 KB');
  });

  it('returns empty string for missing/invalid sizes', () => {
    expect(formatSplatSize(undefined)).toBe('');
    expect(formatSplatSize(0)).toBe('');
    expect(formatSplatSize(Number.NaN)).toBe('');
  });
});

describe('getSplatPickerItems', () => {
  it('distinguishes repeated model filenames by the shortest trainer, seed or time suffix', () => {
    const paths = ['https://host/data/FastPGSR/seed22/t1/model.ply', 'https://host/data/vanilla/seed22/t1/model.ply',
      'https://host/data/FastPGSR/seed22/t2/model.ply', 'https://host/data/preview.sog'];
    const items = getSplatPickerItems(paths.map((path, index) => ({ id: String(index), path, url: path, size: index + 1 })), { isTouchDevice: false });
    expect(items.map(item => item.name)).toEqual(['FastPGSR/seed22/t1/model.ply', 'vanilla/seed22/t1/model.ply', 't2/model.ply', 'preview.sog']);
    expect(items.map(item => item.id)).toEqual(['0', '1', '2', '3']);
  });

  it('uses the file basename and a formatted size', () => {
    expect(
      getSplatPickerItems(
        [
          { id: 'splats/5x5#-5_-15_0_-10#-1_-3.ply', path: 'splats/5x5#-5_-15_0_-10#-1_-3.ply', url: 'u', size: 942_559_508 },
          { id: 'inside.ply', path: 'inside.ply', url: 'u', size: 46_348_763 },
        ],
        { isTouchDevice: false }
      )
    ).toEqual([
      { id: 'inside.ply', name: 'inside.ply', sizeLabel: '46 MB', warning: null },
      { id: 'splats/5x5#-5_-15_0_-10#-1_-3.ply', name: '5x5#-5_-15_0_-10#-1_-3.ply', sizeLabel: '943 MB', warning: null },
    ]);
  });

  it('lists splats by size, smallest first, so the user chooses between formats', () => {
    const items = getSplatPickerItems([
      { id: 'big.ply', path: 'big.ply', url: 'https://example.com/big.ply', size: 300 },
      { id: 'small.sog', path: 'small.sog', url: 'https://example.com/small.sog', size: 20 },
      { id: 'mid.spz', path: 'mid.spz', url: 'https://example.com/mid.spz', size: 90 },
      { id: 'unknown.ply', path: 'unknown.ply', url: 'https://example.com/unknown.ply' },
    ], { isTouchDevice: false });
    expect(items.map((item) => item.id)).toEqual(['small.sog', 'mid.spz', 'big.ply', 'unknown.ply']);
  });

  it('lists a zero size (a blocked HEAD on a static host) last, with the other unknown sizes', () => {
    const items = getSplatPickerItems([
      { id: 'b-blocked.ply', path: 'b-blocked.ply', url: 'https://example.com/b-blocked.ply', size: 0 },
      { id: 'known.sog', path: 'known.sog', url: 'https://example.com/known.sog', size: 20 },
      { id: 'a-unknown.ply', path: 'a-unknown.ply', url: 'https://example.com/a-unknown.ply' },
    ], { isTouchDevice: false });
    expect(items.map((item) => item.id)).toEqual(['known.sog', 'a-unknown.ply', 'b-blocked.ply']);
  });
});

describe('splat picker hints', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows pages for a mobile SOG with a known count even if HEAD is blocked, never guessing from compressed size', () => {
    vi.stubGlobal('navigator', { userAgent: 'iPhone' });
    stubSpatialStorage();
    const { splatLimit } = sceneBudget();
    const items = getSplatPickerItems([
      { id: 'fits', path: 'fits.sog', url: 'https://example.com/fits.sog', size: 1_000_000, splatCount: splatLimit },
      { id: 'over', path: 'over.sog', url: 'https://example.com/over.sog', size: 1_000_000, splatCount: splatLimit + 1 },
      { id: 'unknown', path: 'unknown.sog', url: 'https://example.com/unknown.sog', size: 1_000_000, splatCount: null },
      { id: 'blocked', path: 'blocked.SOG', url: 'https://example.com/blocked.SOG', size: 0, splatCount: splatLimit + 1 },
    ], { isTouchDevice: true });
    expect(items.map(({ id, warning }) => [id, warning])).toEqual([
      ['fits', null], ['over', 'shown in pages'], ['unknown', null], ['blocked', 'shown in pages'],
    ]);
  });

  const sources = [
    { id: 'a', path: 'splats/huge.ply', url: 'u', size: 1_040_000_634, splatCount: 10_000_000 },
    { id: 'b', path: 'splats/mid.ply', url: 'u', size: 55_000_000, splatCount: 500_000 },
    { id: 'c', path: 'splats/small.ply', url: 'u', size: 40_000_000, splatCount: 400_000 },
    { id: 'd', path: 'splats/mid.sog', url: 'u', size: 40_000_000 },
  ];

  it('shows how a large source opens on touch devices, sorting equal sizes by path', () => {
    const items = getSplatPickerItems(sources, { isTouchDevice: true });
    expect(items.map(({ id, warning }) => [id, warning])).toEqual([
      ['d', 'shown in pages'], ['c', null], ['b', "may exceed this device's memory"], ['a', 'shown in pages'],
    ]);
  });

  it('leaves desktop rows without touch warnings', () => {
    for (const item of getSplatPickerItems(sources, { isTouchDevice: false })) expect(item.warning).toBeNull();
  });
});

describe('getSplatPickerDescription', () => {
  it('pluralizes for multiple splats', () => {
    expect(getSplatPickerDescription(3))
      .toBe('3 splats found. Pick one to load, or keep the COLMAP scene.');
  });

  it('uses singular phrasing for a lone non-auto-loaded splat', () => {
    expect(getSplatPickerDescription(1))
      .toBe('1 splat found. Pick it to load, or keep the COLMAP scene.');
  });
});

describe('splat picker styles', () => {
  it('places the overlay above the loading overlay', () => {
    expect(getSplatPickerOverlayStyle()).toEqual({ zIndex: Z_INDEX.modalOverlay });
    expect(Z_INDEX.modalOverlay).toBeGreaterThan(Z_INDEX.overlay);
  });

  it('caps the panel to the viewport so the list scrolls internally', () => {
    // Arbitrary viewport-unit Tailwind utilities are not generated in this
    // project, so these dimensions must be applied as inline styles.
    expect(getSplatPickerPanelStyle()).toEqual({ maxWidth: '90vw', maxHeight: '70vh' });
  });
});

describe('splat picker row classes (no Tailwind no-ops)', () => {
  const rowClasses = [SPLAT_PICKER_NONE_ROW_CLASS, SPLAT_PICKER_ROW_CLASS, SPLAT_PICKER_SIZE_CLASS];

  it('avoid Tailwind-style classes that are silent no-ops in this project', () => {
    for (const cls of rowClasses) {
      expect(cls).not.toMatch(/hover:/); // colon-form hover is undefined here
      expect(cls).not.toMatch(/(^|\s)shrink-0(\s|$)/); // must be flex-shrink-0
      expect(cls).not.toMatch(/\[/); // no arbitrary bracket utilities
    }
  });

  it('give the clickable rows a real hover affordance', () => {
    expect(SPLAT_PICKER_NONE_ROW_CLASS).toContain('hover-ds-hover');
    expect(SPLAT_PICKER_ROW_CLASS).toContain('hover-ds-hover');
    expect(SPLAT_PICKER_ROW_CLASS).toContain('cursor-pointer');
  });

  it('keeps the size label from shrinking', () => {
    expect(SPLAT_PICKER_SIZE_CLASS).toContain('flex-shrink-0');
  });
});
