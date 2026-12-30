import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { HtmlOverlay as Html } from './shared/HtmlOverlay';
import { useFrame } from '@react-three/fiber';
import type { SelectionColorMode } from '../../store/core/types';
import type { Camera, Image } from '../../types/colmap';
import { VIZ_COLORS } from '../../theme';
import { cameraModelSupportsSplatMetric } from '../../splat/core/splatMetricCapability';
import {
  getFrustumBaseColor,
  getFrustumMetricColorScale,
  type FrustumPsnrMetricSource,
  type FrustumColorMode,
} from './cameraFrustumViewModel';
import {
  getFrustumArrowStyle,
  getMatchesBlinkFactor,
  setRainbowColor,
  type FrustumMatchesDisplayMode,
} from './cameraFrustumStylePolicy';
import {
  buildCameraHitBvh,
  collectCameraHitBvhCandidates,
  writeSphereWorldBounds,
} from './cameraHitBvh';
import { FrustumPlaneHoverCard } from './FrustumPlaneHoverCard';
import { syncMaterialOpacity } from './threeMaterialMutations';
import { useTrackballDraggingReader } from './trackballControlsApi';
import { useBatchedFrustumInteractions } from './useBatchedFrustumInteractions';
import { calculateFixedHtmlPosition, getFixedCursorHtmlStyle } from './shared/htmlOverlayStylePolicy';
import { useFrustumHoverCardStoreFacade } from './useFrustumHoverCardStoreFacade';

interface BatchedArrowMeshesProps {
  frustums: {
    image: Image;
    camera: Camera;
    position: THREE.Vector3;
    quaternion: THREE.Quaternion;
    cameraIndex: number;
    numPoints3D: number;
  }[];
  cameraScale: number;
  selectedImageId: number | null;
  hoveredImageId: number | null;
  matchedImageIds: Set<number>;
  matchesOpacity: number;
  matchesDisplayMode: FrustumMatchesDisplayMode;
  matchesColor: string;
  frustumColorMode: FrustumColorMode;
  frustumSingleColor: string;
  frustumStandbyOpacity: number;
  selectionColorMode: SelectionColorMode;
  selectionColor: string;
  selectionAnimationSpeed: number;
  unselectedCameraOpacity: number;
  imageFrameIndexMap: Map<number, number>;
  splatPsnrByImage: FrustumPsnrMetricSource;
  onHover: (id: number | null) => void;
  onClick: (imageId: number) => void;
  onContextMenu: (imageId: number) => void;
  onLongPress: (imageId: number) => void;
  lastNavigationToImageId: number | null;
  touchMode?: boolean;
  pendingDeletions?: Set<number>;
}

const tempColor = new THREE.Color();
const tempMatrix = new THREE.Matrix4();
const tempPosition = new THREE.Vector3();
const tempQuaternion = new THREE.Quaternion();
const tempScale = new THREE.Vector3(1, 1, 1);
const tempEuler = new THREE.Euler();
const invArrowWorldScratch = new THREE.Matrix4();
const arrowLocalRayScratch = new THREE.Ray();
const arrowCandidateIndices: number[] = [];
const arrowInstanceMatrixScratch = new THREE.Matrix4();
const arrowMeshScratch = new THREE.Mesh();

export function BatchedArrowMeshes({
  frustums,
  cameraScale,
  selectedImageId,
  hoveredImageId,
  matchedImageIds,
  matchesOpacity,
  matchesDisplayMode,
  matchesColor,
  frustumColorMode,
  frustumSingleColor,
  frustumStandbyOpacity,
  selectionColorMode,
  selectionColor,
  selectionAnimationSpeed,
  unselectedCameraOpacity,
  imageFrameIndexMap,
  splatPsnrByImage,
  onHover,
  onClick,
  onContextMenu,
  onLongPress,
  lastNavigationToImageId,
  touchMode = false,
  pendingDeletions,
}: BatchedArrowMeshesProps) {
  const { multiCamera } = useFrustumHoverCardStoreFacade();
  const shaftRef = useRef<THREE.InstancedMesh>(null);
  const coneRef = useRef<THREE.InstancedMesh>(null);
  const rainbowHueRef = useRef(0);
  const matchesBlinkPhaseRef = useRef(0);
  const prevSelectedRef = useRef<number | null>(null);
  const prevHoveredRef = useRef<number | null>(null);
  const needsUpdateRef = useRef(true);
  const animatedIndicesRef = useRef<Set<number>>(new Set());
  const imageIdToIndex = useMemo(() => {
    const map = new Map<number, number>();
    frustums.forEach((frustum, index) => {
      map.set(frustum.image.imageId, index);
    });
    return map;
  }, [frustums]);
  const metricColorScale = useMemo(() => getFrustumMetricColorScale(
    frustumColorMode,
    frustums.map((frustum) => frustum.image.imageId),
    splatPsnrByImage
  ), [frustums, frustumColorMode, splatPsnrByImage]);

  const isDragging = useTrackballDraggingReader();
  const { tooltipData, tooltipFrustum, interactionHandlers } = useBatchedFrustumInteractions({
    frustums,
    selectedImageId,
    touchMode,
    isDragging,
    onHover,
    onClick,
    onContextMenu,
    onLongPress,
  });

  const shaftLength = cameraScale * 0.8;
  const coneLength = cameraScale * 0.2;

  // Unit geometries: cameraScale is folded into instance matrices so scaling never rebuilds GPU buffers.
  const shaftGeometry = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.04, 0.04, 0.8, 8);
    geo.computeBoundingSphere();
    return geo;
  }, []);

  const coneGeometry = useMemo(() => {
    const geo = new THREE.ConeGeometry(0.08, 0.2, 12);
    geo.computeBoundingSphere();
    return geo;
  }, []);

  const shaftMaterial = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), []);
  const coneMaterial = useMemo(() => new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }), []);

  useEffect(() => {
    return () => {
      shaftGeometry.dispose();
      coneGeometry.dispose();
    };
  }, [shaftGeometry, coneGeometry]);

  useEffect(() => {
    return () => {
      shaftMaterial.dispose();
      coneMaterial.dispose();
    };
  }, [shaftMaterial, coneMaterial]);

  useFrame((state, delta) => {
    if (!shaftRef.current || !coneRef.current) return;
    const shaft = shaftRef.current;
    const cone = coneRef.current;

    // Selected arrows render with scale=0 (replaced by SelectedCameraFrustumPlane),
    // so only matched-image blink needs per-frame instance updates.
    const isMatchesAnimated = matchesDisplayMode === 'blink' && matchedImageIds.size > 0;

    if (isMatchesAnimated) {
      matchesBlinkPhaseRef.current = (matchesBlinkPhaseRef.current + delta) % 2;
    }

    const blinkPhase = state.clock.elapsedTime * selectionAnimationSpeed * 2;
    const stateChanged =
      selectedImageId !== prevSelectedRef.current ||
      hoveredImageId !== prevHoveredRef.current;

    const forceFullUpdate = stateChanged || needsUpdateRef.current;
    if (!isMatchesAnimated && !forceFullUpdate) {
      return;
    }

    prevSelectedRef.current = selectedImageId;
    prevHoveredRef.current = hoveredImageId;
    needsUpdateRef.current = false;

    const updateArrow = (i: number) => {
      const f = frustums[i];
      if (!f) return false;
      const isSelected = f.image.imageId === selectedImageId;
      const isHovered = f.image.imageId === hoveredImageId;
      const isMatched = matchedImageIds.has(f.image.imageId);
      const isPendingDeletion = pendingDeletions?.has(f.image.imageId) ?? false;

      const style = getFrustumArrowStyle({
        isSelected,
        isHovered,
        isMatched,
        isPendingDeletion,
        matchesOpacity,
        selectionColorMode,
        matchesDisplayMode,
        selectionBlinkFactor: (Math.sin(blinkPhase) + 1) / 2,
        matchesBlinkFactor: getMatchesBlinkFactor(matchesBlinkPhaseRef.current),
      });

      const instanceScale = style.scale * cameraScale;
      tempScale.set(instanceScale, instanceScale, instanceScale);

      switch (style.colorSource) {
        case 'deleted':
          tempColor.set(VIZ_COLORS.frustum.deleted ?? '#ff4444');
          break;
        case 'hover':
          tempColor.set(VIZ_COLORS.frustum.hover);
          break;
        case 'selectionRainbow':
          setRainbowColor(tempColor, rainbowHueRef.current);
          break;
        case 'selection':
          tempColor.set(selectionColor);
          break;
        case 'matches':
          tempColor.set(matchesColor);
          break;
        case 'base':
          tempColor.set(getFrustumBaseColor(
            frustumColorMode,
            cameraModelSupportsSplatMetric(f.camera.modelId),
            f.cameraIndex,
            f.image.imageId,
            imageFrameIndexMap,
            frustumSingleColor,
            splatPsnrByImage,
            metricColorScale
          ));
          break;
      }

      if (style.colorIntensity !== 1) {
        tempColor.multiplyScalar(style.colorIntensity);
      }

      tempEuler.set(Math.PI / 2, 0, 0);
      tempQuaternion.setFromEuler(tempEuler);
      tempQuaternion.premultiply(f.quaternion);

      tempPosition.set(0, 0, shaftLength / 2);
      tempPosition.applyQuaternion(f.quaternion);
      tempPosition.add(f.position);

      tempMatrix.compose(tempPosition, tempQuaternion, tempScale);
      shaft.setMatrixAt(i, tempMatrix);
      shaft.setColorAt(i, tempColor);

      tempPosition.set(0, 0, shaftLength + coneLength / 2);
      tempPosition.applyQuaternion(f.quaternion);
      tempPosition.add(f.position);

      tempMatrix.compose(tempPosition, tempQuaternion, tempScale);
      cone.setMatrixAt(i, tempMatrix);
      cone.setColorAt(i, tempColor);
      return true;
    };

    let updatedAny = false;
    if (isMatchesAnimated && !forceFullUpdate) {
      const animatedIndices = animatedIndicesRef.current;
      animatedIndices.clear();
      matchedImageIds.forEach((imageId) => {
        const index = imageIdToIndex.get(imageId);
        if (index !== undefined) animatedIndices.add(index);
      });
      animatedIndices.forEach((index) => {
        updatedAny = updateArrow(index) || updatedAny;
      });
      if (!updatedAny) return;
      shaft.instanceMatrix.clearUpdateRanges();
      cone.instanceMatrix.clearUpdateRanges();
      shaft.instanceColor?.clearUpdateRanges();
      cone.instanceColor?.clearUpdateRanges();
      animatedIndices.forEach((index) => {
        shaft.instanceMatrix.addUpdateRange(index * 16, 16);
        cone.instanceMatrix.addUpdateRange(index * 16, 16);
        if (shaft.instanceColor) shaft.instanceColor.addUpdateRange(index * 3, 3);
        if (cone.instanceColor) cone.instanceColor.addUpdateRange(index * 3, 3);
      });
    } else {
      for (let i = 0; i < frustums.length; i++) {
        updatedAny = updateArrow(i) || updatedAny;
      }
      if (!updatedAny) return;
      shaft.instanceMatrix.clearUpdateRanges();
      cone.instanceMatrix.clearUpdateRanges();
      shaft.instanceColor?.clearUpdateRanges();
      cone.instanceColor?.clearUpdateRanges();
    }

    shaft.instanceMatrix.needsUpdate = true;
    cone.instanceMatrix.needsUpdate = true;
    if (shaft.instanceColor) shaft.instanceColor.needsUpdate = true;
    if (cone.instanceColor) cone.instanceColor.needsUpdate = true;
  });

  useLayoutEffect(() => {
    if (!shaftRef.current || !coneRef.current) return;
    const shaft = shaftRef.current;
    const cone = coneRef.current;
    const blinkPhase = 0;

    for (let i = 0; i < frustums.length; i++) {
      const f = frustums[i];
      const isSelected = f.image.imageId === selectedImageId;
      const isHovered = f.image.imageId === hoveredImageId;
      const isMatched = matchedImageIds.has(f.image.imageId);
      const isPendingDeletion = pendingDeletions?.has(f.image.imageId) ?? false;

      const style = getFrustumArrowStyle({
        isSelected,
        isHovered,
        isMatched,
        isPendingDeletion,
        matchesOpacity,
        selectionColorMode,
        matchesDisplayMode,
        selectionBlinkFactor: (Math.sin(blinkPhase) + 1) / 2,
        matchesBlinkFactor: getMatchesBlinkFactor(matchesBlinkPhaseRef.current),
      });

      const instanceScale = style.scale * cameraScale;
      tempScale.set(instanceScale, instanceScale, instanceScale);

      switch (style.colorSource) {
        case 'deleted':
          tempColor.set(VIZ_COLORS.frustum.deleted ?? '#ff4444');
          break;
        case 'hover':
          tempColor.set(VIZ_COLORS.frustum.hover);
          break;
        case 'selectionRainbow':
          setRainbowColor(tempColor, rainbowHueRef.current);
          break;
        case 'selection':
          tempColor.set(selectionColor);
          break;
        case 'matches':
          tempColor.set(matchesColor);
          break;
        case 'base':
          tempColor.set(getFrustumBaseColor(
            frustumColorMode,
            cameraModelSupportsSplatMetric(f.camera.modelId),
            f.cameraIndex,
            f.image.imageId,
            imageFrameIndexMap,
            frustumSingleColor,
            splatPsnrByImage,
            metricColorScale
          ));
          break;
      }

      if (style.colorIntensity !== 1) {
        tempColor.multiplyScalar(style.colorIntensity);
      }

      tempEuler.set(Math.PI / 2, 0, 0);
      tempQuaternion.setFromEuler(tempEuler);
      tempQuaternion.premultiply(f.quaternion);

      tempPosition.set(0, 0, shaftLength / 2);
      tempPosition.applyQuaternion(f.quaternion);
      tempPosition.add(f.position);

      tempMatrix.compose(tempPosition, tempQuaternion, tempScale);
      shaft.setMatrixAt(i, tempMatrix);
      shaft.setColorAt(i, tempColor);

      tempPosition.set(0, 0, shaftLength + coneLength / 2);
      tempPosition.applyQuaternion(f.quaternion);
      tempPosition.add(f.position);

      tempMatrix.compose(tempPosition, tempQuaternion, tempScale);
      cone.setMatrixAt(i, tempMatrix);
      cone.setColorAt(i, tempColor);
    }

    shaft.instanceMatrix.needsUpdate = true;
    cone.instanceMatrix.needsUpdate = true;
    if (shaft.instanceColor) shaft.instanceColor.needsUpdate = true;
    if (cone.instanceColor) cone.instanceColor.needsUpdate = true;
    shaft.computeBoundingSphere();
    cone.computeBoundingSphere();
    prevSelectedRef.current = selectedImageId;
    prevHoveredRef.current = hoveredImageId;
    needsUpdateRef.current = false;
  }, [
    frustums,
    selectedImageId,
    hoveredImageId,
    cameraScale,
    shaftLength,
    coneLength,
    matchedImageIds,
    matchesOpacity,
    matchesDisplayMode,
    matchesColor,
    frustumColorMode,
    frustumSingleColor,
    selectionColorMode,
    selectionColor,
    selectionAnimationSpeed,
    imageFrameIndexMap,
    splatPsnrByImage,
    metricColorScale,
    pendingDeletions,
  ]);

  useEffect(() => {
    const opacity = selectedImageId === null ? frustumStandbyOpacity : unselectedCameraOpacity;
    syncMaterialOpacity(shaftMaterial, opacity);
    syncMaterialOpacity(coneMaterial, opacity);
  }, [shaftMaterial, coneMaterial, selectedImageId, frustumStandbyOpacity, unselectedCameraOpacity]);

  const arrowBvh = useMemo(() => {
    const count = frustums.length;
    const bounds = new Float32Array(count * 6);
    const radius = Math.max(cameraScale * 1.1, 0.01);
    for (let i = 0; i < count; i++) {
      writeSphereWorldBounds(frustums[i].position, radius, bounds, i * 6);
    }
    return buildCameraHitBvh(bounds, count);
  }, [frustums, cameraScale]);

  const raycastArrowMesh = useCallback((
    target: THREE.InstancedMesh | null,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    raycaster: THREE.Raycaster,
    intersects: THREE.Intersection[],
  ) => {
    if (!target || arrowBvh.count === 0) return;
    invArrowWorldScratch.copy(target.matrixWorld).invert();
    arrowLocalRayScratch.copy(raycaster.ray).applyMatrix4(invArrowWorldScratch);
    collectCameraHitBvhCandidates(arrowBvh, arrowLocalRayScratch, 0, Infinity, arrowCandidateIndices);
    if (arrowCandidateIndices.length === 0) return;

    arrowMeshScratch.geometry = geometry;
    arrowMeshScratch.material = material;
    const localHits: THREE.Intersection[] = [];
    for (let i = 0; i < arrowCandidateIndices.length; i++) {
      const instanceId = arrowCandidateIndices[i];
      target.getMatrixAt(instanceId, arrowInstanceMatrixScratch);
      arrowMeshScratch.matrixWorld.multiplyMatrices(target.matrixWorld, arrowInstanceMatrixScratch);
      localHits.length = 0;
      arrowMeshScratch.raycast(raycaster, localHits);
      for (let h = 0; h < localHits.length; h++) {
        const hit = localHits[h];
        hit.instanceId = instanceId;
        hit.object = target;
        intersects.push(hit);
      }
    }
  }, [arrowBvh]);

  const shaftRaycast = useCallback((raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) => {
    raycastArrowMesh(shaftRef.current, shaftGeometry, shaftMaterial, raycaster, intersects);
  }, [raycastArrowMesh, shaftGeometry, shaftMaterial]);

  const coneRaycast = useCallback((raycaster: THREE.Raycaster, intersects: THREE.Intersection[]) => {
    raycastArrowMesh(coneRef.current, coneGeometry, coneMaterial, raycaster, intersects);
  }, [raycastArrowMesh, coneGeometry, coneMaterial]);

  if (frustums.length === 0) return null;

  const meshKey = `arrows-${frustums.length}-${frustums[0]?.image.imageId ?? 0}`;

  return (
    <>
      <instancedMesh
        key={meshKey}
        ref={shaftRef}
        dispose={null}
        raycast={shaftRaycast}
        args={[shaftGeometry, shaftMaterial, frustums.length]}
        {...interactionHandlers}
      />
      <instancedMesh
        key={`${meshKey}-cone`}
        ref={coneRef}
        dispose={null}
        raycast={coneRaycast}
        args={[coneGeometry, coneMaterial, frustums.length]}
        {...interactionHandlers}
      />
      {!touchMode && tooltipData !== null && tooltipFrustum && (
        <Html
          style={getFixedCursorHtmlStyle(tooltipData)}
          calculatePosition={calculateFixedHtmlPosition}
        >
          <FrustumPlaneHoverCard
            imageName={tooltipFrustum.image.name}
            imageId={tooltipFrustum.image.imageId}
            cameraId={tooltipFrustum.image.cameraId}
            multiCamera={multiCamera}
            numPoints3D={tooltipFrustum.numPoints3D}
            isSelected={false}
            isMatched={matchedImageIds.has(tooltipFrustum.image.imageId)}
            wouldGoBack={tooltipFrustum.image.imageId === lastNavigationToImageId}
            cameraProjection="orthographic"
          />
        </Html>
      )}
    </>
  );
}
