import type { DemoClipMeta, FrameKinematics, Handedness, LandmarkPoint } from '../types';
import { computeFrameKinematics, LM } from './biomechanics';

export const DEMO_CLIPS: DemoClipMeta[] = [
  {
    id: 'pro-forehand',
    title: 'ATP Modern Topspin Forehand',
    subtitle: 'Full kinetic coil, 124° knee load, low-to-high whip',
    strokeType: 'forehand',
    handedness: 'right',
    durationSec: 2.8,
    levelTag: 'Pro Reference',
  },
  {
    id: 'amateur-forehand',
    title: 'Club Forehand — Arm-Led Flaw',
    subtitle: 'Stiff knees, jammed 96° elbow, minimal hip-shoulder coil',
    strokeType: 'forehand',
    handedness: 'right',
    durationSec: 2.8,
    levelTag: 'Correction Case',
  },
  {
    id: 'pro-serve',
    title: 'First Serve — Trophy & Pronation',
    subtitle: 'Deep leg load, 31° shoulder tilt, full overhead extension',
    strokeType: 'serve',
    handedness: 'right',
    durationSec: 3.0,
    levelTag: 'Pro Serve',
  },
];

interface KeyframePose {
  t: number; // normalized 0..1
  hipCenter: [number, number];
  hipWidth: number;
  hipYaw: number; // -1..1
  shoulderCenter: [number, number];
  shoulderWidth: number;
  shoulderTilt: number; // vertical delta
  shoulderYaw: number; // -1..1
  head: [number, number];
  lKnee: [number, number];
  rKnee: [number, number];
  lAnkle: [number, number];
  rAnkle: [number, number];
  rElbow: [number, number];
  rWrist: [number, number];
  lElbow: [number, number];
  lWrist: [number, number];
  racketAngleOffset: number; // radians relative to forearm
  ball: [number, number, boolean];
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerp2(a: [number, number], b: [number, number], t: number): [number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
}

function interpolatePose(keyframes: KeyframePose[], normT: number): KeyframePose {
  const t = ((normT % 1) + 1) % 1;
  let i = 0;
  while (i < keyframes.length - 1 && keyframes[i + 1].t < t) {
    i++;
  }
  const k0 = keyframes[i];
  const k1 = keyframes[Math.min(keyframes.length - 1, i + 1)];
  const span = Math.max(0.0001, k1.t - k0.t);
  const f = smoothstep((t - k0.t) / span);

  return {
    t,
    hipCenter: lerp2(k0.hipCenter, k1.hipCenter, f),
    hipWidth: lerp(k0.hipWidth, k1.hipWidth, f),
    hipYaw: lerp(k0.hipYaw, k1.hipYaw, f),
    shoulderCenter: lerp2(k0.shoulderCenter, k1.shoulderCenter, f),
    shoulderWidth: lerp(k0.shoulderWidth, k1.shoulderWidth, f),
    shoulderTilt: lerp(k0.shoulderTilt, k1.shoulderTilt, f),
    shoulderYaw: lerp(k0.shoulderYaw, k1.shoulderYaw, f),
    head: lerp2(k0.head, k1.head, f),
    lKnee: lerp2(k0.lKnee, k1.lKnee, f),
    rKnee: lerp2(k0.rKnee, k1.rKnee, f),
    lAnkle: lerp2(k0.lAnkle, k1.lAnkle, f),
    rAnkle: lerp2(k0.rAnkle, k1.rAnkle, f),
    rElbow: lerp2(k0.rElbow, k1.rElbow, f),
    rWrist: lerp2(k0.rWrist, k1.rWrist, f),
    lElbow: lerp2(k0.lElbow, k1.lElbow, f),
    lWrist: lerp2(k0.lWrist, k1.lWrist, f),
    racketAngleOffset: lerp(k0.racketAngleOffset, k1.racketAngleOffset, f),
    ball: [
      lerp(k0.ball[0], k1.ball[0], f),
      lerp(k0.ball[1], k1.ball[1], f),
      k0.ball[2] || k1.ball[2],
    ],
  };
}

const PRO_FOREHAND_KEYS: KeyframePose[] = [
  // Split step ready
  {
    t: 0.0,
    hipCenter: [0.47, 0.59],
    hipWidth: 0.085,
    hipYaw: 0.05,
    shoulderCenter: [0.47, 0.38],
    shoulderWidth: 0.12,
    shoulderTilt: 0.0,
    shoulderYaw: 0.08,
    head: [0.47, 0.27],
    lKnee: [0.39, 0.72],
    rKnee: [0.55, 0.72],
    lAnkle: [0.37, 0.86],
    rAnkle: [0.57, 0.86],
    rElbow: [0.56, 0.49],
    rWrist: [0.51, 0.45],
    lElbow: [0.38, 0.49],
    lWrist: [0.44, 0.45],
    racketAngleOffset: -0.4,
    ball: [0.16, 0.42, true],
  },
  // Unit turn + deep knee load + big X-factor coil
  {
    t: 0.28,
    hipCenter: [0.48, 0.625],
    hipWidth: 0.072,
    hipYaw: 0.35,
    shoulderCenter: [0.50, 0.415],
    shoulderWidth: 0.082,
    shoulderTilt: -0.02,
    shoulderYaw: 0.92,
    head: [0.475, 0.295],
    lKnee: [0.375, 0.73],
    rKnee: [0.605, 0.73],
    lAnkle: [0.365, 0.875],
    rAnkle: [0.585, 0.875],
    rElbow: [0.62, 0.46],
    rWrist: [0.67, 0.39],
    lElbow: [0.39, 0.44],
    lWrist: [0.33, 0.41],
    racketAngleOffset: -0.35,
    ball: [0.27, 0.56, true],
  },
  // Racket drop / kinetic lag (hips start opening, wrist lags low)
  {
    t: 0.46,
    hipCenter: [0.49, 0.605],
    hipWidth: 0.088,
    hipYaw: -0.1,
    shoulderCenter: [0.50, 0.40],
    shoulderWidth: 0.095,
    shoulderTilt: -0.015,
    shoulderYaw: 0.52,
    head: [0.478, 0.288],
    lKnee: [0.385, 0.735],
    rKnee: [0.59, 0.74],
    lAnkle: [0.365, 0.875],
    rAnkle: [0.585, 0.875],
    rElbow: [0.59, 0.53],
    rWrist: [0.66, 0.63],
    lElbow: [0.40, 0.46],
    lWrist: [0.37, 0.48],
    racketAngleOffset: 0.55,
    ball: [0.35, 0.54, true],
  },
  // Explosive impact zone (extended arm leverage ~148°, rising legs, quiet head)
  {
    t: 0.58,
    hipCenter: [0.49, 0.565],
    hipWidth: 0.092,
    hipYaw: -0.45,
    shoulderCenter: [0.485, 0.365],
    shoulderWidth: 0.125,
    shoulderTilt: 0.015,
    shoulderYaw: -0.25,
    head: [0.475, 0.268],
    lKnee: [0.39, 0.71],
    rKnee: [0.57, 0.715],
    lAnkle: [0.365, 0.87],
    rAnkle: [0.585, 0.87],
    rElbow: [0.45, 0.48],
    rWrist: [0.37, 0.47],
    lElbow: [0.44, 0.47],
    lWrist: [0.49, 0.44],
    racketAngleOffset: 0.1,
    ball: [0.27, 0.47, true],
  },
  // Windshield-wiper high follow-through
  {
    t: 0.78,
    hipCenter: [0.48, 0.56],
    hipWidth: 0.09,
    hipYaw: -0.58,
    shoulderCenter: [0.475, 0.36],
    shoulderWidth: 0.115,
    shoulderTilt: 0.02,
    shoulderYaw: -0.62,
    head: [0.472, 0.265],
    lKnee: [0.39, 0.71],
    rKnee: [0.565, 0.72],
    lAnkle: [0.37, 0.87],
    rAnkle: [0.59, 0.865],
    rElbow: [0.41, 0.34],
    rWrist: [0.34, 0.28],
    lElbow: [0.47, 0.46],
    lWrist: [0.52, 0.42],
    racketAngleOffset: -0.6,
    ball: [0.10, 0.27, true],
  },
  // Recovery back to ready
  {
    t: 1.0,
    hipCenter: [0.47, 0.59],
    hipWidth: 0.085,
    hipYaw: 0.05,
    shoulderCenter: [0.47, 0.38],
    shoulderWidth: 0.12,
    shoulderTilt: 0.0,
    shoulderYaw: 0.08,
    head: [0.47, 0.27],
    lKnee: [0.39, 0.72],
    rKnee: [0.55, 0.72],
    lAnkle: [0.37, 0.86],
    rAnkle: [0.57, 0.86],
    rElbow: [0.56, 0.49],
    rWrist: [0.51, 0.45],
    lElbow: [0.38, 0.49],
    lWrist: [0.44, 0.45],
    racketAngleOffset: -0.4,
    ball: [0.16, 0.42, false],
  },
];

// Intentionally flawed intermediate forehand to demonstrate rating accuracy!
const AMATEUR_FOREHAND_KEYS: KeyframePose[] = [
  {
    t: 0.0,
    hipCenter: [0.48, 0.565],
    hipWidth: 0.082,
    hipYaw: 0.05,
    shoulderCenter: [0.48, 0.355],
    shoulderWidth: 0.115,
    shoulderTilt: 0.0,
    shoulderYaw: 0.05,
    head: [0.48, 0.245],
    lKnee: [0.44, 0.715],
    rKnee: [0.525, 0.715],
    lAnkle: [0.43, 0.87],
    rAnkle: [0.535, 0.87],
    rElbow: [0.56, 0.47],
    rWrist: [0.53, 0.45],
    lElbow: [0.40, 0.48],
    lWrist: [0.44, 0.47],
    racketAngleOffset: -0.25,
    ball: [0.18, 0.45, true],
  },
  // Stiff upright knees (~166°), narrow stance, almost zero X-factor coil
  {
    t: 0.32,
    hipCenter: [0.485, 0.565],
    hipWidth: 0.082,
    hipYaw: 0.12,
    shoulderCenter: [0.495, 0.358],
    shoulderWidth: 0.105,
    shoulderTilt: -0.005,
    shoulderYaw: 0.18,
    head: [0.505, 0.242],
    lKnee: [0.445, 0.716],
    rKnee: [0.53, 0.716],
    lAnkle: [0.435, 0.872],
    rAnkle: [0.54, 0.872],
    rElbow: [0.58, 0.46],
    rWrist: [0.62, 0.49],
    lElbow: [0.41, 0.51],
    lWrist: [0.42, 0.57],
    racketAngleOffset: 0.15,
    ball: [0.33, 0.52, true],
  },
  // Jammed elbow (~92° tucked into ribs), head leans back/lifts, slow arm-only push
  {
    t: 0.56,
    hipCenter: [0.485, 0.562],
    hipWidth: 0.085,
    hipYaw: -0.08,
    shoulderCenter: [0.535, 0.36],
    shoulderWidth: 0.112,
    shoulderTilt: 0.03,
    shoulderYaw: -0.06,
    head: [0.56, 0.23],
    lKnee: [0.445, 0.715],
    rKnee: [0.53, 0.715],
    lAnkle: [0.435, 0.872],
    rAnkle: [0.54, 0.872],
    rElbow: [0.565, 0.495],
    rWrist: [0.495, 0.465],
    lElbow: [0.44, 0.52],
    lWrist: [0.45, 0.58],
    racketAngleOffset: 0.05,
    ball: [0.42, 0.47, true],
  },
  // Short abbreviated finish
  {
    t: 0.78,
    hipCenter: [0.48, 0.564],
    hipWidth: 0.084,
    hipYaw: -0.12,
    shoulderCenter: [0.51, 0.358],
    shoulderWidth: 0.114,
    shoulderTilt: 0.02,
    shoulderYaw: -0.14,
    head: [0.525, 0.24],
    lKnee: [0.44, 0.715],
    rKnee: [0.525, 0.715],
    lAnkle: [0.43, 0.87],
    rAnkle: [0.535, 0.87],
    rElbow: [0.51, 0.44],
    rWrist: [0.45, 0.40],
    lElbow: [0.42, 0.50],
    lWrist: [0.44, 0.54],
    racketAngleOffset: -0.25,
    ball: [0.16, 0.34, true],
  },
  {
    t: 1.0,
    hipCenter: [0.48, 0.565],
    hipWidth: 0.082,
    hipYaw: 0.05,
    shoulderCenter: [0.48, 0.355],
    shoulderWidth: 0.115,
    shoulderTilt: 0.0,
    shoulderYaw: 0.05,
    head: [0.48, 0.245],
    lKnee: [0.44, 0.715],
    rKnee: [0.525, 0.715],
    lAnkle: [0.43, 0.87],
    rAnkle: [0.535, 0.87],
    rElbow: [0.56, 0.47],
    rWrist: [0.53, 0.45],
    lElbow: [0.40, 0.48],
    lWrist: [0.44, 0.47],
    racketAngleOffset: -0.25,
    ball: [0.18, 0.45, false],
  },
];

// Pro First Serve: Toss -> Trophy (knee bend ~118°, 32° shoulder tilt) -> Drop -> Contact Apex -> Landing
const PRO_SERVE_KEYS: KeyframePose[] = [
  {
    t: 0.0,
    hipCenter: [0.50, 0.60],
    hipWidth: 0.075,
    hipYaw: 0.35,
    shoulderCenter: [0.50, 0.39],
    shoulderWidth: 0.105,
    shoulderTilt: 0.0,
    shoulderYaw: 0.4,
    head: [0.495, 0.285],
    lKnee: [0.45, 0.74],
    rKnee: [0.56, 0.74],
    lAnkle: [0.44, 0.88],
    rAnkle: [0.57, 0.88],
    rElbow: [0.57, 0.49],
    rWrist: [0.51, 0.47],
    lElbow: [0.43, 0.49],
    lWrist: [0.48, 0.47],
    racketAngleOffset: -0.2,
    ball: [0.48, 0.46, true],
  },
  // Trophy Position: deep knee bend (~118°), strong shoulder-over-shoulder tilt (~31°), elbow ~90°
  {
    t: 0.34,
    hipCenter: [0.49, 0.635],
    hipWidth: 0.072,
    hipYaw: 0.55,
    shoulderCenter: [0.51, 0.43],
    shoulderWidth: 0.11,
    shoulderTilt: -0.068,
    shoulderYaw: 0.72,
    head: [0.492, 0.31],
    lKnee: [0.405, 0.74],
    rKnee: [0.53, 0.75],
    lAnkle: [0.445, 0.885],
    rAnkle: [0.545, 0.885],
    rElbow: [0.625, 0.44],
    rWrist: [0.62, 0.335],
    lElbow: [0.425, 0.305],
    lWrist: [0.39, 0.185],
    racketAngleOffset: -0.1,
    ball: [0.43, 0.12, true],
  },
  // Racket drop + beginning explosive upward leg thrust
  {
    t: 0.50,
    hipCenter: [0.485, 0.57],
    hipWidth: 0.078,
    hipYaw: 0.1,
    shoulderCenter: [0.495, 0.37],
    shoulderWidth: 0.115,
    shoulderTilt: -0.04,
    shoulderYaw: 0.35,
    head: [0.485, 0.265],
    lKnee: [0.435, 0.705],
    rKnee: [0.54, 0.72],
    lAnkle: [0.445, 0.86],
    rAnkle: [0.555, 0.87],
    rElbow: [0.59, 0.31],
    rWrist: [0.55, 0.42],
    lElbow: [0.43, 0.43],
    lWrist: [0.46, 0.49],
    racketAngleOffset: 1.45,
    ball: [0.45, 0.11, true],
  },
  // Contact Apex: explosive upward jump, full extension (~166°), high wrist whip
  {
    t: 0.62,
    hipCenter: [0.47, 0.49],
    hipWidth: 0.088,
    hipYaw: -0.22,
    shoulderCenter: [0.468, 0.285],
    shoulderWidth: 0.12,
    shoulderTilt: 0.045,
    shoulderYaw: -0.25,
    head: [0.478, 0.19],
    lKnee: [0.455, 0.645],
    rKnee: [0.515, 0.655],
    lAnkle: [0.455, 0.805],
    rAnkle: [0.535, 0.81],
    rElbow: [0.495, 0.195],
    rWrist: [0.478, 0.105],
    lElbow: [0.435, 0.385],
    lWrist: [0.485, 0.415],
    racketAngleOffset: 0.02,
    ball: [0.46, 0.06, true],
  },
  // Balanced landing inside baseline
  {
    t: 0.84,
    hipCenter: [0.45, 0.585],
    hipWidth: 0.085,
    hipYaw: -0.35,
    shoulderCenter: [0.445, 0.385],
    shoulderWidth: 0.115,
    shoulderTilt: 0.02,
    shoulderYaw: -0.35,
    head: [0.46, 0.275],
    lKnee: [0.405, 0.725],
    rKnee: [0.545, 0.705],
    lAnkle: [0.415, 0.88],
    rAnkle: [0.605, 0.835],
    rElbow: [0.41, 0.46],
    rWrist: [0.36, 0.53],
    lElbow: [0.48, 0.45],
    lWrist: [0.53, 0.47],
    racketAngleOffset: 0.3,
    ball: [0.10, 0.34, true],
  },
  {
    t: 1.0,
    hipCenter: [0.50, 0.60],
    hipWidth: 0.075,
    hipYaw: 0.35,
    shoulderCenter: [0.50, 0.39],
    shoulderWidth: 0.105,
    shoulderTilt: 0.0,
    shoulderYaw: 0.4,
    head: [0.495, 0.285],
    lKnee: [0.45, 0.74],
    rKnee: [0.56, 0.74],
    lAnkle: [0.44, 0.88],
    rAnkle: [0.57, 0.88],
    rElbow: [0.57, 0.49],
    rWrist: [0.51, 0.47],
    lElbow: [0.43, 0.49],
    lWrist: [0.48, 0.47],
    racketAngleOffset: -0.2,
    ball: [0.48, 0.46, false],
  },
];

function build33Landmarks(pose: KeyframePose, mirrorLeft: boolean): {
  landmarks: LandmarkPoint[];
  racketTip: { x: number; y: number };
  ballPos: { x: number; y: number; visible: boolean };
} {
  const m = (x: number) => (mirrorLeft ? 1 - x : x);
  const lms: LandmarkPoint[] = Array.from({ length: 33 }, () => ({
    x: 0.5,
    y: 0.5,
    z: 0,
    visibility: 0.96,
  }));

  const [hx, hy] = pose.head;
  lms[LM.NOSE] = { x: m(hx), y: hy, z: -0.05, visibility: 0.98 };
  lms[LM.LEFT_EYE] = { x: m(hx - 0.012), y: hy - 0.01, z: -0.04, visibility: 0.96 };
  lms[LM.RIGHT_EYE] = { x: m(hx + 0.012), y: hy - 0.01, z: -0.04, visibility: 0.96 };
  lms[LM.LEFT_EAR] = { x: m(hx - 0.025), y: hy, z: 0.0, visibility: 0.95 };
  lms[LM.RIGHT_EAR] = { x: m(hx + 0.025), y: hy, z: 0.0, visibility: 0.95 };

  const halfSW = pose.shoulderWidth / 2;
  const halfHW = pose.hipWidth / 2;

  const ls: LandmarkPoint = {
    x: m(pose.shoulderCenter[0] - halfSW),
    y: pose.shoulderCenter[1] + pose.shoulderTilt * 0.5,
    z: -pose.shoulderYaw * 0.09,
    visibility: 0.98,
  };
  const rs: LandmarkPoint = {
    x: m(pose.shoulderCenter[0] + halfSW),
    y: pose.shoulderCenter[1] - pose.shoulderTilt * 0.5,
    z: pose.shoulderYaw * 0.09,
    visibility: 0.98,
  };
  const lh: LandmarkPoint = {
    x: m(pose.hipCenter[0] - halfHW),
    y: pose.hipCenter[1],
    z: -pose.hipYaw * 0.07,
    visibility: 0.98,
  };
  const rh: LandmarkPoint = {
    x: m(pose.hipCenter[0] + halfHW),
    y: pose.hipCenter[1],
    z: pose.hipYaw * 0.07,
    visibility: 0.98,
  };

  if (mirrorLeft) {
    lms[LM.LEFT_SHOULDER] = rs;
    lms[LM.RIGHT_SHOULDER] = ls;
    lms[LM.LEFT_HIP] = rh;
    lms[LM.RIGHT_HIP] = lh;
    lms[LM.LEFT_ELBOW] = { x: m(pose.rElbow[0]), y: pose.rElbow[1], z: 0.02, visibility: 0.98 };
    lms[LM.RIGHT_ELBOW] = { x: m(pose.lElbow[0]), y: pose.lElbow[1], z: -0.02, visibility: 0.97 };
    lms[LM.LEFT_WRIST] = { x: m(pose.rWrist[0]), y: pose.rWrist[1], z: 0.01, visibility: 0.99 };
    lms[LM.RIGHT_WRIST] = { x: m(pose.lWrist[0]), y: pose.lWrist[1], z: -0.01, visibility: 0.96 };
    lms[LM.LEFT_KNEE] = { x: m(pose.rKnee[0]), y: pose.rKnee[1], z: 0.01, visibility: 0.97 };
    lms[LM.RIGHT_KNEE] = { x: m(pose.lKnee[0]), y: pose.lKnee[1], z: -0.01, visibility: 0.97 };
    lms[LM.LEFT_ANKLE] = { x: m(pose.rAnkle[0]), y: pose.rAnkle[1], z: 0.01, visibility: 0.97 };
    lms[LM.RIGHT_ANKLE] = { x: m(pose.lAnkle[0]), y: pose.lAnkle[1], z: -0.01, visibility: 0.97 };
  } else {
    lms[LM.LEFT_SHOULDER] = ls;
    lms[LM.RIGHT_SHOULDER] = rs;
    lms[LM.LEFT_HIP] = lh;
    lms[LM.RIGHT_HIP] = rh;
    lms[LM.RIGHT_ELBOW] = { x: pose.rElbow[0], y: pose.rElbow[1], z: 0.02, visibility: 0.98 };
    lms[LM.LEFT_ELBOW] = { x: pose.lElbow[0], y: pose.lElbow[1], z: -0.02, visibility: 0.97 };
    lms[LM.RIGHT_WRIST] = { x: pose.rWrist[0], y: pose.rWrist[1], z: 0.01, visibility: 0.99 };
    lms[LM.LEFT_WRIST] = { x: pose.lWrist[0], y: pose.lWrist[1], z: -0.01, visibility: 0.96 };
    lms[LM.RIGHT_KNEE] = { x: pose.rKnee[0], y: pose.rKnee[1], z: 0.01, visibility: 0.97 };
    lms[LM.LEFT_KNEE] = { x: pose.lKnee[0], y: pose.lKnee[1], z: -0.01, visibility: 0.97 };
    lms[LM.RIGHT_ANKLE] = { x: pose.rAnkle[0], y: pose.rAnkle[1], z: 0.01, visibility: 0.97 };
    lms[LM.LEFT_ANKLE] = { x: pose.lAnkle[0], y: pose.lAnkle[1], z: -0.01, visibility: 0.97 };
  }

  // Feet & hand tips
  const fillFoot = (ankleIdx: number, heelIdx: number, footIdx: number, dir: number) => {
    const a = lms[ankleIdx];
    lms[heelIdx] = { x: a.x - dir * 0.014, y: a.y + 0.024, z: a.z, visibility: 0.94 };
    lms[footIdx] = { x: a.x + dir * 0.032, y: a.y + 0.026, z: a.z, visibility: 0.94 };
  };
  fillFoot(LM.LEFT_ANKLE, LM.LEFT_HEEL, LM.LEFT_FOOT, -1);
  fillFoot(LM.RIGHT_ANKLE, LM.RIGHT_HEEL, LM.RIGHT_FOOT, 1);

  const fillHand = (elbowIdx: number, wristIdx: number, indexIdx: number, pinkyIdx: number) => {
    const e = lms[elbowIdx];
    const w = lms[wristIdx];
    const dx = w.x - e.x;
    const dy = w.y - e.y;
    const len = Math.max(0.01, Math.hypot(dx, dy));
    lms[indexIdx] = { x: w.x + (dx / len) * 0.024, y: w.y + (dy / len) * 0.024, z: w.z, visibility: 0.95 };
    lms[pinkyIdx] = { x: w.x + (dx / len) * 0.02, y: w.y + (dy / len) * 0.022 + 0.008, z: w.z, visibility: 0.93 };
  };
  fillHand(LM.LEFT_ELBOW, LM.LEFT_WRIST, LM.LEFT_INDEX, LM.LEFT_PINKY);
  fillHand(LM.RIGHT_ELBOW, LM.RIGHT_WRIST, LM.RIGHT_INDEX, LM.RIGHT_PINKY);

  // Compute realistic racket tip angle
  const domE = lms[mirrorLeft ? LM.LEFT_ELBOW : LM.RIGHT_ELBOW];
  const domW = lms[mirrorLeft ? LM.LEFT_WRIST : LM.RIGHT_WRIST];
  const baseAngle = Math.atan2(domW.y - domE.y, domW.x - domE.x);
  const rAngle = baseAngle + (mirrorLeft ? -pose.racketAngleOffset : pose.racketAngleOffset);
  const racketTip = {
    x: domW.x + Math.cos(rAngle) * 0.145,
    y: domW.y + Math.sin(rAngle) * 0.165,
  };

  return {
    landmarks: lms,
    racketTip,
    ballPos: { x: m(pose.ball[0]), y: pose.ball[1], visible: pose.ball[2] },
  };
}

export function generateDemoTimeline(
  clipId: DemoClipMeta['id'],
  handedness: Handedness
): FrameKinematics[] {
  const meta = DEMO_CLIPS.find((c) => c.id === clipId) ?? DEMO_CLIPS[0];
  const keys =
    clipId === 'pro-serve'
      ? PRO_SERVE_KEYS
      : clipId === 'amateur-forehand'
        ? AMATEUR_FOREHAND_KEYS
        : PRO_FOREHAND_KEYS;

  const fps = 30;
  const totalFrames = Math.round(meta.durationSec * fps);
  const frames: FrameKinematics[] = [];
  const mirror = handedness === 'left';

  for (let i = 0; i <= totalFrames; i++) {
    const timeSec = (i / totalFrames) * meta.durationSec;
    const pose = interpolatePose(keys, i / totalFrames);
    const { landmarks, racketTip, ballPos } = build33Landmarks(pose, mirror);
    const prev = frames.length > 0 ? frames[frames.length - 1] : null;
    frames.push(
      computeFrameKinematics(landmarks, prev, handedness, timeSec, {
        racketTip,
        ballPos,
      })
    );
  }
  return frames;
}

/** Renders the studio championship hardcourt + articulated tennis player silhouette + racket + ball for built-in demo clips */
export function drawDemoScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  frame: FrameKinematics,
  handedness: Handedness
): void {
  // 1. Stadium backdrop gradient
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.56);
  sky.addColorStop(0, '#0B1320');
  sky.addColorStop(0.65, '#132236');
  sky.addColorStop(1, '#1B314A');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Subtle stadium wall banner band
  ctx.fillStyle = '#102437';
  ctx.fillRect(0, height * 0.42, width, height * 0.14);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, height * 0.42);
  ctx.lineTo(width, height * 0.42);
  ctx.stroke();

  // 2. Hardcourt perspective surface
  const horizonY = height * 0.54;
  const courtGrad = ctx.createLinearGradient(0, horizonY, 0, height);
  courtGrad.addColorStop(0, '#184A73');
  courtGrad.addColorStop(0.45, '#1E5B8A');
  courtGrad.addColorStop(1, '#153F62');
  ctx.fillStyle = courtGrad;
  ctx.fillRect(0, horizonY, width, height - horizonY);

  // Outer green run-off apron sides
  ctx.fillStyle = '#183C38';
  ctx.beginPath();
  ctx.moveTo(0, horizonY);
  ctx.lineTo(width * 0.14, horizonY);
  ctx.lineTo(0, height * 0.78);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(width, horizonY);
  ctx.lineTo(width * 0.86, horizonY);
  ctx.lineTo(width, height * 0.78);
  ctx.closePath();
  ctx.fill();

  // Crisp court chalk lines
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.55)';
  ctx.lineWidth = Math.max(2, width * 0.003);
  // Baseline
  ctx.beginPath();
  ctx.moveTo(width * 0.04, height * 0.875);
  ctx.lineTo(width * 0.96, height * 0.875);
  ctx.stroke();

  // Service line
  ctx.lineWidth = Math.max(1.5, width * 0.002);
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.35)';
  ctx.beginPath();
  ctx.moveTo(width * 0.16, height * 0.65);
  ctx.lineTo(width * 0.84, height * 0.65);
  ctx.stroke();

  // Sidelines in perspective
  ctx.beginPath();
  ctx.moveTo(width * 0.14, horizonY);
  ctx.lineTo(width * 0.02, height * 0.92);
  ctx.moveTo(width * 0.86, horizonY);
  ctx.lineTo(width * 0.98, height * 0.92);
  // Center service line & hash mark
  ctx.moveTo(width * 0.5, horizonY);
  ctx.lineTo(width * 0.5, height * 0.65);
  ctx.moveTo(width * 0.5, height * 0.86);
  ctx.lineTo(width * 0.5, height * 0.89);
  ctx.stroke();

  // Net tape in background
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(width * 0.09, height * 0.515);
  ctx.lineTo(width * 0.91, height * 0.515);
  ctx.stroke();

  // Subtle net mesh vertical lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  for (let i = 1; i <= 26; i++) {
    const x = width * (0.09 + (i / 27) * 0.82);
    ctx.beginPath();
    ctx.moveTo(x, height * 0.515);
    ctx.lineTo(x, horizonY + 12);
    ctx.stroke();
  }

  // 3. Player ground shadow
  const lms = frame.landmarks;
  const pt = (idx: number) => ({ x: lms[idx].x * width, y: lms[idx].y * height });
  const lAnkle = pt(LM.LEFT_ANKLE);
  const rAnkle = pt(LM.RIGHT_ANKLE);
  const footMidX = (lAnkle.x + rAnkle.x) / 2;
  const shadowY = height * 0.895;
  ctx.fillStyle = 'rgba(7, 15, 25, 0.45)';
  ctx.beginPath();
  ctx.ellipse(
    footMidX,
    shadowY,
    Math.max(46, Math.abs(rAnkle.x - lAnkle.x) * 0.65),
    12,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // 4. Stylized athletic tennis player body silhouette (clean underneath dot-and-line overlay)
  const drawLimb = (
    aIdx: number,
    bIdx: number,
    thickness: number,
    color: string
  ) => {
    const a = pt(aIdx);
    const b = pt(bIdx);
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  const scale = width / 960;
  // Legs & shorts
  drawLimb(LM.LEFT_HIP, LM.LEFT_KNEE, 18 * scale, '#CBD5E1');
  drawLimb(LM.RIGHT_HIP, LM.RIGHT_KNEE, 18 * scale, '#CBD5E1');
  drawLimb(LM.LEFT_KNEE, LM.LEFT_ANKLE, 13 * scale, '#94A3B8');
  drawLimb(LM.RIGHT_KNEE, LM.RIGHT_ANKLE, 13 * scale, '#94A3B8');
  // Shoes
  drawLimb(LM.LEFT_HEEL, LM.LEFT_FOOT, 12 * scale, '#F8FAFC');
  drawLimb(LM.RIGHT_HEEL, LM.RIGHT_FOOT, 12 * scale, '#F8FAFC');

  // Torso jersey polygon
  const ls = pt(LM.LEFT_SHOULDER);
  const rs = pt(LM.RIGHT_SHOULDER);
  const lh = pt(LM.LEFT_HIP);
  const rh = pt(LM.RIGHT_HIP);
  ctx.fillStyle = '#1E293B';
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(ls.x, ls.y);
  ctx.lineTo(rs.x, rs.y);
  ctx.lineTo(rh.x, rh.y);
  ctx.lineTo(lh.x, lh.y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Arms
  drawLimb(LM.LEFT_SHOULDER, LM.LEFT_ELBOW, 13 * scale, '#94A3B8');
  drawLimb(LM.LEFT_ELBOW, LM.LEFT_WRIST, 10 * scale, '#94A3B8');
  drawLimb(LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW, 13 * scale, '#CBD5E1');
  drawLimb(LM.RIGHT_ELBOW, LM.RIGHT_WRIST, 10 * scale, '#CBD5E1');

  // Head
  const nose = pt(LM.NOSE);
  ctx.fillStyle = '#CBD5E1';
  ctx.beginPath();
  ctx.arc(nose.x, nose.y - 4 * scale, 18 * scale, 0, Math.PI * 2);
  ctx.fill();

  // Tennis Racket
  const domW = pt(handedness === 'right' ? LM.RIGHT_WRIST : LM.LEFT_WRIST);
  if (frame.racketTip) {
    const tip = { x: frame.racketTip.x * width, y: frame.racketTip.y * height };
    const throat = {
      x: lerp(domW.x, tip.x, 0.42),
      y: lerp(domW.y, tip.y, 0.42),
    };
    const headCenter = {
      x: lerp(domW.x, tip.x, 0.72),
      y: lerp(domW.y, tip.y, 0.72),
    };
    const angle = Math.atan2(tip.y - domW.y, tip.x - domW.x);
    const headRx = Math.hypot(tip.x - domW.x, tip.y - domW.y) * 0.29;
    const headRy = headRx * 0.68;

    // Handle + throat
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.moveTo(domW.x, domW.y);
    ctx.lineTo(throat.x, throat.y);
    ctx.stroke();

    // Racket hoop
    ctx.save();
    ctx.translate(headCenter.x, headCenter.y);
    ctx.rotate(angle);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 3.2 * scale;
    ctx.beginPath();
    ctx.ellipse(0, 0, headRx, headRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Optic Yellow Tennis Ball
  if (frame.ballPos && frame.ballPos.visible) {
    const bx = frame.ballPos.x * width;
    const by = frame.ballPos.y * height;
    ctx.save();
    ctx.shadowColor = 'rgba(212, 240, 50, 0.55)';
    ctx.shadowBlur = 12;
    ctx.fillStyle = '#D4F032';
    ctx.beginPath();
    ctx.arc(bx, by, 7.5 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
