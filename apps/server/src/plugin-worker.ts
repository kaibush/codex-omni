/** One process per installed server entry. Only JSON crosses the host boundary. */
import { registerHooks } from "node:module";
import { DatabaseSync, constants, type SQLInputValue } from "node:sqlite";
import {
  OmniKernel,
  OmniServices,
  parseCron,
  type OmniPluginManifest,
  type OmniServerAiAdapterDefinition,
  type OmniServerAiToolDefinition,
  type OmniServerHttpRouterService,
  type OmniServerDatabaseService
} from "@codex-omni/plugin-sdk";

const kernel = new OmniKernel({ target: "server" });
const send = (message: unknown) => {
  if (process.connected) process.send?.(message as object);
};
const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
const controllers = new Map<number, AbortController>();
const actions = new Map<string, (value: any, signal: AbortSignal, id: number) => unknown>();
let seq = 0;
function host<T>(op: string, data: unknown) {
  return new Promise<T>((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve: (value) => resolve(value as T), reject });
    send({ op, data, id });
  });
}
function expose(key: string, action: NonNullable<ReturnType<typeof actions.get>>, meta?: unknown) {
  if (actions.has(key)) throw new Error("Duplicate plugin registration " + key);
  actions.set(key, action);
  send({ op: "register", key, meta });
  return () => {
    if (actions.delete(key)) send({ op: "remove", key });
  };
}
async function start(input: {
  manifest: OmniPluginManifest;
  settings: Record<string, unknown>;
  entry: string;
  database: string;
}) {
  const { manifest } = input;
  const sdk = import.meta.resolve("@codex-omni/plugin-sdk");
  const allowed = new Set(manifest.permissions);
  if (!allowed.has("server:network")) {
    for (const name of ["fetch", "WebSocket", "EventSource"])
      Reflect.deleteProperty(globalThis, name);
  }
  registerHooks({
    resolve(specifier, context, next) {
      if (specifier === "@codex-omni/plugin-sdk") return { shortCircuit: true, url: sdk };
      const name = specifier.replace(/^node:/, "").split("/")[0]!;
      if (
        (!allowed.has("server:network") &&
          /^(http|https|http2|net|tls|dns|dgram|undici)$/.test(name)) ||
        (!allowed.has("server:process") && /^(child_process|cluster|worker_threads)$/.test(name)) ||
        (!allowed.has("server:fs") && /^(fs|sqlite)$/.test(name))
      )
        throw new Error("Plugin import denied: " + name);
      return next(specifier, context);
    }
  });
  kernel.provideScopedService(OmniServices.ServerDb, (_, scope) => {
    let db: DatabaseSync | undefined;
    const open = () => {
      if (!db) {
        db = new DatabaseSync(input.database);
        if (typeof db.setAuthorizer === "function") {
          db.setAuthorizer((code) =>
            code === constants.SQLITE_ATTACH || code === constants.SQLITE_DETACH
              ? constants.SQLITE_DENY
              : constants.SQLITE_OK
          );
        }
        scope.onDispose(() => db?.close());
      }
      return db;
    };
    const isolatedSql = (sql: string) => {
      // Node 22 has no SQLite authorizer. Reject attachment commands before
      // preparing/executing SQL, ignoring quoted values, identifiers and comments.
      if (typeof db?.setAuthorizer === "function") return sql;
      const tokens = sql.replace(
        /'(?:''|[^'])*'|"(?:""|[^"])*"|\x60(?:\x60\x60|[^\x60])*\x60|\[[^\]]*\]|--[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g,
        " "
      );
      if (/\b(?:ATTACH|DETACH)\b/i.test(tokens)) {
        throw new Error("SQLite ATTACH/DETACH is not allowed for plugins");
      }
      return sql;
    };
    const service: OmniServerDatabaseService = {
      kvGet: (key) => host("get", { key }),
      kvSet: (key, value) => host("set", { key, value }),
      kvDelete: (key) => host("delete", { key }),
      querySqlite<T>(sql: string, params: unknown[] = []) {
        return open()
          .prepare(isolatedSql(sql))
          .all(...(params as SQLInputValue[])) as T[];
      },
      execSqlite(sql) {
        open().exec(isolatedSql(sql));
      }
    };
    return service;
  });
  kernel.provideScopedService(OmniServices.ServerCron, (_, scope) => ({
    schedule(spec, task) {
      const matches = typeof spec === "string" ? parseCron(spec) : null;
      const interval = typeof spec === "number" ? spec : 1000;
      if (!Number.isInteger(interval) || interval < 10 || interval > 2147483647)
        throw new Error("Invalid interval");
      let last = Math.floor(Date.now() / 60000),
        running = false;
      return scope.setInterval(async () => {
        const minute = Math.floor(Date.now() / 60000);
        if (running || (matches && (last === minute || !matches(new Date())))) return;
        last = minute;
        running = true;
        try {
          await task();
        } catch (e) {
          send({ op: "warning", error: String(e) });
        } finally {
          running = false;
        }
      }, interval);
    }
  }));
  kernel.provideScopedService(OmniServices.ServerHttp, () => {
    const bind =
      (prefix: string): OmniServerHttpRouterService["route"] =>
      (method, path, fn) =>
        expose(prefix + ":" + method + ":/" + path.replace(/^\/+|\/+$/g, ""), (req, signal) =>
          fn({ ...req, signal })
        );
    return { route: bind("rpc"), webhook: bind("webhook") };
  });
  kernel.provideScopedService(OmniServices.ServerRealtime, () => ({
    publish(channel, payload, target) {
      send({ op: "publish", channel, payload, target });
    },
    onClientMessage(channel, fn) {
      return expose("message:" + channel, (req) => fn(req.payload, req.client));
    }
  }));
  kernel.provideScopedService(OmniServices.ServerAi, () => ({
    registerTool(tool: OmniServerAiToolDefinition) {
      return expose(
        "tool:" + tool.name,
        (req) =>
          kernel.hooks.runAround("tool:execute", req, async (value) =>
            tool.execute(value.args, value.context)
          ),
        { description: tool.description, inputSchema: tool.inputSchema }
      );
    },
    registerAgentAdapter(agent: OmniServerAiAdapterDefinition) {
      return expose(
        "agent:" + agent.id,
        (req, signal, id) =>
          req.list
            ? agent.listModels()
            : agent.runTurn({
                ...req,
                signal,
                executeTool: (tool: string, args: Record<string, unknown>) =>
                  host("tool", { turnId: id, tool, args }),
                emitEvent: (event: unknown) => {
                  if (!signal.aborted) send({ op: "event", id, event });
                }
              }),
        { name: agent.displayName }
      );
    }
  }));
  kernel.registerPlugin({
    manifest: { ...manifest, dependencies: {}, activationEvents: ["onStartup"] },
    settings: input.settings,
    loader: async () => (await import(input.entry)).default
  });
  await kernel.start();
  const status = kernel.diagnostics()[0];
  if (status?.state !== "active")
    throw new Error(status?.lastError || "Missing: " + status?.missing.join(","));
}
process.on("disconnect", () => process.exit());
process.on("message", async (msg: any) => {
  const { id, op, data } = msg;
  if (op === "response") {
    const callback = pending.get(id);
    pending.delete(id);
    if (msg.error) callback?.reject(new Error(msg.error));
    else callback?.resolve(data);
    return;
  }
  if (op === "abort") {
    controllers.get(id)?.abort();
    return;
  }
  if (op === "settings") {
    kernel.updatePluginSettings(msg.pluginId, data);
    return;
  }
  if (op === "dispose") {
    await kernel.dispose();
    process.exit();
  }
  if (op === "hook") {
    void kernel.hooks.emit(msg.name, data);
    return;
  }
  const controller = new AbortController();
  controllers.set(id, controller);
  try {
    const fn = actions.get(msg.key);
    if (op !== "start" && !fn) throw new Error("Unknown plugin action");
    const result = op === "start" ? await start(data) : await fn!(data, controller.signal, id);
    send({ op: "response", id, data: result });
  } catch (error) {
    send({ op: "response", id, error: String(error) });
  } finally {
    controllers.delete(id);
  }
});
