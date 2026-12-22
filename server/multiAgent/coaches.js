import { clamp } from './kinematics.js';

/**
 * Four distinct Grand Slam coaching specialist agents, each with unique
 * biomechanical priority weights, dot/line inspection focus, and coaching philosophy.
 */
export const COACH_PROFILES = [
  {
    id: 'alcaraz',
    name: 'Carlos Alcaraz',
    initials: 'CA',
    role: 'Explosive Kinetic Whip & Athleticism Coach',
    accent: '#D4F032',
    // Weights across the 6 pillar indices: [knee/load, coil/tilt, elbow/lever, whip/speed, head/posture, stance/base]
    weights: [0.19, 0.18, 0.16, 0.28, 0.09, 0.10],
    dotFocus: 'Dominant wrist-lag arc, racket-tip release vector, and explosive upward drive',
  },
  {
    id: 'federer',
    name: 'Roger Federer',
    initials: 'RF',
    role: 'Fluid Leverage, Spacing & Quiet-Eye Coach',
    accent: '#38BDF8',
    weights: [0.13, 0.16, 0.27, 0.15, 0.21, 0.08],
    dotFocus: 'Head quiet-eye anchor, hitting-elbow contact lever, and effortless shoulder alignment',
  },
  {
    id: 'nadal',
    name: 'Rafael Nadal',
    initials: 'RN',
    role: 'Heavy Topspin, Leg Load & X-Factor Torque Coach',
    accent: '#EA6A3D',
    weights: [0.27, 0.26, 0.13, 0.20, 0.06, 0.08],
    dotFocus: 'Deep knee-load dot, hip-to-shoulder X-factor coil line, and vertical hip lift',
  },
  {
    id: 'ferrero',
    name: 'Juan Carlos Ferrero',
    initials: 'JF',
    role: 'Kinetic Sequencing, Spine Axis & Structural Balance Coach',
    accent: '#22C55E',
    weights: [0.18, 0.22, 0.17, 0.14, 0.14, 0.15],
    dotFocus: 'Hip-to-shoulder spine plumb line, ankle stance base anchor, and phase timing',
  },
];

function computeAgentRating(pillarScores, weights, biasAdjustment = 0) {
  if (!pillarScores || pillarScores.length === 0) return 5.0;
  const raw = pillarScores.reduce(
    (sum, p, idx) => sum + p.score * (weights[idx] ?? 0.16),
    0
  );
  return Number(clamp(raw + biasAdjustment, 1.0, 9.9).toFixed(1));
}

function fmtSec(sec) {
  return `${sec.toFixed(2)}s`;
}

/**
 * Round 1: Each specialist independently audits the refined dots/lines,
 * computes their philosophy-weighted rating out of 10, and flags their #1 priority.
 */
export function runRound1SpecialistAssessments(bio, refinementTelemetry, overlayProposals, strokeType) {
  const { pillarScores, keyMetrics, loadFrame, impactFrame, finishFrame, legDriveLift, avgTrunkLean } = bio;
  const p = (idx) => pillarScores[idx] ?? { label: 'Mechanics', score: 6.5, measured: '—', benchmark: '—' };

  const sortedLowest = [...pillarScores].sort((a, b) => a.score - b.score);
  const sortedHighest = [...pillarScores].sort((a, b) => b.score - a.score);
  const weakestPillar = sortedLowest[0] ?? p(0);
  const strongestPillar = sortedHighest[0] ?? p(0);

  const assessments = [];

  // 1. Carlos Alcaraz
  const alcProfile = COACH_PROFILES[0];
  const alcBias = keyMetrics.peakWristSpeed >= 5.2 ? 0.18 : keyMetrics.peakWristSpeed < 3.6 ? -0.22 : 0;
  const alcScore = computeAgentRating(pillarScores, alcProfile.weights, alcBias);
  const alcStatement =
    keyMetrics.peakWristSpeed >= 4.8
      ? `At ${fmtSec(impactFrame.timeSec)}, the refined wrist-to-racket dot track peaks at ${keyMetrics.peakWristSpeed.toFixed(1)} u/s — there is real snap through the ball. To take this from strong to lethal, drop the racket head slightly looser during the ${fmtSec(loadFrame.timeSec)} transition so the whip accelerates even later.`
      : `Watching the wrist-dot trajectory into ${fmtSec(impactFrame.timeSec)}, peak speed tops out at ${keyMetrics.peakWristSpeed.toFixed(1)} u/s (pro whip target 4.4+ u/s). The player is muscling the swing instead of letting the hand lag and explode upward out of the legs.`;
  const alcDrill =
    strokeType === 'serve'
      ? 'Explosive Drop-to-Pronation Whip: pause loosely at trophy, feel the racket tip fall vertically behind the back, then snap upward through the ball.'
      : 'Loose-Grip Acceleration Waves: hit 15 balls at 4/10 grip tension focusing purely on accelerating the wrist dot from waist height up over the opposite shoulder.';

  assessments.push({
    ...alcProfile,
    rating: alcScore,
    priorityPillar: p(3).label,
    priorityScore: p(3).score,
    focusTimeSec: impactFrame.timeSec,
    focusPhaseLabel: 'Impact Zone',
    dotLineAudit: `Mapped ${overlayProposals.alcaraz.lines.length} kinetic whip vector and calibrated ${refinementTelemetry.racketVectorsCalibrated} racket-tip frames to isolate peak acceleration at ${fmtSec(impactFrame.timeSec)}.`,
    statement: alcStatement,
    proposedDrill: alcDrill,
    proposedLinesCount: overlayProposals.alcaraz.lines.length,
    proposedDotsCount: overlayProposals.alcaraz.dots.length,
  });

  // 2. Roger Federer
  const fedProfile = COACH_PROFILES[1];
  const fedBias =
    keyMetrics.headStability >= 82 && keyMetrics.contactElbowAngle >= 126
      ? 0.15
      : keyMetrics.contactElbowAngle < 115
        ? -0.25
        : 0;
  const fedScore = computeAgentRating(pillarScores, fedProfile.weights, fedBias);
  const fedStatement =
    keyMetrics.contactElbowAngle < 120
      ? `My contact-lever line at ${fmtSec(impactFrame.timeSec)} flags a collapsed ${Math.round(keyMetrics.contactElbowAngle)}° hitting elbow — the ball is crowding the body. Paired with ${Math.round(keyMetrics.headStability)}% head lock, clean early spacing and keeping the eyes frozen on contact will fix power and timing effortlessly.`
      : `The quiet-eye anchor dot holds ${Math.round(keyMetrics.headStability)}% stability into ${fmtSec(impactFrame.timeSec)} with a clean ${Math.round(keyMetrics.contactElbowAngle)}° contact lever. That fluid spacing lets the player redirect pace without forcing extra tension.`;
  const fedDrill =
    strokeType === 'serve'
      ? 'Quiet-Chin High-Apex Toss Drill: keep your chin lifted toward contact until after the ball crosses the net tape to protect full arm extension.'
      : 'Free-Hand Spacing & Quiet-Eye Freeze: track the ball with the non-dominant hand parallel to the baseline and hold your gaze on the contact point for 0.3s after impact.';

  assessments.push({
    ...fedProfile,
    rating: fedScore,
    priorityPillar: p(2).label,
    priorityScore: p(2).score,
    focusTimeSec: impactFrame.timeSec,
    focusPhaseLabel: 'Impact Zone',
    dotLineAudit: `Anchored the horizontal quiet-eye line across the nose dot (${Math.round(keyMetrics.headStability)}% stability) and measured hip-to-elbow contact spacing (${Math.round(keyMetrics.contactElbowAngle)}°).`,
    statement: fedStatement,
    proposedDrill: fedDrill,
    proposedLinesCount: overlayProposals.federer.lines.length,
    proposedDotsCount: overlayProposals.federer.dots.length,
  });

  // 3. Rafael Nadal
  const nadProfile = COACH_PROFILES[2];
  const nadBias =
    keyMetrics.minKneeAngle <= 136 && keyMetrics.hipShoulderSep >= 26
      ? 0.2
      : keyMetrics.minKneeAngle > 148
        ? -0.3
        : 0;
  const nadScore = computeAgentRating(pillarScores, nadProfile.weights, nadBias);
  const nadStatement =
    keyMetrics.minKneeAngle > 144 || (strokeType !== 'serve' && keyMetrics.hipShoulderSep < 22)
      ? `Look at the load-knee dot at ${fmtSec(loadFrame.timeSec)}: minimum flexion is only ${Math.round(keyMetrics.minKneeAngle)}° and hip-shoulder separation is ${Math.round(keyMetrics.hipShoulderSep)}°. Without loading deep into the legs and coiling the torso, every heavy ball becomes a flat arm push under pressure.`
      : `At ${fmtSec(loadFrame.timeSec)}, the player commits to a ${Math.round(keyMetrics.minKneeAngle)}° knee load with +${legDriveLift.toFixed(1)}% vertical hip drive and ${Math.round(keyMetrics.hipShoulderSep)}° coil. That ground-force transfer creates heavy, high-margin spin that pushes opponents behind the baseline.`;
  const nadDrill =
    strokeType === 'serve'
      ? 'Deep Trophy Squat-Drive Serves: load below 128° on the trophy pause and explode upward so both shoes clear the baseline cleanly.'
      : 'Heavy-Ball Squat & Hip-Coil Feed: drop below 132° knee bend before every forehand/backhand, drive upward through the glutes, and finish high above the shoulder.';

  assessments.push({
    ...nadProfile,
    rating: nadScore,
    priorityPillar: p(0).label,
    priorityScore: p(0).score,
    focusTimeSec: loadFrame.timeSec,
    focusPhaseLabel: strokeType === 'serve' ? 'Trophy Load' : 'Unit Turn / Load',
    dotLineAudit: `Isolated deepest knee-flexion dot (${Math.round(keyMetrics.minKneeAngle)}° at ${fmtSec(loadFrame.timeSec)}) and traced shoulder-coil axis against vertical hip lift.`,
    statement: nadStatement,
    proposedDrill: nadDrill,
    proposedLinesCount: overlayProposals.nadal.lines.length,
    proposedDotsCount: overlayProposals.nadal.dots.length,
  });

  // 4. Juan Carlos Ferrero
  const ferProfile = COACH_PROFILES[3];
  const ferBias =
    avgTrunkLean <= 18 && keyMetrics.stanceRatio >= 1.32
      ? 0.14
      : avgTrunkLean > 23 || keyMetrics.stanceRatio < 1.15
        ? -0.2
        : 0;
  const ferScore = computeAgentRating(pillarScores, ferProfile.weights, ferBias);
  const ferStatement =
    avgTrunkLean > 21 || keyMetrics.stanceRatio < 1.22
      ? `My spine plumb line shows ${Math.round(avgTrunkLean)}° trunk tilt with a ${keyMetrics.stanceRatio.toFixed(2)}x stance base at ${fmtSec(impactFrame.timeSec)}. Structurally, when the base narrows or the spine tips off-axis, kinetic sequencing breaks down and recovery for the next ball slows.`
      : `Structural balance holds up cleanly: ${keyMetrics.stanceRatio.toFixed(2)}x ankle anchor width and a composed ${Math.round(avgTrunkLean)}° spinal axis at ${fmtSec(impactFrame.timeSec)}. The kinetic chain sequences from feet to hips to torso without losing recovery posture into ${fmtSec(finishFrame.timeSec)}.`;
  const ferDrill =
    strokeType === 'serve'
      ? 'Balanced Split-Landing Recovery Drill: land softly inside the baseline on the front foot and immediately recover into an athletic split-step.'
      : '3-Cone Axis & Base Rhythm Drill: widen the stance past 1.4x shoulder width on impact, keep the spine upright through deceleration, and explode back to center.';

  assessments.push({
    ...ferProfile,
    rating: ferScore,
    priorityPillar: p(5).label,
    priorityScore: p(5).score,
    focusTimeSec: finishFrame.timeSec,
    focusPhaseLabel: 'Follow-Through',
    dotLineAudit: `Verified ${refinementTelemetry.boneConstraintsApplied} bone-length invariants, drew the hip-to-shoulder spine axis (${Math.round(avgTrunkLean)}°), and anchored the ${keyMetrics.stanceRatio.toFixed(2)}x stance base line.`,
    statement: ferStatement,
    proposedDrill: ferDrill,
    proposedLinesCount: overlayProposals.ferrero.lines.length,
    proposedDotsCount: overlayProposals.ferrero.dots.length,
  });

  return { assessments, weakestPillar, strongestPillar };
}

/**
 * Round 2: Cross-Examination Debate — Coaches directly challenge and respond to
 * each other's scores, dot/line priorities, and technical diagnosis.
 */
export function runRound2CrossExamination(assessments, bio, refinementTelemetry, strokeType) {
  const [alcaraz, federer, nadal, ferrero] = assessments;
  const { keyMetrics, loadFrame, impactFrame } = bio;
  const highQuality = assessments.reduce((s, a) => s + a.rating, 0) / assessments.length >= 7.7;

  const exchanges = [];

  // Exchange 1: Nadal challenges Federer (Power/Leg Load vs. Spacing/Quiet-Eye)
  if (keyMetrics.minKneeAngle > 142) {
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
      message: `Roger, your contact-spacing line at ${fmtSec(impactFrame.timeSec)} is accurate, but fixing the arm first treats the symptom. At ${Math.round(keyMetrics.minKneeAngle)}° knee angle, the player starts upright and rushes the upper body — load the legs first and contact spacing opens up naturally.`,
    });
  } else {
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
      message: `Roger gives ${federer.rating.toFixed(1)}/10 for clean spacing, and I agree the upper body looks smooth — yet I rate ${nadal.rating.toFixed(1)}/10 because my X-factor coil line (${Math.round(keyMetrics.hipShoulderSep)}°) and ${Math.round(keyMetrics.minKneeAngle)}° knee load are what truly sustain heavy topspin in long rallies.`,
    });
  }

  // Exchange 2: Federer counters Nadal & critiques dot/line clarity
  if (keyMetrics.contactElbowAngle < 122) {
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
      message: `I hear you Rafa, but asking a player with a jammed ${Math.round(keyMetrics.contactElbowAngle)}° elbow to sit deeper right away will make them even later on fast balls. Keep my elbow-lever and quiet-eye lines prominent on screen — once timing and spacing click, adding knee load becomes effortless.`,
    });
  } else {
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
      message: `Careful not to over-complicate a clean stroke, Rafa. The ${Math.round(keyMetrics.contactElbowAngle)}° contact lever and ${Math.round(keyMetrics.headStability)}% quiet-eye lock are already efficient — extra knee depth only helps if the head stays just as calm on the way up.`,
    });
  }

  // Exchange 3: Alcaraz challenges Ferrero & Federer on modern whip acceleration & tracking dots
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
    message: highQuality
      ? `Both of your points hold, but modern ${strokeType} pace is decided in the final 0.12s before impact. After our backend denoised ${refinementTelemetry.smoothedDotsCount} trajectory dots, my whip vector shows ${keyMetrics.peakWristSpeed.toFixed(1)} u/s — keep the wrist dot trail bright on screen so the player sees the low-to-high acceleration arc.`
      : `Look at my wrist-whip vector into ${fmtSec(impactFrame.timeSec)}: ${keyMetrics.peakWristSpeed.toFixed(1)} u/s shows the hand is pushing instead of whipping. Even with better knee bend or spacing, we need relaxed wrist lag so the racket tip accelerates through the hitting zone.`,
  });

  // Exchange 4: Juan Carlos Ferrero resolves structural sequencing & overlay clutter
  const scoreSpread = (
    Math.max(...assessments.map((a) => a.rating)) -
    Math.min(...assessments.map((a) => a.rating))
  ).toFixed(1);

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
    message: `Our ratings are within ${scoreSpread} points (${Math.min(...assessments.map((a) => a.rating)).toFixed(1)}–${Math.max(...assessments.map((a) => a.rating)).toFixed(1)}), which proves we see the same clip through different priorities. Structurally, my spine axis (${Math.round(bio.avgTrunkLean)}° lean) and ${keyMetrics.stanceRatio.toFixed(2)}x base line must anchor the canvas first — without kinetic order from ground to core, Carlos's wrist whip turns erratic. Patrick, ready for your final call.`,
  });

  return exchanges;
}
