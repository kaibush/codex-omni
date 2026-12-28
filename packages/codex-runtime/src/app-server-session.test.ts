import { spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import type { BridgeEvent, BridgeRequest } from "@codex-omni/protocol";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runCodexAppServerSession } from "./app-server-session.js";
import { withNativeFork } from "./thread-rewind.js";

vi.mock("node:child_process", () => ({ spawn: vi.fn() }));
vi.mock("./codex-versions.js", () => ({ bundledCodexCliPath: () => "fixture-codex" }));

let directory: string;
afterEach(async () => {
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

// A child's exit event may arrive before its last stdout bytes are delivered.
// Reproduce that valid ordering deterministically, including a final line at EOF.
function fixture(endsAfter: "turn/start" | "thread/fork", missingCompletion = false) {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    killed: false,
    kill: vi.fn(() => true)
  });
  const emit = (value: unknown) => child.stdout.write(JSON.stringify(value) + "\n");
  child.stdin.setEncoding("utf8");
  child.stdin.on("data", (chunk: string) => {
    for (const line of chunk.trim().split("\n")) {
      const rpc = JSON.parse(line);
      if (rpc.id === undefined) continue;
      if (rpc.method === endsAfter) {
        if (endsAfter === "turn/start") emit({ id: rpc.id, result: { turn: { id: "turn" } } });
        setImmediate(() => {
          child.exitCode = 0;
          child.emit("exit", 0, null);
          setImmediate(() => {
            child.stdout.once("end", () => child.emit("close", 0, null));
            child.stdout.end(
              missingCompletion
                ? ""
                : JSON.stringify(
                    endsAfter === "turn/start"
                      ? {
                          method: "turn/completed",
                          params: { turn: { id: "turn", status: "completed" } }
                        }
                      : { id: rpc.id, result: { thread: { id: "fork" } } }
                  )
            );
            child.stderr.end();
          });
        });
      } else {
        emit({
          id: rpc.id,
          result: rpc.method === "thread/start" ? { thread: { id: "thread" } } : {}
        });
      }
    }
  });
  vi.mocked(spawn).mockReturnValue(child as unknown as ReturnType<typeof spawn>);
}

describe("app-server stdout drain", () => {
  it("accepts a completed turn buffered after process exit", async () => {
    fixture("turn/start");
    const events: BridgeEvent[] = [];
    const result = await runCodexAppServerSession(await request(), {
      send: (event) => events.push(event),
      requestApproval: async () => ({ decision: "decline" }),
      hasSteerInput: () => false,
      pullSteerInput: () => undefined
    });
    expect(result).toEqual({ failed: false, exitCode: 0 });
    expect(events.at(-1)?.type).toBe("turn.completed");
    expect(events.some((event) => event.type === "run.failed")).toBe(false);
  });

  it("still rejects a closed stream without a completed turn", async () => {
    fixture("turn/start", true);
    const events: BridgeEvent[] = [];
    const result = await runCodexAppServerSession(await request(), {
      send: (event) => events.push(event),
      requestApproval: async () => ({ decision: "decline" }),
      hasSteerInput: () => false,
      pullSteerInput: () => undefined
    });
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
