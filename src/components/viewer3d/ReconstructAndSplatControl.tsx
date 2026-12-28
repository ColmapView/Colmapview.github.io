import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ReloadIcon, SfmReconstructIcon, SplatTrainingIcon } from '../../icons';
import { DEFAULT_SFM_SETTINGS, canExtendSfmSession } from '../../sfm/settings';
import { getDefaultTrainingSettings } from '../../splat/training/settings';
import type { trainGaussians } from '../../splat/training/train';
import {
  getLiveReconstructionState,
  subscribeReconstructionState,
} from '../../store/selectors/reconstructionSelectors';
import { ControlButton, PanelTabs } from './shared/ControlComponents';
import { ReconstructAndSplatPanel } from './panels/ReconstructAndSplatPanel';
import {
  buildReconstructTabs,
  resolveEffectiveReconstructTab,
  type ReconstructTab,
} from './panels/reconstructPanelViewModel';
import { registerSfmTrigger } from './sfmTrigger';
import { requestOpenAndStartTraining, subscribeOpenAndStartTraining } from './shared/trainingTrigger';
import { useSfmStoreFacade } from './shared/useSfmStoreFacade';
import { useTrainingStoreFacade } from './shared/useTrainingStoreFacade';
import type { ViewerControlPanelState } from './useViewerControlPanelState';

const trainLocally: typeof trainGaussians = async (scene, signal, report, settings) => {
  if (!navigator.gpu) {
    const isIos = /iPhone|iPad|iPod/i.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    throw new Error(isIos
      ? 'WebGPU is unavailable on this iOS browser. Update to Safari on iOS 26+ (or enable WebGPU in Settings → Apps → Safari → Advanced → Feature Flags) and open the viewer over HTTPS.'
      : 'WebGPU is unavailable. Open the viewer over HTTPS or localhost in a WebGPU-capable browser with hardware acceleration enabled.');
  }
  const { trainGaussians } = await import('../../splat/training/train');
  signal.throwIfAborted();
  return trainGaussians(scene, signal, report, settings);
};

const reconstructGlyph = <SplatTrainingIcon className="w-6 h-6" />;
const sfmGlyph = <SfmReconstructIcon className="w-6 h-6" />;

export function ReconstructAndSplatControl({ activePanel, setActivePanel }: ViewerControlPanelState) {
  const tabsId = useId();
  const sfm = useSfmStoreFacade();
  const training = useTrainingStoreFacade();
  const [sfmSettings, setSfmSettings] = useState(DEFAULT_SFM_SETTINGS);
  const [trainingSettings, setTrainingSettings] = useState(() => getDefaultTrainingSettings());
  const [userTabSelection, setUserTabSelection] = useState<{
    sceneGeneration: number;
    tab: ReconstructTab;
  } | null>(null);
  const [chainedPipelineGeneration, setChainedPipelineGeneration] = useState<number | null>(null);
  const [pipelineTimingState, setPipelineTimingState] = useState<{
    sceneGeneration: number;
    totalMs: number;
  } | null>(null);
  const [pendingAutoStart, setPendingAutoStart] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const chainedStartedAtRef = useRef<number | null>(null);
  const pendingAnchorRef = useRef<{
    sceneGeneration: number;
    vfs: ReturnType<typeof getLiveReconstructionState>['sceneVfs'];
    rec: ReturnType<typeof getLiveReconstructionState>['reconstruction'];
  } | null>(null);
  const setActivePanelRef = useRef(setActivePanel);
  useEffect(() => {
    setActivePanelRef.current = setActivePanel;
  });

  // Reset userTab automatically whenever sceneGeneration changes without setState-in-effect.
  const userTab: ReconstructTab | null =
    userTabSelection?.sceneGeneration === sfm.sceneGeneration ? userTabSelection.tab : null;
  const setUserTab = useCallback((tab: ReconstructTab | null) => {
    setUserTabSelection(
      tab === null ? null : { sceneGeneration: getLiveReconstructionState().sceneGeneration, tab },
    );
  }, []);

  const pipelineChained = chainedPipelineGeneration === sfm.sceneGeneration;
  const pipelineTotalMs =
    pipelineTimingState?.sceneGeneration === sfm.sceneGeneration
      ? pipelineTimingState.totalMs
      : null;

  const sfmBusy = sfm.job?.status === 'running';
  const trainingBusy = training.job?.status === 'running' || training.job?.status === 'preparing';
  const defaultTab: ReconstructTab =
    !sfmBusy && sfm.hasSparseModel && training.available
      ? '3dgs'
      : sfm.available
        ? 'sfm'
        : sfm.hasSparseModel
          ? 'refine'
          : '3dgs';
  const activeTab: ReconstructTab = userTab ?? defaultTab;

  const extendCheck = canExtendSfmSession(sfm.sfmSessionLayer, sfmSettings);
  const canExtend = Boolean(sfm.sfmSessionLayer && extendCheck.ok && sfm.unregisteredCount > 0);
  const defaultSfmMode: 'fresh' | 'extend' = canExtend ? 'extend' : 'fresh';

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
      const gen = getLiveReconstructionState().sceneGeneration;
      setUserTabSelection({ sceneGeneration: gen, tab: 'sfm' });
      setChainedPipelineGeneration(options?.chainTraining ? gen : null);
      chainedStartedAtRef.current = options?.chainTraining ? performance.now() : null;
      setPipelineTimingState(null);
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
            const nextGen = getLiveReconstructionState().sceneGeneration;
            setUserTabSelection({ sceneGeneration: nextGen, tab: '3dgs' });
            setChainedPipelineGeneration(nextGen);
            requestOpenAndStartTraining();
          } else if (options?.chainTraining) {
            chainedStartedAtRef.current = null;
            setChainedPipelineGeneration(null);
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
      setUserTabSelection({ sceneGeneration: state.sceneGeneration, tab: '3dgs' });
      setPendingAutoStart(true);
      setActivePanelRef.current('reconstruct');
    });
    const unsubscribeStore = subscribeReconstructionState((state) => {
      const anchor = pendingAnchorRef.current;
      if (!anchor) return;
      if (state.sceneGeneration !== anchor.sceneGeneration || (anchor.vfs !== null && state.sceneVfs !== anchor.vfs)) {
        cancelPendingAutoStart();
        chainedStartedAtRef.current = null;
        setChainedPipelineGeneration(null);
        return;
      }
      if (anchor.rec !== null && state.reconstruction !== anchor.rec) {
        cancelPendingAutoStart();
        chainedStartedAtRef.current = null;
        setChainedPipelineGeneration(null);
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
      setUserTab('3dgs');
      setActivePanelRef.current('reconstruct');
      void training.run(trainLocally, trainingSettings).finally(() => {
        const startedAt = chainedStartedAtRef.current;
        chainedStartedAtRef.current = null;
        if (startedAt !== null) {
          setPipelineTimingState({
            sceneGeneration: getLiveReconstructionState().sceneGeneration,
            totalMs: Math.max(0, performance.now() - startedAt),
          });
        }
        setChainedPipelineGeneration(null);
      });
    });
    return () => { active = false; };
  }, [
    cancelPendingAutoStart,
    pendingAutoStart,
    setUserTab,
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
        <span aria-hidden="true" className="control-button-dot bg-ds-error" />
      </>
    );
  }

  const tabs = buildReconstructTabs({
    sfmAvailable: sfm.available,
    trainingAvailable: training.available,
    hasSparseModel: sfm.hasSparseModel,
    canExtend,
    unregisteredCount: sfm.unregisteredCount,
  });
  const effectiveTab = resolveEffectiveReconstructTab(activeTab, tabs);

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
      panelHeader={!busy ? (
        <PanelTabs
          tabs={tabs}
          activeTab={effectiveTab}
          onChange={setUserTab}
          ariaLabel="Reconstruction stage"
          idPrefix={tabsId}
        />
      ) : undefined}
    >
      <div
        role={!busy ? 'tabpanel' : undefined}
        id={!busy ? `${tabsId}-tabpanel` : undefined}
        aria-labelledby={!busy ? `${tabsId}-tab-${effectiveTab}` : undefined}
      >
        <ReconstructAndSplatPanel
          activeTab={effectiveTab}
          sfmAvailable={sfm.available}
          trainingAvailable={training.available}
          hasSparseModel={sfm.hasSparseModel}
          canExtend={canExtend}
          unregisteredCount={sfm.unregisteredCount}
          sfmBusy={sfmBusy}
          trainingBusy={trainingBusy}
          pipelineChained={pipelineChained}
          lastRefineTiming={sfm.lastRefineTiming}
          onOneClick3dgs={() => {
            trigger.current?.focus({ preventScroll: true });
            const gen = getLiveReconstructionState().sceneGeneration;
            chainedStartedAtRef.current = performance.now();
            setPipelineTimingState(null);
            setChainedPipelineGeneration(gen);
            void sfm.run(sfmSettings, defaultSfmMode, {
              chainTraining: true,
              maxTrainingImageSize: trainingSettings.maxImageSize,
            }).then((ok) => {
              if (ok) {
                const nextGen = getLiveReconstructionState().sceneGeneration;
                setUserTabSelection({ sceneGeneration: nextGen, tab: '3dgs' });
                setChainedPipelineGeneration(nextGen);
                requestOpenAndStartTraining();
              } else {
                chainedStartedAtRef.current = null;
                setChainedPipelineGeneration(null);
              }
            });
          }}
          onRefineKeystone={sfm.hasSparseModel ? () => {
            trigger.current?.focus({ preventScroll: true });
            chainedStartedAtRef.current = null;
            setPipelineTimingState(null);
            setChainedPipelineGeneration(null);
            void sfm.runKeystone();
          } : undefined}
          sfmPanelProps={{
            settings: sfmSettings,
            onSettingsChange: setSfmSettings,
            job: sfm.job,
            lastTiming: sfm.lastSfmTiming,
            loading: sfm.loading,
            sfmSessionLayer: sfm.sfmSessionLayer,
            isImportedSparseModel: sfm.isImportedSparseModel,
            unregisteredCount: sfm.unregisteredCount,
            secondaryModelCount: sfm.secondaryModels.length,
            pendingVideos: sfm.pendingVideos,
            onRun: (mode) => {
              trigger.current?.focus({ preventScroll: true });
              chainedStartedAtRef.current = null;
              setPipelineTimingState(null);
              setChainedPipelineGeneration(null);
              void sfm.run(sfmSettings, mode);
            },
            onCancel: () => {
              trigger.current?.focus({ preventScroll: true });
              chainedStartedAtRef.current = null;
              setChainedPipelineGeneration(null);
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
            lastTiming: training.lastTiming,
            pipelineTotalMs,
            loading: training.loading,
            onTrain: () => {
              trigger.current?.focus({ preventScroll: true });
              chainedStartedAtRef.current = null;
              setPipelineTimingState(null);
              setChainedPipelineGeneration(null);
              void training.run(trainLocally, trainingSettings);
            },
            onCancel: () => {
              trigger.current?.focus({ preventScroll: true });
              cancelPendingAutoStart();
              chainedStartedAtRef.current = null;
              setChainedPipelineGeneration(null);
              training.reset();
            },
          }}
        />
      </div>
    </ControlButton>
  );
}
