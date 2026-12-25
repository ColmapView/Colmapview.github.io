export interface SpatialView {
  /** Column-major local-to-clip matrix. */
  clip: number[];
  limit: number;
}

export interface SpatialBatch {
  positions: Float32Array;
  records: Uint8Array;
  /** Conservative local-space support radii; provide for all batches or none. */
  radii?: Float32Array;
}

export interface SpatialIndex {
  read(view: SpatialView, accept?: (row: DataView, offset: number) => boolean,
    signal?: AbortSignal): Promise<Uint8Array<ArrayBuffer>>;
  dispose(): Promise<void>;
  /** Resident page payload, excluding node metadata and the caller-owned result. */
  readonly retainedBytes: number;
  /** Only a storage-limited, streaming fallback needs the source after construction. */
  readonly requiresSource: boolean;
}
