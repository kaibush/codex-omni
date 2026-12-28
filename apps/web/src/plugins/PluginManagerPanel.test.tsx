/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ThemeGallery } from "@/themes/ThemeGallery";

it("shows the full Studio catalog in appearance settings and installs from the selected category", async () => {
  const packages = [
    ["theme", "主题示例"],
    ["ui-region", "最近对话增强"],
    ["workbench", "会话雷达"],
    ["fullstack", "全栈示例"]
  ].map(([kind, name]) => ({
    id: kind,
    kind,
    name,
    description: name,
    overrides: [],
    downloadUrl: "/api/registry/" + kind
  }));
  const requests = vi.fn(async (url: string, _options?: RequestInit) =>
    Response.json(url.endsWith("/packages") ? { packages } : { plugins: [] })
  );
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", requests);
  const priorRegistry = localStorage.getItem("codex-omni:plugin-registry-url");
  localStorage.setItem("codex-omni:plugin-registry-url", "https://studio.example.test");
  const host = document.createElement("div");
  const root = createRoot(host);
  const click = async (label: string) => {
    const button = Array.from(host.querySelectorAll<HTMLButtonElement>("section button")).find(
      (el) => el.textContent?.startsWith(label)
    );
    expect(button).toBeDefined();
    await act(async () => button!.click());
  };
  try {
    await act(async () => root.render(<ThemeGallery defaultPluginStudioOpen />));
    expect(host.querySelectorAll("article")).toHaveLength(4);
    await click("界面增强");
    expect(host.querySelectorAll("article")).toHaveLength(1);
    expect(host.querySelector("article")?.textContent).toContain("最近对话增强");
    await click("工作台");
    expect(host.querySelector("article")?.textContent).toContain("会话雷达");
    await click("安装");
    const post = requests.mock.calls.find(([url]) => url.endsWith("/install-from-registry"));
    expect(JSON.parse(String(post?.[1]?.body))).toMatchObject({
      url: "https://studio.example.test/api/registry/workbench"
    });
  } finally {
    act(() => root.unmount());
    if (priorRegistry === null) localStorage.removeItem("codex-omni:plugin-registry-url");
    else localStorage.setItem("codex-omni:plugin-registry-url", priorRegistry);
    vi.unstubAllGlobals();
  }
});

it("works with local packages when no external Studio or registry is configured", async () => {
  const priorRegistry = localStorage.getItem("codex-omni:plugin-registry-url");
  localStorage.setItem("codex-omni:plugin-registry-url", "");
  const requests = vi.fn(async (_url: string) => Response.json({ plugins: [] }));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", requests);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<ThemeGallery defaultPluginStudioOpen />));
    expect(host.textContent).toContain("填写 Studio 插件市场地址后同步，或上传本地扩展包");
    expect(host.querySelector('a[target="_blank"]')).toBeNull();
    expect(requests.mock.calls.length).toBeGreaterThan(0);
    expect(requests.mock.calls.every(([url]) => url.startsWith("/api/"))).toBe(true);
  } finally {
    act(() => root.unmount());
    if (priorRegistry === null) localStorage.removeItem("codex-omni:plugin-registry-url");
    else localStorage.setItem("codex-omni:plugin-registry-url", priorRegistry);
    vi.unstubAllGlobals();
  }
});
