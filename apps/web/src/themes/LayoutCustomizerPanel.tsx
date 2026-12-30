import { useEffect, useMemo, useRef, useState } from "react";
import {
  Ban,
  Columns2,
  Cpu,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  MessageSquare,
  PanelLeft,
  PanelRight,
  PanelTop,
  RotateCcw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Upload,
  Wand2
} from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { api, apiUpload } from "@/lib/api";
import { getActiveNodeId } from "@/lib/node-scope";
import {
  AMBIENT_SCENE_CATEGORIES,
  getAllAmbientScenes,
  getAmbientSceneEntry,
  subscribeCustomWebGLShaders,
  type AmbientSceneCategory
} from "./ambient-scenes-catalog";
import {
  LOCAL_RENDER_MODE_OPTIONS,
  useLocalRenderMode
} from "./local-render-mode";
import {
  resolveCanvasBgMediaKind,
  resolveEffectiveLayout,
  sanitizeCanvasBgMedia,
  useLayoutPreferences,
  type CanvasBgMediaBlur,
  type CanvasBgMediaFit,
  type CanvasBgMediaKind,
  type CanvasBgMediaOpacity,
  type ChatWidthMode,
  type ComposerStyleMode,
  type DialSkinMode,
  type EmptyStageSurfaceMode,
  type ExecRailStyleMode,
  type HeaderSurfaceMode,
  type HomeSurfaceMode,
  type LoginSurfaceMode,
  type RegionBackgroundValue,
  type SceneIntensityMode,
  type SettingsSurfaceMode,
  type SidebarDensityMode,
  type SidebarSurfaceMode,
  type StatusbarDisplayMode,
  type ThemeLayoutPreferences,
  type WorkbenchDensityMode,
  type WorkbenchSurfaceMode,
  type WorkbenchTabStyleMode
} from "./layout-config";
import { AppearanceScopeBar } from "./AppearanceScopeBar";
import { getUiThemeMeta, type UiChatStyle, type UiLayoutMode } from "./registry";
import { flashThemeRegion, type ThemeHighlightRegion } from "./region-highlight";

type ChoiceOption<T extends string> = {
  id: T;
  label: string;
  hint?: string;
};

const SHELL_LAYOUT_OPTIONS: ReadonlyArray<ChoiceOption<"theme-auto" | UiLayoutMode>> = [
  { id: "theme-auto", label: "跟随主题", hint: "按所选主题自动切换" },
  { id: "left-rail", label: "经典左栏", hint: "常驻左侧工程导轨" },
  { id: "right-rail", label: "镜像右栏", hint: "工程侧栏移到右侧" },
  { id: "dock", label: "底部 Dock", hint: "零侧栏 + 磁吸底坞" },
  { id: "topbar", label: "顶部导航栏", hint: "水平工程 Tab 栏" },
  { id: "command-split", label: "指令双栏", hint: "左栏 + 底部状态条" },
  { id: "zen-focus", label: "禅意无框", hint: "沉浸聚焦抽屉侧栏" }
];

const SIDEBAR_SURFACE_OPTIONS: ReadonlyArray<ChoiceOption<SidebarSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "solid", label: "经典实体" },
  { id: "contrast-dark", label: "深色高对比拼栏" },
  { id: "glass", label: "磨砂玻璃" },
  { id: "minimal", label: "极简隐线" }
];

const STATUSBAR_OPTIONS: ReadonlyArray<ChoiceOption<StatusbarDisplayMode>> = [
  { id: "auto", label: "自动", hint: "窄屏隐藏，桌面按主题和插件显示" },
  { id: "show", label: "显示", hint: "所有屏幕显示当前主题和插件提供的底栏" },
  { id: "hide", label: "隐藏", hint: "隐藏底栏，保留插件面板与其他入口" }
];

const SIDEBAR_DENSITY_OPTIONS: ReadonlyArray<ChoiceOption<SidebarDensityMode>> = [
  { id: "compact", label: "紧凑" },
  { id: "comfortable", label: "标准" },
  { id: "spacious", label: "舒展" }
];

const HEADER_SURFACE_OPTIONS: ReadonlyArray<ChoiceOption<HeaderSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "flat", label: "经典平面" },
  { id: "floating-glass", label: "悬浮磨砂" },
  { id: "minimal", label: "极简无边" },
  { id: "bordered", label: "实线框架" }
];

const WORKBENCH_SURFACE_OPTIONS: ReadonlyArray<ChoiceOption<WorkbenchSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "docked", label: "贴边停靠" },
  { id: "floating", label: "悬浮卡片岛" },
  { id: "glass", label: "磨砂玻璃" },
  { id: "console", label: "工业控制台" },
  { id: "brutal", label: "先锋硬边" }
];

const WORKBENCH_TAB_OPTIONS: ReadonlyArray<ChoiceOption<WorkbenchTabStyleMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "pill", label: "胶囊分段" },
  { id: "underline", label: "底部下划线" },
  { id: "segmented", label: "方角分栏" },
  { id: "compact", label: "超紧凑" }
];

const WORKBENCH_DENSITY_OPTIONS: ReadonlyArray<ChoiceOption<WorkbenchDensityMode>> = [
  { id: "compact", label: "紧凑高密" },
  { id: "comfortable", label: "标准舒适" }
];

const CHAT_STYLE_OPTIONS: ReadonlyArray<ChoiceOption<"theme-auto" | UiChatStyle>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "editorial", label: "极简编辑" },
  { id: "architectural", label: "建筑脊线" },
  { id: "terminal", label: "终端指令" },
  { id: "messenger", label: "气泡消息" },
  { id: "magazine", label: "书册衬线" },
  { id: "brutal-zine", label: "先锋海报" },
  { id: "cyber-hud", label: "赛博 HUD" }
];

const CHAT_WIDTH_OPTIONS: ReadonlyArray<ChoiceOption<ChatWidthMode>> = [
  { id: "narrow", label: "书册窄列" },
  { id: "standard", label: "标准" },
  { id: "wide", label: "宽屏" },
  { id: "full", label: "全宽" }
];

const COMPOSER_STYLE_OPTIONS: ReadonlyArray<ChoiceOption<ComposerStyleMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "floating", label: "悬浮圆角" },
  { id: "docked", label: "贴底通栏" },
  { id: "minimal", label: "极简细线" },
  { id: "sharp", label: "硬朗直角" }
];

const EXEC_RAIL_STYLE_OPTIONS: ReadonlyArray<ChoiceOption<ExecRailStyleMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "minimal", label: "极简无框", hint: "极简工作室默认，纯净无外框" },
  { id: "capsule", label: "柔和胶囊", hint: "柔和圆角单层卡片，运行态轻高亮" },
  { id: "left-rail", label: "左轨标线", hint: "左侧主题色竖轨 + 轻薄底色" },
  { id: "glass-pill", label: "琉璃丸囊", hint: "全圆角顶部高光丸状胶囊" },
  { id: "terminal", label: "终端指令", hint: "等宽边框工程遥测条" },
  { id: "timeline-dot", label: "时间轴节点", hint: "纵向时间连线 + 左侧发光圆点" },
  { id: "soft-chip", label: "柔和色块", hint: "无边框低饱和圆角轻底块" },
  { id: "outlined-clean", label: "建筑细框", hint: "利落 1px 小圆角建筑底框" },
  { id: "accent-ribbon", label: "渐变丝带", hint: "左侧粗色带 + 渐变微光底色" },
  { id: "dashed-blueprint", label: "蓝图虚框", hint: "工程图纸虚线框 + 主题淡底" },
  { id: "elevated-float", label: "悬浮浮雕", hint: "微抬升立体阴影卡片，悬停轻浮" },
  { id: "compact-inline", label: "超紧凑行", hint: "高密度单行省空间日志条" }
];

const SCENE_INTENSITY_OPTIONS: ReadonlyArray<ChoiceOption<SceneIntensityMode>> = [
  { id: "subtle", label: "轻柔护眼" },
  { id: "balanced", label: "平衡默认" },
  { id: "vivid", label: "鲜明沉浸" }
];

const HOME_SURFACE_OPTIONS: ReadonlyArray<ChoiceOption<HomeSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "studio", label: "极简工作室" },
  { id: "optical-prism", label: "曜镜 · 孤岛" },
  { id: "monolith-lens", label: "玄台 · 单焦点" },
  { id: "chrono-studio", label: "时仪 · 双栏舱" },
  { id: "kinetic-draft", label: "光影星枢展台" },
  { id: "atelier-noir", label: "银曜控制台" },
  { id: "kyoto-editorial", label: "京都画报刊" },
  { id: "canvas-spatial", label: "空间浮窗 OS" },
  { id: "dock", label: "Spotlight 桌面" },
  { id: "terminal-os", label: "终端指令台" },
  { id: "gallery-magazine", label: "高定封面刊" }
];

const DIAL_SKIN_OPTIONS: ReadonlyArray<ChoiceOption<DialSkinMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "vernier", label: "A 游标环" },
  { id: "arc", label: "B 弧光环" },
  { id: "orbit", label: "C 星轨环" }
];

const REGION_BG_SWATCHES: ReadonlyArray<{ label: string; color: string }> = [
  { label: "纯白", color: "#ffffff" },
  { label: "极简灰", color: "#f7f7f8" },
  { label: "瓷白蓝", color: "#f3f6fb" },
  { label: "宣纸白", color: "#f6f5f0" },
  { label: "极简深", color: "#161618" },
  { label: "曜石黑", color: "#0b0e14" }
];

const REGION_BG_SLOTS: ReadonlyArray<{
  key: "canvasBg" | "sidebarBg" | "headerBg" | "workbenchBg" | "composerBg";
  label: string;
}> = [
  { key: "canvasBg", label: "主画布背景" },
  { key: "sidebarBg", label: "工程侧栏背景" },
  { key: "headerBg", label: "顶部导航栏背景" },
  { key: "workbenchBg", label: "右侧实时工作台背景" },
  { key: "composerBg", label: "底部输入框背景" }
];

const BG_MEDIA_FIT_OPTIONS: ReadonlyArray<ChoiceOption<CanvasBgMediaFit>> = [
  { id: "cover", label: "等比铺满" },
  { id: "contain", label: "完整居中" },
  { id: "tile", label: "平铺纹理" }
];

const BG_MEDIA_OPACITY_OPTIONS: ReadonlyArray<ChoiceOption<CanvasBgMediaOpacity>> = [
  { id: "subtle", label: "淡雅 16%" },
  { id: "soft", label: "柔和 28%" },
  { id: "balanced", label: "适中 45%" },
  { id: "vivid", label: "鲜明 68%" }
];

const BG_MEDIA_BLUR_OPTIONS: ReadonlyArray<ChoiceOption<CanvasBgMediaBlur>> = [
  { id: "none", label: "无（省电）" },
  { id: "soft", label: "轻柔" },
  { id: "deep", label: "景深" }
];

function RegionBackgroundRow({
  label,
  value,
  onChange
}: {
  label: string;
  value: RegionBackgroundValue;
  onChange: (next: RegionBackgroundValue) => void;
}) {
  const isCustom = value !== "theme-auto" && value !== "studio-default";
  const pickerColor = isCustom && value.startsWith("#") && value.length === 7 ? value : "#f7f7f8";

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/70 px-2.5 py-2">
      <span className="text-[11.5px] font-medium text-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={value === "theme-auto"}
          onClick={() => onChange("theme-auto")}
          className={`h-6 rounded-md border px-2 text-[10.5px] font-medium transition-colors ${
            value === "theme-auto"
              ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
              : "border-border/80 bg-card text-muted-foreground hover:text-foreground"
          }`}
        >
          跟随主题
        </button>
        <button
          type="button"
          aria-pressed={value === "studio-default"}
          onClick={() => onChange("studio-default")}
          className={`h-6 rounded-md border px-2 text-[10.5px] font-medium transition-colors ${
            value === "studio-default"
              ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
              : "border-border/80 bg-card text-muted-foreground hover:text-foreground"
          }`}
        >
          极简默认
        </button>
        <div className="flex items-center gap-1 pl-0.5">
          {REGION_BG_SWATCHES.map((swatch) => {
            const selected = value.toLowerCase() === swatch.color;
            return (
              <button
                key={swatch.color}
                type="button"
                title={`自定义：${swatch.label} (${swatch.color})`}
                aria-label={`${label} 自定义 ${swatch.label}`}
                onClick={() => onChange(swatch.color)}
                className={`size-4.5 rounded-full border transition-transform hover:scale-110 ${
                  selected ? "ring-2 ring-[var(--live-accent)] ring-offset-1" : "border-border"
                }`}
                style={{ backgroundColor: swatch.color }}
              />
            );
          })}
          <label
            title="自定义任意颜色"
            className={`relative ml-0.5 inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border px-1.5 font-mono text-[10px] ${
              isCustom
                ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                : "border-border/80 bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            <span
              className="size-3 rounded-full border border-border/80"
              style={{ backgroundColor: pickerColor }}
            />
            <span>{isCustom ? value : "自选"}</span>
            <input
              type="color"
              aria-label={`${label} 颜色选择器`}
              value={pickerColor}
              onChange={(e) => onChange(e.target.value)}
              className="sr-only"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

const EMPTY_STAGE_OPTIONS: ReadonlyArray<ChoiceOption<EmptyStageSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "studio", label: "极简默认" },
  { id: "kinetic-atelier", label: "光影蓝图舱" }
];

const LOGIN_SURFACE_OPTIONS: ReadonlyArray<ChoiceOption<LoginSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "studio", label: "极简双栏" },
  { id: "kinetic-atelier", label: "光影展廊" }
];

const SETTINGS_SURFACE_OPTIONS: ReadonlyArray<ChoiceOption<SettingsSurfaceMode>> = [
  { id: "theme-auto", label: "跟随主题" },
  { id: "classic", label: "极简经典" },
  { id: "glass", label: "磨砂浮层" },
  { id: "console", label: "精密边框" },
  { id: "editorial", label: "画册双线" }
];

function PillGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  dataAttr
}: {
  label: string;
  value: T;
  options: ReadonlyArray<ChoiceOption<T>>;
  onChange: (next: T) => void;
  dataAttr?: string;
}) {
  return (
    <div className="space-y-1.5">
      <div className="text-[11px] font-medium text-muted-foreground">{label}</div>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              data-layout-option={dataAttr ? `${dataAttr}:${opt.id}` : undefined}
              onClick={() => onChange(opt.id)}
              title={opt.hint}
              className={`inline-flex min-h-11 items-center rounded-lg border px-2.5 text-[11px] font-medium transition-colors sm:min-h-7 ${
                active
                  ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                  : "border-border/80 bg-background text-muted-foreground hover:border-foreground/25 hover:text-foreground"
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

export function LayoutCustomizerPanel({
  liveFloating = false,
  onOpenHeaderTab,
  onOpenLiveInspector
}: {
  liveFloating?: boolean;
  onOpenHeaderTab?: (() => void) | undefined;
  onOpenLiveInspector?: (() => void) | undefined;
}) {
  const { uiTheme } = useTheme();
  const { preferences, updatePreferences, reset, hasCustomOverrides, scope } =
    useLayoutPreferences(uiTheme);
  const [sceneCategory, setSceneCategory] = useState<AmbientSceneCategory>("all");
  const [sceneQuery, setSceneQuery] = useState("");
  const [mediaUrlDraft, setMediaUrlDraft] = useState(() =>
    preferences.canvasBgMedia !== "theme-auto" && preferences.canvasBgMedia !== "none"
      ? preferences.canvasBgMedia
      : ""
  );
  const [mediaUploading, setMediaUploading] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);
  const { mode: localRenderMode, setMode: setLocalRenderMode, isSoftwareGpu } =
    useLocalRenderMode();
  const meta = getUiThemeMeta(uiTheme);
  const resolved = resolveEffectiveLayout(uiTheme, preferences);
  const activeBgMedia = resolved.canvasBgMedia !== "none" ? resolved.canvasBgMedia : null;
  const activeBgMediaKind = activeBgMedia
    ? resolveCanvasBgMediaKind(activeBgMedia, resolved.canvasBgMediaKind)
    : null;
  const blurSuppressedByEco =
    localRenderMode === "eco" || localRenderMode === "static" || isSoftwareGpu;

  useEffect(() => {
    setMediaUrlDraft(
      preferences.canvasBgMedia !== "theme-auto" && preferences.canvasBgMedia !== "none"
        ? preferences.canvasBgMedia
        : ""
    );
  }, [preferences.canvasBgMedia]);

  const [customShaderRev, setCustomShaderRev] = useState(0);
  useEffect(() => subscribeCustomWebGLShaders(() => setCustomShaderRev((v) => v + 1)), []);

  const allScenes = useMemo(() => {
    void customShaderRev;
    return getAllAmbientScenes();
  }, [customShaderRev]);

  const filteredScenes = useMemo(() => {
    const q = sceneQuery.trim().toLowerCase();
    return allScenes.filter((item) => {
      if (sceneCategory !== "all" && item.category !== sceneCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.enName.toLowerCase().includes(q) ||
        item.vibe.toLowerCase().includes(q)
      );
    });
  }, [allScenes, sceneCategory, sceneQuery]);

  const activeSceneEntry = getAmbientSceneEntry(
    resolved.ambientScene === "none" ? undefined : resolved.ambientScene
  );

  const patch = (next: Partial<ThemeLayoutPreferences>) => {
    updatePreferences(next);
    // High-contrast visual spotlight on the exact affected live region!
    const regionMap: Array<[keyof ThemeLayoutPreferences, ThemeHighlightRegion]> = [
      ["layoutMode", "shell"],
      ["sidebarSurface", "sidebar"],
      ["sidebarDensity", "sidebar"],
      ["sidebarBg", "sidebar"],
      ["headerSurface", "header"],
      ["headerBg", "header"],
      ["workbenchSurface", "workbench"],
      ["workbenchDensity", "workbench"],
      ["workbenchBg", "workbench"],
      ["workbenchTabStyle", "workbenchTabs"],
      ["chatStyle", "chat"],
      ["chatWidth", "chat"],
      ["execRailStyle", "execRail"],
      ["composerStyle", "composer"],
      ["composerBg", "composer"],
      ["canvasBg", "canvas"],
      ["canvasBgMedia", "canvas"],
      ["canvasBgMediaFit", "canvas"],
      ["canvasBgMediaOpacity", "canvas"],
      ["canvasBgMediaBlur", "canvas"],
      ["ambientScene", "canvas"],
      ["sceneIntensity", "canvas"],
      ["dialSkin", "dial"],
      ["settingsSurface", "settings"]
    ];
    for (const [key, region] of regionMap) {
      if (key in next) {
        flashThemeRegion(region);
        break;
      }
    }
  };

  const pickRandomScene = () => {
    const pool = allScenes.filter((item) => item.id !== resolved.ambientScene);
    const chosen = pool[Math.floor(Math.random() * pool.length)] ?? allScenes[0];
    if (chosen) patch({ ambientScene: chosen.id });
  };

  const handleUploadWallpaper = async (file: File) => {
    setMediaError(null);
    if (file.size > 12 * 1024 * 1024) {
      setMediaError("背景文件不能超过 12 MB，建议使用压缩后的 WebP / JPG / MP4 短循环");
      return;
    }
    setMediaUploading(true);
    const nodeId = getActiveNodeId();
    try {
      const res = await apiUpload<{
        url: string | null;
        mediaKind: "image" | "video" | null;
      }>("/api/appearance/wallpaper", file);
      if (nodeId !== getActiveNodeId()) return;
      if (res.url) {
        const nextKind: CanvasBgMediaKind = res.mediaKind === "video" ? "video" : "image";
        setMediaUrlDraft(res.url);
        patch({
          canvasBgMedia: res.url,
          canvasBgMediaKind: nextKind
        });
      }
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : "上传背景文件失败");
    } finally {
      setMediaUploading(false);
    }
  };

  const handleApplyMediaUrl = () => {
    setMediaError(null);
    const trimmed = mediaUrlDraft.trim();
    if (!trimmed) {
      patch({ canvasBgMedia: "none", canvasBgMediaKind: "auto" });
      return;
    }
    const clean = sanitizeCanvasBgMedia(trimmed);
    if (clean === "theme-auto") {
      setMediaError("请输入合法的 https:// 图片/GIF/MP4/WebM 链接，或直接上传本地文件");
      return;
    }
    patch({
      canvasBgMedia: clean,
      canvasBgMediaKind: "auto"
    });
  };

  const handleClearWallpaper = async () => {
    setMediaError(null);
    const wasUploaded =
      typeof activeBgMedia === "string" && activeBgMedia.includes("/api/appearance/wallpaper");
    setMediaUrlDraft("");
    patch({ canvasBgMedia: "none", canvasBgMediaKind: "auto" });
    if (wasUploaded) {
      await api("/api/appearance/wallpaper", { method: "DELETE" }).catch(() => undefined);
    }
  };

  const showLeftSidebar =
    resolved.layoutMode === "left-rail" || resolved.layoutMode === "command-split";
  const showRightSidebar = resolved.layoutMode === "right-rail";

  return (
    <div className={liveFloating ? "space-y-3" : "space-y-4"}>
      {/* Scope Switcher: Per-Theme Isolated Overrides (default) vs Global Lock */}
      <AppearanceScopeBar compact={liveFloating} />

      {/* Non-blocking Live Preview CTA when opened inside the full Studio Dialog */}
      {!liveFloating ? (
        <div className="rounded-xl border border-border/85 bg-card p-3.5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <LayoutGrid className="size-3.5 text-[var(--live-accent)]" />
              <span>布局与工作台控制</span>
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-normal text-muted-foreground">
                {scope === "per-theme" ? `微调：${meta.name}` : `全局锁定 · 当前：${meta.name}`}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {onOpenLiveInspector ? (
                <button
                  type="button"
                  onClick={onOpenLiveInspector}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: "var(--live-accent)",
                    color: "var(--live-accent-fg, #ffffff)"
                  }}
                >
                  <LayoutGrid className="size-3" />
                  <span>切到无遮挡实时预览浮窗</span>
                </button>
              ) : null}
              {hasCustomOverrides ? (
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                >
                  <RotateCcw className="size-3" />
                  <span>全部跟随主题</span>
                </button>
              ) : null}
            </div>
          </div>

          <p className="mb-2.5 text-[11.5px] text-muted-foreground">
            点击上方「切到无遮挡实时预览浮窗」即可收起弹窗、直接对着真实工作区边调边看（支持左右切换浮窗停靠位置）。
          </p>

        {/* Miniature Visual Schematic */}
        <div className="flex h-32 w-full flex-col overflow-hidden rounded-lg border border-border bg-muted/35 p-1.5">
          {resolved.layoutMode === "topbar" ? (
            <div className="mb-1 flex h-4 shrink-0 items-center gap-1.5 rounded border border-border/80 bg-card px-2">
              <span className="size-2 rounded-xs bg-[var(--live-accent)]" />
              <span className="h-1.5 w-8 rounded-xs bg-foreground/70" />
              <span className="h-1.5 w-6 rounded-xs bg-muted-foreground/40" />
              <span className="h-1.5 w-6 rounded-xs bg-muted-foreground/30" />
            </div>
          ) : null}

          <div className="flex min-h-0 flex-1 gap-1.5">
            {showLeftSidebar ? (
              <div
                className={`flex w-16 shrink-0 flex-col gap-1 rounded border p-1.5 ${
                  resolved.sidebarSurface === "contrast-dark"
                    ? "border-slate-700 bg-slate-900"
                    : resolved.sidebarSurface === "glass"
                      ? "border-border/80 bg-card/65 backdrop-blur-sm"
                      : "border-border/80 bg-sidebar"
                }`}
              >
                <span className="h-1.5 w-9 rounded-xs bg-[var(--live-accent)]" />
                <span className="h-1 w-10 rounded-xs bg-muted-foreground/45" />
                <span className="h-1 w-8 rounded-xs bg-muted-foreground/30" />
              </div>
            ) : null}

            {/* Center Main Stage */}
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <div
                className={`flex h-4 shrink-0 items-center justify-between px-2 ${
                  resolved.headerSurface === "floating-glass"
                    ? "mx-1 rounded-md border border-border/80 bg-card/80 shadow-2xs"
                    : resolved.headerSurface === "minimal"
                      ? "bg-transparent"
                      : resolved.headerSurface === "bordered"
                        ? "border-b-2 border-foreground/70 bg-card"
                        : "rounded-xs border border-border/60 bg-card"
                }`}
              >
                <span className="h-1.5 w-10 rounded-xs bg-foreground/65" />
                <span className="h-1.5 w-8 rounded-xs bg-[var(--live-accent)]/70" />
              </div>

              <div className="flex min-h-0 flex-1 flex-col items-center justify-between px-2 py-1">
                <div
                  className="flex flex-col gap-1"
                  style={{
                    width:
                      resolved.chatWidth === "narrow"
                        ? "58%"
                        : resolved.chatWidth === "wide"
                          ? "86%"
                          : resolved.chatWidth === "full"
                            ? "100%"
                            : "72%"
                  }}
                >
                  <span className="ml-auto h-2.5 w-1/2 rounded bg-muted-foreground/25" />
                  <span className="h-2 w-4/5 rounded bg-foreground/20" />
                  <span className="h-2 w-2/3 rounded bg-foreground/15" />
                </div>
                <div
                  className={`h-4 border border-border/85 bg-card ${
                    resolved.composerStyle === "sharp"
                      ? "rounded-[2px]"
                      : resolved.composerStyle === "docked"
                        ? "w-full rounded-t-md rounded-b-none"
                        : "rounded-lg"
                  }`}
                  style={{
                    width:
                      resolved.composerStyle === "docked"
                        ? "100%"
                        : resolved.chatWidth === "narrow"
                          ? "62%"
                          : "82%"
                  }}
                />
              </div>
            </div>

            {/* Right Workbench Schematic */}
            <div
              className={`flex w-24 shrink-0 flex-col gap-1 p-1.5 ${
                resolved.workbenchSurface === "floating"
                  ? "rounded-lg border border-border bg-card shadow-sm"
                  : resolved.workbenchSurface === "glass"
                    ? "rounded-lg border border-border/80 bg-card/70 backdrop-blur-sm"
                    : resolved.workbenchSurface === "brutal"
                      ? "rounded-none border-2 border-foreground bg-card shadow-[2px_2px_0_var(--foreground)]"
                      : resolved.workbenchSurface === "console"
                        ? "rounded-xs border border-[var(--live-accent-border)] bg-card"
                        : "rounded-xs border-l border-border bg-sidebar"
              }`}
            >
              <div
                className={`flex items-center gap-0.5 ${
                  resolved.workbenchTabStyle === "underline"
                    ? "border-b border-border pb-0.5"
                    : "rounded-full bg-muted/70 p-0.5"
                }`}
              >
                <span className="h-1.5 flex-1 rounded-full bg-[var(--live-accent)]" />
                <span className="h-1.5 flex-1 rounded-full bg-muted-foreground/30" />
                <span className="h-1.5 flex-1 rounded-full bg-muted-foreground/30" />
              </div>
              <span className="h-3 w-full rounded-xs bg-muted/70" />
              <span className="h-5 w-full rounded-xs bg-muted/50" />
            </div>

            {showRightSidebar ? (
              <div className="flex w-14 shrink-0 flex-col gap-1 rounded border border-border/80 bg-sidebar p-1.5">
                <span className="h-1.5 w-8 rounded-xs bg-[var(--live-accent)]" />
                <span className="h-1 w-9 rounded-xs bg-muted-foreground/40" />
              </div>
            ) : null}
          </div>

          {resolved.layoutMode === "command-split" ? (
            <div className="mt-1 flex h-3 shrink-0 items-center justify-between rounded-xs border border-[var(--live-accent-border)] bg-card px-1.5">
              <span className="h-1 w-10 bg-[var(--live-accent)]" />
              <span className="h-1 w-8 bg-muted-foreground/45" />
            </div>
          ) : null}

          {resolved.layoutMode === "dock" ? (
            <div className="mx-auto mt-1 flex h-3.5 items-center gap-1 rounded-full border border-border bg-card px-2.5 shadow-xs">
              <span className="size-1.5 rounded-full bg-muted-foreground/50" />
              <span className="size-2 rounded-full bg-[var(--live-accent)]" />
              <span className="size-1.5 rounded-full bg-muted-foreground/50" />
              <span className="size-1.5 rounded-full bg-muted-foreground/50" />
            </div>
          ) : null}
        </div>
        </div>
      ) : null}

      {/* Section 1: Global Shell Topology */}
      <section className="space-y-2.5 rounded-xl border border-border/80 bg-card/75 p-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Columns2 className="size-3.5 text-[var(--live-accent)]" />
          <span>整体壳层拓扑（适用任意主题）</span>
        </div>
        <PillGroup
          label="主导航结构"
          value={preferences.layoutMode}
          options={SHELL_LAYOUT_OPTIONS}
          dataAttr="layoutMode"
          onChange={(layoutMode) => patch({ layoutMode })}
        />
        <PillGroup
          label="底部状态栏"
          value={preferences.statusbarMode}
          options={STATUSBAR_OPTIONS}
          dataAttr="statusbarMode"
          onChange={(statusbarMode) => patch({ statusbarMode })}
        />
        <p className="text-[11px] text-muted-foreground">
          同时控制主题指令栏与插件状态栏。自动模式下，手机和窄屏窗口会隐藏底栏，可从顶栏「更多 → 插件面板与快捷操作」访问插件。
        </p>
      </section>

      {/* Section 1.5: Full-Frontend Page Surface Switcher (Theme Engine SDK v2) */}
      <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <Sparkles className="size-3.5 text-[var(--live-accent)]" />
          <span>全前端页面形态切换（Theme Surface SDK）</span>
        </div>
        <PillGroup
          label="工程首页画布"
          value={preferences.homeStyle}
          options={HOME_SURFACE_OPTIONS}
          dataAttr="homeStyle"
          onChange={(homeStyle) => patch({ homeStyle })}
        />
        <div className="grid gap-3 md:grid-cols-3">
          <PillGroup
            label="工程与新会话启动台"
            value={preferences.emptyStageStyle}
            options={EMPTY_STAGE_OPTIONS}
            dataAttr="emptyStageStyle"
            onChange={(emptyStageStyle) => patch({ emptyStageStyle })}
          />
          <PillGroup
            label="登录页舞台"
            value={preferences.loginStyle}
            options={LOGIN_SURFACE_OPTIONS}
            dataAttr="loginStyle"
            onChange={(loginStyle) => patch({ loginStyle })}
          />
          <PillGroup
            label="系统设置面板质感"
            value={preferences.settingsSurface}
            options={SETTINGS_SURFACE_OPTIONS}
            dataAttr="settingsSurface"
            onChange={(settingsSurface) => patch({ settingsSurface })}
          />
        </div>
        <PillGroup
          label="时仪表盘皮肤（呼吸光环内核）"
          value={preferences.dialSkin}
          options={DIAL_SKIN_OPTIONS}
          dataAttr="dialSkin"
          onChange={(dialSkin) => patch({ dialSkin })}
        />
      </section>

      {/* Section 2 & 3: Sidebar + Header */}
      <div className={liveFloating ? "space-y-3" : "grid gap-3 md:grid-cols-2"}>
        <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <PanelLeft className="size-3.5 text-[var(--live-accent)]" />
            <span>侧栏样式与密度</span>
          </div>
          <PillGroup
            label="侧栏材质"
            value={preferences.sidebarSurface}
            options={SIDEBAR_SURFACE_OPTIONS}
            dataAttr="sidebarSurface"
            onChange={(sidebarSurface) => patch({ sidebarSurface })}
          />
          <PillGroup
            label="列表密度"
            value={preferences.sidebarDensity}
            options={SIDEBAR_DENSITY_OPTIONS}
            dataAttr="sidebarDensity"
            onChange={(sidebarDensity) => patch({ sidebarDensity })}
          />
        </section>

        <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
              <PanelTop className="size-3.5 text-[var(--live-accent)]" />
              <span>顶栏样式</span>
            </div>
            {onOpenHeaderTab ? (
              <button
                type="button"
                onClick={onOpenHeaderTab}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--live-accent)] hover:underline"
              >
                <SlidersHorizontal className="size-3" />
                <span>配置顶栏组件 →</span>
              </button>
            ) : null}
          </div>
          <PillGroup
            label="顶栏外观"
            value={preferences.headerSurface}
            options={HEADER_SURFACE_OPTIONS}
            dataAttr="headerSurface"
            onChange={(headerSurface) => patch({ headerSurface })}
          />
        </section>
      </div>

      {/* Section 4: Right Workbench */}
      <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <PanelRight className="size-3.5 text-[var(--live-accent)]" />
          <span>右侧实时工作台样式</span>
        </div>
        <PillGroup
          label="工作台容器形态"
          value={preferences.workbenchSurface}
          options={WORKBENCH_SURFACE_OPTIONS}
          dataAttr="workbenchSurface"
          onChange={(workbenchSurface) => patch({ workbenchSurface })}
        />
        <div className="grid gap-3 md:grid-cols-2">
          <PillGroup
            label="页签栏风格"
            value={preferences.workbenchTabStyle}
            options={WORKBENCH_TAB_OPTIONS}
            dataAttr="workbenchTabStyle"
            onChange={(workbenchTabStyle) => patch({ workbenchTabStyle })}
          />
          <PillGroup
            label="卡片密度"
            value={preferences.workbenchDensity}
            options={WORKBENCH_DENSITY_OPTIONS}
            dataAttr="workbenchDensity"
            onChange={(workbenchDensity) => patch({ workbenchDensity })}
          />
        </div>
      </section>

      {/* Section 5: Chat Stage & Composer */}
      <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
          <MessageSquare className="size-3.5 text-[var(--live-accent)]" />
          <span>对话舞台与输入框</span>
        </div>
        <PillGroup
          label="对话排版风格"
          value={preferences.chatStyle}
          options={CHAT_STYLE_OPTIONS}
          dataAttr="chatStyle"
          onChange={(chatStyle) => patch({ chatStyle })}
        />
        <div className="grid gap-3 md:grid-cols-2">
          <PillGroup
            label="阅读内容列宽"
            value={preferences.chatWidth}
            options={CHAT_WIDTH_OPTIONS}
            dataAttr="chatWidth"
            onChange={(chatWidth) => patch({ chatWidth })}
          />
          <PillGroup
            label="底部输入框形态"
            value={preferences.composerStyle}
            options={COMPOSER_STYLE_OPTIONS}
            dataAttr="composerStyle"
            onChange={(composerStyle) => patch({ composerStyle })}
          />
        </div>
        <PillGroup
          label="执行过程与思考卡片样式"
          value={preferences.execRailStyle}
          options={EXEC_RAIL_STYLE_OPTIONS}
          dataAttr="execRailStyle"
          onChange={(execRailStyle) => patch({ execRailStyle })}
        />
      </section>

      {/* Section 6: Independent Per-Region Background Customization (Theme / Studio Default / Custom) */}
      <section className="space-y-2.5 rounded-xl border border-border/80 bg-card/75 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Sparkles className="size-3.5 text-[var(--live-accent)]" />
            <span>各区域背景独立设置（随主题 / 极简默认 / 自定义）</span>
          </div>
          <span className="text-[10.5px] text-muted-foreground">
            「极简默认」自动采用极简工作室浅/深配色
          </span>
        </div>
        <div className="space-y-1.5">
          {REGION_BG_SLOTS.map((slot) => (
            <RegionBackgroundRow
              key={slot.key}
              label={slot.label}
              value={preferences[slot.key]}
              onChange={(next) => patch({ [slot.key]: next })}
            />
          ))}
        </div>
      </section>

      {/* Section 6.5: Custom Background Image / Animated GIF / Looping Video */}
      <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <ImageIcon className="size-3.5 text-[var(--live-accent)]" />
            <span>自定义背景图片 / 动态壁纸</span>
            {activeBgMedia ? (
              <span className="rounded-full bg-[var(--live-accent-soft)] px-2 py-0.5 font-mono text-[9.5px] font-medium text-foreground">
                {activeBgMediaKind === "video" ? "动态视频" : "图片 / 动图"}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              ref={mediaFileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif,image/gif,video/mp4,video/webm"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleUploadWallpaper(file);
              }}
            />
            <button
              type="button"
              disabled={mediaUploading}
              onClick={() => mediaFileInputRef.current?.click()}
              className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-2.5 text-[11px] font-medium text-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Upload className="size-3" />
              <span>{mediaUploading ? "上传中..." : "上传本地图片/动图/视频"}</span>
            </button>
            {activeBgMedia ? (
              <button
                type="button"
                onClick={() => void handleClearWallpaper()}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-[11px] font-medium text-muted-foreground transition-colors hover:border-destructive/40 hover:text-destructive"
              >
                <Trash2 className="size-3" />
                <span>移除</span>
              </button>
            ) : null}
          </div>
        </div>

        <p className="text-[11px] text-muted-foreground">
          支持 PNG / JPG / WebP / GIF 动图 / MP4・WebM 短循环视频（上限 12 MB），也可直接粘贴外链。切后台或「静态」模式会自动暂停视频解码，不拖慢界面；还可与下方宇宙/自然动效叠加。
        </p>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative min-w-[200px] flex-1">
            <Link2 className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="url"
              value={mediaUrlDraft}
              onChange={(e) => setMediaUrlDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleApplyMediaUrl();
              }}
              placeholder="粘贴 https:// 图片 / GIF / MP4 / WebM 链接..."
              className="h-7 w-full rounded-lg border border-border/75 bg-background/80 pr-2.5 pl-7 text-[11.5px] text-foreground placeholder:text-muted-foreground/70 focus:border-[var(--live-accent-border)] focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={handleApplyMediaUrl}
            className="inline-flex h-7 items-center rounded-lg border border-border/80 bg-background px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-foreground/30"
          >
            应用链接
          </button>
        </div>

        {mediaError ? (
          <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive">
            {mediaError}
          </div>
        ) : null}

        <div className="grid gap-2.5 md:grid-cols-3">
          <PillGroup
            label="显示方式"
            value={preferences.canvasBgMediaFit}
            options={BG_MEDIA_FIT_OPTIONS}
            dataAttr="canvasBgMediaFit"
            onChange={(canvasBgMediaFit) => patch({ canvasBgMediaFit })}
          />
          <PillGroup
            label="画面透明度（兼顾文字清晰）"
            value={preferences.canvasBgMediaOpacity}
            options={BG_MEDIA_OPACITY_OPTIONS}
            dataAttr="canvasBgMediaOpacity"
            onChange={(canvasBgMediaOpacity) => patch({ canvasBgMediaOpacity })}
          />
          <PillGroup
            label={blurSuppressedByEco ? "柔化（省电模式已自动关闭）" : "柔化模糊"}
            value={preferences.canvasBgMediaBlur}
            options={BG_MEDIA_BLUR_OPTIONS}
            dataAttr="canvasBgMediaBlur"
            onChange={(canvasBgMediaBlur) => patch({ canvasBgMediaBlur })}
          />
        </div>
      </section>

      {/* Section 7: Modular Ambient Conversation Background Animations */}
      <section className="space-y-3 rounded-xl border border-border/80 bg-card/75 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
            <Wand2 className="size-3.5 text-[var(--live-accent)]" />
            <span>主对话背景动画设计模块（共 {allScenes.length} 套）</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-ambient-mode="theme-auto"
              onClick={() => patch({ ambientScene: "theme-auto" })}
              className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all ${
                preferences.ambientScene === "theme-auto"
                  ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-foreground"
                  : "border-border/70 bg-background/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              跟随主题
            </button>
            <button
              type="button"
              data-ambient-mode="none"
              onClick={() => patch({ ambientScene: "none" })}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-all ${
                preferences.ambientScene === "none"
                  ? "border-foreground/50 bg-foreground/10 text-foreground"
                  : "border-border/70 bg-background/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Ban className="size-3" />
              <span>关闭动画</span>
            </button>
            <button
              type="button"
              onClick={pickRandomScene}
              className="inline-flex items-center gap-1 rounded-lg border border-border/70 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
            >
              <Shuffle className="size-3" />
              <span>随机一款</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-background/50 px-2.5 py-2">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span>当前生效：</span>
            <span className="font-semibold text-foreground">
              {resolved.ambientScene === "none"
                ? preferences.ambientScene === "theme-auto" && resolved.canvasBg === "studio-default"
                  ? "无背景动画（已随「极简默认」画布保持纯净，可在下方自选）"
                  : "无背景动画（纯净静默）"
                : `${activeSceneEntry?.name ?? resolved.ambientScene}${preferences.ambientScene === "theme-auto" ? " · 随主题" : " · 自选"}`}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span className="mr-1 text-[10.5px] text-muted-foreground">动画强度</span>
            {SCENE_INTENSITY_OPTIONS.map((opt) => {
              const active = preferences.sceneIntensity === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => patch({ sceneIntensity: opt.id })}
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-all ${
                    active
                      ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-foreground"
                      : "border-border/60 bg-background/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Local-Only Browser Render Mode (Cloud Desktop / No-GPU Protection) */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/25 px-2.5 py-2">
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-foreground">
              <Cpu className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
              <span>本机渲染模式</span>
              <span
                className={`rounded px-1.5 py-px font-mono text-[9.5px] ${
                  isSoftwareGpu
                    ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                    : "bg-muted text-muted-foreground"
                }`}
              >
                {isSoftwareGpu ? "检测到无 GPU · 仅本机保存" : "仅当前浏览器生效，不同步"}
              </span>
            </div>
            <p className="text-[10.5px] text-muted-foreground">
              {localRenderMode === "static"
                ? "已仅在本机关闭动态画布与毛玻璃（适合云桌面/软件渲染），不影响其他设备配置。"
                : localRenderMode === "dynamic"
                  ? "软件 WebGL 最多每秒 12 帧，持续掉帧或无法启动时改用静帧。"
                : localRenderMode === "eco"
                  ? "保留轻量背景动画并关闭毛玻璃模糊，仅当前浏览器生效。"
                  : isSoftwareGpu
                    ? "当前浏览器为纯 CPU 软件渲染，已自动启用省电降载；切到「静态」可彻底停掉背景画布。"
                    : "有 GPU 时满帧渲染，检测到软件渲染或持续掉帧时自动降载。"}
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="本机渲染模式"
            className="flex shrink-0 items-center gap-1"
          >
            {LOCAL_RENDER_MODE_OPTIONS.map((opt) => {
              const active = localRenderMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={opt.shortDesc}
                  onClick={() => setLocalRenderMode(opt.id)}
                  className={`rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-all ${
                    active
                      ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-foreground"
                      : "border-border/60 bg-background/70 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1">
            {AMBIENT_SCENE_CATEGORIES.map((cat) => {
              const active = sceneCategory === cat.id;
              const count =
                cat.id === "all"
                  ? allScenes.length
                  : allScenes.filter((s) => s.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSceneCategory(cat.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all ${
                    active
                      ? "border-foreground/40 bg-foreground text-background"
                      : "border-border/70 bg-background/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {cat.label}
                  <span className="ml-1 opacity-65">{count}</span>
                </button>
              );
            })}
          </div>
          <div className="relative min-w-[165px] flex-1 sm:max-w-[220px]">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={sceneQuery}
              onChange={(e) => setSceneQuery(e.target.value)}
              placeholder="搜索动画名称或氛围..."
              className="h-7 w-full rounded-lg border border-border/75 bg-background/80 pr-2.5 pl-7 text-[11.5px] text-foreground placeholder:text-muted-foreground/70 focus:border-[var(--live-accent-border)] focus:outline-none"
            />
          </div>
        </div>

        <div
          className={`grid max-h-[300px] gap-2 overflow-y-auto pr-0.5 ${
            liveFloating ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
          }`}
        >
          {filteredScenes.map((scene) => {
            const isExplicitSelected = preferences.ambientScene === scene.id;
            const isEffective = resolved.ambientScene === scene.id;
            return (
              <button
                key={scene.id}
                type="button"
                data-ambient-scene-card={scene.id}
                onClick={() => patch({ ambientScene: scene.id })}
                className={`group flex flex-col gap-1 rounded-xl border p-2.5 text-left transition-all ${
                  isExplicitSelected
                    ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] shadow-xs"
                    : isEffective
                      ? "border-foreground/30 bg-background/90"
                      : "border-border/70 bg-background/60 hover:border-foreground/25 hover:bg-background/90"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="size-3.5 shrink-0 rounded-full border border-black/10 shadow-xs"
                      style={{
                        background: `linear-gradient(135deg, ${scene.swatch[0]}, ${scene.swatch[1]})`
                      }}
                    />
                    <span className="truncate text-[11.5px] font-semibold text-foreground">
                      {scene.name}
                    </span>
                  </div>
                  {scene.isShader ? (
                    <span className="shrink-0 rounded-full bg-[var(--live-accent-soft)] px-1.5 py-0.2 font-mono text-[9px] font-semibold text-[var(--live-accent)]">
                      GLSL
                    </span>
                  ) : scene.isNew ? (
                    <span className="shrink-0 rounded-full bg-foreground/8 px-1.5 py-0.2 font-mono text-[9px] font-medium text-muted-foreground">
                      NEW
                    </span>
                  ) : null}
                </div>
                <span className="line-clamp-2 text-[10.5px] leading-snug text-muted-foreground">
                  {scene.vibe}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
