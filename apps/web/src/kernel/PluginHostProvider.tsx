import { bindClientServices } from "./client-services";
import { toast } from "sonner";
import {
  OmniKernel,
  OmniPluginManifestSchema,
  OmniServices,
  type OmniPluginManifest,
  type OmniStatusbarItemSpec,
  type OmniThemeContribution,
  type OmniThemeService,
  type StandardRegionId
} from "@codex-omni/plugin-sdk";
import * as React from "react";
import { useTheme } from "@/context/theme-provider";
import { AppLoading } from "@/components/AppLoading";
import { nodeApi } from "@/lib/api";
import { nodeApiUrl } from "@/lib/deployment";
import { useActiveNodeId } from "@/lib/node-scope";
import { useRealtimeWs } from "@/lib/realtime-ws";
import { registerCustomWebGLShader } from "@/themes/ambient-scenes-catalog";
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
  getUiThemeMeta,
  isValidUiTheme,
  removeInstalledPluginThemeInternal,
  setInstalledPluginThemeInternal,
  type UiThemeId
} from "@/themes/registry";
import { useLocalRenderMode, useReducedMotion } from "@/themes/local-render-mode";
import { OmniRegion, isSafeMode, RegionFaultBoundary, useRegionRevision } from "./region-slot";
import { installSharedPluginRuntime, loadRemoteClientPlugin } from "./runtime-bridge";

export function normalizeHostThemeId(rawId: string): string {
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
): () => void {
  const safeId = normalizeHostThemeId(theme.id);
  if (safeId === "studio") return () => {};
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
    headerConfig: theme.headerConfig,
    layoutConfig: sanitizeThemePluginLayoutDefaults(theme.layoutConfig),
    description: theme.description ?? `${theme.name}（来自 Omni Studio 插件包）`,
    layoutHint:
      theme.layoutHint ?? `${theme.layoutMode ?? "left-rail"} · ${theme.chatStyle ?? "editorial"}`,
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
  // An old kernel may finish disposal after another node registered the same ID.
  const registered = getUiThemeMeta(safeId);
  return () => {
    if (getUiThemeMeta(safeId) !== registered) return;
    removeInstalledPluginThemeStyle(safeId);
    removeInstalledPluginThemeInternal(safeId);
  };
}

function BuiltinRegionPassThrough(props: { __fallback?: React.ReactNode }) {
  return <>{props.__fallback ?? null}</>;
}

function registerHostBuiltinRegions(kernel: OmniKernel): void {
  const builtins: Array<{ id: string; name: string; region: StandardRegionId }> = [
    ...[
      "app.shell",
      "shell.activitybar",
      "shell.header",
      "shell.stage",
      "stage.home",
      "stage.emptyProject",
      "stage.emptySession",
      "chat.timeline",
      "chat.eventCard",
      "chat.execRail",
      "chat.codeBlock",
      "shell.mobileComposer",
      "shell.workbench",
      "shell.backdrop",
      "shell.overlays",
      "settings.page"
    ].map((region) => ({
      region: region as StandardRegionId,
      name: region,
      id: "@omni-builtin/" + region.replaceAll(".", "-").toLowerCase()
    })),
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
  userId: string;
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

// Keep one kernel per node. Even identical packages own separate settings, UI and RPC.
export function PluginHostProvider(props: { children: React.ReactNode; userId?: string | undefined }) {
  const nodeId = useActiveNodeId();
  return <NodePluginHost key={nodeId} nodeId={nodeId} {...props} />;
}

function NodePluginHost({
  children,
  nodeId,
  userId = "local"
}: {
  children: React.ReactNode;
  nodeId: string;
  userId?: string | undefined;
}) {
  const safeMode = isSafeMode();
  const realtime = useRealtimeWs();
  const { resolvedTheme, uiTheme, setUiTheme } = useTheme();
  const themeStateRef = React.useRef({ resolvedTheme, uiTheme, setUiTheme });
  themeStateRef.current = { resolvedTheme, uiTheme, setUiTheme };

  const [kernel] = React.useState(() => {
    const instance = new OmniKernel({ target: "client" });
    bindClientServices(instance, realtime.addMessageListener, nodeId);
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
        return registerContributedThemeInHost(theme);
      },
      registerShader(shader) {
        if (!shader.fragmentShader?.trim()) {
          return () => {};
        }
        return registerCustomWebGLShader({
          id: shader.id,
          name: shader.name,
          enName: shader.enName,
          category: shader.category,
          vibe: shader.vibe,
          swatch: shader.swatch,
          is3D: shader.is3D,
          includeCommon: shader.includeCommon,
          posters: shader.posters,
          fragmentShader: shader.fragmentShader
        });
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
    instance.provideScopedService(OmniServices.Theme, (pluginId, scope) => ({
      get resolvedPolarity() {
        return themeService.resolvedPolarity;
      },
      get activeThemeId() {
        return themeService.activeThemeId;
      },
      setActiveTheme: themeService.setActiveTheme,
      registerTheme(theme) {
        if (scope.isDisposed) return () => {};
        return scope.onDispose(registerContributedThemeInHost(theme, pluginId));
      },
      registerShader: (shader) => scope.onDispose(themeService.registerShader(shader)),
      injectCss: (css) => scope.onDispose(themeService.injectCss(css))
    }));
    return instance;
  });

  const [installedPlugins, setInstalledPlugins] = React.useState<InstalledPluginDto[]>([]);
  const [loading, setLoading] = React.useState(!safeMode);
  const mounted = React.useRef(new Map<string, InstalledPluginDto>());
  const queue = React.useRef(Promise.resolve());
  const alive = React.useRef(true);
  const enqueue = React.useCallback(
    (task: () => Promise<void>) => {
      queue.current = queue.current
        .then(async () => {
          if (alive.current && !safeMode) await task();
        })
        .catch((error) => console.warn("Plugin host sync failed", error));
      return queue.current;
    },
    [safeMode]
  );

  const applyEntries = React.useCallback(
    async (entries: InstalledPluginDto[]) => {
      const incoming = new Map(entries.map((entry) => [entry.id, entry]));
      for (const id of mounted.current.keys()) {
        if (!incoming.has(id)) {
          await kernel.uninstallPlugin(id);
          mounted.current.delete(id);
        }
      }
      for (const dto of entries) {
        if (!alive.current) return;
        const prev = mounted.current.get(dto.id);
        if (prev && prev.sha256 === dto.sha256 && prev.enabled === dto.enabled) {
          if (JSON.stringify(prev.settings) !== JSON.stringify(dto.settings)) {
            kernel.updatePluginSettings(dto.id, dto.settings);
          }
        } else if (!dto.enabled) {
          await kernel.setPluginEnabled(dto.id, false);
        } else {
          const assetBaseUrl = nodeApiUrl(dto.assetBaseUrl, nodeId);
          await kernel.hotReloadPlugin(
            dto.manifest,
            async () => {
              const clientEntry = dto.entryUrl
                ? await loadRemoteClientPlugin(nodeApiUrl(dto.entryUrl, nodeId))
                : null;
              const style = dto.manifest.entrypoints?.style;
              const css = style
                ? await fetch(`${assetBaseUrl}/${style.replace(/^\/+/, "")}?v=${dto.sha256}`, {
                    credentials: "include"
                  })
                    .then((res) => (res.ok ? res.text() : ""))
                    .catch(() => "")
                : "";
              return {
                async activate(ctx) {
                  if (!alive.current) return;
                  const theme = ctx.get(OmniServices.Theme);
                  for (const shader of dto.manifest.contributes.shaders) {
                    const asset = (name: string) => `${ctx.assetUrl(name)}?v=${dto.sha256}`;
                    theme.registerShader({
                      ...shader,
                      posters: shader.posters && {
                        light: asset(shader.posters.light),
                        dark: asset(shader.posters.dark)
                      }
                    });
                  }
                  for (const item of dto.manifest.contributes.themes) {
                    const media = item.layoutConfig?.canvasBgMedia;
                    if (typeof media === "string" && media.startsWith("asset://")) {
                      theme.registerTheme({
                        ...item,
                        layoutConfig: {
                          ...item.layoutConfig,
                          canvasBgMedia: `${ctx.assetUrl(media)}?v=${dto.sha256}`
                        }
                      });
                    } else theme.registerTheme(item);
                  }
                  if (css) theme.injectCss(css);
                  await clientEntry?.activate(ctx);
                }
              };
            },
            {
              enabled: true,
              grantedPermissions: dto.manifest.permissions,
              settings: dto.settings,
              assetBaseUrl
            }
          );
        }
        mounted.current.set(dto.id, dto);
      }
      if (alive.current) setInstalledPlugins(entries);
    },
    [kernel, nodeId]
  );

  const refreshPlugins = React.useCallback(
    () =>
      enqueue(async () => {
        await kernel.start();
        const data = await nodeApi<{ plugins: InstalledPluginDto[] }>(nodeId, "/api/plugins");
        if (alive.current && Array.isArray(data?.plugins)) await applyEntries(data.plugins);
      }),
    [kernel, nodeId, enqueue, applyEntries]
  );

  React.useEffect(() => {
    alive.current = true;
    installSharedPluginRuntime();
    void refreshPlugins().finally(() => {
      if (alive.current) setLoading(false);
    });

    const onPluginApplyAppearance = (event: Event) => {
      const detail = (
        event as CustomEvent<{
          themeId?: string;
          pluginId?: string;
          layout?: Partial<ThemeLayoutPreferences>;
          header?: Partial<HeaderPreferences>;
        }>
      ).detail;
      const owner = kernel.listPlugins().find((p) => p.id === detail?.pluginId);
      const id = detail?.themeId ?? owner?.manifest.contributes.themes[0]?.id;
      if (!id) return;
      const targetTheme = normalizeHostThemeId(id) as UiThemeId;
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
      alive.current = false;
      queueMicrotask(() => {
        if (!alive.current) void kernel.dispose();
      });
    };
  }, [kernel, refreshPlugins]);

  // A suspended tab can miss an uninstall while its socket is closed.
  React.useEffect(() => {
    if (safeMode || loading) return;
    return realtime.addOpenListener(() => void refreshPlugins());
  }, [loading, realtime.addOpenListener, refreshPlugins, safeMode]);

  React.useEffect(() => {
    if (safeMode) return;
    return realtime.addMessageListener((event) => {
      const type = String(event?.type ?? "");
      if (/^(run|approval|tool|turn|assistant|reasoning|files|git|session|project)\./.test(type))
        void kernel.hooks.emit(type.replaceAll(".", ":"), event);
      if (
        ![
          "plugin:installed",
          "plugin:hot-reload",
          "plugin:state-changed",
          "plugin:settings-changed",
          "plugin:removed"
        ].includes(type)
      )
        return;
      const dto = event.payload?.plugin as InstalledPluginDto | undefined;
      const id = dto?.id ?? String(event.payload?.pluginId ?? "");
      const settings = event.payload?.settings as Record<string, unknown> | undefined;
      if (!id || (!dto && !settings && type !== "plugin:removed")) {
        void refreshPlugins();
        return;
      }
      void enqueue(async () => {
        const next = new Map(mounted.current);
        const prev = next.get(id);
        if (type === "plugin:removed") next.delete(id);
        else if (dto) next.set(id, dto);
        else if (prev && settings) next.set(id, { ...prev, settings });
        await applyEntries([...next.values()]);
      });
    });
  }, [applyEntries, enqueue, kernel, realtime, refreshPlugins, safeMode]);

  React.useEffect(() => {
    if (safeMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.repeat ||
        !(e.altKey || e.ctrlKey || e.metaKey) ||
        (e.target instanceof Element &&
          e.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      const key = e.key.toLowerCase();
      if (
        (e.ctrlKey || e.metaKey) &&
        ["r", "t", "l", "w", "n", "q", "p", "k", "s", "f", "a", "c", "v", "x", "z"].includes(key)
      )
        return;
      const item = kernel.commandCatalog().find((c) => {
        const keys = c.keybinding
          ?.toLowerCase()
          .split("+")
          .map((k) => k.trim());
        if (!keys || keys.pop() !== key) return false;
        const mod = keys.includes("mod") || keys.includes("cmdorctrl");
        return (
          keys.includes("alt") === e.altKey &&
          keys.includes("shift") === e.shiftKey &&
          (mod
            ? e.ctrlKey !== e.metaKey
            : keys.includes("ctrl") === e.ctrlKey &&
              (keys.includes("cmd") || keys.includes("meta")) === e.metaKey)
        );
      });
      if (item) {
        e.preventDefault();
        void kernel.executeCommand(item.id).catch((err) => toast.error(String(err)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [kernel, safeMode]);

  const value = React.useMemo<PluginHostContextValue>(
    () => ({ userId, kernel, installedPlugins, safeMode, refreshPlugins }),
    [userId, kernel, installedPlugins, safeMode, refreshPlugins]
  );

  return (
    <PluginHostContext.Provider value={value}>
      {loading ? <AppLoading /> : children}
    </PluginHostContext.Provider>
  );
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
  useRegionRevision(safeMode ? null : kernel);

  if (!kernel || safeMode) return null;

  const leftItems = kernel.regions.getSlotItems<OmniStatusbarItemSpec>("statusbar:left");
  const rightItems = kernel.regions.getSlotItems<OmniStatusbarItemSpec>("statusbar:right");

  if (leftItems.length === 0 && rightItems.length === 0) {
    return null;
  }

  const isDark = resolvedTheme === "dark";

  return (
    <footer
      data-omni-region="shell.statusbar"
      aria-label="插件状态栏"
      className="flex min-h-7 shrink-0 items-center justify-between gap-2 border-t border-border/70 bg-background/85 px-3 font-mono text-[11px] text-muted-foreground backdrop-blur-md"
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
              {entry.item.command ? (
                <button
                  type="button"
                  title={entry.item.tooltip}
                  onClick={() =>
                    void kernel.executeCommand(entry.item.command!).catch((e) => toast.error(String(e)))
                  }
                >
                  <Comp isDark={isDark} />
                </button>
              ) : (
                <Comp isDark={isDark} />
              )}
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
              {entry.item.command ? (
                <button
                  type="button"
                  title={entry.item.tooltip}
                  onClick={() =>
                    void kernel.executeCommand(entry.item.command!).catch((e) => toast.error(String(e)))
                  }
                >
                  <Comp isDark={isDark} />
                </button>
              ) : (
                <Comp isDark={isDark} />
              )}
            </RegionFaultBoundary>
          );
        })}
      </div>
    </footer>
  );
}

/** Optional, theme-specific action. Inactive themes never mount their interactive scene. */
export function ThemeSceneAction() {
  const kernel = useOmniKernel();
  const { uiTheme, resolvedTheme } = useTheme();
  const { mode, isSoftwareGpu } = useLocalRenderMode();
  const reducedMotion = useReducedMotion();
  return (
    <OmniRegion
      kernel={kernel}
      regionId={`theme.explore:${uiTheme}`}
      fallback={null}
      componentProps={{
        isDark: resolvedTheme === "dark",
        lowPower: mode === "eco" || isSoftwareGpu,
        reducedMotion: reducedMotion || mode === "static"
      }}
    />
  );
}
