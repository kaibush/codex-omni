import { flushSync } from "react-dom";

export type BuiltinUiThemeId =
  | "studio"
  | "cool-mist"
  | "instrument"
  | "zen"
  | "dock"
  | "brutalist";

/** Supports all curated built-in themes plus any third-party installed theme plugin ID. */
export type UiThemeId = BuiltinUiThemeId | (string & {});

export type UiLayoutMode =
  | "left-rail"
  | "dock"
  | "topbar"
  | "right-rail"
  | "zen-focus"
  | "command-split";

export type UiThemeCategory =
  | "all"
  | "minimal"
  | "editorial"
  | "spatial"
  | "custom";

export type UiHomeStyle =
  | "studio"
  | "dock"
  | "topbar"
  | "bento"
  | "aurora"
  | "cyber"
  | "zen"
  | "brutalist"
  | "cosmos"
  | "terminal-os"
  | "canvas-spatial"
  | "gallery-magazine";

export type UiChatStyle =
  | "editorial"
  | "terminal"
  | "messenger"
  | "magazine"
  | "brutal-zine"
  | "cyber-hud";

export type UiSceneKind =
  | "none"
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
  | "obsidian-gold"
  | "matrix"
  | "snowfall"
  | "rain-glass"
  | "warp-speed"
  | "fireflies"
  | "ink-wash";

export type ThemeTransitionOrigin = {
  x: number;
  y: number;
};

export type UiThemeMeta = {
  id: UiThemeId;
  name: string;
  enName: string;
  badge: string;
  category: Exclude<UiThemeCategory, "all">;
  layoutMode: UiLayoutMode;
  homeStyle: UiHomeStyle;
  chatStyle: UiChatStyle;
  scene: UiSceneKind;
  headerPreset?: "strip" | "adaptive" | "minimal" | "telemetry" | undefined;
  description: string;
  layoutHint: string;
  liveFxLabel?: string | undefined;
  author?: string | undefined;
  version?: string | undefined;
  isCustom?: boolean | undefined;
  themeColorLight: string;
  themeColorDark: string;
  preview: {
    canvas: string;
    surface: string;
    sidebar: string;
    accent: string;
    accentSoft: string;
    text: string;
    border: string;
    isDarkBias?: boolean | undefined;
  };
};

export type ThemePluginManifest = {
  schemaVersion: 1;
  id: string;
  name: string;
  enName: string;
  author?: string | undefined;
  version?: string | undefined;
  badge?: string | undefined;
  category?: Exclude<UiThemeCategory, "all"> | undefined;
  layoutMode: UiLayoutMode;
  homeStyle: UiHomeStyle;
  chatStyle: UiChatStyle;
  scene?: UiSceneKind | undefined;
  headerPreset?: "strip" | "adaptive" | "minimal" | "telemetry" | undefined;
  description: string;
  layoutHint?: string | undefined;
  liveFxLabel?: string | undefined;
  themeColorLight: string;
  themeColorDark: string;
  preview: UiThemeMeta["preview"];
  tokens: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  customCss?: string | undefined;
};

export const UI_THEME_CATEGORIES: ReadonlyArray<{ id: UiThemeCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "minimal", label: "极简秩序" },
  { id: "editorial", label: "仪器与阅读" },
  { id: "spatial", label: "空间与先锋" },
  { id: "custom", label: "我的插件" }
];

export const DEFAULT_UI_THEME: BuiltinUiThemeId = "studio";
export const UI_THEME_COOKIE_NAME = "codex-omni-ui-theme";

/**
 * Six curated high-craft themes engineered for long coding sessions:
 * perceptual OKLCH neutral ladders, 1px hairline separation, zero neon/rainbow noise.
 */
export const UI_THEMES: readonly UiThemeMeta[] = [
  {
    id: "studio",
    name: "极简工作室",
    enName: "Swiss Studio",
    badge: "默认旗舰",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "studio",
    chatStyle: "editorial",
    scene: "none",
    description: "纯白与碳灰精密三阶平面、1px 发丝线秩序与去框沉浸排版",
    layoutHint: "经典左栏 · 纯净无噪",
    themeColorLight: "#ffffff",
    themeColorDark: "#141416",
    preview: {
      canvas: "#f5f5f7",
      surface: "#ffffff",
      sidebar: "#fafafa",
      accent: "#0f766e",
      accentSoft: "rgba(15,118,110,0.1)",
      text: "#18181b",
      border: "rgba(24,24,27,0.12)"
    }
  },
  {
    id: "cool-mist",
    name: "蓝图工程院",
    enName: "Cobalt Blueprint",
    badge: "双色拼栏",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "studio",
    chatStyle: "editorial",
    scene: "none",
    description: "深普鲁士蓝实色左侧栏配精细蓝图方格画布，深色切换为经典氰版工程蓝图",
    layoutHint: "深蓝实色左栏 · 工程蓝图格",
    themeColorLight: "#0d1e3d",
    themeColorDark: "#071429",
    preview: {
      canvas: "#edf4ff",
      surface: "#ffffff",
      sidebar: "#0d1e3d",
      accent: "#1d4ed8",
      accentSoft: "rgba(29,78,216,0.12)",
      text: "#0f172a",
      border: "#bfd5f8"
    }
  },
  {
    id: "instrument",
    name: "阳极硬件台",
    enName: "Anodized Instrument",
    badge: "工业机台",
    category: "editorial",
    layoutMode: "command-split",
    homeStyle: "terminal-os",
    chatStyle: "terminal",
    scene: "none",
    headerPreset: "telemetry",
    description: "博朗/TE 风格拉丝铝与阳极石墨机身、精密点阵表面、4px 倒角与信号橙 LED 导轨",
    layoutHint: "指令双栏 · 底部遥测状态条",
    themeColorLight: "#e4e6e9",
    themeColorDark: "#0b0c0f",
    preview: {
      canvas: "#111318",
      surface: "#181b22",
      sidebar: "#0a0b0e",
      accent: "#ff5722",
      accentSoft: "rgba(255,87,34,0.18)",
      text: "#f4f4f6",
      border: "rgba(255,255,255,0.14)",
      isDarkBias: true
    }
  },
  {
    id: "zen",
    name: "松烟宣纸",
    enName: "Archival Paper",
    badge: "书册衬线",
    category: "editorial",
    layoutMode: "left-rail",
    homeStyle: "zen",
    chatStyle: "magazine",
    scene: "none",
    headerPreset: "minimal",
    description: "温润棉纸纤维质感、全站宋体衬线标题、印刷双线页眉与松烟绿批注栏",
    layoutHint: "书册左栏 · 纸墨衬线阅读",
    themeColorLight: "#f3ece0",
    themeColorDark: "#141210",
    preview: {
      canvas: "#f3ece0",
      surface: "#fbf7ef",
      sidebar: "#e9e0ce",
      accent: "#1d5c46",
      accentSoft: "rgba(29,92,70,0.13)",
      text: "#1f1b16",
      border: "rgba(31,27,22,0.18)"
    }
  },
  {
    id: "dock",
    name: "空间浮岛",
    enName: "Spatial Dock OS",
    badge: "磨砂玻璃",
    category: "spatial",
    layoutMode: "dock",
    homeStyle: "dock",
    chatStyle: "messenger",
    scene: "none",
    description: "零左侧栏全幅大气光场、高折射磨砂玻璃顶栏与悬浮工作台，配底部磁吸 Dock",
    layoutHint: "零侧栏 · 玻璃浮岛与磁吸坞",
    themeColorLight: "#dce6f4",
    themeColorDark: "#070b15",
    preview: {
      canvas: "linear-gradient(135deg, #c9d9ee 0%, #e7eef8 52%, #cfe1ea 100%)",
      surface: "rgba(255,255,255,0.82)",
      sidebar: "rgba(255,255,255,0.72)",
      accent: "#2563eb",
      accentSoft: "rgba(37,99,235,0.15)",
      text: "#0f172a",
      border: "rgba(255,255,255,0.65)"
    }
  },
  {
    id: "brutalist",
    name: "瑞士海报",
    enName: "Swiss Poster",
    badge: "零圆角先锋",
    category: "spatial",
    layoutMode: "topbar",
    homeStyle: "brutalist",
    chatStyle: "brutal-zine",
    scene: "none",
    description: "全站 0px 绝对直角、2px 纯黑结构网格、国际主义朱红实色块与 4px 硬偏移印刷投影",
    layoutHint: "顶部全局栏 · 0px 粗黑结构线",
    themeColorLight: "#f4f1e6",
    themeColorDark: "#0a0a0c",
    preview: {
      canvas: "#f4f1e6",
      surface: "#ffffff",
      sidebar: "#e11d48",
      accent: "#e11d48",
      accentSoft: "rgba(225,29,72,0.14)",
      text: "#09090b",
      border: "#09090b"
    }
  }
];

/** Smooth migration map for users who previously saved one of the retired 24 legacy skins. */
export const LEGACY_UI_THEME_ALIASES: Readonly<Record<string, BuiltinUiThemeId>> = {
  aurora: "cool-mist",
  "nordic-frost": "cool-mist",
  ocean: "cool-mist",
  "apple-vision": "cool-mist",
  "liquid-prism": "cool-mist",
  clay: "cool-mist",
  cyber: "instrument",
  "crt-amber": "instrument",
  "matrix-core": "instrument",
  "warp-hyper": "instrument",
  "neon-tokyo": "instrument",
  cosmos: "instrument",
  bento: "instrument",
  solar: "instrument",
  "obsidian-gold": "instrument",
  matcha: "zen",
  sakura: "zen",
  "ink-shan": "zen",
  "rainy-lo-fi": "zen",
  "emerald-forest": "zen",
  "dune-sand": "zen",
  "vogue-noir": "zen",
  vaporwave: "dock",
  "swiss-print": "brutalist",
  topbar: "brutalist",
  "arcade-8bit": "brutalist"
};

const BUILTIN_THEME_MAP = new Map<string, UiThemeMeta>(UI_THEMES.map((item) => [item.id, item]));
const CUSTOM_THEME_PLUGINS = new Map<string, { meta: UiThemeMeta; manifest: ThemePluginManifest }>();
const REGISTRY_LISTENERS = new Set<() => void>();

export function subscribeThemeRegistry(listener: () => void): () => void {
  REGISTRY_LISTENERS.add(listener);
  return () => REGISTRY_LISTENERS.delete(listener);
}

export function notifyThemeRegistryListeners(): void {
  REGISTRY_LISTENERS.forEach((fn) => fn());
}

export function setCustomThemePluginInternal(meta: UiThemeMeta, manifest: ThemePluginManifest): void {
  CUSTOM_THEME_PLUGINS.set(meta.id, { meta, manifest });
  notifyThemeRegistryListeners();
}

export function removeCustomThemePluginInternal(id: string): void {
  if (CUSTOM_THEME_PLUGINS.delete(id)) {
    notifyThemeRegistryListeners();
  }
}

export function clearCustomThemePluginsInternal(): void {
  if (CUSTOM_THEME_PLUGINS.size > 0) {
    CUSTOM_THEME_PLUGINS.clear();
    notifyThemeRegistryListeners();
  }
}

export function getCustomThemePluginEntry(
  id: string
): { meta: UiThemeMeta; manifest: ThemePluginManifest } | undefined {
  return CUSTOM_THEME_PLUGINS.get(id);
}

export function getAllUiThemes(): UiThemeMeta[] {
  if (CUSTOM_THEME_PLUGINS.size === 0) return [...UI_THEMES];
  return [...UI_THEMES, ...Array.from(CUSTOM_THEME_PLUGINS.values()).map((entry) => entry.meta)];
}

export function isValidUiTheme(value: string | null | undefined): value is UiThemeId {
  return (
    typeof value === "string" &&
    (BUILTIN_THEME_MAP.has(value) || CUSTOM_THEME_PLUGINS.has(value))
  );
}

export function resolveUiThemeId(value: string | null | undefined): UiThemeId {
  if (typeof value !== "string" || !value.trim()) return DEFAULT_UI_THEME;
  const trimmed = value.trim();
  if (BUILTIN_THEME_MAP.has(trimmed) || CUSTOM_THEME_PLUGINS.has(trimmed)) {
    return trimmed;
  }
  return LEGACY_UI_THEME_ALIASES[trimmed] ?? DEFAULT_UI_THEME;
}

export function getUiThemeMeta(id: UiThemeId): UiThemeMeta {
  const resolved = resolveUiThemeId(id);
  return (
    BUILTIN_THEME_MAP.get(resolved) ??
    CUSTOM_THEME_PLUGINS.get(resolved)?.meta ??
    UI_THEMES[0]!
  );
}

export function pickRandomUiTheme(current: UiThemeId): UiThemeMeta {
  const all = getAllUiThemes();
  const candidates = all.filter((item) => item.id !== current);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return chosen ?? UI_THEMES[0]!;
}

export function extractClickOrigin(
  event?: { clientX?: number; clientY?: number } | null
): ThemeTransitionOrigin | undefined {
  if (!event || typeof event.clientX !== "number" || typeof event.clientY !== "number") {
    return undefined;
  }
  if (event.clientX === 0 && event.clientY === 0) return undefined;
  return { x: event.clientX, y: event.clientY };
}

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

export function runThemeTransition(
  apply: () => void,
  origin?: ThemeTransitionOrigin
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    apply();
    return;
  }
  const prefersReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };
  if (prefersReduced || typeof doc.startViewTransition !== "function") {
    apply();
    return;
  }

  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.classList.add("omni-theme-transitioning");
  try {
    const transition = doc.startViewTransition(() => {
      flushSync(apply);
    });
    void transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${Math.ceil(maxRadius)}px at ${x}px ${y}px)`
            ]
          },
          {
            duration: 380,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)"
          }
        );
      })
      .catch(() => undefined);
    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        root.classList.remove("omni-theme-transitioning");
      });
  } catch {
    root.classList.remove("omni-theme-transitioning");
    apply();
  }
}
