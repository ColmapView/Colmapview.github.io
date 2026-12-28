import type { DatasetManager } from '../../dataset';
import type { Reconstruction } from '../../types/colmap';
import {
  acquireGpuJob,
  getActiveGpuJob,
  releaseGpuJob,
  type GpuJobToken,
} from '../../utils/gpuJobLock';
import {
  createStageTimer,
  formatDurationMs,
  type JobTimingSummary,
} from '../../utils/formatDuration';
import { getTrainedScene, releaseTrainedScene } from '../core/resident';
import type { TrainingSettings } from './settings';
import type { TrainingProgress, trainGaussians } from './train';

export type TrainingJob =
  | {
      status: 'running' | 'preparing';
      progress: TrainingProgress;
      startedAt?: number;
      trainStartedAt?: number;
    }
  | { status: 'failed'; message: string; progress?: TrainingProgress };

function mapTrainingStageLabel(stage: string): string {
  if (stage === 'Preparing PLY') return 'PLY';
  if (stage === 'Training') return 'Train';
  if (stage === 'Matching stereo views' || stage === 'Initializing Gaussians') return 'Init';
  if (stage.startsWith('Starting WebGPU') || stage.startsWith('Reading sparse points') || stage.startsWith('Preparing ')) {
    return 'Photos';
  }
  return 'Setup';
}

export interface TrainingJobControllerHost {
  canDisplayTrainedScene: (file: File) => boolean;
  isSceneReplacementPending: () => boolean;
  addNotification: (type: 'info' | 'warning', message: string, duration?: number) => string;
  removeNotification: (id: string) => void;
  setJob: (job: TrainingJob | null) => void;
  onTimingComplete?: (timing: JobTimingSummary | null) => void;
  flyToFirstValidImage: (scene: Reconstruction, dataset: DatasetManager) => void;
  installTrainedSplat: (scene: Reconstruction, file: File, splats: number | undefined) => boolean;
  getCurrentSceneAndSplat: () => { reconstruction: Reconstruction | null; splatFile: File | undefined };
  revealTrainedModel: () => void;
}

export class TrainingJobController {
  private active: AbortController | null = null;
  private gpuToken: GpuJobToken | null = null;
  private noticeId: string | undefined = undefined;
  private previewStarted = false;
  // The displayed model outlives its job status, including while a retry is running.
  private resident: File | undefined = undefined;
  private readonly host: TrainingJobControllerHost;

  constructor(host: TrainingJobControllerHost) {
    this.host = host;
  }

  getResidentFile(): File | undefined {
    return this.resident;
  }

  releaseResident(): void {
    const file = this.resident;
    this.resident = undefined;
    releaseTrainedScene(file);
  }

  clearNotice(): void {
    if (!this.noticeId) return;
    this.host.removeNotification(this.noticeId);
    this.noticeId = undefined;
  }

  reset(): void {
    this.active?.abort();
    this.active = null;
    this.clearNotice();
    this.host.setJob(null);
  }

  resetPreviewFlag(): void {
    this.previewStarted = false;
  }

  interrupt(): void {
    if (this.active) this.reset();
  }

  dispose(): void {
    this.active?.abort();
    this.active = null;
    this.clearNotice();
    this.releaseResident();
  }

  async run(params: {
    available: boolean;
    scene: Reconstruction | null;
    loading: boolean;
    dataset: DatasetManager;
    train: typeof trainGaussians;
    settings: TrainingSettings;
  }): Promise<void> {
    const { available, scene, loading, dataset, train, settings } = params;
    if (!available || !scene || loading || this.active || this.host.isSceneReplacementPending()) return;
    const gpuToken = acquireGpuJob('training');
    if (!gpuToken) {
      const blocker = getActiveGpuJob();
      const message = blocker === 'sfm'
        ? 'SfM reconstruction is currently using the GPU. Wait for it to finish or cancel it before starting 3DGS training.'
        : 'Another GPU job is already running. Wait for it to finish or cancel it before starting 3DGS training.';
      this.host.addNotification('warning', message, 6000);
      this.host.setJob({ status: 'failed', message });
      return;
    }

    const controller = new AbortController();
    const { signal } = controller;
    this.active = controller;
    this.gpuToken = gpuToken;
    this.clearNotice();

    const announce = ({ splats }: TrainingProgress, elapsedMs?: number) => {
      const count = splats === undefined ? '' : ` · ${splats.toLocaleString()} splats`;
      const duration = elapsedMs === undefined ? '' : ` · ${formatDurationMs(elapsedMs)}`;
      this.noticeId = this.host.addNotification('info', `3DGS training complete${count}${duration}`);
    };

    const startedAt = performance.now();
    let trainStartedAt: number | undefined;
    const timer = createStageTimer();
    timer.enter('Photos');
    let lastStep: TrainingProgress = { stage: 'Starting WebGPU', completed: 0, total: 0 };
    let summary: TrainingProgress | undefined;
    this.host.setJob({ status: 'running', progress: lastStep, startedAt });
    let file: File | undefined;
    try {
      file = await train(scene, signal, (progress) => {
        if (signal.aborted || summary) return;
        timer.enter(mapTrainingStageLabel(progress.stage));
        if (progress.stage === 'Training' && trainStartedAt === undefined) {
          trainStartedAt = performance.now();
        }
        if (progress.stage === 'Preparing PLY') {
          // The packed scene is final. Only its file is still in flight.
          summary = progress.loss === undefined ? { ...progress, loss: lastStep.loss } : progress;
          const elapsedMs = Math.max(0, performance.now() - startedAt);
          this.host.setJob({ status: 'preparing', progress: summary, startedAt, trainStartedAt });
          announce(summary, elapsedMs);
          return;
        }
        if (!this.previewStarted) {
          // Start inside the capture, not at the distant overview. Flying without
          // selecting avoids a photo over the model and leaves later navigation alone.
          this.previewStarted = true;
          this.host.flyToFirstValidImage(scene, dataset);
        }
        if (progress.stage === 'Training') lastStep = progress;
        this.host.setJob({ status: 'running', progress, startedAt, trainStartedAt });
      }, settings);
      if (signal.aborted) return;
      // Installing our own result also changes the active tile and its selection revision.
      this.active = null;
      const progress = summary ?? lastStep;
      const installed = this.host.installTrainedSplat(scene, file, progress.splats);
      const current = this.host.getCurrentSceneAndSplat();
      if (!installed || current.reconstruction !== scene || current.splatFile !== file) {
        this.clearNotice();
        this.host.setJob(null);
        return;
      }
      if (getTrainedScene(file) && this.host.canDisplayTrainedScene(file)) {
        this.resident = file;
      }

      const timing = timer.finish();
      this.host.onTimingComplete?.(timing);
      // Reveal the model once, without clearing the chosen pose or locking the controls.
      this.host.revealTrainedModel();
      // Export follows the active splat, not the last training job.
      this.host.setJob(null);
      if (!summary) announce(progress, timing.totalMs);
    } catch (error) {
      if (!signal.aborted) {
        this.clearNotice();
        this.host.setJob({
          status: 'failed',
          progress: summary,
          message: error instanceof Error ? error.message : String(error),
        });
      }
    } finally {
      if (this.active === controller) this.active = null;
      if (this.gpuToken === gpuToken) this.gpuToken = null;
      releaseGpuJob(gpuToken);
      // A late result, failed install or Spark fallback has no native canvas to take over.
      if (file && file !== this.resident) releaseTrainedScene(file);
    }
  }
}
