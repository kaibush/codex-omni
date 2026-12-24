import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Code2,
  Columns2,
  Copy,
  Download,
  Eye,
  FileCode2,
  Layers,
  MessageSquare,
  Moon,
  Palette,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Sun,
  Upload,
  Wand2,
  Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/theme-provider";
import {
  AMBIENT_SCENE_CATEGORIES,
  getAllAmbientScenes,
  getAmbientSceneEntry,
  type AmbientSceneCategory
} from "./ambient-scenes-catalog";
import type {
  ChatWidthMode,
  ChronoDialSkin,
  ConcreteComposerStyle,
  ConcreteExecRailStyle,
  ConcreteHeaderSurface,
  ConcreteSettingsSurface,
  ConcreteSidebarSurface,
  ConcreteWorkbenchSurface,
  ConcreteWorkbenchTabStyle,
  RegionBackgroundValue,
  SceneIntensityMode,
  SidebarDensityMode,
  ThemePluginLayoutDefaults,
  WorkbenchDensityMode
} from "./layout-config";
import {
  exportThemeAsPluginTemplate,
  registerCustomThemePlugin,
  registerEphemeralPreviewThemePlugin,
  removeEphemeralPreviewThemePlugin,
  validateThemePlugin
} from "./plugin-sdk";
import type {
  ThemePluginManifest,
  UiChatStyle,
  UiEmptyStageStyle,
  UiHomeStyle,
  UiLayoutMode,
  UiLoginStyle,
  UiSceneKind,
  UiThemeId
} from "./registry";

type WorkbenchViewMode = "visual-preview" | "visual-json" | "json-only";
type VisualSectionTab = "meta" | "layout" | "chat" | "colors" | "scene-css";

const LAYOUT_MODE_CHOICES: Array<{ id: UiLayoutMode; label: string }> = [
  { id: "left-rail", label: "经典左栏" },
  { id: "right-rail", label: "镜像右栏" },
  { id: "dock", label: "底部 Dock" },
  { id: "topbar", label: "顶部导航" },
  { id: "command-split", label: "指令双栏" },
  { id: "zen-focus", label: "禅意无框" }
];

const HEADER_PRESET_CHOICES: Array<{
  id: NonNullable<ThemePluginManifest["headerPreset"]>;
  label: string;
}> = [
  { id: "strip", label: "高效直达" },
  { id: "adaptive", label: "经典自适应" },
  { id: "minimal", label: "极简聚焦" },
  { id: "telemetry", label: "极客监控" }
];

const HOME_STYLE_CHOICES: Array<{ id: UiHomeStyle; label: string }> = [
  { id: "studio", label: "极简画布" },
  { id: "optical-prism", label: "曜镜孤岛" },
  { id: "monolith-lens", label: "玄台焦点" },
  { id: "chrono-studio", label: "时仪双栏" },
  { id: "kinetic-draft", label: "光影星枢" },
  { id: "atelier-noir", label: "银曜工坊" },
  { id: "kyoto-editorial", label: "京都画报" },
  { id: "aurora", label: "极光玻璃" },
  { id: "terminal-os", label: "终端 OS" },
  { id: "zen", label: "禅意留白" },
  { id: "bento", label: "便当网格" }
];

const CHAT_STYLE_CHOICES: Array<{ id: UiChatStyle; label: string }> = [
  { id: "editorial", label: "极简编辑" },
  { id: "architectural", label: "建筑脊线" },
  { id: "terminal", label: "终端指令" },
  { id: "messenger", label: "气泡消息" },
  { id: "magazine", label: "书册衬线" },
  { id: "brutal-zine", label: "先锋海报" },
  { id: "cyber-hud", label: "赛博 HUD" }
];

const EXEC_RAIL_CHOICES: Array<{ id: ConcreteExecRailStyle; label: string }> = [
  { id: "minimal", label: "极简无框" },
  { id: "capsule", label: "柔和胶囊" },
  { id: "left-rail", label: "左轨标线" },
  { id: "glass-pill", label: "琉璃丸囊" },
  { id: "terminal", label: "终端指令" },
  { id: "timeline-dot", label: "时间轴节点" },
  { id: "soft-chip", label: "柔和色块" },
  { id: "outlined-clean", label: "建筑细框" },
  { id: "accent-ribbon", label: "渐变丝带" },
  { id: "dashed-blueprint", label: "蓝图虚框" },
  { id: "elevated-float", label: "悬浮浮雕" },
  { id: "compact-inline", label: "超紧凑行" }
];

const COMPOSER_CHOICES: Array<{ id: ConcreteComposerStyle; label: string }> = [
  { id: "floating", label: "悬浮圆角" },
  { id: "docked", label: "贴底通栏" },
  { id: "minimal", label: "极简细线" },
  { id: "sharp", label: "硬朗直角" }
];

const CHAT_WIDTH_CHOICES: Array<{ id: ChatWidthMode; label: string }> = [
  { id: "narrow", label: "书册窄列" },
  { id: "standard", label: "标准" },
  { id: "wide", label: "宽屏" },
  { id: "full", label: "全宽" }
];

const SIDEBAR_SURFACE_CHOICES: Array<{ id: ConcreteSidebarSurface; label: string }> = [
  { id: "solid", label: "经典实体" },
  { id: "contrast-dark", label: "深色高对比" },
  { id: "glass", label: "磨砂玻璃" },
  { id: "minimal", label: "极简隐线" }
];

const HEADER_SURFACE_CHOICES: Array<{ id: ConcreteHeaderSurface; label: string }> = [
  { id: "flat", label: "经典平面" },
  { id: "floating-glass", label: "悬浮磨砂" },
  { id: "minimal", label: "极简无边" },
  { id: "bordered", label: "实线框架" }
];

const WORKBENCH_SURFACE_CHOICES: Array<{ id: ConcreteWorkbenchSurface; label: string }> = [
  { id: "docked", label: "贴边停靠" },
  { id: "floating", label: "悬浮卡片岛" },
  { id: "glass", label: "磨砂玻璃" },
  { id: "console", label: "工业控制台" },
  { id: "brutal", label: "先锋硬边" }
];

const WORKBENCH_TAB_CHOICES: Array<{ id: ConcreteWorkbenchTabStyle; label: string }> = [
  { id: "pill", label: "胶囊分段" },
  { id: "underline", label: "底部下划线" },
  { id: "segmented", label: "方角分栏" },
  { id: "compact", label: "超紧凑" }
];

const SETTINGS_SURFACE_CHOICES: Array<{ id: ConcreteSettingsSurface; label: string }> = [
  { id: "classic", label: "极简经典" },
  { id: "glass", label: "磨砂浮层" },
  { id: "console", label: "精密边框" },
  { id: "editorial", label: "画册双线" }
];

const DIAL_SKIN_CHOICES: Array<{ id: ChronoDialSkin; label: string }> = [
  { id: "vernier", label: "A 游标环" },
  { id: "arc", label: "B 弧光环" },
  { id: "orbit", label: "C 星轨环" }
];

const TOKEN_FIELDS: Array<{ key: string; label: string; fallbackLight: string; fallbackDark: string }> = [
  { key: "--background", label: "主背景", fallbackLight: "#ffffff", fallbackDark: "#0b1020" },
  { key: "--foreground", label: "正文文字", fallbackLight: "#111827", fallbackDark: "#f3f4f6" },
  { key: "--card", label: "卡片表面", fallbackLight: "#ffffff", fallbackDark: "#161d2f" },
  { key: "--sidebar", label: "工程侧栏", fallbackLight: "#f7f7f8", fallbackDark: "#101625" },
  { key: "--live-accent", label: "主题强调色", fallbackLight: "#0284c7", fallbackDark: "#38bdf8" },
  { key: "--border", label: "分割边框", fallbackLight: "#e5e7eb", fallbackDark: "#243047" }
];

const REGION_BG_FIELDS: Array<{
  key: "canvasBg" | "sidebarBg" | "headerBg" | "workbenchBg" | "composerBg";
  label: string;
}> = [
  { key: "canvasBg", label: "主画布" },
  { key: "sidebarBg", label: "工程侧栏" },
  { key: "headerBg", label: "顶部导航" },
  { key: "workbenchBg", label: "右侧工作台" },
  { key: "composerBg", label: "底部输入框" }
];

const CSS_SNIPPETS: Array<{ label: string; build: (id: string) => string }> = [
  {
    label: "+ 渐变用户气泡",
    build: (id) =>
      `html[data-ui-theme="${id}"] .event-card-user {\n  border-radius: 1.25rem 1.25rem 0.35rem 1.25rem !important;\n  background: linear-gradient(135deg, var(--live-accent-soft), var(--card)) !important;\n}`
  },
  {
    label: "+ 发光输入框",
    build: (id) =>
      `html[data-ui-theme="${id}"] .composer-shell:focus-within {\n  border-color: var(--live-accent) !important;\n  box-shadow: 0 0 0 3px var(--live-accent-soft) !important;\n}`
  },
  {
    label: "+ 书册衬线正文",
    build: (id) =>
      `html[data-ui-theme="${id}"] .event-card-assistant {\n  font-family: "Songti SC", "Noto Serif SC", Georgia, serif;\n  line-height: 1.85;\n}`
  },
  {
    label: "+ 极客硬边阴影",
    build: (id) =>
      `html[data-ui-theme="${id}"] .event-card-user, html[data-ui-theme="${id}"] .composer-shell {\n  border: 2px solid var(--foreground) !important;\n  box-shadow: 4px 4px 0 0 var(--foreground) !important;\n}`
  }
];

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

function MiniChoiceRow<T extends string>({
  label,
  value,
  options,
  onChange
}: {
  label: string;
  value: T | undefined;
  options: ReadonlyArray<{ id: T; label: string }>;
  onChange: (next: T) => void;
}) {
  return (
    <div className="space-y-1">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <div className="flex flex-wrap gap-1">
        {options.map((opt) => {
          const active = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onChange(opt.id)}
              className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                active
                  ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                  : "border-border/75 bg-background/80 text-muted-foreground hover:border-foreground/30 hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Embedded Interactive Mini-Workspace Live Preview
 * Renders Header, Sidebar, Chat Bubbles, Execution Rail (in all 12 styles),
 * Composer, Right Workbench, and Ambient Aura dynamically from the draft manifest.
 */
function PluginLivePreviewCanvas({
  manifest,
  mode,
  onToggleMode
}: {
  manifest: ThemePluginManifest;
  mode: "light" | "dark";
  onToggleMode: () => void;
}) {
  const isDark = mode === "dark";
  const tokens = isDark ? manifest.tokens.dark : manifest.tokens.light;
  const lc = manifest.layoutConfig ?? {};

  const resolveBg = (region: RegionBackgroundValue | undefined, fallback: string, studioDef: string) => {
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
  const sidebar = resolveBg(
    lc.sidebarBg,
    lc.sidebarSurface === "contrast-dark"
      ? "#111622"
      : tokens["--sidebar"] ?? (isDark ? "#111827" : "#f7f7f8"),
    isDark ? "#131316" : "#f7f7f8"
  );
  const header = resolveBg(lc.headerBg, card, isDark ? "#161618" : "#ffffff");
  const workbench = resolveBg(lc.workbenchBg, card, isDark ? "#161618" : "#ffffff");
  const composer = resolveBg(lc.composerBg, card, isDark ? "#1d1d21" : "#ffffff");
  const accent = tokens["--live-accent"] ?? manifest.preview.accent ?? "#0284c7";
  const border = tokens["--border"] ?? (isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.11)");
  const accentSoft = hexToRgba(safeHex(accent, "#0284c7"), isDark ? 0.18 : 0.12);

  const activeScene = getAmbientSceneEntry(
    (lc.ambientScene ?? manifest.scene) === "none" ? undefined : (lc.ambientScene ?? manifest.scene)
  );
  const showLeftRail = manifest.layoutMode === "left-rail" || manifest.layoutMode === "command-split";
  const showRightRail = manifest.layoutMode === "right-rail";
  const showDock = manifest.layoutMode === "dock";
  const showTopbarProjects = manifest.layoutMode === "topbar";

  const chatStyle = manifest.chatStyle;
  const execStyle = lc.execRailStyle ?? "capsule";
  const composerStyle = lc.composerStyle ?? "floating";

  const userBubbleStyle: React.CSSProperties =
    chatStyle === "messenger"
      ? {
          borderRadius: "14px 14px 4px 14px",
          background: accentSoft,
          border: `1px solid ${hexToRgba(safeHex(accent, "#0284c7"), 0.4)}`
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
                border: `1px solid ${hexToRgba(safeHex(accent, "#0284c7"), 0.5)}`,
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
                  borderLeft: chatStyle === "architectural" ? `3px solid ${fg}` : `1px solid ${border}`,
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
          background: isDark ? "rgba(255,255,255,0.05)" : "rgba(15,23,42,0.04)",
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
        return {
          borderLeft: `1.5px solid ${accent}`,
          padding: "3px 8px",
          marginLeft: "5px"
        };
      case "soft-chip":
        return {
          borderRadius: "9px",
          background: isDark ? "rgba(255,255,255,0.07)" : "rgba(15,23,42,0.05)",
          padding: "4px 8px"
        };
      case "outlined-clean":
        return {
          borderRadius: "5px",
          border: `1px solid ${fg}`,
          background: bg,
          padding: "4px 8px"
        };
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
          boxShadow: "0 6px 14px -8px rgba(0,0,0,0.28)",
          padding: "5px 8px"
        };
      case "compact-inline":
        return { padding: "1px 4px", fontSize: "9.5px", opacity: 0.85 };
      default:
        return {
          borderRadius: "10px",
          border: `1px solid ${border}`,
          background: card,
          padding: "4px 8px"
        };
    }
  })();

  const composerRadius =
    composerStyle === "sharp"
      ? "3px"
      : composerStyle === "docked"
        ? "9px 9px 0 0"
        : composerStyle === "minimal"
          ? "8px"
          : "14px";

  const sidebarFg = lc.sidebarSurface === "contrast-dark" ? "#f1f5f9" : fg;

  return (
    <div className="flex h-full flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
      <div className="flex items-center justify-between gap-2 border-b border-border/75 bg-muted/35 px-3 py-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-foreground">
          <Eye className="size-3.5 text-[var(--live-accent)]" />
          <span>实时互动预览</span>
          <span className="rounded bg-background/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {manifest.name || manifest.id}
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleMode}
          className="inline-flex h-6 items-center gap-1 rounded-md border border-border/75 bg-background px-2 text-[10.5px] font-medium text-foreground transition-colors hover:border-foreground/30"
        >
          {isDark ? <Moon className="size-3" /> : <Sun className="size-3" />}
          <span>{isDark ? "深色预览" : "浅色预览"}</span>
        </button>
      </div>

      {/* Live Miniature Workspace */}
      <div
        className="relative flex min-h-[340px] flex-1 overflow-hidden text-[10.5px]"
        style={{ background: bg, color: fg }}
      >
        {/* Ambient Scene Visual Tint */}
        {activeScene ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              opacity: lc.sceneIntensity === "subtle" ? 0.16 : lc.sceneIntensity === "vivid" ? 0.36 : 0.24,
              background: `radial-gradient(circle at 22% 20%, ${activeScene.swatch[0]}, transparent 52%), radial-gradient(circle at 80% 76%, ${activeScene.swatch[1]}, transparent 54%)`
            }}
          />
        ) : null}

        {/* Left Sidebar */}
        {showLeftRail ? (
          <div
            className="relative z-[1] flex w-[74px] shrink-0 flex-col justify-between border-r p-2"
            style={{ background: sidebar, color: sidebarFg, borderColor: border }}
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 font-semibold">
                <span className="size-2 rounded-full" style={{ background: accent }} />
                <span className="truncate text-[10px]">Omni</span>
              </div>
              <div
                className="rounded-md px-1.5 py-1 text-[9.5px] font-medium"
                style={{ background: accentSoft, borderLeft: `2px solid ${accent}` }}
              >
                codex-omni
              </div>
              <div className="px-1.5 py-0.5 text-[9px] opacity-65">grok-ops</div>
              <div className="px-1.5 py-0.5 text-[9px] opacity-55">visora</div>
            </div>
            <div className="flex items-center gap-1 text-[8.5px] opacity-65">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              <span>在线</span>
            </div>
          </div>
        ) : null}

        {/* Center Main Column */}
        <div className="relative z-[1] flex min-w-0 flex-1 flex-col">
          {/* Header */}
          <div
            className={`flex items-center justify-between border-b px-2.5 py-1.5 ${
              lc.headerSurface === "floating-glass" ? "mx-2 mt-1.5 rounded-lg border" : ""
            }`}
            style={{
              background: lc.headerSurface === "minimal" ? "transparent" : header,
              borderColor: lc.headerSurface === "minimal" ? "transparent" : border
            }}
          >
            <div className="flex items-center gap-1.5">
              <span className="font-semibold">codex-omni</span>
              {showTopbarProjects ? (
                <span className="rounded px-1 py-0.5 text-[9px]" style={{ background: accentSoft }}>
                  顶栏项目
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1">
              <span
                className="rounded-full px-1.5 py-0.5 text-[9px] font-medium"
                style={{ background: accentSoft, color: accent }}
              >
                对话
              </span>
              <span className="rounded-full px-1.5 py-0.5 text-[9px] opacity-65">文件</span>
              <span className="rounded-full px-1.5 py-0.5 text-[9px] opacity-65">终端</span>
            </div>
          </div>

          {/* Chat Timeline */}
          <div className="flex flex-1 flex-col justify-between gap-2 p-2.5">
            <div
              className="mx-auto flex w-full flex-col gap-2"
              style={{
                maxWidth:
                  lc.chatWidth === "narrow"
                    ? "82%"
                    : lc.chatWidth === "wide" || lc.chatWidth === "full"
                      ? "100%"
                      : "92%"
              }}
            >
              {/* User Bubble */}
              <div className="ml-auto max-w-[85%] px-2.5 py-1.5 text-[10px]" style={userBubbleStyle}>
                帮我优化主题引擎并预览实时样式效果
              </div>

              {/* Execution & Reasoning Rail Card */}
              <div className="flex items-center justify-between text-[9.5px]" style={execRailCss}>
                <span className="flex items-center gap-1.5 truncate">
                  {execStyle === "timeline-dot" ? (
                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: accent }} />
                  ) : null}
                  <span className="font-medium">执行过程 · 3 个工具</span>
                  <span className="truncate opacity-65">正在思考 2 段…</span>
                </span>
                <span className="shrink-0 font-mono text-[8.5px] opacity-60">10:24</span>
              </div>

              {/* Assistant Reply */}
              <div className="text-[10px] leading-relaxed" style={assistantStyle}>
                <div className="mb-0.5 flex items-center gap-1 text-[9px] font-semibold opacity-75">
                  <span className="size-1.5 rounded-full" style={{ background: accent }} />
                  <span>Codex</span>
                </div>
                已完成可视化双向同步，左侧点选任意布局、配色、气泡或动画，右侧 JSON 与页面即时生效。
              </div>
            </div>

            {/* Composer */}
            <div className="space-y-1.5">
              <div
                className="flex items-center justify-between px-2.5 py-1.5 text-[9.5px]"
                style={{
                  background: composer,
                  borderRadius: composerRadius,
                  border:
                    composerStyle === "sharp" ? `1.5px solid ${fg}` : `1px solid ${border}`
                }}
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
                  <span>Dock 工程坞</span>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* Right Workbench or Right Sidebar */}
        {showRightRail ? (
          <div
            className="relative z-[1] flex w-[70px] shrink-0 flex-col border-l p-2"
            style={{ background: sidebar, color: sidebarFg, borderColor: border }}
          >
            <div className="text-[9.5px] font-semibold">右栏工程</div>
            <div className="mt-1.5 rounded px-1 py-0.5 text-[9px]" style={{ background: accentSoft }}>
              codex-omni
            </div>
          </div>
        ) : (
          <div
            className={`relative z-[1] hidden w-[92px] shrink-0 flex-col gap-1.5 border-l p-2 sm:flex ${
              lc.workbenchSurface === "floating" || lc.workbenchSurface === "glass"
                ? "m-1.5 rounded-lg border"
                : ""
            }`}
            style={{ background: workbench, borderColor: border }}
          >
            <div className="flex items-center justify-between text-[9px] font-semibold">
              <span>实时工作台</span>
              <span className="size-2 rounded-full" style={{ background: accent }} />
            </div>
            <div className="flex gap-1 text-[8.5px]">
              <span
                className="px-1.5 py-0.5 font-medium"
                style={{
                  borderRadius: lc.workbenchTabStyle === "underline" ? "0" : "999px",
                  borderBottom: lc.workbenchTabStyle === "underline" ? `2px solid ${accent}` : "none",
                  background: lc.workbenchTabStyle === "underline" ? "transparent" : accentSoft
                }}
              >
                实时
              </span>
              <span className="px-1 py-0.5 opacity-55">变更</span>
            </div>
            <div className="rounded-md border p-1.5 text-[8.5px] opacity-80" style={{ borderColor: border }}>
              表盘：{lc.dialSkin ?? "vernier"}
            </div>
            <div className="mt-auto text-[8px] opacity-60">
              动画：{activeScene ? activeScene.name : "纯净静默"}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Visual Theme Plugin Development Workbench:
 * Full bidirectional Visual Controls <-> Live Preview <-> Live JSON Editor
 * with optional hot-apply onto the real workspace, 1-click revert, and `.omni-theme.json` export.
 */
export function ThemePluginStudioPanel({
  onInstalled
}: {
  onInstalled?: (pluginId: UiThemeId) => void;
}) {
  const { uiTheme, setUiTheme, allUiThemes, resolvedTheme } = useTheme();
  const [templateBase, setTemplateBase] = useState<UiThemeId>(uiTheme);
  const [manifest, setManifest] = useState<ThemePluginManifest>(() =>
    exportThemeAsPluginTemplate(uiTheme)
  );
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(exportThemeAsPluginTemplate(uiTheme), null, 2)
  );
  const [viewMode, setViewMode] = useState<WorkbenchViewMode>("visual-preview");
  const [sectionTab, setSectionTab] = useState<VisualSectionTab>("layout");
  const [colorEditMode, setColorEditMode] = useState<"light" | "dark">(resolvedTheme);
  const [previewMode, setPreviewMode] = useState<"light" | "dark">(resolvedTheme);
  const [sceneCategory, setSceneCategory] = useState<AmbientSceneCategory>("all");
  const [sceneSearch, setSceneSearch] = useState("");
  const [liveHotApply, setLiveHotApply] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previousThemeRef = useRef<UiThemeId>(uiTheme);
  const lastPreviewIdRef = useRef<string | null>(null);

  const allScenes = useMemo(() => getAllAmbientScenes(), []);
  const filteredScenes = useMemo(() => {
    const q = sceneSearch.trim().toLowerCase();
    return allScenes.filter((s) => {
      if (sceneCategory !== "all" && s.category !== sceneCategory) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.enName.toLowerCase().includes(q) ||
        s.vibe.toLowerCase().includes(q)
      );
    });
  }, [allScenes, sceneCategory, sceneSearch]);

  const applyHotDraft = useCallback(
    (draft: ThemePluginManifest) => {
      const prevId = lastPreviewIdRef.current;
      if (prevId && prevId !== draft.id) {
        removeEphemeralPreviewThemePlugin(prevId);
      }
      const res = registerEphemeralPreviewThemePlugin(draft);
      if (res.ok) {
        lastPreviewIdRef.current = res.manifest.id;
        setUiTheme(res.manifest.id);
        setError(null);
      } else {
        setError(res.error);
      }
    },
    [setUiTheme]
  );

  // Clean up ephemeral preview if user unmounts while hot-apply was on without installing
  useEffect(() => {
    return () => {
      if (lastPreviewIdRef.current) {
        removeEphemeralPreviewThemePlugin(lastPreviewIdRef.current);
      }
    };
  }, []);

  const updateManifest = (updater: (curr: ThemePluginManifest) => ThemePluginManifest) => {
    setManifest((curr) => {
      const next = updater(curr);
      setJsonText(JSON.stringify(next, null, 2));
      setError(null);
      if (liveHotApply) {
        applyHotDraft(next);
      }
      return next;
    });
  };

  const patchLayoutConfig = (patch: Partial<ThemePluginLayoutDefaults>) => {
    updateManifest((curr) => ({
      ...curr,
      layoutConfig: { ...(curr.layoutConfig ?? {}), ...patch }
    }));
  };

  const patchToken = (mode: "light" | "dark", key: string, value: string) => {
    updateManifest((curr) => {
      const nextSide = { ...curr.tokens[mode], [key]: value };
      if (key === "--live-accent" && /^#[0-9a-f]{6}$/i.test(value)) {
        nextSide["--primary"] = nextSide["--primary"] ?? value;
        nextSide["--live-accent-soft"] = hexToRgba(value, mode === "dark" ? 0.16 : 0.11);
        nextSide["--live-accent-border"] = hexToRgba(value, mode === "dark" ? 0.42 : 0.36);
      }
      return {
        ...curr,
        themeColorLight:
          mode === "light" && key === "--background" ? value : curr.themeColorLight,
        themeColorDark:
          mode === "dark" && key === "--background" ? value : curr.themeColorDark,
        preview: {
          ...curr.preview,
          ...(key === "--live-accent"
            ? {
                accent: value,
                accentSoft: hexToRgba(value, 0.2)
              }
            : {}),
          ...(key === "--background" && mode === "dark" ? { canvas: value } : {}),
          ...(key === "--card" && mode === "dark" ? { surface: value } : {}),
          ...(key === "--sidebar" && mode === "dark" ? { sidebar: value } : {})
        },
        tokens: {
          ...curr.tokens,
          [mode]: nextSide
        }
      };
    });
  };

  const handleJsonChange = (nextText: string) => {
    setJsonText(nextText);
    setStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(nextText);
    } catch (err) {
      setError(`JSON 语法错误：${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const check = validateThemePlugin(parsed);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError(null);
    setManifest(check.manifest);
    if (liveHotApply) {
      applyHotDraft(check.manifest);
    }
  };

  const handleToggleHotApply = () => {
    if (!liveHotApply) {
      previousThemeRef.current = uiTheme;
      setLiveHotApply(true);
      applyHotDraft(manifest);
      setStatus("已开启「实时热预览」：修改任意可视化项或 JSON 都会立刻反映到真实工作台");
    } else {
      setLiveHotApply(false);
      if (lastPreviewIdRef.current) {
        removeEphemeralPreviewThemePlugin(lastPreviewIdRef.current);
        lastPreviewIdRef.current = null;
      }
      setUiTheme(previousThemeRef.current);
      setStatus("已关闭实时热预览并恢复原主题");
    }
  };

  const handleLoadTemplate = (baseId: UiThemeId) => {
    const next = exportThemeAsPluginTemplate(baseId);
    setTemplateBase(baseId);
    setManifest(next);
    setJsonText(JSON.stringify(next, null, 2));
    setError(null);
    setStatus(`已载入「${allUiThemes.find((t) => t.id === baseId)?.name ?? baseId}」模板`);
    if (liveHotApply) {
      applyHotDraft(next);
    }
  };

  const handleInstall = () => {
    setError(null);
    setStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      setError(`JSON 语法错误：${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const result = registerCustomThemePlugin(parsed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    lastPreviewIdRef.current = null;
    setLiveHotApply(false);
    setManifest(result.manifest);
    setUiTheme(result.manifest.id);
    setStatus(`已永久安装并启用主题插件「${result.manifest.name}」(${result.manifest.id})`);
    onInstalled?.(result.manifest.id);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("复制失败，请手动全选文本框内容");
    }
  };

  const handleDownload = () => {
    try {
      const parsed = JSON.parse(jsonText) as { id?: string };
      const filename = `${parsed.id || "custom-theme"}.omni-theme.json`;
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("请先确保 JSON 格式有效再导出文件");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      handleJsonChange(text);
      setStatus(`已载入文件 ${file.name}，可继续可视化微调或直接安装启用`);
    } catch {
      setError("读取插件文件失败");
    } finally {
      e.target.value = "";
    }
  };

  const lc = manifest.layoutConfig ?? {};

  return (
    <div
      data-plugin-workbench="true"
      className="space-y-3 rounded-xl border border-border/80 bg-muted/20 p-3.5"
    >
      {/* Top Workbench Header & Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3">
        <div className="flex items-center gap-2">
          <Puzzle className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
          <div>
            <div className="text-xs font-semibold text-foreground">
              可视化插件开发工作区（可视化 ⇄ JSON 实时双向同步）
            </div>
            <div className="text-[11px] text-muted-foreground">
              不用手写 JSON：点选布局、气泡、12 套执行样式、配色与 47 套背景动画即可实时预览并导出 `.omni-theme.json`；也可直接改 JSON 同步生效。
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="基于内置主题生成模板"
            value={templateBase}
            onChange={(e) => handleLoadTemplate(e.target.value as UiThemeId)}
            className="h-7 rounded-lg border border-border/80 bg-card px-2 text-[11.5px] text-foreground outline-none"
          >
            {allUiThemes.map((t) => (
              <option key={t.id} value={t.id}>
                Fork 模板：{t.name}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-plugin-hot-apply={liveHotApply ? "on" : "off"}
            onClick={handleToggleHotApply}
            className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-medium transition-all ${
              liveHotApply
                ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                : "border-border/80 bg-card text-foreground hover:border-[var(--live-accent)]"
            }`}
          >
            {liveHotApply ? <RotateCcw className="size-3" /> : <Zap className="size-3" />}
            <span>{liveHotApply ? "关闭热预览并恢复" : "实时热预览到当前页"}</span>
          </button>
        </div>
      </div>

      {/* View Mode Tabs + File Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-border/80 bg-card p-0.5">
          {(
            [
              { id: "visual-preview", label: "可视化 + 实时预览", icon: Eye },
              { id: "visual-json", label: "可视化 + JSON 双向同步", icon: Columns2 },
              { id: "json-only", label: "纯 JSON 源码", icon: Code2 }
            ] as const
          ).map((mode) => {
            const Icon = mode.icon;
            const active = viewMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                data-workbench-mode={mode.id}
                onClick={() => setViewMode(mode.id)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                  active
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="size-3" />
                <span>{mode.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.omni-theme.json,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-[11px]"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3" />
            导入
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-[11px]"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
            {copied ? "已复制" : "复制 JSON"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-[11px]"
            onClick={handleDownload}
          >
            <Download className="size-3" />
            导出 JSON
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-7 gap-1 px-3 text-[11px]"
            onClick={handleInstall}
          >
            <Sparkles className="size-3" />
            安装并启用
          </Button>
        </div>
      </div>

      {/* Main Split Workspace */}
      {viewMode === "json-only" ? (
        <div className="space-y-2">
          <textarea
            aria-label="主题插件 JSON 清单"
            value={jsonText}
            onChange={(e) => handleJsonChange(e.target.value)}
            spellCheck={false}
            rows={16}
            className="w-full rounded-xl border border-border/80 bg-background p-3 font-mono text-[11.5px] leading-relaxed text-foreground outline-none focus:border-[var(--live-accent)]"
          />
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          {/* Left Column: Visual Controls */}
          <div className="flex min-w-0 flex-col rounded-xl border border-border/80 bg-card">
            <div className="flex flex-wrap gap-1 border-b border-border/75 bg-muted/30 p-1.5">
              {(
                [
                  { id: "meta", label: "基础信息", icon: FileCode2 },
                  { id: "layout", label: "布局舞台", icon: Layers },
                  { id: "chat", label: "对话与执行", icon: MessageSquare },
                  { id: "colors", label: "配色与背景", icon: Palette },
                  { id: "scene-css", label: "动画与 CSS", icon: Wand2 }
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = sectionTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    data-plugin-section={tab.id}
                    onClick={() => setSectionTab(tab.id)}
                    className={`inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                      active
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="max-h-[380px] space-y-3 overflow-y-auto p-3">
              {sectionTab === "meta" ? (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <label className="space-y-1 text-[11px]">
                    <span className="font-medium text-muted-foreground">插件唯一 ID（小写字母/数字/短横线）</span>
                    <input
                      type="text"
                      value={manifest.id}
                      onChange={(e) =>
                        updateManifest((c) => ({ ...c, id: e.target.value.toLowerCase() }))
                      }
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px]">
                    <span className="font-medium text-muted-foreground">中文主题名称</span>
                    <input
                      type="text"
                      value={manifest.name}
                      onChange={(e) => updateManifest((c) => ({ ...c, name: e.target.value }))}
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px]">
                    <span className="font-medium text-muted-foreground">英文名称</span>
                    <input
                      type="text"
                      value={manifest.enName}
                      onChange={(e) => updateManifest((c) => ({ ...c, enName: e.target.value }))}
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px]">
                    <span className="font-medium text-muted-foreground">角标（如 创作版 / 极客）</span>
                    <input
                      type="text"
                      value={manifest.badge ?? ""}
                      onChange={(e) => updateManifest((c) => ({ ...c, badge: e.target.value }))}
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px]">
                    <span className="font-medium text-muted-foreground">作者</span>
                    <input
                      type="text"
                      value={manifest.author ?? ""}
                      onChange={(e) => updateManifest((c) => ({ ...c, author: e.target.value }))}
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px]">
                    <span className="font-medium text-muted-foreground">版本号</span>
                    <input
                      type="text"
                      value={manifest.version ?? "1.0.0"}
                      onChange={(e) => updateManifest((c) => ({ ...c, version: e.target.value }))}
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 font-mono text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                  <label className="space-y-1 text-[11px] sm:col-span-2">
                    <span className="font-medium text-muted-foreground">简介说明</span>
                    <input
                      type="text"
                      value={manifest.description}
                      onChange={(e) =>
                        updateManifest((c) => ({ ...c, description: e.target.value }))
                      }
                      className="h-8 w-full rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </label>
                </div>
              ) : null}

              {sectionTab === "layout" ? (
                <div className="space-y-3">
                  <MiniChoiceRow
                    label="壳层导航拓扑 (layoutMode)"
                    value={manifest.layoutMode}
                    options={LAYOUT_MODE_CHOICES}
                    onChange={(layoutMode) => updateManifest((c) => ({ ...c, layoutMode }))}
                  />
                  <MiniChoiceRow
                    label="顶栏默认预设 (headerPreset)"
                    value={manifest.headerPreset ?? "adaptive"}
                    options={HEADER_PRESET_CHOICES}
                    onChange={(headerPreset) => updateManifest((c) => ({ ...c, headerPreset }))}
                  />
                  <MiniChoiceRow
                    label="首页画布舞台 (homeStyle)"
                    value={manifest.homeStyle}
                    options={HOME_STYLE_CHOICES}
                    onChange={(homeStyle) => updateManifest((c) => ({ ...c, homeStyle }))}
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <MiniChoiceRow
                      label="登录页舞台"
                      value={(manifest.loginStyle ?? "studio") as UiLoginStyle}
                      options={[
                        { id: "studio", label: "极简双栏" },
                        { id: "kinetic-atelier", label: "光影展廊" }
                      ]}
                      onChange={(loginStyle) => updateManifest((c) => ({ ...c, loginStyle }))}
                    />
                    <MiniChoiceRow
                      label="空态启动台"
                      value={(manifest.emptyStageStyle ?? "studio") as UiEmptyStageStyle}
                      options={[
                        { id: "studio", label: "极简默认" },
                        { id: "kinetic-atelier", label: "光影蓝图舱" }
                      ]}
                      onChange={(emptyStageStyle) =>
                        updateManifest((c) => ({ ...c, emptyStageStyle }))
                      }
                    />
                  </div>
                  <MiniChoiceRow
                    label="侧栏材质 & 列表密度"
                    value={lc.sidebarSurface ?? "solid"}
                    options={SIDEBAR_SURFACE_CHOICES}
                    onChange={(sidebarSurface) => patchLayoutConfig({ sidebarSurface })}
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <MiniChoiceRow
                      label="侧栏密度"
                      value={(lc.sidebarDensity ?? "comfortable") as SidebarDensityMode}
                      options={[
                        { id: "compact", label: "紧凑" },
                        { id: "comfortable", label: "标准" },
                        { id: "spacious", label: "舒展" }
                      ]}
                      onChange={(sidebarDensity) => patchLayoutConfig({ sidebarDensity })}
                    />
                    <MiniChoiceRow
                      label="顶栏外观"
                      value={lc.headerSurface ?? "flat"}
                      options={HEADER_SURFACE_CHOICES}
                      onChange={(headerSurface) => patchLayoutConfig({ headerSurface })}
                    />
                  </div>
                  <MiniChoiceRow
                    label="右侧工作台形态"
                    value={lc.workbenchSurface ?? "docked"}
                    options={WORKBENCH_SURFACE_CHOICES}
                    onChange={(workbenchSurface) => patchLayoutConfig({ workbenchSurface })}
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <MiniChoiceRow
                      label="工作台页签栏"
                      value={lc.workbenchTabStyle ?? "pill"}
                      options={WORKBENCH_TAB_CHOICES}
                      onChange={(workbenchTabStyle) => patchLayoutConfig({ workbenchTabStyle })}
                    />
                    <MiniChoiceRow
                      label="工作台密度"
                      value={(lc.workbenchDensity ?? "comfortable") as WorkbenchDensityMode}
                      options={[
                        { id: "compact", label: "紧凑高密" },
                        { id: "comfortable", label: "标准舒适" }
                      ]}
                      onChange={(workbenchDensity) => patchLayoutConfig({ workbenchDensity })}
                    />
                  </div>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <MiniChoiceRow
                      label="系统设置质感"
                      value={lc.settingsSurface ?? "classic"}
                      options={SETTINGS_SURFACE_CHOICES}
                      onChange={(settingsSurface) => patchLayoutConfig({ settingsSurface })}
                    />
                    <MiniChoiceRow
                      label="时仪表盘皮肤"
                      value={lc.dialSkin ?? "vernier"}
                      options={DIAL_SKIN_CHOICES}
                      onChange={(dialSkin) => patchLayoutConfig({ dialSkin })}
                    />
                  </div>
                </div>
              ) : null}

              {sectionTab === "chat" ? (
                <div className="space-y-3">
                  <MiniChoiceRow
                    label="对话气泡与排版风格 (chatStyle)"
                    value={manifest.chatStyle}
                    options={CHAT_STYLE_CHOICES}
                    onChange={(chatStyle) => updateManifest((c) => ({ ...c, chatStyle }))}
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <MiniChoiceRow
                      label="阅读列宽"
                      value={lc.chatWidth ?? "standard"}
                      options={CHAT_WIDTH_CHOICES}
                      onChange={(chatWidth) => patchLayoutConfig({ chatWidth })}
                    />
                    <MiniChoiceRow
                      label="底部输入框形态"
                      value={lc.composerStyle ?? "floating"}
                      options={COMPOSER_CHOICES}
                      onChange={(composerStyle) => patchLayoutConfig({ composerStyle })}
                    />
                  </div>
                  <MiniChoiceRow
                    label="执行过程与思考卡片样式（12 套）"
                    value={lc.execRailStyle ?? "capsule"}
                    options={EXEC_RAIL_CHOICES}
                    onChange={(execRailStyle) => patchLayoutConfig({ execRailStyle })}
                  />
                </div>
              ) : null}

              {sectionTab === "colors" ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-foreground">
                      主题色板令牌 (CSS Tokens)
                    </span>
                    <div className="inline-flex rounded-md border border-border/75 bg-background p-0.5">
                      {(["light", "dark"] as const).map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => {
                            setColorEditMode(m);
                            setPreviewMode(m);
                          }}
                          className={`rounded px-2 py-0.5 text-[10.5px] font-medium ${
                            colorEditMode === m
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {m === "light" ? "浅色配色" : "深色配色"}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {TOKEN_FIELDS.map((field) => {
                      const fallback =
                        colorEditMode === "dark" ? field.fallbackDark : field.fallbackLight;
                      const current = manifest.tokens[colorEditMode][field.key] ?? fallback;
                      return (
                        <div
                          key={field.key}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/75 px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-foreground">
                              {field.label}
                            </div>
                            <div className="font-mono text-[9.5px] text-muted-foreground">
                              {field.key}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              aria-label={`${field.label}取色器`}
                              value={safeHex(current, fallback)}
                              onChange={(e) => patchToken(colorEditMode, field.key, e.target.value)}
                              className="size-6 cursor-pointer rounded border border-border bg-transparent p-0"
                            />
                            <input
                              type="text"
                              value={current}
                              onChange={(e) => patchToken(colorEditMode, field.key, e.target.value)}
                              className="h-6 w-[74px] rounded border border-border/75 bg-card px-1.5 font-mono text-[10px] text-foreground outline-none"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                    <div className="text-[11px] font-semibold text-foreground">
                      5 区域默认背景（跟随主题 / 极简默认 / 自定义）
                    </div>
                    {REGION_BG_FIELDS.map((reg) => {
                      const val = lc[reg.key] ?? "theme-auto";
                      const isCustom = val !== "theme-auto" && val !== "studio-default";
                      return (
                        <div
                          key={reg.key}
                          className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-border/65 bg-background/70 px-2 py-1"
                        >
                          <span className="text-[11px] font-medium text-foreground">
                            {reg.label}
                          </span>
                          <div className="flex items-center gap-1">
                            {(
                              [
                                { id: "theme-auto", label: "随主题" },
                                { id: "studio-default", label: "极简默认" }
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                onClick={() => patchLayoutConfig({ [reg.key]: opt.id })}
                                className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                                  val === opt.id
                                    ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                                    : "border-border/70 bg-card text-muted-foreground"
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                            <label className="inline-flex cursor-pointer items-center gap-1 rounded border border-border/70 bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground">
                              <input
                                type="color"
                                value={safeHex(isCustom ? val : undefined, "#f5f0e8")}
                                onChange={(e) => patchLayoutConfig({ [reg.key]: e.target.value })}
                                className="size-3.5 cursor-pointer border-0 bg-transparent p-0"
                              />
                              <span>{isCustom ? val : "自选"}</span>
                            </label>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {sectionTab === "scene-css" ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-foreground">
                      主对话背景动画（共 {allScenes.length} 套）
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateManifest((c) => ({
                            ...c,
                            scene: "none",
                            layoutConfig: { ...(c.layoutConfig ?? {}), ambientScene: "none" }
                          }))
                        }
                        className={`rounded border px-2 py-0.5 text-[10.5px] font-medium ${
                          (lc.ambientScene ?? manifest.scene) === "none"
                            ? "border-foreground/50 bg-foreground/10 text-foreground"
                            : "border-border/70 bg-background text-muted-foreground"
                        }`}
                      >
                        关闭动画
                      </button>
                      {(
                        [
                          { id: "subtle", label: "轻柔" },
                          { id: "balanced", label: "平衡" },
                          { id: "vivid", label: "鲜明" }
                        ] as Array<{ id: SceneIntensityMode; label: string }>
                      ).map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => patchLayoutConfig({ sceneIntensity: lvl.id })}
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                            (lc.sceneIntensity ?? "balanced") === lvl.id
                              ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                              : "border-border/70 bg-background text-muted-foreground"
                          }`}
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1">
                    {AMBIENT_SCENE_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setSceneCategory(cat.id)}
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                          sceneCategory === cat.id
                            ? "border-foreground/40 bg-foreground text-background"
                            : "border-border/70 bg-background text-muted-foreground"
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                    <div className="relative ml-auto min-w-[120px] flex-1">
                      <Search className="pointer-events-none absolute top-1/2 left-2 size-3 -translate-y-1/2 text-muted-foreground" />
                      <input
                        type="text"
                        value={sceneSearch}
                        onChange={(e) => setSceneSearch(e.target.value)}
                        placeholder="筛选动画..."
                        className="h-6 w-full rounded-md border border-border/75 bg-background pr-2 pl-6 text-[10.5px] outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid max-h-[140px] grid-cols-2 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-3">
                    {filteredScenes.map((s) => {
                      const active = (lc.ambientScene ?? manifest.scene) === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() =>
                            updateManifest((c) => ({
                              ...c,
                              scene: s.id as UiSceneKind,
                              liveFxLabel: `✦ ${s.name}`,
                              layoutConfig: {
                                ...(c.layoutConfig ?? {}),
                                ambientScene: s.id as UiSceneKind
                              }
                            }))
                          }
                          className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[10.5px] font-medium transition-colors ${
                            active
                              ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                              : "border-border/70 bg-background/75 text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          <span
                            className="size-2.5 shrink-0 rounded-full"
                            style={{
                              background: `linear-gradient(135deg, ${s.swatch[0]}, ${s.swatch[1]})`
                            }}
                          />
                          <span className="truncate">{s.name}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Custom CSS Editor with 1-click snippets */}
                  <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="text-[11px] font-semibold text-foreground">
                        自定义 CSS（完全自由定制气泡/动效/字体）
                      </span>
                      <div className="flex flex-wrap gap-1">
                        {CSS_SNIPPETS.map((snip) => (
                          <button
                            key={snip.label}
                            type="button"
                            onClick={() =>
                              updateManifest((c) => ({
                                ...c,
                                customCss: `${c.customCss ? `${c.customCss.trim()}\n\n` : ""}${snip.build(c.id)}`
                              }))
                            }
                            className="rounded border border-border/75 bg-background px-1.5 py-0.5 text-[9.5px] font-medium text-muted-foreground hover:border-[var(--live-accent)] hover:text-foreground"
                          >
                            {snip.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <textarea
                      aria-label="自定义 CSS 源码"
                      value={manifest.customCss ?? ""}
                      onChange={(e) =>
                        updateManifest((c) => ({ ...c, customCss: e.target.value }))
                      }
                      spellCheck={false}
                      rows={5}
                      className="w-full rounded-lg border border-border/80 bg-background p-2 font-mono text-[11px] leading-relaxed text-foreground outline-none focus:border-[var(--live-accent)]"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </div>

          {/* Right Column: Live Interactive Preview OR Live Bidirectional JSON */}
          {viewMode === "visual-preview" ? (
            <PluginLivePreviewCanvas
              manifest={manifest}
              mode={previewMode}
              onToggleMode={() => setPreviewMode((m) => (m === "dark" ? "light" : "dark"))}
            />
          ) : (
            <div className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
              <div className="flex items-center justify-between border-b border-border/75 bg-muted/35 px-3 py-2 text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Code2 className="size-3.5 text-[var(--live-accent)]" />
                  <span>实时 JSON 清单（直接编辑立即同步左侧与预览）</span>
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {error ? "语法/校验待修正" : "已同步 ✓"}
                </span>
              </div>
              <textarea
                aria-label="主题插件 JSON 清单"
                value={jsonText}
                onChange={(e) => handleJsonChange(e.target.value)}
                spellCheck={false}
                className="min-h-[340px] flex-1 resize-none border-0 bg-background p-3 font-mono text-[11px] leading-relaxed text-foreground outline-none"
              />
            </div>
          )}
        </div>
      )}

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      {status ? (
        <div
          className="rounded-lg border px-3 py-2 text-xs"
          style={{
            borderColor: "var(--live-accent-border)",
            backgroundColor: "var(--live-accent-soft)",
            color: "var(--live-accent)"
          }}
        >
          {status}
        </div>
      ) : null}
    </div>
  );
}
