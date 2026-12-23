import { createGaussianPlyWriter, type GaussianChunkBounds } from './model';

export interface PlyChunkRequest {
  index: number;
  params: Float32Array<ArrayBuffer>;
  computeBounds?: boolean;
}

export interface PlyChunkReply {
  index: number;
  blob: Blob;
  buffer: ArrayBuffer;
  bounds?: GaussianChunkBounds;
}

const writer = createGaussianPlyWriter('planar');

self.onmessage = ({ data: { index, params, computeBounds } }: MessageEvent<PlyChunkRequest>) => {
  const { blob, bounds } = writer.encodeChunk(params, computeBounds);
  self.postMessage(
    { index, blob, buffer: params.buffer, bounds } satisfies PlyChunkReply,
    { transfer: [params.buffer] },
  );
};
self.onmessageerror = () => { throw new Error('Could not receive Gaussian parameters.'); };
