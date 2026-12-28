import type { ColorMode } from '../../types/viewerSettings';

export * from '../../types/viewerSettings';

export interface PointCloudState {
  showPointCloud: boolean;
  showSplats: boolean;
  pointSize: number;
  pointOpacity: number;
  colorMode: ColorMode;
  minTrackLength: number;
  maxReprojectionError: number;
  thinning: number;
  selectedPointId: bigint | null;

  setShowPointCloud: (show: boolean) => void;
  setShowSplats: (show: boolean) => void;
  togglePointCloud: () => void;
  toggleSplats: () => void;
  setPointSize: (size: number) => void;
  setPointOpacity: (opacity: number) => void;
  setColorMode: (mode: ColorMode) => void;
  setMinTrackLength: (length: number) => void;
  setMaxReprojectionError: (error: number) => void;
  setThinning: (n: number) => void;
  setSelectedPointId: (id: bigint | null) => void;
  applyPersistedPatch: (patch: Partial<Pick<PointCloudState,
    'showPointCloud' | 'pointSize' | 'pointOpacity' | 'colorMode' | 'minTrackLength' | 'maxReprojectionError' | 'thinning'
  >>) => void;
}
