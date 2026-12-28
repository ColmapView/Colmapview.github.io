import type { Camera, Image } from '../../types/colmap';

export type TrainingView = { width: number; height: number; camera: Float32Array; rgba: Uint8Array };

export type TrainingData = {
  seeds: Float32Array;
  stereoRadii?: Float32Array;
  shellCount?: number;
  extent: number;
  views: TrainingView[];
};

export type TrainingProgress = {
  stage: string;
  completed: number;
  total: number;
  loss?: number;
  splats?: number;
};

export interface PhotoRequest extends Pick<Image, 'qvec' | 'tvec'> {
  mode?: undefined;
  file: File;
  camera: Camera;
  maxPixels: number;
  maxImageSize: number;
}

export interface PrewarmPhotoRequest {
  mode: 'prewarm';
  file: File;
  maxPixels: number;
  maxImageSize: number;
}

export interface RectifyPhotoRequest extends Pick<Image, 'qvec' | 'tvec'> {
  mode: 'rectify';
  camera: Camera;
  sourceWidth: number;
  sourceHeight: number;
  maxPixels: number;
  maxImageSize: number;
  rgba: Uint8Array<ArrayBuffer>;
}

export type WorkerPhotoRequest = PhotoRequest | PrewarmPhotoRequest | RectifyPhotoRequest;

export interface PrewarmPhotoResponse {
  mode: 'prewarm';
  width: number;
  height: number;
  sourceWidth: number;
  sourceHeight: number;
  rgba: Uint8Array;
}

export type PhotoResponse = TrainingView | { error: string; fallbackMainThread?: boolean };
export type WorkerPhotoResponse = PhotoResponse | PrewarmPhotoResponse;
