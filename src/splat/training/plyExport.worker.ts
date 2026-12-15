import { createGaussianPlyWriter } from './model';

export interface PlyChunk {
  params: Float32Array<ArrayBuffer>;
  final: boolean;
}

const writer = createGaussianPlyWriter('planar');
self.onmessage = ({ data: { params, final } }: MessageEvent<PlyChunk>) => {
  if (final) {
    self.postMessage(writer.finish(params));
  } else {
    writer.append(params);
    self.postMessage(params.buffer, { transfer: [params.buffer] });
  }
};
self.onmessageerror = () => { throw new Error('Could not receive Gaussian parameters.'); };
