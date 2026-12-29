/** @vitest-environment jsdom */
import type { AgentEntry } from "@codex-omni/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { TimelineItem } from "@/types";
import { LiveStepOutput } from "./LiveStepOutput";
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
      {
        id: "r-0",
        kind: "reasoning",
        text: "**检查历史分页**\n先看游标逻辑",
        streaming: false,
        createdAt: 10
      },
      {
        id: "r-1",
        kind: "reasoning",
        text: "**分析虚拟列表边界**\n正在验证滚动锁定",
        streaming: true,
        createdAt: 11
      },
      {
        id: "t-1",
        kind: "tool",
        text: "PASS VirtualTimeline.test.tsx",
        data: {
          command: "pnpm test",
          status: "in_progress",
          output: "PASS VirtualTimeline.test.tsx"
        },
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
    const seg1Btn = host.querySelector(
      '[data-reasoning-segment="r-0"] button'
    ) as HTMLButtonElement | null;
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

  it("holds the reading position during streaming and can resume following new output", () => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    const step = {
      id: "t-1",
      kind: "tool" as const,
      title: "test",
      request: "pnpm test",
      output: "running",
      command: true,
      running: true,
      failed: false,
      files: []
    };
    const renderOutput = (text: string) => {
      act(() => root!.render(<LiveStepOutput step={step} text={text} />));
    };
    renderOutput("Line one");
    const viewport = host.querySelector<HTMLElement>('[role="region"]')!;
    let height = 800;
    Object.defineProperty(viewport, "clientHeight", { value: 200 });
    Object.defineProperty(viewport, "scrollHeight", { get: () => height });
    renderOutput("Line two");
    expect(viewport.scrollTop).toBe(height);
    viewport.scrollTop = 140;
    act(() => { viewport.dispatchEvent(new Event("scroll")); });
    height += 100;
    renderOutput("Line three");
    expect(viewport.scrollTop).toBe(140);
    const follow = host.querySelector<HTMLButtonElement>('button[aria-label="跟随最新输出"]')!;
    act(() => follow.click());
    expect(viewport.scrollTop).toBe(height);
    expect(document.activeElement).toBe(viewport);
    expect(host.contains(follow)).toBe(false);
  });

  it("renders inline thinking & command preview in MobileLiveIsland, supports tab switch, collapse, and drawer open", async () => {
    localStorage.removeItem("codex-omni:mobile-live:expanded");
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const onOpen = vi.fn();

    act(() => {
      root!.render(
        <MobileLiveIsland
          events={[
            {
              id: "r-1",
              kind: "reasoning",
              text: "**分析指纹采样超时**\n先确认 WebGPU 探测阶段的超时阈值设置。",
              streaming: true,
              createdAt: Date.now() - 2000
            },
            {
              id: "t-1",
              kind: "tool",
              data: {
                command: "pnpm typecheck",
                status: "in_progress",
                output: "Checking @codex-omni/web..."
              },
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

    // Default expanded: streaming reasoning is shown inline
    expect(host.textContent).toContain("正在思考");
    expect(host.textContent).toContain("分析指纹采样超时");
    expect(host.textContent).toContain("WebGPU 探测阶段");

    // Switching inline tab to "执行" shows the live command & output without opening drawer
    const execTab = Array.from(host.querySelectorAll('button[role="tab"]')).find((btn) =>
      btn.textContent?.includes("执行")
    ) as HTMLButtonElement | undefined;
    expect(execTab).not.toBeUndefined();
    await act(async () => {
      execTab?.click();
    });
    expect(host.textContent).toContain("pnpm typecheck");
    expect(host.textContent).toContain("Checking @codex-omni/web...");
    expect(onOpen).not.toHaveBeenCalled();

    // Clicking collapse button folds preview to compact 1-line bar
    const collapseBtn = host.querySelector(
      'button[aria-label="收起实时预览"]'
    ) as HTMLButtonElement | null;
    expect(collapseBtn).not.toBeNull();
    await act(async () => {
      collapseBtn?.click();
    });
    expect(host.textContent).not.toContain("Checking @codex-omni/web...");
    expect(host.querySelector('button[aria-label="展开实时预览"]')).not.toBeNull();

    // Clicking expand-drawer button opens full workbench drawer
    const openBtn = host.querySelector(
      'button[aria-label="展开完整实时工作台"]'
    ) as HTMLButtonElement | null;
    expect(openBtn).not.toBeNull();
    await act(async () => {
      openBtn?.click();
    });
    expect(onOpen).toHaveBeenCalledWith("live");
  });

  it("keeps a thin scrollbar and shows bottom scroll-down hint icon when content overflows", async () => {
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
                {
                  id: "r-1",
                  kind: "reasoning",
                  text: "**检查**\n内容",
                  streaming: false,
                  createdAt: 11
                }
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

    const scrollBox = host.querySelector(
      ".subtle-scrollbar.overflow-y-auto"
    ) as HTMLDivElement | null;
    expect(scrollBox).not.toBeNull();
    expect(host.querySelector('button[aria-label="向下滚动查看更多执行内容"]')).toBeNull();

    const scrollBySpy = vi.fn();
    scrollBox!.scrollBy = scrollBySpy;
    const scrollToSpy = vi.fn();
    scrollBox!.scrollTo = scrollToSpy;
    Object.defineProperty(scrollBox!, "clientHeight", { configurable: true, value: 300 });
    Object.defineProperty(scrollBox!, "scrollHeight", { configurable: true, value: 780 });
    Object.defineProperty(scrollBox!, "scrollTop", {
      configurable: true,
      writable: true,
      value: 0
    });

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

    const bottomButton = host.querySelector(
      'button[aria-label="滚动到底部"]'
    ) as HTMLButtonElement | null;
    expect(bottomButton).not.toBeNull();
    await act(async () => {
      bottomButton?.click();
    });
    expect(scrollToSpy).toHaveBeenCalledWith({ top: 480, behavior: "smooth" });

    scrollBox!.scrollTop = 480;
    await act(async () => {
      scrollBox!.dispatchEvent(new Event("scroll"));
    });
    expect(host.querySelector('button[aria-label="向下滚动查看更多执行内容"]')).toBeNull();
    expect(host.querySelector('button[aria-label="滚动到底部"]')).toBeNull();
  });
});
