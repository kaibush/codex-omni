/** @vitest-environment jsdom */
import type { AgentEntry } from "@codex-omni/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { TimelineItem } from "@/types";
import { LiveWorkbenchDesktopPanel, MobileLiveIsland } from "./LiveWorkbench";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/api", () => ({
  api: vi.fn(async () => [])
}));

describe("LiveWorkbench", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  let qc: QueryClient | null = null;
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    qc?.clear();
    qc = null;
    host?.remove();
    host = null;
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it("renders live reasoning, running tool output, and allows switching tabs in desktop workbench", async () => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    const events: TimelineItem[] = [
      { id: "u-1", kind: "user", text: "run tests", createdAt: 10 },
      { id: "r-0", kind: "reasoning", text: "**检查历史分页**\n先看游标逻辑", streaming: false, createdAt: 10 },
      { id: "r-1", kind: "reasoning", text: "**分析虚拟列表边界**\n正在验证滚动锁定", streaming: true, createdAt: 11 },
      {
        id: "t-1",
        kind: "tool",
        text: "PASS VirtualTimeline.test.tsx",
        data: { command: "pnpm test", status: "in_progress", output: "PASS VirtualTimeline.test.tsx" },
        streaming: true,
        createdAt: 12
      }
    ];

    const onTabChange = vi.fn();
    const agents: AgentEntry[] = [];

    act(() => {
      root!.render(
        <QueryClientProvider client={qc!}>
          <TooltipProvider>
            <LiveWorkbenchDesktopPanel
              open={true}
              onOpenChange={vi.fn()}
              mode="always"
              onModeChange={vi.fn()}
              width={388}
              onWidthChange={vi.fn()}
              activeTab="live"
              onTabChange={onTabChange}
              events={events}
              runState={{ startedAt: Date.now() - 5000, status: "running" }}
              clientType="codex"
              agentProps={{
                agents,
                sessionId: "sess-1",
                providerId: "p-1",
                providerName: "演示",
                client: "codex",
                models: ["gpt-5.4"],
                mainModel: "gpt-5.4",
                stale: false,
                refresh: vi.fn()
              }}
            />
          </TooltipProvider>
        </QueryClientProvider>
      );
    });

    expect(host.textContent).toContain("2 组");
    expect(host.textContent).toContain("#02");
    expect(host.textContent).toContain("#01");
    expect(host.textContent).toContain("分析虚拟列表边界");
    expect(host.textContent).toContain("正在验证滚动锁定");
    // Earlier segment #01 starts collapsed so segments are clearly separated
    expect(host.textContent).not.toContain("先看游标逻辑");
    expect(host.textContent).toContain("PASS VirtualTimeline.test.tsx");
    expect(host.textContent).toContain("pnpm test");

    // Clicking command output header collapses/expands the output body cleanly
    const outputToggle = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("命令输出")
    ) as HTMLButtonElement | undefined;
    expect(outputToggle).not.toBeUndefined();
    await act(async () => {
      outputToggle?.click();
    });
    expect(host.textContent).not.toContain("PASS VirtualTimeline.test.tsx");
    await act(async () => {
      outputToggle?.click();
    });
    expect(host.textContent).toContain("PASS VirtualTimeline.test.tsx");

    // Clicking earlier segment #01 expands it cleanly
    const seg1Btn = host.querySelector('[data-reasoning-segment="r-0"] button') as HTMLButtonElement | null;
    expect(seg1Btn).not.toBeNull();
    await act(async () => {
      seg1Btn?.click();
    });
    expect(host.textContent).toContain("先看游标逻辑");

    const agentsTab = Array.from(host.querySelectorAll("button")).find((btn) =>
      btn.textContent?.includes("子代理")
    ) as HTMLButtonElement | undefined;
    expect(agentsTab).not.toBeUndefined();
    await act(async () => {
      agentsTab?.click();
    });
    expect(onTabChange).toHaveBeenCalledWith("agents");
  });

  it("renders MobileLiveIsland during active run and invokes onOpen on click", async () => {
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const onOpen = vi.fn();

    act(() => {
      root!.render(
        <MobileLiveIsland
          events={[
            {
              id: "t-1",
              kind: "tool",
              data: { command: "pnpm typecheck", status: "in_progress" },
              streaming: true,
              createdAt: Date.now()
            }
          ]}
          runState={{ startedAt: Date.now() - 8000, status: "running" }}
          agents={[]}
          onOpen={onOpen}
        />
      );
    });

    const button = host.querySelector("button") as HTMLButtonElement | null;
    expect(button).not.toBeNull();
    expect(button?.textContent).toContain("pnpm typecheck");

    await act(async () => {
      button?.click();
    });
    expect(onOpen).toHaveBeenCalledWith("live");
  });

  it("hides scrollbars and shows bottom scroll-down hint icon when content overflows", async () => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    act(() => {
      root!.render(
        <QueryClientProvider client={qc!}>
          <TooltipProvider>
            <LiveWorkbenchDesktopPanel
              open={true}
              onOpenChange={vi.fn()}
              mode="always"
              onModeChange={vi.fn()}
              width={388}
              onWidthChange={vi.fn()}
              activeTab="live"
              onTabChange={vi.fn()}
              events={[
                { id: "u-1", kind: "user", text: "inspect", createdAt: 10 },
                { id: "r-1", kind: "reasoning", text: "**检查**\n内容", streaming: false, createdAt: 11 }
              ]}
              runState={null}
              clientType="codex"
              agentProps={{
                agents: [],
                sessionId: "sess-1",
                providerId: "p-1",
                providerName: "演示",
                client: "codex",
                models: ["gpt-5.4"],
                mainModel: "gpt-5.4",
                stale: false,
                refresh: vi.fn()
              }}
            />
          </TooltipProvider>
        </QueryClientProvider>
      );
    });

    const scrollBox = host.querySelector(".no-scrollbar.overflow-y-auto") as HTMLDivElement | null;
    expect(scrollBox).not.toBeNull();
    expect(host.querySelector('button[aria-label="向下滚动查看更多执行内容"]')).toBeNull();

    const scrollBySpy = vi.fn();
    scrollBox!.scrollBy = scrollBySpy;
    Object.defineProperty(scrollBox!, "clientHeight", { configurable: true, value: 300 });
    Object.defineProperty(scrollBox!, "scrollHeight", { configurable: true, value: 780 });
    Object.defineProperty(scrollBox!, "scrollTop", { configurable: true, writable: true, value: 0 });

    await act(async () => {
      scrollBox!.dispatchEvent(new Event("scroll"));
    });

    const hintButton = host.querySelector(
      'button[aria-label="向下滚动查看更多执行内容"]'
    ) as HTMLButtonElement | null;
    expect(hintButton).not.toBeNull();

    await act(async () => {
      hintButton?.click();
    });
    expect(scrollBySpy).toHaveBeenCalledWith({ top: 220, behavior: "smooth" });

    scrollBox!.scrollTop = 480;
    await act(async () => {
      scrollBox!.dispatchEvent(new Event("scroll"));
    });
    expect(host.querySelector('button[aria-label="向下滚动查看更多执行内容"]')).toBeNull();
  });
});
