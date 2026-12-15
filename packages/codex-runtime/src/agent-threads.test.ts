import { describe, expect, it, vi } from "vitest";
import { createAgentThreads } from "./agent-threads.js";

describe("createAgentThreads", () => {
  it("streams live subagent reasoning, command, and message deltas from child notifications", () => {
    const rpc = vi.fn(async () => ({
      thread: { id: "child-1", parentThreadId: "root-1", turns: [] }
    }));
    const published: Record<string, unknown>[] = [];
    const deltas: Record<string, unknown>[] = [];
    const agents = createAgentThreads(
      rpc,
      (payload) => published.push(payload),
      (payload) => deltas.push(payload)
    );

    agents.observe("root-1", "spawn_agent", ["child-1"]);

    expect(
      agents.handleNotification(
        "item/reasoning/summaryTextDelta",
        { threadId: "child-1", itemId: "r1", delta: "分析目录" },
        "root-1"
      )
    ).toBe(true);
    expect(
      agents.handleNotification(
        "item/started",
        {
          threadId: "child-1",
          item: { id: "c1", type: "commandExecution", command: "ls -la" }
        },
        "root-1"
      )
    ).toBe(true);
    expect(
      agents.handleNotification(
        "item/commandExecution/outputDelta",
        { threadId: "child-1", itemId: "c1", delta: "index.html\n" },
        "root-1"
      )
    ).toBe(true);
    expect(
      agents.handleNotification(
        "item/agentMessage/delta",
        { threadId: "child-1", itemId: "m1", delta: "检查完成" },
        "root-1"
      )
    ).toBe(true);
    expect(
      agents.handleNotification(
        "turn/completed",
        { threadId: "child-1", turn: { status: "completed" } },
        "root-1"
      )
    ).toBe(true);

    expect(deltas.map((d) => [d.kind, d.delta ?? d.command ?? d.status])).toEqual([
      ["reasoning", "分析目录"],
      ["command", "ls -la"],
      ["command", "index.html\n"],
      ["message", "检查完成"],
      ["state", "completed"]
    ]);
  });

  it("extracts subagent reasoning items during thread/read refresh", async () => {
    const rpc = vi.fn(async () => ({
      thread: {
        id: "child-2",
        parentThreadId: "root-1",
        agentNickname: "Kepler",
        model: "grok-4.7",
        turns: [
          {
            id: "turn-1",
            status: "completed",
            items: [
              { id: "r1", type: "reasoning", summary: ["检查文件结构"] },
              { id: "m1", type: "agentMessage", text: "一切正常" }
            ]
          }
        ]
      }
    }));
    const published: Record<string, unknown>[] = [];
    const agents = createAgentThreads(rpc, (payload) => published.push(payload));

    agents.observe("root-1", "spawn_agent", ["child-2"]);
    await agents.drain();

    expect(published.some((item) => item.tool === "subagent_reasoning" && item.output === "检查文件结构")).toBe(
      true
    );
    expect(published.some((item) => item.tool === "subagent_message" && item.output === "一切正常")).toBe(
      true
    );
  });
});
