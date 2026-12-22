import {
  clamp,
  computePerFrameFormRatings,
  extractClipBiomechanics,
  scoreStatus,
  tierFromScore,
} from './kinematics.js';
import { buildCoachOverlayProposals, refineTrackedDotsAndLines } from './dotLineRefiner.js';
import { runRound1SpecialistAssessments, runRound2CrossExamination } from './coaches.js';

// Patrick Mouratoglou's domain-authority weights per pillar index (0..5):
// Every coach votes on every pillar, while the specialist owning that biomechanical domain carries 34% weight.
const PILLAR_ARBITRATION_WEIGHTS = [
  // 0: Lower-Body Load / Trophy Knee (Nadal lead authority)
  { lead: 'nadal', leadName: 'Rafael Nadal', w: { alcaraz: 0.22, federer: 0.20, nadal: 0.36, ferrero: 0.22 } },
  // 1: X-Factor Coil / Shoulder Tilt (Nadal & Ferrero co-lead, Nadal primary)
  { lead: 'nadal', leadName: 'Rafael Nadal', w: { alcaraz: 0.20, federer: 0.20, nadal: 0.34, ferrero: 0.26 } },
  // 2: Contact Arm Leverage / Elbow (Federer lead authority)
  { lead: 'federer', leadName: 'Roger Federer', w: { alcaraz: 0.22, federer: 0.36, nadal: 0.20, ferrero: 0.22 } },
  // 3: Swing Whip Velocity / Acceleration (Alcaraz lead authority)
  { lead: 'alcaraz', leadName: 'Carlos Alcaraz', w: { alcaraz: 0.36, federer: 0.20, nadal: 0.24, ferrero: 0.20 } },
  // 4: Head Stillness & Spine Axis (Federer & Ferrero co-lead, Federer primary)
  { lead: 'federer', leadName: 'Roger Federer', w: { alcaraz: 0.18, federer: 0.34, nadal: 0.18, ferrero: 0.30 } },
  // 5: Stance Base & Recovery Balance (Juan Carlos Ferrero lead authority)
  { lead: 'ferrero', leadName: 'Juan Carlos Ferrero', w: { alcaraz: 0.24, federer: 0.20, nadal: 0.20, ferrero: 0.36 } },
];

const OVERALL_PILLAR_WEIGHTS = [0.19, 0.20, 0.19, 0.18, 0.13, 0.11];

/**
 * Leading Orchestrator Agent: Patrick Mouratoglou
 * Coordinates:
 *  1. Multi-pass Dot & Line Tracking Refinement
 *  2. Round 1 Independent Specialist Scoring across ALL 6 Pillars + Overall Rating
 *  3. Round 2 Structured Cross-Examination Debate over specific pillar gaps
 *  4. Round 3 Patrick Mouratoglou Final Judgement on EVERY Pillar, Overall Rating (/10),
 *     Consensus Dots & Lines, and Executive Coaching Summary
 */
export function runMultiAgentCoachingCouncil({
  frames,
  strokeType = 'forehand',
  handedness = 'right',
  clipName = 'Tennis Clip',
  manualAnnotationsCount = 0,
}) {
  const safeStroke = ['forehand', 'backhand', 'serve', 'volley'].includes(strokeType)
    ? strokeType
    : 'forehand';
  const safeHand = handedness === 'left' ? 'left' : 'right';

  // Step 1: Refine raw tracked dots & lines using temporal smoothing + bone-length invariants
  const { refinedFrames, telemetry: trackingRefinement } = refineTrackedDotsAndLines(
    frames,
    safeHand
  );

  if (refinedFrames.length === 0) {
    return {
      ok: false,
      error: 'No valid tracked landmark frames provided for multi-agent analysis.',
    };
  }

  // Step 2: Extract quantitative baseline kinematics & 6 pillars from the refined dot-and-line timeline
  const bio = extractClipBiomechanics(refinedFrames, safeStroke, safeHand);

  // Step 3: Each specialist proposes geometric coaching lines & dots on the refined frames
  const overlayProposals = buildCoachOverlayProposals(bio, safeStroke, safeHand);

  // Step 4: Round 1 — 4 Specialist Coaches independently grade ALL 6 pillars + overall movement
  const { assessments } = runRound1SpecialistAssessments(
    bio,
    trackingRefinement,
    overlayProposals,
    safeStroke
  );

  // Step 5: Round 2 — Structured Peer Debate over specific pillar & overall score gaps
  const round2Exchanges = runRound2CrossExamination(
    assessments,
    bio,
    trackingRefinement,
    safeStroke
  );

  // Step 6: Round 3 — Patrick Mouratoglou Final Judgement on EVERY Pillar & Overall Rating
  const [alcaraz, federer, nadal, ferrero] = assessments;

  const arbitratedPillars = bio.pillarScores.map((basePillar, idx) => {
    const rule = PILLAR_ARBITRATION_WEIGHTS[idx] ?? PILLAR_ARBITRATION_WEIGHTS[0];
    const votes = {
      alcaraz: alcaraz.pillarScores[idx]?.score ?? basePillar.score,
      federer: federer.pillarScores[idx]?.score ?? basePillar.score,
      nadal: nadal.pillarScores[idx]?.score ?? basePillar.score,
      ferrero: ferrero.pillarScores[idx]?.score ?? basePillar.score,
    };

    const weightedScore =
      votes.alcaraz * rule.w.alcaraz +
      votes.federer * rule.w.federer +
      votes.nadal * rule.w.nadal +
      votes.ferrero * rule.w.ferrero;
    const finalPillarScore = Number(clamp(weightedScore, 1.0, 9.9).toFixed(1));
    const deltaFromBaseline = Number((finalPillarScore - basePillar.score).toFixed(1));

    const voteEntries = [
      { name: 'Alcaraz', val: votes.alcaraz },
      { name: 'Federer', val: votes.federer },
      { name: 'Nadal', val: votes.nadal },
      { name: 'Ferrero', val: votes.ferrero },
    ].sort((a, b) => a.val - b.val);
    const lowVote = voteEntries[0];
    const highVote = voteEntries[voteEntries.length - 1];
    const spread = Number((highVote.val - lowVote.val).toFixed(1));

    const verdictNote =
      spread >= 0.6
        ? `Mouratoglou call: ${finalPillarScore.toFixed(1)}/10 (${lowVote.name} ${lowVote.val.toFixed(1)} vs ${highVote.name} ${highVote.val.toFixed(1)}) — gave lead authority to ${rule.leadName}.`
        : `Mouratoglou call: ${finalPillarScore.toFixed(1)}/10 — tight council consensus (${lowVote.val.toFixed(1)}–${highVote.val.toFixed(1)}) backed by ${rule.leadName}.`;

    return {
      ...basePillar,
      score: finalPillarScore,
      status: scoreStatus(finalPillarScore),
      baselineScore: basePillar.score,
      deltaFromBaseline,
      coachVotes: votes,
      leadAuthority: rule.leadName,
      spread,
      verdictNote,
    };
  });

  // Compute Patrick Mouratoglou's Final Overall Movement Rating directly from his 6 arbitrated pillars
  // blended cleanly with the 4 coaches' overall ratings so pillar averages and overall rating stay unified
  const pillarWeightedOverall = arbitratedPillars.reduce(
    (sum, p, idx) => sum + p.score * (OVERALL_PILLAR_WEIGHTS[idx] ?? 1 / arbitratedPillars.length),
    0
  );
  const coachPanelOverall =
    alcaraz.rating * 0.24 +
    federer.rating * 0.26 +
    nadal.rating * 0.25 +
    ferrero.rating * 0.25;
  const finalRating = Number(
    clamp(pillarWeightedOverall * 0.65 + coachPanelOverall * 0.35, 1.0, 9.9).toFixed(1)
  );
  const ratingTier = tierFromScore(finalRating);

  const minCoachScore = Math.min(...assessments.map((a) => a.rating));
  const maxCoachScore = Math.max(...assessments.map((a) => a.rating));
  const scoreSpread = Number((maxCoachScore - minCoachScore).toFixed(1));

  // Identify strongest pillar, weakest priority pillar, and most contested pillar from Mouratoglou's arbitrated table
  const sortedByLowestPillar = [...arbitratedPillars].sort((a, b) => a.score - b.score);
  const sortedByHighestPillar = [...arbitratedPillars].sort((a, b) => b.score - a.score);
  const mostContestedPillar = [...arbitratedPillars].sort((a, b) => b.spread - a.spread)[0];

  const topFixPillar = sortedByLowestPillar[0];
  const secondFixPillar = sortedByLowestPillar[1];
  const strongestPillar = sortedByHighestPillar[0];

  const topFixIdx = arbitratedPillars.findIndex((p) => p.key === topFixPillar.key);
  const leadCoachId = PILLAR_ARBITRATION_WEIGHTS[topFixIdx]?.lead ?? 'ferrero';
  const leadCoach = assessments.find((a) => a.id === leadCoachId) ?? ferrero;

  // Curate Patrick Mouratoglou's Consensus Coaching Overlay Lines & Dots
  const allProposedLines = [
    ...overlayProposals.nadal.lines,
    ...overlayProposals.federer.lines,
    ...overlayProposals.alcaraz.lines,
    ...overlayProposals.ferrero.lines,
  ];
  const allProposedDots = [
    ...overlayProposals.nadal.dots,
    ...overlayProposals.federer.dots,
    ...overlayProposals.alcaraz.dots,
    ...overlayProposals.ferrero.dots,
  ];

  const prioritizedLines = [
    ...allProposedLines.filter((l) => l.coachId === leadCoach.id),
    ...allProposedLines.filter((l) => l.coachId !== leadCoach.id),
  ].slice(0, 5);

  const prioritizedDots = [
    ...allProposedDots.filter((d) => d.coachId === leadCoach.id),
    ...allProposedDots.filter((d) => d.coachId !== leadCoach.id),
  ].slice(0, 4);

  const dotLineVerdict =
    `Refined ${trackingRefinement.rawFramesCount} frames (${trackingRefinement.smoothedDotsCount} jitter-smoothed dots, ${trackingRefinement.occludedJointsRepaired} occluded joints repaired, ${trackingRefinement.boneConstraintsApplied} bone invariants enforced; +${trackingRefinement.trackingConfidenceGain}% lock). ` +
    `Approved ${prioritizedLines.length} consensus coaching lines and ${prioritizedDots.length} key phase dots, prioritizing ${leadCoach.name}'s vectors for ${topFixPillar.label}.` +
    (manualAnnotationsCount > 0
      ? ` Preserved ${manualAnnotationsCount} manual coach marker(s).`
      : '');

  const executiveSummary =
    finalRating >= 8.0
      ? `All four coaches scored every pillar (${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10 overall), with the widest debate on ${mostContestedPillar.label} (${mostContestedPillar.spread.toFixed(1)} pt spread). My final arbitrated judgement is ${finalRating.toFixed(1)}/10 — anchored by ${strongestPillar.label} (${strongestPillar.score.toFixed(1)}/10), with ${leadCoach.name} leading our refinement on ${topFixPillar.label} (${topFixPillar.score.toFixed(1)}/10).`
      : finalRating >= 6.5
        ? `After arbitrating all 6 pillars across our 4 coaches (${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10 overall), my final rating is ${finalRating.toFixed(1)}/10. Strongest pillar is ${strongestPillar.label} (${strongestPillar.score.toFixed(1)}/10); I am ruling with ${leadCoach.name} on ${topFixPillar.label} (${topFixPillar.score.toFixed(1)}/10) as Priority #1.`
        : `All four coaches graded every pillar and converged on major kinetic leaks (${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10 overall), bringing my final arbitrated score to ${finalRating.toFixed(1)}/10. Follow ${leadCoach.name}'s Priority #1 call on ${topFixPillar.label} (${topFixPillar.score.toFixed(1)}/10) first, then address ${secondFixPillar ? `${secondFixPillar.label} (${secondFixPillar.score.toFixed(1)}/10)` : 'swing acceleration'}.`;

  // Unified strengths, corrections, and drills grounded in Mouratoglou's arbitrated pillar scores
  const strengths = arbitratedPillars
    .filter((ps) => ps.score >= 7.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((ps) => `${ps.label} (${ps.score.toFixed(1)}/10 final · ${ps.measured}): ${ps.detail}`);
  if (strengths.length === 0) {
    strengths.push(
      `Top arbitrated pillar — ${strongestPillar.label} (${strongestPillar.score.toFixed(1)}/10, measured ${strongestPillar.measured}).`
    );
  }

  const corrections = [
    `[Priority #1 · ${leadCoach.name}] ${topFixPillar.label} (${topFixPillar.score.toFixed(1)}/10 · ${topFixPillar.measured} vs. ${topFixPillar.benchmark}): ${topFixPillar.detail}`,
  ];
  if (secondFixPillar && secondFixPillar.score < 8.4) {
    corrections.push(
      `[Priority #2 · Mouratoglou Arbitration] ${secondFixPillar.label} (${secondFixPillar.score.toFixed(1)}/10 · ${secondFixPillar.measured} vs. ${secondFixPillar.benchmark}): ${secondFixPillar.detail}`
    );
  }
  const thirdPillar = sortedByLowestPillar[2];
  if (thirdPillar && thirdPillar.score < 7.2) {
    corrections.push(
      `[Secondary Focus] ${thirdPillar.label} (${thirdPillar.score.toFixed(1)}/10 · ${thirdPillar.measured}): ${thirdPillar.detail}`
    );
  }

  const drills = [
    `${leadCoach.name} Prescription: ${leadCoach.proposedDrill}`,
    ...assessments
      .filter((a) => a.id !== leadCoach.id)
      .slice(0, 2)
      .map((a) => `${a.name} Complement: ${a.proposedDrill}`),
  ];

  // Assemble full 3-round chronological debate transcript
  const debateTranscript = [
    ...assessments.map((a) => ({
      id: `r1-${a.id}`,
      round: 1,
      speakerId: a.id,
      speakerName: a.name,
      speakerInitials: a.initials,
      role: a.role,
      accent: a.accent,
      rating: a.rating,
      replyTo: null,
      focusTimeSec: a.focusTimeSec,
      focusLabel: `${a.focusPhaseLabel} · ${a.focusTimeSec.toFixed(2)}s`,
      message: a.statement,
      dotLineNote: a.dotLineAudit,
    })),
    ...round2Exchanges.map((ex) => ({
      ...ex,
      role: assessments.find((a) => a.id === ex.speakerId)?.role ?? 'Specialist Coach',
      rating: null,
      dotLineNote: null,
    })),
    {
      id: 'r3-mouratoglou-verdict',
      round: 3,
      speakerId: 'mouratoglou',
      speakerName: 'Patrick Mouratoglou',
      speakerInitials: 'PM',
      role: 'Leading Orchestrator Coach',
      accent: '#F8FAFC',
      rating: finalRating,
      replyTo: 'Full 4-Coach Council',
      focusTimeSec: bio.impactFrame.timeSec,
      focusLabel: `Final Judgement · ${finalRating.toFixed(1)}/10`,
      message: `${executiveSummary} Biggest pillar split was on ${mostContestedPillar.label} (settled at ${mostContestedPillar.score.toFixed(1)}/10 using ${mostContestedPillar.leadAuthority}'s domain authority).`,
      dotLineNote: dotLineVerdict,
    },
  ];

  // Build concise, clip-specific move insights keyed to this clip's exact Load, Impact, and Finish frames
  const loadPillar = arbitratedPillars[0];
  const coilPillar = arbitratedPillars[1];
  const elbowPillar = arbitratedPillars[2];
  const whipPillar = arbitratedPillars[3];
  const headPillar = arbitratedPillars[4];
  const basePillar = arbitratedPillars[5];

  const moveInsights = [
    {
      phaseId: 'load',
      label: bio.phases[0]?.label ?? 'Load',
      timeSec: bio.loadFrame.timeSec,
      score: Number(((loadPillar.score + coilPillar.score) / 2).toFixed(1)),
      leadCoach: 'Rafael Nadal',
      metricLine: `Knee ${Math.round(bio.keyMetrics.minKneeAngle)}° · ${
        safeStroke === 'serve'
          ? `Tilt ${Math.round(bio.keyMetrics.maxShoulderTilt)}°`
          : `Coil ${Math.round(bio.keyMetrics.hipShoulderSep)}°`
      }`,
      cue:
        bio.keyMetrics.minKneeAngle > 144
          ? `Knees stay too upright (${Math.round(bio.keyMetrics.minKneeAngle)}°) — sit deeper before uncoiling.`
          : safeStroke !== 'serve' && bio.keyMetrics.hipShoulderSep < 22
            ? `Minimal torso coil (${Math.round(bio.keyMetrics.hipShoulderSep)}°) — turn shoulders past hips.`
            : `Strong ${Math.round(bio.keyMetrics.minKneeAngle)}° load storing elastic ground force.`,
      fix: nadal.proposedDrill,
    },
    {
      phaseId: 'impact',
      label: bio.phases[1]?.label ?? 'Impact',
      timeSec: bio.impactFrame.timeSec,
      score: Number(((elbowPillar.score + whipPillar.score + headPillar.score) / 3).toFixed(1)),
      leadCoach: elbowPillar.score <= whipPillar.score ? 'Roger Federer' : 'Carlos Alcaraz',
      metricLine: `Elbow ${Math.round(bio.keyMetrics.contactElbowAngle)}° · Whip ${bio.keyMetrics.peakWristSpeed.toFixed(1)} u/s · Head ${Math.round(bio.keyMetrics.headStability)}%`,
      cue:
        bio.keyMetrics.contactElbowAngle < (safeStroke === 'serve' ? 142 : 120)
          ? `Jammed ${Math.round(bio.keyMetrics.contactElbowAngle)}° elbow at contact — create wider spacing.`
          : bio.keyMetrics.peakWristSpeed < 4.2 && safeStroke !== 'volley'
            ? `Low acceleration (${bio.keyMetrics.peakWristSpeed.toFixed(1)} u/s) — relax grip for wrist lag.`
            : bio.keyMetrics.headStability < 75
              ? `Head shifts (${Math.round(bio.keyMetrics.headStability)}%) — keep eyes locked on contact.`
              : `Clean ${Math.round(bio.keyMetrics.contactElbowAngle)}° lever with ${bio.keyMetrics.peakWristSpeed.toFixed(1)} u/s whip.`,
      fix: elbowPillar.score <= whipPillar.score ? federer.proposedDrill : alcaraz.proposedDrill,
    },
    {
      phaseId: 'finish',
      label: bio.phases[2]?.label ?? 'Finish',
      timeSec: bio.finishFrame.timeSec,
      score: Number(((basePillar.score + headPillar.score) / 2).toFixed(1)),
      leadCoach: 'Juan Carlos Ferrero',
      metricLine: `Base ${bio.keyMetrics.stanceRatio.toFixed(2)}x · Spine ${Math.round(bio.avgTrunkLean)}°`,
      cue:
        bio.avgTrunkLean > 21
          ? `Torso tips ${Math.round(bio.avgTrunkLean)}° off-axis — finish taller for quicker recovery.`
          : bio.keyMetrics.stanceRatio < 1.24
            ? `Narrow ${bio.keyMetrics.stanceRatio.toFixed(2)}x stance — widen base to absorb rotation.`
            : `Balanced ${Math.round(bio.avgTrunkLean)}° spine over a grounded ${bio.keyMetrics.stanceRatio.toFixed(2)}x base.`,
      fix: ferrero.proposedDrill,
    },
  ];

  const frameRatings = computePerFrameFormRatings(
    refinedFrames,
    bio,
    safeStroke,
    finalRating
  );

  return {
    ok: true,
    clipName,
    strokeType: safeStroke,
    handedness: safeHand,
    refinedFrames,
    frameRatings,
    trackingRefinement,
    consensusOverlays: {
      lines: prioritizedLines,
      dots: prioritizedDots,
      allProposedLines,
      allProposedDots,
    },
    moveInsights,
    agents: assessments.map((a) => ({
      id: a.id,
      name: a.name,
      initials: a.initials,
      role: a.role,
      accent: a.accent,
      rating: a.rating,
      pillarScores: a.pillarScores,
      priorityPillar: a.priorityPillar,
      priorityScore: a.priorityScore,
      focusTimeSec: a.focusTimeSec,
      dotLineAudit: a.dotLineAudit,
      proposedDrill: a.proposedDrill,
      isLeadPriority: a.id === leadCoach.id,
    })),
    debateTranscript,
    orchestratorVerdict: {
      orchestratorName: 'Patrick Mouratoglou',
      orchestratorTitle: 'Head Orchestrator',
      finalRating,
      ratingTier,
      leadSpecialistId: leadCoach.id,
      leadSpecialistName: leadCoach.name,
      scoreSpread,
      executiveSummary,
      dotLineVerdict,
      consensusDecisions: [
        `Priority #1 (${leadCoach.name}): ${topFixPillar.label} (${topFixPillar.score.toFixed(1)}/10).`,
        `Widest split: ${mostContestedPillar.label} → ${mostContestedPillar.score.toFixed(1)}/10.`,
        `Final score: ${finalRating.toFixed(1)}/10 (panel ${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}).`,
      ],
      councilRatings: {
        alcaraz: alcaraz.rating,
        federer: federer.rating,
        nadal: nadal.rating,
        ferrero: ferrero.rating,
        mouratoglou: finalRating,
      },
    },
    evaluation: {
      overallRating: finalRating,
      ratingTier,
      summary: executiveSummary,
      pillarScores: arbitratedPillars,
      keyMetrics: bio.keyMetrics,
      strengths,
      corrections,
      drills,
      phases: bio.phases,
      confidence: Number(
        clamp(bio.confidence + trackingRefinement.trackingConfidenceGain / 100, 0.55, 0.99).toFixed(2)
      ),
    },
  };
}
