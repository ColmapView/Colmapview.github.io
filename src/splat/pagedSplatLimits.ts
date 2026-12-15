// Conservative defaults before header and adapter checks, and for compressed formats.
export const PAGED_SPLAT_BYTES = 64 * 1024 * 1024;
export const PAGED_COMPRESSED_SPLAT_BYTES = 16 * 1024 * 1024;

// Bound peak host memory even on adapters reporting multi-GiB storage bindings.
export const RESIDENT_PLY_RAM_BYTES = 1024 * 1024 * 1024;
export const RENDERER_PLY_HEADER_BYTES = 8192;
