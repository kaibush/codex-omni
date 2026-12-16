import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getCookie, removeCookie, setCookie } from "@/lib/cookies";
import { hydrateCustomThemePlugins } from "@/themes/plugin-sdk";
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
const THEME_COOKIE_NAME = "vite-ui-theme";
const THEME_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

type ThemeProviderProps = {
  children: React.ReactNode;
  defaultTheme?: Theme;
  defaultUiTheme?: UiThemeId;
  storageKey?: string;
  uiStorageKey?: string;
};

type ThemeProviderState = {
  defaultTheme: Theme;
  resolvedTheme: ResolvedTheme;
  theme: Theme;
  setTheme: (theme: Theme, origin?: ThemeTransitionOrigin) => void;
  resetTheme: () => void;
  uiTheme: UiThemeId;
  setUiTheme: (uiTheme: UiThemeId, origin?: ThemeTransitionOrigin) => void;
  allUiThemes: UiThemeMeta[];
};

const initialState: ThemeProviderState = {
  defaultTheme: DEFAULT_THEME,
  resolvedTheme: "light",
  theme: DEFAULT_THEME,
  setTheme: () => null,
  resetTheme: () => null,
  uiTheme: DEFAULT_UI_THEME,
  setUiTheme: () => null,
  allUiThemes: getAllUiThemes()
};

const ThemeContext = createContext<ThemeProviderState>(initialState);

function resolveThemeColorMeta(uiTheme: UiThemeId, resolved: ResolvedTheme): string {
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

function readStoredUiTheme(key: string, fallback: UiThemeId): UiThemeId {
  // Ensure third-party custom theme plugins are hydrated before checking stored ID
  hydrateCustomThemePlugins();
  const fromCookie = getCookie(key);
  if (isValidUiTheme(fromCookie)) return fromCookie;
  try {
    const fromLocal = window.localStorage.getItem(key);
    if (isValidUiTheme(fromLocal)) return fromLocal;
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME,
  defaultUiTheme = DEFAULT_UI_THEME,
  storageKey = THEME_COOKIE_NAME,
  uiStorageKey = UI_THEME_COOKIE_NAME
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(
    () => (getCookie(storageKey) as Theme | undefined) || defaultTheme
  );
  const [uiTheme, setUiThemeState] = useState<UiThemeId>(() =>
    readStoredUiTheme(uiStorageKey, defaultUiTheme)
  );
  const [registryVersion, setRegistryVersion] = useState(0);
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  useEffect(() => {
    hydrateCustomThemePlugins();
    return subscribeThemeRegistry(() => {
      setRegistryVersion((v) => v + 1);
      setUiThemeState((curr) => (isValidUiTheme(curr) ? curr : DEFAULT_UI_THEME));
    });
  }, []);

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

  useEffect(() => {
    const root = window.document.documentElement;
    const meta = getUiThemeMeta(uiTheme);
    root.classList.remove("light", "dark");
    root.classList.add(resolvedTheme);
    root.dataset.uiTheme = uiTheme;
    root.dataset.uiLayout = meta.layoutMode;
    root.dataset.uiChat = meta.chatStyle;
    const themeColor = resolveThemeColorMeta(uiTheme, resolvedTheme);
    syncDocumentThemeColor(themeColor, resolvedTheme);
    // Re-sync once after the 520ms View Transition animation finishes so iOS
    // WebKit's status-bar chrome always repaints cleanly.
    const resyncTimer = window.setTimeout(() => {
      syncDocumentThemeColor(themeColor, resolvedTheme);
    }, 560);
    return () => window.clearTimeout(resyncTimer);
  }, [resolvedTheme, uiTheme, registryVersion]);

  const setTheme = useCallback(
    (next: Theme, origin?: ThemeTransitionOrigin) => {
      setCookie(storageKey, next, THEME_COOKIE_MAX_AGE);
      runThemeTransition(() => setThemeState(next), origin);
    },
    [storageKey]
  );

  const setUiTheme = useCallback(
    (next: UiThemeId, origin?: ThemeTransitionOrigin) => {
      setCookie(uiStorageKey, next, THEME_COOKIE_MAX_AGE);
      try {
        window.localStorage.setItem(uiStorageKey, next);
      } catch {
        // ignore storage errors
      }
      runThemeTransition(() => setUiThemeState(next), origin);
    },
    [uiStorageKey]
  );

  const resetTheme = useCallback(() => {
    removeCookie(storageKey);
    removeCookie(uiStorageKey);
    try {
      window.localStorage.removeItem(uiStorageKey);
    } catch {
      // ignore
    }
    setThemeState(DEFAULT_THEME);
    setUiThemeState(DEFAULT_UI_THEME);
  }, [storageKey, uiStorageKey]);

  return (
    <ThemeContext
      value={{
        defaultTheme,
        resolvedTheme,
        resetTheme,
        theme,
        setTheme,
        uiTheme,
        setUiTheme,
        allUiThemes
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
