import { mortonReorderSeeds, seedGaussians, type SeedRequest } from './seed';

self.onmessage = ({ data }: MessageEvent<SeedRequest>) => {
  const ordered = data.mortonReorder === false
    ? { seeds: data.seeds, stereoRadii: data.stereoRadii }
    : mortonReorderSeeds(data.seeds, data.stereoRadii, data.shellCount);
  const params = seedGaussians(ordered.seeds, data.extent, ordered.stereoRadii, data.sceneCenter, data.shellCount);
  self.postMessage(params, { transfer: [params.buffer] });
};
