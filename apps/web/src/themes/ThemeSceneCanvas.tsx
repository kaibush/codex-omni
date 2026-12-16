import { useEffect, useRef } from "react";
import type { ResolvedTheme } from "@/context/theme-provider";
import type { UiThemeId } from "./registry";

type SceneKind =
  | "cosmos"
  | "vaporwave"
  | "sakura"
  | "cyber"
  | "neon-tokyo"
  | "ocean"
  | "solar"
  | "aurora"
  | "liquid-prism"
  | "dock"
  | "obsidian-gold";

const CANVAS_THEME_SET = new Set<UiThemeId>([
  "cosmos",
  "vaporwave",
  "sakura",
  "cyber",
  "neon-tokyo",
  "ocean",
  "solar",
  "aurora",
  "liquid-prism",
  "dock",
  "obsidian-gold"
]);

export function hasCanvasScene(theme: UiThemeId): theme is SceneKind {
  return CANVAS_THEME_SET.has(theme);
}

/**
 * Lightweight 60fps HTML5 Canvas generative backdrop engine.
 * - DPR-capped at 1.5 for smooth mobile & iOS battery performance.
 * - Auto-pauses when tab is hidden.
 * - Renders a single crisp static composition when `prefers-reduced-motion` is enabled.
 */
export function ThemeSceneCanvas({
  theme,
  resolvedTheme
}: {
  theme: SceneKind;
  resolvedTheme: ResolvedTheme;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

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

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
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

    // Seeded deterministic PRNG so scenes look rich immediately on frame 0
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Scene state containers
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
      pink: theme === "neon-tokyo" && rand() > 0.52,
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

    // 6. OBSIDIAN-GOLD luxury dust motes
    const goldMotes = Array.from({ length: Math.round(44 * density) }, () => ({
      x: rand() * width,
      y: rand() * height,
      r: 0.9 + rand() * 2.1,
      vy: -(0.12 + rand() * 0.3),
      phase: rand() * Math.PI * 2
    }));

    let frame = 0;

    const drawCosmos = (t: number) => {
      ctx.clearRect(0, 0, width, height);

      // Subtle deep nebula glow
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

      // Stars & interactive constellation web near pointer
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i]!;
        s.x += s.vx;
        s.y += s.vy;
        if (s.x < 0) s.x = width;
        if (s.x > width) s.x = 0;
        if (s.y < 0) s.y = height;
        if (s.y > height) s.y = 0;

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
          const dist = Math.hypot(dx, dy);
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

      // Shooting stars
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
        const p = m.life / m.maxLife;
        const alpha = Math.sin(p * Math.PI) * (isDark ? 0.9 : 0.55);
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

      // Glowing banded retro sun
      const sunR = Math.min(width, height) * 0.17;
      const sunY = horizonY - sunR * 0.52;
      const sunGrad = ctx.createLinearGradient(cx, sunY - sunR, cx, sunY + sunR);
      if (isDark) {
        sunGrad.addColorStop(0, "rgba(253, 224, 71, 0.58)");
        sunGrad.addColorStop(0.52, "rgba(249, 115, 22, 0.56)");
        sunGrad.addColorStop(1, "rgba(255, 46, 147, 0.68)");
      } else {
        sunGrad.addColorStop(0, "rgba(251, 191, 36, 0.52)");
        sunGrad.addColorStop(0.55, "rgba(244, 114, 182, 0.45)");
        sunGrad.addColorStop(1, "rgba(219, 39, 119, 0.42)");
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, sunY, sunR, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = sunGrad;
      ctx.fillRect(cx - sunR, sunY - sunR, sunR * 2, sunR * 2);

      // Iconic horizontal sun scanline cutouts on lower half
      ctx.globalCompositeOperation = "destination-out";
      for (let i = 0; i < 6; i++) {
        const y = sunY + sunR * (0.12 + i * 0.15);
        const h = 1.8 + i * 1.45;
        ctx.fillRect(cx - sunR, y, sunR * 2, h);
      }
      ctx.restore();

      // Horizon laser glow
      const hGlow = ctx.createLinearGradient(0, horizonY - 26, 0, horizonY + 34);
      hGlow.addColorStop(0, "rgba(255, 46, 147, 0)");
      hGlow.addColorStop(0.5, isDark ? "rgba(255, 46, 147, 0.48)" : "rgba(219, 39, 119, 0.22)");
      hGlow.addColorStop(1, "rgba(0, 240, 255, 0)");
      ctx.fillStyle = hGlow;
      ctx.fillRect(0, horizonY - 26, width, 60);

      // Scrolling 3D perspective synthwave grid
      const gridH = height - horizonY;
      const scroll = (t * 0.012) % 1;
      ctx.lineWidth = 1;

      // Perspective horizontal lines rushing forward
      const rows = 14;
      for (let i = 0; i <= rows; i++) {
        const linear = (i + scroll) / rows;
        const depth = linear * linear; // exponential perspective spacing
        const y = horizonY + depth * gridH;
        const alpha = (isDark ? 0.42 : 0.22) * (0.25 + depth * 0.75);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.strokeStyle = `rgba(255, 46, 147, ${alpha})`;
        ctx.stroke();
      }

      // Radiating vertical perspective lines
      const cols = 16;
      for (let i = -cols; i <= cols; i++) {
        const topX = cx + i * (width / 18);
        const botX = cx + i * (width / 4.2);
        ctx.beginPath();
        ctx.moveTo(topX, horizonY);
        ctx.lineTo(botX, height);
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
        if (isDark) {
          grad.addColorStop(0, `rgba(255, 228, 238, ${p.alpha})`);
          grad.addColorStop(0.65, `rgba(251, 113, 133, ${p.alpha * 0.85})`);
          grad.addColorStop(1, `rgba(244, 63, 94, ${p.alpha * 0.2})`);
        } else {
          grad.addColorStop(0, `rgba(255, 241, 245, ${p.alpha})`);
          grad.addColorStop(0.6, `rgba(251, 113, 133, ${p.alpha * 0.72})`);
          grad.addColorStop(1, `rgba(244, 114, 182, ${p.alpha * 0.28})`);
        }

        // Authentic notched cherry blossom petal bezier silhouette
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
      const isTokyo = theme === "neon-tokyo";

      // Subtle animated horizontal radar sweep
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
        if (s.y - s.len > height) {
          s.y = -Math.random() * 140;
        }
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

        // Bright rain head pulse
        ctx.beginPath();
        ctx.arc(s.x, s.y, 1.8, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, s.alpha * 1.45)})`;
        ctx.fill();
      }
    };

    const drawOcean = (t: number) => {
      ctx.clearRect(0, 0, width, height);

      // Volumetric swaying underwater caustic shafts from surface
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

      // Bioluminescent bokeh orbs drifting upward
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

      // Warm molten corona glow along bottom edge
      const corona = ctx.createRadialGradient(
        width * 0.5,
        height * 1.05,
        30,
        width * 0.5,
        height * 1.05,
        Math.max(width, height) * 0.72
      );
      corona.addColorStop(0, isDark ? "rgba(249, 115, 22, 0.28)" : "rgba(234, 88, 12, 0.14)");
      corona.addColorStop(0.55, isDark ? "rgba(239, 68, 68, 0.1)" : "rgba(251, 146, 60, 0.06)");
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
        g.addColorStop(0, `rgba(255, 247, 237, ${(isDark ? 0.85 : 0.5) * flicker * fade})`);
        g.addColorStop(0.4, `rgba(${rgb}, ${(isDark ? 0.7 : 0.42) * flicker * fade})`);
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
      const colors = palettes[theme as "aurora" | "liquid-prism" | "dock"];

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

      // Subtle Art Deco geometric champagne-gold corner fan arcs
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

      // Floating brushed gold dust motes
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

    const renderFrame = () => {
      if (disposed) return;
      if (!document.hidden) {
        frame += 1;
        const t = reducedMotion ? 120 : frame;
        if (theme === "cosmos") drawCosmos(t);
        else if (theme === "vaporwave") drawVaporwave(t);
        else if (theme === "sakura") drawSakura(t);
        else if (theme === "cyber" || theme === "neon-tokyo") drawCyberRain(t);
        else if (theme === "ocean") drawOcean(t);
        else if (theme === "solar") drawSolar(t);
        else if (theme === "obsidian-gold") drawObsidianGold(t);
        else drawFluidRibbons(t);
      }
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();

    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [theme, resolvedTheme]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
