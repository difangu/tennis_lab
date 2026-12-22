export type StrokeType = 'forehand' | 'backhand' | 'serve' | 'volley';
export type Handedness = 'right' | 'left';
export type AnnotationTool = 'select' | 'dot' | 'line' | 'angle';

export interface LandmarkPoint {
  x: number;
  y: number;
  z: number;
  visibility?: number;
}

export interface JointAngles {
  leftKnee: number;
  rightKnee: number;
  domElbow: number;
  nonDomElbow: number;
  domShoulder: number;
  shoulderTilt: number;
  hipTilt: number;
  hipShoulderSep: number;
  trunkLean: number;
  stanceRatio: number;
}

export interface FrameKinematics {
  timeSec: number;
  landmarks: LandmarkPoint[];
  angles: JointAngles;
  wristSpeed: number;
  wristVerticalVel: number;
  domWrist: { x: number; y: number };
  hipCenter: { x: number; y: number };
  headPos: { x: number; y: number };
  racketTip?: { x: number; y: number };
  ballPos?: { x: number; y: number; visible: boolean };
}

export interface PillarScore {
  key: string;
  label: string;
  score: number;
  measured: string;
  benchmark: string;
  status: 'optimal' | 'developing' | 'needs_work';
  detail: string;
}

export interface StrokePhaseMarker {
  id: string;
  label: string;
  timeSec: number;
  color: string;
}

export interface KeyMetricsSummary {
  minKneeAngle: number;
  contactElbowAngle: number;
  maxShoulderTilt: number;
  hipShoulderSep: number;
  peakWristSpeed: number;
  headStability: number;
  stanceRatio: number;
  framesAnalyzed: number;
}

export interface BiomechanicsEvaluation {
  overallRating: number;
  ratingTier: string;
  summary: string;
  pillarScores: PillarScore[];
  keyMetrics: KeyMetricsSummary;
  strengths: string[];
  corrections: string[];
  drills: string[];
  phases: StrokePhaseMarker[];
  confidence: number;
}

export interface CustomDot {
  id: string;
  timeSec: number;
  x: number;
  y: number;
  label: string;
  color: string;
  trackGroup: string;
}

export interface CustomLine {
  id: string;
  timeSec: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  label: string;
  color: string;
}

export interface CustomAngle {
  id: string;
  timeSec: number;
  a: { x: number; y: number };
  b: { x: number; y: number };
  c: { x: number; y: number };
  degrees: number;
  color: string;
}

export interface OverlayOptions {
  showSkeleton: boolean;
  showDots: boolean;
  showTrail: boolean;
  showAngles: boolean;
  showRacketVector: boolean;
  showPhaseGuides: boolean;
}

export interface CoachingReportPayload {
  ownerId: string;
  playerName: string;
  clipName: string;
  strokeType: StrokeType;
  handedness: Handedness;
  overallRating: number;
  ratingTier: string;
  pillarScores: PillarScore[];
  keyMetrics: KeyMetricsSummary;
  strengths: string[];
  corrections: string[];
  drills: string[];
  coachNotes: string;
  customAnnotationsCount: number;
  durationSec: number;
}

export interface CoachingReportRecord extends CoachingReportPayload {
  id: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface DemoClipMeta {
  id: 'pro-forehand' | 'amateur-forehand' | 'pro-serve';
  title: string;
  subtitle: string;
  strokeType: StrokeType;
  handedness: Handedness;
  durationSec: number;
  levelTag: string;
}
