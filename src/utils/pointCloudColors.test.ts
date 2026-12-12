import { describe, expect, it } from 'vitest';
import { sRGBToLinear, writeJetColor } from './pointCloudColors';

describe('sRGB conversion', () => {
  it('preserves black and white and does not quantize arbitrary normalized channels', () => {
    expect(sRGBToLinear(0, false)).toBe(0);
    expect(sRGBToLinear(1, false)).toBe(1);
    for (const c of [0.01, 0.04, 0.04045]) expect(sRGBToLinear(c, false)).toBeCloseTo(c / 12.92, 12);
    expect(sRGBToLinear(0.5, false)).toBeCloseTo(Math.pow((0.5 + 0.055) / 1.055, 2.4), 12);
    let previous = 0;
    for (let i = 1; i < 10; i++) {
      const c = i / 10;
      const value = sRGBToLinear(c, false);
      expect(value).toBeGreaterThan(previous);
      expect(value).toBeLessThan(c);
      previous = value;
    }
  });

  it.each([false, true])('matches the original channel precision across the byte grid (Map=%s)', fromMap => {
    for (let byte = 0; byte < 256; byte++) {
      const channel = Math.fround(byte / 255);
      const c = fromMap ? byte / 255 : channel;
      const linear = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
      expect(sRGBToLinear(channel, fromMap)).toBe(Math.fround(linear));
    }
  });
});

describe('jet colors', () => {
  it.each([
    [-1, 0, 0, 1], [0, 0, 0, 1], [0.125, 0, 0.5, 1], [0.25, 0, 1, 1],
    [0.375, 0, 1, 0.5], [0.5, 0, 1, 0], [0.625, 0.5, 1, 0], [0.75, 1, 1, 0],
    [0.875, 1, 0.5, 0], [1, 1, 0, 0], [1.5, 1, 0, 0],
  ])('writes a clamped color at the requested offset for t=%s', (t, r, g, b) => {
    const colors = new Float32Array(5).fill(7);
    writeJetColor(colors, 1, t);
    expect(Array.from(colors)).toEqual([7, r, g, b, 7]);
  });
});
