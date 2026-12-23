import type {
  CoachId,
  FrameKinematics,
  Handedness,
  StrokePhaseMarker,
  StrokeType,
} from '../types';
import { LM } from './biomechanics';

export type ProCoachId = Exclude<CoachId, 'mouratoglou'>;

export interface Vec3 {
  x: number; // +right (player's hitting side for RH when facing net/camera)
  y: number; // +up from court ground (0 = shoes on court, 1.0 = crown of head)
  z: number; // +toward net / forward into court
}

export interface ProjectedPoint {
  x: number; // normalized canvas 0..1
  y: number; // normalized canvas 0..1
  z: number; // depth for back-to-front painter's sorting (higher = closer to camera)
}

export interface ProGhostSample {
  coachId: ProCoachId;
  coachName: string;
  color: string;
  signatureLabel: string;
  progress: number; // 0..1 canonical stroke phase
  phaseName: string;
  joints: {
    head: ProjectedPoint;
    neck: ProjectedPoint;
    lShoulder: ProjectedPoint;
    rShoulder: ProjectedPoint;
    lElbow: ProjectedPoint;
    rElbow: ProjectedPoint;
    lWrist: ProjectedPoint;
    rWrist: ProjectedPoint;
    lHip: ProjectedPoint;
    rHip: ProjectedPoint;
    lKnee: ProjectedPoint;
    rKnee: ProjectedPoint;
    lAnkle: ProjectedPoint;
    rAnkle: ProjectedPoint;
    lToe: ProjectedPoint;
    rToe: ProjectedPoint;
    pelvis: ProjectedPoint;
    chest: ProjectedPoint;
  };
  world3D: Record<keyof ProGhostSample['joints'], Vec3>;
  racket3D: {
    butt: Vec3;
    throat: Vec3;
    headCenter: Vec3;
    tip: Vec3;
    sideA: Vec3;
    sideB: Vec3;
    dir: Vec3;
    faceNormal: Vec3;
  };
  gaze3D: Vec3;
  poseAngles: {
    pelvisYawDeg: number;
    torsoYawDeg: number;
    torsoPitchDeg: number;
    torsoRollDeg: number;
  };
  mirrorLeft: boolean;
  azimuthDeg: number;
  racket: {
    butt: ProjectedPoint;
    throat: ProjectedPoint;
    headCenter: ProjectedPoint;
    tip: ProjectedPoint;
    sideA: ProjectedPoint;
    sideB: ProjectedPoint;
  };
  gazeTarget: ProjectedPoint;
  angles: {
    domElbow: number;
    minKnee: number;
    trunkLean: number;
  };
}

export interface ProSwingPathSample {
  coachId: ProCoachId;
  coachName: string;
  color: string;
  wristPts: { x: number; y: number; progress: number }[];
  tipPts: { x: number; y: number; progress: number }[];
  worldWristPts: { x: number; y: number; z: number; progress: number }[];
  worldTipPts: { x: number; y: number; z: number; progress: number }[];
  impactPt: { x: number; y: number };
}

export interface CameraRegistration {
  anchorX: number; // normalized 0..1 horizontal court anchor under player's feet
  groundY: number; // normalized 0..1 court ground baseline under ankles
  bodyHeight: number; // normalized canvas height of standing player (head-to-sole)
  autoAzimuthDeg: number; // estimated camera viewing yaw in degrees (-180..180)
  cameraPitchDeg: number; // mild broadcast camera elevation (degrees)
  loadTimeSec: number;
  impactTimeSec: number;
  finishTimeSec: number;
  durationSec: number;
  swingDirX: number; // -1 (right-to-left on screen) or +1 (left-to-right)
}

export const PRO_COACH_META: Record<
  ProCoachId,
  { name: string; shortName: string; color: string; styleTag: Record<StrokeType, string> }
> = {
  federer: {
    name: 'Roger Federer',
    shortName: 'Federer',
    color: '#38BDF8',
    styleTag: {
      forehand: 'Straight-Arm Classic · Quiet-Eye Lock',
      backhand: 'Iconic 1-Handed Backhand · Counterbalance Wings',
      serve: 'Platform-Stance Trophy · Fluid Pronation',
      volley: 'Gliding Compact Continental Block',
    },
  },
  alcaraz: {
    name: 'Carlos Alcaraz',
    shortName: 'Alcaraz',
    color: '#D4F032',
    styleTag: {
      forehand: 'Explosive Late Whip · Open-Stance Launch',
      backhand: 'Compact Two-Handed Power Drive',
      serve: 'Explosive Pinpoint Leg Drive',
      volley: 'Athletic Forward Attack Volley',
    },
  },
  nadal: {
    name: 'Rafael Nadal',
    shortName: 'Nadal',
    color: '#EA6A3D',
    styleTag: {
      forehand: 'Heavy Buggy-Whip Lasso · Deep Squat Coil',
      backhand: 'Grounded Heavy Two-Handed Topspin',
      serve: 'High-Kick Heavy Spin Launch',
      volley: 'Low-Base Punching Net Volley',
    },
  },
  ferrero: {
    name: 'Juan Carlos Ferrero',
    shortName: 'Ferrero',
    color: '#22C55E',
    styleTag: {
      forehand: 'Classical Upright Spine · Neutral Transfer',
      backhand: 'Balanced Two-Handed Classical Drive',
      serve: 'Rhythmic Balanced Trophy Delivery',
      volley: 'Textbook Balanced Split-Step Volley',
    },
  },
};

/**
 * 3D biomechanical keyframe in canonical Right-Handed player space:
 *  - Origin (0, 0, 0) = center between player's shoes on the court baseline
 *  - +Y = straight up (standing height = 1.0)
 *  - +X = player's right (dominant hitting side for RH)
 *  - +Z = forward toward the net
 */
interface Pose3DKey {
  t: number; // 0..1 canonical stroke progress
  phase: string;
  pelvis: Vec3;
  pelvisYawDeg: number; // + turns hips open toward left/front, - coils hips back toward hitting side
  torsoYawDeg: number; // shoulder line yaw relative to net (X-factor = pelvisYaw - torsoYaw)
  torsoPitchDeg: number; // + leans slightly forward toward net
  torsoRollDeg: number; // + tilts dominant shoulder down, - tilts dominant shoulder up
  headOffset: Vec3;
  gazeOffset: Vec3; // direction vector from head toward visual target (quiet-eye!)
  lKnee: Vec3;
  rKnee: Vec3;
  lAnkle: Vec3;
  rAnkle: Vec3;
  // Arms specified in 3D player-local coordinates so every silhouette & swing arc is exact!
  rElbow: Vec3;
  rWrist: Vec3;
  lElbow: Vec3;
  lWrist: Vec3;
  // Racket shaft direction (unit-ish 3D vector from dominant wrist toward racket tip)
  racketDir: Vec3;
  // Racket hoop face normal direction (for realistic 3D elliptical hoop tilt!)
  racketFaceNormal: Vec3;
}

function degToRad(d: number): number {
  return (d * Math.PI) / 180;
}

function normalize3(v: Vec3): Vec3 {
  const m = Math.hypot(v.x, v.y, v.z);
  if (m < 1e-5) return { x: 0, y: 1, z: 0 };
  return { x: v.x / m, y: v.y / m, z: v.z / m };
}

function cross3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/** Catmull-Rom cubic interpolation for organic C1-smooth athletic biomechanics */
function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return (
    0.5 *
    (2 * p1 +
      (-p0 + p2) * t +
      (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
      (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
  );
}

function catmullVec3(a: Vec3, b: Vec3, c: Vec3, d: Vec3, t: number): Vec3 {
  return {
    x: catmullRom(a.x, b.x, c.x, d.x, t),
    y: catmullRom(a.y, b.y, c.y, d.y, t),
    z: catmullRom(a.z, b.z, c.z, d.z, t),
  };
}

function interpolatePose3D(keys: Pose3DKey[], progress: number): Pose3DKey {
  const t = Math.max(0, Math.min(1, progress));
  let i = 0;
  while (i < keys.length - 2 && keys[i + 1].t < t) {
    i++;
  }
  const k1 = keys[i];
  const k2 = keys[i + 1];
  const k0 = keys[Math.max(0, i - 1)];
  const k3 = keys[Math.min(keys.length - 1, i + 2)];
  const span = Math.max(0.0001, k2.t - k1.t);
  const f = Math.max(0, Math.min(1, (t - k1.t) / span));

  return {
    t,
    phase: f < 0.5 ? k1.phase : k2.phase,
    pelvis: catmullVec3(k0.pelvis, k1.pelvis, k2.pelvis, k3.pelvis, f),
    pelvisYawDeg: catmullRom(k0.pelvisYawDeg, k1.pelvisYawDeg, k2.pelvisYawDeg, k3.pelvisYawDeg, f),
    torsoYawDeg: catmullRom(k0.torsoYawDeg, k1.torsoYawDeg, k2.torsoYawDeg, k3.torsoYawDeg, f),
    torsoPitchDeg: catmullRom(k0.torsoPitchDeg, k1.torsoPitchDeg, k2.torsoPitchDeg, k3.torsoPitchDeg, f),
    torsoRollDeg: catmullRom(k0.torsoRollDeg, k1.torsoRollDeg, k2.torsoRollDeg, k3.torsoRollDeg, f),
    headOffset: catmullVec3(k0.headOffset, k1.headOffset, k2.headOffset, k3.headOffset, f),
    gazeOffset: catmullVec3(k0.gazeOffset, k1.gazeOffset, k2.gazeOffset, k3.gazeOffset, f),
    lKnee: catmullVec3(k0.lKnee, k1.lKnee, k2.lKnee, k3.lKnee, f),
    rKnee: catmullVec3(k0.rKnee, k1.rKnee, k2.rKnee, k3.rKnee, f),
    lAnkle: catmullVec3(k0.lAnkle, k1.lAnkle, k2.lAnkle, k3.lAnkle, f),
    rAnkle: catmullVec3(k0.rAnkle, k1.rAnkle, k2.rAnkle, k3.rAnkle, f),
    rElbow: catmullVec3(k0.rElbow, k1.rElbow, k2.rElbow, k3.rElbow, f),
    rWrist: catmullVec3(k0.rWrist, k1.rWrist, k2.rWrist, k3.rWrist, f),
    lElbow: catmullVec3(k0.lElbow, k1.lElbow, k2.lElbow, k3.lElbow, f),
    lWrist: catmullVec3(k0.lWrist, k1.lWrist, k2.lWrist, k3.lWrist, f),
    racketDir: normalize3(catmullVec3(k0.racketDir, k1.racketDir, k2.racketDir, k3.racketDir, f)),
    racketFaceNormal: normalize3(
      catmullVec3(k0.racketFaceNormal, k1.racketFaceNormal, k2.racketFaceNormal, k3.racketFaceNormal, f)
    ),
  };
}

// ============================================================================
// 1. ROGER FEDERER — ULTRA-REALISTIC BIOMECHANICAL 3D RIGS
// ============================================================================
// Signature Forehand:
//  - Gliding balanced neutral/semi-open base
//  - Early compact unit turn with extended left hand parallel to baseline
//  - Seamless fluid pendulum drop into STRAIGHT-ARM (~166° elbow) lag
//  - Iconic post-contact QUIET-EYE head lock staring at contact spot after impact
//  - Silky high over-shoulder classic finish with zero torso collapse
const FEDERER_FOREHAND: Pose3DKey[] = [
  {
    t: 0.0,
    phase: 'Split-Step Ready',
    pelvis: { x: 0.0, y: 0.51, z: 0.0 },
    pelvisYawDeg: 0,
    torsoYawDeg: 0,
    torsoPitchDeg: 7,
    torsoRollDeg: 0,
    headOffset: { x: 0.0, y: 0.38, z: 0.04 },
    gazeOffset: { x: 0.0, y: -0.02, z: 0.45 },
    lKnee: { x: -0.14, y: 0.28, z: 0.07 },
    rKnee: { x: 0.14, y: 0.28, z: 0.07 },
    lAnkle: { x: -0.17, y: 0.05, z: 0.0 },
    rAnkle: { x: 0.17, y: 0.05, z: 0.0 },
    rElbow: { x: 0.18, y: 0.62, z: 0.14 },
    rWrist: { x: 0.06, y: 0.65, z: 0.27 },
    lElbow: { x: -0.16, y: 0.63, z: 0.14 },
    lWrist: { x: -0.03, y: 0.66, z: 0.27 },
    racketDir: { x: -0.06, y: 0.84, z: 0.54 },
    racketFaceNormal: { x: 1, y: 0, z: 0 },
  },
  {
    t: 0.2,
    phase: 'Early Unit Turn',
    pelvis: { x: 0.02, y: 0.48, z: -0.02 },
    pelvisYawDeg: -38,
    torsoYawDeg: -74,
    torsoPitchDeg: 8,
    torsoRollDeg: -4,
    headOffset: { x: 0.0, y: 0.37, z: 0.05 },
    gazeOffset: { x: 0.18, y: -0.04, z: 0.42 },
    lKnee: { x: -0.15, y: 0.26, z: 0.12 },
    rKnee: { x: 0.19, y: 0.25, z: -0.06 },
    lAnkle: { x: -0.17, y: 0.05, z: 0.08 },
    rAnkle: { x: 0.21, y: 0.05, z: -0.1 },
    rElbow: { x: 0.24, y: 0.69, z: -0.14 },
    rWrist: { x: 0.26, y: 0.78, z: -0.24 },
    // Signature extended left arm parallel to baseline!
    lElbow: { x: 0.02, y: 0.72, z: 0.21 },
    lWrist: { x: 0.16, y: 0.72, z: 0.32 },
    racketDir: { x: 0.14, y: 0.88, z: -0.45 },
    racketFaceNormal: { x: 0.8, y: -0.2, z: 0.55 },
  },
  {
    t: 0.34,
    phase: 'Loaded Pendulum Loop',
    pelvis: { x: 0.03, y: 0.445, z: -0.03 },
    pelvisYawDeg: -42,
    torsoYawDeg: -86,
    torsoPitchDeg: 9,
    torsoRollDeg: -6,
    headOffset: { x: 0.0, y: 0.365, z: 0.05 },
    gazeOffset: { x: 0.22, y: -0.07, z: 0.4 },
    lKnee: { x: -0.16, y: 0.25, z: 0.15 },
    rKnee: { x: 0.21, y: 0.23, z: -0.06 },
    lAnkle: { x: -0.18, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.22, y: 0.05, z: -0.11 },
    rElbow: { x: 0.28, y: 0.58, z: -0.18 },
    rWrist: { x: 0.33, y: 0.48, z: -0.32 },
    lElbow: { x: 0.04, y: 0.69, z: 0.24 },
    lWrist: { x: 0.19, y: 0.68, z: 0.34 },
    racketDir: { x: 0.36, y: -0.35, z: -0.86 },
    racketFaceNormal: { x: 0.5, y: -0.75, z: 0.4 },
  },
  {
    t: 0.47,
    phase: 'Straight-Arm Racket Lag',
    pelvis: { x: 0.02, y: 0.47, z: 0.01 },
    pelvisYawDeg: -10,
    torsoYawDeg: -52,
    torsoPitchDeg: 8,
    torsoRollDeg: -3,
    headOffset: { x: 0.0, y: 0.37, z: 0.05 },
    gazeOffset: { x: 0.26, y: -0.1, z: 0.35 },
    lKnee: { x: -0.15, y: 0.265, z: 0.13 },
    rKnee: { x: 0.19, y: 0.25, z: -0.02 },
    lAnkle: { x: -0.18, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.21, y: 0.05, z: -0.09 },
    // Federer straight-arm extension begins! Elbow ~162° straight-arm lag
    rElbow: { x: 0.29, y: 0.59, z: -0.06 },
    rWrist: { x: 0.44, y: 0.48, z: -0.2 },
    // Left arm tucks gracefully toward chest to brake rotation
    lElbow: { x: -0.16, y: 0.65, z: 0.16 },
    lWrist: { x: -0.06, y: 0.67, z: 0.22 },
    // Dramatic laid-back wrist lag (butt cap leading forward!)
    racketDir: { x: 0.48, y: -0.32, z: -0.82 },
    racketFaceNormal: { x: 0.25, y: -0.5, z: 0.82 },
  },
  {
    t: 0.58,
    phase: 'Straight-Arm Contact · Quiet-Eye',
    pelvis: { x: 0.0, y: 0.515, z: 0.06 },
    pelvisYawDeg: 24,
    torsoYawDeg: 10,
    torsoPitchDeg: 6,
    torsoRollDeg: 3,
    // Iconic Federer Quiet-Eye: head frozen staring directly at contact spot!
    headOffset: { x: 0.01, y: 0.375, z: 0.06 },
    gazeOffset: { x: 0.45, y: -0.22, z: 0.29 },
    lKnee: { x: -0.14, y: 0.285, z: 0.12 },
    rKnee: { x: 0.17, y: 0.28, z: 0.02 },
    lAnkle: { x: -0.18, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.2, y: 0.065, z: -0.06 },
    // Unmistakable Federer straight hitting arm (~167°) well outside lead hip!
    rElbow: { x: 0.29, y: 0.67, z: 0.185 },
    rWrist: { x: 0.44, y: 0.58, z: 0.32 },
    lElbow: { x: -0.22, y: 0.63, z: 0.05 },
    lWrist: { x: -0.14, y: 0.68, z: 0.15 },
    // Racket perpendicular & driving slightly upward through ball
    racketDir: { x: 0.86, y: 0.16, z: 0.48 },
    racketFaceNormal: { x: -0.35, y: 0.12, z: 0.92 },
  },
  {
    t: 0.68,
    phase: 'Extended Drive · Head Still Locked',
    pelvis: { x: -0.01, y: 0.52, z: 0.08 },
    pelvisYawDeg: 40,
    torsoYawDeg: 38,
    torsoPitchDeg: 6,
    torsoRollDeg: 5,
    // Federer STILL looking at the contact point 100ms after impact!
    headOffset: { x: 0.01, y: 0.375, z: 0.06 },
    gazeOffset: { x: 0.38, y: -0.2, z: 0.3 },
    lKnee: { x: -0.14, y: 0.29, z: 0.12 },
    rKnee: { x: 0.16, y: 0.285, z: 0.05 },
    lAnkle: { x: -0.18, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.19, y: 0.075, z: -0.03 },
    rElbow: { x: 0.14, y: 0.72, z: 0.31 },
    rWrist: { x: 0.02, y: 0.82, z: 0.42 },
    lElbow: { x: -0.24, y: 0.64, z: -0.02 },
    lWrist: { x: -0.15, y: 0.71, z: 0.12 },
    racketDir: { x: -0.32, y: 0.72, z: 0.61 },
    racketFaceNormal: { x: 0.7, y: 0.2, z: 0.68 },
  },
  {
    t: 0.82,
    phase: 'Classic Over-Shoulder Wrap',
    pelvis: { x: -0.02, y: 0.515, z: 0.08 },
    pelvisYawDeg: 48,
    torsoYawDeg: 62,
    torsoPitchDeg: 5,
    torsoRollDeg: 4,
    headOffset: { x: 0.0, y: 0.38, z: 0.05 },
    gazeOffset: { x: 0.0, y: 0.0, z: 0.46 },
    lKnee: { x: -0.14, y: 0.285, z: 0.1 },
    rKnee: { x: 0.15, y: 0.28, z: 0.06 },
    lAnkle: { x: -0.17, y: 0.05, z: 0.09 },
    rAnkle: { x: 0.18, y: 0.06, z: 0.0 },
    rElbow: { x: -0.1, y: 0.78, z: 0.2 },
    rWrist: { x: -0.26, y: 0.78, z: 0.06 },
    lElbow: { x: -0.24, y: 0.65, z: 0.02 },
    lWrist: { x: -0.2, y: 0.76, z: 0.11 },
    racketDir: { x: -0.68, y: 0.22, z: -0.7 },
    racketFaceNormal: { x: 0.6, y: 0.5, z: -0.62 },
  },
  {
    t: 1.0,
    phase: 'Balanced Recovery',
    pelvis: { x: 0.0, y: 0.51, z: 0.0 },
    pelvisYawDeg: 0,
    torsoYawDeg: 0,
    torsoPitchDeg: 7,
    torsoRollDeg: 0,
    headOffset: { x: 0.0, y: 0.38, z: 0.04 },
    gazeOffset: { x: 0.0, y: -0.02, z: 0.45 },
    lKnee: { x: -0.14, y: 0.28, z: 0.07 },
    rKnee: { x: 0.14, y: 0.28, z: 0.07 },
    lAnkle: { x: -0.17, y: 0.05, z: 0.0 },
    rAnkle: { x: 0.17, y: 0.05, z: 0.0 },
    rElbow: { x: 0.18, y: 0.62, z: 0.14 },
    rWrist: { x: 0.06, y: 0.65, z: 0.27 },
    lElbow: { x: -0.16, y: 0.63, z: 0.14 },
    lWrist: { x: -0.03, y: 0.66, z: 0.27 },
    racketDir: { x: -0.06, y: 0.84, z: 0.54 },
    racketFaceNormal: { x: 1, y: 0, z: 0 },
  },
];

// ============================================================================
// 2. CARLOS ALCARAZ — EXPLOSIVE MODERN WHIP FOREHAND
// ============================================================================
const ALCARAZ_FOREHAND: Pose3DKey[] = [
  FEDERER_FOREHAND[0],
  {
    t: 0.22,
    phase: 'Explosive Open-Stance Turn',
    pelvis: { x: 0.04, y: 0.45, z: -0.02 },
    pelvisYawDeg: -34,
    torsoYawDeg: -82,
    torsoPitchDeg: 11,
    torsoRollDeg: -6,
    headOffset: { x: 0.01, y: 0.365, z: 0.06 },
    gazeOffset: { x: 0.2, y: -0.05, z: 0.4 },
    lKnee: { x: -0.2, y: 0.24, z: 0.08 },
    rKnee: { x: 0.24, y: 0.22, z: 0.02 },
    lAnkle: { x: -0.23, y: 0.05, z: 0.05 },
    rAnkle: { x: 0.26, y: 0.05, z: -0.04 },
    rElbow: { x: 0.26, y: 0.67, z: -0.12 },
    rWrist: { x: 0.3, y: 0.72, z: -0.2 },
    lElbow: { x: 0.03, y: 0.69, z: 0.2 },
    lWrist: { x: 0.16, y: 0.69, z: 0.28 },
    racketDir: { x: 0.24, y: 0.85, z: -0.47 },
    racketFaceNormal: { x: 0.85, y: -0.1, z: 0.5 },
  },
  {
    t: 0.38,
    phase: 'Deep Dynamic Squat & Lag Drop',
    pelvis: { x: 0.04, y: 0.415, z: -0.02 },
    pelvisYawDeg: -26,
    torsoYawDeg: -84,
    torsoPitchDeg: 12,
    torsoRollDeg: -8,
    headOffset: { x: 0.01, y: 0.36, z: 0.06 },
    gazeOffset: { x: 0.24, y: -0.08, z: 0.38 },
    lKnee: { x: -0.21, y: 0.22, z: 0.11 },
    rKnee: { x: 0.25, y: 0.20, z: 0.01 },
    lAnkle: { x: -0.24, y: 0.05, z: 0.06 },
    rAnkle: { x: 0.27, y: 0.05, z: -0.05 },
    // Modern semi-bent explosive slot
    rElbow: { x: 0.27, y: 0.53, z: -0.14 },
    rWrist: { x: 0.35, y: 0.42, z: -0.24 },
    lElbow: { x: -0.06, y: 0.66, z: 0.22 },
    lWrist: { x: 0.08, y: 0.66, z: 0.29 },
    racketDir: { x: 0.55, y: -0.52, z: -0.65 },
    racketFaceNormal: { x: 0.35, y: -0.78, z: 0.52 },
  },
  {
    t: 0.5,
    phase: 'Violent Wrist-Lag Whip Launch',
    pelvis: { x: 0.02, y: 0.49, z: 0.04 },
    pelvisYawDeg: 12,
    torsoYawDeg: -42,
    torsoPitchDeg: 10,
    torsoRollDeg: -2,
    headOffset: { x: 0.0, y: 0.37, z: 0.06 },
    gazeOffset: { x: 0.28, y: -0.09, z: 0.34 },
    lKnee: { x: -0.19, y: 0.275, z: 0.1 },
    rKnee: { x: 0.22, y: 0.265, z: 0.04 },
    lAnkle: { x: -0.23, y: 0.06, z: 0.06 },
    rAnkle: { x: 0.24, y: 0.075, z: -0.03 },
    rElbow: { x: 0.27, y: 0.56, z: 0.02 },
    rWrist: { x: 0.38, y: 0.46, z: -0.11 },
    lElbow: { x: -0.2, y: 0.64, z: 0.12 },
    lWrist: { x: -0.09, y: 0.67, z: 0.2 },
    racketDir: { x: 0.62, y: -0.42, z: -0.66 },
    racketFaceNormal: { x: 0.2, y: -0.55, z: 0.8 },
  },
  {
    t: 0.58,
    phase: 'Airborne Whip Impact',
    pelvis: { x: -0.01, y: 0.56, z: 0.09 },
    pelvisYawDeg: 38,
    torsoYawDeg: 22,
    torsoPitchDeg: 8,
    torsoRollDeg: 5,
    headOffset: { x: 0.0, y: 0.375, z: 0.06 },
    gazeOffset: { x: 0.36, y: -0.14, z: 0.32 },
    lKnee: { x: -0.17, y: 0.32, z: 0.11 },
    rKnee: { x: 0.18, y: 0.31, z: 0.08 },
    // Explosive launch — both heels lift dynamically off court!
    lAnkle: { x: -0.2, y: 0.10, z: 0.07 },
    rAnkle: { x: 0.2, y: 0.11, z: 0.02 },
    rElbow: { x: 0.24, y: 0.66, z: 0.18 },
    rWrist: { x: 0.36, y: 0.64, z: 0.33 },
    lElbow: { x: -0.24, y: 0.65, z: 0.02 },
    lWrist: { x: -0.15, y: 0.72, z: 0.12 },
    racketDir: { x: 0.78, y: 0.35, z: 0.52 },
    racketFaceNormal: { x: -0.4, y: 0.1, z: 0.9 },
  },
  {
    t: 0.74,
    phase: 'High Reverse-Wrap Whip Finish',
    pelvis: { x: -0.02, y: 0.53, z: 0.1 },
    pelvisYawDeg: 56,
    torsoYawDeg: 68,
    torsoPitchDeg: 6,
    torsoRollDeg: 7,
    headOffset: { x: 0.0, y: 0.375, z: 0.05 },
    gazeOffset: { x: 0.0, y: 0.02, z: 0.45 },
    lKnee: { x: -0.16, y: 0.29, z: 0.1 },
    rKnee: { x: 0.17, y: 0.28, z: 0.09 },
    lAnkle: { x: -0.19, y: 0.06, z: 0.07 },
    rAnkle: { x: 0.19, y: 0.06, z: 0.05 },
    rElbow: { x: -0.08, y: 0.85, z: 0.24 },
    rWrist: { x: -0.26, y: 0.92, z: 0.12 },
    lElbow: { x: -0.25, y: 0.66, z: -0.04 },
    lWrist: { x: -0.18, y: 0.76, z: 0.08 },
    racketDir: { x: -0.78, y: 0.45, z: -0.44 },
    racketFaceNormal: { x: 0.5, y: 0.65, z: -0.55 },
  },
  FEDERER_FOREHAND[7],
];

// ============================================================================
// 3. RAFAEL NADAL — DEEP SQUAT COIL & ICONIC BUGGY-WHIP LASSO FOREHAND
// ============================================================================
const NADAL_FOREHAND: Pose3DKey[] = [
  FEDERER_FOREHAND[0],
  {
    t: 0.24,
    phase: 'Heavy Squat & Extreme X-Factor',
    pelvis: { x: 0.03, y: 0.43, z: -0.03 },
    pelvisYawDeg: -36,
    torsoYawDeg: -92,
    torsoPitchDeg: 11,
    torsoRollDeg: -9,
    headOffset: { x: 0.0, y: 0.365, z: 0.05 },
    gazeOffset: { x: 0.2, y: -0.05, z: 0.4 },
    lKnee: { x: -0.21, y: 0.21, z: 0.12 },
    rKnee: { x: 0.25, y: 0.19, z: -0.03 },
    lAnkle: { x: -0.22, y: 0.05, z: 0.07 },
    rAnkle: { x: 0.25, y: 0.05, z: -0.08 },
    rElbow: { x: 0.28, y: 0.62, z: -0.16 },
    rWrist: { x: 0.35, y: 0.56, z: -0.28 },
    lElbow: { x: 0.04, y: 0.68, z: 0.22 },
    lWrist: { x: 0.19, y: 0.69, z: 0.31 },
    racketDir: { x: 0.3, y: 0.4, z: -0.86 },
    racketFaceNormal: { x: 0.7, y: -0.5, z: 0.5 },
  },
  {
    t: 0.42,
    phase: 'Ultra-Low Topspin Brush Drop',
    pelvis: { x: 0.03, y: 0.405, z: -0.02 },
    pelvisYawDeg: -18,
    torsoYawDeg: -82,
    torsoPitchDeg: 12,
    torsoRollDeg: -10,
    headOffset: { x: 0.0, y: 0.36, z: 0.05 },
    gazeOffset: { x: 0.24, y: -0.09, z: 0.38 },
    lKnee: { x: -0.21, y: 0.205, z: 0.12 },
    rKnee: { x: 0.25, y: 0.19, z: -0.01 },
    lAnkle: { x: -0.22, y: 0.05, z: 0.07 },
    rAnkle: { x: 0.25, y: 0.05, z: -0.07 },
    // Extended arm dropping VERY low to generate extreme vertical topspin brush!
    rElbow: { x: 0.3, y: 0.49, z: -0.12 },
    rWrist: { x: 0.42, y: 0.34, z: -0.2 },
    lElbow: { x: -0.12, y: 0.65, z: 0.16 },
    lWrist: { x: 0.02, y: 0.66, z: 0.24 },
    racketDir: { x: 0.46, y: -0.76, z: -0.45 },
    racketFaceNormal: { x: 0.2, y: -0.6, z: 0.77 },
  },
  {
    t: 0.58,
    phase: 'Steep Vertical Brush Contact',
    pelvis: { x: 0.0, y: 0.535, z: 0.06 },
    pelvisYawDeg: 32,
    torsoYawDeg: 18,
    torsoPitchDeg: 7,
    torsoRollDeg: 7,
    headOffset: { x: 0.0, y: 0.37, z: 0.05 },
    gazeOffset: { x: 0.34, y: -0.12, z: 0.34 },
    lKnee: { x: -0.18, y: 0.3, z: 0.11 },
    rKnee: { x: 0.2, y: 0.295, z: 0.04 },
    lAnkle: { x: -0.21, y: 0.07, z: 0.07 },
    rAnkle: { x: 0.22, y: 0.085, z: -0.03 },
    rElbow: { x: 0.27, y: 0.64, z: 0.16 },
    rWrist: { x: 0.39, y: 0.62, z: 0.3 },
    lElbow: { x: -0.23, y: 0.64, z: 0.04 },
    lWrist: { x: -0.13, y: 0.71, z: 0.14 },
    // Racket brushing steeply skyward!
    racketDir: { x: 0.58, y: 0.68, z: 0.45 },
    racketFaceNormal: { x: -0.25, y: 0.05, z: 0.96 },
  },
  {
    t: 0.76,
    phase: 'Signature Buggy-Whip Lasso Overhead!',
    pelvis: { x: -0.02, y: 0.525, z: 0.09 },
    pelvisYawDeg: 50,
    torsoYawDeg: 58,
    torsoPitchDeg: 5,
    torsoRollDeg: 10,
    headOffset: { x: -0.01, y: 0.375, z: 0.05 },
    gazeOffset: { x: 0.0, y: 0.02, z: 0.46 },
    lKnee: { x: -0.17, y: 0.29, z: 0.1 },
    rKnee: { x: 0.18, y: 0.285, z: 0.08 },
    lAnkle: { x: -0.2, y: 0.05, z: 0.08 },
    rAnkle: { x: 0.2, y: 0.06, z: 0.03 },
    // Iconic Nadal reverse lasso finish whipping straight UP over SAME-side head!
    rElbow: { x: 0.16, y: 0.91, z: 0.14 },
    rWrist: { x: 0.08, y: 1.07, z: 0.04 },
    lElbow: { x: -0.24, y: 0.65, z: -0.02 },
    lWrist: { x: -0.16, y: 0.74, z: 0.09 },
    racketDir: { x: -0.45, y: 0.58, z: -0.68 },
    racketFaceNormal: { x: 0.55, y: 0.65, z: -0.52 },
  },
  FEDERER_FOREHAND[7],
];

// ============================================================================
// 4. JUAN CARLOS FERRERO — CLASSICAL UPRIGHT-SPINE STRUCTURAL FOREHAND
// ============================================================================
const FERRERO_FOREHAND: Pose3DKey[] = [
  FEDERER_FOREHAND[0],
  {
    t: 0.25,
    phase: 'Disciplined Classical Unit Turn',
    pelvis: { x: 0.02, y: 0.465, z: -0.02 },
    pelvisYawDeg: -40,
    torsoYawDeg: -78,
    torsoPitchDeg: 6,
    torsoRollDeg: -3,
    headOffset: { x: 0.0, y: 0.375, z: 0.04 },
    gazeOffset: { x: 0.18, y: -0.04, z: 0.42 },
    lKnee: { x: -0.17, y: 0.255, z: 0.13 },
    rKnee: { x: 0.2, y: 0.245, z: -0.07 },
    lAnkle: { x: -0.19, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.22, y: 0.05, z: -0.1 },
    rElbow: { x: 0.25, y: 0.64, z: -0.14 },
    rWrist: { x: 0.28, y: 0.7, z: -0.25 },
    lElbow: { x: 0.02, y: 0.7, z: 0.21 },
    lWrist: { x: 0.15, y: 0.7, z: 0.3 },
    racketDir: { x: 0.18, y: 0.86, z: -0.47 },
    racketFaceNormal: { x: 0.82, y: -0.15, z: 0.55 },
  },
  {
    t: 0.44,
    phase: 'Grounded Weight-Transfer Slot',
    pelvis: { x: 0.01, y: 0.46, z: 0.02 },
    pelvisYawDeg: -14,
    torsoYawDeg: -56,
    torsoPitchDeg: 6,
    torsoRollDeg: -2,
    headOffset: { x: 0.0, y: 0.375, z: 0.04 },
    gazeOffset: { x: 0.24, y: -0.07, z: 0.38 },
    lKnee: { x: -0.17, y: 0.26, z: 0.14 },
    rKnee: { x: 0.2, y: 0.25, z: -0.03 },
    lAnkle: { x: -0.19, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.22, y: 0.05, z: -0.09 },
    rElbow: { x: 0.26, y: 0.55, z: -0.08 },
    rWrist: { x: 0.35, y: 0.46, z: -0.2 },
    lElbow: { x: -0.14, y: 0.65, z: 0.16 },
    lWrist: { x: -0.04, y: 0.67, z: 0.24 },
    racketDir: { x: 0.46, y: -0.34, z: -0.82 },
    racketFaceNormal: { x: 0.3, y: -0.55, z: 0.78 },
  },
  {
    t: 0.58,
    phase: 'Upright-Axis Structured Contact',
    pelvis: { x: 0.0, y: 0.505, z: 0.07 },
    pelvisYawDeg: 26,
    torsoYawDeg: 14,
    torsoPitchDeg: 5,
    torsoRollDeg: 2,
    headOffset: { x: 0.0, y: 0.38, z: 0.04 },
    gazeOffset: { x: 0.35, y: -0.14, z: 0.34 },
    lKnee: { x: -0.16, y: 0.28, z: 0.14 },
    rKnee: { x: 0.18, y: 0.275, z: 0.02 },
    lAnkle: { x: -0.19, y: 0.05, z: 0.11 },
    rAnkle: { x: 0.21, y: 0.055, z: -0.06 },
    rElbow: { x: 0.24, y: 0.62, z: 0.15 },
    rWrist: { x: 0.36, y: 0.59, z: 0.3 },
    lElbow: { x: -0.22, y: 0.63, z: 0.05 },
    lWrist: { x: -0.13, y: 0.69, z: 0.14 },
    racketDir: { x: 0.82, y: 0.22, z: 0.52 },
    racketFaceNormal: { x: -0.35, y: 0.12, z: 0.92 },
  },
  {
    t: 0.78,
    phase: 'Balanced High-Shoulder Finish',
    pelvis: { x: -0.01, y: 0.51, z: 0.09 },
    pelvisYawDeg: 46,
    torsoYawDeg: 58,
    torsoPitchDeg: 5,
    torsoRollDeg: 3,
    headOffset: { x: 0.0, y: 0.38, z: 0.04 },
    gazeOffset: { x: 0.0, y: 0.0, z: 0.45 },
    lKnee: { x: -0.16, y: 0.285, z: 0.12 },
    rKnee: { x: 0.17, y: 0.28, z: 0.06 },
    lAnkle: { x: -0.19, y: 0.05, z: 0.1 },
    rAnkle: { x: 0.2, y: 0.055, z: 0.0 },
    rElbow: { x: -0.09, y: 0.77, z: 0.21 },
    rWrist: { x: -0.24, y: 0.81, z: 0.08 },
    lElbow: { x: -0.23, y: 0.65, z: 0.0 },
    lWrist: { x: -0.18, y: 0.74, z: 0.1 },
    racketDir: { x: -0.68, y: 0.28, z: -0.68 },
    racketFaceNormal: { x: 0.58, y: 0.5, z: -0.64 },
  },
  FEDERER_FOREHAND[7],
];

// ============================================================================
// SERVE RIGS (Federer Iconic Platform Stance vs. Dynamic Pinpoint Variations)
// ============================================================================
function buildServeKeys(coachId: ProCoachId): Pose3DKey[] {
  const isPlatform = coachId === 'federer';
  const kneeDrop = coachId === 'alcaraz' || coachId === 'nadal' ? 0.41 : 0.435;
  const jumpApex = coachId === 'alcaraz' ? 0.65 : coachId === 'federer' ? 0.61 : 0.62;
  const shoulderTiltTrophy = coachId === 'federer' ? -28 : coachId === 'nadal' ? -32 : -29;

  return [
    {
      t: 0.0,
      phase: 'Serve Setup & Weight Rock',
      pelvis: { x: 0.0, y: 0.51, z: -0.04 },
      pelvisYawDeg: -52,
      torsoYawDeg: -60,
      torsoPitchDeg: 4,
      torsoRollDeg: -2,
      headOffset: { x: 0.0, y: 0.38, z: 0.03 },
      gazeOffset: { x: 0.0, y: 0.02, z: 0.46 },
      lKnee: { x: -0.08, y: 0.28, z: 0.11 },
      rKnee: { x: 0.14, y: 0.28, z: -0.11 },
      lAnkle: { x: -0.09, y: 0.05, z: 0.12 },
      rAnkle: { x: 0.15, y: 0.05, z: -0.12 },
      rElbow: { x: 0.16, y: 0.62, z: 0.08 },
      rWrist: { x: 0.05, y: 0.63, z: 0.2 },
      lElbow: { x: -0.12, y: 0.63, z: 0.14 },
      lWrist: { x: -0.02, y: 0.64, z: 0.24 },
      racketDir: { x: -0.15, y: 0.52, z: 0.84 },
      racketFaceNormal: { x: 0.9, y: 0.2, z: 0.38 },
    },
    {
      t: 0.34,
      phase: isPlatform ? 'Platform Trophy Pose' : 'Pinpoint Trophy Load',
      pelvis: { x: 0.02, y: kneeDrop, z: 0.02 },
      pelvisYawDeg: -58,
      torsoYawDeg: -82,
      torsoPitchDeg: -4,
      torsoRollDeg: shoulderTiltTrophy,
      headOffset: { x: -0.01, y: 0.37, z: 0.04 },
      gazeOffset: { x: -0.05, y: 0.45, z: 0.16 },
      lKnee: { x: -0.12, y: 0.23, z: 0.19 },
      rKnee: { x: isPlatform ? 0.14 : 0.03, y: 0.22, z: isPlatform ? -0.03 : 0.08 },
      lAnkle: { x: -0.1, y: 0.05, z: 0.12 },
      // Federer's unmistakable Platform stance keeps back foot anchored!
      rAnkle: { x: isPlatform ? 0.15 : 0.02, y: 0.05, z: isPlatform ? -0.11 : 0.04 },
      rElbow: { x: 0.26, y: 0.67, z: -0.1 },
      rWrist: { x: 0.29, y: 0.81, z: -0.12 },
      // Relaxed straight toss arm pointing skyward
      lElbow: { x: -0.12, y: 0.88, z: 0.16 },
      lWrist: { x: -0.14, y: 1.08, z: 0.22 },
      racketDir: { x: 0.05, y: 0.96, z: -0.28 },
      racketFaceNormal: { x: 0.92, y: 0.1, z: 0.38 },
    },
    {
      t: 0.49,
      phase: 'Deep Racket Drop & Leg Thrust',
      pelvis: { x: 0.0, y: 0.53, z: 0.09 },
      pelvisYawDeg: -16,
      torsoYawDeg: -48,
      torsoPitchDeg: -2,
      torsoRollDeg: -16,
      headOffset: { x: 0.0, y: 0.375, z: 0.04 },
      gazeOffset: { x: 0.0, y: 0.46, z: 0.18 },
      lKnee: { x: -0.09, y: 0.31, z: 0.17 },
      rKnee: { x: 0.1, y: 0.29, z: 0.03 },
      lAnkle: { x: -0.09, y: 0.09, z: 0.13 },
      rAnkle: { x: 0.11, y: 0.08, z: -0.04 },
      rElbow: { x: 0.24, y: 0.88, z: -0.04 },
      rWrist: { x: 0.14, y: 0.78, z: -0.18 },
      lElbow: { x: -0.16, y: 0.72, z: 0.14 },
      lWrist: { x: -0.08, y: 0.68, z: 0.18 },
      // Racket head drops straight down behind the spine!
      racketDir: { x: -0.12, y: -0.94, z: -0.32 },
      racketFaceNormal: { x: 0.88, y: -0.2, z: 0.42 },
    },
    {
      t: 0.6,
      phase: 'Full Overhead Pronation Contact',
      pelvis: { x: -0.02, y: jumpApex, z: 0.18 },
      pelvisYawDeg: 18,
      torsoYawDeg: 16,
      torsoPitchDeg: 6,
      torsoRollDeg: 18,
      headOffset: { x: -0.01, y: 0.37, z: 0.05 },
      gazeOffset: { x: 0.02, y: 0.44, z: 0.22 },
      lKnee: { x: -0.07, y: 0.39, z: 0.21 },
      rKnee: { x: 0.08, y: 0.38, z: 0.1 },
      lAnkle: { x: -0.07, y: 0.17, z: 0.18 },
      rAnkle: { x: 0.09, y: 0.16, z: 0.04 },
      // Full straight-arm reach overhead (~170° elbow)
      rElbow: { x: 0.09, y: 1.12, z: 0.19 },
      rWrist: { x: 0.03, y: 1.29, z: 0.24 },
      lElbow: { x: -0.18, y: 0.78, z: 0.08 },
      lWrist: { x: -0.1, y: 0.74, z: 0.16 },
      racketDir: { x: -0.08, y: 0.94, z: 0.32 },
      racketFaceNormal: { x: 0.1, y: -0.22, z: 0.97 },
    },
    {
      t: 0.82,
      phase: 'Balanced Court-Inside Landing',
      pelvis: { x: -0.03, y: 0.49, z: 0.24 },
      pelvisYawDeg: 36,
      torsoYawDeg: 44,
      torsoPitchDeg: 10,
      torsoRollDeg: 6,
      headOffset: { x: 0.0, y: 0.37, z: 0.06 },
      gazeOffset: { x: 0.0, y: -0.04, z: 0.46 },
      lKnee: { x: -0.11, y: 0.265, z: 0.28 },
      rKnee: { x: 0.16, y: 0.31, z: 0.02 },
      lAnkle: { x: -0.1, y: 0.05, z: 0.26 },
      // Classic single-leg landing with rear leg kicking up for balance
      rAnkle: { x: 0.22, y: 0.16, z: -0.12 },
      rElbow: { x: -0.14, y: 0.67, z: 0.22 },
      rWrist: { x: -0.25, y: 0.56, z: 0.16 },
      lElbow: { x: -0.22, y: 0.66, z: 0.04 },
      lWrist: { x: -0.16, y: 0.69, z: 0.14 },
      racketDir: { x: -0.62, y: -0.58, z: -0.52 },
      racketFaceNormal: { x: 0.65, y: -0.45, z: 0.61 },
    },
    {
      t: 1.0,
      phase: 'Recovery Split',
      pelvis: { x: 0.0, y: 0.51, z: 0.0 },
      pelvisYawDeg: 0,
      torsoYawDeg: 0,
      torsoPitchDeg: 7,
      torsoRollDeg: 0,
      headOffset: { x: 0.0, y: 0.38, z: 0.04 },
      gazeOffset: { x: 0.0, y: -0.02, z: 0.45 },
      lKnee: { x: -0.14, y: 0.28, z: 0.07 },
      rKnee: { x: 0.14, y: 0.28, z: 0.07 },
      lAnkle: { x: -0.17, y: 0.05, z: 0.0 },
      rAnkle: { x: 0.17, y: 0.05, z: 0.0 },
      rElbow: { x: 0.18, y: 0.62, z: 0.14 },
      rWrist: { x: 0.06, y: 0.65, z: 0.27 },
      lElbow: { x: -0.16, y: 0.63, z: 0.14 },
      lWrist: { x: -0.03, y: 0.66, z: 0.27 },
      racketDir: { x: -0.06, y: 0.84, z: 0.54 },
      racketFaceNormal: { x: 1, y: 0, z: 0 },
    },
  ];
}

// ============================================================================
// BACKHAND RIGS (Federer Iconic 1-Handed Backhand vs. 2-Handed for Alcaraz/Nadal/Ferrero)
// ============================================================================
function buildBackhandKeys(coachId: ProCoachId): Pose3DKey[] {
  const isOneHanded = coachId === 'federer';
  return [
    FEDERER_FOREHAND[0],
    {
      t: 0.26,
      phase: isOneHanded ? 'Sideways 1HBH Shoulder Coil' : 'Compact 2HBH Unit Turn',
      pelvis: { x: -0.02, y: 0.455, z: -0.01 },
      pelvisYawDeg: 46,
      torsoYawDeg: isOneHanded ? 102 : 84,
      torsoPitchDeg: 9,
      torsoRollDeg: 5,
      headOffset: { x: 0.0, y: 0.37, z: 0.04 },
      gazeOffset: { x: -0.22, y: -0.06, z: 0.4 },
      lKnee: { x: -0.2, y: 0.24, z: -0.06 },
      rKnee: { x: 0.16, y: 0.245, z: 0.14 },
      lAnkle: { x: -0.21, y: 0.05, z: -0.1 },
      rAnkle: { x: 0.17, y: 0.05, z: 0.12 },
      rElbow: { x: -0.12, y: 0.62, z: -0.04 },
      rWrist: { x: -0.26, y: 0.58, z: -0.2 },
      lElbow: { x: -0.26, y: 0.62, z: -0.14 },
      lWrist: { x: -0.28, y: 0.62, z: -0.24 },
      racketDir: { x: -0.45, y: 0.52, z: -0.72 },
      racketFaceNormal: { x: -0.75, y: -0.2, z: 0.62 },
    },
    {
      t: 0.44,
      phase: 'Low Backhand Slot',
      pelvis: { x: -0.01, y: 0.44, z: 0.02 },
      pelvisYawDeg: 40,
      torsoYawDeg: isOneHanded ? 94 : 70,
      torsoPitchDeg: 9,
      torsoRollDeg: 5,
      headOffset: { x: 0.0, y: 0.365, z: 0.05 },
      gazeOffset: { x: -0.26, y: -0.1, z: 0.38 },
      lKnee: { x: -0.2, y: 0.235, z: -0.04 },
      rKnee: { x: 0.17, y: 0.24, z: 0.16 },
      lAnkle: { x: -0.21, y: 0.05, z: -0.09 },
      rAnkle: { x: 0.18, y: 0.05, z: 0.14 },
      rElbow: { x: -0.16, y: 0.51, z: -0.02 },
      rWrist: { x: -0.32, y: 0.44, z: -0.16 },
      lElbow: { x: -0.27, y: 0.52, z: -0.12 },
      lWrist: { x: -0.33, y: 0.46, z: -0.19 },
      racketDir: { x: -0.52, y: -0.35, z: -0.78 },
      racketFaceNormal: { x: -0.4, y: -0.5, z: 0.77 },
    },
    {
      t: 0.58,
      phase: isOneHanded ? '1HBH Straight Extension · Quiet-Eye' : 'Two-Handed Drive Contact',
      pelvis: { x: 0.01, y: 0.505, z: 0.08 },
      pelvisYawDeg: isOneHanded ? 28 : -16,
      torsoYawDeg: isOneHanded ? 44 : -4,
      torsoPitchDeg: 6,
      torsoRollDeg: -2,
      headOffset: { x: 0.0, y: 0.375, z: 0.05 },
      gazeOffset: { x: -0.36, y: -0.16, z: 0.32 },
      lKnee: { x: -0.17, y: 0.275, z: 0.0 },
      rKnee: { x: 0.16, y: 0.28, z: 0.16 },
      lAnkle: { x: -0.19, y: 0.055, z: -0.05 },
      rAnkle: { x: 0.18, y: 0.05, z: 0.14 },
      rElbow: { x: -0.18, y: 0.63, z: 0.22 },
      rWrist: { x: -0.33, y: 0.62, z: 0.38 },
      // Federer's iconic left-arm backward counterbalance wing on 1HBH!
      lElbow: isOneHanded ? { x: -0.08, y: 0.66, z: -0.18 } : { x: -0.28, y: 0.61, z: 0.18 },
      lWrist: isOneHanded ? { x: -0.02, y: 0.63, z: -0.34 } : { x: -0.33, y: 0.64, z: 0.34 },
      racketDir: { x: -0.82, y: 0.24, z: 0.52 },
      racketFaceNormal: { x: 0.35, y: 0.1, z: 0.93 },
    },
    {
      t: 0.8,
      phase: isOneHanded ? 'Skyward 1HBH Wingspan Finish' : 'High Two-Handed Wrap Finish',
      pelvis: { x: 0.02, y: 0.52, z: 0.1 },
      pelvisYawDeg: isOneHanded ? 16 : -44,
      torsoYawDeg: isOneHanded ? 18 : -54,
      torsoPitchDeg: 4,
      torsoRollDeg: -5,
      headOffset: { x: 0.0, y: 0.38, z: 0.04 },
      gazeOffset: { x: 0.0, y: 0.0, z: 0.45 },
      lKnee: { x: -0.15, y: 0.285, z: 0.04 },
      rKnee: { x: 0.16, y: 0.29, z: 0.15 },
      lAnkle: { x: -0.17, y: 0.06, z: -0.01 },
      rAnkle: { x: 0.18, y: 0.05, z: 0.13 },
      rElbow: isOneHanded ? { x: 0.22, y: 0.86, z: 0.22 } : { x: 0.14, y: 0.82, z: 0.16 },
      rWrist: isOneHanded ? { x: 0.36, y: 1.02, z: 0.14 } : { x: 0.24, y: 0.88, z: 0.06 },
      lElbow: isOneHanded ? { x: -0.24, y: 0.62, z: -0.24 } : { x: 0.04, y: 0.78, z: 0.24 },
      lWrist: isOneHanded ? { x: -0.34, y: 0.58, z: -0.38 } : { x: 0.2, y: 0.88, z: 0.1 },
      racketDir: isOneHanded ? { x: 0.52, y: 0.78, z: -0.34 } : { x: 0.64, y: 0.35, z: -0.68 },
      racketFaceNormal: { x: -0.5, y: 0.5, z: -0.7 },
    },
    FEDERER_FOREHAND[7],
  ];
}

// ============================================================================
// VOLLEY RIG (Compact Punching Net Mechanics)
// ============================================================================
function buildVolleyKeys(coachId: ProCoachId): Pose3DKey[] {
  const lowCrouch = coachId === 'nadal' || coachId === 'alcaraz' ? 0.43 : 0.455;
  return [
    FEDERER_FOREHAND[0],
    {
      t: 0.3,
      phase: 'Compact Continental Turn',
      pelvis: { x: 0.01, y: lowCrouch, z: 0.02 },
      pelvisYawDeg: -22,
      torsoYawDeg: -38,
      torsoPitchDeg: 11,
      torsoRollDeg: -2,
      headOffset: { x: 0.0, y: 0.365, z: 0.06 },
      gazeOffset: { x: 0.14, y: -0.04, z: 0.42 },
      lKnee: { x: -0.17, y: 0.24, z: 0.12 },
      rKnee: { x: 0.19, y: 0.24, z: 0.02 },
      lAnkle: { x: -0.19, y: 0.05, z: 0.08 },
      rAnkle: { x: 0.2, y: 0.05, z: -0.04 },
      rElbow: { x: 0.22, y: 0.62, z: 0.1 },
      rWrist: { x: 0.29, y: 0.68, z: 0.18 },
      lElbow: { x: -0.14, y: 0.64, z: 0.16 },
      lWrist: { x: -0.02, y: 0.67, z: 0.24 },
      racketDir: { x: 0.22, y: 0.85, z: 0.48 },
      racketFaceNormal: { x: -0.2, y: 0.3, z: 0.93 },
    },
    {
      t: 0.58,
      phase: 'Crisp Front-of-Body Volley Punch',
      pelvis: { x: 0.0, y: lowCrouch + 0.01, z: 0.12 },
      pelvisYawDeg: 8,
      torsoYawDeg: 4,
      torsoPitchDeg: 12,
      torsoRollDeg: 2,
      headOffset: { x: 0.0, y: 0.365, z: 0.07 },
      gazeOffset: { x: 0.22, y: -0.08, z: 0.4 },
      lKnee: { x: -0.16, y: 0.245, z: 0.2 },
      rKnee: { x: 0.17, y: 0.25, z: 0.04 },
      lAnkle: { x: -0.18, y: 0.05, z: 0.18 },
      rAnkle: { x: 0.19, y: 0.055, z: -0.02 },
      rElbow: { x: 0.21, y: 0.6, z: 0.24 },
      rWrist: { x: 0.28, y: 0.63, z: 0.38 },
      lElbow: { x: -0.2, y: 0.63, z: 0.06 },
      lWrist: { x: -0.16, y: 0.66, z: 0.0 },
      racketDir: { x: 0.44, y: 0.62, z: 0.65 },
      racketFaceNormal: { x: -0.15, y: 0.28, z: 0.95 },
    },
    {
      t: 0.8,
      phase: 'Quiet Compact Volley Finish',
      pelvis: { x: 0.0, y: lowCrouch + 0.02, z: 0.14 },
      pelvisYawDeg: 14,
      torsoYawDeg: 12,
      torsoPitchDeg: 11,
      torsoRollDeg: 2,
      headOffset: { x: 0.0, y: 0.365, z: 0.07 },
      gazeOffset: { x: 0.1, y: -0.05, z: 0.44 },
      lKnee: { x: -0.16, y: 0.25, z: 0.2 },
      rKnee: { x: 0.17, y: 0.255, z: 0.06 },
      lAnkle: { x: -0.18, y: 0.05, z: 0.18 },
      rAnkle: { x: 0.19, y: 0.055, z: 0.0 },
      rElbow: { x: 0.14, y: 0.59, z: 0.28 },
      rWrist: { x: 0.15, y: 0.59, z: 0.42 },
      lElbow: { x: -0.19, y: 0.63, z: 0.08 },
      lWrist: { x: -0.12, y: 0.66, z: 0.12 },
      racketDir: { x: 0.12, y: 0.52, z: 0.85 },
      racketFaceNormal: { x: -0.1, y: 0.3, z: 0.95 },
    },
    FEDERER_FOREHAND[7],
  ];
}

function getPoseKeys(coachId: ProCoachId, strokeType: StrokeType): Pose3DKey[] {
  if (strokeType === 'serve') return buildServeKeys(coachId);
  if (strokeType === 'backhand') return buildBackhandKeys(coachId);
  if (strokeType === 'volley') return buildVolleyKeys(coachId);
  if (coachId === 'federer') return FEDERER_FOREHAND;
  if (coachId === 'alcaraz') return ALCARAZ_FOREHAND;
  if (coachId === 'nadal') return NADAL_FOREHAND;
  return FERRERO_FOREHAND;
}

/**
 * Estimates camera viewing angle, ground baseline, player position, scale,
 * and stroke phase timestamps directly from the tracked video frames so the
 * Pro Ghost & 4-Coach Swing Paths register onto the player at the exact same angle!
 */
export function estimateCameraRegistration(
  frames: FrameKinematics[],
  phases: StrokePhaseMarker[],
  durationSec: number,
  handedness: Handedness
): CameraRegistration {
  const safeDur = Math.max(0.4, durationSec || 2.8);
  const loadPhase = phases.find((p) => p.id === 'load')?.timeSec ?? safeDur * 0.28;
  const impactPhase = phases.find((p) => p.id === 'impact')?.timeSec ?? safeDur * 0.58;
  const finishPhase = phases.find((p) => p.id === 'finish')?.timeSec ?? safeDur * 0.8;

  if (!frames || frames.length === 0) {
    return {
      anchorX: 0.48,
      groundY: 0.885,
      bodyHeight: 0.66,
      autoAzimuthDeg: 22,
      cameraPitchDeg: 10,
      loadTimeSec: loadPhase,
      impactTimeSec: impactPhase,
      finishTimeSec: finishPhase,
      durationSec: safeDur,
      swingDirX: handedness === 'right' ? -1 : 1,
    };
  }

  // Median foot anchor & body height across tracked frames for rock-steady ground registration
  const footXs: number[] = [];
  const footYs: number[] = [];
  const heights: number[] = [];
  const zShoulderDiffs: number[] = [];

  for (const f of frames) {
    const lms = f.landmarks;
    if (!lms || lms.length < 29) continue;
    const la = lms[LM.LEFT_ANKLE];
    const ra = lms[LM.RIGHT_ANKLE];
    const nose = lms[LM.NOSE];
    const ls = lms[LM.LEFT_SHOULDER];
    const rs = lms[LM.RIGHT_SHOULDER];
    if (!la || !ra || !nose || !ls || !rs) continue;

    footXs.push((la.x + ra.x) / 2);
    footYs.push(Math.max(la.y, ra.y) + 0.025);
    const h = Math.max(la.y, ra.y) - nose.y + 0.075;
    if (h > 0.16 && h < 0.95) heights.push(h);
    zShoulderDiffs.push((rs.z ?? 0) - (ls.z ?? 0));
  }

  const med = (arr: number[], fb: number) => {
    if (arr.length === 0) return fb;
    const s = [...arr].sort((a, b) => a - b);
    return s[Math.floor(s.length / 2)];
  };

  const anchorX = med(footXs, 0.48);
  const groundY = Math.min(0.95, Math.max(0.55, med(footYs, 0.885)));
  const bodyHeight = Math.min(0.84, Math.max(0.32, med(heights, 0.65)));

  // Detect camera viewing angle from where the player's hitting wrist moves between Load and Impact!
  const findClosest = (tSec: number) => {
    let best = frames[0];
    let bestD = Math.abs(best.timeSec - tSec);
    for (const f of frames) {
      const d = Math.abs(f.timeSec - tSec);
      if (d < bestD) {
        best = f;
        bestD = d;
      }
    }
    return best;
  };

  const loadF = findClosest(loadPhase);
  const impactF = findClosest(impactPhase);

  // Measure horizontal swing travel on screen (from load wrist -> impact wrist)
  const wristDx = impactF.domWrist.x - loadF.domWrist.x;
  const swingDirX = wristDx <= 0 ? -1 : 1;

  // Estimate camera viewing yaw around player's vertical Y axis:
  //  - 0° = camera directly in front of player (looking from net back toward player; player's right hand is on LEFT of screen unless mirrored, wait: in broadcast behind-player view 180° has right hand on RIGHT of screen!)
  // Let's align convention cleanly:
  //  - In our camera projection (below):
  //    screenX = anchorX + (rotX * scaleX)
  //    At azimuth = 0°: player's +X (right hand) projects to +screenX (RIGHT side of screen, like behind-baseline broadcast or court-facing viewer matching our demo clips where RH wrist loads on right x=0.67 and swings toward left x=0.37!).
  //    At azimuth = +90°: side-on view from player's right!
  //    At azimuth = -90°: side-on view from player's left!
  const loadLS = loadF.landmarks[LM.LEFT_SHOULDER];
  const loadRS = loadF.landmarks[LM.RIGHT_SHOULDER];
  let autoAzimuthDeg = 20;

  if (loadLS && loadRS) {
    // Check whether player's right shoulder is on the right side of the image or left side
    const rightOnRight = loadRS.x >= loadLS.x;
    const isRightHanded = handedness === 'right';
    const shoulderSpanX = Math.abs(loadRS.x - loadLS.x);
    const torsoH = Math.max(0.08, Math.abs(loadF.hipCenter.y - (loadLS.y + loadRS.y) / 2));
    const widthRatio = shoulderSpanX / torsoH; // ~0.55 front/back view, ~0.22 side-on view

    if (widthRatio < 0.34) {
      // Side-on camera angle! Determine which side the player is facing based on wrist sweep direction
      autoAzimuthDeg = wristDx < 0 ? 72 : -72;
    } else if (rightOnRight) {
      // Behind-baseline / broadcast court angle (right shoulder on right side of frame, swinging right->left)
      autoAzimuthDeg = isRightHanded ? (wristDx < -0.05 ? 24 : -18) : -24;
    } else {
      // Front-of-net camera angle (player facing camera, right shoulder on left side of frame)
      autoAzimuthDeg = isRightHanded ? 158 : -158;
    }
  }

  return {
    anchorX,
    groundY,
    bodyHeight,
    autoAzimuthDeg,
    cameraPitchDeg: 10,
    loadTimeSec: loadPhase,
    impactTimeSec: impactPhase,
    finishTimeSec: finishPhase,
    durationSec: safeDur,
    swingDirX,
  };
}

/**
 * Piecewise time-warping so the Pro Ghost hits Unit Turn / Load, Impact, and Finish
 * at the EXACT same video frames as the player in the video!
 */
export function warpVideoTimeToStrokeProgress(
  videoTimeSec: number,
  reg: CameraRegistration
): number {
  const dur = Math.max(0.2, reg.durationSec);
  const t = Math.max(0, Math.min(dur, videoTimeSec));

  // Ensure strictly monotonic phase anchor timestamps
  const tLoad = Math.max(0.05 * dur, Math.min(0.48 * dur, reg.loadTimeSec));
  const tImpact = Math.max(tLoad + 0.08 * dur, Math.min(0.82 * dur, reg.impactTimeSec));
  const tFinish = Math.max(tImpact + 0.06 * dur, Math.min(0.96 * dur, reg.finishTimeSec));

  // Canonical progress anchors matching our 3D keyframe rigs:
  // Load = 0.34, Impact = 0.58, Finish = 0.80
  if (t <= tLoad) {
    return (t / Math.max(0.01, tLoad)) * 0.34;
  }
  if (t <= tImpact) {
    return 0.34 + ((t - tLoad) / Math.max(0.01, tImpact - tLoad)) * (0.58 - 0.34);
  }
  if (t <= tFinish) {
    return 0.58 + ((t - tImpact) / Math.max(0.01, tFinish - tImpact)) * (0.8 - 0.58);
  }
  return 0.8 + ((t - tFinish) / Math.max(0.01, dur - tFinish)) * (1.0 - 0.8);
}

/** Projects a 3D player-local point into normalized canvas coordinates matching the clip's camera angle */
function project3DToCanvas(
  pt: Vec3,
  reg: CameraRegistration,
  azimuthDeg: number,
  mirrorLeftHand: boolean
): ProjectedPoint {
  // Mirror X for left-handed player match
  const px = mirrorLeftHand ? -pt.x : pt.x;
  const py = pt.y;
  const pz = pt.z;

  const yaw = degToRad(azimuthDeg);
  const pitch = degToRad(reg.cameraPitchDeg);

  // Rotate around vertical Y axis by camera azimuth
  const rx = px * Math.cos(yaw) - pz * Math.sin(yaw);
  const rz = px * Math.sin(yaw) + pz * Math.cos(yaw);

  // Mild broadcast elevation pitch tilt around X axis
  const ry = py * Math.cos(pitch) - rz * Math.sin(pitch);
  const depth = py * Math.sin(pitch) + rz * Math.cos(pitch);

  // Subtle perspective foreshortening (natural broadcast lens ~85mm)
  const persp = 1 / (1 - depth * 0.16);
  // Canvas aspect ratio is 16:9 -> scale X by 9/16 relative to Y so proportions never stretch!
  const aspectCorrection = 9 / 16;

  return {
    x: reg.anchorX + rx * reg.bodyHeight * aspectCorrection * persp,
    y: reg.groundY - ry * reg.bodyHeight * persp,
    z: depth,
  };
}

/** Analytical 3D 2-bone IK solver keeping exact constant anatomical human limb lengths */
function solveTwoBoneIK(
  root: Vec3,
  target: Vec3,
  poleHint: Vec3,
  len1: number,
  len2: number
): { mid: Vec3; end: Vec3 } {
  const dx = target.x - root.x;
  const dy = target.y - root.y;
  const dz = target.z - root.z;
  const rawDist = Math.hypot(dx, dy, dz);
  const dir: Vec3 =
    rawDist > 1e-5 ? { x: dx / rawDist, y: dy / rawDist, z: dz / rawDist } : { x: 0, y: -1, z: 0 };

  const minReach = Math.abs(len1 - len2) + 0.035;
  const maxReach = (len1 + len2) * 0.996;
  const dist = Math.max(minReach, Math.min(maxReach, rawDist));

  const end: Vec3 = {
    x: root.x + dir.x * dist,
    y: root.y + dir.y * dist,
    z: root.z + dir.z * dist,
  };

  // Pole direction perpendicular to root->end axis
  const px = poleHint.x - root.x;
  const py = poleHint.y - root.y;
  const pz = poleHint.z - root.z;
  const proj = px * dir.x + py * dir.y + pz * dir.z;
  let bx = px - dir.x * proj;
  let by = py - dir.y * proj;
  let bz = pz - dir.z * proj;
  let bLen = Math.hypot(bx, by, bz);
  if (bLen < 1e-4) {
    // Fallback bend axis perpendicular to dir
    const fb = cross3(dir, Math.abs(dir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 });
    bx = fb.x;
    by = fb.y;
    bz = fb.z;
    bLen = Math.hypot(bx, by, bz) || 1;
  }
  bx /= bLen;
  by /= bLen;
  bz /= bLen;

  // Law of cosines for exact mid joint placement
  const cosA = Math.max(-1, Math.min(1, (len1 * len1 + dist * dist - len2 * len2) / (2 * len1 * dist)));
  const along = len1 * cosA;
  const perp = len1 * Math.sqrt(Math.max(0, 1 - cosA * cosA));

  const mid: Vec3 = {
    x: root.x + dir.x * along + bx * perp,
    y: root.y + dir.y * along + by * perp,
    z: root.z + dir.z * along + bz * perp,
  };

  return { mid, end };
}

function build3DSkeletonFromPose(pose: Pose3DKey): {
  raw3D: Record<keyof ProGhostSample['joints'], Vec3>;
  racket3D: {
    butt: Vec3;
    throat: Vec3;
    headCenter: Vec3;
    tip: Vec3;
    sideA: Vec3;
    sideB: Vec3;
    dir: Vec3;
    faceNormal: Vec3;
  };
  gaze3D: Vec3;
  angles: { domElbow: number; minKnee: number; trunkLean: number };
} {
  const torsoLen = 0.27;
  const pitchRad = degToRad(pose.torsoPitchDeg);
  const rollRad = degToRad(pose.torsoRollDeg);
  const torsoYawRad = degToRad(pose.torsoYawDeg);
  const pelvisYawRad = degToRad(pose.pelvisYawDeg);

  // Spine vector from pelvis to chest/shoulder midpoint
  const chest: Vec3 = {
    x: pose.pelvis.x + Math.sin(rollRad) * torsoLen * 0.45,
    y: pose.pelvis.y + Math.cos(pitchRad) * Math.cos(rollRad) * torsoLen,
    z: pose.pelvis.z + Math.sin(pitchRad) * torsoLen,
  };

  // Shoulder half-width vector rotated by torsoYaw & shoulder roll tilt:
  // Negative torsoYaw coils the right (+X) shoulder BACK toward -Z and left shoulder FORWARD toward +Z!
  const sHalf = 0.145;
  const sDx = Math.cos(torsoYawRad) * sHalf;
  const sDz = Math.sin(torsoYawRad) * sHalf;
  const sDy = Math.sin(rollRad) * sHalf * 0.9;

  const lShoulder: Vec3 = { x: chest.x - sDx, y: chest.y - sDy, z: chest.z - sDz };
  const rShoulder: Vec3 = { x: chest.x + sDx, y: chest.y + sDy, z: chest.z + sDz };

  // Hip half-width rotated by pelvisYaw
  const hHalf = 0.1;
  const hDx = Math.cos(pelvisYawRad) * hHalf;
  const hDz = Math.sin(pelvisYawRad) * hHalf;
  const lHip: Vec3 = { x: pose.pelvis.x - hDx, y: pose.pelvis.y, z: pose.pelvis.z - hDz };
  const rHip: Vec3 = { x: pose.pelvis.x + hDx, y: pose.pelvis.y, z: pose.pelvis.z + hDz };

  const neck: Vec3 = {
    x: chest.x + pose.headOffset.x * 0.25,
    y: chest.y + 0.045,
    z: chest.z + pose.headOffset.z * 0.25,
  };
  const head: Vec3 = {
    x: pose.pelvis.x + pose.headOffset.x,
    y: pose.pelvis.y + pose.headOffset.y,
    z: pose.pelvis.z + pose.headOffset.z,
  };

  const gaze3D: Vec3 = {
    x: head.x + pose.gazeOffset.x,
    y: head.y + pose.gazeOffset.y,
    z: head.z + pose.gazeOffset.z,
  };

  // Exact anatomical 2-bone IK keeping constant human upper-arm (0.185), forearm (0.175), thigh (0.245), shin (0.235)
  const rArmIK = solveTwoBoneIK(rShoulder, pose.rWrist, pose.rElbow, 0.185, 0.175);
  const lArmIK = solveTwoBoneIK(lShoulder, pose.lWrist, pose.lElbow, 0.185, 0.175);
  const lLegIK = solveTwoBoneIK(lHip, pose.lAnkle, pose.lKnee, 0.245, 0.235);
  const rLegIK = solveTwoBoneIK(rHip, pose.rAnkle, pose.rKnee, 0.245, 0.235);

  const lToe: Vec3 = {
    x: lLegIK.end.x - 0.03,
    y: Math.max(0.01, lLegIK.end.y - 0.03),
    z: lLegIK.end.z + 0.085,
  };
  const rToe: Vec3 = {
    x: rLegIK.end.x + 0.03,
    y: Math.max(0.01, rLegIK.end.y - 0.03),
    z: rLegIK.end.z + 0.085,
  };

  // Realistic 3D Tennis Racket Geometry anchored directly on IK-solved hitting wrist!
  const rDir = normalize3(pose.racketDir);
  const rNormal = normalize3(pose.racketFaceNormal);
  const rLen = 0.37;
  const domW = rArmIK.end;
  const butt: Vec3 = {
    x: domW.x - rDir.x * 0.035,
    y: domW.y - rDir.y * 0.035,
    z: domW.z - rDir.z * 0.035,
  };
  const throat: Vec3 = {
    x: domW.x + rDir.x * (rLen * 0.38),
    y: domW.y + rDir.y * (rLen * 0.38),
    z: domW.z + rDir.z * (rLen * 0.38),
  };
  const headCenter: Vec3 = {
    x: domW.x + rDir.x * (rLen * 0.72),
    y: domW.y + rDir.y * (rLen * 0.72),
    z: domW.z + rDir.z * (rLen * 0.72),
  };
  const tip: Vec3 = {
    x: domW.x + rDir.x * rLen,
    y: domW.y + rDir.y * rLen,
    z: domW.z + rDir.z * rLen,
  };

  // Transverse hoop width vector perpendicular to shaft & string-bed normal
  const sideVec = normalize3(cross3(rDir, rNormal));
  const hoopHalfWidth = 0.072;
  const sideA: Vec3 = {
    x: headCenter.x + sideVec.x * hoopHalfWidth,
    y: headCenter.y + sideVec.y * hoopHalfWidth,
    z: headCenter.z + sideVec.z * hoopHalfWidth,
  };
  const sideB: Vec3 = {
    x: headCenter.x - sideVec.x * hoopHalfWidth,
    y: headCenter.y - sideVec.y * hoopHalfWidth,
    z: headCenter.z - sideVec.z * hoopHalfWidth,
  };

  // True 3D biomechanical angles for live comparison readout
  const angle3D = (a: Vec3, b: Vec3, c: Vec3) => {
    const ux = a.x - b.x;
    const uy = a.y - b.y;
    const uz = a.z - b.z;
    const vx = c.x - b.x;
    const vy = c.y - b.y;
    const vz = c.z - b.z;
    const mu = Math.hypot(ux, uy, uz);
    const mv = Math.hypot(vx, vy, vz);
    if (mu < 1e-5 || mv < 1e-5) return 180;
    const cos = Math.max(-1, Math.min(1, (ux * vx + uy * vy + uz * vz) / (mu * mv)));
    return (Math.acos(cos) * 180) / Math.PI;
  };

  const domElbow = angle3D(rShoulder, rArmIK.mid, rArmIK.end);
  const leftKnee = angle3D(lHip, lLegIK.mid, lLegIK.end);
  const rightKnee = angle3D(rHip, rLegIK.mid, rLegIK.end);

  return {
    raw3D: {
      head,
      neck,
      lShoulder,
      rShoulder,
      lElbow: lArmIK.mid,
      rElbow: rArmIK.mid,
      lWrist: lArmIK.end,
      rWrist: rArmIK.end,
      lHip,
      rHip,
      lKnee: lLegIK.mid,
      rKnee: rLegIK.mid,
      lAnkle: lLegIK.end,
      rAnkle: rLegIK.end,
      lToe,
      rToe,
      pelvis: pose.pelvis,
      chest,
    },
    racket3D: { butt, throat, headCenter, tip, sideA, sideB, dir: rDir, faceNormal: rNormal },
    gaze3D,
    angles: {
      domElbow,
      minKnee: Math.min(leftKnee, rightKnee),
      trunkLean: Math.abs(pose.torsoPitchDeg) + Math.abs(pose.torsoRollDeg) * 0.4,
    },
  };
}

/**
 * Samples a single realistic 3D-rigged Pro Coach ghost frame synchronized
 * to the player's video timestamp, ground plane, scale, and camera viewing angle.
 */
export function sampleProGhostFrame(
  coachId: ProCoachId,
  strokeType: StrokeType,
  handedness: Handedness,
  videoTimeSec: number,
  reg: CameraRegistration,
  manualAzimuthOffsetDeg = 0
): ProGhostSample {
  const keys = getPoseKeys(coachId, strokeType);
  const progress = warpVideoTimeToStrokeProgress(videoTimeSec, reg);
  const pose = interpolatePose3D(keys, progress);
  const { raw3D, racket3D, gaze3D, angles } = build3DSkeletonFromPose(pose);

  const azimuth = reg.autoAzimuthDeg + manualAzimuthOffsetDeg;
  const mirrorLeft = handedness === 'left';
  const proj = (v: Vec3) => project3DToCanvas(v, reg, azimuth, mirrorLeft);

  const meta = PRO_COACH_META[coachId];
  return {
    coachId,
    coachName: meta.name,
    color: meta.color,
    signatureLabel: meta.styleTag[strokeType],
    progress,
    phaseName: pose.phase,
    world3D: raw3D,
    racket3D,
    gaze3D,
    poseAngles: {
      pelvisYawDeg: pose.pelvisYawDeg,
      torsoYawDeg: pose.torsoYawDeg,
      torsoPitchDeg: pose.torsoPitchDeg,
      torsoRollDeg: pose.torsoRollDeg,
    },
    mirrorLeft,
    azimuthDeg: azimuth,
    joints: {
      head: proj(raw3D.head),
      neck: proj(raw3D.neck),
      lShoulder: proj(raw3D.lShoulder),
      rShoulder: proj(raw3D.rShoulder),
      lElbow: proj(raw3D.lElbow),
      rElbow: proj(raw3D.rElbow),
      lWrist: proj(raw3D.lWrist),
      rWrist: proj(raw3D.rWrist),
      lHip: proj(raw3D.lHip),
      rHip: proj(raw3D.rHip),
      lKnee: proj(raw3D.lKnee),
      rKnee: proj(raw3D.rKnee),
      lAnkle: proj(raw3D.lAnkle),
      rAnkle: proj(raw3D.rAnkle),
      lToe: proj(raw3D.lToe),
      rToe: proj(raw3D.rToe),
      pelvis: proj(raw3D.pelvis),
      chest: proj(raw3D.chest),
    },
    racket: {
      butt: proj(racket3D.butt),
      throat: proj(racket3D.throat),
      headCenter: proj(racket3D.headCenter),
      tip: proj(racket3D.tip),
      sideA: proj(racket3D.sideA),
      sideB: proj(racket3D.sideB),
    },
    gazeTarget: proj(gaze3D),
    angles,
  };
}

/**
 * Generates the complete smooth 3D swing path (racket-tip + hitting wrist curves in both
 * true 3D world space and projected screen coordinates) for a coach across the stroke.
 */
export function sampleProSwingPath(
  coachId: ProCoachId,
  strokeType: StrokeType,
  handedness: Handedness,
  reg: CameraRegistration,
  manualAzimuthOffsetDeg = 0
): ProSwingPathSample {
  const keys = getPoseKeys(coachId, strokeType);
  const azimuth = reg.autoAzimuthDeg + manualAzimuthOffsetDeg;
  const mirrorLeft = handedness === 'left';
  const proj = (v: Vec3) => project3DToCanvas(v, reg, azimuth, mirrorLeft);
  const meta = PRO_COACH_META[coachId];

  const steps = 46;
  const wristPts: { x: number; y: number; progress: number }[] = [];
  const tipPts: { x: number; y: number; progress: number }[] = [];
  const worldWristPts: { x: number; y: number; z: number; progress: number }[] = [];
  const worldTipPts: { x: number; y: number; z: number; progress: number }[] = [];
  let impactPt = { x: reg.anchorX, y: reg.groundY - reg.bodyHeight * 0.55 };

  // Trace from unit turn (0.14) through peak follow-through (0.86)
  for (let i = 0; i <= steps; i++) {
    const progress = 0.14 + (i / steps) * (0.86 - 0.14);
    const pose = interpolatePose3D(keys, progress);
    const { raw3D, racket3D } = build3DSkeletonFromPose(pose);
    const w = proj(raw3D.rWrist);
    const tip = proj(racket3D.tip);
    wristPts.push({ x: w.x, y: w.y, progress });
    tipPts.push({ x: tip.x, y: tip.y, progress });
    const sx = mirrorLeft ? -1 : 1;
    worldWristPts.push({
      x: raw3D.rWrist.x * sx,
      y: raw3D.rWrist.y,
      z: raw3D.rWrist.z,
      progress,
    });
    worldTipPts.push({
      x: racket3D.tip.x * sx,
      y: racket3D.tip.y,
      z: racket3D.tip.z,
      progress,
    });
    if (Math.abs(progress - 0.58) < 0.012) {
      impactPt = { x: tip.x, y: tip.y };
    }
  }

  return {
    coachId,
    coachName: meta.name,
    color: meta.color,
    wristPts,
    tipPts,
    worldWristPts,
    worldTipPts,
    impactPt,
  };
}
