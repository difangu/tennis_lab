import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  CircleDot,
  Compass,
  Crosshair,
  Eraser,
  Minus,
  MousePointer2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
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
  FrameFormRating,
  FrameKinematics,
  Handedness,
  OverlayOptions,
  StrokePhaseMarker,
  StrokeType,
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
  type ProGhostSample,
} from '../engine/proGhostModels';
import { ProGhost3DEngine } from '../engine/proGhost3D';

interface VideoStageProps {
  mode: 'idle' | 'demo' | 'upload';
  activeDemoId: DemoClipMeta['id'];
  onSelectDemo: (id: DemoClipMeta['id']) => void;
  uploadedUrl: string | null;
  clipName: string;
  onUploadFile: (file: File) => void;
  strokeType: StrokeType;
  handedness: Handedness;
  onHandednessChange: (h: Handedness) => void;
  frames: FrameKinematics[];
  frameRatings: FrameFormRating[];
  currentFrameRating: FrameFormRating | null;
  currentTimeSec: number;
  durationSec: number;
  isPlaying: boolean;
  playbackRate: number;
  onTimeChange: (t: number) => void;
  onSelectPhase: (phaseId: 'load' | 'impact' | 'finish', timeSec: number) => void;
  onTogglePlay: () => void;
  onStepFrame: (delta: number) => void;
  onCyclePlaybackRate: () => void;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onVideoLoadedMetadata: () => void;
  onRescanVideo: () => void;
  isScanning: boolean;
  scanProgress: number;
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
  ghostCoach: ProCoachId | null;
  onSelectGhostCoach: (coach: ProCoachId | null) => void;
  onGhostFrameUpdate?: (ghost: ProGhostSample | null) => void;
}

const PRO_COACH_ORDER: ProCoachId[] = ['federer', 'alcaraz', 'nadal', 'ferrero'];

const DOT_GROUPS = [
  { id: 'racket-tip', label: 'Racket Tip', color: '#EA6A3D' },
  { id: 'ball-contact', label: 'Ball Path', color: '#D4F032' },
  { id: 'foot-pivot', label: 'Foot Pivot', color: '#38BDF8' },
];

function formatTime(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const hundredths = Math.floor((safe % 1) * 100);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(hundredths).padStart(2, '0')}`;
}

function shortPhaseLabel(id: string): string {
  if (id === 'load') return 'Load';
  if (id === 'impact') return 'Impact';
  return 'Finish';
}

function frameScoreColor(score: number): string {
  if (score >= 7.8) return '#D4F032';
  if (score >= 6.0) return '#38BDF8';
  return '#EA6A3D';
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
  onHandednessChange,
  frames,
  frameRatings,
  currentFrameRating,
  currentTimeSec,
  durationSec,
  isPlaying,
  playbackRate,
  onTimeChange,
  onSelectPhase,
  onTogglePlay,
  onStepFrame,
  onCyclePlaybackRate,
  videoRef,
  onVideoLoadedMetadata,
  onRescanVideo,
  isScanning,
  scanProgress,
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
  ghostCoach,
  onSelectGhostCoach,
  onGhostFrameUpdate,
}) => {
  const demoBgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const glEngineRef = useRef<ProGhost3DEngine | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [webglActive, setWebglActive] = useState(false);
  const [glModelTick, setGlModelTick] = useState(0);

  const [swingPathMode, setSwingPathMode] = useState<'all' | 'active' | 'off'>('active');
  const [azimuthOffsetDeg, setAzimuthOffsetDeg] = useState<number>(0);
  const [ghostOpacity, setGhostOpacity] = useState<number>(0.72);

  const [draftLine, setDraftLine] = useState<{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  } | null>(null);
  const [draftAnglePts, setDraftAnglePts] = useState<{ x: number; y: number }[]>([]);

  useEffect(() => {
    setAzimuthOffsetDeg(0);
  }, [mode, activeDemoId, clipName]);

  useEffect(() => {
    setDraftLine(null);
    setDraftAnglePts([]);
  }, [activeTool]);

  // Mount hardware-accelerated Three.js WebGL 3D Ghost engine
  useEffect(() => {
    const glCanvas = glCanvasRef.current;
    if (!glCanvas) return;
    let engine: ProGhost3DEngine | null = null;
    try {
      engine = new ProGhost3DEngine(glCanvas, () => {
        setGlModelTick((n) => n + 1);
      });
      glEngineRef.current = engine;
      setWebglActive(true);
    } catch (err) {
      console.warn('WebGL 3D Ghost unavailable, falling back to 2D canvas:', err);
      setWebglActive(false);
    }
    return () => {
      glEngineRef.current = null;
      engine?.dispose();
    };
  }, []);

  const cameraReg = useMemo(
    () => estimateCameraRegistration(frames, phases, durationSec, handedness),
    [frames, phases, durationSec, handedness]
  );

  const proSwingPaths = useMemo(() => {
    if (mode === 'idle' || swingPathMode === 'off') return [];
    const list: ProCoachId[] =
      swingPathMode === 'all' ? PRO_COACH_ORDER : ghostCoach ? [ghostCoach] : [];
    return list.map((cid) =>
      sampleProSwingPath(cid, strokeType, handedness, cameraReg, azimuthOffsetDeg)
    );
  }, [mode, swingPathMode, ghostCoach, strokeType, handedness, cameraReg, azimuthOffsetDeg]);

  const activeStrokeProgress = useMemo(
    () => warpVideoTimeToStrokeProgress(currentTimeSec, cameraReg),
    [currentTimeSec, cameraReg]
  );

  const proGhostFrame = useMemo(() => {
    if (mode === 'idle' || !ghostCoach) return null;
    return sampleProGhostFrame(
      ghostCoach,
      strokeType,
      handedness,
      currentTimeSec,
      cameraReg,
      azimuthOffsetDeg
    );
  }, [mode, ghostCoach, strokeType, handedness, currentTimeSec, cameraReg, azimuthOffsetDeg]);

  useEffect(() => {
    onGhostFrameUpdate?.(proGhostFrame);
  }, [proGhostFrame, onGhostFrameUpdate]);

  // Render Real 3D Rigged Athlete Model & 3D Volumetric Swing Path Ribbons
  useEffect(() => {
    const engine = glEngineRef.current;
    if (!engine || !webglActive) return;
    engine.render({
      width: 960,
      height: 540,
      cameraReg,
      azimuthOffsetDeg,
      ghostFrame: mode === 'idle' ? null : proGhostFrame,
      ghostOpacity,
      swingPaths: mode === 'idle' ? [] : proSwingPaths,
      activeStrokeProgress,
      emphasizedCoach: ghostCoach,
    });
  }, [
    mode,
    webglActive,
    glModelTick,
    cameraReg,
    azimuthOffsetDeg,
    proGhostFrame,
    ghostOpacity,
    proSwingPaths,
    activeStrokeProgress,
    ghostCoach,
  ]);

  // Render Layer 1 (Demo Court background) + Layer 3 (2D Tracking Dots/Lines & Annotations)
  useEffect(() => {
    const bgCanvas = demoBgCanvasRef.current;
    if (bgCanvas) {
      const bgCtx = bgCanvas.getContext('2d');
      if (bgCtx) {
        bgCtx.clearRect(0, 0, bgCanvas.width, bgCanvas.height);
        if (mode === 'demo' && currentFrame) {
          drawDemoScene(bgCtx, bgCanvas.width, bgCanvas.height, currentFrame, handedness);
        }
      }
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);

    if (mode === 'idle') return;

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
      useWebGLGhost3D: webglActive,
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
    webglActive,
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
          label: 'Line',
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
    if (file) onUploadFile(file);
    e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('video/')) onUploadFile(file);
  };

  const totalAnnotations = customDots.length + customLines.length + customAngles.length;

  return (
    <section className="stage-column" aria-label="Video Stage">
      {/* Single Clean Control Row Above Video: Clip Picker + Upload + Ghost Coach */}
      <div className="stage-top-bar">
        <div className="stage-clip-controls">
          <select
            id="clip-source-select"
            aria-label="Select video clip"
            className="clip-select"
            value={mode === 'demo' ? activeDemoId : mode === 'upload' ? '__uploaded__' : '__idle__'}
            onChange={(e) => {
              const val = e.target.value;
              if (val !== '__uploaded__' && val !== '__idle__') {
                onSelectDemo(val as DemoClipMeta['id']);
              }
            }}
          >
            {mode === 'idle' && (
              <option value="__idle__" disabled>
                Select sample clip…
              </option>
            )}
            {DEMO_CLIPS.map((demo) => (
              <option key={demo.id} value={demo.id}>
                {demo.title}
              </option>
            ))}
            {mode === 'upload' && <option value="__uploaded__">{clipName}</option>}
          </select>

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
            <Upload size={14} />
            <span>Upload</span>
          </button>
        </div>

        <div className="ghost-inline-group" role="group" aria-label="Pro Ghost Overlay">
          <span className="ghost-inline-label">3D Ghost</span>
          <button
            type="button"
            className={`ghost-pill-sm ${ghostCoach === null ? 'is-active' : ''}`}
            onClick={() => onSelectGhostCoach(null)}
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
                className={`ghost-pill-sm ${isActive ? 'is-active' : ''}`}
                style={{ borderColor: isActive ? meta.color : undefined }}
                onClick={() => onSelectGhostCoach(isActive ? null : cid)}
              >
                <span className="coach-dot-pip" style={{ backgroundColor: meta.color }} />
                <span>{meta.shortName}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Hero Video + Real WebGL 3D Ghost + 2D Biomechanics Viewport */}
      <div
        className={`viewport-frame ${isDraggingFile ? 'is-drag-over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={handleDrop}
      >
        {mode === 'upload' && uploadedUrl ? (
          <video
            ref={videoRef}
            src={uploadedUrl}
            playsInline
            muted
            preload="auto"
            className="stage-video"
            onLoadedMetadata={onVideoLoadedMetadata}
          />
        ) : (
          <canvas
            ref={demoBgCanvasRef}
            width={960}
            height={540}
            className="stage-demo-bg-canvas"
            aria-hidden="true"
          />
        )}

        <canvas
          ref={glCanvasRef}
          id="pro-ghost-3d-canvas"
          width={960}
          height={540}
          className="stage-canvas-3d"
          aria-hidden="true"
        />

        <canvas
          ref={canvasRef}
          width={960}
          height={540}
          className={`stage-canvas tool-${activeTool}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
        />

        {/* General Static StrokeLab Logo when app opens before a clip is loaded */}
        {mode === 'idle' && (
          <div id="stage-static-logo" className="stage-idle-logo" aria-label="StrokeLab">
            <svg
              viewBox="0 0 120 120"
              className="stage-idle-emblem"
              role="img"
              aria-label="StrokeLab Tennis Emblem"
            >
              <defs>
                <linearGradient id="idleCourtRing" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.85" />
                  <stop offset="100%" stopColor="#D4F032" stopOpacity="0.9" />
                </linearGradient>
                <radialGradient id="idleCourtGlow" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#162A42" stopOpacity="0.95" />
                  <stop offset="100%" stopColor="#0B121C" stopOpacity="0.95" />
                </radialGradient>
              </defs>
              {/* Outer court ring */}
              <circle cx="60" cy="60" r="54" fill="url(#idleCourtGlow)" stroke="url(#idleCourtRing)" strokeWidth="2.5" />
              {/* Subtle court baseline & net geometry */}
              <line x1="20" y1="60" x2="100" y2="60" stroke="#38BDF8" strokeOpacity="0.28" strokeWidth="1.4" strokeDasharray="3 3" />
              <rect x="26" y="34" width="68" height="52" rx="4" fill="none" stroke="#38BDF8" strokeOpacity="0.22" strokeWidth="1.2" />
              {/* Clean static motion arc */}
              <path
                d="M 27 81 Q 56 34 91 40"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeOpacity="0.78"
              />
              {/* Static tennis ball emblem */}
              <circle cx="60" cy="60" r="19" fill="#D4F032" stroke="#0B1017" strokeWidth="2.2" />
              <path
                d="M 46 47 C 54 54, 54 66, 46 73"
                fill="none"
                stroke="#0B1017"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <path
                d="M 74 47 C 66 54, 66 66, 74 73"
                fill="none"
                stroke="#0B1017"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
            </svg>
            <div className="stage-idle-wordmark">StrokeLab</div>
            <p className="stage-idle-sub">Drop video or click Upload</p>
          </div>
        )}

        {/* Live Per-Frame Dynamic Form Rating HUD (Top-Left) */}
        {mode !== 'idle' && currentFrameRating && (
          <div
            id="live-frame-rating-hud"
            className="frame-rating-hud"
            style={{ borderColor: `${frameScoreColor(currentFrameRating.score)}66` }}
            aria-label={`Live frame form rating ${currentFrameRating.score.toFixed(1)} out of 10`}
          >
            <div className="frame-rating-ring">
              <strong
                className="frame-rating-val"
                style={{ color: frameScoreColor(currentFrameRating.score) }}
              >
                {currentFrameRating.score.toFixed(1)}
              </strong>
              <span className="frame-rating-denom">/10</span>
            </div>
            <div className="frame-rating-meta">
              <span className="frame-rating-phase">{currentFrameRating.phase}</span>
              <span className="frame-rating-cue">{currentFrameRating.cue}</span>
            </div>
          </div>
        )}

        {/* Minimal Floating Timecode (and Re-Scan only for uploaded clips) */}
        {mode !== 'idle' && (
          <div className="viewport-hud-minimal">
            {mode === 'upload' && (
              <button
                type="button"
                className="hud-action-btn"
                onClick={onRescanVideo}
                disabled={isScanning}
              >
                <RefreshCw size={12} className={isScanning ? 'spin' : ''} />
                <span>{isScanning ? `${scanProgress}%` : 'Re-Scan'}</span>
              </button>
            )}
            <div className="hud-timecode">{formatTime(currentTimeSec)}</div>
          </div>
        )}

        {activeTool !== 'select' && (
          <div className="viewport-tool-hint">
            {activeTool === 'dot' && 'Click frame to place tracking dot'}
            {activeTool === 'line' && 'Drag to draw reference line'}
            {activeTool === 'angle' && `Click 3 points (${draftAnglePts.length}/3)`}
          </div>
        )}

        {isScanning && (
          <div className="scan-overlay" role="status" aria-live="polite">
            <div className="scan-card">
              <Activity size={20} className="scan-icon" />
              <h3>Tracking Motion</h3>
              <div className="scan-progress-track">
                <div className="scan-progress-fill" style={{ width: `${scanProgress}%` }} />
              </div>
              <span className="scan-pct">{scanProgress}%</span>
            </div>
          </div>
        )}

        {isDraggingFile && (
          <div className="drop-overlay">
            <Upload size={28} />
            <p>Drop video clip</p>
          </div>
        )}
      </div>

      {/* Compact Single-Row Transport + Form Rating Curve + Phase Markers */}
      <div className="transport-bar compact-transport">
        <div className="timeline-wrap">
          <div className="phase-markers-row">
            {phases.map((phase) => {
              const pct =
                durationSec > 0
                  ? Math.min(96, Math.max(4, (phase.timeSec / durationSec) * 100))
                  : 0;
              return (
                <button
                  key={phase.id}
                  type="button"
                  className="phase-jump-chip"
                  style={{ left: `${pct}%`, borderColor: phase.color }}
                  onClick={() =>
                    onSelectPhase(phase.id as 'load' | 'impact' | 'finish', phase.timeSec)
                  }
                >
                  <span className="phase-dot" style={{ backgroundColor: phase.color }} />
                  <span>{shortPhaseLabel(phase.id)}</span>
                </button>
              );
            })}
          </div>

          {/* Interactive Per-Frame Form Rating Sparkline Curve */}
          {frameRatings.length > 1 && durationSec > 0 && (
            <div
              className="form-sparkline-wrap"
              title="Click anywhere on the form curve to jump to that frame"
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
                onTimeChange(ratio * durationSec);
              }}
            >
              {(() => {
                const pts = frameRatings.map((fr) => {
                  const x = Math.max(0, Math.min(1000, (fr.timeSec / durationSec) * 1000));
                  const y = 30 - ((Math.max(1, Math.min(10, fr.score)) - 1) / 9) * 24;
                  return { x, y, score: fr.score };
                });
                const lineD = pts
                  .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
                  .join(' ');
                const areaD = `${lineD} L${pts[pts.length - 1].x.toFixed(1)},34 L${pts[0].x.toFixed(1)},34 Z`;
                const playX = Math.max(0, Math.min(1000, (currentTimeSec / durationSec) * 1000));
                const playScore = currentFrameRating?.score ?? 7.0;
                const playY = 30 - ((Math.max(1, Math.min(10, playScore)) - 1) / 9) * 24;
                const activeCol = frameScoreColor(playScore);

                return (
                  <svg
                    viewBox="0 0 1000 34"
                    preserveAspectRatio="none"
                    className="form-sparkline-svg"
                    aria-label="Frame-by-frame form rating curve"
                  >
                    <defs>
                      <linearGradient id="formCurveGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D4F032" />
                        <stop offset="48%" stopColor="#38BDF8" />
                        <stop offset="100%" stopColor="#EA6A3D" />
                      </linearGradient>
                      <linearGradient id="formAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#D4F032" stopOpacity="0.22" />
                        <stop offset="60%" stopColor="#38BDF8" stopOpacity="0.1" />
                        <stop offset="100%" stopColor="#EA6A3D" stopOpacity="0.03" />
                      </linearGradient>
                    </defs>
                    <path d={areaD} fill="url(#formAreaGrad)" />
                    <path
                      d={lineD}
                      fill="none"
                      stroke="url(#formCurveGrad)"
                      strokeWidth="2.4"
                      vectorEffect="non-scaling-stroke"
                    />
                    <line
                      x1={playX}
                      y1="0"
                      x2={playX}
                      y2="34"
                      stroke={activeCol}
                      strokeWidth="1.5"
                      strokeOpacity="0.65"
                      vectorEffect="non-scaling-stroke"
                    />
                    <circle cx={playX} cy={playY} r="3.5" fill={activeCol} stroke="#0B1017" strokeWidth="1.2" />
                  </svg>
                );
              })()}
              <span className="sparkline-score-tag">Form 0–10</span>
            </div>
          )}

          <input
            id="video-scrubber"
            type="range"
            min={0}
            max={Math.max(0.1, durationSec)}
            step={0.01}
            value={Math.min(durationSec, currentTimeSec)}
            disabled={mode === 'idle'}
            onChange={(e) => onTimeChange(Number(e.target.value))}
            className="scrubber-input"
            aria-label="Timeline"
          />
        </div>

        <div className="transport-controls">
          <div className="transport-left">
            <button
              id="btn-step-back"
              type="button"
              className="icon-btn"
              disabled={mode === 'idle'}
              onClick={() => onStepFrame(-1)}
              aria-label="Previous frame"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              id="btn-play-pause"
              type="button"
              className="play-btn"
              disabled={mode === 'idle'}
              onClick={onTogglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              <span>{isPlaying ? 'Pause' : 'Play'}</span>
            </button>
            <button
              id="btn-step-forward"
              type="button"
              className="icon-btn"
              disabled={mode === 'idle'}
              onClick={() => onStepFrame(1)}
              aria-label="Next frame"
            >
              <ChevronRight size={16} />
            </button>
            <span className="transport-time">
              {formatTime(currentTimeSec)} / {formatTime(durationSec)}
            </span>
          </div>

          <div className="transport-right">
            <button
              type="button"
              className="speed-cycle-btn"
              onClick={onCyclePlaybackRate}
              title="Cycle playback speed"
            >
              {playbackRate}x
            </button>
            <button
              id="btn-toggle-tools"
              type="button"
              className={`tools-toggle-btn ${toolsOpen ? 'is-open' : ''}`}
              onClick={() => setToolsOpen((o) => !o)}
              aria-expanded={toolsOpen}
            >
              <SlidersHorizontal size={14} />
              <span>Tools</span>
            </button>
          </div>
        </div>
      </div>

      {/* Collapsible Secondary Settings & Draw Tools (Hidden by Default!) */}
      {toolsOpen && (
        <div className="tools-drawer" aria-label="Overlay and drawing settings">
          <div className="tools-row">
            <span className="tools-k">Swing Paths</span>
            <div className="toggle-chips">
              <button
                id="btn-paths-all"
                type="button"
                className={`chip-toggle ${swingPathMode === 'all' ? 'is-on' : ''}`}
                onClick={() => setSwingPathMode('all')}
              >
                All 4
              </button>
              <button
                id="btn-paths-active"
                type="button"
                className={`chip-toggle ${swingPathMode === 'active' ? 'is-on' : ''}`}
                onClick={() => setSwingPathMode('active')}
              >
                Ghost Only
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

            <span className="tools-k" style={{ minWidth: 'auto', marginLeft: 8 }}>
              Hand
            </span>
            <div className="toggle-chips" style={{ flex: 'none' }}>
              <button
                type="button"
                className={`chip-toggle ${handedness === 'right' ? 'is-on' : ''}`}
                onClick={() => onHandednessChange('right')}
              >
                RH
              </button>
              <button
                type="button"
                className={`chip-toggle ${handedness === 'left' ? 'is-on' : ''}`}
                onClick={() => onHandednessChange('left')}
              >
                LH
              </button>
            </div>
          </div>

          <div className="tools-row">
            <span className="tools-k">Ghost Fit</span>
            <div className="ghost-sliders-group">
              <label className="ghost-slider-field">
                <span>Angle</span>
                <input
                  type="range"
                  min={-90}
                  max={90}
                  step={1}
                  value={azimuthOffsetDeg}
                  onChange={(e) => setAzimuthOffsetDeg(Number(e.target.value))}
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
                  Auto
                </button>
              )}
              <label className="ghost-slider-field">
                <span>Opacity</span>
                <input
                  type="range"
                  min={25}
                  max={90}
                  step={1}
                  value={Math.round(ghostOpacity * 100)}
                  onChange={(e) => setGhostOpacity(Number(e.target.value) / 100)}
                />
                <span className="ghost-slider-val">{Math.round(ghostOpacity * 100)}%</span>
              </label>
            </div>
          </div>

          <div className="tools-row">
            <span className="tools-k">Layers</span>
            <div className="toggle-chips">
              <button
                type="button"
                className={`chip-toggle ${overlayOptions.showSkeleton ? 'is-on' : ''}`}
                onClick={() => onToggleOverlay('showSkeleton')}
              >
                Lines
              </button>
              <button
                type="button"
                className={`chip-toggle ${overlayOptions.showDots ? 'is-on' : ''}`}
                onClick={() => onToggleOverlay('showDots')}
              >
                Dots
              </button>
              <button
                type="button"
                className={`chip-toggle ${overlayOptions.showTrail ? 'is-on' : ''}`}
                onClick={() => onToggleOverlay('showTrail')}
              >
                Trail
              </button>
              <button
                type="button"
                className={`chip-toggle ${overlayOptions.showAngles ? 'is-on' : ''}`}
                onClick={() => onToggleOverlay('showAngles')}
              >
                Angles
              </button>
              <button
                type="button"
                className={`chip-toggle ${overlayOptions.showCoachVectors ? 'is-on' : ''}`}
                onClick={() => onToggleOverlay('showCoachVectors')}
              >
                <Sparkles size={12} />
                <span>Vectors</span>
              </button>
            </div>
          </div>

          <div className="tools-row">
            <span className="tools-k">Draw</span>
            <div className="toggle-chips">
              <button
                type="button"
                className={`chip-toggle ${activeTool === 'select' ? 'is-tool-active' : ''}`}
                onClick={() => onSelectTool('select')}
              >
                <MousePointer2 size={12} />
                <span>Off</span>
              </button>
              <button
                type="button"
                className={`chip-toggle ${activeTool === 'dot' ? 'is-tool-active' : ''}`}
                onClick={() => onSelectTool('dot')}
              >
                <CircleDot size={12} />
                <span>Dot</span>
              </button>
              <button
                type="button"
                className={`chip-toggle ${activeTool === 'line' ? 'is-tool-active' : ''}`}
                onClick={() => onSelectTool('line')}
              >
                <Minus size={12} />
                <span>Line</span>
              </button>
              <button
                type="button"
                className={`chip-toggle ${activeTool === 'angle' ? 'is-tool-active' : ''}`}
                onClick={() => onSelectTool('angle')}
              >
                <Compass size={12} />
                <span>Angle</span>
              </button>
              {activeTool === 'dot' && (
                <select
                  aria-label="Dot type"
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
                  <button type="button" className="chip-toggle" onClick={onUndoAnnotation}>
                    <RotateCcw size={12} />
                  </button>
                  <button
                    type="button"
                    className="chip-toggle chip-danger"
                    onClick={onClearAnnotations}
                  >
                    <Eraser size={12} />
                    <span>{totalAnnotations}</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
