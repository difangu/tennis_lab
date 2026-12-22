import React from 'react';
import { Clock, RefreshCw } from 'lucide-react';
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

const ROUND_LABELS: Record<1 | 2 | 3, string> = {
  1: 'Round 1 · Film Review',
  2: 'Round 2 · Debate',
  3: 'Round 3 · Mouratoglou Call',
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
        <RefreshCw size={16} className="spin council-accent" />
        <p>Running 5-coach debate…</p>
      </div>
    );
  }

  if (error && !analysis) {
    return (
      <div className="council-state-card is-error" role="alert">
        <p>{error}</p>
        <button type="button" className="btn-rerun-sm" onClick={onRerunDebate}>
          <RefreshCw size={12} />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  if (!analysis) return null;

  const { orchestratorVerdict, debateTranscript } = analysis;
  const rounds: (1 | 2 | 3)[] = [1, 2, 3];

  return (
    <div className="council-stack compact-council">
      {/* Compact 4-Coach x 6-Pillar Matrix */}
      <div className="matrix-scroll">
        <table className="scorecard-table">
          <thead>
            <tr>
              <th scope="col">Pillar</th>
              <th scope="col" style={{ color: '#D4F032' }}>
                CA
              </th>
              <th scope="col" style={{ color: '#38BDF8' }}>
                RF
              </th>
              <th scope="col" style={{ color: '#EA6A3D' }}>
                RN
              </th>
              <th scope="col" style={{ color: '#22C55E' }}>
                JF
              </th>
              <th scope="col" className="col-final">
                PM
              </th>
            </tr>
          </thead>
          <tbody>
            {analysis.evaluation.pillarScores.map((pillar) => {
              const votes = pillar.coachVotes;
              return (
                <tr key={pillar.key}>
                  <td className="col-pillar" title={pillar.label}>
                    {pillar.label}
                  </td>
                  <td>{votes ? votes.alcaraz.toFixed(1) : '—'}</td>
                  <td>{votes ? votes.federer.toFixed(1) : '—'}</td>
                  <td>{votes ? votes.nadal.toFixed(1) : '—'}</td>
                  <td>{votes ? votes.ferrero.toFixed(1) : '—'}</td>
                  <td className="col-final">{pillar.score.toFixed(1)}</td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="col-pillar">
                Overall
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

      {/* Compact Coach Filter Row */}
      <div className="council-mini-bar">
        <div className="toggle-chips">
          <button
            type="button"
            className={`chip-toggle ${activeCoachFilter === 'consensus' ? 'is-on' : ''}`}
            onClick={() => onSelectCoachFilter('consensus')}
          >
            All
          </button>
          {analysis.agents.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`chip-toggle ${activeCoachFilter === a.id ? 'is-on' : ''}`}
              onClick={() => onSelectCoachFilter(activeCoachFilter === a.id ? 'consensus' : a.id)}
            >
              {a.initials}
            </button>
          ))}
        </div>
        <button type="button" className="btn-rerun-sm" onClick={onRerunDebate} disabled={isLoading}>
          <RefreshCw size={11} className={isLoading ? 'spin' : ''} />
        </button>
      </div>

      {/* Clean 3-Round Debate Feed */}
      <div className="debate-rounds compact-rounds">
        {rounds.map((roundNum) => {
          const entries = debateTranscript.filter((e) => e.round === roundNum);
          if (entries.length === 0) return null;
          return (
            <div key={roundNum} className="debate-round-group">
              <div className="round-divider">
                <span>{ROUND_LABELS[roundNum]}</span>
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
                            style={{ borderColor: entry.accent, color: entry.accent }}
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
                                  {entry.rating.toFixed(1)}
                                </span>
                              )}
                            </div>
                            {entry.replyTo && (
                              <span className="debate-reply-tag">→ {entry.replyTo}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          className="time-jump-btn"
                          onClick={() => onJumpToTime(entry.focusTimeSec)}
                        >
                          <Clock size={10} />
                          <span>{entry.focusTimeSec.toFixed(2)}s</span>
                        </button>
                      </div>
                      <p className="debate-body">{entry.message}</p>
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
