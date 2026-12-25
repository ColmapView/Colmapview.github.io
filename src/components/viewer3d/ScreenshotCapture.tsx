import { useRef, useEffect, useCallback, useMemo, type RefObject } from 'react';
import { useThree } from '@react-three/fiber';
import type GifEncoder from 'gif.js';
import { appLogger } from '../../utils/logger';
import { publicAsset } from '../../utils/paths';
import {
  getRecordingBackend,
  getRecordingProgressMessage,
  getVideoTrackOptions,
  isWebCodecsRuntimeSupported,
} from './screenshotRecordingPolicy';
import { useScreenshotBlobCapture } from './useScreenshotBlobCapture';
import { useScreenshotDownloadTrigger } from './useScreenshotDownloadTrigger';
import { useScreenshotLogo } from './useScreenshotLogo';
import { useScreenshotRecordingStop } from './useScreenshotRecordingStop';
import { useScreenshotRecordingFrameLoop } from './useScreenshotRecordingFrameLoop';
import { startScreenshotGifRecording } from './screenshotGifRecordingStart';
import { startScreenshotMediaRecorderRecording } from './screenshotMediaRecorderStart';
import {
  startScreenshotWebCodecsRecording,
  type WebCodecsMuxer,
} from './screenshotWebCodecsStart';
import { finishScreenshotWebCodecsRecording } from './screenshotWebCodecsFinish';
import { useScreenshotCaptureStoreFacade } from './useScreenshotCaptureStoreFacade';

interface GifRecordingState {
  encoder: GifEncoder | null;
  startTime: number;
  lastFrameTime: number;
  resolve: ((blob: Blob | null) => void) | null;
  durationMs: number;
  downsampleFactor: number;
  speedFactor: number;
  frameCount: number;
}

interface WebmRecordingState {
  recorder: MediaRecorder | null;
  canvas: HTMLCanvasElement | null;
  startTime: number;
  durationMs: number;
  chunks: Blob[];
  resolve: ((blob: Blob | null) => void) | null;
  active: boolean;
  speedFactor: number;
  frameCounter: number;
  lastFrameTime: number;
}

interface WebCodecsRecordingState {
  encoder: VideoEncoder | null;
  muxer: WebCodecsMuxer | null;
  canvas: HTMLCanvasElement | null;
  startTime: number;
  durationMs: number;
  speedFactor: number;
  frameCount: number;
  lastFrameTime: number;
  active: boolean;
  resolve: ((blob: Blob | null) => void) | null;
}

interface RecordingSession {
  gif: GifRecordingState;
  webm: WebmRecordingState;
  webCodecs: WebCodecsRecordingState;
  lastProgressNotificationTime: number;
}

function createRecordingSession(): RecordingSession {
  return {
    gif: {
      encoder: null,
      startTime: 0,
      lastFrameTime: 0,
      resolve: null,
      durationMs: 2000,
      downsampleFactor: 2,
      speedFactor: 1,
      frameCount: 0,
    },
    webm: {
      recorder: null,
      canvas: null,
      startTime: 0,
      durationMs: 2000,
      chunks: [],
      resolve: null,
      active: false,
      speedFactor: 1,
      frameCounter: 0,
      lastFrameTime: 0,
    },
    webCodecs: {
      encoder: null,
      muxer: null,
      canvas: null,
      startTime: 0,
      durationMs: 2000,
      speedFactor: 1,
      frameCount: 0,
      lastFrameTime: 0,
      active: false,
      resolve: null,
    },
    lastProgressNotificationTime: 0,
  };
}

function fieldRef<T extends object, K extends keyof T>(target: T, key: K): RefObject<T[K]> {
  return {
    get current() {
      return target[key];
    },
    set current(value: T[K]) {
      target[key] = value;
    },
  };
}

function createSessionRefs(session: RecordingSession) {
  return {
    gifRef: fieldRef(session.gif, 'encoder'),
    gifStartTimeRef: fieldRef(session.gif, 'startTime'),
    gifLastFrameTimeRef: fieldRef(session.gif, 'lastFrameTime'),
    gifResolveRef: fieldRef(session.gif, 'resolve'),
    gifDurationMsRef: fieldRef(session.gif, 'durationMs'),
    gifDownsampleFactorRef: fieldRef(session.gif, 'downsampleFactor'),
    gifSpeedFactorRef: fieldRef(session.gif, 'speedFactor'),
    gifFrameCountRef: fieldRef(session.gif, 'frameCount'),
    webmRecorderRef: fieldRef(session.webm, 'recorder'),
    webmCanvasRef: fieldRef(session.webm, 'canvas'),
    webmStartTimeRef: fieldRef(session.webm, 'startTime'),
    webmDurationMsRef: fieldRef(session.webm, 'durationMs'),
    webmChunksRef: fieldRef(session.webm, 'chunks'),
    webmResolveRef: fieldRef(session.webm, 'resolve'),
    isRecordingWebmRef: fieldRef(session.webm, 'active'),
    webmSpeedFactorRef: fieldRef(session.webm, 'speedFactor'),
    webmFrameCounterRef: fieldRef(session.webm, 'frameCounter'),
    webmLastFrameTimeRef: fieldRef(session.webm, 'lastFrameTime'),
    videoEncoderRef: fieldRef(session.webCodecs, 'encoder'),
    muxerRef: fieldRef(session.webCodecs, 'muxer'),
    webCodecsCanvasRef: fieldRef(session.webCodecs, 'canvas'),
    webCodecsStartTimeRef: fieldRef(session.webCodecs, 'startTime'),
    webCodecsDurationMsRef: fieldRef(session.webCodecs, 'durationMs'),
    webCodecsSpeedFactorRef: fieldRef(session.webCodecs, 'speedFactor'),
    webCodecsFrameCountRef: fieldRef(session.webCodecs, 'frameCount'),
    webCodecsLastFrameTimeRef: fieldRef(session.webCodecs, 'lastFrameTime'),
    isRecordingWebCodecsRef: fieldRef(session.webCodecs, 'active'),
    webCodecsResolveRef: fieldRef(session.webCodecs, 'resolve'),
    lastProgressNotificationTimeRef: fieldRef(session, 'lastProgressNotificationTime'),
  };
}

function abortRecordingSession(session: RecordingSession): boolean {
  let stoppedAny = false;

  const gif = session.gif.encoder;
  if (gif) {
    session.gif.encoder = null;
    stoppedAny = true;
    try {
      gif.abort();
    } catch {
      // Ignore teardown errors during unmount.
    }
    session.gif.resolve?.(null);
    session.gif.resolve = null;
  }

  const webmRecorder = session.webm.recorder;
  if (webmRecorder) {
    session.webm.recorder = null;
    session.webm.active = false;
    session.webm.canvas = null;
    stoppedAny = true;
    if (webmRecorder.state !== 'inactive') {
      try {
        webmRecorder.stop();
      } catch {
        // Ignore teardown errors during unmount.
      }
    }
    webmRecorder.stream?.getTracks().forEach((track) => track.stop());
    session.webm.resolve?.(null);
    session.webm.resolve = null;
  }

  const encoder = session.webCodecs.encoder;
  if (encoder) {
    session.webCodecs.encoder = null;
    session.webCodecs.muxer = null;
    session.webCodecs.canvas = null;
    session.webCodecs.active = false;
    stoppedAny = true;
    if (encoder.state !== 'closed') {
      try {
        encoder.close();
      } catch {
        // Ignore teardown errors during unmount.
      }
    }
    session.webCodecs.resolve?.(null);
    session.webCodecs.resolve = null;
  }

  return stoppedAny;
}

export function ScreenshotCapture() {
  const { gl, scene, camera, size } = useThree();
  const {
    data: {
      screenshotTrigger,
      screenshotSize,
      screenshotFormat,
      screenshotHideLogo,
      gifDuration,
      gifDownsample,
      gifSpeed,
      recordingQuality,
      recordingFormat,
    },
    actions: {
      setGetScreenshotBlob,
      setRecordGif,
      setStopRecording,
      setIsRecordingGif,
      setGifRenderProgress,
      setGifBlobUrl,
      addNotification,
    },
  } = useScreenshotCaptureStoreFacade();
  const addLogoToCanvas = useScreenshotLogo();

  useScreenshotBlobCapture({
    gl,
    scene,
    camera,
    screenshotHideLogo,
    setGetScreenshotBlob,
    addLogoToCanvas,
  });

  useScreenshotDownloadTrigger({
    gl,
    scene,
    camera,
    size,
    screenshotTrigger,
    screenshotSize,
    screenshotFormat,
    screenshotHideLogo,
    addLogoToCanvas,
  });

  // Single mutable session holding GIF, WebM, WebCodecs, and notification state.
  const sessionRef = useRef<RecordingSession | null>(null);
  if (!sessionRef.current) {
    sessionRef.current = createRecordingSession();
  }
  const refs = useMemo(() => createSessionRefs(sessionRef.current!), []);

  const startGifRecording = useCallback(async (): Promise<Blob | null> => {
    const { default: GIF } = await import('gif.js');

    return startScreenshotGifRecording({
      sourceWidth: gl.domElement.width,
      sourceHeight: gl.domElement.height,
      downsample: gifDownsample,
      durationMs: gifDuration * 1000,
      speedFactor: gifSpeed,
      recordingQuality,
      hardwareConcurrency: navigator.hardwareConcurrency,
      workerScript: publicAsset('gif.worker.js'),
      ...refs,
      setGifBlobUrl,
      setGifRenderProgress,
      setIsRecordingGif,
      createGifRecorder: (options) => new GIF(options),
    });
  }, [gl, setIsRecordingGif, setGifBlobUrl, setGifRenderProgress, gifDuration, gifDownsample, gifSpeed, recordingQuality, refs]);

  const startWebCodecsRecording = useCallback(async (): Promise<Blob | null> => {
    const {
      BufferTarget,
      EncodedPacket,
      EncodedVideoPacketSource,
      Mp4OutputFormat,
      Output,
    } = await import('mediabunny');

    return startScreenshotWebCodecsRecording({
      sourceWidth: gl.domElement.width,
      sourceHeight: gl.domElement.height,
      downsample: gifDownsample,
      durationMs: gifDuration * 1000,
      speedFactor: gifSpeed,
      recordingQuality,
      ...refs,
      setIsRecordingGif,
      createMuxer: () => {
        const target = new BufferTarget();
        const output = new Output({
          format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
          target,
        });
        const videoSource = new EncodedVideoPacketSource('avc');
        output.addVideoTrack(videoSource, getVideoTrackOptions(gifSpeed));
        let pendingVideoWrites = Promise.resolve();
        let videoWriteError: unknown = null;

        return {
          target,
          start: () => output.start(),
          addVideoChunk: (chunk, meta) => {
            const write = pendingVideoWrites.then(() =>
              videoSource.add(EncodedPacket.fromEncodedChunk(chunk), meta)
            );
            pendingVideoWrites = write.catch((error: unknown) => {
              videoWriteError ??= error;
            });
            return write;
          },
          finalize: async () => {
            await pendingVideoWrites;
            if (videoWriteError) {
              throw videoWriteError;
            }
            await output.finalize();
          },
        };
      },
    });
  }, [gl, gifDuration, gifDownsample, gifSpeed, recordingQuality, setIsRecordingGif, refs]);

  const finishWebCodecsRecording = useCallback(async () => {
    await finishScreenshotWebCodecsRecording({
      ...refs,
      setGifBlobUrl,
      setIsRecordingGif,
    });
  }, [refs, setGifBlobUrl, setIsRecordingGif]);

  const startMediaRecorderRecording = useCallback((format: 'webm' | 'mp4'): Promise<Blob | null> => {
    return startScreenshotMediaRecorderRecording({
      format,
      sourceWidth: gl.domElement.width,
      sourceHeight: gl.domElement.height,
      downsample: gifDownsample,
      durationMs: gifDuration * 1000,
      speedFactor: gifSpeed,
      recordingQuality,
      ...refs,
      setGifBlobUrl,
      setIsRecordingGif,
    });
  }, [gl, setIsRecordingGif, setGifBlobUrl, gifDuration, gifDownsample, gifSpeed, recordingQuality, refs]);

  const startVideoRecording = useCallback((format: 'webm' | 'mp4'): Promise<Blob | null> => {
    const webCodecsSupported = isWebCodecsRuntimeSupported();
    if (getRecordingBackend(format, webCodecsSupported) === 'webcodecs') {
      appLogger.info('Using WebCodecs for MP4 recording');
      return startWebCodecsRecording();
    }
    appLogger.info(`Using MediaRecorder for ${format} recording (WebCodecs supported: ${webCodecsSupported})`);
    return startMediaRecorderRecording(format);
  }, [startWebCodecsRecording, startMediaRecorderRecording]);

  const startRecording = useCallback((): Promise<Blob | null> => {
    if (recordingFormat === 'webm' || recordingFormat === 'mp4') {
      return startVideoRecording(recordingFormat);
    }
    return startGifRecording();
  }, [recordingFormat, startGifRecording, startVideoRecording]);

  const showProgressNotification = useCallback((elapsed: number, total: number) => {
    addNotification(
      'info',
      getRecordingProgressMessage(elapsed, total),
      4500
    );
  }, [addNotification]);

  const stopRecordingEarly = useScreenshotRecordingStop({
    gifRef: refs.gifRef,
    gifFrameCount: refs.gifFrameCountRef,
    webCodecsFrameCount: refs.webCodecsFrameCountRef,
    webmRecorderRef: refs.webmRecorderRef,
    isRecordingWebCodecs: refs.isRecordingWebCodecsRef,
    isRecordingWebm: refs.isRecordingWebmRef,
    lastProgressNotificationTimeRef: refs.lastProgressNotificationTimeRef,
    finishWebCodecsRecording,
    setGifRenderProgress,
    setIsRecordingGif,
  });

  useScreenshotRecordingFrameLoop({
    gl,
    scene,
    camera,
    addLogoToCanvas,
    screenshotHideLogo,
    ...refs,
    showProgressNotification,
    finishWebCodecsRecording,
    setGifRenderProgress,
    setIsRecordingGif,
  });

  useEffect(() => {
    setRecordGif(startRecording);
    return () => setRecordGif(null);
  }, [startRecording, setRecordGif]);

  useEffect(() => {
    setStopRecording(stopRecordingEarly);
    return () => setStopRecording(null);
  }, [stopRecordingEarly, setStopRecording]);

  // Abort/stop/close any active recorder on unmount so workers/tracks/encoders don't leak.
  useEffect(() => {
    const session = sessionRef.current!;
    return () => {
      if (abortRecordingSession(session)) {
        setGifRenderProgress(null);
        setIsRecordingGif(false);
      }
    };
  }, [setGifRenderProgress, setIsRecordingGif]);

  return null;
}
