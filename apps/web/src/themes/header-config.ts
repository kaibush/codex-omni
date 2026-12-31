import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  loadAppearanceScope,
  persistServerAppearance,
  readScopedStorage,
  saveAppearanceScope,
  subscribeAppearanceScope,
  writeScopedStorage,
  type AppearanceScopeMode,
  type ServerHeaderConfigPayload
} from "./appearance-sync";
import { getUiThemeMeta, subscribeThemeRegistry, type UiThemeId } from "./registry";

export type HeaderWidgetId =
  | "view-switcher"
  | "live-pulse"
  | "recent-sessions"
  | "terminal-processes"
  | "agent-team"
  | "host-metrics"
  | "theme-studio";

export type ConcreteHeaderPresetId = "strip" | "adaptive" | "minimal" | "telemetry";
export type HeaderPresetId = "theme-auto" | ConcreteHeaderPresetId;
export type MobileViewSwitchMode = "auto" | "strip" | "dropdown";
export type LivePulseDisplayMode = "auto" | "active-only" | "always" | "off";

export type HeaderPreferences = {
  preset: HeaderPresetId;
  mobileViewMode: MobileViewSwitchMode;
  livePulseMode: LivePulseDisplayMode;
  widgets: Partial<Record<HeaderWidgetId, boolean>>;
  customWidgetVisibility: Record<string, boolean>;
};

export type CustomHeaderWidget = {
  id: string;
  label: string;
  description?: string | undefined;
  position?: "right" | "strip" | undefined;
  /** Lower values render earlier in the slot group (default 100). */
  priority?: number | undefined;
  defaultEnabled?: boolean | undefined;
  render: (context: { uiTheme: UiThemeId; activeRunsCount: number }) => ReactNode;
};

export type HeaderPresetMeta = {
  id: HeaderPresetId;
  name: string;
  badge: string;
  description: string;
};

export const HEADER_PRESETS: readonly HeaderPresetMeta[] = [
  {
    id: "theme-auto",
    name: "跟随主题推荐",
    badge: "智能",
    description: "按当前主题风格自动匹配顶栏形态（极客主题偏监控、禅意主题偏极简）"
  },
  {
    id: "strip",
    name: "高效直达",
    badge: "效率",
    description: "手机端次行平铺视图页签实现一步直达，常驻运行态脉冲与最近对话，隐藏硬件监控"
  },
  {
    id: "adaptive",
    name: "经典自适应",
    badge: "均衡",
    description: "桌面三段均衡排布；手机端首行专注标题阅读、次行收纳节点与带文字视图切换，有任务时点亮脉冲"
  },
  {
    id: "minimal",
    name: "极简聚焦",
    badge: "纯净",
    description: "极致单行留白、最大化阅读区，隐藏次要按钮与监控条，仅在后台有任务运行时浮现轻脉冲"
  },
  {
    id: "telemetry",
    name: "极客监控",
    badge: "全量",
    description: "运维座舱形态，常驻运行态脉冲、终端进程数、工作台入口、一步视图条与宿主机资源状态"
  }
];

export const BUILTIN_HEADER_WIDGETS: ReadonlyArray<{
  id: HeaderWidgetId;
  label: string;
  description: string;
}> = [
  {
    id: "view-switcher",
    label: "工作区视图切换",
    description: "对话 / 终端对话 / 文件 / Git / 虚拟桌面快速切换"
  },
  {
    id: "live-pulse",
    label: "灵动运行态脉冲",
    description: "聚合显示活跃 AI 会话、子代理与后台终端进程，一键直达运行中心"
  },
  {
    id: "recent-sessions",
    label: "最近对话速切",
    description: "顶栏常驻最近对话图标，手机端也不再藏进更多菜单"
  },
  {
    id: "terminal-processes",
    label: "终端进程管理",
    description: "显示宿主机存活终端进程数量并可一键管理"
  },
  {
    id: "agent-team",
    label: "子代理与实时工作台",
    description: "查看当前会话派生的多智能体协作状态"
  },
  {
    id: "host-metrics",
    label: "宿主机资源状态",
    description: "实时显示宿主机 CPU / 内存 / 磁盘使用率"
  },
  {
    id: "theme-studio",
    label: "主题工坊与插件入口",
    description: "一键呼出 30+ 主题画廊与第三方 JSON 插件创作面板"
  }
];

type PresetDefaults = {
  mobileViewMode: Exclude<MobileViewSwitchMode, "auto">;
  livePulseMode: Exclude<LivePulseDisplayMode, "auto">;
  widgets: Record<HeaderWidgetId, boolean>;
};

const PRESET_DEFAULTS: Record<ConcreteHeaderPresetId, PresetDefaults> = {
  strip: {
    mobileViewMode: "strip",
    livePulseMode: "always",
    widgets: {
      "view-switcher": true,
      "live-pulse": true,
      "recent-sessions": true,
      "terminal-processes": false,
      "agent-team": false,
      "host-metrics": false,
      "theme-studio": true
    }
  },
  adaptive: {
    mobileViewMode: "dropdown",
    livePulseMode: "active-only",
    widgets: {
      "view-switcher": true,
      "live-pulse": true,
      "recent-sessions": true,
      "terminal-processes": false,
      "agent-team": true,
      "host-metrics": false,
      "theme-studio": true
    }
  },
  minimal: {
    mobileViewMode: "dropdown",
    livePulseMode: "active-only",
    widgets: {
      "view-switcher": true,
      "live-pulse": true,
      "recent-sessions": false,
      "terminal-processes": false,
      "agent-team": false,
      "host-metrics": false,
      "theme-studio": true
    }
  },
  telemetry: {
    mobileViewMode: "strip",
    livePulseMode: "always",
    widgets: {
      "view-switcher": true,
      "live-pulse": true,
      "recent-sessions": true,
      "terminal-processes": true,
      "agent-team": true,
      "host-metrics": true,
      "theme-studio": true
    }
  }
};

export const HEADER_CONFIG_STORAGE_KEY = "codex-omni-header-config-v1";
export const HEADER_THEME_OVERRIDES_STORAGE_KEY = "codex-omni-header-theme-overrides-v1";

export const DEFAULT_HEADER_PREFERENCES: HeaderPreferences = {
  preset: "theme-auto",
  mobileViewMode: "auto",
  livePulseMode: "auto",
  widgets: {},
  customWidgetVisibility: {}
};

const CUSTOM_HEADER_WIDGETS = new Map<string, CustomHeaderWidget>();
const LISTENERS = new Set<() => void>();

function notifyListeners(): void {
  LISTENERS.forEach((fn) => fn());
}

export function subscribeHeaderConfig(listener: () => void): () => void {
  LISTENERS.add(listener);
  return () => LISTENERS.delete(listener);
}

/**
 * Plugin API: Allows third-party plugins to register custom header widgets cleanly.
 */
export function registerHeaderWidget(widget: CustomHeaderWidget): () => void {
  CUSTOM_HEADER_WIDGETS.set(widget.id, widget);
  notifyListeners();
  return () => {
    CUSTOM_HEADER_WIDGETS.delete(widget.id);
    notifyListeners();
  };
}

export function getRegisteredHeaderWidgets(): CustomHeaderWidget[] {
  return Array.from(CUSTOM_HEADER_WIDGETS.values()).sort(
    (a, b) => (a.priority ?? 100) - (b.priority ?? 100)
  );
}

export function clearRegisteredHeaderWidgets(): void {
  if (CUSTOM_HEADER_WIDGETS.size > 0) {
    CUSTOM_HEADER_WIDGETS.clear();
    notifyListeners();
  }
}

export function resolveThemeDefaultHeaderPreset(uiTheme: UiThemeId): ConcreteHeaderPresetId {
  const meta = getUiThemeMeta(uiTheme);
  if (meta.headerPreset) return meta.headerPreset;
  if (meta.layoutMode === "zen-focus") return "minimal";
  if (meta.layoutMode === "command-split" || meta.chatStyle === "terminal" || meta.chatStyle === "cyber-hud") {
    return "telemetry";
  }
  return "strip";
}

function normalizeHeaderPreferences(parsed: Partial<HeaderPreferences>): HeaderPreferences {
  return {
    preset:
      parsed.preset &&
      ["theme-auto", "strip", "adaptive", "minimal", "telemetry"].includes(parsed.preset)
        ? parsed.preset
        : "theme-auto",
    mobileViewMode:
      parsed.mobileViewMode && ["auto", "strip", "dropdown"].includes(parsed.mobileViewMode)
        ? parsed.mobileViewMode
        : "auto",
    livePulseMode:
      parsed.livePulseMode &&
      ["auto", "active-only", "always", "off"].includes(parsed.livePulseMode)
        ? parsed.livePulseMode
        : "auto",
    widgets:
      parsed.widgets && typeof parsed.widgets === "object" ? { ...parsed.widgets } : {},
    customWidgetVisibility:
      parsed.customWidgetVisibility && typeof parsed.customWidgetVisibility === "object"
        ? { ...parsed.customWidgetVisibility }
        : {}
  };
}

export function hasHeaderOverrides(prefs: HeaderPreferences): boolean {
  return (
    prefs.preset !== "theme-auto" ||
    prefs.mobileViewMode !== "auto" ||
    prefs.livePulseMode !== "auto" ||
    Object.keys(prefs.widgets).length > 0 ||
    Object.keys(prefs.customWidgetVisibility).length > 0
  );
}

function toServerHeaderPayload(normalized: HeaderPreferences): ServerHeaderConfigPayload {
  return {
    preset: normalized.preset,
    mobileViewMode: normalized.mobileViewMode,
    livePulseMode: normalized.livePulseMode,
    widgets: normalized.widgets as Record<string, boolean>,
    customWidgetVisibility: normalized.customWidgetVisibility
  };
}

export function loadHeaderPreferences(): HeaderPreferences {
  if (typeof window === "undefined") return { ...DEFAULT_HEADER_PREFERENCES };
  try {
    const raw = readScopedStorage(HEADER_CONFIG_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_HEADER_PREFERENCES };
    return normalizeHeaderPreferences(JSON.parse(raw) as Partial<HeaderPreferences>);
  } catch {
    return { ...DEFAULT_HEADER_PREFERENCES };
  }
}

export function loadHeaderThemeOverrides(): Record<string, HeaderPreferences> {
  if (typeof window === "undefined") return {};
  try {
    const raw = readScopedStorage(HEADER_THEME_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, HeaderPreferences> = {};
    for (const [themeId, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (themeId.trim() && entry && typeof entry === "object") {
        const clean = normalizeHeaderPreferences(entry as Partial<HeaderPreferences>);
        if (hasHeaderOverrides(clean)) {
          out[themeId.trim()] = clean;
        }
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveHeaderPreferences(next: HeaderPreferences, syncServer = true): void {
  const normalized = normalizeHeaderPreferences(next);
  writeScopedStorage(HEADER_CONFIG_STORAGE_KEY, JSON.stringify(normalized));
  if (syncServer) {
    void persistServerAppearance({
      headerConfig: toServerHeaderPayload(normalized)
    });
  }
  notifyListeners();
}

export function saveHeaderThemeOverrides(
  overrides: Record<string, HeaderPreferences>,
  syncServer = true
): Record<string, HeaderPreferences> {
  const cleanMap: Record<string, HeaderPreferences> = {};
  const serverMap: Record<string, ServerHeaderConfigPayload> = {};
  for (const [themeId, entry] of Object.entries(overrides)) {
    const key = themeId.trim();
    if (!key) continue;
    const clean = normalizeHeaderPreferences(entry);
    if (hasHeaderOverrides(clean)) {
      cleanMap[key] = clean;
      serverMap[key] = toServerHeaderPayload(clean);
    }
  }
  writeScopedStorage(HEADER_THEME_OVERRIDES_STORAGE_KEY, JSON.stringify(cleanMap));
  if (syncServer) {
    void persistServerAppearance({ headerThemeOverrides: serverMap });
  }
  notifyListeners();
  return cleanMap;
}

export function loadHeaderPreferencesForTheme(
  uiTheme: UiThemeId,
  scope: AppearanceScopeMode = loadAppearanceScope()
): HeaderPreferences {
  if (scope === "global") {
    return loadHeaderPreferences();
  }
  const overrides = loadHeaderThemeOverrides();
  return overrides[uiTheme]
    ? normalizeHeaderPreferences(overrides[uiTheme])
    : normalizeHeaderPreferences(getUiThemeMeta(uiTheme).headerConfig ?? {});
}

export function saveHeaderPreferencesForTheme(
  uiTheme: UiThemeId,
  next: HeaderPreferences,
  options?: { scope?: AppearanceScopeMode; syncServer?: boolean }
): void {
  const scope = options?.scope ?? loadAppearanceScope();
  const syncServer = options?.syncServer ?? true;
  if (scope === "global") {
    saveHeaderPreferences(next, syncServer);
    return;
  }
  const clean = normalizeHeaderPreferences(next);
  const overrides = loadHeaderThemeOverrides();
  if (hasHeaderOverrides(clean)) {
    overrides[uiTheme] = clean;
  } else {
    delete overrides[uiTheme];
  }
  saveHeaderThemeOverrides(overrides, syncServer);
}

export function resetHeaderPreferencesForTheme(
  uiTheme: UiThemeId,
  scope: AppearanceScopeMode = loadAppearanceScope(),
  syncServer = true
): void {
  if (scope === "global") {
    resetHeaderPreferences(syncServer);
    return;
  }
  const overrides = loadHeaderThemeOverrides();
  delete overrides[uiTheme];
  saveHeaderThemeOverrides(overrides, syncServer);
}

export function promoteThemeHeaderToGlobal(uiTheme: UiThemeId): void {
  const current = loadHeaderPreferencesForTheme(uiTheme, "per-theme");
  saveHeaderPreferences(current, true);
  saveAppearanceScope("global", true);
}

export function applyServerHeaderPreferences(raw: Partial<HeaderPreferences>): void {
  saveHeaderPreferences(normalizeHeaderPreferences(raw), false);
}

export function applyServerHeaderThemeOverrides(raw: unknown): void {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    saveHeaderThemeOverrides({}, false);
    return;
  }
  const next: Record<string, HeaderPreferences> = {};
  for (const [themeId, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (themeId.trim() && entry && typeof entry === "object") {
      next[themeId.trim()] = normalizeHeaderPreferences(entry as Partial<HeaderPreferences>);
    }
  }
  saveHeaderThemeOverrides(next, false);
}

export function resetHeaderPreferences(syncServer = true): void {
  saveHeaderPreferences(
    { ...DEFAULT_HEADER_PREFERENCES, widgets: {}, customWidgetVisibility: {} },
    syncServer
  );
}

export function useResolvedHeaderConfig(uiTheme: UiThemeId) {
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    const unsubHeader = subscribeHeaderConfig(bump);
    const unsubRegistry = subscribeThemeRegistry(bump);
    const unsubScope = subscribeAppearanceScope(bump);
    return () => {
      unsubHeader();
      unsubRegistry();
      unsubScope();
    };
  }, []);

  const scope = useMemo(() => {
    void version;
    return loadAppearanceScope();
  }, [version]);

  const prefs = useMemo(() => {
    void version;
    return loadHeaderPreferencesForTheme(uiTheme, scope);
  }, [uiTheme, scope, version]);

  const customWidgets = useMemo(() => {
    void version;
    return getRegisteredHeaderWidgets();
  }, [version]);

  const effectivePreset: ConcreteHeaderPresetId =
    prefs.preset === "theme-auto" ? resolveThemeDefaultHeaderPreset(uiTheme) : prefs.preset;

  const defaults = PRESET_DEFAULTS[effectivePreset];

  const resolvedMobileViewMode: Exclude<MobileViewSwitchMode, "auto"> =
    prefs.mobileViewMode === "auto" ? defaults.mobileViewMode : prefs.mobileViewMode;

  const resolvedLivePulseMode: Exclude<LivePulseDisplayMode, "auto"> =
    prefs.livePulseMode === "auto" ? defaults.livePulseMode : prefs.livePulseMode;

  const isWidgetVisible = useCallback(
    (id: HeaderWidgetId): boolean => {
      if (typeof prefs.widgets[id] === "boolean") return prefs.widgets[id];
      return defaults.widgets[id];
    },
    [defaults.widgets, prefs.widgets]
  );

  const isCustomWidgetVisible = useCallback(
    (widget: CustomHeaderWidget): boolean => {
      if (typeof prefs.customWidgetVisibility[widget.id] === "boolean") {
        return prefs.customWidgetVisibility[widget.id]!;
      }
      return widget.defaultEnabled ?? true;
    },
    [prefs.customWidgetVisibility]
  );

  const updatePrefs = useCallback(
    (updater: (curr: HeaderPreferences) => HeaderPreferences) => {
      const activeScope = loadAppearanceScope();
      const next = updater(loadHeaderPreferencesForTheme(uiTheme, activeScope));
      saveHeaderPreferencesForTheme(uiTheme, next, { scope: activeScope });
    },
    [uiTheme]
  );

  const resetToThemeAuto = useCallback(() => {
    resetHeaderPreferencesForTheme(uiTheme, loadAppearanceScope(), true);
  }, [uiTheme]);

  const setScope = useCallback((next: AppearanceScopeMode) => {
    saveAppearanceScope(next, true);
  }, []);

  const promoteToGlobal = useCallback(() => {
    promoteThemeHeaderToGlobal(uiTheme);
  }, [uiTheme]);

  return {
    prefs,
    scope,
    setScope,
    promoteToGlobal,
    hasCustomOverrides: hasHeaderOverrides(prefs),
    effectivePreset,
    mobileViewMode: resolvedMobileViewMode,
    livePulseMode: resolvedLivePulseMode,
    isWidgetVisible,
    isCustomWidgetVisible,
    customWidgets,
    updatePrefs,
    resetToThemeAuto
  };
}
