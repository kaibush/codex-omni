import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { nodeApiUrl, appBasePath } from "@/lib/deployment";
import { getActiveNodeId, isRemoteNodeId } from "@/lib/node-scope";

export type AppearanceScopeMode = "per-theme" | "global";

export type ServerHeaderConfigPayload = {
  preset: "theme-auto" | "strip" | "adaptive" | "minimal" | "telemetry";
  mobileViewMode: "auto" | "strip" | "dropdown";
  livePulseMode: "auto" | "active-only" | "always" | "off";
  widgets: Record<string, boolean>;
  customWidgetVisibility: Record<string, boolean>;
};

export type ServerAppearancePayload = {
  themeMode: "light" | "dark" | "system";
  uiTheme: string;
  appearanceScope?: AppearanceScopeMode | undefined;
  headerConfig: ServerHeaderConfigPayload;
  layoutConfig?: Record<string, unknown> | undefined;
  layoutThemeOverrides?: Record<string, Record<string, unknown>> | undefined;
  headerThemeOverrides?: Record<string, ServerHeaderConfigPayload> | undefined;
  customThemePlugins: Array<Record<string, unknown>>;
};

export type ServerAppearancePatch = Partial<ServerAppearancePayload>;

const KNOWN_SPA_ROOT_SEGMENTS = new Set(["nodes", "hub", "projects", "settings", "desktop", "extensions", "login", "api", "assets"]);
const APPEARANCE_RESYNC_EVENT = "omni:appearance-resync";
const APPEARANCE_SCOPE_CHANGE_EVENT = "omni:appearance-scope-change";
export const APPEARANCE_SCOPE_STORAGE_KEY = "codex-omni-appearance-scope-v1";

/**
 * Computes a sub-path scope key so multiple instances reverse-proxied under
 * the same domain (e.g. `https://example.com/first` vs `/second`) never share
 * browser localStorage caches or bleed themes across nodes.
 */
export function resolveAppearanceScope(pathname?: string): string {
  if (pathname === undefined) {
    const base = appBasePath();
    if (base) return encodeURIComponent(base.slice(1));
  }
  const path =
    pathname ?? (typeof window !== "undefined" ? window.location.pathname : "/");
  const firstSegment = path.split("/").filter(Boolean)[0]?.toLowerCase() ?? "";
  if (!firstSegment || KNOWN_SPA_ROOT_SEGMENTS.has(firstSegment)) {
    return "root";
  }
  return firstSegment.replace(/[^a-z0-9_-]/g, "").slice(0, 32) || "root";
}

export function scopedAppearanceStorageKey(baseKey: string, pathname?: string): string {
  const key = `${baseKey}::${resolveAppearanceScope(pathname)}`;
  const nodeId = getActiveNodeId();
  return isRemoteNodeId(nodeId) ? `${key}::node:${encodeURIComponent(nodeId)}` : key;
}

export function readScopedStorage(baseKey: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(scopedAppearanceStorageKey(baseKey));
  } catch {
    return null;
  }
}

export function writeScopedStorage(baseKey: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(scopedAppearanceStorageKey(baseKey), value);
  } catch {
    // ignore storage errors
  }
}

export function removeScopedStorage(baseKey: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(scopedAppearanceStorageKey(baseKey));
  } catch {
    // ignore storage errors
  }
}

export function loadAppearanceScope(): AppearanceScopeMode {
  const raw = readScopedStorage(APPEARANCE_SCOPE_STORAGE_KEY);
  return raw === "global" ? "global" : "per-theme";
}

export function saveAppearanceScope(
  next: AppearanceScopeMode,
  syncServer = true
): AppearanceScopeMode {
  const clean: AppearanceScopeMode = next === "global" ? "global" : "per-theme";
  writeScopedStorage(APPEARANCE_SCOPE_STORAGE_KEY, clean);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(APPEARANCE_SCOPE_CHANGE_EVENT));
    if (syncServer) {
      void persistServerAppearance({ appearanceScope: clean });
    }
  }
  return clean;
}

export function applyServerAppearanceScope(raw: unknown): AppearanceScopeMode {
  const next: AppearanceScopeMode = raw === "global" ? "global" : "per-theme";
  return saveAppearanceScope(next, false);
}

export function subscribeAppearanceScope(listener: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(APPEARANCE_SCOPE_CHANGE_EVENT, listener);
  return () => window.removeEventListener(APPEARANCE_SCOPE_CHANGE_EVENT, listener);
}

export function useAppearanceScope() {
  const [scope, setScopeState] = useState<AppearanceScopeMode>(loadAppearanceScope);

  useEffect(() => subscribeAppearanceScope(() => setScopeState(loadAppearanceScope())), []);

  const setScope = useCallback((next: AppearanceScopeMode) => {
    setScopeState(saveAppearanceScope(next, true));
  }, []);

  return { scope, setScope };
}

/**
 * Fetches this instance's persisted appearance settings from its own SQLite DB.
 * Returns null gracefully in offline / test environments without a backend.
 */
export async function fetchServerAppearance(): Promise<ServerAppearancePayload | null> {
  if (typeof window === "undefined" || typeof fetch !== "function") return null;
  try {
    const response = await fetch(nodeApiUrl("/api/appearance"), {
      credentials: "same-origin",
      cache: "no-store"
    });
    if (!response.ok) return null;
    const data = (await response.json()) as Partial<ServerAppearancePayload>;
    if (!data || typeof data !== "object") return null;
    return {
      themeMode:
        data.themeMode === "light" || data.themeMode === "dark" || data.themeMode === "system"
          ? data.themeMode
          : "system",
      uiTheme: typeof data.uiTheme === "string" && data.uiTheme.trim() ? data.uiTheme : "studio",
      appearanceScope:
        data.appearanceScope === "global" || data.appearanceScope === "per-theme"
          ? data.appearanceScope
          : "per-theme",
      headerConfig:
        data.headerConfig && typeof data.headerConfig === "object"
          ? data.headerConfig
          : {
              preset: "theme-auto",
              mobileViewMode: "auto",
              livePulseMode: "auto",
              widgets: {},
              customWidgetVisibility: {}
            },
      layoutConfig:
        data.layoutConfig && typeof data.layoutConfig === "object" && !Array.isArray(data.layoutConfig)
          ? (data.layoutConfig as Record<string, unknown>)
          : undefined,
      layoutThemeOverrides:
        data.layoutThemeOverrides &&
        typeof data.layoutThemeOverrides === "object" &&
        !Array.isArray(data.layoutThemeOverrides)
          ? (data.layoutThemeOverrides as Record<string, Record<string, unknown>>)
          : undefined,
      headerThemeOverrides:
        data.headerThemeOverrides &&
        typeof data.headerThemeOverrides === "object" &&
        !Array.isArray(data.headerThemeOverrides)
          ? (data.headerThemeOverrides as Record<string, ServerHeaderConfigPayload>)
          : undefined,
      customThemePlugins: Array.isArray(data.customThemePlugins) ? data.customThemePlugins : []
    };
  } catch {
    return null;
  }
}

/**
 * Persists a partial appearance patch into the current instance's SQLite DB.
 * Silently ignores 401 when switching themes on the unauthenticated Login page.
 */
export async function persistServerAppearance(patch: ServerAppearancePatch): Promise<void> {
  if (typeof window === "undefined" || typeof fetch !== "function") return;
  try {
    await api<ServerAppearancePayload>("/api/appearance", {
      method: "PUT",
      body: JSON.stringify(patch)
    });
  } catch {
    // Ignore unauthenticated / offline errors so UI remains responsive
  }
}

export function requestAppearanceResync(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(APPEARANCE_RESYNC_EVENT));
}

export function onAppearanceResync(handler: () => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(APPEARANCE_RESYNC_EVENT, handler);
  return () => window.removeEventListener(APPEARANCE_RESYNC_EVENT, handler);
}
