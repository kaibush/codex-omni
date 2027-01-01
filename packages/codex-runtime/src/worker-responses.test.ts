import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { DatabaseSync as Database } from "node:sqlite";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { BridgeEvent, BridgeRequest } from "@codex-omni/protocol";
import { afterEach, describe, expect, it } from "vitest";
import { BridgeWorkerAdapter, withNativeFork } from "./index.js";

let dir: string | undefined;
let server: Server | undefined;
let worker: BridgeWorkerAdapter | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;

afterEach(async () => {
  clearTimeout(timer);
  worker?.shutdown();
  if (server) {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  dir = undefined;
  server = undefined;
  worker = undefined;
  timer = undefined;
});

// This is the production Worker -> installed SDK -> bundled CLI -> Responses
// path, not a mocked SDK. The only upstream is an ephemeral loopback SSE fixture.
describe.skipIf(process.platform === "win32")(
  "worker with real CLI and Responses transport",
  () => {
    async function fixture(
      truncated = false,
      emptyFirstReply = false,
      toolBeforeEmptyReply = false,
      streamedReasoning = false,
      commandToolBeforeReply = false,
      slowFirstReplyMs = 0,
      spawnChild: false | "complete" | "stop" = false
    ) {
      const requests: Array<{
        url: string;
        at: number;
        body: Record<string, unknown>;
        authorization: string;
        nativeHeader: string;
      }> = [];
      server = createServer(async (req, res) => {
        let body = "";
        for await (const chunk of req) body += String(chunk);
        requests.push({
          url: req.url ?? "",
          at: Date.now(),
          body: body ? JSON.parse(body) : {},
          authorization: String(req.headers.authorization ?? ""),
          nativeHeader: String(req.headers["x-native-secret"] ?? "")
        });
        if (req.url !== "/v1/responses") {
          res.writeHead(404);
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "text/event-stream" });
        const item = {
          id: "msg-fixture",
          type: "message",
          role: "assistant",
          status: "completed",
          content: [{ type: "output_text", text: "fixture completed", annotations: [] }]
        };
        const emit = (event: unknown) => res.write(`data: ${JSON.stringify(event)}\n\n`);
        const emptyReply = emptyFirstReply && requests.length === (toolBeforeEmptyReply ? 2 : 1);
        const toolReply = toolBeforeEmptyReply && requests.length === 1;
        const commandToolReply = commandToolBeforeReply && requests.length === 1;
        emit({
          type: "response.created",
          response: { id: "resp-fixture", status: "in_progress", output: [] }
        });
        if (spawnChild && requests.length > 1 && body.includes("call-cmd-fixture")) {
          await new Promise((resolve) => setTimeout(resolve, spawnChild === "stop" ? 4200 : 2200));
        } else if (spawnChild === "stop" && requests.length > 1) {
          await new Promise((resolve) => setTimeout(resolve, 5200));
          if (res.destroyed) return;
        }
        if (commandToolReply) {
          const tool = {
            id: "fc-cmd-fixture",
            type: "function_call",
            call_id: "call-cmd-fixture",
            name: spawnChild ? "spawn_agent" : "exec_command",
            ...(spawnChild ? { namespace: "multi_agent_v1" } : {}),
            arguments: JSON.stringify(
              spawnChild ? { message: "Child task" } : { cmd: "sleep 0.5 && echo step1_done" }
            ),
            status: "completed"
          };
          emit({ type: "response.output_item.added", output_index: 0, item: tool });
          emit({ type: "response.output_item.done", output_index: 0, item: tool });
          emit({
            type: "response.completed",
            response: {
              id: "resp-fixture",
              status: "completed",
              output: [tool],
              usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 }
            }
          });
          res.end();
          return;
        }
        if (toolReply) {
          const progress = {
            ...item,
            phase: "commentary",
            content: [{ type: "output_text", text: "现在检查图片。", annotations: [] }]
          };
          const tool = {
            id: "tool-fixture",
            type: "function_call",
            call_id: "call-fixture",
            name: "view_image",
            arguments: JSON.stringify({ path: path.join(dir!, "project", "image.png") }),
            status: "completed"
          };
          emit({ type: "response.output_item.added", output_index: 0, item: progress });
          emit({ type: "response.output_item.done", output_index: 0, item: progress });
          emit({ type: "response.output_item.added", output_index: 1, item: tool });
          emit({ type: "response.output_item.done", output_index: 1, item: tool });
          emit({
            type: "response.completed",
            response: {
              id: "resp-fixture",
              status: "completed",
              output: [progress, tool],
              usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 }
            }
          });
          res.end();
          return;
        }
        if (!emptyReply) {
          let nextOutputIndex = 0;
          const outputItems: unknown[] = [];
          if (streamedReasoning) {
            const reasoningItem = {
              id: "rs-fixture",
              type: "reasoning",
              summary: [{ type: "summary_text", text: "先检查配置再回复。" }]
            };
            emit({
              type: "response.output_item.added",
              output_index: nextOutputIndex,
              item: { id: reasoningItem.id, type: "reasoning", summary: [] }
            });
            emit({
              type: "response.reasoning_summary_part.added",
              item_id: reasoningItem.id,
              output_index: nextOutputIndex,
              summary_index: 0,
              part: { type: "summary_text", text: "" }
            });
            emit({
              type: "response.reasoning_summary_text.delta",
              item_id: reasoningItem.id,
              output_index: nextOutputIndex,
              summary_index: 0,
              delta: "先检查配置"
            });
            emit({
              type: "response.reasoning_summary_text.delta",
              item_id: reasoningItem.id,
              output_index: nextOutputIndex,
              summary_index: 0,
              delta: "再回复。"
            });
            emit({
              type: "response.output_item.done",
              output_index: nextOutputIndex,
              item: reasoningItem
            });
            outputItems.push(reasoningItem);
            nextOutputIndex += 1;
          }
          emit({
            type: "response.output_item.added",
            output_index: nextOutputIndex,
            item: { ...item, status: "in_progress", content: [] }
          });
          emit({
            type: "response.output_text.delta",
            item_id: item.id,
            output_index: nextOutputIndex,
            content_index: 0,
            delta: "fixture "
          });
          if (slowFirstReplyMs > 0 && requests.length === 1) {
            await new Promise((resolve) => setTimeout(resolve, slowFirstReplyMs));
            if (res.writableEnded || res.destroyed) return;
          }
          emit({
            type: "response.output_text.delta",
            item_id: item.id,
            output_index: nextOutputIndex,
            content_index: 0,
            delta: "completed"
          });
          emit({ type: "response.output_item.done", output_index: nextOutputIndex, item });
          outputItems.push(item);
          if (!truncated)
            emit({
              type: "response.completed",
              response: {
                id: "resp-fixture",
                status: "completed",
                output: outputItems,
                usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 }
              }
            });
          res.end();
          return;
        }
        if (!truncated)
          emit({
            type: "response.completed",
            response: {
              id: "resp-fixture",
              status: "completed",
              output: [],
              usage: { input_tokens: 10, output_tokens: 3, total_tokens: 13 }
            }
          });
        res.end();
      });
      await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("Fixture server address missing");
      const baseUrl = `http://127.0.0.1:${address.port}/v1`;
      dir = await mkdtemp(path.join(os.tmpdir(), "omni-cli-responses-"));
      const project = path.join(dir, "project");
      await mkdir(project);
      await writeFile(
        path.join(project, "image.png"),
        Buffer.from(
          "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c49444154789c63f8cfc0000003010100c9fe92ef0000000049454e44ae426082",
          "hex"
        )
      );
      const configToml = `model = "omni-fixture"\nmodel_provider = "custom"\n[model_providers.custom]\nname = "Fixture"\nbase_url = "${baseUrl}"\nwire_api = "responses"\nrequest_max_retries = 0\nstream_max_retries = 0\n`;
      const codexHome = path.join(dir, "client-codex");
      await mkdir(codexHome);
      worker = new BridgeWorkerAdapter();
      timer = setTimeout(() => worker?.cancel("session"), 25_000);
      const request: BridgeRequest = {
        protocolVersion: 1,
        requestId: "first",
        projectId: "project",
        sessionId: "session",
        cwd: project,
        runtimeKey: "fixture",
        runtimeHome: codexHome,
        configToml,
        baseUrl,
        apiKey: "fixture-key",
        model: "omni-fixture",
        message: "Inspect the attached image.",
        contextWindow: 32000,
        autoCompactTokenLimit: 28000,
        attachments: [{ name: "image.png", path: "image.png", kind: "image" }],
        sandbox: "read-only",
        approvalPolicy: "never",
        networkAccessEnabled: false
      };
      return { request, requests };
    }

    it("accepts raw Unicode in a startup request and a command in the same write", async () => {
      const { request, requests } = await fixture();
      const message = "English prompt\u2028中文🌍\u2029段落\u0085换行\n原样\\u2028";
      const command = { type: "task.stop", taskId: "missing", commandId: message };
      // Bypass the parent's encodeJsonLine to exercise the actual worker reader.
      const wire = JSON.stringify({ ...request, message }) + "\r\n" + JSON.stringify(command);
      const output = await new Promise<string>((resolve, reject) => {
        const entry = fileURLToPath(new URL("./worker-entry.ts", import.meta.url));
        const tsx = pathToFileURL(createRequire(import.meta.url).resolve("tsx")).href;
        const child = execFile(
          process.execPath,
          ["--import", tsx, entry],
          { cwd: request.cwd, timeout: 15_000 },
          (error, stdout) => (error ? reject(error) : resolve(stdout))
        );
        child.stdin!.end(wire);
      });
      const events = output
        .trimEnd()
        .split("\n")
        .map((line) => JSON.parse(line));
      expect(events.at(-1)?.type).toBe("turn.completed");
      expect(events.filter((event) => event.type === "command.response")).toMatchObject([
        { commandId: message, accepted: false }
      ]);
      expect(requests).toHaveLength(1);
      const input = requests[0]!.body.input as Array<{ content?: Array<{ text?: string }> }>;
      expect(input.flatMap((item) => item.content?.map((part) => part.text) ?? [])).toContain(
        message
      );
    }, 20_000);

    it("keeps Unicode separators intact across a real CLI turn, native fork and continuation", async () => {
      const { request, requests } = await fixture();
      const prompt = "English prompt\u2028第二行\u2029第三段\u0085next line\n普通换行 🌍\\u2028";
      request.message = prompt;
      const first: BridgeEvent[] = [];
      await worker!.run(request, (event) => first.push(event));
      expect(first.at(-1)?.type).toBe("turn.completed");
      const threadId = first.find((event) => event.type === "thread.started")?.threadId;
      expect(threadId).toBeTruthy();

      const forkId = await withNativeFork({ ...request, threadId: threadId! }, (id) => id);
      expect(forkId).toBeTruthy();
      expect(forkId).not.toBe(threadId);
      const continued: BridgeEvent[] = [];
      await worker!.run(
        { ...request, requestId: "continued", threadId: forkId!, message: "继续" },
        (event) => continued.push(event)
      );
      expect(continued.at(-1)?.type).toBe("turn.completed");
      expect(continued.find((event) => event.type === "thread.started")?.threadId).toBe(forkId);
      expect(requests).toHaveLength(2);
      for (const entry of requests) {
        const input = entry.body.input as Array<{
          role?: string;
          content?: Array<{ text?: string }>;
        }>;
        const userTexts = input
          .filter((item) => item.role === "user")
          .flatMap((item) => item.content?.map((part) => part.text) ?? []);
        expect(userTexts).toContain(prompt);
      }
      expect(JSON.stringify(requests[1]?.body.input)).toContain("继续");
    }, 30_000);

    it("collects a child transcript without replacing the main thread", async () => {
      const { request, requests } = await fixture(false, false, false, false, true, 0, "complete");
      request.subagentModel = "gpt-5.5";
      const events: BridgeEvent[] = [];
      await worker!.run(request, (event) => events.push(event));
      expect(requests[0]?.body.model).toBe("omni-fixture");
      expect(requests.map((entry) => entry.body.model)).toContain("gpt-5.5");
      expect(events.filter((event) => event.type === "thread.started")).toHaveLength(1);
      expect(events.map((event) => event.payload)).toContainEqual(
        expect.objectContaining({
          tool: "subagent_message",
          output: "fixture completed",
          agentModel: "gpt-5.5"
        })
      );
    }, 15000);

    it("interrupts only a running child and keeps the main turn alive", async () => {
      const { request } = await fixture(false, false, false, false, true, 0, "stop");
      const events: BridgeEvent[] = [];
      let accepted: boolean | string = false;
      await worker!.run(request, (event) => {
        events.push(event);
        const data = event.payload as Record<string, string>;
        if (data.tool === "subagent_state" && data.status === "inProgress" && data.agentThreadId) {
          void worker!
            .sendAcknowledgedCommand(request.sessionId, {
              type: "task.stop",
              taskId: data.agentThreadId
            })
            .then(
              (result) => {
                accepted = result;
              },
              (error) => {
                accepted = String(error);
              }
            );
        }
      });
      expect(accepted, JSON.stringify(events)).toBe(true);
      expect(events.at(-1)?.type).toBe("turn.completed");
      expect(events.map((event) => event.payload)).toContainEqual(
        expect.objectContaining({ tool: "subagent_state", status: "interrupted" })
      );
    }, 15000);

    it("distinguishes an empty upstream completion from a final answer on the resumed thread", async () => {
      const { request } = await fixture(false, true);
      const first: BridgeEvent[] = [];
      await worker!.run(request, (event) => first.push(event));
      expect(first.some((event) => event.type === "assistant.completed")).toBe(false);
      expect(first.at(-1)).toMatchObject({
        type: "turn.completed",
        payload: { hasFinalResponse: false }
      });
      const threadId = (
        first.find((event) => event.type === "thread.started")?.payload as { threadId: string }
      ).threadId;
      const next: BridgeEvent[] = [];
      await worker!.run({ ...request, requestId: "resume", threadId }, (event) => next.push(event));
      expect(next.at(-1)).toMatchObject({
        type: "turn.completed",
        payload: { hasFinalResponse: true }
      });
    });

    it("switches a native-created thread to a managed provider without inheriting native credentials", async () => {
      const { request, requests } = await fixture();
      const file = path.join(request.runtimeHome, "config.toml");
      const native = `${request.configToml}\nexperimental_bearer_token = "native-key"\nhttp_headers = { "X-Native-Secret" = "native-secret" }\n`;
      await writeFile(file, native);
      const first: BridgeEvent[] = [];
      await worker!.run({ ...request, homeMode: "native" }, (event) => first.push(event));
      const threadId = (
        first.find((event) => event.type === "thread.started")?.payload as { threadId: string }
      ).threadId;
      await worker!.run({ ...request, requestId: "managed", threadId }, () => {});
      await worker!.run(
        { ...request, requestId: "native", threadId, homeMode: "native" },
        () => {}
      );
      expect(
        requests.map(({ authorization, nativeHeader }) => ({ authorization, nativeHeader }))
      ).toEqual([
        { authorization: "Bearer native-key", nativeHeader: "native-secret" },
        { authorization: "Bearer fixture-key", nativeHeader: "" },
        { authorization: "Bearer native-key", nativeHeader: "native-secret" }
      ]);
      expect(await readFile(file, "utf8")).toBe(native);
    }, 30_000);

    it("resumes a legacy run-specific provider using current state instead of the rollout's original provider", async () => {
      const { request, requests } = await fixture();
      const first: BridgeEvent[] = [];
      await worker!.run(request, (event) => first.push(event));
      const threadId = (
        first.find((event) => event.type === "thread.started")?.payload as { threadId: string }
      ).threadId;
      const file = (await readdir(request.runtimeHome)).find((name) =>
        /^state_\d+\.sqlite$/.test(name)
      )!;
      const db = new Database(path.join(request.runtimeHome, file));
      try {
        // 0.164 changed this value on each resume without rewriting session_meta.
        db.prepare("UPDATE threads SET model_provider = ? WHERE id = ?").run(
          "omni_legacy_request",
          threadId
        );
      } finally {
        db.close();
      }
      const resumed: BridgeEvent[] = [];
      await worker!.run({ ...request, requestId: "resume-legacy", threadId }, (event) =>
        resumed.push(event)
      );
      expect(resumed.find((event) => event.type === "thread.started")?.payload).toMatchObject({
        threadId
      });
      expect(resumed.find((event) => event.type === "turn.completed")?.payload).toMatchObject({
        hasFinalResponse: true
      });
      expect(requests).toHaveLength(2);
      expect(JSON.stringify(requests[1]?.body.input)).toContain("fixture completed");
    }, 30_000);

    it("sends skill descriptions as user context and only real tool outputs with call IDs", async () => {
      const { request, requests } = await fixture(false, false, true);
      const hints = JSON.stringify({ skill: "fixture-skill", description: "检查图片" });
      request.skills = { mode: "all", implicitSkillContext: hints };
      const first: BridgeEvent[] = [];
      await worker!.run(request, (event) => first.push(event));
      const threadId = first.find((event) => event.type === "thread.started")?.threadId;
      expect(threadId).toBeTruthy();
      await worker!.run({ ...request, requestId: "resume", threadId, message: "继续" }, () => {});

      expect(requests).toHaveLength(3);
      for (const [index, { body }] of requests.entries()) {
        const input = body.input as Array<{
          type: string;
          role?: string;
          content?: Array<{ text?: string }>;
          call_id?: string;
        }>;
        const outputs = input.filter((item) => item.type === "function_call_output");
        expect(outputs.map((item) => item.call_id)).toEqual(index === 0 ? [] : ["call-fixture"]);
        const userTexts = input
          .filter((item) => item.role === "user")
          .flatMap((item) => item.content?.map((part) => part.text) ?? []);
        expect(userTexts).toContain(request.message);
        expect(userTexts.filter((text) => text?.includes(hints))).toHaveLength(1);
      }
    }, 30_000);

    it("does not treat commentary before an image tool as a final answer", async () => {
      const { request, requests } = await fixture(false, true, true);
      const events: BridgeEvent[] = [];
      await worker!.run(request, (event) => events.push(event));
      expect(requests).toHaveLength(2);
      expect(events.find((event) => event.type === "assistant.completed")?.payload).toMatchObject({
        text: "现在检查图片。"
      });
      expect(
        events.some(
          (event) =>
            event.type === "tool.output" &&
            (event.payload as Record<string, unknown>).tool === "view_image"
        )
      ).toBe(true);
      expect(events.find((event) => event.type === "turn.completed")?.payload).toMatchObject({
        hasFinalResponse: false
      });
      const threadId = (
        events.find((event) => event.type === "thread.started")?.payload as { threadId: string }
      ).threadId;
      const resumed: BridgeEvent[] = [];
      await worker!.run({ ...request, requestId: "resume", threadId }, (event) =>
        resumed.push(event)
      );
      expect(resumed.find((event) => event.type === "turn.completed")?.payload).toMatchObject({
        hasFinalResponse: true
      });
      expect(requests).toHaveLength(3);
    }, 30_000);

    it("completes image turns and resends the image on a resumed turn", async () => {
      const { request, requests } = await fixture();
      const first: BridgeEvent[] = [];
      await worker!.run(request, (event) => first.push(event));
      expect(first.at(-1)?.type).toBe("turn.completed");
      expect(first.find((event) => event.type === "assistant.completed")?.payload).toMatchObject({
        text: "fixture completed"
      });
      const threadId = (
        first.find((event) => event.type === "thread.started")?.payload as { threadId: string }
      ).threadId;
      expect(threadId).toBeTruthy();
      const retried: BridgeEvent[] = [];
      await worker!.run({ ...request, requestId: "retry", threadId }, (event) =>
        retried.push(event)
      );
      expect(retried.at(-1)?.type).toBe("turn.completed");
      expect(requests).toHaveLength(2);
      const imageCount = (body: unknown) =>
        JSON.stringify(body).match(/data:image\/\w+;base64,/g)?.length ?? 0;
      expect(imageCount(requests[0]?.body)).toBe(1);
      expect(imageCount(requests[1]?.body)).toBeGreaterThan(imageCount(requests[0]?.body));
    }, 30_000);

    it("reports a truncated Responses stream as failed, never completed", async () => {
      const { request, requests } = await fixture(true);
      const events: BridgeEvent[] = [];
      await expect(worker!.run(request, (event) => events.push(event))).rejects.toThrow();
      expect(events.some((event) => event.type === "turn.completed")).toBe(false);
      expect(events.some((event) => event.type === "run.failed")).toBe(true);
      expect(requests).toHaveLength(1);
    }, 30_000);

    it("isolates reused CLI item ids while steering within one run", async () => {
      const { request, requests } = await fixture();
      const events: BridgeEvent[] = [];
      let steered = false;
      await worker!.run(request, (event) => {
        events.push(event);
        if (!steered && event.type === "assistant.completed") {
          steered = true;
          expect(worker!.steer(request.sessionId, "Also inspect the second city.")).toBe(true);
        }
      });
      expect(requests, JSON.stringify(events)).toHaveLength(2);
      const replies = events.filter((event) => event.type === "assistant.completed");
      expect(replies).toHaveLength(2);
      const firstId = (replies[0]?.payload as { itemId: string }).itemId;
      expect(replies[1]?.payload).toMatchObject({
        itemId: `s1:${firstId}`,
        text: "fixture completed"
      });
      expect(events.filter((event) => event.type === "turn.completed")).toHaveLength(1);
      expect(events.at(-1)?.type).toBe("turn.completed");
      expect(
        events.every((event, index) => index === 0 || event.seq > events[index - 1]!.seq)
      ).toBe(true);
      expect(JSON.stringify(requests[1]?.body)).toContain("Also inspect the second city.");
    }, 30_000);

    it("interrupts an in-flight streaming response via turn/steer and isolates item ids", async () => {
      const { request, requests } = await fixture(false, false, false, false, false, 3_500);
      const events: BridgeEvent[] = [];
      let steered = false;
      await worker!.run(request, (event) => {
        events.push(event);
        if (!steered && event.type === "assistant.delta") {
          steered = true;
          expect(worker!.steer(request.sessionId, "Stop current draft and switch now")).toBe(true);
        }
      });

      expect(steered).toBe(true);
      expect(requests, JSON.stringify(events)).toHaveLength(2);
      expect(requests[1]!.at - requests[0]!.at).toBeLessThan(2_500);
      expect(JSON.stringify(requests[1]?.body)).toContain("Stop current draft and switch now");
      expect(events.filter((event) => event.type === "turn.started")).toHaveLength(1);
      expect(events.filter((event) => event.type === "turn.completed")).toHaveLength(1);
      const deltas = events
        .filter((event) => event.type === "assistant.delta")
        .map((event) => String((event.payload as { itemId?: string })?.itemId ?? ""));
      expect(deltas[0]).toBeTruthy();
      expect(deltas.some((id) => id === `s1:${deltas[0]}`)).toBe(true);
    }, 30_000);

    it("injects live mid-turn steer via turn/steer during active tool execution", async () => {
      const { request, requests } = await fixture(false, false, false, false, true);
      const events: BridgeEvent[] = [];
      let steered = false;
      // Ubuntu 24.04 runners restrict bubblewrap user namespaces for read-only/workspace-write;
      // use danger-full-access here just like run-manager-responses.test.ts so exec_command runs.
      await worker!.run({ ...request, sandbox: "danger-full-access" }, (event) => {
        events.push(event);
        if (!steered && event.type === "tool.started") {
          steered = true;
          expect(worker!.steer(request.sessionId, "PIVOT_NOW: stop old plan")).toBe(true);
        }
      });

      expect(steered).toBe(true);
      expect(requests, JSON.stringify(events)).toHaveLength(2);
      const secondBody = JSON.stringify(requests[1]?.body);
      expect(secondBody).toContain("step1_done");
      expect(secondBody).toContain("PIVOT_NOW: stop old plan");
      expect(events.filter((event) => event.type === "turn.started")).toHaveLength(1);
      expect(events.filter((event) => event.type === "turn.completed")).toHaveLength(1);
      const replies = events.filter((event) => event.type === "assistant.completed");
      expect(replies).toHaveLength(1);
      expect(String((replies[0]?.payload as { itemId?: string })?.itemId ?? "")).toMatch(/^s1:/);
    }, 30_000);

    it("streams reasoning and assistant deltas incrementally and forwards explicit reasoningEffort", async () => {
      const { request, requests } = await fixture(false, false, false, true);
      const events: BridgeEvent[] = [];
      await worker!.run({ ...request, reasoningEffort: "high" }, (event) => events.push(event));

      const reasoningDeltas = events
        .filter((event) => event.type === "reasoning.delta")
        .map((event) => event.payload as Record<string, unknown>);
      const assistantDeltas = events
        .filter((event) => event.type === "assistant.delta")
        .map((event) => event.payload as Record<string, unknown>);

      expect(reasoningDeltas.some((p) => p.delta === "先检查配置")).toBe(true);
      expect(reasoningDeltas.some((p) => p.delta === "再回复。")).toBe(true);
      expect(reasoningDeltas.at(-1)).toMatchObject({
        phase: "completed",
        text: "先检查配置再回复。"
      });

      expect(assistantDeltas.map((p) => p.delta)).toEqual(["fixture ", "completed"]);
      expect(events.find((event) => event.type === "assistant.completed")?.payload).toMatchObject({
        text: "fixture completed"
      });
      expect((requests[0]?.body.reasoning as Record<string, unknown> | undefined)?.effort).toBe(
        "high"
      );
    }, 30_000);

    it("emits zero reasoning events when the model produces no reasoning", async () => {
      const { request } = await fixture(false, false, false, false);
      const events: BridgeEvent[] = [];
      await worker!.run(request, (event) => events.push(event));
      expect(events.some((event) => event.type === "reasoning.delta")).toBe(false);
      expect(events.filter((event) => event.type === "assistant.delta").length).toBeGreaterThan(0);
    }, 30_000);
  }
);
