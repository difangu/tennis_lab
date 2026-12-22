import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Compass,
  Crosshair,
  Eraser,
  Eye,
  Film,
  Minus,
  MousePointer2,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  RotateCcw,
  Sparkles,
  Upload,
  UserCheck,
} from 'lucide-react';
import type {
  AgentOverlayDot,
  AgentOverlayLine,
  AnnotationTool,
  CoachId,
  CustomAngle,
  CustomDot,
  CustomLine,
  DemoClipMeta,
  FrameKinematics,
  Handedness,
  OverlayOptions,
  StrokePhaseMarker,
  StrokeType,
  TrackingRefinementTelemetry,
} from '../types';
import { angleBetween } from '../engine/biomechanics';
import { renderBiomechanicsOverlay } from '../engine/canvasRenderer';
import { DEMO_CLIPS, drawDemoScene } from '../engine/demoClips';
import {
  estimateCameraRegistration,
  PRO_COACH_META,
  sampleProGhostFrame,
  sampleProSwingPath,
  warpVideoTimeToStrokeProgress,
  type ProCoachId,
} from '../engine/proGhostModels';
import type { TrackerStatus } from '../engine/poseTracker';

interface VideoStageProps {
  mode: 'demo' | 'upload';
  activeDemoId: DemoClipMeta['id'];
  onSelectDemo: (id: DemoClipMeta['id']) => void;
  uploadedUrl: string | null;
  clipName: string;
  onUploadFile: (file: File) => void;
  strokeType: StrokeType;
  handedness: Handedness;
  frames: FrameKinematics[];
  currentTimeSec: number;
  durationSec: number;
  isPlaying: boolean;
  playbackRate: number;
  loop: boolean;
  onTimeChange: (t: number) => void;
  onTogglePlay: () => void;
  onStepFrame: (delta: number) => void;
  onPlaybackRateChange: (rate: number) => void;
  onToggleLoop: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onVideoLoadedMetadata: () => void;
  onRescanVideo: () => void;
  isScanning: boolean;
  scanProgress: number;
  trackerStatus: TrackerStatus;
  overlayOptions: OverlayOptions;
  onToggleOverlay: (key: keyof OverlayOptions) => void;
  activeTool: AnnotationTool;
  onSelectTool: (tool: AnnotationTool) => void;
  dotTrackGroup: string;
  onDotTrackGroupChange: (group: string) => void;
  customDots: CustomDot[];
  customLines: CustomLine[];
  customAngles: CustomAngle[];
  onAddDot: (dot: CustomDot) => void;
  onAddLine: (line: CustomLine) => void;
  onAddAngle: (angle: CustomAngle) => void;
  onUndoAnnotation: () => void;
  onClearAnnotations: () => void;
  phases: StrokePhaseMarker[];
  currentFrame: FrameKinematics | null;
  agentOverlayLines: AgentOverlayLine[];
  agentOverlayDots: AgentOverlayDot[];
  activeCoachFilter: 'consensus' | Exclude<CoachId, 'mouratoglou'>;
  trackingRefinement: TrackingRefinementTelemetry | null;
  isCouncilRunning: boolean;
}

const PRO_COACH_ORDER: ProCoachId[] = ['federer', 'alcaraz', 'nadal', 'ferrero'];

const DOT_GROUPS = [
  { id: 'racket-tip', label: 'Racket Tip', color: '#EA6A3D' },
  { id: 'ball-contact', label: 'Ball Path', color: '#D4F032' },
  { id: 'foot-pivot', label: 'Foot Pivot', color: '#38BDF8' },
];

const SPEEDS = [0.15, 0.25, 0.5, 1.0];

function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

export const VideoStage: React.FC<VideoStageProps> = ({
  mode,
  activeDemoId,
  onSelectDemo,
  uploadedUrl,
  clipName,
  onUploadFile,
  strokeType,
  handedness,
  frames,
  currentTimeSec,
  durationSec,
  isPlaying,
  playbackRate,
  loop,
  onTimeChange,
  onTogglePlay,
  onStepFrame,
  onPlaybackRateChange,
  onToggleLoop,
  videoRef,
  onVideoLoadedMetadata,
  onRescanVideo,
  isScanning,
  scanProgress,
  trackerStatus,
  overlayOptions,
  onToggleOverlay,
  activeTool,
  onSelectTool,
  dotTrackGroup,
  onDotTrackGroupChange,
  customDots,
  customLines,
  customAngles,
  onAddDot,
  onAddLine,
  onAddAngle,
  onUndoAnnotation,
  onClearAnnotations,
  phases,
  currentFrame,
  agentOverlayLines,
  agentOverlayDots,
  activeCoachFilter,
  trackingRefinement,
  isCouncilRunning,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [draftLine, setDraftLine] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [draftAnglePts, setDraftAnglePts] = useState<{ x: number; y: number }[]>([]);

  // Pro Ghost & 4-Agent Swing Path Overlay Controls (defaults to Federer Ghost + All 4 Paths!)
  const [ghostCoach, setGhostCoach] = useState<ProCoachId | null>('federer');
  const [swingPathMode, setSwingPathMode] = useState<'all' | 'active' | 'off'>('all');
  const [azimuthOffsetDeg, setAzimuthOffsetDeg] = useState<number>(0);
  const [ghostOpacity, setGhostOpacity] = useState<number>(0.62);

  // Sync Pro Ghost smoothly when the user clicks a specific coach in the 5-Coach Debate panel
  useEffect(() => {
    if (activeCoachFilter !== 'consensus') {
      setGhostCoach(activeCoachFilter);
    }
  }, [activeCoachFilter]);

  // Reset camera azimuth fine-tuning when switching clips
  useEffect(() => {
    setAzimuthOffsetDeg(0);
  }, [mode, activeDemoId, clipName]);

  // Auto-register camera viewing angle, ground baseline, player scale, and phase timing from clip
  const cameraReg = useMemo(
    () => estimateCameraRegistration(frames, phases, durationSec, handedness),
    [frames, phases, durationSec, handedness]
  );

  // Precompute smooth 3D-projected swing path curves for all 4 coaches (or active ghost only)
  const proSwingPaths = useMemo(() => {
    if (swingPathMode === 'off') return [];
    const list: ProCoachId[] =
      swingPathMode === 'all' ? PRO_COACH_ORDER : ghostCoach ? [ghostCoach] : [];
    return list.map((cid) =>
      sampleProSwingPath(cid, strokeType, handedness, cameraReg, azimuthOffsetDeg)
    );
  }, [swingPathMode, ghostCoach, strokeType, handedness, cameraReg, azimuthOffsetDeg]);

  // Sample realistic 3D-projected Pro Ghost frame synchronized to current video playhead
  const activeStrokeProgress = useMemo(
    () => warpVideoTimeToStrokeProgress(currentTimeSec, cameraReg),
    [currentTimeSec, cameraReg]
  );

  const proGhostFrame = useMemo(() => {
    if (!ghostCoach) return null;
    return sampleProGhostFrame(
      ghostCoach,
      strokeType,
      handedness,
      currentTimeSec,
      cameraReg,
      azimuthOffsetDeg
    );
  }, [ghostCoach, strokeType, handedness, currentTimeSec, cameraReg, azimuthOffsetDeg]);

  // Reset in-progress drawings when tool changes
  useEffect(() => {
    setDraftLine(null);
    setDraftAnglePts([]);
  }, [activeTool]);

  // Render canvas scene + 4-agent swing paths + 3D Pro Ghost + player skeleton overlay
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    // Draw procedural court & player silhouette when in demo clip mode
    if (mode === 'demo' && currentFrame) {
      drawDemoScene(ctx, width, height, currentFrame, handedness);
    }

    // Extract recent trail frames ending at currentTimeSec
    const trailFrames: FrameKinematics[] = [];
    if (frames.length > 0) {
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        if (f.timeSec <= currentTimeSec + 0.02 && f.timeSec >= currentTimeSec - 0.85) {
          trailFrames.push(f);
        }
      }
    }

    renderBiomechanicsOverlay({
      ctx,
      width,
      height,
      frame: currentFrame,
      trailFrames,
      handedness,
      options: overlayOptions,
      customDots,
      customLines,
      customAngles,
      currentTimeSec,
      draftLine,
      draftAnglePts,
      agentOverlayLines,
      agentOverlayDots,
      activeCoachFilter,
      proSwingPaths,
      proGhostFrame,
      proGhostOpacity: ghostOpacity,
      emphasizedPathCoach: ghostCoach,
      activeStrokeProgress,
    });
  }, [
    mode,
    currentFrame,
    frames,
    handedness,
    overlayOptions,
    customDots,
    customLines,
    customAngles,
    currentTimeSec,
    draftLine,
    draftAnglePts,
    agentOverlayLines,
    agentOverlayDots,
    activeCoachFilter,
    proSwingPaths,
    proGhostFrame,
    ghostOpacity,
    ghostCoach,
    activeStrokeProgress,
  ]);

  const getNormCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTool === 'select') return;
    const pt = getNormCoords(e);

    if (activeTool === 'dot') {
      const groupMeta = DOT_GROUPS.find((g) => g.id === dotTrackGroup) ?? DOT_GROUPS[0];
      const countInGroup = customDots.filter((d) => d.trackGroup === dotTrackGroup).length + 1;
      onAddDot({
        id: `dot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timeSec: currentTimeSec,
        x: pt.x,
        y: pt.y,
        label: `${groupMeta.label} #${countInGroup}`,
        color: groupMeta.color,
        trackGroup: dotTrackGroup,
      });
    } else if (activeTool === 'line') {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDraftLine({ x1: pt.x, y1: pt.y, x2: pt.x, y2: pt.y });
    } else if (activeTool === 'angle') {
      const next = [...draftAnglePts, pt];
      if (next.length === 3) {
        const deg = angleBetween(next[0], next[1], next[2]);
        onAddAngle({
          id: `ang-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timeSec: currentTimeSec,
          a: next[0],
          b: next[1],
          c: next[2],
          degrees: deg,
          color: '#F59E0B',
        });
        setDraftAnglePts([]);
      } else {
        setDraftAnglePts(next);
      }
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTool === 'line' && draftLine) {
      const pt = getNormCoords(e);
      setDraftLine({ ...draftLine, x2: pt.x, y2: pt.y });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activeTool === 'line' && draftLine) {
      const dist = Math.hypot(draftLine.x2 - draftLine.x1, draftLine.y2 - draftLine.y1);
      if (dist > 0.015) {
        onAddLine({
          id: `line-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timeSec: currentTimeSec,
          ...draftLine,
          label: 'Alignment Line',
          color: '#EA6A3D',
        });
      }
      setDraftLine(null);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/')) {
      onUploadFile(file);
    }
  };

  const totalAnnotations = customDots.length + customLines.length + customAngles.length;
  const activeDotGroup = DOT_GROUPS.find((g) => g.id === dotTrackGroup) ?? DOT_GROUPS[0];
  const minKneeNow = currentFrame
    ? Math.min(currentFrame.angles.leftKnee, currentFrame.angles.rightKnee)
    : 0;

  return (
    <section className="stage-column" aria-label="Video Motion Tracking Stage">
      {/* Clip source selector + quick upload */}
      <div className="clip-strip">
        <div className="clip-strip-tabs" role="tablist" aria-label="Video source clips">
          {DEMO_CLIPS.map((demo) => {
            const active = mode === 'demo' && activeDemoId === demo.id;
            return (
              <button
                key={demo.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`clip-pill ${active ? 'is-active' : ''}`}
                onClick={() => onSelectDemo(demo.id)}
              >
                <Film size={14} />
                <span className="clip-pill-title">{demo.title}</span>
                <span className="clip-pill-tag">{demo.levelTag}</span>
              </button>
            );
          })}
          {mode === 'upload' && (
            <div className="clip-pill is-active is-uploaded">
              <Sparkles size={14} />
              <span className="clip-pill-title">{clipName}</span>
              <span className="clip-pill-tag">Uploaded Clip</span>
            </div>
          )}
        </div>

        <input
          ref={fileInputRef}
          id="video-upload-input"
          type="file"
          accept="video/mp4,video/quicktime,video/webm,video/*"
          className="sr-only"
          onChange={handleFileChange}
        />
        <button
          id="upload-clip-button"
          type="button"
          className="btn-upload"
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={15} />
          <span>Upload Video Clip</span>
        </button>
      </div>

      {/* Main Viewport: Video + Synchronized Motion Tracking Canvas */}
      <div
        className={`viewport-frame ${isDraggingFile ? 'is-drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={handleDrop}
      >
        {mode === 'upload' && uploadedUrl && (
          <video
            ref={videoRef}
            src={uploadedUrl}
            playsInline
            muted
            preload="auto"
            className="stage-video"
            onLoadedMetadata={onVideoLoadedMetadata}
          />
        )}

        <canvas
          ref={canvasRef}
          width={960}
          height={540}
          className={`stage-canvas tool-${activeTool}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />

        {/* Top-left subtle telemetry status badge */}
        <div className="viewport-hud-top">
          <div className="hud-status-chip">
            <span
              className={`status-led ${
                mode === 'demo' || trackerStatus === 'ready'
                  ? 'led-active'
                  : trackerStatus === 'loading'
                    ? 'led-busy'
                    : 'led-manual'
              }`}
            />
            <span>
              {mode === 'demo'
                ? '33-Point Skeleton Active'
                : trackerStatus === 'ready'
                  ? 'Auto Pose Tracking Active'
                  : trackerStatus === 'loading'
                    ? 'Initializing Pose Tracker…'
                    : 'Manual Dot & Line Tracking'}
            </span>
          </div>

          <div className="hud-right-chips">
            {isCouncilRunning ? (
              <div className="hud-council-chip">
                <RefreshCw size={12} className="spin" />
                <span>5-Coach Debate…</span>
              </div>
            ) : trackingRefinement ? (
              <div className="hud-council-chip" title={trackingRefinement.summary}>
                <Sparkles size={12} />
                <span>
                  {activeCoachFilter === 'consensus'
                    ? `Mouratoglou Refined (+${trackingRefinement.trackingConfidenceGain}%)`
                    : `${activeCoachFilter.charAt(0).toUpperCase() + activeCoachFilter.slice(1)} Lens`}
                </span>
              </div>
            ) : null}
            {mode === 'upload' && (
              <button
                type="button"
                className="hud-action-btn"
                onClick={onRescanVideo}
                disabled={isScanning}
              >
                <RefreshCw size={13} className={isScanning ? 'spin' : ''} />
                <span>{isScanning ? `Scanning ${scanProgress}%` : 'Re-Analyze Clip'}</span>
              </button>
            )}
            <div className="hud-timecode">{formatTime(currentTimeSec)}</div>
          </div>
        </div>

        {/* Interactive tool hint bar when placing manual markers */}
        {activeTool !== 'select' && (
          <div className="viewport-tool-hint">
            {activeTool === 'dot' && (
              <span>
                Click anywhere on the player or racket to drop a{' '}
                <strong style={{ color: activeDotGroup.color }}>{activeDotGroup.label}</strong> dot
                (linked across frames).
              </span>
            )}
            {activeTool === 'line' && (
              <span>Click and drag to draw a reference alignment line with tilt angle.</span>
            )}
            {activeTool === 'angle' && (
              <span>
                Click 3 points (Point A → Vertex → Point B) to measure a custom joint angle (
                {draftAnglePts.length}/3 placed).
              </span>
            )}
          </div>
        )}

        {/* Full-clip scan progress overlay */}
        {isScanning && (
          <div className="scan-overlay" role="status" aria-live="polite">
            <div className="scan-card">
              <Activity size={22} className="scan-icon" />
              <h3>Tracking Skeletal Kinematics</h3>
              <p>Extracting joint dots, swing velocity path, and contact leverage across frames…</p>
              <div className="scan-progress-track">
                <div className="scan-progress-fill" style={{ width: `${scanProgress}%` }} />
              </div>
              <span className="scan-pct">{scanProgress}%</span>
            </div>
          </div>
        )}

        {/* Drag-and-drop overlay */}
        {isDraggingFile && (
          <div className="drop-overlay">
            <Upload size={32} />
            <p>Drop tennis video clip (.mp4, .mov, .webm) to track motion</p>
          </div>
        )}
      </div>

      {/* Transport Controls & Phase Scrubber */}
      <div className="transport-bar">
        <div className="timeline-wrap">
          <div className="phase-markers-row">
            {phases.map((phase) => {
              const pct = durationSec > 0 ? Math.min(98, Math.max(2, (phase.timeSec / durationSec) * 100)) : 0;
              return (
                <button
                  key={phase.id}
                  type="button"
                  className="phase-jump-chip"
                  style={{ left: `${pct}%`, borderColor: phase.color }}
                  onClick={() => onTimeChange(phase.timeSec)}
                  title={`Jump to ${phase.label} (${formatTime(phase.timeSec)})`}
                >
                  <span className="phase-dot" style={{ backgroundColor: phase.color }} />
                  <span>{phase.label}</span>
                </button>
              );
            })}
          </div>
          <input
            id="video-scrubber"
            type="range"
            min={0}
            max={Math.max(0.1, durationSec)}
            step={0.01}
            value={Math.min(durationSec, currentTimeSec)}
            onChange={(e) => onTimeChange(Number(e.target.value))}
            className="scrubber-input"
            aria-label="Video frame timeline scrubber"
          />
        </div>

        <div className="transport-controls">
          <div className="transport-left">
            <button
              id="btn-step-back"
              type="button"
              className="icon-btn"
              onClick={() => onStepFrame(-1)}
              title="Step back 1 frame"
              aria-label="Step back one frame"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              id="btn-play-pause"
              type="button"
              className="play-btn"
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause video' : 'Play video'}
            >
              {isPlaying ? <Pause size={17} /> : <Play size={17} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              id="btn-step-forward"
              type="button"
              className="icon-btn"
              onClick={() => onStepFrame(1)}
              title="Step forward 1 frame"
              aria-label="Step forward one frame"
            >
              <ChevronRight size={18} />
            </button>
            <button
              type="button"
              className={`icon-btn ${loop ? 'is-toggled' : ''}`}
              onClick={onToggleLoop}
              title="Loop clip"
              aria-label="Toggle loop"
            >
              <Repeat size={15} />
            </button>
            <span className="transport-time">
              {formatTime(currentTimeSec)} / {formatTime(durationSec)}
            </span>
          </div>

          <div className="speed-group" role="group" aria-label="Playback speed">
            {SPEEDS.map((spd) => (
              <button
                key={spd}
                type="button"
                className={`speed-btn ${playbackRate === spd ? 'is-active' : ''}`}
                onClick={() => onPlaybackRateChange(spd)}
              >
                {spd}x
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Pro Ghost Animation & 4-Agent Swing Path Studio Bar */}
      <div className="ghost-studio-bar" aria-label="Pro Ghost animation and 4-agent swing path overlay">
        <div className="ghost-row">
          <div className="ghost-controls-left">
            <span className="tools-label">
              <UserCheck size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Pro Ghost Body
            </span>
            <div className="toggle-chips">
              <button
                type="button"
                className={`ghost-coach-pill ${ghostCoach === null ? 'is-active' : ''}`}
                onClick={() => setGhostCoach(null)}
              >
                Off
              </button>
              {PRO_COACH_ORDER.map((cid) => {
                const meta = PRO_COACH_META[cid];
                const isActive = ghostCoach === cid;
                return (
                  <button
                    key={cid}
                    id={`btn-ghost-${cid}`}
                    type="button"
                    className={`ghost-coach-pill ${isActive ? 'is-active' : ''}`}
                    style={{ borderColor: isActive ? meta.color : undefined }}
                    onClick={() => setGhostCoach(isActive ? null : cid)}
                  >
                    <span className="coach-dot-pip" style={{ backgroundColor: meta.color }} />
                    <span>{meta.shortName}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {proGhostFrame && (
            <span className="ghost-sig-tag" style={{ color: proGhostFrame.color }}>
              {proGhostFrame.signatureLabel}
            </span>
          )}
        </div>

        <div className="ghost-row">
          <div className="ghost-controls-left">
            <span className="tools-label">4-Agent Swing Paths</span>
            <div className="toggle-chips">
              <button
                id="btn-paths-all"
                type="button"
                className={`chip-toggle ${swingPathMode === 'all' ? 'is-on' : ''}`}
                onClick={() => setSwingPathMode('all')}
              >
                All 4 Coaches
              </button>
              <button
                id="btn-paths-active"
                type="button"
                className={`chip-toggle ${swingPathMode === 'active' ? 'is-on' : ''}`}
                onClick={() => setSwingPathMode('active')}
              >
                Active Ghost Only
              </button>
              <button
                id="btn-paths-off"
                type="button"
                className={`chip-toggle ${swingPathMode === 'off' ? 'is-on' : ''}`}
                onClick={() => setSwingPathMode('off')}
              >
                Off
              </button>
            </div>
          </div>

          {proGhostFrame && currentFrame && (
            <div className="ghost-delta-strip" title="Live player joint angle minus Pro Ghost angle">
              <span>
                vs {PRO_COACH_META[proGhostFrame.coachId].shortName}:
              </span>
              <span>
                Elbow{' '}
                <strong>
                  {Math.round(currentFrame.angles.domElbow - proGhostFrame.angles.domElbow) >= 0
                    ? '+'
                    : ''}
                  {Math.round(currentFrame.angles.domElbow - proGhostFrame.angles.domElbow)}°
                </strong>
              </span>
              <span>
                Knee{' '}
                <strong>
                  {Math.round(minKneeNow - proGhostFrame.angles.minKnee) >= 0 ? '+' : ''}
                  {Math.round(minKneeNow - proGhostFrame.angles.minKnee)}°
                </strong>
              </span>
            </div>
          )}
        </div>

        {(ghostCoach !== null || swingPathMode !== 'off') && (
          <div className="ghost-sliders-row">
            <div className="ghost-sliders-group">
              <label className="ghost-slider-field">
                <span>Camera Angle</span>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={1}
                  value={azimuthOffsetDeg}
                  onChange={(e) => setAzimuthOffsetDeg(Number(e.target.value))}
                  aria-label="Fine-tune ghost camera viewing angle"
                />
                <span className="ghost-slider-val">
                  {Math.round(cameraReg.autoAzimuthDeg + azimuthOffsetDeg)}°
                </span>
              </label>

              {azimuthOffsetDeg !== 0 && (
                <button
                  type="button"
                  className="ghost-reset-btn"
                  onClick={() => setAzimuthOffsetDeg(0)}
                >
                  Auto ({Math.round(cameraReg.autoAzimuthDeg)}°)
                </button>
              )}

              {ghostCoach !== null && (
                <label className="ghost-slider-field">
                  <span>Ghost Opacity</span>
                  <input
                    type="range"
                    min={25}
                    max={90}
                    step={1}
                    value={Math.round(ghostOpacity * 100)}
                    onChange={(e) => setGhostOpacity(Number(e.target.value) / 100)}
                    aria-label="Adjust Pro Ghost overlay opacity"
                  />
                  <span className="ghost-slider-val">{Math.round(ghostOpacity * 100)}%</span>
                </label>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Motion Overlay & Manual Coaching Drawing Tools */}
      <div className="tools-deck">
        <div className="tools-group">
          <span className="tools-label">Tracking Overlay</span>
          <div className="toggle-chips">
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showSkeleton ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showSkeleton')}
            >
              <Minus size={13} />
              <span>Lines</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showDots ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showDots')}
            >
              <CircleDot size={13} />
              <span>Dots</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showTrail ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showTrail')}
            >
              <Activity size={13} />
              <span>Swing Trail</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showAngles ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showAngles')}
            >
              <Compass size={13} />
              <span>Live Angles</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showRacketVector ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showRacketVector')}
            >
              <Crosshair size={13} />
              <span>Racket Line</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showPhaseGuides ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showPhaseGuides')}
            >
              <Eye size={13} />
              <span>Axis Guides</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${overlayOptions.showCoachVectors ? 'is-on' : ''}`}
              onClick={() => onToggleOverlay('showCoachVectors')}
            >
              <Sparkles size={13} />
              <span>Coach Vectors</span>
            </button>
          </div>
        </div>

        <div className="tools-group">
          <span className="tools-label">Manual Coach Markers</span>
          <div className="toggle-chips">
            <button
              type="button"
              className={`chip-toggle ${activeTool === 'select' ? 'is-tool-active' : ''}`}
              onClick={() => onSelectTool('select')}
            >
              <MousePointer2 size={13} />
              <span>Inspect</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${activeTool === 'dot' ? 'is-tool-active' : ''}`}
              onClick={() => onSelectTool('dot')}
            >
              <CircleDot size={13} />
              <span>Track Dot</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${activeTool === 'line' ? 'is-tool-active' : ''}`}
              onClick={() => onSelectTool('line')}
            >
              <Minus size={13} />
              <span>Ref Line</span>
            </button>
            <button
              type="button"
              className={`chip-toggle ${activeTool === 'angle' ? 'is-tool-active' : ''}`}
              onClick={() => onSelectTool('angle')}
            >
              <Compass size={13} />
              <span>3-Pt Angle</span>
            </button>

            {activeTool === 'dot' && (
              <select
                aria-label="Dot marker track category"
                className="dot-group-select"
                value={dotTrackGroup}
                onChange={(e) => onDotTrackGroupChange(e.target.value)}
              >
                {DOT_GROUPS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            )}

            {totalAnnotations > 0 && (
              <>
                <button
                  type="button"
                  className="chip-toggle chip-subtle"
                  onClick={onUndoAnnotation}
                  title="Undo last marker"
                >
                  <RotateCcw size={13} />
                  <span>Undo</span>
                </button>
                <button
                  type="button"
                  className="chip-toggle chip-danger"
                  onClick={onClearAnnotations}
                  title="Clear all manual markers"
                >
                  <Eraser size={13} />
                  <span>Clear ({totalAnnotations})</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Live Frame Kinematic Telemetry Strip */}
      <div className="telemetry-strip" aria-label="Live joint telemetry">
        <div className="telemetry-cell">
          <span className="telemetry-k">Active Knee Flex</span>
          <strong className="telemetry-v">
            {currentFrame ? `${Math.round(minKneeNow)}°` : '—'}
          </strong>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-k">Hitting Elbow</span>
          <strong className="telemetry-v">
            {currentFrame ? `${Math.round(currentFrame.angles.domElbow)}°` : '—'}
          </strong>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-k">Hip–Shoulder Coil</span>
          <strong className="telemetry-v">
            {currentFrame ? `${Math.round(currentFrame.angles.hipShoulderSep)}°` : '—'}
          </strong>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-k">Shoulder Tilt</span>
          <strong className="telemetry-v">
            {currentFrame ? `${Math.round(currentFrame.angles.shoulderTilt)}°` : '—'}
          </strong>
        </div>
        <div className="telemetry-cell">
          <span className="telemetry-k">Wrist Speed</span>
          <strong className="telemetry-v accent-lime">
            {currentFrame ? `${currentFrame.wristSpeed.toFixed(1)} u/s` : '—'}
          </strong>
        </div>
      </div>
    </section>
  );
};
