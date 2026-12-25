import { createGaussianPlyWriter, type GaussianChunkBounds } from './model';
import { SH_DEGREE } from './seed';

export interface PlyChunkRequest {
  index: number;
  params: Float32Array<ArrayBuffer>;
  computeBounds?: boolean;
  shDegree?: 0 | 1 | 2;
}

export interface PlyChunkReply {
  index: number;
  blob: Blob;
  buffer: ArrayBuffer;
  bounds?: GaussianChunkBounds;
}

const writers = new Map<0 | 1 | 2, ReturnType<typeof createGaussianPlyWriter>>();

function getWriter(shDegree: 0 | 1 | 2) {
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
