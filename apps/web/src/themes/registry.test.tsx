/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider, useTheme } from "@/context/theme-provider";
import { getThemeActivitySnapshot, publishThemeActivity } from "./activity-signal";
import { ThemeGallery } from "./ThemeGallery";
import { ThemeSwitchBanner } from "./ThemeSwitchBanner";
import {
  resolveAppearanceScope,
  requestAppearanceResync,
  scopedAppearanceStorageKey
} from "./appearance-sync";
import {
  exportShaderSceneAsPluginTemplate,
  exportThemeAsPluginTemplate,
  registerCustomThemePlugin,
  registerThemeCodePlugin,
  removeCustomThemePlugin,
  resetAllCustomThemePlugins,
  STARTER_CUSTOM_GLSL_SHADER,
  validateThemePlugin
} from "./plugin-sdk";
import {
  isShaderSceneKind,
  resolveWebGLFragmentSource
} from "./ambient-shaders-webgl";
import {
  AMBIENT_SCENE_CATALOG,
  SHADER_AMBIENT_SCENE_IDS,
  getAllAmbientScenes,
  getCustomAmbientSceneRenderer
} from "./ambient-scenes-catalog";
import {
  clearRegisteredHeaderWidgets,
  getRegisteredHeaderWidgets
} from "./header-config";
import {
  DEFAULT_LAYOUT_PREFERENCES,
  loadLayoutThemeOverrides,
  saveLayoutThemeOverrides,
  resolveCanvasBgMediaKind,
  resolveEffectiveLayout,
  sanitizeAmbientScene,
  sanitizeCanvasBgMedia,
  sanitizeRegionBackground
} from "./layout-config";
import {
  resolveEmptyProjectSurface,
  resolveEmptySessionSurface,
  resolveHomeSurface,
  resolveLoginSurface,
  resolveWorkbenchStatusOrb
} from "./surface-registry";
import {
  clearInstalledPluginThemesInternal,
  getAllUiThemes,
  getUiThemeMeta,
  isValidUiTheme,
  pickRandomUiTheme,
  removeInstalledPluginThemeInternal,
  setInstalledPluginThemeInternal,
  UI_THEME_CATEGORIES,
  UI_THEMES
} from "./registry";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  vi.restoreAllMocks();
  resetAllCustomThemePlugins(false);
  clearInstalledPluginThemesInternal();
  document.body.innerHTML = "";
  document.body.style.backgroundColor = "";
  document.head.querySelectorAll("meta[name='theme-color']").forEach((n) => n.remove());
  document.documentElement.className = "";
  document.documentElement.style.backgroundColor = "";
  document.documentElement.style.colorScheme = "";
  delete document.documentElement.dataset.uiTheme;
  delete document.documentElement.dataset.uiLayout;
  delete document.documentElement.dataset.uiHome;
  delete document.documentElement.dataset.uiLogin;
  delete document.documentElement.dataset.uiEmptyStage;
  delete document.documentElement.dataset.uiSettingsSurface;
  delete document.documentElement.dataset.uiDialSkin;
  delete document.documentElement.dataset.uiExecRail;
  delete document.documentElement.dataset.uiAmbientScene;
  delete document.documentElement.dataset.uiSceneIntensity;
  delete document.documentElement.dataset.uiBgCanvas;
  delete document.documentElement.dataset.uiBgSidebar;
  delete document.documentElement.dataset.uiBgHeader;
  delete document.documentElement.dataset.uiBgWorkbench;
  delete document.documentElement.dataset.uiBgComposer;
  document.documentElement.style.removeProperty("--omni-bg-canvas");
  document.documentElement.style.removeProperty("--omni-bg-sidebar");
  document.documentElement.style.removeProperty("--omni-bg-header");
  document.documentElement.style.removeProperty("--omni-bg-workbench");
  document.documentElement.style.removeProperty("--omni-bg-composer");
  delete document.documentElement.dataset.aiPhase;
  delete document.documentElement.dataset.uiChat;
  publishThemeActivity({ phase: "idle", label: "READY", activeRunsCount: 0 });
  localStorage.clear();
});

function installTestStudioThemes() {
  setInstalledPluginThemeInternal({
    id: "chrono-studio",
    name: "时仪 · 双栏舱",
    enName: "Chrono Studio",
    badge: "✦ 呼吸星环",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "chrono-studio",
    chatStyle: "editorial",
    scene: "chrono-halo",
    layoutConfig: { dialSkin: "vernier" },
    description: "时仪双栏舱插件主题",
    layoutHint: "经典左栏",
    sourcePluginId: "official.theme.chrono-studio",
    themeColorLight: "#f4f5f7",
    themeColorDark: "#0c0e14",
    preview: {
      canvas: "#f4f5f7",
      surface: "#ffffff",
      sidebar: "#eceef2",
      accent: "#0f766e",
      accentSoft: "rgba(15,118,110,0.12)",
      text: "#111827",
      border: "rgba(15,23,42,0.12)"
    }
  });
  setInstalledPluginThemeInternal({
    id: "matrix-core",
    name: "黑客矩阵",
    enName: "Matrix Core",
    badge: "赛博终端",
    category: "scifi",
    layoutMode: "command-split",
    homeStyle: "terminal-os",
    chatStyle: "terminal",
    scene: "matrix",
    description: "黑客矩阵插件主题",
    layoutHint: "指令双栏",
    sourcePluginId: "official.theme.matrix-core",
    themeColorLight: "#f0fdf4",
    themeColorDark: "#020804",
    preview: {
      canvas: "#020804",
      surface: "#051409",
      sidebar: "#041007",
      accent: "#22c55e",
      accentSoft: "rgba(34,197,94,0.16)",
      text: "#dcfce7",
      border: "rgba(34,197,94,0.25)"
    }
  });
  setInstalledPluginThemeInternal({
    id: "brutalist",
    name: "粗野先锋",
    enName: "Neo-Brutal",
    badge: "硬朗海报",
    category: "avant",
    layoutMode: "topbar",
    homeStyle: "brutalist",
    chatStyle: "brutal-zine",
    scene: "none",
    description: "粗野先锋插件主题",
    layoutHint: "顶栏",
    sourcePluginId: "official.theme.brutalist",
    themeColorLight: "#fff8d6",
    themeColorDark: "#121212",
    preview: {
      canvas: "#fff8d6",
      surface: "#fff",
      sidebar: "#fff",
      accent: "#111",
      accentSoft: "#eee",
      text: "#111",
      border: "#111"
    }
  });
  setInstalledPluginThemeInternal({
    id: "cyber",
    name: "霓虹赛博",
    enName: "Cyber Neon",
    badge: "赛博霓虹",
    category: "scifi",
    layoutMode: "left-rail",
    homeStyle: "cyber",
    chatStyle: "cyber-hud",
    scene: "shader-cyber-megacity",
    description: "霓虹赛博插件主题",
    layoutHint: "赛博 HUD",
    sourcePluginId: "official.theme.cyber",
    themeColorLight: "#ebf4f5",
    themeColorDark: "#070b14",
    preview: {
      canvas: "#070b14",
      surface: "#0f172a",
      sidebar: "#0b1120",
      accent: "#06b6d4",
      accentSoft: "rgba(6,182,212,0.16)",
      text: "#e2e8f0",
      border: "rgba(6,182,212,0.3)"
    }
  });
  setInstalledPluginThemeInternal({
    id: "warp-hyper",
    name: "曲率跃迁",
    enName: "Warp Hyper",
    badge: "深空虫洞",
    category: "scifi",
    layoutMode: "left-rail",
    homeStyle: "cosmos",
    chatStyle: "cyber-hud",
    scene: "shader-event-horizon",
    description: "曲率跃迁插件主题",
    layoutHint: "深空虫洞",
    sourcePluginId: "official.theme.warp-hyper",
    themeColorLight: "#eef2ff",
    themeColorDark: "#050712",
    preview: {
      canvas: "#050712",
      surface: "#0d1126",
      sidebar: "#090c1c",
      accent: "#818cf8",
      accentSoft: "rgba(129,140,248,0.16)",
      text: "#e0e7ff",
      border: "rgba(129,140,248,0.28)"
    }
  });
}

describe("multi-theme registry, plugin SDK & ThemeGallery", () => {
  it("keeps only 1 undeletable built-in fallback theme (`studio`) and resolves installed `.omni-pkg` plugin themes + surfaces", () => {
    expect(UI_THEMES).toHaveLength(1);
    expect(UI_THEMES[0]?.id).toBe("studio");
    expect(UI_THEME_CATEGORIES.map((c) => c.id)).toEqual([
      "all",
      "spatial",
      "glass",
      "scifi",
      "avant",
      "minimal",
      "custom"
    ]);
    expect(isValidUiTheme("studio")).toBe(true);
    expect(isValidUiTheme("unknown")).toBe(false);

    // Default studio theme keeps all surface slots strictly on untouched native studio defaults
    expect(resolveHomeSurface("studio")).toBeNull();
    expect(resolveLoginSurface("studio")).toBeNull();
    expect(resolveEmptyProjectSurface("studio")).toBeNull();
    expect(resolveEmptySessionSurface("studio")).toBeNull();

    // Decoupled Theme Surface SDK renderers stay available for any installed plugin theme
    expect(resolveHomeSurface("optical-prism")).toBeTruthy();
    expect(resolveHomeSurface("monolith-lens")).toBeTruthy();
    expect(resolveHomeSurface("chrono-studio")).toBeTruthy();
    expect(resolveHomeSurface("kinetic-draft")).toBeTruthy();
    expect(resolveLoginSurface("kinetic-atelier")).toBeTruthy();
    expect(resolveEmptyProjectSurface("kinetic-atelier")).toBeTruthy();
    expect(resolveEmptySessionSurface("kinetic-atelier")).toBeTruthy();

    publishThemeActivity({ phase: "thinking", label: "THINKING", activeRunsCount: 1 });
    expect(document.documentElement.dataset.aiPhase).toBe("thinking");
    expect(getThemeActivitySnapshot().phase).toBe("thinking");

    // Installing `.omni-pkg` themes mounts them as removable custom themes
    installTestStudioThemes();
    expect(getAllUiThemes()).toHaveLength(6);
    expect(isValidUiTheme("chrono-studio")).toBe(true);
    expect(getUiThemeMeta("chrono-studio").isCustom).toBe(true);
    expect(getUiThemeMeta("chrono-studio").sourcePluginId).toBe("official.theme.chrono-studio");
    expect(getUiThemeMeta("matrix-core").layoutMode).toBe("command-split");

    const randomPick = pickRandomUiTheme("studio");
    expect(randomPick.id).not.toBe("studio");
    expect(isValidUiTheme(randomPick.id)).toBe(true);

    // Uninstalling cleanly removes the theme from registry
    removeInstalledPluginThemeInternal("chrono-studio");
    expect(isValidUiTheme("chrono-studio")).toBe(false);
    expect(getAllUiThemes()).toHaveLength(5);
  });

  it("supports third-party JSON theme plugin validation, registration, CSS injection, and removal", () => {
    const invalid = validateThemePlugin({ id: "studio", name: "Conflict" });
    expect(invalid.ok).toBe(false);

    const template = exportThemeAsPluginTemplate("studio");
    expect(template.id).toBe("my-studio");
    const installed = registerCustomThemePlugin({
      ...template,
      id: "community-neon-jade",
      name: "社区翡翠霓虹",
      enName: "Neon Jade",
      layoutMode: "command-split",
      homeStyle: "terminal-os",
      chatStyle: "terminal",
      scene: "fireflies"
    });
    expect(installed.ok).toBe(true);
    expect(isValidUiTheme("community-neon-jade")).toBe(true);
    expect(getAllUiThemes()).toHaveLength(2);
    const styleEl = document.head.querySelector(
      'style[data-omni-theme-plugin="community-neon-jade"]'
    );
    expect(styleEl?.textContent).toContain('html[data-ui-theme="community-neon-jade"]');

    removeCustomThemePlugin("community-neon-jade");
    expect(isValidUiTheme("community-neon-jade")).toBe(false);
    expect(
      document.head.querySelector('style[data-omni-theme-plugin="community-neon-jade"]')
    ).toBeNull();

    // Also supports full-frontend TypeScript Code Plugin SDK registering custom Login/Home/EmptyStage/WorkbenchOrb/AmbientScene/HeaderWidget
    const CustomLogin = () => <div>Custom Plugin Login</div>;
    const CustomHome = () => <div>Custom Plugin Home</div>;
    const CustomEmptyProject = () => <div>Custom Project Stage</div>;
    const CustomEmptySession = () => <div>Custom Session Stage</div>;
    const CustomOrb = () => <div>Custom Orb</div>;
    const customRender = () => {};
    const codeInstalled = registerThemeCodePlugin({
      manifest: {
        ...template,
        id: "sdk-full-surface",
        name: "全前端 SDK 插件",
        enName: "Full Surface SDK",
        scene: "plugin-custom-aurora" as never
      },
      surfaces: {
        login: CustomLogin,
        home: CustomHome,
        emptyProject: CustomEmptyProject,
        emptySession: CustomEmptySession,
        workbenchOrb: CustomOrb
      },
      ambientScenes: [
        {
          id: "plugin-custom-aurora",
          name: "插件自定义极光",
          enName: "Plugin Aurora",
          category: "nature",
          vibe: "由第三方代码插件注册的 Canvas 动画",
          swatch: ["#10b981", "#38bdf8"],
          render: customRender
        }
      ],
      headerWidgets: [
        {
          id: "plugin-clock-badge",
          label: "插件时钟",
          render: () => <span>12:00</span>
        }
      ]
    });
    expect(codeInstalled.ok).toBe(true);
    expect(resolveLoginSurface("sdk-full-surface")).toBe(CustomLogin);
    expect(resolveHomeSurface("sdk-full-surface")).toBe(CustomHome);
    expect(resolveEmptyProjectSurface("sdk-full-surface")).toBe(CustomEmptyProject);
    expect(resolveEmptySessionSurface("sdk-full-surface")).toBe(CustomEmptySession);
    expect(resolveWorkbenchStatusOrb("sdk-full-surface")).toBe(CustomOrb);
    expect(getCustomAmbientSceneRenderer("plugin-custom-aurora")).toBe(customRender);
    expect(getAllAmbientScenes().some((s) => String(s.id) === "plugin-custom-aurora")).toBe(true);
    expect(getRegisteredHeaderWidgets().some((w) => w.id === "plugin-clock-badge")).toBe(true);
    clearRegisteredHeaderWidgets();
    removeCustomThemePlugin("sdk-full-surface");
  });

  it("switches uiTheme, categories, and colorMode interactively and syncs documentElement attributes", async () => {
    installTestStudioThemes();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <ThemeGallery />
        </ThemeProvider>
      );
    });

    expect(document.documentElement.dataset.uiTheme).toBe("studio");
    expect(document.documentElement.dataset.uiLayout).toBe("left-rail");
    expect(document.documentElement.dataset.uiChat).toBe("editorial");
    expect(host.querySelectorAll("[data-theme-card]").length).toBe(6);

    // Filter to scifi category and select matrix-core -> command-split + terminal chat
    const scifiTab = Array.from(host.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes("赛博科幻")
    ) as HTMLButtonElement;
    expect(scifiTab).toBeTruthy();
    act(() => {
      scifiTab.click();
    });
    const matrixCard = host.querySelector('[data-theme-card="matrix-core"]') as HTMLButtonElement;
    expect(matrixCard).toBeTruthy();
    act(() => {
      matrixCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("matrix-core");
    expect(document.documentElement.dataset.uiLayout).toBe("command-split");
    expect(document.documentElement.dataset.uiChat).toBe("terminal");
  });

  it("replaces conflicting media theme-color meta tags cleanly when switching themes", async () => {
    installTestStudioThemes();
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const lightMeta = document.createElement("meta");
    lightMeta.name = "theme-color";
    lightMeta.content = "#ffffff";
    lightMeta.media = "(prefers-color-scheme: light)";
    const darkMeta = document.createElement("meta");
    darkMeta.name = "theme-color";
    darkMeta.content = "#0b0b0d";
    darkMeta.media = "(prefers-color-scheme: dark)";
    document.head.append(lightMeta, darkMeta);

    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="brutalist">
          <ThemeGallery />
        </ThemeProvider>
      );
    });

    const metasAfterBrutalist = document.head.querySelectorAll("meta[name='theme-color']");
    expect(metasAfterBrutalist).toHaveLength(1);
    expect(metasAfterBrutalist[0]?.getAttribute("content")).toBe("#fff8d6");
    expect(metasAfterBrutalist[0]?.hasAttribute("media")).toBe(false);

    const cyberCard = host.querySelector('[data-theme-card="cyber"]') as HTMLButtonElement;
    act(() => {
      cyberCard.click();
    });

    const metasAfterCyber = document.head.querySelectorAll("meta[name='theme-color']");
    expect(metasAfterCyber).toHaveLength(1);
    expect(metasAfterCyber[0]?.getAttribute("content")).toBe("#ebf4f5");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("isolates sub-path storage keys (/ca vs /us) and syncs appearance with /api/appearance", async () => {
    installTestStudioThemes();
    expect(resolveAppearanceScope("/ca")).toBe("ca");
    expect(resolveAppearanceScope("/ca/projects/abc")).toBe("ca");
    expect(resolveAppearanceScope("/us/settings")).toBe("us");
    expect(resolveAppearanceScope("/")).toBe("root");
    expect(resolveAppearanceScope("/projects/abc")).toBe("root");
    expect(resolveAppearanceScope("/login")).toBe("root");
    expect(scopedAppearanceStorageKey("codex-omni-ui-theme", "/ca")).not.toBe(
      scopedAppearanceStorageKey("codex-omni-ui-theme", "/us")
    );

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/appearance" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            themeMode: "dark",
            uiTheme: "warp-hyper",
            headerConfig: {
              preset: "telemetry",
              mobileViewMode: "strip",
              livePulseMode: "always",
              widgets: {},
              customWidgetVisibility: {}
            },
            customThemePlugins: []
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    });

    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <ThemeGallery />
        </ThemeProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.documentElement.dataset.uiTheme).toBe("warp-hyper");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    const matrixCard = host.querySelector('[data-theme-card="matrix-core"]') as HTMLButtonElement;
    await act(async () => {
      matrixCard.click();
      await Promise.resolve();
    });

    const putCall = fetchMock.mock.calls.find(
      ([url, init]) => url === "/api/appearance" && init?.method === "PUT"
    );
    expect(putCall).toBeTruthy();
    expect(JSON.parse(String(putCall?.[1]?.body))).toEqual({ uiTheme: "matrix-core" });
  });

  it("hydrates a server JSON theme before validating its saved ID on the first load", async () => {
    const manifest = {
      ...exportThemeAsPluginTemplate("studio"),
      id: "server-theme",
      name: "服务器主题"
    };
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      themeMode: "dark",
      uiTheme: manifest.id,
      customThemePlugins: [manifest]
    }));
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<ThemeProvider><ThemeSwitchBanner /></ThemeProvider>);
    });
    expect(document.documentElement.dataset.uiTheme).toBe(manifest.id);
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(host.textContent).toBe("");
  });

  it("keeps startup neutral and restores delayed package themes silently while announcing manual switches", async () => {
    installTestStudioThemes();
    localStorage.setItem(scopedAppearanceStorageKey("codex-omni-ui-theme"), "matrix-core");
    document.documentElement.dataset.uiTheme = "studio";
    let respond!: (response: Response) => void;
    const response = new Promise<Response>((resolve) => { respond = resolve; });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) =>
      init?.method === "PUT" ? Response.json({}) : response.then((result) => result.clone())
    );
    function Probe() {
      const { appearanceReady, setUiTheme } = useTheme();
      return <button onClick={() => setUiTheme("matrix-core")}>{String(appearanceReady)}</button>;
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => {
      root!.render(<ThemeProvider><Probe /><ThemeSwitchBanner /></ThemeProvider>);
    });
    expect(host.querySelector("button")?.textContent).toBe("false");
    expect(document.documentElement.dataset.uiTheme).toBe("studio");

    await act(async () => {
      respond(Response.json({ themeMode: "light", uiTheme: "delayed-theme" }));
    });
    expect(host.querySelector("button")?.textContent).toBe("true");
    expect(document.documentElement.dataset.uiTheme).toBe("studio");
    await act(async () => {
      setInstalledPluginThemeInternal({ ...getUiThemeMeta("studio"), id: "delayed-theme", name: "延迟加载主题" });
    });
    expect(document.documentElement.dataset.uiTheme).toBe("delayed-theme");
    expect(host.textContent).not.toContain("延迟加载主题");
    await act(async () => { requestAppearanceResync(); });
    expect(document.documentElement.dataset.uiTheme).toBe("delayed-theme");
    expect(host.textContent).not.toContain("延迟加载主题");

    await act(async () => { host.querySelector("button")!.click(); });
    expect(document.documentElement.dataset.uiTheme).toBe("matrix-core");
    expect(host.textContent).toContain(getUiThemeMeta("matrix-core").name);
  });

  it("clears stale local background overrides when the server has no custom appearance", async () => {
    saveLayoutThemeOverrides({ studio: { ...DEFAULT_LAYOUT_PREFERENCES, canvasBg: "#00ff00" } }, false);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({
      themeMode: "light", uiTheme: "studio", layoutThemeOverrides: {}, headerThemeOverrides: {}
    }));
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    await act(async () => { root!.render(<ThemeProvider><div /></ThemeProvider>); });
    expect(loadLayoutThemeOverrides()).toEqual({});
    expect(document.documentElement.dataset.uiBgCanvas).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue("--omni-bg-canvas")).toBe("");
  });

  it("supports per-region background customization (theme-auto, studio-default, custom) and workbench status orb slot", async () => {
    installTestStudioThemes();
    expect(sanitizeRegionBackground("theme-auto")).toBe("theme-auto");
    expect(sanitizeRegionBackground("studio-default")).toBe("studio-default");
    expect(sanitizeRegionBackground("#f3f6fb")).toBe("#f3f6fb");
    expect(sanitizeRegionBackground("rgba(15, 23, 42, 0.8)")).toBe("rgba(15, 23, 42, 0.8)");
    expect(sanitizeRegionBackground("javascript:alert(1)")).toBe("theme-auto");
    expect(sanitizeRegionBackground("url(https://evil.test)")).toBe("theme-auto");

    const resolved = resolveEffectiveLayout("chrono-studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      canvasBg: "studio-default",
      sidebarBg: "#eef2f7",
      workbenchBg: "studio-default"
    });
    expect(resolved.canvasBg).toBe("studio-default");
    expect(resolved.sidebarBg).toBe("#eef2f7");
    expect(resolved.headerBg).toBe("theme-auto");
    expect(resolved.workbenchBg).toBe("studio-default");
    expect(resolved.composerBg).toBe("theme-auto");

    // Decoupled LiveWorkbench status orb slot: Chrono Studio ships ChronoMiniDial, Studio returns null
    expect(resolveWorkbenchStatusOrb("chrono-studio")).toBeTruthy();
    expect(resolveWorkbenchStatusOrb("studio")).toBeNull();

    // Verify ThemeProvider stamps data-ui-bg-* and --omni-bg-* on documentElement from server appearance
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/appearance" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            themeMode: "light",
            uiTheme: "chrono-studio",
            layoutConfig: {
              canvasBg: "studio-default",
              sidebarBg: "#f5f0e8",
              workbenchBg: "studio-default"
            }
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    });

    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <div />
        </ThemeProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(document.documentElement.dataset.uiTheme).toBe("chrono-studio");
    expect(document.documentElement.dataset.uiBgCanvas).toBe("studio-default");
    expect(document.documentElement.dataset.uiBgSidebar).toBe("custom");
    expect(document.documentElement.style.getPropertyValue("--omni-bg-sidebar")).toBe("#f5f0e8");
    expect(document.documentElement.dataset.uiBgWorkbench).toBe("studio-default");
    expect(document.documentElement.dataset.uiBgHeader).toBeUndefined();
  });

  it("supports execRailStyle, 26 curated WebGL shader & precision scenes, external GLSL shader plugins, legacy migration, and custom background media", () => {
    installTestStudioThemes();
    expect(AMBIENT_SCENE_CATALOG.length).toBe(26);
    expect(SHADER_AMBIENT_SCENE_IDS.size).toBe(23);
    expect(sanitizeAmbientScene("theme-auto")).toBe("theme-auto");
    expect(sanitizeAmbientScene("none")).toBe("none");
    expect(sanitizeAmbientScene("shader-silk-mesh")).toBe("shader-silk-mesh");
    expect(sanitizeAmbientScene("shader-glacier-recon")).toBe("shader-glacier-recon");
    expect(sanitizeAmbientScene("shader-hellfire-rider")).toBe("shader-hellfire-rider");
    expect(sanitizeAmbientScene("shader-cyber-megacity")).toBe("shader-cyber-megacity");
    expect(sanitizeAmbientScene("shader-quantum-wormhole")).toBe("shader-quantum-wormhole");
    expect(sanitizeAmbientScene("shader-tron-horizon")).toBe("shader-tron-horizon");
    expect(sanitizeAmbientScene("shader-golden-ocean")).toBe("shader-golden-ocean");
    expect(sanitizeAmbientScene("shader-alpine-cathedral")).toBe("shader-alpine-cathedral");
    expect(sanitizeAmbientScene("shader-abyssal-trench")).toBe("shader-abyssal-trench");
    expect(sanitizeAmbientScene("shader-borealis-veil")).toBe("shader-borealis-veil");
    expect(sanitizeAmbientScene("shader-abyss-caustics")).toBe("shader-abyss-caustics");
    expect(sanitizeAmbientScene("shader-cosmic-nebula")).toBe("shader-cosmic-nebula");
    expect(sanitizeAmbientScene("shader-sunset-clouds")).toBe("shader-sunset-clouds");
    expect(sanitizeAmbientScene("shader-molten-gold")).toBe("shader-molten-gold");
    expect(sanitizeAmbientScene("shader-rain-bokeh")).toBe("shader-rain-bokeh");
    expect(sanitizeAmbientScene("shader-darkroom-aura")).toBe("shader-darkroom-aura");
    expect(sanitizeAmbientScene("shader-ink-mist")).toBe("shader-ink-mist");
    expect(sanitizeAmbientScene("shader-event-horizon")).toBe("shader-event-horizon");
    expect(sanitizeAmbientScene("shader-solar-corona")).toBe("shader-solar-corona");
    expect(sanitizeAmbientScene("shader-chromatic-prism")).toBe("shader-chromatic-prism");

    // External JSON plugin bundling a custom GPU-sandboxed WebGL GLSL shader works immediately on import!
    const externalTemplate = exportThemeAsPluginTemplate("studio");
    const externalGlslInstalled = registerCustomThemePlugin({
      ...externalTemplate,
      schemaVersion: 2,
      id: "ext-nebula-pack",
      name: "外部霓虹着色器插件",
      enName: "External GLSL Pack",
      scene: "ext-plasma-3d",
      layoutConfig: {
        ...(externalTemplate.layoutConfig ?? {}),
        ambientScene: "ext-plasma-3d"
      },
      customShaders: [
        {
          id: "ext-plasma-3d",
          name: "外部 3D 等离子",
          enName: "External Plasma 3D",
          category: "scifi",
          is3D: true,
          includeCommon: true,
          fragmentShader: STARTER_CUSTOM_GLSL_SHADER
        }
      ]
    });
    expect(externalGlslInstalled.ok).toBe(true);
    expect(isShaderSceneKind("ext-plasma-3d")).toBe(true);
    expect(sanitizeAmbientScene("ext-plasma-3d")).toBe("ext-plasma-3d");
    const resolvedExt = resolveWebGLFragmentSource("ext-plasma-3d");
    expect(resolvedExt?.is3D).toBe(true);
    expect(resolvedExt?.source).toContain("uniform float u_time;");
    expect(getAllAmbientScenes().some((s) => String(s.id) === "ext-plasma-3d")).toBe(true);

    // 1-click export of any built-in 3D scene as a standalone portable JSON plugin
    const exportedHellfire = exportShaderSceneAsPluginTemplate("shader-hellfire-rider");
    expect(exportedHellfire.schemaVersion).toBe(2);
    expect(exportedHellfire.customShaders?.[0]?.is3D).toBe(true);
    expect(exportedHellfire.customShaders?.[0]?.fragmentShader).toContain("sdHellSkull");

    // Removing the external plugin cleanly unregisters its custom GLSL shader
    removeCustomThemePlugin("ext-nebula-pack");
    expect(isShaderSceneKind("ext-plasma-3d")).toBe(false);
    expect(resolveWebGLFragmentSource("ext-plasma-3d")).toBeNull();
    // Removed legacy Canvas 2D & mechanical scenes gracefully migrate to WebGL shaders
    expect(sanitizeAmbientScene("pearl-bokeh")).toBe("shader-rain-bokeh");
    expect(sanitizeAmbientScene("gold-kintsugi")).toBe("shader-molten-gold");
    expect(sanitizeAmbientScene("aurora")).toBe("shader-borealis-veil");
    expect(sanitizeAmbientScene("ocean")).toBe("shader-abyss-caustics");
    expect(sanitizeAmbientScene("ink-wash")).toBe("shader-ink-mist");
    expect(sanitizeAmbientScene("escapement-atelier")).toBe("shader-event-horizon");
    expect(sanitizeAmbientScene("unknown-scene")).toBe("theme-auto");

    // Background image / GIF / looping video media sanitizer & kind detection
    expect(sanitizeCanvasBgMedia("theme-auto")).toBe("theme-auto");
    expect(sanitizeCanvasBgMedia("none")).toBe("none");
    expect(sanitizeCanvasBgMedia("/api/appearance/wallpaper?v=123")).toBe(
      "/api/appearance/wallpaper?v=123"
    );
    expect(sanitizeCanvasBgMedia("https://cdn.example.com/nebula.webp")).toBe(
      "https://cdn.example.com/nebula.webp"
    );
    expect(sanitizeCanvasBgMedia("javascript:alert(1)")).toBe("theme-auto");
    expect(sanitizeCanvasBgMedia('https://example.com/a.jpg")')).toBe("theme-auto");
    expect(sanitizeCanvasBgMedia("//evil.example.com/x.png")).toBe("theme-auto");
    expect(resolveCanvasBgMediaKind("https://cdn.example.com/loop.mp4")).toBe("video");
    expect(resolveCanvasBgMediaKind("https://cdn.example.com/loop.webm?t=1")).toBe("video");
    expect(resolveCanvasBgMediaKind("/api/appearance/wallpaper?v=9", "video")).toBe("video");
    expect(resolveCanvasBgMediaKind("https://cdn.example.com/sky.gif")).toBe("image");

    const studioWithWallpaper = resolveEffectiveLayout("studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      canvasBgMedia: "/api/appearance/wallpaper?v=1",
      canvasBgMediaKind: "video",
      canvasBgMediaFit: "cover",
      canvasBgMediaOpacity: "balanced",
      canvasBgMediaBlur: "soft"
    });
    expect(studioWithWallpaper.canvasBgMedia).toBe("/api/appearance/wallpaper?v=1");
    expect(studioWithWallpaper.canvasBgMediaKind).toBe("video");
    expect(studioWithWallpaper.canvasBgMediaOpacity).toBe("balanced");
    expect(studioWithWallpaper.canvasBgMediaBlur).toBe("soft");

    // Default studio stays minimal + no ambient scene unless user opts in
    const studioDefault = resolveEffectiveLayout("studio", DEFAULT_LAYOUT_PREFERENCES);
    expect(studioDefault.execRailStyle).toBe("minimal");
    expect(studioDefault.ambientScene).toBe("none");

    // User can opt into any curated WebGL shader + custom execRailStyle even on studio
    const studioCustom = resolveEffectiveLayout("studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      execRailStyle: "left-rail",
      ambientScene: "shader-silk-mesh",
      sceneIntensity: "subtle"
    });
    expect(studioCustom.execRailStyle).toBe("left-rail");
    expect(studioCustom.ambientScene).toBe("shader-silk-mesh");
    expect(studioCustom.sceneIntensity).toBe("subtle");

    // Flagship chrono-studio defaults to capsule + chrono-halo, and user can switch to minimal + none
    const chronoDefault = resolveEffectiveLayout("chrono-studio", DEFAULT_LAYOUT_PREFERENCES);
    expect(chronoDefault.execRailStyle).toBe("capsule");
    expect(chronoDefault.ambientScene).toBe("chrono-halo");

    const chronoQuiet = resolveEffectiveLayout("chrono-studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      execRailStyle: "minimal",
      ambientScene: "none"
    });
    expect(chronoQuiet.execRailStyle).toBe("minimal");
    expect(chronoQuiet.ambientScene).toBe("none");

    // Switching Main Canvas to studio-default while ambientScene is theme-auto also stays pure ("none")
    const chronoStudioCanvas = resolveEffectiveLayout("chrono-studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      canvasBg: "studio-default"
    });
    expect(chronoStudioCanvas.canvasBg).toBe("studio-default");
    expect(chronoStudioCanvas.ambientScene).toBe("none");

    // Explicit ambientScene still works on top of studio-default canvas when user explicitly picks one
    const chronoStudioCanvasWithExplicitScene = resolveEffectiveLayout("studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      canvasBg: "studio-default",
      ambientScene: "shader-borealis-veil"
    });
    expect(chronoStudioCanvasWithExplicitScene.ambientScene).toBe("shader-borealis-veil");

    // All 12 expanded execution rail styles resolve cleanly
    for (const style of [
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
    ] as const) {
      const r = resolveEffectiveLayout("studio", {
        ...DEFAULT_LAYOUT_PREFERENCES,
        execRailStyle: style
      });
      expect(r.execRailStyle).toBe(style);
    }
  });
});
