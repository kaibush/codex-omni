/** @vitest-environment jsdom */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { OmniPluginManifestSchema } from "@codex-omni/plugin-sdk";
import { clearInstalledPluginThemesInternal, getUiThemeMeta } from "@/themes/registry";
import { App } from "./App";

vi.mock("@/components/ui/sonner", () => ({ Toaster: () => null }));
vi.mock("@/lib/branding", () => ({ useBrandIcon: () => {} }));
vi.mock("@/lib/visora", () => ({ syncVisoraUser: vi.fn() }));
vi.mock("@/features/auth/Login", () => ({ Login: () => <div>登录表单</div> }));
vi.mock("@/features/workspace/Workspace", () => ({ Workspace: () => <div>已进入工作台</div> }));
vi.mock("@/lib/realtime-ws", () => ({
  RealtimeWsProvider: ({ children }: { children: ReactNode }) => children,
  useRealtimeWs: () => ({ addMessageListener: () => () => {}, addOpenListener: () => () => {} })
}));
vi.mock("@/features/workspace/SystemSettingsPage", () => ({ SystemSettingsPage: () => null }));
vi.mock("@/features/workspace/SystemUpdateDialog", () => ({ SystemUpdateDialog: () => null }));
let root: Root;
let container: HTMLDivElement;
let client: QueryClient;
afterEach(() => {
  act(() => root?.unmount());
  client?.clear();
  container?.remove();
  clearInstalledPluginThemesInternal();
  localStorage.clear();
  vi.unstubAllGlobals();
});
async function renderFailure(status?: number) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (!status) throw new TypeError("Failed to fetch");
      return new Response(
        JSON.stringify({ error: status === 401 ? "Session expired" : "Unavailable" }),
        { status }
      );
    })
  );
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  root.render(
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  );
}
it.each([undefined, 503])(
  "offers reconnection instead of login on connection failure (%s)",
  async (status) => {
    await renderFailure(status);
    await vi.waitFor(() => expect(container.textContent).toContain("重新连接"));
    expect(container.textContent).not.toContain("登录表单");
    expect(fetch).toHaveBeenCalledTimes(3);
  }
);
it("shows login without retries for an expired session", async () => {
  await renderFailure(401);
  await vi.waitFor(() => expect(container.textContent).toContain("登录表单"));
  expect(vi.mocked(fetch).mock.calls.filter(([url]) => url === "/api/auth/session")).toHaveLength(1);
});

it("shows the workspace with its saved theme only after appearance and plugin startup finish", async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  let respondAppearance!: (response: Response) => void;
  let respondPlugins!: (response: Response) => void;
  const appearance = new Promise<Response>((resolve) => { respondAppearance = resolve; });
  const plugins = new Promise<Response>((resolve) => { respondPlugins = resolve; });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url === "/api/appearance") return appearance.then((response) => response.clone());
    if (url === "/api/plugins") return plugins;
    return Response.json({ csrfToken: "test", user: { id: "test", username: "test" } });
  }));
  document.documentElement.dataset.uiTheme = "studio";
  localStorage.setItem("codex-omni-ui-theme::root", "stale-green-theme");
  client = new QueryClient();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <BrowserRouter><App /></BrowserRouter>
      </QueryClientProvider>
    );
  });
  expect(container.textContent).toContain("正在加载工作台");
  expect(document.documentElement.dataset.uiTheme).toBe("studio");
  await act(async () => { respondAppearance(Response.json({ themeMode: "light", uiTheme: "startup-theme" })); });
  await vi.waitFor(() => expect(fetch).toHaveBeenCalledWith("/api/plugins", expect.anything()));
  expect(container.textContent).not.toContain("已进入工作台");

  const manifest = OmniPluginManifestSchema.parse({
    schemaVersion: 3, id: "startup.pack", name: "Startup", version: "1.0.0", kind: "theme",
    author: "test", description: "Startup theme", permissions: ["ui:theme"],
    contributes: { themes: [{ id: "startup-theme", name: "启动主题", preview: getUiThemeMeta("studio").preview,
      tokens: { light: { "--background": "#f4f5f7" } } }] }
  });
  await act(async () => {
    respondPlugins(Response.json({ plugins: [{
      id: manifest.id, manifest, enabled: true, sha256: "v1", settings: {},
      entryUrl: null, assetBaseUrl: "/api/plugins/startup.pack/assets"
    }] }));
  });
  await vi.waitFor(() => expect(container.textContent).toContain("已进入工作台"));
  expect(document.documentElement.dataset.uiTheme).toBe("startup-theme");
  expect(document.querySelector('style[data-omni-pkg-theme="startup-theme"]')?.textContent).toContain("--background: #f4f5f7");
  expect(container.textContent).not.toContain("启动主题");
});
