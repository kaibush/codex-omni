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
  Palette,
  Puzzle,
  RotateCcw,
  Search,
  Sparkles,
  Upload,
  Wand2,
  Zap
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/theme-provider";
import {
  AMBIENT_SCENE_CATEGORIES,
  getAllAmbientScenes,
  registerCustomWebGLShader,
  subscribeCustomWebGLShaders,
  unregisterCustomWebGLShader,
  type AmbientSceneCategory,
  type CustomWebGLShaderDefinition
} from "./ambient-scenes-catalog";
import { exportBuiltinShaderDescriptor } from "./ambient-shaders-webgl";
import {
  sanitizeCanvasBgMedia,
  type CanvasBgMediaBlur,
  type CanvasBgMediaFit,
  type CanvasBgMediaOpacity,
  type ChatWidthMode,
  ChronoDialSkin,
  ConcreteComposerStyle,
  ConcreteExecRailStyle,
  ConcreteHeaderSurface,
  ConcreteSettingsSurface,
  ConcreteSidebarSurface,
  ConcreteWorkbenchSurface,
  ConcreteWorkbenchTabStyle,
  SceneIntensityMode,
  SidebarDensityMode,
  ThemePluginLayoutDefaults,
  WorkbenchDensityMode
} from "./layout-config";
import {
  PluginLivePreviewCanvas,
  type PreviewStageKind
} from "./PluginLivePreviewCanvas";
import {
  exportThemeAsPluginTemplate,
  listStoredCustomThemePlugins,
  registerCustomThemePlugin,
  registerEphemeralPreviewThemePlugin,
  removeEphemeralPreviewThemePlugin,
  STARTER_CUSTOM_GLSL_SHADER,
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
  const [previewStage, setPreviewStage] = useState<PreviewStageKind>("chat");
  const [lastChangeLabel, setLastChangeLabel] = useState<string | null>(null);
  const [sceneCategory, setSceneCategory] = useState<AmbientSceneCategory>("all");
  const [sceneSearch, setSceneSearch] = useState("");
  const [liveHotApply, setLiveHotApply] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const previousThemeRef = useRef<UiThemeId>(uiTheme);
  const lastPreviewIdRef = useRef<string | null>(null);

  const [shaderListTick, setShaderListTick] = useState(0);
  const draftShaderIdsRef = useRef<string[]>([]);

  useEffect(() => {
    return subscribeCustomWebGLShaders(() => setShaderListTick((v) => v + 1));
  }, []);

  // Keep draft manifest customShaders registered for live preview in PluginLivePreviewCanvas
  useEffect(() => {
    const installedIds = new Set(
      listStoredCustomThemePlugins().flatMap((p) => (p.customShaders ?? []).map((s) => s.id))
    );
    const nextShaders = manifest.customShaders ?? [];
    const nextIds = new Set(nextShaders.map((s) => s.id));
    for (const prevId of draftShaderIdsRef.current) {
      if (!nextIds.has(prevId) && !installedIds.has(prevId)) {
        unregisterCustomWebGLShader(prevId);
      }
    }
    for (const def of nextShaders) {
      if (def.id && /void\s+main\s*\(/.test(def.fragmentShader)) {
        registerCustomWebGLShader(def);
      }
    }
    draftShaderIdsRef.current = nextShaders.map((s) => s.id);
  }, [manifest.customShaders]);

  useEffect(() => {
    return () => {
      const installedIds = new Set(
        listStoredCustomThemePlugins().flatMap((p) => (p.customShaders ?? []).map((s) => s.id))
      );
      for (const prevId of draftShaderIdsRef.current) {
        if (!installedIds.has(prevId)) {
          unregisterCustomWebGLShader(prevId);
        }
      }
    };
  }, []);

  const allScenes = useMemo(() => {
    void shaderListTick;
    return getAllAmbientScenes();
  }, [shaderListTick]);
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

  const updateManifest = (
    updater: (curr: ThemePluginManifest) => ThemePluginManifest,
    changeHint?: { label?: string | undefined; stage?: PreviewStageKind | undefined }
  ) => {
    if (changeHint?.stage) setPreviewStage(changeHint.stage);
    if (changeHint?.label) setLastChangeLabel(changeHint.label);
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

  const patchLayoutConfig = (
    patch: Partial<ThemePluginLayoutDefaults>,
    changeHint?: { label?: string | undefined; stage?: PreviewStageKind | undefined }
  ) => {
    const inferredStage: PreviewStageKind | undefined =
      changeHint?.stage ??
      ("settingsSurface" in patch
        ? "settings"
        : "sidebarSurface" in patch ||
            "sidebarDensity" in patch ||
            "headerSurface" in patch ||
            "workbenchSurface" in patch ||
            "workbenchTabStyle" in patch ||
            "workbenchDensity" in patch ||
            "dialSkin" in patch ||
            "chatWidth" in patch ||
            "composerStyle" in patch ||
            "execRailStyle" in patch
          ? "chat"
          : undefined);
    updateManifest(
      (curr) => ({
        ...curr,
        layoutConfig: { ...(curr.layoutConfig ?? {}), ...patch }
      }),
      { label: changeHint?.label, stage: inferredStage }
    );
  };

  const patchToken = (mode: "light" | "dark", key: string, value: string) => {
    setPreviewMode(mode);
    updateManifest(
      (curr) => {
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
      },
      { label: `${mode === "dark" ? "深色" : "浅色"} ${key}` }
    );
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
  const [pluginMediaDraft, setPluginMediaDraft] = useState("");
  useEffect(() => {
    setPluginMediaDraft(
      lc.canvasBgMedia && lc.canvasBgMedia !== "theme-auto" && lc.canvasBgMedia !== "none"
        ? lc.canvasBgMedia
        : ""
    );
  }, [lc.canvasBgMedia]);

  const applyPluginMediaDraft = () => {
    const raw = pluginMediaDraft.trim();
    if (!raw) {
      patchLayoutConfig({ canvasBgMedia: "none", canvasBgMediaKind: "auto" });
      return;
    }
    const clean = sanitizeCanvasBgMedia(raw);
    if (clean === "theme-auto") {
      setError("壁纸链接无效，请输入 https:// 图片/动图/视频链接或 /api/appearance/wallpaper");
      return;
    }
    setError(null);
    patchLayoutConfig({ canvasBgMedia: clean, canvasBgMediaKind: "auto" });
  };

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
              不用手写 JSON：点选布局、气泡、12 套执行样式、配色、电影级 3D WebGL 动画或自带 GLSL 着色器即可实时预览并导出 `.omni-theme.json`；外部开发导入即生效。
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
                    onChange={(layoutMode) =>
                      updateManifest((c) => ({ ...c, layoutMode }), {
                        label: `壳层：${layoutMode}`,
                        stage: "chat"
                      })
                    }
                  />
                  <MiniChoiceRow
                    label="顶栏默认预设 (headerPreset)"
                    value={manifest.headerPreset ?? "adaptive"}
                    options={HEADER_PRESET_CHOICES}
                    onChange={(headerPreset) =>
                      updateManifest((c) => ({ ...c, headerPreset }), {
                        label: `顶栏预设：${headerPreset}`,
                        stage: "chat"
                      })
                    }
                  />
                  <MiniChoiceRow
                    label="首页画布舞台 (homeStyle)"
                    value={manifest.homeStyle}
                    options={HOME_STYLE_CHOICES}
                    onChange={(homeStyle) =>
                      updateManifest((c) => ({ ...c, homeStyle }), {
                        label: `首页：${homeStyle}`,
                        stage: "home"
                      })
                    }
                  />
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <MiniChoiceRow
                      label="登录页舞台"
                      value={(manifest.loginStyle ?? "studio") as UiLoginStyle}
                      options={[
                        { id: "studio", label: "极简双栏" },
                        { id: "kinetic-atelier", label: "光影展廊" }
                      ]}
                      onChange={(loginStyle) =>
                        updateManifest((c) => ({ ...c, loginStyle }), {
                          label: `登录页：${loginStyle}`,
                          stage: "login"
                        })
                      }
                    />
                    <MiniChoiceRow
                      label="空态启动台"
                      value={(manifest.emptyStageStyle ?? "studio") as UiEmptyStageStyle}
                      options={[
                        { id: "studio", label: "极简默认" },
                        { id: "kinetic-atelier", label: "光影蓝图舱" }
                      ]}
                      onChange={(emptyStageStyle) =>
                        updateManifest((c) => ({ ...c, emptyStageStyle }), {
                          label: `启动台：${emptyStageStyle}`,
                          stage: "empty"
                        })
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
                    onChange={(chatStyle) =>
                      updateManifest((c) => ({ ...c, chatStyle }), {
                        label: `对话：${chatStyle}`,
                        stage: "chat"
                      })
                    }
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
                            updateManifest(
                              (c) => ({
                                ...c,
                                scene: s.id as UiSceneKind,
                                liveFxLabel: `✦ ${s.name}`,
                                layoutConfig: {
                                  ...(c.layoutConfig ?? {}),
                                  ambientScene: s.id as UiSceneKind
                                }
                              }),
                              { label: `动画：${s.name}` }
                            )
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

                  {/* Custom Wallpaper / Dynamic Media for Plugin */}
                  <div className="space-y-2 rounded-lg border border-border/70 bg-background/60 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="text-[11px] font-semibold text-foreground">
                        插件默认背景图片 / 动态壁纸（可选）
                      </span>
                      {lc.canvasBgMedia &&
                      lc.canvasBgMedia !== "theme-auto" &&
                      lc.canvasBgMedia !== "none" ? (
                        <button
                          type="button"
                          onClick={() =>
                            patchLayoutConfig({
                              canvasBgMedia: "none",
                              canvasBgMediaKind: "auto"
                            })
                          }
                          className="rounded border border-border/70 bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-destructive"
                        >
                          清除壁纸
                        </button>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        value={pluginMediaDraft}
                        onChange={(e) => setPluginMediaDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") applyPluginMediaDraft();
                        }}
                        placeholder="https://... 或 /api/appearance/wallpaper（支持 PNG/JPG/WebP/GIF/MP4/WebM）"
                        className="h-6.5 flex-1 rounded-md border border-border/75 bg-card px-2 text-[10.5px] text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-[var(--live-accent)]"
                      />
                      <button
                        type="button"
                        onClick={applyPluginMediaDraft}
                        className="h-6.5 shrink-0 rounded-md border border-border/75 bg-card px-2 text-[10px] font-medium text-foreground hover:border-foreground/30"
                      >
                        应用
                      </button>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[10px]">
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground">铺满</span>
                        {(
                          [
                            { id: "cover", label: "铺满" },
                            { id: "contain", label: "居中" },
                            { id: "tile", label: "平铺" }
                          ] as Array<{ id: CanvasBgMediaFit; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patchLayoutConfig({ canvasBgMediaFit: opt.id })}
                            className={`rounded border px-1.5 py-0.5 ${
                              (lc.canvasBgMediaFit ?? "cover") === opt.id
                                ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                                : "border-border/70 bg-card text-muted-foreground"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground">透明</span>
                        {(
                          [
                            { id: "subtle", label: "16%" },
                            { id: "soft", label: "28%" },
                            { id: "balanced", label: "45%" },
                            { id: "vivid", label: "68%" }
                          ] as Array<{ id: CanvasBgMediaOpacity; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patchLayoutConfig({ canvasBgMediaOpacity: opt.id })}
                            className={`rounded border px-1.5 py-0.5 ${
                              (lc.canvasBgMediaOpacity ?? "soft") === opt.id
                                ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                                : "border-border/70 bg-card text-muted-foreground"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                      <div className="flex items-center gap-1">
                        <span className="text-muted-foreground">柔化</span>
                        {(
                          [
                            { id: "none", label: "无" },
                            { id: "soft", label: "轻" },
                            { id: "deep", label: "深" }
                          ] as Array<{ id: CanvasBgMediaBlur; label: string }>
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => patchLayoutConfig({ canvasBgMediaBlur: opt.id })}
                            className={`rounded border px-1.5 py-0.5 ${
                              (lc.canvasBgMediaBlur ?? "none") === opt.id
                                ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-foreground"
                                : "border-border/70 bg-card text-muted-foreground"
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* External Plugin Custom WebGL GLSL Shader Authoring (Schema v2) */}
                  <div className="space-y-2 rounded-lg border border-border/70 bg-background/60 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div>
                        <div className="text-[11px] font-semibold text-foreground">
                          外部插件自带 WebGL GLSL 着色器（脱离系统编写 · 导入即生效）
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          内置 Uniform：<code className="font-mono">u_resolution</code> ·{" "}
                          <code className="font-mono">u_time</code> ·{" "}
                          <code className="font-mono">u_dark</code> ·{" "}
                          <code className="font-mono">u_energy</code> ·{" "}
                          <code className="font-mono">u_pointer</code>（GPU 沙箱安全执行）
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const activeId = String(lc.ambientScene ?? manifest.scene ?? "shader-glacier-recon");
                            const forked = exportBuiltinShaderDescriptor(activeId);
                            const shaderDef: CustomWebGLShaderDefinition = forked ?? {
                              id: `plugin-${manifest.id}-fx`.slice(0, 34),
                              name: `${manifest.name} · 专属着色器`,
                              enName: `${manifest.enName} FX`,
                              category: "scifi",
                              vibe: "插件自带自定义 WebGL GLSL 着色器",
                              swatch: ["#38bdf8", "#a855f7"],
                              is3D: false,
                              includeCommon: true,
                              fragmentShader: STARTER_CUSTOM_GLSL_SHADER
                            };
                            updateManifest(
                              (c) => ({
                                ...c,
                                schemaVersion: 2,
                                scene: shaderDef.id,
                                liveFxLabel: `✦ ${shaderDef.name}`,
                                layoutConfig: {
                                  ...(c.layoutConfig ?? {}),
                                  ambientScene: shaderDef.id
                                },
                                customShaders: [shaderDef]
                              }),
                              { label: `已派生独立 GLSL 插件：${shaderDef.name}`, stage: "chat" }
                            );
                          }}
                          className="rounded border border-border/75 bg-card px-2 py-0.5 text-[10px] font-medium text-foreground hover:border-[var(--live-accent)]"
                        >
                          派生当前场景 GLSL
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const shaderId = `plugin-${manifest.id.replace(/^my-/, "")}-glsl`.slice(0, 34);
                            const starter: CustomWebGLShaderDefinition = {
                              id: shaderId,
                              name: "自定义流光着色器",
                              enName: "Custom GLSL Shader",
                              category: "scifi",
                              vibe: "由外部插件携带的自定义 WebGL GLSL 着色器",
                              swatch: ["#06b6d4", "#8b5cf6"],
                              is3D: false,
                              includeCommon: true,
                              fragmentShader: STARTER_CUSTOM_GLSL_SHADER
                            };
                            updateManifest(
                              (c) => ({
                                ...c,
                                schemaVersion: 2,
                                scene: starter.id,
                                liveFxLabel: `✦ ${starter.name}`,
                                layoutConfig: {
                                  ...(c.layoutConfig ?? {}),
                                  ambientScene: starter.id
                                },
                                customShaders: [starter]
                              }),
                              { label: "已新建自定义 GLSL 着色器", stage: "chat" }
                            );
                          }}
                          className="rounded border border-border/75 bg-card px-2 py-0.5 text-[10px] font-medium text-foreground hover:border-[var(--live-accent)]"
                        >
                          + 新建空白 GLSL
                        </button>
                        {manifest.customShaders?.length ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateManifest(
                                (c) => ({
                                  ...c,
                                  schemaVersion: 1,
                                  scene: "none",
                                  layoutConfig: {
                                    ...(c.layoutConfig ?? {}),
                                    ambientScene: "none"
                                  },
                                  customShaders: undefined
                                }),
                                { label: "已移除自定义 GLSL" }
                              )
                            }
                            className="rounded border border-border/75 bg-card px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-destructive"
                          >
                            移除
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {manifest.customShaders?.[0] ? (
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-[10px]">
                          <label className="flex items-center gap-1">
                            <span className="text-muted-foreground">ID</span>
                            <input
                              type="text"
                              value={manifest.customShaders[0].id}
                              onChange={(e) => {
                                const nextId = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "");
                                updateManifest((c) => {
                                  const first = c.customShaders?.[0];
                                  if (!first) return c;
                                  const updated = { ...first, id: nextId || first.id };
                                  return {
                                    ...c,
                                    scene: updated.id,
                                    layoutConfig: {
                                      ...(c.layoutConfig ?? {}),
                                      ambientScene: updated.id
                                    },
                                    customShaders: [updated, ...(c.customShaders?.slice(1) ?? [])]
                                  };
                                });
                              }}
                              className="h-6 w-36 rounded border border-border/75 bg-card px-1.5 font-mono text-[10px] text-foreground outline-none"
                            />
                          </label>
                          <label className="flex items-center gap-1">
                            <span className="text-muted-foreground">名称</span>
                            <input
                              type="text"
                              value={manifest.customShaders[0].name}
                              onChange={(e) => {
                                const val = e.target.value;
                                updateManifest((c) => {
                                  const first = c.customShaders?.[0];
                                  if (!first) return c;
                                  return {
                                    ...c,
                                    customShaders: [{ ...first, name: val }, ...(c.customShaders?.slice(1) ?? [])]
                                  };
                                });
                              }}
                              className="h-6 w-32 rounded border border-border/75 bg-card px-1.5 text-[10px] text-foreground outline-none"
                            />
                          </label>
                          <label className="inline-flex cursor-pointer items-center gap-1 text-muted-foreground">
                            <input
                              type="checkbox"
                              checked={Boolean(manifest.customShaders[0].is3D)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateManifest((c) => {
                                  const first = c.customShaders?.[0];
                                  if (!first) return c;
                                  return {
                                    ...c,
                                    customShaders: [{ ...first, is3D: checked }, ...(c.customShaders?.slice(1) ?? [])]
                                  };
                                });
                              }}
                              className="size-3 accent-[var(--live-accent)]"
                            />
                            <span>3D 省电调度</span>
                          </label>
                        </div>
                        <textarea
                          aria-label="插件自定义 WebGL GLSL 源码"
                          value={manifest.customShaders[0].fragmentShader}
                          onChange={(e) => {
                            const src = e.target.value;
                            updateManifest(
                              (c) => {
                                const first = c.customShaders?.[0];
                                if (!first) return c;
                                return {
                                  ...c,
                                  customShaders: [
                                    { ...first, fragmentShader: src },
                                    ...(c.customShaders?.slice(1) ?? [])
                                  ]
                                };
                              },
                              { label: "GLSL 着色器已实时编译", stage: "chat" }
                            );
                          }}
                          spellCheck={false}
                          rows={6}
                          className="w-full rounded-lg border border-border/80 bg-card p-2 font-mono text-[10.5px] leading-relaxed text-foreground outline-none focus:border-[var(--live-accent)]"
                        />
                      </div>
                    ) : null}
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
                              updateManifest(
                                (c) => ({
                                  ...c,
                                  customCss: `${c.customCss ? `${c.customCss.trim()}\n\n` : ""}${snip.build(c.id)}`
                                }),
                                { label: "已应用自定义 CSS", stage: "chat" }
                              )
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
                        updateManifest((c) => ({ ...c, customCss: e.target.value }), {
                          label: "CSS 已更新",
                          stage: "chat"
                        })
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
              stage={previewStage}
              lastChangeLabel={lastChangeLabel}
              onChangeStage={setPreviewStage}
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
