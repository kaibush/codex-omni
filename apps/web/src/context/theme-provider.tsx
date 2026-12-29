import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import {
  applyServerAppearanceScope,
  fetchServerAppearance,
  onAppearanceResync,
  persistServerAppearance,
  readScopedStorage,
  removeScopedStorage,
  writeScopedStorage
} from "@/themes/appearance-sync";
import {
  applyServerHeaderPreferences,
  applyServerHeaderThemeOverrides,
  hasHeaderOverrides,
  saveHeaderPreferencesForTheme
} from "@/themes/header-config";
import {
  applyServerLayoutPreferences,
  applyServerLayoutThemeOverrides,
  hasLayoutOverrides,
  resolveEffectiveLayout,
  resolveThemeDefaultLayout,
  saveLayoutPreferencesForTheme,
  useLayoutPreferences,
  type ResolvedLayoutState
} from "@/themes/layout-config";
import {
  applyServerCustomThemePlugins,
  hydrateCustomThemePlugins,
  unloadCustomThemePlugins
} from "@/themes/plugin-sdk";
import {
  DEFAULT_UI_THEME,
  getAllUiThemes,
  getUiThemeMeta,
  isValidUiTheme,
  runThemeTransition,
  subscribeThemeRegistry,
  UI_THEME_COOKIE_NAME,
  type ThemeTransitionOrigin,
  type UiThemeId,
  type UiThemeMeta
} from "@/themes/registry";

export type Theme = "dark" | "light" | "system";
export type ResolvedTheme = Exclude<Theme, "system">;

const DEFAULT_THEME: Theme = "system";
const THEME_STORAGE_KEY = "codex-omni-theme-mode";

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  defaultUiTheme?: UiThemeId;
  storageKey?: string;
  uiStorageKey?: string;
};

type ThemeProviderState = {
  appearanceReady: boolean;
  uiThemeSwitchVersion: number;
  defaultTheme: Theme;
  resolvedTheme: ResolvedTheme;
  theme: Theme;
  setTheme: (theme: Theme, origin?: ThemeTransitionOrigin) => void;
  resetTheme: () => void;
  uiTheme: UiThemeId;
  setUiTheme: (uiTheme: UiThemeId, origin?: ThemeTransitionOrigin) => void;
  allUiThemes: UiThemeMeta[];
  resolvedLayout: ResolvedLayoutState;
};

const initialState: ThemeProviderState = {
  appearanceReady: true,
  uiThemeSwitchVersion: 0,
  defaultTheme: DEFAULT_THEME,
  resolvedTheme: "light",
  theme: DEFAULT_THEME,
  setTheme: () => null,
  resetTheme: () => null,
  uiTheme: DEFAULT_UI_THEME,
  setUiTheme: () => null,
  allUiThemes: getAllUiThemes(),
  resolvedLayout: resolveThemeDefaultLayout(DEFAULT_UI_THEME)
};

const ThemeContext = createContext<ThemeProviderState>(initialState);

function resolveThemeColorMeta(
  uiTheme: UiThemeId,
  resolved: ResolvedTheme,
  canvasBg?: string
): string {
  if (canvasBg === "studio-default") {
    return resolved === "dark" ? "#161618" : "#ffffff";
  }
  if (canvasBg && canvasBg !== "theme-auto" && canvasBg !== "transparent") {
    return canvasBg;
  }
  const meta = getUiThemeMeta(uiTheme);
  return resolved === "dark" ? meta.themeColorDark : meta.themeColorLight;
}

/**
 * Forces iOS Safari / Standalone PWA to repaint the top status-bar area cleanly:
 * 1. Removes all existing `<meta name="theme-color">` tags (including static
 *    `media="(prefers-color-scheme: ...)"` tags from index.html that otherwise
 *    conflict or stay cached in WebKit).
 * 2. Inserts a fresh unconditional `<meta name="theme-color">`.
 * 3. Syncs `html`/`body` background-color & `color-scheme` so WebKit's top-edge
 *    color sampler never falls back to a previous theme's tint.
 */
function syncDocumentThemeColor(color: string, resolved: ResolvedTheme): void {
  const root = window.document.documentElement;
  root.style.colorScheme = resolved;
  root.style.backgroundColor = color;
  if (window.document.body) {
    window.document.body.style.backgroundColor = color;
  }
  const head = window.document.head;
  if (!head) return;
  head.querySelectorAll("meta[name='theme-color']").forEach((node) => node.remove());
  const meta = window.document.createElement("meta");
  meta.name = "theme-color";
  meta.content = color;
  head.append(meta);
}

function readStoredThemeMode(key: string, fallback: Theme): Theme {
  const value = readScopedStorage(key);
  if (value === "light" || value === "dark" || value === "system") return value;
  return fallback;
}

function readStoredUiTheme(key: string, fallback: UiThemeId): UiThemeId {
  hydrateCustomThemePlugins();
  const fromScoped = readScopedStorage(key);
  if (isValidUiTheme(fromScoped)) return fromScoped;
  return fallback;
}

export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
  defaultUiTheme = DEFAULT_UI_THEME,
  storageKey = THEME_STORAGE_KEY,
  uiStorageKey = UI_THEME_COOKIE_NAME
}: ThemeProviderProps) {
  const [appearanceReady, setAppearanceReady] = useState(false);
  const mounted = useRef(true);
  const syncVersion = useRef(0);
  const [uiThemeSwitchVersion, setUiThemeSwitchVersion] = useState(0);
  const [theme, setThemeState] = useState<Theme>(() =>
    readStoredThemeMode(storageKey, defaultTheme)
  );
  const [uiTheme, setUiThemeState] = useState<UiThemeId>(() =>
    readStoredUiTheme(uiStorageKey, defaultUiTheme)
  );
  // Preserve desired theme ID across async `.omni-pkg` plugin hydration on startup
  // so installed plugin themes do not reset to `studio` before GET /api/plugins finishes.
  const desiredUiThemeRef = useRef<string | null>(readScopedStorage(uiStorageKey));
  const { preferences: layoutPreferences } = useLayoutPreferences(uiTheme);
  const [registryVersion, setRegistryVersion] = useState(0);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  // Sync authoritative appearance settings from THIS instance's SQLite database
  // so multi-node deployments under the same domain (/ca vs /us) stay 100% isolated
  // AND stay synced across devices (desktop + iPhone).
  const syncFromServer = useCallback(async () => {
    const version = ++syncVersion.current;
    const remote = await fetchServerAppearance();
    if (!mounted.current || version !== syncVersion.current) return;
    if (!remote) {
      setAppearanceReady(true);
      return;
    }
    const rawRemoteTheme =
      typeof remote.uiTheme === "string" && remote.uiTheme.trim()
        ? remote.uiTheme.trim()
        : DEFAULT_UI_THEME;
    desiredUiThemeRef.current = rawRemoteTheme;
    applyServerCustomThemePlugins(remote.customThemePlugins);
    const nextUiTheme = isValidUiTheme(rawRemoteTheme) ? rawRemoteTheme : DEFAULT_UI_THEME;
    if (remote.appearanceScope) {
      applyServerAppearanceScope(remote.appearanceScope);
    }
    applyServerHeaderPreferences(remote.headerConfig);
    applyServerHeaderThemeOverrides(remote.headerThemeOverrides ?? {});
    if (
      !Object.keys(remote.headerThemeOverrides ?? {}).length &&
      hasHeaderOverrides(remote.headerConfig)
    ) {
      // Seamless legacy migration: carry pre-scope global header tweaks onto the active theme's profile
      saveHeaderPreferencesForTheme(rawRemoteTheme as UiThemeId, remote.headerConfig, {
        scope: "per-theme",
        syncServer: false
      });
    }
    const cleanGlobalLayout = applyServerLayoutPreferences(remote.layoutConfig ?? {});
    applyServerLayoutThemeOverrides(remote.layoutThemeOverrides ?? {});
    if (
      !Object.keys(remote.layoutThemeOverrides ?? {}).length &&
      hasLayoutOverrides(cleanGlobalLayout)
    ) {
      // Seamless legacy migration: carry pre-scope global layout tweaks onto the active theme's profile
      saveLayoutPreferencesForTheme(rawRemoteTheme as UiThemeId, cleanGlobalLayout, {
        scope: "per-theme",
        syncServer: false
      });
    }
    writeScopedStorage(storageKey, remote.themeMode);
    setThemeState(remote.themeMode);
    writeScopedStorage(uiStorageKey, rawRemoteTheme);
    setUiThemeState(nextUiTheme);
    setAppearanceReady(true);
  }, [storageKey, uiStorageKey]);

  useEffect(() => {
    mounted.current = true;
    hydrateCustomThemePlugins();
    void syncFromServer();
    const unsubRegistry = subscribeThemeRegistry(() => {
      setRegistryVersion((v) => v + 1);
      setUiThemeState((curr) => {
        const desired = desiredUiThemeRef.current;
        if (desired && desired !== curr && isValidUiTheme(desired)) {
          return desired;
        }
        return isValidUiTheme(curr) ? curr : DEFAULT_UI_THEME;
      });
    });
    const unsubResync = onAppearanceResync(() => {
      void syncFromServer();
    });
    return () => {
      mounted.current = false;
      unsubRegistry();
      unsubResync();
      unloadCustomThemePlugins();
    };
  }, [syncFromServer]);

  const allUiThemes = useMemo(() => {
    void registryVersion;
    return getAllUiThemes();
  }, [registryVersion]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => setSystemDark(mediaQuery.matches);
    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, []);

  const resolvedTheme = useMemo((): ResolvedTheme => {
    if (theme === "system") return systemDark ? "dark" : "light";
    return theme;
  }, [systemDark, theme]);

  const resolvedLayout = useMemo(() => {
    void registryVersion;
    return resolveEffectiveLayout(uiTheme, layoutPreferences);
  }, [uiTheme, layoutPreferences, registryVersion]);

  useLayoutEffect(() => {
    // Keep the initial neutral page until this instance's appearance is restored.
    if (!appearanceReady) return;
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(resolvedTheme);
    root.dataset.uiTheme = uiTheme;
    root.dataset.uiLayout = resolvedLayout.layoutMode;
    root.dataset.uiStatusbar = resolvedLayout.statusbarMode;
    root.dataset.uiHome = resolvedLayout.homeStyle;
    root.dataset.uiLogin = resolvedLayout.loginStyle;
    root.dataset.uiEmptyStage = resolvedLayout.emptyStageStyle;
    root.dataset.uiChat = resolvedLayout.chatStyle;
    root.dataset.uiSidebarSurface = resolvedLayout.sidebarSurface;
    root.dataset.uiSidebarDensity = resolvedLayout.sidebarDensity;
    root.dataset.uiHeaderSurface = resolvedLayout.headerSurface;
    root.dataset.uiWorkbenchSurface = resolvedLayout.workbenchSurface;
    root.dataset.uiWorkbenchTabs = resolvedLayout.workbenchTabStyle;
    root.dataset.uiWorkbenchDensity = resolvedLayout.workbenchDensity;
    root.dataset.uiChatWidth = resolvedLayout.chatWidth;
    root.dataset.uiComposerStyle = resolvedLayout.composerStyle;
    root.dataset.uiExecRail = resolvedLayout.execRailStyle;
    root.dataset.uiSettingsSurface = resolvedLayout.settingsSurface;
    root.dataset.uiDialSkin = resolvedLayout.dialSkin;
    root.dataset.uiAmbientScene = resolvedLayout.ambientScene;
    root.dataset.uiSceneIntensity = resolvedLayout.sceneIntensity;
    if (resolvedLayout.canvasBgMedia && resolvedLayout.canvasBgMedia !== "none") {
      root.dataset.uiBgMedia = "active";
    } else {
      delete root.dataset.uiBgMedia;
    }

    const regionPairs: Array<[string, string, string]> = [
      ["uiBgCanvas", "--omni-bg-canvas", resolvedLayout.canvasBg],
      ["uiBgSidebar", "--omni-bg-sidebar", resolvedLayout.sidebarBg],
      ["uiBgHeader", "--omni-bg-header", resolvedLayout.headerBg],
      ["uiBgWorkbench", "--omni-bg-workbench", resolvedLayout.workbenchBg],
      ["uiBgComposer", "--omni-bg-composer", resolvedLayout.composerBg]
    ];
    for (const [dataKey, cssVar, value] of regionPairs) {
      if (value === "theme-auto") {
        delete root.dataset[dataKey];
        root.style.removeProperty(cssVar);
      } else if (value === "studio-default") {
        root.dataset[dataKey] = "studio-default";
        root.style.removeProperty(cssVar);
      } else {
        root.dataset[dataKey] = "custom";
        root.style.setProperty(cssVar, value);
      }
    }
    const themeColor = resolveThemeColorMeta(uiTheme, resolvedTheme, resolvedLayout.canvasBg);
    syncDocumentThemeColor(themeColor, resolvedTheme);
    // Re-sync once after the 520ms View Transition animation finishes so iOS
    // WebKit's status-bar chrome always repaints cleanly.
    const resyncTimer = window.setTimeout(() => {
      syncDocumentThemeColor(themeColor, resolvedTheme);
    }, 560);
    return () => window.clearTimeout(resyncTimer);
  }, [appearanceReady, resolvedTheme, uiTheme, resolvedLayout]);

  const setTheme = useCallback(
    (next: Theme, origin?: ThemeTransitionOrigin) => {
      if (!mounted.current) return;
      writeScopedStorage(storageKey, next);
      void persistServerAppearance({ themeMode: next });
      runThemeTransition(() => setThemeState(next), origin);
    },
    [storageKey]
  );

  const setUiTheme = useCallback(
    (next: UiThemeId, origin?: ThemeTransitionOrigin) => {
      if (!mounted.current) return;
      desiredUiThemeRef.current = next;
      writeScopedStorage(uiStorageKey, next);
      void persistServerAppearance({ uiTheme: next });
      runThemeTransition(() => {
        setUiThemeState(next);
        setUiThemeSwitchVersion((version) => version + 1);
      }, origin);
    },
    [uiStorageKey]
  );

  const resetTheme = useCallback(() => {
    if (!mounted.current) return;
    desiredUiThemeRef.current = DEFAULT_UI_THEME;
    removeScopedStorage(storageKey);
    removeScopedStorage(uiStorageKey);
    void persistServerAppearance({ themeMode: DEFAULT_THEME, uiTheme: DEFAULT_UI_THEME });
    setThemeState(DEFAULT_THEME);
    setUiThemeState(DEFAULT_UI_THEME);
    setUiThemeSwitchVersion((version) => version + 1);
  }, [storageKey, uiStorageKey]);

  return (
    <ThemeContext
      value={{
        appearanceReady,
        uiThemeSwitchVersion,
        defaultTheme,
        resolvedTheme,
        resetTheme,
        theme,
        setTheme,
        uiTheme,
        setUiTheme,
        allUiThemes,
        resolvedLayout
      }}
    >
      {children}
    </ThemeContext>
  );
}

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within a ThemeProvider");
  return context;
};
