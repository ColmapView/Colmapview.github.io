import type { AxesCoordinateSystem } from '../types/viewerSettings';

export type CoordinateSystemAxis = 'X' | 'Y' | 'Z';
export type CoordinateSystemAxisKey = 'x' | 'y' | 'z';
export type CoordinateSystemDirection = [number, number, number];
export type CoordinateSystemDirections = Record<CoordinateSystemAxisKey, CoordinateSystemDirection>;

const COORDINATE_SYSTEM_AXIS_KEYS: Record<CoordinateSystemAxis, CoordinateSystemAxisKey> = {
  X: 'x',
  Y: 'y',
  Z: 'z',
};

// Coordinate system axis directions (as unit vectors in Three.js world space)
// In Three.js: +X=right, +Y=up, +Z=toward viewer (backward), -Z=into scene (forward)
// Each system defines where X, Y, Z axes point
export const COORDINATE_SYSTEMS: Record<AxesCoordinateSystem, CoordinateSystemDirections> = {
  colmap: {   // Raw COLMAP data rendered directly in Three.js (numerical ground truth)
    x: [1, 0, 0],     // +X data at Three.js +X
    y: [0, 1, 0],     // +Y data at Three.js +Y
    z: [0, 0, 1],     // +Z data at Three.js +Z
  },
  opencv: {   // Same as COLMAP (data loaded without transform)
    x: [1, 0, 0],     // +X data at Three.js +X
    y: [0, 1, 0],     // +Y data at Three.js +Y
    z: [0, 0, 1],     // +Z data at Three.js +Z
  },
  threejs: {  // X-right, Y-up, Z-backward (same as OpenGL)
    x: [1, 0, 0],     // Right
    y: [0, 1, 0],     // Up
    z: [0, 0, 1],     // Backward (toward viewer)
  },
  opengl: {   // X-right, Y-up, Z-backward (same as Three.js)
    x: [1, 0, 0],     // Right
    y: [0, 1, 0],     // Up
    z: [0, 0, 1],     // Backward (toward viewer)
  },
  vulkan: {   // X-right, Y-up, Z-backward (same as OpenGL in world space)
    x: [1, 0, 0],     // Right
    y: [0, 1, 0],     // Up
    z: [0, 0, 1],     // Backward (toward viewer)
  },
  blender: {  // X-right, Y-forward, Z-up (right-handed, Z-up convention)
    x: [1, 0, 0],     // Right
    y: [0, 0, -1],    // Forward (into scene) - Blender Y is depth axis
    z: [0, 1, 0],     // Up
  },
  houdini: {  // X-right, Y-up, Z-backward (right-handed, same as OpenGL)
    x: [1, 0, 0],     // Right
    y: [0, 1, 0],     // Up
    z: [0, 0, 1],     // Backward (toward viewer)
  },
  unity: {    // X-right, Y-up, Z-forward (LEFT-handed, Y-up)
    x: [1, 0, 0],     // Right
    y: [0, 1, 0],     // Up
    z: [0, 0, -1],    // Forward (into scene)
  },
  unreal: {   // X-forward, Y-right, Z-up (LEFT-handed, Z-up)
    x: [0, 0, -1],    // Forward (into scene) - Unreal X is forward axis
    y: [1, 0, 0],     // Right
    z: [0, 1, 0],     // Up
  },
};

export function getCoordinateSystemAxisDirection(
  coordinateSystem: AxesCoordinateSystem,
  axis: CoordinateSystemAxis
): CoordinateSystemDirection {
  return COORDINATE_SYSTEMS[coordinateSystem][COORDINATE_SYSTEM_AXIS_KEYS[axis]];
}

// Get the "world up" direction for a coordinate system (used for horizon lock)
// For Y-vertical systems, this is the Y direction; for Z-up systems, this is
// the Z direction. Y-DOWN conventions (COLMAP/OpenCV — AXIS_SEMANTIC pins
// Y: 'Down') negate: their vertical axis points down, so world up is -Y.
export function getWorldUp(coordinateSystem: AxesCoordinateSystem): [number, number, number] {
  const system = COORDINATE_SYSTEMS[coordinateSystem];
  // Z-up systems: Blender, Unreal
  if (coordinateSystem === 'blender' || coordinateSystem === 'unreal') {
    return system.z;
  }
  // Y-vertical systems (most common): Y direction, negated when Y means down.
  if (isAxisSemanticallyDown(coordinateSystem, 'Y')) {
    // `|| 0` avoids emitting -0 components.
    return [-system.y[0] || 0, -system.y[1] || 0, -system.y[2] || 0];
  }
  return system.y;
}

/**
 * Whether the given display axis points DOWN in its convention (per
 * AXIS_SEMANTIC) — e.g. COLMAP/OpenCV +Y. Callers that align content "up"
 * along an axis must negate the axis direction for these.
 */
export function isAxisSemanticallyDown(
  coordinateSystem: AxesCoordinateSystem,
  axis: CoordinateSystemAxis
): boolean {
  return AXIS_SEMANTIC[coordinateSystem][axis] === 'Down';
}

// Semantic meaning of each axis per coordinate system
// Shows what direction +X, +Y, +Z represent in that system's convention
export const AXIS_SEMANTIC: Record<AxesCoordinateSystem, Record<CoordinateSystemAxis, string>> = {
  colmap:  { X: 'Right', Y: 'Down', Z: 'Fwd' },
  opencv:  { X: 'Right', Y: 'Down', Z: 'Fwd' },
  threejs: { X: 'Right', Y: 'Up', Z: 'Back' },
  opengl:  { X: 'Right', Y: 'Up', Z: 'Back' },
  vulkan:  { X: 'Right', Y: 'Up', Z: 'Back' },
  blender: { X: 'Right', Y: 'Fwd', Z: 'Up' },
  houdini: { X: 'Right', Y: 'Up', Z: 'Back' },
  unity:   { X: 'Right', Y: 'Up', Z: 'Fwd' },
  unreal:  { X: 'Fwd', Y: 'Right', Z: 'Up' },
};
