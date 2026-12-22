import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  MessageSquare,
  Target,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BiomechanicsEvaluation,
  CoachId,
  FrameFormRating,
  FrameKinematics,
  MoveInsight,
  MultiAgentAnalysisResponse,
} from '../types';
import { getStandaloneUrl } from '../lib/firebase';
import { PRO_COACH_META, type ProCoachId, type ProGhostSample } from '../engine/proGhostModels';
import { CoachCouncilPanel } from './CoachCouncilPanel';

interface RatingPanelProps {
  evaluation: BiomechanicsEvaluation;
  multiAgent: MultiAgentAnalysisResponse | null;
  isCouncilRunning: boolean;
  councilError: string | null;
  activeCoachFilter: 'consensus' | Exclude<CoachId, 'mouratoglou'>;
  onSelectCoachFilter: (filter: 'consensus' | Exclude<CoachId, 'mouratoglou'>) => void;
  ghostCoach: ProCoachId | null;
  onSelectGhostCoach: (coach: ProCoachId | null) => void;
  activeGhostFrame: ProGhostSample | null;
  currentFrame: FrameKinematics | null;
  currentFrameRating: FrameFormRating | null;
  currentTimeSec: number;
  isPlaying: boolean;
  selectedMovePhase: 'load' | 'impact' | 'finish' | null;
  onSelectMovePhase: (phase: 'load' | 'impact' | 'finish', timeSec: number) => void;
  onJumpToTime: (timeSec: number) => void;
  onRerunDebate: () => void;
  playerName: string;
  onPlayerNameChange: (v: string) => void;
  coachNotes: string;
  onCoachNotesChange: (v: string) => void;
  user: User | null;
  onSaveReport: () => Promise<void>;
  isSaving: boolean;
  saveFeedback: { type: 'success' | 'error'; message: string; showStandaloneLink?: boolean } | null;
}

const SHORT_PILLAR_NAMES: Record<string, string> = {
  kneeLoad: 'Leg Load',
  kneeDrive: 'Trophy Load',
  kneeFlex: 'Split Step',
  kineticCoil: 'X-Factor Coil',
  shoulderTilt: 'Shoulder Tilt',
  armStructure: 'Contact Plane',
  armLeverage: 'Arm Leverage',
  trophyElbow: 'Trophy Elbow',
  punchControl: 'Punch Control',
  swingPath: 'Swing Whip',
  whipVelocity: 'Whip Speed',
  trunkTransfer: 'Weight Transfer',
  headPosture: 'Head & Spine',
  postureBalance: 'Head & Balance',
  headLock: 'Head Lock',
  contactReach: 'Contact Reach',
  baseBalance: 'Stance Base',
  stanceBase: 'Stance Base',
};

function scoreColor(score: number): string {
  if (score >= 7.8) return '#D4F032';
  if (score >= 6.0) return '#38BDF8';
  return '#EA6A3D';
}

function shortTier(score: number): string {
  if (score >= 9.0) return 'Tour-Caliber';
  if (score >= 8.0) return 'Competitive';
  if (score >= 7.0) return 'Strong Club';
  if (score >= 5.6) return 'Intermediate';
  return 'Developing';
}

function pillarPhase(idx: number): 'load' | 'impact' | 'finish' {
  if (idx <= 1) return 'load';
  if (idx <= 4) return 'impact';
  return 'finish';
}

export const RatingPanel: React.FC<RatingPanelProps> = ({
  evaluation,
  multiAgent,
  isCouncilRunning,
  councilError,
  activeCoachFilter,
  onSelectCoachFilter,
  ghostCoach,
  onSelectGhostCoach,
  activeGhostFrame,
  currentFrame,
  currentFrameRating,
  currentTimeSec,
  isPlaying,
  selectedMovePhase,
  onSelectMovePhase,
  onJumpToTime,
  onRerunDebate,
  playerName,
  onPlayerNameChange,
  coachNotes,
  onCoachNotesChange,
  user,
  onSaveReport,
  isSaving,
  saveFeedback,
}) => {
  const [expandedPillarKey, setExpandedPillarKey] = useState<string | null>(null);
  const [showDrill, setShowDrill] = useState(false);
  const [debateOpen, setDebateOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  const score = evaluation.overallRating;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(10, score)) / 10);
  const ringColor = scoreColor(score);

  const moveInsights: MoveInsight[] = useMemo(() => {
    if (multiAgent?.moveInsights && multiAgent.moveInsights.length > 0) {
      return multiAgent.moveInsights;
    }
    // Lightweight fallback while council finishes (<50ms)
    return evaluation.phases.map((ph) => ({
      phaseId: ph.id as 'load' | 'impact' | 'finish',
      label: ph.label,
      timeSec: ph.timeSec,
      score,
      leadCoach: 'Mouratoglou',
      metricLine: `${ph.timeSec.toFixed(2)}s`,
      cue: evaluation.summary,
      fix: evaluation.drills[0] ?? '',
    }));
  }, [multiAgent, evaluation, score]);

  // Determine the move matching the current video moment ONLY when user paused or picked a move
  const activeMove = useMemo<MoveInsight | null>(() => {
    if (moveInsights.length === 0) return null;
    if (selectedMovePhase) {
      return moveInsights.find((m) => m.phaseId === selectedMovePhase) ?? moveInsights[0];
    }
    if (!isPlaying) {
      let best = moveInsights[0];
      let bestDiff = Math.abs(best.timeSec - currentTimeSec);
      for (const m of moveInsights) {
        const diff = Math.abs(m.timeSec - currentTimeSec);
        if (diff < bestDiff) {
          best = m;
          bestDiff = diff;
        }
      }
      return best;
    }
    return null;
  }, [moveInsights, selectedMovePhase, isPlaying, currentTimeSec]);

  const liveMinKnee = currentFrame
    ? Math.min(currentFrame.angles.leftKnee, currentFrame.angles.rightKnee)
    : null;

  const handlePillarClick = (pillarKey: string, idx: number) => {
    const nextOpen = expandedPillarKey === pillarKey ? null : pillarKey;
    setExpandedPillarKey(nextOpen);
    if (nextOpen) {
      const targetPhase = pillarPhase(idx);
      const phaseObj = evaluation.phases.find((p) => p.id === targetPhase);
      if (phaseObj) {
        onSelectMovePhase(targetPhase, phaseObj.timeSec);
      }
    }
  };

  return (
    <aside className="rating-column minimal-rating" aria-label="Score and Move Inspector">
      {/* Compact Score Hero (Score + Short Tier + 4 Coach Chips) */}
      <div className="score-hero-wrap compact-hero">
        <div className="score-hero-inline">
          <div className="score-gauge-sm" aria-label={`Rating ${score.toFixed(1)} out of 10`}>
            <svg viewBox="0 0 96 96" className="score-gauge-svg">
              <circle cx="48" cy="48" r={radius} className="gauge-track" />
              <circle
                cx="48"
                cy="48"
                r={radius}
                className="gauge-progress"
                style={{
                  stroke: ringColor,
                  strokeDasharray: circumference,
                  strokeDashoffset: dashOffset,
                }}
              />
            </svg>
            <div className="score-gauge-value">
              <span className="score-number-sm" style={{ color: ringColor }}>
                {score > 0 ? score.toFixed(1) : '—'}
              </span>
              <span className="score-denom-sm">/10</span>
            </div>
          </div>

          <div className="score-meta-compact">
            <span className="score-eyebrow-sm">Mouratoglou Verdict</span>
            <h2 className="score-tier-sm">{score > 0 ? shortTier(score) : 'Ready'}</h2>
            {currentFrameRating && (
              <div className="live-frame-pill" aria-label={`Current frame form score ${currentFrameRating.score.toFixed(1)}`}>
                <span>{currentFrameRating.phase}</span>
                <strong style={{ color: scoreColor(currentFrameRating.score) }}>
                  {currentFrameRating.score.toFixed(1)}
                </strong>
                <span>· {currentFrameRating.cue}</span>
              </div>
            )}
          </div>
        </div>

        {multiAgent && (
          <div className="hero-council-strip" aria-label="Coach ratings">
            {multiAgent.agents.map((coach) => {
              const active = ghostCoach === coach.id;
              return (
                <button
                  key={coach.id}
                  type="button"
                  className={`hero-coach-pill ${active ? 'is-active' : ''}`}
                  style={{ borderColor: active ? coach.accent : undefined }}
                  onClick={() => {
                    onSelectGhostCoach(active ? null : coach.id);
                    onSelectCoachFilter(active ? 'consensus' : coach.id);
                  }}
                  title={`Overlay ${coach.name} (${coach.rating.toFixed(1)}/10)`}
                >
                  <span className="coach-dot-pip" style={{ backgroundColor: coach.accent }} />
                  <span className="hero-coach-name">{coach.name.split(' ').slice(-1)[0]}</span>
                  <strong style={{ color: coach.accent }}>{coach.rating.toFixed(1)}</strong>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Smart Move Spotlight — Quiet While Playing; Clip-Specific Breakdown On Demand */}
      <div className="move-spotlight-card" aria-label="Inspect specific move">
        <div className="move-tabs-row">
          {moveInsights.map((m) => {
            const isSelected = activeMove?.phaseId === m.phaseId;
            return (
              <button
                key={m.phaseId}
                type="button"
                className={`move-pill-btn ${isSelected ? 'is-active' : ''}`}
                onClick={() => {
                  setShowDrill(false);
                  onSelectMovePhase(m.phaseId, m.timeSec);
                }}
              >
                <span>
                  {m.phaseId === 'load' ? 'Load' : m.phaseId === 'impact' ? 'Impact' : 'Finish'}
                </span>
                <strong style={{ color: scoreColor(m.score) }}>{m.score.toFixed(1)}</strong>
              </button>
            );
          })}
        </div>

        {activeMove ? (
          <div className="move-detail-body">
            <div className="move-detail-top">
              <span className="move-metric-line">{activeMove.metricLine}</span>
              <span className="move-time-tag">{activeMove.timeSec.toFixed(2)}s</span>
            </div>

            <p className="move-cue-text">{activeMove.cue}</p>

            {activeGhostFrame && currentFrame && liveMinKnee !== null && (
              <div className="move-ghost-delta">
                <span>vs {PRO_COACH_META[activeGhostFrame.coachId].shortName}:</span>
                <span>
                  Elbow{' '}
                  <strong>
                    {Math.round(currentFrame.angles.domElbow - activeGhostFrame.angles.domElbow) >=
                    0
                      ? '+'
                      : ''}
                    {Math.round(currentFrame.angles.domElbow - activeGhostFrame.angles.domElbow)}°
                  </strong>
                </span>
                <span>
                  Knee{' '}
                  <strong>
                    {Math.round(liveMinKnee - activeGhostFrame.angles.minKnee) >= 0 ? '+' : ''}
                    {Math.round(liveMinKnee - activeGhostFrame.angles.minKnee)}°
                  </strong>
                </span>
              </div>
            )}

            {activeMove.fix && (
              <div className="move-drill-wrap">
                <button
                  type="button"
                  className="inline-expand-btn"
                  onClick={() => setShowDrill((v) => !v)}
                >
                  <Target size={12} />
                  <span>{showDrill ? 'Hide drill' : `Drill (${activeMove.leadCoach.split(' ').slice(-1)[0]})`}</span>
                  {showDrill ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                </button>
                {showDrill && <p className="move-drill-text">{activeMove.fix}</p>}
              </div>
            )}
          </div>
        ) : (
          <p className="move-quiet-hint">Pause or pick a move to inspect this clip</p>
        )}
      </div>

      {/* Compact 6-Pillar Score Bars (Click Any Pillar to Jump & Reveal Coach Votes) */}
      <div className="pillars-compact-card" aria-label="6 biomechanical pillars">
        {evaluation.pillarScores.map((pillar, idx) => {
          const pColor = scoreColor(pillar.score);
          const isExpanded = expandedPillarKey === pillar.key;
          const shortTitle = SHORT_PILLAR_NAMES[pillar.key] ?? pillar.label;
          return (
            <div key={pillar.key} className={`pillar-compact-row ${isExpanded ? 'is-open' : ''}`}>
              <button
                type="button"
                className="pillar-compact-trigger"
                onClick={() => handlePillarClick(pillar.key, idx)}
                aria-expanded={isExpanded}
              >
                <span className="pillar-compact-name">{shortTitle}</span>
                <div className="pillar-compact-bar">
                  <div
                    className="pillar-bar-fill"
                    style={{
                      width: `${Math.min(100, pillar.score * 10)}%`,
                      backgroundColor: pColor,
                    }}
                  />
                </div>
                <strong className="pillar-compact-val" style={{ color: pColor }}>
                  {pillar.score.toFixed(1)}
                </strong>
                {isExpanded ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>

              {isExpanded && (
                <div className="pillar-expand-body">
                  <div className="pillar-metrics">
                    <span>
                      <strong>{pillar.measured}</strong>
                    </span>
                    <span>Target: {pillar.benchmark}</span>
                  </div>
                  {pillar.coachVotes && (
                    <div className="pillar-votes-row">
                      <span className="pillar-vote-chip">
                        <i style={{ backgroundColor: '#D4F032' }} />
                        CA <strong>{pillar.coachVotes.alcaraz.toFixed(1)}</strong>
                      </span>
                      <span className="pillar-vote-chip">
                        <i style={{ backgroundColor: '#38BDF8' }} />
                        RF <strong>{pillar.coachVotes.federer.toFixed(1)}</strong>
                      </span>
                      <span className="pillar-vote-chip">
                        <i style={{ backgroundColor: '#EA6A3D' }} />
                        RN <strong>{pillar.coachVotes.nadal.toFixed(1)}</strong>
                      </span>
                      <span className="pillar-vote-chip">
                        <i style={{ backgroundColor: '#22C55E' }} />
                        JF <strong>{pillar.coachVotes.ferrero.toFixed(1)}</strong>
                      </span>
                    </div>
                  )}
                  {pillar.verdictNote && (
                    <p className="pillar-verdict-note">{pillar.verdictNote}</p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* On-Demand Accordion 1: 5-Coach Debate & Scorecard Matrix (Closed by Default!) */}
      <div className="accordion-card">
        <button
          id="btn-toggle-debate"
          type="button"
          className="accordion-trigger"
          onClick={() => setDebateOpen((v) => !v)}
          aria-expanded={debateOpen}
        >
          <span className="accordion-label">
            <MessageSquare size={14} />
            <span>Coach Debate</span>
          </span>
          <span className="accordion-right">
            {isCouncilRunning ? 'Updating…' : '5 Coaches'}
            {debateOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </span>
        </button>

        {debateOpen && (
          <div className="accordion-body">
            <CoachCouncilPanel
              analysis={multiAgent}
              isLoading={isCouncilRunning}
              error={councilError}
              activeCoachFilter={activeCoachFilter}
              onSelectCoachFilter={(f) => {
                onSelectCoachFilter(f);
                if (f !== 'consensus') onSelectGhostCoach(f);
              }}
              onJumpToTime={onJumpToTime}
              onRerunDebate={onRerunDebate}
            />
          </div>
        )}
      </div>

      {/* On-Demand Accordion 2: Save Report (Closed by Default!) */}
      <div className="accordion-card">
        <button
          id="btn-toggle-save"
          type="button"
          className="accordion-trigger"
          onClick={() => setSaveOpen((v) => !v)}
          aria-expanded={saveOpen}
        >
          <span className="accordion-label">
            <BookmarkCheck size={14} />
            <span>Save Session</span>
          </span>
          <span className="accordion-right">
            {saveOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          </span>
        </button>

        {saveOpen && (
          <form
            className="accordion-body save-compact-form"
            onSubmit={(e) => {
              e.preventDefault();
              void onSaveReport();
            }}
          >
            <input
              id="player-name-input"
              type="text"
              maxLength={80}
              placeholder="Player name"
              value={playerName}
              onChange={(e) => onPlayerNameChange(e.target.value)}
              className="text-input"
              aria-label="Player name"
            />
            <textarea
              id="coach-notes-input"
              rows={2}
              maxLength={2000}
              placeholder="Notes (optional)"
              value={coachNotes}
              onChange={(e) => onCoachNotesChange(e.target.value)}
              className="text-area"
              aria-label="Coach notes"
            />
            {saveFeedback && (
              <div
                role="status"
                className={`save-feedback ${saveFeedback.type === 'error' ? 'is-error' : 'is-success'}`}
              >
                <span>{saveFeedback.message}</span>
                {saveFeedback.showStandaloneLink && (
                  <a
                    href={getStandaloneUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="standalone-signin-link"
                  >
                    <ExternalLink size={12} />
                    <span>Open in Browser to Sign In</span>
                  </a>
                )}
              </div>
            )}
            <button
              id="btn-save-report"
              type="submit"
              className="btn-primary-save"
              disabled={isSaving || evaluation.overallRating <= 0}
            >
              <BookmarkCheck size={15} />
              <span>{isSaving ? 'Saving…' : user ? 'Save Report' : 'Sign in with Google & Save'}</span>
            </button>
          </form>
        )}
      </div>
    </aside>
  );
};
