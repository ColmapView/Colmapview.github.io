import type { GpuGaussianSceneRef } from '../webgpu/gaussianSceneResourceManager';
import { getWebGpuSplatBufferRequirementsForCloudShape } from '../webgpu/webGpuSplatLimits';
import { setTrainingPreview } from './previewChannel';

type PackedBuffers = Pick<GpuGaussianSceneRef,
  'sceneId' | 'device' | 'bounds' | 'shDegree' | 'gaussianBuffer' | 'shBuffer'>;

const residents = new WeakMap<File, GaussianSceneHandle>();

/** Only the packed buffers survive training. Render and metric sessions borrow the same view. */
export class GaussianSceneHandle {
  private readonly preview = new AbortController();
  private packed?: PackedBuffers | GpuGaussianSceneRef;
  // The trainer owns the device until a real export takes over. Never pin the file via device.lost.
  private owner?: AbortSignal | WeakRef<File>;
  private borrowerCount = 0;
  private pendingDispose = false;
  private pendingDestroyDevice = false;

  constructor(buffers: PackedBuffers, signal: AbortSignal);
  constructor(scene: GpuGaussianSceneRef);
  constructor(buffers: PackedBuffers | GpuGaussianSceneRef, signal?: AbortSignal) {
    this.packed = buffers;
    this.owner = signal;
    signal?.addEventListener('abort', this.dispose, { once: true });
  }

  get scene(): GpuGaussianSceneRef | undefined {
    return this.packed && 'count' in this.packed && !this.pendingDispose ? this.packed : undefined;
  }

  /**
   * Acquire a refcounted borrow of the resident scene. Disposal defers buffer and
   * device destruction until all active borrowers call `release()`.
   */
  acquireBorrowed(): GpuGaussianSceneRef | undefined {
    const scene = this.scene;
    if (!scene) return undefined;
    this.borrowerCount += 1;
    let released = false;
    return {
      ...scene,
      release: () => {
        if (released) return;
        released = true;
        this.releaseBorrower();
      },
    };
  }

  publish(count: number, step: number): void {
    this.preview.signal.throwIfAborted();
    const buffers = this.packed;
    if (!buffers || this.owner instanceof WeakRef) throw new Error('Cannot update a retired training scene.');
    // Keep the view stable between population changes, including the final handoff.
    let scene = this.packed && 'count' in this.packed ? this.packed : undefined;
    if (scene?.count !== count) {
      const live = getWebGpuSplatBufferRequirementsForCloudShape({ count, shDegree: buffers.shDegree });
      scene = {
        ...buffers, count, gaussianByteLength: live.gaussianBufferBytes,
        shByteLength: live.shBufferBytes, release: this.release,
      };
      this.packed = scene;
    }
    setTrainingPreview({ scene, step, signal: this.preview.signal });
  }

  readonly retain = (file: File, finishPreview?: () => void, bounds?: GpuGaussianSceneRef['bounds']) => {
    this.preview.signal.throwIfAborted();
    const scene = this.scene;
    const trainer = this.owner;
    if (!scene || trainer instanceof WeakRef) throw new Error('Expected a newly packed training scene.');
    if (bounds) {
      scene.bounds = bounds;
    }
    releaseTrainedScene(file);
    // Replacing the previous preview can synchronously cancel this training session.
    trainer?.throwIfAborted();
    trainer?.removeEventListener('abort', this.dispose);
    this.owner = new WeakRef(file);
    residents.set(file, this);
    if (finishPreview) this.preview.signal.addEventListener('abort', finishPreview, { once: true });
    void scene.device.lost.then(this.dispose);
  };

  finishPreview(): void {
    this.preview.abort();
  }

  readonly dispose = () => {
    const owner = this.owner;
    const packed = this.packed;
    if (!owner || !packed) return;
    this.owner = undefined;
    this.pendingDispose = true;
    this.pendingDestroyDevice = owner instanceof WeakRef;
    if (owner instanceof WeakRef) {
      const file = owner.deref();
      if (file && residents.get(file) === this) residents.delete(file);
    } else {
      owner.removeEventListener('abort', this.dispose);
    }
    // Aborting the preview can synchronously release a renderer borrowing these buffers.
    this.finishPreview();
    if (this.borrowerCount === 0) {
      this.finalizeDispose();
    }
  };

  private releaseBorrower(): void {
    this.borrowerCount = Math.max(0, this.borrowerCount - 1);
    if (this.borrowerCount === 0 && this.pendingDispose) {
      this.finalizeDispose();
    }
  }

  private finalizeDispose(): void {
    const packed = this.packed;
    if (!packed) return;
    const shouldDestroyDevice = this.pendingDestroyDevice;
    this.pendingDestroyDevice = false;
    this.release();
    if (shouldDestroyDevice) packed.device.destroy();
  }

  private readonly release = () => {
    if (this.owner || !this.packed || this.borrowerCount > 0) return;
    const { gaussianBuffer, shBuffer } = this.packed;
    this.packed = undefined;
    gaussianBuffer.destroy();
    shBuffer.destroy();
  };
}

/** Register an already packed scene, transferring its device and buffers to the file. */
export function retainTrainedScene(file: File, scene: GpuGaussianSceneRef, finishPreview?: () => void): void {
  new GaussianSceneHandle(scene).retain(file, finishPreview);
}

export function getTrainedScene(file: File | undefined): GpuGaussianSceneRef | undefined {
  return file && residents.get(file)?.scene;
}

export function acquireTrainedScene(file: File | undefined): GpuGaussianSceneRef | undefined {
  return file ? residents.get(file)?.acquireBorrowed() : undefined;
}

export function finishTrainingPreview(file: File): void {
  residents.get(file)?.finishPreview();
}

export function releaseTrainedScene(file: File | undefined): void {
  if (file) residents.get(file)?.dispose();
}
