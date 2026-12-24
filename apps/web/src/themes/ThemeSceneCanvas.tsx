import { useEffect, useRef } from "react";
import type { ResolvedTheme } from "@/context/theme-provider";
import { getThemeActivitySnapshot, subscribeThemeActivity } from "./activity-signal";
import {
  EXTRA_AMBIENT_SCENE_IDS,
  getCustomAmbientSceneRenderer,
  type ExtraAmbientSceneKind
} from "./ambient-scenes-catalog";
import { createExtraSceneRuntime } from "./ambient-scenes-extra";
import type { ChronoDialSkin, SceneIntensityMode } from "./layout-config";
import type { UiSceneKind } from "./registry";

export type ActiveSceneKind = Exclude<UiSceneKind, "none">;

const MATRIX_GLYPHS = "01アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホABCDEF";

const INTENSITY_OPACITY: Record<SceneIntensityMode, number> = {
  subtle: 0.48,
  balanced: 0.88,
  vivid: 1
};

/**
 * Lightweight 60fps HTML5 Canvas generative backdrop engine supporting 47 distinct
 * procedural worlds — reactive to live AI activity signals, intensity levels, and Chrono dial skins.
 */
export function ThemeSceneCanvas({
  scene,
  resolvedTheme,
  dialSkin = "vernier",
  intensity = "balanced"
}: {
  scene: ActiveSceneKind;
  resolvedTheme: ResolvedTheme;
  dialSkin?: ChronoDialSkin | undefined;
  intensity?: SceneIntensityMode | undefined;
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

    const SOFT_DIFFUSE_SCENES = new Set<string>([
      "optical-prism",
      "monolith-aura",
      "pearl-bokeh",
      "breathing-mesh",
      "nebula-bloom",
      "watercolor-bloom",
      "ink-wash",
      "kyoto-mist",
      "aurora",
      "liquid-prism",
      "dock"
    ]);
    const maxDpr = SOFT_DIFFUSE_SCENES.has(scene) ? 1 : 1.25;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const onPointerMove = (e: PointerEvent) => {
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.active = true;
    };
    const onPointerLeave = () => {
      pointer.active = false;
    };

    window.addEventListener("resize", resize, { passive: true });
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave, { passive: true });

    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const isMobileWidth = width < 640;
    const density = isMobileWidth ? 0.65 : 1;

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

    let frame = 0;

    const drawCosmos = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const neb = ctx.createRadialGradient(
        width * 0.72,
        height * 0.22,
        20,
        width * 0.72,
        height * 0.22,
        Math.max(width, height) * 0.55
      );
      if (isDark) {
        neb.addColorStop(0, "rgba(96, 165, 250, 0.2)");
        neb.addColorStop(0.5, "rgba(139, 92, 246, 0.1)");
        neb.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        neb.addColorStop(0, "rgba(59, 130, 246, 0.14)");
        neb.addColorStop(0.5, "rgba(139, 92, 246, 0.08)");
        neb.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = neb;
      ctx.fillRect(0, 0, width, height);

      for (const s of stars) {
        s.x = (s.x + s.vx + width) % width;
        s.y = (s.y + s.vy + height) % height;
        const twinkle = 0.45 + 0.55 * Math.sin(t * s.speed + s.phase);
        const alpha = (isDark ? 0.85 : 0.48) * twinkle;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark
          ? `hsla(${s.hue}, 90%, 88%, ${alpha})`
          : `hsla(${s.hue}, 78%, 45%, ${alpha})`;
        ctx.fill();

        if (pointer.active) {
          const dist = Math.hypot(s.x - pointer.x, s.y - pointer.y);
          if (dist < 155) {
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

      if (!reducedMotion && frame % 165 === 45 && meteors.length < 2) {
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
        m.x += m.vx;
        m.y += m.vy;
        m.life += 1;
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

    const drawSakura = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const p of petals) {
        p.x += p.vx + Math.sin(t * p.swaySpeed + p.swayPhase) * 0.55;
        p.y += p.vy;
        p.rot += p.vRot;
        p.tilt += 0.022;
        if (p.y > height + 24) {
          p.y = -20;
          p.x = Math.random() * width;
        }
        if (p.x > width + 24) p.x = -20;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.cos(p.tilt)));
        const grad = ctx.createRadialGradient(0, -p.size * 0.2, 0.5, 0, 0, p.size);
        grad.addColorStop(0, `rgba(255, 236, 244, ${p.alpha})`);
        grad.addColorStop(0.62, `rgba(251, 113, 133, ${p.alpha * 0.78})`);
        grad.addColorStop(1, `rgba(244, 114, 182, ${p.alpha * 0.22})`);
        const s = p.size;
        ctx.beginPath();
        ctx.moveTo(0, s * 0.55);
        ctx.bezierCurveTo(-s * 0.75, s * 0.15, -s * 0.65, -s * 0.65, -s * 0.12, -s * 0.52);
        ctx.lineTo(0, -s * 0.34);
        ctx.lineTo(s * 0.12, -s * 0.52);
        ctx.bezierCurveTo(s * 0.65, -s * 0.65, s * 0.75, s * 0.15, 0, s * 0.55);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();
      }
    };

    const drawCyberRain = (t: number) => {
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

      for (const s of streaks) {
        s.y += s.speed;
        if (s.y - s.len > height) s.y = -Math.random() * 140;
        const rgb = isTokyo
          ? s.pink
            ? "244, 63, 148"
            : "6, 182, 212"
          : isDark
            ? "16, 185, 129"
            : "13, 148, 136";
        const grad = ctx.createLinearGradient(s.x, s.y - s.len, s.x, s.y);
        grad.addColorStop(0, `rgba(${rgb}, 0)`);
        grad.addColorStop(0.75, `rgba(${rgb}, ${s.alpha * 0.55})`);
        grad.addColorStop(1, `rgba(${rgb}, ${s.alpha})`);
        ctx.beginPath();
        ctx.moveTo(s.x, s.y - s.len);
        ctx.lineTo(s.x, s.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = isTokyo ? 1.7 : 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, s.alpha * 1.45)})`;
        ctx.fill();
      }
    };

    const drawOcean = (t: number) => {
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
        b.y += b.vy;
        b.x += Math.sin(t * 0.015 + b.phase) * 0.35;
        if (b.y < -20) {
          b.y = height + 20;
          b.x = Math.random() * width;
        }
        const pulse = 0.55 + 0.45 * Math.sin(t * 0.025 + b.phase);
        const rgb = b.cyan ? "34, 211, 238" : "56, 189, 248";
        const g = ctx.createRadialGradient(b.x, b.y, 0.5, b.x, b.y, b.r * 2.2);
        g.addColorStop(0, `rgba(${rgb}, ${(isDark ? 0.65 : 0.38) * pulse})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r * 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const drawSolar = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const corona = ctx.createRadialGradient(
        width * 0.5,
        height * 1.05,
        30,
        width * 0.5,
        height * 1.05,
        Math.max(width, height) * 0.72
      );
      corona.addColorStop(0, isDark ? "rgba(249, 115, 22, 0.28)" : "rgba(217, 119, 6, 0.14)");
      corona.addColorStop(0.55, isDark ? "rgba(239, 68, 68, 0.1)" : "rgba(245, 158, 11, 0.06)");
      corona.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = corona;
      ctx.fillRect(0, 0, width, height);
      for (const e of embers) {
        e.y += e.vy;
        e.x += e.vx + Math.sin(t * 0.03 + e.phase) * 0.45;
        if (e.y < -15) {
          e.y = height + 10;
          e.x = Math.random() * width;
        }
        const flicker = 0.5 + 0.5 * Math.sin(t * 0.08 + e.phase);
        const fade = Math.max(0.15, Math.min(1, (e.y / height) * 1.25));
        const rgb = e.hot ? "251, 191, 36" : "249, 115, 22";
        const g = ctx.createRadialGradient(e.x, e.y, 0.3, e.x, e.y, e.r * 3);
        g.addColorStop(0, `rgba(255, 247, 237, ${(isDark ? 0.85 : 0.45) * flicker * fade})`);
        g.addColorStop(0.4, `rgba(${rgb}, ${(isDark ? 0.7 : 0.38) * flicker * fade})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(e.x, e.y, e.r * 3, 0, Math.PI * 2);
        ctx.fill();
      }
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

    const drawObsidianGold = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.strokeStyle = isDark ? "rgba(212, 175, 55, 0.11)" : "rgba(161, 98, 7, 0.09)";
      ctx.lineWidth = 1;
      for (let r = 80; r <= 320; r += 60) {
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI / 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(width, height, r, Math.PI, Math.PI * 1.5);
        ctx.stroke();
      }
      ctx.restore();
      for (const m of goldMotes) {
        m.y += m.vy;
        m.x += Math.sin(t * 0.012 + m.phase) * 0.22;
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

    // NEW SCENE #1: Matrix Katakana/Hex Digital Waterfall
    const drawMatrix = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      ctx.font = "13px 'JetBrains Mono', ui-monospace, monospace";
      for (const drop of matrixDrops) {
        drop.y += drop.speed;
        if (drop.y - drop.trail * 16 > height) {
          drop.y = -Math.random() * 120;
        }
        for (let k = 0; k < drop.trail; k++) {
          const gy = drop.y - k * 16;
          if (gy < -16 || gy > height + 16) continue;
          const idx = (drop.offset + k + Math.floor(t * 0.08)) % MATRIX_GLYPHS.length;
          const ch = MATRIX_GLYPHS[idx] ?? "1";
          const fade = 1 - k / drop.trail;
          if (k === 0) {
            ctx.fillStyle = isDark ? "rgba(220, 252, 231, 0.85)" : "rgba(21, 128, 61, 0.55)";
          } else {
            ctx.fillStyle = isDark
              ? `rgba(34, 197, 94, ${fade * 0.48})`
              : `rgba(22, 163, 74, ${fade * 0.24})`;
          }
          ctx.fillText(ch, drop.x, gy);
        }
      }
    };

    // NEW SCENE #2: Nordic Frost 3D Depth-of-Field Snowfall
    const drawSnowfall = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx + Math.sin(t * 0.014 + f.phase) * 0.5;
        if (f.y > height + 16) {
          f.y = -14;
          f.x = Math.random() * width;
        }
        if (f.x > width + 16) f.x = -14;
        if (f.x < -16) f.x = width + 14;
        const g = ctx.createRadialGradient(f.x, f.y, 0.2, f.x, f.y, f.r * 2);
        if (isDark) {
          g.addColorStop(0, `rgba(240, 249, 255, ${f.alpha})`);
          g.addColorStop(1, "rgba(186, 230, 253, 0)");
        } else {
          g.addColorStop(0, `rgba(255, 255, 255, ${f.alpha})`);
          g.addColorStop(0.55, `rgba(125, 211, 252, ${f.alpha * 0.42})`);
          g.addColorStop(1, "rgba(186, 230, 253, 0)");
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 2, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // NEW SCENE #3: Rainy Lo-Fi Window Droplets + Warm City Bokeh
    const drawRainGlass = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      // Warm soft cafe window bokeh lights
      for (const b of bokeh) {
        const pulse = 0.72 + 0.28 * Math.sin(t * 0.015 + b.phase);
        const rgb = b.warm ? "245, 158, 11" : "56, 189, 248";
        const g = ctx.createRadialGradient(b.x, b.y, 2, b.x, b.y, b.r);
        g.addColorStop(0, `rgba(${rgb}, ${(isDark ? 0.16 : 0.1) * pulse})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Glass raindrops sliding down with specular trails
      for (const d of glassDrops) {
        d.y += d.vy;
        if (d.y - d.len > height) {
          d.y = -Math.random() * 80;
          d.x = Math.random() * width;
        }
        const grad = ctx.createLinearGradient(d.x, d.y - d.len, d.x, d.y);
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(1, isDark ? "rgba(254, 243, 199, 0.38)" : "rgba(120, 113, 108, 0.26)");
        ctx.beginPath();
        ctx.moveTo(d.x, d.y - d.len);
        ctx.lineTo(d.x, d.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = d.r * 0.9;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(254, 243, 199, 0.55)" : "rgba(120, 113, 108, 0.35)";
        ctx.fill();
      }
    };

    // NEW SCENE #4: Hyperdrive 3D Star-Tunnel Warp Speed
    const drawWarpSpeed = () => {
      ctx.clearRect(0, 0, width, height);
      const cx = width * 0.5;
      const cy = height * 0.48;
      for (const s of warpStars) {
        const prevZ = s.z;
        s.z -= 0.011;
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
        const alpha = (1 - s.z) * (isDark ? 0.78 : 0.42);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(sx, sy);
        ctx.strokeStyle = isDark
          ? `hsla(${s.hue}, 95%, 78%, ${alpha})`
          : `hsla(${s.hue}, 82%, 45%, ${alpha})`;
        ctx.lineWidth = Math.max(0.8, (1 - s.z) * 2.4);
        ctx.stroke();
      }
    };

    // NEW SCENE #5: Emerald Forest Glowing Fireflies Swarm
    const drawFireflies = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const f of fireflies) {
        f.x += f.vx + Math.sin(t * 0.012 + f.phase) * 0.35;
        f.y += f.vy + Math.cos(t * 0.015 + f.phase) * 0.3;
        if (f.x < -20) f.x = width + 20;
        if (f.x > width + 20) f.x = -20;
        if (f.y < -20) f.y = height + 20;
        if (f.y > height + 20) f.y = -20;
        const glow = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * f.speed + f.phase), 2);
        const rgb = f.lime ? "163, 230, 53" : "52, 211, 153";
        const g = ctx.createRadialGradient(f.x, f.y, 0.3, f.x, f.y, f.r * 4.5);
        g.addColorStop(0, `rgba(240, 253, 244, ${(isDark ? 0.9 : 0.5) * glow})`);
        g.addColorStop(0.35, `rgba(${rgb}, ${(isDark ? 0.65 : 0.36) * glow})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r * 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // NEW SCENE #6: Eastern Sumi-e Drifting Ink-Wash Clouds
    const drawInkWash = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      for (const c of inkClouds) {
        c.x += c.vx;
        if (c.x < -c.rx) c.x = width + c.rx;
        if (c.x > width + c.rx) c.x = -c.rx;
        const cy = c.y + Math.sin(t * 0.006 + c.phase) * 24;
        ctx.save();
        ctx.translate(c.x, cy);
        ctx.scale(1, c.ry / c.rx);
        const g = ctx.createRadialGradient(0, 0, 10, 0, 0, c.rx);
        if (isDark) {
          g.addColorStop(0, "rgba(214, 211, 209, 0.09)");
          g.addColorStop(0.6, "rgba(120, 113, 108, 0.04)");
          g.addColorStop(1, "rgba(0, 0, 0, 0)");
        } else {
          g.addColorStop(0, "rgba(41, 37, 36, 0.085)");
          g.addColorStop(0.6, "rgba(87, 83, 78, 0.035)");
          g.addColorStop(1, "rgba(255, 255, 255, 0)");
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    // NEW SCENE #7: Atelier Silver — Precision Drafting Crosshairs & Sapphire/Cyan Optical Reticle
    let smoothX = width * 0.55;
    let smoothY = height * 0.42;
    const drawAtelierGrid = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const targetX = pointer.active ? pointer.x : width * (0.52 + 0.14 * Math.sin(t * 0.008));
      const targetY = pointer.active ? pointer.y : height * (0.44 + 0.1 * Math.cos(t * 0.006));
      smoothX += (targetX - smoothX) * 0.09;
      smoothY += (targetY - smoothY) * 0.09;

      const step = 48;
      const accentRgb = isDark ? "56, 189, 248" : "37, 99, 235";
      ctx.lineWidth = 1;

      for (let gx = step; gx < width; gx += step) {
        for (let gy = step; gy < height; gy += step) {
          const dist = Math.hypot(gx - smoothX, gy - smoothY);
          if (dist < 180) {
            const boost = (1 - dist / 180) * (isDark ? 0.5 : 0.36);
            ctx.strokeStyle = `rgba(${accentRgb}, ${boost.toFixed(3)})`;
          } else {
            ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.075)" : "rgba(15, 23, 42, 0.07)";
          }
          ctx.beginPath();
          ctx.moveTo(gx - 3, gy);
          ctx.lineTo(gx + 3, gy);
          ctx.moveTo(gx, gy - 3);
          ctx.lineTo(gx, gy + 3);
          ctx.stroke();
        }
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
    const drawKyotoMist = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const beamX = width * (0.72 + Math.sin(t * 0.004) * 0.05);
      const beam = ctx.createRadialGradient(beamX, height * 0.12, 20, beamX, height * 0.25, width * 0.65);
      if (isDark) {
        beam.addColorStop(0, "rgba(52, 211, 153, 0.07)");
        beam.addColorStop(0.5, "rgba(148, 163, 184, 0.03)");
        beam.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        beam.addColorStop(0, "rgba(255, 255, 255, 0.65)");
        beam.addColorStop(0.55, "rgba(29, 99, 84, 0.045)");
        beam.addColorStop(1, "rgba(246, 247, 245, 0)");
      }
      ctx.fillStyle = beam;
      ctx.fillRect(0, 0, width, height);

      for (const c of inkClouds) {
        c.x += c.vx * 0.65;
        if (c.x < -c.rx) c.x = width + c.rx;
        if (c.x > width + c.rx) c.x = -c.rx;
        const cy = c.y + Math.sin(t * 0.005 + c.phase) * 18;
        ctx.save();
        ctx.translate(c.x, cy);
        ctx.scale(1, c.ry / c.rx);
        const g = ctx.createRadialGradient(0, 0, 8, 0, 0, c.rx);
        if (isDark) {
          g.addColorStop(0, "rgba(203, 213, 225, 0.055)");
          g.addColorStop(1, "rgba(0, 0, 0, 0)");
        } else {
          g.addColorStop(0, "rgba(29, 99, 84, 0.045)");
          g.addColorStop(1, "rgba(246, 247, 245, 0)");
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, c.rx, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    };

    // NEW SCENE #9: Kinetic Atelier — Pointer-Reactive Magnetic Vector Compass Field & Soft Tonal Caustics
    let fieldCursorX = width * 0.62;
    let fieldCursorY = height * 0.34;
    const drawKineticField = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      const targetX = pointer.active ? pointer.x : width * (0.58 + Math.cos(t * 0.006) * 0.18);
      const targetY = pointer.active ? pointer.y : height * (0.34 + Math.sin(t * 0.008) * 0.14);
      fieldCursorX += (targetX - fieldCursorX) * 0.085;
      fieldCursorY += (targetY - fieldCursorY) * 0.085;

      // Single-hue ultra-low-opacity optical caustic halo (creative-web-craft <= 8% tonal discipline)
      const halo = ctx.createRadialGradient(
        fieldCursorX,
        fieldCursorY,
        12,
        fieldCursorX,
        fieldCursorY,
        Math.min(width, height) * 0.48
      );
      if (isDark) {
        halo.addColorStop(0, "rgba(96, 165, 250, 0.09)");
        halo.addColorStop(0.5, "rgba(59, 130, 246, 0.03)");
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
      } else {
        halo.addColorStop(0, "rgba(37, 99, 235, 0.075)");
        halo.addColorStop(0.55, "rgba(37, 99, 235, 0.022)");
        halo.addColorStop(1, "rgba(255, 255, 255, 0)");
      }
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, width, height);

      // Magnetic gossamer vector needles that orient smoothly toward the focal field
      const step = width < 640 ? 52 : 44;
      const radius = 260;
      ctx.lineWidth = 1;
      for (let gx = step * 0.6; gx < width; gx += step) {
        for (let gy = step * 0.6; gy < height; gy += step) {
          const dx = fieldCursorX - gx;
          const dy = fieldCursorY - gy;
          const dist = Math.hypot(dx, dy);
          const influence = Math.max(0, 1 - dist / radius);
          const baseWave = Math.sin(gx * 0.008 + gy * 0.006 + t * 0.012) * 0.35;
          const angle =
            influence > 0.01
              ? Math.atan2(dy, dx) * influence + baseWave * (1 - influence)
              : baseWave;
          const halfLen = 3.2 + influence * 4.2;
          const cos = Math.cos(angle) * halfLen;
          const sin = Math.sin(angle) * halfLen;

          if (influence > 0.04) {
            const alpha = (isDark ? 0.11 : 0.085) + influence * (isDark ? 0.34 : 0.26);
            ctx.strokeStyle = isDark
              ? `rgba(96, 165, 250, ${alpha.toFixed(3)})`
              : `rgba(37, 99, 235, ${alpha.toFixed(3)})`;
          } else {
            ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.075)" : "rgba(15, 23, 42, 0.055)";
          }
          ctx.beginPath();
          ctx.moveTo(gx - cos, gy - sin);
          ctx.lineTo(gx + cos, gy + sin);
          ctx.stroke();
        }
      }
    };

    // Live AI Activity Signal integration (zero React re-renders!)
    let activity = getThemeActivitySnapshot();
    const unsubActivity = subscribeThemeActivity((next) => {
      activity = next;
    });
    let smoothEnergy = 0.08;
    let lastPerf = performance.now();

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

    // NEW SCENE #10: Optical Prism — Soft Volumetric Floating Prism Clouds (Zero horizontal lines!)
    const drawOpticalPrism = (sec: number, energy: number) => {
      ctx.clearRect(0, 0, width, height);
      const pxNorm = pointer.active ? pointer.x / Math.max(1, width) : 0.5;
      const a = isDark ? 0.065 + energy * 0.22 : 0.045 + energy * 0.14;
      const blobs = isDark
        ? [
            { x: 0.24, y: 0.14, r: 0.48, c: `rgba(56, 189, 248, ${a})`, p: 0 },
            { x: 0.78, y: 0.22, r: 0.44, c: `rgba(129, 140, 248, ${a * 0.72})`, p: 1.4 }
          ]
        : [
            { x: 0.22, y: 0.14, r: 0.5, c: `rgba(56, 189, 248, ${a})`, p: 0 },
            { x: 0.8, y: 0.24, r: 0.44, c: `rgba(99, 102, 241, ${a * 0.55})`, p: 1.4 }
          ];

      ctx.save();
      for (const b of blobs) {
        const cx = width * b.x + Math.sin(sec * 0.28 + b.p) * 48 + (pxNorm - 0.5) * 60;
        const cy = height * b.y + Math.cos(sec * 0.22 + b.p) * 32;
        const rad = Math.max(width * b.r, 300) + energy * 80;
        const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, rad);
        g.addColorStop(0, b.c);
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, width, height);
      }
      ctx.restore();
    };

    // NEW SCENE #11: Monolith Lens — Centered Sculptural Dome Halo & Vermilion Breathing Pulse
    const drawMonolithAura = (sec: number, energy: number) => {
      ctx.clearRect(0, 0, width, height);
      const pxNorm = pointer.active ? pointer.x / Math.max(1, width) : 0.5;
      const cx = width * 0.5 + (pxNorm - 0.5) * 42;
      const cy = height * 0.46;
      const rad = Math.min(width * 0.52, 440) * (1 + Math.sin(sec * 0.9) * 0.04);

      ctx.save();
      const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, rad);
      g.addColorStop(
        0,
        isDark
          ? `rgba(240, 90, 54, ${energy > 0.2 ? energy * 0.16 : 0.02})`
          : `rgba(217, 72, 38, ${energy > 0.2 ? energy * 0.095 : 0.012})`
      );
      g.addColorStop(
        0.55,
        isDark
          ? `rgba(255, 255, 255, ${0.03 + energy * 0.05})`
          : `rgba(17, 18, 20, ${0.018 + energy * 0.03})`
      );
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, width, height);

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
      ctx.restore();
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
        ctx.shadowColor = isDone
          ? `rgba(16, 185, 129, ${0.42 * breatheAmp})`
          : `rgba(125, 211, 252, ${0.42 * auraStrength * breatheAmp})`;
        ctx.shadowBlur = 14 + breath * 10;

        ctx.beginPath();
        ctx.arc(cx, cy, rHalo + breath * 4, 0, Math.PI * 2);
        ctx.strokeStyle = conic;
        ctx.lineWidth = (isDesktop ? 6 : 4) * (0.75 + breath * 0.35);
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
            ctx.save();
            if (lit > 0.35) {
              ctx.shadowColor = isDone
                ? `rgba(16, 185, 129, ${0.42 * lit})`
                : `rgba(${isDark ? "186, 230, 253" : "51, 65, 85"}, ${0.34 * lit})`;
              ctx.shadowBlur = 10;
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
            ctx.restore();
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

    const extraRuntime = EXTRA_AMBIENT_SCENE_IDS.has(scene)
      ? createExtraSceneRuntime(width, height)
      : null;
    const customRenderer = getCustomAmbientSceneRenderer(scene);

    // Cap ambient background canvas to smooth ~28fps (~35ms budget) so typing,
    // scrolling, and React renders stay silky smooth with minimal GPU pressure.
    const FRAME_INTERVAL_MS = 35;
    let lastDrawTime = 0;

    const renderFrame = (rafNow = performance.now()) => {
      if (disposed) return;
      if (!document.hidden && (lastDrawTime === 0 || rafNow - lastDrawTime >= FRAME_INTERVAL_MS)) {
        lastDrawTime = rafNow;
        const dt = Math.min(0.06, (rafNow - lastPerf) / 1000);
        lastPerf = rafNow;
        const target = targetEnergyForPhase(activity.phase);
        smoothEnergy += (target - smoothEnergy) * Math.min(1, dt * 4.5);

        frame += 1;
        const t = reducedMotion ? 120 : frame;
        const sec = reducedMotion ? 2.4 : rafNow * 0.001;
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
        } else if (extraRuntime) {
          extraRuntime.draw(ctx, scene as ExtraAmbientSceneKind, {
            width,
            height,
            sec,
            frame: t,
            isDark,
            energy: smoothEnergy,
            pointer
          });
        } else if (scene === "cosmos") drawCosmos(t);
        else if (scene === "vaporwave") drawVaporwave(t);
        else if (scene === "sakura") drawSakura(t);
        else if (scene === "cyber" || scene === "neon-tokyo") drawCyberRain(t);
        else if (scene === "ocean") drawOcean(t);
        else if (scene === "solar") drawSolar(t);
        else if (scene === "obsidian-gold") drawObsidianGold(t);
        else if (scene === "matrix") drawMatrix(t);
        else if (scene === "snowfall") drawSnowfall(t);
        else if (scene === "rain-glass") drawRainGlass(t);
        else if (scene === "warp-speed") drawWarpSpeed();
        else if (scene === "fireflies") drawFireflies(t);
        else if (scene === "ink-wash") drawInkWash(t);
        else if (scene === "atelier-grid") drawAtelierGrid(t);
        else if (scene === "kyoto-mist") drawKyotoMist(t);
        else if (scene === "kinetic-field") drawKineticField(t);
        else if (scene === "optical-prism") drawOpticalPrism(sec, smoothEnergy);
        else if (scene === "monolith-aura") drawMonolithAura(sec, smoothEnergy);
        else if (scene === "chrono-halo") drawChronoHalo(sec, smoothEnergy);
        else drawFluidRibbons(t);
      }
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      disposed = true;
      unsubActivity();
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [scene, resolvedTheme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-ambient-scene={scene}
      style={{ opacity: INTENSITY_OPACITY[intensity] ?? 0.88 }}
      className={`pointer-events-none fixed inset-0 transition-opacity duration-300 ${scene === "chrono-halo" ? "z-[3]" : "z-0"}`}
    />
  );
}
