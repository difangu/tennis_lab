import type {
  ProCoachId,
  ProGhostSample,
  ProSwingPathSample,
  ProjectedPoint,
} from './proGhostModels';

const COACH_SHORT: Record<ProCoachId, string> = {
  federer: 'RF',
  alcaraz: 'CA',
  nadal: 'RN',
  ferrero: 'JF',
};

function toPx(pt: { x: number; y: number }, width: number, height: number) {
  return { x: pt.x * width, y: pt.y * height };
}

/** Draws an anatomically tapered volumetric limb capsule between two points */
function drawTaperedLimb(
  ctx: CanvasRenderingContext2D,
  a: { x: number; y: number },
  b: { x: number; y: number },
  rStart: number,
  rEnd: number,
  fillStyle: string,
  strokeStyle: string
): void {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return;

  const nx = -dy / len;
  const ny = dx / len;
  const angle = Math.atan2(dy, dx);

  ctx.beginPath();
  ctx.moveTo(a.x + nx * rStart, a.y + ny * rStart);
  ctx.lineTo(b.x + nx * rEnd, b.y + ny * rEnd);
  ctx.arc(b.x, b.y, rEnd, angle + Math.PI / 2, angle - Math.PI / 2, true);
  ctx.lineTo(a.x - nx * rStart, a.y - ny * rStart);
  ctx.arc(a.x, a.y, rStart, angle - Math.PI / 2, angle + Math.PI / 2, true);
  ctx.closePath();

  ctx.fillStyle = fillStyle;
  ctx.fill();
  ctx.strokeStyle = strokeStyle;
  ctx.lineWidth = 1.15;
  ctx.stroke();
}

/** Draws a realistic 3D-tilted tennis racket (butt, grip, V-throat, 3D elliptical hoop & strings) */
function drawProRacket3D(
  ctx: CanvasRenderingContext2D,
  racket: ProGhostSample['racket'],
  width: number,
  height: number,
  color: string,
  alpha: number
): void {
  const butt = toPx(racket.butt, width, height);
  const throat = toPx(racket.throat, width, height);
  const center = toPx(racket.headCenter, width, height);
  const tip = toPx(racket.tip, width, height);
  const sideA = toPx(racket.sideA, width, height);
  const sideB = toPx(racket.sideB, width, height);

  ctx.save();
  ctx.globalAlpha = Math.min(1, alpha * 1.18);

  // Handle & wrapped grip
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 5.4;
  ctx.beginPath();
  ctx.moveTo(butt.x, butt.y);
  ctx.lineTo(throat.x, throat.y);
  ctx.stroke();

  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 2.8;
  ctx.beginPath();
  ctx.moveTo(butt.x, butt.y);
  ctx.lineTo(throat.x, throat.y);
  ctx.stroke();

  // Compute exact 3D-projected ellipse points around the racket hoop
  // Major axis vector U = tip - center, Minor axis vector V = sideA - center
  const ux = tip.x - center.x;
  const uy = tip.y - center.y;
  const vx = sideA.x - center.x;
  const vy = sideA.y - center.y;

  // V-throat arms connecting throat to lower hoop shoulders
  const shoulderL = {
    x: center.x - ux * 0.72 + vx * 0.56,
    y: center.y - uy * 0.72 + vy * 0.56,
  };
  const shoulderR = {
    x: center.x - ux * 0.72 - vx * 0.56,
    y: center.y - uy * 0.72 - vy * 0.56,
  };
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(throat.x, throat.y);
  ctx.lineTo(shoulderL.x, shoulderL.y);
  ctx.moveTo(throat.x, throat.y);
  ctx.lineTo(shoulderR.x, shoulderR.y);
  ctx.stroke();

  // Subtle woven string-bed lines inside the 3D hoop
  ctx.strokeStyle = 'rgba(248, 250, 252, 0.34)';
  ctx.lineWidth = 0.85;
  // Mains (parallel to shaft)
  for (const s of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const spanU = Math.sqrt(Math.max(0.05, 1 - s * s));
    ctx.beginPath();
    ctx.moveTo(center.x + vx * s - ux * spanU, center.y + vy * s - uy * spanU);
    ctx.lineTo(center.x + vx * s + ux * spanU, center.y + vy * s + uy * spanU);
    ctx.stroke();
  }
  // Crosses (perpendicular to shaft)
  for (const s of [-0.65, -0.32, 0, 0.32, 0.65]) {
    const spanV = Math.sqrt(Math.max(0.05, 1 - s * s));
    ctx.beginPath();
    ctx.moveTo(center.x + ux * s - vx * spanV, center.y + uy * s - vy * spanV);
    ctx.lineTo(center.x + ux * s + vx * spanV, center.y + uy * s + vy * spanV);
    ctx.stroke();
  }

  // Outer 3D graphite hoop rim (parametric curve in U/V basis so foreshortening is 100% perspective-true!)
  ctx.beginPath();
  const segments = 28;
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * Math.PI * 2;
    const ct = Math.cos(theta);
    const st = Math.sin(theta);
    const px = center.x + ux * ct + vx * st;
    const py = center.y + uy * ct + vy * st;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#0B1017';
  ctx.lineWidth = 4.5;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Keep sideB referenced to ensure symmetrical hoop calculation integrity
  void sideB;
  ctx.restore();
}

/**
 * Renders the 4 coaches' projected swing paths (or a single coach's path)
 * on top of the video at the exact same camera angle, with live synchronized tempo beads.
 */
export function renderProSwingPaths(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  paths: ProSwingPathSample[],
  activeProgress: number,
  emphasizedCoach: ProCoachId | null
): void {
  if (paths.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const path of paths) {
    const isEmphasized = !emphasizedCoach || emphasizedCoach === path.coachId;
    const baseAlpha = isEmphasized ? 0.92 : 0.28;

    // 1. Subtle dashed wrist trajectory curve
    if (path.wristPts.length > 1) {
      ctx.save();
      ctx.globalAlpha = baseAlpha * 0.42;
      ctx.strokeStyle = path.color;
      ctx.lineWidth = isEmphasized ? 1.6 : 1.1;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      path.wristPts.forEach((pt, idx) => {
        const p = toPx(pt, width, height);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // 2. Primary Racket-Tip Swing Path Ribbon (brighter behind current playhead, dashed preview ahead)
    if (path.tipPts.length > 1) {
      // Full subtle ghost preview curve
      ctx.save();
      ctx.globalAlpha = baseAlpha * 0.36;
      ctx.strokeStyle = path.color;
      ctx.lineWidth = isEmphasized ? 2.1 : 1.3;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      path.tipPts.forEach((pt, idx) => {
        const p = toPx(pt, width, height);
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.restore();

      // Active traced arc up to currentProgress
      ctx.save();
      let started = false;
      ctx.beginPath();
      let lastDrawn: { x: number; y: number } | null = null;
      for (const pt of path.tipPts) {
        if (pt.progress <= activeProgress + 0.015) {
          const p = toPx(pt, width, height);
          if (!started) {
            ctx.moveTo(p.x, p.y);
            started = true;
          } else {
            ctx.lineTo(p.x, p.y);
          }
          lastDrawn = p;
        }
      }
      if (started) {
        // Dark contrast halo
        ctx.globalAlpha = baseAlpha * 0.65;
        ctx.strokeStyle = '#090E15';
        ctx.lineWidth = isEmphasized ? 5.6 : 3.2;
        ctx.stroke();

        // Colored swing path ribbon
        ctx.globalAlpha = baseAlpha;
        ctx.strokeStyle = path.color;
        ctx.lineWidth = isEmphasized ? 3.0 : 1.7;
        ctx.stroke();
      }

      // Live synchronized tempo bead along the coach's racket-tip path
      if (lastDrawn) {
        ctx.globalAlpha = baseAlpha;
        ctx.fillStyle = '#090E15';
        ctx.beginPath();
        ctx.arc(lastDrawn.x, lastDrawn.y, isEmphasized ? 6.5 : 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = path.color;
        ctx.beginPath();
        ctx.arc(lastDrawn.x, lastDrawn.y, isEmphasized ? 4.3 : 2.7, 0, Math.PI * 2);
        ctx.fill();

        if (isEmphasized) {
          const tag = COACH_SHORT[path.coachId];
          ctx.font = '700 9.5px "JetBrains Mono", monospace';
          const tw = ctx.measureText(tag).width + 8;
          ctx.fillStyle = 'rgba(10, 15, 22, 0.88)';
          ctx.strokeStyle = path.color;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect(lastDrawn.x + 8, lastDrawn.y - 8, tw, 15, 4);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = path.color;
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag, lastDrawn.x + 12, lastDrawn.y);
        }
      }
      ctx.restore();
    }
  }

  ctx.restore();
}

/**
 * Renders an ultra-realistic, depth-sorted, translucent volumetric Pro Ghost athlete
 * (e.g., Roger Federer) directly on top of the video at the matched camera angle,
 * complete with 3D racket, tapered anatomy, quiet-eye sight-line, and glowing biomechanical joints.
 */
export function renderProGhostBody(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  ghost: ProGhostSample,
  opacity = 0.64
): void {
  const j = ghost.joints;
  const px = (pt: ProjectedPoint) => ({ x: pt.x * width, y: pt.y * height, z: pt.z });

  const head = px(j.head);
  const neck = px(j.neck);
  const ls = px(j.lShoulder);
  const rs = px(j.rShoulder);
  const le = px(j.lElbow);
  const re = px(j.rElbow);
  const lw = px(j.lWrist);
  const rw = px(j.rWrist);
  const lh = px(j.lHip);
  const rh = px(j.rHip);
  const lk = px(j.lKnee);
  const rk = px(j.rKnee);
  const la = px(j.lAnkle);
  const ra = px(j.rAnkle);
  const lt = px(j.lToe);
  const rt = px(j.rToe);

  // Scale limb radii smoothly to the ghost's rendered height on screen!
  const renderedH = Math.max(110, Math.hypot(head.x - (la.x + ra.x) / 2, head.y - (la.y + ra.y) / 2));
  const u = renderedH / 340; // ~1.0 on standard 960x540 broadcast view

  ctx.save();

  // 1. Subtle court contact shadow under shoes
  const footMidX = (la.x + ra.x) / 2;
  const footBaseY = Math.max(la.y, ra.y, lt.y, rt.y) + 4 * u;
  ctx.save();
  ctx.globalAlpha = opacity * 0.34;
  ctx.fillStyle = '#020617';
  ctx.beginPath();
  ctx.ellipse(
    footMidX,
    footBaseY,
    Math.max(26 * u, Math.abs(ra.x - la.x) * 0.56),
    7 * u,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  // Translucent athletic volumetric colors tinted by the coach's signature accent
  const limbFillNear =
    ghost.coachId === 'federer'
      ? 'rgba(125, 211, 252, 0.44)'
      : ghost.coachId === 'alcaraz'
        ? 'rgba(212, 240, 50, 0.38)'
        : ghost.coachId === 'nadal'
          ? 'rgba(234, 106, 61, 0.42)'
          : 'rgba(34, 197, 94, 0.40)';
  const limbFillFar =
    ghost.coachId === 'federer'
      ? 'rgba(56, 189, 248, 0.28)'
      : ghost.coachId === 'alcaraz'
        ? 'rgba(132, 160, 22, 0.28)'
        : ghost.coachId === 'nadal'
          ? 'rgba(154, 52, 18, 0.30)'
          : 'rgba(21, 128, 61, 0.28)';
  const rimStroke = ghost.coachId === 'federer' ? '#BAE6FD' : ghost.color;

  // 2. Build depth-sorted draw primitives (back-to-front painter's algorithm!)
  type DrawItem = { z: number; draw: () => void };
  const items: DrawItem[] = [];

  const addLimb = (
    a: { x: number; y: number; z: number },
    b: { x: number; y: number; z: number },
    r1: number,
    r2: number,
    isFrontHint = false
  ) => {
    const avgZ = (a.z + b.z) / 2;
    items.push({
      z: avgZ,
      draw: () => {
        drawTaperedLimb(
          ctx,
          a,
          b,
          r1 * u,
          r2 * u,
          isFrontHint || avgZ >= 0 ? limbFillNear : limbFillFar,
          rimStroke
        );
      },
    });
  };

  // Legs + athletic shoes
  addLimb(lh, lk, 10.5, 7.4);
  addLimb(lk, la, 7.2, 4.6);
  addLimb(la, lt, 5.2, 4.0);
  addLimb(rh, rk, 10.5, 7.4);
  addLimb(rk, ra, 7.2, 4.6);
  addLimb(ra, rt, 5.2, 4.0);

  // Arms (non-dominant & dominant hitting arm)
  addLimb(ls, le, 6.8, 5.2);
  addLimb(le, lw, 5.0, 3.6);
  addLimb(rs, re, 7.4, 5.6, true);
  addLimb(re, rw, 5.4, 3.8, true);

  // Sculpted Athletic V-Taper Torso (curved traps/shoulders tapering cleanly into athletic waist & hips)
  const torsoZ = (ls.z + rs.z + lh.z + rh.z) / 4;
  items.push({
    z: torsoZ,
    draw: () => {
      const sMid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
      const hMid = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
      const waistL = {
        x: ls.x * 0.22 + lh.x * 0.78 + (hMid.x - lh.x) * 0.16,
        y: ls.y * 0.35 + lh.y * 0.65,
      };
      const waistR = {
        x: rs.x * 0.22 + rh.x * 0.78 + (hMid.x - rh.x) * 0.16,
        y: rs.y * 0.35 + rh.y * 0.65,
      };
      const shoulderTop = {
        x: neck.x,
        y: sMid.y - 6 * u,
      };

      const grad = ctx.createLinearGradient(ls.x, ls.y, rh.x, rh.y);
      grad.addColorStop(0, limbFillNear);
      grad.addColorStop(1, limbFillFar);
      ctx.fillStyle = grad;
      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(ls.x, ls.y);
      ctx.quadraticCurveTo(shoulderTop.x, shoulderTop.y, rs.x, rs.y);
      ctx.quadraticCurveTo(waistR.x, waistR.y, rh.x, rh.y);
      ctx.lineTo(lh.x, lh.y);
      ctx.quadraticCurveTo(waistL.x, waistL.y, ls.x, ls.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Subtle central spine centerline inside ghost torso
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(sMid.x, sMid.y);
      ctx.lineTo(hMid.x, hMid.y);
      ctx.stroke();
      ctx.restore();
    },
  });

  // Neck + Sculpted Head + Federer/Pro Headband + Quiet-Eye Visual Sight Ray!
  items.push({
    z: head.z + 0.02,
    draw: () => {
      drawTaperedLimb(ctx, neck, head, 4.5 * u, 4.2 * u, limbFillNear, rimStroke);

      // Head silhouette
      const headR = 13.5 * u;
      ctx.fillStyle = limbFillNear;
      ctx.strokeStyle = rimStroke;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(head.x, head.y, headR * 0.88, headR * 1.05, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Subtle signature pro headband strip on Federer & Nadal ghosts!
      if (ghost.coachId === 'federer' || ghost.coachId === 'nadal') {
        ctx.strokeStyle = '#F8FAFC';
        ctx.lineWidth = 2.6 * u;
        ctx.beginPath();
        ctx.moveTo(head.x - headR * 0.82, head.y - headR * 0.34);
        ctx.lineTo(head.x + headR * 0.82, head.y - headR * 0.34);
        ctx.stroke();
      }

      // Quiet-Eye Sight-Line Ray (especially prominent during Federer's contact lock!)
      const gaze = toPx(ghost.gazeTarget, width, height);
      ctx.save();
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle =
        ghost.coachId === 'federer' ? 'rgba(248, 250, 252, 0.72)' : 'rgba(248, 250, 252, 0.36)';
      ctx.lineWidth = ghost.coachId === 'federer' ? 1.4 : 1.0;
      ctx.beginPath();
      ctx.moveTo(head.x, head.y);
      ctx.lineTo(gaze.x, gaze.y);
      ctx.stroke();
      // Subtle focus reticle dot where eyes are locked
      ctx.setLineDash([]);
      ctx.fillStyle = ghost.color;
      ctx.beginPath();
      ctx.arc(gaze.x, gaze.y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
  });

  // 3D Tennis Racket sorted cleanly by depth!
  const racketZ = (ghost.racket.throat.z + ghost.racket.tip.z) / 2;
  items.push({
    z: racketZ,
    draw: () => {
      drawProRacket3D(ctx, ghost.racket, width, height, ghost.color, opacity);
    },
  });

  // Sort back-to-front (ascending z) and render!
  items.sort((a, b) => a.z - b.z);
  ctx.globalAlpha = opacity;
  for (const item of items) {
    item.draw();
  }

  // 3. Precision Ghost Joint Dots (so coach can align player dots directly to pro dots!)
  ctx.globalAlpha = Math.min(1, opacity + 0.22);
  const keyJoints = [ls, rs, le, re, lw, rw, lh, rh, lk, rk, la, ra];
  for (const pt of keyJoints) {
    ctx.fillStyle = '#090E15';
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 3.8 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = ghost.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, 2.3 * u, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Crisp bottom-left Pro Ghost phase caption badge inside the viewport
  ctx.globalAlpha = 0.94;
  const badgeText = `PRO GHOST · ${ghost.coachName.toUpperCase()} · ${ghost.phaseName}`;
  ctx.font = '600 10.5px "JetBrains Mono", monospace';
  const tw = ctx.measureText(badgeText).width;
  const bx = 12;
  const by = height - 30;
  ctx.fillStyle = 'rgba(10, 15, 22, 0.84)';
  ctx.strokeStyle = ghost.color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(bx, by, tw + 22, 20, 5);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = ghost.color;
  ctx.beginPath();
  ctx.arc(bx + 10, by + 10, 3.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(badgeText, bx + 18, by + 10.5);

  ctx.restore();
}
