import { DEFAULT_TRAINING_SETTINGS, type TrainingSettings } from './settings';

export type TrainingSchedule = {
  readonly densifyFrom: number;
  readonly densifyTo: number;
  readonly densifyEvery: number;
  readonly resetEvery: number;
  readonly structureEvery: number;
  readonly blendPruneFrom: number;
  readonly sh1Start: number;
  readonly sh2Start: number;
  readonly shDegree: 0 | 1 | 2;
  readonly autoLrScale: number;
  readonly effectiveLrScale: number;
  readonly densifyGradThreshold: number;
  readonly ssimWeight: number;
};

const REFERENCE_STEPS = 3000;
const DENSIFY_EVERY = 100;
const SH_DISABLED_STEP = 0xffff_ffff;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function align100(n: number): number {
  return Math.max(100, Math.round(n / 100) * 100);
}

/** Compute a step-scaled optimization schedule and LR multiplier.
 * For 1000 < steps <= 3000 with default settings, every threshold matches the baseline constants exactly.
 * Short runs (<= 1000) scale densification/reset windows to fit without inflating LR above 1.0x. */
export function computeTrainingSchedule(steps: number, settings?: Partial<TrainingSettings>): TrainingSchedule {
  const shDegree = settings?.shDegree ?? DEFAULT_TRAINING_SETTINGS.shDegree;
  let densifyFrom: number;
  let densifyTo: number;
  let resetEvery: number;
  let structureEvery: number;
  let blendPruneFrom: number;
  if (steps > REFERENCE_STEPS) {
    densifyFrom = align100(clamp(Math.round(steps * (100 / REFERENCE_STEPS)), 100, 500));
    densifyTo = align100(clamp(Math.round(steps * (1600 / REFERENCE_STEPS)), densifyFrom, Math.max(densifyFrom, steps - 300)));
    resetEvery = align100(clamp(Math.round(steps * (1200 / REFERENCE_STEPS)), 1200, 3000));
    structureEvery = align100(clamp(Math.round(steps * (500 / REFERENCE_STEPS)), 500, 1000));
    blendPruneFrom = align100(clamp(Math.round(steps * (700 / REFERENCE_STEPS)), 700, Math.max(700, densifyTo)));
  } else if (steps <= 1000) {
    densifyFrom = 100;
    densifyTo = steps < 300
      ? 0
      : align100(clamp(Math.round(steps * (1600 / REFERENCE_STEPS)), 100, Math.max(100, steps - 300)));
    resetEvery = align100(clamp(Math.round(steps * (1200 / REFERENCE_STEPS)), 400, 1200));
    structureEvery = 500;
    blendPruneFrom = align100(clamp(Math.round(steps * (700 / REFERENCE_STEPS)), 200, Math.max(200, densifyTo)));
  } else {
    densifyFrom = 100;
    densifyTo = 1600;
    resetEvery = 1200;
    structureEvery = 500;
    blendPruneFrom = 700;
  }
  const sh1Start = shDegree >= 1 ? Math.min(1000, Math.max(1, Math.round(steps * (500 / REFERENCE_STEPS)))) : SH_DISABLED_STEP;
  const sh2Start = shDegree >= 2 ? Math.min(2000, Math.max(sh1Start + 1, Math.round(steps * (1000 / REFERENCE_STEPS)))) : SH_DISABLED_STEP;
  const autoLrScale = steps <= REFERENCE_STEPS ? 1.0 : clamp(Math.sqrt(REFERENCE_STEPS / Math.max(1, steps)), 0.45, 1.0);
  const userLrScale = clamp(settings?.lrScale ?? DEFAULT_TRAINING_SETTINGS.lrScale, 0.1, 4.0);
  const effectiveLrScale = autoLrScale * userLrScale;
  const densifyGradThreshold = clamp(settings?.densifyGradThreshold ?? DEFAULT_TRAINING_SETTINGS.densifyGradThreshold, 1e-5, 0.01);
  const ssimWeight = clamp(settings?.ssimWeight ?? DEFAULT_TRAINING_SETTINGS.ssimWeight, 0.0, 0.5);

  return {
    densifyFrom,
    densifyTo,
    densifyEvery: DENSIFY_EVERY,
    resetEvery,
    structureEvery,
    blendPruneFrom,
    sh1Start,
    sh2Start,
    shDegree,
    autoLrScale,
    effectiveLrScale,
    densifyGradThreshold,
    ssimWeight,
  };
}
