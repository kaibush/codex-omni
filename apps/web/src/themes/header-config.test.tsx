/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { saveAppearanceScope } from "./appearance-sync";
import {
  applyServerHeaderPreferences,
  clearRegisteredHeaderWidgets,
  getRegisteredHeaderWidgets,
  loadHeaderPreferences,
  loadHeaderPreferencesForTheme,
  promoteThemeHeaderToGlobal,
  registerHeaderWidget,
  resetHeaderPreferences,
  resolveThemeDefaultHeaderPreset,
  saveHeaderPreferences,
  saveHeaderPreferencesForTheme
} from "./header-config";

import {
  clearInstalledPluginThemesInternal,
  setInstalledPluginThemeInternal
} from "./registry";

afterEach(() => {
  clearRegisteredHeaderWidgets();
  clearInstalledPluginThemesInternal();
  resetHeaderPreferences(false);
  localStorage.clear();
});

describe("pluggable header-config runtime engine", () => {
  it("resolves theme-aware default header presets cleanly", () => {
    setInstalledPluginThemeInternal({
      id: "matrix-core",
      name: "黑客矩阵",
      enName: "Matrix Core",
      badge: "已装插件",
      category: "scifi",
      layoutMode: "command-split",
      homeStyle: "terminal-os",
      chatStyle: "terminal",
      scene: "matrix",
      description: "Matrix plugin theme",
      layoutHint: "指令双栏",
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
      id: "nordic-frost",
      name: "北欧冰霜",
      enName: "Nordic Frost",
      badge: "已装插件",
      category: "glass",
      layoutMode: "zen-focus",
      homeStyle: "canvas-spatial",
      chatStyle: "editorial",
      scene: "shader-alpine-cathedral",
      description: "Nordic plugin theme",
      layoutHint: "禅意无框",
      themeColorLight: "#f4f8fc",
      themeColorDark: "#0b1320",
      preview: {
        canvas: "#f4f8fc",
        surface: "#fff",
        sidebar: "#eef4fa",
        accent: "#0ea5e9",
        accentSoft: "rgba(14,165,233,0.14)",
        text: "#0f172a",
        border: "rgba(14,165,233,0.2)"
      }
    });
    expect(resolveThemeDefaultHeaderPreset("matrix-core")).toBe("telemetry");
    expect(resolveThemeDefaultHeaderPreset("nordic-frost")).toBe("minimal");
    expect(resolveThemeDefaultHeaderPreset("studio")).toBe("strip");
  });

  it("isolates per-theme header overrides and supports global promotion", () => {
    saveHeaderPreferencesForTheme("chrono-studio", {
      preset: "minimal",
      mobileViewMode: "dropdown",
      livePulseMode: "always",
      widgets: { "host-metrics": false },
      customWidgetVisibility: {}
    });

    expect(loadHeaderPreferencesForTheme("chrono-studio").preset).toBe("minimal");
    expect(loadHeaderPreferencesForTheme("studio").preset).toBe("theme-auto");

    promoteThemeHeaderToGlobal("chrono-studio");
    expect(loadHeaderPreferencesForTheme("studio").preset).toBe("minimal");

    saveAppearanceScope("per-theme", false);
    expect(loadHeaderPreferencesForTheme("studio").preset).toBe("theme-auto");
    expect(loadHeaderPreferencesForTheme("chrono-studio").preset).toBe("minimal");
  });

  it("persists presets, mobile view mode, widget toggles, and supports custom third-party header widgets", () => {
    const unregister = registerHeaderWidget({
      id: "plugin-clock",
      label: "番茄钟插件",
      description: "第三方顶栏插件",
      position: "right",
      priority: 50,
      render: () => <span>25:00</span>
    });
    const unregisterHigh = registerHeaderWidget({
      id: "plugin-alert",
      label: "告警灯",
      position: "right",
      priority: 10,
      render: () => <span>!</span>
    });

    expect(getRegisteredHeaderWidgets().map((w) => w.id)).toEqual([
      "plugin-alert",
      "plugin-clock"
    ]);

    saveHeaderPreferences({
      preset: "minimal",
      mobileViewMode: "strip",
      livePulseMode: "always",
      widgets: { "host-metrics": false, "recent-sessions": true },
      customWidgetVisibility: { "plugin-clock": true }
    });

    const loaded = loadHeaderPreferences();
    expect(loaded.preset).toBe("minimal");
    expect(loaded.mobileViewMode).toBe("strip");
    expect(loaded.livePulseMode).toBe("always");
    expect(loaded.widgets["host-metrics"]).toBe(false);
    expect(loaded.widgets["recent-sessions"]).toBe(true);
    expect(loaded.customWidgetVisibility["plugin-clock"]).toBe(true);

    applyServerHeaderPreferences({
      preset: "adaptive",
      mobileViewMode: "dropdown",
      livePulseMode: "off",
      widgets: { "host-metrics": false },
      customWidgetVisibility: { "plugin-clock": false }
    });
    expect(loadHeaderPreferences()).toMatchObject({
      preset: "adaptive",
      mobileViewMode: "dropdown",
      livePulseMode: "off",
      widgets: { "host-metrics": false },
      customWidgetVisibility: { "plugin-clock": false }
    });

    unregister();
    unregisterHigh();
  });
});
