export type TrainingQualityPreset = 'fast' | 'balanced' | 'high' | 'ultra';

export type TrainingSettings = {
  steps: number;                // 1000 | 3000 | 7000 | 15000 | 30000 (default 3000)
  maxImageSize: number;         // 640 | 960 | 1280 | 1600 | 2048 (default 1280)
  shDegree: 0 | 1 | 2;          // default 2
  maxGaussians: number;         // 0 = Auto, else cap (250_000 | 500_000 | 1_000_000 | 1_850_000)
  lrScale: number;              // user multiplier on auto-scaled LR (default 1.0)
  densifyGradThreshold: number; // default 0.00060
  ssimWeight: number;           // D-SSIM lambda in [0, 0.5] (default 0.2)
};

export const DEFAULT_TRAINING_SETTINGS: TrainingSettings = {
  steps: 3000,
  maxImageSize: 1280,
  shDegree: 2,
  maxGaussians: 0,
  lrScale: 1.0,
  densifyGradThreshold: 0.0006,
  ssimWeight: 0.3,
};

export const TRAINING_PRESETS: Record<TrainingQualityPreset, TrainingSettings> = {
  fast: {
    steps: 1000,
    maxImageSize: 640,
    shDegree: 1,
    maxGaussians: 250_000,
    lrScale: 1.0,
    densifyGradThreshold: 0.0008,
    ssimWeight: 0.3,
  },
  balanced: { ...DEFAULT_TRAINING_SETTINGS },
  high: {
    steps: 7000,
    maxImageSize: 1280,
    shDegree: 2,
    maxGaussians: 1_000_000,
    lrScale: 1.0,
    densifyGradThreshold: 0.0005,
    ssimWeight: 0.3,
  },
  ultra: {
    steps: 15000,
    maxImageSize: 1600,
    shDegree: 2,
    maxGaussians: 1_850_000,
    lrScale: 1.0,
    densifyGradThreshold: 0.0004,
    ssimWeight: 0.3,
  },
};

function clampFinite(value: number | undefined, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function normalizeShDegree(value: number | undefined): 0 | 1 | 2 {
  if (value === 0 || value === 1 || value === 2) return value;
  return DEFAULT_TRAINING_SETTINGS.shDegree;
}

export function normalizeTrainingSettings(partial?: Partial<TrainingSettings>): TrainingSettings {
  const d = DEFAULT_TRAINING_SETTINGS;
  return {
    steps: partial?.steps ?? d.steps,
    maxImageSize: partial?.maxImageSize ?? d.maxImageSize,
    shDegree: normalizeShDegree(partial?.shDegree),
    maxGaussians: partial?.maxGaussians !== undefined && Number.isFinite(partial.maxGaussians) && partial.maxGaussians > 0
      ? Math.floor(partial.maxGaussians)
      : d.maxGaussians,
    lrScale: clampFinite(partial?.lrScale, d.lrScale, 0.1, 4.0),
    densifyGradThreshold: clampFinite(partial?.densifyGradThreshold, d.densifyGradThreshold, 1e-5, 0.01),
    ssimWeight: clampFinite(partial?.ssimWeight, d.ssimWeight, 0.0, 0.5),
  };
}
