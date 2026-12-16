/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/context/theme-provider";
import { ThemeGallery } from "./ThemeGallery";
import {
  getUiThemeMeta,
  isValidUiTheme,
  pickRandomUiTheme,
  UI_THEME_CATEGORIES,
  UI_THEMES
} from "./registry";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  document.documentElement.className = "";
  delete document.documentElement.dataset.uiTheme;
  delete document.documentElement.dataset.uiLayout;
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
});
