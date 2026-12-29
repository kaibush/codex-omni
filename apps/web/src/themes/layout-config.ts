import { useCallback, useEffect, useMemo, useState } from "react";
import { ACTIVE_AMBIENT_SCENE_IDS } from "./ambient-scenes-catalog";
import {
  loadAppearanceScope,
  persistServerAppearance,
  readScopedStorage,
  saveAppearanceScope,
  subscribeAppearanceScope,
  writeScopedStorage,
  type AppearanceScopeMode
} from "./appearance-sync";
import {
  getUiThemeMeta,
  type UiChatStyle,
  type UiEmptyStageStyle,
  type UiHomeStyle,
  type UiLayoutMode,
  type UiLoginStyle,
  type UiSceneKind,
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

export type ConcreteExecRailStyle =
  | "minimal"
  | "capsule"
  | "left-rail"
  | "glass-pill"
  | "terminal"
  | "timeline-dot"
  | "soft-chip"
  | "outlined-clean"
  | "accent-ribbon"
  | "dashed-blueprint"
  | "elevated-float"
  | "compact-inline";
export type ExecRailStyleMode = "theme-auto" | ConcreteExecRailStyle;

export type AmbientSceneMode = "theme-auto" | UiSceneKind;
export type SceneIntensityMode = "subtle" | "balanced" | "vivid";

export type ConcreteSettingsSurface = "classic" | "glass" | "console" | "editorial";
export type SettingsSurfaceMode = "theme-auto" | ConcreteSettingsSurface;

export type ChronoDialSkin = "vernier" | "arc" | "orbit";
export type DialSkinMode = "theme-auto" | ChronoDialSkin;

/**
 * Per-region background control:
 * - "theme-auto": follow active theme's native background
 * - "studio-default": force Swiss Studio (`studio`) default background for this region
 * - "#rrggbb" / safe CSS color: custom user-defined background color
 */
export type RegionBackgroundValue = "theme-auto" | "studio-default" | (string & {});

/**
 * Custom workspace background image / GIF / looping video:
 * - "theme-auto": follow active theme's declared wallpaper (usually none)
 * - "none": disable background media
 * - safe relative `/api/appearance/wallpaper...` or `https://...` URL
 */
export type CanvasBgMediaValue = "theme-auto" | "none" | (string & {});
export type CanvasBgMediaKind = "auto" | "image" | "video";
export type CanvasBgMediaFit = "cover" | "contain" | "tile";
export type CanvasBgMediaOpacity = "subtle" | "soft" | "balanced" | "vivid";
export type CanvasBgMediaBlur = "none" | "soft" | "deep";

export type HomeSurfaceMode = "theme-auto" | UiHomeStyle;
export type LoginSurfaceMode = "theme-auto" | UiLoginStyle;
export type EmptyStageSurfaceMode = "theme-auto" | UiEmptyStageStyle;
export type StatusbarDisplayMode = "auto" | "show" | "hide";

export type ThemeLayoutPreferences = {
  layoutMode: "theme-auto" | UiLayoutMode;
  statusbarMode: StatusbarDisplayMode;
  homeStyle: HomeSurfaceMode;
  loginStyle: LoginSurfaceMode;
  emptyStageStyle: EmptyStageSurfaceMode;
  sidebarSurface: SidebarSurfaceMode;
  sidebarDensity: SidebarDensityMode;
  headerSurface: HeaderSurfaceMode;
  workbenchSurface: WorkbenchSurfaceMode;
  workbenchTabStyle: WorkbenchTabStyleMode;
  workbenchDensity: WorkbenchDensityMode;
  chatStyle: "theme-auto" | UiChatStyle;
  chatWidth: ChatWidthMode;
  composerStyle: ComposerStyleMode;
  execRailStyle: ExecRailStyleMode;
  settingsSurface: SettingsSurfaceMode;
  dialSkin: DialSkinMode;
  ambientScene: AmbientSceneMode;
  sceneIntensity: SceneIntensityMode;
  canvasBg: RegionBackgroundValue;
  canvasBgMedia: CanvasBgMediaValue;
  canvasBgMediaKind: CanvasBgMediaKind;
  canvasBgMediaFit: CanvasBgMediaFit;
  canvasBgMediaOpacity: CanvasBgMediaOpacity;
  canvasBgMediaBlur: CanvasBgMediaBlur;
  sidebarBg: RegionBackgroundValue;
  headerBg: RegionBackgroundValue;
  workbenchBg: RegionBackgroundValue;
  composerBg: RegionBackgroundValue;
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
  execRailStyle?: ConcreteExecRailStyle | undefined;
  settingsSurface?: ConcreteSettingsSurface | undefined;
  dialSkin?: ChronoDialSkin | undefined;
  ambientScene?: UiSceneKind | undefined;
  sceneIntensity?: SceneIntensityMode | undefined;
  canvasBg?: RegionBackgroundValue | undefined;
  canvasBgMedia?: CanvasBgMediaValue | undefined;
  canvasBgMediaKind?: CanvasBgMediaKind | undefined;
  canvasBgMediaFit?: CanvasBgMediaFit | undefined;
  canvasBgMediaOpacity?: CanvasBgMediaOpacity | undefined;
  canvasBgMediaBlur?: CanvasBgMediaBlur | undefined;
  sidebarBg?: RegionBackgroundValue | undefined;
  headerBg?: RegionBackgroundValue | undefined;
  workbenchBg?: RegionBackgroundValue | undefined;
  composerBg?: RegionBackgroundValue | undefined;
};

export type ResolvedLayoutState = {
  layoutMode: UiLayoutMode;
  statusbarMode: StatusbarDisplayMode;
  homeStyle: UiHomeStyle;
  loginStyle: UiLoginStyle;
  emptyStageStyle: UiEmptyStageStyle;
  sidebarSurface: ConcreteSidebarSurface;
  sidebarDensity: SidebarDensityMode;
  headerSurface: ConcreteHeaderSurface;
  workbenchSurface: ConcreteWorkbenchSurface;
  workbenchTabStyle: ConcreteWorkbenchTabStyle;
  workbenchDensity: WorkbenchDensityMode;
  chatStyle: UiChatStyle;
  chatWidth: ChatWidthMode;
  composerStyle: ConcreteComposerStyle;
  execRailStyle: ConcreteExecRailStyle;
  settingsSurface: ConcreteSettingsSurface;
  dialSkin: ChronoDialSkin;
  ambientScene: UiSceneKind;
  sceneIntensity: SceneIntensityMode;
  canvasBg: RegionBackgroundValue;
  canvasBgMedia: "none" | (string & {});
  canvasBgMediaKind: CanvasBgMediaKind;
  canvasBgMediaFit: CanvasBgMediaFit;
  canvasBgMediaOpacity: CanvasBgMediaOpacity;
  canvasBgMediaBlur: CanvasBgMediaBlur;
  sidebarBg: RegionBackgroundValue;
  headerBg: RegionBackgroundValue;
  workbenchBg: RegionBackgroundValue;
  composerBg: RegionBackgroundValue;
};

export const LAYOUT_CONFIG_STORAGE_KEY = "codex-omni-layout-config-v1";
export const LAYOUT_THEME_OVERRIDES_STORAGE_KEY = "codex-omni-layout-theme-overrides-v1";
const LAYOUT_CONFIG_CHANGE_EVENT = "omni:layout-config-change";

export const DEFAULT_LAYOUT_PREFERENCES: ThemeLayoutPreferences = {
  layoutMode: "theme-auto",
  statusbarMode: "auto",
  homeStyle: "theme-auto",
  loginStyle: "theme-auto",
  emptyStageStyle: "theme-auto",
  sidebarSurface: "theme-auto",
  sidebarDensity: "comfortable",
  headerSurface: "theme-auto",
  workbenchSurface: "theme-auto",
  workbenchTabStyle: "theme-auto",
  workbenchDensity: "comfortable",
  chatStyle: "theme-auto",
  chatWidth: "standard",
  composerStyle: "theme-auto",
  execRailStyle: "theme-auto",
  settingsSurface: "theme-auto",
  dialSkin: "theme-auto",
  ambientScene: "theme-auto",
  sceneIntensity: "balanced",
  canvasBg: "theme-auto",
  canvasBgMedia: "theme-auto",
  canvasBgMediaKind: "auto",
  canvasBgMediaFit: "cover",
  canvasBgMediaOpacity: "soft",
  canvasBgMediaBlur: "none",
  sidebarBg: "theme-auto",
  headerBg: "theme-auto",
  workbenchBg: "theme-auto",
  composerBg: "theme-auto"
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
  "architectural",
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

const VALID_SETTINGS_SURFACES = new Set<SettingsSurfaceMode>([
  "theme-auto",
  "classic",
  "glass",
  "console",
  "editorial"
]);

const VALID_DIAL_SKINS = new Set<DialSkinMode>(["theme-auto", "vernier", "arc", "orbit"]);

const VALID_EXEC_RAIL_STYLES = new Set<ExecRailStyleMode>([
  "theme-auto",
  "minimal",
  "capsule",
  "left-rail",
  "glass-pill",
  "terminal",
  "timeline-dot",
  "soft-chip",
  "outlined-clean",
  "accent-ribbon",
  "dashed-blueprint",
  "elevated-float",
  "compact-inline"
]);

const VALID_SCENE_INTENSITIES = new Set<SceneIntensityMode>(["subtle", "balanced", "vivid"]);
const VALID_BG_MEDIA_KINDS = new Set<CanvasBgMediaKind>(["auto", "image", "video"]);
const VALID_BG_MEDIA_FITS = new Set<CanvasBgMediaFit>(["cover", "contain", "tile"]);
const VALID_BG_MEDIA_OPACITIES = new Set<CanvasBgMediaOpacity>([
  "subtle",
  "soft",
  "balanced",
  "vivid"
]);
const VALID_BG_MEDIA_BLURS = new Set<CanvasBgMediaBlur>(["none", "soft", "deep"]);

export const BG_MEDIA_OPACITY_VALUES: Record<CanvasBgMediaOpacity, number> = {
  subtle: 0.16,
  soft: 0.28,
  balanced: 0.45,
  vivid: 0.68
};

export const BG_MEDIA_BLUR_PX: Record<CanvasBgMediaBlur, number> = {
  none: 0,
  soft: 6,
  deep: 14
};

/**
 * Seamless migration map for all removed legacy Canvas 2D / mechanical scene IDs
 * so saved user preferences & older third-party theme plugins automatically upgrade
 * to the closest cinema-grade WebGL GLSL shader without breaking.
 */
const LEGACY_AMBIENT_SCENE_MAP: Record<string, UiSceneKind> = {
  // Removed mechanical scenes
  "skeleton-clock": "shader-event-horizon",
  "tourbillon-cage": "shader-event-horizon",
  "clockwork-gears": "shader-solar-corona",
  "piston-automaton": "shader-molten-gold",
  "escapement-atelier": "shader-event-horizon",
  "cam-follower": "shader-molten-gold",
  "geneva-index": "shader-solar-corona",
  "harmonic-wave": "shader-chromatic-prism",
  // Removed Canvas 2D minimal / fluid scenes
  "pearl-bokeh": "shader-rain-bokeh",
  "breathing-mesh": "shader-silk-mesh",
  "silk-caustics": "shader-abyss-caustics",
  "zen-ripples": "shader-ink-mist",
  "optical-prism": "shader-chromatic-prism",
  "monolith-aura": "shader-darkroom-aura",
  "liquid-prism": "shader-chromatic-prism",
  dock: "shader-sunset-clouds",
  // Removed Canvas 2D nature scenes
  "forest-godrays": "shader-sunset-clouds",
  "twilight-clouds": "shader-sunset-clouds",
  "sunlit-abyss": "shader-abyss-caustics",
  "bamboo-shadows": "shader-ink-mist",
  "dandelion-drift": "shader-silk-mesh",
  "autumn-ginkgo": "shader-autumn-drift",
  "mist-lanterns": "shader-rain-bokeh",
  "bioluminescent-tide": "shader-abyss-caustics",
  aurora: "shader-borealis-veil",
  sakura: "shader-autumn-drift",
  snowfall: "shader-alpine-snow",
  "rain-glass": "shader-window-rain",
  fireflies: "shader-rain-bokeh",
  ocean: "shader-abyss-caustics",
  // Removed Canvas 2D cosmic scenes
  "event-horizon": "shader-event-horizon",
  "saturn-rings": "shader-cosmic-nebula",
  "perseid-shower": "shader-cosmic-nebula",
  "celestial-astrolabe": "shader-event-horizon",
  "constellation-web": "shader-cosmic-nebula",
  "eclipse-corona": "shader-solar-corona",
  "nebula-bloom": "shader-cosmic-nebula",
  "lunar-orbits": "shader-event-horizon",
  cosmos: "shader-cosmic-nebula",
  solar: "shader-solar-corona",
  "warp-speed": "shader-cosmic-nebula",
  // Removed Canvas 2D optical / art / cyber scenes
  "floating-prisms": "shader-chromatic-prism",
  "magnetic-dots": "shader-darkroom-aura",
  "voronoi-glass": "shader-abyss-caustics",
  "orbit-rings": "shader-event-horizon",
  "lissajous-silk": "shader-chromatic-prism",
  "kinetic-field": "atelier-grid",
  "watercolor-bloom": "shader-sunset-clouds",
  "gold-kintsugi": "shader-molten-gold",
  "paper-origami": "shader-silk-mesh",
  "calligraphy-ribbons": "shader-ink-mist",
  "ink-wash": "shader-ink-mist",
  "kyoto-mist": "shader-ink-mist",
  "radar-sweep": "atelier-grid",
  "circuit-pulses": "atelier-grid",
  "holo-cubes": "shader-chromatic-prism",
  "obsidian-gold": "shader-molten-gold",
  cyber: "shader-chromatic-prism",
  "neon-tokyo": "shader-rain-bokeh",
  vaporwave: "shader-sunset-clouds"
};

export function sanitizeAmbientScene(
  raw: unknown,
  extraAllowedScenes?: ReadonlySet<string>
): AmbientSceneMode {
  if (raw === "theme-auto" || raw === "none") return raw;
  if (typeof raw === "string") {
    if (LEGACY_AMBIENT_SCENE_MAP[raw]) return LEGACY_AMBIENT_SCENE_MAP[raw];
    if (ACTIVE_AMBIENT_SCENE_IDS.has(raw) || extraAllowedScenes?.has(raw)) {
      return raw as UiSceneKind;
    }
  }
  return "theme-auto";
}

const SAFE_SURFACE_ID = /^[a-z][a-z0-9-]{1,35}$/;
const SAFE_REGION_BG = /^(#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([0-9.,\s%]+\)|transparent)$/i;
const SAFE_RELATIVE_MEDIA_URL = /^\/[A-Za-z0-9_./~%-]+(\?[A-Za-z0-9_=&.%+-]*)?$/;

export function sanitizeCanvasBgMedia(raw: unknown): CanvasBgMediaValue {
  if (raw === "theme-auto" || raw === "none") return raw;
  if (typeof raw !== "string") return "theme-auto";
  const trimmed = raw.trim();
  if (!trimmed) return "none";
  if (trimmed.length > 1024 || /[\s"'`<>\\()]/.test(trimmed)) return "theme-auto";
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return SAFE_RELATIVE_MEDIA_URL.test(trimmed) ? trimmed : "theme-auto";
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    // invalid URL
  }
  return "theme-auto";
}

export function resolveCanvasBgMediaKind(
  url: string,
  explicitKind: CanvasBgMediaKind = "auto"
): "image" | "video" {
  if (explicitKind === "image" || explicitKind === "video") return explicitKind;
  const cleanPath = url.split(/[?#]/)[0]?.toLowerCase() ?? "";
  if (cleanPath.endsWith(".mp4") || cleanPath.endsWith(".webm") || cleanPath.endsWith(".m4v")) {
    return "video";
  }
  return "image";
}

export function sanitizeRegionBackground(raw: unknown): RegionBackgroundValue {
  if (raw === "theme-auto" || raw === "studio-default") return raw;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (trimmed.length <= 48 && SAFE_REGION_BG.test(trimmed)) {
      return trimmed;
    }
  }
  return "theme-auto";
}

export function sanitizeLayoutPreferences(raw: unknown): ThemeLayoutPreferences {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_LAYOUT_PREFERENCES };
  }
  const obj = raw as Record<string, unknown>;
  const sanitizeSurfaceId = <T extends string>(val: unknown, fallback: T): T =>
    val === "theme-auto" || (typeof val === "string" && SAFE_SURFACE_ID.test(val))
      ? (val as T)
      : fallback;
  return {
    layoutMode: VALID_LAYOUT_MODES.has(obj.layoutMode as ThemeLayoutPreferences["layoutMode"])
      ? (obj.layoutMode as ThemeLayoutPreferences["layoutMode"])
      : DEFAULT_LAYOUT_PREFERENCES.layoutMode,
    statusbarMode: obj.statusbarMode === "show" || obj.statusbarMode === "hide"
      ? obj.statusbarMode
      : "auto",
    homeStyle: sanitizeSurfaceId(obj.homeStyle, DEFAULT_LAYOUT_PREFERENCES.homeStyle),
    loginStyle: sanitizeSurfaceId(obj.loginStyle, DEFAULT_LAYOUT_PREFERENCES.loginStyle),
    emptyStageStyle: sanitizeSurfaceId(
      obj.emptyStageStyle,
      DEFAULT_LAYOUT_PREFERENCES.emptyStageStyle
    ),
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
      : DEFAULT_LAYOUT_PREFERENCES.composerStyle,
    execRailStyle: VALID_EXEC_RAIL_STYLES.has(obj.execRailStyle as ExecRailStyleMode)
      ? (obj.execRailStyle as ExecRailStyleMode)
      : DEFAULT_LAYOUT_PREFERENCES.execRailStyle,
    settingsSurface: VALID_SETTINGS_SURFACES.has(obj.settingsSurface as SettingsSurfaceMode)
      ? (obj.settingsSurface as SettingsSurfaceMode)
      : DEFAULT_LAYOUT_PREFERENCES.settingsSurface,
    dialSkin: VALID_DIAL_SKINS.has(obj.dialSkin as DialSkinMode)
      ? (obj.dialSkin as DialSkinMode)
      : DEFAULT_LAYOUT_PREFERENCES.dialSkin,
    ambientScene: sanitizeAmbientScene(obj.ambientScene),
    sceneIntensity: VALID_SCENE_INTENSITIES.has(obj.sceneIntensity as SceneIntensityMode)
      ? (obj.sceneIntensity as SceneIntensityMode)
      : DEFAULT_LAYOUT_PREFERENCES.sceneIntensity,
    canvasBg: sanitizeRegionBackground(obj.canvasBg),
    canvasBgMedia: sanitizeCanvasBgMedia(obj.canvasBgMedia),
    canvasBgMediaKind: VALID_BG_MEDIA_KINDS.has(obj.canvasBgMediaKind as CanvasBgMediaKind)
      ? (obj.canvasBgMediaKind as CanvasBgMediaKind)
      : DEFAULT_LAYOUT_PREFERENCES.canvasBgMediaKind,
    canvasBgMediaFit: VALID_BG_MEDIA_FITS.has(obj.canvasBgMediaFit as CanvasBgMediaFit)
      ? (obj.canvasBgMediaFit as CanvasBgMediaFit)
      : DEFAULT_LAYOUT_PREFERENCES.canvasBgMediaFit,
    canvasBgMediaOpacity: VALID_BG_MEDIA_OPACITIES.has(
      obj.canvasBgMediaOpacity as CanvasBgMediaOpacity
    )
      ? (obj.canvasBgMediaOpacity as CanvasBgMediaOpacity)
      : DEFAULT_LAYOUT_PREFERENCES.canvasBgMediaOpacity,
    canvasBgMediaBlur: VALID_BG_MEDIA_BLURS.has(obj.canvasBgMediaBlur as CanvasBgMediaBlur)
      ? (obj.canvasBgMediaBlur as CanvasBgMediaBlur)
      : DEFAULT_LAYOUT_PREFERENCES.canvasBgMediaBlur,
    sidebarBg: sanitizeRegionBackground(obj.sidebarBg),
    headerBg: sanitizeRegionBackground(obj.headerBg),
    workbenchBg: sanitizeRegionBackground(obj.workbenchBg),
    composerBg: sanitizeRegionBackground(obj.composerBg)
  };
}

export function sanitizeThemePluginLayoutDefaults(
  raw: unknown,
  extraAllowedScenes?: ReadonlySet<string>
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
  if (
    typeof obj.execRailStyle === "string" &&
    obj.execRailStyle !== "theme-auto" &&
    VALID_EXEC_RAIL_STYLES.has(obj.execRailStyle as ExecRailStyleMode)
  ) {
    out.execRailStyle = obj.execRailStyle as ConcreteExecRailStyle;
  }
  if (
    typeof obj.settingsSurface === "string" &&
    obj.settingsSurface !== "theme-auto" &&
    VALID_SETTINGS_SURFACES.has(obj.settingsSurface as SettingsSurfaceMode)
  ) {
    out.settingsSurface = obj.settingsSurface as ConcreteSettingsSurface;
  }
  if (
    typeof obj.dialSkin === "string" &&
    obj.dialSkin !== "theme-auto" &&
    VALID_DIAL_SKINS.has(obj.dialSkin as DialSkinMode)
  ) {
    out.dialSkin = obj.dialSkin as ChronoDialSkin;
  }
  const cleanScene = sanitizeAmbientScene(obj.ambientScene, extraAllowedScenes);
  if (cleanScene !== "theme-auto") {
    out.ambientScene = cleanScene;
  }
  if (
    typeof obj.sceneIntensity === "string" &&
    VALID_SCENE_INTENSITIES.has(obj.sceneIntensity as SceneIntensityMode)
  ) {
    out.sceneIntensity = obj.sceneIntensity as SceneIntensityMode;
  }
  for (const key of ["canvasBg", "sidebarBg", "headerBg", "workbenchBg", "composerBg"] as const) {
    const val = sanitizeRegionBackground(obj[key]);
    if (val !== "theme-auto") out[key] = val;
  }
  const cleanMedia = sanitizeCanvasBgMedia(obj.canvasBgMedia);
  if (cleanMedia !== "theme-auto") out.canvasBgMedia = cleanMedia;
  if (
    typeof obj.canvasBgMediaKind === "string" &&
    VALID_BG_MEDIA_KINDS.has(obj.canvasBgMediaKind as CanvasBgMediaKind)
  ) {
    out.canvasBgMediaKind = obj.canvasBgMediaKind as CanvasBgMediaKind;
  }
  if (
    typeof obj.canvasBgMediaFit === "string" &&
    VALID_BG_MEDIA_FITS.has(obj.canvasBgMediaFit as CanvasBgMediaFit)
  ) {
    out.canvasBgMediaFit = obj.canvasBgMediaFit as CanvasBgMediaFit;
  }
  if (
    typeof obj.canvasBgMediaOpacity === "string" &&
    VALID_BG_MEDIA_OPACITIES.has(obj.canvasBgMediaOpacity as CanvasBgMediaOpacity)
  ) {
    out.canvasBgMediaOpacity = obj.canvasBgMediaOpacity as CanvasBgMediaOpacity;
  }
  if (
    typeof obj.canvasBgMediaBlur === "string" &&
    VALID_BG_MEDIA_BLURS.has(obj.canvasBgMediaBlur as CanvasBgMediaBlur)
  ) {
    out.canvasBgMediaBlur = obj.canvasBgMediaBlur as CanvasBgMediaBlur;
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
    meta.chatStyle === "architectural" ||
    meta.chatStyle === "terminal" ||
    meta.chatStyle === "cyber-hud" ||
    meta.homeStyle === "kinetic-draft" ||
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
    statusbarMode: "auto",
    homeStyle: meta.homeStyle,
    loginStyle: meta.loginStyle ?? "studio",
    emptyStageStyle: meta.emptyStageStyle ?? "studio",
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
      (isBrutalTheme || isConsoleTheme ? "sharp" : "floating"),
    execRailStyle:
      declared?.execRailStyle ??
      (uiTheme === "optical-prism" || uiTheme === "monolith-lens" || uiTheme === "chrono-studio"
        ? "capsule"
        : isConsoleTheme
          ? "terminal"
          : "minimal"),
    settingsSurface:
      declared?.settingsSurface ??
      (uiTheme === "studio"
        ? "classic"
        : isConsoleTheme || isBrutalTheme
          ? "console"
          : isEditorialTheme
            ? "editorial"
            : isGlassTheme
              ? "glass"
              : "classic"),
    dialSkin: declared?.dialSkin ?? "vernier",
    ambientScene: declared?.ambientScene ?? meta.scene,
    sceneIntensity: declared?.sceneIntensity ?? "balanced",
    canvasBg: declared?.canvasBg ?? "theme-auto",
    canvasBgMedia:
      declared?.canvasBgMedia && declared.canvasBgMedia !== "theme-auto"
        ? declared.canvasBgMedia
        : "none",
    canvasBgMediaKind: declared?.canvasBgMediaKind ?? "auto",
    canvasBgMediaFit: declared?.canvasBgMediaFit ?? "cover",
    canvasBgMediaOpacity: declared?.canvasBgMediaOpacity ?? "soft",
    canvasBgMediaBlur: declared?.canvasBgMediaBlur ?? "none",
    sidebarBg: declared?.sidebarBg ?? "theme-auto",
    headerBg: declared?.headerBg ?? "theme-auto",
    workbenchBg: declared?.workbenchBg ?? "theme-auto",
    composerBg: declared?.composerBg ?? "theme-auto"
  };
}

export function resolveEffectiveLayout(
  uiTheme: UiThemeId,
  prefs: ThemeLayoutPreferences
): ResolvedLayoutState {
  const base = resolveThemeDefaultLayout(uiTheme);
  const resolvedCanvasBg = prefs.canvasBg === "theme-auto" ? base.canvasBg : prefs.canvasBg;
  // When user switches Main Canvas background to "studio-default" while ambientScene
  // is still "theme-auto", match Studio's pure static canvas ("none") instead of
  // leaking the previous theme's background animation rings onto the clean canvas.
  const resolvedAmbientScene =
    prefs.ambientScene === "theme-auto"
      ? resolvedCanvasBg === "studio-default"
        ? "none"
        : base.ambientScene
      : prefs.ambientScene;
  return {
    layoutMode: prefs.layoutMode === "theme-auto" ? base.layoutMode : prefs.layoutMode,
    statusbarMode: prefs.statusbarMode,
    homeStyle: prefs.homeStyle === "theme-auto" ? base.homeStyle : prefs.homeStyle,
    loginStyle: prefs.loginStyle === "theme-auto" ? base.loginStyle : prefs.loginStyle,
    emptyStageStyle:
      prefs.emptyStageStyle === "theme-auto" ? base.emptyStageStyle : prefs.emptyStageStyle,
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
      prefs.composerStyle === "theme-auto" ? base.composerStyle : prefs.composerStyle,
    execRailStyle:
      prefs.execRailStyle === "theme-auto" ? base.execRailStyle : prefs.execRailStyle,
    settingsSurface:
      prefs.settingsSurface === "theme-auto" ? base.settingsSurface : prefs.settingsSurface,
    dialSkin: prefs.dialSkin === "theme-auto" ? base.dialSkin : prefs.dialSkin,
    ambientScene: resolvedAmbientScene,
    sceneIntensity: prefs.sceneIntensity,
    canvasBg: resolvedCanvasBg,
    canvasBgMedia:
      prefs.canvasBgMedia === "theme-auto" ? base.canvasBgMedia : prefs.canvasBgMedia,
    canvasBgMediaKind:
      prefs.canvasBgMedia === "theme-auto" ? base.canvasBgMediaKind : prefs.canvasBgMediaKind,
    canvasBgMediaFit:
      prefs.canvasBgMedia === "theme-auto" && base.canvasBgMedia !== "none"
        ? base.canvasBgMediaFit
        : prefs.canvasBgMediaFit,
    canvasBgMediaOpacity:
      prefs.canvasBgMedia === "theme-auto" && base.canvasBgMedia !== "none"
        ? base.canvasBgMediaOpacity
        : prefs.canvasBgMediaOpacity,
    canvasBgMediaBlur:
      prefs.canvasBgMedia === "theme-auto" && base.canvasBgMedia !== "none"
        ? base.canvasBgMediaBlur
        : prefs.canvasBgMediaBlur,
    sidebarBg: prefs.sidebarBg === "theme-auto" ? base.sidebarBg : prefs.sidebarBg,
    headerBg: prefs.headerBg === "theme-auto" ? base.headerBg : prefs.headerBg,
    workbenchBg: prefs.workbenchBg === "theme-auto" ? base.workbenchBg : prefs.workbenchBg,
    composerBg: prefs.composerBg === "theme-auto" ? base.composerBg : prefs.composerBg
  };
}

export function hasLayoutOverrides(preferences: ThemeLayoutPreferences): boolean {
  return (
    preferences.layoutMode !== "theme-auto" ||
    preferences.statusbarMode !== "auto" ||
    preferences.homeStyle !== "theme-auto" ||
    preferences.loginStyle !== "theme-auto" ||
    preferences.emptyStageStyle !== "theme-auto" ||
    preferences.sidebarSurface !== "theme-auto" ||
    preferences.sidebarDensity !== "comfortable" ||
    preferences.headerSurface !== "theme-auto" ||
    preferences.workbenchSurface !== "theme-auto" ||
    preferences.workbenchTabStyle !== "theme-auto" ||
    preferences.workbenchDensity !== "comfortable" ||
    preferences.chatStyle !== "theme-auto" ||
    preferences.chatWidth !== "standard" ||
    preferences.composerStyle !== "theme-auto" ||
    preferences.execRailStyle !== "theme-auto" ||
    preferences.settingsSurface !== "theme-auto" ||
    preferences.dialSkin !== "theme-auto" ||
    preferences.ambientScene !== "theme-auto" ||
    preferences.sceneIntensity !== "balanced" ||
    preferences.canvasBg !== "theme-auto" ||
    preferences.canvasBgMedia !== "theme-auto" ||
    preferences.canvasBgMediaFit !== "cover" ||
    preferences.canvasBgMediaOpacity !== "soft" ||
    preferences.canvasBgMediaBlur !== "none" ||
    preferences.sidebarBg !== "theme-auto" ||
    preferences.headerBg !== "theme-auto" ||
    preferences.workbenchBg !== "theme-auto" ||
    preferences.composerBg !== "theme-auto"
  );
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

export function loadLayoutThemeOverrides(): Record<string, ThemeLayoutPreferences> {
  if (typeof window === "undefined") return {};
  try {
    const raw = readScopedStorage(LAYOUT_THEME_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, ThemeLayoutPreferences> = {};
    for (const [themeId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof themeId === "string" && themeId.trim()) {
        const clean = sanitizeLayoutPreferences(entry);
        if (hasLayoutOverrides(clean)) {
          out[themeId] = clean;
        }
      }
    }
    return out;
  } catch {
    return {};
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

export function saveLayoutThemeOverrides(
  overrides: Record<string, ThemeLayoutPreferences>,
  syncServer = true
): Record<string, ThemeLayoutPreferences> {
  const cleanMap: Record<string, ThemeLayoutPreferences> = {};
  for (const [themeId, entry] of Object.entries(overrides)) {
    const key = themeId.trim();
    if (!key) continue;
    const clean = sanitizeLayoutPreferences(entry);
    if (hasLayoutOverrides(clean)) {
      cleanMap[key] = clean;
    }
  }
  if (typeof window !== "undefined") {
    writeScopedStorage(LAYOUT_THEME_OVERRIDES_STORAGE_KEY, JSON.stringify(cleanMap));
    notifyLayoutChange();
    if (syncServer) {
      void persistServerAppearance({ layoutThemeOverrides: cleanMap });
    }
  }
  return cleanMap;
}

function resolveActiveThemeIdFallback(uiTheme?: UiThemeId): UiThemeId | undefined {
  if (uiTheme) return uiTheme;
  if (typeof document !== "undefined") {
    const attr = document.documentElement.dataset.uiTheme;
    if (attr && attr.trim()) return attr as UiThemeId;
  }
  return undefined;
}

export function loadLayoutPreferencesForTheme(
  uiTheme?: UiThemeId,
  scope: AppearanceScopeMode = loadAppearanceScope()
): ThemeLayoutPreferences {
  const targetTheme = resolveActiveThemeIdFallback(uiTheme);
  if (scope === "global" || !targetTheme) {
    return loadLayoutPreferences();
  }
  const overrides = loadLayoutThemeOverrides();
  return overrides[targetTheme] ? { ...overrides[targetTheme] } : { ...DEFAULT_LAYOUT_PREFERENCES };
}

export function saveLayoutPreferencesForTheme(
  uiTheme: UiThemeId,
  next: ThemeLayoutPreferences,
  options?: { scope?: AppearanceScopeMode; syncServer?: boolean }
): ThemeLayoutPreferences {
  const scope = options?.scope ?? loadAppearanceScope();
  const syncServer = options?.syncServer ?? true;
  if (scope === "global") {
    return saveLayoutPreferences(next, syncServer);
  }
  const clean = sanitizeLayoutPreferences(next);
  const overrides = loadLayoutThemeOverrides();
  if (hasLayoutOverrides(clean)) {
    overrides[uiTheme] = clean;
  } else {
    delete overrides[uiTheme];
  }
  saveLayoutThemeOverrides(overrides, syncServer);
  return clean;
}

export function resetLayoutPreferencesForTheme(
  uiTheme?: UiThemeId,
  scope: AppearanceScopeMode = loadAppearanceScope(),
  syncServer = true
): ThemeLayoutPreferences {
  const targetTheme = resolveActiveThemeIdFallback(uiTheme);
  if (scope === "global" || !targetTheme) {
    return saveLayoutPreferences({ ...DEFAULT_LAYOUT_PREFERENCES }, syncServer);
  }
  const overrides = loadLayoutThemeOverrides();
  delete overrides[targetTheme];
  saveLayoutThemeOverrides(overrides, syncServer);
  return { ...DEFAULT_LAYOUT_PREFERENCES };
}

export function promoteThemeLayoutToGlobal(uiTheme: UiThemeId): ThemeLayoutPreferences {
  const current = loadLayoutPreferencesForTheme(uiTheme, "per-theme");
  const saved = saveLayoutPreferences(current, true);
  saveAppearanceScope("global", true);
  return saved;
}

export function applyServerLayoutPreferences(raw: unknown): ThemeLayoutPreferences {
  return saveLayoutPreferences(sanitizeLayoutPreferences(raw), false);
}

export function applyServerLayoutThemeOverrides(raw: unknown): Record<string, ThemeLayoutPreferences> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return saveLayoutThemeOverrides({}, false);
  }
  const next: Record<string, ThemeLayoutPreferences> = {};
  for (const [themeId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (themeId.trim()) {
      next[themeId.trim()] = sanitizeLayoutPreferences(entry);
    }
  }
  return saveLayoutThemeOverrides(next, false);
}

export function resetLayoutPreferences(syncServer = true): ThemeLayoutPreferences {
  return saveLayoutPreferences({ ...DEFAULT_LAYOUT_PREFERENCES }, syncServer);
}

export function useLayoutPreferences(uiTheme?: UiThemeId) {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(LAYOUT_CONFIG_CHANGE_EVENT, bump);
    const unsubScope = subscribeAppearanceScope(bump);
    return () => {
      window.removeEventListener(LAYOUT_CONFIG_CHANGE_EVENT, bump);
      unsubScope();
    };
  }, []);

  const scope = useMemo(() => {
    void version;
    return loadAppearanceScope();
  }, [version]);

  const preferences = useMemo(() => {
    void version;
    return loadLayoutPreferencesForTheme(uiTheme, scope);
  }, [uiTheme, scope, version]);

  const customizedThemeCount = useMemo(() => {
    void version;
    return Object.keys(loadLayoutThemeOverrides()).length;
  }, [version]);

  const updatePreferences = useCallback(
    (patch: Partial<ThemeLayoutPreferences>) => {
      const activeScope = loadAppearanceScope();
      const targetTheme = resolveActiveThemeIdFallback(uiTheme);
      const curr = loadLayoutPreferencesForTheme(targetTheme, activeScope);
      if (activeScope === "global" || !targetTheme) {
        saveLayoutPreferences({ ...curr, ...patch });
      } else {
        saveLayoutPreferencesForTheme(targetTheme, { ...curr, ...patch }, { scope: "per-theme" });
      }
    },
    [uiTheme]
  );

  const reset = useCallback(() => {
    const activeScope = loadAppearanceScope();
    const targetTheme = resolveActiveThemeIdFallback(uiTheme);
    resetLayoutPreferencesForTheme(targetTheme, activeScope, true);
  }, [uiTheme]);

  const setScope = useCallback((next: AppearanceScopeMode) => {
    saveAppearanceScope(next, true);
  }, []);

  const promoteToGlobal = useCallback(() => {
    const targetTheme = resolveActiveThemeIdFallback(uiTheme);
    if (targetTheme) {
      promoteThemeLayoutToGlobal(targetTheme);
    }
  }, [uiTheme]);

  const hasCustomOverrides = useMemo(() => hasLayoutOverrides(preferences), [preferences]);

  return {
    preferences,
    updatePreferences,
    reset,
    hasCustomOverrides,
    scope,
    setScope,
    promoteToGlobal,
    customizedThemeCount
  };
}
