import React, { useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookmarkCheck,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  Target,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { BiomechanicsEvaluation, Handedness, StrokeType } from '../types';
import { getStandaloneUrl } from '../lib/firebase';

interface RatingPanelProps {
  evaluation: BiomechanicsEvaluation;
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
  const [activeTab, setActiveTab] = useState<'pillars' | 'diagnosis'>('pillars');

  const score = evaluation.overallRating;
  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(10, score)) / 10);
  const ringColor = scoreColor(score);

  const strokeTitle =
    strokeType.charAt(0).toUpperCase() + strokeType.slice(1) +
    ` · ${handedness === 'right' ? 'Right-Handed' : 'Left-Handed'}`;

  return (
    <aside className="rating-column" aria-label="Biomechanical Rating and Coaching Report">
      {/* Hero Rating Out of 10 Card */}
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
            <span>{strokeTitle}</span>
          </div>
          <h2 className="score-tier">{evaluation.ratingTier}</h2>
          <p className="score-summary">{evaluation.summary}</p>
          {evaluation.keyMetrics.framesAnalyzed > 0 && (
            <div className="score-stats-row">
              <span>{evaluation.keyMetrics.framesAnalyzed} frames tracked</span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(evaluation.confidence * 100)}% tracking lock</span>
            </div>
          )}
        </div>
      </div>

      {/* Sub-navigation: Biomechanical Pillars vs Pro Coach Diagnosis */}
      <div className="panel-tabs" role="tablist">
        <button
          id="tab-pillars"
          type="button"
          role="tab"
          aria-selected={activeTab === 'pillars'}
          className={`panel-tab ${activeTab === 'pillars' ? 'is-active' : ''}`}
          onClick={() => setActiveTab('pillars')}
        >
          <Target size={14} />
          <span>6-Pillar Breakdown</span>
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
          <span>Coach Diagnosis &amp; Drills</span>
        </button>
      </div>

      {/* Tab Body */}
      {activeTab === 'pillars' ? (
        <div className="pillars-list">
          {evaluation.pillarScores.map((pillar) => {
            const pColor = scoreColor(pillar.score);
            return (
              <div key={pillar.key} className="pillar-row">
                <div className="pillar-header">
                  <span className="pillar-title">{pillar.label}</span>
                  <div className="pillar-right">
                    <span className={`pillar-badge status-${pillar.status}`}>
                      {statusLabel(pillar.status)}
                    </span>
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
                  <span>Measured: <strong>{pillar.measured}</strong></span>
                  <span>Pro Target: {pillar.benchmark}</span>
                </div>
                <p className="pillar-detail">{pillar.detail}</p>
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
