/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { removeCookie } from "@/lib/cookies";
import { ThemeProvider } from "@/context/theme-provider";
import { ThemeGallery } from "./ThemeGallery";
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
  UI_THEME_CATEGORIES,
  UI_THEME_COOKIE_NAME,
  UI_THEMES
} from "./registry";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  resetAllCustomThemePlugins();
  document.body.innerHTML = "";
  document.body.style.backgroundColor = "";
  document.head.querySelectorAll("meta[name='theme-color']").forEach((n) => n.remove());
  document.documentElement.className = "";
  document.documentElement.style.backgroundColor = "";
  document.documentElement.style.colorScheme = "";
  delete document.documentElement.dataset.uiTheme;
  delete document.documentElement.dataset.uiLayout;
  delete document.documentElement.dataset.uiChat;
  removeCookie("vite-ui-theme");
  removeCookie(UI_THEME_COOKIE_NAME);
  localStorage.clear();
});

describe("multi-theme registry, plugin SDK & ThemeGallery", () => {
  it("validates theme ids and exposes metadata for all 30 built-in themes", () => {
    expect(UI_THEMES).toHaveLength(30);
    expect(UI_THEME_CATEGORIES.map((c) => c.id)).toEqual([
      "all",
      "spatial",
      "glass",
      "scifi",
      "avant",
      "minimal",
      "custom"
    ]);
    for (const meta of UI_THEMES) {
      expect(isValidUiTheme(meta.id)).toBe(true);
    }
    expect(isValidUiTheme("unknown")).toBe(false);
    expect(getUiThemeMeta("dock").layoutMode).toBe("dock");
    expect(getUiThemeMeta("topbar").layoutMode).toBe("topbar");
    expect(getUiThemeMeta("bento").layoutMode).toBe("right-rail");
    expect(getUiThemeMeta("matrix-core").layoutMode).toBe("command-split");
    expect(getUiThemeMeta("matrix-core").homeStyle).toBe("terminal-os");
    expect(getUiThemeMeta("matrix-core").chatStyle).toBe("terminal");
    expect(getUiThemeMeta("matrix-core").scene).toBe("matrix");
    expect(getUiThemeMeta("nordic-frost").layoutMode).toBe("zen-focus");
    expect(getUiThemeMeta("nordic-frost").homeStyle).toBe("canvas-spatial");
    expect(getUiThemeMeta("ink-shan").homeStyle).toBe("gallery-magazine");
    expect(getUiThemeMeta("ink-shan").scene).toBe("ink-wash");
    expect(getUiThemeMeta("warp-hyper").scene).toBe("warp-speed");

    const randomPick = pickRandomUiTheme("studio");
    expect(randomPick.id).not.toBe("studio");
    expect(isValidUiTheme(randomPick.id)).toBe(true);
  });

  it("supports third-party JSON theme plugin validation, registration, CSS injection, and removal", () => {
    const invalid = validateThemePlugin({ id: "studio", name: "Conflict" });
    expect(invalid.ok).toBe(false);

    const template = exportThemeAsPluginTemplate("matrix-core");
    expect(template.id).toBe("my-matrix-core");
    const installed = registerCustomThemePlugin({
      ...template,
      id: "community-neon-jade",
      name: "社区翡翠霓虹",
      enName: "Neon Jade",
      layoutMode: "command-split",
      homeStyle: "terminal-os",
      chatStyle: "terminal",
      scene: "fireflies"
    });
    expect(installed.ok).toBe(true);
    expect(isValidUiTheme("community-neon-jade")).toBe(true);
    expect(getAllUiThemes()).toHaveLength(31);
    const styleEl = document.head.querySelector(
      'style[data-omni-theme-plugin="community-neon-jade"]'
    );
    expect(styleEl?.textContent).toContain('html[data-ui-theme="community-neon-jade"]');

    removeCustomThemePlugin("community-neon-jade");
    expect(isValidUiTheme("community-neon-jade")).toBe(false);
    expect(
      document.head.querySelector('style[data-omni-theme-plugin="community-neon-jade"]')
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
    expect(host.querySelectorAll("[data-theme-card]").length).toBe(30);

    // Filter to scifi category and select matrix-core -> command-split + terminal chat
    const scifiTab = Array.from(host.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes("赛博科幻")
    ) as HTMLButtonElement;
    expect(scifiTab).toBeTruthy();
    act(() => {
      scifiTab.click();
    });
    const matrixCard = host.querySelector('[data-theme-card="matrix-core"]') as HTMLButtonElement;
    expect(matrixCard).toBeTruthy();
    act(() => {
      matrixCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("matrix-core");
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
    expect(metasAfterBrutalist[0]?.getAttribute("content")).toBe("#fff8d6");
    expect(metasAfterBrutalist[0]?.hasAttribute("media")).toBe(false);

    const cyberCard = host.querySelector('[data-theme-card="cyber"]') as HTMLButtonElement;
    act(() => {
      cyberCard.click();
    });

    const metasAfterCyber = document.head.querySelectorAll("meta[name='theme-color']");
    expect(metasAfterCyber).toHaveLength(1);
    expect(metasAfterCyber[0]?.getAttribute("content")).toBe("#ebf4f5");
    expect(document.documentElement.style.colorScheme).toBe("light");
  });
});
