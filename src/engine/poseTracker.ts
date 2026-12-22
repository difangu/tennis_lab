import { FilesetResolver, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { FrameKinematics, Handedness, LandmarkPoint } from '../types';
import { computeFrameKinematics } from './biomechanics';

const REMOTE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const LOCAL_MODEL_URL = '/models/pose_landmarker_lite.task';

export type TrackerStatus = 'idle' | 'loading' | 'ready' | 'fallback';

class TennisPoseTracker {
  private landmarker: PoseLandmarker | null = null;
  private initPromise: Promise<boolean> | null = null;
  private lastTimestampMs = -1;
  public status: TrackerStatus = 'idle';
  public statusDetail = 'Vision engine not initialized';

  async init(): Promise<boolean> {
    if (this.landmarker) return true;
    if (this.initPromise) return this.initPromise;

    this.status = 'loading';
    this.statusDetail = 'Loading 33-point biomechanical pose model...';

    this.initPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');

        // Prefer locally hosted model asset on same origin; fall back to GCS official model
        let modelUrl = REMOTE_MODEL_URL;
        try {
          const headRes = await fetch(LOCAL_MODEL_URL, { method: 'HEAD' });
          if (headRes.ok) {
            modelUrl = LOCAL_MODEL_URL;
          }
        } catch {
          modelUrl = REMOTE_MODEL_URL;
        }

        try {
          this.landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: modelUrl,
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          // Graceful CPU fallback when WebGL delegate is unavailable
          this.landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: modelUrl,
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        }

        this.status = 'ready';
        this.statusDetail = '33-point skeleton tracking active';
        return true;
      } catch (err) {
        console.warn('PoseLandmarker initialization fell back to manual mode:', err);
        this.status = 'fallback';
        this.statusDetail = 'Manual dot & line tracking mode (vision model unavailable)';
        this.initPromise = null;
        return false;
      }
    })();

    return this.initPromise;
  }

  detectFrame(video: HTMLVideoElement): LandmarkPoint[] | null {
    if (!this.landmarker || video.readyState < 2 || video.videoWidth === 0) {
      return null;
    }
    const nowMs = Math.max(Math.round(performance.now()), this.lastTimestampMs + 1);
    this.lastTimestampMs = nowMs;

    try {
      const result = this.landmarker.detectForVideo(video, nowMs);
      if (result.landmarks && result.landmarks.length > 0) {
        return result.landmarks[0].map((lm) => ({
          x: lm.x,
          y: lm.y,
          z: lm.z,
          visibility: lm.visibility ?? 0.9,
        }));
      }
    } catch {
      return null;
    }
    return null;
  }

  async scanFullVideo(
    video: HTMLVideoElement,
    handedness: Handedness,
    onProgress: (pct: number) => void
  ): Promise<FrameKinematics[]> {
    const ready = await this.init();
    if (!ready || !this.landmarker || !Number.isFinite(video.duration) || video.duration <= 0) {
      return [];
    }

    const wasPlaying = !video.paused;
    const origTime = video.currentTime;
    video.pause();

    const duration = Math.min(video.duration, 24);
    const sampleCount = Math.min(56, Math.max(18, Math.round(duration * 14)));
    const frames: FrameKinematics[] = [];

    const seekTo = (t: number) =>
      new Promise<void>((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          video.removeEventListener('seeked', done);
          resolve();
        };
        video.addEventListener('seeked', done, { once: true });
        video.currentTime = Math.min(duration - 0.02, Math.max(0, t));
        setTimeout(done, 450);
      });

    for (let i = 0; i < sampleCount; i++) {
      const t = (i / Math.max(1, sampleCount - 1)) * Math.max(0.05, duration - 0.04);
      await seekTo(t);
      const lms = this.detectFrame(video);
      if (lms && lms.length >= 29) {
        const prev = frames.length > 0 ? frames[frames.length - 1] : null;
        frames.push(computeFrameKinematics(lms, prev, handedness, t));
      }
      onProgress(Math.round(((i + 1) / sampleCount) * 100));
    }

    await seekTo(origTime);
    if (wasPlaying) {
      void video.play().catch(() => {});
    }

    return frames;
  }
}

export const poseTracker = new TennisPoseTracker();
