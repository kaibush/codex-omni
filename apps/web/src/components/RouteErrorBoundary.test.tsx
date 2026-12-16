/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isChunkLoadError, RouteErrorBoundary } from "./RouteErrorBoundary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function ThrowError({ error }: { error: Error }): never {
  throw error;
}

describe("isChunkLoadError", () => {
  it("detects common dynamic import and chunk load errors", () => {
    const chunkNamed = new Error("Loading chunk 42 failed.");
    chunkNamed.name = "ChunkLoadError";
    expect(isChunkLoadError(chunkNamed)).toBe(true);
    expect(
      isChunkLoadError(
        new Error("Failed to fetch dynamically imported module: https://example.com/assets/foo.js")
      )
    ).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isChunkLoadError(new Error("Unable to preload CSS for /assets/app.css"))).toBe(true);
  });

  it("ignores regular runtime errors", () => {
    expect(isChunkLoadError(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
  });
});

describe("RouteErrorBoundary", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
    vi.restoreAllMocks();
  });

  it("renders children when no error occurs", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <RouteErrorBoundary>
          <div>正常页面内容</div>
        </RouteErrorBoundary>
      );
    });

    expect(container.textContent).toContain("正常页面内容");
  });

  it("renders update recovery copy and triggers actions on chunk load errors", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const onReload = vi.fn();
    const onGoHome = vi.fn();

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <RouteErrorBoundary onReload={onReload} onGoHome={onGoHome}>
          <ThrowError
            error={new Error("Failed to fetch dynamically imported module: /assets/Workspace.js")}
          />
        </RouteErrorBoundary>
      );
    });

    expect(container.textContent).toContain(
      "检测到工作台已更新或页面资源加载失败，请刷新页面以加载最新版本"
    );
    expect(container.textContent).toContain("Failed to fetch dynamically imported module");

    const buttons = Array.from(container.querySelectorAll("button"));
    const reloadButton = buttons.find((btn) => btn.textContent?.includes("立即刷新"));
    const homeButton = buttons.find((btn) => btn.textContent?.includes("返回首页"));
    expect(reloadButton).toBeTruthy();
    expect(homeButton).toBeTruthy();

    act(() => {
      reloadButton?.click();
    });
    expect(onReload).toHaveBeenCalledTimes(1);

    act(() => {
      homeButton?.click();
    });
    expect(onGoHome).toHaveBeenCalledTimes(1);
  });

  it("renders generic error fallback for non-chunk render errors", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <RouteErrorBoundary>
          <ThrowError error={new Error("Unexpected render crash")} />
        </RouteErrorBoundary>
      );
    });

    expect(container.textContent).toContain("页面渲染出现异常");
    expect(container.textContent).not.toContain("检测到工作台已更新或页面资源加载失败");
    expect(container.textContent).toContain("Unexpected render crash");
    expect(container.textContent).toContain("立即刷新");
    expect(container.textContent).toContain("返回首页");
  });
});
