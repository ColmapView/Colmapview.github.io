import type { WebGpuPsnrGroundTruthTexture } from './psnrGroundTruthTexture';
import {
  createPsnrComputeResources,
  type WebGpuPsnrComputeResources,
} from './psnrTextureCompute';
import { trackWebGpuSplatDebugCounter } from '../core/webGpuSplatDebugCounters';
import {
  GPU_TEXTURE_USAGE_COPY_DST,
  GPU_TEXTURE_USAGE_COPY_SRC,
  GPU_TEXTURE_USAGE_RENDER_ATTACHMENT,
  GPU_TEXTURE_USAGE_TEXTURE_BINDING,
} from '../core/webGpuConstants';

export const WEBGPU_PSNR_FORMAT: GPUTextureFormat = 'rgba16float';
export const WEBGPU_PSNR_GROUND_TRUTH_FORMAT: GPUTextureFormat = 'rgba8unorm';
export const WEBGPU_PSNR_RENDER_TARGET_USAGE = GPU_TEXTURE_USAGE_COPY_SRC
  | GPU_TEXTURE_USAGE_TEXTURE_BINDING
  | GPU_TEXTURE_USAGE_RENDER_ATTACHMENT;
export const WEBGPU_PSNR_GROUND_TRUTH_USAGE = GPU_TEXTURE_USAGE_COPY_DST
  | GPU_TEXTURE_USAGE_TEXTURE_BINDING
  | GPU_TEXTURE_USAGE_RENDER_ATTACHMENT;
export const MAX_POOLED_SLOTS_PER_SIZE = 2;
export const MAX_POOL_TOTAL_BYTES = 256 * 1024 * 1024;
export const WEBGPU_PSNR_BITMAP_OPTIONS: ImageBitmapOptions = {
  colorSpaceConversion: 'none',
  premultiplyAlpha: 'none',
};

export type WebGpuCreateImageBitmap = (
  source: Blob,
  options?: ImageBitmapOptions
) => Promise<ImageBitmap>;

export interface TrackedGpuTexture {
  texture: GPUTexture;
  releaseCounter: () => void;
}

export interface PsnrResourcePoolSlot {
  key: string;
  width: number;
  height: number;
  renderedTexture: TrackedGpuTexture;
  groundTruthTexture: TrackedGpuTexture | null;
  maskTexture: TrackedGpuTexture | null;
  computeResources: WebGpuPsnrComputeResources | null;
  lastUsedAt: number;
  inUse: boolean;
  disposed: boolean;
}

export function estimatePoolSlotBytes(slot: PsnrResourcePoolSlot): number {
  const pixels = slot.width * slot.height;
  let bytes = pixels * 8; // rgba16float rendered texture
  if (slot.groundTruthTexture) bytes += pixels * 4;
  if (slot.maskTexture) bytes += pixels * 4;
  if (slot.computeResources) bytes += Math.ceil(slot.width / 16) * Math.ceil(slot.height / 16) * 32;
  return bytes;
}

export class ActivePsnrImageResources {
  private bitmap: ImageBitmap | null = null;
  private maskBitmap: ImageBitmap | null = null;
  private readonly groundTruthTextures = new Set<WebGpuPsnrGroundTruthTexture>();
  private released = false;

  async decodeBitmap(
    createBitmap: WebGpuCreateImageBitmap,
    file: File,
    role: 'image' | 'mask'
  ): Promise<ImageBitmap> {
    const bitmap = await createBitmap(file, WEBGPU_PSNR_BITMAP_OPTIONS);
    // The session may have been disposed or the other decode may already have failed.
    if (this.released) {
      bitmap.close();
    } else if (role === 'image') {
      this.bitmap = bitmap;
    } else {
      this.maskBitmap = bitmap;
    }
    return bitmap;
  }

  trackGroundTruthTexture(texture: WebGpuPsnrGroundTruthTexture): void {
    if (this.released) {
      texture.dispose();
      return;
    }
    this.groundTruthTextures.add(texture);
  }

  disposeGroundTruthTexture(texture: WebGpuPsnrGroundTruthTexture): void {
    if (this.groundTruthTextures.delete(texture)) {
      texture.dispose();
    }
  }

  releaseAll(): void {
    if (this.released) return;
    this.released = true;
    this.bitmap?.close();
    this.bitmap = null;
    this.maskBitmap?.close();
    this.maskBitmap = null;
    for (const texture of this.groundTruthTextures) {
      texture.dispose();
    }
    this.groundTruthTextures.clear();
  }
}

export class PsnrResourcePool {
  private readonly device: GPUDevice;
  private readonly pools = new Map<string, PsnrResourcePoolSlot[]>();
  private useSeq = 0;
  private disposed = false;

  constructor(device: GPUDevice) {
    this.device = device;
  }

  acquire(
    width: number,
    height: number,
    needsComputeResources: boolean
  ): { slot: PsnrResourcePoolSlot; release: () => void } {
    const key = `${width}x${height}`;
    let slots = this.pools.get(key);
    if (!slots) {
      slots = [];
      this.pools.set(key, slots);
    }
    let slot = slots.find((candidate) => !candidate.inUse);
    let pooled = true;
    if (!slot) {
      slot = {
        key,
        width,
        height,
        renderedTexture: this.createRenderedTexture(width, height),
        groundTruthTexture: null,
        maskTexture: null,
        computeResources: needsComputeResources
          ? createPsnrComputeResources(this.device, width, height)
          : null,
        lastUsedAt: ++this.useSeq,
        inUse: true,
        disposed: false,
      };
      if (slots.length < MAX_POOLED_SLOTS_PER_SIZE) {
        slots.push(slot);
        this.evictIdleSlots(MAX_POOL_TOTAL_BYTES);
      } else {
        pooled = false;
      }
    } else {
      slot.inUse = true;
      slot.lastUsedAt = ++this.useSeq;
      if (needsComputeResources && !slot.computeResources) {
        slot.computeResources = createPsnrComputeResources(this.device, width, height);
        this.evictIdleSlots(MAX_POOL_TOTAL_BYTES);
      }
    }
    let released = false;
    return {
      slot,
      release: () => {
        if (released) return;
        released = true;
        if (!pooled || this.disposed) {
          this.destroySlot(slot);
        } else {
          slot.inUse = false;
          slot.lastUsedAt = ++this.useSeq;
          this.evictIdleSlots(MAX_POOL_TOTAL_BYTES);
        }
      },
    };
  }

  uploadPooledTexture(
    slot: PsnrResourcePoolSlot,
    kind: 'gt' | 'mask',
    source: ImageBitmap,
    origin: { x: number; y: number },
    width: number,
    height: number
  ): GPUTexture {
    const field = kind === 'gt' ? 'groundTruthTexture' : 'maskTexture';
    if (!slot[field]) {
      const texture = this.device.createTexture({
        label: `webgpu splat psnr ${kind} pool ${width}x${height}`,
        size: { width, height },
        format: WEBGPU_PSNR_GROUND_TRUTH_FORMAT,
        usage: WEBGPU_PSNR_GROUND_TRUTH_USAGE,
      });
      slot[field] = {
        texture,
        releaseCounter: trackWebGpuSplatDebugCounter('textures'),
      };
    }
    this.device.queue.copyExternalImageToTexture(
      { source, origin },
      { texture: slot[field]!.texture, colorSpace: 'srgb', premultipliedAlpha: false },
      { width, height }
    );
    return slot[field]!.texture;
  }

  trim(): void {
    for (const [key, slots] of this.pools.entries()) {
      const remaining: PsnrResourcePoolSlot[] = [];
      for (const slot of slots) {
        if (slot.inUse) {
          remaining.push(slot);
        } else {
          this.destroySlot(slot);
        }
      }
      if (remaining.length > 0) {
        this.pools.set(key, remaining);
      } else {
        this.pools.delete(key);
      }
    }
  }

  dispose(): void {
    this.disposed = true;
    for (const slots of this.pools.values()) {
      for (const slot of slots) {
        this.destroySlot(slot);
      }
    }
    this.pools.clear();
  }

  private evictIdleSlots(maxBytes: number): void {
    let totalBytes = 0;
    const idle: PsnrResourcePoolSlot[] = [];
    for (const slots of this.pools.values()) {
      for (const slot of slots) {
        totalBytes += estimatePoolSlotBytes(slot);
        if (!slot.inUse) idle.push(slot);
      }
    }
    if (totalBytes <= maxBytes || idle.length === 0) return;
    idle.sort((a, b) => a.lastUsedAt - b.lastUsedAt);
    for (const slot of idle) {
      if (totalBytes <= maxBytes) break;
      const bytes = estimatePoolSlotBytes(slot);
      const bucket = this.pools.get(slot.key);
      if (bucket) {
        const index = bucket.indexOf(slot);
        if (index !== -1) bucket.splice(index, 1);
        if (bucket.length === 0) this.pools.delete(slot.key);
      }
      this.destroySlot(slot);
      totalBytes -= bytes;
    }
  }

  private destroySlot(slot: PsnrResourcePoolSlot): void {
    if (slot.disposed) return;
    slot.disposed = true;
    slot.renderedTexture.texture.destroy();
    slot.renderedTexture.releaseCounter();
    if (slot.groundTruthTexture) {
      slot.groundTruthTexture.texture.destroy();
      slot.groundTruthTexture.releaseCounter();
      slot.groundTruthTexture = null;
    }
    if (slot.maskTexture) {
      slot.maskTexture.texture.destroy();
      slot.maskTexture.releaseCounter();
      slot.maskTexture = null;
    }
    slot.computeResources?.dispose();
    slot.computeResources = null;
  }

  private createRenderedTexture(width: number, height: number): TrackedGpuTexture {
    const texture = this.device.createTexture({
      label: `webgpu splat psnr rendered pool ${width}x${height}`,
      size: { width, height },
      format: WEBGPU_PSNR_FORMAT,
      usage: WEBGPU_PSNR_RENDER_TARGET_USAGE,
    });
    return {
      texture,
      releaseCounter: trackWebGpuSplatDebugCounter('textures'),
    };
  }
}
