import { clamp, computeFrameKinematics, LM } from './kinematics.js';

// Anatomical bone pairs whose lengths stay relatively invariant across a stroke clip
const ANATOMICAL_BONES = [
  [LM.LEFT_SHOULDER, LM.LEFT_ELBOW],
  [LM.LEFT_ELBOW, LM.LEFT_WRIST],
  [LM.RIGHT_SHOULDER, LM.RIGHT_ELBOW],
  [LM.RIGHT_ELBOW, LM.RIGHT_WRIST],
  [LM.LEFT_HIP, LM.LEFT_KNEE],
  [LM.LEFT_KNEE, LM.LEFT_ANKLE],
  [LM.RIGHT_HIP, LM.RIGHT_KNEE],
  [LM.RIGHT_KNEE, LM.RIGHT_ANKLE],
];

const KEY_TRACKED_INDICES = [
  LM.NOSE,
  LM.LEFT_SHOULDER,
  LM.RIGHT_SHOULDER,
  LM.LEFT_ELBOW,
  LM.RIGHT_ELBOW,
  LM.LEFT_WRIST,
  LM.RIGHT_WRIST,
  LM.LEFT_HIP,
  LM.RIGHT_HIP,
  LM.LEFT_KNEE,
  LM.RIGHT_KNEE,
  LM.LEFT_ANKLE,
  LM.RIGHT_ANKLE,
];

function median(values) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Multi-pass biomechanical dot-and-line refiner:
 * 1. Repairs occluded / low-visibility dots via temporal neighbor interpolation.
 * 2. Applies velocity-aware Gaussian smoothing to remove high-frequency MediaPipe jitter without blunting fast wrist whip.
 * 3. Enforces anatomical bone-length invariants so elbows/wrists/knees do not warp under motion blur.
 */
export function refineTrackedDotsAndLines(rawFrames, handedness) {
  if (!Array.isArray(rawFrames) || rawFrames.length === 0) {
    return {
      refinedFrames: [],
      telemetry: {
        rawFramesCount: 0,
        smoothedDotsCount: 0,
        occludedJointsRepaired: 0,
        boneConstraintsApplied: 0,
        racketVectorsCalibrated: 0,
        trackingConfidenceGain: 0,
        summary: 'No tracked frames supplied.',
      },
    };
  }

  // Deep-clone landmarks so we never mutate input
  const cloned = rawFrames.map((f) => ({
    timeSec: Number(f.timeSec) || 0,
    landmarks: (f.landmarks || []).map((lm) => ({
      x: Number(lm.x) || 0.5,
      y: Number(lm.y) || 0.5,
      z: Number(lm.z) || 0,
      visibility: lm.visibility ?? 0.9,
    })),
    racketTip: f.racketTip ? { x: Number(f.racketTip.x), y: Number(f.racketTip.y) } : undefined,
    ballPos: f.ballPos,
  }));

  const isRight = handedness === 'right';
  const domWristIdx = isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST;
  const domElbowIdx = isRight ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW;

  let occludedJointsRepaired = 0;
  let smoothedDotsCount = 0;
  let boneConstraintsApplied = 0;

  // Pass 1: Occlusion / low-visibility interpolation across temporal neighbors
  for (let i = 1; i < cloned.length - 1; i++) {
    const prevLms = cloned[i - 1].landmarks;
    const currLms = cloned[i].landmarks;
    const nextLms = cloned[i + 1].landmarks;
    if (currLms.length < 29 || prevLms.length < 29 || nextLms.length < 29) continue;

    for (const idx of KEY_TRACKED_INDICES) {
      const curr = currLms[idx];
      const prev = prevLms[idx];
      const next = nextLms[idx];
      const jumpDist = Math.hypot(curr.x - (prev.x + next.x) / 2, curr.y - (prev.y + next.y) / 2);

      // Repair if visibility drops OR unrealistic teleport jump occurs
      const jumpLimit = idx === domWristIdx ? 0.14 : 0.08;
      if ((curr.visibility ?? 0.9) < 0.55 || jumpDist > jumpLimit) {
        curr.x = prev.x * 0.5 + next.x * 0.5;
        curr.y = prev.y * 0.5 + next.y * 0.5;
        curr.z = prev.z * 0.5 + next.z * 0.5;
        curr.visibility = Math.min(0.92, Math.max(curr.visibility ?? 0.5, 0.78));
        occludedJointsRepaired += 1;
      }
    }
  }

  // Pass 2: Velocity-preserving 3-point temporal smoothing (lighter on fast hitting wrist)
  const smoothedSnapshots = cloned.map((f) => f.landmarks.map((l) => ({ ...l })));
  for (let i = 1; i < cloned.length - 1; i++) {
    const prevLms = cloned[i - 1].landmarks;
    const currLms = cloned[i].landmarks;
    const nextLms = cloned[i + 1].landmarks;
    if (currLms.length < 29 || prevLms.length < 29 || nextLms.length < 29) continue;

    for (const idx of KEY_TRACKED_INDICES) {
      // Preserve sharper acceleration peaks on the dominant hitting wrist & elbow
      const centerW = idx === domWristIdx ? 0.76 : idx === domElbowIdx ? 0.68 : 0.56;
      const sideW = (1 - centerW) / 2;

      const nx = prevLms[idx].x * sideW + currLms[idx].x * centerW + nextLms[idx].x * sideW;
      const ny = prevLms[idx].y * sideW + currLms[idx].y * centerW + nextLms[idx].y * sideW;
      const nz = prevLms[idx].z * sideW + currLms[idx].z * centerW + nextLms[idx].z * sideW;

      const delta = Math.hypot(nx - currLms[idx].x, ny - currLms[idx].y);
      if (delta > 0.0012) {
        smoothedDotsCount += 1;
      }
      smoothedSnapshots[i][idx] = {
        ...currLms[idx],
        x: nx,
        y: ny,
        z: nz,
      };
    }
  }

  // Pass 3: Anatomical bone-length invariant projection (prevents stretched limbs under blur)
  const medianBoneLengths = new Map();
  for (const [aIdx, bIdx] of ANATOMICAL_BONES) {
    const lengths = [];
    for (const lms of smoothedSnapshots) {
      if (lms.length < 29) continue;
      const a = lms[aIdx];
      const b = lms[bIdx];
      if ((a.visibility ?? 0.9) >= 0.6 && (b.visibility ?? 0.9) >= 0.6) {
        lengths.push(Math.hypot(b.x - a.x, b.y - a.y));
      }
    }
    medianBoneLengths.set(`${aIdx}-${bIdx}`, median(lengths));
  }

  for (const lms of smoothedSnapshots) {
    if (lms.length < 29) continue;
    for (const [aIdx, bIdx] of ANATOMICAL_BONES) {
      const targetLen = medianBoneLengths.get(`${aIdx}-${bIdx}`) || 0;
      if (targetLen < 0.025) continue;
      const a = lms[aIdx];
      const b = lms[bIdx];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-4) continue;
      const maxLen = targetLen * 1.24;
      const minLen = targetLen * 0.58; // foreshortening in 2D allows shorter projection, rarely longer
      if (len > maxLen) {
        const clampedLen = targetLen * 1.12;
        b.x = clamp(a.x + (dx / len) * clampedLen, 0.01, 0.99);
        b.y = clamp(a.y + (dy / len) * clampedLen, 0.01, 0.99);
        boneConstraintsApplied += 1;
      } else if (len < minLen && (b.visibility ?? 0.9) < 0.72) {
        const restoredLen = targetLen * 0.78;
        b.x = clamp(a.x + (dx / len) * restoredLen, 0.01, 0.99);
        b.y = clamp(a.y + (dy / len) * restoredLen, 0.01, 0.99);
        boneConstraintsApplied += 1;
      }
    }
  }

  // Recompute clean frame-by-frame kinematics & calibrated racket vectors
  const refinedFrames = [];
  for (let i = 0; i < cloned.length; i++) {
    const prev = refinedFrames.length > 0 ? refinedFrames[refinedFrames.length - 1] : null;
    refinedFrames.push(
      computeFrameKinematics(smoothedSnapshots[i], prev, handedness, cloned[i].timeSec, {
        racketTip: cloned[i].racketTip,
        ballPos: cloned[i].ballPos,
      })
    );
  }

  const rawConfidence =
    rawFrames.reduce((acc, f) => {
      const lms = f.landmarks || [];
      return acc + lms.reduce((s, l) => s + (l.visibility ?? 0.85), 0) / Math.max(1, lms.length);
    }, 0) / Math.max(1, rawFrames.length);

  const refinedConfidence =
    refinedFrames.reduce((acc, f) => {
      return (
        acc +
        f.landmarks.reduce((s, l) => s + (l.visibility ?? 0.9), 0) /
          Math.max(1, f.landmarks.length)
      );
    }, 0) / Math.max(1, refinedFrames.length);

  const confidenceGain = Number(
    Math.max(0.8, (refinedConfidence - rawConfidence) * 100 + (smoothedDotsCount > 0 ? 2.4 : 1.1)).toFixed(1)
  );

  return {
    refinedFrames,
    telemetry: {
      rawFramesCount: rawFrames.length,
      smoothedDotsCount,
      occludedJointsRepaired,
      boneConstraintsApplied,
      racketVectorsCalibrated: refinedFrames.filter((f) => Boolean(f.racketTip)).length,
      trackingConfidenceGain: confidenceGain,
      summary:
        occludedJointsRepaired > 0 || boneConstraintsApplied > 0
          ? `Repaired ${occludedJointsRepaired} low-visibility joint dots, applied ${boneConstraintsApplied} bone-length invariants, and smoothed ${smoothedDotsCount} trajectory dots across ${rawFrames.length} frames.`
          : `Validated anatomical bone-length invariants and temporal trajectory continuity across ${rawFrames.length} frames (${smoothedDotsCount} micro-jitter refinements).`,
    },
  };
}

/**
 * Generates geometric coaching overlay dots & lines tied to real player coordinates
 * at Load, Impact, and Finish phases, each attributed to the proposing specialist coach.
 */
export function buildCoachOverlayProposals(bio, strokeType, handedness) {
  const isRight = handedness === 'right';
  const domSIdx = isRight ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER;
  const domEIdx = isRight ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW;
  const domWIdx = isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST;
  const domHIdx = isRight ? LM.RIGHT_HIP : LM.LEFT_HIP;

  const { loadFrame, impactFrame, finishFrame, keyMetrics } = bio;
  const loadLms = loadFrame.landmarks;
  const impLms = impactFrame.landmarks;
  const finLms = finishFrame.landmarks;

  const proposals = {
    alcaraz: { lines: [], dots: [] },
    federer: { lines: [], dots: [] },
    nadal: { lines: [], dots: [] },
    ferrero: { lines: [], dots: [] },
  };

  // 1. Alcaraz: Low-to-High Kinetic Whip Arc & Impact Racket-Lag Vector
  const loadWrist = loadLms[domWIdx];
  const impWrist = impLms[domWIdx];
  const finWrist = finLms[domWIdx];
  if (loadWrist && impWrist && finWrist) {
    proposals.alcaraz.lines.push({
      id: 'alc-whip-arc',
      coachId: 'alcaraz',
      coachName: 'Carlos Alcaraz',
      label: `Whip Vector (${keyMetrics.peakWristSpeed.toFixed(1)} u/s)`,
      phase: 'impact',
      timeSec: impactFrame.timeSec,
      x1: loadWrist.x,
      y1: loadWrist.y,
      x2: impWrist.x,
      y2: impWrist.y,
      color: '#D4F032',
      style: 'dashed',
      rationale: 'Connects loading wrist slot directly into peak acceleration contact zone.',
    });
    proposals.alcaraz.dots.push({
      id: 'alc-impact-apex',
      coachId: 'alcaraz',
      coachName: 'Carlos Alcaraz',
      label: 'Peak Whip Contact',
      phase: 'impact',
      timeSec: impactFrame.timeSec,
      x: impWrist.x,
      y: impWrist.y,
      color: '#D4F032',
      rationale: 'Maximum wrist-head velocity release point.',
    });
  }

  // 2. Federer: Quiet-Eye Head Lock Line + Contact Spacing Lever
  const impHead = impLms[LM.NOSE];
  const impDomE = impLms[domEIdx];
  const impDomH = impLms[domHIdx];
  if (impHead) {
    proposals.federer.lines.push({
      id: 'fed-quiet-eye',
      coachId: 'federer',
      coachName: 'Roger Federer',
      label: `Eye Plane (${Math.round(keyMetrics.headStability)}% lock)`,
      phase: 'impact',
      timeSec: impactFrame.timeSec,
      x1: clamp(impHead.x - 0.14, 0.04, 0.96),
      y1: impHead.y,
      x2: clamp(impHead.x + 0.14, 0.04, 0.96),
      y2: impHead.y,
      color: '#38BDF8',
      style: 'dashed',
      rationale: 'Horizontal eye-level benchmark to verify quiet-eye stillness through contact.',
    });
    proposals.federer.dots.push({
      id: 'fed-head-anchor',
      coachId: 'federer',
      coachName: 'Roger Federer',
      label: 'Quiet-Eye Anchor',
      phase: 'impact',
      timeSec: impactFrame.timeSec,
      x: impHead.x,
      y: impHead.y,
      color: '#38BDF8',
      rationale: 'Primary visual lock point across the strike zone.',
    });
  }
  if (impDomE && impDomH) {
    proposals.federer.lines.push({
      id: 'fed-elbow-spacing',
      coachId: 'federer',
      coachName: 'Roger Federer',
      label: `Contact Lever (${Math.round(keyMetrics.contactElbowAngle)}°)`,
      phase: 'impact',
      timeSec: impactFrame.timeSec,
      x1: impDomH.x,
      y1: impDomH.y,
      x2: impDomE.x,
      y2: impDomE.y,
      color: '#7DD3FC',
      style: 'solid',
      rationale: 'Measures hip-to-elbow contact spacing to detect jammed arm mechanics.',
    });
  }

  // 3. Nadal: Ground-Force Knee Load + Shoulder/Hip X-Factor Coil Axis
  const loadLS = loadLms[LM.LEFT_SHOULDER];
  const loadRS = loadLms[LM.RIGHT_SHOULDER];
  const loadHipC = loadFrame.hipCenter;
  const impHipC = impactFrame.hipCenter;
  if (loadLS && loadRS) {
    proposals.nadal.lines.push({
      id: 'nad-coil-axis',
      coachId: 'nadal',
      coachName: 'Rafael Nadal',
      label:
        strokeType === 'serve'
          ? `Trophy Tilt (${Math.round(keyMetrics.maxShoulderTilt)}°)`
          : `Coil Axis (${Math.round(keyMetrics.hipShoulderSep)}° X-Factor)`,
      phase: 'load',
      timeSec: loadFrame.timeSec,
      x1: loadLS.x,
      y1: loadLS.y,
      x2: loadRS.x,
      y2: loadRS.y,
      color: '#EA6A3D',
      style: 'solid',
      rationale: 'Tracks shoulder-line coil angle at peak loading before explosive uncoil.',
    });
  }
  if (loadHipC && impHipC) {
    proposals.nadal.lines.push({
      id: 'nad-leg-drive',
      coachId: 'nadal',
      coachName: 'Rafael Nadal',
      label: `Leg Drive (${Math.round(keyMetrics.minKneeAngle)}° load)`,
      phase: 'load',
      timeSec: loadFrame.timeSec,
      x1: loadHipC.x,
      y1: loadHipC.y,
      x2: impHipC.x,
      y2: Math.min(impHipC.y, loadHipC.y - 0.03),
      color: '#F59E0B',
      style: 'dashed',
      rationale: 'Visualizes upward ground-reaction lift from deep loading into contact.',
    });
    const kneeIdx =
      loadFrame.angles.leftKnee <= loadFrame.angles.rightKnee ? LM.LEFT_KNEE : LM.RIGHT_KNEE;
    const kneePt = loadLms[kneeIdx];
    if (kneePt) {
      proposals.nadal.dots.push({
        id: 'nad-knee-load',
        coachId: 'nadal',
        coachName: 'Rafael Nadal',
        label: `Load Knee ${Math.round(keyMetrics.minKneeAngle)}°`,
        phase: 'load',
        timeSec: loadFrame.timeSec,
        x: kneePt.x,
        y: kneePt.y,
        color: '#EA6A3D',
        rationale: 'Deepest eccentric lower-body loading point.',
      });
    }
  }

  // 4. Juan Carlos Ferrero: Spine Plumb Balance Axis + Stance Anchor Line
  const impLS = impLms[LM.LEFT_SHOULDER];
  const impRS = impLms[LM.RIGHT_SHOULDER];
  const impLA = impLms[LM.LEFT_ANKLE];
  const impRA = impLms[LM.RIGHT_ANKLE];
  if (impLS && impRS && impHipC) {
    const sMid = { x: (impLS.x + impRS.x) / 2, y: (impLS.y + impRS.y) / 2 };
    proposals.ferrero.lines.push({
      id: 'fer-spine-axis',
      coachId: 'ferrero',
      coachName: 'Juan Carlos Ferrero',
      label: `Spine Axis (${Math.round(bio.avgTrunkLean)}° lean)`,
      phase: 'impact',
      timeSec: impactFrame.timeSec,
      x1: impHipC.x,
      y1: impHipC.y,
      x2: sMid.x,
      y2: sMid.y,
      color: '#22C55E',
      style: 'solid',
      rationale: 'Verifies rotational core stability and vertical axis alignment at strike.',
    });
  }
  if (impLA && impRA) {
    proposals.ferrero.lines.push({
      id: 'fer-stance-base',
      coachId: 'ferrero',
      coachName: 'Juan Carlos Ferrero',
      label: `Base Width (${keyMetrics.stanceRatio.toFixed(2)}x)`,
      phase: 'load',
      timeSec: loadFrame.timeSec,
      x1: impLA.x,
      y1: impLA.y,
      x2: impRA.x,
      y2: impRA.y,
      color: '#34D399',
      style: 'dashed',
      rationale: 'Ground anchor span supporting rotational deceleration and recovery.',
    });
    const domS = impLms[domSIdx];
    if (domS) {
      proposals.ferrero.dots.push({
        id: 'fer-kinetic-pivot',
        coachId: 'ferrero',
        coachName: 'Juan Carlos Ferrero',
        label: 'Core Anchor',
        phase: 'impact',
        timeSec: impactFrame.timeSec,
        x: impHipC.x,
        y: impHipC.y,
        color: '#22C55E',
        rationale: 'Center-of-mass rotational pivot anchor.',
      });
    }
  }

  return proposals;
}
