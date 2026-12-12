import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildCamera, buildImage } from '../../test/builders';
import type { ImagePlaneRenderItem } from './cameraFrustumPlaneLayerPolicy';
import { MAX_IMAGE_PLANE_TEXTURES, MAX_NEARBY_IMAGE_PLANE_BITMAPS } from './cameraFrustumConstants';
import { buildImagePlaneCandidates, selectImagePlaneWorkingSet } from './imagePlaneWorkingSet';

const camera = buildCamera({ width: 100, height: 100, params: [100, 100, 50, 50] });
const projection = new THREE.PerspectiveCamera(90, 1, 0.1, 10000).projectionMatrix;

function plane(id: number, x: number, z = -9, facing = true): ImagePlaneRenderItem {
  return {
    frustum: {
      image: buildImage({ imageId: id, name: `${id}.jpg` }), camera,
      position: new THREE.Vector3(x, 0, z), quaternion: facing ? new THREE.Quaternion(0, 1, 0, 0) : new THREE.Quaternion(),
      cameraIndex: 0, numPoints3D: 0,
    },
    style: { color: '#fff', opacity: 1 }, isMatched: false, wouldGoBack: false,
  };
}

function geometry(items: ImagePlaneRenderItem[], isImageKnownMissing = (_name: string) => false) {
  return buildImagePlaneCandidates(items.map(item => item.frustum), 1, { isImageKnownMissing }, null);
}

describe('image-plane admission', () => {
  it('bounds both sets and reserves a slot for an off-screen selection without taking the first N files', () => {
    const planes = Array.from({ length: 1200 }, (_, i) => plane(i, 4, -15));
    planes.push(plane(1200, 0, -4), plane(1201, 1, -8), plane(1202, 100));
    for (let i = 0; i < 50; i++) planes.push(plane(1300 + i, 11.8));
    const candidates = geometry(planes);
    const { visible, nearby } = selectImagePlaneWorkingSet(candidates, planes, new THREE.Matrix4(), projection, 600, 1202, 1011);
    expect(visible).toHaveLength(MAX_IMAGE_PLANE_TEXTURES - 1);
    expect(visible.slice(0, 3).map(p => p.frustum.image.imageId)).toEqual([1011, 1200, 1201]);
    expect(nearby).toHaveLength(MAX_NEARBY_IMAGE_PLANE_BITMAPS);
    expect(nearby.every(p => p.frustum.image.imageId >= 1300)).toBe(true);
    const selected = selectImagePlaneWorkingSet(candidates, planes, new THREE.Matrix4(), projection, 600, 1200, null);
    expect(selected.visible.some(p => p.frustum.image.imageId === 1200)).toBe(false);
  });

  it('leaves missing photos in the fallback mesh but gives both ranked budgets to bound photos', () => {
    const planes = Array.from({ length: MAX_IMAGE_PLANE_TEXTURES }, (_, i) => plane(i, 0, -4));
    for (let i = 0; i < MAX_NEARBY_IMAGE_PLANE_BITMAPS; i++) planes.push(plane(100 + i, 11.7));
    planes.push(plane(200, 4, -15), plane(201, 11.8));
    const candidates = geometry(planes, name => name !== '200.jpg' && name !== '201.jpg');
    const { visible, nearby } = selectImagePlaneWorkingSet(candidates, planes, new THREE.Matrix4(), projection, 600, null, 0);
    expect(visible.map(p => p.frustum.image.name)).toEqual(['200.jpg']);
    expect(nearby.map(p => p.frustum.image.name)).toEqual(['201.jpg']);
    expect(candidates[0].frustum.image.imageId).toBe(0);
    expect(candidates[0].bounds.radius).toBeGreaterThan(0);
  });

  it('keeps edge intersections, skips tiny, back-facing, invisible and behind-view photos, and follows navigation', () => {
    const transparent = plane(7, 0);
    transparent.style.opacity = 0;
    const planes = [
      plane(1, 0), plane(2, 10.2), plane(3, 11.8), plane(4, 20), plane(5, 0, -2000),
      plane(6, 0, -9, false), transparent, plane(8, 0, 10), plane(9, 0, -2, false),
    ];
    const candidates = geometry(planes);
    const before = selectImagePlaneWorkingSet(candidates, planes, new THREE.Matrix4(), projection, 600, null, null);
    expect(before.visible.map(p => p.frustum.image.imageId)).toEqual([9, 1, 2]);
    expect(before.nearby.map(p => p.frustum.image.imageId)).toEqual([3]);
    const moved = selectImagePlaneWorkingSet(candidates, planes, new THREE.Matrix4().makeTranslation(-20, 0, 0), projection, 600, null, null);
    expect(moved.visible.map(p => p.frustum.image.imageId)).toEqual([4, 3, 2]);
  });

  it('uses transformed calibrated centers and distance to prioritize orthographic previews', () => {
    const offset = plane(3, 7);
    offset.frustum.camera = buildCamera({ width: 100, height: 100, params: [100, 100, 350, 50] });
    const planes = [plane(1, 10, -20), plane(2, 10, -5), offset];
    const ortho = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.1, 100);
    const result = selectImagePlaneWorkingSet(geometry(planes), planes, new THREE.Matrix4().makeTranslation(-10, 0, 0), ortho.projectionMatrix, 600, null, null);
    expect(result.visible.map(p => p.frustum.image.imageId)).toEqual([2, 3, 1]);
  });
});
