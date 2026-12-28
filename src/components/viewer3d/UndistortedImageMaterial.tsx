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
import type { UndistortionMode } from '../../store/core/types';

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
  const colorScratchRef = useRef(new THREE.Color());

  // Invariant: only pinhole-family cameras reach this material. Spherical
  // (EQUIRECTANGULAR) cameras render a Photosphere, never a FrustumPlane, so
  // getCameraIntrinsics here is never called with a non-pinhole model. If a
  // future path routes a spherical camera here, gate it with
  // cameraModelHasPinholeIntrinsics(camera.modelId) first (it returns fx=1).

  // Extract camera intrinsics
  const intrinsics = useMemo(() => getCameraIntrinsics(camera), [camera]);

  // Select shaders based on mode
  const isFullFrame = undistortionMode === 'fullFrame';

  // Memoize ShaderMaterial solely on shader variant (isFullFrame); patch uniforms/flags in place.
  const shaderMaterial = useMemo(() => {
    const uniforms: Record<string, { value: unknown }> = {
      map: { value: null },
      opacity: { value: 1 },
      color: { value: new THREE.Vector3(1, 1, 1) },
      modelId: { value: 0 },
      imageWidth: { value: 1 },
      imageHeight: { value: 1 },
      fx: { value: 1 },
      fy: { value: 1 },
      cx: { value: 0 },
      cy: { value: 0 },
      k1: { value: 0 },
      k2: { value: 0 },
      k3: { value: 0 },
      k4: { value: 0 },
      k5: { value: 0 },
      k6: { value: 0 },
      p1: { value: 0 },
      p2: { value: 0 },
      omega: { value: 0 },
      sx1: { value: 0 },
      sy1: { value: 0 },
      sx2: { value: 0 },
      sy2: { value: 0 },
      kDiv: { value: 0 },
      alpha: { value: 0 },
      beta: { value: 0 },
    };

    if (isFullFrame) {
      uniforms.planeWidth = { value: 1 };
      uniforms.planeHeight = { value: 1 };
    } else {
      uniforms.undistortionEnabled = { value: false };
    }

    return new THREE.ShaderMaterial({
      vertexShader: isFullFrame ? fullFrameVertexShader : undistortionVertexShader,
      fragmentShader: isFullFrame ? fullFrameFragmentShader : undistortionFragmentShader,
      uniforms,
      blending: THREE.NormalBlending,
      toneMapped: false,
    });
  }, [isFullFrame]);

  useLayoutEffect(() => {
    const material = materialRef.current;
    if (!material) return;
    const u = material.uniforms;
    colorScratchRef.current.set(color);
    u.opacity.value = opacity;
    (u.color.value as THREE.Vector3).set(
      colorScratchRef.current.r,
      colorScratchRef.current.g,
      colorScratchRef.current.b,
    );
    u.modelId.value = camera.modelId;
    u.imageWidth.value = camera.width;
    u.imageHeight.value = camera.height;
    u.fx.value = intrinsics.fx;
    u.fy.value = intrinsics.fy;
    u.cx.value = intrinsics.cx;
    u.cy.value = intrinsics.cy;
    u.k1.value = intrinsics.k1;
    u.k2.value = intrinsics.k2;
    u.k3.value = intrinsics.k3;
    u.k4.value = intrinsics.k4;
    u.k5.value = intrinsics.k5;
    u.k6.value = intrinsics.k6;
    u.p1.value = intrinsics.p1;
    u.p2.value = intrinsics.p2;
    u.omega.value = intrinsics.omega;
    u.sx1.value = intrinsics.sx1;
    u.sy1.value = intrinsics.sy1;
    u.sx2.value = intrinsics.sx2;
    u.sy2.value = intrinsics.sy2;
    u.kDiv.value = intrinsics.kDiv;
    u.alpha.value = intrinsics.alpha;
    u.beta.value = intrinsics.beta;

    if (isFullFrame) {
      u.planeWidth.value = planeWidth;
      u.planeHeight.value = planeHeight;
    } else {
      u.undistortionEnabled.value = undistortionEnabled;
    }

    const { transparent, depthWrite } = getMaterialTransparency(opacity);
    const nextTransparent = forceTransparent || transparent;
    const nextDepthWrite = forceDepthWrite !== undefined ? forceDepthWrite : depthWrite;
    const nextVisible = isMaterialVisible(opacity, visible);
    const programFlagChanged =
      material.side !== side
      || material.transparent !== nextTransparent
      || material.depthWrite !== nextDepthWrite
      || material.depthTest !== depthTest;

    material.side = side;
    material.transparent = nextTransparent;
    material.depthWrite = nextDepthWrite;
    material.depthTest = depthTest;
    material.visible = nextVisible;
    if (programFlagChanged) {
      material.needsUpdate = true;
    }
  }, [
    shaderMaterial,
    camera,
    intrinsics,
    isFullFrame,
    undistortionEnabled,
    planeWidth,
    planeHeight,
    opacity,
    color,
    side,
    visible,
    depthTest,
    forceTransparent,
    forceDepthWrite,
  ]);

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
