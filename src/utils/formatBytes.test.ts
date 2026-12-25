import { describe, expect, it } from 'vitest';
import { formatBytes, formatMiB } from './formatBytes';

describe('formatBytes', () => {
  it('formats zero, negative, and non-finite values as 0 B', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
  });

  it('formats compact byte sizes matching progress and WebGPU labels', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(10 * 1024)).toBe('10.0 KB');
    expect(formatBytes(100 * 1024)).toBe('100 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.0 MB');
  });

  it('formats detailed byte sizes matching cache stats formatting', () => {
    expect(formatBytes(0, { precision: 'detailed' })).toBe('0 B');
    expect(formatBytes(80, { precision: 'detailed' })).toBe('80.0 B');
    expect(formatBytes(512, { precision: 'detailed' })).toBe('512 B');
    expect(formatBytes(1024, { precision: 'detailed' })).toBe('1.00 KB');
    expect(formatBytes(10 * 1024, { precision: 'detailed' })).toBe('10.0 KB');
    expect(formatBytes(100 * 1024, { precision: 'detailed' })).toBe('100 KB');
    expect(formatBytes(2 * 1024 * 1024, { precision: 'detailed' })).toBe('2.00 MB');
  });
});

describe('formatMiB', () => {
  it('formats fixed-precision MiB values', () => {
    expect(formatMiB(0)).toBe('0.0 MiB');
    expect(formatMiB(1.5 * 1024 * 1024)).toBe('1.5 MiB');
    expect(formatMiB(64 * 1024 * 1024, 0)).toBe('64 MiB');
    expect(formatMiB(Number.NaN, 1)).toBe('0.0 MiB');
  });
});
