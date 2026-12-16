/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { removeCookie } from "@/lib/cookies";
import { ThemeProvider } from "@/context/theme-provider";
import { ThemeGallery } from "./ThemeGallery";
import {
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
  document.body.innerHTML = "";
  document.body.style.backgroundColor = "";
  document.head.querySelectorAll("meta[name='theme-color']").forEach((n) => n.remove());
  document.documentElement.className = "";
  document.documentElement.style.backgroundColor = "";
  document.documentElement.style.colorScheme = "";
  delete document.documentElement.dataset.uiTheme;
  delete document.documentElement.dataset.uiLayout;
  removeCookie("vite-ui-theme");
  removeCookie(UI_THEME_COOKIE_NAME);
  localStorage.clear();
});

describe("multi-theme registry & ThemeGallery", () => {
  it("validates theme ids and exposes metadata for all 20 themes", () => {
    expect(UI_THEMES).toHaveLength(20);
    expect(UI_THEMES.map((t) => t.id)).toEqual([
      "studio",
      "dock",
      "topbar",
      "bento",
      "aurora",
      "cyber",
      "zen",
      "brutalist",
      "clay",
      "vaporwave",
      "crt-amber",
      "obsidian-gold",
      "neon-tokyo",
      "cosmos",
      "liquid-prism",
      "matcha",
      "sakura",
      "ocean",
      "swiss-print",
      "solar"
    ]);
    expect(UI_THEME_CATEGORIES.map((c) => c.id)).toEqual([
      "all",
      "spatial",
      "glass",
      "scifi",
      "avant",
      "minimal"
    ]);
    for (const meta of UI_THEMES) {
      expect(isValidUiTheme(meta.id)).toBe(true);
    }
    expect(isValidUiTheme("unknown")).toBe(false);
    expect(getUiThemeMeta("dock").layoutMode).toBe("dock");
    expect(getUiThemeMeta("topbar").layoutMode).toBe("topbar");
    expect(getUiThemeMeta("bento").layoutMode).toBe("right-rail");
    expect(getUiThemeMeta("brutalist").homeStyle).toBe("brutalist");
    expect(getUiThemeMeta("cosmos").homeStyle).toBe("cosmos");
    expect(getUiThemeMeta("cyber").name).toBe("战术控制台");

    const randomPick = pickRandomUiTheme("studio");
    expect(randomPick.id).not.toBe("studio");
    expect(isValidUiTheme(randomPick.id)).toBe(true);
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
    expect(document.documentElement.classList.contains("light")).toBe(true);
    expect(host.querySelectorAll("[data-theme-card]").length).toBe(20);

    // Filter to avant-garde category
    const avantTab = Array.from(host.querySelectorAll('[role="tab"]')).find((el) =>
      el.textContent?.includes("先锋艺术")
    ) as HTMLButtonElement;
    expect(avantTab).toBeTruthy();
    act(() => {
      avantTab.click();
    });
    expect(host.querySelector('[data-theme-card="brutalist"]')).toBeTruthy();
    expect(host.querySelector('[data-theme-card="studio"]')).toBeNull();

    // Select brutalist -> topbar layout
    const brutalistCard = host.querySelector('[data-theme-card="brutalist"]') as HTMLButtonElement;
    act(() => {
      brutalistCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("brutalist");
    expect(document.documentElement.dataset.uiLayout).toBe("topbar");
    expect(brutalistCard.getAttribute("aria-pressed")).toBe("true");

    // Switch color mode to dark
    const darkRadio = Array.from(host.querySelectorAll('[role="radio"]')).find((el) =>
      el.textContent?.includes("深色")
    ) as HTMLButtonElement;
    expect(darkRadio).toBeTruthy();
    act(() => {
      darkRadio.click();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    // Select obsidian-gold -> right-rail layout
    const goldCard = host.querySelector('[data-theme-card="obsidian-gold"]') as HTMLButtonElement;
    act(() => {
      goldCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("obsidian-gold");
    expect(document.documentElement.dataset.uiLayout).toBe("right-rail");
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

    // Switch from brutalist (yellow) to cyber (cool mint)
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
