import type {
  AgentOverlayDot,
  AgentOverlayLine,
  CoachId,
  CustomAngle,
  CustomDot,
  CustomLine,
  FrameKinematics,
  Handedness,
  OverlayOptions,
} from '../types';
import { getSkeletonSegments, LM } from './biomechanics';
import type { ProCoachId, ProGhostSample, ProSwingPathSample } from './proGhostModels';
import { renderProGhostBody, renderProSwingPaths } from './proGhostRenderer';

interface RenderOverlayParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  frame: FrameKinematics | null;
  trailFrames: FrameKinematics[];
  handedness: Handedness;
  options: OverlayOptions;
  customDots: CustomDot[];
  customLines: CustomLine[];
  customAngles: CustomAngle[];
  currentTimeSec: number;
  draftLine?: { x1: number; y1: number; x2: number; y2: number } | null;
  draftAnglePts?: { x: number; y: number }[];
  agentOverlayLines?: AgentOverlayLine[];
  agentOverlayDots?: AgentOverlayDot[];
  activeCoachFilter?: 'consensus' | Exclude<CoachId, 'mouratoglou'>;
  proSwingPaths?: ProSwingPathSample[];
  proGhostFrame?: ProGhostSample | null;
  proGhostOpacity?: number;
  emphasizedPathCoach?: ProCoachId | null;
  activeStrokeProgress?: number;
  useWebGLGhost3D?: boolean;
}

const SEGMENT_COLORS = {
  domArm: '#D4F032', // Optic tennis lime for primary hitting lever
  torso: '#38BDF8', // Hardcourt cyan for kinetic core
  nonDomArm: '#7DD3FC', // Soft cyan for balance arm
  legs: '#22C55E', // Turf emerald for lower-body drive
  head: '#E2E8F0', // Chalk white for head alignment
} as const;

const KEY_JOINTS = new Set<number>([
  LM.NOSE,
  LM.LEFT_SHOULDER,
  LM.RIGHT_SHOULDER,
  LM.LEFT_ELBOW,
  LM.RIGHT_ELBOW,
  LM.LEFT_WRIST,
  LM.RIGHT_WRIST,
  LM.LEFT_HIP,
  LM.RIGHT_HIP,
  LM.LEFT_KNEE,
  LM.RIGHT_KNEE,
  LM.LEFT_ANKLE,
  LM.RIGHT_ANKLE,
]);

function drawAngleArc(
  ctx: CanvasRenderingContext2D,
  a: { x: number; y: number },
  b: { x: number; y: number },
  c: { x: number; y: number },
  deg: number,
  color: string,
  radius = 22
): void {
  const start = Math.atan2(a.y - b.y, a.x - b.x);
  const end = Math.atan2(c.y - b.y, c.x - b.x);
  let diff = end - start;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(b.x, b.y, radius, start, start + diff, diff < 0);
  ctx.stroke();

  // Degree pill label placed along bisector
  const mid = start + diff * 0.5;
  const lx = b.x + Math.cos(mid) * (radius + 18);
  const ly = b.y + Math.sin(mid) * (radius + 18);
  const label = `${Math.round(deg)}°`;

  ctx.font = '600 11px "JetBrains Mono", monospace';
  const metrics = ctx.measureText(label);
  const padX = 5;
  const boxW = metrics.width + padX * 2;
  const boxH = 18;

  ctx.fillStyle = 'rgba(11, 16, 23, 0.86)';
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(lx - boxW / 2, ly - boxH / 2, boxW, boxH, 4);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx, ly + 0.5);
  ctx.restore();
}

export function renderBiomechanicsOverlay({
  ctx,
  width,
  height,
  frame,
  trailFrames,
  handedness,
  options,
  customDots,
  customLines,
  customAngles,
  currentTimeSec,
  draftLine,
  draftAnglePts,
  agentOverlayLines = [],
  agentOverlayDots = [],
  activeCoachFilter = 'consensus',
  proSwingPaths = [],
  proGhostFrame = null,
  proGhostOpacity = 0.62,
  emphasizedPathCoach = null,
  activeStrokeProgress = 0.5,
  useWebGLGhost3D = false,
}: RenderOverlayParams): void {
  const toPx = (x: number, y: number) => ({ x: x * width, y: y * height });

  // 0A & 0B. Only draw 2D fallback ghost/swing paths if WebGL 3D engine is unavailable
  if (!useWebGLGhost3D) {
    if (proSwingPaths.length > 0) {
      renderProSwingPaths(
        ctx,
        width,
        height,
        proSwingPaths,
        activeStrokeProgress,
        emphasizedPathCoach
      );
    }

    if (proGhostFrame) {
      renderProGhostBody(ctx, width, height, proGhostFrame, proGhostOpacity);
    }
  } else if (proGhostFrame) {
    // Crisp minimal bottom-left 3D model phase caption pill
    ctx.save();
    const shortName = proGhostFrame.coachName.split(' ').pop() ?? proGhostFrame.coachName;
    const text = `${shortName} 3D · ${proGhostFrame.phaseName}`;
    ctx.font = '600 11px "Inter", system-ui, sans-serif';
    const textW = ctx.measureText(text).width;
    const bx = 14;
    const by = height - 34;
    const bw = textW + 28;
    const bh = 22;

    ctx.fillStyle = 'rgba(10, 15, 22, 0.82)';
    ctx.strokeStyle = proGhostFrame.color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = proGhostFrame.color;
    ctx.beginPath();
    ctx.arc(bx + 11, by + bh / 2, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + 20, by + bh / 2 + 0.5);
    ctx.restore();
  }

  // 1. Velocity-colored Motion Trail (dominant wrist & racket tip)
  if (options.showTrail && trailFrames.length > 1) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let i = 1; i < trailFrames.length; i++) {
      const prev = trailFrames[i - 1];
      const curr = trailFrames[i];
      const alpha = (i / trailFrames.length) * 0.88;
      const speedNorm = Math.min(1, curr.wristSpeed / 8.5);
      // Shift from cyan (prep) -> optic yellow (acceleration) -> clay orange (impact speed)
      const strokeColor =
        speedNorm > 0.7
          ? `rgba(234, 106, 61, ${alpha})`
          : speedNorm > 0.35
            ? `rgba(212, 240, 50, ${alpha})`
            : `rgba(56, 189, 248, ${alpha})`;

      const p0 = toPx(prev.domWrist.x, prev.domWrist.y);
      const p1 = toPx(curr.domWrist.x, curr.domWrist.y);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 2.2 + speedNorm * 3.5;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();

      // Secondary lighter trail for racket tip if available
      if (options.showRacketVector && prev.racketTip && curr.racketTip) {
        const r0 = toPx(prev.racketTip.x, prev.racketTip.y);
        const r1 = toPx(curr.racketTip.x, curr.racketTip.y);
        ctx.strokeStyle = `rgba(212, 240, 50, ${alpha * 0.38})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(r0.x, r0.y);
        ctx.lineTo(r1.x, r1.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  // 2. Skeletal Lines + Anatomical Dots
  if (frame && frame.landmarks.length >= 29) {
    const lms = frame.landmarks;
    const segments = getSkeletonSegments(handedness);

    // Optional alignment reference guides (shoulder plane & hip plane)
    if (options.showPhaseGuides) {
      const ls = toPx(lms[LM.LEFT_SHOULDER].x, lms[LM.LEFT_SHOULDER].y);
      const rs = toPx(lms[LM.RIGHT_SHOULDER].x, lms[LM.RIGHT_SHOULDER].y);
      const hipC = toPx(frame.hipCenter.x, frame.hipCenter.y);
      const head = toPx(frame.headPos.x, frame.headPos.y);

      ctx.save();
      ctx.setLineDash([5, 5]);
      // Vertical balance plumb line through hip center
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.38)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(hipC.x, head.y - 24);
      ctx.lineTo(hipC.x, height * 0.9);
      ctx.stroke();

      // Extended shoulder plane vector
      const sdx = rs.x - ls.x;
      const sdy = rs.y - ls.y;
      ctx.strokeStyle = 'rgba(212, 240, 50, 0.42)';
      ctx.beginPath();
      ctx.moveTo(ls.x - sdx * 0.45, ls.y - sdy * 0.45);
      ctx.lineTo(rs.x + sdx * 0.45, rs.y + sdy * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    // Bone lines
    if (options.showSkeleton) {
      ctx.save();
      ctx.lineCap = 'round';
      for (const seg of segments) {
        const a = lms[seg.from];
        const b = lms[seg.to];
        if (!a || !b) continue;
        if ((a.visibility ?? 1) < 0.25 || (b.visibility ?? 1) < 0.25) continue;

        const pa = toPx(a.x, a.y);
        const pb = toPx(b.x, b.y);

        // Dark contrast halo for legibility on bright outdoor courts
        ctx.strokeStyle = 'rgba(9, 13, 20, 0.72)';
        ctx.lineWidth = seg.group === 'domArm' ? 6.5 : 5;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();

        // Crisp colored kinetic line
        ctx.strokeStyle = SEGMENT_COLORS[seg.group];
        ctx.lineWidth = seg.group === 'domArm' ? 3.2 : 2.3;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.lineTo(pb.x, pb.y);
        ctx.stroke();
      }

      // Extended hitting racket vector dot & line
      if (options.showRacketVector && frame.racketTip) {
        const domW = toPx(frame.domWrist.x, frame.domWrist.y);
        const tip = toPx(frame.racketTip.x, frame.racketTip.y);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#EA6A3D';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(domW.x, domW.y);
        ctx.lineTo(tip.x, tip.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = '#EA6A3D';
        ctx.strokeStyle = '#0B1017';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Anatomical tracking dots
    if (options.showDots) {
      const domSIdx = handedness === 'right' ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER;
      const domEIdx = handedness === 'right' ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW;
      const domWIdx = handedness === 'right' ? LM.RIGHT_WRIST : LM.LEFT_WRIST;

      ctx.save();
      lms.forEach((lm, idx) => {
        if (!KEY_JOINTS.has(idx)) return;
        if ((lm.visibility ?? 1) < 0.25) return;

        const p = toPx(lm.x, lm.y);
        const isDomJoint = idx === domSIdx || idx === domEIdx || idx === domWIdx;
        const isKneeOrHip =
          idx === LM.LEFT_KNEE ||
          idx === LM.RIGHT_KNEE ||
          idx === LM.LEFT_HIP ||
          idx === LM.RIGHT_HIP;

        const r = isDomJoint ? 6 : isKneeOrHip ? 5 : 4.2;
        const fill = isDomJoint
          ? '#D4F032'
          : idx === LM.LEFT_KNEE || idx === LM.RIGHT_KNEE
            ? '#22C55E'
            : idx === LM.NOSE
              ? '#F8FAFC'
              : '#38BDF8';

        // Outer ring
        ctx.fillStyle = '#0B1017';
        ctx.beginPath();
        ctx.arc(p.x, p.y, r + 2.2, 0, Math.PI * 2);
        ctx.fill();

        // Inner dot
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }

    // Live joint angle protractors
    if (options.showAngles) {
      const isRight = handedness === 'right';
      const domS = toPx(
        lms[isRight ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER].x,
        lms[isRight ? LM.RIGHT_SHOULDER : LM.LEFT_SHOULDER].y
      );
      const domE = toPx(
        lms[isRight ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW].x,
        lms[isRight ? LM.RIGHT_ELBOW : LM.LEFT_ELBOW].y
      );
      const domW = toPx(
        lms[isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST].x,
        lms[isRight ? LM.RIGHT_WRIST : LM.LEFT_WRIST].y
      );

      // Dominant Elbow Angle
      drawAngleArc(ctx, domS, domE, domW, frame.angles.domElbow, '#D4F032', 20);

      // Deeper-bent knee angle
      const useLeftKnee = frame.angles.leftKnee <= frame.angles.rightKnee;
      const kHip = toPx(
        lms[useLeftKnee ? LM.LEFT_HIP : LM.RIGHT_HIP].x,
        lms[useLeftKnee ? LM.LEFT_HIP : LM.RIGHT_HIP].y
      );
      const kKnee = toPx(
        lms[useLeftKnee ? LM.LEFT_KNEE : LM.RIGHT_KNEE].x,
        lms[useLeftKnee ? LM.LEFT_KNEE : LM.RIGHT_KNEE].y
      );
      const kAnkle = toPx(
        lms[useLeftKnee ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE].x,
        lms[useLeftKnee ? LM.LEFT_ANKLE : LM.RIGHT_ANKLE].y
      );
      drawAngleArc(
        ctx,
        kHip,
        kKnee,
        kAnkle,
        useLeftKnee ? frame.angles.leftKnee : frame.angles.rightKnee,
        '#22C55E',
        22
      );
    }
  }

  // 3. Manual Coach Tracking Dots (connected across timestamps per trackGroup!)
  if (customDots.length > 0) {
    ctx.save();
    const groups = new Map<string, CustomDot[]>();
    for (const d of customDots) {
      const list = groups.get(d.trackGroup) ?? [];
      list.push(d);
      groups.set(d.trackGroup, list);
    }

    for (const [, dots] of groups) {
      const sorted = [...dots].sort((a, b) => a.timeSec - b.timeSec);
      if (sorted.length > 1) {
        ctx.strokeStyle = sorted[0].color;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        sorted.forEach((d, idx) => {
          const p = toPx(d.x, d.y);
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
        ctx.setLineDash([]);
      }

      for (const d of sorted) {
        const p = toPx(d.x, d.y);
        const isNearCurrent = Math.abs(d.timeSec - currentTimeSec) < 0.14;
        ctx.globalAlpha = isNearCurrent ? 1 : 0.55;
        ctx.fillStyle = '#0B1017';
        ctx.beginPath();
        ctx.arc(p.x, p.y, isNearCurrent ? 8.5 : 5.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = d.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, isNearCurrent ? 6 : 3.8, 0, Math.PI * 2);
        ctx.fill();

        if (isNearCurrent) {
          ctx.font = '600 11px "Inter", sans-serif';
          ctx.fillStyle = '#F8FAFC';
          ctx.fillText(d.label, p.x + 11, p.y + 4);
        }
      }
    }
    ctx.restore();
  }

  // 4. Manual Coach Reference Lines
  const drawCoachLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: string,
    dashed = false
  ) => {
    const p1 = toPx(x1, y1);
    const p2 = toPx(x2, y2);
    ctx.save();
    if (dashed) ctx.setLineDash([6, 4]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const pt of [p1, p2]) {
      ctx.fillStyle = '#0B1017';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Angle relative to horizontal
    const deg = Math.abs((Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI);
    const normDeg = deg > 90 ? 180 - deg : deg;
    const mx = (p1.x + p2.x) / 2;
    const my = (p1.y + p2.y) / 2 - 12;
    const tag = `${normDeg.toFixed(0)}°`;
    ctx.font = '600 11px "JetBrains Mono", monospace';
    const w = ctx.measureText(tag).width + 10;
    ctx.fillStyle = 'rgba(11, 16, 23, 0.85)';
    ctx.beginPath();
    ctx.roundRect(mx - w / 2, my - 9, w, 18, 4);
    ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tag, mx, my);
    ctx.restore();
  };

  for (const l of customLines) {
    drawCoachLine(l.x1, l.y1, l.x2, l.y2, l.color);
  }
  if (draftLine) {
    drawCoachLine(draftLine.x1, draftLine.y1, draftLine.x2, draftLine.y2, '#EA6A3D', true);
  }

  // 5. Manual 3-Point Angle Protractors
  for (const ang of customAngles) {
    const a = toPx(ang.a.x, ang.a.y);
    const b = toPx(ang.b.x, ang.b.y);
    const c = toPx(ang.c.x, ang.c.y);
    ctx.save();
    ctx.strokeStyle = ang.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.lineTo(c.x, c.y);
    ctx.stroke();
    for (const pt of [a, b, c]) {
      ctx.fillStyle = ang.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    drawAngleArc(ctx, a, b, c, ang.degrees, ang.color, 26);
  }

  // In-progress angle dots
  if (draftAnglePts && draftAnglePts.length > 0) {
    ctx.save();
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    draftAnglePts.forEach((pt, idx) => {
      const p = toPx(pt.x, pt.y);
      if (idx === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    for (const pt of draftAnglePts) {
      const p = toPx(pt.x, pt.y);
      ctx.fillStyle = '#F59E0B';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 6. Multi-Agent Council Approved Coaching Vectors & Focus Dots
  if (options.showCoachVectors && (agentOverlayLines.length > 0 || agentOverlayDots.length > 0)) {
    const visibleLines =
      activeCoachFilter === 'consensus'
        ? agentOverlayLines
        : agentOverlayLines.filter((l) => l.coachId === activeCoachFilter);
    const visibleDots =
      activeCoachFilter === 'consensus'
        ? agentOverlayDots
        : agentOverlayDots.filter((d) => d.coachId === activeCoachFilter);

    ctx.save();
    for (const line of visibleLines) {
      const p1 = toPx(line.x1, line.y1);
      const p2 = toPx(line.x2, line.y2);
      const nearPhase = Math.abs(line.timeSec - currentTimeSec) < 0.35;
      ctx.globalAlpha = nearPhase ? 0.96 : 0.44;

      // Subtle dark contrast backing
      ctx.strokeStyle = 'rgba(9, 13, 20, 0.78)';
      ctx.lineWidth = nearPhase ? 5.2 : 3.4;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Colored biomechanical vector line
      ctx.strokeStyle = line.color;
      ctx.lineWidth = nearPhase ? 2.6 : 1.7;
      if (line.style === 'dashed') ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Endpoints
      for (const ep of [p1, p2]) {
        ctx.fillStyle = '#0B1017';
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = line.color;
        ctx.beginPath();
        ctx.arc(ep.x, ep.y, 2.7, 0, Math.PI * 2);
        ctx.fill();
      }

      // Micro-pill label when close to the active stroke phase or filtered to a single coach
      if (nearPhase || activeCoachFilter !== 'consensus') {
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2 - 14;
        ctx.font = '600 10.5px "JetBrains Mono", monospace';
        const tw = ctx.measureText(line.label).width;
        const bw = tw + 12;
        const bh = 18;
        ctx.fillStyle = 'rgba(10, 15, 22, 0.9)';
        ctx.strokeStyle = line.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(mx - bw / 2, my - bh / 2, bw, bh, 4);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#F8FAFC';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(line.label, mx, my + 0.5);
      }
    }

    for (const dot of visibleDots) {
      const p = toPx(dot.x, dot.y);
      const nearPhase = Math.abs(dot.timeSec - currentTimeSec) < 0.35;
      ctx.globalAlpha = nearPhase ? 1 : 0.42;

      // Target reticle outer ring
      ctx.strokeStyle = dot.color;
      ctx.lineWidth = nearPhase ? 2 : 1.3;
      ctx.beginPath();
      ctx.arc(p.x, p.y, nearPhase ? 11 : 7.5, 0, Math.PI * 2);
      ctx.stroke();

      // Inner dot
      ctx.fillStyle = '#0B1017';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
      ctx.fill();

      if (nearPhase || activeCoachFilter !== 'consensus') {
        ctx.font = '600 10.5px "Inter", sans-serif';
        const tw = ctx.measureText(dot.label).width;
        const rx = p.x + 14;
        const ry = p.y - 9;
        ctx.fillStyle = 'rgba(10, 15, 22, 0.88)';
        ctx.beginPath();
        ctx.roundRect(rx - 4, ry - 1, tw + 8, 17, 4);
        ctx.fill();
        ctx.fillStyle = dot.color;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillText(dot.label, rx, ry + 2);
      }
    }
    ctx.restore();
  }
}
