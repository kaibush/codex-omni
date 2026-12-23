/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/context/theme-provider";
import { LayoutCustomizerPanel } from "./LayoutCustomizerPanel";
import {
  DEFAULT_LAYOUT_PREFERENCES,
  loadLayoutPreferences,
  resetLayoutPreferences,
  resolveEffectiveLayout,
  resolveThemeDefaultLayout,
  saveLayoutPreferences
} from "./layout-config";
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
  resetLayoutPreferences(false);
  document.body.innerHTML = "";
  document.documentElement.className = "";
  for (const key of Object.keys(document.documentElement.dataset)) {
    delete document.documentElement.dataset[key];
  }
  localStorage.clear();
});

describe("unified theme layout engine (sidebar / header / workbench / chat)", () => {
  it("resolves theme-native layout surfaces and applies user overrides cleanly", () => {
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

  it("supports plugin-declared layoutConfig and live DOM dataset syncing via LayoutCustomizerPanel", () => {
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

    act(() => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <LayoutCustomizerPanel />
        </ThemeProvider>
      );
    });

    expect(document.documentElement.dataset.uiWorkbenchSurface).toBe("docked");

    const floatingBtn = host.querySelector(
      '[data-layout-option="workbenchSurface:floating"]'
    ) as HTMLButtonElement;
    expect(floatingBtn).toBeTruthy();
    act(() => {
      floatingBtn.click();
    });

    expect(loadLayoutPreferences().workbenchSurface).toBe("floating");
    expect(document.documentElement.dataset.uiWorkbenchSurface).toBe("floating");

    act(() => {
      saveLayoutPreferences({
        ...loadLayoutPreferences(),
        layoutMode: "topbar",
        workbenchTabStyle: "underline"
      });
    });
    expect(document.documentElement.dataset.uiLayout).toBe("topbar");
    expect(document.documentElement.dataset.uiWorkbenchTabs).toBe("underline");

    removeCustomThemePlugin("custom-cockpit-theme");
  });
});
