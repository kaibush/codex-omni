import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import type { BridgeEvent, BridgeRequest } from "@codex-omni/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runCodexAppServerSession } from "./app-server-session.js";
import { withNativeFork, withNativeRewind } from "./thread-rewind.js";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
vi.mock("./codex-versions.js", () => ({ bundledCodexCliPath: () => "fixture-codex" }));

let directory: string;
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.mocked(spawn).mockReset();
  if (directory) await rm(directory, { recursive: true, force: true });
});

async function request(): Promise<BridgeRequest> {
  directory = await mkdtemp(path.join(os.tmpdir(), "omni-app-server-close-"));
  return {
    protocolVersion: 1,
    requestId: "run",
    projectId: "project",
    sessionId: "session",
    runtimeKey: "fixture",
    runtimeHome: directory,
    cwd: directory,
    message: "test",
    sandbox: "read-only",
    approvalPolicy: "never",
    networkAccessEnabled: false
  };
}

function runSession(input: BridgeRequest, events: BridgeEvent[]) {
  return runCodexAppServerSession(input, {
    send: (event) => events.push(event),
    requestApproval: async () => ({ decision: "decline" }),
    hasSteerInput: () => false,
    pullSteerInput: () => undefined
  });
}

type Rpc = { id: number; method: string; params: Record<string, unknown> };

function mockAppServer(handle: (rpc: Rpc, stdout: PassThrough) => void) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    killed: false,
    kill: vi.fn(() => true)
  });
  child.stdin.setEncoding("utf8");
  child.stdin.on("data", (chunk: string) => {
    for (const line of chunk.trim().split("\n")) {
      const rpc = JSON.parse(line);
      if (rpc.id === undefined) continue;
      if (rpc.method === "initialize") {
        child.stdout.write(JSON.stringify({ id: rpc.id, result: {} }) + "\n");
      } else handle(rpc, child.stdout);
    }
  });
  vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
  return child;
}

const preview = Array(24).fill("测试").join("\u2028");
const text = preview + "中文🌍\u2029段落\u0085换行\n原样\\u2028";

// A child's exit event may arrive before its last stdout bytes are delivered.
// Reproduce that valid ordering deterministically, including a final line at EOF.
function fixture(endsAfter: "turn/start" | "thread/fork", missingCompletion = false) {
  const child = mockAppServer((rpc, stdout) => {
    if (rpc.method === "thread/start") {
      stdout.write(JSON.stringify({ id: rpc.id, result: { thread: { id: "thread" } } }) + "\n");
      return;
    }
    expect(rpc.method).toBe(endsAfter);
    if (endsAfter === "turn/start") {
      stdout.write(JSON.stringify({ id: rpc.id, result: { turn: { id: "turn" } } }) + "\n");
    }
    setImmediate(() => {
      child.exitCode = 0;
      child.emit("exit", 0, null);
      setImmediate(() => {
        stdout.once("end", () => child.emit("close", 0, null));
        const final =
          endsAfter === "turn/start"
            ? {
                method: "turn/completed",
                params: { turn: { id: "turn", status: "completed" } }
              }
            : { id: rpc.id, result: { thread: { id: "fork", preview: text } } };
        stdout.end(missingCompletion ? "" : JSON.stringify(final));
        child.stderr.end();
      });
    });
  });
}

describe("app-server JSONL input", () => {
  it.each([false, true])("only forwards goal notifications to compatible servers (enabled=%s)", async (enabled) => {
    mockAppServer((rpc, stdout) => {
      const messages = rpc.method === "thread/resume"
        ? [
            { id: rpc.id, result: { thread: { id: "source" } } },
            { method: "thread/goal/updated", params: { threadId: "source", goal: { status: "paused" } } }
          ]
        : [
            { id: rpc.id, result: { turn: { id: "turn" } } },
            { method: "thread/goal/cleared", params: { threadId: "source" } },
            { method: "turn/completed", params: { turn: { status: "completed" } } }
          ];
      stdout.write(messages.map((message) => JSON.stringify(message)).join("\n") + "\n");
    });
    const events: BridgeEvent[] = [];
    const result = await runSession({
      ...(await request()),
      threadId: "source",
      ...(enabled ? { supportsThreadGoalEvents: true } : {})
    }, events);
    expect(result.failed).toBe(false);
    expect(events.filter((event) => event.type === "thread.goal.updated")).toHaveLength(enabled ? 2 : 0);
    expect(events.at(-1)?.type).toBe("turn.completed");
  });

  it.each([
    ["compact", "thread/compact/start", "/compact"],
    ["review", "review/start", ""],
    ["review", "review/start", "只检查工作台"]
  ] as const)("dispatches native %s via %s for %s", async (codexCommand, method, message) => {
    const calls: Rpc[] = [];
    mockAppServer((rpc, stdout) => {
      calls.push(rpc);
      if (rpc.method === "thread/resume") {
        stdout.write(JSON.stringify({ id: rpc.id, result: { thread: { id: "source" } } }) + "\n");
        return;
      }
      const items: Record<string, string>[] = codexCommand === "compact"
        ? [{ type: "contextCompaction", id: "compact" }]
        : [{ type: "exitedReviewMode", id: "review", review: "findings" }];
      if (!message) items.push({ type: "agentMessage", id: "reply", text: "findings" });
      const events = [
        { id: rpc.id, result: {} },
        ...items.map((item) => ({ method: "item/completed", params: { item } })),
        { method: "turn/completed", params: { turn: { status: "completed" } } }
      ];
      stdout.write(events.map((value) => JSON.stringify(value)).join("\n") + "\n");
    });
    const events: BridgeEvent[] = [];
    const result = await runSession({ ...(await request()), threadId: "source", codexCommand, message }, events);
    expect(result.failed).toBe(false);
    expect(calls.map((rpc) => rpc.method)).toEqual(["thread/resume", method]);
    if (codexCommand === "compact") {
      expect(calls[1]!.params).toEqual({ threadId: "source" });
      expect(events).toContainEqual(expect.objectContaining({
        type: "tool.output", payload: expect.objectContaining({ tool: "context_compacted" })
      }));
    } else {
      expect(calls[1]!.params.target).toEqual(
        message ? { type: "custom", instructions: "只检查工作台" } : { type: "uncommittedChanges" }
      );
      expect(events.filter((event) => event.type === "assistant.completed")).toMatchObject([
        { payload: { text: "findings" } }
      ]);
    }
  });

  it("resumes a thread with 23 raw line separators and preserves streamed text", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const calls: Rpc[] = [];
    mockAppServer((rpc, stdout) => {
      calls.push(rpc);
      if (rpc.method === "thread/resume") {
        // The native CLI does its own serialization, bypassing encodeJsonLine.
        const thread = { id: "source", preview };
        stdout.write(JSON.stringify({ id: rpc.id, result: { thread } }) + "\r\n");
      } else if (rpc.method === "turn/start") {
        const messages = [
          { id: rpc.id, result: { turn: { id: "turn" } } },
          { method: "item/agentMessage/delta", params: { itemId: "msg", delta: text } },
          { method: "turn/completed", params: { turn: { status: "completed" } } }
        ];
        stdout.write(messages.map((value) => JSON.stringify(value)).join("\n") + "\n");
      }
    });
    const events: BridgeEvent[] = [];
    const result = await runSession({ ...(await request()), threadId: "source" }, events);
    expect(result).toEqual({ failed: false, exitCode: 0 });
    expect(calls).toMatchObject([
      { id: 2, method: "thread/resume", params: { threadId: "source", excludeTurns: true } },
      { method: "turn/start", params: { threadId: "source" } }
    ]);
    expect(events.filter((event) => event.type === "thread.started")).toMatchObject([
      { threadId: "source" }
    ]);
    expect(events.filter((event) => event.type === "assistant.delta")).toMatchObject([
      { payload: { delta: text } }
    ]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("still times out after 30 seconds when the server never responds to resume", async () => {
    const input = { ...(await request()), threadId: "source" };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    mockAppServer(() => {});
    const events: BridgeEvent[] = [];
    const result = runSession(input, events);
    await vi.advanceTimersByTimeAsync(29_999);
    expect(events.map((event) => event.type)).toEqual(["run.started"]);
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({ failed: true, exitCode: 1 });
    expect(events.at(-1)).toMatchObject({
      type: "run.failed",
      payload: { message: "Codex app-server 请求 thread/resume 超时" }
    });
  });

  it.each(["paginated", "legacy"])("rewinds %s history containing raw separators", async (mode) => {
    const input = { ...(await request()), threadId: "source" };
    const file = path.join(directory, "history.jsonl");
    const item = { id: "reply", type: "agentMessage", text };
    const turn = { id: "t1", status: "completed", items: [item] };
    if (mode === "legacy") {
      await writeFile(
        file,
        JSON.stringify({
          type: "event_msg",
          payload: {
            type: "item_completed",
            turn_id: turn.id,
            item: { id: item.id, type: "AgentMessage", content: [{ type: "Text", text }] }
          }
        })
      );
    }
    mockAppServer(({ id, method, params }, stdout) => {
      const reply = (result: unknown) => stdout.write(JSON.stringify({ id, result }) + "\n");
      if (method === "thread/read") {
        reply({
          thread: { historyMode: mode, preview: text, path: file, turns: [{ ...turn, items: [] }] }
        });
      } else if (method === "thread/turns/list") {
        reply({ data: [turn], nextCursor: null });
      } else if (method === "thread/fork") {
        expect(params.lastTurnId).toBe(turn.id);
        reply({ thread: { id: "rewound", preview: text } });
      }
    });
    const messages = [{ id: "a", role: "assistant", content: text }];
    await expect(withNativeRewind(input, messages, "a", (id) => id)).resolves.toBe("rewound");
  });
});

describe("app-server stdout drain", () => {
  it("accepts a completed turn buffered after process exit", async () => {
    fixture("turn/start");
    const events: BridgeEvent[] = [];
    const result = await runSession(await request(), events);
    expect(result).toEqual({ failed: false, exitCode: 0 });
    expect(events.at(-1)?.type).toBe("turn.completed");
    expect(events.some((event) => event.type === "run.failed")).toBe(false);
  });

  it("still rejects a closed stream without a completed turn", async () => {
    fixture("turn/start", true);
    const events: BridgeEvent[] = [];
    const result = await runSession(await request(), events);
    expect(result).toEqual({ failed: true, exitCode: 1 });
    expect(events.at(-1)?.type).toBe("run.failed");
  });

  it("keeps the final native fork response buffered after process exit", async () => {
    fixture("thread/fork");
    await expect(
      withNativeFork({ ...(await request()), threadId: "source" }, (id) => id)
    ).resolves.toBe("fork");
  });
});
