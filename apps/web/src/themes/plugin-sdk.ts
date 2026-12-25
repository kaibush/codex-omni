import type { ComponentType } from "react";
import {
  ACTIVE_AMBIENT_SCENE_IDS,
  AMBIENT_SCENE_CATALOG,
  registerCustomAmbientScene,
  registerCustomWebGLShader,
  unregisterCustomWebGLShader,
  type AmbientSceneCategory,
  type CustomAmbientSceneDefinition,
  type CustomWebGLShaderDefinition,
  type CustomWebGLShaderFallbackBlob
} from "./ambient-scenes-catalog";
import { exportBuiltinShaderDescriptor } from "./ambient-shaders-webgl";
import {
  registerHeaderWidget,
  type CustomHeaderWidget
} from "./header-config";
import {
  persistServerAppearance,
  readScopedStorage,
  removeScopedStorage,
  writeScopedStorage
} from "./appearance-sync";
import type { ThemeHomeViewProps } from "./home-types";
import type {
  ThemeEmptyProjectStageProps,
  ThemeEmptySessionStageProps
} from "./KineticDraftEmptyStage";
import {
  resolveThemeDefaultLayout,
  sanitizeAmbientScene,
  sanitizeThemePluginLayoutDefaults
} from "./layout-config";
import {
  clearCustomThemePluginsInternal,
  getCustomThemePluginEntry,
  getUiThemeMeta,
  removeCustomThemePluginInternal,
  setCustomThemePluginInternal,
  UI_THEMES,
  type ThemePluginManifest,
  type UiChatStyle,
  type UiEmptyStageStyle,
  type UiHomeStyle,
  type UiLayoutMode,
  type UiLoginStyle,
  type UiSceneKind,
  type UiThemeId,
  type UiThemeMeta
} from "./registry";
import {
  listRegisteredSurfaceIds,
  registerEmptyProjectSurface,
  registerEmptySessionSurface,
  registerHomeSurface,
  registerLoginSurface,
  registerWorkbenchStatusOrb,
  type ThemeLoginViewProps,
  type ThemeWorkbenchStatusOrbProps
} from "./surface-registry";

export const CUSTOM_THEME_PLUGINS_STORAGE_KEY = "codex-omni-custom-theme-plugins-v1";

const VALID_LAYOUT_MODES = new Set<UiLayoutMode>([
  "left-rail",
  "dock",
  "topbar",
  "right-rail",
  "zen-focus",
  "command-split"
]);

const VALID_HOME_STYLES = new Set<UiHomeStyle>([
  "studio",
  "dock",
  "topbar",
  "bento",
  "aurora",
  "cyber",
  "zen",
  "brutalist",
  "cosmos",
  "terminal-os",
  "canvas-spatial",
  "gallery-magazine",
  "optical-prism",
  "monolith-lens",
  "chrono-studio",
  "kinetic-draft",
  "atelier-noir",
  "kyoto-editorial"
]);

const VALID_CHAT_STYLES = new Set<UiChatStyle>([
  "editorial",
  "architectural",
  "terminal",
  "messenger",
  "magazine",
  "brutal-zine",
  "cyber-hud"
]);

const VALID_SCENES = new Set<string>(["none", ...ACTIVE_AMBIENT_SCENE_IDS]);

const BUILTIN_ID_SET = new Set<string>(UI_THEMES.map((item) => item.id));
const BUILTIN_SCENE_ID_SET = new Set<string>(AMBIENT_SCENE_CATALOG.map((item) => item.id));
const VALID_SHADER_CATEGORIES = new Set<Exclude<AmbientSceneCategory, "all">>([
  "scifi",
  "nature",
  "cosmic",
  "studio",
  "minimal"
]);
const PLUGIN_ID_REGEX = /^[a-z][a-z0-9-]{2,35}$/;
const SAFE_CSS_VAR_NAME = /^--[a-z0-9-]+$/i;
const SAFE_HEX_COLOR = /^#[0-9a-f]{6}$/i;
const SAFE_RGBA_COLOR = /^(#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([0-9.,\s%]+\))$/i;
const MAX_CUSTOM_SHADERS_PER_PLUGIN = 8;
const MAX_SHADER_SOURCE_CHARS = 48_000;

/**
 * Starter GPU-sandboxed GLSL fragment shader for third-party plugin authors.
 * Uses the standard Codex Omni uniform contract:
 * `v_uv`, `u_resolution`, `u_time`, `u_dark`, `u_energy`, `u_pointer`.
 */
export const STARTER_CUSTOM_GLSL_SHADER = `// Codex Omni Shader Plugin Spec v1 (GLSL ES 1.0)
// Standard uniforms & helpers (v_uv, u_resolution, u_time, u_dark, u_energy, u_pointer,
// rot2, vnoise2, vnoise3, fbm2, fbm3d, sdBox3, acesFilm, ign, aspectUv) are auto-injected.
void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.45 + u_energy * 0.35);
  vec2 ptr = (u_pointer - 0.5) * 0.25;

  float r = length(p - ptr * 0.4);
  float a = atan(p.y, p.x);
  float wave = sin(r * 14.0 - t * 2.2 + sin(a * 4.0 + t)) * 0.5 + 0.5;
  float glow = exp(-r * 2.1) * (0.55 + 0.45 * wave);

  vec3 darkCol = mix(vec3(0.03, 0.08, 0.20), vec3(0.14, 0.88, 0.96), glow);
  vec3 lightCol = mix(vec3(0.74, 0.88, 0.98), vec3(0.18, 0.52, 0.94), glow);
  vec3 col = acesFilm(mix(lightCol, darkCol, u_dark));
  col += (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.016;

  float alpha = clamp((0.26 + glow * 0.64) * mix(0.62, 0.90, u_dark), 0.0, 0.92);
  gl_FragColor = vec4(col * alpha, alpha);
}`;

function sanitizeCustomShaders(
  raw: unknown
): { ok: true; shaders: CustomWebGLShaderDefinition[] } | { ok: false; error: string } {
  if (raw === undefined || raw === null) return { ok: true, shaders: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, error: "customShaders 必须是数组" };
  }
  if (raw.length > MAX_CUSTOM_SHADERS_PER_PLUGIN) {
    return { ok: false, error: `单个插件最多携带 ${MAX_CUSTOM_SHADERS_PER_PLUGIN} 套自定义 GLSL 着色器` };
  }
  const seen = new Set<string>();
  const out: CustomWebGLShaderDefinition[] = [];
  for (const item of raw) {
    if (!isRecord(item)) {
      return { ok: false, error: "customShaders 中的每一项必须是 JSON 对象" };
    }
    const id = typeof item.id === "string" ? item.id.trim().toLowerCase() : "";
    if (!PLUGIN_ID_REGEX.test(id)) {
      return {
        ok: false,
        error: `自定义着色器 id "${id || "(空)"}" 需为 3~36 位小写字母/数字/短横线，且以字母开头`
      };
    }
    if (BUILTIN_SCENE_ID_SET.has(id) || id === "none" || id === "theme-auto") {
      return { ok: false, error: `自定义着色器 id "${id}" 与内置场景冲突，请加上自定义前缀（如 plugin-${id}）` };
    }
    if (seen.has(id)) continue;
    seen.add(id);

    const name = typeof item.name === "string" && item.name.trim() ? item.name.trim().slice(0, 32) : id;
    const enName =
      typeof item.enName === "string" && item.enName.trim()
        ? item.enName.trim().slice(0, 40)
        : name;
    const fragmentShader =
      typeof item.fragmentShader === "string" ? item.fragmentShader.trim() : "";
    if (!fragmentShader || !/void\s+main\s*\(/.test(fragmentShader)) {
      return {
        ok: false,
        error: `自定义着色器 "${id}" 缺少有效的 GLSL fragmentShader（必须包含 void main()）`
      };
    }
    if (fragmentShader.length > MAX_SHADER_SOURCE_CHARS) {
      return {
        ok: false,
        error: `自定义着色器 "${id}" 源码超过 ${MAX_SHADER_SOURCE_CHARS} 字符上限`
      };
    }
    const category =
      typeof item.category === "string" &&
      VALID_SHADER_CATEGORIES.has(item.category as Exclude<AmbientSceneCategory, "all">)
        ? (item.category as Exclude<AmbientSceneCategory, "all">)
        : "scifi";
    const swatchRaw = Array.isArray(item.swatch) ? item.swatch : [];
    const swatch: [string, string] = [
      typeof swatchRaw[0] === "string" && SAFE_HEX_COLOR.test(swatchRaw[0].trim())
        ? swatchRaw[0].trim()
        : "#38bdf8",
      typeof swatchRaw[1] === "string" && SAFE_HEX_COLOR.test(swatchRaw[1].trim())
        ? swatchRaw[1].trim()
        : "#a855f7"
    ];

    let fallbackBlobs: CustomWebGLShaderFallbackBlob[] | undefined;
    if (Array.isArray(item.fallbackBlobs)) {
      const cleanBlobs: CustomWebGLShaderFallbackBlob[] = [];
      for (const blob of item.fallbackBlobs.slice(0, 4)) {
        if (!isRecord(blob)) continue;
        const x = typeof blob.x === "number" && Number.isFinite(blob.x) ? Math.max(0, Math.min(1, blob.x)) : 0.5;
        const y = typeof blob.y === "number" && Number.isFinite(blob.y) ? Math.max(0, Math.min(1, blob.y)) : 0.5;
        const r = typeof blob.r === "number" && Number.isFinite(blob.r) ? Math.max(0.1, Math.min(1.2, blob.r)) : 0.6;
        const dark =
          typeof blob.dark === "string" && SAFE_RGBA_COLOR.test(blob.dark.trim())
            ? blob.dark.trim()
            : "rgba(56, 189, 248, 0.28)";
        const light =
          typeof blob.light === "string" && SAFE_RGBA_COLOR.test(blob.light.trim())
            ? blob.light.trim()
            : "rgba(125, 211, 252, 0.28)";
        cleanBlobs.push({ x, y, r, dark, light });
      }
      if (cleanBlobs.length > 0) fallbackBlobs = cleanBlobs;
    }

    out.push({
      id,
      name,
      enName,
      category,
      vibe:
        typeof item.vibe === "string" && item.vibe.trim()
          ? item.vibe.trim().slice(0, 120)
          : "外部主题插件自定义 WebGL GLSL 着色器",
      swatch,
      is3D: Boolean(item.is3D),
      includeCommon: item.includeCommon !== false,
      fragmentShader,
      fallbackBlobs
    });
  }
  return { ok: true, shaders: out };
}

/** Tracks custom WebGL shader IDs currently owned by each plugin ID so removal cleans them up cleanly. */
const pluginOwnedShaderIds = new Map<string, string[]>();

function syncPluginCustomShaders(manifest: ThemePluginManifest): void {
  const prevIds = pluginOwnedShaderIds.get(manifest.id) ?? [];
  const nextIds = (manifest.customShaders ?? []).map((s) => s.id);
  const nextSet = new Set(nextIds);
  for (const oldId of prevIds) {
    if (!nextSet.has(oldId)) {
      unregisterCustomWebGLShader(oldId);
    }
  }
  if (manifest.customShaders?.length) {
    for (const def of manifest.customShaders) {
      registerCustomWebGLShader(def);
    }
    pluginOwnedShaderIds.set(manifest.id, nextIds);
  } else {
    pluginOwnedShaderIds.delete(manifest.id);
  }
}

function removePluginCustomShaders(pluginId: string): void {
  const prevIds = pluginOwnedShaderIds.get(pluginId);
  if (!prevIds) return;
  for (const id of prevIds) {
    unregisterCustomWebGLShader(id);
  }
  pluginOwnedShaderIds.delete(pluginId);
}

/**
 * Ergonomic helper for third-party TypeScript / npm theme plugin authors.
 */
export function defineThemePlugin(manifest: ThemePluginManifest): ThemePluginManifest {
  return manifest;
}

export type ThemePluginValidationResult =
  | { ok: true; manifest: ThemePluginManifest }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sanitizeTokenMap(raw: unknown): Record<string, string> {
  if (!isRecord(raw)) return {};
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(raw)) {
    if (!SAFE_CSS_VAR_NAME.test(key) || typeof val !== "string") continue;
    const trimmed = val.trim();
    if (!trimmed || /[;{}<>]/.test(trimmed)) continue;
    clean[key] = trimmed;
  }
  return clean;
}

function sanitizeCustomCss(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  // Strip potentially unsafe directives while keeping rich CSS rules intact
  return trimmed
    .replace(/<\/style/gi, "")
    .replace(/@import\b[^;]*;?/gi, "")
    .replace(/javascript:/gi, "");
}

export function validateThemePlugin(input: unknown): ThemePluginValidationResult {
  if (!isRecord(input)) {
    return { ok: false, error: "主题插件必须是一个 JSON 对象" };
  }
  const id = typeof input.id === "string" ? input.id.trim().toLowerCase() : "";
  if (!PLUGIN_ID_REGEX.test(id)) {
    return {
      ok: false,
      error: "插件 id 需为 3~36 位小写字母/数字/短横线，且以字母开头（例如 my-cyber-theme）"
    };
  }
  if (BUILTIN_ID_SET.has(id)) {
    return {
      ok: false,
      error: `插件 id "${id}" 与内置主题冲突，请换一个自定义名称（如 custom-${id}）`
    };
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (!name) return { ok: false, error: "请填写主题中文名称（name）" };

  const enName =
    typeof input.enName === "string" && input.enName.trim() ? input.enName.trim() : name;
  const layoutMode = (input.layoutMode as UiLayoutMode) || "left-rail";
  if (!VALID_LAYOUT_MODES.has(layoutMode)) {
    return { ok: false, error: `不支持的 layoutMode: ${String(input.layoutMode)}` };
  }
  const homeStyle = (input.homeStyle as UiHomeStyle) || "aurora";
  const registeredSurfaces = listRegisteredSurfaceIds();
  if (!VALID_HOME_STYLES.has(homeStyle) && !registeredSurfaces.home.includes(homeStyle)) {
    return { ok: false, error: `不支持的 homeStyle: ${String(input.homeStyle)}` };
  }
  const loginStyleRaw =
    typeof input.loginStyle === "string" && input.loginStyle.trim()
      ? (input.loginStyle.trim() as UiLoginStyle)
      : undefined;
  if (loginStyleRaw && !registeredSurfaces.login.includes(loginStyleRaw)) {
    return { ok: false, error: `不支持的 loginStyle: ${String(input.loginStyle)}` };
  }
  const emptyStageStyleRaw =
    typeof input.emptyStageStyle === "string" && input.emptyStageStyle.trim()
      ? (input.emptyStageStyle.trim() as UiEmptyStageStyle)
      : undefined;
  if (emptyStageStyleRaw && !registeredSurfaces.emptyStage.includes(emptyStageStyleRaw)) {
    return { ok: false, error: `不支持的 emptyStageStyle: ${String(input.emptyStageStyle)}` };
  }
  const chatStyle = (input.chatStyle as UiChatStyle) || "editorial";
  if (!VALID_CHAT_STYLES.has(chatStyle)) {
    return { ok: false, error: `不支持的 chatStyle: ${String(input.chatStyle)}` };
  }
  const shadersCheck = sanitizeCustomShaders(input.customShaders);
  if (!shadersCheck.ok) {
    return { ok: false, error: shadersCheck.error };
  }
  const bundledShaderIds = new Set<string>(shadersCheck.shaders.map((s) => s.id));

  const rawScene = (input.scene as string | undefined) ?? "none";
  const mappedScene =
    rawScene === "none" ? "none" : sanitizeAmbientScene(rawScene, bundledShaderIds);
  const scene: UiSceneKind =
    mappedScene === "theme-auto"
      ? (rawScene as UiSceneKind)
      : mappedScene;
  if (
    scene !== "none" &&
    !VALID_SCENES.has(scene) &&
    !ACTIVE_AMBIENT_SCENE_IDS.has(scene) &&
    !bundledShaderIds.has(scene)
  ) {
    return { ok: false, error: `不支持的 scene: ${String(input.scene)}` };
  }

  const tokensRaw = isRecord(input.tokens) ? input.tokens : {};
  const lightTokens = sanitizeTokenMap(tokensRaw.light);
  const darkTokens = sanitizeTokenMap(tokensRaw.dark);

  const previewRaw = isRecord(input.preview) ? input.preview : {};
  const accent =
    typeof previewRaw.accent === "string" && previewRaw.accent.trim()
      ? previewRaw.accent.trim()
      : darkTokens["--live-accent"] ?? lightTokens["--live-accent"] ?? "#38bdf8";

  const headerPresetRaw = input.headerPreset;
  const headerPreset =
    headerPresetRaw === "strip" ||
    headerPresetRaw === "adaptive" ||
    headerPresetRaw === "minimal" ||
    headerPresetRaw === "telemetry"
      ? headerPresetRaw
      : undefined;

  const manifest: ThemePluginManifest = {
    schemaVersion: shadersCheck.shaders.length > 0 ? 2 : 1,
    id,
    name,
    enName,
    author: typeof input.author === "string" ? input.author.trim() : "第三方作者",
    version: typeof input.version === "string" ? input.version.trim() : "1.0.0",
    badge: typeof input.badge === "string" && input.badge.trim() ? input.badge.trim() : "插件",
    category: "custom",
    layoutMode,
    homeStyle,
    loginStyle: loginStyleRaw,
    emptyStageStyle: emptyStageStyleRaw,
    chatStyle,
    scene,
    headerPreset,
    layoutConfig: sanitizeThemePluginLayoutDefaults(input.layoutConfig, bundledShaderIds),
    description:
      typeof input.description === "string" && input.description.trim()
        ? input.description.trim()
        : "由第三方作者创建的自定义 Codex Omni 主题插件",
    layoutHint:
      typeof input.layoutHint === "string" && input.layoutHint.trim()
        ? input.layoutHint.trim()
        : `${layoutMode} · ${chatStyle}`,
    liveFxLabel:
      typeof input.liveFxLabel === "string" && input.liveFxLabel.trim()
        ? input.liveFxLabel.trim()
        : scene !== "none"
          ? `✦ ${scene}`
          : undefined,
    themeColorLight:
      typeof input.themeColorLight === "string" && input.themeColorLight.trim()
        ? input.themeColorLight.trim()
        : lightTokens["--background"] ?? "#f8fafc",
    themeColorDark:
      typeof input.themeColorDark === "string" && input.themeColorDark.trim()
        ? input.themeColorDark.trim()
        : darkTokens["--background"] ?? "#0b1020",
    preview: {
      canvas:
        typeof previewRaw.canvas === "string" && previewRaw.canvas.trim()
          ? previewRaw.canvas.trim()
          : darkTokens["--background"] ?? "#0f172a",
      surface:
        typeof previewRaw.surface === "string" && previewRaw.surface.trim()
          ? previewRaw.surface.trim()
          : darkTokens["--card"] ?? "#1e293b",
      sidebar:
        typeof previewRaw.sidebar === "string" && previewRaw.sidebar.trim()
          ? previewRaw.sidebar.trim()
          : darkTokens["--sidebar"] ?? "#0f172a",
      accent,
      accentSoft:
        typeof previewRaw.accentSoft === "string" && previewRaw.accentSoft.trim()
          ? previewRaw.accentSoft.trim()
          : "rgba(56,189,248,0.22)",
      text:
        typeof previewRaw.text === "string" && previewRaw.text.trim()
          ? previewRaw.text.trim()
          : "#f8fafc",
      border:
        typeof previewRaw.border === "string" && previewRaw.border.trim()
          ? previewRaw.border.trim()
          : "rgba(255,255,255,0.22)",
      isDarkBias: Boolean(previewRaw.isDarkBias ?? true)
    },
    tokens: {
      light: lightTokens,
      dark: darkTokens
    },
    customCss: sanitizeCustomCss(input.customCss),
    customShaders: shadersCheck.shaders.length > 0 ? shadersCheck.shaders : undefined
  };

  return { ok: true, manifest };
}

function buildPluginCss(manifest: ThemePluginManifest): string {
  const lightEntries = Object.entries(manifest.tokens.light)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");
  const darkEntries = Object.entries(manifest.tokens.dark)
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");

  const blocks: string[] = [];
  if (lightEntries) {
    blocks.push(`html[data-ui-theme="${manifest.id}"] {\n${lightEntries}\n}`);
  }
  if (darkEntries) {
    blocks.push(`html.dark[data-ui-theme="${manifest.id}"] {\n${darkEntries}\n}`);
  }
  if (manifest.customCss) {
    blocks.push(manifest.customCss);
  }
  return blocks.join("\n\n");
}

function injectPluginStyleElement(manifest: ThemePluginManifest): void {
  if (typeof document === "undefined" || !document.head) return;
  const selector = `style[data-omni-theme-plugin="${manifest.id}"]`;
  let styleEl = document.head.querySelector(selector) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.dataset.omniThemePlugin = manifest.id;
    document.head.append(styleEl);
  }
  styleEl.textContent = buildPluginCss(manifest);
}

function removePluginStyleElement(id: string): void {
  if (typeof document === "undefined" || !document.head) return;
  document.head.querySelector(`style[data-omni-theme-plugin="${id}"]`)?.remove();
}

function manifestToMeta(manifest: ThemePluginManifest): UiThemeMeta {
  return {
    id: manifest.id,
    name: manifest.name,
    enName: manifest.enName,
    badge: manifest.badge ?? "插件",
    category: "custom",
    layoutMode: manifest.layoutMode,
    homeStyle: manifest.homeStyle,
    loginStyle: manifest.loginStyle,
    emptyStageStyle: manifest.emptyStageStyle,
    chatStyle: manifest.chatStyle,
    scene: manifest.scene ?? "none",
    headerPreset: manifest.headerPreset,
    layoutConfig: manifest.layoutConfig,
    description: manifest.description,
    layoutHint: manifest.layoutHint ?? `${manifest.layoutMode} · ${manifest.chatStyle}`,
    liveFxLabel: manifest.liveFxLabel,
    author: manifest.author,
    version: manifest.version,
    isCustom: true,
    themeColorLight: manifest.themeColorLight,
    themeColorDark: manifest.themeColorDark,
    preview: manifest.preview
  };
}

function persistCustomPlugins(manifests: ThemePluginManifest[], syncServer = true): void {
  writeScopedStorage(CUSTOM_THEME_PLUGINS_STORAGE_KEY, JSON.stringify(manifests));
  if (syncServer) {
    void persistServerAppearance({
      customThemePlugins: manifests as unknown as Array<Record<string, unknown>>
    });
  }
}

export function listStoredCustomThemePlugins(): ThemePluginManifest[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = readScopedStorage(CUSTOM_THEME_PLUGINS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: ThemePluginManifest[] = [];
    for (const item of parsed) {
      const check = validateThemePlugin(item);
      if (check.ok) valid.push(check.manifest);
    }
    return valid;
  } catch {
    return [];
  }
}

/** Hydrate installed third-party theme plugins from path-scoped localStorage on startup. */
export function hydrateCustomThemePlugins(): ThemePluginManifest[] {
  const stored = listStoredCustomThemePlugins();
  for (const manifest of stored) {
    syncPluginCustomShaders(manifest);
    injectPluginStyleElement(manifest);
    setCustomThemePluginInternal(manifestToMeta(manifest), manifest);
  }
  return stored;
}

/**
 * Replaces the active custom theme plugins with the authoritative list stored
 * in this instance's SQLite database (does not trigger a PUT loop).
 */
export function applyServerCustomThemePlugins(items: unknown[]): ThemePluginManifest[] {
  for (const prev of listStoredCustomThemePlugins()) {
    removePluginCustomShaders(prev.id);
    removePluginStyleElement(prev.id);
  }
  for (const ownedId of Array.from(pluginOwnedShaderIds.keys())) {
    removePluginCustomShaders(ownedId);
  }
  clearCustomThemePluginsInternal();
  const valid: ThemePluginManifest[] = [];
  for (const item of items) {
    const check = validateThemePlugin(item);
    if (check.ok) {
      syncPluginCustomShaders(check.manifest);
      injectPluginStyleElement(check.manifest);
      setCustomThemePluginInternal(manifestToMeta(check.manifest), check.manifest);
      valid.push(check.manifest);
    }
  }
  persistCustomPlugins(valid, false);
  return valid;
}

export function registerCustomThemePlugin(input: unknown): ThemePluginValidationResult {
  const result = validateThemePlugin(input);
  if (!result.ok) return result;
  const { manifest } = result;
  syncPluginCustomShaders(manifest);
  injectPluginStyleElement(manifest);
  setCustomThemePluginInternal(manifestToMeta(manifest), manifest);

  const existing = listStoredCustomThemePlugins().filter((item) => item.id !== manifest.id);
  persistCustomPlugins([...existing, manifest], true);
  return result;
}

/**
 * In-memory live preview registration for the Visual Plugin Workbench:
 * injects CSS and registers the draft manifest WITHOUT persisting to localStorage
 * or SQLite so authors can test changes live on the real page and revert cleanly.
 */
export function registerEphemeralPreviewThemePlugin(input: unknown): ThemePluginValidationResult {
  const result = validateThemePlugin(input);
  if (!result.ok) return result;
  const { manifest } = result;
  syncPluginCustomShaders(manifest);
  injectPluginStyleElement(manifest);
  setCustomThemePluginInternal(manifestToMeta(manifest), manifest);
  return result;
}

export function removeEphemeralPreviewThemePlugin(id: string): void {
  const persisted = listStoredCustomThemePlugins().find((item) => item.id === id);
  if (persisted) {
    syncPluginCustomShaders(persisted);
    injectPluginStyleElement(persisted);
    setCustomThemePluginInternal(manifestToMeta(persisted), persisted);
    return;
  }
  removePluginCustomShaders(id);
  removePluginStyleElement(id);
  removeCustomThemePluginInternal(id);
}

export function removeCustomThemePlugin(id: string): void {
  removePluginCustomShaders(id);
  removePluginStyleElement(id);
  removeCustomThemePluginInternal(id);
  const next = listStoredCustomThemePlugins().filter((item) => item.id !== id);
  persistCustomPlugins(next, true);
}

export function resetAllCustomThemePlugins(syncServer = false): void {
  for (const item of listStoredCustomThemePlugins()) {
    removePluginCustomShaders(item.id);
    removePluginStyleElement(item.id);
  }
  for (const ownedId of Array.from(pluginOwnedShaderIds.keys())) {
    removePluginCustomShaders(ownedId);
  }
  clearCustomThemePluginsInternal();
  removeScopedStorage(CUSTOM_THEME_PLUGINS_STORAGE_KEY);
  if (syncServer) {
    void persistServerAppearance({ customThemePlugins: [] });
  }
}

/**
 * Exports any built-in (or plugin) WebGL shader scene as a standalone portable
 * Schema v2 `.omni-theme.json` plugin manifest so third-party authors can edit
 * the GLSL completely outside Codex Omni and re-import with instant GPU hot-reload.
 */
export function exportShaderSceneAsPluginTemplate(
  sceneId: string,
  baseThemeId: UiThemeId = "studio"
): ThemePluginManifest {
  const base = exportThemeAsPluginTemplate(baseThemeId);
  const descriptor = exportBuiltinShaderDescriptor(sceneId);
  if (!descriptor) return base;
  const pluginId = `fx-${sceneId.replace(/^shader-/, "")}`.slice(0, 34);
  return {
    ...base,
    schemaVersion: 2,
    id: pluginId,
    name: descriptor.name,
    enName: descriptor.enName ?? descriptor.name,
    scene: descriptor.id,
    liveFxLabel: `✦ ${descriptor.name}`,
    layoutConfig: {
      ...(base.layoutConfig ?? {}),
      ambientScene: descriptor.id
    },
    description: `独立 WebGL GLSL 着色器插件：脱离系统编写 GLSL 源码，导入即可实时在 GPU 渲染。`,
    customShaders: [descriptor]
  };
}

/**
 * Generates a ready-to-edit third-party Theme Plugin JSON template from any
 * built-in or installed theme so authors can fork & customize in seconds.
 */
export function exportThemeAsPluginTemplate(themeId: UiThemeId): ThemePluginManifest {
  const existingCustom = getCustomThemePluginEntry(themeId);
  if (existingCustom) return existingCustom.manifest;

  const meta = getUiThemeMeta(themeId);
  const resolvedLayout = resolveThemeDefaultLayout(themeId);
  const customId = `my-${meta.id}`.slice(0, 34);
  return {
    schemaVersion: 1,
    id: customId,
    name: `${meta.name} · 创作版`,
    enName: `${meta.enName} Remix`,
    author: "Your Name",
    version: "1.0.0",
    badge: "自定义插件",
    category: "custom",
    layoutMode: meta.layoutMode,
    homeStyle: meta.homeStyle,
    loginStyle: meta.loginStyle ?? "studio",
    emptyStageStyle: meta.emptyStageStyle ?? "studio",
    chatStyle: meta.chatStyle,
    scene: meta.scene,
    headerPreset: meta.headerPreset,
    layoutConfig: {
      sidebarSurface: resolvedLayout.sidebarSurface,
      sidebarDensity: resolvedLayout.sidebarDensity,
      headerSurface: resolvedLayout.headerSurface,
      workbenchSurface: resolvedLayout.workbenchSurface,
      workbenchTabStyle: resolvedLayout.workbenchTabStyle,
      workbenchDensity: resolvedLayout.workbenchDensity,
      chatWidth: resolvedLayout.chatWidth,
      composerStyle: resolvedLayout.composerStyle,
      execRailStyle: resolvedLayout.execRailStyle,
      settingsSurface: resolvedLayout.settingsSurface,
      dialSkin: resolvedLayout.dialSkin,
      ambientScene: resolvedLayout.ambientScene,
      sceneIntensity: resolvedLayout.sceneIntensity,
      canvasBg: resolvedLayout.canvasBg,
      canvasBgMedia: resolvedLayout.canvasBgMedia,
      canvasBgMediaKind: resolvedLayout.canvasBgMediaKind,
      canvasBgMediaFit: resolvedLayout.canvasBgMediaFit,
      canvasBgMediaOpacity: resolvedLayout.canvasBgMediaOpacity,
      canvasBgMediaBlur: resolvedLayout.canvasBgMediaBlur,
      sidebarBg: resolvedLayout.sidebarBg,
      headerBg: resolvedLayout.headerBg,
      workbenchBg: resolvedLayout.workbenchBg,
      composerBg: resolvedLayout.composerBg
    },
    description: `基于「${meta.name}」二次创作的个性化主题插件，可自由调整布局、对话形态、60fps 画布与 CSS 变量。`,
    layoutHint: meta.layoutHint,
    liveFxLabel: meta.liveFxLabel,
    themeColorLight: meta.themeColorLight,
    themeColorDark: meta.themeColorDark,
    preview: { ...meta.preview },
    tokens: {
      light: {
        "--background": meta.themeColorLight,
        "--foreground": "#111827",
        "--card": "#ffffff",
        "--primary": meta.preview.accent,
        "--live-accent": meta.preview.accent,
        "--live-accent-soft": meta.preview.accentSoft,
        "--live-accent-border": meta.preview.border
      },
      dark: {
        "--background": meta.themeColorDark,
        "--foreground": meta.preview.text,
        "--card": meta.preview.surface,
        "--sidebar": meta.preview.sidebar,
        "--primary": meta.preview.accent,
        "--live-accent": meta.preview.accent,
        "--live-accent-soft": meta.preview.accentSoft,
        "--live-accent-border": meta.preview.border
      }
    },
    customCss: `/* 可选：针对 html[data-ui-theme="${customId}"] 编写任意自定义 CSS */\nhtml[data-ui-theme="${customId}"] .composer-shell {\n  border-color: var(--live-accent) !important;\n}`
  };
}

/**
 * Full-Frontend Code Plugin SDK (Theme Engine SDK v3):
 * Allows TypeScript / npm theme authors to ship bespoke React components for
 * Login, Home, Empty Project/Session Stages, Workbench Status Orbs, Custom Topbar
 * Widgets, and Custom 60fps Ambient Background Animation Modules alongside their
 * theme manifest, with zero edits to core application components.
 */
export type ThemeCodePluginDefinition = {
  manifest: ThemePluginManifest;
  surfaces?: {
    home?: ComponentType<ThemeHomeViewProps> | undefined;
    login?: ComponentType<ThemeLoginViewProps> | undefined;
    emptyProject?: ComponentType<ThemeEmptyProjectStageProps> | undefined;
    emptySession?: ComponentType<ThemeEmptySessionStageProps> | undefined;
    workbenchOrb?: ComponentType<ThemeWorkbenchStatusOrbProps> | undefined;
  } | undefined;
  ambientScenes?: CustomAmbientSceneDefinition[] | undefined;
  headerWidgets?: CustomHeaderWidget[] | undefined;
};

export function registerThemeCodePlugin(
  plugin: ThemeCodePluginDefinition
): ThemePluginValidationResult {
  const surfaceId = plugin.manifest.id;
  if (plugin.ambientScenes?.length) {
    for (const sceneDef of plugin.ambientScenes) {
      registerCustomAmbientScene(sceneDef);
    }
  }
  if (plugin.headerWidgets?.length) {
    for (const widget of plugin.headerWidgets) {
      registerHeaderWidget(widget);
    }
  }
  if (plugin.surfaces?.home) {
    registerHomeSurface(surfaceId, plugin.surfaces.home);
  }
  if (plugin.surfaces?.login) {
    registerLoginSurface(surfaceId, plugin.surfaces.login);
  }
  if (plugin.surfaces?.emptyProject) {
    registerEmptyProjectSurface(surfaceId, plugin.surfaces.emptyProject);
  }
  if (plugin.surfaces?.emptySession) {
    registerEmptySessionSurface(surfaceId, plugin.surfaces.emptySession);
  }
  if (plugin.surfaces?.workbenchOrb) {
    registerWorkbenchStatusOrb(surfaceId, plugin.surfaces.workbenchOrb);
  }
  const patched: ThemePluginManifest = {
    ...plugin.manifest,
    homeStyle: plugin.surfaces?.home ? surfaceId : plugin.manifest.homeStyle,
    loginStyle: plugin.surfaces?.login ? surfaceId : plugin.manifest.loginStyle,
    emptyStageStyle:
      plugin.surfaces?.emptyProject || plugin.surfaces?.emptySession
        ? surfaceId
        : plugin.manifest.emptyStageStyle
  };
  return registerCustomThemePlugin(patched);
}
