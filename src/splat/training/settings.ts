import { hasMobileSceneBudget } from '../../paging/policy';

export type TrainingQualityPreset = 'fast' | 'balanced' | 'high' | 'ultra';

export type TrainingSettings = {
  steps: number;                // 1000 | 3000 | 7000 | 15000 | 30000 (default 3000)
  maxImageSize: number;         // 640 | 960 | 1280 | 1600 | 2048 (default 1280)
  shDegree: 0 | 1 | 2 | 3;      // default 2
  maxGaussians: number;         // 0 = Auto, else cap (250_000 | 500_000 | 1_000_000 | 1_850_000)
  lrScale: number;              // user multiplier on auto-scaled LR (default 1.0)
  densifyGradThreshold: number; // default 0.00060
  ssimWeight: number;           // D-SSIM lambda in [0, 0.5] (default 0.3)
  batchViews?: 0 | 1 | 2 | 4;   // 0 = Auto (resolves to 1 after Wave 6 kernel fusion; 2/4 opt-in)
  earlyStop?: boolean;          // opt-in adaptive plateau halting (default false)
  exposureCompensation?: boolean; // opt-in per-view 3x4 affine exposure compensation (default false)
};

export const DEFAULT_TRAINING_SETTINGS: TrainingSettings = {
  steps: 3000,
  maxImageSize: 1280,
  shDegree: 2,
  maxGaussians: 0,
  lrScale: 1.0,
  densifyGradThreshold: 0.0004,
  ssimWeight: 0.2,
  batchViews: 0,
};

export const TRAINING_PRESETS: Record<TrainingQualityPreset, TrainingSettings> = {
  fast: {
    steps: 1000,
    maxImageSize: 640,
    shDegree: 1,
    maxGaussians: 250_000,
    lrScale: 1.0,
    densifyGradThreshold: 0.0006,
    ssimWeight: 0.2,
  },
  balanced: { ...DEFAULT_TRAINING_SETTINGS },
  high: {
    steps: 7000,
    maxImageSize: 1280,
    shDegree: 2,
    maxGaussians: 1_000_000,
    lrScale: 1.0,
    densifyGradThreshold: 0.00035,
    ssimWeight: 0.2,
  },
  ultra: {
    steps: 15000,
    maxImageSize: 1600,
    shDegree: 3,
    maxGaussians: 1_850_000,
    lrScale: 1.0,
    densifyGradThreshold: 0.0003,
    ssimWeight: 0.2,
  },
};

function clampFinite(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeShDegree(value: number | undefined): 0 | 1 | 2 | 3 {
  if (value === 0 || value === 1 || value === 2 || value === 3) return value;
  return DEFAULT_TRAINING_SETTINGS.shDegree;
}

function normalizeBatchViews(value: number | undefined): 0 | 1 | 2 | 4 {
  if (value === 0 || value === 1 || value === 2 || value === 4) return value;
  return 0;
}

export function getDefaultTrainingSettings(mobile = hasMobileSceneBudget()): TrainingSettings {
  return mobile ? { ...TRAINING_PRESETS.fast } : { ...DEFAULT_TRAINING_SETTINGS };
}

export function normalizeTrainingSettings(partial?: Partial<TrainingSettings>): TrainingSettings {
  const d = DEFAULT_TRAINING_SETTINGS;
  return {
    steps: typeof partial?.steps === 'number' && Number.isFinite(partial.steps) && partial.steps >= 1
      ? Math.floor(partial.steps)
      : d.steps,
    maxImageSize: typeof partial?.maxImageSize === 'number' && Number.isFinite(partial.maxImageSize) && partial.maxImageSize >= 0
      ? Math.floor(partial.maxImageSize)
      : d.maxImageSize,
    shDegree: normalizeShDegree(partial?.shDegree),
    maxGaussians: partial?.maxGaussians !== undefined && Number.isFinite(partial.maxGaussians) && partial.maxGaussians > 0
      ? Math.floor(partial.maxGaussians)
      : d.maxGaussians,
    lrScale: clampFinite(partial?.lrScale, d.lrScale, 0.1, 4.0),
    densifyGradThreshold: clampFinite(partial?.densifyGradThreshold, d.densifyGradThreshold, 1e-5, 0.01),
    ssimWeight: clampFinite(partial?.ssimWeight, d.ssimWeight, 0.0, 0.5),
    batchViews: normalizeBatchViews(partial?.batchViews),
    ...(partial?.earlyStop ? { earlyStop: true } : {}),
    ...(partial?.exposureCompensation ? { exposureCompensation: true } : {}),
  };
}
