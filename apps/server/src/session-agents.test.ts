import type { MessageRow } from "@codex-omni/db";
import { expect, it } from "vitest";
import { sessionAgents } from "./session-agents.js";

function event(id: string, data: Record<string, unknown>, content = "", runId = "run"): MessageRow {
  return {
    id,
    sessionId: "session",
    role: "tool",
    content,
    providerId: null,
    eventType: "tool.output",
    itemId: `${runId}:${id}`,
    dataJson: JSON.stringify({ itemId: id, ...data }),
    createdAt: 1,
    updatedAt: 2
  };
}

it("links nested Claude agent tool calls without mixing identical tool ids from another run", () => {
  const agents = sessionAgents(
    [
      event("owner", { tool: "Agent", taskId: "old", status: "in_progress" }, "", "earlier"),
      event("owner", {
        tool: "Agent",
        taskId: "parent",
        status: "in_progress",
        input: { name: "Ada" }
      }),
      event(
        "nested",
        { tool: "Agent", taskId: "child", parentToolUseId: "owner", status: "completed" },
        "done"
      ),
      event("read", { tool: "Read", parentToolUseId: "nested", path: "app.ts" }, "file text"),
      event(
        "reply",
        { tool: "subagent_message", parentToolUseId: "nested", agentModel: "sonnet" },
        "child reply"
      )
    ],
    "run"
  );
  expect(agents.find((agent) => agent.id === "old")).toMatchObject({
    status: "unknown",
    controllable: false
  });
  expect(agents.find((agent) => agent.id === "parent")).toMatchObject({
    name: "Ada",
    controllable: true
  });
  const child = agents.find((agent) => agent.id === "child");
  expect(child?.model).toBe("sonnet");
  expect(child).toMatchObject({ status: "completed", parentId: "parent", controllable: false });
  expect(child?.logs.map((log) => log.text)).toEqual(["done", "app.ts\nfile text", "child reply"]);
});

it("keeps Codex spawn completion separate from individual results and child interrupts", () => {
  const agents = sessionAgents(
    [
      event("spawn", {
        tool: "spawn_agent",
        receiverThreadIds: ["first", "second", "third", "last"],
        status: "completed"
      }),
      event("wait", {
        tool: "wait_agent",
        agentStatus: {
          first: { completed: "result" },
          second: { status: "errored", message: "failed" }
        }
      }),
      event("stop", {
        tool: "subagent_state",
        agentThreadId: "third",
        status: "interrupted",
        agentModel: "gpt-5.5"
      })
    ],
    "run"
  );
  expect(agents.map((agent) => agent.status)).toEqual([
    "idle",
    "failed",
    "stopped",
    "running"
  ]);
  expect(agents[0]?.logs[0]?.text).toBe("result");
  expect(agents[2]?.model).toBe("gpt-5.5");
  expect(agents[1]?.logs[0]?.text).toBe("failed");
  expect(agents.filter((agent) => agent.controllable).map((agent) => agent.id)).toEqual([
    "first",
    "last"
  ]);

  const settled = sessionAgents(
    [
      event("spawn", {
        tool: "spawn_agent",
        receiverThreadIds: ["first"],
        status: "completed"
      }),
      event("wait", {
        tool: "wait_agent",
        agentStatus: {
          first: { completed: "result" }
        }
      })
    ],
    undefined
  );
  expect(settled[0]).toMatchObject({ status: "completed", controllable: false });
});

it("keeps alive Codex subagent standby between turns, wakes it on send_input, and stops on close_agent", () => {
  const spawn: MessageRow = {
    ...event("spawn", {
      tool: "spawn_agent",
      receiverThreadIds: ["kepler"],
      nickname: "Kepler",
      status: "completed"
    }),
    createdAt: 100,
    updatedAt: 100
  };
  const turn1Done: MessageRow = {
    ...event("state", {
      tool: "subagent_state",
      agentThreadId: "kepler",
      status: "completed"
    }),
    createdAt: 101,
    updatedAt: 200
  };

  const idleAgents = sessionAgents([spawn, turn1Done], "run");
  expect(idleAgents[0]).toMatchObject({ id: "kepler", status: "idle", controllable: true });

  const wakeInput: MessageRow = {
    ...event("send", {
      tool: "send_input",
      receiverThreadIds: ["kepler"],
      prompt: "核对新文件",
      status: "completed",
      agentStatus: { kepler: { status: "completed", message: "stale turn 1 reply" } }
    }),
    createdAt: 300,
    updatedAt: 300
  };

  const wakingAgents = sessionAgents([spawn, turn1Done, wakeInput], "run");
  expect(wakingAgents[0]).toMatchObject({ id: "kepler", status: "running", controllable: true });
  expect(wakingAgents[0]?.logs.map((item) => item.title)).toEqual(["主代理发送"]);
  expect(wakingAgents[0]?.logs[0]?.text).toBe("核对新文件");

  const closeRow: MessageRow = {
    ...event("close", {
      tool: "close_agent",
      receiverThreadIds: ["kepler"],
      status: "completed"
    }),
    createdAt: 400,
    updatedAt: 400
  };

  const closedAgents = sessionAgents([spawn, turn1Done, wakeInput, closeRow], "run");
  expect(closedAgents[0]).toMatchObject({ id: "kepler", status: "stopped", controllable: false });
});
