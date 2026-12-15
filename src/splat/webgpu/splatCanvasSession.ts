import type { GpuGaussianSceneRef } from './gaussianSceneResourceManager';
import {
  createSplatRenderSession,
  type SplatCameraFrame,
  type SplatRenderSession,
  type SplatRenderSessionOptions,
  type SplatRenderToTextureOptions,
} from './gaussianRenderer';
import type { WebGpuSplatCanvasHandle } from './webGpuSplatDevice';

type CanvasSessionOptions = Pick<SplatRenderSessionOptions, 'backgroundColor' | 'sortAlgorithm' | 'outputAlgorithm'> & {
  createRenderSession?: typeof createSplatRenderSession;
  onFirstFrame?: () => void;
};

interface BoundCanvasScene {
  readonly scene: GpuGaussianSceneRef;
  readonly count: number;
  draw(frame: SplatCameraFrame, options: SplatRenderToTextureOptions): Promise<void>;
  dispose(): void;
}

export interface SplatCanvasSession {
  readonly current: BoundCanvasScene | null | undefined;
  setScene(scene: GpuGaussianSceneRef, view?: SplatCameraFrame | null): BoundCanvasScene;
  setEmpty(): void;
  dispose(): void;
}

/** Own the canvas attachment and one count-sized pipeline. Callers schedule their own draws. */
export function createSplatCanvasSession(
  canvas: HTMLCanvasElement,
  target: WebGpuSplatCanvasHandle,
  { createRenderSession = createSplatRenderSession, onFirstFrame, ...pipeline }: CanvasSessionOptions = {},
): SplatCanvasSession {
  // An empty view is renderable, unlike a canvas still waiting for a scene.
  let current: BoundCanvasScene | null | undefined;

  function bind(scene: GpuGaussianSceneRef, view?: SplatCameraFrame | null): BoundCanvasScene {
    let renderer: SplatRenderSession;
    try {
      renderer = createRenderSession({
        device: target.device, scene, format: target.format, canvasContext: target.context,
        width: view?.viewport.pixelWidth ?? Math.max(1, Math.trunc(canvas.width || canvas.clientWidth || 1)),
        height: view?.viewport.pixelHeight ?? Math.max(1, Math.trunc(canvas.height || canvas.clientHeight || 1)),
        ...pipeline,
      });
    } catch (error) {
      // A successfully created renderer takes over this reference on disposal.
      scene.release();
      throw error;
    }
    const unsubscribe = onFirstFrame && renderer.onFirstFrame(onFirstFrame);
    return {
      scene,
      count: scene.count,
      draw(frame: SplatCameraFrame, options: SplatRenderToTextureOptions) {
        renderer.setCamera(frame);
        return renderer.renderToCanvas(options);
      },
      dispose() {
        unsubscribe?.();
        renderer.dispose();
      },
    };
  }

  function detach() {
    current?.dispose();
    current = undefined;
  }

  return {
    get current() { return current; },
    setScene(scene: GpuGaussianSceneRef, view?: SplatCameraFrame | null) {
      if (current?.scene === scene && current.count === scene.count) return current;
      // Release the old sort buffers before allocating for a growing population.
      detach();
      current = bind(scene, view);
      return current;
    },
    setEmpty() {
      detach();
      current = null;
    },
    dispose() {
      detach();
      target.dispose();
    },
  };
}

export function sameSplatCameraFrame(a: SplatCameraFrame, b: SplatCameraFrame): boolean {
  return a.viewport.cssWidth === b.viewport.cssWidth
    && a.viewport.cssHeight === b.viewport.cssHeight
    && a.viewport.pixelWidth === b.viewport.pixelWidth
    && a.viewport.pixelHeight === b.viewport.pixelHeight
    && a.viewport.dpr === b.viewport.dpr
    && a.camera.kind === b.camera.kind
    && a.camera.near === b.camera.near
    && a.camera.far === b.camera.far
    && sameNumberArray(a.camera.position, b.camera.position)
    && sameNumberArray(a.camera.viewMatrix, b.camera.viewMatrix)
    && sameNumberArray(a.camera.projectionMatrix, b.camera.projectionMatrix)
    && sameNumberArray(a.camera.worldMatrix, b.camera.worldMatrix);
}

function sameNumberArray(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}
