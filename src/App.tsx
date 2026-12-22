import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FolderKanban, LogIn, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  AnnotationTool,
  CoachId,
  CoachingReportRecord,
  CustomAngle,
  CustomDot,
  CustomLine,
  DemoClipMeta,
  FrameFormRating,
  FrameKinematics,
  Handedness,
  MultiAgentAnalysisResponse,
  OverlayOptions,
  StrokeType,
} from './types';
import {
  computeClientFrameRatings,
  computeFrameKinematics,
  evaluateClipBiomechanics,
} from './engine/biomechanics';
import { DEMO_CLIPS, generateDemoTimeline } from './engine/demoClips';
import { poseTracker, type TrackerStatus } from './engine/poseTracker';
import type { ProCoachId, ProGhostSample } from './engine/proGhostModels';
import { runBackendMultiAgentAnalysis } from './lib/multiAgentClient';
import {
  deleteCoachingReport,
  saveCoachingReport,
  signInWithGoogle,
  signOutCoach,
  subscribeAuthState,
  subscribeCoachingReports,
  updateCoachingReportNotes,
} from './lib/firebase';
import { VideoStage } from './components/VideoStage';
import { RatingPanel } from './components/RatingPanel';
import { ReportsDrawer } from './components/ReportsDrawer';

const STROKE_TYPES: { id: StrokeType; label: string }[] = [
  { id: 'forehand', label: 'Forehand' },
  { id: 'backhand', label: 'Backhand' },
  { id: 'serve', label: 'Serve' },
  { id: 'volley', label: 'Volley' },
];

const SPEED_CYCLE = [0.25, 0.5, 1.0];

type AnnotationAction =
  | { kind: 'dot'; id: string }
  | { kind: 'line'; id: string }
  | { kind: 'angle'; id: string };

export const App: React.FC = () => {
  const [mode, setMode] = useState<'demo' | 'upload'>('demo');
  const [activeDemoId, setActiveDemoId] = useState<DemoClipMeta['id']>('pro-forehand');
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [clipName, setClipName] = useState<string>(DEMO_CLIPS[0].title);
  const [strokeType, setStrokeType] = useState<StrokeType>('forehand');
  const [handedness, setHandedness] = useState<Handedness>('right');

  // Playback state
  const [currentTimeSec, setCurrentTimeSec] = useState<number>(0);
  const [durationSec, setDurationSec] = useState<number>(DEMO_CLIPS[0].durationSec);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [playbackRate, setPlaybackRate] = useState<number>(0.5);
  const [selectedMovePhase, setSelectedMovePhase] = useState<'load' | 'impact' | 'finish' | null>(
    null
  );

  // Tracked kinematics state
  const [uploadedFrames, setUploadedFrames] = useState<FrameKinematics[]>([]);
  const [liveUploadFrame, setLiveUploadFrame] = useState<FrameKinematics | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<number>(0);
  const [trackerStatus, setTrackerStatus] = useState<TrackerStatus>('idle');

  // Multi-agent backend council + Pro Ghost state
  const [multiAgent, setMultiAgent] = useState<MultiAgentAnalysisResponse | null>(null);
  const [isCouncilRunning, setIsCouncilRunning] = useState<boolean>(false);
  const [councilError, setCouncilError] = useState<string | null>(null);
  const [activeCoachFilter, setActiveCoachFilter] = useState<
    'consensus' | Exclude<CoachId, 'mouratoglou'>
  >('consensus');
  const [ghostCoach, setGhostCoach] = useState<ProCoachId | null>('federer');
  const [activeGhostFrame, setActiveGhostFrame] = useState<ProGhostSample | null>(null);
  const [debateTrigger, setDebateTrigger] = useState<number>(0);

  // Clean, uncluttered default canvas layers (secondary boxes off until user enables in Tools!)
  const [overlayOptions, setOverlayOptions] = useState<OverlayOptions>({
    showSkeleton: true,
    showDots: true,
    showTrail: true,
    showAngles: false,
    showRacketVector: true,
    showPhaseGuides: false,
    showCoachVectors: false,
  });
  const [activeTool, setActiveTool] = useState<AnnotationTool>('select');
  const [dotTrackGroup, setDotTrackGroup] = useState<string>('racket-tip');
  const [customDots, setCustomDots] = useState<CustomDot[]>([]);
  const [customLines, setCustomLines] = useState<CustomLine[]>([]);
  const [customAngles, setCustomAngles] = useState<CustomAngle[]>([]);
  const [undoStack, setUndoStack] = useState<AnnotationAction[]>([]);

  // Coaching report & auth state
  const [playerName, setPlayerName] = useState<string>('');
  const [coachNotes, setCoachNotes] = useState<string>('');
  const [user, setUser] = useState<User | null>(null);
  const [reports, setReports] = useState<CoachingReportRecord[]>([]);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showStandaloneLink, setShowStandaloneLink] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
    showStandaloneLink?: boolean;
  } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const livePrevFrameRef = useRef<FrameKinematics | null>(null);

  useEffect(() => {
    return () => {
      if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    };
  }, [uploadedUrl]);

  useEffect(() => {
    let unsubReports: (() => void) | null = null;
    const unsubAuth = subscribeAuthState((nextUser) => {
      unsubReports?.();
      unsubReports = null;
      setUser(nextUser);
      if (!nextUser) {
        setReports([]);
        return;
      }
      unsubReports = subscribeCoachingReports(
        nextUser.uid,
        (items) => setReports(items),
        (err) => console.error(err)
      );
    });
    return () => {
      unsubReports?.();
      unsubAuth();
    };
  }, []);

  const demoFrames = useMemo(
    () => generateDemoTimeline(activeDemoId, handedness),
    [activeDemoId, handedness]
  );

  const rawFrames = mode === 'demo' ? demoFrames : uploadedFrames;
  const manualAnnotationsCount = customDots.length + customLines.length + customAngles.length;

  useEffect(() => {
    if (rawFrames.length === 0) {
      setMultiAgent(null);
      setCouncilError(null);
      return;
    }

    const controller = new AbortController();
    setIsCouncilRunning(true);
    setCouncilError(null);

    runBackendMultiAgentAnalysis({
      frames: rawFrames,
      strokeType,
      handedness,
      clipName,
      manualAnnotationsCount,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) {
          setMultiAgent(res);
          setIsCouncilRunning(false);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setCouncilError(err instanceof Error ? err.message : 'Unable to reach coaching council.');
        setIsCouncilRunning(false);
      });

    return () => controller.abort();
  }, [rawFrames, strokeType, handedness, clipName, debateTrigger]);

  const activeFrames = useMemo(() => {
    if (
      multiAgent &&
      multiAgent.refinedFrames.length > 0 &&
      multiAgent.clipName === clipName &&
      multiAgent.strokeType === strokeType &&
      multiAgent.handedness === handedness
    ) {
      return multiAgent.refinedFrames;
    }
    return rawFrames;
  }, [multiAgent, rawFrames, clipName, strokeType, handedness]);

  const evaluation = useMemo(() => {
    if (
      multiAgent &&
      multiAgent.clipName === clipName &&
      multiAgent.strokeType === strokeType &&
      multiAgent.handedness === handedness
    ) {
      return multiAgent.evaluation;
    }
    if (mode === 'upload' && activeFrames.length === 0 && liveUploadFrame) {
      return evaluateClipBiomechanics([liveUploadFrame], strokeType, handedness);
    }
    return evaluateClipBiomechanics(activeFrames, strokeType, handedness);
  }, [multiAgent, mode, activeFrames, liveUploadFrame, clipName, strokeType, handedness]);

  const agentOverlayLines = useMemo(() => {
    if (!multiAgent) return [];
    return activeCoachFilter === 'consensus'
      ? multiAgent.consensusOverlays.lines
      : multiAgent.consensusOverlays.allProposedLines;
  }, [multiAgent, activeCoachFilter]);

  const agentOverlayDots = useMemo(() => {
    if (!multiAgent) return [];
    return activeCoachFilter === 'consensus'
      ? multiAgent.consensusOverlays.dots
      : multiAgent.consensusOverlays.allProposedDots;
  }, [multiAgent, activeCoachFilter]);

  const currentFrame = useMemo<FrameKinematics | null>(() => {
    if (
      mode === 'upload' &&
      liveUploadFrame &&
      Math.abs(liveUploadFrame.timeSec - currentTimeSec) < 0.08
    ) {
      return liveUploadFrame;
    }
    if (activeFrames.length === 0) return liveUploadFrame;
    let best = activeFrames[0];
    let bestDiff = Math.abs(best.timeSec - currentTimeSec);
    for (let i = 1; i < activeFrames.length; i++) {
      const diff = Math.abs(activeFrames[i].timeSec - currentTimeSec);
      if (diff < bestDiff) {
        best = activeFrames[i];
        bestDiff = diff;
      }
    }
    return best;
  }, [mode, activeFrames, liveUploadFrame, currentTimeSec]);

  // Per-frame dynamic movement/form ratings across the entire clip
  const frameRatings = useMemo<FrameFormRating[]>(() => {
    if (
      multiAgent?.frameRatings &&
      multiAgent.frameRatings.length > 0 &&
      multiAgent.clipName === clipName &&
      multiAgent.strokeType === strokeType &&
      multiAgent.handedness === handedness
    ) {
      return multiAgent.frameRatings;
    }
    if (activeFrames.length > 0) {
      return computeClientFrameRatings(activeFrames, evaluation.phases, strokeType);
    }
    if (liveUploadFrame) {
      return computeClientFrameRatings([liveUploadFrame], evaluation.phases, strokeType);
    }
    return [];
  }, [
    multiAgent,
    activeFrames,
    liveUploadFrame,
    evaluation.phases,
    clipName,
    strokeType,
    handedness,
  ]);

  // Smoothly interpolated dynamic rating for the exact current playhead timestamp
  const currentFrameRating = useMemo<FrameFormRating | null>(() => {
    if (frameRatings.length === 0) return null;
    if (frameRatings.length === 1 || currentTimeSec <= frameRatings[0].timeSec) {
      return frameRatings[0];
    }
    const last = frameRatings[frameRatings.length - 1];
    if (currentTimeSec >= last.timeSec) return last;

    let lo = 0;
    while (lo < frameRatings.length - 2 && frameRatings[lo + 1].timeSec < currentTimeSec) {
      lo++;
    }
    const a = frameRatings[lo];
    const b = frameRatings[lo + 1];
    const span = Math.max(0.001, b.timeSec - a.timeSec);
    const alpha = Math.max(0, Math.min(1, (currentTimeSec - a.timeSec) / span));
    const interpScore = Number((a.score + (b.score - a.score) * alpha).toFixed(1));
    const ref = alpha < 0.5 ? a : b;
    return {
      timeSec: currentTimeSec,
      score: interpScore,
      phase: ref.phase,
      cue: ref.cue,
    };
  }, [frameRatings, currentTimeSec]);

  useEffect(() => {
    if (mode !== 'demo' || !isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.08, (now - lastTs) / 1000);
      lastTs = now;
      setCurrentTimeSec((prev) => {
        const next = prev + dt * playbackRate;
        return next >= durationSec ? next % durationSec : next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mode, isPlaying, playbackRate, durationSec]);

  useEffect(() => {
    if (mode !== 'upload') return;
    const vid = videoRef.current;
    if (!vid) return;
    vid.playbackRate = playbackRate;
    vid.loop = true;
  }, [mode, playbackRate]);

  useEffect(() => {
    if (mode !== 'upload') return;
    const vid = videoRef.current;
    if (!vid) return;

    let rafId = 0;
    const step = () => {
      if (vid.readyState >= 2) {
        setCurrentTimeSec(vid.currentTime);
        if (!isScanning && trackerStatus === 'ready') {
          const lms = poseTracker.detectFrame(vid);
          if (lms && lms.length >= 29) {
            const kin = computeFrameKinematics(
              lms,
              livePrevFrameRef.current,
              handedness,
              vid.currentTime
            );
            livePrevFrameRef.current = kin;
            setLiveUploadFrame(kin);
          }
        }
      }
      if (!vid.paused && !vid.ended) {
        rafId = requestAnimationFrame(step);
      }
    };

    if (isPlaying && !isScanning) {
      void vid.play().catch(() => setIsPlaying(false));
      rafId = requestAnimationFrame(step);
    } else {
      vid.pause();
    }

    return () => cancelAnimationFrame(rafId);
  }, [mode, isPlaying, isScanning, trackerStatus, handedness]);

  const runFullVideoScan = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid) return;
    setIsScanning(true);
    setScanProgress(0);
    setTrackerStatus('loading');
    const ok = await poseTracker.init();
    setTrackerStatus(poseTracker.status);
    if (!ok) {
      setIsScanning(false);
      return;
    }
    const scanned = await poseTracker.scanFullVideo(vid, handedness, (pct) => {
      setScanProgress(pct);
    });
    setUploadedFrames(scanned);
    if (scanned.length > 0) {
      livePrevFrameRef.current = scanned[0];
      setLiveUploadFrame(scanned[0]);
    }
    setIsScanning(false);
  }, [handedness]);

  const handleSelectDemo = (id: DemoClipMeta['id']) => {
    const meta = DEMO_CLIPS.find((c) => c.id === id) ?? DEMO_CLIPS[0];
    setMode('demo');
    setActiveDemoId(id);
    setClipName(meta.title);
    setStrokeType(meta.strokeType);
    setDurationSec(meta.durationSec);
    setCurrentTimeSec(0);
    setIsPlaying(true);
    setSelectedMovePhase(null);
    setActiveCoachFilter('consensus');
    setCustomDots([]);
    setCustomLines([]);
    setCustomAngles([]);
    setUndoStack([]);
    setSaveFeedback(null);
  };

  const handleUploadFile = (file: File) => {
    if (uploadedUrl) URL.revokeObjectURL(uploadedUrl);
    const url = URL.createObjectURL(file);
    setUploadedUrl(url);
    setMode('upload');
    setClipName(file.name);
    setUploadedFrames([]);
    setLiveUploadFrame(null);
    setMultiAgent(null);
    setSelectedMovePhase(null);
    setActiveCoachFilter('consensus');
    livePrevFrameRef.current = null;
    setCurrentTimeSec(0);
    setIsPlaying(false);
    setCustomDots([]);
    setCustomLines([]);
    setCustomAngles([]);
    setUndoStack([]);
    setSaveFeedback(null);
  };

  const handleVideoLoadedMetadata = () => {
    const vid = videoRef.current;
    if (!vid) return;
    if (Number.isFinite(vid.duration) && vid.duration > 0) {
      setDurationSec(vid.duration);
    }
    void runFullVideoScan();
  };

  const handleTimeChange = (t: number) => {
    const clamped = Math.max(0, Math.min(durationSec, t));
    setCurrentTimeSec(clamped);
    setSelectedMovePhase(null);
    if (mode === 'upload' && videoRef.current) {
      videoRef.current.currentTime = clamped;
      if (trackerStatus === 'ready' && !isScanning) {
        const vid = videoRef.current;
        const onSeeked = () => {
          const lms = poseTracker.detectFrame(vid);
          if (lms && lms.length >= 29) {
            const kin = computeFrameKinematics(lms, null, handedness, vid.currentTime);
            setLiveUploadFrame(kin);
          }
        };
        vid.addEventListener('seeked', onSeeked, { once: true });
      }
    }
  };

  const handleSelectMovePhase = (phaseId: 'load' | 'impact' | 'finish', timeSec: number) => {
    setIsPlaying(false);
    handleTimeChange(timeSec);
    setSelectedMovePhase(phaseId);
  };

  const handleJumpFromDebate = (t: number) => {
    setIsPlaying(false);
    handleTimeChange(t);
  };

  const handleTogglePlay = () => {
    setIsPlaying((prev) => {
      if (!prev) setSelectedMovePhase(null);
      return !prev;
    });
  };

  const handleStepFrame = (delta: number) => {
    setIsPlaying(false);
    handleTimeChange(currentTimeSec + delta * (1 / 30));
  };

  const handleCycleSpeed = () => {
    const idx = SPEED_CYCLE.indexOf(playbackRate);
    setPlaybackRate(SPEED_CYCLE[(idx + 1) % SPEED_CYCLE.length]);
  };

  const handleToggleOverlay = (key: keyof OverlayOptions) => {
    setOverlayOptions((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleAddDot = (dot: CustomDot) => {
    setCustomDots((prev) => [...prev, dot]);
    setUndoStack((prev) => [...prev, { kind: 'dot', id: dot.id }]);
  };

  const handleAddLine = (line: CustomLine) => {
    setCustomLines((prev) => [...prev, line]);
    setUndoStack((prev) => [...prev, { kind: 'line', id: line.id }]);
  };

  const handleAddAngle = (ang: CustomAngle) => {
    setCustomAngles((prev) => [...prev, ang]);
    setUndoStack((prev) => [...prev, { kind: 'angle', id: ang.id }]);
  };

  const handleUndoAnnotation = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last) return;
    setUndoStack((prev) => prev.slice(0, -1));
    if (last.kind === 'dot') setCustomDots((prev) => prev.filter((d) => d.id !== last.id));
    if (last.kind === 'line') setCustomLines((prev) => prev.filter((l) => l.id !== last.id));
    if (last.kind === 'angle') setCustomAngles((prev) => prev.filter((a) => a.id !== last.id));
  };

  const handleClearAnnotations = () => {
    setCustomDots([]);
    setCustomLines([]);
    setCustomAngles([]);
    setUndoStack([]);
  };

  const handleSignIn = async (): Promise<User | null> => {
    setAuthError(null);
    setShowStandaloneLink(false);
    const res = await signInWithGoogle();
    if (res.user) return res.user;
    if (res.errorMessage) {
      setAuthError('Sign-in popup blocked.');
      setShowStandaloneLink(Boolean(res.needsStandaloneTab));
    }
    return null;
  };

  const handleSaveReport = async () => {
    setSaveFeedback(null);
    setIsSaving(true);
    try {
      let activeUser = user;
      if (!activeUser) {
        const res = await signInWithGoogle();
        if (!res.user) {
          setSaveFeedback({
            type: 'error',
            message: 'Sign in with Google to save.',
            showStandaloneLink: Boolean(res.needsStandaloneTab),
          });
          setIsSaving(false);
          return;
        }
        activeUser = res.user;
      }

      const fallbackScore = evaluation.overallRating;
      const councilRatings = multiAgent?.orchestratorVerdict.councilRatings ?? {
        alcaraz: fallbackScore,
        federer: fallbackScore,
        nadal: fallbackScore,
        ferrero: fallbackScore,
        mouratoglou: fallbackScore,
      };

      await saveCoachingReport(activeUser.uid, {
        ownerId: activeUser.uid,
        playerName: playerName.trim() || 'Player Session',
        clipName,
        strokeType,
        handedness,
        overallRating: evaluation.overallRating,
        ratingTier: evaluation.ratingTier,
        pillarScores: evaluation.pillarScores,
        keyMetrics: evaluation.keyMetrics,
        strengths: evaluation.strengths,
        corrections: evaluation.corrections,
        drills: evaluation.drills,
        coachNotes: coachNotes.trim(),
        customAnnotationsCount: manualAnnotationsCount,
        durationSec,
        orchestratorSummary:
          multiAgent?.orchestratorVerdict.executiveSummary ?? evaluation.summary,
        councilRatings,
      });

      setSaveFeedback({
        type: 'success',
        message: `Saved (${evaluation.overallRating.toFixed(1)}/10).`,
      });
    } catch (err) {
      setSaveFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save report.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="studio-header compact-header">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <span className="brand-dot" />
            <span className="brand-arc" />
          </div>
          <h1 className="brand-title">StrokeLab</h1>
        </div>

        <div className="segmented-control" role="group" aria-label="Stroke">
          {STROKE_TYPES.map((st) => (
            <button
              key={st.id}
              type="button"
              className={`seg-btn ${strokeType === st.id ? 'is-active' : ''}`}
              onClick={() => {
                setStrokeType(st.id);
                setSelectedMovePhase(null);
              }}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="header-actions">
          <button
            id="btn-open-library"
            type="button"
            className="btn-library"
            onClick={() => setDrawerOpen(true)}
          >
            <FolderKanban size={14} />
            <span>Sessions</span>
            {reports.length > 0 && <span className="count-badge">{reports.length}</span>}
          </button>

          {user ? (
            <button
              type="button"
              className="btn-auth"
              onClick={() => void signOutCoach()}
              title={user.email || 'Sign out'}
            >
              <LogOut size={14} />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              id="btn-header-signin"
              type="button"
              className="btn-auth"
              onClick={() => void handleSignIn()}
            >
              <LogIn size={14} />
              <span>Sign in with Google</span>
            </button>
          )}
        </div>
      </header>

      <main className="studio-grid simplified-grid">
        <VideoStage
          mode={mode}
          activeDemoId={activeDemoId}
          onSelectDemo={handleSelectDemo}
          uploadedUrl={uploadedUrl}
          clipName={clipName}
          onUploadFile={handleUploadFile}
          strokeType={strokeType}
          handedness={handedness}
          onHandednessChange={setHandedness}
          frames={activeFrames}
          frameRatings={frameRatings}
          currentFrameRating={currentFrameRating}
          currentTimeSec={currentTimeSec}
          durationSec={durationSec}
          isPlaying={isPlaying}
          playbackRate={playbackRate}
          onTimeChange={handleTimeChange}
          onSelectPhase={handleSelectMovePhase}
          onTogglePlay={handleTogglePlay}
          onStepFrame={handleStepFrame}
          onCyclePlaybackRate={handleCycleSpeed}
          videoRef={videoRef}
          onVideoLoadedMetadata={handleVideoLoadedMetadata}
          onRescanVideo={() => void runFullVideoScan()}
          isScanning={isScanning}
          scanProgress={scanProgress}
          overlayOptions={overlayOptions}
          onToggleOverlay={handleToggleOverlay}
          activeTool={activeTool}
          onSelectTool={setActiveTool}
          dotTrackGroup={dotTrackGroup}
          onDotTrackGroupChange={setDotTrackGroup}
          customDots={customDots}
          customLines={customLines}
          customAngles={customAngles}
          onAddDot={handleAddDot}
          onAddLine={handleAddLine}
          onAddAngle={handleAddAngle}
          onUndoAnnotation={handleUndoAnnotation}
          onClearAnnotations={handleClearAnnotations}
          phases={evaluation.phases}
          currentFrame={currentFrame}
          agentOverlayLines={agentOverlayLines}
          agentOverlayDots={agentOverlayDots}
          activeCoachFilter={activeCoachFilter}
          ghostCoach={ghostCoach}
          onSelectGhostCoach={setGhostCoach}
          onGhostFrameUpdate={setActiveGhostFrame}
        />

        <RatingPanel
          evaluation={evaluation}
          multiAgent={multiAgent}
          isCouncilRunning={isCouncilRunning}
          councilError={councilError}
          activeCoachFilter={activeCoachFilter}
          onSelectCoachFilter={setActiveCoachFilter}
          ghostCoach={ghostCoach}
          onSelectGhostCoach={setGhostCoach}
          activeGhostFrame={activeGhostFrame}
          currentFrame={currentFrame}
          currentFrameRating={currentFrameRating}
          currentTimeSec={currentTimeSec}
          isPlaying={isPlaying}
          selectedMovePhase={selectedMovePhase}
          onSelectMovePhase={handleSelectMovePhase}
          onJumpToTime={handleJumpFromDebate}
          onRerunDebate={() => setDebateTrigger((n) => n + 1)}
          playerName={playerName}
          onPlayerNameChange={setPlayerName}
          coachNotes={coachNotes}
          onCoachNotesChange={setCoachNotes}
          user={user}
          onSaveReport={handleSaveReport}
          isSaving={isSaving}
          saveFeedback={saveFeedback}
        />
      </main>

      <ReportsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        user={user}
        onSignIn={async () => {
          await handleSignIn();
        }}
        showStandaloneLink={showStandaloneLink}
        authError={authError}
        reports={reports}
        onUpdateNotes={updateCoachingReportNotes}
        onDeleteReport={deleteCoachingReport}
      />
    </div>
  );
};

export default App;
