import type { GaussianCloud, GaussianCloudFormat } from '../core/gaussianCloud';
import type { PackedWebGpuGaussianCloud } from '../core/gaussianCloudPacking';

export interface GaussianCloudWorkerDecodeRequest {
  type: 'decode';
  id: number;
  format: GaussianCloudFormat;
  buffer: ArrayBuffer;
}

export interface GaussianCloudWorkerLoadedResponse {
  type: 'loaded';
  id: number;
  cloud: GaussianCloud;
  packed: PackedWebGpuGaussianCloud;
}

export interface GaussianCloudWorkerProgressResponse {
  type: 'progress';
  id: number;
  phase: 'decoding' | 'packing';
}

export interface GaussianCloudWorkerErrorResponse {
  type: 'error';
  id: number;
  message: string;
  stack?: string;
}

export type GaussianCloudWorkerResponse =
  | GaussianCloudWorkerLoadedResponse
  | GaussianCloudWorkerProgressResponse
  | GaussianCloudWorkerErrorResponse;
