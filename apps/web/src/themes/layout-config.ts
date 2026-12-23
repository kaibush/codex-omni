import { useCallback, useEffect, useMemo, useState } from "react";
import {
  persistServerAppearance,
  readScopedStorage,
  writeScopedStorage
} from "./appearance-sync";
import {
  getUiThemeMeta,
  type UiChatStyle,
  type UiLayoutMode,
  type UiThemeId
} from "./registry";

export type ConcreteSidebarSurface = "solid" | "glass" | "contrast-dark" | "minimal";
export type SidebarSurfaceMode = "theme-auto" | ConcreteSidebarSurface;
export type SidebarDensityMode = "compact" | "comfortable" | "spacious";

export type ConcreteHeaderSurface = "flat" | "floating-glass" | "minimal" | "bordered";
export type HeaderSurfaceMode = "theme-auto" | ConcreteHeaderSurface;

export type ConcreteWorkbenchSurface = "docked" | "floating" | "glass" | "console" | "brutal";
export type WorkbenchSurfaceMode = "theme-auto" | ConcreteWorkbenchSurface;

export type ConcreteWorkbenchTabStyle = "pill" | "underline" | "segmented" | "compact";
export type WorkbenchTabStyleMode = "theme-auto" | ConcreteWorkbenchTabStyle;
export type WorkbenchDensityMode = "compact" | "comfortable";

export type ChatWidthMode = "narrow" | "standard" | "wide" | "full";
export type ConcreteComposerStyle = "floating" | "docked" | "minimal" | "sharp";
export type ComposerStyleMode = "theme-auto" | ConcreteComposerStyle;

export type ThemeLayoutPreferences = {
  layoutMode: "theme-auto" | UiLayoutMode;
  sidebarSurface: SidebarSurfaceMode;
  sidebarDensity: SidebarDensityMode;
  headerSurface: HeaderSurfaceMode;
  workbenchSurface: WorkbenchSurfaceMode;
  workbenchTabStyle: WorkbenchTabStyleMode;
  workbenchDensity: WorkbenchDensityMode;
  chatStyle: "theme-auto" | UiChatStyle;
  chatWidth: ChatWidthMode;
  composerStyle: ComposerStyleMode;
};

/** Optional layout defaults that any built-in theme or third-party JSON plugin can declare. */
export type ThemePluginLayoutDefaults = {
  sidebarSurface?: ConcreteSidebarSurface | undefined;
  sidebarDensity?: SidebarDensityMode | undefined;
  headerSurface?: ConcreteHeaderSurface | undefined;
  workbenchSurface?: ConcreteWorkbenchSurface | undefined;
  workbenchTabStyle?: ConcreteWorkbenchTabStyle | undefined;
  workbenchDensity?: WorkbenchDensityMode | undefined;
  chatWidth?: ChatWidthMode | undefined;
  composerStyle?: ConcreteComposerStyle | undefined;
};

export type ResolvedLayoutState = {
  layoutMode: UiLayoutMode;
  sidebarSurface: ConcreteSidebarSurface;
  sidebarDensity: SidebarDensityMode;
  headerSurface: ConcreteHeaderSurface;
  workbenchSurface: ConcreteWorkbenchSurface;
  workbenchTabStyle: ConcreteWorkbenchTabStyle;
  workbenchDensity: WorkbenchDensityMode;
  chatStyle: UiChatStyle;
  chatWidth: ChatWidthMode;
  composerStyle: ConcreteComposerStyle;
};

export const LAYOUT_CONFIG_STORAGE_KEY = "codex-omni-layout-config-v1";
const LAYOUT_CONFIG_CHANGE_EVENT = "omni:layout-config-change";

export const DEFAULT_LAYOUT_PREFERENCES: ThemeLayoutPreferences = {
  layoutMode: "theme-auto",
  sidebarSurface: "theme-auto",
  sidebarDensity: "comfortable",
  headerSurface: "theme-auto",
  workbenchSurface: "theme-auto",
  workbenchTabStyle: "theme-auto",
  workbenchDensity: "comfortable",
  chatStyle: "theme-auto",
  chatWidth: "standard",
  composerStyle: "theme-auto"
};

const VALID_LAYOUT_MODES = new Set<ThemeLayoutPreferences["layoutMode"]>([
  "theme-auto",
  "left-rail",
  "right-rail",
  "dock",
  "topbar",
  "zen-focus",
  "command-split"
]);

const VALID_SIDEBAR_SURFACES = new Set<SidebarSurfaceMode>([
  "theme-auto",
  "solid",
  "glass",
  "contrast-dark",
  "minimal"
]);

const VALID_SIDEBAR_DENSITIES = new Set<SidebarDensityMode>([
  "compact",
  "comfortable",
  "spacious"
]);

const VALID_HEADER_SURFACES = new Set<HeaderSurfaceMode>([
  "theme-auto",
  "flat",
  "floating-glass",
  "minimal",
  "bordered"
]);

const VALID_WORKBENCH_SURFACES = new Set<WorkbenchSurfaceMode>([
  "theme-auto",
  "docked",
  "floating",
  "glass",
  "console",
  "brutal"
]);

const VALID_WORKBENCH_TABS = new Set<WorkbenchTabStyleMode>([
  "theme-auto",
  "pill",
  "underline",
  "segmented",
  "compact"
]);

const VALID_WORKBENCH_DENSITIES = new Set<WorkbenchDensityMode>(["compact", "comfortable"]);

const VALID_CHAT_STYLES = new Set<ThemeLayoutPreferences["chatStyle"]>([
  "theme-auto",
  "editorial",
  "terminal",
  "messenger",
  "magazine",
  "brutal-zine",
  "cyber-hud"
]);

const VALID_CHAT_WIDTHS = new Set<ChatWidthMode>(["narrow", "standard", "wide", "full"]);

const VALID_COMPOSER_STYLES = new Set<ComposerStyleMode>([
  "theme-auto",
  "floating",
  "docked",
  "minimal",
  "sharp"
]);

export function sanitizeLayoutPreferences(raw: unknown): ThemeLayoutPreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_LAYOUT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  return {
    layoutMode: VALID_LAYOUT_MODES.has(obj.layoutMode as ThemeLayoutPreferences["layoutMode"])
      ? (obj.layoutMode as ThemeLayoutPreferences["layoutMode"])
      : DEFAULT_LAYOUT_PREFERENCES.layoutMode,
    sidebarSurface: VALID_SIDEBAR_SURFACES.has(obj.sidebarSurface as SidebarSurfaceMode)
      ? (obj.sidebarSurface as SidebarSurfaceMode)
      : DEFAULT_LAYOUT_PREFERENCES.sidebarSurface,
    sidebarDensity: VALID_SIDEBAR_DENSITIES.has(obj.sidebarDensity as SidebarDensityMode)
      ? (obj.sidebarDensity as SidebarDensityMode)
      : DEFAULT_LAYOUT_PREFERENCES.sidebarDensity,
    headerSurface: VALID_HEADER_SURFACES.has(obj.headerSurface as HeaderSurfaceMode)
      ? (obj.headerSurface as HeaderSurfaceMode)
      : DEFAULT_LAYOUT_PREFERENCES.headerSurface,
    workbenchSurface: VALID_WORKBENCH_SURFACES.has(obj.workbenchSurface as WorkbenchSurfaceMode)
      ? (obj.workbenchSurface as WorkbenchSurfaceMode)
      : DEFAULT_LAYOUT_PREFERENCES.workbenchSurface,
    workbenchTabStyle: VALID_WORKBENCH_TABS.has(obj.workbenchTabStyle as WorkbenchTabStyleMode)
      ? (obj.workbenchTabStyle as WorkbenchTabStyleMode)
      : DEFAULT_LAYOUT_PREFERENCES.workbenchTabStyle,
    workbenchDensity: VALID_WORKBENCH_DENSITIES.has(obj.workbenchDensity as WorkbenchDensityMode)
      ? (obj.workbenchDensity as WorkbenchDensityMode)
      : DEFAULT_LAYOUT_PREFERENCES.workbenchDensity,
    chatStyle: VALID_CHAT_STYLES.has(obj.chatStyle as ThemeLayoutPreferences["chatStyle"])
      ? (obj.chatStyle as ThemeLayoutPreferences["chatStyle"])
      : DEFAULT_LAYOUT_PREFERENCES.chatStyle,
    chatWidth: VALID_CHAT_WIDTHS.has(obj.chatWidth as ChatWidthMode)
      ? (obj.chatWidth as ChatWidthMode)
      : DEFAULT_LAYOUT_PREFERENCES.chatWidth,
    composerStyle: VALID_COMPOSER_STYLES.has(obj.composerStyle as ComposerStyleMode)
      ? (obj.composerStyle as ComposerStyleMode)
      : DEFAULT_LAYOUT_PREFERENCES.composerStyle
  };
}

export function sanitizeThemePluginLayoutDefaults(
  raw: unknown
): ThemePluginLayoutDefaults | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const out: ThemePluginLayoutDefaults = {};
  if (
    typeof obj.sidebarSurface === "string" &&
    obj.sidebarSurface !== "theme-auto" &&
    VALID_SIDEBAR_SURFACES.has(obj.sidebarSurface as SidebarSurfaceMode)
  ) {
    out.sidebarSurface = obj.sidebarSurface as ConcreteSidebarSurface;
  }
  if (
    typeof obj.sidebarDensity === "string" &&
    VALID_SIDEBAR_DENSITIES.has(obj.sidebarDensity as SidebarDensityMode)
  ) {
    out.sidebarDensity = obj.sidebarDensity as SidebarDensityMode;
  }
  if (
    typeof obj.headerSurface === "string" &&
    obj.headerSurface !== "theme-auto" &&
    VALID_HEADER_SURFACES.has(obj.headerSurface as HeaderSurfaceMode)
  ) {
    out.headerSurface = obj.headerSurface as ConcreteHeaderSurface;
  }
  if (
    typeof obj.workbenchSurface === "string" &&
    obj.workbenchSurface !== "theme-auto" &&
    VALID_WORKBENCH_SURFACES.has(obj.workbenchSurface as WorkbenchSurfaceMode)
  ) {
    out.workbenchSurface = obj.workbenchSurface as ConcreteWorkbenchSurface;
  }
  if (
    typeof obj.workbenchTabStyle === "string" &&
    obj.workbenchTabStyle !== "theme-auto" &&
    VALID_WORKBENCH_TABS.has(obj.workbenchTabStyle as WorkbenchTabStyleMode)
  ) {
    out.workbenchTabStyle = obj.workbenchTabStyle as ConcreteWorkbenchTabStyle;
  }
  if (
    typeof obj.workbenchDensity === "string" &&
    VALID_WORKBENCH_DENSITIES.has(obj.workbenchDensity as WorkbenchDensityMode)
  ) {
    out.workbenchDensity = obj.workbenchDensity as WorkbenchDensityMode;
  }
  if (typeof obj.chatWidth === "string" && VALID_CHAT_WIDTHS.has(obj.chatWidth as ChatWidthMode)) {
    out.chatWidth = obj.chatWidth as ChatWidthMode;
  }
  if (
    typeof obj.composerStyle === "string" &&
    obj.composerStyle !== "theme-auto" &&
    VALID_COMPOSER_STYLES.has(obj.composerStyle as ComposerStyleMode)
  ) {
    out.composerStyle = obj.composerStyle as ConcreteComposerStyle;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * Derives native theme-recommended layout surfaces for all 30 built-in themes
 * (and respects explicit `layoutConfig` declared by any theme or third-party plugin).
 */
export function resolveThemeDefaultLayout(uiTheme: UiThemeId): ResolvedLayoutState {
  const meta = getUiThemeMeta(uiTheme);
  const declared = meta.layoutConfig;

  const isGlassTheme =
    meta.layoutMode === "dock" ||
    meta.homeStyle === "aurora" ||
    meta.homeStyle === "canvas-spatial" ||
    uiTheme === "apple-vision" ||
    uiTheme === "liquid-prism" ||
    uiTheme === "rainy-lo-fi" ||
    uiTheme === "nordic-frost";

  const isConsoleTheme =
    meta.layoutMode === "command-split" ||
    meta.chatStyle === "terminal" ||
    meta.chatStyle === "cyber-hud" ||
    meta.homeStyle === "cyber" ||
    meta.homeStyle === "terminal-os";

  const isBrutalTheme =
    meta.chatStyle === "brutal-zine" ||
    uiTheme === "brutalist" ||
    uiTheme === "swiss-print" ||
    uiTheme === "arcade-8bit";

  const isEditorialTheme =
    meta.chatStyle === "magazine" ||
    meta.homeStyle === "zen" ||
    meta.homeStyle === "gallery-magazine";

  return {
    layoutMode: meta.layoutMode,
    sidebarSurface:
      declared?.sidebarSurface ??
      (isGlassTheme ? "glass" : isEditorialTheme ? "minimal" : "solid"),
    sidebarDensity: declared?.sidebarDensity ?? "comfortable",
    headerSurface:
      declared?.headerSurface ??
      (meta.layoutMode === "dock"
        ? "floating-glass"
        : meta.layoutMode === "zen-focus"
          ? "minimal"
          : isBrutalTheme
            ? "bordered"
            : "flat"),
    workbenchSurface:
      declared?.workbenchSurface ??
      (isBrutalTheme
        ? "brutal"
        : isConsoleTheme
          ? "console"
          : isGlassTheme
            ? "glass"
            : "docked"),
    workbenchTabStyle:
      declared?.workbenchTabStyle ??
      (isBrutalTheme || isConsoleTheme
        ? "segmented"
        : isEditorialTheme
          ? "underline"
          : "pill"),
    workbenchDensity: declared?.workbenchDensity ?? "comfortable",
    chatStyle: meta.chatStyle,
    chatWidth: declared?.chatWidth ?? (isEditorialTheme ? "narrow" : "standard"),
    composerStyle:
      declared?.composerStyle ??
      (isBrutalTheme || isConsoleTheme ? "sharp" : "floating")
  };
}

export function resolveEffectiveLayout(
  uiTheme: UiThemeId,
  prefs: ThemeLayoutPreferences
): ResolvedLayoutState {
  const base = resolveThemeDefaultLayout(uiTheme);
  return {
    layoutMode: prefs.layoutMode === "theme-auto" ? base.layoutMode : prefs.layoutMode,
    sidebarSurface:
      prefs.sidebarSurface === "theme-auto" ? base.sidebarSurface : prefs.sidebarSurface,
    sidebarDensity: prefs.sidebarDensity,
    headerSurface:
      prefs.headerSurface === "theme-auto" ? base.headerSurface : prefs.headerSurface,
    workbenchSurface:
      prefs.workbenchSurface === "theme-auto" ? base.workbenchSurface : prefs.workbenchSurface,
    workbenchTabStyle:
      prefs.workbenchTabStyle === "theme-auto"
        ? base.workbenchTabStyle
        : prefs.workbenchTabStyle,
    workbenchDensity: prefs.workbenchDensity,
    chatStyle: prefs.chatStyle === "theme-auto" ? base.chatStyle : prefs.chatStyle,
    chatWidth: prefs.chatWidth,
    composerStyle:
      prefs.composerStyle === "theme-auto" ? base.composerStyle : prefs.composerStyle
  };
}

export function loadLayoutPreferences(): ThemeLayoutPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_LAYOUT_PREFERENCES };
  try {
    const raw = readScopedStorage(LAYOUT_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_LAYOUT_PREFERENCES };
    return sanitizeLayoutPreferences(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_LAYOUT_PREFERENCES };
  }
}

function notifyLayoutChange(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(LAYOUT_CONFIG_CHANGE_EVENT));
  }
}

export function saveLayoutPreferences(
  next: ThemeLayoutPreferences,
  syncServer = true
): ThemeLayoutPreferences {
  const clean = sanitizeLayoutPreferences(next);
  if (typeof window !== "undefined") {
    writeScopedStorage(LAYOUT_CONFIG_STORAGE_KEY, JSON.stringify(clean));
    notifyLayoutChange();
    if (syncServer) {
      void persistServerAppearance({ layoutConfig: clean });
    }
  }
  return clean;
}

export function applyServerLayoutPreferences(raw: unknown): ThemeLayoutPreferences {
  return saveLayoutPreferences(sanitizeLayoutPreferences(raw), false);
}

export function resetLayoutPreferences(syncServer = true): ThemeLayoutPreferences {
  return saveLayoutPreferences({ ...DEFAULT_LAYOUT_PREFERENCES }, syncServer);
}

export function useLayoutPreferences() {
  const [preferences, setPreferences] = useState<ThemeLayoutPreferences>(loadLayoutPreferences);

  useEffect(() => {
    const onChange = () => setPreferences(loadLayoutPreferences());
    window.addEventListener(LAYOUT_CONFIG_CHANGE_EVENT, onChange);
    return () => window.removeEventListener(LAYOUT_CONFIG_CHANGE_EVENT, onChange);
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<ThemeLayoutPreferences>) => {
      const merged = saveLayoutPreferences({ ...loadLayoutPreferences(), ...patch });
      setPreferences(merged);
    },
    []
  );

  const reset = useCallback(() => {
    const next = resetLayoutPreferences();
    setPreferences(next);
  }, []);

  const hasCustomOverrides = useMemo(
    () =>
      preferences.layoutMode !== "theme-auto" ||
      preferences.sidebarSurface !== "theme-auto" ||
      preferences.sidebarDensity !== "comfortable" ||
      preferences.headerSurface !== "theme-auto" ||
      preferences.workbenchSurface !== "theme-auto" ||
      preferences.workbenchTabStyle !== "theme-auto" ||
      preferences.workbenchDensity !== "comfortable" ||
      preferences.chatStyle !== "theme-auto" ||
      preferences.chatWidth !== "standard" ||
      preferences.composerStyle !== "theme-auto",
    [preferences]
  );

  return {
    preferences,
    updatePreferences,
    reset,
    hasCustomOverrides
  };
}
