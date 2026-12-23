/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeProvider } from "@/context/theme-provider";
import { ThemeGallery } from "./ThemeGallery";
import {
  resolveAppearanceScope,
  scopedAppearanceStorageKey
} from "./appearance-sync";
import {
  exportThemeAsPluginTemplate,
  registerCustomThemePlugin,
  removeCustomThemePlugin,
  resetAllCustomThemePlugins,
  validateThemePlugin
} from "./plugin-sdk";
import {
  getAllUiThemes,
  getUiThemeMeta,
  isValidUiTheme,
  pickRandomUiTheme,
  resolveUiThemeId,
  UI_THEME_CATEGORIES,
  UI_THEMES
} from "./registry";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  vi.restoreAllMocks();
  resetAllCustomThemePlugins(false);
  document.body.innerHTML = "";
  document.body.style.backgroundColor = "";
  document.head.querySelectorAll("meta[name='theme-color']").forEach((n) => n.remove());
  document.documentElement.className = "";
  document.documentElement.style.backgroundColor = "";
  document.documentElement.style.colorScheme = "";
  delete document.documentElement.dataset.uiTheme;
  delete document.documentElement.dataset.uiLayout;
  delete document.documentElement.dataset.uiChat;
  localStorage.clear();
});

describe("curated theme registry, legacy migration, plugin SDK & ThemeGallery", () => {
  it("validates the 8 curated flagship themes and maps retired legacy theme ids smoothly", () => {
    expect(UI_THEMES).toHaveLength(8);
    expect(UI_THEME_CATEGORIES.map((c) => c.id)).toEqual([
      "all",
      "minimal",
      "editorial",
      "spatial",
      "custom"
    ]);
    for (const meta of UI_THEMES) {
      expect(isValidUiTheme(meta.id)).toBe(true);
    }
    expect(isValidUiTheme("unknown")).toBe(false);
    expect(getUiThemeMeta("studio").layoutMode).toBe("left-rail");
    expect(getUiThemeMeta("cool-mist").chatStyle).toBe("editorial");
    expect(getUiThemeMeta("instrument").layoutMode).toBe("command-split");
    expect(getUiThemeMeta("instrument").homeStyle).toBe("terminal-os");
    expect(getUiThemeMeta("instrument").chatStyle).toBe("terminal");
    expect(getUiThemeMeta("zen").chatStyle).toBe("magazine");
    expect(getUiThemeMeta("dock").layoutMode).toBe("dock");
    expect(getUiThemeMeta("brutalist").layoutMode).toBe("topbar");
    expect(getUiThemeMeta("cosmos").layoutMode).toBe("right-rail");
    expect(getUiThemeMeta("obsidian-gold").scene).toBe("obsidian-gold");

    // Legacy IDs migrate smoothly to closest curated flagship suite
    expect(resolveUiThemeId("aurora")).toBe("dock");
    expect(resolveUiThemeId("matrix-core")).toBe("instrument");
    expect(resolveUiThemeId("warp-hyper")).toBe("cosmos");
    expect(resolveUiThemeId("ink-shan")).toBe("zen");
    expect(resolveUiThemeId("vaporwave")).toBe("dock");
    expect(resolveUiThemeId("swiss-print")).toBe("brutalist");
    expect(resolveUiThemeId("nonexistent")).toBe("studio");

    const randomPick = pickRandomUiTheme("studio");
    expect(randomPick.id).not.toBe("studio");
    expect(isValidUiTheme(randomPick.id)).toBe(true);
  });

  it("supports third-party JSON theme plugin validation, registration, CSS injection, and removal", () => {
    const invalid = validateThemePlugin({ id: "studio", name: "Conflict" });
    expect(invalid.ok).toBe(false);

    const template = exportThemeAsPluginTemplate("instrument");
    expect(template.id).toBe("my-instrument");
    const installed = registerCustomThemePlugin({
      ...template,
      id: "community-slate-jade",
      name: "社区石青",
      enName: "Slate Jade",
      layoutMode: "command-split",
      homeStyle: "terminal-os",
      chatStyle: "terminal",
      scene: "fireflies"
    });
    expect(installed.ok).toBe(true);
    expect(isValidUiTheme("community-slate-jade")).toBe(true);
    expect(getAllUiThemes()).toHaveLength(9);
    const styleEl = document.head.querySelector(
      'style[data-omni-theme-plugin="community-slate-jade"]'
    );
    expect(styleEl?.textContent).toContain('html[data-ui-theme="community-slate-jade"]');

    removeCustomThemePlugin("community-slate-jade");
    expect(isValidUiTheme("community-slate-jade")).toBe(false);
    expect(
      document.head.querySelector('style[data-omni-theme-plugin="community-slate-jade"]')
    ).toBeNull();
  });

  it("switches uiTheme, categories, and colorMode interactively and syncs documentElement attributes", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <ThemeGallery />
        </ThemeProvider>
      );
    });

    expect(document.documentElement.dataset.uiTheme).toBe("studio");
    expect(document.documentElement.dataset.uiLayout).toBe("left-rail");
    expect(document.documentElement.dataset.uiChat).toBe("editorial");
    expect(host.querySelectorAll("[data-theme-card]").length).toBe(8);

    const editorialTab = Array.from(host.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes("仪器与阅读")
    ) as HTMLButtonElement;
    expect(editorialTab).toBeTruthy();
    act(() => {
      editorialTab.click();
    });
    const instrumentCard = host.querySelector('[data-theme-card="instrument"]') as HTMLButtonElement;
    expect(instrumentCard).toBeTruthy();
    act(() => {
      instrumentCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("instrument");
    expect(document.documentElement.dataset.uiLayout).toBe("command-split");
    expect(document.documentElement.dataset.uiChat).toBe("terminal");
  });

  it("replaces conflicting media theme-color meta tags cleanly when switching themes", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const lightMeta = document.createElement("meta");
    lightMeta.name = "theme-color";
    lightMeta.content = "#ffffff";
    lightMeta.media = "(prefers-color-scheme: light)";
    const darkMeta = document.createElement("meta");
    darkMeta.name = "theme-color";
    darkMeta.content = "#0b0b0d";
    darkMeta.media = "(prefers-color-scheme: dark)";
    document.head.append(lightMeta, darkMeta);

    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="brutalist">
          <ThemeGallery />
        </ThemeProvider>
      );
    });

    const metasAfterBrutalist = document.head.querySelectorAll("meta[name='theme-color']");
    expect(metasAfterBrutalist).toHaveLength(1);
    expect(metasAfterBrutalist[0]?.getAttribute("content")).toBe("#f4f1e6");
    expect(metasAfterBrutalist[0]?.hasAttribute("media")).toBe(false);

    const coolMistCard = host.querySelector('[data-theme-card="cool-mist"]') as HTMLButtonElement;
    act(() => {
      coolMistCard.click();
    });

    const metasAfterCoolMist = document.head.querySelectorAll("meta[name='theme-color']");
    expect(metasAfterCoolMist).toHaveLength(1);
    expect(metasAfterCoolMist[0]?.getAttribute("content")).toBe("#0d1e3d");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });

  it("isolates sub-path storage keys (/ca vs /us), migrates legacy server theme, and syncs /api/appearance", async () => {
    expect(resolveAppearanceScope("/ca")).toBe("ca");
    expect(resolveAppearanceScope("/ca/projects/abc")).toBe("ca");
    expect(resolveAppearanceScope("/us/settings")).toBe("us");
    expect(resolveAppearanceScope("/")).toBe("root");
    expect(resolveAppearanceScope("/projects/abc")).toBe("root");
    expect(scopedAppearanceStorageKey("codex-omni-ui-theme", "/ca")).not.toBe(
      scopedAppearanceStorageKey("codex-omni-ui-theme", "/us")
    );

    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/appearance" && (!init?.method || init.method === "GET")) {
        return new Response(
          JSON.stringify({
            themeMode: "dark",
            uiTheme: "warp-hyper",
            headerConfig: {
              preset: "telemetry",
              mobileViewMode: "strip",
              livePulseMode: "always",
              widgets: {},
              customWidgetVisibility: {}
            },
            customThemePlugins: []
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "content-type": "application/json" }
      });
    });

    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    await act(async () => {
      root!.render(
        <ThemeProvider defaultTheme="light" defaultUiTheme="studio">
          <ThemeGallery />
        </ThemeProvider>
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    // Legacy "warp-hyper" from server migrates cleanly to "cosmos"
    expect(document.documentElement.dataset.uiTheme).toBe("cosmos");
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    const zenCard = host.querySelector('[data-theme-card="zen"]') as HTMLButtonElement;
    await act(async () => {
      zenCard.click();
      await Promise.resolve();
    });

    const putCall = fetchMock.mock.calls.find(
      ([url, init]) => url === "/api/appearance" && init?.method === "PUT"
    );
    expect(putCall).toBeTruthy();
    expect(JSON.parse(String(putCall?.[1]?.body))).toEqual({ uiTheme: "zen" });
  });
});
