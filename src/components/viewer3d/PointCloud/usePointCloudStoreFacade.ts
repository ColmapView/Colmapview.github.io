import {
  usePointsNode,
  useSelectionNode,
  type PointsNode,
  type SelectionNode,
} from '../../../nodes';
import {
  useDeletionStore,
  useFloorPlaneStore,
  usePointPickingStore,
  useReconstructionStore,
  type DeletionState,
  type FloorPlaneState,
  type PointPickingState,
} from '../../../store';
import type { Reconstruction } from '../../../types/colmap';
import type { ReconstructionPointSource } from '../../../reconstruction/reconstructionProtocol';

interface PointCloudDataFacade {
  reconstruction: Reconstruction | null;
  wasmReconstruction: ReconstructionPointSource | null;
  points: PointsNode;
  selection: SelectionNode;
  pointPicking: {
    pickingMode: PointPickingState['pickingMode'];
    selectedPointsLength: number;
  };
  floor: {
    detectedPlane: FloorPlaneState['detectedPlane'];
    pointDistances: FloorPlaneState['pointDistances'];
    distanceThreshold: FloorPlaneState['distanceThreshold'];
    floorColorMode: FloorPlaneState['floorColorMode'];
  };
  splatFile?: File;
  deletion: {
    pendingDeletions: DeletionState['pendingDeletions'];
  };
}

interface PointCloudActionsFacade {
  addSelectedPoint: PointPickingState['addSelectedPoint'];
  setHoveredPoint: PointPickingState['setHoveredPoint'];
}

export interface PointCloudStoreFacade {
  data: PointCloudDataFacade;
  actions: PointCloudActionsFacade;
}

export function usePointCloudStoreFacade(): PointCloudStoreFacade {
  const reconstruction = useReconstructionStore((s) => s.reconstruction);
  const wasmReconstruction = useReconstructionStore<ReconstructionPointSource | null>((s) => s.wasmReconstruction);
  const splatFile = useReconstructionStore((s) => s.loadedFiles?.splatFile);
  const points = usePointsNode();
  const selection = useSelectionNode();
  const pickingMode = usePointPickingStore((s) => s.pickingMode);
  const selectedPointsLength = usePointPickingStore((s) => s.selectedPoints.length);
  const addSelectedPoint = usePointPickingStore((s) => s.addSelectedPoint);
  const setHoveredPoint = usePointPickingStore((s) => s.setHoveredPoint);
  const pointDistances = useFloorPlaneStore((s) => s.pointDistances);
  const distanceThreshold = useFloorPlaneStore((s) => s.distanceThreshold);
  const floorColorMode = useFloorPlaneStore((s) => s.floorColorMode);
  const detectedPlane = useFloorPlaneStore((s) =>
    wasmReconstruction?.paged && s.floorColorMode !== 'off' ? s.detectedPlane : null
  );
  const pendingDeletions = useDeletionStore((s) => s.pendingDeletions);

  return {
    data: {
      reconstruction,
      wasmReconstruction,
      points,
      selection,
      pointPicking: {
        pickingMode,
        selectedPointsLength,
      },
      floor: {
        detectedPlane,
        pointDistances,
        distanceThreshold,
        floorColorMode,
      },
      splatFile,
      deletion: {
        pendingDeletions,
      },
    },
    actions: {
      addSelectedPoint,
      setHoveredPoint,
    },
  };
}
