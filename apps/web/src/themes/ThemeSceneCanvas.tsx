import { useEffect, useRef } from "react";
import type { ResolvedTheme } from "@/context/theme-provider";
import { getThemeActivitySnapshot, subscribeThemeActivity } from "./activity-signal";
import { getCustomAmbientSceneRenderer } from "./ambient-scenes-catalog";
import {
  AmbientPerformanceGovernor,
  computeAmbientRenderScale,
  createGlyphAtlas,
  detectSoftwareRenderer
} from "./canvas-sprites";
import type { ChronoDialSkin, SceneIntensityMode } from "./layout-config";
import { getLocalRenderMode, useReducedMotion } from "./local-render-mode";
import type { UiSceneKind } from "./registry";

export type ActiveSceneKind = Exclude<UiSceneKind, "none">;

const MATRIX_GLYPHS = "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホABCDEF";

const INTENSITY_OPACITY: Record<SceneIntensityMode, number> = {
  subtle: 0.48,
  balanced: 0.88,
  vivid: 1
};

function targetEnergyForPhase(phase: string): number {
  if (phase === "thinking") return 0.92;
  if (phase === "tool") return 0.68;
  if (phase === "streaming") return 0.52;
  return 0.08;
}

/**
 * Lightweight Canvas 2D renderer for the 3 minimal precision modules
 * (`chrono-halo`, `atelier-grid`, `matrix`) and third-party Code Plugin scenes.
 * All 12 cinema-grade atmospheric/cosmic/fluid worlds run on WebGL GLSL in
 * `ambient-shaders-webgl.tsx`.
 */
export function ThemeSceneCanvas({
  scene,
  resolvedTheme,
  dialSkin = "vernier",
  intensity = "balanced",
  forceEco = false
}: {
  scene: ActiveSceneKind;
  resolvedTheme: ResolvedTheme;
  dialSkin?: ChronoDialSkin | undefined;
  intensity?: SceneIntensityMode | undefined;
  forceEco?: boolean | undefined;
}) {
  const reducedMotion = useReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dialSkinRef = useRef<ChronoDialSkin>(dialSkin);
  dialSkinRef.current = dialSkin;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const isDark = resolvedTheme === "dark";
    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let disposed = false;

    const pointer = { x: -9999, y: -9999, active: false };
    const isSoftwareGpu = detectSoftwareRenderer();
    const isEcoStart = isSoftwareGpu || Boolean(forceEco);
    const governor = new AmbientPerformanceGovernor({ softwareRenderer: isEcoStart });

    const maxDpr = !isEcoStart ? 1.25 : 1;
    const baseMaxPixels = 1_950_000;

    const syncPerfTierAttribute = () => {
      if (governor.tier === "eco") {
        document.documentElement.dataset.omniPerfTier = "eco";
      } else {
        delete document.documentElement.dataset.omniPerfTier;
      }
    };
    syncPerfTierAttribute();

    let lastResizedW = 0;
    let lastResizedH = 0;
    let lastResizedDpr = 0;

    const resize = (force = false) => {
      const nextW = window.innerWidth;
      const nextH = window.innerHeight;
      const nextDpr = computeAmbientRenderScale(
        nextW,
        nextH,
        window.devicePixelRatio || 1,
        maxDpr,
        Math.round(baseMaxPixels * governor.pixelBudgetMultiplier)
      );
      if (
        !force &&
        nextW === lastResizedW &&
        nextH === lastResizedH &&
        Math.abs(nextDpr - lastResizedDpr) < 0.01
      ) {
        return;
      }
      width = nextW;
      height = nextH;
      dpr = nextDpr;
      lastResizedW = nextW;
      lastResizedH = nextH;
      lastResizedDpr = nextDpr;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const handleWindowResize = () => {
      resize(false);
      if (reducedMotion) resume();
    };
    resize(true);

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener("resize", handleWindowResize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const isMobileWidth = width < 640;
    const density = (isMobileWidth ? 0.65 : 1) * (isEcoStart ? 0.65 : 1);

    // 1. MATRIX katakana/hex digital rain columns (pre-baked glyph atlas — zero per-frame fillText)
    const matrixCols = Math.max(18, Math.floor((width / 22) * density));
    const matrixDrops = Array.from({ length: matrixCols }, (_, i) => ({
      x: i * (width / matrixCols) + 6,
      y: rand() * height,
      speed: 1.6 + rand() * 2.8,
      trail: 8 + Math.floor(rand() * 14),
      offset: Math.floor(rand() * MATRIX_GLYPHS.length)
    }));
    const matrixHeadAtlas =
      scene === "matrix"
        ? createGlyphAtlas(
            MATRIX_GLYPHS,
            isDark ? "rgba(220, 252, 231, 0.88)" : "rgba(21, 128, 61, 0.58)"
          )
        : null;
    const matrixTrailAtlas =
      scene === "matrix"
        ? createGlyphAtlas(
            MATRIX_GLYPHS,
            isDark ? "rgba(34, 197, 94, 0.55)" : "rgba(22, 163, 74, 0.28)"
          )
        : null;

    let activity = getThemeActivitySnapshot();
    const unsubActivity = subscribeThemeActivity((next) => {
      activity = next;
    });
    let smoothEnergy = targetEnergyForPhase(activity.phase);
    let simFrame = 0;

    const drawMatrix = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      const tickShift = Math.floor(t * 0.08);
      for (const drop of matrixDrops) {
        drop.y += drop.speed * step;
        if (drop.y - drop.trail * 16 > height) {
          drop.y = -Math.random() * 120;
        }
        for (let k = 0; k < drop.trail; k++) {
          const gy = drop.y - k * 16;
          if (gy < -16 || gy > height + 16) continue;
          const idx = (drop.offset + k + tickShift) % MATRIX_GLYPHS.length;
          if (matrixHeadAtlas && matrixTrailAtlas) {
            const atlas = k === 0 ? matrixHeadAtlas : matrixTrailAtlas;
            ctx.globalAlpha = k === 0 ? 1 : 1 - k / drop.trail;
            ctx.drawImage(
              atlas.canvas,
              idx * atlas.cellW,
              0,
              atlas.cellW,
              atlas.cellH,
              drop.x - atlas.cellW * 0.5,
              gy - atlas.cellH * 0.72,
              atlas.cellW,
              atlas.cellH
            );
          }
        }
      }
      ctx.globalAlpha = 1;
    };

    let smoothX = width * 0.55;
    let smoothY = height * 0.42;
    const drawAtelierGrid = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      const targetX = pointer.active ? pointer.x : width * (0.52 + 0.14 * Math.sin(t * 0.008));
      const targetY = pointer.active ? pointer.y : height * (0.44 + 0.1 * Math.cos(t * 0.006));
      const ease = Math.min(1, 0.09 * step);
      smoothX += (targetX - smoothX) * ease;
      smoothY += (targetY - smoothY) * ease;

      const gridStep = 48;
      const accentRgb = isDark ? "56, 189, 248" : "37, 99, 235";
      const radSq = 180 * 180;
      ctx.lineWidth = 1;

      const hot: Array<[number, number, number]> = [];
      ctx.beginPath();
      for (let gx = gridStep; gx < width; gx += gridStep) {
        for (let gy = gridStep; gy < height; gy += gridStep) {
          const dx = gx - smoothX;
          const dy = gy - smoothY;
          const distSq = dx * dx + dy * dy;
          if (distSq < radSq) {
            hot.push([gx, gy, Math.sqrt(distSq)]);
          } else {
            ctx.moveTo(gx - 3, gy);
            ctx.lineTo(gx + 3, gy);
            ctx.moveTo(gx, gy - 3);
            ctx.lineTo(gx, gy + 3);
          }
        }
      }
      ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.075)" : "rgba(15, 23, 42, 0.07)";
      ctx.stroke();

      for (const [gx, gy, dist] of hot) {
        const boost = (1 - dist / 180) * (isDark ? 0.5 : 0.36);
        ctx.strokeStyle = `rgba(${accentRgb}, ${boost.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(gx - 3, gy);
        ctx.lineTo(gx + 3, gy);
        ctx.moveTo(gx, gy - 3);
        ctx.lineTo(gx, gy + 3);
        ctx.stroke();
      }

      const horizGrad = ctx.createLinearGradient(smoothX - 260, smoothY, smoothX + 260, smoothY);
      horizGrad.addColorStop(0, `rgba(${accentRgb}, 0)`);
      horizGrad.addColorStop(0.5, `rgba(${accentRgb}, ${isDark ? 0.24 : 0.18})`);
      horizGrad.addColorStop(1, `rgba(${accentRgb}, 0)`);
      ctx.strokeStyle = horizGrad;
      ctx.beginPath();
      ctx.moveTo(smoothX - 260, smoothY);
      ctx.lineTo(smoothX + 260, smoothY);
      ctx.stroke();

      const vertGrad = ctx.createLinearGradient(smoothX, smoothY - 220, smoothX, smoothY + 220);
      vertGrad.addColorStop(0, `rgba(${accentRgb}, 0)`);
      vertGrad.addColorStop(0.5, `rgba(${accentRgb}, ${isDark ? 0.24 : 0.18})`);
      vertGrad.addColorStop(1, `rgba(${accentRgb}, 0)`);
      ctx.strokeStyle = vertGrad;
      ctx.beginPath();
      ctx.moveTo(smoothX, smoothY - 220);
      ctx.lineTo(smoothX, smoothY + 220);
      ctx.stroke();

      const pulse = 14 + Math.sin(t * 0.045) * 2.5;
      ctx.strokeStyle = `rgba(${accentRgb}, ${isDark ? 0.36 : 0.28})`;
      ctx.beginPath();
      ctx.arc(smoothX, smoothY, pulse, 0, Math.PI * 2);
      ctx.stroke();
    };

    const drawChronoHalo = (sec: number, energy: number) => {
      ctx.clearRect(0, 0, width, height);
      const isDesktop = width > 900;
      const inProjectOrSettings =
        window.location.pathname.includes("/projects/") ||
        window.location.pathname.includes("/settings") ||
        Boolean(document.querySelector(".live-workbench-panel"));

      if (inProjectOrSettings) {
        const breathWave = 0.5 - 0.5 * Math.cos(sec * (1.5 + energy * 0.7));
        const breath = breathWave * breathWave * (3 - 2 * breathWave);
        const isDone = activity.phase === "done";
        const alpha = (isDone ? 0.14 : 0.04 + energy * 0.12) * (0.65 + breath * 0.35);
        const gx = width * 0.55;
        const gy = 0;
        const gr = Math.max(width * 0.42, 320);
        const g = ctx.createRadialGradient(gx, gy, 8, gx, gy, gr);
        if (isDone) {
          g.addColorStop(0, `rgba(16, 185, 129, ${alpha})`);
        } else {
          g.addColorStop(
            0,
            isDark
              ? `rgba(147, 197, 253, ${alpha})`
              : `rgba(59, 130, 246, ${alpha * 0.75})`
          );
        }
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, Math.min(height, gr));
        return;
      }

      const cx = isDesktop ? width * 0.85 : width * 0.86;
      const cy = isDesktop ? height * 0.78 : height * 0.84;
      const rDial = isDesktop ? 132 : 76;
      const rHalo = rDial + (isDesktop ? 18 : 12);

      const breathWave = 0.5 - 0.5 * Math.cos(sec * (1.5 + energy * 0.7));
      const breath = breathWave * breathWave * (3 - 2 * breathWave);
      const auraRot = sec * (0.18 + energy * 0.14);
      const revAura = -sec * (0.12 + energy * 0.09);

      const isDone = activity.phase === "done";
      const auraStrength = isDone ? 0.8 : 0.18 + energy * 0.82;
      const breatheAmp = 0.62 + breath * 0.38;
      const inkRGB = isDark ? "232, 238, 248" : "22, 29, 42";

      ctx.save();

      const auraBloomR = rHalo + (isDesktop ? 44 : 28) + breath * 20 + energy * 16;
      const auraInnerR = Math.max(10, rDial - 14);
      const bloomGrad = ctx.createRadialGradient(cx, cy, auraInnerR, cx, cy, auraBloomR);
      const rimStop = (rHalo - auraInnerR) / Math.max(1, auraBloomR - auraInnerR);

      if (isDone) {
        bloomGrad.addColorStop(0, "rgba(0,0,0,0)");
        bloomGrad.addColorStop(
          Math.max(0.05, rimStop - 0.14),
          `rgba(52, 211, 153, ${(isDark ? 0.08 : 0.06) * breatheAmp})`
        );
        bloomGrad.addColorStop(
          rimStop,
          `rgba(16, 185, 129, ${(isDark ? 0.34 : 0.24) * breatheAmp})`
        );
        bloomGrad.addColorStop(
          Math.min(0.95, rimStop + 0.26),
          `rgba(110, 231, 183, ${(isDark ? 0.12 : 0.09) * breatheAmp})`
        );
        bloomGrad.addColorStop(1, "rgba(0,0,0,0)");
      } else {
        const a1 = (isDark ? 0.36 : 0.24) * auraStrength * breatheAmp;
        const a2 = (isDark ? 0.16 : 0.11) * auraStrength * breatheAmp;
        bloomGrad.addColorStop(0, "rgba(0,0,0,0)");
        bloomGrad.addColorStop(Math.max(0.05, rimStop - 0.14), `rgba(125, 211, 252, ${a2 * 0.55})`);
        bloomGrad.addColorStop(rimStop, `rgba(96, 165, 250, ${a1})`);
        bloomGrad.addColorStop(Math.min(0.95, rimStop + 0.22), `rgba(167, 139, 250, ${a2})`);
        bloomGrad.addColorStop(1, "rgba(0,0,0,0)");
      }
      ctx.fillStyle = bloomGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, auraBloomR, 0, Math.PI * 2);
      ctx.fill();

      if (typeof ctx.createConicGradient === "function" && auraStrength > 0.12) {
        const ringAlpha = (isDark ? 0.78 : 0.58) * auraStrength * breatheAmp;
        const conic = ctx.createConicGradient(auraRot, cx, cy);
        if (isDone) {
          conic.addColorStop(0.0, `rgba(167, 243, 208, ${ringAlpha})`);
          conic.addColorStop(0.25, `rgba(16, 185, 129, ${ringAlpha * 0.4})`);
          conic.addColorStop(0.5, `rgba(255, 255, 255, ${ringAlpha})`);
          conic.addColorStop(0.75, `rgba(52, 211, 153, ${ringAlpha * 0.45})`);
          conic.addColorStop(1.0, `rgba(167, 243, 208, ${ringAlpha})`);
        } else {
          conic.addColorStop(0.0, `rgba(186, 230, 253, ${ringAlpha})`);
          conic.addColorStop(0.22, `rgba(196, 181, 253, ${ringAlpha * 0.68})`);
          conic.addColorStop(0.45, `rgba(255, 255, 255, ${ringAlpha * 0.95})`);
          conic.addColorStop(0.7, `rgba(125, 211, 252, ${ringAlpha * 0.65})`);
          conic.addColorStop(0.88, `rgba(165, 180, 252, ${ringAlpha * 0.55})`);
          conic.addColorStop(1.0, `rgba(186, 230, 253, ${ringAlpha})`);
        }

        ctx.save();
        const haloLineW = (isDesktop ? 6 : 4) * (0.75 + breath * 0.35);
        ctx.beginPath();
        ctx.arc(cx, cy, rHalo + breath * 4, 0, Math.PI * 2);
        ctx.strokeStyle = isDone
          ? `rgba(16, 185, 129, ${0.18 * breatheAmp})`
          : `rgba(125, 211, 252, ${0.18 * auraStrength * breatheAmp})`;
        ctx.lineWidth = haloLineW * 2.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, rHalo + breath * 4, 0, Math.PI * 2);
        ctx.strokeStyle = conic;
        ctx.lineWidth = haloLineW;
        ctx.stroke();

        const conic2 = ctx.createConicGradient(revAura, cx, cy);
        const fAlpha = (isDark ? 0.65 : 0.45) * auraStrength * breatheAmp;
        conic2.addColorStop(0.0, `rgba(255, 255, 255, ${fAlpha})`);
        conic2.addColorStop(0.18, "rgba(255, 255, 255, 0)");
        conic2.addColorStop(
          0.5,
          isDone ? `rgba(110, 231, 183, ${fAlpha})` : `rgba(165, 243, 252, ${fAlpha})`
        );
        conic2.addColorStop(0.68, "rgba(255, 255, 255, 0)");
        conic2.addColorStop(1.0, `rgba(255, 255, 255, ${fAlpha})`);

        ctx.beginPath();
        ctx.arc(cx, cy, rHalo + (isDesktop ? 12 : 8) + breath * 6, 0, Math.PI * 2);
        ctx.strokeStyle = conic2;
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }

      const dialAlpha = isDark ? 0.2 + energy * 0.16 : 0.17 + energy * 0.14;
      const skin = dialSkinRef.current;
      const labelText = activity.label || "READY";

      if (skin === "arc") {
        const segCount = 12;
        const rSeg = rDial - 12;
        const gap = 0.12;
        const step = (Math.PI * 2) / segCount;
        const head = (sec * (1.2 + energy * 1.4)) % segCount;

        ctx.beginPath();
        ctx.arc(cx, cy, rDial * 0.62, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, ${dialAlpha * 0.45})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();

        ctx.lineCap = "round";
        for (let i = 0; i < segCount; i++) {
          const a0 = i * step - Math.PI * 0.5 + gap * 0.5;
          const a1 = (i + 1) * step - Math.PI * 0.5 - gap * 0.5;
          const dist = (head - i + segCount) % segCount;
          const trail = dist < 4.5 ? Math.pow(1 - dist / 4.5, 1.7) : 0;
          const lit = isDone
            ? 0.65 + breath * 0.35
            : energy > 0.15
              ? trail
              : breath * 0.22;

          ctx.beginPath();
          ctx.arc(cx, cy, rSeg, a0, a1);
          ctx.strokeStyle = `rgba(${inkRGB}, ${isDark ? 0.12 : 0.11})`;
          ctx.lineWidth = isDesktop ? 6 : 4.2;
          ctx.stroke();

          if (lit > 0.04) {
            ctx.beginPath();
            ctx.arc(cx, cy, rSeg, a0, a1);
            ctx.strokeStyle = isDone
              ? isDark
                ? `rgba(110, 231, 183, ${0.85 * lit})`
                : `rgba(16, 185, 129, ${0.78 * lit})`
              : isDark
                ? `rgba(248, 251, 255, ${0.88 * lit})`
                : `rgba(15, 23, 42, ${0.62 * lit})`;
            ctx.lineWidth = isDesktop ? 6 : 4.2;
            ctx.stroke();
          }
        }
      } else if (skin === "orbit") {
        const rOuterTrack = rDial - 6;
        const rInnerTrack = rDial * 0.58;
        const primaryAng = sec * (0.22 + energy * 0.16) - Math.PI * 0.35;
        const moonAng = -sec * (0.14 + energy * 0.1) + Math.PI * 0.7;

        ctx.beginPath();
        ctx.arc(cx, cy, rOuterTrack, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, ${dialAlpha * 0.55})`;
        ctx.lineWidth = 0.9;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, rInnerTrack, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, ${dialAlpha * 0.4})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();

        const ox = cx + Math.cos(primaryAng) * rOuterTrack;
        const oy = cy + Math.sin(primaryAng) * rOuterTrack;
        ctx.beginPath();
        ctx.arc(ox, oy, 3, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#ffffff" : "#0f172a";
        ctx.fill();

        const mx = cx + Math.cos(moonAng) * rInnerTrack;
        const my = cy + Math.sin(moonAng) * rInnerTrack;
        ctx.beginPath();
        ctx.arc(mx, my, 2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${inkRGB}, ${0.55 + energy * 0.35})`;
        ctx.fill();
      } else {
        const vernierRot = sec * (0.2 + energy * 0.16);
        for (let i = 0; i < 72; i++) {
          const ang = (i / 72) * Math.PI * 2;
          const major = i % 6 === 0;
          const len = major ? 8.5 : 3.8;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * (rDial - len), cy + Math.sin(ang) * (rDial - len));
          ctx.lineTo(cx + Math.cos(ang) * rDial, cy + Math.sin(ang) * rDial);
          ctx.strokeStyle = `rgba(${inkRGB}, ${dialAlpha * (major ? 1.25 : 0.45)})`;
          ctx.lineWidth = major ? 1.05 : 0.65;
          ctx.stroke();
        }

        const rTrack = rDial - 15;
        const arcSpan = 0.52 + energy * 0.28;
        ctx.lineCap = "round";
        for (const offset of [0, Math.PI]) {
          ctx.beginPath();
          ctx.arc(
            cx,
            cy,
            rTrack,
            vernierRot + offset - arcSpan * 0.5,
            vernierRot + offset + arcSpan * 0.5
          );
          ctx.strokeStyle = isDone
            ? isDark
              ? `rgba(110, 231, 183, ${0.75 * breatheAmp})`
              : `rgba(16, 185, 129, ${0.7 * breatheAmp})`
            : isDark
              ? `rgba(255, 255, 255, ${0.58 + energy * 0.35})`
              : `rgba(15, 23, 42, ${0.46 + energy * 0.35})`;
          ctx.lineWidth = 2.3;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(cx, cy, rDial * 0.56, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, ${dialAlpha * 0.55})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      ctx.font = `500 ${isDesktop ? 10.5 : 8.5}px "JetBrains Mono", monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = isDone
        ? isDark
          ? "#6ee7b7"
          : "#059669"
        : `rgba(${inkRGB}, ${0.55 + energy * 0.35})`;
      ctx.fillText(labelText, cx, cy);

      ctx.restore();
    };

    const customRenderer = getCustomAmbientSceneRenderer(scene);

    let lastDrawTime = 0;
    let prevRafTick = 0;

    const renderFrame = (rafNow = performance.now()) => {
      if (disposed) return;
      const rawRafDelta = prevRafTick > 0 ? rafNow - prevRafTick : 16.7;
      prevRafTick = rafNow;

      if (
        !document.hidden &&
        (lastDrawTime === 0 || rafNow - lastDrawTime >= governor.frameIntervalMs)
      ) {
        const elapsedMs = lastDrawTime === 0 ? 16.7 : rafNow - lastDrawTime;
        lastDrawTime = rafNow;
        const dt = Math.min(0.06, Math.max(0.004, elapsedMs / 1000));
        const target = targetEnergyForPhase(activity.phase);
        smoothEnergy += (target - smoothEnergy) * Math.min(1, dt * 4.5);

        const step = reducedMotion ? 0 : Math.min(2.5, dt * 48);
        simFrame += step;
        const t = reducedMotion ? 120 : simFrame;
        const sec = reducedMotion ? 2.4 : rafNow * 0.001;

        const drawStart = performance.now();
        if (customRenderer) {
          customRenderer(ctx, {
            width,
            height,
            sec,
            frame: t,
            isDark,
            energy: smoothEnergy,
            pointer
          });
        } else if (scene === "matrix") {
          drawMatrix(t, step);
        } else if (scene === "chrono-halo") {
          drawChronoHalo(sec, smoothEnergy);
        } else {
          drawAtelierGrid(t, step);
        }

        const drawCostMs = performance.now() - drawStart;
        if (!reducedMotion && governor.recordFrame(rawRafDelta, drawCostMs)) {
          syncPerfTierAttribute();
          resize(true);
        }
      }
      if (!reducedMotion && !document.hidden) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    const resume = () => {
      window.cancelAnimationFrame(rafId);
      lastDrawTime = prevRafTick = 0;
      if (!document.hidden) renderFrame();
    };
    document.addEventListener("visibilitychange", resume);
    resume();

    return () => {
      document.removeEventListener("visibilitychange", resume);
      disposed = true;
      if (["auto", "dynamic"].includes(getLocalRenderMode()) && !isSoftwareGpu) {
        delete document.documentElement.dataset.omniPerfTier;
      }
      unsubActivity();
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleWindowResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [scene, resolvedTheme, forceEco, reducedMotion]);

  const isSoftwareGpu = detectSoftwareRenderer() || Boolean(forceEco);
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-ambient-scene={scene}
      style={{
        opacity: INTENSITY_OPACITY[intensity] ?? 0.88,
        contain: "strict",
        ...(isSoftwareGpu
          ? {}
          : { transform: "translate3d(0, 0, 0)", willChange: "transform" })
      }}
      className={`pointer-events-none fixed inset-0 transition-opacity duration-300 ${scene === "chrono-halo" ? "z-[3]" : "z-0"}`}
    />
  );
}
