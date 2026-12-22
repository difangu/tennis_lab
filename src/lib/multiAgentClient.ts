import type {
  FrameKinematics,
  Handedness,
  MultiAgentAnalysisResponse,
  StrokeType,
} from '../types';

export interface MultiAgentRequestParams {
  frames: FrameKinematics[];
  strokeType: StrokeType;
  handedness: Handedness;
  clipName: string;
  manualAnnotationsCount: number;
  signal?: AbortSignal;
}

export async function runBackendMultiAgentAnalysis(
  params: MultiAgentRequestParams
): Promise<MultiAgentAnalysisResponse> {
  // Send compact landmark payloads (timeSec + 33 landmarks + optional racket/ball hints)
  const compactFrames = params.frames.slice(0, 140).map((f) => ({
    timeSec: f.timeSec,
    landmarks: f.landmarks,
    racketTip: f.racketTip,
    ballPos: f.ballPos,
  }));

  const response = await fetch('/api/multi-agent/analyze', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: params.signal,
    body: JSON.stringify({
      frames: compactFrames,
      strokeType: params.strokeType,
      handedness: params.handedness,
      clipName: params.clipName,
      manualAnnotationsCount: params.manualAnnotationsCount,
    }),
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(
      typeof errBody.error === 'string'
        ? errBody.error
        : `Coaching council request failed (${response.status})`
    );
  }

  return (await response.json()) as MultiAgentAnalysisResponse;
}
