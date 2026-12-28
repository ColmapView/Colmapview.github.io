/**
 * Typed request/response protocol for `src/sfm/matchVerify.worker.ts`.
 */

export type RetrievalTaskRequest =
  | {
      readonly op: 'trainCodebook';
      readonly samples: Float32Array | Uint8Array;
      readonly dim: number;
      readonly words?: number;
      readonly iterations?: number;
      readonly seed?: number;
    }
  | {
      readonly op: 'vladEncode';
      readonly desc: Float32Array | Uint8Array;
      readonly dim: number;
      readonly codebook?: Float32Array;
      readonly codebookId?: number;
      readonly words: number;
    }
  | {
      readonly op: 'topKSimilar';
      readonly vectors: Float32Array;
      readonly len: number;
      readonly k: number;
      readonly from?: number;
      readonly to?: number;
      readonly transferVectors?: boolean;
    }
  | {
      readonly op: 'kmeansLoadSlice';
      readonly sliceId: number;
      readonly samples: Float32Array | Uint8Array;
      readonly dim: number;
    }
  | {
      readonly op: 'kmeansLloydStep';
      readonly sliceId: number;
      readonly codebook: Float32Array;
      readonly words: number;
    }
  | {
      readonly op: 'kmeansFarthest';
      readonly sliceId: number;
      readonly codebook: Float32Array;
    }
  | {
      readonly op: 'kmeansFreeSlice';
      readonly sliceId: number;
    };

export type MatchVerifyWorkerRequest =
  | {
      readonly id: number;
      readonly type: 'matchWasm';
      readonly descA: Float32Array | Uint8Array;
      readonly descB: Float32Array | Uint8Array;
      readonly dim: number;
      readonly ratioThreshold: number;
      readonly crossCheck: boolean;
    }
  | {
      readonly id: number;
      readonly type: 'verify';
      readonly ptsA: Float32Array;
      readonly ptsB: Float32Array;
      readonly ransacThreshPx?: number;
      readonly maxIters?: number;
      readonly hSkipBelow?: number;
      readonly verifier?: 'ransac' | 'magsac';
      readonly order?: Uint32Array | null;
      readonly distances?: Float32Array | null;
    }
  | {
      readonly id: number;
      readonly type: 'retrieval';
      readonly task: RetrievalTaskRequest;
    };

export interface VerifiedPairResultPayload {
  readonly F: readonly (readonly number[])[];
  readonly inlierMask: Float32Array;
  readonly inlierCount: number;
  readonly hInlierCount: number | null;
  readonly spread?: {
    readonly count: number;
    readonly uniqueA: number;
    readonly uniqueB: number;
    readonly extentA: number;
    readonly extentB: number;
  };
}

export type MatchVerifyWorkerResponse =
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'matchWasm';
      readonly pairs: Uint32Array;
      readonly distances: Float32Array;
      readonly count: number;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'verify';
      readonly result: VerifiedPairResultPayload | null;
    }
  | {
      readonly id: number;
      readonly ok: true;
      readonly type: 'retrieval';
      readonly result: Record<string, unknown>;
    }
  | {
      readonly id: number;
      readonly ok: false;
      readonly error: string;
    };
