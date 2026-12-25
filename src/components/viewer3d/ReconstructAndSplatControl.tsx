import { useCallback, useEffect, useRef, useState } from 'react';
import { ReloadIcon, SfmReconstructIcon, SplatTrainingIcon } from '../../icons';
import { DEFAULT_SFM_SETTINGS, canExtendSfmSession } from '../../sfm/settings';
import { DEFAULT_TRAINING_SETTINGS } from '../../splat/training/settings';
import type { trainGaussians } from '../../splat/training/train';
import {
  getLiveReconstructionState,
  subscribeReconstructionState,
} from '../../store/selectors/reconstructionSelectors';
import { ControlButton } from './ControlComponents';
import { ReconstructAndSplatPanel, type ReconstructTab } from './panels/ReconstructAndSplatPanel';
import { registerSfmTrigger } from './sfmTrigger';
import { requestOpenAndStartTraining, subscribeOpenAndStartTraining } from './trainingTrigger';
import { useSfmStoreFacade } from './useSfmStoreFacade';
import { useTrainingStoreFacade } from './useTrainingStoreFacade';
import type { ViewerControlPanelState } from './useViewerControlPanelState';

const trainLocally: typeof trainGaussians = async (scene, signal, report, settings) => {
  if (!navigator.gpu) {
    throw new Error('WebGPU is unavailable. Open the viewer over HTTPS or localhost in a WebGPU-capable browser with hardware acceleration enabled.');
  }
  const { trainGaussians } = await import('../../splat/training/train');
  signal.throwIfAborted();
  return trainGaussians(scene, signal, report, settings);
};

const reconstructGlyph = <SplatTrainingIcon className="w-6 h-6" />;
const sfmGlyph = <SfmReconstructIcon className="w-6 h-6" />;

export function ReconstructAndSplatControl({ activePanel, setActivePanel }: ViewerControlPanelState) {
  const sfm = useSfmStoreFacade();
  const training = useTrainingStoreFacade();
  const [sfmSettings, setSfmSettings] = useState(DEFAULT_SFM_SETTINGS);
  const [trainingSettings, setTrainingSettings] = useState(DEFAULT_TRAINING_SETTINGS);
  const [userTab, setUserTab] = useState<ReconstructTab | null>(null);
  const [pendingAutoStart, setPendingAutoStart] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingAnchorRef = useRef<{
    sceneGeneration: number;
    vfs: ReturnType<typeof getLiveReconstructionState>['sceneVfs'];
    rec: ReturnType<typeof getLiveReconstructionState>['reconstruction'];
  } | null>(null);
  const setActivePanelRef = useRef(setActivePanel);
  useEffect(() => {
    setActivePanelRef.current = setActivePanel;
  });

  const sfmBusy = sfm.job?.status === 'running';
  const trainingBusy = training.job?.status === 'running' || training.job?.status === 'preparing';
  const defaultTab: ReconstructTab =
    !sfmBusy && sfm.hasSparseModel && training.available
      ? 'training'
      : sfm.available
        ? 'sfm'
        : 'training';
  const activeTab: ReconstructTab = userTab ?? defaultTab;

  const extendCheck = canExtendSfmSession(sfm.sfmSessionLayer, sfmSettings);
  const defaultSfmMode: 'fresh' | 'extend' =
    sfm.sfmSessionLayer && extendCheck.ok && sfm.unregisteredCount > 0 ? 'extend' : 'fresh';

  const cancelPendingAutoStart = useCallback(() => {
    pendingAnchorRef.current = null;
    setPendingAutoStart(false);
  }, []);

  const triggerStateRef = useRef({
    sfmSettings,
    trainingMaxImageSize: trainingSettings.maxImageSize,
    defaultSfmMode,
    runSfm: sfm.run,
    sfmAvailable: sfm.available,
    sfmLoading: sfm.loading,
  });
  useEffect(() => {
    triggerStateRef.current = {
      sfmSettings,
      trainingMaxImageSize: trainingSettings.maxImageSize,
      defaultSfmMode,
      runSfm: sfm.run,
      sfmAvailable: sfm.available,
      sfmLoading: sfm.loading,
    };
  });

  useEffect(() => {
    registerSfmTrigger((options) => {
      const current = triggerStateRef.current;
      setUserTab('sfm');
      setActivePanelRef.current('reconstruct');
      if (current.sfmAvailable && !current.sfmLoading) {
        void current.runSfm(
          current.sfmSettings,
          current.defaultSfmMode,
          options?.chainTraining
            ? { chainTraining: true, maxTrainingImageSize: current.trainingMaxImageSize }
            : undefined,
        ).then((ok) => {
          if (ok && options?.chainTraining) {
            setUserTab('training');
            requestOpenAndStartTraining();
          }
        });
      }
    });
    return () => registerSfmTrigger(null);
  }, []);

  useEffect(() => {
    const unsubscribeTrigger = subscribeOpenAndStartTraining(() => {
      const state = getLiveReconstructionState();
      pendingAnchorRef.current = {
        sceneGeneration: state.sceneGeneration,
        vfs: state.sceneVfs,
        rec: state.reconstruction,
      };
      setUserTab('training');
      setPendingAutoStart(true);
      setActivePanelRef.current('reconstruct');
    });
    const unsubscribeStore = subscribeReconstructionState((state) => {
      const anchor = pendingAnchorRef.current;
      if (!anchor) return;
      if (state.sceneGeneration !== anchor.sceneGeneration || (anchor.vfs !== null && state.sceneVfs !== anchor.vfs)) {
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
    if (training.job) {
      queueMicrotask(cancelPendingAutoStart);
      return;
    }
    if (!training.available || training.loading) return;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      cancelPendingAutoStart();
      setUserTab('training');
      setActivePanelRef.current('reconstruct');
      void training.run(trainLocally, trainingSettings);
    });
    return () => { active = false; };
  }, [
    cancelPendingAutoStart,
    pendingAutoStart,
    training,
    trainingSettings,
  ]);

  if (!sfm.available && !training.available) return null;

  const busy = sfmBusy || trainingBusy;
  let icon = training.available ? reconstructGlyph : sfmGlyph;
  let description: string | undefined;

  if (sfmBusy && sfm.job?.status === 'running') {
    const { label, completed, total } = sfm.job.progress;
    const percent = total > 0
      ? `${Math.floor(Math.min(100, Math.max(0, (100 * completed) / total)))}%`
      : undefined;
    description = percent ? `${label}: ${percent}` : label;
    if (activePanel !== 'reconstruct') {
      icon = percent
        ? <span aria-hidden="true" className="text-[10px] font-semibold tracking-tight">{percent}</span>
        : <ReloadIcon className="w-6 h-6 animate-spin" />;
    }
  } else if (trainingBusy && (training.job?.status === 'running' || training.job?.status === 'preparing')) {
    const { stage, completed, total } = training.job.progress;
    const percent = training.job.status === 'running' && total > 1
      ? `${Math.floor((100 * completed) / total)}%`
      : undefined;
    description = percent ? `${stage}: ${percent}` : stage;
    if (activePanel !== 'reconstruct') {
      icon = percent
        ? <span aria-hidden="true" className="text-[10px] font-semibold tracking-tight">{percent}</span>
        : <ReloadIcon className="w-6 h-6 animate-spin" />;
    }
  } else if (sfm.job?.status === 'failed' || training.job?.status === 'failed') {
    description = sfm.job?.status === 'failed'
      ? 'SfM reconstruction failed'
      : training.job?.progress ? 'PLY export failed' : 'Training failed';
    icon = (
      <>
        {icon}
        <span aria-hidden="true" className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full bg-ds-error" />
      </>
    );
  }

  return (
    <ControlButton
      panelId="reconstruct"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      buttonRef={trigger}
      icon={icon}
      tooltip="Reconstruct & 3DGS"
      description={description}
      isActive={busy}
      onClick={() => setActivePanel('reconstruct')}
      panelTitle="Reconstruct & 3DGS"
    >
      <ReconstructAndSplatPanel
        activeTab={activeTab}
        onTabChange={setUserTab}
        sfmAvailable={sfm.available}
        trainingAvailable={training.available}
        hasSparseModel={sfm.hasSparseModel}
        sfmBusy={sfmBusy}
        trainingBusy={trainingBusy}
        onOneClick3dgs={() => {
          trigger.current?.focus({ preventScroll: true });
          void sfm.run(sfmSettings, defaultSfmMode, {
            chainTraining: true,
            maxTrainingImageSize: trainingSettings.maxImageSize,
          }).then((ok) => {
            if (ok) {
              setUserTab('training');
              requestOpenAndStartTraining();
            }
          });
        }}
        sfmPanelProps={{
          settings: sfmSettings,
          onSettingsChange: setSfmSettings,
          job: sfm.job,
          loading: sfm.loading,
          hasSparseModel: sfm.hasSparseModel,
          sfmSessionLayer: sfm.sfmSessionLayer,
          isImportedSparseModel: sfm.isImportedSparseModel,
          unregisteredCount: sfm.unregisteredCount,
          secondaryModelCount: sfm.secondaryModels.length,
          pendingVideos: sfm.pendingVideos,
          onRun: (mode) => {
            trigger.current?.focus({ preventScroll: true });
            void sfm.run(sfmSettings, mode);
          },
          onRefineKeystone: () => {
            trigger.current?.focus({ preventScroll: true });
            void sfm.runKeystone();
          },
          onCancel: () => {
            trigger.current?.focus({ preventScroll: true });
            sfm.cancel();
          },
          onSwitchComponent: () => {
            trigger.current?.focus({ preventScroll: true });
            void sfm.switchSecondaryModel();
          },
        }}
        trainingPanelProps={{
          settings: trainingSettings,
          onSettingsChange: setTrainingSettings,
          job: training.job,
          loading: training.loading,
          onTrain: () => {
            trigger.current?.focus({ preventScroll: true });
            void training.run(trainLocally, trainingSettings);
          },
          onCancel: () => {
            trigger.current?.focus({ preventScroll: true });
            cancelPendingAutoStart();
            training.reset();
          },
        }}
      />
    </ControlButton>
  );
}
