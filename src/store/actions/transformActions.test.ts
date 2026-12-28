import { beforeEach, describe, expect, it } from 'vitest';
import { buildFile, buildLoadedFiles, buildPoint3D, buildReconstruction } from '../../test/builders';
import { createSim3dFromEuler, transformPoint } from '../../utils/sim3dTransforms';
import { useFloorPlaneStore } from '../stores/floorPlaneStore';
import { useReconstructionStore } from '../stores/reconstructionStore';
import { useTransformStore } from '../stores/transformStore';
import { applyTransformPreset, applyTransformToData } from './transformActions';

const activeTransform = {
  scale: 2,
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0,
  translationX: 3,
  translationY: 0,
  translationZ: 0,
};

describe('transform actions', () => {
  beforeEach(() => {
    useFloorPlaneStore.setState(useFloorPlaneStore.getInitialState(), true);
    useReconstructionStore.setState(useReconstructionStore.getInitialState(), true);
    useTransformStore.setState(useTransformStore.getInitialState(), true);
  });

  it('persists the active transform as a splat model transform when applying to loaded data', () => {
    const splatFile = buildFile('scene.spz', 'splat');
    const point = buildPoint3D({ xyz: [1, 2, 3] });
    const reconstruction = buildReconstruction({ points3D: [point] });

    useReconstructionStore.setState({ reconstruction });
    useReconstructionStore.getState().setLoadedFiles(buildLoadedFiles({ splatFile }));
    useTransformStore.getState().setTransform(activeTransform);

    expect(applyTransformToData()).toBe(true);

    const transformState = useTransformStore.getState();
    expect(transformState.transform).toMatchObject({
      scale: 1,
      translationX: 0,
      translationY: 0,
      translationZ: 0,
    });
    expect(transformState.splatTransform.scale).toBeCloseTo(activeTransform.scale);
    expect(transformState.splatTransform.rotationX).toBeCloseTo(activeTransform.rotationX);
    expect(transformState.splatTransform.rotationY).toBeCloseTo(activeTransform.rotationY);
    expect(transformState.splatTransform.rotationZ).toBeCloseTo(activeTransform.rotationZ);
    expect(transformState.splatTransform.translationX).toBeCloseTo(activeTransform.translationX);
    expect(transformState.splatTransform.translationY).toBeCloseTo(activeTransform.translationY);
    expect(transformState.splatTransform.translationZ).toBeCloseTo(activeTransform.translationZ);
    expect(
      useReconstructionStore.getState().reconstruction?.points3D?.get(point.point3DId)?.xyz
    ).toEqual(transformPoint(createSim3dFromEuler(activeTransform), point.xyz));
  });

  it('composes applied transforms after an existing splat model transform', () => {
    const splatFile = buildFile('scene.spz', 'splat');
    const reconstruction = buildReconstruction();
    const previousSplatTransform = {
      scale: 1,
      rotationX: 0,
      rotationY: 0,
      rotationZ: 0,
      translationX: 0,
      translationY: 2,
      translationZ: 0,
    };

    useReconstructionStore.setState({ reconstruction });
    useReconstructionStore.getState().setLoadedFiles(buildLoadedFiles({ splatFile }));
    useTransformStore.getState().setSplatTransform(previousSplatTransform);
    useTransformStore.getState().setTransform(activeTransform);

    expect(applyTransformToData()).toBe(true);

    expect(
      transformPoint(createSim3dFromEuler(useTransformStore.getState().splatTransform), [0, 0, 0])
    ).toEqual([3, 4, 0]);
  });

  it('applies centerAtOrigin and normalizeScale presets to point-cloud-only reconstructions', () => {
    const reconstruction = buildReconstruction({
      images: [],
      points3D: [
        buildPoint3D({ point3DId: 1n, xyz: [0, 0, 0] }),
        buildPoint3D({ point3DId: 2n, xyz: [10, 0, 0] }),
      ],
    });
    useReconstructionStore.setState({ reconstruction });

    expect(applyTransformPreset('centerAtOrigin')).toBe(true);
    expect(useTransformStore.getState().transform.translationX).toBeCloseTo(-5);

    useTransformStore.getState().resetTransform();
    expect(applyTransformPreset('normalizeScale')).toBe(true);
    expect(useTransformStore.getState().transform.scale).toBeGreaterThan(1);
  });

  it('falls back to wasm boundingBox for point-cloud-only presets without realized points3D', () => {
    const reconstruction = buildReconstruction({ images: [] });
    useReconstructionStore.setState({
      reconstruction,
      wasmReconstruction: {
        getBoundingBox: () => ({ minX: 2, minY: 4, minZ: 6, maxX: 12, maxY: 4, maxZ: 6 }),
      } as never,
    });

    expect(applyTransformPreset('centerAtOrigin')).toBe(true);
    expect(useTransformStore.getState().transform.translationX).toBeCloseTo(-7);
    expect(useTransformStore.getState().transform.translationY).toBeCloseTo(-4);
    expect(useTransformStore.getState().transform.translationZ).toBeCloseTo(-6);

    expect(applyTransformPreset('normalizeScale')).toBe(true);
    expect(useTransformStore.getState().transform.scale).toBeCloseTo(1);
    expect(useTransformStore.getState().transform.translationX).toBeCloseTo(-7);
  });
});
