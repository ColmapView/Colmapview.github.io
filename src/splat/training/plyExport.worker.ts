import { createGaussianPlyWriter, type GaussianChunkBounds } from './model';
import { SH_DEGREE, type TrainingShDegree } from './seed';

export interface PlyChunkRequest {
  index: number;
  params: Float32Array<ArrayBuffer>;
  computeBounds?: boolean;
  shDegree?: TrainingShDegree;
}

export interface PlyChunkReply {
  index: number;
  blob: Blob;
  buffer: ArrayBuffer;
  bounds?: GaussianChunkBounds;
}

const writers = new Map<TrainingShDegree, ReturnType<typeof createGaussianPlyWriter>>();

function getWriter(shDegree: TrainingShDegree) {
  let writer = writers.get(shDegree);
  if (!writer) {
    writer = createGaussianPlyWriter('planar', shDegree);
    writers.set(shDegree, writer);
  }
  return writer;
}

self.onmessage = ({ data: { index, params, computeBounds, shDegree = SH_DEGREE } }: MessageEvent<PlyChunkRequest>) => {
  const { blob, bounds } = getWriter(shDegree).encodeChunk(params, computeBounds);
  self.postMessage(
    { index, blob, buffer: params.buffer, bounds } satisfies PlyChunkReply,
    { transfer: [params.buffer] },
  );
};
self.onmessageerror = () => { throw new Error('Could not receive Gaussian parameters.'); };
