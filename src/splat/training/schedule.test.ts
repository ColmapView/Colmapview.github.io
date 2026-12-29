import { describe, expect, it } from 'vitest';
import { computeTrainingSchedule } from './schedule';
import { DEFAULT_TRAINING_SETTINGS, normalizeTrainingSettings, TRAINING_PRESETS } from './settings';

describe('training settings and schedule', () => {
  it('computes the continuous-decay 3000-step schedule with default settings', () => {
    const s = computeTrainingSchedule(3000);
    expect(s).toEqual({
      densifyFrom: 100,
      densifyTo: 1800,
      densifyEvery: 100,
      resetEvery: 0,
      structureEvery: 500,
      blendPruneFrom: 800,
      sh1Start: 300,
      sh2Start: 750,
      sh3Start: 0xffff_ffff,
      shDegree: 2,
      autoLrScale: Math.sqrt(7000 / 3000),
      effectiveLrScale: Math.sqrt(7000 / 3000),
      densifyGradThreshold: 0.0004,
      ssimWeight: 0.2,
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

  it('scales thresholds proportionally while keeping densifyEvery === 100 and resetEvery === 0', () => {
    const s1000 = computeTrainingSchedule(1000);
    expect(s1000).toMatchObject({
      densifyFrom: 100,
      densifyTo: 600,
      densifyEvery: 100,
      resetEvery: 0,
      structureEvery: 500,
      blendPruneFrom: 300,
      sh1Start: 100,
      sh2Start: 250,
    });
    expect(s1000.autoLrScale).toBeCloseTo(1.65, 6);

    for (const [midSteps, densifyTo, blendPruneFrom] of [[1500, 900, 400], [2000, 1200, 500], [3000, 1800, 800]] as const) {
      const sMid = computeTrainingSchedule(midSteps);
      expect(sMid).toMatchObject({
        densifyFrom: 100,
        densifyTo,
        densifyEvery: 100,
        resetEvery: 0,
        structureEvery: 500,
        blendPruneFrom,
      });
      expect(sMid.autoLrScale).toBeCloseTo(Math.min(1.65, Math.sqrt(7000 / midSteps)), 6);
    }

    const s7000 = computeTrainingSchedule(7000);
    expect(s7000).toMatchObject({
      densifyFrom: 100,
      densifyTo: 4200,
      densifyEvery: 100,
      resetEvery: 0,
      structureEvery: 1000,
      blendPruneFrom: 1800,
      sh1Start: 500,
      sh2Start: 1200,
    });
    expect(s7000.autoLrScale).toBe(1.0);

    const s15000 = computeTrainingSchedule(15000);
    expect(s15000).toMatchObject({
      densifyFrom: 500,
      densifyTo: 9000,
      densifyEvery: 100,
      resetEvery: 0,
      structureEvery: 1000,
      blendPruneFrom: 3800,
      sh1Start: 500,
      sh2Start: 1200,
    });
    expect(s15000.autoLrScale).toBeCloseTo(Math.sqrt(7000 / 15000), 6);

    const s30000 = computeTrainingSchedule(30000);
    expect(s30000).toMatchObject({
      densifyFrom: 500,
      densifyTo: 18000,
      densifyEvery: 100,
      resetEvery: 0,
      structureEvery: 1000,
      blendPruneFrom: 7500,
      sh1Start: 500,
      sh2Start: 1200,
      autoLrScale: 0.6,
    });
  });

  it('gates SH activation by shDegree and multiplies effectiveLrScale', () => {
    const lr3000 = Math.sqrt(7000 / 3000);
    const sh0 = computeTrainingSchedule(3000, { shDegree: 0, lrScale: 1.5 });
    expect(sh0.sh1Start).toBe(0xffff_ffff);
    expect(sh0.sh2Start).toBe(0xffff_ffff);
    expect(sh0.effectiveLrScale).toBeCloseTo(lr3000 * 1.5, 6);

    const sh1 = computeTrainingSchedule(3000, { shDegree: 1, lrScale: 0.5 });
    expect(sh1.sh1Start).toBe(300);
    expect(sh1.sh2Start).toBe(0xffff_ffff);
    expect(sh1.sh3Start).toBe(0xffff_ffff);
    expect(sh1.effectiveLrScale).toBeCloseTo(lr3000 * 0.5, 6);

    const sh3 = computeTrainingSchedule(3000, { shDegree: 3 });
    expect(sh3.sh1Start).toBe(300);
    expect(sh3.sh2Start).toBe(750);
    expect(sh3.sh3Start).toBe(1350);

    const sh3Long = computeTrainingSchedule(15000, { shDegree: 3 });
    expect(sh3Long.sh3Start).toBe(2000);

    const tiny = computeTrainingSchedule(200);
    expect(tiny.densifyTo).toBe(0);
    expect(tiny.densifyEvery).toBe(100);
    expect(computeTrainingSchedule(100).autoLrScale).toBe(1.0);
  });
});
