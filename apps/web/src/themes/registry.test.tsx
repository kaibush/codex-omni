/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { ThemeProvider } from "@/context/theme-provider";
import { ThemeGallery } from "./ThemeGallery";
import { getUiThemeMeta, isValidUiTheme, UI_THEMES } from "./registry";

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  document.documentElement.className = "";
  delete document.documentElement.dataset.uiTheme;
  localStorage.clear();
});

describe("multi-theme registry & ThemeGallery", () => {
  it("validates theme ids and exposes metadata for all 7 themes", () => {
    expect(UI_THEMES.map((t) => t.id)).toEqual([
      "studio",
      "dock",
      "topbar",
      "bento",
      "aurora",
      "cyber",
      "zen"
    ]);
    expect(isValidUiTheme("dock")).toBe(true);
    expect(isValidUiTheme("topbar")).toBe(true);
    expect(isValidUiTheme("bento")).toBe(true);
    expect(isValidUiTheme("aurora")).toBe(true);
    expect(isValidUiTheme("cyber")).toBe(true);
    expect(isValidUiTheme("zen")).toBe(true);
    expect(isValidUiTheme("unknown")).toBe(false);
    expect(getUiThemeMeta("dock").layoutMode).toBe("dock");
    expect(getUiThemeMeta("topbar").layoutMode).toBe("topbar");
    expect(getUiThemeMeta("bento").layoutMode).toBe("right-rail");
    expect(getUiThemeMeta("cyber").name).toBe("战术控制台");
  });

  it("switches uiTheme and colorMode interactively and syncs documentElement attributes", () => {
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
    expect(document.documentElement.classList.contains("light")).toBe(true);

    const auroraCard = host.querySelector('[data-theme-card="aurora"]') as HTMLButtonElement;
    expect(auroraCard).toBeTruthy();
    act(() => {
      auroraCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("aurora");
    expect(auroraCard.getAttribute("aria-pressed")).toBe("true");

    const darkRadio = Array.from(host.querySelectorAll('[role="radio"]')).find((el) =>
      el.textContent?.includes("深色")
    ) as HTMLButtonElement;
    expect(darkRadio).toBeTruthy();
    act(() => {
      darkRadio.click();
    });
    expect(document.documentElement.classList.contains("dark")).toBe(true);

    const cyberCard = host.querySelector('[data-theme-card="cyber"]') as HTMLButtonElement;
    act(() => {
      cyberCard.click();
    });
    expect(document.documentElement.dataset.uiTheme).toBe("cyber");
  });
});
