import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { type ThreeEvent } from '@react-three/fiber';
import { INTERACTION_AXIS_COLORS, INTERACTION_HOVER_COLOR, OPACITY } from '../../theme';
import {
  getNormalArrowData,
  getScreenPoint,
  getSelectedPointLinePositions,
  getSelectedPointMarkerScale,
  needsMoreSelectedPoints,
  shouldInitializeNormalTargetAxis,
  shouldShowSelectedPointMarkers,
} from './selectedPointMarkersViewModel';
import {
  markSceneContextMenuHandled,
  markSceneContextMenuHandledForSecondaryButton,
} from './sceneContextMenuGuard';
import { markSceneObjectTouchDownForTouchPointer } from './frustumTouchGuards';
import { useSelectedPointMarkersStoreFacade } from './useSelectedPointMarkersStoreFacade';

export function useSelectedPointMarkersController() {
  const {
    data: {
      selectedPoints,
      pickingMode,
      normalFlipped,
      targetAxis,
      hoveredPoint,
      pointSize,
      axesCoordinateSystem,
      defaultTargetAxis,
    },
    actions: {
      removePointAt,
      toggleNormalFlipped,
      cycleTargetAxis,
      setTargetAxis,
    },
  } = useSelectedPointMarkersStoreFacade();

  const prevPickingModeRef = useRef(pickingMode);
  useEffect(() => {
    if (shouldInitializeNormalTargetAxis(prevPickingModeRef.current, pickingMode)) {
      setTargetAxis(defaultTargetAxis);
    }
    prevPickingModeRef.current = pickingMode;
  }, [pickingMode, defaultTargetAxis, setTargetAxis]);

  const axisColor = INTERACTION_AXIS_COLORS[targetAxis];
  const needsMorePoints = needsMoreSelectedPoints(selectedPoints.length, pickingMode);

  const [hoveredMarker, setHoveredMarker] = useState<number | null>(null);
  const [hoveredNormal, setHoveredNormal] = useState(false);
  const [mousePos, setMousePos] = useState<{ x: number; y: number } | null>(null);

  const markerSize = useMemo(() => getSelectedPointMarkerScale(selectedPoints), [selectedPoints]);
  const normalArrow = useMemo(
    () => getNormalArrowData(selectedPoints, pickingMode, normalFlipped),
    [selectedPoints, pickingMode, normalFlipped],
  );
  const connectingLinePositions = useMemo(
    () => getSelectedPointLinePositions(selectedPoints, pickingMode),
    [selectedPoints, pickingMode],
  );

  const connectingLine = useMemo(() => {
    if (!connectingLinePositions) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(connectingLinePositions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: INTERACTION_HOVER_COLOR,
      transparent: true,
      opacity: OPACITY.interaction.markerHighlight,
      depthTest: false,
    });
    return new THREE.Line(geo, mat);
  }, [connectingLinePositions]);

  useEffect(() => {
    if (!connectingLine) return;
    return () => {
      connectingLine.geometry.dispose();
      connectingLine.material.dispose();
    };
  }, [connectingLine]);

  const normalLine = useMemo(() => {
    if (!normalArrow) return null;
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array([
      normalArrow.start.x, normalArrow.start.y, normalArrow.start.z,
      normalArrow.end.x, normalArrow.end.y, normalArrow.end.z,
    ]);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({ color: axisColor.hex, depthTest: false });
    return new THREE.Line(geo, mat);
  }, [normalArrow, axisColor.hex]);

  useEffect(() => {
    if (!normalLine) return;
    return () => {
      normalLine.geometry.dispose();
      normalLine.material.dispose();
    };
  }, [normalLine]);

  const sphereGeometry = useMemo(() => new THREE.SphereGeometry(1, 8, 8), []);
  useEffect(() => () => { sphereGeometry.dispose(); }, [sphereGeometry]);

  const handleContextPointerDown = useCallback((e: ThreeEvent<PointerEvent>) => {
    markSceneObjectTouchDownForTouchPointer(e.nativeEvent.pointerType);
    markSceneContextMenuHandledForSecondaryButton(e.nativeEvent.button);
  }, []);

  const handleMarkerContextMenu = useCallback((index: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    markSceneContextMenuHandled();
    e.nativeEvent.stopPropagation();
    e.nativeEvent.preventDefault();
    removePointAt(index);
  }, [removePointAt]);

  const handleNormalContextMenu = useCallback((e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    markSceneContextMenuHandled();
    e.nativeEvent.stopPropagation();
    e.nativeEvent.preventDefault();
    cycleTargetAxis(axesCoordinateSystem);
  }, [axesCoordinateSystem, cycleTargetAxis]);

  const handleMarkerPointerOver = useCallback((index: number) => (e: ThreeEvent<PointerEvent>) => {
    setHoveredMarker(index);
    setMousePos(getScreenPoint(e.nativeEvent.clientX, e.nativeEvent.clientY));
  }, []);

  const handleMarkerPointerOut = useCallback(() => {
    setHoveredMarker(null);
    setMousePos(null);
  }, []);

  const handleNormalPointerOver = useCallback((e: ThreeEvent<PointerEvent>) => {
    setHoveredNormal(true);
    setMousePos(getScreenPoint(e.nativeEvent.clientX, e.nativeEvent.clientY));
  }, []);

  const handleNormalPointerOut = useCallback(() => {
    setHoveredNormal(false);
    setMousePos(null);
  }, []);

  return {
    visible: shouldShowSelectedPointMarkers(selectedPoints.length, hoveredPoint),
    selectedPoints,
    hoveredPoint,
    pointSize,
    targetAxis,
    axisColor,
    needsMorePoints,
    hoveredMarker,
    hoveredNormal,
    mousePos,
    markerSize,
    normalArrow,
    connectingLine,
    normalLine,
    sphereGeometry,
    toggleNormalFlipped,
    handleContextPointerDown,
    handleMarkerContextMenu,
    handleNormalContextMenu,
    handleMarkerPointerOver,
    handleMarkerPointerOut,
    handleNormalPointerOver,
    handleNormalPointerOut,
  };
}
