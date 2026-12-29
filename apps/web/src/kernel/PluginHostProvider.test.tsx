/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OmniServices } from "@codex-omni/plugin-sdk";
import { LOCAL_NODE_ID, setActiveNodeId } from "@/lib/node-scope";
import { PluginHostProvider, useOmniKernel, usePluginHost } from "./PluginHostProvider";

vi.mock("@/lib/api", () => ({
  nodeApi: vi.fn(async () => ({ plugins: [] })),
  getCsrf: vi.fn(() => "")
}));

vi.mock("@/lib/realtime-ws", () => ({
  useRealtimeWs: () => ({
    addOpenListener: () => () => {},
    addMessageListener: () => () => {}
  })
}));

let root: Root | null = null;
let container: HTMLDivElement | null = null;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
  setActiveNodeId(LOCAL_NODE_ID);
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

  it("waits for the initial plugin snapshot before showing the workspace", async () => {
    const { nodeApi } = await import("@/lib/api");
    let respond!: (data: { plugins: [] }) => void;
    vi.mocked(nodeApi).mockReturnValueOnce(new Promise((resolve) => { respond = resolve; }));
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(<PluginHostProvider><KernelProbe /></PluginHostProvider>);
    });
    expect(container.textContent).toContain("正在加载工作台");
    expect(container.querySelector('[data-testid="probe"]')).toBeNull();
    await act(async () => { respond({ plugins: [] }); });
    expect(container.textContent).toBe("theme-ok|shell.sidebar");
  });

  it("ignores a late plugin response from the previous node", async () => {
    const { nodeApi } = await import("@/lib/api");
    const { OmniPluginManifestSchema } = await import("@codex-omni/plugin-sdk");
    const { getUiThemeMeta, isValidUiTheme } = await import("@/themes/registry");
    const manifest = OmniPluginManifestSchema.parse({
      schemaVersion: 3,
      id: "test.late",
      name: "Late theme",
      version: "1.0.0",
      kind: "theme",
      author: "test",
      description: "Slow node",
      permissions: ["ui:theme"],
      contributes: {
        themes: [{
          id: "late-theme",
          name: "Late",
          preview: getUiThemeMeta("studio").preview,
          tokens: { light: { "--card": "red" } }
        }]
      }
    });
    const plugin = { manifest, id: manifest.id, enabled: true, sha256: "v1", settings: {} };
    let resolveRemote!: (data: { plugins: (typeof plugin)[] }) => void;
    vi.mocked(nodeApi).mockReturnValueOnce(new Promise((resolve) => {
      resolveRemote = resolve;
    }));
    setActiveNodeId("us");
    container = document.createElement("div");
    root = createRoot(container);
    await act(async () => {
      root!.render(<PluginHostProvider><KernelProbe /></PluginHostProvider>);
    });
    expect(nodeApi).toHaveBeenLastCalledWith("us", "/api/plugins");
    await act(async () => setActiveNodeId(LOCAL_NODE_ID));
    expect(nodeApi).toHaveBeenLastCalledWith(LOCAL_NODE_ID, "/api/plugins");
    expect(container.textContent).toBe("theme-ok|shell.sidebar");
    await act(async () => resolveRemote({ plugins: [plugin] }));
    expect(isValidUiTheme("late-theme")).toBe(false);
  });

  it("shows the workspace if the initial plugin request fails", async () => {
    const { nodeApi } = await import("@/lib/api");
    vi.mocked(nodeApi).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () => {
      root!.render(<PluginHostProvider><KernelProbe /></PluginHostProvider>);
    });
    expect(container.textContent).toBe("theme-ok|shell.sidebar");
    expect(warning).toHaveBeenCalled();
    warning.mockRestore();
  });
});

it("keeps unchanged themes mounted, reactivates disabled packages, and removes missing ones", async () => {
  const { nodeApi } = await import("@/lib/api");
  const { OmniPluginManifestSchema } = await import("@codex-omni/plugin-sdk");
  const { getUiThemeMeta, isValidUiTheme } = await import("@/themes/registry");
  const manifest = OmniPluginManifestSchema.parse({
    schemaVersion: 3, id: "test.pack", name: "Theme", version: "1.0.0", kind: "theme",
    author: "test", description: "Theme lifecycle", permissions: ["ui:theme"],
    contributes: { themes: [{ id: "test-pack", name: "Installed",
      preview: { ...getUiThemeMeta("studio").preview }, tokens: { light: { "--card": "red" } } }] }
  });
  const plugin = { manifest, id: manifest.id, enabled: true, sha256: "v1", settings: {} };
  const installed = vi.mocked(nodeApi);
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
