/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OmniServices } from "@codex-omni/plugin-sdk";
import { PluginHostProvider, useOmniKernel, usePluginHost } from "./PluginHostProvider";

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

it("keeps unchanged themes mounted, reactivates disabled packages, and removes missing ones", async () => {
  const { api } = await import("@/lib/api");
  const { OmniPluginManifestSchema } = await import("@codex-omni/plugin-sdk");
  const { getUiThemeMeta, isValidUiTheme } = await import("@/themes/registry");
  const manifest = OmniPluginManifestSchema.parse({
    schemaVersion: 3, id: "test.pack", name: "Theme", version: "1.0.0", kind: "theme",
    author: "test", description: "Theme lifecycle", permissions: ["ui:theme"],
    contributes: { themes: [{ id: "test-pack", name: "Installed",
      preview: { ...getUiThemeMeta("studio").preview }, tokens: { light: { "--card": "red" } } }] }
  });
  const plugin = { manifest, id: manifest.id, enabled: true, sha256: "v1", settings: {} };
  const installed = vi.mocked(api);
  installed.mockResolvedValue({ plugins: [plugin] });
  let refresh!: () => Promise<void>;
  function Probe() {
    refresh = usePluginHost()!.refreshPlugins;
    return null;
  }
  container = document.createElement("div");
  root = createRoot(container);
  await act(async () => { root!.render(<PluginHostProvider><Probe /></PluginHostProvider>); });
  const style = () => document.querySelector('style[data-omni-pkg-theme="test-pack"]');
  const first = style();
  expect(first?.textContent).toContain("--card: red");
  await act(refresh);
  expect(style()).toBe(first);
  installed.mockResolvedValueOnce({ plugins: [{ ...plugin, enabled: false }] });
  await act(refresh);
  expect(style()).toBeNull();
  expect(isValidUiTheme("test-pack")).toBe(false);
  await act(refresh);
  expect(getUiThemeMeta("test-pack").sourcePluginId).toBe(plugin.id);
  installed.mockResolvedValue({ plugins: [] });
  await act(refresh);
  expect(style()).toBeNull();
  expect(isValidUiTheme("test-pack")).toBe(false);
});
