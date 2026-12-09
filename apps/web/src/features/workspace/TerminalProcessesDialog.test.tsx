// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TerminalProcessesDialog } from "./TerminalProcessesDialog";
import type { TerminalProcessOverview } from "@/types";

const apiMock = vi.fn();

vi.mock("@/lib/api", () => ({
  api: (...args: unknown[]) => apiMock(...args)
}));

const overviewFixture: TerminalProcessOverview = {
  collectedAt: Date.now(),
  summary: {
    total: 2,
    running: 2,
    idleRunning: 1,
    inactive: 0,
    totalRssBytes: 180 * 1024 * 1024,
    totalCpuPercent: 3.4
  },
  items: [
    {
      id: "term-1",
      kind: "terminal",
      projectId: "proj-1",
      projectName: "codex-omni",
      sessionId: null,
      title: "终端 1",
      command: "/bin/zsh",
      cwd: "/srv/codex-omni",
      status: "running",
      running: true,
      pid: 4321,
      subscriberCount: 0,
      createdAt: Date.now() - 120_000,
      updatedAt: Date.now() - 10_000,
      rssBytes: 120 * 1024 * 1024,
      cpuPercent: 2.1,
      processCount: 3,
      restartPolicy: null
    },
    {
      id: "tchat-1",
      kind: "terminal-chat",
      projectId: "proj-2",
      projectName: "demo-app",
      sessionId: "sess-9",
      title: "Claude Code 终端",
      command: "claude",
      cwd: "/srv/demo-app",
      status: "running",
      running: true,
      pid: 9876,
      subscriberCount: 1,
      createdAt: Date.now() - 300_000,
      updatedAt: Date.now() - 5_000,
      rssBytes: 60 * 1024 * 1024,
      cpuPercent: 1.3,
      processCount: 2,
      restartPolicy: "manual"
    }
  ]
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  apiMock.mockReset();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function flushUi() {
  for (let i = 0; i < 6; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
  }
}

describe("TerminalProcessesDialog", () => {
  it("renders process tree metrics, supports jump-to-terminal, and invokes idle cleanup", async () => {
    apiMock.mockImplementation((path: string) => {
      if (path === "/api/terminal-processes") return Promise.resolve(overviewFixture);
      if (path === "/api/terminal-processes/cleanup") {
        return Promise.resolve({
          ok: true,
          affected: 1,
          closedTerminals: 1,
          stoppedTerminalChats: 0,
          removedTerminalChats: 0
        });
      }
      return Promise.resolve({ ok: true });
    });

    const onOpenTerminal = vi.fn();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    act(() => {
      root.render(
        <QueryClientProvider client={client}>
          <TerminalProcessesDialog open onOpenChange={() => {}} onOpenTerminal={onOpenTerminal} />
        </QueryClientProvider>
      );
    });

    await flushUi();

    const text = document.body.textContent ?? "";
    expect(text).toContain("终端 1");
    expect(text).toContain("Claude Code 终端");
    expect(text).toContain("PID 4321");
    expect(text).toContain("120 MB");
    expect(text).toContain("无人观看 · 可释放");

    const openButtons = [...document.body.querySelectorAll("button")].filter(
      (btn) => btn.textContent?.trim() === "打开"
    );
    expect(openButtons).toHaveLength(2);
    act(() => {
      openButtons[1]!.click();
    });
    expect(onOpenTerminal).toHaveBeenCalledWith(overviewFixture.items[1]);

    const idleButton = [...document.body.querySelectorAll("button")].find((btn) =>
      btn.textContent?.includes("停止空闲")
    );
    expect(idleButton).toBeTruthy();
    act(() => {
      idleButton!.click();
    });
    await flushUi();

    expect(apiMock).toHaveBeenCalledWith(
      "/api/terminal-processes/cleanup",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ scope: "idle" })
      })
    );
  });
});
