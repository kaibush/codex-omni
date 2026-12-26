import { useEffect, useRef } from "react";
import { useTheme } from "@/context/theme-provider";
import { getThemeActivitySnapshot, subscribeThemeActivity } from "./activity-signal";
import { useLayoutPreferences, type ChronoDialSkin } from "./layout-config";
import { useLocalRenderMode } from "./local-render-mode";

const SKIN_ORDER: readonly ChronoDialSkin[] = ["vernier", "arc", "orbit"];
const SKIN_LABELS: Record<ChronoDialSkin, string> = {
  vernier: "游标环",
  arc: "弧光环",
  orbit: "星轨环"
};

/**
 * Interactive 44x44 60fps Mini Breathing-Halo Chrono Dial mounted via Theme SDK
 * inside the Right LiveWorkbench status card so active sessions get a living,
 * zero-occlusion task heartbeat & 1-click dial skin switcher.
 */
export function ChronoMiniDial({ isRunning }: { isRunning: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { uiTheme, resolvedTheme, resolvedLayout } = useTheme();
  const { updatePreferences } = useLayoutPreferences(uiTheme);
  const { mode: localRenderMode, isSoftwareGpu } = useLocalRenderMode();
  const dialSkin = resolvedLayout.dialSkin;
  const dialSkinRef = useRef<ChronoDialSkin>(dialSkin);
  dialSkinRef.current = dialSkin;
  const runningRef = useRef(isRunning);
  runningRef.current = isRunning;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const isDark = resolvedTheme === "dark";
    const isStaticMode = localRenderMode === "static";
    const isEcoMode = localRenderMode === "eco" || isSoftwareGpu;
    const reducedMotion =
      isStaticMode ||
      (typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches);

    const size = 44;
    const dpr = isEcoMode || isStaticMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    canvas.style.width = `${size}px`;
    canvas.style.height = `${size}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let activity = getThemeActivitySnapshot();
    const unsub = subscribeThemeActivity((next) => {
      activity = next;
    });
    let smoothEnergy = runningRef.current ? 0.85 : 0.14;
    let lastPerf = performance.now();
    let lastDrawTime = 0;
    let rafId = 0;
    let disposed = false;

    const draw = (rafNow = performance.now()) => {
      if (disposed) return;
      const active =
        runningRef.current ||
        activity.phase === "thinking" ||
        activity.phase === "tool" ||
        activity.phase === "streaming";
      // Throttle smoothly: ~30fps (or ~16fps in eco/software mode) when running, gentle breath when idle
      const minInterval = isEcoMode ? (active ? 62 : 160) : active ? 29 : 85;
      if (document.hidden || (lastDrawTime !== 0 && rafNow - lastDrawTime < minInterval)) {
        if (!reducedMotion) {
          rafId = window.requestAnimationFrame(draw);
        }
        return;
      }
      lastDrawTime = rafNow;
      const dt = Math.min(0.08, (rafNow - lastPerf) / 1000);
      lastPerf = rafNow;

      const isDone = !active && activity.phase === "done";
      const target = active ? 0.92 : isDone ? 0.42 : 0.14;
      smoothEnergy += (target - smoothEnergy) * Math.min(1, dt * 5);

      const sec = reducedMotion ? 1.8 : rafNow * 0.001;
      const breathWave = 0.5 - 0.5 * Math.cos(sec * (1.8 + smoothEnergy * 0.8));
      const breath = breathWave * breathWave * (3 - 2 * breathWave);
      const cx = size / 2;
      const cy = size / 2;
      const rDial = 14.5;
      const rHalo = 18;
      const inkRGB = isDark ? "232, 238, 248" : "22, 29, 42";

      ctx.clearRect(0, 0, size, size);
      ctx.save();

      // 1) Compact Breathing Halo Bloom
      const auraA = (isDone ? 0.65 : 0.22 + smoothEnergy * 0.65) * (0.65 + breath * 0.35);
      const bloom = ctx.createRadialGradient(cx, cy, rDial - 4, cx, cy, 22);
      if (isDone) {
        bloom.addColorStop(0, "rgba(0,0,0,0)");
        bloom.addColorStop(0.6, `rgba(16, 185, 129, ${(isDark ? 0.36 : 0.26) * auraA})`);
        bloom.addColorStop(1, "rgba(0,0,0,0)");
      } else {
        bloom.addColorStop(0, "rgba(0,0,0,0)");
        bloom.addColorStop(0.58, `rgba(96, 165, 250, ${(isDark ? 0.38 : 0.25) * auraA})`);
        bloom.addColorStop(0.82, `rgba(167, 139, 250, ${(isDark ? 0.16 : 0.12) * auraA})`);
        bloom.addColorStop(1, "rgba(0,0,0,0)");
      }
      ctx.fillStyle = bloom;
      ctx.beginPath();
      ctx.arc(cx, cy, 22, 0, Math.PI * 2);
      ctx.fill();

      // Outer Breathing Ring
      ctx.beginPath();
      ctx.arc(cx, cy, rHalo + breath * 1.1, 0, Math.PI * 2);
      ctx.strokeStyle = isDone
        ? `rgba(16, 185, 129, ${(isDark ? 0.72 : 0.56) * auraA})`
        : isDark
          ? `rgba(147, 197, 253, ${0.62 * auraA})`
          : `rgba(59, 130, 246, ${0.46 * auraA})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // 2) Switchable Mini Core (vernier | arc | orbit)
      const skin = dialSkinRef.current;
      if (skin === "arc") {
        const segs = 12;
        const step = (Math.PI * 2) / segs;
        const head = (sec * (1.4 + smoothEnergy * 1.4)) % segs;
        ctx.lineCap = "round";
        for (let i = 0; i < segs; i++) {
          const a0 = i * step - Math.PI * 0.5 + 0.1;
          const a1 = (i + 1) * step - Math.PI * 0.5 - 0.1;
          const dist = (head - i + segs) % segs;
          const trail = dist < 4 ? Math.pow(1 - dist / 4, 1.6) : 0;
          const lit = isDone ? 0.85 : active ? trail : breath * 0.25;
          ctx.beginPath();
          ctx.arc(cx, cy, rDial - 2, a0, a1);
          ctx.strokeStyle =
            lit > 0.15
              ? isDone
                ? `rgba(16, 185, 129, ${0.85 * lit})`
                : isDark
                  ? `rgba(255, 255, 255, ${0.9 * lit})`
                  : `rgba(15, 23, 42, ${0.72 * lit})`
              : `rgba(${inkRGB}, 0.16)`;
          ctx.lineWidth = 2.1;
          ctx.stroke();
        }
      } else if (skin === "orbit") {
        const ang = sec * (0.45 + smoothEnergy * 0.5);
        ctx.beginPath();
        ctx.arc(cx, cy, rDial - 1, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, 0.22)`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, rDial * 0.52, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, 0.16)`;
        ctx.lineWidth = 0.7;
        ctx.stroke();

        const ox = cx + Math.cos(ang) * (rDial - 1);
        const oy = cy + Math.sin(ang) * (rDial - 1);
        ctx.beginPath();
        ctx.arc(ox, oy, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = isDone ? "#10b981" : isDark ? "#ffffff" : "#0f172a";
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, 2.4 + breath * 0.6, 0, Math.PI * 2);
        ctx.fillStyle = isDone ? "#10b981" : isDark ? "#bae6fd" : "#334155";
        ctx.fill();
      } else {
        // Vernier Focus Ring
        const rot = sec * (0.35 + smoothEnergy * 0.35);
        ctx.beginPath();
        ctx.arc(cx, cy, rDial, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${inkRGB}, 0.2)`;
        ctx.lineWidth = 0.85;
        ctx.stroke();

        ctx.lineCap = "round";
        for (const offset of [0, Math.PI]) {
          ctx.beginPath();
          ctx.arc(cx, cy, rDial - 3, rot + offset - 0.45, rot + offset + 0.45);
          ctx.strokeStyle = isDone
            ? "#10b981"
            : isDark
              ? `rgba(255, 255, 255, ${0.55 + smoothEnergy * 0.4})`
              : `rgba(15, 23, 42, ${0.45 + smoothEnergy * 0.4})`;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(cx, cy, 2, 0, Math.PI * 2);
        ctx.fillStyle = isDone ? "#10b981" : isDark ? "#e2e8f0" : "#334155";
        ctx.fill();
      }

      ctx.restore();
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      disposed = true;
      unsub();
      window.cancelAnimationFrame(rafId);
    };
  }, [resolvedTheme, localRenderMode, isSoftwareGpu]);

  const cycleSkin = () => {
    const idx = SKIN_ORDER.indexOf(dialSkin);
    const next = SKIN_ORDER[(idx + 1) % SKIN_ORDER.length]!;
    updatePreferences({ dialSkin: next });
  };

  return (
    <button
      type="button"
      data-chrono-mini-dial={dialSkin}
      onClick={cycleSkin}
      title={`当前表盘：${SKIN_LABELS[dialSkin]}（点击切换 游标环 / 弧光环 / 星轨环）`}
      aria-label={`切换时仪表盘皮肤（当前：${SKIN_LABELS[dialSkin]}）`}
      className="relative grid size-11 shrink-0 place-items-center rounded-full transition-transform hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none block" />
    </button>
  );
}
