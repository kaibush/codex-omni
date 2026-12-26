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

afterEach(() => {
  clearRegisteredHeaderWidgets();
  resetHeaderPreferences(false);
  localStorage.clear();
});

describe("pluggable header-config runtime engine", () => {
  it("resolves theme-aware default header presets cleanly", () => {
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
      render: () => <span>25:00</span>
    });

    expect(getRegisteredHeaderWidgets().some((w) => w.id === "plugin-clock")).toBe(true);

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
  });
});
