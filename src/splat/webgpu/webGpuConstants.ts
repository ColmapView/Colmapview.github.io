/**
 * WebGPU numeric usage bitmasks matching the W3C WebGPU specification.
 *
 * Defined as plain constants rather than reading global `GPUBufferUsage`,
 * `GPUTextureUsage`, or `GPUMapMode` so WebGPU modules stay importable and
 * unit-testable in Node/Vitest environments where browser WebGPU globals are absent.
 */

export const GPU_BUFFER_USAGE_MAP_READ = 0x0001;
export const GPU_BUFFER_USAGE_COPY_SRC = 0x0004;
export const GPU_BUFFER_USAGE_COPY_DST = 0x0008;
export const GPU_BUFFER_USAGE_UNIFORM = 0x0040;
export const GPU_BUFFER_USAGE_STORAGE = 0x0080;

export const GPU_TEXTURE_USAGE_COPY_SRC = 0x01;
export const GPU_TEXTURE_USAGE_COPY_DST = 0x02;
export const GPU_TEXTURE_USAGE_TEXTURE_BINDING = 0x04;
export const GPU_TEXTURE_USAGE_RENDER_ATTACHMENT = 0x10;

export const GPU_MAP_MODE_READ = 0x0001;

export function requirePositiveInteger(value: number, name: string, scope = 'WebGPU'): number {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`Invalid ${scope} ${name}: expected a positive integer`);
  }
  return value;
}

export function requireNonNegativeInteger(value: number, name: string, scope = 'WebGPU'): number {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Invalid ${scope} ${name}: expected a non-negative integer`);
  }
  return value;
}
