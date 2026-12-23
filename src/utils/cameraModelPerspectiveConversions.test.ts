import { describe, expect, it } from 'vitest';
import { CameraModelId } from '../types/colmap';
import { DEFAULT_CONVERSION_THRESHOLD } from './cameraModelConversionTypes';
import { convertPerspectiveCameraModel } from './cameraModelPerspectiveConversions';

describe('convertPerspectiveCameraModel', () => {
  it('expands SIMPLE_PINHOLE to OPENCV exactly', () => {
    expect(convertPerspectiveCameraModel(
      CameraModelId.SIMPLE_PINHOLE,
      CameraModelId.OPENCV,
      [500, 320, 240],
      DEFAULT_CONVERSION_THRESHOLD
    )).toEqual({
      type: 'exact',
      params: [500, 500, 320, 240, 0, 0, 0, 0],
    });
  });

  it('uses mean focal length when reducing non-square PINHOLE intrinsics', () => {
    const result = convertPerspectiveCameraModel(
      CameraModelId.PINHOLE,
      CameraModelId.SIMPLE_PINHOLE,
      [500, 550, 320, 240],
      DEFAULT_CONVERSION_THRESHOLD
    );

    expect(result).toMatchObject({
      type: 'approximate',
      params: [525, 320, 240],
    });
    expect(result?.type === 'approximate' ? result.warning : '').toContain('Using mean f=525.00');
  });

  it('rejects SIMPLE_RADIAL to FOV when distortion is not negative barrel', () => {
    expect(convertPerspectiveCameraModel(
      CameraModelId.SIMPLE_RADIAL,
      CameraModelId.FOV,
      [500, 320, 240, 0.1],
      DEFAULT_CONVERSION_THRESHOLD
    )).toEqual({
      type: 'incompatible',
      reason: 'FOV model requires negative barrel distortion (k1 < 0)',
    });
    expect(convertPerspectiveCameraModel(
      CameraModelId.SIMPLE_RADIAL,
      CameraModelId.FOV,
      [500, 320, 240, 0],
      DEFAULT_CONVERSION_THRESHOLD
    )).toEqual({
      type: 'incompatible',
      reason: 'FOV model requires negative barrel distortion (k1 < 0)',
    });
  });

  it('round-trips FOV <-> SIMPLE_RADIAL with exact Taylor coefficients', () => {
    const omega = 0.8;
    const a = 2 * Math.tan(omega / 2);
    const toRadial = convertPerspectiveCameraModel(
      CameraModelId.FOV,
      CameraModelId.RADIAL,
      [1000, 1000, 320, 240, omega],
      DEFAULT_CONVERSION_THRESHOLD
    );
    expect(toRadial?.type).toBe('approximate');
    if (toRadial?.type === 'approximate') {
      expect(toRadial.params[0]).toBeCloseTo(1000 * (a / omega), 10);
      expect(toRadial.params[3]).toBeCloseTo(-(a * a) / 3, 10);
      expect(toRadial.params[4]).toBeCloseTo((a * a * a * a) / 5, 10);
    }

    const toSimple = convertPerspectiveCameraModel(
      CameraModelId.FOV,
      CameraModelId.SIMPLE_RADIAL,
      [1000, 1000, 320, 240, omega],
      DEFAULT_CONVERSION_THRESHOLD
    );
    expect(toSimple?.type).toBe('approximate');
    if (toSimple?.type === 'approximate') {
      const back = convertPerspectiveCameraModel(
        CameraModelId.SIMPLE_RADIAL,
        CameraModelId.FOV,
        toSimple.params,
        DEFAULT_CONVERSION_THRESHOLD
      );
      expect(back?.type).toBe('approximate');
      if (back?.type === 'approximate') {
        expect(back.params[0]).toBeCloseTo(1000, 10);
        expect(back.params[1]).toBeCloseTo(1000, 10);
        expect(back.params[4]).toBeCloseTo(omega, 10);
      }
    }
  });

  it('rejects zero or sign-mismatched focal lengths in single-focal conversions', () => {
    expect(convertPerspectiveCameraModel(
      CameraModelId.PINHOLE,
      CameraModelId.SIMPLE_PINHOLE,
      [0, 500, 320, 240],
      DEFAULT_CONVERSION_THRESHOLD
    )?.type).toBe('incompatible');
    expect(convertPerspectiveCameraModel(
      CameraModelId.PINHOLE,
      CameraModelId.SIMPLE_PINHOLE,
      [-500, 500, 320, 240],
      DEFAULT_CONVERSION_THRESHOLD
    )?.type).toBe('incompatible');
  });

  it('drops negligible RADIAL k2 exactly and non-negligible k2 approximately', () => {
    expect(convertPerspectiveCameraModel(
      CameraModelId.RADIAL,
      CameraModelId.SIMPLE_RADIAL,
      [500, 320, 240, 0.1, 1e-8],
      DEFAULT_CONVERSION_THRESHOLD
    )).toEqual({
      type: 'exact',
      params: [500, 320, 240, 0.1],
    });

    expect(convertPerspectiveCameraModel(
      CameraModelId.RADIAL,
      CameraModelId.SIMPLE_RADIAL,
      [500, 320, 240, 0.1, 0.05],
      DEFAULT_CONVERSION_THRESHOLD
    )).toMatchObject({
      type: 'approximate',
      params: [500, 320, 240, 0.1],
      maxError: 0.05,
    });
  });

  it('preserves OPENCV radial terms while reporting dropped tangential distortion', () => {
    const result = convertPerspectiveCameraModel(
      CameraModelId.OPENCV,
      CameraModelId.RADIAL,
      [500, 500, 320, 240, 0.1, 0.05, 0.01, 0.02],
      DEFAULT_CONVERSION_THRESHOLD
    );

    expect(result).toMatchObject({
      type: 'approximate',
      params: [500, 320, 240, 0.1, 0.05],
    });
    expect(result?.type === 'approximate' ? result.warning : '').toContain('Dropping tangential');
  });

  it('returns null for non-perspective source models', () => {
    expect(convertPerspectiveCameraModel(
      CameraModelId.OPENCV_FISHEYE,
      CameraModelId.RADIAL,
      [500, 500, 320, 240, 0.1, 0, 0, 0],
      DEFAULT_CONVERSION_THRESHOLD
    )).toBeNull();
  });
});
