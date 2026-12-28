/** @vitest-environment jsdom */
import type { AgentEntry } from "@codex-omni/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@/components/ui/tooltip";
import { copyTextToClipboard } from "@/lib/clipboard";
import { AgentTeam, AgentTeamPanel } from "./AgentTeam";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@/lib/clipboard", () => ({
  copyTextToClipboard: vi.fn(async () => true)
}));

vi.mock("@/lib/api", () => ({
  api: vi.fn(async (url: string) => {
    if (url.includes("/api/clients/codex/agent-models")) {
      return ["gpt-5.4", "gpt-5.5"];
    }
    if (url.includes("?target=")) {
      return [
        {
          id: "step-1",
          at: Date.now() - 10_000,
          title: "Read",
          text: "Workspace.tsx",
          status: "completed"
        },
        {
          id: "step-2",
          at: Date.now() - 2_000,
          title: "代理回复",
          text: "已完成检查",
          status: "completed"
        }
      ];
    }
    return { accepted: true };
  })
}));

const sampleAgents: AgentEntry[] = [
  {
    id: "agent-4321",
    runId: "run-5678",
    name: "前端开发",
    model: "gpt-5.5",
    prompt: "实现子代理面板重构与移动端适配",
    parentId: "",
    startedAt: Date.now() - 65_000,
    updatedAt: Date.now(),
    controllable: true,
    status: "running",
    logs: [
      {
        id: "step-1",
        at: Date.now() - 10_000,
        title: "Read",
        text: "Workspace.tsx",
        status: "completed"
      }
    ]
  },
  {
    id: "review-1",
    runId: "run-5678",
    name: "接口检查",
    model: "gpt-5.4",
    prompt: "核对分页游标逻辑",
    parentId: "",
    startedAt: Date.now() - 120_000,
    updatedAt: Date.now() - 30_000,
    controllable: false,
    status: "completed",
    logs: []
  }
];

describe("AgentTeam", () => {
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
    localStorage.clear();
  });

  function renderTeam(
    props: Partial<Parameters<typeof AgentTeam>[0]> = {},
    surface: "sheet" | "panel" = "sheet"
  ) {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const refresh = vi.fn();
    const Team = surface === "panel" ? AgentTeamPanel : AgentTeam;
    act(() => {
      root!.render(
        <QueryClientProvider client={qc!}>
          <TooltipProvider>
            <Team
              agents={[]}
              sessionId="sess-1"
              providerId="prov-1"
              providerName="工作台演示"
              client="codex"
              models={["gpt-5.5"]}
              mainModel="gpt-5.5"
              stale={false}
              refresh={refresh}
              {...props}
            />
          </TooltipProvider>
        </QueryClientProvider>
      );
    });
    return { refresh };
  }

  it.each(["sheet", "panel"] as const)(
    "shows and copies the complete task input before live output with cached logs in the %s",
    async (surface) => {
      const prompt = [
        "你是一个前端开发 agent，请根据指定 Skill 完成页面。",
        ...Array.from({ length: 30 }, (_, index) => `要求 ${index + 1}：保留布局和交互细节。`),
        "最后一条要求：汇报完成情况和验证结果。"
      ].join("\n");
      const agent = { ...sampleAgents[0]!, prompt };
      renderTeam(
        {
          agents: [agent],
          liveStreams: {
            [agent.id]: {
              reasoning: "正在检查布局",
              reasoningStreaming: true,
              message: "",
              messageStreaming: false,
              command: "",
              commandOutput: "",
              commandStreaming: false,
              updatedAt: Date.now()
            }
          }
        },
        surface
      );
      qc!.setQueryData(["session-agents", "sess-1", `${agent.runId}:${agent.id}`], agent.logs);

      if (surface === "sheet") {
        await act(async () => {
          (document.querySelector('button[aria-label*="代理协作"]') as HTMLButtonElement).click();
        });
      }
      const container = surface === "sheet" ? document.querySelector('[role="dialog"]')! : host!;
      const card = Array.from(container.querySelectorAll("button")).find((button) =>
        button.textContent?.includes(agent.name)
      );
      expect(card?.textContent).toContain("查看完整输入");
      await act(async () => {
        card!.click();
      });

      const task = container.querySelector('section[aria-label="子代理任务输入"]')!;
      const stream = container.querySelector('section[aria-label="子代理实时流式输出"]')!;
      expect(task.querySelector("p")?.textContent).toBe(prompt);
      expect(task.compareDocumentPosition(stream) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(container.querySelector('button[aria-label="收起完整任务输入"]')).not.toBeNull();

      await act(async () => {
        (task.querySelector('button[aria-label="复制任务描述"]') as HTMLButtonElement).click();
      });
      expect(copyTextToClipboard).toHaveBeenLastCalledWith(prompt);

      await act(async () => {
        (task.querySelector('button[aria-label="收起完整任务输入"]') as HTMLButtonElement).click();
      });
      expect(task.querySelector("p")).toBeNull();
      await act(async () => {
        (task.querySelector('button[aria-label="展开完整任务输入"]') as HTMLButtonElement).click();
      });
      expect(task.querySelector("p")?.textContent).toBe(prompt);
    }
  );

  it("renders a compact header pill aligned with top-bar utility controls and inserts quick prompt", async () => {
    const onInsertPrompt = vi.fn();
    renderTeam({ agents: [], onInsertPrompt });

    const trigger = document.querySelector('button[aria-label*="代理协作"]') as HTMLButtonElement;
    expect(trigger).not.toBeNull();
    expect(trigger.className).toContain("sm:h-7");
    expect(trigger.className).not.toContain("h-11");

    await act(async () => {
      trigger.click();
    });

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog).not.toBeNull();
    expect(dialog.textContent).toContain("还没有子代理");

    const quickButton = Array.from(dialog.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("前后端并行排查")
    );
    expect(quickButton).not.toBeUndefined();

    await act(async () => {
      quickButton?.click();
    });
    expect(onInsertPrompt).toHaveBeenCalledTimes(1);
    expect(onInsertPrompt.mock.calls[0]?.[0]).toContain("两个子代理");
  });

  it("filters agents, drills into execution rail, toggles step logs and triggers @mention", async () => {
    const onMentionAgent = vi.fn();
    renderTeam({ agents: sampleAgents, onMentionAgent });

    const trigger = document.querySelector('button[aria-label*="代理协作"]') as HTMLButtonElement;
    expect(trigger.textContent).toContain("1/2");

    await act(async () => {
      trigger.click();
    });

    const dialog = document.querySelector('[role="dialog"]') as HTMLElement;
    expect(dialog.textContent).toContain("前端开发");
    expect(dialog.textContent).toContain("接口检查");

    // Filter to running only
    const runningTab = Array.from(dialog.querySelectorAll("button")).find((button) =>
      button.textContent?.startsWith("运行中")
    );
    await act(async () => {
      runningTab?.click();
    });
    expect(dialog.textContent).toContain("前端开发");
    expect(dialog.textContent).not.toContain("接口检查");

    // Open agent detail
    const agentCard = Array.from(dialog.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("前端开发")
    );
    await act(async () => {
      agentCard?.click();
    });

    // Wait for detail query to resolve
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

    expect(dialog.textContent).toContain("运行模型 · gpt-5.5");
    expect(dialog.textContent).toContain("已完成检查");

    // Toggle collapsed Read step
    const readToggle = Array.from(dialog.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Read")
    );
    expect(readToggle).not.toBeUndefined();
    await act(async () => {
      readToggle?.click();
    });
    expect(dialog.textContent).toContain("Workspace.tsx");

    // Click "@TA" quick mention
    const mentionBtn = Array.from(dialog.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("在主对话 @TA")
    );
    await act(async () => {
      mentionBtn?.click();
    });
    expect(onMentionAgent).toHaveBeenCalledTimes(1);
    expect(onMentionAgent.mock.calls[0]?.[0]).toMatch(/^@前端开发#/);
  });

  it("shows idle alive subagent in active section with wakeup reply and close controls", async () => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    const idleAgent: AgentEntry = {
      id: "kepler-1",
      runId: "run-5678",
      name: "Kepler",
      model: "grok-4.7",
      prompt: "核对进度并汇报",
      parentId: "",
      startedAt: Date.now() - 45_000,
      updatedAt: Date.now() - 10_000,
      controllable: true,
      status: "idle",
      logs: []
    };

    act(() => {
      root!.render(
        <QueryClientProvider client={qc!}>
          <TooltipProvider>
            <AgentTeamPanel
              agents={[idleAgent]}
              sessionId="sess-1"
              providerId="prov-1"
              providerName="工作台演示"
              client="codex"
              models={["grok-4.7"]}
              mainModel="grok-4.7"
              stale={false}
              refresh={vi.fn()}
            />
          </TooltipProvider>
        </QueryClientProvider>
      );
    });

    expect(host.textContent).toContain("当前活跃 · 1");
    expect(host.textContent).toContain("待命中");

    const card = Array.from(host.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Kepler")
    );
    await act(async () => {
      card?.click();
    });

    expect(host.textContent).toContain("关闭代理");
    expect(host.textContent).toContain("发送并唤醒");
    expect(host.querySelector('textarea[aria-label="追加指令"]')).not.toBeNull();
  });

  it("renders live streaming thinking, command output, and reply in subagent detail view", async () => {
    qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    const liveAgent: AgentEntry = {
      id: "kepler-live",
      runId: "run-5678",
      name: "Kepler",
      model: "grok-4.7",
      prompt: "检查并汇总",
      parentId: "",
      startedAt: Date.now() - 12_000,
      updatedAt: Date.now(),
      controllable: true,
      status: "running",
      logs: []
    };

    act(() => {
      root!.render(
        <QueryClientProvider client={qc!}>
          <TooltipProvider>
            <AgentTeamPanel
              agents={[liveAgent]}
              liveStreams={{
                "kepler-live": {
                  reasoning: "先检查页面结构",
                  reasoningStreaming: true,
                  message: "正在输出实时回复片段",
                  messageStreaming: true,
                  command: "ls -la",
                  commandOutput: "pelican-bike.html",
                  commandStreaming: true,
                  updatedAt: Date.now()
                }
              }}
              sessionId="sess-1"
              providerId="prov-1"
              providerName="工作台演示"
              client="codex"
              models={["grok-4.7"]}
              mainModel="grok-4.7"
              stale={false}
              refresh={vi.fn()}
            />
          </TooltipProvider>
        </QueryClientProvider>
      );
    });

    const card = Array.from(host.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("Kepler")
    );
    await act(async () => {
      card?.click();
    });

    expect(host.textContent).toContain("实时思考");
    expect(host.textContent).toContain("先检查页面结构");
    expect(host.textContent).toContain("实时命令输出");
    expect(host.textContent).toContain("pelican-bike.html");
    expect(host.textContent).toContain("实时回复");
    expect(host.textContent).toContain("正在输出实时回复片段");
  });
});
