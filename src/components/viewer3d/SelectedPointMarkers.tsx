import { useMemo } from 'react';
import * as THREE from 'three';
import { INTERACTION_HOVER_COLOR, MARKER_COLORS_INT, OPACITY, VIZ_COLORS } from '../../theme';
import { HoverCard3D } from './HoverCard3D';
import { useSelectedPointMarkersController } from './useSelectedPointMarkersController';

/** Single point highlight for hover preview - simple static marker */
function HoverHighlight({ position, baseSize }: { position: THREE.Vector3; baseSize: number }) {
  const posArray = useMemo(
    () => new Float32Array([position.x, position.y, position.z]),
    [position.x, position.y, position.z],
  );

  return (
    <points>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[posArray, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color={VIZ_COLORS.interaction.hover}
        size={baseSize + 3}
        sizeAttenuation={false}
        depthTest={false}
        transparent
        opacity={OPACITY.interaction.markerHighlight}
      />
    </points>
  );
}

export function SelectedPointMarkers() {
  const controller = useSelectedPointMarkersController();
  if (!controller.visible) return null;

  return (
    <group>
      {controller.selectedPoints.map((point, index) => (
        <mesh
          key={index}
          position={point.position}
          scale={controller.markerSize}
          geometry={controller.sphereGeometry}
          onPointerDown={controller.handleContextPointerDown}
          onContextMenu={controller.handleMarkerContextMenu(index)}
          onPointerOver={controller.handleMarkerPointerOver(index)}
          onPointerOut={controller.handleMarkerPointerOut}
        >
          <meshBasicMaterial
            color={controller.hoveredMarker === index ? INTERACTION_HOVER_COLOR : MARKER_COLORS_INT[index]}
            transparent
            opacity={OPACITY.interaction.marker}
            depthTest={false}
          />
        </mesh>
      ))}

      {controller.connectingLine && <primitive object={controller.connectingLine} />}

      {controller.normalArrow && controller.normalLine && (
        <>
          <mesh
            onClick={(e) => { e.stopPropagation(); controller.toggleNormalFlipped(); }}
            onPointerDown={controller.handleContextPointerDown}
            onContextMenu={controller.handleNormalContextMenu}
            onPointerOver={controller.handleNormalPointerOver}
            onPointerOut={controller.handleNormalPointerOut}
          >
            <bufferGeometry>
              <bufferAttribute attach="attributes-position" args={[controller.normalArrow.trianglePositions, 3]} />
            </bufferGeometry>
            <meshBasicMaterial
              color={controller.hoveredNormal ? INTERACTION_HOVER_COLOR : controller.axisColor.hex}
              transparent
              opacity={controller.hoveredNormal ? OPACITY.interaction.triangleHovered : OPACITY.interaction.triangleDefault}
              side={THREE.DoubleSide}
              depthTest={false}
            />
          </mesh>

          <primitive object={controller.normalLine} />

          <mesh
            position={controller.normalArrow.end}
            quaternion={controller.normalArrow.quaternion}
            onClick={(e) => { e.stopPropagation(); controller.toggleNormalFlipped(); }}
            onPointerDown={controller.handleContextPointerDown}
            onContextMenu={controller.handleNormalContextMenu}
          >
            <coneGeometry args={[controller.normalArrow.coneRadius, controller.normalArrow.coneHeight, 8]} />
            <meshBasicMaterial color={controller.axisColor.hex} depthTest={false} />
          </mesh>
        </>
      )}

      {controller.hoveredPoint && controller.needsMorePoints && (
        <HoverHighlight position={controller.hoveredPoint} baseSize={controller.pointSize} />
      )}

      {controller.hoveredMarker !== null && controller.mousePos && (
        <HoverCard3D mousePos={controller.mousePos} title={`P${controller.hoveredMarker + 1}`} subtitle="Right-click to remove" />
      )}

      {controller.hoveredNormal && controller.mousePos && (
        <HoverCard3D
          mousePos={controller.mousePos}
          title={`${controller.targetAxis}-axis`}
          titleStyle={{ color: controller.axisColor.css }}
          subtitle="Left: flip · Right: X/Y/Z"
        />
      )}
    </group>
  );
}
