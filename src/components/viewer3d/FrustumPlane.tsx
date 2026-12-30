import { memo, useMemo, useState } from 'react';
import { HtmlOverlay as Html } from './shared/HtmlOverlay';
import * as THREE from 'three';
import type { Camera, Image } from '../../types/colmap';
import {
  VIZ_COLORS,
} from '../../theme';
import { CAMERA_FRUSTUM_CURSOR_OWNER } from './cameraFrustumConstants';
import { getFrustumPlaneSize } from './cameraFrustumViewModel';
import { FrustumPlaneHoverCard } from './FrustumPlaneHoverCard';
import { FrustumPlaneSelectionBorder } from './FrustumPlaneSelectionBorder';
import { FrustumPlaneSurface } from './FrustumPlaneSurface';
import { useTrackballControlsApi, useTrackballDraggingReader } from './trackballControlsApi';
import { useFrustumPlaneClickInteractions } from './useFrustumPlaneClickInteractions';
import { useFrustumPlaneDisplayTexture } from './useFrustumPlaneDisplayTexture';
import { useFrustumPlaneHoverInteractions } from './useFrustumPlaneHoverInteractions';
import { useFrustumPlaneTouchInteractions } from './useFrustumPlaneTouchInteractions';
import { useSelectedFrustumFovWheel } from './useSelectedFrustumFovWheel';
import { useSelectedFrustumImageFile } from './useSelectedFrustumImageFile';
import { calculateFixedHtmlPosition, getFixedCursorHtmlStyle } from './shared/htmlOverlayStylePolicy';
import { useFrustumPlaneStoreFacade } from './useFrustumPlaneStoreFacade';

interface FrustumPlaneProps {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  camera: Camera;
  image: Image;
  scale: number;
  showImagePlane: boolean;
  isSelected: boolean;
  isMatched?: boolean;
  wouldGoBack?: boolean;
  selectionPlaneOpacity: number;
  color: string;
  undistortionEnabled?: boolean;
  undistortionMode?: 'cropped' | 'fullFrame';
  numPoints3D: number;
  hoveredImageId: number | null;
  onHover: (id: number | null) => void;
  onClick: (imageId: number) => void;
  onContextMenu: (imageId: number) => void;
  onLongPress?: (imageId: number) => void;
  disableInteraction?: boolean;
  touchMode?: boolean;
}

export const FrustumPlane = memo(function FrustumPlane({
  position,
  quaternion,
  camera,
  image,
  scale,
  showImagePlane,
  isSelected,
  isMatched = false,
  wouldGoBack = false,
  selectionPlaneOpacity,
  color,
  undistortionEnabled = false,
  undistortionMode = 'fullFrame',
  numPoints3D,
  hoveredImageId,
  onHover,
  onClick,
  onContextMenu,
  onLongPress,
  disableInteraction = false,
  touchMode = false,
}: FrustumPlaneProps) {
  const {
    data: {
      cameraFov,
      cameraProjection,
      dataset,
      flyTransitionDuration,
      multiCamera,
      selectionAnimationSpeed,
      selectionColorMode,
    },
    actions: {
      setCameraFov,
    },
  } = useFrustumPlaneStoreFacade();
  const [hovered, setHovered] = useState(false);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);
  const [touchTransparent, setTouchTransparent] = useState(false);

  const imageFile = useSelectedFrustumImageFile({
    dataset,
    imageName: image.name,
    isSelected,
    showImagePlane,
  });

  const controls = useTrackballControlsApi();
  const isDragging = useTrackballDraggingReader();

  useSelectedFrustumFovWheel({
    enabled: isSelected && hovered,
    cameraProjection,
    cameraFov,
    setCameraFov,
    controls,
  });

  const { displayTexture, shouldShowTexture } = useFrustumPlaneDisplayTexture({
    imageFile,
    imageName: image.name,
    isSelected,
    showImagePlane,
    selectedTextureDelayMs: isSelected ? flyTransitionDuration : 0,
  });

  const planeSize = useMemo(() => {
    return getFrustumPlaneSize(camera, scale);
  }, [camera, scale]);

  const displayColor = hovered ? VIZ_COLORS.frustum.hover : color;
  const isTransparent = hovered || touchTransparent;
  const clickHandlers = useFrustumPlaneClickInteractions({
    disabled: disableInteraction,
    imageId: image.imageId,
    touchMode,
    onClick,
    onContextMenu,
  });
  const hoverHandlers = useFrustumPlaneHoverInteractions({
    disabled: disableInteraction,
    imageId: image.imageId,
    isSelected,
    hovered,
    hoveredImageId,
    isDragging,
    onHover,
    setHovered,
    setMousePos,
    cursorOwner: CAMERA_FRUSTUM_CURSOR_OWNER,
  });
  const touchHandlers = useFrustumPlaneTouchInteractions({
    enabled: touchMode && !disableInteraction,
    imageId: image.imageId,
    isSelected,
    isFlownIn: wouldGoBack,
    onContextMenu,
    onLongPress,
    setTouchTransparent,
  });

  return (
    <group position={position} quaternion={quaternion}>
      <mesh
        position={[planeSize.offsetX, planeSize.offsetY, planeSize.depth]}
        renderOrder={isSelected ? 100 : 0}
        userData={{
          isFrustumPlane: true,
          isSelectedPlane: isSelected,
          imageId: image.imageId,
          imageName: image.name,
          shouldShowTexture,
          hasDisplayTexture: displayTexture !== null,
          displayTextureUuid: displayTexture?.uuid ?? null,
        }}
        raycast={disableInteraction ? () => {} : undefined}
        onPointerDown={touchMode ? touchHandlers.onPointerDown : clickHandlers.onPointerDown}
        onPointerUp={touchHandlers.onPointerUp}
        onClick={clickHandlers.onClick}
        onContextMenu={clickHandlers.onContextMenu}
        onPointerOver={hoverHandlers.onPointerOver}
        onPointerMove={hoverHandlers.onPointerMove}
        onPointerOut={hoverHandlers.onPointerOut}
      >
        <FrustumPlaneSurface
          camera={camera}
          displayColor={displayColor}
          displayTexture={displayTexture}
          isSelected={isSelected}
          isTransparent={isTransparent}
          planeSize={planeSize}
          selectionPlaneOpacity={selectionPlaneOpacity}
          shouldShowTexture={shouldShowTexture}
          undistortionEnabled={undistortionEnabled}
          undistortionMode={undistortionMode}
        />
      </mesh>
      {isSelected && (
        <FrustumPlaneSelectionBorder
          color={color}
          planeSize={planeSize}
          selectionAnimationSpeed={selectionAnimationSpeed}
          selectionColorMode={selectionColorMode}
        />
      )}
      {!touchMode && hovered && mousePos && (
        <Html
          style={getFixedCursorHtmlStyle(mousePos)}
          calculatePosition={calculateFixedHtmlPosition}
        >
          <FrustumPlaneHoverCard
            imageName={image.name}
            imageId={image.imageId}
            cameraId={image.cameraId}
            multiCamera={multiCamera}
            numPoints3D={numPoints3D}
            isSelected={isSelected}
            isMatched={isMatched}
            wouldGoBack={wouldGoBack}
            cameraProjection={cameraProjection}
          />
        </Html>
      )}
    </group>
  );
});
