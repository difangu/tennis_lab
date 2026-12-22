import React from 'react';
import {
  CheckCircle2,
  Clock,
  Crosshair,
  Gavel,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type { CoachId, MultiAgentAnalysisResponse } from '../types';

interface CoachCouncilPanelProps {
  analysis: MultiAgentAnalysisResponse | null;
  isLoading: boolean;
  error: string | null;
  activeCoachFilter: 'consensus' | Exclude<CoachId, 'mouratoglou'>;
  onSelectCoachFilter: (filter: 'consensus' | Exclude<CoachId, 'mouratoglou'>) => void;
  onJumpToTime: (timeSec: number) => void;
  onRerunDebate: () => void;
}

const ROUND_TITLES: Record<1 | 2 | 3, string> = {
  1: 'Round 1 · Independent Film & Dot/Line Audit',
  2: 'Round 2 · Coach-to-Coach Cross-Examination',
  3: 'Round 3 · Patrick Mouratoglou Final Arbitration',
};

export const CoachCouncilPanel: React.FC<CoachCouncilPanelProps> = ({
  analysis,
  isLoading,
  error,
  activeCoachFilter,
  onSelectCoachFilter,
  onJumpToTime,
  onRerunDebate,
}) => {
  if (isLoading && !analysis) {
    return (
      <div className="council-state-card" role="status">
        <RefreshCw size={20} className="spin council-accent" />
        <h3>Convening 5-Coach Council…</h3>
        <p>
          Refining joint dots &amp; bone invariants, then running debate between Alcaraz, Federer,
          Nadal, Juan Carlos Ferrero, and Patrick Mouratoglou.
        </p>
      </div>
    );
  }

  if (error && !analysis) {
    return (
      <div className="council-state-card is-error" role="alert">
        <h3>Coaching Council Unavailable</h3>
        <p>{error}</p>
        <button type="button" className="btn-rerun-council" onClick={onRerunDebate}>
          <RefreshCw size={14} />
          <span>Retry 5-Coach Debate</span>
        </button>
      </div>
    );
  }

  if (!analysis) {
    return (
      <div className="council-state-card">
        <MessageSquare size={20} className="council-accent" />
        <h3>Ready for Multi-Coach Review</h3>
        <p>Upload a tennis clip or pick a reference stroke to launch the 5-coach backend debate.</p>
      </div>
    );
  }

  const { orchestratorVerdict, trackingRefinement, agents, debateTranscript } = analysis;
  const rounds: (1 | 2 | 3)[] = [1, 2, 3];

  return (
    <div className="council-stack">
      {/* Patrick Mouratoglou Leading Orchestrator Verdict */}
      <div className="verdict-card">
        <div className="verdict-top">
          <div className="verdict-identity">
            <span className="coach-avatar avatar-orchestrator">PM</span>
            <div>
              <div className="verdict-eyebrow">
                <Gavel size={12} />
                <span>{orchestratorVerdict.orchestratorTitle}</span>
              </div>
              <h3 className="verdict-name">{orchestratorVerdict.orchestratorName}</h3>
            </div>
          </div>

          <button
            type="button"
            className="btn-rerun-sm"
            onClick={onRerunDebate}
            disabled={isLoading}
            title="Re-run backend dot refinement and 5-coach debate"
          >
            <RefreshCw size={13} className={isLoading ? 'spin' : ''} />
            <span>{isLoading ? 'Debating…' : 'Re-Debate'}</span>
          </button>
        </div>

        <p className="verdict-summary">{orchestratorVerdict.executiveSummary}</p>

        <ul className="verdict-decisions">
          {orchestratorVerdict.consensusDecisions.map((item, idx) => (
            <li key={idx}>
              <CheckCircle2 size={13} />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {/* Dot & Line Tracking Refinement Strip */}
        <div className="refinement-strip" aria-label="Backend dot and line refinement telemetry">
          <div className="refinement-title">
            <ShieldCheck size={13} />
            <span>Dot &amp; Line Accuracy Audit</span>
          </div>
          <div className="refinement-pills">
            <span>{trackingRefinement.smoothedDotsCount} dots smoothed</span>
            <span>{trackingRefinement.occludedJointsRepaired} occluded fixed</span>
            <span>{trackingRefinement.boneConstraintsApplied} bone clamps</span>
            <span className="pill-gain">+{trackingRefinement.trackingConfidenceGain}% lock</span>
          </div>
          <p className="refinement-note">{orchestratorVerdict.dotLineVerdict}</p>
        </div>
      </div>

      {/* Interactive Coach Overlay Lens Selector */}
      <div className="coach-filter-block">
        <div className="coach-filter-header">
          <span className="coach-filter-label">
            <Crosshair size={13} />
            <span>Inspect Coach Vectors on Video</span>
          </span>
          <span className="coach-spread">Spread: {orchestratorVerdict.scoreSpread.toFixed(1)} pts</span>
        </div>

        <div className="coach-roster-grid">
          <button
            type="button"
            className={`coach-chip chip-consensus ${activeCoachFilter === 'consensus' ? 'is-selected' : ''}`}
            onClick={() => onSelectCoachFilter('consensus')}
          >
            <span className="chip-top-row">
              <strong>Mouratoglou Consensus</strong>
              <span className="chip-score">{orchestratorVerdict.finalRating.toFixed(1)}</span>
            </span>
            <span className="chip-sub">
              Approved {analysis.consensusOverlays.lines.length} lines &amp;{' '}
              {analysis.consensusOverlays.dots.length} phase dots
            </span>
          </button>

          {agents.map((agent) => {
            const selected = activeCoachFilter === agent.id;
            return (
              <button
                key={agent.id}
                type="button"
                className={`coach-chip ${selected ? 'is-selected' : ''}`}
                style={{
                  borderColor: selected ? agent.accent : undefined,
                }}
                onClick={() => onSelectCoachFilter(selected ? 'consensus' : agent.id)}
              >
                <span className="chip-top-row">
                  <span className="chip-name-wrap">
                    <span className="coach-dot-pip" style={{ backgroundColor: agent.accent }} />
                    <strong>{agent.name}</strong>
                    {agent.isLeadPriority && (
                      <span className="lead-pill" title="Selected as Priority #1 by Patrick Mouratoglou">
                        #1 Call
                      </span>
                    )}
                  </span>
                  <span className="chip-score" style={{ color: agent.accent }}>
                    {agent.rating.toFixed(1)}
                  </span>
                </span>
                <span className="chip-sub">Lowest: {agent.priorityPillar} ({agent.priorityScore.toFixed(1)})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* 4-Coach x 6-Pillar Scorecard Matrix + Patrick Mouratoglou Final Judgement */}
      <div className="scorecard-matrix-card" aria-label="4-Coach Pillar Scorecard Matrix">
        <div className="matrix-header">
          <h4>Council Pillar Scorecard</h4>
          <span className="matrix-sub">Each coach rates all 6 pillars → Mouratoglou final call</span>
        </div>
        <div className="matrix-scroll">
          <table className="scorecard-table">
            <thead>
              <tr>
                <th scope="col">Pillar</th>
                <th scope="col" title="Carlos Alcaraz" style={{ color: '#D4F032' }}>
                  CA
                </th>
                <th scope="col" title="Roger Federer" style={{ color: '#38BDF8' }}>
                  RF
                </th>
                <th scope="col" title="Rafael Nadal" style={{ color: '#EA6A3D' }}>
                  RN
                </th>
                <th scope="col" title="Juan Carlos Ferrero" style={{ color: '#22C55E' }}>
                  JF
                </th>
                <th scope="col" title="Patrick Mouratoglou Final Judgement" className="col-final">
                  PM Final
                </th>
              </tr>
            </thead>
            <tbody>
              {analysis.evaluation.pillarScores.map((pillar) => {
                const votes = pillar.coachVotes;
                return (
                  <tr key={pillar.key}>
                    <td className="col-pillar" title={pillar.verdictNote || pillar.label}>
                      {pillar.label}
                    </td>
                    <td className={activeCoachFilter === 'alcaraz' ? 'is-col-focus' : ''}>
                      {votes ? votes.alcaraz.toFixed(1) : '—'}
                    </td>
                    <td className={activeCoachFilter === 'federer' ? 'is-col-focus' : ''}>
                      {votes ? votes.federer.toFixed(1) : '—'}
                    </td>
                    <td className={activeCoachFilter === 'nadal' ? 'is-col-focus' : ''}>
                      {votes ? votes.nadal.toFixed(1) : '—'}
                    </td>
                    <td className={activeCoachFilter === 'ferrero' ? 'is-col-focus' : ''}>
                      {votes ? votes.ferrero.toFixed(1) : '—'}
                    </td>
                    <td className="col-final">{pillar.score.toFixed(1)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="col-pillar">
                  Overall Movement
                </th>
                <td style={{ color: '#D4F032' }}>
                  {orchestratorVerdict.councilRatings.alcaraz.toFixed(1)}
                </td>
                <td style={{ color: '#38BDF8' }}>
                  {orchestratorVerdict.councilRatings.federer.toFixed(1)}
                </td>
                <td style={{ color: '#EA6A3D' }}>
                  {orchestratorVerdict.councilRatings.nadal.toFixed(1)}
                </td>
                <td style={{ color: '#22C55E' }}>
                  {orchestratorVerdict.councilRatings.ferrero.toFixed(1)}
                </td>
                <td className="col-final col-final-overall">
                  {orchestratorVerdict.finalRating.toFixed(1)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* 3-Round Structured Debate Transcript */}
      <div className="debate-rounds">
        {rounds.map((roundNum) => {
          const entries = debateTranscript.filter((e) => e.round === roundNum);
          if (entries.length === 0) return null;
          return (
            <div key={roundNum} className="debate-round-group">
              <div className="round-divider">
                <Sparkles size={12} />
                <span>{ROUND_TITLES[roundNum]}</span>
              </div>

              <div className="debate-entries">
                {entries.map((entry) => {
                  const dimmed =
                    activeCoachFilter !== 'consensus' &&
                    entry.speakerId !== 'mouratoglou' &&
                    entry.speakerId !== activeCoachFilter;

                  return (
                    <article
                      key={entry.id}
                      className={`debate-entry ${entry.speakerId === 'mouratoglou' ? 'is-orchestrator' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                    >
                      <div className="debate-entry-head">
                        <div className="debate-speaker">
                          <span
                            className="coach-avatar-sm"
                            style={{
                              borderColor: entry.accent,
                              color: entry.accent,
                            }}
                          >
                            {entry.speakerInitials}
                          </span>
                          <div>
                            <div className="debate-name-row">
                              <strong>{entry.speakerName}</strong>
                              {entry.rating !== null && (
                                <span
                                  className="debate-rating-pill"
                                  style={{ color: entry.accent }}
                                >
                                  {entry.rating.toFixed(1)}/10
                                </span>
                              )}
                            </div>
                            {entry.replyTo ? (
                              <span className="debate-reply-tag">Replying to {entry.replyTo}</span>
                            ) : (
                              <span className="debate-role-tag">{entry.role}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="time-jump-btn"
                          onClick={() => onJumpToTime(entry.focusTimeSec)}
                          title={`Jump video to ${entry.focusLabel}`}
                        >
                          <Clock size={11} />
                          <span>{entry.focusLabel}</span>
                        </button>
                      </div>

                      <p className="debate-body">{entry.message}</p>

                      {entry.dotLineNote && (
                        <div className="debate-dotline-note">
                          <Crosshair size={11} />
                          <span>{entry.dotLineNote}</span>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
