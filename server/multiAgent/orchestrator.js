import { clamp, extractClipBiomechanics, tierFromScore } from './kinematics.js';
import { buildCoachOverlayProposals, refineTrackedDotsAndLines } from './dotLineRefiner.js';
import { runRound1SpecialistAssessments, runRound2CrossExamination } from './coaches.js';

/**
 * Leading Orchestrator Agent: Patrick Mouratoglou
 * Coordinates:
 *  1. Multi-pass Dot & Line Tracking Refinement
 *  2. Round 1 Parallel Specialist Evaluations (Alcaraz, Federer, Nadal, Ferrero)
 *  3. Round 2 Structured Cross-Examination Debate
 *  4. Round 3 Final Arbitration — Consensus Rating (/10), Approved Dots & Lines, and Action Plan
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

  // Step 2: Extract quantitative biomechanics from the refined dot-and-line timeline
  const bio = extractClipBiomechanics(refinedFrames, safeStroke, safeHand);

  // Step 3: Each specialist proposes geometric coaching lines & dots on the refined frames
  const overlayProposals = buildCoachOverlayProposals(bio, safeStroke, safeHand);

  // Step 4: Round 1 — 4 Specialist Coaches evaluate independently
  const { assessments, weakestPillar, strongestPillar } = runRound1SpecialistAssessments(
    bio,
    trackingRefinement,
    overlayProposals,
    safeStroke
  );

  // Step 5: Round 2 — Structured Peer Debate & Rebuttals
  const round2Exchanges = runRound2CrossExamination(
    assessments,
    bio,
    trackingRefinement,
    safeStroke
  );

  // Step 6: Round 3 — Patrick Mouratoglou Final Arbitration & Consensus Calibration
  const [alcaraz, federer, nadal, ferrero] = assessments;

  // Mouratoglou weights structural sequencing + practical match effectiveness across all 4 coaches
  const calibratedScore =
    alcaraz.rating * 0.24 +
    federer.rating * 0.26 +
    nadal.rating * 0.25 +
    ferrero.rating * 0.25;
  const finalRating = Number(clamp(calibratedScore, 1.0, 9.9).toFixed(1));
  const ratingTier = tierFromScore(finalRating);

  const minCoachScore = Math.min(...assessments.map((a) => a.rating));
  const maxCoachScore = Math.max(...assessments.map((a) => a.rating));
  const scoreSpread = Number((maxCoachScore - minCoachScore).toFixed(1));

  // Decide which specialist wins Priority #1 based on the biggest biomechanical leak
  const sortedByLowestPillar = [...bio.pillarScores].sort((a, b) => a.score - b.score);
  const topFixPillar = sortedByLowestPillar[0];
  const secondFixPillar = sortedByLowestPillar[1];

  let leadCoachId = 'ferrero';
  if (
    topFixPillar.key === 'kneeLoad' ||
    topFixPillar.key === 'kneeDrive' ||
    topFixPillar.key === 'kineticCoil' ||
    topFixPillar.key === 'shoulderTilt'
  ) {
    leadCoachId = 'nadal';
  } else if (
    topFixPillar.key === 'armLeverage' ||
    topFixPillar.key === 'contactReach' ||
    topFixPillar.key === 'headPosture' ||
    topFixPillar.key === 'headLock' ||
    topFixPillar.key === 'armStructure'
  ) {
    leadCoachId = 'federer';
  } else if (
    topFixPillar.key === 'swingPath' ||
    topFixPillar.key === 'whipVelocity' ||
    topFixPillar.key === 'punchControl'
  ) {
    leadCoachId = 'alcaraz';
  }
  const leadCoach = assessments.find((a) => a.id === leadCoachId) ?? ferrero;

  // Patrick Mouratoglou curates the Consensus Coaching Overlay Lines & Dots (avoiding visual clutter)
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

  // Prioritize lines from the winning lead coach + spine/contact anchors (max 5 clean consensus lines)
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
      ? `The council aligns tightly (${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10) on a high-performance ${safeStroke} anchored by ${strongestPillar.label} (${strongestPillar.score.toFixed(1)}/10). My final rating is ${finalRating.toFixed(1)}/10 — we lock in ${leadCoach.name}'s refinement on ${topFixPillar.label} (${topFixPillar.measured}) to add Tour-level margin.`
      : finalRating >= 6.5
        ? `After weighing all four specialists (${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10), I calibrate this ${safeStroke} at ${finalRating.toFixed(1)}/10. The foundation in ${strongestPillar.label} is encouraging, so I am siding with ${leadCoach.name} first: fixing ${topFixPillar.label} (${topFixPillar.measured}) will immediately unlock the rest of the kinetic chain.`
        : `All four coaches converged on clear kinetic leaks (${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10), giving a final consensus score of ${finalRating.toFixed(1)}/10. Do not chase four fixes at once — follow ${leadCoach.name}'s lead on ${topFixPillar.label} (${topFixPillar.measured}) first, then layer in ${secondFixPillar ? secondFixPillar.label : 'racket whip'}.`;

  // Unified strengths, corrections, and drills synthesized by Mouratoglou from all 4 coaches
  const strengths = bio.pillarScores
    .filter((ps) => ps.score >= 7.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((ps) => `${ps.label} (${ps.score.toFixed(1)}/10 · ${ps.measured}): ${ps.detail}`);
  if (strengths.length === 0) {
    strengths.push(
      `Best anchor pillar — ${strongestPillar.label} (${strongestPillar.score.toFixed(1)}/10, measured ${strongestPillar.measured}).`
    );
  }

  const corrections = [
    `[Priority #1 · ${leadCoach.name}] ${topFixPillar.label} (${topFixPillar.measured} vs. ${topFixPillar.benchmark}): ${topFixPillar.detail}`,
  ];
  if (secondFixPillar && secondFixPillar.score < 8.4) {
    corrections.push(
      `[Priority #2 · Council Consensus] ${secondFixPillar.label} (${secondFixPillar.measured} vs. ${secondFixPillar.benchmark}): ${secondFixPillar.detail}`
    );
  }
  const thirdPillar = sortedByLowestPillar[2];
  if (thirdPillar && thirdPillar.score < 7.2) {
    corrections.push(
      `[Secondary Check] ${thirdPillar.label} (${thirdPillar.measured}): ${thirdPillar.detail}`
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
      focusLabel: `Final Verdict · ${finalRating.toFixed(1)}/10`,
      message: `${executiveSummary} On tracking overlays, I approved ${prioritizedLines.length} clean biomechanical lines so the player sees exact cause-and-effect without screen clutter.`,
      dotLineNote: dotLineVerdict,
    },
  ];

  return {
    ok: true,
    clipName,
    strokeType: safeStroke,
    handedness: safeHand,
    refinedFrames,
    trackingRefinement,
    consensusOverlays: {
      lines: prioritizedLines,
      dots: prioritizedDots,
      allProposedLines,
      allProposedDots,
    },
    agents: assessments.map((a) => ({
      id: a.id,
      name: a.name,
      initials: a.initials,
      role: a.role,
      accent: a.accent,
      rating: a.rating,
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
      orchestratorTitle: 'Leading Orchestrator Coach',
      finalRating,
      ratingTier,
      leadSpecialistId: leadCoach.id,
      leadSpecialistName: leadCoach.name,
      scoreSpread,
      executiveSummary,
      dotLineVerdict,
      consensusDecisions: [
        `Priority #1 assigned to ${leadCoach.name} (${topFixPillar.label}: ${topFixPillar.measured}).`,
        `Calibrated final clip rating to ${finalRating.toFixed(1)}/10 from 4-coach range ${minCoachScore.toFixed(1)}–${maxCoachScore.toFixed(1)}/10.`,
        `Locked ${prioritizedLines.length} consensus tracking lines & ${prioritizedDots.length} key phase dots onto the video canvas.`,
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
      pillarScores: bio.pillarScores,
      keyMetrics: bio.keyMetrics,
      strengths,
      corrections,
      drills,
      phases: bio.phases,
      confidence: Number(clamp(bio.confidence + trackingRefinement.trackingConfidenceGain / 100, 0.55, 0.99).toFixed(2)),
    },
  };
}
