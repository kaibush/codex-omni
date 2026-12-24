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
