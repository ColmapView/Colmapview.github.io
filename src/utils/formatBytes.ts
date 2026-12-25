const BYTE_UNITS = ['B', 'KB', 'MB', 'GB'] as const;

export interface FormatBytesOptions {
  /** Use 2 decimals below 10, 1 below 100, and 0 at/above 100 (cache stats style). */
  readonly precision?: 'compact' | 'detailed';
}

/**
 * Format a byte count using base-1024 units (`B`, `KB`, `MB`, `GB`).
 * Non-finite or non-positive values format as `'0 B'`.
 */
export function formatBytes(bytes: number, options?: FormatBytesOptions): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  if (options?.precision === 'detailed') {
    const decimals = value < 10 ? 2 : value < 100 ? 1 : 0;
    return `${value.toFixed(decimals)} ${BYTE_UNITS[unitIndex]}`;
  }

  const decimals = value >= 100 || unitIndex === 0 ? 0 : 1;
  return `${value.toFixed(decimals)} ${BYTE_UNITS[unitIndex]}`;
}

/** Format a byte count in mebibytes (`MiB`) with a fixed number of decimal places. */
export function formatMiB(bytes: number, decimals = 1): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return `${(0).toFixed(decimals)} MiB`;
  return `${(bytes / (1024 * 1024)).toFixed(decimals)} MiB`;
}
