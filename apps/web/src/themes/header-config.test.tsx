/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/context/theme-provider";
import { HeaderCustomizerDialog } from "./HeaderCustomizerDialog";
import {
  applyServerHeaderPreferences,
  clearRegisteredHeaderWidgets,
  loadHeaderPreferences,
  registerHeaderWidget,
  resetHeaderPreferences,
  resolveThemeDefaultHeaderPreset,
  saveHeaderPreferences
} from "./header-config";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  clearRegisteredHeaderWidgets();
  resetHeaderPreferences(false);
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("pluggable header-config engine & HeaderCustomizerDialog", () => {
  it("resolves theme-aware default header presets cleanly", () => {
    expect(resolveThemeDefaultHeaderPreset("instrument")).toBe("telemetry");
    expect(resolveThemeDefaultHeaderPreset("matrix-core")).toBe("telemetry");
    expect(resolveThemeDefaultHeaderPreset("zen")).toBe("minimal");
    expect(resolveThemeDefaultHeaderPreset("studio")).toBe("strip");
  });

  it("persists presets, mobile view mode, widget toggles, and supports custom third-party header widgets", () => {
    const unregister = registerHeaderWidget({
      id: "plugin-clock",
      label: "番茄钟插件",
      description: "第三方顶栏插件",
      position: "right",
      render: () => <span>25:00</span>
    });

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

    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <HeaderCustomizerDialog open onOpenChange={() => undefined} />
        </ThemeProvider>
      );
    });

    expect(document.body.textContent).toContain("番茄钟插件");
    expect(document.body.textContent).toContain("第三方插件");

    const telemetryBtn = document.body.querySelector(
      '[data-header-preset="telemetry"]'
    ) as HTMLButtonElement;
    expect(telemetryBtn).toBeTruthy();
    act(() => {
      telemetryBtn.click();
    });
    expect(loadHeaderPreferences().preset).toBe("telemetry");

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
