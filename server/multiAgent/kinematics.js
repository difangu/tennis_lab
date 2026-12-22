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
};

export function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function angleBetween(a, b, c) {
  const abx = a.x - b.x;
  const aby = a.y - b.y;
  const cbx = c.x - b.x;
  const cby = c.y - b.y;
  const magAB = Math.hypot(abx, aby);
  const magCB = Math.hypot(cbx, cby);
  if (magAB < 1e-5 || magCB < 1e-5) return 180;
  const cos = clamp((abx * cbx + aby * cby) / (magAB * magCB), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

export function lineSlopeDeg(a, b) {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  if (dx < 1e-5 && dy < 1e-5) return 0;
  return (Math.atan2(dy, Math.max(dx, 1e-4)) * 180) / Math.PI;
}

export function computeFrameKinematics(landmarks, prevFrame, handedness, timeSec, extra = {}) {
  const p = (idx) => landmarks[idx] ?? { x: 0.5, y: 0.5, z: 0, visibility: 0 };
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
  const hipShoulderSep = Math.min(
    62,
    Math.max(zYawDiff * 0.75, widthProjectionSep) + Math.abs(shoulderTilt - hipTilt) * 0.45
  );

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
    const torsoScale = Math.max(
      0.12,
      Math.hypot(shoulderMid.x - hipCenter.x, shoulderMid.y - hipCenter.y)
    );
    const dx = (domW.x - prevFrame.domWrist.x) / torsoScale;
    const dy = (domW.y - prevFrame.domWrist.y) / torsoScale;
    wristSpeed = Math.min(18, Math.hypot(dx, dy) / dt);
    wristVerticalVel = -dy / dt;
  }

  let racketTip = extra.racketTip;
  if (!racketTip) {
    const fx = domW.x - domE.x;
    const fy = domW.y - domE.y;
    const fLen = Math.hypot(fx, fy);
    if (fLen > 0.015) {
      // Blend kinetic wrist lag when speed is accelerating low-to-high
      const lagAngle = wristSpeed > 2.2 ? clamp(-0.22 * (wristVerticalVel / 6), -0.35, 0.35) : 0;
      const baseAngle = Math.atan2(fy, fx) + (isRight ? lagAngle : -lagAngle);
      const len = Math.min(0.175, fLen * 1.48);
      racketTip = {
        x: domW.x + Math.cos(baseAngle) * len,
        y: domW.y + Math.sin(baseAngle) * len,
      };
    }
  }

  return {
    timeSec,
    landmarks,
    angles: {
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
    },
    wristSpeed,
    wristVerticalVel,
    domWrist: { x: domW.x, y: domW.y },
    hipCenter,
    headPos: { x: nose.x, y: nose.y },
    racketTip,
    ballPos: extra.ballPos,
  };
}

export function rangeScore(value, idealMin, idealMax, falloffLow, falloffHigh) {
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

export function scoreStatus(score) {
  if (score >= 7.8) return 'optimal';
  if (score >= 6.0) return 'developing';
  return 'needs_work';
}

export function tierFromScore(score) {
  if (score >= 9.0) return 'Tour-Caliber Kinetic Chain';
  if (score >= 8.0) return 'High-Performance Competitive';
  if (score >= 7.0) return 'Strong Collegiate / Club Standard';
  if (score >= 5.6) return 'Intermediate — Kinetic Energy Leaks';
  return 'Developing — Foundational Mechanics';
}

export function extractClipBiomechanics(frames, strokeType, handedness) {
  const smoothedSpeeds = frames.map((f, idx) => {
    const prev = frames[Math.max(0, idx - 1)].wristSpeed;
    const next = frames[Math.min(frames.length - 1, idx + 1)].wristSpeed;
    return prev * 0.25 + f.wristSpeed * 0.5 + next * 0.25;
  });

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

  let loadIdx = Math.max(0, Math.floor(impactIdx * 0.4));
  let minKneeAngle = 180;
  for (let i = 0; i <= Math.max(1, impactIdx); i++) {
    const k = Math.min(frames[i].angles.leftKnee, frames[i].angles.rightKnee);
    if (k < minKneeAngle) {
      minKneeAngle = k;
      loadIdx = i;
    }
  }

  const finishIdx = Math.min(
    frames.length - 1,
    Math.max(impactIdx + 1, Math.floor(impactIdx + (frames.length - impactIdx) * 0.65))
  );

  const loadFrame = frames[loadIdx];
  const impactFrame = frames[impactIdx];
  const finishFrame = frames[finishIdx];

  const contactWindow = frames.slice(
    Math.max(0, impactIdx - 2),
    Math.min(frames.length, impactIdx + 3)
  );
  const avgContactElbow =
    contactWindow.reduce((sum, f) => sum + f.angles.domElbow, 0) / contactWindow.length;
  const maxShoulderTilt = Math.max(...frames.map((f) => f.angles.shoulderTilt));
  const maxHipShoulderSep = Math.max(...frames.map((f) => f.angles.hipShoulderSep));
  const avgStanceRatio =
    frames.reduce((sum, f) => sum + f.angles.stanceRatio, 0) / frames.length;
  const avgTrunkLean =
    contactWindow.reduce((sum, f) => sum + f.angles.trunkLean, 0) / contactWindow.length;
  const upwardWhipVel = Math.max(...contactWindow.map((f) => f.wristVerticalVel));
  const legDriveLift = Math.max(0, (loadFrame.hipCenter.y - impactFrame.hipCenter.y) * 100);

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
  const headStability = clamp(100 - headJitter * 4.2, 35, 99);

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

  // Build 6 stroke-specific pillar scores
  let pillarScores = [];
  if (strokeType === 'serve') {
    const trophyKnee = rangeScore(minKneeAngle, 108, 134, 34, 38);
    const shoulderTiltScore = rangeScore(maxShoulderTilt, 22, 42, 18, 22);
    const trophyElbow = rangeScore(loadFrame.angles.domElbow, 76, 108, 35, 48);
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
            ? 'Shoulders stay too level during trophy pose, limiting cartwheel torque.'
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
            : 'Explosive forearm pronation and wrist velocity peaking cleanly into contact.',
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
            ? 'Upright knees reduce first-step explosiveness on low volleys.'
            : 'Low athletic center of gravity enabling crisp forward movement.',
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
            ? 'Elbow pulls behind the ribs; keep hands out in front of peripheral vision.'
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
            ? 'Overswinging on the volley; shorten the takeback and punch through.'
            : 'Controlled, compact punch maximizing timing reliability on fast balls.',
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
            ? 'Excessive forward waist collapse off-balances recovery.'
            : 'Balanced forward posture transferring momentum toward the target.',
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
            ? 'Head shifts during contact; lock chin over contact point.'
            : 'Quiet head posture tracking the ball cleanly into the strings.',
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
            : 'Wide, balanced athletic base ready for rapid recovery.',
      },
    ];
  } else {
    const kneeLoadScore = rangeScore(minKneeAngle, 114, 140, 32, 32);
    const coilScore = rangeScore(maxHipShoulderSep, 24, 52, 20, 22);
    const idealElbowMin = strokeType === 'forehand' ? 124 : 132;
    const idealElbowMax = strokeType === 'forehand' ? 164 : 172;
    const elbowScore = rangeScore(avgContactElbow, idealElbowMin, idealElbowMax, 38, 22);
    const whipBonus = upwardWhipVel > 0.8 ? 0.5 : 0;
    const swingSpeedScore = Math.min(
      9.9,
      Number((rangeScore(peakWristSpeed, 4.4, 13.5, 3.6, 8) + whipBonus).toFixed(1))
    );
    const headPostureScore = Number(
      (
        rangeScore(headStability, 78, 99, 32, 10) * 0.65 +
        rangeScore(avgTrunkLean, 4, 21, 10, 24) * 0.35
      ).toFixed(1)
    );
    const stanceScore = rangeScore(avgStanceRatio, 1.32, 2.15, 0.55, 0.75);

    pillarScores = [
      {
        key: 'kneeLoad',
        label: 'Lower-Body Load & Leg Drive',
        score: kneeLoadScore,
        measured: `${Math.round(minKneeAngle)}° load (+${legDriveLift.toFixed(1)}% rise)`,
        benchmark: '114°–140° bend',
        status: scoreStatus(kneeLoadScore),
        detail:
          minKneeAngle > 146
            ? 'Legs remain too straight during loading, forcing the arm to manufacture pace alone.'
            : 'Deep athletic leg coil storing elastic power and driving upward into impact.',
      },
      {
        key: 'kineticCoil',
        label: 'Kinetic Chain & X-Factor Coil',
        score: coilScore,
        measured: `${Math.round(maxHipShoulderSep)}° separation`,
        benchmark: '24°–52° coil',
        status: scoreStatus(coilScore),
        detail:
          maxHipShoulderSep < 22
            ? 'Hips and shoulders rotate together as one block, leaking core rotational torque.'
            : 'Distinct hip-to-shoulder unit turn coiling torso energy cleanly before uncoiling.',
      },
      {
        key: 'armLeverage',
        label: 'Hitting Arm & Contact Leverage',
        score: elbowScore,
        measured: `${Math.round(avgContactElbow)}° at contact`,
        benchmark: `${idealElbowMin}°–${idealElbowMax}° leverage`,
        status: scoreStatus(elbowScore),
        detail:
          avgContactElbow < idealElbowMin - 8
            ? 'Elbow collapses close to the ribs at impact, jamming spacing and shortening lever radius.'
            : 'Clean spacing and optimal arm extension through the hitting zone for heavy ball weight.',
      },
      {
        key: 'swingPath',
        label: 'Swing Velocity & Low-to-High Arc',
        score: swingSpeedScore,
        measured: `${peakWristSpeed.toFixed(1)} u/s peak`,
        benchmark: '4.4+ u/s whip',
        status: scoreStatus(swingSpeedScore),
        detail:
          peakWristSpeed < 3.9
            ? 'Racket-hand acceleration lags through impact; relax the grip to unlock wrist lag.'
            : 'Fluid low-to-high acceleration arc generating heavy topspin and clean whip.',
      },
      {
        key: 'headPosture',
        label: 'Head Stillness & Spine Axis',
        score: headPostureScore,
        measured: `${Math.round(headStability)}% head lock · ${Math.round(avgTrunkLean)}° lean`,
        benchmark: '78%+ lock · <21° lean',
        status: scoreStatus(headPostureScore),
        detail:
          headStability < 73 || avgTrunkLean > 24
            ? 'Upper torso tilts or head pulls up prematurely, hurting clean sweet-spot contact.'
            : 'Balanced spinal axis with quiet head tracking right through contact.',
      },
      {
        key: 'baseBalance',
        label: 'Stance Base & Recovery Width',
        score: stanceScore,
        measured: `${avgStanceRatio.toFixed(2)}x shoulder width`,
        benchmark: '1.32–2.15x base',
        status: scoreStatus(stanceScore),
        detail:
          avgStanceRatio < 1.2
            ? 'Narrow foot base reduces rotational anchor stability during high-speed uncoiling.'
            : 'Wide, grounded athletic stance supporting powerful rotational deceleration.',
      },
    ];
  }

  const phases =
    strokeType === 'serve'
      ? [
          { id: 'load', label: 'Trophy Load', timeSec: loadFrame.timeSec, color: '#38BDF8' },
          { id: 'impact', label: 'Contact Apex', timeSec: impactFrame.timeSec, color: '#D4F032' },
          { id: 'finish', label: 'Landing', timeSec: finishFrame.timeSec, color: '#EA6A3D' },
        ]
      : [
          { id: 'load', label: 'Unit Turn / Load', timeSec: loadFrame.timeSec, color: '#38BDF8' },
          { id: 'impact', label: 'Impact Zone', timeSec: impactFrame.timeSec, color: '#D4F032' },
          { id: 'finish', label: 'Follow-Through', timeSec: finishFrame.timeSec, color: '#EA6A3D' },
        ];

  const avgVis =
    frames.reduce((acc, f) => {
      const visVals = f.landmarks.map((l) => l.visibility ?? 0.9);
      return acc + visVals.reduce((a, b) => a + b, 0) / Math.max(1, visVals.length);
    }, 0) / frames.length;

  return {
    pillarScores,
    phases,
    loadIdx,
    impactIdx,
    finishIdx,
    loadFrame,
    impactFrame,
    finishFrame,
    legDriveLift,
    upwardWhipVel,
    avgTrunkLean,
    maxReachAboveShoulder,
    confidence: Number(clamp(avgVis, 0.5, 0.99).toFixed(2)),
    keyMetrics: {
      minKneeAngle: Number(minKneeAngle.toFixed(1)),
      contactElbowAngle: Number(avgContactElbow.toFixed(1)),
      maxShoulderTilt: Number(maxShoulderTilt.toFixed(1)),
      hipShoulderSep: Number(maxHipShoulderSep.toFixed(1)),
      peakWristSpeed: Number(peakWristSpeed.toFixed(2)),
      headStability: Number(headStability.toFixed(1)),
      stanceRatio: Number(avgStanceRatio.toFixed(2)),
      framesAnalyzed: frames.length,
    },
  };
}

/**
 * Computes a smooth, phase-aware dynamic movement/form rating (1.0..9.9)
 * for EVERY single frame in the video clip, plus a 2-word live metric cue.
 */
export function computePerFrameFormRatings(frames, bio, strokeType, targetOverall = null) {
  if (!Array.isArray(frames) || frames.length === 0) return [];

  const loadT = bio.loadFrame?.timeSec ?? frames[0].timeSec;
  const impactT = bio.impactFrame?.timeSec ?? frames[Math.floor(frames.length * 0.55)].timeSec;
  const finishT = bio.finishFrame?.timeSec ?? frames[frames.length - 1].timeSec;
  const duration = Math.max(0.2, frames[frames.length - 1].timeSec - frames[0].timeSec);
  const impactHalfWin = Math.max(0.11, Math.min(0.22, duration * 0.08));

  // Reference mean head position around load->impact for per-frame head drift check
  const headWindow = frames.slice(
    Math.max(0, bio.loadIdx ?? 0),
    Math.min(frames.length, (bio.impactIdx ?? frames.length - 1) + 4)
  );
  const refHeadX =
    headWindow.reduce((s, f) => s + f.headPos.x, 0) / Math.max(1, headWindow.length);
  const refHeadY =
    headWindow.reduce((s, f) => s + f.headPos.y, 0) / Math.max(1, headWindow.length);

  const rawEntries = frames.map((f, idx) => {
    const t = f.timeSec;
    const minKnee = Math.min(f.angles.leftKnee, f.angles.rightKnee);
    const elbow = f.angles.domElbow;
    const coil = f.angles.hipShoulderSep;
    const tilt = f.angles.shoulderTilt;
    const lean = f.angles.trunkLean;
    const stance = f.angles.stanceRatio;
    const speed = f.wristSpeed;

    const headDrift = Math.hypot(f.headPos.x - refHeadX, f.headPos.y - refHeadY) * 100;
    const frameHeadLock = clamp(100 - headDrift * 4.0, 35, 99);

    const baseScore = rangeScore(stance, 1.28, 2.15, 0.55, 0.75);
    const spineScore = rangeScore(lean, 2, 20, 10, 24);
    const headScore = rangeScore(frameHeadLock, 76, 99, 34, 12);

    let phase = 'Ready';
    let score = 7.0;
    let cue = `Base ${stance.toFixed(1)}x`;

    const effLoadT = Math.min(loadT, Math.max(frames[0].timeSec, impactT - impactHalfWin));

    if (Math.abs(t - impactT) <= impactHalfWin) {
      phase = 'Impact';
      const idealEMin = strokeType === 'serve' ? 148 : strokeType === 'backhand' ? 130 : 124;
      const idealEMax = strokeType === 'serve' ? 176 : strokeType === 'backhand' ? 172 : 165;
      const elbowS = rangeScore(elbow, idealEMin, idealEMax, 38, 22);
      const speedS =
        strokeType === 'volley'
          ? rangeScore(speed, 1.8, 5.2, 1.5, 4.5)
          : rangeScore(speed, 4.2, 14.0, 3.6, 8);
      score = elbowS * 0.38 + speedS * 0.34 + headScore * 0.16 + spineScore * 0.12;
      cue =
        elbow < idealEMin - 10
          ? `Elbow ${Math.round(elbow)}°`
          : speedS >= elbowS
            ? `Whip ${speed.toFixed(1)} u/s`
            : `Elbow ${Math.round(elbow)}°`;
    } else if (t > impactT + impactHalfWin) {
      phase = t <= finishT + 0.25 ? 'Finish' : 'Recover';
      const finBase = rangeScore(stance, 1.24, 2.2, 0.55, 0.75);
      const finSpine = rangeScore(lean, 2, 21, 10, 24);
      const finKnee = rangeScore(minKnee, 128, 168, 35, 20);
      score = finSpine * 0.36 + finBase * 0.34 + headScore * 0.18 + finKnee * 0.12;
      cue = finSpine < finBase ? `Spine ${Math.round(lean)}°` : `Base ${stance.toFixed(1)}x`;
    } else if (t < effLoadT * 0.55) {
      phase = 'Ready';
      const readyKnee = rangeScore(minKnee, 128, 158, 35, 25);
      score = readyKnee * 0.35 + baseScore * 0.3 + spineScore * 0.2 + headScore * 0.15;
      cue = `Knee ${Math.round(minKnee)}°`;
    } else if (t <= Math.min(effLoadT + Math.max(0, impactT - effLoadT) * 0.42, impactT - impactHalfWin)) {
      phase = 'Load';
      if (strokeType === 'serve') {
        const kneeS = rangeScore(minKnee, 108, 136, 34, 38);
        const tiltS = rangeScore(tilt, 20, 42, 18, 22);
        const elbowS = rangeScore(elbow, 74, 112, 35, 48);
        score = kneeS * 0.4 + tiltS * 0.3 + elbowS * 0.2 + headScore * 0.1;
        cue = kneeS < tiltS ? `Knee ${Math.round(minKnee)}°` : `Tilt ${Math.round(tilt)}°`;
      } else if (strokeType === 'volley') {
        const kneeS = rangeScore(minKnee, 120, 148, 30, 28);
        const elbowS = rangeScore(elbow, 115, 152, 32, 28);
        score = kneeS * 0.38 + elbowS * 0.28 + baseScore * 0.2 + headScore * 0.14;
        cue = `Knee ${Math.round(minKnee)}°`;
      } else {
        const kneeS = rangeScore(minKnee, 114, 142, 32, 32);
        const coilS = rangeScore(coil, 22, 52, 20, 22);
        score = kneeS * 0.42 + coilS * 0.32 + baseScore * 0.14 + spineScore * 0.12;
        cue =
          minKnee > 148
            ? `Stiff ${Math.round(minKnee)}°`
            : coilS < kneeS
              ? `Coil ${Math.round(coil)}°`
              : `Knee ${Math.round(minKnee)}°`;
      }
    } else {
      phase = 'Drop';
      const driveKnee = rangeScore(minKnee, 118, 154, 34, 28);
      const buildSpeed =
        strokeType === 'volley'
          ? rangeScore(speed, 1.4, 5.2, 1.4, 4.5)
          : rangeScore(speed, 2.4, 11.5, 2.2, 8);
      const coilS = strokeType === 'serve' ? rangeScore(tilt, 16, 40, 16, 22) : rangeScore(coil, 18, 50, 18, 24);
      score = buildSpeed * 0.34 + driveKnee * 0.28 + coilS * 0.22 + headScore * 0.16;
      cue = `Whip ${speed.toFixed(1)} u/s`;
    }

    return {
      index: idx,
      timeSec: Number(t.toFixed(3)),
      rawScore: clamp(score, 1.0, 9.9),
      phase,
      cue,
    };
  });

  // 3-point Gaussian temporal smoothing so live frame score glides smoothly without flickering
  const smoothed = rawEntries.map((entry, idx) => {
    const prev = rawEntries[Math.max(0, idx - 1)].rawScore;
    const next = rawEntries[Math.min(rawEntries.length - 1, idx + 1)].rawScore;
    return prev * 0.22 + entry.rawScore * 0.56 + next * 0.22;
  });

  // Gently align clip-wide curve center toward Patrick Mouratoglou's arbitrated overall score (bounded ±0.65)
  let offset = 0;
  if (typeof targetOverall === 'number' && targetOverall > 0 && smoothed.length > 0) {
    const meanRaw = smoothed.reduce((a, b) => a + b, 0) / smoothed.length;
    offset = clamp((targetOverall - meanRaw) * 0.55, -0.65, 0.65);
  }

  return rawEntries.map((entry, idx) => ({
    timeSec: entry.timeSec,
    score: Number(clamp(smoothed[idx] + offset, 1.0, 9.9).toFixed(1)),
    phase: entry.phase,
    cue: entry.cue,
  }));
}
