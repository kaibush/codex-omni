/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/context/theme-provider";
import { saveAppearanceScope } from "./appearance-sync";
import {
  DEFAULT_LAYOUT_PREFERENCES,
  loadLayoutPreferences,
  loadLayoutPreferencesForTheme,
  promoteThemeLayoutToGlobal,
  resetLayoutPreferences,
  resetLayoutPreferencesForTheme,
  resolveEffectiveLayout,
  resolveThemeDefaultLayout,
  saveLayoutPreferences,
  saveLayoutPreferencesForTheme
} from "./layout-config";
import {
  clearInstalledPluginThemesInternal,
  setInstalledPluginThemeInternal
} from "./registry";
import {
  exportThemeAsPluginTemplate,
  registerCustomThemePlugin,
  removeCustomThemePlugin,
  resetAllCustomThemePlugins
} from "./plugin-sdk";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  resetAllCustomThemePlugins(false);
  clearInstalledPluginThemesInternal();
  resetLayoutPreferences(false);
  document.body.innerHTML = "";
  document.documentElement.className = "";
  for (const key of Object.keys(document.documentElement.dataset)) {
    delete document.documentElement.dataset[key];
  }
  localStorage.clear();
});

describe("unified theme layout engine (sidebar / header / workbench / chat)", () => {
  it("resolves theme-native layout surfaces for installed plugin themes and applies user overrides cleanly", () => {
    setInstalledPluginThemeInternal({
      id: "brutalist",
      name: "粗野先锋",
      enName: "Neo-Brutal",
      badge: "已装插件",
      category: "avant",
      layoutMode: "topbar",
      homeStyle: "brutalist",
      chatStyle: "brutal-zine",
      scene: "none",
      description: "Brutalist plugin theme",
      layoutHint: "顶栏",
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
      id: "dock",
      name: "浮岛桌面 OS",
      enName: "Dock OS",
      badge: "已装插件",
      category: "spatial",
      layoutMode: "dock",
      homeStyle: "dock",
      chatStyle: "messenger",
      scene: "shader-silk-mesh",
      description: "Dock plugin theme",
      layoutHint: "底部 Dock",
      themeColorLight: "#f4f6fb",
      themeColorDark: "#0b1020",
      preview: {
        canvas: "#f4f6fb",
        surface: "#fff",
        sidebar: "#fff",
        accent: "#6366f1",
        accentSoft: "#eef",
        text: "#111",
        border: "#ddd"
      }
    });

    const brutalDefault = resolveThemeDefaultLayout("brutalist");
    expect(brutalDefault.layoutMode).toBe("topbar");
    expect(brutalDefault.workbenchSurface).toBe("brutal");
    expect(brutalDefault.workbenchTabStyle).toBe("segmented");

    const dockDefault = resolveThemeDefaultLayout("dock");
    expect(dockDefault.headerSurface).toBe("floating-glass");
    expect(dockDefault.workbenchSurface).toBe("glass");

    const overridden = resolveEffectiveLayout("studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      layoutMode: "dock",
      sidebarSurface: "contrast-dark",
      workbenchSurface: "floating",
      workbenchTabStyle: "underline",
      chatWidth: "wide",
      composerStyle: "sharp"
    });
    expect(overridden).toMatchObject({
      layoutMode: "dock",
      sidebarSurface: "contrast-dark",
      workbenchSurface: "floating",
      workbenchTabStyle: "underline",
      chatWidth: "wide",
      composerStyle: "sharp"
    });
  });

  it("isolates per-theme overrides by default and supports global lock + promotion", () => {
    // Default scope is per-theme: tweaking chrono-studio must NOT bleed into studio
    saveLayoutPreferencesForTheme("chrono-studio", {
      ...DEFAULT_LAYOUT_PREFERENCES,
      ambientScene: "shader-rain-bokeh",
      sidebarSurface: "glass",
      execRailStyle: "glass-pill"
    });

    expect(loadLayoutPreferencesForTheme("chrono-studio")).toMatchObject({
      ambientScene: "shader-rain-bokeh",
      sidebarSurface: "glass",
      execRailStyle: "glass-pill"
    });
    expect(loadLayoutPreferencesForTheme("studio").ambientScene).toBe("theme-auto");
    expect(loadLayoutPreferencesForTheme("studio").sidebarSurface).toBe("theme-auto");

    // Promote chrono-studio's tweaks to global lock -> applies to every theme
    promoteThemeLayoutToGlobal("chrono-studio");
    expect(loadLayoutPreferencesForTheme("studio").ambientScene).toBe("shader-rain-bokeh");
    expect(loadLayoutPreferencesForTheme("brutalist").sidebarSurface).toBe("glass");

    // Switch back to per-theme -> studio is clean again, chrono-studio keeps its own tweaks
    saveAppearanceScope("per-theme", false);
    expect(loadLayoutPreferencesForTheme("studio").ambientScene).toBe("theme-auto");
    expect(loadLayoutPreferencesForTheme("chrono-studio").ambientScene).toBe("shader-rain-bokeh");

    // Resetting chrono-studio only resets chrono-studio
    resetLayoutPreferencesForTheme("chrono-studio", "per-theme", false);
    expect(loadLayoutPreferencesForTheme("chrono-studio").ambientScene).toBe("theme-auto");
  });

  it("supports plugin-declared layoutConfig and live DOM dataset syncing across scopes", async () => {
    const template = exportThemeAsPluginTemplate("studio");
    const installed = registerCustomThemePlugin({
      ...template,
      id: "custom-cockpit-theme",
      name: "定制驾驶舱",
      enName: "Custom Cockpit",
      layoutConfig: {
        sidebarSurface: "contrast-dark",
        headerSurface: "bordered",
        workbenchSurface: "console",
        workbenchTabStyle: "underline",
        chatWidth: "wide",
        composerStyle: "sharp"
      }
    });
    expect(installed.ok).toBe(true);

    const pluginLayout = resolveThemeDefaultLayout("custom-cockpit-theme");
    expect(pluginLayout).toMatchObject({
      sidebarSurface: "contrast-dark",
      headerSurface: "bordered",
      workbenchSurface: "console",
      workbenchTabStyle: "underline",
      chatWidth: "wide",
      composerStyle: "sharp"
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
    });

    expect(document.documentElement.dataset.uiWorkbenchSurface).toBe("docked");

    // Per-theme live DOM sync
    act(() => {
      saveLayoutPreferencesForTheme("studio", {
        ...DEFAULT_LAYOUT_PREFERENCES,
        workbenchSurface: "floating",
        layoutMode: "topbar",
        workbenchTabStyle: "underline"
      });
    });

    expect(document.documentElement.dataset.uiWorkbenchSurface).toBe("floating");
    expect(document.documentElement.dataset.uiLayout).toBe("topbar");
    expect(document.documentElement.dataset.uiWorkbenchTabs).toBe("underline");

    // Global lock live DOM sync
    act(() => {
      saveAppearanceScope("global", false);
      saveLayoutPreferences({
        ...loadLayoutPreferences(),
        workbenchSurface: "console",
        layoutMode: "dock",
        workbenchTabStyle: "segmented"
      });
    });

    expect(loadLayoutPreferences().workbenchSurface).toBe("console");
    expect(document.documentElement.dataset.uiWorkbenchSurface).toBe("console");
    expect(document.documentElement.dataset.uiLayout).toBe("dock");
    expect(document.documentElement.dataset.uiWorkbenchTabs).toBe("segmented");

    act(() => removeCustomThemePlugin("custom-cockpit-theme"));
  });
});
