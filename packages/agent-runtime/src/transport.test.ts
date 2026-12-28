import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { BridgeEvent, BridgeRequest } from "@codex-omni/protocol";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AgentBridgeWorkerAdapter } from "./index.js";

let directory: string;
let adapter: AgentBridgeWorkerAdapter;

beforeEach(async () => {
  directory = await mkdtemp(path.join(os.tmpdir(), "omni-json-line-"));
  const entry = path.join(directory, "worker.cjs");
  await writeFile(
    entry,
    `
let buffer = "", request, seq = 0;
const emit = (type, payload) => process.stdout.write(JSON.stringify({
  protocolVersion: 1, requestId: request.requestId, projectId: request.projectId,
  sessionId: request.sessionId, seq: ++seq, type, payload
}) + "\\n");
const finish = () => { process.stdin.destroy(); };
process.stdin.setEncoding("utf8");
process.stdin.on("data", chunk => {
  buffer += chunk;
  // Match a Unicode-aware line reader such as Python's str.splitlines().
  const lines = buffer.split(/\\r\\n|[\\n\\r\\v\\f\\u001c-\\u001e\\u0085\\u2028\\u2029]/);
  buffer = lines.pop();
  for (const line of lines) {
    let value;
    try { value = JSON.parse(line); }
    catch { process.stderr.write("Invalid JSON line\\n"); process.exitCode = 1; finish(); return; }
    if (!request) {
      request = value;
      if (request.message !== "commands") { emit("turn.completed", request); finish(); return; }
      emit("run.started", {});
    } else {
      emit("tool.output", value);
      if (value.commandId) process.stdout.write(JSON.stringify({
        type: "command.response", commandId: value.commandId, accepted: true
      }) + "\\n");
      if (value.type === "task.stop") { emit("turn.completed", {}); finish(); return; }
    }
  }
});
`
  );
  adapter = new AgentBridgeWorkerAdapter(pathToFileURL(entry));
});

afterEach(async () => {
  adapter?.shutdown();
  await rm(directory, { recursive: true, force: true });
});

function request(message: string): BridgeRequest {
  return {
    protocolVersion: 1,
    requestId: "run",
    projectId: "project",
    sessionId: "session",
    runtimeKey: "fixture",
    runtimeHome: directory,
    cwd: directory,
    message,
    sandbox: "read-only",
    approvalPolicy: "never",
    networkAccessEnabled: false
  };
}

describe("bridge Unicode line transport", () => {
  it.each(["\u0085", "\u2028", "\u2029"])(
    "preserves %j in prompts and inherited history through a real subprocess",
    async (separator) => {
      const original = {
        ...request(`English prompt${separator}继续\n普通换行 🌍`),
        conversationContext: `<fork-history>Old prompt${separator}still here</fork-history>`
      };
      const events: BridgeEvent[] = [];
      await adapter.run(original, (event) => events.push(event));
      expect(events.at(-1)).toMatchObject({ type: "turn.completed", payload: original });

      const continued = { ...original, message: "继续" };
      await adapter.run(continued, (event) => events.push(event));
      expect(events.at(-1)).toMatchObject({ type: "turn.completed", payload: continued });
    }
  );

  it("preserves separators in approval answers, steers, acknowledgements and task commands", async () => {
    const text = "English\u2028中文\u2029next\u0085line\\u2028";
    const events: BridgeEvent[] = [];
    let acknowledged: Promise<boolean> | undefined;
    await adapter.run(request("commands"), (event) => {
      events.push(event);
      if (event.type !== "run.started") return;
      expect(adapter.respond("session", text, "accept", { answers: { [text]: text } })).toBe(true);
      expect(adapter.steer("session", text, [{ name: text, path: text, kind: "file" }])).toBe(true);
      acknowledged = adapter.sendAcknowledgedCommand("session", {
        type: "turn.steer",
        message: text
      });
      expect(adapter.stopTask("session", text)).toBe(true);
    });
    expect(await acknowledged).toBe(true);
    expect(
      events.filter((event) => event.type === "tool.output").map((event) => event.payload)
    ).toEqual([
      { type: "approval.respond", requestId: text, decision: "accept", answers: { [text]: text } },
      {
        type: "turn.steer",
        message: text,
        attachments: [{ name: text, path: text, kind: "file" }]
      },
      { type: "turn.steer", message: text, commandId: expect.any(String) },
      { type: "task.stop", taskId: text }
    ]);
    expect(events.at(-1)?.type).toBe("turn.completed");
  });
});
