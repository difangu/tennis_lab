import React, { useMemo, useState } from 'react';
import {
  BookmarkCheck,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  FileText,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BiomechanicsEvaluation,
  FrameFormRating,
  MoveInsight,
  MultiAgentAnalysisResponse,
  StrokeType,
} from '../types';
import { getStandaloneUrl } from '../lib/firebase';

interface RatingPanelProps {
  hasClip: boolean;
  strokeType: StrokeType;
  evaluation: BiomechanicsEvaluation;
  multiAgent: MultiAgentAnalysisResponse | null;
  isCouncilRunning: boolean;
  councilError: string | null;
  currentFrameRating: FrameFormRating | null;
  currentTimeSec: number;
  isPlaying: boolean;
  selectedMovePhase: 'load' | 'impact' | 'finish' | null;
  onSelectMovePhase: (phase: 'load' | 'impact' | 'finish', timeSec: number) => void;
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
  // Literature-backed Forehand & Backhand 6 Pillars
  baseGroundForce: 'Base & Balance',
  unitTurnCoil: 'Unit Turn & Coil',
  kineticSequencing: 'Kinetic Sequence',
  contactSpacing: 'Contact & Spacing',
  swingTrajectory: 'Swing Arc & Spin',
  headPostureRecovery: 'Quiet Eye & Spine',
  // Serve, Volley & legacy keys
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
  if (score >= 9.0) return 'Elite';
  if (score >= 8.0) return 'Advanced';
  if (score >= 7.0) return 'Strong';
  if (score >= 5.6) return 'Intermediate';
  return 'Developing';
}

function statusLabel(status: 'optimal' | 'developing' | 'needs_work'): string {
  if (status === 'optimal') return 'Optimal';
  if (status === 'developing') return 'Developing';
  return 'Needs Work';
}

function pillarPhase(idx: number): 'load' | 'impact' | 'finish' {
  if (idx <= 1) return 'load';
  if (idx <= 4) return 'impact';
  return 'finish';
}

function formatStrokeBadge(
  strokeType: StrokeType,
  backhandStyle?: '1HBH' | '2HBH' | null
): string {
  if (strokeType === 'backhand') {
    if (backhandStyle === '1HBH') return '1H Backhand';
    if (backhandStyle === '2HBH') return '2H Backhand';
    return 'Backhand';
  }
  return strokeType.charAt(0).toUpperCase() + strokeType.slice(1);
}

export const RatingPanel: React.FC<RatingPanelProps> = ({
  hasClip,
  strokeType,
  evaluation,
  multiAgent,
  isCouncilRunning,
  councilError,
  currentFrameRating,
  currentTimeSec,
  isPlaying,
  selectedMovePhase,
  onSelectMovePhase,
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
  const [saveOpen, setSaveOpen] = useState(false);

  const score = hasClip ? evaluation.overallRating : 0;
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(10, score)) / 10);
  const ringColor = score > 0 ? scoreColor(score) : '#334155';

  const moveInsights: MoveInsight[] = useMemo(() => {
    if (!hasClip) return [];
    if (multiAgent?.moveInsights && multiAgent.moveInsights.length > 0) {
      return multiAgent.moveInsights;
    }
    return evaluation.phases.map((ph) => ({
      phaseId: ph.id as 'load' | 'impact' | 'finish',
      label: ph.label,
      timeSec: ph.timeSec,
      score,
      leadCoach: '',
      metricLine: `${ph.timeSec.toFixed(2)}s`,
      cue: evaluation.summary,
      fix: '',
    }));
  }, [hasClip, multiAgent, evaluation, score]);

  // Determine the move matching the current video moment when paused or explicitly selected
  const activeMove = useMemo<MoveInsight | null>(() => {
    if (!hasClip || moveInsights.length === 0) return null;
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
  }, [hasClip, moveInsights, selectedMovePhase, isPlaying, currentTimeSec]);

  const summaryText = useMemo(() => {
    if (!hasClip) return 'Upload a video or select a sample clip to generate a full biomechanical performance report.';
    if (councilError) return evaluation.summary || councilError;
    if (multiAgent?.orchestratorVerdict.executiveSummary) {
      return multiAgent.orchestratorVerdict.executiveSummary;
    }
    return evaluation.summary || 'Analyzing stroke mechanics…';
  }, [hasClip, councilError, multiAgent, evaluation.summary]);

  const strokeBadge = useMemo(
    () => formatStrokeBadge(strokeType, multiAgent?.backhandStyle),
    [strokeType, multiAgent?.backhandStyle]
  );

  const km = evaluation.keyMetrics;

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
    <aside className="rating-column minimal-rating" aria-label="Performance Rating and Report">
      {/* Compact Overall Performance Rating Hero */}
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
              <span className="score-number-sm" style={{ color: score > 0 ? ringColor : '#94A3B8' }}>
                {score > 0 ? score.toFixed(1) : '—'}
              </span>
              <span className="score-denom-sm">/10</span>
            </div>
          </div>

          <div className="score-meta-compact">
            <span className="score-eyebrow-sm">Performance Rating</span>
            <h2 className="score-tier-sm">{score > 0 ? shortTier(score) : 'Ready'}</h2>
            {hasClip && currentFrameRating && (
              <div
                className="live-frame-pill"
                aria-label={`Current frame form score ${currentFrameRating.score.toFixed(1)}`}
              >
                <span>{currentFrameRating.phase}</span>
                <strong style={{ color: scoreColor(currentFrameRating.score) }}>
                  {currentFrameRating.score.toFixed(1)}
                </strong>
                <span>· {currentFrameRating.cue}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Detailed Biomechanical Performance Report */}
      <div id="performance-report-card" className="performance-report-card" aria-label="Performance report">
        <div className="coach-summary-head">
          <span className="coach-summary-title">
            <FileText size={13} />
            <span>Performance Report</span>
          </span>
          {hasClip && (
            <span className="coach-summary-tag">
              {isCouncilRunning
                ? 'Analyzing…'
                : `${strokeBadge} · ${km.framesAnalyzed}f`}
            </span>
          )}
        </div>

        <p className="coach-summary-text">{summaryText}</p>

        {hasClip && (
          <>
            {/* Key Tracked Metrics Snapshot */}
            <div className="report-kpi-grid" aria-label="Key tracked metrics">
              <div className="report-kpi-cell">
                <span className="report-kpi-label">Knee Load</span>
                <strong className="report-kpi-val">{Math.round(km.minKneeAngle)}°</strong>
              </div>
              <div className="report-kpi-cell">
                <span className="report-kpi-label">
                  {strokeType === 'serve' ? 'Shoulder Tilt' : 'X-Factor Coil'}
                </span>
                <strong className="report-kpi-val">
                  {Math.round(strokeType === 'serve' ? km.maxShoulderTilt : km.hipShoulderSep)}°
                </strong>
              </div>
              <div className="report-kpi-cell">
                <span className="report-kpi-label">Contact Lever</span>
                <strong className="report-kpi-val">{Math.round(km.contactElbowAngle)}°</strong>
              </div>
              <div className="report-kpi-cell">
                <span className="report-kpi-label">Peak Whip</span>
                <strong className="report-kpi-val">{km.peakWristSpeed.toFixed(1)} u/s</strong>
              </div>
              <div className="report-kpi-cell">
                <span className="report-kpi-label">Head Lock</span>
                <strong className="report-kpi-val">{Math.round(km.headStability)}%</strong>
              </div>
              <div className="report-kpi-cell">
                <span className="report-kpi-label">Stance Base</span>
                <strong className="report-kpi-val">{km.stanceRatio.toFixed(2)}x</strong>
              </div>
            </div>

            {/* Strengths & Priority Focus Highlights */}
            {(evaluation.strengths.length > 0 || evaluation.corrections.length > 0) && (
              <div className="report-highlights">
                {evaluation.strengths.length > 0 && (
                  <div className="report-highlight-group">
                    <span className="report-group-label is-strength">Strengths</span>
                    <ul className="report-bullet-list">
                      {evaluation.strengths.slice(0, 2).map((item, i) => (
                        <li key={`str-${i}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {evaluation.corrections.length > 0 && (
                  <div className="report-highlight-group">
                    <span className="report-group-label is-focus">Priority Focus</span>
                    <ul className="report-bullet-list">
                      {evaluation.corrections.slice(0, 2).map((item, i) => (
                        <li key={`fix-${i}`}>{item}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Phase Breakdown — Clip-Specific Inspection */}
      {hasClip && (
        <div className="move-spotlight-card" aria-label="Inspect stroke phase">
          <div className="move-tabs-row">
            {moveInsights.map((m) => {
              const isSelected = activeMove?.phaseId === m.phaseId;
              return (
                <button
                  key={m.phaseId}
                  type="button"
                  className={`move-pill-btn ${isSelected ? 'is-active' : ''}`}
                  onClick={() => onSelectMovePhase(m.phaseId, m.timeSec)}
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
            </div>
          ) : (
            <p className="move-quiet-hint">Pause or pick a phase to inspect this clip</p>
          )}
        </div>
      )}

      {/* 6-Pillar Breakdown (Click Any Pillar to Jump & Inspect Detailed Assessment) */}
      {hasClip && evaluation.pillarScores.length > 0 && (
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
                    <p className="pillar-detail-text">{pillar.detail}</p>
                    <div className="pillar-status-line">
                      <span className={`pillar-status-pill is-${pillar.status}`}>
                        {statusLabel(pillar.status)}
                      </span>
                      {pillar.verdictNote && (
                        <span className="pillar-impact-note">{pillar.verdictNote}</span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Save Session Accordion (Closed by Default, Shown When a Clip Is Loaded) */}
      {hasClip && (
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
                aria-label="Session notes"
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
      )}
    </aside>
  );
};
