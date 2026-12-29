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
  readonly sh3Start: number;
  readonly shDegree: 0 | 1 | 2 | 3;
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
 * Uses continuous per-step opacity decay (resetEvery = 0) during densification
 * to avoid periodic global opacity-reset cliffs, scales densifyTo to 60% of steps,
 * and staggers SH activation off structure-tensor observation ticks. */
export function computeTrainingSchedule(steps: number, settings?: Partial<TrainingSettings>): TrainingSchedule {
  const shDegree = settings?.shDegree ?? DEFAULT_TRAINING_SETTINGS.shDegree;
  const densifyFrom = steps <= 7000
    ? 100
    : align100(clamp(Math.round(steps * (100 / REFERENCE_STEPS)), 100, 500));
  const densifyTo = steps < 300
    ? 0
    : align100(clamp(Math.round(steps * 0.60), densifyFrom, Math.max(densifyFrom, steps - 300)));
  const resetEvery = 0;
  const structureEvery = steps <= REFERENCE_STEPS
    ? 500
    : align100(clamp(Math.round(steps * (500 / REFERENCE_STEPS)), 500, 1000));
  const blendPruneFrom = steps < 300
    ? 200
    : align100(clamp(Math.round(steps * 0.25), 200, Math.max(200, densifyTo)));
  const sh1Start = shDegree >= 1 ? Math.min(500, Math.max(1, Math.round(steps * 0.10))) : SH_DISABLED_STEP;
  const sh2Start = shDegree >= 2 ? Math.min(1200, Math.max(sh1Start + 1, Math.round(steps * 0.25))) : SH_DISABLED_STEP;
  const sh3Start = shDegree >= 3 ? Math.min(2000, Math.max(sh2Start + 1, Math.round(steps * 0.45))) : SH_DISABLED_STEP;
  const autoLrScale = steps < 200
    ? 1.0
    : clamp(Math.sqrt(7000 / Math.max(1, steps)), 0.6, 1.65);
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
    sh3Start,
    shDegree,
    autoLrScale,
    effectiveLrScale,
    densifyGradThreshold,
    ssimWeight,
  };
}
