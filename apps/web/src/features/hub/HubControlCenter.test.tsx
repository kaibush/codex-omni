/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OmniKernel, OmniServices } from "@codex-omni/plugin-sdk";
import { bindClientServices } from "@/kernel/client-services";
import { HubControlCenter } from "./HubControlCenter";
import { HubProvider } from "./HubProvider";
import { NodeSwitcher } from "./NodeSwitcher";
import type { HubNodeSummary, HubStatus } from "./types";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let client: QueryClient | null = null;

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  client?.clear();
  client = null;
  container?.remove();
  container = null;
  vi.unstubAllGlobals();
});

const sampleNodes: HubNodeSummary[] = [
  {
    id: "local",
    name: "本地主控节点",
    isLocal: true,
    online: true,
    enabled: true,
    tags: ["local"],
    color: "#0f766e",
    icon: null,
    platform: "linux",
    arch: "x64",
    agentVersion: "0.4.0",
    capabilities: { codex: true, claude: true, desktop: true, serverPlugins: true },
    telemetry: {
      timestamp: Date.now(),
      cpuPercent: 22,
      memUsedBytes: 4 * 1024 ** 3,
      memTotalBytes: 16 * 1024 ** 3,
      diskFreeBytes: 80 * 1024 ** 3,
      diskTotalBytes: 256 * 1024 ** 3,
      projects: 3,
      activeRuns: 1,
      pendingApprovals: 0,
      activeTerminals: 2,
      desktopRunning: false,
      highlights: {
        pendingApprovals: [],
        activeSessions: [
          {
            projectId: "proj-local",
            projectName: "codex-omni",
            sessionId: "sess-1",
            title: "实现多节点控制平面",
            clientType: "codex"
          }
        ]
      }
    },
    lastConnectedAt: Date.now(),
    lastSeenAt: Date.now(),
    lastIp: "127.0.0.1",
    sortOrder: 0,
    createdAt: 1,
    updatedAt: 1
  },
  {
    id: "us-gpu-1",
    name: "US-West GPU",
    isLocal: false,
    online: true,
    enabled: true,
    tags: ["us", "gpu"],
    color: "#2563eb",
    icon: null,
    platform: "linux",
    arch: "x64",
    agentVersion: "0.4.0",
    capabilities: { codex: true, claude: true, desktop: false, serverPlugins: true },
    telemetry: {
      timestamp: Date.now(),
      cpuPercent: 64,
      memUsedBytes: 32 * 1024 ** 3,
      memTotalBytes: 64 * 1024 ** 3,
      diskFreeBytes: 400 * 1024 ** 3,
      diskTotalBytes: 1000 * 1024 ** 3,
      projects: 5,
      activeRuns: 2,
      pendingApprovals: 1,
      activeTerminals: 1,
      desktopRunning: false,
      highlights: {
        pendingApprovals: [
          {
            id: "appr-1",
            projectId: "proj-gpu",
            projectName: "trainer",
            sessionId: "sess-gpu-1",
            sessionTitle: "运行分布式微调",
            tool: "shell"
          }
        ],
        activeSessions: []
      }
    },
    lastConnectedAt: Date.now(),
    lastSeenAt: Date.now(),
    lastIp: "10.0.0.8",
    sortOrder: 1,
    createdAt: 2,
    updatedAt: 2
  }
];

describe("HubControlCenter & empty-safe services", () => {
  it("renders nodes, aggregated KPIs, pending approvals, active sessions and NodeSwitcher in Hub mode", async () => {
    const status: HubStatus = {
      hubEnabled: true,
      localNodeEnabled: true,
      mode: "hub",
      onlineNodes: 2,
      totalNodes: 2,
      remoteNodes: 1
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url === "/api/hub/status") return Response.json(status);
        if (url === "/api/hub/nodes")
          return Response.json({ nodes: sampleNodes, localNodeEnabled: true });
        return Response.json({});
      })
    );

    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    await act(async () => {
      root!.render(
        <QueryClientProvider client={client!}>
          <MemoryRouter initialEntries={["/hub"]}>
            <HubProvider>
              <NodeSwitcher />
              <HubControlCenter />
            </HubProvider>
          </MemoryRouter>
        </QueryClientProvider>
      );
    });

    await vi.waitFor(() => {
      expect(container!.textContent).toContain("US-West GPU");
    });

    expect(container.textContent).toContain("主控总览台");
    expect(container.textContent).toContain("本地主控节点");
    expect(container.textContent).toContain("运行分布式微调");
    expect(container.textContent).toContain("实现多节点控制平面");
    expect(container.querySelector('button[aria-label*="切换客户端节点"]')).not.toBeNull();
  });

  it("binds empty-safe workspace services before any Workspace mounts", () => {
    const kernel = new OmniKernel({ target: "client" });
    bindClientServices(kernel, () => () => {});

    expect(kernel.getService(OmniServices.Projects).list()).toEqual([]);
    expect(kernel.getService(OmniServices.Projects).getActive()).toBeNull();
    expect(kernel.getService(OmniServices.JobsSessions).listByProject("p1")).toEqual([]);
    expect(kernel.getService(OmniServices.JobsSessions).getActive()).toBeNull();
    expect(kernel.getService(OmniServices.Router).activeProjectId).toBeNull();
    expect(kernel.getService(OmniServices.Conversation).getEvents()).toEqual([]);
    expect(kernel.getService(OmniServices.Conversation).getPhase()).toBe("idle");
  });
});
