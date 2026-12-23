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
    name: "冷雾编辑室",
    enName: "Cool Mist",
    badge: "日间耐看",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "studio",
    chatStyle: "editorial",
    scene: "none",
    description: "冷银雾灰基底搭配深靛炭墨与钢蓝信号色，长时间代码审查极度舒适",
    layoutHint: "经典左栏 · 冷雾低疲劳",
    themeColorLight: "#f1f4f9",
    themeColorDark: "#10151e",
    preview: {
      canvas: "#edf1f7",
      surface: "#ffffff",
      sidebar: "#f4f7fb",
      accent: "#2563eb",
      accentSoft: "rgba(37,99,235,0.11)",
      text: "#0f172a",
      border: "rgba(15,23,42,0.12)"
    }
  },
  {
    id: "instrument",
    name: "阳极氧化仪器",
    enName: "Anodized Instrument",
    badge: "硬件工程",
    category: "editorial",
    layoutMode: "command-split",
    homeStyle: "terminal-os",
    chatStyle: "terminal",
    scene: "none",
    headerPreset: "telemetry",
    description: "哑光金属灰度阶梯、精密等宽遥测与单一工业信号橙，致敬专业音频与硬件控制台",
    layoutHint: "指令双栏 · 精密仪表",
    themeColorLight: "#ededef",
    themeColorDark: "#131417",
    preview: {
      canvas: "#141518",
      surface: "#1c1e22",
      sidebar: "#101114",
      accent: "#f26b3a",
      accentSoft: "rgba(242,107,58,0.16)",
      text: "#f4f4f6",
      border: "rgba(255,255,255,0.12)",
      isDarkBias: true
    }
  },
  {
    id: "zen",
    name: "静谧宣纸",
    enName: "Archival Paper",
    badge: "深度阅读",
    category: "editorial",
    layoutMode: "left-rail",
    homeStyle: "zen",
    chatStyle: "magazine",
    scene: "none",
    headerPreset: "minimal",
    description: "低饱和档案棉纸底色、衬线标题韵律与松烟绿注脚，专为长文架构讨论设计",
    layoutHint: "经典左栏 · 纸墨衬线",
    themeColorLight: "#f7f5f0",
    themeColorDark: "#161513",
    preview: {
      canvas: "#f7f5f0",
      surface: "#fdfcf9",
      sidebar: "#f2efe8",
      accent: "#2f6b55",
      accentSoft: "rgba(47,107,85,0.12)",
      text: "#221f1a",
      border: "rgba(34,31,26,0.13)"
    }
  },
  {
    id: "dock",
    name: "空间浮岛",
    enName: "Spatial Dock",
    badge: "底部灵动坞",
    category: "spatial",
    layoutMode: "dock",
    homeStyle: "dock",
    chatStyle: "messenger",
    scene: "none",
    description: "零侧栏全幅视口与底部磁吸磨砂 Dock，去除多余紫粉霓虹，保持通透高对比",
    layoutHint: "零侧栏 · 底部磁吸坞",
    themeColorLight: "#eef2f6",
    themeColorDark: "#11141c",
    preview: {
      canvas: "#e9eef5",
      surface: "rgba(255,255,255,0.88)",
      sidebar: "rgba(255,255,255,0.78)",
      accent: "#2563eb",
      accentSoft: "rgba(37,99,235,0.13)",
      text: "#0f172a",
      border: "rgba(15,23,42,0.14)"
    }
  },
  {
    id: "brutalist",
    name: "瑞士海报",
    enName: "Swiss Poster",
    badge: "先锋网格",
    category: "spatial",
    layoutMode: "topbar",
    homeStyle: "brutalist",
    chatStyle: "brutal-zine",
    scene: "none",
    description: "纯平色面、外露结构线与国际主义朱红强调，零渐变与干脆反色交互",
    layoutHint: "顶栏切换 · 国际网格",
    themeColorLight: "#f7f7f4",
    themeColorDark: "#0e0e10",
    preview: {
      canvas: "#f7f7f4",
      surface: "#ffffff",
      sidebar: "#efefea",
      accent: "#dc2626",
      accentSoft: "rgba(220,38,38,0.12)",
      text: "#0e0e10",
      border: "#18181b"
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
