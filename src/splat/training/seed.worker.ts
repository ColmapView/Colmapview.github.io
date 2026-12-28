import { seedGaussians, type SeedRequest } from './seed';

self.onmessage = ({ data }: MessageEvent<SeedRequest>) => {
  const params = seedGaussians(data.seeds, data.extent, data.stereoRadii, data.sceneCenter, data.shellCount);
  self.postMessage(params, { transfer: [params.buffer] });
};
