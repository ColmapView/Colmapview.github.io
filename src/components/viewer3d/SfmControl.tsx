import { useEffect, useRef, useState } from 'react';
import { ReloadIcon, SfmReconstructIcon } from '../../icons';
import { DEFAULT_SFM_SETTINGS, canExtendSfmSession } from '../../sfm/settings';
import { ControlButton } from './ControlComponents';
import { SfmPanel } from './panels/SfmPanel';
import { registerSfmTrigger } from './sfmTrigger';
import { requestOpenAndStartTraining } from './trainingTrigger';
import { useSfmStoreFacade } from './useSfmStoreFacade';
import type { ViewerControlPanelState } from './useViewerControlPanelState';

const sfmGlyph = <SfmReconstructIcon className="w-6 h-6" />;

export function SfmControl({ activePanel, setActivePanel }: ViewerControlPanelState) {
  const {
    available,
    loading,
    job,
    hasSparseModel,
    unregisteredCount,
    isImportedSparseModel,
    sfmSessionLayer,
    secondaryModels,
    pendingVideos,
    run,
    runKeystone,
    cancel,
    switchSecondaryModel,
  } = useSfmStoreFacade();
  const [settings, setSettings] = useState(DEFAULT_SFM_SETTINGS);
  const trigger = useRef<HTMLButtonElement>(null);

  const extendCheck = canExtendSfmSession(sfmSessionLayer, settings);
  const defaultMode: 'fresh' | 'extend' =
    sfmSessionLayer && extendCheck.ok && unregisteredCount > 0 ? 'extend' : 'fresh';

  const triggerStateRef = useRef({
    settings,
    defaultMode,
    run,
    setActivePanel,
    available,
    loading,
  });
  useEffect(() => {
    triggerStateRef.current = {
      settings,
      defaultMode,
      run,
      setActivePanel,
      available,
      loading,
    };
  });

  useEffect(() => {
    registerSfmTrigger((options) => {
      const current = triggerStateRef.current;
      current.setActivePanel('sfm');
      if (current.available && !current.loading) {
        void current.run(
          current.settings,
          current.defaultMode,
          options?.chainTraining ? { chainTraining: true } : undefined,
        ).then((ok) => {
          if (ok && options?.chainTraining) {
            requestOpenAndStartTraining();
          }
        });
      }
    });
    return () => registerSfmTrigger(null);
  }, []);

  if (!available) return null;

  const busy = job?.status === 'running';
  let icon = sfmGlyph;
  let description: string | undefined;
  if (busy) {
    const { label, completed, total } = job.progress;
    const percent = total > 0
      ? `${Math.floor(Math.min(100, Math.max(0, (100 * completed) / total)))}%`
      : undefined;
    description = percent ? `${label}: ${percent}` : label;
    if (activePanel !== 'sfm') {
      icon = percent
        ? <span aria-hidden="true" className="text-[10px] font-semibold tracking-tight">{percent}</span>
        : <ReloadIcon className="w-6 h-6 animate-spin" />;
    }
  } else if (job?.status === 'failed') {
    description = 'SfM reconstruction failed';
    icon = (
      <>
        {sfmGlyph}
        <span aria-hidden="true" className="absolute right-1 bottom-1 w-1.5 h-1.5 rounded-full bg-ds-error" />
      </>
    );
  }

  return (
    <ControlButton
      panelId="sfm"
      activePanel={activePanel}
      setActivePanel={setActivePanel}
      buttonRef={trigger}
      icon={icon}
      tooltip="SfM reconstruction"
      description={description}
      isActive={busy}
      onClick={() => setActivePanel('sfm')}
      panelTitle="SfM reconstruction"
    >
      <SfmPanel
        settings={settings}
        onSettingsChange={setSettings}
        job={job}
        loading={loading}
        hasSparseModel={hasSparseModel}
        sfmSessionLayer={sfmSessionLayer}
        isImportedSparseModel={isImportedSparseModel}
        unregisteredCount={unregisteredCount}
        secondaryModelCount={secondaryModels.length}
        pendingVideos={pendingVideos}
        onRun={(mode) => {
          trigger.current?.focus({ preventScroll: true });
          void run(settings, mode);
        }}
        onRefineKeystone={() => {
          trigger.current?.focus({ preventScroll: true });
          void runKeystone();
        }}
        onCancel={() => {
          trigger.current?.focus({ preventScroll: true });
          cancel();
        }}
        onSwitchComponent={() => {
          trigger.current?.focus({ preventScroll: true });
          void switchSecondaryModel();
        }}
      />
    </ControlButton>
  );
}
