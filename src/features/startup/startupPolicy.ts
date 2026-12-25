import type { ColmapManifest } from '../../types/manifest';
import type { DecodedShareData, ShareConfig } from '../../utils/shareDataCodec';

export const APP_EMBED_MODE_LOG_MESSAGE = '[App] Embed mode enabled';
export const APP_SHARED_CONFIG_LOG_MESSAGE = '[App] Applying shared config';
export const APP_TOUCH_AUTO_LOG_MESSAGE = '[App] Touch mode enabled (auto-detected)';
export const APP_TOUCH_PHONE_WIDTH_LOG_MESSAGE = '[App] Touch mode enabled (phone-width viewport)';

export interface TouchModeStartupAction {
  enabled: boolean;
  source: 'url' | 'auto';
  logMessage: string;
}

interface AppStartupLoadPlanBase {
  config: ShareConfig | null;
  selectedImageId: number | null;
}

export type AppStartupLoadPlan =
  | (AppStartupLoadPlanBase & {
    kind: 'inline-manifest';
    manifest: ColmapManifest;
    logMessage: string;
  })
  | (AppStartupLoadPlanBase & {
    kind: 'manifest-url';
    manifestUrl: string;
    logMessage: string;
  })
  | (AppStartupLoadPlanBase & {
    kind: 'legacy-url';
    manifestUrl: string;
    logMessage: string;
  })
  | {
    kind: 'none';
    config: ShareConfig | null;
    selectedImageId: null;
    logMessage: null;
  };

export interface AppStartupLoadPlanOptions {
  shareData: DecodedShareData | null;
  legacyManifestUrl: string | null;
}

function isEnabledQueryFlag(value: string | null): boolean {
  return value === '1' || value === 'true';
}

export function shouldEnableEmbedModeFromSearch(search: string): boolean {
  return isEnabledQueryFlag(new URLSearchParams(search).get('embed'));
}

export function getTouchModeUrlActionFromSearch(search: string): TouchModeStartupAction | null {
  const touchParam = new URLSearchParams(search).get('touch');
  if (touchParam === null) return null;

  const enabled = isEnabledQueryFlag(touchParam);
  return {
    enabled,
    source: 'url',
    logMessage: `[App] Touch mode ${enabled ? 'enabled' : 'disabled'} (URL override)`,
  };
}

export function getTouchModeAutoAction(
  isTouchDevice: boolean,
  isPhoneViewport: boolean
): TouchModeStartupAction | null {
  if (!isTouchDevice && !isPhoneViewport) return null;

  return {
    enabled: true,
    source: 'auto',
    logMessage: isTouchDevice ? APP_TOUCH_AUTO_LOG_MESSAGE : APP_TOUCH_PHONE_WIDTH_LOG_MESSAGE,
  };
}

export function getShareSelectedImageId(config: ShareConfig | null | undefined): number | null {
  const selectedImageId = config?.camera?.selectedImageId;
  return typeof selectedImageId === 'number' ? selectedImageId : null;
}

/**
 * What App applies before the load starts: display settings and the requested splat. A link's alignment
 * belongs to the scene it loads, and the loader applies it with the link's other settings once that scene
 * is there, so a load that is cancelled, fails or is declined leaves none for the next dataset.
 */
function getConfigBeforeLoad(config: ShareConfig | null): ShareConfig | null {
  if (!config?.transform && !config?.splat?.transform) return config;
  const beforeLoad: ShareConfig = { ...config };
  delete beforeLoad.transform;
  if (beforeLoad.splat?.transform) {
    beforeLoad.splat = { ...beforeLoad.splat };
    delete beforeLoad.splat.transform;
  }
  return beforeLoad;
}

export function getAppStartupLoadPlan({
  shareData,
  legacyManifestUrl,
}: AppStartupLoadPlanOptions): AppStartupLoadPlan {
  const config = getConfigBeforeLoad(shareData?.config ?? null);

  if (shareData?.manifest) {
    return {
      kind: 'inline-manifest',
      manifest: shareData.manifest,
      config,
      selectedImageId: getShareSelectedImageId(config),
      logMessage: `[App] Loading from inline manifest in URL hash: ${shareData.manifest.name || 'unnamed'}`,
    };
  }

  if (shareData?.manifestUrl) {
    return {
      kind: 'manifest-url',
      manifestUrl: shareData.manifestUrl,
      config,
      selectedImageId: getShareSelectedImageId(config),
      logMessage: `[App] Loading from combined URL hash: ${shareData.manifestUrl}`,
    };
  }

  if (legacyManifestUrl) {
    return {
      kind: 'legacy-url',
      manifestUrl: legacyManifestUrl,
      config,
      selectedImageId: null,
      logMessage: `[App] Loading from URL parameter: ${legacyManifestUrl}`,
    };
  }

  return {
    kind: 'none',
    config,
    selectedImageId: null,
    logMessage: null,
  };
}
