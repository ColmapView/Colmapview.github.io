export interface MatchPairDescriptor {
  readonly idA: string;
  readonly idB: string;
}

export interface RawPairMatchResult {
  readonly idA: string;
  readonly idB: string;
  readonly pairs: Uint32Array;
  readonly distances: Float32Array;
  readonly count: number;
}

export interface LoadedDescriptors {
  readonly desc: Uint8Array | Float32Array;
  readonly owned: boolean;
}

export type LoadDescriptorsFn = (
  uuid: string,
) => Promise<Uint8Array | Float32Array | LoadedDescriptors | null>;

export interface MatchPairsOptions {
  readonly dim?: number;
  readonly ratioThreshold?: number;
  readonly crossCheck?: boolean;
  readonly cacheBudgetBytes?: number;
  /** Optional backpressure hook invoked before dispatching each pair (including GPU cache hits). */
  readonly beforeDispatch?: () => Promise<void> | void;
  readonly onPairDone?: (result: RawPairMatchResult, completed: number, total: number) => void;
}

export interface MatchPairsSummary {
  readonly results: RawPairMatchResult[];
  readonly backend: 'webgpu' | 'wasm' | 'mixed';
  readonly fallbackReason?: string;
}
