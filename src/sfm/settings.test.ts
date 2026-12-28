import { describe, expect, it } from 'vitest';
import type { SfmSessionLayer } from '../store/core/sceneLayers';
import type { VfsPath } from '../vfs/types';
import {
  DEFAULT_SFM_SETTINGS,
  SFM_CAMERA_GROUPING_OPTIONS,
  SFM_DETECTOR_VERSION,
  SFM_LENS_OPTIONS,
  SFM_MAX_IMAGE_SIZE_OPTIONS,
  SFM_PAIRING_OPTIONS,
  canExtendSfmSession,
  computeDetectFingerprint,
  resolveRefineIntrinsics,
} from './settings';
import type { SfmLensModel, SfmSettings } from './types';

// Mirrors REFINE_BIT in vendor/websfm-core/src/core/sfm/reconstruction.js:511.
const UPSTREAM_REFINE_BIT: Readonly<Record<string, number>> = {
  f: 1,
  cxcy: 2,
  k1: 4,
  k2: 8,
  k3: 16,
  k4: 32,
  p: 256,
  b1: 512,
  b2: 1024,
};

function upstreamRefineModeMask(spec: string): number {
  if (!spec || spec === 'none') return 0;
  let mask = 0;
  for (const tok of spec.split(',')) {
    mask |= UPSTREAM_REFINE_BIT[tok.trim()] ?? 0;
  }
  return mask;
}

function makeSession(overrides: Partial<SfmSessionLayer> = {}): SfmSessionLayer {
  const settings: SfmSettings = overrides.settings ?? DEFAULT_SFM_SETTINGS;
  return {
    opfsDirectoryName: 'test-overlay',
    detectSettingsFingerprint: computeDetectFingerprint(settings),
    settings,
    uuidToPath: new Map([['u1', 'images/a.jpg' as VfsPath]]),
    pathToUuid: new Map([['images/a.jpg' as VfsPath, 'u1']]),
    baseSnapshot: {},
    secondaryModels: [],
    extendable: true,
    ...overrides,
  };
}

describe('settings', () => {
  it('defines expected default settings and option lists', () => {
    expect(DEFAULT_SFM_SETTINGS).toEqual({
      maxImageSize: 1600,
      pairing: 'auto',
      lensModel: 'radial',
      cameraGrouping: 'auto',
    });

    expect(SFM_MAX_IMAGE_SIZE_OPTIONS.map((o) => o.value)).toEqual([1024, 1600, 2048, 0]);
    expect(SFM_MAX_IMAGE_SIZE_OPTIONS.find((o) => o.value === 1600)?.label).toBe('1600px');
    expect(SFM_MAX_IMAGE_SIZE_OPTIONS.find((o) => o.value === 0)?.label).toBe('Full');

    expect(SFM_PAIRING_OPTIONS.map((o) => o.value)).toEqual([
      'auto',
      'sequential',
      'exhaustive',
      'retrieval',
    ]);
    expect(SFM_LENS_OPTIONS.map((o) => o.value)).toEqual([
      'radial',
      'radial2',
      'opencv',
      'full_opencv',
      'pinhole',
    ]);
    expect(SFM_CAMERA_GROUPING_OPTIONS.map((o) => o.value)).toEqual([
      'auto',
      'shared',
      'per-image',
    ]);
  });

  it('computes deterministic detect fingerprints', () => {
    expect(SFM_DETECTOR_VERSION).toBe('sift-v1');
    expect(computeDetectFingerprint({ maxImageSize: 1600 })).toBe('sift-v1:max=1600');
    expect(computeDetectFingerprint({ maxImageSize: 0 })).toBe('sift-v1:max=0');
    expect(computeDetectFingerprint(DEFAULT_SFM_SETTINGS)).toBe('sift-v1:max=1600');
    expect(computeDetectFingerprint({ maxImageSize: 1600 }, '')).toBe('sift-v1:max=1600');
    expect(computeDetectFingerprint({ maxImageSize: 1600 }, 'abc123')).toBe('sift-v1:max=1600:mask=abc123');
    expect(computeDetectFingerprint({ maxImageSize: 1600 }, 'abc123')).not.toBe(
      computeDetectFingerprint({ maxImageSize: 1600 }, 'def456'),
    );
  });

  it('maps lens models to exact upstream REFINE_BIT tokens and never emits b1/b2', () => {
    const expected: Record<SfmLensModel, { spec: string; mask: number }> = {
      pinhole: { spec: 'f', mask: 1 },
      radial: { spec: 'f,k1', mask: 1 | 4 },
      radial2: { spec: 'f,k1,k2', mask: 1 | 4 | 8 },
      opencv: { spec: 'f,cxcy,k1,k2,p', mask: 1 | 2 | 4 | 8 | 256 },
      full_opencv: { spec: 'f,cxcy,k1,k2,k3,p', mask: 1 | 2 | 4 | 8 | 16 | 256 },
    };

    for (const [model, { spec, mask }] of Object.entries(expected) as Array<
      [SfmLensModel, { spec: string; mask: number }]
    >) {
      const resolved = resolveRefineIntrinsics(model);
      expect(resolved).toBe(spec);
      expect(upstreamRefineModeMask(resolved)).toBe(mask);
      const tokens = resolved.split(',');
      expect(tokens).not.toContain('b1');
      expect(tokens).not.toContain('b2');
      expect(tokens).not.toContain('k4');
      expect(mask & (512 | 1024)).toBe(0);
    }
  });

  describe('canExtendSfmSession', () => {
    it('returns ok when session is extendable and settings match', () => {
      const session = makeSession();
      expect(canExtendSfmSession(session, DEFAULT_SFM_SETTINGS)).toEqual({ ok: true });
      // Pairing change does not block extending an existing reconstruction.
      expect(
        canExtendSfmSession(session, { ...DEFAULT_SFM_SETTINGS, pairing: 'exhaustive' }),
      ).toEqual({ ok: true });
    });

    it('rejects null session', () => {
      const res = canExtendSfmSession(null, DEFAULT_SFM_SETTINGS);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toMatch(/no previous/i);
    });

    it('rejects non-extendable session with custom or default reason', () => {
      const withReason = makeSession({
        extendable: false,
        nonExtendableReason: 'Deleted too many cameras.',
      });
      expect(canExtendSfmSession(withReason, DEFAULT_SFM_SETTINGS)).toEqual({
        ok: false,
        reason: 'Deleted too many cameras.',
      });

      const withoutReason = makeSession({ extendable: false });
      const res = canExtendSfmSession(withoutReason, DEFAULT_SFM_SETTINGS);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toMatch(/cannot be extended/i);
    });

    it('rejects mismatched detect fingerprint with human-readable labels', () => {
      const session = makeSession({ settings: { ...DEFAULT_SFM_SETTINGS, maxImageSize: 1024 } });
      const res = canExtendSfmSession(session, DEFAULT_SFM_SETTINGS);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.reason).toContain('1024px → 1600px');
        expect(res.reason).not.toContain('sift-v1:');
      }
    });

    it('rejects mismatched lens model with display labels', () => {
      const session = makeSession({ settings: { ...DEFAULT_SFM_SETTINGS, lensModel: 'opencv' } });
      const res = canExtendSfmSession(session, DEFAULT_SFM_SETTINGS);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toContain('OpenCV → Radial (k1)');
    });

    it('rejects mismatched camera grouping with display labels', () => {
      const session = makeSession({
        settings: { ...DEFAULT_SFM_SETTINGS, cameraGrouping: 'shared' },
      });
      const res = canExtendSfmSession(session, DEFAULT_SFM_SETTINGS);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.reason).toContain('Shared → Auto');
    });
  });
});
