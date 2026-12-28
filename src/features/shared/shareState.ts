import {
  useCameraStore,
  useImageMetricsStore,
  usePointCloudStore,
  useReconstructionStore,
  useRigStore,
  useTransformStore,
  useUIStore,
} from '../../store';
import { buildShareableFieldsFromRegistry } from '../../config/registry';
import { SHARED_CONFIG_SECTIONS, sanitizeShareConfig } from '../../config/publishedViewerState';
import { buildShareConfigFromStoreStates, restoreNullableNumbers } from '../../config/shareConfigPolicy';
import type { ShareConfig } from '../../utils/shareDataCodec';
import { getShareActiveSplatSourceId } from '../../utils/splatFileSourcePolicy';
import { createIdentityEuler } from '../../utils/sim3dTransforms';

/**
 * Shareable fields are auto-derived from the config registry.
 * Fields with `persist: true` in the registry are automatically included in URL sharing.
 */
const SHAREABLE_FIELDS = buildShareableFieldsFromRegistry();

/**
 * Collect current shareable config from all stores.
 * Uses explicit field lists to ensure only visual state is shared.
 */
export function collectShareConfig(): ShareConfig {
  const transformStore = useTransformStore.getState();
  const config = buildShareConfigFromStoreStates(
    {
      pointCloud: usePointCloudStore.getState(),
      ui: useUIStore.getState(),
      camera: useCameraStore.getState(),
      rig: useRigStore.getState(),
      transform: transformStore.transform,
      splatTransform: transformStore.splatTransform,
    },
    SHAREABLE_FIELDS
  );
  const { loadedFiles, splatNoneChosen } = useReconstructionStore.getState();
  const activeSplatSourceId = getShareActiveSplatSourceId(loadedFiles, splatNoneChosen);
  if (activeSplatSourceId !== null) {
    config.splat = { ...config.splat, activeSourceId: activeSplatSourceId };
  }
  return config;
}

/**
 * Apply share config to all stores.
 * Automatically applies all fields using setState.
 */
export function applyShareConfig(input: ShareConfig): void {
  const config = sanitizeShareConfig(input);
  for (const key of SHARED_CONFIG_SECTIONS) {
    const values = config[key];
    if (values) config[key] = restoreNullableNumbers(values);
  }
  if (config.splat?.activeSourceId !== undefined) {
    if (config.splat.activeSourceId === '') {
      void useReconstructionStore.getState().selectSplatSource('', { restore: true });
      useReconstructionStore.getState().setShowSplatPicker(false);
    } else useReconstructionStore.getState().setRequestedSplatSourceId(config.splat.activeSourceId);
    useImageMetricsStore.getState().clearSplatPsnr();
  }
  // Activating a file can reset its alignment; restore saved transforms afterwards.
  if (config.splat?.transform) {
    useTransformStore.getState().setSplatTransform(config.splat.transform);
    useTransformStore.getState().setTransform(config.transform ?? createIdentityEuler());
  }

  // Point cloud store
  if (config.pointCloud) {
    usePointCloudStore.getState().applyPersistedPatch(config.pointCloud);
  }

  // UI store
  if (config.ui) {
    useUIStore.getState().applyPersistedPatch(config.ui);
  }

  // Camera store
  if (config.camera) {
    useCameraStore.getState().applyPersistedPatch(config.camera);
  }

  // Rig store
  if (config.rig) {
    useRigStore.getState().applyPersistedPatch(config.rig);
  }

  // Transform store
  if (config.transform) {
    useTransformStore.getState().setTransform(config.transform);
  }
}
