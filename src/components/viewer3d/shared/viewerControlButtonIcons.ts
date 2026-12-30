import { createElement, type ComponentType, type ReactNode } from 'react';
import {
  ArrowIcon,
  AxesGridIcon,
  AxesIcon,
  AxesOffIcon,
  CameraOffIcon,
  ColorErrorIcon,
  ColorOffIcon,
  ColorRgbIcon,
  ColorSplatIcon,
  ColorSplatPointsIcon,
  ColorSplatRainbowPointsIcon,
  ColorTrackIcon,
  FlyIcon,
  FrustumIcon,
  GridIcon,
  ImageIcon,
  OrbitIcon,
} from '../../../icons';
import type {
  AxesGridButtonIcon,
  CameraDisplayButtonIcon,
  CameraModeButtonIcon,
  PointCloudButtonIcon,
} from './viewerControlsViewModel';

const CONTROL_ICON_CLASS_NAME = 'w-6 h-6';

function icon(component: ComponentType<{ className?: string }>): ReactNode {
  return createElement(component, { className: CONTROL_ICON_CLASS_NAME });
}

export function renderAxesGridButtonIcon(iconKind: AxesGridButtonIcon): ReactNode {
  switch (iconKind) {
    case 'axesGrid':
      return icon(AxesGridIcon);
    case 'axes':
      return icon(AxesIcon);
    case 'grid':
      return icon(GridIcon);
    case 'axesOff':
      return icon(AxesOffIcon);
  }
}

export function renderCameraModeButtonIcon(iconKind: CameraModeButtonIcon): ReactNode {
  return iconKind === 'orbit' ? icon(OrbitIcon) : icon(FlyIcon);
}

export function renderPointCloudButtonIcon(iconKind: PointCloudButtonIcon): ReactNode {
  switch (iconKind) {
    case 'pointsOff':
      return icon(ColorOffIcon);
    case 'pointsRgb':
      return icon(ColorRgbIcon);
    case 'pointsError':
      return icon(ColorErrorIcon);
    case 'pointsTrack':
      return icon(ColorTrackIcon);
    case 'pointsSplats':
      return icon(ColorSplatIcon);
    case 'pointsSplatPoints':
      return icon(ColorSplatPointsIcon);
    case 'pointsSplatRainbow':
      return icon(ColorSplatRainbowPointsIcon);
  }
}

export function renderCameraDisplayButtonIcon(iconKind: CameraDisplayButtonIcon): ReactNode {
  switch (iconKind) {
    case 'cameraOff':
      return icon(CameraOffIcon);
    case 'frustum':
      return icon(FrustumIcon);
    case 'arrow':
      return icon(ArrowIcon);
    case 'imageplane':
      return icon(ImageIcon);
  }
}
