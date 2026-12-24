/**
 * Offscreen Canvas2D sprite cache & adaptive frame governor helpers.
 *
 * Pre-rendering soft radial glows, streak gradients, sakura petals, and Matrix
 * glyph atlases onto small offscreen canvases eliminates dozens of per-frame
 * `createRadialGradient` / `createLinearGradient` / `fillText` allocations that
 * stall Firefox, Safari, and software-rendered Canvas2D backends.
 */

export type GradientStop = readonly [offset: number, color: string];

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/**
 * Pre-renders a centered soft radial glow onto a small square offscreen canvas.
 * Blitting via `drawImage` is 10x-30x faster than creating a fresh radial gradient
 * inside a particle loop across Safari, Firefox, and software-composited browsers.
 */
export function createRadialGlowSprite(
  size: number,
  stops: readonly GradientStop[]
): HTMLCanvasElement | null {
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

/**
 * Pre-renders a vertical top-to-bottom linear gradient streak (for raindrops & cyber rain).
 */
export function createVerticalStreakSprite(
  width: number,
  height: number,
  stops: readonly GradientStop[]
): HTMLCanvasElement | null {
  const canvas = createOffscreenCanvas(width, height);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  for (const [offset, color] of stops) {
    grad.addColorStop(offset, color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

/**
 * Pre-renders a single Sakura petal with soft radial shading onto an offscreen canvas.
 */
export function createSakuraPetalSprite(size = 48): HTMLCanvasElement | null {
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  const half = size * 0.5;
  const s = half * 0.85;
  ctx.translate(half, half);

  const grad = ctx.createRadialGradient(0, -s * 0.2, 0.5, 0, 0, s);
  grad.addColorStop(0, "rgba(255, 236, 244, 1)");
  grad.addColorStop(0.62, "rgba(251, 113, 133, 0.78)");
  grad.addColorStop(1, "rgba(244, 114, 182, 0.22)");

  ctx.beginPath();
  ctx.moveTo(0, s * 0.55);
  ctx.bezierCurveTo(-s * 0.75, s * 0.15, -s * 0.65, -s * 0.65, -s * 0.12, -s * 0.52);
  ctx.lineTo(0, -s * 0.34);
  ctx.lineTo(s * 0.12, -s * 0.52);
  ctx.bezierCurveTo(s * 0.65, -s * 0.65, s * 0.75, s * 0.15, 0, s * 0.55);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  return canvas;
}

export type GlyphAtlas = {
  canvas: HTMLCanvasElement;
  cellW: number;
  cellH: number;
};

/**
 * Pre-renders a horizontal strip of monospace glyphs so Matrix rain can blit
 * glyphs with `drawImage` instead of calling `ctx.fillText` hundreds of times per frame.
 */
export function createGlyphAtlas(
  glyphs: string,
  color: string,
  font = "13px 'JetBrains Mono', ui-monospace, monospace",
  cellW = 16,
  cellH = 18
): GlyphAtlas | null {
  const canvas = createOffscreenCanvas(glyphs.length * cellW, cellH);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < glyphs.length; i++) {
    ctx.fillText(glyphs[i] ?? "1", i * cellW + cellW * 0.5, cellH * 0.52);
  }
  return { canvas, cellW, cellH };
}

export type MechanicalGearMetal = "brass" | "steel" | "rose-gold" | "gunmetal";

export type GearSpriteOptions = {
  /** Pitch radius in sprite pixels (sprite canvas is sized to fit outer teeth + small margin). */
  pitchRadius: number;
  /** Number of involute/trapezoidal teeth around circumference. */
  teeth: number;
  /** Tooth radial depth in pixels (defaults to ~1.8 * module). */
  toothDepth?: number | undefined;
  /** Number of cut-out spokes (0 for solid webbed plate). */
  spokes?: number | undefined;
  /** Metallic palette. */
  metal?: MechanicalGearMetal | undefined;
  /** Dark or light theme polarity for contrast & metallic sheen. */
  isDark: boolean;
  /** Whether to render a centered ruby jewel bearing. */
  rubyJewel?: boolean | undefined;
  /** Optional rim thickness ratio relative to pitchRadius (default 0.16). */
  rimRatio?: number | undefined;
};

export type GearSpriteAsset = {
  canvas: HTMLCanvasElement;
  /** Half-width / half-height in logical sprite pixels (center offset for drawImage). */
  halfSize: number;
  pitchRadius: number;
  teeth: number;
};

function getMetalPalette(metal: MechanicalGearMetal, isDark: boolean) {
  if (metal === "brass") {
    return isDark
      ? {
          hi: "#f7dfa0",
          mid: "#c99b43",
          lo: "#785319",
          stroke: "rgba(253, 232, 168, 0.72)",
          innerStroke: "rgba(69, 44, 10, 0.7)"
        }
      : {
          hi: "#d4a84e",
          mid: "#9e7226",
          lo: "#624312",
          stroke: "rgba(120, 81, 20, 0.72)",
          innerStroke: "rgba(74, 48, 10, 0.5)"
        };
  }
  if (metal === "rose-gold") {
    return isDark
      ? {
          hi: "#f8cfb8",
          mid: "#c98566",
          lo: "#7c4731",
          stroke: "rgba(254, 215, 195, 0.68)",
          innerStroke: "rgba(74, 38, 24, 0.68)"
        }
      : {
          hi: "#c9886b",
          mid: "#9c5e44",
          lo: "#643826",
          stroke: "rgba(120, 64, 44, 0.68)",
          innerStroke: "rgba(74, 38, 24, 0.45)"
        };
  }
  if (metal === "gunmetal") {
    return isDark
      ? {
          hi: "#94a3b8",
          mid: "#475569",
          lo: "#1e293b",
          stroke: "rgba(148, 163, 184, 0.65)",
          innerStroke: "rgba(15, 23, 42, 0.8)"
        }
      : {
          hi: "#94a3b8",
          mid: "#64748b",
          lo: "#334155",
          stroke: "rgba(51, 65, 85, 0.62)",
          innerStroke: "rgba(15, 23, 42, 0.45)"
        };
  }
  // steel
  return isDark
    ? {
        hi: "#e2e8f0",
        mid: "#94a3b8",
        lo: "#475569",
        stroke: "rgba(226, 232, 240, 0.7)",
        innerStroke: "rgba(30, 41, 59, 0.72)"
      }
    : {
        hi: "#cbd5e1",
        mid: "#74869c",
        lo: "#475569",
        stroke: "rgba(71, 85, 105, 0.66)",
        innerStroke: "rgba(30, 41, 59, 0.48)"
      };
}

/**
 * Draws a precision watchmaking ruby jewel bearing with gold chaton collar.
 */
function drawRubyJewel(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, isDark: boolean) {
  if (r < 1.5) return;
  // Gold chaton ring
  ctx.beginPath();
  ctx.arc(x, y, r * 1.28, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? "#d9b05b" : "#9c7025";
  ctx.fill();

  // Ruby jewel core
  const rg = ctx.createRadialGradient(x - r * 0.28, y - r * 0.28, r * 0.1, x, y, r);
  rg.addColorStop(0, isDark ? "#fda4af" : "#fb7185");
  rg.addColorStop(0.45, "#e11d48");
  rg.addColorStop(1, "#881337");
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = rg;
  ctx.fill();

  // Specular glint
  ctx.beginPath();
  ctx.arc(x - r * 0.3, y - r * 0.3, Math.max(0.8, r * 0.26), 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255, 255, 255, 0.82)";
  ctx.fill();
}

/**
 * Pre-renders a Swiss-horology mechanical gear (trapezoidal involute teeth, metallic sheen,
 * cut-out chamfered spokes, collar, and ruby bearing) ONCE onto an offscreen canvas.
 * Per-frame rendering only needs a single `drawImage`, keeping CPU/0-GPU cost near zero.
 */
export function createGearSprite(options: GearSpriteOptions): GearSpriteAsset | null {
  const pitchR = Math.max(10, options.pitchRadius);
  const teeth = Math.max(8, Math.round(options.teeth));
  const modulePx = (2 * pitchR) / teeth;
  const toothDepth = options.toothDepth ?? Math.max(3, Math.min(pitchR * 0.22, modulePx * 1.9));
  const addendum = toothDepth * 0.48;
  const dedendum = toothDepth * 0.52;
  const outerR = pitchR + addendum;
  const rootR = Math.max(4, pitchR - dedendum);
  const rimThickness = Math.max(3, pitchR * (options.rimRatio ?? 0.165));
  const innerRimR = Math.max(4, rootR - rimThickness);
  const hubR = Math.max(4.5, Math.min(innerRimR * 0.44, pitchR * 0.25));
  const spokes = options.spokes ?? 5;
  const palette = getMetalPalette(options.metal ?? "brass", options.isDark);

  const pad = 4;
  const halfSize = Math.ceil(outerR + pad);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);

  // 1. Gear outer silhouette (tooth centered at angle 0 for deterministic phase meshing)
  const step = (Math.PI * 2) / teeth;
  const rootHalf = step * 0.31;
  const tipHalf = step * 0.165;
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const a0 = a - rootHalf;
    const a1 = a - tipHalf;
    const a2 = a + tipHalf;
    const a3 = a + rootHalf;
    if (i === 0) {
      ctx.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    } else {
      ctx.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    }
    ctx.lineTo(Math.cos(a1) * outerR, Math.sin(a1) * outerR);
    ctx.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    ctx.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
  }
  ctx.closePath();

  const bodyGrad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  bodyGrad.addColorStop(0, palette.hi);
  bodyGrad.addColorStop(0.42, palette.mid);
  bodyGrad.addColorStop(0.76, palette.lo);
  bodyGrad.addColorStop(1, palette.hi);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // 2. Cut out skeleton sectors between spokes using destination-out
  if (spokes > 0 && innerRimR > hubR + 3.5) {
    const spokeStep = (Math.PI * 2) / spokes;
    const spokeHalfAng = Math.max(0.08, Math.min(0.22, (Math.PI / spokes) * 0.3));
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    for (let i = 0; i < spokes; i++) {
      const aStart = i * spokeStep + spokeHalfAng;
      const aEnd = (i + 1) * spokeStep - spokeHalfAng;
      if (aEnd <= aStart + 0.04) continue;
      ctx.beginPath();
      ctx.arc(0, 0, innerRimR, aStart, aEnd, false);
      ctx.arc(0, 0, hubR, aEnd, aStart, true);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Chamfer highlights along inner rim and spoke edges
    ctx.strokeStyle = palette.innerStroke;
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(0, 0, innerRimR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(0, 0, rootR - rimThickness * 0.35, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 3. Center hub collar + optional ruby jewel
  const hubGrad = ctx.createRadialGradient(-hubR * 0.25, -hubR * 0.25, 0, 0, 0, hubR);
  hubGrad.addColorStop(0, palette.hi);
  hubGrad.addColorStop(0.68, palette.mid);
  hubGrad.addColorStop(1, palette.lo);
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.fillStyle = hubGrad;
  ctx.fill();
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  if (options.rubyJewel !== false) {
    drawRubyJewel(ctx, 0, 0, Math.max(2.4, hubR * 0.42), options.isDark);
  } else {
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2, hubR * 0.32), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return { canvas, halfSize, pitchRadius: pitchR, teeth };
}

/**
 * Pre-renders an internal-toothed annular ring gear (planetary outer ring) onto an offscreen canvas.
 */
export function createAnnularGearSprite(options: {
  innerPitchRadius: number;
  teeth: number;
  ringWidth: number;
  metal?: MechanicalGearMetal | undefined;
  isDark: boolean;
}): GearSpriteAsset | null {
  const innerPitchR = Math.max(24, options.innerPitchRadius);
  const teeth = Math.max(16, Math.round(options.teeth));
  const modulePx = (2 * innerPitchR) / teeth;
  const toothDepth = Math.max(3, Math.min(innerPitchR * 0.12, modulePx * 1.8));
  const tipR = Math.max(10, innerPitchR - toothDepth * 0.46);
  const rootR = innerPitchR + toothDepth * 0.54;
  const outerR = rootR + Math.max(8, options.ringWidth);
  const palette = getMetalPalette(options.metal ?? "gunmetal", options.isDark);

  const halfSize = Math.ceil(outerR + 4);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);

  // Outer solid disc
  const grad = ctx.createLinearGradient(-outerR, -outerR, outerR, outerR);
  grad.addColorStop(0, palette.hi);
  grad.addColorStop(0.5, palette.mid);
  grad.addColorStop(1, palette.lo);
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // Cut out inner toothed cavity
  const step = (Math.PI * 2) / teeth;
  const rootHalf = step * 0.31;
  const tipHalf = step * 0.165;
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.beginPath();
  for (let i = 0; i < teeth; i++) {
    const a = i * step;
    const a0 = a - rootHalf;
    const a1 = a - tipHalf;
    const a2 = a + tipHalf;
    const a3 = a + rootHalf;
    if (i === 0) {
      ctx.moveTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    } else {
      ctx.lineTo(Math.cos(a0) * rootR, Math.sin(a0) * rootR);
    }
    ctx.lineTo(Math.cos(a1) * tipR, Math.sin(a1) * tipR);
    ctx.lineTo(Math.cos(a2) * tipR, Math.sin(a2) * tipR);
    ctx.lineTo(Math.cos(a3) * rootR, Math.sin(a3) * rootR);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Precision brushed ring grooves & perimeter rivets
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 0.5, 0, Math.PI * 2);
  ctx.stroke();

  const grooveR = rootR + (outerR - rootR) * 0.5;
  ctx.strokeStyle = palette.innerStroke;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.arc(0, 0, grooveR, 0, Math.PI * 2);
  ctx.stroke();

  // 12 decorative blued screws along outer ring
  const screwCount = 12;
  for (let i = 0; i < screwCount; i++) {
    const ang = (i / screwCount) * Math.PI * 2;
    const sx = Math.cos(ang) * grooveR;
    const sy = Math.sin(ang) * grooveR;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.5, options.ringWidth * 0.16), 0, Math.PI * 2);
    ctx.fillStyle = options.isDark ? "#60a5fa" : "#2563eb";
    ctx.fill();
  }

  return { canvas, halfSize, pitchRadius: innerPitchR, teeth };
}

/**
 * Pre-renders an oscillating Swiss balance wheel with gold rim, timing weights,
 * 3 slim spokes, and a coiled blued-steel hairspring onto an offscreen canvas.
 */
export function createBalanceWheelSprite(
  radius: number,
  isDark: boolean
): { canvas: HTMLCanvasElement; halfSize: number } | null {
  const r = Math.max(16, radius);
  const halfSize = Math.ceil(r + 6);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);
  const brass = getMetalPalette("brass", isDark);

  // Outer regulating rim
  const rimGrad = ctx.createLinearGradient(-r, -r, r, r);
  rimGrad.addColorStop(0, brass.hi);
  rimGrad.addColorStop(0.5, brass.mid);
  rimGrad.addColorStop(1, brass.lo);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = Math.max(3, r * 0.12);
  ctx.stroke();

  // 12 miniature gold inertia poise screws around rim
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const px = Math.cos(a) * (r + r * 0.06);
    const py = Math.sin(a) * (r + r * 0.06);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.2, r * 0.045), 0, Math.PI * 2);
    ctx.fillStyle = brass.hi;
    ctx.fill();
  }

  // 3 tapered balance spokes
  ctx.strokeStyle = brass.mid;
  ctx.lineWidth = Math.max(1.8, r * 0.065);
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * (r - r * 0.08), Math.sin(a) * (r - r * 0.08));
    ctx.stroke();
  }

  // Coiled blued-steel hairspring (Archimedean spiral)
  ctx.beginPath();
  const turns = 4.2;
  const maxSr = r * 0.56;
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    const sr = r * 0.14 + t * (maxSr - r * 0.14);
    const x = Math.cos(ang) * sr;
    const y = Math.sin(ang) * sr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = isDark ? "rgba(96, 165, 250, 0.85)" : "rgba(37, 99, 235, 0.78)";
  ctx.lineWidth = Math.max(1, r * 0.028);
  ctx.stroke();

  // Center shock-spring ruby jewel
  drawRubyJewel(ctx, 0, 0, Math.max(2.6, r * 0.14), isDark);

  return { canvas, halfSize };
}

/**
 * Pre-renders an open-worked 3-arm titanium tourbillon carriage sprite.
 */
export function createTourbillonCageSprite(
  radius: number,
  isDark: boolean
): { canvas: HTMLCanvasElement; halfSize: number } | null {
  const r = Math.max(24, radius);
  const halfSize = Math.ceil(r + 8);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);
  const steel = getMetalPalette("steel", isDark);
  const brass = getMetalPalette("brass", isDark);

  // Outer skeleton carriage ring
  const grad = ctx.createLinearGradient(-r, -r, r, r);
  grad.addColorStop(0, steel.hi);
  grad.addColorStop(0.5, steel.mid);
  grad.addColorStop(1, steel.lo);

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = grad;
  ctx.lineWidth = Math.max(2.6, r * 0.065);
  ctx.stroke();

  // Inner concentric chamfer ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
  ctx.strokeStyle = isDark ? "rgba(226, 232, 240, 0.32)" : "rgba(71, 85, 105, 0.3)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 3 sculpted flying-tourbillon bridge arms + blued pointer tip at 12 o'clock
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(r * 0.2, -r * 0.055);
    ctx.quadraticCurveTo(r * 0.56, -r * 0.11, r * 0.98, -r * 0.032);
    ctx.lineTo(r * 0.98, r * 0.032);
    ctx.quadraticCurveTo(r * 0.56, r * 0.11, r * 0.2, r * 0.055);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = steel.stroke;
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // Jewel screw at outer carriage node
    ctx.beginPath();
    ctx.arc(r * 0.9, 0, Math.max(2, r * 0.045), 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? (isDark ? "#60a5fa" : "#2563eb") : brass.hi;
    ctx.fill();

    // Small seconds arrow on primary arm
    if (i === 0) {
      ctx.beginPath();
      ctx.moveTo(r * 1.07, 0);
      ctx.lineTo(r * 0.96, -r * 0.045);
      ctx.lineTo(r * 0.96, r * 0.045);
      ctx.closePath();
      ctx.fillStyle = isDark ? "#60a5fa" : "#2563eb";
      ctx.fill();
    }
    ctx.restore();
  }

  // Center jewel cap
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = steel.stroke;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  drawRubyJewel(ctx, 0, 0, Math.max(3, r * 0.095), isDark);

  return { canvas, halfSize };
}

export type SkeletonClockStaticLayers = {
  bezel: HTMLCanvasElement;
  bridges: HTMLCanvasElement;
  halfSize: number;
  radius: number;
};

/**
 * Pre-renders the static Swiss Skeleton Horology dial bezel (guilloché, double gold bezel,
 * 60-minute track, Roman numerals XII..XI, blued bezel screws) and the curved rhodium
 * movement bridges onto two offscreen canvases ONCE per size/theme change.
 */
export function createSkeletonClockLayers(
  radius: number,
  isDark: boolean,
  hubs: {
    l1: { x: number; y: number };
    l2: { x: number; y: number };
    r1: { x: number; y: number };
    r2: { x: number; y: number };
    r3: { x: number; y: number };
    bal: { x: number; y: number };
  }
): SkeletonClockStaticLayers | null {
  const R = Math.max(80, Math.round(radius));
  const halfSize = Math.ceil(R * 1.08);
  const size = halfSize * 2;
  const bezel = createOffscreenCanvas(size, size);
  const bridges = createOffscreenCanvas(size, size);
  if (!bezel || !bridges) return null;
  const bCtx = bezel.getContext("2d");
  const mCtx = bridges.getContext("2d");
  if (!bCtx || !mCtx) return null;

  const brass = getMetalPalette("brass", isDark);
  const steel = getMetalPalette("steel", isDark);
  const screwBlue = isDark ? "#60a5fa" : "#2563eb";

  // --- LAYER 1: Bezel, guilloché dial plate, 60-tick railway & Roman numerals ---
  bCtx.translate(halfSize, halfSize);

  // Subtle recessed dial plate (soft translucent vignette so main canvas tint shines through)
  const plateGrad = bCtx.createRadialGradient(0, -R * 0.12, R * 0.05, 0, 0, R);
  if (isDark) {
    plateGrad.addColorStop(0, "rgba(18, 25, 40, 0.34)");
    plateGrad.addColorStop(0.75, "rgba(10, 15, 28, 0.44)");
    plateGrad.addColorStop(1, "rgba(6, 10, 18, 0.56)");
  } else {
    plateGrad.addColorStop(0, "rgba(255, 252, 244, 0.24)");
    plateGrad.addColorStop(0.75, "rgba(236, 229, 214, 0.32)");
    plateGrad.addColorStop(1, "rgba(210, 200, 182, 0.42)");
  }
  bCtx.beginPath();
  bCtx.arc(0, 0, R * 1.01, 0, Math.PI * 2);
  bCtx.fillStyle = plateGrad;
  bCtx.fill();

  // Concentric guilloché rings
  bCtx.strokeStyle = isDark ? "rgba(226, 198, 130, 0.065)" : "rgba(120, 86, 30, 0.075)";
  bCtx.lineWidth = 0.7;
  for (let rr = R * 0.16; rr < R * 0.82; rr += Math.max(8, R * 0.055)) {
    bCtx.beginPath();
    bCtx.arc(0, 0, rr, 0, Math.PI * 2);
    bCtx.stroke();
  }

  // Outer brushed steel case ring
  const caseGrad = bCtx.createLinearGradient(-R, -R, R, R);
  caseGrad.addColorStop(0, steel.hi);
  caseGrad.addColorStop(0.45, steel.mid);
  caseGrad.addColorStop(1, steel.lo);
  bCtx.beginPath();
  bCtx.arc(0, 0, R * 1.02, 0, Math.PI * 2);
  bCtx.strokeStyle = caseGrad;
  bCtx.lineWidth = Math.max(2, R * 0.016);
  bCtx.stroke();

  // Inner double gold bezel rings
  const bezelGrad = bCtx.createLinearGradient(-R, -R, R, R);
  bezelGrad.addColorStop(0, brass.hi);
  bezelGrad.addColorStop(0.5, brass.mid);
  bezelGrad.addColorStop(1, brass.lo);
  bCtx.beginPath();
  bCtx.arc(0, 0, R * 0.96, 0, Math.PI * 2);
  bCtx.strokeStyle = bezelGrad;
  bCtx.lineWidth = Math.max(1.8, R * 0.013);
  bCtx.stroke();

  bCtx.beginPath();
  bCtx.arc(0, 0, R * 0.82, 0, Math.PI * 2);
  bCtx.strokeStyle = isDark ? "rgba(230, 195, 115, 0.45)" : "rgba(138, 98, 32, 0.42)";
  bCtx.lineWidth = Math.max(1, R * 0.005);
  bCtx.stroke();

  // 12 blued perimeter screws between outer case and gold bezel
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * Math.PI * 2 - Math.PI / 2;
    bCtx.beginPath();
    bCtx.arc(Math.cos(a) * R * 0.99, Math.sin(a) * R * 0.99, Math.max(1.4, R * 0.009), 0, Math.PI * 2);
    bCtx.fillStyle = screwBlue;
    bCtx.fill();
  }

  // 60-minute precision tick track
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    const r0 = R * (major ? 0.922 : 0.935);
    const r1 = R * 0.953;
    bCtx.beginPath();
    bCtx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    bCtx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    bCtx.strokeStyle = major
      ? isDark
        ? "rgba(247, 223, 160, 0.82)"
        : "rgba(120, 81, 20, 0.78)"
      : isDark
        ? "rgba(230, 195, 115, 0.42)"
        : "rgba(120, 81, 20, 0.36)";
    bCtx.lineWidth = major ? Math.max(1.2, R * 0.006) : Math.max(0.7, R * 0.003);
    bCtx.stroke();
  }

  // Classic Roman numerals (watchmaker's IIII at 4 o'clock)
  const romans = ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  const numeralSize = Math.max(10, Math.round(R * 0.068));
  bCtx.font = `600 ${numeralSize}px Georgia, 'Times New Roman', serif`;
  bCtx.textAlign = "center";
  bCtx.textBaseline = "middle";
  bCtx.fillStyle = isDark ? "rgba(247, 223, 160, 0.88)" : "rgba(104, 68, 16, 0.84)";
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const nr = R * 0.875;
    bCtx.fillText(romans[i]!, Math.cos(a) * nr, Math.sin(a) * nr);
  }

  // Horology micro-inscriptions at 12 and 6 o'clock
  const brandSize = Math.max(8, Math.round(R * 0.044));
  bCtx.font = `500 ${brandSize}px Georgia, 'Times New Roman', serif`;
  bCtx.fillStyle = isDark ? "rgba(235, 205, 134, 0.62)" : "rgba(120, 81, 20, 0.56)";
  bCtx.fillText("O M N I", 0, -R * 0.46);
  const subSize = Math.max(6, Math.round(R * 0.022));
  bCtx.font = `500 ${subSize}px 'JetBrains Mono', ui-monospace, monospace`;
  bCtx.fillStyle = isDark ? "rgba(203, 213, 225, 0.45)" : "rgba(71, 85, 105, 0.48)";
  bCtx.fillText("CHRONO · CALIBRE", 0, -R * 0.39);
  bCtx.fillText("SKELETON", 0, R * 0.43);

  // --- LAYER 2: Sculpted curved rhodium/gunmetal skeleton bridges + blued screws + ruby caps ---
  mCtx.translate(halfSize, halfSize);

  const drawBridgeStroke = (
    points: Array<{ x: number; y: number }>,
    width: number,
    screwPoints: Array<{ x: number; y: number }>,
    jewelPoints: Array<{ x: number; y: number }>
  ) => {
    if (points.length < 2) return;
    const tracePath = () => {
      mCtx.beginPath();
      mCtx.moveTo(points[0]!.x, points[0]!.y);
      if (points.length === 2) {
        mCtx.lineTo(points[1]!.x, points[1]!.y);
      } else if (points.length === 3) {
        mCtx.quadraticCurveTo(points[1]!.x, points[1]!.y, points[2]!.x, points[2]!.y);
      } else {
        for (let i = 1; i < points.length - 1; i++) {
          const xc = (points[i]!.x + points[i + 1]!.x) * 0.5;
          const yc = (points[i]!.y + points[i + 1]!.y) * 0.5;
          mCtx.quadraticCurveTo(points[i]!.x, points[i]!.y, xc, yc);
        }
        const last = points[points.length - 1]!;
        mCtx.lineTo(last.x, last.y);
      }
    };

    // Beveled dark under-edge
    mCtx.lineCap = "round";
    mCtx.lineJoin = "round";
    tracePath();
    mCtx.strokeStyle = isDark ? "rgba(15, 23, 42, 0.72)" : "rgba(30, 41, 59, 0.38)";
    mCtx.lineWidth = width + 3;
    mCtx.stroke();

    // Rhodium bridge body
    const bGrad = mCtx.createLinearGradient(-R, -R, R, R);
    bGrad.addColorStop(0, steel.hi);
    bGrad.addColorStop(0.5, steel.mid);
    bGrad.addColorStop(1, steel.lo);
    tracePath();
    mCtx.strokeStyle = bGrad;
    mCtx.lineWidth = width;
    mCtx.stroke();

    // Fine bevel highlight centerline
    tracePath();
    mCtx.strokeStyle = isDark ? "rgba(241, 245, 249, 0.32)" : "rgba(255, 255, 255, 0.45)";
    mCtx.lineWidth = Math.max(1, width * 0.16);
    mCtx.stroke();

    // Blued screws
    for (const sp of screwPoints) {
      mCtx.beginPath();
      mCtx.arc(sp.x, sp.y, Math.max(2, width * 0.24), 0, Math.PI * 2);
      mCtx.fillStyle = screwBlue;
      mCtx.fill();
      mCtx.strokeStyle = isDark ? "rgba(15, 23, 42, 0.7)" : "rgba(255, 255, 255, 0.65)";
      mCtx.lineWidth = 0.7;
      mCtx.stroke();
    }

    // Ruby bearing caps at gear axles
    for (const jp of jewelPoints) {
      drawRubyJewel(mCtx, jp.x, jp.y, Math.max(3, width * 0.34), isDark);
    }
  };

  const bw = Math.max(8, R * 0.056);

  // Bridge 1: 9:30 bezel to L1 mainspring hub
  drawBridgeStroke(
    [
      { x: -R * 0.8, y: -R * 0.27 },
      { x: -R * 0.65, y: -R * 0.26 },
      { x: hubs.l1.x, y: hubs.l1.y }
    ],
    bw,
    [{ x: -R * 0.72, y: -R * 0.265 }],
    [hubs.l1]
  );

  // Bridge 2: 8:15 bezel to L2 pinion hub
  drawBridgeStroke(
    [
      { x: -R * 0.81, y: R * 0.24 },
      { x: hubs.l2.x, y: hubs.l2.y }
    ],
    bw * 0.76,
    [{ x: -R * 0.76, y: R * 0.23 }],
    [hubs.l2]
  );

  // Bridge 3: Sweeping right train bridge R1 -> R2 -> R3
  drawBridgeStroke(
    [
      hubs.r1,
      { x: hubs.r1.x + (hubs.r2.x - hubs.r1.x) * 0.65, y: hubs.r1.y + (hubs.r2.y - hubs.r1.y) * 0.25 },
      hubs.r2,
      hubs.r3
    ],
    bw * 0.88,
    [
      { x: (hubs.r1.x + hubs.r2.x) * 0.54, y: (hubs.r1.y + hubs.r2.y) * 0.4 },
      { x: (hubs.r2.x + hubs.r3.x) * 0.52, y: (hubs.r2.y + hubs.r3.y) * 0.52 }
    ],
    [hubs.r1, hubs.r2, hubs.r3]
  );

  // Bridge 4: Balance cock cradling the 5 o'clock balance wheel
  drawBridgeStroke(
    [
      { x: hubs.bal.x - R * 0.22, y: hubs.bal.y + R * 0.16 },
      { x: hubs.bal.x - R * 0.08, y: hubs.bal.y + R * 0.08 },
      hubs.bal
    ],
    bw * 0.74,
    [{ x: hubs.bal.x - R * 0.17, y: hubs.bal.y + R * 0.13 }],
    [hubs.bal]
  );

  return { bezel, bridges, halfSize, radius: R };
}

/**
 * Pre-renders the static outer vernier scale plate & twin bridge mounts for `tourbillon-cage`.
 */
export function createTourbillonDialSprite(
  radius: number,
  isDark: boolean
): { canvas: HTMLCanvasElement; halfSize: number; radius: number } | null {
  const R = Math.max(72, Math.round(radius));
  const halfSize = Math.ceil(R * 1.08);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);
  const steel = getMetalPalette("steel", isDark);
  const brass = getMetalPalette("brass", isDark);

  // Subtle recessed architectural ring field
  const plateGrad = ctx.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
  if (isDark) {
    plateGrad.addColorStop(0, "rgba(15, 23, 42, 0.18)");
    plateGrad.addColorStop(0.7, "rgba(15, 23, 42, 0.34)");
    plateGrad.addColorStop(1, "rgba(8, 13, 24, 0.05)");
  } else {
    plateGrad.addColorStop(0, "rgba(248, 250, 252, 0.16)");
    plateGrad.addColorStop(0.7, "rgba(226, 232, 240, 0.28)");
    plateGrad.addColorStop(1, "rgba(226, 232, 240, 0.04)");
  }
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fillStyle = plateGrad;
  ctx.fill();

  // Outer vernier track rings
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.94, 0, Math.PI * 2);
  ctx.strokeStyle = steel.stroke;
  ctx.lineWidth = Math.max(1.5, R * 0.01);
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, R * 0.84, 0, Math.PI * 2);
  ctx.strokeStyle = isDark ? "rgba(203, 213, 225, 0.28)" : "rgba(71, 85, 105, 0.28)";
  ctx.lineWidth = 1;
  ctx.stroke();

  // 60-second precision vernier ticks
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    const r0 = R * (major ? 0.845 : 0.885);
    const r1 = R * 0.935;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.strokeStyle = major ? brass.hi : isDark ? "rgba(148, 163, 184, 0.45)" : "rgba(71, 85, 105, 0.42)";
    ctx.lineWidth = major ? Math.max(1.2, R * 0.0065) : Math.max(0.7, R * 0.003);
    ctx.stroke();
  }

  // Cardinal degree numerals (60, 15, 30, 45)
  const labels = [
    { text: "60", a: -Math.PI / 2 },
    { text: "15", a: 0 },
    { text: "30", a: Math.PI / 2 },
    { text: "45", a: Math.PI }
  ];
  const fontSize = Math.max(8, Math.round(R * 0.052));
  ctx.font = `600 ${fontSize}px 'JetBrains Mono', ui-monospace, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = isDark ? "rgba(226, 232, 240, 0.65)" : "rgba(51, 65, 85, 0.65)";
  for (const lbl of labels) {
    ctx.fillText(lbl.text, Math.cos(lbl.a) * R * 0.77, Math.sin(lbl.a) * R * 0.77);
  }

  // Horizontal skeleton suspension bridge across 9 o'clock - 3 o'clock
  const bridgeGrad = ctx.createLinearGradient(-R, 0, R, 0);
  bridgeGrad.addColorStop(0, steel.lo);
  bridgeGrad.addColorStop(0.5, steel.hi);
  bridgeGrad.addColorStop(1, steel.lo);
  ctx.beginPath();
  ctx.moveTo(-R * 0.92, -R * 0.032);
  ctx.lineTo(-R * 0.46, -R * 0.02);
  ctx.lineTo(-R * 0.46, R * 0.02);
  ctx.lineTo(-R * 0.92, R * 0.032);
  ctx.closePath();
  ctx.moveTo(R * 0.92, -R * 0.032);
  ctx.lineTo(R * 0.46, -R * 0.02);
  ctx.lineTo(R * 0.46, R * 0.02);
  ctx.lineTo(R * 0.92, R * 0.032);
  ctx.closePath();
  ctx.fillStyle = bridgeGrad;
  ctx.fill();

  // Blued screws on suspension anchors
  const screwBlue = isDark ? "#60a5fa" : "#2563eb";
  for (const sx of [-R * 0.88, R * 0.88]) {
    ctx.beginPath();
    ctx.arc(sx, 0, Math.max(2, R * 0.018), 0, Math.PI * 2);
    ctx.fillStyle = screwBlue;
    ctx.fill();
  }

  return { canvas, halfSize, radius: R };
}

/**
 * Computes a pixel-budgeted backing store scale for a full-viewport ambient canvas.
 * Prevents 2K/4K/Retina displays from clearing and uploading 5M+ pixels per frame.
 */
export function computeAmbientRenderScale(
  width: number,
  height: number,
  devicePixelRatio: number,
  maxDpr: number,
  maxPixels: number
): number {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const baseDpr = Math.min(Math.max(1, devicePixelRatio || 1), maxDpr);
  const budgetScale = Math.sqrt(maxPixels / (safeW * safeH));
  return Math.max(0.5, Math.min(baseDpr, budgetScale));
}

export type PerfTier = "normal" | "reduced" | "eco";

let cachedSoftwareRenderer: boolean | null = null;

/**
 * Detects pure-CPU / software-composited browsers (e.g. Chrome SwiftShader / Linux
 * without GPU acceleration / disabled hardware compositing) immediately on Frame 0
 * so we can skip expensive CPU `backdrop-filter` blurs and downscale Canvas fill rate
 * right away instead of lagging through a warmup period.
 */
export function detectSoftwareRenderer(): boolean {
  if (cachedSoftwareRenderer !== null) return cachedSoftwareRenderer;
  if (typeof window === "undefined" || typeof document === "undefined") {
    cachedSoftwareRenderer = false;
    return false;
  }
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/jsdom/i.test(ua)) {
    cachedSoftwareRenderer = false;
    return false;
  }
  try {
    const probe = document.createElement("canvas");
    probe.width = 1;
    probe.height = 1;
    const gl =
      probe.getContext("webgl", { failIfMajorPerformanceCaveat: true }) ||
      probe.getContext("experimental-webgl", { failIfMajorPerformanceCaveat: true });
    if (!gl) {
      cachedSoftwareRenderer = true;
      return true;
    }
    const webgl = gl as WebGLRenderingContext;
    const debugInfo = webgl.getExtension("WEBGL_debug_renderer_info");
    if (debugInfo) {
      const renderer = String(webgl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || "");
      if (/swiftshader|llvmpipe|softpipe|software|basic render driver|subzero/i.test(renderer)) {
        webgl.getExtension("WEBGL_lose_context")?.loseContext();
        cachedSoftwareRenderer = true;
        return true;
      }
    }
    webgl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    cachedSoftwareRenderer = false;
    return false;
  }
  cachedSoftwareRenderer = false;
  return false;
}

/**
 * Adaptive frame-rate & quality governor for ambient canvas scenes.
 *
 * - Default ("normal"): VSync-aligned ~60fps (13.5ms gate hits every VSync on 60Hz,
 *   every 2nd VSync on 120Hz/144Hz — zero 20fps beat-frequency judder).
 * - Software-rendered browsers (`softwareRenderer: true`): start immediately in
 *   "eco" tier (Frame 0 `data-omni-perf-tier="eco"` disables CPU backdrop-filter,
 *   35% pixel budget, clean 30fps -> backs off to 20fps if CPU still struggles).
 * - Hardware browsers under sustained load degrade cleanly: "normal" -> "reduced" -> "eco".
 */
export class AmbientPerformanceGovernor {
  tier: PerfTier = "normal";
  private ecoBackoff = false;
  private slowStreak = 0;
  private fastStreak = 0;
  private emaFrameMs = 16.7;
  private emaDrawMs = 1;

  constructor(options?: { softwareRenderer?: boolean | undefined }) {
    if (options?.softwareRenderer) {
      this.tier = "eco";
    }
  }

  get frameIntervalMs(): number {
    if (this.tier === "normal") return 13.5;
    if (this.tier === "reduced") return 29;
    return this.ecoBackoff ? 48 : 29;
  }

  get pixelBudgetMultiplier(): number {
    if (this.tier === "normal") return 1;
    if (this.tier === "reduced") return 0.6;
    return this.ecoBackoff ? 0.25 : 0.35;
  }

  /**
   * Feeds a measured frame into the governor and returns true if the tier or budget changed.
   */
  recordFrame(rafDeltaMs: number, drawCostMs: number): boolean {
    // Ignore tab switches or huge pauses (> 250ms)
    if (rafDeltaMs <= 0 || rafDeltaMs > 250) return false;

    this.emaFrameMs = this.emaFrameMs * 0.8 + rafDeltaMs * 0.2;
    this.emaDrawMs = this.emaDrawMs * 0.8 + drawCostMs * 0.2;

    if (this.tier === "normal") {
      if (this.emaFrameMs > 24 || this.emaDrawMs > 8) {
        this.slowStreak += 1;
        this.fastStreak = 0;
        if (this.slowStreak >= 12) {
          this.tier = "reduced";
          this.slowStreak = 0;
          return true;
        }
      } else {
        this.slowStreak = Math.max(0, this.slowStreak - 1);
      }
      return false;
    }

    if (this.tier === "reduced") {
      if (this.emaFrameMs > 36 || this.emaDrawMs > 10) {
        this.slowStreak += 1;
        this.fastStreak = 0;
        if (this.slowStreak >= 10) {
          this.tier = "eco";
          this.slowStreak = 0;
          return true;
        }
      } else if (this.emaFrameMs < 20 && this.emaDrawMs < 3) {
        // Recover back to normal only when real VSync tick cadence & draw cost are both fast.
        this.fastStreak += 1;
        this.slowStreak = 0;
        if (this.fastStreak >= 120) {
          this.tier = "normal";
          this.fastStreak = 0;
          return true;
        }
      } else {
        this.slowStreak = Math.max(0, this.slowStreak - 1);
        this.fastStreak = 0;
      }
      return false;
    }

    // In "eco" tier, back off from 30fps -> 20fps + lower pixel budget if CPU still struggles.
    if (!this.ecoBackoff && (this.emaFrameMs > 42 || this.emaDrawMs > 12)) {
      this.slowStreak += 1;
      if (this.slowStreak >= 10) {
        this.ecoBackoff = true;
        this.slowStreak = 0;
        return true;
      }
    } else if (!this.ecoBackoff) {
      this.slowStreak = Math.max(0, this.slowStreak - 1);
    }
    return false;
  }
}
