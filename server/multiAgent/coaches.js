import { clamp } from './kinematics.js';

/**
 * Four distinct Grand Slam coaching specialist agents, each with unique
 * biomechanical priority weights, pillar grading tolerances, and dot/line focus.
 */
export const COACH_PROFILES = [
  {
    id: 'alcaraz',
    name: 'Carlos Alcaraz',
    initials: 'CA',
    role: 'Explosive Kinetic Whip & Athleticism Coach',
    accent: '#D4F032',
    // Serve/Volley weights: [load/knee, coil/tilt, elbow/lever, whip/speed, head/posture, stance/base]
    weights: [0.19, 0.17, 0.16, 0.28, 0.09, 0.11],
    // Groundstroke (FH/BH) weights: [Base&Ground, UnitTurn&Coil, KineticSeq&Lag, Contact&Spacing, SwingArc&Spin, QuietEye&Recovery]
    groundstrokeWeights: [0.16, 0.14, 0.24, 0.14, 0.23, 0.09],
    dotFocus: 'Dominant wrist-lag arc, racket-tip release vector, and explosive upward drive',
  },
  {
    id: 'federer',
    name: 'Roger Federer',
    initials: 'RF',
    role: 'Fluid Leverage, Spacing & Quiet-Eye Coach',
    accent: '#38BDF8',
    weights: [0.13, 0.15, 0.27, 0.15, 0.22, 0.08],
    groundstrokeWeights: [0.12, 0.14, 0.15, 0.26, 0.13, 0.20],
    dotFocus: 'Head quiet-eye anchor, hitting-elbow contact lever, and effortless shoulder alignment',
  },
  {
    id: 'nadal',
    name: 'Rafael Nadal',
    initials: 'RN',
    role: 'Heavy Topspin, Leg Load & X-Factor Torque Coach',
    accent: '#EA6A3D',
    weights: [0.27, 0.26, 0.13, 0.20, 0.06, 0.08],
    groundstrokeWeights: [0.24, 0.24, 0.16, 0.10, 0.20, 0.06],
    dotFocus: 'Deep knee-load dot, hip-to-shoulder X-factor coil line, and vertical hip lift',
  },
  {
    id: 'ferrero',
    name: 'Juan Carlos Ferrero',
    initials: 'JF',
    role: 'Kinetic Sequencing, Spine Axis & Structural Balance Coach',
    accent: '#22C55E',
    weights: [0.18, 0.21, 0.17, 0.14, 0.14, 0.16],
    groundstrokeWeights: [0.18, 0.18, 0.18, 0.15, 0.12, 0.19],
    dotFocus: 'Hip-to-shoulder spine plumb line, ankle stance base anchor, and phase timing',
  },
];

function round1(val) {
  return Number(clamp(val, 1.0, 9.9).toFixed(1));
}

function fmtSec(sec) {
  return `${sec.toFixed(2)}s`;
}

/**
 * Each specialist coach independently grades ALL 6 biomechanical pillars (0..10)
 * using their own Grand Slam technical criteria and cross-metric adjustments.
 */
function gradeAllPillarsForCoach(coachId, bio, strokeType) {
  const {
    pillarScores,
    keyMetrics,
    legDriveLift,
    upwardWhipVel,
    avgTrunkLean,
    backhandStyle,
    contactSpacingRatio = 1.0,
    swingArcDeg = 24,
    kineticAccelRatio = 2.4,
    seqDelaySec = 0.4,
  } = bio;
  const base = (idx) => pillarScores[idx]?.score ?? 6.5;
  const isGroundstroke = strokeType === 'forehand' || strokeType === 'backhand';
  const is1H = backhandStyle === '1HBH';

  // Measure kinetic-chain synchronization spread for Ferrero's structural repeatability check
  const chainRange =
    Math.max(base(0), base(1), base(2), base(3), base(4)) -
    Math.min(base(0), base(1), base(2), base(3), base(4));

  return pillarScores.map((pillar, idx) => {
    let delta = 0;

    if (isGroundstroke) {
      // Groundstroke 6 literature pillars:
      // 0: Base, Balance & Ground Force
      // 1: Unit Turn & X-Factor Coil
      // 2: Kinetic Sequencing & Racket Lag
      // 3: Contact Point, Spacing & Lever
      // 4: Low-to-High Arc & Spin–Pace
      // 5: Quiet Eye, Spine & Recovery
      if (coachId === 'alcaraz') {
        if (idx === 0) {
          delta = legDriveLift >= 3.5 && keyMetrics.stanceRatio >= 1.38 ? 0.35 : keyMetrics.minKneeAngle > 144 ? -0.35 : -0.05;
        } else if (idx === 1) {
          delta = keyMetrics.peakWristSpeed >= 4.8 && keyMetrics.hipShoulderSep >= 24 ? 0.25 : -0.15;
        } else if (idx === 2) {
          // Kinetic Sequencing & Racket Lag (Alcaraz signature pillar)
          delta = kineticAccelRatio >= 2.8 && seqDelaySec >= 0.22 ? 0.45 : kineticAccelRatio < 1.8 || seqDelaySec < 0.14 ? -0.65 : -0.15;
        } else if (idx === 3) {
          delta = contactSpacingRatio >= 1.25 && keyMetrics.peakWristSpeed >= 4.6 ? 0.25 : keyMetrics.contactElbowAngle < 114 ? -0.3 : 0;
        } else if (idx === 4) {
          // Low-to-High Arc & Spin–Pace (Alcaraz signature pillar)
          delta = keyMetrics.peakWristSpeed >= 5.6 && swingArcDeg >= 18 ? 0.45 : keyMetrics.peakWristSpeed < 4.2 ? -0.65 : -0.15;
        } else if (idx === 5) {
          delta = avgTrunkLean <= 23 ? 0.2 : -0.2;
        }
      } else if (coachId === 'federer') {
        if (idx === 0) {
          delta = keyMetrics.headStability >= 82 ? 0.25 : keyMetrics.minKneeAngle > 152 ? -0.25 : 0.05;
        } else if (idx === 1) {
          const idealCoil = is1H ? 32 : 24;
          delta = keyMetrics.hipShoulderSep >= idealCoil && avgTrunkLean <= 18 ? 0.3 : -0.15;
        } else if (idx === 2) {
          delta = seqDelaySec >= 0.2 && keyMetrics.headStability >= 80 ? 0.25 : -0.2;
        } else if (idx === 3) {
          // Contact Point, Spacing & Lever (Federer signature pillar — strictest standard)
          const idealMin = is1H ? 144 : strokeType === 'backhand' ? 118 : 128;
          const spaceMin = is1H ? 1.32 : strokeType === 'backhand' ? 1.05 : 1.25;
          delta =
            keyMetrics.contactElbowAngle >= idealMin && contactSpacingRatio >= spaceMin
              ? 0.45
              : keyMetrics.contactElbowAngle < idealMin - 8 || contactSpacingRatio < spaceMin - 0.18
                ? -0.75
                : -0.2;
        } else if (idx === 4) {
          delta = swingArcDeg >= 16 && swingArcDeg <= 42 && keyMetrics.headStability >= 80 ? 0.25 : -0.15;
        } else if (idx === 5) {
          // Quiet Eye, Spine & Recovery (Federer signature pillar)
          delta =
            keyMetrics.headStability >= 86 && avgTrunkLean <= 15
              ? 0.45
              : keyMetrics.headStability < 76 || avgTrunkLean > 20
                ? -0.7
                : -0.2;
        }
      } else if (coachId === 'nadal') {
        if (idx === 0) {
          // Base, Balance & Ground Force (Nadal signature pillar)
          delta =
            keyMetrics.minKneeAngle <= 132 && legDriveLift >= 3.0 && keyMetrics.stanceRatio >= 1.38
              ? 0.45
              : keyMetrics.minKneeAngle > 142
                ? -0.75
                : -0.2;
        } else if (idx === 1) {
          // Unit Turn & X-Factor Coil (Nadal signature pillar)
          const target = is1H ? 34 : 30;
          delta = keyMetrics.hipShoulderSep >= target ? 0.45 : keyMetrics.hipShoulderSep < target - 8 ? -0.7 : -0.25;
        } else if (idx === 2) {
          delta = keyMetrics.minKneeAngle <= 136 && kineticAccelRatio >= 2.2 ? 0.3 : -0.25;
        } else if (idx === 3) {
          delta = keyMetrics.minKneeAngle <= 138 ? 0.2 : -0.2;
        } else if (idx === 4) {
          // Heavy Low-to-High Topspin Arc (Nadal co-signature pillar)
          delta = swingArcDeg >= 22 && upwardWhipVel >= 0.9 ? 0.45 : swingArcDeg < 14 || upwardWhipVel < 0.35 ? -0.55 : -0.1;
        } else if (idx === 5) {
          delta = keyMetrics.headStability >= 72 ? 0.2 : -0.25;
        }
      } else if (coachId === 'ferrero') {
        if (idx === 0) {
          delta = keyMetrics.stanceRatio >= 1.32 && keyMetrics.minKneeAngle <= 140 ? 0.3 : -0.25;
        } else if (idx === 1) {
          delta = chainRange <= 1.8 && keyMetrics.hipShoulderSep >= 24 ? 0.3 : chainRange >= 3.2 ? -0.45 : -0.1;
        } else if (idx === 2) {
          delta = chainRange <= 2.0 && seqDelaySec >= 0.2 ? 0.3 : -0.3;
        } else if (idx === 3) {
          delta = avgTrunkLean <= 18 && contactSpacingRatio >= 1.2 ? 0.25 : -0.2;
        } else if (idx === 4) {
          delta = avgTrunkLean <= 18 && keyMetrics.peakWristSpeed >= 4.1 ? 0.25 : -0.25;
        } else if (idx === 5) {
          // Quiet Eye, Spine & Recovery (Ferrero co-signature structural pillar)
          delta =
            avgTrunkLean <= 16 && keyMetrics.stanceRatio >= 1.34
              ? 0.45
              : avgTrunkLean > 21 || keyMetrics.stanceRatio < 1.2
                ? -0.65
                : -0.15;
        }
      }
    } else if (coachId === 'alcaraz') {
      // Serve & Volley criteria preserved verbatim
      if (idx === 0) {
        delta = legDriveLift >= 4.0 ? 0.35 : keyMetrics.minKneeAngle > 144 ? -0.35 : -0.1;
      } else if (idx === 1) {
        delta = keyMetrics.peakWristSpeed >= 5.0 ? 0.2 : -0.15;
      } else if (idx === 2) {
        delta =
          keyMetrics.contactElbowAngle >= 118 && keyMetrics.peakWristSpeed >= 4.8
            ? 0.25
            : keyMetrics.contactElbowAngle < 110
              ? -0.3
              : 0;
      } else if (idx === 3) {
        if (strokeType === 'volley') {
          delta = keyMetrics.peakWristSpeed <= 4.6 ? 0.2 : -0.45;
        } else {
          delta =
            keyMetrics.peakWristSpeed >= 5.8 && upwardWhipVel >= 0.8
              ? 0.45
              : keyMetrics.peakWristSpeed < 4.5
                ? -0.65
                : -0.2;
        }
      } else if (idx === 4) {
        delta = avgTrunkLean <= 24 ? 0.25 : -0.2;
      } else if (idx === 5) {
        delta = keyMetrics.stanceRatio >= 1.45 ? 0.3 : keyMetrics.stanceRatio < 1.2 ? -0.35 : 0;
      }
    } else if (coachId === 'federer') {
      if (idx === 0) {
        delta = keyMetrics.headStability >= 82 ? 0.3 : keyMetrics.minKneeAngle > 152 ? -0.25 : 0.1;
      } else if (idx === 1) {
        delta = keyMetrics.hipShoulderSep >= 22 && avgTrunkLean <= 18 ? 0.25 : -0.15;
      } else if (idx === 2) {
        const idealMin = strokeType === 'serve' ? 152 : 128;
        delta =
          keyMetrics.contactElbowAngle >= idealMin && keyMetrics.contactElbowAngle <= 170
            ? 0.4
            : keyMetrics.contactElbowAngle < idealMin - 8
              ? -0.75
              : -0.25;
      } else if (idx === 3) {
        delta = keyMetrics.headStability >= 80 && keyMetrics.peakWristSpeed >= 4.0 ? 0.25 : -0.2;
      } else if (idx === 4) {
        delta =
          keyMetrics.headStability >= 86 && avgTrunkLean <= 15
            ? 0.45
            : keyMetrics.headStability < 76 || avgTrunkLean > 20
              ? -0.7
              : -0.2;
      } else if (idx === 5) {
        delta = avgTrunkLean <= 17 ? 0.2 : -0.2;
      }
    } else if (coachId === 'nadal') {
      if (idx === 0) {
        delta =
          keyMetrics.minKneeAngle <= 132 && legDriveLift >= 3.2
            ? 0.45
            : keyMetrics.minKneeAngle > 142
              ? -0.75
              : -0.2;
      } else if (idx === 1) {
        const coilMetric =
          strokeType === 'serve' ? keyMetrics.maxShoulderTilt : keyMetrics.hipShoulderSep;
        const target = strokeType === 'serve' ? 28 : 30;
        delta = coilMetric >= target ? 0.45 : coilMetric < target - 8 ? -0.7 : -0.25;
      } else if (idx === 2) {
        delta = keyMetrics.minKneeAngle <= 138 ? 0.25 : -0.2;
      } else if (idx === 3) {
        delta = upwardWhipVel >= 1.1 ? 0.4 : upwardWhipVel < 0.35 ? -0.45 : -0.1;
      } else if (idx === 4) {
        delta = keyMetrics.headStability >= 72 ? 0.25 : -0.25;
      } else if (idx === 5) {
        delta = keyMetrics.stanceRatio >= 1.4 ? 0.25 : keyMetrics.stanceRatio < 1.2 ? -0.35 : 0;
      }
    } else if (coachId === 'ferrero') {
      if (idx === 0) {
        delta = keyMetrics.stanceRatio >= 1.32 && keyMetrics.minKneeAngle <= 140 ? 0.25 : -0.25;
      } else if (idx === 1) {
        delta = chainRange <= 1.8 ? 0.3 : chainRange >= 3.0 ? -0.45 : -0.1;
      } else if (idx === 2) {
        delta = chainRange <= 2.0 ? 0.2 : -0.25;
      } else if (idx === 3) {
        delta = avgTrunkLean <= 18 && keyMetrics.peakWristSpeed >= 4.2 ? 0.25 : -0.25;
      } else if (idx === 4) {
        delta = avgTrunkLean <= 16 ? 0.35 : avgTrunkLean > 21 ? -0.55 : -0.15;
      } else if (idx === 5) {
        delta =
          keyMetrics.stanceRatio >= 1.38 && keyMetrics.stanceRatio <= 2.05
            ? 0.45
            : keyMetrics.stanceRatio < 1.24 || keyMetrics.stanceRatio > 2.35
              ? -0.65
              : -0.15;
      }
    }

    return {
      key: pillar.key,
      label: pillar.label,
      score: round1(pillar.score + delta),
      deltaFromBaseline: Number((round1(pillar.score + delta) - pillar.score).toFixed(1)),
    };
  });
}

function computeOverallFromCoachPillars(coachPillars, weights) {
  if (!coachPillars || coachPillars.length === 0) return 5.0;
  const weighted = coachPillars.reduce(
    (sum, p, idx) => sum + p.score * (weights[idx] ?? 1 / coachPillars.length),
    0
  );
  return round1(weighted);
}

/**
 * Round 1: Each specialist independently audits refined dots/lines,
 * grades ALL 6 pillars individually, computes their overall movement rating out of 10,
 * and states their primary diagnosis & drill.
 */
export function runRound1SpecialistAssessments(bio, refinementTelemetry, overlayProposals, strokeType) {
  const { keyMetrics, loadFrame, impactFrame, finishFrame, legDriveLift, avgTrunkLean } = bio;
  const isGroundstroke = strokeType === 'forehand' || strokeType === 'backhand';
  const assessments = [];

  for (const profile of COACH_PROFILES) {
    const coachPillars = gradeAllPillarsForCoach(profile.id, bio, strokeType);
    const activeWeights = isGroundstroke ? profile.groundstrokeWeights : profile.weights;
    const overallRating = computeOverallFromCoachPillars(coachPillars, activeWeights);
    const lowestPillar = [...coachPillars].sort((a, b) => a.score - b.score)[0];
    const highestPillar = [...coachPillars].sort((a, b) => b.score - a.score)[0];

    let statement = '';
    let proposedDrill = '';
    let focusTimeSec = impactFrame.timeSec;
    let focusPhaseLabel = 'Impact Zone';
    let dotLineAudit = '';

    if (profile.id === 'alcaraz') {
      const whipPillar = coachPillars[isGroundstroke ? 4 : 3] ?? lowestPillar;
      statement =
        keyMetrics.peakWristSpeed >= 4.8
          ? `Overall I rate this movement ${overallRating.toFixed(1)}/10, grading ${whipPillar.label} at ${whipPillar.score.toFixed(1)}/10 and ${highestPillar.label} at ${highestPillar.score.toFixed(1)}/10. At ${fmtSec(impactFrame.timeSec)}, the refined wrist-to-racket dot track peaks at ${keyMetrics.peakWristSpeed.toFixed(1)} u/s — loosen the grip even more at ${fmtSec(loadFrame.timeSec)} to sharpen late whip.`
          : `I score this movement ${overallRating.toFixed(1)}/10 overall, marking ${whipPillar.label} down to ${whipPillar.score.toFixed(1)}/10. Peak wrist speed at ${fmtSec(impactFrame.timeSec)} reaches only ${keyMetrics.peakWristSpeed.toFixed(1)} u/s (pro whip target 4.4+ u/s) — unlock wrist lag instead of pushing the ball.`;
      proposedDrill =
        strokeType === 'serve'
          ? 'Explosive Drop-to-Pronation Whip: pause loosely at trophy, feel the racket tip fall vertically behind the back, then snap upward through the ball.'
          : 'Loose-Grip Acceleration Waves: hit 15 balls at 4/10 grip tension focusing purely on accelerating the wrist dot from waist height up over the opposite shoulder.';
      dotLineAudit = `Mapped ${overlayProposals.alcaraz.lines.length} kinetic whip vector and calibrated ${refinementTelemetry.racketVectorsCalibrated} racket-tip frames to grade whip acceleration (${whipPillar.score.toFixed(1)}/10) at ${fmtSec(impactFrame.timeSec)}.`;
    } else if (profile.id === 'federer') {
      const elbowPillar = coachPillars[isGroundstroke ? 3 : 2] ?? lowestPillar;
      const headPillar = coachPillars[isGroundstroke ? 5 : 4] ?? highestPillar;
      statement =
        keyMetrics.contactElbowAngle < 120
          ? `My overall rating is ${overallRating.toFixed(1)}/10, with my toughest grade on ${elbowPillar.label} (${elbowPillar.score.toFixed(1)}/10) and ${headPillar.label} (${headPillar.score.toFixed(1)}/10). At ${fmtSec(impactFrame.timeSec)}, the elbow collapses to ${Math.round(keyMetrics.contactElbowAngle)}° — cleaner spacing and a frozen quiet-eye lock will restore effortless timing.`
          : `I grade the overall movement ${overallRating.toFixed(1)}/10, awarding ${elbowPillar.score.toFixed(1)}/10 for ${elbowPillar.label} and ${headPillar.score.toFixed(1)}/10 for ${headPillar.label}. Quiet-eye lock holds ${Math.round(keyMetrics.headStability)}% into ${fmtSec(impactFrame.timeSec)} with clean ${Math.round(keyMetrics.contactElbowAngle)}° contact leverage.`;
      proposedDrill =
        strokeType === 'serve'
          ? 'Quiet-Chin High-Apex Toss Drill: keep your chin lifted toward contact until after the ball crosses the net tape to protect full arm extension.'
          : 'Free-Hand Spacing & Quiet-Eye Freeze: track the ball with the non-dominant hand parallel to the baseline and hold your gaze on contact for 0.3s after strike.';
      dotLineAudit = `Anchored horizontal quiet-eye line across nose dot (${Math.round(keyMetrics.headStability)}% -> ${headPillar.score.toFixed(1)}/10) and measured hip-to-elbow lever (${Math.round(keyMetrics.contactElbowAngle)}° -> ${elbowPillar.score.toFixed(1)}/10).`;
    } else if (profile.id === 'nadal') {
      const kneePillar = coachPillars[0] ?? lowestPillar;
      const coilPillar = coachPillars[1] ?? lowestPillar;
      focusTimeSec = loadFrame.timeSec;
      focusPhaseLabel = strokeType === 'serve' ? 'Trophy Load' : 'Unit Turn / Load';
      statement =
        keyMetrics.minKneeAngle > 144 || (strokeType !== 'serve' && keyMetrics.hipShoulderSep < 22)
          ? `I rate the overall clip ${overallRating.toFixed(1)}/10 — grading ${kneePillar.label} at ${kneePillar.score.toFixed(1)}/10 and ${coilPillar.label} at ${coilPillar.score.toFixed(1)}/10. At ${fmtSec(loadFrame.timeSec)}, ${Math.round(keyMetrics.minKneeAngle)}° knee angle and ${Math.round(keyMetrics.hipShoulderSep)}° separation leave too much heavy ground-force on the table.`
          : `My overall movement grade is ${overallRating.toFixed(1)}/10, led by ${kneePillar.score.toFixed(1)}/10 on ${kneePillar.label} and ${coilPillar.score.toFixed(1)}/10 on ${coilPillar.label}. Loading down to ${Math.round(keyMetrics.minKneeAngle)}° (+${legDriveLift.toFixed(1)}% hip lift) fuels heavy, high-margin spin.`;
      proposedDrill =
        strokeType === 'serve'
          ? 'Deep Trophy Squat-Drive Serves: load below 128° on the trophy pause and explode upward so both shoes clear the baseline cleanly.'
          : 'Heavy-Ball Squat & Hip-Coil Feed: drop below 132° knee bend before every groundstroke, drive upward through the glutes, and finish high above the shoulder.';
      dotLineAudit = `Isolated deepest knee-load dot (${Math.round(keyMetrics.minKneeAngle)}° -> ${kneePillar.score.toFixed(1)}/10) and shoulder-coil axis (${Math.round(keyMetrics.hipShoulderSep)}° -> ${coilPillar.score.toFixed(1)}/10) at ${fmtSec(loadFrame.timeSec)}.`;
    } else {
      const basePillar = coachPillars[isGroundstroke ? 0 : 5] ?? lowestPillar;
      const spinePillar = coachPillars[isGroundstroke ? 5 : 4] ?? lowestPillar;
      focusTimeSec = finishFrame.timeSec;
      focusPhaseLabel = 'Follow-Through';
      statement =
        avgTrunkLean > 21 || keyMetrics.stanceRatio < 1.22
          ? `Structurally I rate this movement ${overallRating.toFixed(1)}/10, grading ${basePillar.label} at ${basePillar.score.toFixed(1)}/10 and ${spinePillar.label} at ${spinePillar.score.toFixed(1)}/10. A ${keyMetrics.stanceRatio.toFixed(2)}x base and ${Math.round(avgTrunkLean)}° spine tilt at ${fmtSec(impactFrame.timeSec)} interrupt repeatable kinetic sequencing.`
          : `I give this movement ${overallRating.toFixed(1)}/10 overall, scoring ${basePillar.label} at ${basePillar.score.toFixed(1)}/10 and ${spinePillar.label} at ${spinePillar.score.toFixed(1)}/10. The ${keyMetrics.stanceRatio.toFixed(2)}x anchor base and ${Math.round(avgTrunkLean)}° spine axis keep the kinetic chain repeatable into ${fmtSec(finishFrame.timeSec)}.`;
      proposedDrill =
        strokeType === 'serve'
          ? 'Balanced Split-Landing Recovery Drill: land softly inside the baseline on the front foot and immediately recover into an athletic split-step.'
          : '3-Cone Axis & Base Rhythm Drill: widen the stance past 1.4x shoulder width on impact, keep the spine upright through deceleration, and explode back to center.';
      dotLineAudit = `Verified ${refinementTelemetry.boneConstraintsApplied} bone invariants, drew hip-to-shoulder spine axis (${Math.round(avgTrunkLean)}° -> ${spinePillar.score.toFixed(1)}/10), and anchored ${keyMetrics.stanceRatio.toFixed(2)}x base (${basePillar.score.toFixed(1)}/10).`;
    }

    assessments.push({
      ...profile,
      rating: overallRating,
      pillarScores: coachPillars,
      lowestPillar,
      highestPillar,
      priorityPillar: lowestPillar.label,
      priorityScore: lowestPillar.score,
      focusTimeSec,
      focusPhaseLabel,
      dotLineAudit,
      statement,
      proposedDrill,
      proposedLinesCount: overlayProposals[profile.id].lines.length,
      proposedDotsCount: overlayProposals[profile.id].dots.length,
    });
  }

  return { assessments };
}

/**
 * Round 2: Cross-Examination Debate — Coaches directly contest each other's
 * specific pillar scores, overall ratings, and on-screen dot/line priorities.
 */
export function runRound2CrossExamination(assessments, bio, refinementTelemetry, strokeType) {
  const [alcaraz, federer, nadal, ferrero] = assessments;
  const { keyMetrics, loadFrame, impactFrame } = bio;
  const isGroundstroke = strokeType === 'forehand' || strokeType === 'backhand';

  const idxBase = 0;
  const idxCoil = 1;
  const idxContact = isGroundstroke ? 3 : 2;
  const idxWhip = isGroundstroke ? 4 : 3;
  const idxHead = isGroundstroke ? 5 : 4;
  const idxRecovery = isGroundstroke ? 5 : 5;

  const pScore = (coach, idx) => (coach.pillarScores[idx]?.score ?? coach.rating).toFixed(1);
  const pLabel = (idx) => alcaraz.pillarScores[idx]?.label ?? 'Biomechanics';

  const exchanges = [];

  // Exchange 1: Nadal challenges Federer on Base/Load vs Contact Leverage
  exchanges.push({
    id: 'r2-nadal-vs-federer',
    round: 2,
    speakerId: 'nadal',
    speakerName: nadal.name,
    speakerInitials: nadal.initials,
    accent: nadal.accent,
    replyTo: 'Roger Federer',
    focusTimeSec: loadFrame.timeSec,
    focusLabel: `Load ${fmtSec(loadFrame.timeSec)}`,
    message:
      keyMetrics.minKneeAngle > 142
        ? `Roger, you rated ${pLabel(idxBase)} ${pScore(federer, idxBase)}/10 while I graded it ${pScore(nadal, idxBase)}/10 — and overall you're at ${federer.rating.toFixed(1)} vs my ${nadal.rating.toFixed(1)}. At ${Math.round(keyMetrics.minKneeAngle)}° knee angle, you can't score the lower body generously: fixing the leg load first is what creates spacing at contact.`
        : `Roger, you gave ${pLabel(idxContact)} ${pScore(federer, idxContact)}/10 and ${federer.rating.toFixed(1)}/10 overall, whereas I graded ${pLabel(idxBase)} ${pScore(nadal, idxBase)}/10 and ${pLabel(idxCoil)} ${pScore(nadal, idxCoil)}/10 (${nadal.rating.toFixed(1)} overall). Heavy ground force and ${Math.round(keyMetrics.hipShoulderSep)}° coil should carry top weight when judging match weight of shot.`,
  });

  // Exchange 2: Federer counters Nadal on Contact Leverage & Quiet Eye/Posture
  exchanges.push({
    id: 'r2-federer-vs-nadal',
    round: 2,
    speakerId: 'federer',
    speakerName: federer.name,
    speakerInitials: federer.initials,
    accent: federer.accent,
    replyTo: 'Rafael Nadal',
    focusTimeSec: impactFrame.timeSec,
    focusLabel: `Impact ${fmtSec(impactFrame.timeSec)}`,
    message:
      keyMetrics.contactElbowAngle < 122
        ? `Look at the numbers on ${pLabel(idxContact)}, Rafa: I graded it ${pScore(federer, idxContact)}/10 versus your ${pScore(nadal, idxContact)}/10, and ${pLabel(idxHead)} is ${pScore(federer, idxHead)}/10. A jammed ${Math.round(keyMetrics.contactElbowAngle)}° elbow ruins clean ball striking — keep my elbow-lever and eye-plane lines on screen before demanding deeper squats.`
        : `Fair point on leg load, Rafa, yet my stricter grades on ${pLabel(idxContact)} (${pScore(federer, idxContact)}/10) and ${pLabel(idxHead)} (${pScore(federer, idxHead)}/10) prove why clean timing matters most. Don't sacrifice a ${Math.round(keyMetrics.headStability)}% quiet-eye lock chasing extra coil.`,
  });

  // Exchange 3: Alcaraz challenges Council on Whip Trajectory & wrist dot track
  exchanges.push({
    id: 'r2-alcaraz-vs-council',
    round: 2,
    speakerId: 'alcaraz',
    speakerName: alcaraz.name,
    speakerInitials: alcaraz.initials,
    accent: alcaraz.accent,
    replyTo: 'Roger Federer & Rafael Nadal',
    focusTimeSec: impactFrame.timeSec,
    focusLabel: `Impact ${fmtSec(impactFrame.timeSec)}`,
    message: `I scored ${pLabel(idxWhip)} at ${pScore(alcaraz, idxWhip)}/10 (overall ${alcaraz.rating.toFixed(1)}/10) after our backend denoised ${refinementTelemetry.smoothedDotsCount} trajectory dots. Modern ${strokeType} weapons are won in the final 0.12s of wrist acceleration (${keyMetrics.peakWristSpeed.toFixed(1)} u/s) — Patrick should weigh ${pLabel(idxWhip)} heavily in his final pillar arbitration.`,
  });

  // Exchange 4: Juan Carlos Ferrero reconciles the 4 scorecards & hands off to Patrick Mouratoglou
  const minOverall = Math.min(...assessments.map((a) => a.rating)).toFixed(1);
  const maxOverall = Math.max(...assessments.map((a) => a.rating)).toFixed(1);
  const ferreroAnchorIdx = isGroundstroke ? 2 : 4;
  exchanges.push({
    id: 'r2-ferrero-synthesis',
    round: 2,
    speakerId: 'ferrero',
    speakerName: ferrero.name,
    speakerInitials: ferrero.initials,
    accent: ferrero.accent,
    replyTo: 'Carlos Alcaraz & Council',
    focusTimeSec: loadFrame.timeSec,
    focusLabel: `Sequence ${fmtSec(loadFrame.timeSec)}`,
    message: `Across all four cards we span ${minOverall}–${maxOverall}/10 overall, and I graded ${pLabel(idxRecovery)} at ${pScore(ferrero, idxRecovery)}/10 with ${pLabel(ferreroAnchorIdx)} at ${pScore(ferrero, ferreroAnchorIdx)}/10. Without my spine axis (${Math.round(bio.avgTrunkLean)}° lean) and ${keyMetrics.stanceRatio.toFixed(2)}x base holding steady, Carlos's ${pLabel(idxWhip)} grade won't repeat under pressure. Patrick, make the final judgement across all 6 pillars.`,
  });

  return exchanges;
}
