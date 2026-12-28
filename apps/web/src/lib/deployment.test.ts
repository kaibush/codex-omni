/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { appApiPathname, appApiUrl, appBasePath, appHomeUrl, appStorageKey } from "./deployment";
import { chatLinkResource } from "@/features/workspace/chat-preview";
import { api, desktopWsUrl, terminalChatWsUrl, terminalWsUrl, wsUrl } from "./api";
import { resolveAppearanceScope } from "@/themes/appearance-sync";
import indexHtml from "../../index.html?raw";

afterEach(() => {
  document.head.innerHTML = "";
  document.documentElement.classList.remove("light", "dark");
  localStorage.clear();
  vi.unstubAllGlobals();
});

describe("runtime deployment paths", () => {
  it.each(["", "/team/first", "/team/second"])("loads the %s theme before React mounts", (base) => {
    document.head.innerHTML = `<meta name="codex-omni-base-path" content="${base}">`;
    localStorage.setItem("codex-omni-theme-mode", "light");
    localStorage.setItem(`codex-omni-theme-mode::${resolveAppearanceScope()}`, "dark");
    const boot = indexHtml.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    expect(boot).toBeTruthy();
    new Function(boot!)();
    expect(document.documentElement.classList.contains("dark")).toBe(true);
  });

  it("keeps root deployments at the site root", () => {
    document.head.innerHTML = '<script type="module" src="/assets/index.js"></script>';
    expect(appBasePath()).toBe("");
    expect(appHomeUrl()).toBe("/");
    expect(appApiUrl("/api/health")).toBe("/api/health");
    expect(resolveAppearanceScope("/extensions/custom")).toBe("root");
  });

  it("uses the complete prefix for navigation, API calls and storage isolation", async () => {
    document.head.innerHTML = '<meta name="codex-omni-base-path" content="/team/first">';
    expect(appHomeUrl()).toBe("/team/first/");
    expect(appApiUrl("/api/health?check=1")).toBe("/team/first/api/health?check=1");
    expect(appApiUrl("/team/first/api/health")).toBe("/team/first/api/health");
    expect(appApiUrl("/api?check=1")).toBe("/team/first/api?check=1");
    expect(appApiUrl(new URL("/api/health?check=1", location.origin).href)).toBe(
      new URL("/team/first/api/health?check=1", location.origin).href
    );
    expect(appApiPathname("/team/first/api/health")).toBe("/api/health");
    expect(appApiPathname("/team/second/api/health")).toBe("/team/second/api/health");
    expect(appApiUrl("https://studio.example.test/api/registry")).toBe(
      "https://studio.example.test/api/registry"
    );
    const key = appStorageKey("registry");
    const scope = resolveAppearanceScope();
    const request = vi.fn(async (_url: string) => Response.json({ ok: true }));
    vi.stubGlobal("fetch", request);
    await api("/api/health");
    expect(request.mock.calls[0]?.[0]).toBe("/team/first/api/health");
    document.querySelector("meta")!.content = "/team/second";
    expect(appStorageKey("registry")).not.toBe(key);
    expect(resolveAppearanceScope()).not.toBe(scope);
  });

  it("supports older proxies by reading the mounted module URL", () => {
    document.head.innerHTML =
      '<script type="module" src="/tools/assets/renamed-bundle.js"></script>';
    expect(appHomeUrl()).toBe("/tools/");
    document.head.innerHTML =
      '<script type="module" src="https://cdn.example.test/tools/assets/index.js"></script>';
    expect(appBasePath()).toBe("");
  });

  it.each([
    ["projects/project/files", "site/index.html"],
    ["filesystem/file", "/tmp/site/index.html"]
  ])("opens mounted %s download links as local HTML previews", (route, path) => {
    document.head.innerHTML = '<meta name="codex-omni-base-path" content="/team/tools">';
    const endpoint = `/team/tools/api/${route}/download?path=${encodeURIComponent(path!)}`;
    for (const href of [endpoint, new URL(endpoint, location.origin).href]) {
      const resource = chatLinkResource(href);
      expect(resource?.kind).toBe("html");
      expect(resource?.textUrl).toMatch(/^\/team\/tools\/api\//);
    }
    const otherMount = new URL(
      `/team/other/api/${route}/download?path=index.html`,
      location.origin
    );
    expect(chatLinkResource(otherMount.href)?.textUrl).toBeUndefined();
  });

  it.each([
    "https://evil.example.test",
    "//evil.example.test",
    "/tools/../other",
    "/tools//other",
    "/tools?next=other"
  ])("ignores invalid prefixes (%s)", (prefix) => {
    const meta = document.createElement("meta");
    meta.name = "codex-omni-base-path";
    meta.content = prefix;
    document.head.append(meta);
    expect(appHomeUrl()).toBe("/");
  });

  it("keeps every websocket on the current host and mount", () => {
    document.head.innerHTML = '<meta name="codex-omni-base-path" content="/tools">';
    vi.stubGlobal("location", {
      href: "https://workbench.example.test/tools/",
      protocol: "https:"
    });
    expect(wsUrl()).toBe("wss://workbench.example.test/tools/api/ws");
    expect(terminalWsUrl()).toBe("wss://workbench.example.test/tools/api/terminal/ws");
    expect(terminalChatWsUrl()).toBe("wss://workbench.example.test/tools/api/terminal-chat/ws");
    expect(desktopWsUrl()).toBe("wss://workbench.example.test/tools/api/desktop/ws");
  });
});
