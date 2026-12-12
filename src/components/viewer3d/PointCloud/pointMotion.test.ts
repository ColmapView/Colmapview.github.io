import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as touch from '../../../hooks/useIsTouchDevice';
import { createPointMotion } from './pointMotion';

afterEach(() => vi.restoreAllMocks());

describe('point motion draws', () => {
  it('leaves smaller clouds exact and reduces the workload sooner on touch devices', () => {
    const device = vi.spyOn(touch, 'detectTouchDevice').mockReturnValue(false);
    expect(createPointMotion(800_000)).toBeNull();
    device.mockReturnValue(true);
    expect(createPointMotion(400_000)).toBeNull();
    const motion = createPointMotion(800_000)!;
    const camera = new THREE.PerspectiveCamera();
    motion.update(camera, 0);
    camera.position.x = 1;
    motion.update(camera, 16);
    expect(motion.index!.count).toBeLessThanOrEqual(250_000);
  });

  it('keeps all three interleaved surfaces visible when the nominal stride is three', () => {
    vi.spyOn(touch, 'detectTouchDevice').mockReturnValue(false);
    function sample() {
      const motion = createPointMotion(1_499_998)!;
      const camera = new THREE.PerspectiveCamera();
      motion.update(camera, 0);
      camera.position.x = 1;
      motion.update(camera, 16);
      return motion.index!.array;
    }

    const rows = sample();
    expect(rows.every((row, i) => i === 0 || row > rows[i - 1])).toBe(true);
    const surfaces = [0, 0, 0];
    for (const row of rows) surfaces[row % 3]++;
    for (const coverage of surfaces) expect(coverage).toBeGreaterThan(rows.length * 0.3);
    const repeat = sample();
    expect(rows.every((row, i) => row === repeat[i])).toBe(true);
  });

  it('samples the full unsigned range in bounded space and reuses it across zoom and idle', () => {
    vi.spyOn(touch, 'detectTouchDevice').mockReturnValue(false);
    const count = 3_000_000_073;
    const motion = createPointMotion(count)!;
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(0, 0, 5);
    expect(motion.update(camera, 0)).toBe(0);
    expect(motion.update(camera, 10)).toBe(0);
    expect(motion.index).toBeNull();

    camera.rotation.y = 1;
    const delay = motion.update(camera, 20);
    expect(delay).toBeGreaterThan(0);
    const index = motion.index!;
    const rows = index.array;
    expect(rows).toBeInstanceOf(Uint32Array);
    expect(rows.length).toBeLessThanOrEqual(500_000);
    expect(rows[0]).toBe(0);
    expect(rows[rows.length - 1]).toBe(count - 1);
    const step = (count - 1) / (rows.length - 1);
    expect(rows.every((row, i) => i === 0 || row > rows[i - 1])).toBe(true);
    expect(rows.every((row, i) => Math.abs(row - i * step) <= step / 2)).toBe(true);

    camera.zoom = 2;
    camera.updateProjectionMatrix();
    const lastMove = 20 + delay / 2;
    expect(motion.update(camera, lastMove)).toBe(delay);
    expect(motion.update(camera, 20 + delay)).toBeGreaterThan(0);
    expect(motion.update(camera, lastMove + delay)).toBe(0);
    camera.position.z++;
    expect(motion.update(camera, 10_000)).toBeGreaterThan(0);
    expect(motion.index).toBe(index);
  });
});
