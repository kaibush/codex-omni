/**
 * Precision Mechanical Ambient Scenes (精密机械 · 4 套全新原创机构线稿)
 *
 * Engineered specifically for ZERO-GPU / software-rendered cloud desktops:
 * 1. Every static blueprint element (drafting dot grid, housings, section hatching,
 *    fixed internal ring gear, dial bezels & ticks, dimension lines, annotations) is
 *    baked ONCE into an offscreen canvas — per frame costs a single `drawImage`.
 * 2. Dynamic geometry is appended into flat Float32Array segment batches grouped by
 *    stroke color, then flushed in ~4–5 `ctx.stroke()` calls TOTAL per frame
 *    (zero per-part beginPath/stroke churn, zero rgba string building in loops,
 *    zero shadowBlur, zero gradients, zero canvas filters, zero getImageData).
 * 3. All motion is an exact closed-form function of time (`sec`) — real Geneva slot
 *    engagement kinematics, Swiss lever escapement beat/lock staircase, cam envelope
 *    lift, and two-pole harmonic strain wave — deterministic and drift-free.
 */

import type { ExtraAmbientSceneKind } from "./ambient-scenes-catalog";

export type MechanicalSceneKind = Extract<
  ExtraAmbientSceneKind,
  "escapement-atelier" | "cam-follower" | "geneva-index" | "harmonic-wave"
>;

export type MechanicalFrameState = {
  width: number;
  height: number;
  sec: number;
  isDark: boolean;
  energy: number;
  pointer: { x: number; y: number; active: boolean };
};

export function isMechanicalSceneKind(scene: string): scene is MechanicalSceneKind {
  return (
    scene === "escapement-atelier" ||
    scene === "cam-follower" ||
    scene === "geneva-index" ||
    scene === "harmonic-wave"
  );
}

const TAU = Math.PI * 2;

/** Flat typed-array polyline/segment builder: thousands of segments -> one `stroke()`. */
class StrokeBatch {
  private xs = new Float32Array(32768);
  private ys = new Float32Array(32768);
  private move = new Uint8Array(32768);
  private n = 0;

  private push(x: number, y: number, isMove: boolean): void {
    if (this.n >= this.xs.length) {
      const nx = new Float32Array(this.xs.length * 2);
      const ny = new Float32Array(this.ys.length * 2);
      const nm = new Uint8Array(this.move.length * 2);
      nx.set(this.xs);
      ny.set(this.ys);
      nm.set(this.move);
      this.xs = nx;
      this.ys = ny;
      this.move = nm;
    }
    const i = this.n++;
    this.xs[i] = x;
    this.ys[i] = y;
    this.move[i] = isMove ? 1 : 0;
  }

  seg(x1: number, y1: number, x2: number, y2: number): void {
    this.push(x1, y1, true);
    this.push(x2, y2, false);
  }

  lineTo(x: number, y: number): void {
    this.push(x, y, false);
  }

  moveTo(x: number, y: number): void {
    this.push(x, y, true);
  }

  circle(cx: number, cy: number, r: number, segs = 24): void {
    if (r <= 0.2) return;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      this.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r, i === 0);
    }
  }

  rect(cx: number, cy: number, hw: number, hh: number, rot = 0): void {
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const cxs = [-hw, hw, hw, -hw, -hw];
    const cys = [-hh, -hh, hh, hh, -hh];
    for (let i = 0; i < 5; i++) {
      const dx = cxs[i]!;
      const dy = cys[i]!;
      this.push(cx + dx * c - dy * s, cy + dx * s + dy * c, i === 0);
    }
  }

  cross(cx: number, cy: number, r = 3): void {
    this.seg(cx - r, cy, cx + r, cy);
    this.seg(cx, cy - r, cx, cy + r);
  }

  arcSegs(cx: number, cy: number, r: number, a0: number, a1: number, segs: number): void {
    for (let i = 0; i < segs; i++) {
      const b0 = a0 + ((a1 - a0) * i) / segs;
      const b1 = a0 + ((a1 - a0) * (i + 1)) / segs;
      this.seg(cx + Math.cos(b0) * r, cy + Math.sin(b0) * r, cx + Math.cos(b1) * r, cy + Math.sin(b1) * r);
    }
  }

  flush(ctx: CanvasRenderingContext2D, strokeStyle: string, lineWidth = 1): void {
    const n = this.n;
    if (n === 0) return;
    const xs = this.xs;
    const ys = this.ys;
    const mv = this.move;
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      if (mv[i]) ctx.moveTo(xs[i]!, ys[i]!);
      else ctx.lineTo(xs[i]!, ys[i]!);
    }
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    this.n = 0;
  }

  clear(): void {
    this.n = 0;
  }
}

type Palette = {
  ink: string;
  mid: string;
  fine: string;
  brass: string;
  accent: string;
  rubyFill: string;
};

function makePalette(isDark: boolean): Palette {
  return isDark
    ? {
        ink: "rgba(198, 212, 230, 0.5)",
        mid: "rgba(164, 180, 200, 0.31)",
        fine: "rgba(148, 163, 184, 0.15)",
        brass: "rgba(222, 186, 114, 0.54)",
        accent: "rgba(96, 196, 248, 0.64)",
        rubyFill: "rgba(244, 114, 128, 0.88)"
      }
    : {
        ink: "rgba(51, 65, 85, 0.44)",
        mid: "rgba(71, 85, 105, 0.29)",
        fine: "rgba(100, 116, 139, 0.14)",
        brass: "rgba(156, 112, 34, 0.50)",
        accent: "rgba(2, 132, 199, 0.60)",
        rubyFill: "rgba(220, 52, 70, 0.86)"
      };
}

function createOffscreen(w: number, h: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function dashLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  dash: number[] = [6, 5]
): void {
  ctx.save();
  ctx.setLineDash(dash);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

function hatchStrip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  step = 8
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.beginPath();
  for (let i = -h; i <= w + h; i += step) {
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i - h, y + h);
  }
  ctx.stroke();
  ctx.restore();
}

function dimensionArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  const a = Math.atan2(y2 - y1, x2 - x1);
  for (const [px, py, ang] of [
    [x1, y1, a],
    [x2, y2, a + Math.PI]
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(px + Math.cos(ang + 0.4) * 7, py + Math.sin(ang + 0.4) * 7);
    ctx.lineTo(px, py);
    ctx.lineTo(px + Math.cos(ang - 0.4) * 7, py + Math.sin(ang - 0.4) * 7);
    ctx.stroke();
  }
}

function drawBakedDotGrid(ctx: CanvasRenderingContext2D, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  for (let y = 28; y < h; y += 48) {
    for (let x = 28; x < w; x += 48) ctx.fillRect(x, y, 1.2, 1.2);
  }
}

// ---------------------------------------------------------------------------
// Layout functions (shared by static baker and per-frame dynamic pass)
// Positioned mainly toward left/right negative space around the conversation.
// ---------------------------------------------------------------------------

function escapementLayout(w: number, h: number) {
  const minD = Math.min(w, h);
  const bx = w * 0.76;
  const by = h * 0.28;
  const br = minD * 0.165;
  const py = by + br * 1.02;
  const ey = py + br * 0.98;
  return {
    bx,
    by,
    br,
    px: bx + br * 0.14,
    py,
    ex: bx - br * 0.46,
    ey,
    er: br * 0.62,
    sx: w * 0.2,
    sy: h * 0.68,
    sr: minD * 0.062,
    trainCx: w * 0.2 + minD * 0.11,
    trainCy: h * 0.68 - minD * 0.05
  };
}

function camLayout(w: number, h: number) {
  const minD = Math.min(w, h);
  return {
    c1x: w * 0.2,
    c1y: h * 0.58,
    c1r: minD * 0.125,
    c2x: w * 0.8,
    c2y: h * 0.58,
    c2r: minD * 0.12,
    dial1x: w * 0.2,
    dial1y: h * 0.14,
    dial2x: w * 0.8,
    dial2y: h * 0.14,
    dialR: minD * 0.058
  };
}

function genevaLayout(w: number, h: number) {
  const minD = Math.min(w, h);
  const c1Dist = minD * 0.25;
  const d1x = w * 0.19;
  const d1y = h * 0.8;
  const g1x = d1x;
  const g1y = d1y - c1Dist;

  const c2Dist = minD * 0.235;
  const d2x = w * 0.8;
  const d2y = h * 0.8;
  const g2x = d2x;
  const g2y = d2y - c2Dist;

  return { unit: minD, c1Dist, d1x, d1y, g1x, g1y, c2Dist, d2x, d2y, g2x, g2y };
}

function harmonicLayout(w: number, h: number) {
  const minD = Math.min(w, h);
  const cx = w * 0.27;
  const cy = h * 0.47;
  const R = minD * 0.225;
  return {
    cx,
    cy,
    R,
    scopeX: w * 0.68,
    scopeY: h * 0.72,
    scopeW: w * 0.26,
    scopeH: minD * 0.15
  };
}

// ---------------------------------------------------------------------------
// Static blueprint plate bakers (baked ONCE per viewport + polarity, then blitted)
// ---------------------------------------------------------------------------

type PlatePainter = (ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette) => void;

function bakeEscapementPlate(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const L = escapementLayout(w, h);
  ctx.save();
  drawBakedDotGrid(ctx, w, h, p.fine);
  ctx.lineWidth = 1;

  // Movement mainplate boundary with clipped Geneva stripes & section hatching
  const plateX = L.bx - L.br * 1.55;
  const plateY = L.by - L.br * 1.42;
  const plateW = L.br * 2.85;
  const plateH = L.ey - plateY + L.er * 1.32;
  ctx.save();
  ctx.beginPath();
  ctx.rect(plateX + 4, plateY + 10, plateW - 8, plateH - 20);
  ctx.clip();
  ctx.strokeStyle = p.fine;
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let xx = plateX - plateH; xx < plateX + plateW + plateH; xx += 28) {
    ctx.moveTo(xx, plateY);
    ctx.lineTo(xx + plateH * 0.4, plateY + plateH);
  }
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = p.fine;
  ctx.lineWidth = 1;
  ctx.strokeRect(plateX, plateY, plateW, plateH);
  hatchStrip(ctx, plateX, plateY + plateH - 9, plateW, 9, 7);
  hatchStrip(ctx, plateX, plateY, plateW, 9, 7);

  // Datum chain-dashed centerlines
  dashLine(ctx, L.bx - L.br * 1.32, L.by, L.bx + L.br * 1.32, L.by, [9, 4, 1.5, 4]);
  dashLine(ctx, L.bx, L.by - L.br * 1.32, L.bx, L.ey + L.er * 1.22, [9, 4, 1.5, 4]);
  dashLine(ctx, L.ex - L.er * 1.2, L.ey, L.px + L.er * 0.9, L.ey, [6, 5]);

  // Regulator index arc + cap jewel settings + escape wheel pitch circle
  ctx.strokeStyle = p.fine;
  ctx.beginPath();
  ctx.arc(L.bx, L.by, L.br * 1.2, -Math.PI * 0.88, -Math.PI * 0.12);
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= 20; i++) {
    const a = -Math.PI * 0.88 + (i / 20) * Math.PI * 0.76;
    const r0 = L.br * (i % 5 === 0 ? 1.155 : 1.175);
    ctx.moveTo(L.bx + Math.cos(a) * r0, L.by + Math.sin(a) * r0);
    ctx.lineTo(L.bx + Math.cos(a) * L.br * 1.205, L.by + Math.sin(a) * L.br * 1.205);
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(L.ex, L.ey, L.er, 0, TAU);
  ctx.setLineDash([3, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(L.bx, L.by, L.br * 0.12, 0, TAU);
  ctx.arc(L.px, L.py, L.br * 0.07, 0, TAU);
  ctx.strokeStyle = p.mid;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(L.sx, L.sy, L.sr, 0, TAU);
  ctx.arc(L.sx, L.sy, L.sr * 0.82, 0, TAU);
  ctx.strokeStyle = p.mid;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU - Math.PI / 2;
    const r0 = L.sr * (i % 5 === 0 ? 0.68 : 0.77);
    ctx.moveTo(L.sx + Math.cos(a) * r0, L.sy + Math.sin(a) * r0);
    ctx.lineTo(L.sx + Math.cos(a) * L.sr * 0.81, L.sy + Math.sin(a) * L.sr * 0.81);
  }
  ctx.stroke();

  dimensionArrow(ctx, L.bx - L.br, plateY - 18, L.bx + L.br, plateY - 18);
  ctx.strokeStyle = p.fine;
  ctx.fillStyle = p.mid;
  ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("Ø 11.40 mm · 28,800 VPH", plateX + 8, plateY - 28);
  ctx.fillText("CAL. OMNI-04 · 天文钟杠杆擒纵", plateX + 4, plateY + plateH + 18);
  ctx.fillText("SMALL SECONDS · 小秒针", L.sx - L.sr, L.sy + L.sr + 20);
  ctx.restore();
}

function bakeCamPlate(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const L = camLayout(w, h);
  ctx.save();
  drawBakedDotGrid(ctx, w, h, p.fine);
  ctx.lineWidth = 1;

  // Machine bed frame + section hatching + corner bolt marks
  const bedY = h * 0.8;
  ctx.strokeStyle = p.mid;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, bedY);
  ctx.lineTo(w * 0.92, bedY);
  ctx.stroke();
  hatchStrip(ctx, w * 0.08, bedY, w * 0.84, 14, 8);
  ctx.strokeStyle = p.fine;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, bedY + 14);
  ctx.lineTo(w * 0.92, bedY + 14);
  ctx.stroke();

  for (const [cx, cy, cr, dialX, dialY, dr] of [
    [L.c1x, L.c1y, L.c1r, L.dial1x, L.dial1y, L.dialR],
    [L.c2x, L.c2y, L.c2r, L.dial2x, L.dial2y, L.dialR]
  ] as const) {
    dashLine(ctx, cx - cr * 1.7, cy, cx + cr * 1.7, cy, [9, 4, 1.5, 4]);
    dashLine(ctx, cx, dialY - dr * 1.4, cx, cy + cr * 1.3, [9, 4, 1.5, 4]);

    // Base circle reference
    ctx.beginPath();
    ctx.arc(cx, cy, cr * 0.56, 0, TAU);
    ctx.strokeStyle = p.fine;
    ctx.stroke();

    // Fixed guide bushing housing + linear vernier scale
    const guideTop = dialY + dr * 1.24;
    const guideBot = cy - cr * 1.62;
    ctx.strokeStyle = p.mid;
    ctx.strokeRect(cx - 22, guideTop, 5, guideBot - guideTop);
    ctx.strokeRect(cx + 17, guideTop, 5, guideBot - guideTop);
    hatchStrip(ctx, cx - 22, guideTop, 5, guideBot - guideTop, 5);
    hatchStrip(ctx, cx + 17, guideTop, 5, guideBot - guideTop, 5);
    ctx.beginPath();
    ctx.moveTo(cx - 17, guideTop);
    ctx.lineTo(cx - 17, guideBot);
    ctx.moveTo(cx + 17, guideTop);
    ctx.lineTo(cx + 17, guideBot);
    for (let k = 0; k <= 20; k++) {
      const ty = guideTop + ((guideBot - guideTop) / 20) * k;
      ctx.moveTo(cx + 22, ty);
      ctx.lineTo(cx + 22 + (k % 5 === 0 ? 10 : 5), ty);
    }
    ctx.strokeStyle = p.mid;
    ctx.stroke();

    // Dial indicator bezel + 50 baked graduation ticks
    ctx.beginPath();
    ctx.arc(dialX, dialY, dr, 0, TAU);
    ctx.arc(dialX, dialY, dr * 0.86, 0, TAU);
    ctx.strokeStyle = p.ink;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 50; i++) {
      const a = -Math.PI * 0.75 + (i / 49) * Math.PI * 1.5;
      const r0 = dr * (i % 5 === 0 ? 0.68 : 0.77);
      ctx.moveTo(dialX + Math.cos(a) * r0, dialY + Math.sin(a) * r0);
      ctx.lineTo(dialX + Math.cos(a) * dr * 0.85, dialY + Math.sin(a) * dr * 0.85);
    }
    ctx.strokeStyle = p.mid;
    ctx.stroke();
    ctx.strokeRect(dialX - 5, dialY + dr, 10, 12);
  }

  // Lift diagram frame at bottom center-left
  const gx = w * 0.36;
  const gy = h * 0.84;
  const gw = w * 0.28;
  const gh = h * 0.085;
  ctx.strokeStyle = p.mid;
  ctx.strokeRect(gx, gy, gw, gh);
  ctx.strokeStyle = p.fine;
  ctx.beginPath();
  for (let i = 1; i < 8; i++) {
    ctx.moveTo(gx + (gw * i) / 8, gy);
    ctx.lineTo(gx + (gw * i) / 8, gy + gh);
  }
  ctx.stroke();
  ctx.fillStyle = p.mid;
  ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("HEART CAM LIFT s(θ)", gx + 4, gy - 6);
  ctx.fillText("HEART CAM · 心形凸轮", L.c1x - L.c1r * 0.95, L.c1y + L.c1r * 1.35);
  ctx.fillText("SNAIL CAM · 蜗形凸轮", L.c2x - L.c2r * 0.95, L.c2y + L.c2r * 1.35);
  ctx.restore();
}

function bakeGenevaPlate(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const L = genevaLayout(w, h);
  ctx.save();
  drawBakedDotGrid(ctx, w, h, p.fine);
  ctx.lineWidth = 1;

  ctx.strokeStyle = p.mid;
  ctx.beginPath();
  ctx.moveTo(w * 0.08, L.d1y + L.unit * 0.06);
  ctx.lineTo(w * 0.92, L.d1y + L.unit * 0.06);
  ctx.stroke();
  hatchStrip(ctx, w * 0.08, L.d1y + L.unit * 0.06, w * 0.84, 11, 7);

  for (const [gx, gy, dx, dy, C, slots, label] of [
    [L.g1x, L.g1y, L.d1x, L.d1y, L.c1Dist, 4, "Z=4 · DWELL 75%"],
    [L.g2x, L.g2y, L.d2x, L.d2y, L.c2Dist, 6, "Z=6 · DWELL 66.7%"]
  ] as const) {
    const hb = Math.PI / slots;
    const cr = C * Math.sin(hb);
    const slotOuterR = C * Math.cos(hb) + 10;
    const wheelOuterR = slotOuterR + 4;
    const ringR = wheelOuterR + 10;

    dashLine(ctx, gx, dy + L.unit * 0.05, gx, gy - ringR - 6, [9, 4, 1.5, 4]);
    dashLine(ctx, gx - ringR - 6, gy, gx + ringR + 6, gy, [9, 4, 1.5, 4]);
    dashLine(ctx, dx - cr * 0.8, dy, dx + cr * 0.8, dy, [5, 4]);

    ctx.beginPath();
    ctx.arc(gx, gy, ringR, 0, TAU);
    ctx.strokeStyle = p.fine;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const r0 = ringR - (i % 10 === 0 ? 8 : 4);
      ctx.moveTo(gx + Math.cos(a) * r0, gy + Math.sin(a) * r0);
      ctx.lineTo(gx + Math.cos(a) * (ringR - 1), gy + Math.sin(a) * (ringR - 1));
    }
    ctx.strokeStyle = p.mid;
    ctx.stroke();

    // Pin orbit reference circle (faint dashed)
    ctx.save();
    ctx.setLineDash([3, 4]);
    ctx.strokeStyle = p.fine;
    ctx.beginPath();
    ctx.arc(dx, dy, cr, 0, TAU);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = p.mid;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(label, gx - ringR * 0.62, gy - ringR - 10);
  }

  ctx.fillStyle = p.mid;
  ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("GENEVA MALTESE CROSS DRIVE · 外啮合槽轮分度", w * 0.42, h * 0.9);
  ctx.restore();
}

function bakeHarmonicPlate(ctx: CanvasRenderingContext2D, w: number, h: number, p: Palette): void {
  const L = harmonicLayout(w, h);
  ctx.save();
  drawBakedDotGrid(ctx, w, h, p.fine);
  const { cx, cy, R } = L;

  const hw = R * 2.66;
  ctx.strokeStyle = p.fine;
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - hw * 0.5, cy - hw * 0.5, hw, hw);
  hatchStrip(ctx, cx - hw * 0.5, cy - hw * 0.5, hw, 11, 8);
  hatchStrip(ctx, cx - hw * 0.5, cy + hw * 0.5 - 11, hw, 11, 8);

  dashLine(ctx, cx - R * 1.42, cy, cx + R * 1.42, cy, [9, 4, 1.5, 4]);
  dashLine(ctx, cx, cy - R * 1.42, cx, cy + R * 1.42, [9, 4, 1.5, 4]);

  // FIXED Circular Spline (刚轮, 100 internal teeth) — baked ONCE!
  const outerTeeth = 100;
  const rootR = R * 0.95;
  const tipR = R * 0.875;
  ctx.strokeStyle = p.ink;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < outerTeeth; i++) {
    const a = (i / outerTeeth) * TAU;
    const a1 = a + (Math.PI / outerTeeth) * 0.34;
    const a2 = a + (Math.PI / outerTeeth) * 0.66;
    const a3 = a + Math.PI / outerTeeth;
    ctx.lineTo(cx + Math.cos(a) * rootR, cy + Math.sin(a) * rootR);
    ctx.lineTo(cx + Math.cos(a1) * tipR, cy + Math.sin(a1) * tipR);
    ctx.lineTo(cx + Math.cos(a2) * tipR, cy + Math.sin(a2) * tipR);
    ctx.lineTo(cx + Math.cos(a3) * rootR, cy + Math.sin(a3) * rootR);
  }
  ctx.closePath();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, R * 1.035, 0, TAU);
  ctx.arc(cx, cy, R * 1.08, 0, TAU);
  ctx.strokeStyle = p.mid;
  ctx.stroke();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * R * 1.058, cy + Math.sin(a) * R * 1.058, 2.6, 0, TAU);
    ctx.stroke();
  }

  // Axial cup section schematic on far-left bottom
  const sx = w * 0.08;
  const sy = h * 0.86;
  const sw = R * 0.72;
  const sh = R * 0.34;
  ctx.strokeStyle = p.mid;
  ctx.strokeRect(sx, sy - sh * 0.5, sw, sh);
  hatchStrip(ctx, sx + 3, sy - sh * 0.5 + 3, sw * 0.22, sh - 6, 5);
  hatchStrip(ctx, sx + 3, sy + sh * 0.5 - 9, sw - 6, 6, 5);
  ctx.fillStyle = p.mid;
  ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText("FLEXSPLINE CUP SECTION", sx, sy + sh * 0.5 + 15);
  ctx.fillText("CIRCULAR SPLINE Z=100 (FIXED)", cx - R * 1.1, cy - hw * 0.5 - 8);
  ctx.fillText("FLEXSPLINE Z=98 · RATIO 50:1", cx - R * 1.05, cy + hw * 0.5 + 18);

  const { scopeX, scopeY, scopeW, scopeH } = L;
  ctx.strokeStyle = p.mid;
  ctx.strokeRect(scopeX, scopeY, scopeW, scopeH);
  ctx.strokeStyle = p.fine;
  ctx.beginPath();
  for (let i = 1; i < 12; i++) {
    ctx.moveTo(scopeX + (scopeW * i) / 12, scopeY);
    ctx.lineTo(scopeX + (scopeW * i) / 12, scopeY + scopeH);
  }
  ctx.moveTo(scopeX, scopeY + scopeH * 0.5);
  ctx.lineTo(scopeX + scopeW, scopeY + scopeH * 0.5);
  ctx.stroke();
  ctx.fillStyle = p.mid;
  ctx.fillText("STRAIN WAVE ε(θ) · 2-POLE ELLIPSE", scopeX, scopeY - 8);

  // Strain wave leader link from main ring to scope box (static dashed leader)
  dashLine(ctx, cx + R * 1.15, cy + R * 0.7, scopeX, scopeY + scopeH * 0.3, [4, 5]);
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Runtime
// ---------------------------------------------------------------------------

export type MechanicalRuntime = {
  draw: (ctx: CanvasRenderingContext2D, scene: MechanicalSceneKind, s: MechanicalFrameState) => void;
};

export function createMechanicalRuntime(): MechanicalRuntime {
  const plateCache = new Map<string, HTMLCanvasElement>();
  const painters: Record<MechanicalSceneKind, PlatePainter> = {
    "escapement-atelier": bakeEscapementPlate,
    "cam-follower": bakeCamPlate,
    "geneva-index": bakeGenevaPlate,
    "harmonic-wave": bakeHarmonicPlate
  };

  const bInk = new StrokeBatch();
  const bMid = new StrokeBatch();
  const bBrass = new StrokeBatch();
  const bAccent = new StrokeBatch();

  const clearBatches = () => {
    bInk.clear();
    bMid.clear();
    bBrass.clear();
    bAccent.clear();
  };

  const getPlate = (scene: MechanicalSceneKind, w: number, h: number, isDark: boolean, p: Palette) => {
    const qw = Math.round(w);
    const qh = Math.round(h);
    const key = `${scene}:${qw}x${qh}:${isDark ? 1 : 0}`;
    const cached = plateCache.get(key);
    if (cached) return cached;
    if (plateCache.size > 6) plateCache.clear();
    const plate = createOffscreen(qw, qh);
    if (!plate) return null;
    const pctx = plate.getContext("2d");
    if (!pctx) return null;
    painters[scene](pctx, qw, qh, p);
    plateCache.set(key, plate);
    return plate;
  };

  // -------------------------------------------------------------------------
  // 1. 天文钟擒纵 — Swiss lever escapement + breathing Breguet hairspring
  // -------------------------------------------------------------------------
  function drawEscapement(ctx: CanvasRenderingContext2D, s: MechanicalFrameState, p: Palette): void {
    const L = escapementLayout(s.width, s.height);
    const { bx, by, br, px, py, ex, ey, er } = L;

    const beatsPerSec = 2.4 + s.energy * 1.1;
    const beatPos = s.sec * beatsPerSec;
    const beatIdx = Math.floor(beatPos);
    const beatFrac = beatPos - beatIdx;

    const balancePhase = beatPos * Math.PI;
    const balanceAngle = Math.sin(balancePhase) * 2.35;

    const stepAngle = TAU / 30;
    const u = Math.min(1, beatFrac / 0.22);
    const impulse = 1 - Math.pow(1 - u, 3);
    const settle = beatFrac > 0.22 && beatFrac < 0.5 ? Math.sin(((beatFrac - 0.22) / 0.28) * Math.PI * 2) * 0.008 * (1 - (beatFrac - 0.22) / 0.28) : 0;
    const escapeAngle = (beatIdx + impulse) * stepAngle + settle;

    const forkNow = beatIdx % 2 === 0 ? 1 : -1;
    const forkAngle = (-forkNow + 2 * forkNow * Math.pow(u, 4)) * 0.1;

    // Escape wheel — 15 classic sawtooth club teeth (sharp lean-forward tooth tips)
    for (let i = 0; i < 15; i++) {
      const a = escapeAngle + (i / 15) * TAU;
      const rRoot = er * 0.76;
      // Each tooth: root A -> sharp tip B (raked forward) -> club underside C -> next root D
      bInk.moveTo(ex + Math.cos(a) * rRoot, ey + Math.sin(a) * rRoot);
      bInk.lineTo(ex + Math.cos(a + 0.085) * er * 1.03, ey + Math.sin(a + 0.085) * er * 1.03);
      bInk.lineTo(ex + Math.cos(a + 0.115) * er * 0.98, ey + Math.sin(a + 0.115) * er * 0.98);
      bInk.lineTo(ex + Math.cos(a + TAU / 15) * rRoot, ey + Math.sin(a + TAU / 15) * rRoot);
    }
    bMid.circle(ex, ey, er * 0.76, 42);
    bMid.circle(ex, ey, er * 0.13, 18);
    for (let k = 0; k < 4; k++) {
      const a = escapeAngle + (k * Math.PI) / 2;
      bMid.seg(ex + Math.cos(a) * er * 0.13, ey + Math.sin(a) * er * 0.13, ex + Math.cos(a) * er * 0.76, ey + Math.sin(a) * er * 0.76);
    }

    // Pallet fork (anchor around escape wheel top + lever arm + horns)
    const cF = Math.cos(forkAngle);
    const sF = Math.sin(forkAngle);
    const rp = (lx: number, ly: number, first = false) => {
      const wx = px + lx * cF - ly * sF;
      const wy = py + lx * sF + ly * cF;
      if (first) bInk.moveTo(wx, wy);
      else bInk.lineTo(wx, wy);
    };
    const L1x = ex - px - er * 0.34;
    const L1y = ey - py - er * 0.52;
    const L2x = ex - px + er * 0.12;
    const L2y = ey - py - er * 0.58;
    const R1x = ex - px + er * 0.66;
    const R1y = ey - py - er * 0.18;
    rp(L1x, L1y, true);
    rp(L2x, L2y);
    rp(R1x, R1y);
    rp(R1x - 11, R1y + 10);
    rp(L2x, L2y + 14);
    rp(L1x - 5, L1y + 11);

    const leverLen = br * 0.9;
    const tipX = px - Math.sin(forkAngle) * leverLen;
    const tipY = py - Math.cos(forkAngle) * leverLen;
    bInk.seg(px, py, tipX, tipY);
    bInk.seg(tipX, tipY, tipX - 10 * cF, tipY - 14);
    bInk.seg(tipX, tipY, tipX + 10 * cF, tipY - 14);
    bMid.seg(px - 14, py + 8, px + 14, py + 8);

    // Balance wheel rim + timing screws + spokes
    bBrass.circle(bx, by, br, 72);
    bMid.circle(bx, by, br * 0.94, 72);
    bInk.circle(bx, by, br * 0.09, 20);
    for (let k = 0; k < 2; k++) {
      const a = balanceAngle + k * Math.PI;
      bInk.seg(bx + Math.cos(a) * br * 0.09, by + Math.sin(a) * br * 0.09, bx + Math.cos(a) * br * 0.94, by + Math.sin(a) * br * 0.94);
    }
    for (let i = 0; i < 12; i++) {
      const a = balanceAngle + (i / 12) * TAU;
      bBrass.seg(bx + Math.cos(a) * br * 0.94, by + Math.sin(a) * br * 0.94, bx + Math.cos(a) * br * 1.055, by + Math.sin(a) * br * 1.055);
      bBrass.cross(bx + Math.cos(a) * br * 1.055, by + Math.sin(a) * br * 1.055, 1.5);
    }

    // Breguet hairspring (5.25 turns, concentric breathing)
    const turns = 5.25;
    const rIn = br * 0.125;
    const rOut = br * 0.44;
    const studAngle = -Math.PI * 0.32;
    for (let i = 0; i <= 120; i++) {
      const uSp = i / 120;
      const a = balanceAngle * (1 - uSp) + studAngle * uSp + uSp * turns * TAU;
      const rr = (rIn + (rOut - rIn) * uSp) * (1 + 0.034 * Math.cos(balancePhase) * Math.sin(uSp * Math.PI));
      const x = bx + Math.cos(a) * rr;
      const y = by + Math.sin(a) * rr;
      if (i === 0) bBrass.moveTo(x, y);
      else bBrass.lineTo(x, y);
    }
    bBrass.cross(bx + Math.cos(studAngle) * rOut, by + Math.sin(studAngle) * rOut, 4);

    // Ruby jewels & pallet stones
    ctx.fillStyle = p.rubyFill;
    ctx.fillRect(bx - 3, by - 3, 6, 6);
    ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
    ctx.fillRect(ex - 2, ey - 2, 4, 4);
    const pinA = balanceAngle - Math.PI / 2 + 0.16;
    ctx.fillRect(bx + Math.cos(pinA) * br * 0.13 - 2, by + Math.sin(pinA) * br * 0.13 - 2, 4, 4);
    for (const [lx, ly, rot] of [
      [L1x, L1y, 0.55],
      [R1x, R1y, -0.5]
    ] as const) {
      const wx = px + lx * cF - ly * sF;
      const wy = py + lx * sF + ly * cF;
      ctx.save();
      ctx.translate(wx, wy);
      ctx.rotate(forkAngle + rot);
      ctx.fillRect(-3.5, -2, 7, 4);
      ctx.restore();
    }

    // Small seconds intermediate wheel (rotates smoothly, driven by going train) + dial hand
    const twx = L.sx + L.sr * 1.32;
    const twy = L.sy - L.sr * 0.35;
    const twr = L.sr * 0.48;
    bMid.circle(twx, twy, twr, 28);
    bMid.circle(twx, twy, twr * 0.28, 12);
    for (let k = 0; k < 24; k++) {
      const a = s.sec * 0.8 + (k / 24) * TAU;
      bMid.seg(twx + Math.cos(a) * twr, twy + Math.sin(a) * twr, twx + Math.cos(a) * (twr + 3), twy + Math.sin(a) * (twr + 3));
    }
    // Small seconds hand + faint shaft link from escapement to sub-dial
    const secondHandAngle = -Math.PI / 2 + ((s.sec * beatsPerSec) % 60) * (TAU / 60);
    bAccent.seg(L.sx, L.sy, L.sx + Math.cos(secondHandAngle) * L.sr * 0.78, L.sy + Math.sin(secondHandAngle) * L.sr * 0.78);
    bAccent.circle(L.sx, L.sy, 2.5, 12);

    bInk.flush(ctx, p.ink, 1.15);
    bBrass.flush(ctx, p.brass, 1.1);
    bMid.flush(ctx, p.mid, 0.95);
    bAccent.flush(ctx, p.accent, 1.2);
  }

  // -------------------------------------------------------------------------
  // 2. 凸轮型线随动台 — Two vertical translating roller followers:
  //    Left = Heart (cardioid) cam, Right = Snail drop cam (slow rise + sudden snap!)
  // -------------------------------------------------------------------------
  function drawSingleCamFollower(
    cx: number,
    cy: number,
    R: number,
    angle: number,
    dialX: number,
    dialY: number,
    dialR: number,
    profileFn: (phiLocal: number) => number
  ): number {
    const N = 96;
    const rRoll = 11;
    const cxs = new Float64Array(N);
    const cys = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const phiLocal = (i / N) * TAU;
      const rr = profileFn(phiLocal);
      const phiW = phiLocal + angle;
      cxs[i] = cx + Math.cos(phiW) * rr;
      cys[i] = cy + Math.sin(phiW) * rr;
    }
    bBrass.moveTo(cxs[0]!, cys[0]!);
    for (let i = 1; i < N; i++) bBrass.lineTo(cxs[i]!, cys[i]!);
    // Close loop back to start
    bBrass.lineTo(cxs[0]!, cys[0]!);

    // Exact vertical-roller non-penetration envelope (roller above cam, Y_screen down):
    let rollerY = Infinity;
    for (let i = 0; i < N; i++) {
      const dx = cxs[i]! - cx;
      if (Math.abs(dx) <= rRoll) {
        const yClear = cys[i]! - Math.sqrt(rRoll * rRoll - dx * dx);
        if (yClear < rollerY) rollerY = yClear;
      }
    }
    const rollerCenterY = rollerY + rRoll;

    // Hub + keyway
    bInk.circle(cx, cy, 12, 20);
    bInk.circle(cx, cy, 4.5, 12);
    bBrass.seg(cx, cy, cx + Math.cos(angle) * R * 0.55, cy + Math.sin(angle) * R * 0.55);

    // Pushrod from roller up into dial indicator stem
    const stemBottom = dialY + dialR + 10;
    bInk.seg(cx, rollerCenterY - rRoll, cx, stemBottom);
    bInk.circle(cx, rollerCenterY, rRoll, 24);
    bInk.circle(cx, rollerCenterY, rRoll * 0.38, 12);
    bMid.cross(cx, rollerCenterY, 4);

    // Spring collar plate + helical compression spring to fixed guide seat
    const collarY = rollerCenterY - 26;
    bInk.seg(cx - 26, collarY, cx + 26, collarY);
    bInk.seg(cx - 26, collarY - 3, cx + 26, collarY - 3);
    const fixedSeatY = cy - R * 1.62;
    const coils = 7;
    for (let i = 0; i <= 48; i++) {
      const t = i / 48;
      const yy = collarY + (fixedSeatY - collarY) * t;
      const taper = Math.max(0.2, Math.min(1, Math.min(t, 1 - t) * 8));
      const xx = cx + Math.sin(t * coils * TAU) * 14 * taper;
      if (i === 0) bBrass.moveTo(xx, yy);
      else bBrass.lineTo(xx, yy);
    }
    bBrass.seg(cx - 22, fixedSeatY, cx + 22, fixedSeatY);

    // Dial needle driven by actual roller displacement (min centerY = highest lift)
    const maxLiftY = cy - R * 1.04;
    const minLiftY = cy - R * 0.58;
    const liftNorm = Math.max(0, Math.min(1, (maxLiftY - rollerCenterY) / (maxLiftY - minLiftY || 1)));
    const dialAngle = -Math.PI * 0.75 + liftNorm * Math.PI * 1.5;
    bAccent.seg(dialX, dialY, dialX + Math.cos(dialAngle) * dialR * 0.78, dialY + Math.sin(dialAngle) * dialR * 0.78);
    bAccent.circle(dialX, dialY, 3, 12);
    return liftNorm;
  }

  function drawCamBench(ctx: CanvasRenderingContext2D, s: MechanicalFrameState, p: Palette): void {
    const L = camLayout(s.width, s.height);
    // Cardioid heart cam: r(φ) = R*(0.62 + 0.38*cos φ) -> classic heart-shaped cam with cusp at φ=π
    const a1 = s.sec * (0.78 + s.energy * 0.5);
    const lift1 = drawSingleCamFollower(
      L.c1x,
      L.c1y,
      L.c1r,
      a1,
      L.dial1x,
      L.dial1y,
      L.dialR,
      (phi) => L.c1r * (0.66 + 0.34 * Math.cos(phi))
    );

    // Snail drop cam: Archimedean rise over 330°, rapid drop over last 30°
    const a2 = -s.sec * (0.82 + s.energy * 0.45);
    const lift2 = drawSingleCamFollower(
      L.c2x,
      L.c2y,
      L.c2r,
      a2,
      L.dial2x,
      L.dial2y,
      L.dialR,
      (phi) => {
        const u = ((phi % TAU) + TAU) % TAU / TAU;
        if (u < 0.92) return L.c2r * (0.56 + 0.46 * (u / 0.92));
        return L.c2r * (1.02 - 0.46 * ((u - 0.92) / 0.08));
      }
    );

    // Dual-cam comparative lift diagram s(θ) at bottom center: heart (blue) vs snail (brass)
    const gx = s.width * 0.36;
    const gy = s.height * 0.84;
    const gw = s.width * 0.28;
    const gh = s.height * 0.085;
    for (let i = 0; i <= 72; i++) {
      const u = i / 72;
      const phase = (u * 2 - a1 / TAU) % 1;
      const v = 0.5 + 0.4 * Math.cos(phase * TAU);
      const xx = gx + u * gw;
      const yy = gy + gh - 3 - v * (gh - 6);
      if (i === 0) bAccent.moveTo(xx, yy);
      else bAccent.lineTo(xx, yy);
    }
    for (let i = 0; i <= 72; i++) {
      const u = i / 72;
      const ph = (((u * 2 - a2 / TAU) % 1) + 1) % 1;
      const v = ph < 0.92 ? 0.14 + 0.74 * (ph / 0.92) : 0.88 - 0.74 * ((ph - 0.92) / 0.08);
      const xx = gx + u * gw;
      const yy = gy + gh - 3 - v * (gh - 6);
      if (i === 0) bBrass.moveTo(xx, yy);
      else bBrass.lineTo(xx, yy);
    }
    // Live cursor bars showing current follower positions
    bAccent.seg(gx + (a1 % TAU) / TAU * gw * 0.5, gy, gx + (a1 % TAU) / TAU * gw * 0.5, gy + gh);
    bAccent.cross(gx + lift1 * gw * 0.2, gy + gh * 0.5, 2.5);
    bBrass.cross(gx + gw * 0.88, gy + gh * (1 - lift2 * 0.8), 2.5);

    bInk.flush(ctx, p.ink, 1.1);
    bBrass.flush(ctx, p.brass, 1.1);
    bMid.flush(ctx, p.mid, 0.95);
    bAccent.flush(ctx, p.accent, 1.15);
  }

  // -------------------------------------------------------------------------
  // 3. 槽轮分度传动 — External Geneva Maltese crosses + synchronous timing belt
  // -------------------------------------------------------------------------
  function solveGeneva(timeSec: number, period: number, slots: number, centerDist: number) {
    const hb = Math.PI / slots;
    const cr = centerDist * Math.sin(hb);
    const step = TAU / slots;
    const engFrac = 1 / slots;
    const u = (((timeSec / period) % 1) + 1) % 1;
    const u0 = 0.5 - engFrac * 0.5;
    const u1 = 0.5 + engFrac * 0.5;

    let driverPsi: number;
    let slotRel: number;
    let engaged: boolean;
    if (u >= u0 && u <= u1) {
      const f = (u - u0) / (u1 - u0);
      driverPsi = -hb + f * 2 * hb;
      const pinPerp = cr * Math.sin(driverPsi);
      const pinAlong = cr * Math.cos(driverPsi);
      slotRel = Math.atan2(pinPerp, centerDist - pinAlong);
      engaged = true;
    } else if (u > u1) {
      const g = (u - u1) / (1 - u1);
      driverPsi = hb + g * (TAU - 2 * hb);
      slotRel = hb;
      engaged = false;
    } else {
      const g = u / u0;
      driverPsi = -TAU + hb + g * (TAU - 2 * hb);
      slotRel = -hb;
      engaged = false;
    }
    return { slotRel, driverPsi, engaged, cr, step, hb };
  }

  function drawGenevaStation(
    ctx: CanvasRenderingContext2D,
    gx: number,
    gy: number,
    dx: number,
    dy: number,
    slots: number,
    centerDist: number,
    timeSec: number,
    period: number,
    pulleyR: number
  ): void {
    const st = solveGeneva(timeSec, period, slots, centerDist);
    const axisDToG = Math.atan2(gy - dy, gx - dx);
    const axisGToD = axisDToG + Math.PI;
    const rot = axisGToD + st.slotRel;
    const step = st.step;
    const hb = st.hb;

    const cr = st.cr;
    // Exact external Geneva envelope:
    // Pin-to-G distance at slot entry = C*cos(hb); at deepest engagement = C - cr = C*(1 - sin(hb)).
    const slotOuterR = centerDist * Math.cos(hb) + 10;
    const slotInnerR = Math.max(20, centerDist * (1 - Math.sin(hb)) - 12);
    const slotHalfW = 4.4;

    // Precompute one canonical concave locking flank in wheel-local coordinates:
    // The flank sits on bisector angle step/2; its arc is centered at radius `centerDist` along that
    // bisector (where driver center D sits during dwell!) with radius rLockDisk such that the arc
    // passes EXACTLY through both adjacent slot outer mouth corners. -> 100% conjugate lock geometry!
    const mouthHalfAngle = Math.atan2(slotHalfW, slotOuterR);
    const localMouthA = mouthHalfAngle; // slot 0 upper mouth (+step direction)
    // In local frame relative to bisector midB = step/2, both endpoints symmetric at ±offset from midB
    const angleFromBisector = step * 0.5 - localMouthA;
    // Center F at (centerDist, 0) in bisector-aligned frame; points E± at radius rMouth, angle ±angleFromBisector:
    const rLockDisk = Math.hypot(
      centerDist - slotOuterR * Math.cos(angleFromBisector),
      slotOuterR * Math.sin(angleFromBisector)
    );

    // World-angle helper: rotate local bisector-frame point (along bisector X) into world given bisector angle bisA
    const projectBisector = (bisA: number, along: number, perp: number) => {
      const cb = Math.cos(bisA);
      const sb = Math.sin(bisA);
      return [gx + along * cb - perp * sb, gy + along * sb + perp * cb] as const;
    };

    for (let i = 0; i < slots; i++) {
      const a = rot + i * step;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      const nx = -uy;
      const ny = ux;

      // Radial slot: left wall -> rounded bottom -> right wall (open polyline, 3 clean strokes)
      bInk.seg(gx + ux * slotOuterR + nx * slotHalfW, gy + uy * slotOuterR + ny * slotHalfW, gx + ux * slotInnerR + nx * slotHalfW, gy + uy * slotInnerR + ny * slotHalfW);
      bInk.arcSegs(gx + ux * slotInnerR, gy + uy * slotInnerR, slotHalfW, a + Math.PI / 2, a + Math.PI * 1.5, 6);
      bInk.seg(gx + ux * slotInnerR - nx * slotHalfW, gy + uy * slotInnerR - ny * slotHalfW, gx + ux * slotOuterR - nx * slotHalfW, gy + uy * slotOuterR - ny * slotHalfW);

      // Concave locking flank for gap [a, a + step]: centered at F = G + centerDist * bisectorAngle
      const bisA = a + step * 0.5;
      const fLocalAlong = centerDist;
      // Endpoint angles from F to E± in bisector-aligned coordinates:
      const pStart = projectBisector(bisA, slotOuterR * Math.cos(angleFromBisector), -slotOuterR * Math.sin(angleFromBisector));
      const pEnd = projectBisector(bisA, slotOuterR * Math.cos(angleFromBisector), slotOuterR * Math.sin(angleFromBisector));
      const fcx = gx + fLocalAlong * Math.cos(bisA);
      const fcy = gy + fLocalAlong * Math.sin(bisA);
      const a0 = Math.atan2(pStart[1] - fcy, pStart[0] - fcx);
      const a1 = Math.atan2(pEnd[1] - fcy, pEnd[0] - fcx);
      let dA = a1 - a0;
      while (dA > Math.PI) dA -= TAU;
      while (dA < -Math.PI) dA += TAU;
      // Arc facing G (inner arc): ensure midpoint of arc lies closer to G than chord midpoint
      const midTestX = fcx + Math.cos(a0 + dA * 0.5) * rLockDisk - gx;
      const midTestY = fcy + Math.sin(a0 + dA * 0.5) * rLockDisk - gy;
      if (Math.hypot(midTestX, midTestY) > centerDist) dA = dA > 0 ? dA - TAU : dA + TAU;
      bInk.arcSegs(fcx, fcy, rLockDisk, a0, a0 + dA, 8);
      void pEnd;

      // Outer rim lip around slot mouth
      const lipHalf = mouthHalfAngle + 0.02;
      bMid.arcSegs(gx, gy, slotOuterR + 4, a - lipHalf, a + lipHalf, 2);
    }

    // Central hub + spokes
    bInk.circle(gx, gy, slotInnerR * 0.4, 20);
    bInk.circle(gx, gy, Math.max(5, slotInnerR * 0.16), 12);
    for (let i = 0; i < 4; i++) {
      const a = rot + (i / 4) * TAU + 0.3;
      bBrass.seg(gx + Math.cos(a) * slotInnerR * 0.4, gy + Math.sin(a) * slotInnerR * 0.4, gx + Math.cos(a) * (slotInnerR - slotHalfW - 5), gy + Math.sin(a) * (slotInnerR - slotHalfW - 5));
    }

    // Driver: locking disc of EXACT rLockDisk radius (nests into concave flank during dwell!)
    const pinWorld = axisDToG + st.driverPsi;
    const pinX = dx + Math.cos(pinWorld) * cr;
    const pinY = dy + Math.sin(pinWorld) * cr;

    bBrass.circle(dx, dy, pulleyR, 24);
    bMid.arcSegs(dx, dy, rLockDisk, pinWorld + 0.95, pinWorld + TAU - 0.95, 28);
    bInk.seg(dx, dy, pinX, pinY);
    bInk.circle(dx, dy, 5, 12);
    bAccent.circle(pinX, pinY, slotHalfW, 16);
    bAccent.circle(pinX, pinY, 2, 8);
  }

  function drawGeneva(ctx: CanvasRenderingContext2D, s: MechanicalFrameState, p: Palette): void {
    const L = genevaLayout(s.width, s.height);
    const period1 = 3.1 / (1 + s.energy * 0.4);
    const period2 = 2.2 / (1 + s.energy * 0.4);
    const rB1 = L.unit * 0.035;
    const rB2 = L.unit * 0.029;

    drawGenevaStation(ctx, L.g1x, L.g1y, L.d1x, L.d1y, 4, L.c1Dist, s.sec, period1, rB1);
    drawGenevaStation(ctx, L.g2x, L.g2y, L.d2x, L.d2y, 6, L.c2Dist, s.sec + 0.35, period2, rB2);

    bInk.flush(ctx, p.ink, 1.15);
    bBrass.flush(ctx, p.brass, 1.1);
    bMid.flush(ctx, p.mid, 0.95);
    bAccent.flush(ctx, p.accent, 1.1);
    clearBatches();

    // Synchronous timing belt (common external tangents — straight runs only, never cross pulleys)
    const dxB = L.d2x - L.d1x;
    const dyB = L.d2y - L.d1y;
    const distB = Math.hypot(dxB, dyB);
    const baseA = Math.atan2(dyB, dxB);
    const alpha = Math.acos((rB1 - rB2) / distB);
    const aT1 = baseA + alpha;
    const aT2 = baseA - alpha;

    const p1a = [L.d1x + Math.cos(aT1) * rB1, L.d1y + Math.sin(aT1) * rB1] as const;
    const p2a = [L.d2x + Math.cos(aT1) * rB2, L.d2y + Math.sin(aT1) * rB2] as const;
    const p1b = [L.d1x + Math.cos(aT2) * rB1, L.d1y + Math.sin(aT2) * rB1] as const;
    const p2b = [L.d2x + Math.cos(aT2) * rB2, L.d2y + Math.sin(aT2) * rB2] as const;

    bBrass.seg(p1a[0], p1a[1], p2a[0], p2a[1]);
    bBrass.seg(p2b[0], p2b[1], p1b[0], p1b[1]);

    const pitch = 10;
    const travel = ((s.sec * 40) % pitch + pitch) % pitch;
    const lenA = Math.hypot(p2a[0] - p1a[0], p2a[1] - p1a[1]);
    const nxA = Math.cos(aT1);
    const nyA = Math.sin(aT1);
    for (let d = travel; d < lenA; d += pitch) {
      const t = d / lenA;
      const bxT = p1a[0] + (p2a[0] - p1a[0]) * t;
      const byT = p1a[1] + (p2a[1] - p1a[1]) * t;
      bBrass.seg(bxT, byT, bxT + nxA * 3, byT + nyA * 3);
    }
    const lenB = Math.hypot(p1b[0] - p2b[0], p1b[1] - p2b[1]);
    const nxB = Math.cos(aT2);
    const nyB = Math.sin(aT2);
    for (let d = travel; d < lenB; d += pitch) {
      const t = d / lenB;
      const bxT = p2b[0] + (p1b[0] - p2b[0]) * t;
      const byT = p2b[1] + (p1b[1] - p2b[1]) * t;
      bBrass.seg(bxT, byT, bxT + nxB * 3, byT + nyB * 3);
    }
    bBrass.flush(ctx, p.brass, 1.05);

    ctx.save();
    ctx.setLineDash([4, 7]);
    ctx.strokeStyle = p.fine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(L.g1x, L.g1y);
    ctx.lineTo(L.g2x, L.g2y);
    ctx.stroke();
    ctx.restore();
  }

  // -------------------------------------------------------------------------
  // 4. 柔轮谐波传动 — Harmonic strain-wave gear (flexspline 98T, circular spline 100T)
  // -------------------------------------------------------------------------
  function drawHarmonic(ctx: CanvasRenderingContext2D, s: MechanicalFrameState, p: Palette): void {
    const { cx, cy, R, scopeX, scopeY, scopeW, scopeH } = harmonicLayout(s.width, s.height);
    const wgAngle = s.sec * (1.45 + s.energy * 0.85);
    const flexAngle = -wgAngle / 50;

    const meanR = R * 0.852;
    const ecc = R * 0.034;
    const samples = 168;
    for (let i = 0; i <= samples; i++) {
      const a = (i / samples) * TAU;
      const rel = a - wgAngle;
      const rr = meanR + ecc * Math.cos(2 * rel) + Math.cos(49 * rel) * (R * 0.0042);
      const x = cx + Math.cos(a) * rr;
      const y = cy + Math.sin(a) * rr;
      if (i === 0) bBrass.moveTo(x, y);
      else bBrass.lineTo(x, y);
    }
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU;
      const rr = meanR - R * 0.018 + ecc * Math.cos(2 * (a - wgAngle));
      if (i === 0) bBrass.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      else bBrass.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }

    for (const off of [0, Math.PI]) {
      const a = flexAngle + off;
      bAccent.seg(cx + Math.cos(a) * (meanR - R * 0.035), cy + Math.sin(a) * (meanR - R * 0.035), cx + Math.cos(a) * (meanR + ecc), cy + Math.sin(a) * (meanR + ecc));
    }

    // Elliptical Wave Generator plug rotating at wgAngle
    const wgRx = meanR - R * 0.078;
    const wgRy = meanR - R * 0.14;
    const cW = Math.cos(wgAngle);
    const sW = Math.sin(wgAngle);
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * TAU;
      const lx = Math.cos(a) * wgRx;
      const ly = Math.sin(a) * wgRy;
      const wx = cx + lx * cW - ly * sW;
      const wy = cy + lx * sW + ly * cW;
      if (i === 0) bInk.moveTo(wx, wy);
      else bInk.lineTo(wx, wy);
    }

    // Major axis indicator arrows rotating with wave generator (shows strain wave direction)
    for (const dir of [1, -1]) {
      const ax = cx + Math.cos(wgAngle) * wgRx * dir;
      const ay = cy + Math.sin(wgAngle) * wgRx * dir;
      bAccent.seg(cx + Math.cos(wgAngle) * R * 0.42 * dir, cy + Math.sin(wgAngle) * R * 0.42 * dir, ax, ay);
    }

    // Flexible ball bearing cage: 30 balls riding between plug & flexspline
    const cageAngle = wgAngle * 0.4;
    const aBall = meanR - R * 0.046;
    const bBall = meanR - R * 0.112;
    for (let i = 0; i < 30; i++) {
      const t = cageAngle + (i / 30) * TAU;
      const lx = Math.cos(t) * aBall;
      const ly = Math.sin(t) * bBall;
      const bxP = cx + lx * cW - ly * sW;
      const byP = cy + lx * sW + ly * cW;
      bMid.rect(bxP, byP, 3.1, 3.1, wgAngle + t);
    }

    // Elliptical wave generator 3-arm spider + inner bearing race (shows fast wg rotation clearly)
    bInk.circle(cx, cy, wgRx * 0.78, 36);
    for (let k = 0; k < 3; k++) {
      const a = wgAngle + (k / 3) * TAU;
      const ex = cx + Math.cos(a) * wgRx * 0.96;
      const ey = cy + Math.sin(a) * wgRx * 0.96;
      bInk.seg(cx + Math.cos(a) * R * 0.14, cy + Math.sin(a) * R * 0.14, ex, ey);
    }
    bInk.circle(cx, cy, R * 0.14, 24);
    bInk.circle(cx, cy, R * 0.07, 16);
    bAccent.seg(cx, cy, cx + Math.cos(wgAngle) * R * 0.34, cy + Math.sin(wgAngle) * R * 0.34);
    bBrass.seg(cx - Math.cos(flexAngle) * R * 0.26, cy - Math.sin(flexAngle) * R * 0.26, cx + Math.cos(flexAngle) * R * 0.26, cy + Math.sin(flexAngle) * R * 0.26);

    ctx.fillStyle = p.rubyFill;
    ctx.fillRect(cx - 2.5, cy - 2.5, 5, 5);

    for (let i = 0; i <= 96; i++) {
      const u = i / 96;
      const ph = u * TAU * 2 - wgAngle;
      const val = Math.cos(ph) * 0.78 + Math.cos(2 * ph) * 0.12;
      const xx = scopeX + u * scopeW;
      const yy = scopeY + scopeH * 0.5 - val * scopeH * 0.36;
      if (i === 0) bAccent.moveTo(xx, yy);
      else bAccent.lineTo(xx, yy);
    }
    for (let i = 0; i <= 64; i++) {
      const u = i / 64;
      const ph = u * TAU * 2 + flexAngle * 12;
      const xx = scopeX + u * scopeW;
      const yy = scopeY + scopeH * 0.5 - Math.sin(ph) * scopeH * 0.12;
      if (i === 0) bBrass.moveTo(xx, yy);
      else bBrass.lineTo(xx, yy);
    }

    bInk.flush(ctx, p.ink, 1.1);
    bBrass.flush(ctx, p.brass, 1.1);
    bMid.flush(ctx, p.mid, 0.95);
    bAccent.flush(ctx, p.accent, 1.15);
  }

  function draw(ctx: CanvasRenderingContext2D, scene: MechanicalSceneKind, s: MechanicalFrameState): void {
    clearBatches();
    const p = makePalette(s.isDark);
    ctx.clearRect(0, 0, s.width, s.height);
    const plate = getPlate(scene, s.width, s.height, s.isDark, p);
    if (plate) ctx.drawImage(plate, 0, 0, s.width, s.height);

    if (scene === "escapement-atelier") drawEscapement(ctx, s, p);
    else if (scene === "cam-follower") drawCamBench(ctx, s, p);
    else if (scene === "geneva-index") drawGeneva(ctx, s, p);
    else if (scene === "harmonic-wave") drawHarmonic(ctx, s, p);
  }

  return { draw };
}
