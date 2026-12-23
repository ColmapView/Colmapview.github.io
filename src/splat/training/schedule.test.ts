import { describe, expect, it } from 'vitest';
import { computeTrainingSchedule } from './schedule';
import { DEFAULT_TRAINING_SETTINGS, normalizeTrainingSettings, TRAINING_PRESETS } from './settings';

describe('training settings and schedule', () => {
  it('matches legacy 3000-step constants bit-for-bit with default settings', () => {
    const s = computeTrainingSchedule(3000);
    expect(s).toEqual({
      densifyFrom: 100,
      densifyTo: 1600,
      densifyEvery: 100,
      resetEvery: 1200,
      structureEvery: 500,
      blendPruneFrom: 700,
      sh1Start: 500,
      sh2Start: 1000,
      shDegree: 2,
      autoLrScale: 1.0,
      effectiveLrScale: 1.0,
      densifyGradThreshold: 0.0006,
      ssimWeight: 0.3,
    });
  });

  it('normalizes legacy partial settings safely and preserves presets', () => {
    expect(normalizeTrainingSettings({ steps: 1500, maxImageSize: 960 })).toEqual({
      ...DEFAULT_TRAINING_SETTINGS,
      steps: 1500,
      maxImageSize: 960,
    });
    expect(normalizeTrainingSettings({ lrScale: 10, densifyGradThreshold: 0, ssimWeight: 0.9 })).toMatchObject({
      lrScale: 4.0,
      densifyGradThreshold: 1e-5,
      ssimWeight: 0.5,
    });
    expect(TRAINING_PRESETS.fast.steps).toBe(1000);
    expect(TRAINING_PRESETS.balanced).toEqual(DEFAULT_TRAINING_SETTINGS);
    expect(TRAINING_PRESETS.high.steps).toBe(7000);
    expect(TRAINING_PRESETS.ultra.steps).toBe(15000);
  });

  it('scales thresholds proportionally while keeping densifyEvery === 100', () => {
    const s1000 = computeTrainingSchedule(1000);
    expect(s1000).toMatchObject({
      densifyFrom: 100,
      densifyTo: 500,
      densifyEvery: 100,
      resetEvery: 400,
      structureEvery: 500,
      blendPruneFrom: 200,
      sh1Start: 167,
      sh2Start: 333,
      autoLrScale: 1.0,
    });

    for (const midSteps of [1500, 2000, 3000]) {
      expect(computeTrainingSchedule(midSteps)).toMatchObject({
        densifyFrom: 100,
        densifyTo: 1600,
        densifyEvery: 100,
        resetEvery: 1200,
        structureEvery: 500,
        blendPruneFrom: 700,
        autoLrScale: 1.0,
      });
    }

    const s7000 = computeTrainingSchedule(7000);
    expect(s7000).toMatchObject({
      densifyFrom: 200,
      densifyTo: 3700,
      densifyEvery: 100,
      resetEvery: 2800,
      structureEvery: 1000,
      blendPruneFrom: 1600,
      sh1Start: 1000,
      sh2Start: 2000,
    });
    expect(s7000.autoLrScale).toBeCloseTo(Math.sqrt(3000 / 7000), 6);

    const s15000 = computeTrainingSchedule(15000);
    expect(s15000).toMatchObject({
      densifyFrom: 500,
      densifyTo: 8000,
      densifyEvery: 100,
      resetEvery: 3000,
      structureEvery: 1000,
      blendPruneFrom: 3500,
      sh1Start: 1000,
      sh2Start: 2000,
      autoLrScale: 0.45,
    });

    const s30000 = computeTrainingSchedule(30000);
    expect(s30000).toMatchObject({
      densifyFrom: 500,
      densifyTo: 16000,
      densifyEvery: 100,
      resetEvery: 3000,
      structureEvery: 1000,
      blendPruneFrom: 7000,
      sh1Start: 1000,
      sh2Start: 2000,
      autoLrScale: 0.45,
    });
  });

  it('gates SH activation by shDegree and multiplies effectiveLrScale', () => {
    const sh0 = computeTrainingSchedule(3000, { shDegree: 0, lrScale: 1.5 });
    expect(sh0.sh1Start).toBe(0xffff_ffff);
    expect(sh0.sh2Start).toBe(0xffff_ffff);
    expect(sh0.effectiveLrScale).toBeCloseTo(1.5, 6);

    const sh1 = computeTrainingSchedule(3000, { shDegree: 1, lrScale: 0.5 });
    expect(sh1.sh1Start).toBe(500);
    expect(sh1.sh2Start).toBe(0xffff_ffff);
    expect(sh1.effectiveLrScale).toBeCloseTo(0.5, 6);

    const tiny = computeTrainingSchedule(200);
    expect(tiny.densifyTo).toBe(0);
    expect(tiny.densifyEvery).toBe(100);
  });
});
