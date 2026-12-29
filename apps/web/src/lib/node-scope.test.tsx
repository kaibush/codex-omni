/** @vitest-environment jsdom */
import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  LOCAL_NODE_ID,
  NodeScopeProvider,
  evictNodeQueryClient,
  getActiveNodeId,
  isRemoteNodeId,
  nodeApiPath,
  setActiveNodeId,
  stripNodeApiPrefix,
  useActiveNodeId,
  useNodeScope
} from "./node-scope";
import { api, hubApi, nodeApi, wsUrl, hubWsUrl, desktopWsUrl } from "./api";
import { appApiPathname, appStorageKey, nodeApiUrl } from "./deployment";
import { readScopedStorage, writeScopedStorage } from "@/themes/appearance-sync";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  setActiveNodeId(LOCAL_NODE_ID);
  evictNodeQueryClient("node-a");
  evictNodeQueryClient("node-b");
  document.head.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("node-scope path rewriting", () => {
  it("scopes the first project request even when a proxy has mounted the API literal", () => {
    document.head.innerHTML = '<meta name="codex-omni-base-path" content="/codex">';
    const requests: string[] = [];
    function Projects() {
      useEffect(() => {
        requests.push(nodeApiUrl("/codex/api/projects?limit=5"));
      }, []);
      return null;
    }
    container = document.createElement("div");
    root = createRoot(container);
    act(() => root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <NodeScopeProvider nodeId="node-a">
          <Projects />
        </NodeScopeProvider>
      </QueryClientProvider>
    ));
    expect(requests).toEqual(["/codex/api/nodes/node-a/api/projects?limit=5"]);
    expect(nodeApiUrl("/api/projects")).toBe("/codex/api/nodes/node-a/api/projects");
    expect(nodeApiUrl("/codex/api/hub/status")).toBe("/codex/api/hub/status");
    expect(nodeApiUrl("/codex/api/nodes/node-b/api/ws")).toBe("/codex/api/nodes/node-b/api/ws");
    expect(nodeApiUrl("/codex/api/projects", "local")).toBe("/codex/api/projects");
    expect(nodeApiUrl("/codex/projects/p")).toBe("/codex/projects/p");
    expect(nodeApiUrl("/other/api/projects")).toBe("/other/api/projects");
  });

  it("keeps Hub-global APIs on Hub even when a remote node is active", () => {
    setActiveNodeId("gpu-us-1");
    expect(isRemoteNodeId("gpu-us-1")).toBe(true);
    expect(isRemoteNodeId("local")).toBe(false);

    expect(nodeApiPath("/api/hub/nodes")).toBe("/api/hub/nodes");
    expect(nodeApiPath("/api/auth/session")).toBe("/api/auth/session");
    expect(nodeApiPath("/api/appearance")).toBe("/api/nodes/gpu-us-1/api/appearance");
    expect(nodeApiPath("/api/plugins")).toBe("/api/nodes/gpu-us-1/api/plugins");
    expect(nodeApiPath("/api/branding/icon?v=1")).toBe("/api/branding/icon?v=1");

    expect(nodeApiPath("/api/projects")).toBe("/api/nodes/gpu-us-1/api/projects");
    expect(nodeApiPath("/api/nodes/gpu-us-1/api/projects")).toBe(
      "/api/nodes/gpu-us-1/api/projects"
    );
    expect(stripNodeApiPrefix("/api/nodes/gpu-us-1/api/projects/p1/files/download")).toBe(
      "/api/projects/p1/files/download"
    );
    expect(appApiPathname("/api/nodes/gpu-us-1/api/projects/p1/files/download")).toBe(
      "/api/projects/p1/files/download"
    );
  });

  it("isolates node-scoped storage keys and routes API/WS helpers correctly", async () => {
    setActiveNodeId("gpu-us-1");
    expect(appStorageKey("pref")).toBe("pref");
    expect(appStorageKey("pref", "node")).toBe("pref::node:gpu-us-1");
    expect(nodeApiUrl("/api/projects")).toBe("/api/nodes/gpu-us-1/api/projects");

    vi.stubGlobal("location", {
      href: "https://hub.example.test/",
      protocol: "https:"
    });
    expect(wsUrl()).toBe("wss://hub.example.test/api/nodes/gpu-us-1/api/ws");
    expect(hubWsUrl()).toBe("wss://hub.example.test/api/ws");
    expect(desktopWsUrl()).toBe("wss://hub.example.test/api/nodes/gpu-us-1/api/desktop/ws");

    const fetchMock = vi.fn(async (_url: string) => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchMock);
    await api("/api/projects");
    await hubApi("/api/plugins");
    await nodeApi("node-b", "/api/settings");
    expect(fetchMock.mock.calls.map((call) => call[0])).toEqual([
      "/api/nodes/gpu-us-1/api/projects",
      "/api/plugins",
      "/api/nodes/node-b/api/settings"
    ]);
  });

  it("keeps cached appearance separate for the Hub and each node under one base path", () => {
    document.head.innerHTML = '<meta name="codex-omni-base-path" content="/codex">';
    const key = "test-ui-theme";
    writeScopedStorage(key, "hub-theme");
    setActiveNodeId("node-a");
    expect(readScopedStorage(key)).toBeNull();
    writeScopedStorage(key, "node-theme");
    setActiveNodeId("node-b");
    expect(readScopedStorage(key)).toBeNull();
    setActiveNodeId(LOCAL_NODE_ID);
    expect(readScopedStorage(key)).toBe("hub-theme");
    setActiveNodeId("node-a");
    expect(readScopedStorage(key)).toBe("node-theme");
    localStorage.clear();
  });

  it("isolates QueryClient per remote node and transitions active node cleanly without race clobbering", async () => {
    const rootClient = new QueryClient();
    const seenClients = new Map<string, QueryClient>();

    function Probe() {
      const id = useActiveNodeId();
      const scope = useNodeScope();
      const qc = useQueryClient();
      seenClients.set(id, qc);
      return (
        <div data-testid="probe">
          {id}:{String(scope.isRemote)}
        </div>
      );
    }

    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <QueryClientProvider client={rootClient}>
          <NodeScopeProvider nodeId="node-a" key="node-a">
            <Probe />
          </NodeScopeProvider>
        </QueryClientProvider>
      );
    });
    expect(container.textContent).toBe("node-a:true");
    expect(getActiveNodeId()).toBe("node-a");

    await act(async () => {
      root!.render(
        <QueryClientProvider client={rootClient}>
          <NodeScopeProvider nodeId="node-b" key="node-b">
            <Probe />
          </NodeScopeProvider>
        </QueryClientProvider>
      );
    });
    expect(container.textContent).toBe("node-b:true");
    expect(getActiveNodeId()).toBe("node-b");
    expect(seenClients.get("node-a")).not.toBe(seenClients.get("node-b"));
    expect(seenClients.get("node-a")).not.toBe(rootClient);
  });
});
