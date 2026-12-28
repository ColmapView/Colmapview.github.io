import {
  TRAINING_PRESETS,
  type TrainingQualityPreset,
  type TrainingSettings,
} from '../../../splat/training/settings';

export type TrainingPresetChoice = TrainingQualityPreset | 'custom';

export const BASE_QUALITY_PRESET_OPTIONS: readonly { readonly value: TrainingQualityPreset; readonly label: string }[] = [
  { value: 'fast', label: 'Fast' },
  { value: 'balanced', label: 'Balanced' },
  { value: 'high', label: 'High' },
  { value: 'ultra', label: 'Ultra' },
];

export const TRAINING_STEPS_OPTIONS = [
  { value: '1000', label: '1,000' },
  { value: '3000', label: '3,000' },
  { value: '7000', label: '7,000' },
  { value: '15000', label: '15,000' },
  { value: '30000', label: '30,000' },
] as const;

export const TRAINING_RESOLUTION_OPTIONS = ['640', '960', '1280', '1600', '2048'].map((value) => ({
  value,
  label: `${value}px`,
}));

function settingsMatchPreset(settings: TrainingSettings, preset: TrainingSettings): boolean {
  return settings.steps === preset.steps
    && settings.maxImageSize === preset.maxImageSize
    && settings.shDegree === preset.shDegree
    && settings.maxGaussians === preset.maxGaussians
    && settings.lrScale === preset.lrScale
    && settings.densifyGradThreshold === preset.densifyGradThreshold
    && settings.ssimWeight === preset.ssimWeight;
}

export function getActiveTrainingPreset(settings: TrainingSettings): TrainingPresetChoice {
  for (const option of BASE_QUALITY_PRESET_OPTIONS) {
    if (settingsMatchPreset(settings, TRAINING_PRESETS[option.value])) {
      return option.value;
    }
  }
  return 'custom';
}

export function getQualityPresetOptions(
  activePreset: TrainingPresetChoice,
): readonly { readonly value: TrainingPresetChoice; readonly label: string }[] {
  if (activePreset === 'custom') {
    return [...BASE_QUALITY_PRESET_OPTIONS, { value: 'custom', label: 'Custom' }];
  }
  return BASE_QUALITY_PRESET_OPTIONS;
}
