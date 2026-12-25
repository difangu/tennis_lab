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

export interface PillarCoachVotes {
  alcaraz: number;
  federer: number;
  nadal: number;
  ferrero: number;
}

export interface PillarScore {
  key: string;
  label: string;
  score: number;
  measured: string;
  benchmark: string;
  status: 'optimal' | 'developing' | 'needs_work';
  detail: string;
  baselineScore?: number;
  deltaFromBaseline?: number;
  coachVotes?: PillarCoachVotes;
  leadAuthority?: string;
  spread?: number;
  verdictNote?: string;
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

export type CoachId = 'alcaraz' | 'federer' | 'nadal' | 'ferrero' | 'mouratoglou';

export interface AgentOverlayLine {
  id: string;
  coachId: Exclude<CoachId, 'mouratoglou'>;
  coachName: string;
  label: string;
  phase: 'load' | 'impact' | 'finish';
  timeSec: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  style: 'solid' | 'dashed';
  rationale: string;
}

export interface AgentOverlayDot {
  id: string;
  coachId: Exclude<CoachId, 'mouratoglou'>;
  coachName: string;
  label: string;
  phase: 'load' | 'impact' | 'finish';
  timeSec: number;
  x: number;
  y: number;
  color: string;
  rationale: string;
}

export interface TrackingRefinementTelemetry {
  rawFramesCount: number;
  smoothedDotsCount: number;
  occludedJointsRepaired: number;
  boneConstraintsApplied: number;
  racketVectorsCalibrated: number;
  trackingConfidenceGain: number;
  summary: string;
}

export interface SpecialistCoachReport {
  id: Exclude<CoachId, 'mouratoglou'>;
  name: string;
  initials: string;
  role: string;
  accent: string;
  rating: number;
  pillarScores: {
    key: string;
    label: string;
    score: number;
    deltaFromBaseline: number;
  }[];
  priorityPillar: string;
  priorityScore: number;
  focusTimeSec: number;
  dotLineAudit: string;
  proposedDrill: string;
  isLeadPriority: boolean;
}

export interface DebateEntry {
  id: string;
  round: 1 | 2 | 3;
  speakerId: CoachId;
  speakerName: string;
  speakerInitials: string;
  role: string;
  accent: string;
  rating: number | null;
  replyTo: string | null;
  focusTimeSec: number;
  focusLabel: string;
  message: string;
  dotLineNote: string | null;
}

export interface CouncilRatingsMap {
  alcaraz: number;
  federer: number;
  nadal: number;
  ferrero: number;
  mouratoglou: number;
}

export interface OrchestratorVerdict {
  orchestratorName: string;
  orchestratorTitle: string;
  finalRating: number;
  ratingTier: string;
  leadSpecialistId: Exclude<CoachId, 'mouratoglou'>;
  leadSpecialistName: string;
  scoreSpread: number;
  executiveSummary: string;
  dotLineVerdict: string;
  consensusDecisions: string[];
  councilRatings: CouncilRatingsMap;
}

export interface FrameFormRating {
  timeSec: number;
  score: number;
  phase: string;
  cue: string;
}

export interface MoveInsight {
  phaseId: 'load' | 'impact' | 'finish';
  label: string;
  timeSec: number;
  score: number;
  leadCoach: string;
  metricLine: string;
  cue: string;
  fix: string;
}

export interface MultiAgentAnalysisResponse {
  ok: boolean;
  clipName: string;
  strokeType: StrokeType;
  backhandStyle?: '1HBH' | '2HBH' | null;
  handedness: Handedness;
  refinedFrames: FrameKinematics[];
  frameRatings?: FrameFormRating[];
  trackingRefinement: TrackingRefinementTelemetry;
  consensusOverlays: {
    lines: AgentOverlayLine[];
    dots: AgentOverlayDot[];
    allProposedLines: AgentOverlayLine[];
    allProposedDots: AgentOverlayDot[];
  };
  moveInsights?: MoveInsight[];
  agents: SpecialistCoachReport[];
  debateTranscript: DebateEntry[];
  orchestratorVerdict: OrchestratorVerdict;
  evaluation: BiomechanicsEvaluation;
}

export interface OverlayOptions {
  showSkeleton: boolean;
  showDots: boolean;
  showTrail: boolean;
  showAngles: boolean;
  showRacketVector: boolean;
  showPhaseGuides: boolean;
  showCoachVectors: boolean;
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
  orchestratorSummary: string;
  councilRatings: CouncilRatingsMap;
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
