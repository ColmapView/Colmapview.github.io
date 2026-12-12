import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  undistortionVertexShader,
  undistortionFragmentShader,
  fullFrameVertexShader,
  fullFrameFragmentShader,
} from '../../shaders/undistortion';
import type { Camera } from '../../types/colmap';
import { getCameraIntrinsics } from '../../utils/cameraIntrinsics';
import { getMaterialTransparency, isMaterialVisible } from '../../theme/materials';
import type { UndistortionMode } from '../../store/types';

interface UndistortedImageMaterialProps {
  map: THREE.Texture | null;
  camera: Camera;
  undistortionEnabled: boolean;
  undistortionMode: UndistortionMode;
  planeWidth?: number;  // Required for fullFrame mode
  planeHeight?: number; // Required for fullFrame mode
  opacity: number;
  color: number;
  side: THREE.Side;
  visible?: boolean;
  depthTest?: boolean;  // Whether to test against depth buffer (default: true)
  forceTransparent?: boolean;  // Force into transparent render pass (default: false)
  forceDepthWrite?: boolean;  // Override depthWrite (default: undefined, uses opacity-based logic)
}

/**
 * Custom shader material for real-time image undistortion.
 * Uses GLSL shaders to undistort images based on COLMAP camera models.
 *
 * Two modes:
 * - 'cropped': Perspective projection with rectangular output. Samples distorted
 *   image to fill a flat plane. Edges outside the source image are transparent.
 * - 'fullFrame': Shows entire undistorted image with curved borders. Requires
 *   tessellated geometry (many vertices) as the vertex shader moves vertices.
 */
export function UndistortedImageMaterial({
  map,
  camera,
  undistortionEnabled,
  undistortionMode,
  planeWidth = 1,
  planeHeight = 1,
  opacity,
  color,
  side,
  visible = true,
  depthTest = true,
  forceTransparent = false,
  forceDepthWrite,
}: UndistortedImageMaterialProps) {
  const materialRef = useRef<THREE.ShaderMaterial>(null);

  // Invariant: only pinhole-family cameras reach this material. Spherical
  // (EQUIRECTANGULAR) cameras render a Photosphere, never a FrustumPlane, so
  // getCameraIntrinsics here is never called with a non-pinhole model. If a
  // future path routes a spherical camera here, gate it with
  // cameraModelHasPinholeIntrinsics(camera.modelId) first (it returns fx=1).

  // Extract camera intrinsics
  const intrinsics = useMemo(() => getCameraIntrinsics(camera), [camera]);

  // Select shaders based on mode
  const isFullFrame = undistortionMode === 'fullFrame';

  // Create shader material
  const shaderMaterial = useMemo(() => {
    const colorVec = new THREE.Color(color);

    // Common uniforms for both modes
    const uniforms: Record<string, { value: unknown }> = {
      map: { value: null },
      opacity: { value: opacity },
      color: { value: new THREE.Vector3(colorVec.r, colorVec.g, colorVec.b) },
      modelId: { value: camera.modelId },
      imageWidth: { value: camera.width },
      imageHeight: { value: camera.height },
      fx: { value: intrinsics.fx },
      fy: { value: intrinsics.fy },
      cx: { value: intrinsics.cx },
      cy: { value: intrinsics.cy },
      k1: { value: intrinsics.k1 },
      k2: { value: intrinsics.k2 },
      k3: { value: intrinsics.k3 },
      k4: { value: intrinsics.k4 },
      k5: { value: intrinsics.k5 },
      k6: { value: intrinsics.k6 },
      p1: { value: intrinsics.p1 },
      p2: { value: intrinsics.p2 },
      omega: { value: intrinsics.omega },
      sx1: { value: intrinsics.sx1 },
      sy1: { value: intrinsics.sy1 },
      sx2: { value: intrinsics.sx2 },
      sy2: { value: intrinsics.sy2 },
      kDiv: { value: intrinsics.kDiv },
      alpha: { value: intrinsics.alpha },
      beta: { value: intrinsics.beta },
    };

    // Mode-specific uniforms
    if (isFullFrame) {
      // FullFrame mode needs plane dimensions for vertex shader
      uniforms.planeWidth = { value: planeWidth };
      uniforms.planeHeight = { value: planeHeight };
    } else {
      // Cropped mode needs the undistortionEnabled flag
      uniforms.undistortionEnabled = { value: undistortionEnabled };
    }

    const { transparent, depthWrite } = getMaterialTransparency(opacity);
    return new THREE.ShaderMaterial({
      vertexShader: isFullFrame ? fullFrameVertexShader : undistortionVertexShader,
      fragmentShader: isFullFrame ? fullFrameFragmentShader : undistortionFragmentShader,
      uniforms,
      side,
      // Use centralized transparency logic, but allow override for selected planes
      transparent: forceTransparent || transparent,
      depthWrite: forceDepthWrite !== undefined ? forceDepthWrite : depthWrite,
      // Control depth testing (selected images skip depth test to render on top of wireframes)
      depthTest,
      // Match MeshBasicMaterial blending behavior
      blending: THREE.NormalBlending,
      // Disable tone mapping to match MeshBasicMaterial (which is unlit and not tone mapped)
      toneMapped: false,
      // Control visibility - hide when opacity is effectively 0
      visible: isMaterialVisible(opacity, visible),
    });
  }, [camera, intrinsics, side, visible, opacity, isFullFrame, undistortionEnabled, planeWidth, planeHeight, depthTest, forceTransparent, forceDepthWrite, color]);

  // Swapping a preview for the selected photo needs only a new sampler
  // binding. Unbind before a retired bitmap can close; the cache owns the map.
  useLayoutEffect(() => {
    const material = materialRef.current;
    if (!material) return;
    material.uniforms.map.value = map;
    return () => { material.uniforms.map.value = null; };
  }, [map, shaderMaterial]);

  // R3F does not dispose materials supplied as primitives.
  useEffect(() => () => shaderMaterial.dispose(), [shaderMaterial]);

  return <primitive ref={materialRef} object={shaderMaterial} attach="material" />;
}
