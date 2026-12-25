import { useEffect, useMemo, useRef } from "react";
import { Eye, Moon, Sun } from "lucide-react";
import {
  EXTRA_AMBIENT_SCENE_IDS,
  getAmbientSceneEntry,
  getCustomAmbientSceneRenderer,
  type ExtraAmbientSceneKind
} from "./ambient-scenes-catalog";
import { createExtraSceneRuntime } from "./ambient-scenes-extra";
import { isShaderSceneKind, WebGLShaderCanvas } from "./ambient-shaders-webgl";
import { detectSoftwareRenderer } from "./canvas-sprites";
import {
  BG_MEDIA_BLUR_PX,
  BG_MEDIA_OPACITY_VALUES,
  resolveCanvasBgMediaKind,
  type RegionBackgroundValue,
  type SceneIntensityMode
} from "./layout-config";
import { useLocalRenderMode } from "./local-render-mode";
import type { ThemePluginManifest, UiSceneKind } from "./registry";

export type PreviewStageKind = "chat" | "home" | "login" | "settings" | "empty";

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (!/^[0-9a-f]{6}$/i.test(clean)) return `rgba(56, 189, 248, ${alpha})`;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function safeHex(value: string | undefined, fallback: string): string {
  if (value && /^#[0-9a-f]{6}$/i.test(value.trim())) return value.trim();
  return fallback;
}

const INTENSITY_OPACITY: Record<SceneIntensityMode, number> = {
  subtle: 0.45,
  balanced: 0.85,
  vivid: 1
};

/**
 * Real lightweight ~20fps Canvas preview renderer inside the Plugin Workbench
 * so ALL 47+ built-in & plugin ambient scenes animate live right inside the preview box.
 */
function MiniPreviewSceneCanvas({
  scene,
  isDark,
  intensity
}: {
  scene: UiSceneKind;
  isDark: boolean;
  intensity: SceneIntensityMode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (scene === "none") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const entry = getAmbientSceneEntry(scene);
    const colA = safeHex(entry?.swatch[0], "#38bdf8");
    const colB = safeHex(entry?.swatch[1], "#818cf8");

    let w = 360;
    let h = 300;
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      w = Math.max(180, Math.round(rect.width || 360));
      h = Math.max(160, Math.round(rect.height || 300));
      canvas.width = w;
      canvas.height = h;
    };
    resize();

    const extraRuntime = EXTRA_AMBIENT_SCENE_IDS.has(scene)
      ? createExtraSceneRuntime(w, h)
      : null;
    const customRenderer = getCustomAmbientSceneRenderer(scene);

    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const pts = Array.from({ length: 28 }, () => ({
      x: rand() * w,
      y: rand() * h,
      vx: (rand() - 0.5) * 0.7,
      vy: 0.4 + rand() * 1.1,
      r: 1.2 + rand() * 3,
      p: rand() * Math.PI * 2
    }));

    let rafId = 0;
    let lastDraw = 0;
    let frame = 0;
    let disposed = false;

    const drawClassic = (sec: number) => {
      ctx.clearRect(0, 0, w, h);
      if (
        scene === "optical-prism" ||
        scene === "aurora" ||
        scene === "liquid-prism" ||
        scene === "dock" ||
        scene === "ink-wash" ||
        scene === "kyoto-mist"
      ) {
        for (let i = 0; i < 2; i++) {
          const cx = w * (i === 0 ? 0.25 : 0.76) + Math.sin(sec * 0.55 + i * 2) * 32;
          const cy = h * (i === 0 ? 0.28 : 0.74) + Math.cos(sec * 0.45 + i) * 24;
          const rad = Math.min(w, h) * 0.48;
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
          g.addColorStop(0, hexToRgba(i === 0 ? colA : colB, isDark ? 0.26 : 0.28));
          g.addColorStop(1, "rgba(0,0,0,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }
        return;
      }

      if (scene === "chrono-halo" || scene === "monolith-aura") {
        const cx = scene === "chrono-halo" ? w * 0.72 : w * 0.5;
        const cy = scene === "chrono-halo" ? h * 0.62 : h * 0.46;
        const r = Math.min(w, h) * 0.24;
        const pulse = 1 + Math.sin(sec * 1.6) * 0.08;
        const g = ctx.createRadialGradient(cx, cy, r * 0.6, cx, cy, r * 1.75 * pulse);
        g.addColorStop(0, "rgba(0,0,0,0)");
        g.addColorStop(0.55, hexToRgba(colA, isDark ? 0.28 : 0.2));
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.75 * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy, r, sec * 0.5, sec * 0.5 + Math.PI * 1.35);
        ctx.strokeStyle = hexToRgba(colB, isDark ? 0.55 : 0.42);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        return;
      }

      if (scene === "cyber" || scene === "neon-tokyo" || scene === "rain-glass" || scene === "matrix") {
        ctx.lineWidth = scene === "matrix" ? 1.4 : 1.1;
        for (const p of pts) {
          p.y = (p.y + p.vy * 2.1) % (h + 30);
          ctx.strokeStyle = hexToRgba(p.p > 3 ? colA : colB, isDark ? 0.48 : 0.34);
          ctx.beginPath();
          ctx.moveTo(p.x % w, p.y - 18);
          ctx.lineTo(p.x % w, p.y);
          ctx.stroke();
        }
        return;
      }

      if (scene === "atelier-grid" || scene === "kinetic-field") {
        const gap = 26;
        ctx.strokeStyle = hexToRgba(colA, isDark ? 0.26 : 0.2);
        ctx.lineWidth = 1;
        for (let x = 14; x < w; x += gap) {
          for (let y = 14; y < h; y += gap) {
            const ang = Math.sin(sec * 0.9 + x * 0.02 + y * 0.02) * 0.8;
            ctx.beginPath();
            ctx.moveTo(x - Math.cos(ang) * 4, y - Math.sin(ang) * 4);
            ctx.lineTo(x + Math.cos(ang) * 4, y + Math.sin(ang) * 4);
            ctx.stroke();
          }
        }
        return;
      }

      if (scene === "warp-speed") {
        const cx = w * 0.5;
        const cy = h * 0.5;
        for (const p of pts) {
          const ang = p.p;
          const dist = ((sec * 55 + p.x) % (Math.max(w, h) * 0.6));
          ctx.strokeStyle = hexToRgba(p.p > 3 ? colA : colB, isDark ? 0.5 : 0.35);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist);
          ctx.lineTo(cx + Math.cos(ang) * (dist + 16), cy + Math.sin(ang) * (dist + 16));
          ctx.stroke();
        }
        return;
      }

      // Cosmos / Sakura / Snowfall / Fireflies / Ocean / Solar / Obsidian-gold / Vaporwave
      for (const p of pts) {
        p.x = (p.x + p.vx + w) % w;
        p.y = (p.y + (scene === "fireflies" || scene === "ocean" ? -p.vy * 0.4 : p.vy * 0.6) + h) % h;
        const alpha = (0.32 + 0.35 * Math.sin(sec * 1.8 + p.p)) * (isDark ? 1 : 0.85);
        ctx.fillStyle = hexToRgba(p.p > 3 ? colA : colB, alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now = performance.now()) => {
      if (disposed) return;
      if (!document.hidden && (lastDraw === 0 || now - lastDraw >= 29)) {
        const dt = lastDraw === 0 ? 1 / 30 : Math.min(0.06, Math.max(0.008, (now - lastDraw) / 1000));
        lastDraw = now;
        frame += 1;
        const sec = now * 0.001;
        if (customRenderer) {
          customRenderer(ctx, {
            width: w,
            height: h,
            sec,
            frame,
            isDark,
            energy: 0.35,
            pointer: { x: -999, y: -999, active: false }
          });
        } else if (extraRuntime) {
          extraRuntime.draw(ctx, scene as ExtraAmbientSceneKind, {
            width: w,
            height: h,
            sec,
            frame,
            dt,
            isDark,
            energy: 0.35,
            pointer: { x: -999, y: -999, active: false }
          });
        } else {
          drawClassic(sec);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    tick();
    return () => {
      disposed = true;
      window.cancelAnimationFrame(rafId);
    };
  }, [scene, isDark]);

  if (scene === "none") return null;
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-preview-scene-canvas={scene}
      style={{ opacity: INTENSITY_OPACITY[intensity] ?? 0.85 }}
      className="pointer-events-none absolute inset-0 size-full"
    />
  );
}

/** Miniature live SVG dial showing vernier / arc / orbit distinctly */
function MiniDialBadge({ skin, accent, fg }: { skin: string; accent: string; fg: string }) {
  return (
    <svg viewBox="0 0 36 36" className="size-8 shrink-0" aria-hidden="true">
      <circle cx="18" cy="18" r="15" fill="none" stroke={accent} strokeOpacity="0.22" strokeWidth="2.5" />
      {skin === "arc" ? (
        Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
          const x1 = 18 + Math.cos(a) * 11.5;
          const y1 = 18 + Math.sin(a) * 11.5;
          const x2 = 18 + Math.cos(a + 0.34) * 11.5;
          const y2 = 18 + Math.sin(a + 0.34) * 11.5;
          return (
            <line
              key={i}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={i < 4 ? accent : fg}
              strokeOpacity={i < 4 ? 0.9 : 0.25}
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          );
        })
      ) : skin === "orbit" ? (
        <>
          <circle cx="18" cy="18" r="12" fill="none" stroke={fg} strokeOpacity="0.28" strokeWidth="0.9" />
          <circle cx="18" cy="18" r="7" fill="none" stroke={fg} strokeOpacity="0.22" strokeWidth="0.8" />
          <circle cx="28" cy="12" r="2.2" fill={accent} />
          <circle cx="13" cy="23" r="1.5" fill={fg} fillOpacity="0.65" />
          <circle cx="18" cy="18" r="1.8" fill={accent} />
        </>
      ) : (
        <>
          <circle cx="18" cy="18" r="12" fill="none" stroke={fg} strokeOpacity="0.22" strokeWidth="1" strokeDasharray="1.5 2.5" />
          <path d="M 18 6 A 12 12 0 0 1 29.4 21.5" fill="none" stroke={accent} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="18" cy="18" r="2" fill={fg} fillOpacity="0.6" />
        </>
      )}
    </svg>
  );
}

/** Rewrite plugin customCss so html[data-ui-theme="id"] applies cleanly inside the live preview stage */
function buildScopedPreviewCss(manifestId: string, rawCss: string | undefined): string {
  if (!rawCss?.trim()) return "";
  const scope = `[data-plugin-live-stage="${manifestId}"]`;
  return rawCss
    .replaceAll(`html.dark[data-ui-theme="${manifestId}"]`, `${scope}[data-preview-dark="true"]`)
    .replaceAll(`html[data-ui-theme="${manifestId}"]`, scope)
    .replace(/<\/style/gi, "")
    .replace(/@import\b[^;]*;?/gi, "");
}

const STAGE_TABS: Array<{ id: PreviewStageKind; label: string }> = [
  { id: "chat", label: "对话" },
  { id: "home", label: "首页" },
  { id: "empty", label: "启动台" },
  { id: "login", label: "登录" },
  { id: "settings", label: "设置" }
];

export function PluginLivePreviewCanvas({
  manifest,
  mode,
  stage,
  lastChangeLabel,
  onChangeStage,
  onToggleMode
}: {
  manifest: ThemePluginManifest;
  mode: "light" | "dark";
  stage: PreviewStageKind;
  lastChangeLabel?: string | null;
  onChangeStage: (next: PreviewStageKind) => void;
  onToggleMode: () => void;
}) {
  const isDark = mode === "dark";
  const tokens = isDark ? manifest.tokens.dark : manifest.tokens.light;
  const lc = manifest.layoutConfig ?? {};

  const resolveBg = (
    region: RegionBackgroundValue | undefined,
    fallback: string,
    studioDef: string
  ) => {
    if (!region || region === "theme-auto") return fallback;
    if (region === "studio-default") return studioDef;
    return region;
  };

  const bg = resolveBg(
    lc.canvasBg,
    tokens["--background"] ?? (isDark ? manifest.themeColorDark : manifest.themeColorLight),
    isDark ? "#161618" : "#ffffff"
  );
  const fg = tokens["--foreground"] ?? (isDark ? "#f3f4f6" : "#111827");
  const card = tokens["--card"] ?? (isDark ? "#182032" : "#ffffff");
  const sidebarBase =
    lc.sidebarSurface === "contrast-dark"
      ? "#101521"
      : lc.sidebarSurface === "minimal"
        ? bg
        : lc.sidebarSurface === "glass"
          ? hexToRgba(safeHex(tokens["--sidebar"], isDark ? "#111827" : "#ffffff"), 0.72)
          : tokens["--sidebar"] ?? (isDark ? "#111827" : "#f7f7f8");
  const sidebar = resolveBg(lc.sidebarBg, sidebarBase, isDark ? "#131316" : "#f7f7f8");
  const header = resolveBg(
    lc.headerBg,
    lc.headerSurface === "minimal" ? "transparent" : card,
    isDark ? "#161618" : "#ffffff"
  );
  const workbench = resolveBg(lc.workbenchBg, card, isDark ? "#161618" : "#ffffff");
  const composer = resolveBg(lc.composerBg, card, isDark ? "#1d1d21" : "#ffffff");
  const accent = tokens["--live-accent"] ?? manifest.preview.accent ?? "#0284c7";
  const border =
    tokens["--border"] ?? (isDark ? "rgba(255,255,255,0.13)" : "rgba(15,23,42,0.12)");
  const accentSoft = hexToRgba(safeHex(accent, "#0284c7"), isDark ? 0.2 : 0.12);
  const accentBorder = hexToRgba(safeHex(accent, "#0284c7"), isDark ? 0.45 : 0.38);

  const activeSceneId = (lc.ambientScene ?? manifest.scene ?? "none") as UiSceneKind;
  const activeScene = getAmbientSceneEntry(activeSceneId === "none" ? undefined : activeSceneId);
  const intensity: SceneIntensityMode = lc.sceneIntensity ?? "balanced";
  const bgMediaUrl =
    lc.canvasBgMedia && lc.canvasBgMedia !== "theme-auto" && lc.canvasBgMedia !== "none"
      ? lc.canvasBgMedia
      : null;
  const bgMediaKind = bgMediaUrl
    ? resolveCanvasBgMediaKind(bgMediaUrl, lc.canvasBgMediaKind ?? "auto")
    : "image";
  const bgMediaFit = lc.canvasBgMediaFit ?? "cover";
  const bgMediaOpacity = BG_MEDIA_OPACITY_VALUES[lc.canvasBgMediaOpacity ?? "soft"] ?? 0.28;
  const { mode: localRenderMode } = useLocalRenderMode();
  const disablePreviewBlur =
    localRenderMode === "eco" || localRenderMode === "static" || detectSoftwareRenderer();
  const pausePreviewVideo = localRenderMode === "static";
  const bgMediaBlurPx = disablePreviewBlur ? 0 : (BG_MEDIA_BLUR_PX[lc.canvasBgMediaBlur ?? "none"] ?? 0);

  const showLeftRail =
    manifest.layoutMode === "left-rail" || manifest.layoutMode === "command-split";
  const showRightRail = manifest.layoutMode === "right-rail";
  const showDock = manifest.layoutMode === "dock";
  const showTopbarProjects = manifest.layoutMode === "topbar";
  const showCommandSplitBar = manifest.layoutMode === "command-split";
  const isZenFocus = manifest.layoutMode === "zen-focus";

  const headerPreset = manifest.headerPreset ?? "adaptive";
  const chatStyle = manifest.chatStyle;
  const execStyle = lc.execRailStyle ?? "capsule";
  const composerStyle = lc.composerStyle ?? "floating";
  const sidebarRowPad =
    lc.sidebarDensity === "compact"
      ? "py-0.5 text-[8.5px]"
      : lc.sidebarDensity === "spacious"
        ? "py-2 text-[10px]"
        : "py-1 text-[9.5px]";
  const wbCardPad = lc.workbenchDensity === "compact" ? "p-1" : "p-1.5";
  const sidebarFg = lc.sidebarSurface === "contrast-dark" ? "#f1f5f9" : fg;

  const scopedCss = useMemo(
    () => buildScopedPreviewCss(manifest.id, manifest.customCss),
    [manifest.id, manifest.customCss]
  );

  const stageCssVars = {
    background: bg,
    color: fg,
    "--background": bg,
    "--foreground": fg,
    "--card": card,
    "--sidebar": sidebar,
    "--border": border,
    "--live-accent": accent,
    "--live-accent-soft": accentSoft,
    "--live-accent-border": accentBorder
  } as React.CSSProperties;

  const userBubbleStyle: React.CSSProperties =
    chatStyle === "messenger"
      ? {
          borderRadius: "14px 14px 4px 14px",
          background: accentSoft,
          border: `1px solid ${accentBorder}`
        }
      : chatStyle === "brutal-zine"
        ? {
            borderRadius: "3px",
            background: card,
            border: `2px solid ${fg}`,
            boxShadow: `3px 3px 0 0 ${fg}`
          }
        : chatStyle === "terminal"
          ? {
              borderRadius: "4px",
              fontFamily: "var(--font-mono), monospace",
              border: `1px solid ${accent}`,
              borderLeft: `3px solid ${accent}`,
              background: card
            }
          : chatStyle === "cyber-hud"
            ? {
                borderRadius: "4px",
                border: `1px solid ${accentBorder}`,
                borderLeft: `3px solid ${accent}`,
                background: accentSoft
              }
            : chatStyle === "magazine"
              ? {
                  borderRadius: "2px",
                  borderTop: `2px solid ${fg}`,
                  borderBottom: `1px solid ${border}`,
                  background: isDark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.03)",
                  fontFamily: '"Songti SC", Georgia, serif'
                }
              : {
                  borderRadius: chatStyle === "architectural" ? "8px" : "12px",
                  border: `1px solid ${border}`,
                  borderLeft:
                    chatStyle === "architectural" ? `3px solid ${fg}` : `1px solid ${border}`,
                  background: card
                };

  const assistantStyle: React.CSSProperties =
    chatStyle === "messenger"
      ? {
          borderRadius: "14px 14px 14px 4px",
          background: card,
          border: `1px solid ${border}`,
          padding: "7px 9px"
        }
      : chatStyle === "brutal-zine"
        ? {
            borderRadius: "3px",
            background: card,
            border: `2px solid ${border}`,
            boxShadow: `3px 3px 0 0 ${border}`,
            padding: "7px 9px"
          }
        : chatStyle === "terminal"
          ? {
              fontFamily: "var(--font-mono), monospace",
              border: `1px dashed ${border}`,
              borderRadius: "4px",
              padding: "6px 8px",
              background: card
            }
          : chatStyle === "cyber-hud"
            ? {
                borderRadius: "4px",
                border: `1px solid ${border}`,
                borderTop: `2px solid ${accent}`,
                padding: "7px 9px",
                background: card
              }
            : chatStyle === "magazine"
              ? {
                  fontFamily: '"Songti SC", Georgia, serif',
                  borderBottom: `1px solid ${border}`,
                  paddingBottom: "6px"
                }
              : chatStyle === "architectural"
                ? { borderLeft: `2px solid ${border}`, paddingLeft: "8px" }
                : {};

  const execRailCss: React.CSSProperties = (() => {
    switch (execStyle) {
      case "minimal":
        return { border: "0", background: "transparent", padding: "3px 4px" };
      case "left-rail":
        return {
          borderLeft: `3px solid ${accent}`,
          background: isDark ? "rgba(255,255,255,0.06)" : "rgba(15,23,42,0.045)",
          borderRadius: "0 7px 7px 0",
          padding: "4px 7px"
        };
      case "glass-pill":
        return {
          borderRadius: "999px",
          border: `1px solid ${border}`,
          background: card,
          padding: "4px 10px"
        };
      case "terminal":
        return {
          borderRadius: "4px",
          border: `1px solid ${accent}`,
          background: isDark ? "rgba(255,255,255,0.05)" : "rgba(15,23,42,0.04)",
          fontFamily: "var(--font-mono), monospace",
          padding: "4px 7px"
        };
      case "timeline-dot":
        return { borderLeft: `1.5px solid ${accent}`, padding: "3px 8px", marginLeft: "5px" };
      case "soft-chip":
        return {
          borderRadius: "9px",
          background: isDark ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.055)",
          padding: "4px 8px"
        };
      case "outlined-clean":
        return { borderRadius: "5px", border: `1px solid ${fg}`, background: bg, padding: "4px 8px" };
      case "accent-ribbon":
        return {
          borderRadius: "7px",
          border: `1px solid ${border}`,
          borderLeft: `4px solid ${accent}`,
          background: `linear-gradient(90deg, ${accentSoft}, ${card})`,
          padding: "4px 8px"
        };
      case "dashed-blueprint":
        return {
          borderRadius: "6px",
          border: `1px dashed ${accent}`,
          background: accentSoft,
          padding: "4px 8px"
        };
      case "elevated-float":
        return {
          borderRadius: "10px",
          border: `1px solid ${border}`,
          background: card,
          boxShadow: "0 6px 14px -8px rgba(0,0,0,0.3)",
          padding: "5px 8px"
        };
      case "compact-inline":
        return { padding: "1px 4px", fontSize: "9.5px", opacity: 0.85 };
      default:
        return { borderRadius: "10px", border: `1px solid ${border}`, background: card, padding: "4px 8px" };
    }
  })();

  const composerBoxStyle: React.CSSProperties =
    composerStyle === "sharp"
      ? {
          background: composer,
          borderRadius: "3px",
          border: `1.5px solid ${fg}`
        }
      : composerStyle === "docked"
        ? {
            background: composer,
            borderRadius: "10px 10px 0 0",
            border: `1px solid ${border}`,
            borderBottom: "0",
            marginBottom: "-10px"
          }
        : composerStyle === "minimal"
          ? {
              background: bg,
              borderRadius: "8px",
              border: `1px solid ${border}`,
              boxShadow: "none"
            }
          : {
              background: composer,
              borderRadius: "14px",
              border: `1px solid ${border}`,
              boxShadow: "0 8px 20px -14px rgba(0,0,0,0.28)"
            };

  const wbStyle: React.CSSProperties =
    lc.workbenchSurface === "brutal"
      ? {
          background: workbench,
          borderLeft: `2px solid ${fg}`,
          borderRadius: 0
        }
      : lc.workbenchSurface === "console"
        ? {
            background: workbench,
            borderLeft: `1px solid ${accentBorder}`
          }
        : lc.workbenchSurface === "floating" || lc.workbenchSurface === "glass"
          ? {
              background:
                lc.workbenchSurface === "glass"
                  ? hexToRgba(safeHex(workbench, isDark ? "#182032" : "#ffffff"), 0.78)
                  : workbench,
              border: `1px solid ${border}`,
              borderRadius: "12px",
              boxShadow: "0 10px 24px -16px rgba(0,0,0,0.28)"
            }
          : {
              background: workbench,
              borderLeft: `1px solid ${border}`
            };

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
      {scopedCss ? <style>{scopedCss}</style> : null}

      {/* Top Preview Bar: Stage Switcher + Light/Dark */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border/75 bg-muted/35 px-2.5 py-1.5">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
          <Eye className="size-3.5 text-[var(--live-accent)]" />
          <div className="inline-flex rounded-md border border-border/75 bg-background/85 p-0.5">
            {STAGE_TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                data-preview-stage-tab={t.id}
                onClick={() => onChangeStage(t.id)}
                className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                  stage === t.id
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {lastChangeLabel ? (
            <span className="hidden rounded-full bg-[var(--live-accent-soft)] px-2 py-0.5 text-[9.5px] font-medium text-foreground xl:inline">
              ✦ {lastChangeLabel}
            </span>
          ) : null}
          <button
            type="button"
            onClick={onToggleMode}
            className="inline-flex h-6 items-center gap-1 rounded-md border border-border/75 bg-background px-2 text-[10px] font-medium text-foreground transition-colors hover:border-foreground/30"
          >
            {isDark ? <Moon className="size-3" /> : <Sun className="size-3" />}
            <span>{isDark ? "深色" : "浅色"}</span>
          </button>
        </div>
      </div>

      {/* Live Miniature Stage */}
      <div
        data-plugin-live-stage={manifest.id}
        data-preview-dark={isDark ? "true" : "false"}
        className="relative flex min-h-[348px] flex-1 flex-col overflow-hidden text-[10.5px]"
        style={stageCssVars}
      >
        {bgMediaUrl ? (
          <div
            aria-hidden="true"
            data-preview-bg-media={bgMediaKind}
            className="pointer-events-none absolute inset-0 overflow-hidden"
          >
            {bgMediaKind === "video" ? (
              <video
                src={bgMediaUrl}
                muted
                loop
                playsInline
                autoPlay={!pausePreviewVideo}
                preload="metadata"
                className={`size-full ${bgMediaFit === "contain" ? "object-contain" : "object-cover"}`}
                style={{
                  opacity: bgMediaOpacity,
                  ...(bgMediaBlurPx > 0
                    ? { filter: `blur(${bgMediaBlurPx}px)`, transform: "scale(1.04)" }
                    : {})
                }}
              />
            ) : bgMediaFit === "tile" ? (
              <div
                className="size-full"
                style={{
                  backgroundImage: `url("${bgMediaUrl}")`,
                  backgroundRepeat: "repeat",
                  backgroundPosition: "center",
                  opacity: bgMediaOpacity,
                  ...(bgMediaBlurPx > 0
                    ? { filter: `blur(${bgMediaBlurPx}px)`, transform: "scale(1.04)" }
                    : {})
                }}
              />
            ) : (
              <img
                src={bgMediaUrl}
                alt=""
                decoding="async"
                className={`size-full select-none ${bgMediaFit === "contain" ? "object-contain" : "object-cover"}`}
                style={{
                  opacity: bgMediaOpacity,
                  ...(bgMediaBlurPx > 0
                    ? { filter: `blur(${bgMediaBlurPx}px)`, transform: "scale(1.04)" }
                    : {})
                }}
              />
            )}
          </div>
        ) : null}
        {isShaderSceneKind(activeSceneId) ? (
          <WebGLShaderCanvas
            key="preview-webgl-shader"
            scene={activeSceneId}
            resolvedTheme={isDark ? "dark" : "light"}
            intensity={intensity}
            forceEco={disablePreviewBlur}
            embedded
            className="pointer-events-none absolute inset-0 size-full"
          />
        ) : (
          <MiniPreviewSceneCanvas scene={activeSceneId} isDark={isDark} intensity={intensity} />
        )}

        {/* STAGE: LOGIN */}
        {stage === "login" ? (
          <div className="relative z-[1] flex flex-1 items-center justify-center p-4">
            {manifest.loginStyle === "kinetic-atelier" ? (
              <div
                className="flex w-full max-w-[330px] flex-col gap-3 rounded-2xl border p-4 shadow-lg"
                style={{ background: card, borderColor: accentBorder }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] tracking-widest uppercase" style={{ color: accent }}>
                    ✦ KINETIC ATELIER · LOGIN
                  </span>
                  <span className="rounded-full px-2 py-0.5 text-[9px]" style={{ background: accentSoft, color: accent }}>
                    {manifest.badge || "插件"}
                  </span>
                </div>
                <div className="text-sm font-semibold">{manifest.name} · 光影展廊登录</div>
                <div className="space-y-1.5">
                  <div className="h-6 rounded-lg border px-2 leading-6 opacity-65" style={{ borderColor: border, background: bg }}>
                    admin
                  </div>
                  <div className="h-6 rounded-lg border px-2 leading-6 opacity-50" style={{ borderColor: border, background: bg }}>
                    ••••••••
                  </div>
                  <div
                    className="h-7 rounded-full text-center text-[10.5px] font-semibold leading-7 text-white"
                    style={{ background: accent }}
                  >
                    进入工作台 →
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid w-full max-w-[360px] grid-cols-2 overflow-hidden rounded-xl border shadow-sm" style={{ borderColor: border }}>
                <div className="flex flex-col justify-between bg-[#0b0d12] p-3 text-white">
                  <div className="text-[10px] font-semibold">Codex Omni</div>
                  <div className="text-xs font-bold leading-snug">极简双栏登录页</div>
                  <div className="font-mono text-[8.5px] opacity-60">SWISS STUDIO</div>
                </div>
                <div className="space-y-2 p-3" style={{ background: card }}>
                  <div className="text-[11px] font-semibold">登录工作台</div>
                  <div className="h-5 rounded border px-1.5 text-[9px] leading-5 opacity-60" style={{ borderColor: border }}>
                    admin
                  </div>
                  <div className="h-5 rounded border px-1.5 text-[9px] leading-5 opacity-50" style={{ borderColor: border }}>
                    ••••••••
                  </div>
                  <div className="h-6 rounded-full text-center text-[9.5px] font-semibold leading-6 text-white" style={{ background: accent }}>
                    登录
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : stage === "settings" ? (
          /* STAGE: SETTINGS */
          <div className="relative z-[1] grid flex-1 grid-cols-[84px_1fr] overflow-hidden">
            <div className="border-r p-2.5" style={{ background: sidebar, color: sidebarFg, borderColor: border }}>
              <div className="mb-2 text-[9px] font-semibold opacity-65">系统设置</div>
              <div className="rounded px-1.5 py-1 text-[9.5px] font-medium" style={{ background: accentSoft, color: accent }}>
                界面与对话
              </div>
              <div className="px-1.5 py-1 text-[9px] opacity-65">运行与权限</div>
              <div className="px-1.5 py-1 text-[9px] opacity-65">供应商</div>
            </div>
            <div className="space-y-2.5 p-3">
              <div className="text-xs font-semibold">
                设置页质感：{lc.settingsSurface ?? "classic"}
              </div>
              {[0, 1].map((idx) => (
                <div
                  key={idx}
                  className="p-2.5"
                  style={
                    lc.settingsSurface === "glass"
                      ? {
                          borderRadius: "14px",
                          border: `1px solid ${border}`,
                          background: hexToRgba(safeHex(card, isDark ? "#182032" : "#ffffff"), 0.8),
                          boxShadow: "0 10px 22px -14px rgba(0,0,0,0.22)"
                        }
                      : lc.settingsSurface === "console"
                        ? {
                            borderRadius: "4px",
                            border: `1px solid ${accentBorder}`,
                            background: card,
                            fontFamily: "var(--font-mono), monospace"
                          }
                        : lc.settingsSurface === "editorial"
                          ? {
                              borderRadius: "2px",
                              borderTop: `2px solid ${fg}`,
                              borderBottom: `1px solid ${border}`,
                              background: "transparent"
                            }
                          : {
                              borderRadius: "10px",
                              border: `1px solid ${border}`,
                              background: card
                            }
                  }
                >
                  <div className="text-[10.5px] font-semibold">
                    {idx === 0 ? "主题风格与布局" : "工作区偏好"}
                  </div>
                  <div className="mt-1 text-[9.5px] opacity-70">
                    {idx === 0 ? `${manifest.name} · ${manifest.badge || "插件"}` : "字号 · 自动折叠 · 权限模式"}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          /* STAGES: CHAT / HOME / EMPTY (Full Shell Topology!) */
          <div className="relative z-[1] flex min-h-0 flex-1 flex-col">
            <div className="flex min-h-0 flex-1">
              {/* Left Sidebar */}
              {showLeftRail ? (
                <div
                  className="workspace-sidebar flex w-[76px] shrink-0 flex-col justify-between border-r p-2"
                  style={{
                    background: sidebar,
                    color: sidebarFg,
                    borderColor: lc.sidebarSurface === "minimal" ? "transparent" : border
                  }}
                >
                  <div className="space-y-1">
                    <div className="mb-1 flex items-center gap-1 font-semibold">
                      <span className="size-2 rounded-full" style={{ background: accent }} />
                      <span className="truncate text-[9.5px]">{manifest.name || "Omni"}</span>
                    </div>
                    <div
                      className={`rounded-md px-1.5 font-medium ${sidebarRowPad}`}
                      style={{ background: accentSoft, borderLeft: `2px solid ${accent}` }}
                    >
                      codex-omni
                    </div>
                    <div className={`px-1.5 opacity-65 ${sidebarRowPad}`}>grok-ops</div>
                    <div className={`px-1.5 opacity-55 ${sidebarRowPad}`}>visora</div>
                  </div>
                  <div className="flex items-center gap-1 text-[8.5px] opacity-65">
                    <span className="size-1.5 rounded-full bg-emerald-500" />
                    <span>在线</span>
                  </div>
                </div>
              ) : null}

              {/* Center Main Column */}
              <div className="flex min-w-0 flex-1 flex-col">
                {/* Header */}
                <div
                  className={`workspace-header flex items-center justify-between px-2.5 py-1.5 ${
                    lc.headerSurface === "floating-glass" ? "mx-2 mt-1.5 rounded-lg border" : ""
                  }`}
                  style={{
                    background: header,
                    borderBottom:
                      lc.headerSurface === "minimal"
                        ? "0"
                        : lc.headerSurface === "bordered"
                          ? `2px solid ${fg}`
                          : `1px solid ${border}`,
                    borderColor: lc.headerSurface === "floating-glass" ? border : undefined
                  }}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isZenFocus ? (
                      <span className="rounded border px-1 py-0.5 text-[8.5px]" style={{ borderColor: border }}>
                        ☰ 禅意
                      </span>
                    ) : null}
                    <span className="truncate font-semibold">codex-omni</span>
                    {showTopbarProjects ? (
                      <span className="rounded px-1 py-0.5 text-[8.5px]" style={{ background: accentSoft, color: accent }}>
                        顶栏工程
                      </span>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {headerPreset !== "minimal" ? (
                      <>
                        <span
                          className="rounded-full px-1.5 py-0.5 text-[8.5px] font-medium"
                          style={{ background: accentSoft, color: accent }}
                        >
                          对话
                        </span>
                        <span className="rounded-full px-1 py-0.5 text-[8.5px] opacity-65">文件</span>
                        {headerPreset === "strip" || headerPreset === "telemetry" ? (
                          <span className="rounded-full px-1 py-0.5 text-[8.5px] opacity-65">终端</span>
                        ) : null}
                      </>
                    ) : (
                      <span className="size-1.5 rounded-full" style={{ background: accent }} />
                    )}
                    {headerPreset === "telemetry" ? (
                      <span className="hidden rounded border px-1 py-0.5 font-mono text-[8px] sm:inline" style={{ borderColor: border }}>
                        16% · &gt;_2
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Center Stage Content: HOME vs EMPTY vs CHAT */}
                {stage === "home" ? (
                  <div className="flex flex-1 flex-col justify-center gap-2.5 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[9px] uppercase opacity-70">
                        HOME STAGE · {manifest.homeStyle}
                      </span>
                      <span className="rounded-full px-1.5 py-0.5 text-[8.5px]" style={{ background: accentSoft, color: accent }}>
                        {manifest.badge || "插件"}
                      </span>
                    </div>
                    {manifest.homeStyle === "monolith-lens" ? (
                      <div className="my-auto flex flex-col items-center gap-2 py-4 text-center">
                        <div className="text-xs font-semibold">70% 禅意留白 · 单焦点透镜</div>
                        <div className="w-[82%] rounded-full border px-3 py-1.5 text-[9.5px] shadow-sm" style={{ background: card, borderColor: accentBorder }}>
                          ⌘ 聚焦检索工程或直接提问…
                        </div>
                      </div>
                    ) : manifest.homeStyle === "chrono-studio" ? (
                      <div className="grid grid-cols-[1.2fr_0.8fr] gap-2">
                        <div className="space-y-1.5 rounded-xl border p-2.5" style={{ background: card, borderColor: border }}>
                          <div className="text-[11px] font-semibold">时仪双栏驾驶舱</div>
                          <div className="text-[9px] opacity-65">codex-omni · grok-ops</div>
                        </div>
                        <div className="flex flex-col items-center justify-center rounded-xl border p-2" style={{ background: card, borderColor: accentBorder }}>
                          <MiniDialBadge skin={lc.dialSkin ?? "vernier"} accent={accent} fg={fg} />
                          <span className="mt-0.5 font-mono text-[8px] opacity-70">{lc.dialSkin ?? "vernier"}</span>
                        </div>
                      </div>
                    ) : manifest.homeStyle === "terminal-os" ? (
                      <div className="space-y-1 rounded border p-2.5 font-mono text-[9.5px]" style={{ background: card, borderColor: accentBorder }}>
                        <div style={{ color: accent }}>$ omni status --workspace</div>
                        <div className="opacity-75">&gt; 3 projects ready · 0 errors</div>
                        <div className="opacity-65">&gt; theme: {manifest.id}</div>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div
                          className="rounded-xl border p-2.5"
                          style={{
                            background: card,
                            borderColor: manifest.homeStyle === "optical-prism" ? accentBorder : border,
                            fontFamily:
                              manifest.homeStyle === "kyoto-editorial"
                                ? '"Songti SC", Georgia, serif'
                                : undefined
                          }}
                        >
                          <div className="text-xs font-semibold">{manifest.name} · 首页舞台</div>
                          <div className="mt-0.5 text-[9.5px] opacity-70">
                            {manifest.description || "工程空间与最近会话一览"}
                          </div>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          {["codex-omni", "grok-ops", "visora"].map((p) => (
                            <div key={p} className="rounded-lg border p-1.5 text-[9px] font-medium" style={{ background: card, borderColor: border }}>
                              {p}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : stage === "empty" ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2.5 p-3 text-center">
                    <span className="rounded-full border px-2 py-0.5 font-mono text-[8.5px]" style={{ borderColor: accentBorder, color: accent }}>
                      {manifest.emptyStageStyle === "kinetic-atelier"
                        ? "ATELIER EXECUTION STAGE"
                        : "OMNI STUDIO · READY"}
                    </span>
                    <div className="text-xs font-semibold">
                      {manifest.emptyStageStyle === "kinetic-atelier"
                        ? "载入工程蓝图，或直接下达指令"
                        : "开始处理这个工程"}
                    </div>
                    <div className="grid w-full max-w-[260px] grid-cols-2 gap-1.5 text-left">
                      {["梳理工程架构", "排查定位问题"].map((cardTitle) => (
                        <div
                          key={cardTitle}
                          className="rounded-lg border p-2 text-[9px]"
                          style={{
                            background: card,
                            borderColor:
                              manifest.emptyStageStyle === "kinetic-atelier" ? accentBorder : border
                          }}
                        >
                          <div className="font-semibold">{cardTitle}</div>
                          <div className="mt-0.5 opacity-60">点击填入或立即执行</div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  /* CHAT STAGE */
                  <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
                    <div
                      className="mx-auto flex w-full flex-col gap-2 transition-all duration-150"
                      style={{
                        maxWidth:
                          lc.chatWidth === "narrow"
                            ? "68%"
                            : lc.chatWidth === "wide"
                              ? "94%"
                              : lc.chatWidth === "full"
                                ? "100%"
                                : "82%"
                      }}
                    >
                      {/* User Message */}
                      <div
                        className="event-card-user ml-auto max-w-[88%] px-2.5 py-1.5 text-[10px]"
                        style={userBubbleStyle}
                      >
                        帮我优化主题引擎并预览实时样式效果
                      </div>

                      {/* Execution & Reasoning Rail Card */}
                      <div
                        className="exec-rail-card flex items-center justify-between text-[9.5px]"
                        style={execRailCss}
                      >
                        <span className="flex items-center gap-1.5 truncate">
                          {execStyle === "timeline-dot" ? (
                            <span className="size-1.5 shrink-0 rounded-full" style={{ background: accent }} />
                          ) : null}
                          <span className="font-medium">执行过程 · 3 工具</span>
                          <span className="truncate opacity-65">正在思考…</span>
                        </span>
                        <span className="shrink-0 font-mono text-[8.5px] opacity-60">11:59</span>
                      </div>

                      {/* Assistant Reply */}
                      <div className="event-card-assistant text-[10px] leading-relaxed" style={assistantStyle}>
                        <div className="mb-0.5 flex items-center justify-between text-[9px] font-semibold opacity-75">
                          <span className="flex items-center gap-1">
                            <span className="size-1.5 rounded-full" style={{ background: accent }} />
                            <span>Codex</span>
                          </span>
                          <span className="font-mono text-[8.5px] opacity-70">11:59</span>
                        </div>
                        左侧修改任意布局、气泡、表盘、动画或自定义 CSS，此处实时生效。
                      </div>
                    </div>

                    {/* Composer */}
                    <div className="space-y-1.5">
                      <div
                        className="composer-shell flex items-center justify-between px-2.5 py-1.5 text-[9.5px]"
                        style={composerBoxStyle}
                      >
                        <span className="opacity-55">在 codex-omni 中询问 Codex...</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[9px] font-semibold text-white"
                          style={{ background: accent }}
                        >
                          发送
                        </span>
                      </div>
                      {showDock ? (
                        <div
                          className="mx-auto flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-[9px]"
                          style={{ background: card, borderColor: border }}
                        >
                          <span className="size-2 rounded-full" style={{ background: accent }} />
                          <span>底部 Dock 工程坞</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Workbench or Right Sidebar */}
              {showRightRail ? (
                <div
                  className="workspace-sidebar flex w-[74px] shrink-0 flex-col border-l p-2"
                  style={{ background: sidebar, color: sidebarFg, borderColor: border }}
                >
                  <div className="text-[9.5px] font-semibold">右栏工程</div>
                  <div className={`mt-1.5 rounded px-1 ${sidebarRowPad}`} style={{ background: accentSoft }}>
                    codex-omni
                  </div>
                </div>
              ) : (
                <div
                  className={`live-workbench-panel hidden w-[102px] shrink-0 flex-col gap-1.5 p-2 sm:flex ${
                    lc.workbenchSurface === "floating" || lc.workbenchSurface === "glass" ? "m-1.5" : ""
                  }`}
                  style={wbStyle}
                >
                  <div className="flex items-center justify-between text-[9px] font-semibold">
                    <span>实时工作台</span>
                    <span className="size-1.5 rounded-full" style={{ background: accent }} />
                  </div>
                  {/* Workbench Tabs */}
                  <div
                    className={`flex gap-1 ${lc.workbenchTabStyle === "compact" ? "text-[7.5px]" : "text-[8.5px]"}`}
                    style={
                      lc.workbenchTabStyle === "underline"
                        ? { borderBottom: `1px solid ${border}`, paddingBottom: "2px" }
                        : undefined
                    }
                  >
                    <span
                      className="px-1.5 py-0.5 font-medium"
                      style={{
                        borderRadius:
                          lc.workbenchTabStyle === "underline"
                            ? "0"
                            : lc.workbenchTabStyle === "segmented"
                              ? "3px"
                              : "999px",
                        borderBottom:
                          lc.workbenchTabStyle === "underline" ? `2px solid ${accent}` : "none",
                        background:
                          lc.workbenchTabStyle === "underline" ? "transparent" : accentSoft,
                        color: lc.workbenchTabStyle === "underline" ? accent : fg
                      }}
                    >
                      实时
                    </span>
                    <span className="px-1 py-0.5 opacity-55">变更</span>
                  </div>
                  {/* Status Card with Live SVG Dial Skin */}
                  <div
                    className={`flex items-center gap-1.5 border ${wbCardPad}`}
                    style={{
                      borderRadius:
                        lc.workbenchSurface === "brutal"
                          ? "0px"
                          : lc.workbenchSurface === "console"
                            ? "4px"
                            : "8px",
                      borderColor: lc.workbenchSurface === "brutal" ? fg : border,
                      boxShadow: lc.workbenchSurface === "brutal" ? `2px 2px 0 0 ${fg}` : undefined
                    }}
                  >
                    <MiniDialBadge skin={lc.dialSkin ?? "vernier"} accent={accent} fg={fg} />
                    <div className="min-w-0">
                      <div className="truncate text-[8.5px] font-semibold">
                        {lc.dialSkin === "arc"
                          ? "弧光环"
                          : lc.dialSkin === "orbit"
                            ? "星轨环"
                            : "游标环"}
                      </div>
                      <div className="font-mono text-[7.5px] opacity-65">3 步骤</div>
                    </div>
                  </div>
                  <div className="mt-auto truncate text-[8px] opacity-65">
                    {activeScene ? `✦ ${activeScene.name}` : "纯净静默"}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Command-Split Status Strip */}
            {showCommandSplitBar ? (
              <div
                className="flex items-center justify-between border-t px-2.5 py-1 font-mono text-[8.5px]"
                style={{ background: card, borderColor: accentBorder, color: accent }}
              >
                <span>COMMAND SPLIT · READY</span>
                <span>{manifest.id}</span>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
