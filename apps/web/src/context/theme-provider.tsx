import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getCookie, removeCookie, setCookie } from "@/lib/cookies";
import {
  DEFAULT_UI_THEME,
  isValidUiTheme,
  runThemeTransition,
  UI_THEME_COOKIE_NAME,
  type ThemeTransitionOrigin,
  type UiThemeId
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
};

const initialState: ThemeProviderState = {
  defaultTheme: DEFAULT_THEME,
  resolvedTheme: "light",
  theme: DEFAULT_THEME,
  setTheme: () => null,
  resetTheme: () => null,
  uiTheme: DEFAULT_UI_THEME,
  setUiTheme: () => null
};

const ThemeContext = createContext<ThemeProviderState>(initialState);

function resolveThemeColorMeta(uiTheme: UiThemeId, resolved: ResolvedTheme): string {
  if (uiTheme === "cyber") return resolved === "dark" ? "#070b0f" : "#eef4f7";
  if (uiTheme === "aurora") return resolved === "dark" ? "#0b1120" : "#eef4ff";
  if (uiTheme === "zen") return resolved === "dark" ? "#151210" : "#f7f3eb";
  if (uiTheme === "dock") return resolved === "dark" ? "#120c24" : "#f6effa";
  if (uiTheme === "topbar") return resolved === "dark" ? "#0b0e17" : "#f4f6fb";
  if (uiTheme === "bento") return resolved === "dark" ? "#0e0a1a" : "#f5f3ff";
  return resolved === "dark" ? "#161618" : "#ffffff";
}

function readStoredUiTheme(key: string, fallback: UiThemeId): UiThemeId {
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
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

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
    root.classList.remove("light", "dark");
    root.classList.add(resolvedTheme);
    root.dataset.uiTheme = uiTheme;
    const metaThemeColor = document.querySelector("meta[name='theme-color']");
    if (metaThemeColor) {
      metaThemeColor.setAttribute("content", resolveThemeColorMeta(uiTheme, resolvedTheme));
    }
  }, [resolvedTheme, uiTheme]);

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
        setUiTheme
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
