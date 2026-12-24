import { useEffect, useRef } from "react";
import type { ResolvedTheme } from "@/context/theme-provider";
import { getThemeActivitySnapshot, subscribeThemeActivity } from "./activity-signal";
import {
  EXTRA_AMBIENT_SCENE_IDS,
  getCustomAmbientSceneRenderer,
  type ExtraAmbientSceneKind
} from "./ambient-scenes-catalog";
import { createExtraSceneRuntime } from "./ambient-scenes-extra";
import {
  createMechanicalRuntime,
  isMechanicalSceneKind
} from "./ambient-scenes-mechanical";
import {
  AmbientPerformanceGovernor,
  computeAmbientRenderScale,
  createGlyphAtlas,
  createRadialGlowSprite,
  createSakuraPetalSprite,
  createVerticalStreakSprite,
  detectSoftwareRenderer
} from "./canvas-sprites";
import type { ChronoDialSkin, SceneIntensityMode } from "./layout-config";
import { getLocalRenderMode } from "./local-render-mode";
import type { UiSceneKind } from "./registry";

export type ActiveSceneKind = Exclude<UiSceneKind, "none">;

const MATRIX_GLYPHS = "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホABCDEF";

const INTENSITY_OPACITY: Record<SceneIntensityMode, number> = {
  subtle: 0.48,
  balanced: 0.88,
  vivid: 1
};

/**
 * Lightweight 60fps HTML5 Canvas generative backdrop engine supporting 51 distinct
 * procedural worlds — reactive to live AI activity signals, intensity levels, and Chrono dial skins.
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const dialSkinRef = useRef<ChronoDialSkin>(dialSkin);
  dialSkinRef.current = dialSkin;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const isDark = resolvedTheme === "dark";
    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let disposed = false;

    const pointer = { x: -9999, y: -9999, active: false };
    const isSoftwareGpu = detectSoftwareRenderer();
    const isEcoStart = isSoftwareGpu || Boolean(forceEco);
    const governor = new AmbientPerformanceGovernor({ softwareRenderer: isEcoStart });

    const SHARP_GEOMETRIC_SCENES = new Set<string>([
      "atelier-grid",
      "kinetic-field",
      "chrono-halo",
      "matrix",
      "escapement-atelier",
      "cam-follower",
      "geneva-index",
      "harmonic-wave"
    ]);
    const SLOW_DIFFUSE_SCENES = new Set<string>([
      "optical-prism",
      "monolith-aura",
      "pearl-bokeh",
      "breathing-mesh",
      "nebula-bloom",
      "watercolor-bloom",
      "ink-wash",
      "kyoto-mist"
    ]);
    const isSharpScene = SHARP_GEOMETRIC_SCENES.has(scene);
    const isMechanicalScene = isMechanicalSceneKind(scene);
    const isSlowDiffuse = SLOW_DIFFUSE_SCENES.has(scene);
    const maxDpr = isSharpScene && !isEcoStart ? 1.25 : 1;
    // Keep mechanical scenes razor-sharp on GPU desktops while capping backing pixels on 0-GPU browsers
    const baseMaxPixels = isMechanicalScene && isEcoStart
      ? 850_000
      : isSharpScene
        ? 1_950_000
        : isSlowDiffuse
          ? 750_000
          : 1_300_000;
    // Mechanical scenes run on pure analytic geometry with static plate blitting -> cheap per frame;
    // even on 0-GPU cloud desktops we keep ~30fps crisp motion instead of choppy 20fps.
    const minSceneIntervalMs = isSlowDiffuse ? 29 : isMechanicalScene && isEcoStart ? 29 : 0;

    const syncPerfTierAttribute = () => {
      if (governor.tier === "eco") {
        document.documentElement.dataset.omniPerfTier = "eco";
      } else {
        delete document.documentElement.dataset.omniPerfTier;
      }
    };
    // Immediately apply eco tier on Frame 0 for software-rendered browsers (e.g. SwiftShader)
    syncPerfTierAttribute();

    let lastResizedW = 0;
    let lastResizedH = 0;
    let lastResizedDpr = 0;
    let onCanvasResized: (() => void) | null = null;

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
      onCanvasResized?.();
    };
    const handleWindowResize = () => resize(false);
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

    // 1. COSMOS stars & meteors
    const stars = Array.from({ length: Math.round(92 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 0.7 + rand() * 1.9,
      vx: (rand() - 0.5) * 0.14,
      vy: (rand() - 0.5) * 0.14,
      phase: rand() * Math.PI * 2,
      speed: 0.012 + rand() * 0.024,
      hue: rand() > 0.72 ? 205 : rand() > 0.45 ? 230 : 275
    }));
    const meteors: Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      life: number;
      maxLife: number;
      len: number;
    }> = [];

    // 2. SAKURA petals
    const petals = Array.from({ length: Math.round(36 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      size: 6 + rand() * 9,
      vx: 0.35 + rand() * 0.75,
      vy: 0.55 + rand() * 0.9,
      rot: rand() * Math.PI * 2,
      vRot: (rand() - 0.5) * 0.035,
      swayPhase: rand() * Math.PI * 2,
      swaySpeed: 0.015 + rand() * 0.02,
      tilt: rand() * Math.PI,
      alpha: isDark ? 0.36 + rand() * 0.36 : 0.48 + rand() * 0.38
    }));

    // 3. CYBER / NEON-TOKYO rain streaks
    const rainCols = Math.max(14, Math.floor((width / 44) * density));
    const streaks = Array.from({ length: rainCols }, (_, idx) => ({
      x: (idx + 0.5) * (width / rainCols) + (rand() - 0.5) * 16,
      y: rand() * height,
      len: 42 + rand() * 110,
      speed: 1.4 + rand() * 2.8,
      pink: scene === "neon-tokyo" && rand() > 0.52,
      alpha: (isDark ? 0.28 : 0.16) + rand() * (isDark ? 0.3 : 0.14)
    }));

    // 4. OCEAN bioluminescent plankton
    const plankton = Array.from({ length: Math.round(46 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 2 + rand() * 7.5,
      vy: -(0.18 + rand() * 0.48),
      phase: rand() * Math.PI * 2,
      cyan: rand() > 0.38
    }));

    // 5. SOLAR embers
    const embers = Array.from({ length: Math.round(52 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 1.2 + rand() * 3.2,
      vy: -(0.45 + rand() * 1.25),
      vx: (rand() - 0.5) * 0.4,
      phase: rand() * Math.PI * 2,
      hot: rand() > 0.45
    }));

    // 6. OBSIDIAN-GOLD dust motes
    const goldMotes = Array.from({ length: Math.round(44 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 0.9 + rand() * 2.1,
      vy: -(0.12 + rand() * 0.3),
      phase: rand() * Math.PI * 2
    }));

    // 7. MATRIX katakana/hex digital rain columns
    const matrixCols = Math.max(18, Math.floor((width / 22) * density));
    const matrixDrops = Array.from({ length: matrixCols }, (_, i) => ({
      x: i * (width / matrixCols) + 6,
      y: rand() * height,
      speed: 1.6 + rand() * 2.8,
      trail: 8 + Math.floor(rand() * 14),
      offset: Math.floor(rand() * MATRIX_GLYPHS.length)
    }));

    // 8. SNOWFALL 3D depth-of-field snowflakes
    const flakes = Array.from({ length: Math.round(74 * density) }, () => {
      const z = 0.3 + rand() * 0.9;
      return {
        x: rand() * width,
        y: rand() * height,
        r: 1.4 + z * 3.4,
        vy: 0.4 + z * 1.15,
        vx: (rand() - 0.35) * 0.45,
        phase: rand() * Math.PI * 2,
        alpha: (isDark ? 0.32 : 0.42) + z * 0.45
      };
    });

    // 9. RAIN-GLASS window droplets + warm cafe bokeh
    const bokeh = Array.from({ length: 14 }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 22 + rand() * 68,
      warm: rand() > 0.35,
      phase: rand() * Math.PI * 2
    }));
    const glassDrops = Array.from({ length: Math.round(46 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      vy: 1.6 + rand() * 3.2,
      len: 14 + rand() * 36,
      r: 1 + rand() * 1.8
    }));

    // 10. WARP-SPEED 3D hyperdrive stars
    const warpStars = Array.from({ length: Math.round(115 * density) }, () => ({
      x: (rand() - 0.5) * width * 1.4,
      y: (rand() - 0.5) * height * 1.4,
      z: 0.1 + rand() * 1,
      hue: rand() > 0.5 ? 200 : 250
    }));

    // 11. FIREFLIES glowing organic swarm
    const fireflies = Array.from({ length: Math.round(42 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      vx: (rand() - 0.5) * 0.55,
      vy: (rand() - 0.5) * 0.45,
      r: 2 + rand() * 3.8,
      phase: rand() * Math.PI * 2,
      speed: 0.02 + rand() * 0.035,
      lime: rand() > 0.45
    }));

    // 12. INK-WASH drifting translucent sumi-e clouds
    const inkClouds = Array.from({ length: 7 }, (_, i) => ({
      x: (i / 6) * width,
      y: height * (0.2 + rand() * 0.65),
      rx: 140 + rand() * 210,
      ry: 70 + rand() * 110,
      vx: (rand() - 0.5) * 0.18,
      phase: rand() * Math.PI * 2
    }));

    // Pre-rendered offscreen sprites created ONLY for the currently active scene
    // so Safari / Firefox / software Canvas2D backends never allocate dozens of
    // CanvasGradient objects or call fillText hundreds of times per frame.
    const cosmosNebulaSprite =
      scene === "cosmos"
        ? createRadialGlowSprite(
            128,
            isDark
              ? [
                  [0, "rgba(96, 165, 250, 0.22)"],
                  [0.5, "rgba(139, 92, 246, 0.11)"],
                  [1, "rgba(0, 0, 0, 0)"]
                ]
              : [
                  [0, "rgba(59, 130, 246, 0.15)"],
                  [0.5, "rgba(139, 92, 246, 0.085)"],
                  [1, "rgba(255, 255, 255, 0)"]
                ]
          )
        : null;

    const sakuraPetalSprite = scene === "sakura" ? createSakuraPetalSprite(48) : null;

    const cyberPrimaryStreak =
      scene === "cyber" || scene === "neon-tokyo"
        ? createVerticalStreakSprite(
            4,
            64,
            scene === "neon-tokyo"
              ? [
                  [0, "rgba(6, 182, 212, 0)"],
                  [0.75, "rgba(6, 182, 212, 0.55)"],
                  [1, "rgba(6, 182, 212, 1)"]
                ]
              : isDark
                ? [
                    [0, "rgba(16, 185, 129, 0)"],
                    [0.75, "rgba(16, 185, 129, 0.55)"],
                    [1, "rgba(16, 185, 129, 1)"]
                  ]
                : [
                    [0, "rgba(13, 148, 136, 0)"],
                    [0.75, "rgba(13, 148, 136, 0.55)"],
                    [1, "rgba(13, 148, 136, 1)"]
                  ]
          )
        : null;

    const cyberPinkStreak =
      scene === "neon-tokyo"
        ? createVerticalStreakSprite(4, 64, [
            [0, "rgba(244, 63, 148, 0)"],
            [0.75, "rgba(244, 63, 148, 0.55)"],
            [1, "rgba(244, 63, 148, 1)"]
          ])
        : null;

    const oceanCyanSprite =
      scene === "ocean"
        ? createRadialGlowSprite(48, [
            [0, `rgba(34, 211, 238, ${isDark ? 0.65 : 0.38})`],
            [1, "rgba(34, 211, 238, 0)"]
          ])
        : null;
    const oceanBlueSprite =
      scene === "ocean"
        ? createRadialGlowSprite(48, [
            [0, `rgba(56, 189, 248, ${isDark ? 0.65 : 0.38})`],
            [1, "rgba(56, 189, 248, 0)"]
          ])
        : null;

    const solarCoronaSprite =
      scene === "solar"
        ? createRadialGlowSprite(128, [
            [0, isDark ? "rgba(249, 115, 22, 0.28)" : "rgba(217, 119, 6, 0.14)"],
            [0.55, isDark ? "rgba(239, 68, 68, 0.1)" : "rgba(245, 158, 11, 0.06)"],
            [1, "rgba(0, 0, 0, 0)"]
          ])
        : null;
    const emberHotSprite =
      scene === "solar"
        ? createRadialGlowSprite(36, [
            [0, `rgba(255, 247, 237, ${isDark ? 0.85 : 0.45})`],
            [0.4, `rgba(251, 191, 36, ${isDark ? 0.7 : 0.38})`],
            [1, "rgba(251, 191, 36, 0)"]
          ])
        : null;
    const emberWarmSprite =
      scene === "solar"
        ? createRadialGlowSprite(36, [
            [0, `rgba(255, 247, 237, ${isDark ? 0.85 : 0.45})`],
            [0.4, `rgba(249, 115, 22, ${isDark ? 0.7 : 0.38})`],
            [1, "rgba(249, 115, 22, 0)"]
          ])
        : null;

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

    const snowSprite =
      scene === "snowfall"
        ? createRadialGlowSprite(
            32,
            isDark
              ? [
                  [0, "rgba(240, 249, 255, 1)"],
                  [1, "rgba(186, 230, 253, 0)"]
                ]
              : [
                  [0, "rgba(255, 255, 255, 1)"],
                  [0.55, "rgba(125, 211, 252, 0.42)"],
                  [1, "rgba(186, 230, 253, 0)"]
                ]
          )
        : null;

    const rainWarmBokeh =
      scene === "rain-glass"
        ? createRadialGlowSprite(96, [
            [0, `rgba(245, 158, 11, ${isDark ? 0.16 : 0.1})`],
            [1, "rgba(245, 158, 11, 0)"]
          ])
        : null;
    const rainCoolBokeh =
      scene === "rain-glass"
        ? createRadialGlowSprite(96, [
            [0, `rgba(56, 189, 248, ${isDark ? 0.16 : 0.1})`],
            [1, "rgba(56, 189, 248, 0)"]
          ])
        : null;
    // Pre-composite all 14 static rain-glass bokeh lights ONCE onto a single half-res
    // offscreen layer so software/Safari/Firefox Canvas2D never alpha-blends 14 large
    // overlapping radial sprites every frame.
    let rainBokehLayer: HTMLCanvasElement | null = null;
    const rebuildRainBokehLayer = () => {
      if (scene !== "rain-glass" || typeof document === "undefined") return;
      const bw = Math.max(1, Math.round(width * 0.5));
      const bh = Math.max(1, Math.round(height * 0.5));
      if (!rainBokehLayer) rainBokehLayer = document.createElement("canvas");
      rainBokehLayer.width = bw;
      rainBokehLayer.height = bh;
      const bctx = rainBokehLayer.getContext("2d");
      if (!bctx) return;
      bctx.clearRect(0, 0, bw, bh);
      bctx.scale(0.5, 0.5);
      for (const b of bokeh) {
        const sprite = b.warm ? rainWarmBokeh : rainCoolBokeh;
        if (sprite) {
          bctx.drawImage(sprite, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
        }
      }
    };
    if (scene === "rain-glass") {
      rebuildRainBokehLayer();
      onCanvasResized = rebuildRainBokehLayer;
    }

    const fireflyLimeSprite =
      scene === "fireflies"
        ? createRadialGlowSprite(48, [
            [0, `rgba(240, 253, 244, ${isDark ? 0.9 : 0.5})`],
            [0.35, `rgba(163, 230, 53, ${isDark ? 0.65 : 0.36})`],
            [1, "rgba(163, 230, 53, 0)"]
          ])
        : null;
    const fireflyMintSprite =
      scene === "fireflies"
        ? createRadialGlowSprite(48, [
            [0, `rgba(240, 253, 244, ${isDark ? 0.9 : 0.5})`],
            [0.35, `rgba(52, 211, 153, ${isDark ? 0.65 : 0.36})`],
            [1, "rgba(52, 211, 153, 0)"]
          ])
        : null;

    const inkCloudSprite =
      scene === "ink-wash"
        ? createRadialGlowSprite(
            128,
            isDark
              ? [
                  [0, "rgba(214, 211, 209, 0.09)"],
                  [0.6, "rgba(120, 113, 108, 0.04)"],
                  [1, "rgba(0, 0, 0, 0)"]
                ]
              : [
                  [0, "rgba(41, 37, 36, 0.085)"],
                  [0.6, "rgba(87, 83, 78, 0.035)"],
                  [1, "rgba(255, 255, 255, 0)"]
                ]
          )
        : null;

    const kyotoBeamSprite =
      scene === "kyoto-mist"
        ? createRadialGlowSprite(
            128,
            isDark
              ? [
                  [0, "rgba(52, 211, 153, 0.07)"],
                  [0.5, "rgba(148, 163, 184, 0.03)"],
                  [1, "rgba(0, 0, 0, 0)"]
                ]
              : [
                  [0, "rgba(255, 255, 255, 0.65)"],
                  [0.55, "rgba(29, 99, 84, 0.045)"],
                  [1, "rgba(246, 247, 245, 0)"]
                ]
          )
        : null;
    const kyotoCloudSprite =
      scene === "kyoto-mist"
        ? createRadialGlowSprite(
            96,
            isDark
              ? [
                  [0, "rgba(203, 213, 225, 0.055)"],
                  [1, "rgba(0, 0, 0, 0)"]
                ]
              : [
                  [0, "rgba(29, 99, 84, 0.045)"],
                  [1, "rgba(246, 247, 245, 0)"]
                ]
          )
        : null;

    const kineticHaloSprite =
      scene === "kinetic-field"
        ? createRadialGlowSprite(
            128,
            isDark
              ? [
                  [0, "rgba(96, 165, 250, 0.09)"],
                  [0.5, "rgba(59, 130, 246, 0.03)"],
                  [1, "rgba(0, 0, 0, 0)"]
                ]
              : [
                  [0, "rgba(37, 99, 235, 0.075)"],
                  [0.55, "rgba(37, 99, 235, 0.022)"],
                  [1, "rgba(255, 255, 255, 0)"]
                ]
          )
        : null;

    const prismCyanSprite =
      scene === "optical-prism"
        ? createRadialGlowSprite(128, [
            [0, "rgba(56, 189, 248, 1)"],
            [1, "rgba(56, 189, 248, 0)"]
          ])
        : null;
    const prismIndigoSprite =
      scene === "optical-prism"
        ? createRadialGlowSprite(128, [
            [0, isDark ? "rgba(129, 140, 248, 1)" : "rgba(99, 102, 241, 1)"],
            [1, "rgba(99, 102, 241, 0)"]
          ])
        : null;

    const monolithHotSprite =
      scene === "monolith-aura"
        ? createRadialGlowSprite(128, [
            [0, isDark ? "rgba(240, 90, 54, 1)" : "rgba(217, 72, 38, 1)"],
            [0.55, isDark ? "rgba(240, 90, 54, 0.25)" : "rgba(217, 72, 38, 0.2)"],
            [1, "rgba(0, 0, 0, 0)"]
          ])
        : null;
    const monolithBaseSprite =
      scene === "monolith-aura"
        ? createRadialGlowSprite(128, [
            [0, isDark ? "rgba(255, 255, 255, 1)" : "rgba(17, 18, 20, 1)"],
            [0.6, isDark ? "rgba(255, 255, 255, 0.35)" : "rgba(17, 18, 20, 0.35)"],
            [1, "rgba(0, 0, 0, 0)"]
          ])
        : null;

    let simFrame = 0;
    let meteorCooldown = 45;

    const drawCosmos = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      const nebR = Math.max(width, height) * 0.55;
      const nebX = width * 0.72;
      const nebY = height * 0.22;
      if (cosmosNebulaSprite) {
        ctx.drawImage(cosmosNebulaSprite, nebX - nebR, nebY - nebR, nebR * 2, nebR * 2);
      }

      const pointerRadSq = 155 * 155;
      for (const s of stars) {
        s.x = (s.x + s.vx * step + width) % width;
        s.y = (s.y + s.vy * step + height) % height;
        const twinkle = 0.45 + 0.55 * Math.sin(t * s.speed + s.phase);
        const alpha = (isDark ? 0.85 : 0.48) * twinkle;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `hsla(${s.hue}, 90%, 88%, ${alpha})`
          : `hsla(${s.hue}, 78%, 45%, ${alpha})`;
        ctx.fill();

        if (pointer.active) {
          const dx = s.x - pointer.x;
          const dy = s.y - pointer.y;
          const distSq = dx * dx + dy * dy;
          if (distSq < pointerRadSq) {
            const dist = Math.sqrt(distSq);
            ctx.beginPath();
            ctx.moveTo(s.x, s.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = isDark
              ? `rgba(147, 197, 253, ${(1 - dist / 155) * 0.36})`
              : `rgba(37, 99, 235, ${(1 - dist / 155) * 0.24})`;
            ctx.lineWidth = 0.9;
            ctx.stroke();
          }
        }
      }

      meteorCooldown -= step;
      if (!reducedMotion && meteorCooldown <= 0 && meteors.length < 2) {
        meteorCooldown = 165;
        meteors.push({
          x: width * (0.2 + Math.random() * 0.75),
          y: height * (0.04 + Math.random() * 0.28),
          vx: -(6 + Math.random() * 5),
          vy: 2.8 + Math.random() * 2.6,
          life: 0,
          maxLife: 48 + Math.random() * 26,
          len: 75 + Math.random() * 65
        });
      }
      for (let i = meteors.length - 1; i >= 0; i--) {
        const m = meteors[i]!;
        m.x += m.vx * step;
        m.y += m.vy * step;
        m.life += step;
        const alpha = Math.sin((m.life / m.maxLife) * Math.PI) * (isDark ? 0.9 : 0.55);
        const norm = Math.hypot(m.vx, m.vy) || 1;
        const tx = m.x - (m.vx / norm) * m.len;
        const ty = m.y - (m.vy / norm) * m.len;
        const grad = ctx.createLinearGradient(m.x, m.y, tx, ty);
        grad.addColorStop(0, isDark ? `rgba(224,242,254,${alpha})` : `rgba(37,99,235,${alpha})`);
        grad.addColorStop(1, "rgba(96,165,250,0)");
        ctx.beginPath();
        ctx.moveTo(m.x, m.y);
        ctx.lineTo(tx, ty);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        if (m.life >= m.maxLife) meteors.splice(i, 1);
      }
    };

    const drawVaporwave = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const horizonY = height * 0.54;
      const cx = width * 0.5;
      const sunR = Math.min(width, height) * 0.17;
      const sunY = horizonY - sunR * 0.52;
      const sunGrad = ctx.createLinearGradient(cx, sunY - sunR, cx, sunY + sunR);
      if (isDark) {
        sunGrad.addColorStop(0, "rgba(253, 224, 71, 0.58)");
        sunGrad.addColorStop(0.52, "rgba(249, 115, 22, 0.56)");
        sunGrad.addColorStop(1, "rgba(255, 46, 147, 0.68)");
      } else {
        sunGrad.addColorStop(0, "rgba(251, 191, 36, 0.45)");
        sunGrad.addColorStop(0.55, "rgba(244, 114, 182, 0.4)");
        sunGrad.addColorStop(1, "rgba(219, 39, 119, 0.38)");
      }
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = sunGrad;
      ctx.fillRect(cx - sunR, sunY - sunR, sunR * 2, sunR * 2);
      ctx.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 6; i++) {
        ctx.fillRect(cx - sunR, sunY + sunR * (0.12 + i * 0.15), sunR * 2, 1.8 + i * 1.45);
      }
      ctx.restore();

      const hGlow = ctx.createLinearGradient(0, horizonY - 26, 0, horizonY + 34);
      hGlow.addColorStop(0, "rgba(255, 46, 147, 0)");
      hGlow.addColorStop(0.5, isDark ? "rgba(255, 46, 147, 0.48)" : "rgba(219, 39, 119, 0.22)");
      hGlow.addColorStop(1, "rgba(0, 240, 255, 0)");
      ctx.fillStyle = hGlow;
      ctx.fillRect(0, horizonY - 26, width, 60);

      const gridH = height - horizonY;
      const scroll = (t * 0.012) % 1;
      ctx.lineWidth = 1;
      const rows = 14;
      for (let i = 0; i <= rows; i++) {
        const linear = (i + scroll) / rows;
        const depth = linear * linear;
        const y = horizonY + depth * gridH;
        const alpha = (isDark ? 0.42 : 0.22) * (0.25 + depth * 0.75);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.strokeStyle = `rgba(255, 46, 147, ${alpha})`;
        ctx.stroke();
      }
      for (let i = -16; i <= 16; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * (width / 18), horizonY);
        ctx.lineTo(cx + i * (width / 4.2), height);
        ctx.strokeStyle = isDark ? "rgba(0, 240, 255, 0.28)" : "rgba(8, 145, 178, 0.16)";
        ctx.stroke();
      }
    };

    const drawSakura = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const p of petals) {
        p.x += (p.vx + Math.sin(t * p.swaySpeed + p.swayPhase) * 0.55) * step;
        p.y += p.vy * step;
        p.rot += p.vRot * step;
        p.tilt += 0.022 * step;
        if (p.y > height + 24) {
          p.y = -20;
          p.x = Math.random() * width;
        }
        if (p.x > width + 24) p.x = -20;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(p.tilt)));
        if (sakuraPetalSprite) {
          const drawSize = p.size * 2.2;
          ctx.globalAlpha = p.alpha;
          ctx.drawImage(sakuraPetalSprite, -drawSize * 0.5, -drawSize * 0.5, drawSize, drawSize);
        } else {
          ctx.fillStyle = `rgba(251, 113, 133, ${p.alpha})`;
          ctx.beginPath();
          ctx.arc(0, 0, p.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    };

    const drawCyberRain = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      const isTokyo = scene === "neon-tokyo";
      const sweepY = ((t * 1.15) % (height + 160)) - 80;
      const sweepGrad = ctx.createLinearGradient(0, sweepY - 50, 0, sweepY + 50);
      sweepGrad.addColorStop(0, "rgba(0,0,0,0)");
      sweepGrad.addColorStop(
        0.5,
        isTokyo
          ? isDark
            ? "rgba(236, 72, 153, 0.13)"
            : "rgba(219, 39, 119, 0.08)"
          : isDark
            ? "rgba(16, 185, 129, 0.14)"
            : "rgba(13, 148, 136, 0.08)"
      );
      sweepGrad.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = sweepGrad;
      ctx.fillRect(0, sweepY - 50, width, 100);

      const lineW = isTokyo ? 1.8 : 1.5;
      const halfW = lineW * 0.5;
      for (const s of streaks) {
        s.y += s.speed * step;
        if (s.y - s.len > height) s.y = -Math.random() * 140;
        const sprite = isTokyo && s.pink ? cyberPinkStreak : cyberPrimaryStreak;
        if (sprite) {
          ctx.globalAlpha = s.alpha;
          ctx.drawImage(sprite, s.x - halfW, s.y - s.len, lineW, s.len);
        }
      }
      ctx.globalAlpha = 1;

      // Batch droplet heads into 1-2 paths instead of per-streak fill calls
      ctx.beginPath();
      for (const s of streaks) {
        if (isTokyo && s.pink) continue;
        ctx.moveTo(s.x + 1.8, s.y);
        ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
      }
      ctx.fillStyle = isTokyo
        ? "rgba(6, 182, 212, 0.65)"
        : isDark
          ? "rgba(16, 185, 129, 0.65)"
          : "rgba(13, 148, 136, 0.38)";
      ctx.fill();

      if (isTokyo) {
        ctx.beginPath();
        for (const s of streaks) {
          if (!s.pink) continue;
          ctx.moveTo(s.x + 1.8, s.y);
          ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
        }
        ctx.fillStyle = "rgba(244, 63, 148, 0.65)";
        ctx.fill();
      }
    };

    const drawOcean = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < 4; i++) {
        const baseX = width * (0.16 + i * 0.24) + Math.sin(t * 0.008 + i * 1.6) * 45;
        const grad = ctx.createLinearGradient(baseX, 0, baseX + 90, height * 0.78);
        grad.addColorStop(0, isDark ? "rgba(34, 211, 238, 0.14)" : "rgba(8, 145, 178, 0.1)");
        grad.addColorStop(1, "rgba(34, 211, 238, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(baseX - 38, 0);
        ctx.lineTo(baseX + 38, 0);
        ctx.lineTo(baseX + 145, height * 0.82);
        ctx.lineTo(baseX - 10, height * 0.82);
        ctx.closePath();
        ctx.fill();
      }
      for (const b of plankton) {
        b.y += b.vy * step;
        b.x += Math.sin(t * 0.015 + b.phase) * 0.35 * step;
        if (b.y < -20) {
          b.y = height + 20;
          b.x = Math.random() * width;
        }
        const pulse = 0.55 + 0.45 * Math.sin(t * 0.025 + b.phase);
        const sprite = b.cyan ? oceanCyanSprite : oceanBlueSprite;
        if (sprite) {
          const rad = b.r * 2.2;
          ctx.globalAlpha = pulse;
          ctx.drawImage(sprite, b.x - rad, b.y - rad, rad * 2, rad * 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawSolar = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      if (solarCoronaSprite) {
        const coronaR = Math.max(width, height) * 0.72;
        ctx.drawImage(
          solarCoronaSprite,
          width * 0.5 - coronaR,
          height * 1.05 - coronaR,
          coronaR * 2,
          coronaR * 2
        );
      }
      for (const e of embers) {
        e.y += e.vy * step;
        e.x += (e.vx + Math.sin(t * 0.03 + e.phase) * 0.45) * step;
        if (e.y < -15) {
          e.y = height + 10;
          e.x = Math.random() * width;
        }
        const flicker = 0.5 + 0.5 * Math.sin(t * 0.08 + e.phase);
        const fade = Math.max(0.15, Math.min(1, (e.y / height) * 1.25));
        const sprite = e.hot ? emberHotSprite : emberWarmSprite;
        if (sprite) {
          const rad = e.r * 3;
          ctx.globalAlpha = flicker * fade;
          ctx.drawImage(sprite, e.x - rad, e.y - rad, rad * 2, rad * 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawFluidRibbons = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const palettes: Record<"aurora" | "liquid-prism" | "dock", [string, string, string]> = {
        aurora: isDark
          ? ["rgba(56, 189, 248, 0.24)", "rgba(168, 85, 247, 0.2)", "rgba(45, 212, 191, 0.18)"]
          : ["rgba(14, 165, 233, 0.16)", "rgba(139, 92, 246, 0.14)", "rgba(20, 184, 166, 0.13)"],
        "liquid-prism": isDark
          ? ["rgba(232, 121, 249, 0.26)", "rgba(34, 211, 238, 0.24)", "rgba(251, 191, 36, 0.16)"]
          : ["rgba(217, 70, 239, 0.16)", "rgba(6, 182, 212, 0.16)", "rgba(245, 158, 11, 0.12)"],
        dock: isDark
          ? ["rgba(244, 114, 182, 0.24)", "rgba(168, 85, 247, 0.22)", "rgba(56, 189, 248, 0.2)"]
          : ["rgba(236, 72, 153, 0.15)", "rgba(139, 92, 246, 0.14)", "rgba(14, 165, 233, 0.13)"]
      };
      const colors = palettes[scene as "aurora" | "liquid-prism" | "dock"];
      for (let w = 0; w < 3; w++) {
        ctx.beginPath();
        const baseY = height * (0.28 + w * 0.22);
        const amp = 42 + w * 18;
        ctx.moveTo(0, height);
        for (let x = 0; x <= width + 40; x += 36) {
          const y =
            baseY +
            Math.sin(x * 0.0042 + t * (0.011 + w * 0.003) + w * 2.1) * amp +
            Math.cos(x * 0.0024 - t * 0.008 + w) * (amp * 0.55);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(width, height);
        ctx.closePath();
        const g = ctx.createLinearGradient(0, baseY - amp, 0, baseY + height * 0.42);
        g.addColorStop(0, colors[w]!);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fill();
      }
    };

    const drawObsidianGold = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.strokeStyle = isDark ? "rgba(212, 175, 55, 0.11)" : "rgba(161, 98, 7, 0.09)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let r = 80; r <= 320; r += 60) {
        ctx.moveTo(r, 0);
        ctx.arc(0, 0, r, 0, Math.PI / 2);
        ctx.moveTo(width - r, height);
        ctx.arc(width, height, r, Math.PI, Math.PI * 1.5);
      }
      ctx.stroke();
      ctx.restore();
      for (const m of goldMotes) {
        m.y += m.vy * step;
        m.x += Math.sin(t * 0.012 + m.phase) * 0.22 * step;
        if (m.y < -12) {
          m.y = height + 12;
          m.x = Math.random() * width;
        }
        const shimmer = 0.45 + 0.55 * Math.sin(t * 0.04 + m.phase);
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `rgba(244, 211, 108, ${0.55 * shimmer})`
          : `rgba(180, 120, 20, ${0.32 * shimmer})`;
        ctx.fill();
      }
    };

    // NEW SCENE #1: Matrix Katakana/Hex Digital Waterfall (pre-rendered glyph atlas — zero per-frame fillText!)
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

    // NEW SCENE #2: Nordic Frost 3D Depth-of-Field Snowfall (offscreen sprite blit)
    const drawSnowfall = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.vy * step;
        f.x += (f.vx + Math.sin(t * 0.014 + f.phase) * 0.5) * step;
        if (f.y > height + 16) {
          f.y = -14;
          f.x = Math.random() * width;
        }
        if (f.x > width + 16) f.x = -14;
        if (f.x < -16) f.x = width + 14;
        if (snowSprite) {
          const rad = f.r * 2;
          ctx.globalAlpha = f.alpha;
          ctx.drawImage(snowSprite, f.x - rad, f.y - rad, rad * 2, rad * 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    // NEW SCENE #3: Rainy Lo-Fi Window Droplets + Warm City Bokeh
    // 1 pre-composited static bokeh blit + 2 batched vector trail strokes + 1 batched head fill
    // = 4 ultra-cheap draw calls per frame (zero per-frame gradients or per-drop image resampling!)
    const drawRainGlass = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      if (rainBokehLayer) {
        ctx.globalAlpha = 0.82 + 0.18 * Math.sin(t * 0.015);
        ctx.drawImage(rainBokehLayer, 0, 0, width, height);
        ctx.globalAlpha = 1;
      }

      for (const d of glassDrops) {
        d.y += d.vy * step;
        if (d.y - d.len > height) {
          d.y = -Math.random() * 80;
          d.x = Math.random() * width;
        }
      }

      // Batched upper soft raindrop trails
      ctx.beginPath();
      for (const d of glassDrops) {
        const midY = d.y - d.len * 0.45;
        ctx.moveTo(d.x, d.y - d.len);
        ctx.lineTo(d.x, midY);
      }
      ctx.strokeStyle = isDark ? "rgba(254, 243, 199, 0.14)" : "rgba(120, 113, 108, 0.1)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Batched lower crisp raindrop trails
      ctx.beginPath();
      for (const d of glassDrops) {
        const midY = d.y - d.len * 0.48;
        ctx.moveTo(d.x, midY);
        ctx.lineTo(d.x, d.y);
      }
      ctx.strokeStyle = isDark ? "rgba(254, 243, 199, 0.34)" : "rgba(120, 113, 108, 0.23)";
      ctx.lineWidth = 1.45;
      ctx.stroke();

      // Single batched path for all raindrop specular heads
      ctx.beginPath();
      for (const d of glassDrops) {
        ctx.moveTo(d.x + d.r, d.y);
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      }
      ctx.fillStyle = isDark ? "rgba(254, 243, 199, 0.55)" : "rgba(120, 113, 108, 0.35)";
      ctx.fill();
    };

    // NEW SCENE #4: Hyperdrive 3D Star-Tunnel Warp Speed (depth-bucketed batched strokes)
    const drawWarpSpeed = (step: number) => {
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.48;
      // 3 depth tiers × 2 hues = 6 draw calls instead of 115
      const buckets: Array<Array<[number, number, number, number]>> = [[], [], [], [], [], []];
      for (const s of warpStars) {
        const prevZ = s.z;
        s.z -= 0.011 * step;
        if (s.z <= 0.04) {
          s.x = (Math.random() - 0.5) * width * 1.4;
          s.y = (Math.random() - 0.5) * height * 1.4;
          s.z = 1;
          continue;
        }
        const sx = cx + (s.x / s.z) * 0.45;
        const sy = cy + (s.y / s.z) * 0.45;
        const px = cx + (s.x / prevZ) * 0.45;
        const py = cy + (s.y / prevZ) * 0.45;
        const tier = s.z < 0.35 ? 2 : s.z < 0.68 ? 1 : 0;
        const hueOffset = s.hue === 200 ? 0 : 3;
        buckets[hueOffset + tier]!.push([px, py, sx, sy]);
      }
      const tiers: Array<[number, number]> = [
        [0.24, 0.9],
        [0.52, 1.5],
        [0.85, 2.2]
      ];
      for (let hIdx = 0; hIdx < 2; hIdx++) {
        const hue = hIdx === 0 ? 200 : 250;
        for (let tier = 0; tier < 3; tier++) {
          const lines = buckets[hIdx * 3 + tier]!;
          if (lines.length === 0) continue;
          const [alphaScale, lw] = tiers[tier]!;
          const alpha = alphaScale * (isDark ? 0.85 : 0.46);
          ctx.beginPath();
          for (const [px, py, sx, sy] of lines) {
            ctx.moveTo(px, py);
            ctx.lineTo(sx, sy);
          }
          ctx.strokeStyle = isDark
            ? `hsla(${hue}, 95%, 78%, ${alpha})`
            : `hsla(${hue}, 82%, 45%, ${alpha})`;
          ctx.lineWidth = lw;
          ctx.stroke();
        }
      }
    };

    // NEW SCENE #5: Emerald Forest Glowing Fireflies Swarm (offscreen sprite blit)
    const drawFireflies = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const f of fireflies) {
        f.x += (f.vx + Math.sin(t * 0.012 + f.phase) * 0.35) * step;
        f.y += (f.vy + Math.cos(t * 0.015 + f.phase) * 0.3) * step;
        if (f.x < -20) f.x = width + 20;
        if (f.x > width + 20) f.x = -20;
        if (f.y < -20) f.y = height + 20;
        if (f.y > height + 20) f.y = -20;
        const sWave = 0.5 + 0.5 * Math.sin(t * f.speed + f.phase);
        const glow = 0.25 + 0.75 * sWave * sWave;
        const sprite = f.lime ? fireflyLimeSprite : fireflyMintSprite;
        if (sprite) {
          const rad = f.r * 4.5;
          ctx.globalAlpha = glow;
          ctx.drawImage(sprite, f.x - rad, f.y - rad, rad * 2, rad * 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    // NEW SCENE #6: Eastern Sumi-e Drifting Ink-Wash Clouds (direct ellipse sprite blit)
    const drawInkWash = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      if (!inkCloudSprite) return;
      for (const c of inkClouds) {
        c.x += c.vx * step;
        if (c.x < -c.rx) c.x = width + c.rx;
        if (c.x > width + c.rx) c.x = -c.rx;
        const cy = c.y + Math.sin(t * 0.006 + c.phase) * 24;
        ctx.drawImage(inkCloudSprite, c.x - c.rx, cy - c.ry, c.rx * 2, c.ry * 2);
      }
    };

    // NEW SCENE #7: Atelier Silver — Precision Drafting Crosshairs (batched background grid)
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

    // NEW SCENE #8: Kyoto Editorial — Cool Jade-Silver Gallery Daylight & Drifting Ink Mist
    const drawKyotoMist = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      if (kyotoBeamSprite) {
        const beamX = width * (0.72 + Math.sin(t * 0.004) * 0.05);
        const beamR = width * 0.65;
        ctx.drawImage(kyotoBeamSprite, beamX - beamR, height * 0.25 - beamR, beamR * 2, beamR * 2);
      }
      if (kyotoCloudSprite) {
        for (const c of inkClouds) {
          c.x += c.vx * 0.65 * step;
          if (c.x < -c.rx) c.x = width + c.rx;
          if (c.x > width + c.rx) c.x = -c.rx;
          const cy = c.y + Math.sin(t * 0.005 + c.phase) * 18;
          ctx.drawImage(kyotoCloudSprite, c.x - c.rx, cy - c.ry, c.rx * 2, c.ry * 2);
        }
      }
    };

    // NEW SCENE #9: Kinetic Atelier — Pointer-Reactive Magnetic Vector Compass Field (batched strokes)
    let fieldCursorX = width * 0.62;
    let fieldCursorY = height * 0.34;
    const drawKineticField = (t: number, step: number) => {
      ctx.clearRect(0, 0, width, height);
      const targetX = pointer.active ? pointer.x : width * (0.58 + Math.cos(t * 0.006) * 0.18);
      const targetY = pointer.active ? pointer.y : height * (0.34 + Math.sin(t * 0.008) * 0.14);
      const ease = Math.min(1, 0.085 * step);
      fieldCursorX += (targetX - fieldCursorX) * ease;
      fieldCursorY += (targetY - fieldCursorY) * ease;

      if (kineticHaloSprite) {
        const haloR = Math.min(width, height) * 0.48;
        ctx.drawImage(
          kineticHaloSprite,
          fieldCursorX - haloR,
          fieldCursorY - haloR,
          haloR * 2,
          haloR * 2
        );
      }

      // Magnetic gossamer vector needles batched into 1 base path + 4 accent alpha buckets
      const gridStep = width < 640 ? 52 : 44;
      const radius = 260;
      const radiusSq = radius * radius;
      const accentBuckets: Array<Array<[number, number, number, number]>> = [[], [], [], []];
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = gridStep * 0.6; gx < width; gx += gridStep) {
        for (let gy = gridStep * 0.6; gy < height; gy += gridStep) {
          const dx = fieldCursorX - gx;
          const dy = fieldCursorY - gy;
          const distSq = dx * dx + dy * dy;
          const baseWave = Math.sin(gx * 0.008 + gy * 0.006 + t * 0.012) * 0.35;
          if (distSq < radiusSq) {
            const influence = 1 - Math.sqrt(distSq) / radius;
            const angle = Math.atan2(dy, dx) * influence + baseWave * (1 - influence);
            const halfLen = 3.2 + influence * 4.2;
            const cos = Math.cos(angle) * halfLen;
            const sin = Math.sin(angle) * halfLen;
            if (influence > 0.04) {
              const bIdx = Math.min(3, Math.floor(influence * 4));
              accentBuckets[bIdx]!.push([gx - cos, gy - sin, gx + cos, gy + sin]);
              continue;
            }
          }
          const cos = Math.cos(baseWave) * 3.2;
          const sin = Math.sin(baseWave) * 3.2;
          ctx.moveTo(gx - cos, gy - sin);
          ctx.lineTo(gx + cos, gy + sin);
        }
      }
      ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.075)" : "rgba(15, 23, 42, 0.055)";
      ctx.stroke();

      for (let b = 0; b < 4; b++) {
        const segs = accentBuckets[b]!;
        if (segs.length === 0) continue;
        const midInf = (b + 0.5) / 4;
        const alpha = (isDark ? 0.11 : 0.085) + midInf * (isDark ? 0.34 : 0.26);
        ctx.beginPath();
        for (const [x1, y1, x2, y2] of segs) {
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
        ctx.strokeStyle = isDark
          ? `rgba(96, 165, 250, ${alpha.toFixed(3)})`
          : `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
        ctx.stroke();
      }
    };

    // Live AI Activity Signal integration (zero React re-renders!)
    let activity = getThemeActivitySnapshot();
    const unsubActivity = subscribeThemeActivity((next) => {
      activity = next;
    });
    let smoothEnergy = 0.08;

    const targetEnergyForPhase = (phase: typeof activity.phase) =>
      phase === "streaming"
        ? 1.0
        : phase === "tool"
          ? 0.88
          : phase === "thinking"
            ? 0.72
            : phase === "done"
              ? 0.28
              : 0.08;

    // NEW SCENE #10: Optical Prism — Soft Volumetric Floating Prism Clouds (sprite blits, zero full-screen fillRect)
    const drawOpticalPrism = (sec: number, energy: number) => {
      ctx.clearRect(0, 0, width, height);
      const pxNorm = pointer.active ? pointer.x / Math.max(1, width) : 0.5;
      const a = isDark ? 0.065 + energy * 0.22 : 0.045 + energy * 0.14;
      const blobs = [
        { x: isDark ? 0.24 : 0.22, y: 0.14, r: isDark ? 0.48 : 0.5, alpha: a, p: 0, sprite: prismCyanSprite },
        {
          x: isDark ? 0.78 : 0.8,
          y: isDark ? 0.22 : 0.24,
          r: 0.44,
          alpha: a * (isDark ? 0.72 : 0.55),
          p: 1.4,
          sprite: prismIndigoSprite
        }
      ];

      for (const b of blobs) {
        if (!b.sprite) continue;
        const cx = width * b.x + Math.sin(sec * 0.28 + b.p) * 48 + (pxNorm - 0.5) * 60;
        const cy = height * b.y + Math.cos(sec * 0.22 + b.p) * 32;
        const rad = Math.max(width * b.r, 300) + energy * 80;
        ctx.globalAlpha = b.alpha;
        ctx.drawImage(b.sprite, cx - rad, cy - rad, rad * 2, rad * 2);
      }
      ctx.globalAlpha = 1;
    };

    // NEW SCENE #11: Monolith Lens — Centered Sculptural Dome Halo & Vermilion Breathing Pulse
    const drawMonolithAura = (sec: number, energy: number) => {
      ctx.clearRect(0, 0, width, height);
      const pxNorm = pointer.active ? pointer.x / Math.max(1, width) : 0.5;
      const cx = width * 0.5 + (pxNorm - 0.5) * 42;
      const cy = height * 0.46;
      const rad = Math.min(width * 0.52, 440) * (1 + Math.sin(sec * 0.9) * 0.04);

      if (monolithBaseSprite) {
        ctx.globalAlpha = isDark ? 0.04 + energy * 0.06 : 0.025 + energy * 0.04;
        ctx.drawImage(monolithBaseSprite, cx - rad, cy - rad, rad * 2, rad * 2);
      }
      if (monolithHotSprite) {
        ctx.globalAlpha = isDark
          ? energy > 0.2
            ? energy * 0.16
            : 0.02
          : energy > 0.2
            ? energy * 0.095
            : 0.012;
        ctx.drawImage(monolithHotSprite, cx - rad * 0.8, cy - rad * 0.8, rad * 1.6, rad * 1.6);
      }
      ctx.globalAlpha = 1;

      if (energy > 0.22) {
        for (let k = 0; k < 2; k++) {
          const ph = (sec * 0.24 + k * 0.5) % 1;
          const r = 80 + ph * rad * 0.72;
          const al = Math.sin(ph * Math.PI) * (energy - 0.18) * (isDark ? 0.22 : 0.14);
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.strokeStyle = isDark ? `rgba(240, 90, 54, ${al})` : `rgba(217, 72, 38, ${al})`;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
      }
    };

    // NEW SCENE #12: Chrono Studio — Premium Breathing Halo Skin + Switchable 3-Skin Precision Core
    // (A: vernier 游标环 | B: arc 弧光环 | C: orbit 星轨环)
    // Automatically yields to the embedded LiveWorkbench ChronoMiniDial inside active sessions
    // so it NEVER overlaps Right LiveWorkbench step lists or conversation text!
    const drawChronoHalo = (sec: number, energy: number) => {
      ctx.clearRect(0, 0, width, height);
      const isDesktop = width > 900;
      const inProjectOrSettings =
        window.location.pathname.includes("/projects/") ||
        window.location.pathname.includes("/settings") ||
        Boolean(document.querySelector(".live-workbench-panel"));

      if (inProjectOrSettings) {
        // Whisper-soft top-edge ambient breathing glow ONLY (zero occlusion over text or workbench!)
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
          g.addColorStop(0, isDark ? `rgba(147, 197, 253, ${alpha})` : `rgba(59, 130, 246, ${alpha * 0.75})`);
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

      // 1) Outer Breathing Halo Bloom (Battle of Balls inspired luminous aura)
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

      // 2) Multi-layered Conic Iridescent Breathing Ring Belt + Silk Filament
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
        // Layered soft glow stroke instead of costly Canvas2D shadowBlur Gaussian pass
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

      // 3) Expanding Breathing Ripple + 6 Twinkling Orbiting Stardust Pearls (Active / Done)
      if (auraStrength > 0.28) {
        const ripPhase = (sec * 0.35) % 1;
        const ripR = rHalo + 8 + ripPhase * (isDesktop ? 48 : 30);
        const ripA = Math.sin(ripPhase * Math.PI) * auraStrength * (isDark ? 0.34 : 0.24);
        ctx.beginPath();
        ctx.arc(cx, cy, ripR, 0, Math.PI * 2);
        ctx.strokeStyle = isDone
          ? `rgba(110, 231, 183, ${ripA})`
          : `rgba(186, 230, 253, ${ripA})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        for (let p = 0; p < 6; p++) {
          const baseAng =
            (p / 6) * Math.PI * 2 + (p % 2 === 0 ? auraRot * 1.15 : revAura * 0.9);
          const orbitR =
            rHalo + (p % 2 === 0 ? 13 : 22) + Math.sin(sec * 1.8 + p * 1.4) * 4.5;
          const px = cx + Math.cos(baseAng) * orbitR;
          const py = cy + Math.sin(baseAng) * orbitR;
          const twinkle = 0.55 + 0.45 * Math.sin(sec * 2.4 + p * 1.9);
          const pAlpha = auraStrength * twinkle * (isDark ? 0.88 : 0.7);

          const pBloom = ctx.createRadialGradient(px, py, 0, px, py, 13 + breath * 5);
          if (isDone) {
            pBloom.addColorStop(0, `rgba(167, 243, 208, ${pAlpha})`);
            pBloom.addColorStop(0.5, `rgba(16, 185, 129, ${pAlpha * 0.32})`);
            pBloom.addColorStop(1, "rgba(0,0,0,0)");
          } else {
            pBloom.addColorStop(0, `rgba(255, 255, 255, ${pAlpha})`);
            pBloom.addColorStop(
              0.45,
              p % 2 === 0
                ? `rgba(125, 211, 252, ${pAlpha * 0.42})`
                : `rgba(196, 181, 253, ${pAlpha * 0.38})`
            );
            pBloom.addColorStop(1, "rgba(0,0,0,0)");
          }
          ctx.fillStyle = pBloom;
          ctx.beginPath();
          ctx.arc(px, py, 13 + breath * 5, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.arc(px, py, p % 2 === 0 ? 2.2 : 1.6, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${pAlpha})`;
          ctx.fill();
        }
      }

      // 4) Switchable Inner Precision Core (vernier | arc | orbit)
      const dialAlpha = isDark ? 0.2 + energy * 0.16 : 0.17 + energy * 0.14;
      const skin = dialSkinRef.current;
      const labelText = activity.label || "READY";

      if (skin === "arc") {
        // B · 12 Sculpted Rounded Ceramic Bezel Segments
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
            if (lit > 0.35) {
              ctx.beginPath();
              ctx.arc(cx, cy, rSeg, a0, a1);
              ctx.strokeStyle = isDone
                ? `rgba(16, 185, 129, ${0.18 * lit})`
                : `rgba(${isDark ? "186, 230, 253" : "51, 65, 85"}, ${0.14 * lit})`;
              ctx.lineWidth = (isDesktop ? 6 : 4.2) * 1.9;
              ctx.stroke();
            }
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

        ctx.font = `500 ${isDesktop ? 10.5 : 8.5}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isDone
          ? isDark
            ? "#6ee7b7"
            : "#059669"
          : `rgba(${inkRGB}, ${0.55 + energy * 0.35})`;
        ctx.fillText(labelText, cx, cy);
      } else if (skin === "orbit") {
        // C · Clean Coaxial 2D Planetary Orbit Core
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

        for (let c = 0; c < 4; c++) {
          const ca = (c / 4) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(
            cx + Math.cos(ca) * rOuterTrack,
            cy + Math.sin(ca) * rOuterTrack,
            1.5,
            0,
            Math.PI * 2
          );
          ctx.fillStyle = `rgba(${inkRGB}, ${dialAlpha * 1.1})`;
          ctx.fill();
        }

        const tailSpan = 0.65 + energy * 0.4;
        if (typeof ctx.createConicGradient === "function") {
          const tailGrad = ctx.createConicGradient(primaryAng - tailSpan, cx, cy);
          const tCol = isDone ? "110, 231, 183" : isDark ? "255, 255, 255" : "30, 41, 59";
          tailGrad.addColorStop(0, `rgba(${tCol}, 0)`);
          tailGrad.addColorStop(tailSpan / (Math.PI * 2), `rgba(${tCol}, ${0.65 + energy * 0.3})`);
          tailGrad.addColorStop(
            Math.min(0.99, tailSpan / (Math.PI * 2) + 0.01),
            `rgba(${tCol}, 0)`
          );
          ctx.beginPath();
          ctx.arc(cx, cy, rOuterTrack, primaryAng - tailSpan, primaryAng);
          ctx.strokeStyle = tailGrad;
          ctx.lineWidth = 2.1;
          ctx.lineCap = "round";
          ctx.stroke();
        }

        const ox = cx + Math.cos(primaryAng) * rOuterTrack;
        const oy = cy + Math.sin(primaryAng) * rOuterTrack;
        const oGlow = ctx.createRadialGradient(ox, oy, 0, ox, oy, 15);
        oGlow.addColorStop(
          0,
          isDone
            ? "rgba(110, 231, 183, 0.9)"
            : isDark
              ? "rgba(255,255,255,0.9)"
              : "rgba(30,41,59,0.55)"
        );
        oGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = oGlow;
        ctx.beginPath();
        ctx.arc(ox, oy, 15, 0, Math.PI * 2);
        ctx.fill();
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

        const coreR = (isDesktop ? 10 : 7) + breath * 2.2;
        const coreGlow = ctx.createRadialGradient(cx, cy, 1, cx, cy, coreR * 2.6);
        coreGlow.addColorStop(
          0,
          isDone
            ? "rgba(110, 231, 183, 0.55)"
            : isDark
              ? `rgba(186, 224, 255, ${0.32 + energy * 0.3})`
              : `rgba(100, 116, 139, ${0.18 + energy * 0.18})`
        );
        coreGlow.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = coreGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * 2.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, coreR * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = isDone
          ? isDark
            ? "#6ee7b7"
            : "#10b981"
          : isDark
            ? "#ffffff"
            : "#0f172a";
        ctx.fill();
      } else {
        // A · Handless Orbital Vernier Focus Ring (Default)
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

        ctx.font = `500 ${isDesktop ? 10.5 : 8.5}px "JetBrains Mono", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = isDone
          ? isDark
            ? "#6ee7b7"
            : "#059669"
          : `rgba(${inkRGB}, ${0.55 + energy * 0.35})`;
        ctx.fillText(labelText, cx, cy);
      }

      ctx.restore();
    };

    const mechanicalRuntime = isMechanicalScene ? createMechanicalRuntime() : null;
    const extraRuntime = !isMechanicalScene && EXTRA_AMBIENT_SCENE_IDS.has(scene)
      ? createExtraSceneRuntime(width, height)
      : null;
    const customRenderer = getCustomAmbientSceneRenderer(scene);

    // VSync-aligned adaptive loop:
    // - Normal: 13.5ms gate hits exact integer VSyncs (60fps on 60Hz/120Hz, 72fps on 144Hz)
    //   instead of 35ms (which skipped 2/3 frames on 60Hz -> choppy 20fps!).
    // - Physics steps scale by delta time (`step = dt * 48`) so motion stays silky at any FPS.
    // - Adaptive governor detects slow browsers / software rendering and smoothly downscales
    //   pixel budget + disables expensive backdrop-filter blur (`data-omni-perf-tier="eco"`).
    let lastDrawTime = 0;
    let prevRafTick = 0;

    const renderFrame = (rafNow = performance.now()) => {
      if (disposed) return;
      const rawRafDelta = prevRafTick > 0 ? rafNow - prevRafTick : 16.7;
      prevRafTick = rafNow;

      const effectiveInterval = Math.max(minSceneIntervalMs, governor.frameIntervalMs);
      if (
        !document.hidden &&
        (lastDrawTime === 0 || rafNow - lastDrawTime >= effectiveInterval)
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
        } else if (mechanicalRuntime) {
          mechanicalRuntime.draw(ctx, scene as Parameters<typeof mechanicalRuntime.draw>[1], {
            width,
            height,
            sec,
            isDark,
            energy: smoothEnergy,
            pointer
          });
        } else if (extraRuntime) {
          extraRuntime.draw(ctx, scene as ExtraAmbientSceneKind, {
            width,
            height,
            sec,
            frame: t,
            dt,
            isDark,
            energy: smoothEnergy,
            pointer
          });
        } else if (scene === "cosmos") drawCosmos(t, step);
        else if (scene === "vaporwave") drawVaporwave(t);
        else if (scene === "sakura") drawSakura(t, step);
        else if (scene === "cyber" || scene === "neon-tokyo") drawCyberRain(t, step);
        else if (scene === "ocean") drawOcean(t, step);
        else if (scene === "solar") drawSolar(t, step);
        else if (scene === "obsidian-gold") drawObsidianGold(t, step);
        else if (scene === "matrix") drawMatrix(t, step);
        else if (scene === "snowfall") drawSnowfall(t, step);
        else if (scene === "rain-glass") drawRainGlass(t, step);
        else if (scene === "warp-speed") drawWarpSpeed(step);
        else if (scene === "fireflies") drawFireflies(t, step);
        else if (scene === "ink-wash") drawInkWash(t, step);
        else if (scene === "atelier-grid") drawAtelierGrid(t, step);
        else if (scene === "kyoto-mist") drawKyotoMist(t, step);
        else if (scene === "kinetic-field") drawKineticField(t, step);
        else if (scene === "optical-prism") drawOpticalPrism(sec, smoothEnergy);
        else if (scene === "monolith-aura") drawMonolithAura(sec, smoothEnergy);
        else if (scene === "chrono-halo") drawChronoHalo(sec, smoothEnergy);
        else drawFluidRibbons(t);

        const drawCostMs = performance.now() - drawStart;
        if (!reducedMotion && governor.recordFrame(rawRafDelta, drawCostMs)) {
          syncPerfTierAttribute();
          resize(true);
        }
      }
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      disposed = true;
      if (getLocalRenderMode() === "auto" && !isSoftwareGpu) {
        delete document.documentElement.dataset.omniPerfTier;
      }
      unsubActivity();
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", handleWindowResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [scene, resolvedTheme, forceEco]);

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
