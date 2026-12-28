import { useDataset, type DatasetManager } from '../../dataset';
import { useReconstructionStore, useUIStore, type UIState } from '../../store';
import type { MediaLayer } from '../../store/core/sceneLayers';
import type { ImageId, Reconstruction } from '../../types/colmap';
import type { ReconstructionSource } from '../../reconstruction/reconstructionService';

interface ImageDetailDataFacade {
  dataset: DatasetManager;
  reconstruction: Reconstruction | null;
  mediaLayer: MediaLayer | null;
  wasmReconstruction: ReconstructionSource | null;
}

interface ImageDetailUiFacade {
  imageDetailId: ImageId | null;
  showPoints2D: boolean;
  showPoints3D: boolean;
  showMatchesInModal: boolean;
  matchedImageId: ImageId | null;
  touchMode: boolean;
  showModalControls: boolean;
  openImageDetail: UIState['openImageDetail'];
  closeImageDetail: UIState['closeImageDetail'];
  setShowPoints2D: UIState['setShowPoints2D'];
  setShowPoints3D: UIState['setShowPoints3D'];
  setShowMatchesInModal: UIState['setShowMatchesInModal'];
  setMatchedImageId: UIState['setMatchedImageId'];
}

export interface ImageDetailStoreFacade {
  data: ImageDetailDataFacade;
  ui: ImageDetailUiFacade;
}

export function useImageDetailStoreFacade(): ImageDetailStoreFacade {
  const dataset = useDataset();
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const mediaLayer = useReconstructionStore((s) => s.mediaLayer);
  const wasmReconstruction = useReconstructionStore((s) => s.wasmReconstruction);

  const imageDetailId = useUIStore((s) => s.imageDetailId);
  const closeImageDetail = useUIStore((s) => s.closeImageDetail);
  const openImageDetail = useUIStore((s) => s.openImageDetail);
  const showPoints2D = useUIStore((s) => s.showPoints2D);
  const showPoints3D = useUIStore((s) => s.showPoints3D);
  const setShowPoints2D = useUIStore((s) => s.setShowPoints2D);
  const setShowPoints3D = useUIStore((s) => s.setShowPoints3D);
  const showMatchesInModal = useUIStore((s) => s.showMatchesInModal);
  const setShowMatchesInModal = useUIStore((s) => s.setShowMatchesInModal);
  const matchedImageId = useUIStore((s) => s.matchedImageId);
  const setMatchedImageId = useUIStore((s) => s.setMatchedImageId);
  const touchMode = useUIStore((s) => s.touchMode);
  const showModalControls = useUIStore((s) => s.touchUI.modalControls);

  return {
    data: {
      dataset,
      reconstruction,
      mediaLayer,
      wasmReconstruction,
    },
    ui: {
      imageDetailId,
      showPoints2D,
      showPoints3D,
      showMatchesInModal,
      matchedImageId,
      touchMode,
      showModalControls,
      openImageDetail,
      closeImageDetail,
      setShowPoints2D,
      setShowPoints3D,
      setShowMatchesInModal,
      setMatchedImageId,
    },
  };
}
