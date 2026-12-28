import { useReconstructionStore } from '../../store';
import { isDatasetSceneReplacementPending } from '../../store/stores/reconstructionStore';
import type { SplatFileSource } from '../../types/colmap';

export interface SplatPickerStoreFacade {
  showSplatPicker: boolean;
  splatFileSources: readonly SplatFileSource[];
  /** A splat is on screen, for example one activated with `n` while the picker was open. */
  splatShowing: boolean;
  setShowSplatPicker: (show: boolean) => void;
  selectSplatSource: (sourceId: string) => void;
}

const EMPTY_SPLAT_SOURCES: readonly SplatFileSource[] = [];

export function useSplatPickerStoreFacade(): SplatPickerStoreFacade {
  const showSplatPicker = useReconstructionStore((state) => state.showSplatPicker);
  const splatFileSources = useReconstructionStore(
    (state) => state.loadedFiles?.splatFileSources ?? EMPTY_SPLAT_SOURCES
  );
  const splatShowing = useReconstructionStore((state) => Boolean(state.loadedFiles?.splatFile));
  const setShowSplatPicker = useReconstructionStore((state) => state.setShowSplatPicker);
  const selectSplatSourceAction = useReconstructionStore((state) => state.selectSplatSource);

  const selectSplatSource = (sourceId: string) => {
    if (isDatasetSceneReplacementPending()) return;
    void selectSplatSourceAction(sourceId);
  };

  return {
    showSplatPicker,
    splatFileSources,
    splatShowing,
    setShowSplatPicker,
    selectSplatSource,
  };
}
