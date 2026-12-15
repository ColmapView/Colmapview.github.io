export type TrainingSettings = {
  steps: number;
  maxImageSize: number;
};

export const DEFAULT_TRAINING_SETTINGS: TrainingSettings = {
  steps: 3000,
  maxImageSize: 1280,
};
