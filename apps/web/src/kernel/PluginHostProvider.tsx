import {
  OmniKernel,
  OmniPluginManifestSchema,
  OmniServices,
  type OmniPluginManifest,
  type OmniStatusbarItemSpec,
  type OmniThemeContribution,
  type OmniThemeService,
  type OmniWorkbenchViewSpec,
  type StandardRegionId
} from "@codex-omni/plugin-sdk";
import * as React from "react";
import { useTheme } from "@/context/theme-provider";
import { api } from "@/lib/api";
import { useRealtimeWs } from "@/lib/realtime-ws";
import {
  registerCustomWebGLShader,
  unregisterCustomWebGLShader
} from "@/themes/ambient-scenes-catalog";
import {
  loadHeaderPreferencesForTheme,
  saveHeaderPreferencesForTheme,
  type HeaderPreferences
} from "@/themes/header-config";
import {
  loadLayoutPreferencesForTheme,
  sanitizeThemePluginLayoutDefaults,
  saveLayoutPreferencesForTheme,
  type ThemeLayoutPreferences
} from "@/themes/layout-config";
import {
  isValidUiTheme,
  removeInstalledPluginThemeInternal,
  setInstalledPluginThemeInternal,
  type UiThemeId
} from "@/themes/registry";
import { isSafeMode, RegionFaultBoundary } from "./region-slot";
import { installSharedPluginRuntime, loadRemoteClientPlugin } from "./runtime-bridge";

function normalizeHostThemeId(rawId: string): string {
  const cleaned = rawId
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 34);
  if (/^[a-z][a-z0-9-]{2,35}$/.test(cleaned)) return cleaned;
  return `ext-${cleaned.replace(/^[^a-z0-9]+/, "") || "theme"}`.slice(0, 34);
}

function injectInstalledPluginThemeStyle(themeId: string, theme: OmniThemeContribution): void {
  if (typeof document === "undefined" || !document.head) return;
  const lightEntries = Object.entries(theme.tokens?.light ?? {})
    .filter(([k]) => /^--[a-z0-9-]+$/i.test(k))
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");
  const darkEntries = Object.entries(theme.tokens?.dark ?? {})
    .filter(([k]) => /^--[a-z0-9-]+$/i.test(k))
    .map(([k, v]) => `  ${k}: ${v};`)
    .join("\n");
  const blocks: string[] = [];
  if (lightEntries) blocks.push(`html[data-ui-theme="${themeId}"] {\n${lightEntries}\n}`);
  if (darkEntries) blocks.push(`html.dark[data-ui-theme="${themeId}"] {\n${darkEntries}\n}`);
  if (theme.customCss?.trim()) blocks.push(theme.customCss.trim());
  const css = blocks.join("\n\n");
  const selector = `style[data-omni-pkg-theme="${themeId}"]`;
  const existing = document.head.querySelector(selector) as HTMLStyleElement | null;
  if (!css) {
    existing?.remove();
    return;
  }
  const el = existing ?? document.createElement("style");
  el.dataset.omniPkgTheme = themeId;
  el.textContent = css;
  if (!existing) document.head.append(el);
}

function removeInstalledPluginThemeStyle(themeId: string): void {
  if (typeof document === "undefined" || !document.head) return;
  document.head.querySelector(`style[data-omni-pkg-theme="${themeId}"]`)?.remove();
}

function registerContributedThemeInHost(
  theme: OmniThemeContribution,
  sourcePluginId?: string
): string | null {
  const safeId = normalizeHostThemeId(theme.id);
  if (safeId === "studio") return null;
  injectInstalledPluginThemeStyle(safeId, theme);
  setInstalledPluginThemeInternal({
    id: safeId,
    name: theme.name,
    enName: theme.enName ?? theme.name,
    badge: theme.badge ?? "已装插件",
    category: theme.category ?? "custom",
    layoutMode: theme.layoutMode ?? "left-rail",
    homeStyle: theme.homeStyle ?? "studio",
    loginStyle: theme.loginStyle,
    emptyStageStyle: theme.emptyStageStyle,
    chatStyle: theme.chatStyle ?? "editorial",
    scene: theme.scene ?? "none",
    headerPreset: theme.headerPreset,
    layoutConfig: sanitizeThemePluginLayoutDefaults(theme.layoutConfig),
    description: theme.description ?? `${theme.name}（来自 Omni Studio 插件包）`,
    layoutHint: theme.layoutHint ?? `${theme.layoutMode ?? "left-rail"} · ${theme.chatStyle ?? "editorial"}`,
    liveFxLabel: theme.liveFxLabel,
    isCustom: true,
    sourcePluginId,
    themeColorLight: theme.themeColorLight ?? "#f4f5f7",
    themeColorDark: theme.themeColorDark ?? "#0f1217",
    preview: {
      canvas: theme.preview?.canvas ?? theme.themeColorDark ?? "#0f1217",
      surface: theme.preview?.surface ?? "#171b22",
      sidebar: theme.preview?.sidebar ?? "#131720",
      accent: theme.preview?.accent ?? "#0f766e",
      accentSoft: theme.preview?.accentSoft ?? "rgba(15,118,110,0.16)",
      text: theme.preview?.text ?? "#f3f5f8",
      border: theme.preview?.border ?? "rgba(148,163,184,0.25)",
      isDarkBias: theme.preview?.isDarkBias ?? false
    }
  });
  return safeId;
}

function BuiltinRegionPassThrough(props: { __fallback?: React.ReactNode }) {
  return <>{props.__fallback ?? null}</>;
}

const HOST_MOUNT_PREFIX = "/api".replace(/\/api$/, "");

function resolveHostRelativeUrl(url: string): string {
  if (!url || /^https?:\/\//i.test(url)) return url;
  if (!HOST_MOUNT_PREFIX) return url;
  if (url === HOST_MOUNT_PREFIX || url.startsWith(`${HOST_MOUNT_PREFIX}/`)) return url;
  return `${HOST_MOUNT_PREFIX}${url.startsWith("/") ? url : `/${url}`}`;
}

function registerHostBuiltinRegions(kernel: OmniKernel): void {
  const builtins: Array<{ id: string; name: string; region: StandardRegionId }> = [
    { id: "@omni-builtin/sidebar", name: "Built-in Sidebar", region: "shell.sidebar" },
    { id: "@omni-builtin/composer", name: "Built-in Composer", region: "shell.composer" },
    { id: "@omni-builtin/statusbar", name: "Built-in Statusbar", region: "shell.statusbar" }
  ];

  for (const item of builtins) {
    try {
      const manifest = OmniPluginManifestSchema.parse({
        schemaVersion: 3,
        id: item.id,
        name: item.name,
        version: "1.0.0",
        author: "Codex Omni",
        description: `${item.name} built-in host region`,
        kind: "builtin",
        activationEvents: ["onStartup"],
        permissions: []
      });
      kernel.registerPlugin({
        manifest,
        loader: () => ({
          activate(ctx) {
            ctx.ui.mountBuiltinRegion(item.region, BuiltinRegionPassThrough);
          }
        })
      });
    } catch (err) {
      console.error("[PluginHostProvider] failed to register builtin region:", item.id, err);
    }
  }
}

export interface InstalledPluginDto {
  id: string;
  version: string;
  kind: string;
  manifest: OmniPluginManifest;
  enabled: boolean;
  sha256: string;
  source: string;
  registryUrl: string | null;
  settings: Record<string, unknown>;
  entryUrl: string | null;
  assetBaseUrl: string;
  installedAt: number;
  updatedAt: number;
}

interface PluginHostContextValue {
  kernel: OmniKernel;
  installedPlugins: InstalledPluginDto[];
  safeMode: boolean;
  refreshPlugins: () => Promise<void>;
}

const PluginHostContext = React.createContext<PluginHostContextValue | null>(null);

export function useOmniKernel(): OmniKernel | null {
  return React.useContext(PluginHostContext)?.kernel ?? null;
}

export function usePluginHost(): PluginHostContextValue | null {
  return React.useContext(PluginHostContext);
}

/**
 * Global Microkernel Host Provider (`PluginHostProvider`).
 *
 * - Hydrates all installed & enabled `.omni-pkg` plugins from `GET /api/plugins`
 * - Injects `dist/client.css`, registers `contributes.shaders` into WebGL engine,
 *   and hot-loads `dist/client.mjs` into the singleton `OmniKernel`
 * - Subscribes to `RealtimeWsProvider` for `plugin:installed`, `plugin:state-changed`,
 *   `plugin:settings-changed`, `plugin:removed`, and `plugin:hot-reload` events so
 *   changes from PluginManagerPanel or Studio Dev-Link apply in <50ms with zero page reload.
 */
export function PluginHostProvider({ children }: { children: React.ReactNode }) {
  const safeMode = isSafeMode();
  const realtime = useRealtimeWs();
  const { resolvedTheme, uiTheme, setUiTheme } = useTheme();
  const themeStateRef = React.useRef({ resolvedTheme, uiTheme, setUiTheme });
  themeStateRef.current = { resolvedTheme, uiTheme, setUiTheme };

  const [kernel] = React.useState(() => {
    const instance = new OmniKernel({ enforcePermissions: false });
    registerHostBuiltinRegions(instance);
    const themeService: OmniThemeService = {
      get resolvedPolarity() {
        return themeStateRef.current.resolvedTheme;
      },
      get activeThemeId() {
        return themeStateRef.current.uiTheme;
      },
      setActiveTheme(themeId: string) {
        const normalized = normalizeHostThemeId(themeId);
        if (isValidUiTheme(themeId)) {
          themeStateRef.current.setUiTheme(themeId);
        } else if (isValidUiTheme(normalized)) {
          themeStateRef.current.setUiTheme(normalized);
        }
      },
      registerTheme(theme) {
        const registeredId = registerContributedThemeInHost(theme);
        if (!registeredId) return () => {};
        return () => {
          removeInstalledPluginThemeStyle(registeredId);
          removeInstalledPluginThemeInternal(registeredId);
        };
      },
      registerShader(shader) {
        if (!shader.fragmentShader?.trim()) {
          return () => {};
        }
        registerCustomWebGLShader({
          id: shader.id,
          name: shader.name,
          enName: shader.enName,
          category: shader.category,
          vibe: shader.vibe,
          swatch: shader.swatch,
          is3D: shader.is3D,
          includeCommon: shader.includeCommon,
          fragmentShader: shader.fragmentShader
        });
        return () => unregisterCustomWebGLShader(shader.id);
      },
      injectCss(cssText: string) {
        const el = document.createElement("style");
        el.dataset.omniRuntimeCss = "1";
        el.textContent = cssText;
        document.head.appendChild(el);
        return () => el.remove();
      }
    };
    instance.provideCoreService(OmniServices.Theme, themeService);
    return instance;
  });
  const [installedPlugins, setInstalledPlugins] = React.useState<InstalledPluginDto[]>([]);
  const mountedShadersRef = React.useRef(new Map<string, string[]>());
  const mountedThemesRef = React.useRef(new Map<string, string[]>());
  const mountedStylesRef = React.useRef(new Map<string, HTMLStyleElement>());

  const cleanupPluginDeclarativeAssets = React.useCallback((pluginId: string) => {
    const shaderIds = mountedShadersRef.current.get(pluginId) ?? [];
    for (const sid of shaderIds) {
      unregisterCustomWebGLShader(sid);
    }
    mountedShadersRef.current.delete(pluginId);

    const themeIds = mountedThemesRef.current.get(pluginId) ?? [];
    for (const tid of themeIds) {
      removeInstalledPluginThemeStyle(tid);
      removeInstalledPluginThemeInternal(tid);
    }
    mountedThemesRef.current.delete(pluginId);

    const styleEl = mountedStylesRef.current.get(pluginId);
    if (styleEl) {
      styleEl.remove();
      mountedStylesRef.current.delete(pluginId);
    }
  }, []);

  const mountOrUpdatePlugin = React.useCallback(
    async (dto: InstalledPluginDto) => {
      if (safeMode) return;
      cleanupPluginDeclarativeAssets(dto.id);

      if (!dto.enabled) {
        await kernel.setPluginEnabled(dto.id, false);
        return;
      }

      // 1. Register declarative WebGL GLSL shaders contributed by this package
      const registeredShaderIds: string[] = [];
      for (const sh of dto.manifest.contributes.shaders ?? []) {
        if (sh.fragmentShader?.trim()) {
          registerCustomWebGLShader({
            id: sh.id,
            name: sh.name,
            enName: sh.enName,
            category: sh.category,
            vibe: sh.vibe,
            swatch: sh.swatch,
            is3D: sh.is3D,
            includeCommon: sh.includeCommon,
            fragmentShader: sh.fragmentShader
          });
          registeredShaderIds.push(sh.id);
        }
      }
      if (registeredShaderIds.length > 0) {
        mountedShadersRef.current.set(dto.id, registeredShaderIds);
      }

      // 1b. Register declarative Themes contributed by this package into live Theme Registry
      const registeredThemeIds: string[] = [];
      for (const th of dto.manifest.contributes.themes ?? []) {
        const regId = registerContributedThemeInHost(th, dto.id);
        if (regId) registeredThemeIds.push(regId);
      }
      if (registeredThemeIds.length > 0) {
        mountedThemesRef.current.set(dto.id, registeredThemeIds);
      }

      // 2. Inject optional packaged stylesheet (`dist/client.css`)
      const styleRel = dto.manifest.entrypoints?.style;
      if (styleRel) {
        try {
          const cssUrl = resolveHostRelativeUrl(
            `${dto.assetBaseUrl}/${styleRel.replace(/^\/+/, "")}?v=${dto.sha256}`
          );
          const cssRes = await fetch(cssUrl, { credentials: "include" });
          if (cssRes.ok) {
            const cssText = await cssRes.text();
            const el = document.createElement("style");
            el.dataset.omniExtCss = dto.id;
            el.textContent = cssText;
            document.head.appendChild(el);
            mountedStylesRef.current.set(dto.id, el);
          }
        } catch {
          // Non-fatal stylesheet fetch failure
        }
      }

      // 3. Hot-load compiled ESM entry into OmniKernel
      if (dto.entryUrl) {
        const entryUrl = resolveHostRelativeUrl(dto.entryUrl);
        await kernel.hotReloadPlugin(dto.manifest, () => loadRemoteClientPlugin(entryUrl));
      } else {
        await kernel.hotReloadPlugin(dto.manifest, () => ({ activate() {} }));
      }
      kernel.updatePluginSettings(dto.id, dto.settings);
    },
    [cleanupPluginDeclarativeAssets, kernel, safeMode]
  );

  const refreshPlugins = React.useCallback(async () => {
    installSharedPluginRuntime();
    if (safeMode) return;
    try {
      const data = await api<{ plugins: InstalledPluginDto[] }>("/api/plugins");
      const list = Array.isArray(data.plugins) ? data.plugins : [];
      setInstalledPlugins(list);
      await kernel.start();
      for (const dto of list) {
        await mountOrUpdatePlugin(dto);
      }
    } catch {
      // Non-fatal: host keeps running even if plugin API is unavailable
    }
  }, [kernel, mountOrUpdatePlugin, safeMode]);

  React.useEffect(() => {
    installSharedPluginRuntime();
    void refreshPlugins();

    // Allow `.omni-pkg` Theme Studio packages to apply full layout & header presets atomically
    // Scoped cleanly to that plugin's theme ID (per-theme) so user tweaks on other themes stay intact.
    const onPluginApplyAppearance = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          themeId?: string;
          layout?: Partial<ThemeLayoutPreferences>;
          header?: Partial<HeaderPreferences>;
        }>
      ).detail;
      const targetTheme = (
        (detail?.themeId ? normalizeHostThemeId(detail.themeId) : undefined) ||
        document.documentElement.dataset.uiTheme ||
        "studio"
      ) as UiThemeId;
      if (detail?.layout) {
        const curr = loadLayoutPreferencesForTheme(targetTheme, "per-theme");
        saveLayoutPreferencesForTheme(
          targetTheme,
          { ...curr, ...detail.layout },
          { scope: "per-theme" }
        );
      }
      if (detail?.header) {
        const curr = loadHeaderPreferencesForTheme(targetTheme, "per-theme");
        saveHeaderPreferencesForTheme(
          targetTheme,
          { ...curr, ...detail.header },
          { scope: "per-theme" }
        );
      }
    };
    window.addEventListener("omni:plugin-apply-appearance", onPluginApplyAppearance);

    return () => {
      window.removeEventListener("omni:plugin-apply-appearance", onPluginApplyAppearance);
      for (const pid of Array.from(mountedShadersRef.current.keys())) {
        cleanupPluginDeclarativeAssets(pid);
      }
      for (const el of mountedStylesRef.current.values()) {
        el.remove();
      }
      mountedStylesRef.current.clear();
    };
  }, [cleanupPluginDeclarativeAssets, refreshPlugins]);

  // Listen to RealtimeHub WebSocket plugin hot-reload / install / state / remove broadcasts
  React.useEffect(() => {
    if (safeMode) return;
    return realtime.addMessageListener((event) => {
      const type = String(event?.type ?? "");
      if (
        type === "plugin:installed" ||
        type === "plugin:hot-reload" ||
        type === "plugin:state-changed"
      ) {
        const dto = event?.payload?.plugin as InstalledPluginDto | undefined;
        if (dto) {
          setInstalledPlugins((prev) => {
            const next = prev.filter((item) => item.id !== dto.id);
            return [dto, ...next];
          });
          void mountOrUpdatePlugin(dto);
        } else {
          void refreshPlugins();
        }
      } else if (type === "plugin:settings-changed") {
        const pluginId = String(event?.payload?.pluginId ?? "");
        const settings = event?.payload?.settings as Record<string, unknown> | undefined;
        if (pluginId && settings) {
          kernel.updatePluginSettings(pluginId, settings);
          setInstalledPlugins((prev) =>
            prev.map((item) => (item.id === pluginId ? { ...item, settings } : item))
          );
        }
      } else if (type === "plugin:removed") {
        const pluginId = String(event?.payload?.pluginId ?? "");
        if (pluginId) {
          cleanupPluginDeclarativeAssets(pluginId);
          void kernel.uninstallPlugin(pluginId);
          setInstalledPlugins((prev) => prev.filter((item) => item.id !== pluginId));
        }
      }
    });
  }, [cleanupPluginDeclarativeAssets, kernel, mountOrUpdatePlugin, realtime, refreshPlugins, safeMode]);

  const value = React.useMemo<PluginHostContextValue>(
    () => ({ kernel, installedPlugins, safeMode, refreshPlugins }),
    [kernel, installedPlugins, safeMode, refreshPlugins]
  );

  return <PluginHostContext.Provider value={value}>{children}</PluginHostContext.Provider>;
}

/**
 * Dynamic Bottom Status Bar (`shell.statusbar`) powered by `OmniKernel`.
 * Stays completely hidden when zero plugins contribute statusbar items so native Studio
 * retains 100% of its clean vertical space; immediately appears when a statusbar plugin activates!
 */
export function PluginStatusBar(): React.ReactElement | null {
  const kernel = useOmniKernel();
  const { resolvedTheme } = useTheme();
  const safeMode = isSafeMode();
  const [, forceUpdate] = React.useReducer((x: number) => x + 1, 0);

  React.useEffect(() => {
    if (!kernel || safeMode) return;
    return kernel.regions.subscribe(forceUpdate);
  }, [kernel, safeMode]);

  if (!kernel || safeMode) return null;

  const leftItems = kernel.regions.getSlotItems<OmniStatusbarItemSpec>("statusbar:left");
  const rightItems = kernel.regions.getSlotItems<OmniStatusbarItemSpec>("statusbar:right");
  const customViews = kernel.regions.getSlotItems<OmniWorkbenchViewSpec>("views:workbench.right");

  if (leftItems.length === 0 && rightItems.length === 0 && customViews.length === 0) {
    return null;
  }

  const isDark = resolvedTheme === "dark";

  return (
    <footer
      data-omni-region="shell.statusbar"
      className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-border/70 bg-background/85 px-3 font-mono text-[11px] text-muted-foreground backdrop-blur-md"
    >
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
        {leftItems.map((entry) => {
          const Comp = entry.item.component as React.ComponentType<{ isDark: boolean }>;
          return (
            <RegionFaultBoundary
              key={`${entry.pluginId}:${entry.id}`}
              regionId="statusbar:left"
              pluginId={entry.pluginId}
              fallback={null}
              onFault={(pid, rid, err) => void kernel.reportPluginRenderFault(pid, rid, err)}
            >
              <Comp isDark={isDark} />
            </RegionFaultBoundary>
          );
        })}
      </div>
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto">
        {rightItems.map((entry) => {
          const Comp = entry.item.component as React.ComponentType<{ isDark: boolean }>;
          return (
            <RegionFaultBoundary
              key={`${entry.pluginId}:${entry.id}`}
              regionId="statusbar:right"
              pluginId={entry.pluginId}
              fallback={null}
              onFault={(pid, rid, err) => void kernel.reportPluginRenderFault(pid, rid, err)}
            >
              <Comp isDark={isDark} />
            </RegionFaultBoundary>
          );
        })}
      </div>
    </footer>
  );
}
