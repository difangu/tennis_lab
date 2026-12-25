import type {
  BiomechanicsEvaluation,
  FrameKinematics,
  Handedness,
  JointAngles,
  KeyMetricsSummary,
  LandmarkPoint,
  PillarScore,
  StrokePhaseMarker,
  StrokeType,
} from '../types';

// Standard MediaPipe 33-point Pose landmark indices
export const LM = {
  NOSE: 0,
  LEFT_EYE: 2,
  RIGHT_EYE: 5,
  LEFT_EAR: 7,
  RIGHT_EAR: 8,
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_PINKY: 17,
  RIGHT_PINKY: 18,
  LEFT_INDEX: 19,
  RIGHT_INDEX: 20,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
  LEFT_HEEL: 29,
  RIGHT_HEEL: 30,
  LEFT_FOOT: 31,
  RIGHT_FOOT: 32,
} as const;

export interface SkeletonSegment {
  from: number;
  to: number;
  group: 'torso' | 'domArm' | 'nonDomArm' | 'legs' | 'head';
}

export function getSkeletonSegments(handedness: Handedness): SkeletonSegment[] {
  const isRight = handedness === 'right';
  const domS = isRight ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER;
  const domE = isRight ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW;
  const domW = isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST;
  const domI = isRight ? LM.RIGHT_INDEX : LM.LEFT_INDEX;

  const nonS = isRight ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER;
  const nonE = isRight ? LM.LEFT_ELBOW : LM.RIGHT_ELBOW;
  const nonW = isRight ? LM.LEFT_WRIST : LM.RIGHT_WRIST;
  const nonI = isRight ? LM.LEFT_INDEX : LM.RIGHT_INDEX;

  return [
    // Torso & Kinetic Core
    { from: LM.LEFT_SHOULDER, to: LM.RIGHT_SHOULDER, group: 'torso' },
    { from: LM.LEFT_HIP, to: LM.RIGHT_HIP, group: 'torso' },
    { from: LM.LEFT_SHOULDER, to: LM.LEFT_HIP, group: 'torso' },
    { from: LM.RIGHT_SHOULDER, to: LM.RIGHT_HIP, group: 'torso' },
    // Head alignment
    { from: LM.NOSE, to: LM.LEFT_EAR, group: 'head' },
    { from: LM.NOSE, to: LM.RIGHT_EAR, group: 'head' },
    // Dominant hitting arm
    { from: domS, to: domE, group: 'domArm' },
    { from: domE, to: domW, group: 'domArm' },
    { from: domW, to: domI, group: 'domArm' },
    // Non-dominant balance arm
    { from: nonS, to: nonE, group: 'nonDomArm' },
    { from: nonE, to: nonW, group: 'nonDomArm' },
    { from: nonW, to: nonI, group: 'nonDomArm' },
    // Lower body kinetic base
    { from: LM.LEFT_HIP, to: LM.LEFT_KNEE, group: 'legs' },
    { from: LM.LEFT_KNEE, to: LM.LEFT_ANKLE, group: 'legs' },
    { from: LM.LEFT_ANKLE, to: LM.LEFT_HEEL, group: 'legs' },
    { from: LM.LEFT_ANKLE, to: LM.LEFT_FOOT, group: 'legs' },
    { from: LM.RIGHT_HIP, to: LM.RIGHT_KNEE, group: 'legs' },
    { from: LM.RIGHT_KNEE, to: LM.RIGHT_ANKLE, group: 'legs' },
    { from: LM.RIGHT_ANKLE, to: LM.RIGHT_HEEL, group: 'legs' },
    { from: LM.RIGHT_ANKLE, to: LM.RIGHT_FOOT, group: 'legs' },
  ];
}

export function angleBetween(
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number }
): number {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const magAB = Math.hypot(abx, aby);
  const magCB = Math.hypot(cbx, cby);
  if (magAB < 1e-5 || magCB < 1e-5) return 180;
  const cos = Math.max(-1, Math.min(1, (abx * cbx + aby * cby) / (magAB * magCB)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function lineSlopeDeg(a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  if (dx < 1e-5 && dy < 1e-5) return 0;
  return (Math.atan2(dy, Math.max(dx, 1e-4)) * 180) / Math.PI;
}

export function computeFrameKinematics(
  landmarks: LandmarkPoint[],
  prevFrame: FrameKinematics | null,
  handedness: Handedness,
  timeSec: number,
  extra?: { racketTip?: { x: number; y: number }; ballPos?: { x: number; y: number; visible: boolean } }
): FrameKinematics {
  const p = (idx: number): LandmarkPoint =>
    landmarks[idx] ?? { x: 0.5, y: 0.5, z: 0, visibility: 0 };

  const isRight = handedness === 'right';
  const domS = p(isRight ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER);
  const domE = p(isRight ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW);
  const domW = p(isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST);
  const domH = p(isRight ? LM.RIGHT_HIP : LM.LEFT_HIP);

  const nonS = p(isRight ? LM.LEFT_SHOULDER : LM.RIGHT_SHOULDER);
  const nonE = p(isRight ? LM.LEFT_ELBOW : LM.RIGHT_ELBOW);
  const nonW = p(isRight ? LM.LEFT_WRIST : LM.RIGHT_WRIST);

  const lShoulder = p(LM.LEFT_SHOULDER);
  const rShoulder = p(LM.RIGHT_SHOULDER);
  const lHip = p(LM.LEFT_HIP);
  const rHip = p(LM.RIGHT_HIP);
  const lKnee = p(LM.LEFT_KNEE);
  const rKnee = p(LM.RIGHT_KNEE);
  const lAnkle = p(LM.LEFT_ANKLE);
  const rAnkle = p(LM.RIGHT_ANKLE);
  const nose = p(LM.NOSE);

  const leftKnee = angleBetween(lHip, lKnee, lAnkle);
  const rightKnee = angleBetween(rHip, rKnee, rAnkle);
  const domElbow = angleBetween(domS, domE, domW);
  const nonDomElbow = angleBetween(nonS, nonE, nonW);
  const domShoulder = angleBetween(domH, domS, domE);

  const shoulderTilt = lineSlopeDeg(lShoulder, rShoulder);
  const hipTilt = lineSlopeDeg(lHip, rHip);

  // Estimate X-factor hip-shoulder coil from projected horizontal width & Z-depth yaw
  const shoulderYaw = Math.atan2(
    (rShoulder.z ?? 0) - (lShoulder.z ?? 0),
    Math.max(Math.abs(rShoulder.x - lShoulder.x), 0.03)
  );
  const hipYaw = Math.atan2(
    (rHip.z ?? 0) - (lHip.z ?? 0),
    Math.max(Math.abs(rHip.x - lHip.x), 0.03)
  );
  const zYawDiff = (Math.abs(shoulderYaw - hipYaw) * 180) / Math.PI;
  const shoulderSpan = Math.hypot(rShoulder.x - lShoulder.x, rShoulder.y - lShoulder.y);
  const hipSpan = Math.max(0.03, Math.hypot(rHip.x - lHip.x, rHip.y - lHip.y));
  const widthProjectionSep = Math.abs(shoulderSpan / hipSpan - 1) * 34;
  const hipShoulderSep = Math.min(62, Math.max(zYawDiff * 0.75, widthProjectionSep) + Math.abs(shoulderTilt - hipTilt) * 0.45);

  const shoulderMid = {
    x: (lShoulder.x + rShoulder.x) / 2,
    y: (lShoulder.y + rShoulder.y) / 2,
  };
  const hipCenter = {
    x: (lHip.x + rHip.x) / 2,
    y: (lHip.y + rHip.y) / 2,
  };
  const trunkDx = shoulderMid.x - hipCenter.x;
  const trunkDy = Math.max(0.01, hipCenter.y - shoulderMid.y);
  const trunkLean = (Math.atan2(Math.abs(trunkDx), trunkDy) * 180) / Math.PI;

  const ankleSpan = Math.abs(rAnkle.x - lAnkle.x);
  const refShoulder = Math.max(0.08, Math.abs(rShoulder.x - lShoulder.x), hipSpan * 1.1);
  const stanceRatio = Math.min(3.2, ankleSpan / refShoulder);

  let wristSpeed = 0;
  let wristVerticalVel = 0;
  if (prevFrame && timeSec > prevFrame.timeSec) {
    const dt = Math.max(0.016, timeSec - prevFrame.timeSec);
    const torsoScale = Math.max(0.12, Math.hypot(shoulderMid.x - hipCenter.x, shoulderMid.y - hipCenter.y));
    const dx = (domW.x - prevFrame.domWrist.x) / torsoScale;
    const dy = (domW.y - prevFrame.domWrist.y) / torsoScale;
    wristSpeed = Math.min(18, Math.hypot(dx, dy) / dt);
    wristVerticalVel = -dy / dt; // positive = low-to-high upward whip
  }

  const angles: JointAngles = {
    leftKnee,
    rightKnee,
    domElbow,
    nonDomElbow,
    domShoulder,
    shoulderTilt,
    hipTilt,
    hipShoulderSep,
    trunkLean,
    stanceRatio,
  };

  // Estimate racket tip along forearm extension if not supplied by demo clip
  let racketTip = extra?.racketTip;
  if (!racketTip) {
    const fx = domW.x - domE.x;
    const fy = domW.y - domE.y;
    const fLen = Math.hypot(fx, fy);
    if (fLen > 0.015) {
      racketTip = {
        x: domW.x + (fx / fLen) * Math.min(0.17, fLen * 1.45),
        y: domW.y + (fy / fLen) * Math.min(0.17, fLen * 1.45),
      };
    }
  }

  return {
    timeSec,
    landmarks,
    angles,
    wristSpeed,
    wristVerticalVel,
    domWrist: { x: domW.x, y: domW.y },
    hipCenter,
    headPos: { x: nose.x, y: nose.y },
    racketTip,
    ballPos: extra?.ballPos,
  };
}

/** Smooth trapezoidal-bell scorer returning 0..10 */
function rangeScore(
  value: number,
  idealMin: number,
  idealMax: number,
  falloffLow: number,
  falloffHigh: number
): number {
  if (value >= idealMin && value <= idealMax) {
    const center = (idealMin + idealMax) / 2;
    const half = Math.max(1e-4, (idealMax - idealMin) / 2);
    const closeness = 1 - Math.abs(value - center) / half;
    return Number((8.8 + closeness * 1.1).toFixed(1));
  }
  if (value < idealMin) {
    const diff = idealMin - value;
    const ratio = Math.max(0, 1 - diff / Math.max(1e-4, falloffLow));
    return Number(Math.max(2.0, 2.0 + ratio * 6.8).toFixed(1));
  }
  const diff = value - idealMax;
  const ratio = Math.max(0, 1 - diff / Math.max(1e-4, falloffHigh));
  return Number(Math.max(2.0, 2.0 + ratio * 6.8).toFixed(1));
}

function scoreStatus(score: number): 'optimal' | 'developing' | 'needs_work' {
  if (score >= 7.8) return 'optimal';
  if (score >= 6.0) return 'developing';
  return 'needs_work';
}

function tierFromScore(score: number): string {
  if (score >= 9.0) return 'Tour-Caliber Kinetic Chain';
  if (score >= 8.0) return 'High-Performance Competitive';
  if (score >= 7.0) return 'Strong Collegiate / Club Standard';
  if (score >= 5.6) return 'Intermediate — Kinetic Energy Leaks';
  return 'Developing — Foundational Mechanics';
}

export function evaluateClipBiomechanics(
  frames: FrameKinematics[],
  strokeType: StrokeType,
  handedness: Handedness
): BiomechanicsEvaluation {
  if (frames.length === 0) {
    return {
      overallRating: 0,
      ratingTier: 'Awaiting Video Analysis',
      summary: 'Upload a tennis video clip or select a reference clip to track joints and calculate a biomechanical rating.',
      pillarScores: [],
      keyMetrics: {
        minKneeAngle: 0,
        contactElbowAngle: 0,
        maxShoulderTilt: 0,
        hipShoulderSep: 0,
        peakWristSpeed: 0,
        headStability: 0,
        stanceRatio: 0,
        framesAnalyzed: 0,
      },
      strengths: [],
      corrections: [],
      drills: [],
      phases: [],
      confidence: 0,
    };
  }

  // Smooth wrist speed across neighbors to find real impact frame
  const smoothedSpeeds = frames.map((f, idx) => {
    const prev = frames[Math.max(0, idx - 1)].wristSpeed;
    const next = frames[Math.min(frames.length - 1, idx + 1)].wristSpeed;
    return prev * 0.25 + f.wristSpeed * 0.5 + next * 0.25;
  });

  // Peak acceleration / contact window (avoid very first 10% and very last 10% if possible)
  const startIdx = Math.floor(frames.length * 0.12);
  const endIdx = Math.max(startIdx + 1, Math.floor(frames.length * 0.9));
  let impactIdx = startIdx;
  let peakWristSpeed = 0;
  for (let i = startIdx; i < endIdx; i++) {
    if (smoothedSpeeds[i] > peakWristSpeed) {
      peakWristSpeed = smoothedSpeeds[i];
      impactIdx = i;
    }
  }
  if (peakWristSpeed < 0.05) {
    impactIdx = Math.floor(frames.length * 0.55);
  }

  // Loading / Unit Turn / Trophy phase: deepest knee bend prior to impact
  let loadIdx = Math.max(0, Math.floor(impactIdx * 0.4));
  let minKneeAngle = 180;
  for (let i = 0; i <= Math.max(1, impactIdx); i++) {
    const k = Math.min(frames[i].angles.leftKnee, frames[i].angles.rightKnee);
    if (k < minKneeAngle) {
      minKneeAngle = k;
      loadIdx = i;
    }
  }

  const finishIdx = Math.min(frames.length - 1, Math.max(impactIdx + 1, Math.floor(impactIdx + (frames.length - impactIdx) * 0.65)));

  const impactFrame = frames[impactIdx];
  const loadFrame = frames[loadIdx];

  // Aggregate kinematics across relevant stroke windows
  const contactWindow = frames.slice(Math.max(0, impactIdx - 2), Math.min(frames.length, impactIdx + 3));
  const avgContactElbow =
    contactWindow.reduce((sum, f) => sum + f.angles.domElbow, 0) / contactWindow.length;
  const maxShoulderTilt = Math.max(...frames.map((f) => f.angles.shoulderTilt));
  const maxHipShoulderSep = Math.max(...frames.map((f) => f.angles.hipShoulderSep));
  const avgStanceRatio =
    frames.reduce((sum, f) => sum + f.angles.stanceRatio, 0) / frames.length;
  const avgTrunkLean =
    contactWindow.reduce((sum, f) => sum + f.angles.trunkLean, 0) / contactWindow.length;
  const upwardWhipVel = Math.max(...contactWindow.map((f) => f.wristVerticalVel));

  // Knee vertical extension from load into impact (leg drive rise)
  const loadHipY = loadFrame.hipCenter.y;
  const impactHipY = impactFrame.hipCenter.y;
  const legDriveLift = Math.max(0, (loadHipY - impactHipY) * 100);

  // Head stability around contact window (lower std dev = steadier eyes on ball)
  const headWindow = frames.slice(Math.max(0, loadIdx), Math.min(frames.length, impactIdx + 4));
  const meanHeadX = headWindow.reduce((s, f) => s + f.headPos.x, 0) / Math.max(1, headWindow.length);
  const meanHeadY = headWindow.reduce((s, f) => s + f.headPos.y, 0) / Math.max(1, headWindow.length);
  const headJitter =
    Math.sqrt(
      headWindow.reduce(
        (s, f) => s + (f.headPos.x - meanHeadX) ** 2 + (f.headPos.y - meanHeadY) ** 2,
        0
      ) / Math.max(1, headWindow.length)
    ) * 100;
  // Convert jitter to stability percentage (0..100)
  const headStability = Math.max(35, Math.min(99, 100 - headJitter * 4.2));

  // Serve contact vertical reach (wrist height above shoulder)
  const isRight = handedness === 'right';
  const domSIdx = isRight ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER;
  const domWIdx = isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST;
  const maxReachAboveShoulder = Math.max(
    ...frames.map((f) => {
      const s = f.landmarks[domSIdx];
      const w = f.landmarks[domWIdx];
      return s && w ? (s.y - w.y) * 100 : 0;
    })
  );

  // Build 6 stroke-specific biomechanical pillars
  let pillarScores: PillarScore[] = [];
  const strengths: string[] = [];
  const corrections: string[] = [];
  const drills: string[] = [];

  if (strokeType === 'serve') {
    const trophyKnee = rangeScore(minKneeAngle, 108, 134, 34, 38);
    const trophyElbow = rangeScore(loadFrame.angles.domElbow, 76, 108, 35, 48);
    const shoulderTiltScore = rangeScore(maxShoulderTilt, 22, 42, 18, 22);
    const whipScore = rangeScore(peakWristSpeed, 5.2, 14.5, 4.2, 8);
    const reachScore = rangeScore(
      Math.max(avgContactElbow, maxReachAboveShoulder * 6.5),
      148,
      176,
      45,
      15
    );
    const postureScore = rangeScore(headStability, 78, 99, 34, 10);

    pillarScores = [
      {
        key: 'kneeDrive',
        label: 'Trophy Knee Load & Leg Drive',
        score: trophyKnee,
        measured: `${Math.round(minKneeAngle)}° load (+${legDriveLift.toFixed(1)}% lift)`,
        benchmark: '108°–134° bend',
        status: scoreStatus(trophyKnee),
        detail:
          minKneeAngle > 142
            ? 'Shallow knee bend reduces ground-reaction force into the trophy launch.'
            : 'Effective eccentric knee load storing elastic energy for upward drive.',
      },
      {
        key: 'shoulderTilt',
        label: 'Shoulder-Over-Shoulder Tilt',
        score: shoulderTiltScore,
        measured: `${Math.round(maxShoulderTilt)}° peak tilt`,
        benchmark: '22°–42° trophy tilt',
        status: scoreStatus(shoulderTiltScore),
        detail:
          maxShoulderTilt < 20
            ? 'Shoulders stay too level during trophy pose, limiting cartwheel acceleration.'
            : 'Strong upward toss-arm elevation creating proper shoulder axis inclination.',
      },
      {
        key: 'trophyElbow',
        label: 'Trophy Elbow & Racket Drop',
        score: trophyElbow,
        measured: `${Math.round(loadFrame.angles.domElbow)}° trophy elbow`,
        benchmark: '76°–108° slot',
        status: scoreStatus(trophyElbow),
        detail:
          loadFrame.angles.domElbow > 118
            ? 'Hitting arm stays overly straight during preparation, curbing internal rotation whip.'
            : 'Compact trophy elbow position setting up a smooth vertical racket drop.',
      },
      {
        key: 'whipVelocity',
        label: 'Kinetic Whip & Acceleration',
        score: whipScore,
        measured: `${peakWristSpeed.toFixed(1)} u/s peak`,
        benchmark: '5.2+ u/s strike',
        status: scoreStatus(whipScore),
        detail:
          peakWristSpeed < 4.5
            ? 'Swing speed plateaus before contact; sequence hip thrust before shoulder snap.'
            : 'Explosive forearm pronation and wrist velocity peaking cleanly into the contact zone.',
      },
      {
        key: 'contactReach',
        label: 'Contact Extension & Reach',
        score: reachScore,
        measured: `${Math.round(avgContactElbow)}° contact arm`,
        benchmark: '150°–175° reach',
        status: scoreStatus(reachScore),
        detail:
          avgContactElbow < 142
            ? 'Contact occurs with a bent elbow, sacrificing net clearance and serve angle.'
            : 'High contact point with near-full arm extension for steep downward trajectory.',
      },
      {
        key: 'postureBalance',
        label: 'Head Discipline & Landing Balance',
        score: postureScore,
        measured: `${Math.round(headStability)}% head lock`,
        benchmark: '78%+ stability',
        status: scoreStatus(postureScore),
        detail:
          headStability < 72
            ? 'Head drops early before contact, pulling the chest down into the net.'
            : 'Head remains elevated through impact, maintaining consistent contact height.',
      },
    ];

    if (trophyKnee < 7.2) {
      corrections.push(
        `Minimum knee flexion measured ${Math.round(minKneeAngle)}° (pro target 108°–134°) — load deeper into the hips before launching up.`
      );
      drills.push('Trophy Pause & Explosive Jump Serve: hold a 1-second knee-bent trophy stance before driving up to toss height.');
    } else {
      strengths.push(`Strong lower-body leg load at ${Math.round(minKneeAngle)}° generating vertical drive into the ball.`);
    }
    if (shoulderTiltScore < 7.2) {
      corrections.push(
        `Shoulder axis tilt peaked at ${Math.round(maxShoulderTilt)}° — keep the tossing arm extended longer to angle the shoulders.`
      );
      drills.push('High Toss-Arm Hold Drill: keep your non-dominant hand pointing at the ball until the hitting elbow reaches shoulder height.');
    } else {
      strengths.push(`Clean ${Math.round(maxShoulderTilt)}° shoulder-over-shoulder tilt enabling upward cartwheel torque.`);
    }
    if (reachScore < 7.2) {
      corrections.push(
        `Dominant elbow measured ${Math.round(avgContactElbow)}° at contact — extend higher into a slightly further-forward toss.`
      );
      drills.push('Sock-Ball High-Contact Drill: swing a weighted sock over a tall target to feel full upward pronation and extension.');
    } else {
      strengths.push(`High contact extension (${Math.round(avgContactElbow)}°) maximizing net clearance and serve angle.`);
    }
    if (drills.length < 2) {
      drills.push('Pronation Target Serves: hit 20 half-speed serves focusing exclusively on edge-to-flat forearm pronation at apex.');
    }
  } else if (strokeType === 'volley') {
    const splitKnee = rangeScore(minKneeAngle, 120, 148, 30, 28);
    const compactElbow = rangeScore(avgContactElbow, 118, 152, 32, 28);
    const quietSwing = rangeScore(peakWristSpeed, 1.8, 5.2, 1.5, 4.5);
    const trunkBalance = rangeScore(avgTrunkLean, 6, 22, 10, 22);
    const headLock = rangeScore(headStability, 82, 99, 28, 10);
    const baseWidth = rangeScore(avgStanceRatio, 1.25, 2.0, 0.55, 0.75);

    pillarScores = [
      {
        key: 'kneeFlex',
        label: 'Split-Step Readiness & Knee Flex',
        score: splitKnee,
        measured: `${Math.round(minKneeAngle)}° athletic flex`,
        benchmark: '120°–148° crouch',
        status: scoreStatus(splitKnee),
        detail:
          minKneeAngle > 152
            ? 'Upright knees reduce first-step explosiveness and force bending at the waist on low volleys.'
            : 'Low athletic center of gravity enabling crisp forward movement through the ball.',
      },
      {
        key: 'armStructure',
        label: 'Compact Elbow & Contact Plane',
        score: compactElbow,
        measured: `${Math.round(avgContactElbow)}° contact elbow`,
        benchmark: '118°–152° firm',
        status: scoreStatus(compactElbow),
        detail:
          avgContactElbow < 110
            ? 'Elbow pulls behind the ribs; keep hands out in front of your peripheral vision.'
            : 'Solid lever out in front of the lead shoulder for crisp pace absorption.',
      },
      {
        key: 'punchControl',
        label: 'Compact Punch Discipline',
        score: quietSwing,
        measured: `${peakWristSpeed.toFixed(1)} u/s punch`,
        benchmark: '1.8–5.2 u/s compact',
        status: scoreStatus(quietSwing),
        detail:
          peakWristSpeed > 6.5
            ? 'Overswinging on the volley; shorten the takeback and punch through with body mass.'
            : 'Controlled, compact punch maximizing timing reliability on fast incoming balls.',
      },
      {
        key: 'trunkTransfer',
        label: 'Forward Weight Transfer',
        score: trunkBalance,
        measured: `${Math.round(avgTrunkLean)}° forward lean`,
        benchmark: '6°–22° athletic tilt',
        status: scoreStatus(trunkBalance),
        detail:
          avgTrunkLean > 26
            ? 'Excessive forward waist collapse off-balances recovery for the second volley.'
            : 'Balanced forward posture transferring momentum smoothly toward the target.',
      },
      {
        key: 'headLock',
        label: 'Head & Eye Level Lock',
        score: headLock,
        measured: `${Math.round(headStability)}% head lock`,
        benchmark: '82%+ stability',
        status: scoreStatus(headLock),
        detail:
          headStability < 76
            ? 'Head shifts during contact; lock your chin over the contact point through the punch.'
            : 'Quiet head posture tracking the ball cleanly into the string bed.',
      },
      {
        key: 'stanceBase',
        label: 'Stance Base & Recovery Width',
        score: baseWidth,
        measured: `${avgStanceRatio.toFixed(2)}x shoulder width`,
        benchmark: '1.25–2.0x base',
        status: scoreStatus(baseWidth),
        detail:
          avgStanceRatio < 1.1
            ? 'Narrow feet destabilize lateral reach on wide passing shots.'
            : 'Wide, balanced athletic base ready for rapid directional recovery.',
      },
    ];

    if (splitKnee < 7.2) {
      corrections.push(`Knee bend averaged ${Math.round(minKneeAngle)}° — lower your hips with an active split-step before contact.`);
      drills.push('Rapid-Fire Service-Line Volley Ladder: execute a crisp split-step before every feed while staying eye-level with the net tape.');
    } else {
      strengths.push(`Active lower-body volley posture (${Math.round(minKneeAngle)}° knee load) keeping weight ready to move forward.`);
    }
    if (quietSwing < 7.2) {
      corrections.push('Backswing/punch velocity is oversized for a net volley — block with a compact front-of-body punch.');
      drills.push('Back-to-Fence Volley Drill: stand 2 feet ahead of the back fence so the racket head cannot drift behind the shoulder plane.');
    } else {
      strengths.push('Disciplined compact punch arc keeping the racket head in front of the torso.');
    }
    if (drills.length < 2) {
      drills.push('2-Ball Touch & Deep Volley Sequence: alternate a deep punching volley with a soft drop volley to refine wrist stability.');
    }
  } else {
    // Literature-backed Forehand & Backhand groundstroke model (Elliott/Reid/Crespo, Knudson BIOMEC, Kibler)
    const finishFrame = frames[finishIdx];
    const shoulderWidths = contactWindow.map((f) => {
      const ls = f.landmarks[LM.LEFT_SHOULDER];
      const rs = f.landmarks[LM.RIGHT_SHOULDER];
      return ls && rs ? Math.max(0.06, Math.hypot(rs.x - ls.x, rs.y - ls.y)) : 0.16;
    });
    const avgShoulderW =
      shoulderWidths.reduce((a, b) => a + b, 0) / Math.max(1, shoulderWidths.length);

    // Auto-detect 2-Handed vs 1-Handed Backhand from contact-window wrist separation
    const wristGaps = contactWindow.map((f) => {
      const lw = f.landmarks[LM.LEFT_WRIST];
      const rw = f.landmarks[LM.RIGHT_WRIST];
      return lw && rw ? Math.hypot(rw.x - lw.x, rw.y - lw.y) / avgShoulderW : 1.0;
    });
    const avgWristGapRatio = wristGaps.reduce((a, b) => a + b, 0) / Math.max(1, wristGaps.length);
    const isBH = strokeType === 'backhand';
    const is1H = isBH && avgWristGapRatio > 0.82;
    const bhTag = is1H ? '1HBH' : isBH ? '2HBH' : 'FH';

    // Contact spacing ratio: camera-angle-invariant clearance (max of hip-to-wrist & shoulder-to-wrist lever)
    const spacingRatios = contactWindow.map((f) => {
      const dw = f.landmarks[domWIdx];
      const ds = f.landmarks[domSIdx];
      if (!dw) return 1.25;
      const hipDist = Math.hypot(dw.x - f.hipCenter.x, (dw.y - f.hipCenter.y) * 0.45);
      const shoulderLever = ds ? Math.hypot(dw.x - ds.x, dw.y - ds.y) : hipDist;
      return Math.max(hipDist, shoulderLever) / avgShoulderW;
    });
    const contactSpacingRatio =
      spacingRatios.reduce((a, b) => a + b, 0) / Math.max(1, spacingRatios.length);

    // Proximal-to-distal sequencing: load->impact delay, late whip burst, & racket-drop slot
    const seqDelaySec = Math.max(0, impactFrame.timeSec - loadFrame.timeSec);
    const loadWristSpeed = Math.max(0.35, loadFrame.wristSpeed);
    const kineticAccelRatio = Math.max(0.5, Math.min(12.0, peakWristSpeed / loadWristSpeed));
    const slotWindow = frames.slice(Math.max(0, loadIdx), Math.min(frames.length, impactIdx + 1));
    const maxSlotWristY = Math.max(...slotWindow.map((f) => f.domWrist.y));
    const torsoH = Math.max(
      0.1,
      Math.abs(
        impactFrame.hipCenter.y -
          ((impactFrame.landmarks[LM.LEFT_SHOULDER]?.y ?? 0.35) +
            (impactFrame.landmarks[LM.RIGHT_SHOULDER]?.y ?? 0.35)) /
            2
      )
    );
    const slotDropRatio = Math.max(0, (maxSlotWristY - impactFrame.domWrist.y) / torsoH);

    // Low-to-high swing trajectory angle into contact (degrees upward)
    const horizSpeeds = contactWindow.map((f) => {
      const vSq = f.wristSpeed * f.wristSpeed - f.wristVerticalVel * f.wristVerticalVel;
      return Math.sqrt(Math.max(0.04, vSq));
    });
    const avgHorizSpeed = horizSpeeds.reduce((a, b) => a + b, 0) / Math.max(1, horizSpeeds.length);
    const swingArcDeg = Math.max(
      0,
      Math.min(75, (Math.atan2(Math.max(0, upwardWhipVel), Math.max(0.4, avgHorizSpeed)) * 180) / Math.PI)
    );

    const finishTrunkLean = finishFrame.angles.trunkLean;
    const finishStanceRatio = finishFrame.angles.stanceRatio;

    // Pillar 1: Base, Balance & Ground Reaction Force
    const kneeFlexScore = rangeScore(minKneeAngle, 114, 142, 32, 32);
    const stanceBaseMin = isBH ? 1.24 : 1.32;
    const stanceBaseMax = isBH ? 2.05 : 2.15;
    const stanceBaseScore = rangeScore(avgStanceRatio, stanceBaseMin, stanceBaseMax, 0.52, 0.75);
    const legDriveScore = rangeScore(legDriveLift, 2.0, 11.5, 2.4, 10);
    const baseGroundScore = Number(
      Math.max(
        1.0,
        Math.min(9.9, kneeFlexScore * 0.48 + stanceBaseScore * 0.32 + legDriveScore * 0.2)
      ).toFixed(1)
    );

    // Pillar 2: Unit Turn & X-Factor Coil
    const coilMin = is1H ? 30 : isBH ? 22 : 26;
    const coilMax = is1H ? 60 : isBH ? 48 : 54;
    const unitTurnScore = rangeScore(maxHipShoulderSep, coilMin, coilMax, 20, 24);

    // Pillar 3: Kinetic Sequencing & Racket Lag
    const seqOrderScore =
      seqDelaySec >= 0.16 && seqDelaySec <= 1.25
        ? rangeScore(seqDelaySec, 0.24, 0.95, 0.22, 0.65)
        : rangeScore(seqDelaySec, 0.24, 0.95, 0.24, 0.75);
    const accelBurstScore = rangeScore(kineticAccelRatio, 2.1, 15.0, 1.6, 8);
    const slotDropScore = rangeScore(slotDropRatio, 0.16, 0.85, 0.22, 0.8);
    const whipFloor = rangeScore(peakWristSpeed, isBH ? 3.8 : 4.2, 13.5, 3.2, 8);
    const kineticSeqScore = Number(
      Math.max(
        1.0,
        Math.min(
          9.9,
          seqOrderScore * 0.32 + accelBurstScore * 0.32 + slotDropScore * 0.18 + whipFloor * 0.18
        )
      ).toFixed(1)
    );

    // Pillar 4: Contact Point, Spacing & Lever Structure
    const idealElbowMin = is1H ? 142 : isBH ? 116 : 126;
    const idealElbowMax = is1H ? 176 : isBH ? 156 : 168;
    const leverScore = rangeScore(avgContactElbow, idealElbowMin, idealElbowMax, 36, 22);
    const idealSpaceMin = is1H ? 1.35 : isBH ? 1.05 : 1.28;
    const idealSpaceMax = is1H ? 2.05 : isBH ? 1.75 : 1.95;
    const spacingScore = rangeScore(contactSpacingRatio, idealSpaceMin, idealSpaceMax, 0.48, 0.75);
    const contactSpacingScore = Number(
      Math.max(1.0, Math.min(9.9, leverScore * 0.65 + spacingScore * 0.35)).toFixed(1)
    );

    // Pillar 5: Low-to-High Arc & Spin-Pace Ratio
    const speedTargetMin = isBH ? 3.9 : 4.4;
    const rawSpeedScore = rangeScore(peakWristSpeed, speedTargetMin, 13.5, 3.4, 8);
    const arcAngleScore = rangeScore(swingArcDeg, 16, 44, 18, 28);
    const swingTrajScore = Number(
      Math.max(1.0, Math.min(9.9, rawSpeedScore * 0.62 + arcAngleScore * 0.38)).toFixed(1)
    );

    // Pillar 6: Quiet Eye, Spine Axis & Follow-Through Recovery
    const quietEyeScore = rangeScore(headStability, 78, 99, 32, 10);
    const spineAxisScore = rangeScore(avgTrunkLean, 0, 20, 8, 24);
    const finishRecoverScore =
      rangeScore(finishTrunkLean, 0, 22, 8, 24) * 0.55 +
      rangeScore(finishStanceRatio, 1.2, 2.15, 0.5, 0.8) * 0.45;
    const headRecoveryScore = Number(
      Math.max(
        1.0,
        Math.min(9.9, quietEyeScore * 0.48 + spineAxisScore * 0.27 + finishRecoverScore * 0.25)
      ).toFixed(1)
    );

    pillarScores = [
      {
        key: 'baseGroundForce',
        label: 'Base, Balance & Ground Force',
        score: baseGroundScore,
        measured: `${Math.round(minKneeAngle)}° load · ${avgStanceRatio.toFixed(2)}x base`,
        benchmark: `114°–142° · ${stanceBaseMin}–${stanceBaseMax}x`,
        status: scoreStatus(baseGroundScore),
        detail:
          minKneeAngle > 146
            ? 'Shallow knee load limits ground-reaction force; load legs first to initiate the chain.'
            : avgStanceRatio < stanceBaseMin - 0.12
              ? 'Narrow base reduces stability during rotation; widen feet for stronger court push.'
              : isBH
                ? 'Grounded neutral/closed base loading legs cleanly for linear and rotational transfer.'
                : 'Wide athletic base and deep knee flexion channeling ground force up into the stroke.',
      },
      {
        key: 'unitTurnCoil',
        label: 'Unit Turn & X-Factor Coil',
        score: unitTurnScore,
        measured: `${Math.round(maxHipShoulderSep)}° separation (${bhTag})`,
        benchmark: `${coilMin}°–${coilMax}° ${bhTag} coil`,
        status: scoreStatus(unitTurnScore),
        detail:
          maxHipShoulderSep < coilMin - 4
            ? is1H
              ? 'Insufficient sideways shoulder coil for a 1-handed backhand; turn chest deeper before forward drive.'
              : 'Hips and shoulders rotate together as one block, leaking elastic oblique torque.'
            : is1H
              ? 'Deep sideways shoulder coil storing strong elastic torso stretch for a clean 1HBH drive.'
              : 'Distinct hip-before-shoulder X-factor coil pre-stretching core muscles before release.',
      },
      {
        key: 'kineticSequencing',
        label: 'Kinetic Sequencing & Racket Lag',
        score: kineticSeqScore,
        measured: `${kineticAccelRatio.toFixed(1)}x whip burst · ${seqDelaySec.toFixed(2)}s lead`,
        benchmark: '2.1x+ burst · proximal lead',
        status: scoreStatus(kineticSeqScore),
        detail:
          seqDelaySec < 0.14 || kineticAccelRatio < 1.8
            ? 'Arm initiates too early with muted late whip; let hips lead and relax grip for passive lag.'
            : 'Clean proximal-to-distal sequence: legs and hips lead into a loose late racket-head whip.',
      },
      {
        key: 'contactSpacing',
        label: 'Contact Point, Spacing & Lever',
        score: contactSpacingScore,
        measured: `${Math.round(avgContactElbow)}° lever · ${contactSpacingRatio.toFixed(2)}x space`,
        benchmark: `${idealElbowMin}°–${idealElbowMax}° (${bhTag})`,
        status: scoreStatus(contactSpacingScore),
        detail:
          avgContactElbow < idealElbowMin - 8
            ? is1H
              ? 'Bent contact arm shortens 1HBH leverage; strike farther in front with a firm extended arm.'
              : 'Elbow collapses toward ribs at impact, jamming sweet-spot spacing and lever radius.'
            : is1H
              ? 'Extended 1-handed contact arm well in front of the lead hip for crisp sweet-spot strike.'
              : isBH
                ? 'Compact two-handed contact leverage out in front of the lead hip with solid spacing.'
                : 'Clean contact lever well clear of the ribs for repeatable sweet-spot energy transfer.',
      },
      {
        key: 'swingTrajectory',
        label: 'Low-to-High Arc & Spin–Pace',
        score: swingTrajScore,
        measured: `${Math.round(swingArcDeg)}° rise · ${peakWristSpeed.toFixed(1)} u/s`,
        benchmark: `16°–44° · ${speedTargetMin}+ u/s`,
        status: scoreStatus(swingTrajScore),
        detail:
          peakWristSpeed < speedTargetMin - 0.5
            ? 'Low swing speed through the hitting zone limits both pace and topspin margin.'
            : swingArcDeg < 12
              ? 'Flat swing path reduces topspin margin over the net; brush low-to-high through contact.'
              : 'Crisp low-to-high upward swing arc balancing heavy topspin clearance with penetrating pace.',
      },
      {
        key: 'headPostureRecovery',
        label: 'Quiet Eye, Spine & Recovery',
        score: headRecoveryScore,
        measured: `${Math.round(headStability)}% eye · ${Math.round(avgTrunkLean)}° spine`,
        benchmark: '78%+ eye · <20° spine',
        status: scoreStatus(headRecoveryScore),
        detail:
          headStability < 73 || avgTrunkLean > 23
            ? 'Head lifts or spine tilts off-axis through impact, disrupting contact precision and recovery.'
            : 'Steady Quiet-Eye head lock and upright spine finishing balanced for rapid court recovery.',
      },
    ];

    if (baseGroundScore >= 7.5) {
      strengths.push(`Athletic base (${avgStanceRatio.toFixed(2)}x) and ${Math.round(minKneeAngle)}° leg load fueling upward ground force.`);
    } else {
      corrections.push(
        `Shallow lower-body load (${Math.round(minKneeAngle)}° knee bend, ${avgStanceRatio.toFixed(2)}x base) limits upward drive.`
      );
    }

    if (unitTurnScore >= 7.5) {
      strengths.push(`Effective ${Math.round(maxHipShoulderSep)}° hip-shoulder X-factor coil (${bhTag}) storing rotational torque.`);
    } else {
      corrections.push(
        `Low hip-shoulder separation (${Math.round(maxHipShoulderSep)}° vs ${coilMin}°+ ${bhTag} target) leaks rotational torque.`
      );
    }

    if (contactSpacingScore >= 7.5) {
      strengths.push(`Clean ${Math.round(avgContactElbow)}° contact lever (${contactSpacingRatio.toFixed(2)}x spacing) out in front.`);
    } else {
      corrections.push(
        `Contact elbow measured ${Math.round(avgContactElbow)}° (target ${idealElbowMin}°–${idealElbowMax}° ${bhTag}) — preserve spacing out front.`
      );
    }

    if (kineticSeqScore < 7.2) {
      corrections.push(
        `Early arm-led acceleration (${kineticAccelRatio.toFixed(1)}x whip burst) — let hips lead and relax grip for passive lag.`
      );
    } else if (strengths.length < 3) {
      strengths.push(`Proximal-to-distal chain sequence building a ${kineticAccelRatio.toFixed(1)}x late whip burst.`);
    }

    if (headRecoveryScore < 7.2) {
      corrections.push(
        `Head lock (${Math.round(headStability)}%) or spine tilt (${Math.round(avgTrunkLean)}°) shifts through contact — hold Quiet Eye.`
      );
    } else if (strengths.length < 3) {
      strengths.push(`Steady Quiet-Eye head lock (${Math.round(headStability)}%) and ${Math.round(avgTrunkLean)}° upright spine into recovery.`);
    }
  }

  // Weighted average for overall 10-point rating
  const weights =
    strokeType === 'forehand' || strokeType === 'backhand'
      ? [0.18, 0.18, 0.18, 0.18, 0.16, 0.12]
      : [0.19, 0.21, 0.19, 0.18, 0.13, 0.10];
  const rawOverall = pillarScores.reduce(
    (sum, p, idx) => sum + p.score * (weights[idx] ?? 0.15),
    0
  );
  const overallRating = Number(Math.max(1.0, Math.min(9.9, rawOverall)).toFixed(1));
  const ratingTier = tierFromScore(overallRating);

  // Guarantee at least one strength & one actionable next-level cue
  if (strengths.length === 0 && pillarScores.length > 0) {
    const best = [...pillarScores].sort((a, b) => b.score - a.score)[0];
    strengths.push(`Strongest pillar: ${best.label} (${best.score.toFixed(1)}/10, measured ${best.measured}).`);
  }
  if (corrections.length === 0 && pillarScores.length > 0) {
    const lowest = [...pillarScores].sort((a, b) => a.score - b.score)[0];
    corrections.push(`Primary refinement edge: ${lowest.label} (${lowest.measured}) — push closer to ${lowest.benchmark} under match pressure.`);
  }

  const phases: StrokePhaseMarker[] =
    strokeType === 'serve'
      ? [
          { id: 'load', label: 'Trophy Load', timeSec: loadFrame.timeSec, color: '#38BDF8' },
          { id: 'impact', label: 'Contact Apex', timeSec: impactFrame.timeSec, color: '#D4F032' },
          { id: 'finish', label: 'Landing', timeSec: frames[finishIdx].timeSec, color: '#EA6A3D' },
        ]
      : [
          { id: 'load', label: 'Unit Turn / Load', timeSec: loadFrame.timeSec, color: '#38BDF8' },
          { id: 'impact', label: 'Impact Zone', timeSec: impactFrame.timeSec, color: '#D4F032' },
          { id: 'finish', label: 'Follow-Through', timeSec: frames[finishIdx].timeSec, color: '#EA6A3D' },
        ];

  const keyMetrics: KeyMetricsSummary = {
    minKneeAngle: Number(minKneeAngle.toFixed(1)),
    contactElbowAngle: Number(avgContactElbow.toFixed(1)),
    maxShoulderTilt: Number(maxShoulderTilt.toFixed(1)),
    hipShoulderSep: Number(maxHipShoulderSep.toFixed(1)),
    peakWristSpeed: Number(peakWristSpeed.toFixed(2)),
    headStability: Number(headStability.toFixed(1)),
    stanceRatio: Number(avgStanceRatio.toFixed(2)),
    framesAnalyzed: frames.length,
  };

  const avgVis =
    frames.reduce((acc, f) => {
      const visVals = f.landmarks.map((l) => l.visibility ?? 0.9);
      return acc + visVals.reduce((a, b) => a + b, 0) / Math.max(1, visVals.length);
    }, 0) / frames.length;

  const summary =
    overallRating >= 8.0
      ? `Clean kinetic sequencing across ${frames.length} tracked frames with strong lower-body load and reliable contact leverage.`
      : overallRating >= 6.5
        ? `Solid foundational timing across ${frames.length} frames, with measurable power gains available in torso coil and leg drive.`
        : `Tracked ${frames.length} frames showing early arm-led mechanics; prioritizing knee load and spacing will unlock major consistency.`;

  return {
    overallRating,
    ratingTier,
    summary,
    pillarScores,
    keyMetrics,
    strengths: strengths.slice(0, 4),
    corrections: corrections.slice(0, 4),
    drills: drills.slice(0, 4),
    phases,
    confidence: Number(Math.min(0.99, Math.max(0.5, avgVis)).toFixed(2)),
  };
}

/**
 * Client-side per-frame dynamic form rating fallback (used immediately on live uploaded frames
 * before backend multi-agent arbitration finishes, and for instant live single-frame playback).
 */
export function computeClientFrameRatings(
  frames: FrameKinematics[],
  phases: StrokePhaseMarker[],
  strokeType: StrokeType
): { timeSec: number; score: number; phase: string; cue: string }[] {
  if (frames.length === 0) return [];

  const duration = Math.max(0.2, frames[frames.length - 1].timeSec - frames[0].timeSec);
  const loadT = phases.find((p) => p.id === 'load')?.timeSec ?? frames[0].timeSec + duration * 0.28;
  const impactT =
    phases.find((p) => p.id === 'impact')?.timeSec ?? frames[0].timeSec + duration * 0.56;
  const finishT =
    phases.find((p) => p.id === 'finish')?.timeSec ?? frames[0].timeSec + duration * 0.8;
  const impactHalfWin = Math.max(0.11, Math.min(0.22, duration * 0.08));

  const meanHeadX = frames.reduce((s, f) => s + f.headPos.x, 0) / frames.length;
  const meanHeadY = frames.reduce((s, f) => s + f.headPos.y, 0) / frames.length;

  let is1HBH = false;
  if (strokeType === 'backhand') {
    const impactNearby = frames.filter((f) => Math.abs(f.timeSec - impactT) <= impactHalfWin);
    const sample = impactNearby.length > 0 ? impactNearby : [frames[Math.floor(frames.length * 0.5)]];
    const gapSum = sample.reduce((sum, f) => {
      const ls = f.landmarks[LM.LEFT_SHOULDER];
      const rs = f.landmarks[LM.RIGHT_SHOULDER];
      const lw = f.landmarks[LM.LEFT_WRIST];
      const rw = f.landmarks[LM.RIGHT_WRIST];
      const sw = ls && rs ? Math.max(0.06, Math.hypot(rs.x - ls.x, rs.y - ls.y)) : 0.16;
      return sum + (lw && rw ? Math.hypot(rw.x - lw.x, rw.y - lw.y) / sw : 1.0);
    }, 0);
    is1HBH = gapSum / sample.length > 0.82;
  }

  const raw = frames.map((f) => {
    const t = f.timeSec;
    const minKnee = Math.min(f.angles.leftKnee, f.angles.rightKnee);
    const elbow = f.angles.domElbow;
    const coil = f.angles.hipShoulderSep;
    const tilt = f.angles.shoulderTilt;
    const lean = f.angles.trunkLean;
    const stance = f.angles.stanceRatio;
    const speed = f.wristSpeed;

    const headDrift = Math.hypot(f.headPos.x - meanHeadX, f.headPos.y - meanHeadY) * 100;
    const headScore = rangeScore(Math.max(35, Math.min(99, 100 - headDrift * 4)), 76, 99, 34, 12);
    const baseScore = rangeScore(stance, 1.28, 2.15, 0.55, 0.75);
    const spineScore = rangeScore(lean, 2, 20, 10, 24);

    let phase = 'Ready';
    let score = 7.0;
    let cue = `Base ${stance.toFixed(1)}x`;

    const effLoadT = Math.min(loadT, Math.max(frames[0].timeSec, impactT - impactHalfWin));

    if (Math.abs(t - impactT) <= impactHalfWin) {
      phase = 'Impact';
      const idealEMin =
        strokeType === 'serve'
          ? 148
          : strokeType === 'backhand'
            ? is1HBH
              ? 142
              : 116
            : 126;
      const idealEMax =
        strokeType === 'serve'
          ? 176
          : strokeType === 'backhand'
            ? is1HBH
              ? 176
              : 156
            : 168;
      const elbowS = rangeScore(elbow, idealEMin, idealEMax, 38, 22);
      const speedS =
        strokeType === 'volley'
          ? rangeScore(speed, 1.8, 5.2, 1.5, 4.5)
          : rangeScore(speed, 4.2, 14.0, 3.6, 8);
      score = elbowS * 0.38 + speedS * 0.34 + headScore * 0.16 + spineScore * 0.12;
      cue = elbow < idealEMin - 10 ? `Elbow ${Math.round(elbow)}°` : `Whip ${speed.toFixed(1)} u/s`;
    } else if (t > impactT + impactHalfWin) {
      phase = t <= finishT + 0.25 ? 'Finish' : 'Recover';
      score = spineScore * 0.38 + baseScore * 0.34 + headScore * 0.28;
      cue = `Base ${stance.toFixed(1)}x`;
    } else if (t < effLoadT * 0.55) {
      phase = 'Ready';
      score =
        rangeScore(minKnee, 128, 158, 35, 25) * 0.35 +
        baseScore * 0.3 +
        spineScore * 0.2 +
        headScore * 0.15;
      cue = `Knee ${Math.round(minKnee)}°`;
    } else if (t <= Math.min(effLoadT + Math.max(0, impactT - effLoadT) * 0.42, impactT - impactHalfWin)) {
      phase = 'Load';
      const kneeS = rangeScore(
        minKnee,
        strokeType === 'serve' ? 108 : 114,
        strokeType === 'serve' ? 136 : 142,
        32,
        34
      );
      const coilS =
        strokeType === 'serve'
          ? rangeScore(tilt, 20, 42, 18, 22)
          : rangeScore(coil, 22, 52, 20, 22);
      score = kneeS * 0.42 + coilS * 0.32 + baseScore * 0.14 + spineScore * 0.12;
      cue = minKnee > 148 ? `Stiff ${Math.round(minKnee)}°` : `Knee ${Math.round(minKnee)}°`;
    } else {
      phase = 'Drop';
      const speedS =
        strokeType === 'volley'
          ? rangeScore(speed, 1.4, 5.2, 1.4, 4.5)
          : rangeScore(speed, 2.4, 11.5, 2.2, 8);
      score = speedS * 0.38 + rangeScore(minKnee, 118, 154, 34, 28) * 0.32 + headScore * 0.3;
      cue = `Whip ${speed.toFixed(1)} u/s`;
    }

    return { timeSec: Number(t.toFixed(3)), rawScore: Math.max(1, Math.min(9.9, score)), phase, cue };
  });

  return raw.map((entry, idx) => {
    const prev = raw[Math.max(0, idx - 1)].rawScore;
    const next = raw[Math.min(raw.length - 1, idx + 1)].rawScore;
    const smooth = prev * 0.22 + entry.rawScore * 0.56 + next * 0.22;
    return {
      timeSec: entry.timeSec,
      score: Number(Math.max(1, Math.min(9.9, smooth)).toFixed(1)),
      phase: entry.phase,
      cue: entry.cue,
    };
  });
}
