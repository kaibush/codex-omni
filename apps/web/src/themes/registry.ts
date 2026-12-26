import { flushSync } from "react-dom";
import type {
  ActiveAmbientSceneId,
  CustomWebGLShaderDefinition
} from "./ambient-scenes-catalog";
import type { ThemePluginLayoutDefaults } from "./layout-config";

export type BuiltinUiThemeId = "studio";

/** Supports the 1 built-in fallback theme (`studio`) plus any installed `.omni-pkg` or JSON theme plugin ID. */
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
  | "spatial"
  | "glass"
  | "scifi"
  | "avant"
  | "minimal"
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
  | "gallery-magazine"
  | "optical-prism"
  | "monolith-lens"
  | "chrono-studio"
  | "kinetic-draft"
  | "atelier-noir"
  | "kyoto-editorial"
  | (string & {});

export type UiLoginStyle = "studio" | "kinetic-atelier" | (string & {});

export type UiEmptyStageStyle = "studio" | "kinetic-atelier" | (string & {});

export type UiChatStyle =
  | "editorial"
  | "architectural"
  | "terminal"
  | "messenger"
  | "magazine"
  | "brutal-zine"
  | "cyber-hud";

export type UiSceneKind = "none" | ActiveAmbientSceneId | (string & {});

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
  loginStyle?: UiLoginStyle | undefined;
  emptyStageStyle?: UiEmptyStageStyle | undefined;
  chatStyle: UiChatStyle;
  scene: UiSceneKind;
  headerPreset?: "strip" | "adaptive" | "minimal" | "telemetry" | undefined;
  headerConfig?: Record<string, unknown> | undefined;
  layoutConfig?: ThemePluginLayoutDefaults | undefined;
  description: string;
  layoutHint: string;
  liveFxLabel?: string | undefined;
  author?: string | undefined;
  version?: string | undefined;
  isCustom?: boolean | undefined;
  /** When this theme is contributed by an installed `.omni-pkg` plugin, holds that plugin's ID for direct uninstall. */
  sourcePluginId?: string | undefined;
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
  schemaVersion: 1 | 2;
  id: string;
  name: string;
  enName: string;
  author?: string | undefined;
  version?: string | undefined;
  badge?: string | undefined;
  category?: Exclude<UiThemeCategory, "all"> | undefined;
  layoutMode: UiLayoutMode;
  homeStyle: UiHomeStyle;
  loginStyle?: UiLoginStyle | undefined;
  emptyStageStyle?: UiEmptyStageStyle | undefined;
  chatStyle: UiChatStyle;
  scene?: UiSceneKind | undefined;
  headerPreset?: "strip" | "adaptive" | "minimal" | "telemetry" | undefined;
  layoutConfig?: ThemePluginLayoutDefaults | undefined;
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
  /** Declarative GPU-sandboxed WebGL GLSL fragment shaders bundled inside this external plugin. */
  customShaders?: CustomWebGLShaderDefinition[] | undefined;
};

export const UI_THEME_CATEGORIES: ReadonlyArray<{ id: UiThemeCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "spatial", label: "空间布局" },
  { id: "glass", label: "流光拟态" },
  { id: "scifi", label: "赛博科幻" },
  { id: "avant", label: "先锋艺术" },
  { id: "minimal", label: "人文极简" },
  { id: "custom", label: "已装插件" }
];

export const DEFAULT_UI_THEME: BuiltinUiThemeId = "studio";
export const UI_THEME_COOKIE_NAME = "codex-omni-ui-theme";

/**
 * Microkernel Host Built-in Themes:
 * Only keeps 1 clean, undeletable fallback theme (`studio`).
 * All 35 additional themes and community packs are delivered as installable/deletable `.omni-pkg`
 * packages from Codex Omni Studio.
 */
export const UI_THEMES: readonly UiThemeMeta[] = [
  {
    id: "studio",
    name: "极简工作室",
    enName: "Swiss Studio",
    badge: "内置保底",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "studio",
    chatStyle: "editorial",
    scene: "none",
    description: "宿主内置极简保底主题：瑞士单色秩序、去框排版与克制微动效；更多主题可从 Omni Studio 一键安装或随时删除",
    layoutHint: "经典左栏 · 宿主保底",
    themeColorLight: "#ffffff",
    themeColorDark: "#161618",
    preview: {
      canvas: "#f7f7f8",
      surface: "#ffffff",
      sidebar: "#f1f2f4",
      accent: "#111215",
      accentSoft: "rgba(17,18,21,0.08)",
      text: "#18181b",
      border: "rgba(24,24,27,0.14)"
    }
  }
];

const BUILTIN_THEME_MAP = new Map<string, UiThemeMeta>(UI_THEMES.map((item) => [item.id, item]));
const INSTALLED_PLUGIN_THEMES = new Map<string, UiThemeMeta>();
const CUSTOM_THEME_PLUGINS = new Map<string, { meta: UiThemeMeta; manifest: ThemePluginManifest }>();
const REGISTRY_LISTENERS = new Set<() => void>();

export function subscribeThemeRegistry(listener: () => void): () => void {
  REGISTRY_LISTENERS.add(listener);
  return () => REGISTRY_LISTENERS.delete(listener);
}

export function notifyThemeRegistryListeners(): void {
  REGISTRY_LISTENERS.forEach((fn) => fn());
}

/** Register/update a theme contributed by an installed `.omni-pkg` plugin (removable via DELETE /api/plugins/:id). */
export function setInstalledPluginThemeInternal(meta: UiThemeMeta): void {
  if (BUILTIN_THEME_MAP.has(meta.id)) return;
  INSTALLED_PLUGIN_THEMES.set(meta.id, { ...meta, isCustom: true });
  notifyThemeRegistryListeners();
}

export function removeInstalledPluginThemeInternal(id: string): void {
  if (INSTALLED_PLUGIN_THEMES.delete(id)) {
    notifyThemeRegistryListeners();
  }
}

export function clearInstalledPluginThemesInternal(): void {
  if (INSTALLED_PLUGIN_THEMES.size > 0) {
    INSTALLED_PLUGIN_THEMES.clear();
    notifyThemeRegistryListeners();
  }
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
  const byId = new Map<string, UiThemeMeta>();
  for (const item of UI_THEMES) {
    byId.set(item.id, item);
  }
  for (const item of INSTALLED_PLUGIN_THEMES.values()) {
    byId.set(item.id, item);
  }
  for (const entry of CUSTOM_THEME_PLUGINS.values()) {
    if (!byId.has(entry.meta.id)) {
      byId.set(entry.meta.id, entry.meta);
    }
  }
  return Array.from(byId.values());
}

export function isValidUiTheme(value: string | null | undefined): value is UiThemeId {
  return (
    typeof value === "string" &&
    (BUILTIN_THEME_MAP.has(value) ||
      INSTALLED_PLUGIN_THEMES.has(value) ||
      CUSTOM_THEME_PLUGINS.has(value))
  );
}

export function getUiThemeMeta(id: UiThemeId): UiThemeMeta {
  return (
    BUILTIN_THEME_MAP.get(id) ??
    INSTALLED_PLUGIN_THEMES.get(id) ??
    CUSTOM_THEME_PLUGINS.get(id)?.meta ??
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
            duration: 520,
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
