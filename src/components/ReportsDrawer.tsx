import React, { useState } from 'react';
import {
  Check,
  Edit3,
  ExternalLink,
  FolderOpen,
  LogIn,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { CoachingReportRecord, StrokeType } from '../types';
import { getStandaloneUrl } from '../lib/firebase';

interface ReportsDrawerProps {
  open: boolean;
  onClose: () => void;
  user: User | null;
  onSignIn: () => Promise<void>;
  showStandaloneLink: boolean;
  authError: string | null;
  reports: CoachingReportRecord[];
  onUpdateNotes: (id: string, playerName: string, coachNotes: string) => Promise<void>;
  onDeleteReport: (id: string) => Promise<void>;
}

function formatDate(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return 'Recent';
  }
}

export const ReportsDrawer: React.FC<ReportsDrawerProps> = ({
  open,
  onClose,
  user,
  onSignIn,
  showStandaloneLink,
  authError,
  reports,
  onUpdateNotes,
  onDeleteReport,
}) => {
  const [filterStroke, setFilterStroke] = useState<'all' | StrokeType>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editPlayer, setEditPlayer] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  if (!open) return null;

  const filtered =
    filterStroke === 'all'
      ? reports
      : reports.filter((r) => r.strokeType === filterStroke);

  const startEdit = (r: CoachingReportRecord) => {
    setEditingId(r.id);
    setEditPlayer(r.playerName);
    setEditNotes(r.coachNotes);
  };

  const commitEdit = async (id: string) => {
    setBusyId(id);
    try {
      await onUpdateNotes(id, editPlayer, editNotes);
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    try {
      await onDeleteReport(id);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        aria-label="Saved Coaching Reports Library"
      >
        <div className="drawer-header">
          <div>
            <h2>Coaching Session Library</h2>
            <p className="drawer-sub">
              {user
                ? `${reports.length} saved biomechanical report${reports.length === 1 ? '' : 's'}`
                : 'Sign in to sync player ratings and video breakdowns'}
            </p>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Close session library"
          >
            <X size={18} />
          </button>
        </div>

        {!user ? (
          <div className="drawer-empty">
            <FolderOpen size={34} className="empty-icon" />
            <h3>Keep Your Player Assessments Organized</h3>
            <p>
              Sign in with Google to save 10-point biomechanical ratings, track progress across
              sessions, and review coach notes anytime.
            </p>
            <button type="button" className="btn-primary-save" onClick={() => void onSignIn()}>
              <LogIn size={16} />
              <span>Sign in with Google</span>
            </button>
            {authError && <p className="drawer-error">{authError}</p>}
            {showStandaloneLink && (
              <a
                href={getStandaloneUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="standalone-signin-link"
              >
                <ExternalLink size={14} />
                <span>Open in Browser to Sign In</span>
              </a>
            )}
          </div>
        ) : (
          <>
            <div className="drawer-filters">
              {(['all', 'forehand', 'backhand', 'serve', 'volley'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`filter-pill ${filterStroke === st ? 'is-active' : ''}`}
                  onClick={() => setFilterStroke(st)}
                >
                  {st === 'all' ? 'All Strokes' : st.charAt(0).toUpperCase() + st.slice(1)}
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <div className="drawer-empty">
                <FolderOpen size={30} className="empty-icon" />
                <h3>No Saved Reports Yet</h3>
                <p>
                  Analyze a video clip and click <strong>Save Coaching Report</strong> to archive a
                  player&apos;s biomechanical rating and summary here.
                </p>
              </div>
            ) : (
              <div className="reports-list">
                {filtered.map((rep) => {
                  const isEditing = editingId === rep.id;
                  const scoreColor =
                    rep.overallRating >= 7.8
                      ? '#D4F032'
                      : rep.overallRating >= 6.0
                        ? '#38BDF8'
                        : '#EA6A3D';

                  return (
                    <article key={rep.id} className="report-card">
                      <div className="report-card-top">
                        <div className="report-score-badge" style={{ borderColor: scoreColor }}>
                          <strong style={{ color: scoreColor }}>
                            {rep.overallRating.toFixed(1)}
                          </strong>
                          <span>/10</span>
                        </div>
                        <div className="report-card-meta">
                          <h4>{rep.playerName}</h4>
                          <span className="report-subline">
                            {rep.strokeType.toUpperCase()} · {rep.handedness} hand · {rep.clipName}
                          </span>
                          <span className="report-date">{formatDate(rep.createdAtMs)}</span>
                        </div>
                        <div className="report-card-actions">
                          {!isEditing && (
                            <button
                              type="button"
                              className="icon-btn-sm"
                              onClick={() => startEdit(rep)}
                              title="Edit player name or notes"
                              aria-label="Edit report notes"
                            >
                              <Edit3 size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            className="icon-btn-sm is-danger"
                            onClick={() => void handleDelete(rep.id)}
                            disabled={busyId === rep.id}
                            title="Delete report"
                            aria-label="Delete report"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="report-metrics-inline">
                        <span>Knee: {rep.keyMetrics.minKneeAngle}°</span>
                        <span>Elbow: {rep.keyMetrics.contactElbowAngle}°</span>
                        <span>Coil: {rep.keyMetrics.hipShoulderSep}°</span>
                        <span>Head: {rep.keyMetrics.headStability}%</span>
                      </div>

                      {rep.councilRatings && (
                        <div className="report-council-inline">
                          <span>CA {rep.councilRatings.alcaraz.toFixed(1)}</span>
                          <span>RF {rep.councilRatings.federer.toFixed(1)}</span>
                          <span>RN {rep.councilRatings.nadal.toFixed(1)}</span>
                          <span>JF {rep.councilRatings.ferrero.toFixed(1)}</span>
                          <strong>PM {rep.councilRatings.mouratoglou.toFixed(1)}</strong>
                        </div>
                      )}

                      {isEditing ? (
                        <div className="report-edit-form">
                          <input
                            type="text"
                            maxLength={80}
                            value={editPlayer}
                            onChange={(e) => setEditPlayer(e.target.value)}
                            className="text-input"
                            aria-label="Edit player name"
                          />
                          <textarea
                            rows={3}
                            maxLength={2000}
                            value={editNotes}
                            onChange={(e) => setEditNotes(e.target.value)}
                            className="text-area"
                            aria-label="Edit coach notes"
                          />
                          <div className="report-edit-actions">
                            <button
                              type="button"
                              className="btn-save-inline"
                              disabled={busyId === rep.id}
                              onClick={() => void commitEdit(rep.id)}
                            >
                              <Check size={14} />
                              <span>Save</span>
                            </button>
                            <button
                              type="button"
                              className="btn-cancel-inline"
                              onClick={() => setEditingId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          {rep.coachNotes && <p className="report-notes">{rep.coachNotes}</p>}
                          {rep.corrections.length > 0 && (
                            <div className="report-focus-tag">
                              <strong>Key Focus:</strong> {rep.corrections[0]}
                            </div>
                          )}
                        </>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </aside>
    </div>
  );
};
