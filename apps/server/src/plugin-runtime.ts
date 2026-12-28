import { OmniKernel, type OmniTimelineEvent } from "@codex-omni/plugin-sdk";
import type { BridgeEvent } from "@codex-omni/protocol";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import type { InstalledPluginDto, PluginHostOptions } from "./plugin-host.js";
import { spawnExtension, type ExtensionProcess } from "./plugin-process.js";
import type { RealtimeBroadcastEvent } from "./realtime-hub.js";
import { mkdir } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

const failure = (statusCode: number, message: string) =>
  Object.assign(new Error(message), { statusCode });
export function createPluginRuntime(
  app: FastifyInstance,
  options: PluginHostOptions,
  storage: (id: string, op: string, key: string, value: unknown) => unknown
) {
  const { store, auth } = options;
  const kernel = new OmniKernel({ target: "server" });
  const live = new Map<string, ExtensionProcess>();
  const failures = new Map<string, number>();
  const targets = new Map<string, { dto: InstalledPluginDto; entry: string }>();
  const get = (id: string, key: string) => {
    const worker = live.get(id);
    if (!worker?.actions.has(key)) throw failure(404, "未找到插件处理器 " + key);
    return worker;
  };
  async function executeTool(id: string, sessionId: string, args: Record<string, unknown>) {
    const [pluginId, name] = id.split("/");
    const session = store.getSession(sessionId);
    const project = session && store.getProject(session.projectId);
    if (!project) throw failure(404, "会话或工程不存在");
    const key = "tool:" + name;
    const worker = get(pluginId!, key);
    const context = { sessionId, projectId: project.id, cwd: project.realPath };
    const notify = (type: string, payload: unknown) =>
      options.realtimeHub.broadcastGlobal({ type, sessionId, projectId: project.id, payload });
    notify("plugin.tool.started", { id });
    try {
      const value = await worker.call(key, { args, context });
      notify("plugin.tool.completed", { id });
      return value;
    } catch (error) {
      notify("plugin.tool.failed", { id });
      throw error;
    }
  }
  async function install(dto: InstalledPluginDto, entry: string) {
    const id = dto.id;
    if (!entry || !dto.enabled) {
      targets.delete(id);
      failures.delete(id);
      await kernel.uninstallPlugin(id);
      return;
    }
    targets.set(id, { dto, entry });
    failures.delete(id);
    // Host resolves inter-plugin dependencies, child resolves its local server services.
    await kernel.hotReloadPlugin(
      { ...dto.manifest, activationEvents: ["onStartup"], inject: [] },
      () => ({
        async activate(ctx) {
          if (ctx.hasPermission("server:fs"))
            await mkdir(path.resolve(options.pluginsDir, id, "files"), { recursive: true });
          const worker = spawnExtension(
            ctx,
            entry,
            options,
            (op, key, value) => storage(id, op, key, value),
            executeTool,
            (reason) => {
              const attempts = (failures.get(id) ?? 0) + 1;
              failures.set(id, attempts);
              app.log.warn({ id, reason, attempts }, "Extension crashed");
              if (attempts <= 2)
                ctx.setTimeout(() => void kernel.restartPlugin(id), attempts * 300);
              else void kernel.reportPluginRenderFault(id, "server", new Error(reason));
            }
          );
          await worker.start();
          if (ctx.scope.isDisposed) return;
          live.set(id, worker);
          ctx.onDispose(() => {
            if (live.get(id) === worker) live.delete(id);
          });
        }
      }),
      { enabled: true, settings: dto.settings, grantedPermissions: dto.manifest.permissions }
    );
    const err = kernel.diagnostics().find((p) => p.id === id)?.lastError;
    if (err) app.log.warn({ id, err }, "Server plugin activation failed");
  }
  async function dispatch(req: FastifyRequest, reply: FastifyReply) {
    const { id, "*": rest } = req.params as { id: string; "*": string };
    const prefix = req.routeOptions.url?.startsWith("/ext/") ? "webhook" : "rpc";
    const route = "/" + rest.replace(/^\/+|\/+$/g, "");
    const key = prefix + ":" + req.method + ":" + route;
    const headers = Object.fromEntries(
      Object.entries(req.headers).filter(
        ([name]) =>
          !["cookie", "x-csrf-token", "proxy-authorization"].includes(name) &&
          (name !== "authorization" || prefix === "webhook")
      )
    );
    const controller = new AbortController();
    const abort = () => controller.abort();
    reply.raw.once("close", abort);
    try {
      return (
        (await get(id, key).call(
          key,
          {
            params: { "*": route },
            query: req.query,
            headers,
            body: req.body,
            userId: req.user?.id
          },
          controller.signal
        )) ?? null
      );
    } finally {
      reply.raw.off("close", abort);
    }
  }
  app.all("/api/plugins/:id/rpc/*", { preHandler: auth }, dispatch);
  app.route({ method: ["GET", "POST", "PUT"], url: "/ext/:id/*", handler: dispatch });
  app.post("/api/plugins/:id/messages/:channel", { preHandler: auth }, async (req) => {
    const { id, channel } = req.params as { id: string; channel: string };
    const key = "message:" + channel;
    await get(id, key).call(key, { payload: req.body, client: { userId: req.user?.id } });
    return { ok: true };
  });
  app.get("/api/plugins/_runtime/sessions", { preHandler: auth }, async () =>
    store.db
      .prepare(
        `
    SELECT s.id,s.project_id AS projectId,s.title,s.client_type AS clientType,s.provider_id AS providerId,
      s.model,s.archived_at AS archivedAt,s.status,s.updated_at AS updatedAt,s.last_message_at AS lastMessageAt,
      r.status AS runStatus,r.reason AS stopReason,r.id AS lastRunId,r.ended_at AS endedAt,
      (SELECT count(*) FROM approval_requests a WHERE a.session_id=s.id AND a.status='pending') AS pendingApprovals
    FROM sessions s LEFT JOIN runs r ON r.id=(SELECT id FROM runs WHERE session_id=s.id ORDER BY started_at DESC,rowid DESC LIMIT 1)
    ORDER BY s.pinned_at DESC,coalesce(s.last_message_at,s.updated_at) DESC`
      )
      .all()
  );
  app.get("/api/plugins/_runtime/diagnostics", { preHandler: auth }, async () =>
    kernel.diagnostics().map((row) => ({
      ...row,
      restarts: failures.get(row.id) ?? 0,
      process: live.get(row.id)?.stats()
    }))
  );
  app.post("/api/plugins/:id/restart", { preHandler: auth }, async (req) => {
    const { id } = req.params as { id: string };
    if (!targets.has(id)) throw failure(404, "服务端插件未启用");
    failures.delete(id);
    await kernel.restartPlugin(id);
    return kernel.diagnostics().find((p) => p.id === id);
  });
  app.get("/api/plugins/_runtime/agents", { preHandler: auth }, async () => {
    const tools = [],
      models = [];
    for (const [id, worker] of live)
      for (const [key, meta] of worker.actions) {
        if (key.startsWith("tool:"))
          tools.push({
            id: id + "/" + key.slice(5),
            description: meta?.description,
            inputSchema: meta?.inputSchema
          });
        if (key.startsWith("agent:")) {
          const list = await worker.call(key, { list: true }).catch(() => []);
          if (Array.isArray(list))
            for (const item of list)
              if (typeof item?.id === "string")
                models.push({
                  id: "omni:" + id + "/" + key.slice(6) + "/" + item.id,
                  label: meta?.name + " · " + item.label
                });
        }
      }
    return { tools, models };
  });
  app.post("/api/plugins/_runtime/tools", { preHandler: auth }, async (req) => {
    const { id, sessionId, args } = z
      .object({ id: z.string(), sessionId: z.string(), args: z.record(z.string(), z.unknown()) })
      .parse(req.body);
    return (await executeTool(id, sessionId, args)) ?? null;
  });
  const turns = new Map<string, AbortController>();
  return {
    kernel,
    install,
    isActive: (sessionId: string) => turns.has(sessionId),
    publish(event: RealtimeBroadcastEvent) {
      const hook = event.type.replaceAll(".", ":");
      for (const worker of live.values()) worker.hook(hook, event);
    },
    cancel(sessionId: string) {
      turns.get(sessionId)?.abort();
    },
    async run(
      input: {
        model: string;
        sessionId: string;
        requestId: string;
        projectId: string;
        cwd: string;
        prompt: string;
      },
      emit: (event: BridgeEvent) => void
    ) {
      const [id, adapter, ...model] = input.model.slice(5).split("/");
      const key = "agent:" + adapter;
      const worker = get(id!, key);
      let seq = 0;
      const controller = new AbortController();
      turns.set(input.sessionId, controller);
      const event = (type: BridgeEvent["type"], payload: unknown) =>
        emit({
          protocolVersion: 1,
          requestId: input.requestId,
          projectId: input.projectId,
          sessionId: input.sessionId,
          seq: ++seq,
          type,
          payload
        });
      const output = (item: OmniTimelineEvent) => {
        const payload = {
          itemId: item.id,
          text: item.content,
          delta: item.content,
          tool: item.toolName,
          output: item.content
        };
        switch (item.kind) {
          case "assistant":
            event("assistant.completed", payload);
            break;
          case "reasoning":
            event("reasoning.delta", payload);
            break;
          case "tool_call":
            event("tool.started", payload);
            break;
          case "tool_result":
            event("tool.output", payload);
            break;
        }
      };
      try {
        await worker.call(
          key,
          { ...input, model: model.join("/") },
          controller.signal,
          output,
          input.sessionId
        );
        event("turn.completed", { endedAt: Date.now() });
      } finally {
        if (turns.get(input.sessionId) === controller) turns.delete(input.sessionId);
      }
    }
  };
}
export type PluginRuntime = ReturnType<typeof createPluginRuntime>;
