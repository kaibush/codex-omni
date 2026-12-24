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
  /** Whether to draw a subtle accent pivot ring. */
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

function getEtchedPalette(metal: MechanicalGearMetal, isDark: boolean) {
  if (metal === "brass") {
    return isDark
      ? {
          stroke: "rgba(218, 186, 122, 0.72)",
          subStroke: "rgba(218, 186, 122, 0.32)",
          fill: "rgba(218, 186, 122, 0.065)",
          accent: "rgba(244, 212, 146, 0.78)"
        }
      : {
          stroke: "rgba(130, 98, 46, 0.62)",
          subStroke: "rgba(130, 98, 46, 0.26)",
          fill: "rgba(130, 98, 46, 0.045)",
          accent: "rgba(154, 112, 42, 0.72)"
        };
  }
  if (metal === "rose-gold") {
    return isDark
      ? {
          stroke: "rgba(212, 158, 138, 0.66)",
          subStroke: "rgba(212, 158, 138, 0.28)",
          fill: "rgba(212, 158, 138, 0.055)",
          accent: "rgba(235, 180, 160, 0.72)"
        }
      : {
          stroke: "rgba(138, 92, 76, 0.56)",
          subStroke: "rgba(138, 92, 76, 0.24)",
          fill: "rgba(138, 92, 76, 0.04)",
          accent: "rgba(156, 98, 78, 0.68)"
        };
  }
  if (metal === "gunmetal") {
    return isDark
      ? {
          stroke: "rgba(148, 163, 184, 0.64)",
          subStroke: "rgba(148, 163, 184, 0.28)",
          fill: "rgba(148, 163, 184, 0.05)",
          accent: "rgba(96, 165, 250, 0.68)"
        }
      : {
          stroke: "rgba(71, 85, 105, 0.54)",
          subStroke: "rgba(71, 85, 105, 0.22)",
          fill: "rgba(71, 85, 105, 0.038)",
          accent: "rgba(37, 99, 235, 0.58)"
        };
  }
  // steel
  return isDark
    ? {
        stroke: "rgba(186, 200, 218, 0.66)",
        subStroke: "rgba(186, 200, 218, 0.28)",
        fill: "rgba(186, 200, 218, 0.055)",
        accent: "rgba(96, 165, 250, 0.72)"
      }
    : {
        stroke: "rgba(71, 85, 105, 0.58)",
        subStroke: "rgba(71, 85, 105, 0.24)",
        fill: "rgba(71, 85, 105, 0.04)",
        accent: "rgba(37, 99, 235, 0.62)"
      };
}

/**
 * Pre-renders an architectural etched-drafting mechanical gear (crisp hairline involute teeth,
 * faint translucent wash, dashed pitch circle, slim skeleton spokes, and minimalist pivot ring)
 * ONCE onto an offscreen canvas. Designed to stay whisper-quiet behind conversation text and
 * blit in < 0.05ms even on pure-CPU software-rendered browsers.
 */
export function createGearSprite(options: GearSpriteOptions): GearSpriteAsset | null {
  const pitchR = Math.max(10, options.pitchRadius);
  const teeth = Math.max(8, Math.round(options.teeth));
  const modulePx = (2 * pitchR) / teeth;
  const toothDepth = options.toothDepth ?? Math.max(2.6, Math.min(pitchR * 0.18, modulePx * 1.7));
  const addendum = toothDepth * 0.46;
  const dedendum = toothDepth * 0.54;
  const outerR = pitchR + addendum;
  const rootR = Math.max(4, pitchR - dedendum);
  const rimThickness = Math.max(2.5, pitchR * (options.rimRatio ?? 0.14));
  const innerRimR = Math.max(4, rootR - rimThickness);
  const hubR = Math.max(4, Math.min(innerRimR * 0.36, pitchR * 0.2));
  const spokes = options.spokes ?? 5;
  const palette = getEtchedPalette(options.metal ?? "steel", options.isDark);

  const pad = 4;
  const halfSize = Math.ceil(outerR + pad);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);

  // 1. Etched outer gear tooth contour (tooth centered at angle 0 for deterministic meshing)
  const step = (Math.PI * 2) / teeth;
  const rootHalf = step * 0.31;
  const tipHalf = step * 0.16;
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
  ctx.fillStyle = palette.fill;
  ctx.fill();
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  // 2. Cut out open interior between rim and hub so only an airy skeleton ring stays
  if (spokes > 0 && innerRimR > hubR + 3.5) {
    const spokeStep = (Math.PI * 2) / spokes;
    const spokeHalfAng = Math.max(0.055, Math.min(0.14, (Math.PI / spokes) * 0.18));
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

    // Crisp hairline inner rim & spoke bevels
    ctx.strokeStyle = palette.stroke;
    ctx.lineWidth = 0.85;
    for (let i = 0; i < spokes; i++) {
      const aStart = i * spokeStep + spokeHalfAng;
      const aEnd = (i + 1) * spokeStep - spokeHalfAng;
      if (aEnd <= aStart + 0.04) continue;
      ctx.beginPath();
      ctx.arc(0, 0, innerRimR, aStart, aEnd, false);
      ctx.arc(0, 0, hubR, aEnd, aStart, true);
      ctx.closePath();
      ctx.stroke();
    }
  }

  // 3. Technical drafting dashed pitch circle
  ctx.save();
  ctx.setLineDash([3, 4]);
  ctx.strokeStyle = palette.subStroke;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, 0, pitchR, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // 4. Minimalist precision hub collar + center crosshair
  ctx.beginPath();
  ctx.arc(0, 0, hubR, 0, Math.PI * 2);
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  const boreR = Math.max(2, hubR * 0.42);
  ctx.beginPath();
  ctx.arc(0, 0, boreR, 0, Math.PI * 2);
  ctx.strokeStyle = options.rubyJewel === false ? palette.subStroke : palette.accent;
  ctx.lineWidth = 1;
  ctx.stroke();

  const cross = Math.min(hubR * 0.72, 6);
  ctx.strokeStyle = palette.subStroke;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(-cross, 0);
  ctx.lineTo(cross, 0);
  ctx.moveTo(0, -cross);
  ctx.lineTo(0, cross);
  ctx.stroke();

  return { canvas, halfSize, pitchRadius: pitchR, teeth };
}

/**
 * Pre-renders an architectural etched internal-toothed annular ring gear onto an offscreen canvas.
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
  const toothDepth = Math.max(2.6, Math.min(innerPitchR * 0.1, modulePx * 1.65));
  const tipR = Math.max(10, innerPitchR - toothDepth * 0.45);
  const rootR = innerPitchR + toothDepth * 0.55;
  const outerR = rootR + Math.max(7, options.ringWidth);
  const palette = getEtchedPalette(options.metal ?? "gunmetal", options.isDark);

  const halfSize = Math.ceil(outerR + 4);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);

  // Faint translucent ring fill
  ctx.beginPath();
  ctx.arc(0, 0, outerR, 0, Math.PI * 2);
  ctx.fillStyle = palette.fill;
  ctx.fill();

  // Trace inner toothed cavity
  const step = (Math.PI * 2) / teeth;
  const rootHalf = step * 0.31;
  const tipHalf = step * 0.16;
  const traceInnerTeeth = () => {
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
  };

  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  traceInnerTeeth();
  ctx.fill();
  ctx.restore();

  // Crisp inner toothed contour + outer blueprint rings
  traceInnerTeeth();
  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 0.95;
  ctx.stroke();

  ctx.strokeStyle = palette.stroke;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, outerR - 0.5, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle vernier degree ticks around ring body
  const tickR0 = rootR + (outerR - rootR) * 0.28;
  const tickR1 = rootR + (outerR - rootR) * 0.76;
  ctx.strokeStyle = palette.subStroke;
  ctx.lineWidth = 0.7;
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    const major = i % 3 === 0;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * tickR0, Math.sin(a) * tickR0);
    ctx.lineTo(Math.cos(a) * (major ? tickR1 : (tickR0 + tickR1) * 0.55), Math.sin(a) * (major ? tickR1 : (tickR0 + tickR1) * 0.55));
    ctx.stroke();
  }

  return { canvas, halfSize, pitchRadius: innerPitchR, teeth };
}

/**
 * Pre-renders an ultra-fine hairline balance wheel & coiled hairspring onto an offscreen canvas.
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
  const metal = getEtchedPalette("brass", isDark);
  const steel = getEtchedPalette("steel", isDark);

  // Double hairline regulating rim
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = metal.stroke;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, r * 0.91, 0, Math.PI * 2);
  ctx.strokeStyle = metal.subStroke;
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // 12 micro inertia tick notches around rim
  ctx.strokeStyle = metal.stroke;
  ctx.lineWidth = 0.85;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r * 0.92), Math.sin(a) * (r * 0.92));
    ctx.lineTo(Math.cos(a) * (r * 1.045), Math.sin(a) * (r * 1.045));
    ctx.stroke();
  }

  // 3 hairline balance spokes
  ctx.strokeStyle = metal.stroke;
  ctx.lineWidth = 0.9;
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a) * (r * 0.91), Math.sin(a) * (r * 0.91));
    ctx.stroke();
  }

  // Coiled hairspring (Archimedean spiral)
  ctx.beginPath();
  const turns = 4.5;
  const maxSr = r * 0.58;
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const ang = t * turns * Math.PI * 2;
    const sr = r * 0.12 + t * (maxSr - r * 0.12);
    const x = Math.cos(ang) * sr;
    const y = Math.sin(ang) * sr;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = steel.accent;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // Minimal pivot ring
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2.5, r * 0.09), 0, Math.PI * 2);
  ctx.strokeStyle = metal.accent;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  return { canvas, halfSize };
}

/**
 * Pre-renders an airy 3-arm precision gimbal / tourbillon carriage in hairline blueprint style.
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
  const steel = getEtchedPalette("steel", isDark);

  // Outer hairline carriage ring
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.strokeStyle = steel.stroke;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.strokeStyle = steel.subStroke;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.restore();

  // 3 slim architectural truss arms + micro directional pointer
  for (let i = 0; i < 3; i++) {
    const a = (i * Math.PI * 2) / 3 - Math.PI / 2;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(r * 0.16, -r * 0.032);
    ctx.lineTo(r * 0.98, -r * 0.015);
    ctx.lineTo(r * 0.98, r * 0.015);
    ctx.lineTo(r * 0.16, r * 0.032);
    ctx.closePath();
    ctx.fillStyle = steel.fill;
    ctx.fill();
    ctx.strokeStyle = steel.stroke;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Fine node ring at arm tip
    ctx.beginPath();
    ctx.arc(r * 0.91, 0, Math.max(2, r * 0.032), 0, Math.PI * 2);
    ctx.strokeStyle = i === 0 ? steel.accent : steel.stroke;
    ctx.lineWidth = 1;
    ctx.stroke();

    if (i === 0) {
      ctx.beginPath();
      ctx.moveTo(r * 1.07, 0);
      ctx.lineTo(r * 0.98, -r * 0.032);
      ctx.lineTo(r * 0.98, r * 0.032);
      ctx.closePath();
      ctx.fillStyle = steel.accent;
      ctx.fill();
    }
    ctx.restore();
  }

  // Center concentric bearing ring
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.16, 0, Math.PI * 2);
  ctx.strokeStyle = steel.stroke;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.06, 0, Math.PI * 2);
  ctx.strokeStyle = steel.accent;
  ctx.lineWidth = 1;
  ctx.stroke();

  return { canvas, halfSize };
}

/**
 * Pre-renders an abstract corner-cropped precision vernier calibration ring (fine concentric
 * engineering arcs & 120-division ticks, zero solid backdrop plate, zero numeral clutter)
 * ONCE onto an offscreen canvas.
 */
export function createInstrumentArcSprite(
  radius: number,
  isDark: boolean
): { canvas: HTMLCanvasElement; halfSize: number; radius: number } | null {
  const R = Math.max(72, Math.round(radius));
  const halfSize = Math.ceil(R * 1.06);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);
  const steel = getEtchedPalette("steel", isDark);
  const brass = getEtchedPalette("brass", isDark);

  // Outer & inner architectural hairline rings
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.strokeStyle = steel.stroke;
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, R * 0.91, 0, Math.PI * 2);
  ctx.strokeStyle = steel.subStroke;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  ctx.save();
  ctx.setLineDash([2, 5]);
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.72, 0, Math.PI * 2);
  ctx.strokeStyle = brass.subStroke;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // 120 crisp vernier ticks (every 3 degrees)
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2;
    const major = i % 10 === 0;
    const mid = i % 5 === 0;
    const r0 = R * (major ? 0.915 : mid ? 0.945 : 0.968);
    const r1 = R * 0.996;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.strokeStyle = major ? brass.stroke : steel.subStroke;
    ctx.lineWidth = major ? 1.1 : 0.65;
    ctx.stroke();
  }

  // Subtle geometric crosshair axes
  ctx.strokeStyle = steel.subStroke;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.moveTo(-R * 0.64, 0);
  ctx.lineTo(R * 0.64, 0);
  ctx.moveTo(0, -R * 0.64);
  ctx.lineTo(0, R * 0.64);
  ctx.stroke();

  return { canvas, halfSize, radius: R };
}

/**
 * Pre-renders a delicate outer vernier ring for `tourbillon-cage` (airy etched drafting lines,
 * zero opaque circular plate so conversation text stays completely clean).
 */
export function createTourbillonDialSprite(
  radius: number,
  isDark: boolean
): { canvas: HTMLCanvasElement; halfSize: number; radius: number } | null {
  const R = Math.max(64, Math.round(radius));
  const halfSize = Math.ceil(R * 1.06);
  const size = halfSize * 2;
  const canvas = createOffscreenCanvas(size, size);
  if (!canvas) return null;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.translate(halfSize, halfSize);
  const steel = getEtchedPalette("steel", isDark);
  const brass = getEtchedPalette("brass", isDark);

  ctx.beginPath();
  ctx.arc(0, 0, R * 0.96, 0, Math.PI * 2);
  ctx.strokeStyle = steel.stroke;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(0, 0, R * 0.86, 0, Math.PI * 2);
  ctx.strokeStyle = steel.subStroke;
  ctx.lineWidth = 0.75;
  ctx.stroke();

  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const major = i % 5 === 0;
    const r0 = R * (major ? 0.865 : 0.905);
    const r1 = R * 0.955;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.strokeStyle = major ? brass.stroke : steel.subStroke;
    ctx.lineWidth = major ? 1 : 0.65;
    ctx.stroke();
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
