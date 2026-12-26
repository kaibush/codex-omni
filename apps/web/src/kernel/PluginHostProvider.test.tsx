/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OmniServices } from "@codex-omni/plugin-sdk";
import { PluginHostProvider, useOmniKernel } from "./PluginHostProvider";

vi.mock("@/lib/api", () => ({
  api: vi.fn(async () => ({ plugins: [] })),
  getCsrf: vi.fn(() => "")
}));

vi.mock("@/lib/realtime-ws", () => ({
  useRealtimeWs: () => ({
    addMessageListener: () => () => {}
  })
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    act(() => {
      root?.unmount();
    });
    root = null;
  }
  if (container) {
    container.remove();
    container = null;
  }
});

function KernelProbe() {
  const kernel = useOmniKernel();
  const hasTheme = Boolean(kernel?.getOptionalService(OmniServices.Theme));
  const sidebarDesc = kernel?.regions.resolveRegion("shell.sidebar");
  return (
    <div data-testid="probe">
      {hasTheme ? "theme-ok" : "theme-missing"}|{sidebarDesc?.regionId ?? "none"}
    </div>
  );
}

describe("PluginHostProvider", () => {
  it("mounts without throwing and registers builtin host regions and Theme service", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () => {
      root?.render(
        <PluginHostProvider>
          <KernelProbe />
        </PluginHostProvider>
      );
    });

    const probe = container.querySelector('[data-testid="probe"]');
    expect(probe?.textContent).toBe("theme-ok|shell.sidebar");
  });
});
