import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  MessageSquare,
  Target,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  BiomechanicsEvaluation,
  CoachId,
  Handedness,
  MultiAgentAnalysisResponse,
  StrokeType,
} from '../types';
import { getStandaloneUrl } from '../lib/firebase';
import { CoachCouncilPanel } from './CoachCouncilPanel';

interface RatingPanelProps {
  evaluation: BiomechanicsEvaluation;
  multiAgent: MultiAgentAnalysisResponse | null;
  isCouncilRunning: boolean;
  councilError: string | null;
  activeCoachFilter: 'consensus' | Exclude<CoachId, 'mouratoglou'>;
  onSelectCoachFilter: (filter: 'consensus' | Exclude<CoachId, 'mouratoglou'>) => void;
  onJumpToTime: (timeSec: number) => void;
  onRerunDebate: () => void;
  strokeType: StrokeType;
  handedness: Handedness;
  playerName: string;
  onPlayerNameChange: (v: string) => void;
  coachNotes: string;
  onCoachNotesChange: (v: string) => void;
  user: User | null;
  onSaveReport: () => Promise<void>;
  isSaving: boolean;
  saveFeedback: { type: 'success' | 'error'; message: string; showStandaloneLink?: boolean } | null;
}

function scoreColor(score: number): string {
  if (score >= 7.8) return '#D4F032';
  if (score >= 6.0) return '#38BDF8';
  return '#EA6A3D';
}

function statusLabel(status: 'optimal' | 'developing' | 'needs_work'): string {
  if (status === 'optimal') return 'Optimal';
  if (status === 'developing') return 'Refinable';
  return 'Priority Fix';
}

export const RatingPanel: React.FC<RatingPanelProps> = ({
  evaluation,
  multiAgent,
  isCouncilRunning,
  councilError,
  activeCoachFilter,
  onSelectCoachFilter,
  onJumpToTime,
  onRerunDebate,
  strokeType,
  handedness,
  playerName,
  onPlayerNameChange,
  coachNotes,
  onCoachNotesChange,
  user,
  onSaveReport,
  isSaving,
  saveFeedback,
}) => {
  const [activeTab, setActiveTab] = useState<'council' | 'pillars' | 'diagnosis'>('council');

  const score = evaluation.overallRating;
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(10, score)) / 10);
  const ringColor = scoreColor(score);

  const strokeTitle =
    strokeType.charAt(0).toUpperCase() +
    strokeType.slice(1) +
    ` · ${handedness === 'right' ? 'Right-Handed' : 'Left-Handed'}`;

  return (
    <aside className="rating-column" aria-label="Biomechanical Rating and Multi-Coach Verdict">
      {/* Hero Rating Out of 10 Card — Patrick Mouratoglou Final Consensus */}
      <div className="score-hero-wrap">
        <div className="score-hero">
          <div className="score-gauge-wrap" aria-label={`Overall rating ${score.toFixed(1)} out of 10`}>
            <svg viewBox="0 0 124 124" className="score-gauge-svg">
              <circle cx="62" cy="62" r={radius} className="gauge-track" />
              <circle
                cx="62"
                cy="62"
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
              <span className="score-number" style={{ color: ringColor }}>
                {score > 0 ? score.toFixed(1) : '—'}
              </span>
              <span className="score-denom">/ 10</span>
            </div>
          </div>

          <div className="score-meta">
            <div className="score-eyebrow">
              <Award size={14} />
              <span>
                {multiAgent ? 'Mouratoglou Final Verdict · ' : ''}
                {strokeTitle}
              </span>
            </div>
            <h2 className="score-tier">{evaluation.ratingTier}</h2>
            <p className="score-summary">{evaluation.summary}</p>
            {evaluation.keyMetrics.framesAnalyzed > 0 && (
              <div className="score-stats-row">
                <span>{evaluation.keyMetrics.framesAnalyzed} refined frames</span>
                <span aria-hidden="true">·</span>
                <span>{Math.round(evaluation.confidence * 100)}% tracking lock</span>
              </div>
            )}
          </div>
        </div>

        {/* Compact 4-Coach Individual Score Strip */}
        {multiAgent && (
          <div className="hero-council-strip" aria-label="Individual specialist coach scores">
            {multiAgent.agents.map((coach) => (
              <button
                key={coach.id}
                type="button"
                className={`hero-coach-pill ${activeCoachFilter === coach.id ? 'is-active' : ''}`}
                onClick={() => {
                  setActiveTab('council');
                  onSelectCoachFilter(activeCoachFilter === coach.id ? 'consensus' : coach.id);
                }}
                title={`${coach.name}: ${coach.rating.toFixed(1)}/10 — Click to isolate overlay vectors`}
              >
                <span className="coach-dot-pip" style={{ backgroundColor: coach.accent }} />
                <span className="hero-coach-name">{coach.name.split(' ').slice(-1)[0]}</span>
                <strong style={{ color: coach.accent }}>{coach.rating.toFixed(1)}</strong>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* 3-Tab Navigation: 5-Coach Debate | 6-Pillar Breakdown | Diagnosis & Drills */}
      <div className="panel-tabs tabs-three" role="tablist">
        <button
          id="tab-council"
          type="button"
          role="tab"
          aria-selected={activeTab === 'council'}
          className={`panel-tab ${activeTab === 'council' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('council')}
        >
          <MessageSquare size={14} />
          <span>5-Coach Debate</span>
        </button>
        <button
          id="tab-pillars"
          type="button"
          role="tab"
          aria-selected={activeTab === 'pillars'}
          className={`panel-tab ${activeTab === 'pillars' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('pillars')}
        >
          <Target size={14} />
          <span>6 Pillars</span>
        </button>
        <button
          id="tab-diagnosis"
          type="button"
          role="tab"
          aria-selected={activeTab === 'diagnosis'}
          className={`panel-tab ${activeTab === 'diagnosis' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('diagnosis')}
        >
          <ClipboardList size={14} />
          <span>Drills</span>
        </button>
      </div>

      {/* Tab Body */}
      {activeTab === 'council' ? (
        <CoachCouncilPanel
          analysis={multiAgent}
          isLoading={isCouncilRunning}
          error={councilError}
          activeCoachFilter={activeCoachFilter}
          onSelectCoachFilter={onSelectCoachFilter}
          onJumpToTime={onJumpToTime}
          onRerunDebate={onRerunDebate}
        />
      ) : activeTab === 'pillars' ? (
        <div className="pillars-list">
          {evaluation.pillarScores.map((pillar) => {
            const pColor = scoreColor(pillar.score);
            const delta = pillar.deltaFromBaseline ?? 0;
            return (
              <div key={pillar.key} className="pillar-row">
                <div className="pillar-header">
                  <span className="pillar-title">{pillar.label}</span>
                  <div className="pillar-right">
                    <span className={`pillar-badge status-${pillar.status}`}>
                      {statusLabel(pillar.status)}
                    </span>
                    {Math.abs(delta) >= 0.1 && (
                      <span
                        className={`pillar-delta ${delta > 0 ? 'is-up' : 'is-down'}`}
                        title={`Patrick Mouratoglou adjusted ${delta > 0 ? '+' : ''}${delta.toFixed(1)} from raw kinematic baseline (${pillar.baselineScore?.toFixed(1)})`}
                      >
                        {delta > 0 ? `+${delta.toFixed(1)}` : delta.toFixed(1)}
                      </span>
                    )}
                    <strong className="pillar-score" style={{ color: pColor }}>
                      {pillar.score.toFixed(1)}
                    </strong>
                  </div>
                </div>
                <div className="pillar-bar-track">
                  <div
                    className="pillar-bar-fill"
                    style={{
                      width: `${Math.min(100, pillar.score * 10)}%`,
                      backgroundColor: pColor,
                    }}
                  />
                </div>
                <div className="pillar-metrics">
                  <span>
                    Measured: <strong>{pillar.measured}</strong>
                  </span>
                  <span>Pro Target: {pillar.benchmark}</span>
                </div>
                {pillar.coachVotes && (
                  <div className="pillar-votes-row" aria-label={`Coach grades for ${pillar.label}`}>
                    <span
                      className={`pillar-vote-chip ${pillar.leadAuthority === 'Carlos Alcaraz' ? 'is-lead' : ''}`}
                    >
                      <i style={{ backgroundColor: '#D4F032' }} />
                      Alcaraz <strong>{pillar.coachVotes.alcaraz.toFixed(1)}</strong>
                    </span>
                    <span
                      className={`pillar-vote-chip ${pillar.leadAuthority === 'Roger Federer' ? 'is-lead' : ''}`}
                    >
                      <i style={{ backgroundColor: '#38BDF8' }} />
                      Federer <strong>{pillar.coachVotes.federer.toFixed(1)}</strong>
                    </span>
                    <span
                      className={`pillar-vote-chip ${pillar.leadAuthority === 'Rafael Nadal' ? 'is-lead' : ''}`}
                    >
                      <i style={{ backgroundColor: '#EA6A3D' }} />
                      Nadal <strong>{pillar.coachVotes.nadal.toFixed(1)}</strong>
                    </span>
                    <span
                      className={`pillar-vote-chip ${pillar.leadAuthority === 'Juan Carlos Ferrero' ? 'is-lead' : ''}`}
                    >
                      <i style={{ backgroundColor: '#22C55E' }} />
                      Ferrero <strong>{pillar.coachVotes.ferrero.toFixed(1)}</strong>
                    </span>
                  </div>
                )}
                <p className="pillar-detail">{pillar.detail}</p>
                {pillar.verdictNote && (
                  <p className="pillar-verdict-note">{pillar.verdictNote}</p>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="diagnosis-stack">
          <div className="diagnosis-block">
            <h3 className="diagnosis-heading heading-good">
              <CheckCircle2 size={15} />
              <span>Mechanical Strengths</span>
            </h3>
            <ul className="diagnosis-list">
              {evaluation.strengths.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="diagnosis-block">
            <h3 className="diagnosis-heading heading-warn">
              <AlertTriangle size={15} />
              <span>Priority Corrections</span>
            </h3>
            <ul className="diagnosis-list">
              {evaluation.corrections.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          <div className="diagnosis-block">
            <h3 className="diagnosis-heading heading-drill">
              <Target size={15} />
              <span>Prescribed On-Court Drills</span>
            </h3>
            <ul className="diagnosis-list">
              {evaluation.drills.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Save Coaching Assessment Form */}
      <form
        className="save-report-box"
        onSubmit={(e) => {
          e.preventDefault();
          void onSaveReport();
        }}
      >
        <div className="save-box-header">
          <h3>Save Player Assessment</h3>
          <span className="save-hint">
            {user ? `Signed in as ${user.displayName || user.email}` : 'Sign in with Google on save'}
          </span>
        </div>

        <label className="field-label" htmlFor="player-name-input">
          Player Name
        </label>
        <input
          id="player-name-input"
          type="text"
          maxLength={80}
          placeholder="e.g., Maya Lin — USTA 16s"
          value={playerName}
          onChange={(e) => onPlayerNameChange(e.target.value)}
          className="text-input"
        />

        <label className="field-label" htmlFor="coach-notes-input">
          Coach Notes &amp; Next Session Focus
        </label>
        <textarea
          id="coach-notes-input"
          rows={3}
          maxLength={2000}
          placeholder="Record cues for spacing, footwork rhythm, racket head drop, or match adjustments…"
          value={coachNotes}
          onChange={(e) => onCoachNotesChange(e.target.value)}
          className="text-area"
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
                <ExternalLink size={13} />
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
          <BookmarkCheck size={16} />
          <span>
            {isSaving
              ? 'Saving Assessment…'
              : user
                ? 'Save Coaching Report'
                : 'Sign in with Google & Save Report'}
          </span>
        </button>
      </form>
    </aside>
  );
};
