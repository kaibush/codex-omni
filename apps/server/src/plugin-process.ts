import { fork } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  type OmniPluginContext,
  type OmniPluginPermission,
  type OmniTimelineEvent,
  withDeadline
} from "@codex-omni/plugin-sdk";
import type { PluginHostOptions } from "./plugin-host.js";
import type { RealtimeBroadcastEvent } from "./realtime-hub.js";

const requireModule = createRequire(import.meta.url);
const worker = fileURLToPath(
  new URL(
    import.meta.url.endsWith(".ts") ? "plugin-worker.ts" : "plugin-worker.js",
    import.meta.url
  )
);
const sdk = path.dirname(requireModule.resolve("@codex-omni/plugin-sdk"));
const zod = path.dirname(requireModule.resolve("zod"));
const gates: Record<string, OmniPluginPermission> = {
  rpc: "server:rpc",
  webhook: "server:webhook",
  message: "server:rpc",
  tool: "server:ai-tools",
  agent: "server:ai-tools"
};
type Call = {
  resolve(value: unknown): void;
  reject(error: Error): void;
  onEvent?: ((event: OmniTimelineEvent) => void) | undefined;
  sessionId?: string | undefined;
};
export function spawnExtension(
  ctx: OmniPluginContext,
  entry: string,
  options: PluginHostOptions,
  storage: (operation: string, key: string, value: unknown) => unknown,
  executeTool: (id: string, sessionId: string, args: Record<string, unknown>) => Promise<unknown>,
  crashed: (reason: string) => void
) {
  const id = ctx.pluginId;
  const root = path.resolve(options.pluginsDir, id);
  const database = path.join(root, "data.sqlite");
  const permits = ctx.hasPermission;
  const reads = [
    worker,
    path.resolve(root, ctx.manifest.version),
    sdk,
    zod,
    path.join(path.dirname(sdk), "package.json"),
    path.resolve(path.dirname(worker), "../package.json"),
    path.resolve(path.dirname(worker), "../node_modules/@codex-omni/plugin-sdk"),
    path.resolve(path.dirname(sdk), "node_modules"),
    path.resolve(path.dirname(worker), "../node_modules/zod")
  ];
  const writes: string[] = [];
  if (permits("server:sqlite")) {
    reads.push(database + "*");
    writes.push(database + "*");
  }
  if (permits("server:fs")) {
    reads.push(root);
    writes.push(path.join(root, "files") + "/*");
  }
  const child = fork(worker, [], {
    cwd: root,
    env: { TZ: process.env.TZ },
    silent: true,
    execArgv: [
      "--max-old-space-size=128",
      "--permission",
      ...reads.map((p) => "--allow-fs-read=" + p),
      ...writes.map((p) => "--allow-fs-write=" + p),
      ...(permits("server:process") ? ["--allow-child-process"] : [])
    ]
  });
  const actions = new Map<string, any>();
  const calls = new Map<number, Call>();
  let seq = 0,
    ready = false,
    stopped = false,
    lastError = "",
    count = 0,
    totalMs = 0;
  child.stdout?.resume();
  child.stderr?.on("data", (chunk) => {
    lastError = (lastError + String(chunk)).slice(-1500);
  });
  function post(message: object) {
    if (child.connected)
      child.send(message, (error) => {
        if (error) lastError = error.message;
      });
  }
  const exited = new Promise<void>((resolve) => {
    const finish = (reason: string) => {
      if (stopped) return;
      stopped = true;
      for (const call of calls.values()) call.reject(new Error(reason));
      calls.clear();
      actions.clear();
      resolve();
      if (ready && !ctx.scope.isDisposed) crashed(reason);
    };
    child.once("error", (e) => finish(e.message));
    child.once("exit", (code) => finish("Extension exited (" + code + ") " + lastError));
  });
  ctx.onDispose(async () => {
    post({ op: "dispose" });
    await withDeadline(exited, 400, "dispose").catch(() => child.kill("SIGKILL"));
    await exited;
  });
  ctx.settings.onChange((data) => post({ op: "settings", pluginId: id, data }));
  child.on("message", (msg: any) => {
    if (ctx.scope.isDisposed || !msg || typeof msg !== "object") return;
    const current = calls.get(msg.id);
    const data = msg.data;
    switch (msg.op) {
      case "register": {
        if (typeof msg.key !== "string" || msg.key.length > 320) return;
        const permission = gates[msg.key.split(":")[0]];
        if (permission && permits(permission)) actions.set(msg.key, msg.meta);
        break;
      }
      case "remove":
        actions.delete(msg.key);
        break;
      case "warning":
        lastError = String(msg.error).slice(0, 800);
        break;
      case "response":
        if (msg.error) current?.reject(new Error(String(msg.error)));
        else current?.resolve(data);
        break;
      case "event":
        if (current?.onEvent && typeof msg.event?.content === "string") current.onEvent(msg.event);
        break;
      case "publish": {
        if (!permits("server:rpc") || typeof msg.channel !== "string") return;
        const event = { type: "plugin:rpc:" + id + ":" + msg.channel, payload: msg.payload };
        if (msg.target?.projectId)
          options.realtimeHub.broadcastProject(msg.target.projectId, event);
        else options.realtimeHub.broadcastGlobal(event);
        break;
      }
      case "tool":
      case "get":
      case "set":
      case "delete": {
        void Promise.resolve()
          .then(() => {
            if (msg.op === "tool") {
              const session = calls.get(data.turnId)?.sessionId;
              if (!session || !permits("server:ai-tools"))
                throw new Error("No active adapter turn");
              return executeTool(data.tool, session, data.args);
            }
            if (!permits("storage:kv")) throw new Error("Missing storage:kv");
            return storage(msg.op, data.key, data.value);
          })
          .then(
            (value) => post({ op: "response", id: msg.id, data: value }),
            (error) => post({ op: "response", id: msg.id, error: String(error) })
          );
      }
    }
  });
  async function call(
    key: string,
    data: unknown,
    signal?: AbortSignal,
    onEvent?: Call["onEvent"],
    sessionId?: string
  ) {
    if (stopped || ctx.scope.isDisposed) throw new Error("Extension unavailable");
    signal?.throwIfAborted();
    const requestId = ++seq,
      start = Date.now();
    const request = new Promise<unknown>((resolve, reject) => {
      calls.set(requestId, { resolve, reject, onEvent, sessionId });
      post({ op: key ? "call" : "start", key, id: requestId, data });
    });
    try {
      return await withDeadline(
        request,
        onEvent ? 7200000 : 10000,
        "Extension " + key,
        signal ?? ctx.scope.signal
      );
    } catch (error) {
      post({ op: "abort", id: requestId });
      if (!signal?.aborted && String(error).endsWith(" timed out")) child.kill("SIGKILL");
      throw error;
    } finally {
      calls.delete(requestId);
      count++;
      totalMs += Date.now() - start;
    }
  }
  return {
    actions,
    call,
    async start() {
      await call("", {
        entry: pathToFileURL(entry).href,
        manifest: ctx.manifest,
        settings: ctx.settings.getAll(),
        database
      });
      ready = true;
    },
    hook(name: string, data: RealtimeBroadcastEvent) {
      if (permits("workspace:read")) post({ op: "hook", name, data });
    },
    stats: () => ({
      pid: child.pid,
      count,
      totalMs,
      inFlight: calls.size,
      lastError,
      actions: [...actions.keys()]
    })
  };
}
export type ExtensionProcess = ReturnType<typeof spawnExtension>;
