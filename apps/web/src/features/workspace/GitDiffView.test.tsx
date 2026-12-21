/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GitDiffView } from "./GitDiffView";

vi.mock("@/lib/api", () => ({
  api: vi.fn(() => Promise.resolve({}))
}));

vi.mock("@/context/theme-provider", () => ({
  useTheme: () => ({ resolvedTheme: "light" })
}));

vi.mock("@git-diff-view/react", () => ({
  DiffModeEnum: { SplitGitHub: 1, Unified: 2 },
  DiffView: ({
    diffViewWrap,
    diffViewMode
  }: {
    diffViewWrap?: boolean;
    diffViewMode?: number;
  }) => (
    <div
      data-testid="mock-diff-view"
      data-wrap={String(Boolean(diffViewWrap))}
      data-mode={String(diffViewMode ?? "")}
    />
  )
}));

const sampleDiff = [
  "diff --git a/src/demo.ts b/src/demo.ts",
  "--- a/src/demo.ts",
  "+++ b/src/demo.ts",
  "@@ -1,2 +1,2 @@",
  "-const a = 1;",
  "+const a = 2;"
].join("\n");

let root: Root | undefined;

afterEach(() => {
  act(() => root?.unmount());
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("GitDiffView toolbar", () => {
  it("toggles diff line wrapping from toolbar button", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      })
    });
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(<GitDiffView path="src/demo.ts" diff={sampleDiff} />);
    });

    const wrapBtn = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("换行")
    );
    expect(wrapBtn).toBeTruthy();
    expect(wrapBtn!.getAttribute("aria-pressed")).toBe("false");
    expect(host.querySelector('[data-testid="mock-diff-view"]')?.getAttribute("data-wrap")).toBe(
      "false"
    );

    act(() => {
      wrapBtn!.click();
    });

    expect(wrapBtn!.getAttribute("aria-pressed")).toBe("true");
    expect(host.querySelector('[data-testid="mock-diff-view"]')?.getAttribute("data-wrap")).toBe(
      "true"
    );
  });

  it("persists split/unified diff mode choice across remounts", () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      })
    });
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);

    act(() => {
      root!.render(<GitDiffView path="src/demo.ts" diff={sampleDiff} />);
    });

    const unifiedBtn = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("统一")
    );
    expect(unifiedBtn).toBeTruthy();

    act(() => {
      unifiedBtn!.click();
    });
    expect(host.querySelector('[data-testid="mock-diff-view"]')?.getAttribute("data-mode")).toBe(
      "2"
    );

    // Remount a fresh instance and verify the unified preference is remembered.
    act(() => {
      root!.unmount();
    });
    root = createRoot(host);
    act(() => {
      root!.render(<GitDiffView path="src/other.ts" diff={sampleDiff} />);
    });
    expect(host.querySelector('[data-testid="mock-diff-view"]')?.getAttribute("data-mode")).toBe(
      "2"
    );
  });
});
