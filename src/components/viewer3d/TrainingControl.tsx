import { useCallback, useEffect, useRef, useState } from 'react';
import { ReloadIcon, SplatTrainingIcon } from '../../icons';
import { DEFAULT_TRAINING_SETTINGS } from '../../splat/training/settings';
import type { trainGaussians } from '../../splat/training/train';
import { useReconstructionStore } from '../../store';
import { ControlButton } from './ControlComponents';
import { TrainingPanel } from './panels/TrainingPanel';
import { subscribeOpenAndStartTraining } from './trainingTrigger';
import { useTrainingStoreFacade } from './useTrainingStoreFacade';
import type { ViewerControlPanelState } from './useViewerControlPanelState';

const trainLocally: typeof trainGaussians = async (scene, signal, report, settings) => {
  if (!navigator.gpu) {
    throw new Error('WebGPU is unavailable. Open the viewer over HTTPS or localhost in a WebGPU-capable browser with hardware acceleration enabled.');
  }
  // Keep the WebGPU-only kernels out of startup and browsers without GPU support.
  const { trainGaussians } = await import('../../splat/training/train');
  signal.throwIfAborted();
  return trainGaussians(scene, signal, report, settings);
};

const trainingGlyph = <SplatTrainingIcon className="w-6 h-6" />;

export function TrainingControl({ activePanel, setActivePanel }: ViewerControlPanelState) {
  // The portal unmounts on pointer leave. Only the toolbar owns the job and its settings.
  const { available, loading, job, run, reset } = useTrainingStoreFacade();
  const [settings, setSettings] = useState(DEFAULT_TRAINING_SETTINGS);
  const [pendingAutoStart, setPendingAutoStart] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingAnchorRef = useRef<{
    vfs: ReturnType<typeof useReconstructionStore.getState>['sceneVfs'];
    rec: ReturnType<typeof useReconstructionStore.getState>['reconstruction'];
  } | null>(null);
  const setActivePanelRef = useRef(setActivePanel);
  useEffect(() => {
    setActivePanelRef.current = setActivePanel;
  });

  const cancelPendingAutoStart = useCallback(() => {
    pendingAnchorRef.current = null;
    setPendingAutoStart(false);
  }, []);

  useEffect(() => {
    const unsubscribeTrigger = subscribeOpenAndStartTraining(() => {
      const state = useReconstructionStore.getState();
      pendingAnchorRef.current = { vfs: state.sceneVfs, rec: state.reconstruction };
      setPendingAutoStart(true);
      setActivePanelRef.current('training');
    });
    const unsubscribeStore = useReconstructionStore.subscribe((state) => {
      const anchor = pendingAnchorRef.current;
      if (!anchor) return;
      if (state.sceneVfs !== anchor.vfs) {
        cancelPendingAutoStart();
        return;
      }
      if (anchor.rec !== null && state.reconstruction !== anchor.rec) {
        cancelPendingAutoStart();
      }
    });
    return () => {
      unsubscribeTrigger();
      unsubscribeStore();
      pendingAnchorRef.current = null;
    };
  }, [cancelPendingAutoStart]);

  useEffect(() => {
    if (!pendingAutoStart) return;
    if (job) {
      queueMicrotask(cancelPendingAutoStart);
      return;
    }
    if (!available || loading) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      cancelPendingAutoStart();
      setActivePanelRef.current('training');
      void run(trainLocally, settings);
    });
    return () => { active = false; };
  }, [available, cancelPendingAutoStart, job, loading, pendingAutoStart, run, settings]);

  if (!available) return null;

  const busy = job?.status === 'running' || job?.status === 'preparing';
  let icon = trainingGlyph;
  let description: string | undefined;
  if (busy) {
    const { stage, completed, total } = job.progress;
    const percent = job.status === 'running' && total > 1 ? `${Math.floor(100 * completed / total)}%` : undefined;
    description = percent ? `${stage}: ${percent}` : stage;
    if (activePanel !== 'training') {
      icon = percent
        ? <span aria-hidden="true" className="text-[10px] font-semibold tracking-tight">{percent}</span>
        : <ReloadIcon className="w-6 h-6 animate-spin" />;
    }
  } else if (job?.status === 'failed') {
    description = job.progress ? 'PLY export failed' : 'Training failed';
    icon = (
      <>
        {trainingGlyph}
        <span aria-hidden="true" className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full bg-ds-error" />
      </>
    );
  }

  return (
    <ControlButton
      panelId="training"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      buttonRef={trigger}
      icon={icon}
      tooltip="3DGS training"
      description={description}
      isActive={busy}
      onClick={() => setActivePanel('training')}
      panelTitle="3DGS training"
    >
      <TrainingPanel
        settings={settings}
        onSettingsChange={setSettings}
        job={job}
        loading={loading}
        onTrain={() => {
          // Train and Cancel replace one another; keep focus inside the control.
          trigger.current?.focus({ preventScroll: true });
          void run(trainLocally, settings);
        }}
        onCancel={() => {
          trigger.current?.focus({ preventScroll: true });
          cancelPendingAutoStart();
          reset();
        }}
      />
    </ControlButton>
  );
}
