import http from "node:http";
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { z } from "zod/v3";
import type { Store } from "@codex-omni/db";
import type { TunnelSocketLike } from "@codex-omni/node-tunnel";
import { TUNNEL_ACTOR_HEADER, TUNNEL_AUTH_HEADER } from "../auth.js";
import { LoginThrottle, loginRetryMessage } from "../login-throttle.js";
import { MAX_PLUGIN_ARCHIVE_BYTES } from "../plugin-host.js";
import type { ListenTarget } from "../server-app.js";
import { HubStore, HubStoreError } from "./hub-store.js";
import type { TunnelBroker } from "./tunnel-broker.js";
import type { HubLocalNodeMeta } from "./types.js";

export interface HubRoutesOptions {
  store: Store;
  hubStore: HubStore;
  broker: TunnelBroker;
  auth: preHandlerHookHandler;
  localNodeEnabled: boolean;
  getLocalListenTarget: () => ListenTarget | null;
  localTunnelAuthSecret?: string;
}

const DEFAULT_LOCAL_META: HubLocalNodeMeta = {
  name: "本机",
  tags: [],
  color: null,
  icon: null
};

export function readHubLocalNodeMeta(store: Store): HubLocalNodeMeta {
  const stored = store.getSettings({ hubLocalNode: DEFAULT_LOCAL_META }).hubLocalNode;
  if (!stored || typeof stored !== "object") {
    return { ...DEFAULT_LOCAL_META };
  }
  const obj = stored as Partial<HubLocalNodeMeta>;
  return {
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 80) : "本机",
    tags: Array.isArray(obj.tags)
      ? obj.tags.map((item) => String(item).trim()).filter(Boolean).slice(0, 24)
      : [],
    color: typeof obj.color === "string" ? obj.color : null,
    icon: typeof obj.icon === "string" ? obj.icon : null
  };
}

function deriveHubUrl(req: FastifyRequest): string {
  const configuredOrigin = (process.env.CODEX_OMNI_ORIGIN ?? "")
    .split(",")
    .map((v) => v.trim())
    .filter((v) => v && v !== "*")[0];

  const forwardedPrefix =
    typeof req.headers["x-forwarded-prefix"] === "string"
      ? req.headers["x-forwarded-prefix"].replace(/\/+$/, "")
      : "";

  if (configuredOrigin) {
    return `${configuredOrigin.replace(/\/+$/, "")}${forwardedPrefix}`;
  }

  const forwardedProto =
    typeof req.headers["x-forwarded-proto"] === "string"
      ? req.headers["x-forwarded-proto"].split(",")[0]?.trim()
      : undefined;
  const proto = forwardedProto || req.protocol || "http";

  const forwardedHost =
    typeof req.headers["x-forwarded-host"] === "string"
      ? req.headers["x-forwarded-host"].split(",")[0]?.trim()
      : undefined;
  const host = forwardedHost || req.headers.host || "127.0.0.1:8790";

  return `${proto}://${host}${forwardedPrefix}`;
}

function buildAgentCommand(hubUrl: string, token: string): string {
  // The Hub already holds the preset name and tags for this token.
  const quotedUrl = hubUrl.replaceAll("'", "'\\''");
  return `codex-omni agent --hub '${quotedUrl}' --token ${token}`;
}

function buildSystemdUnit(hubUrl: string): string {
  // Register once in the foreground. Restarts reuse node-credentials.json.
  const url = JSON.stringify(hubUrl).replaceAll("%", "%%").replaceAll("$", "$$$$");
  return [
    "[Unit]",
    "Description=Codex Omni Remote Node Agent",
    "After=network-online.target",
    "Wants=network-online.target",
    "",
    "[Service]",
    "Type=simple",
    "User=codex-omni",
    "WorkingDirectory=/var/lib/codex-omni-agent",
    `ExecStart=/usr/bin/env codex-omni agent --hub ${url}`,
    "Restart=always",
    "RestartSec=5",
    "",
    "[Install]",
    "WantedBy=multi-user.target",
    ""
  ].join("\n");
}

function assertSafeDistributionUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw Object.assign(new Error("仅支持 http:// 或 https:// 插件下载地址"), { statusCode: 400 });
  }
  if (parsed.username || parsed.password) {
    throw Object.assign(new Error("插件下载地址不能包含用户凭据"), { statusCode: 400 });
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "169.254.169.254" ||
    host === "metadata.google.internal" ||
    host === "metadata" ||
    host.startsWith("169.254.") ||
    host.startsWith("fe80:") ||
    host.startsWith("::ffff:169.254.")
  ) {
    throw Object.assign(new Error("禁止访问云元数据或链路本地地址"), { statusCode: 400 });
  }
  return parsed;
}

function handleHubError(error: unknown, reply: FastifyReply) {
  if (error instanceof HubStoreError) {
    return reply.code(error.statusCode).send({ code: error.code, error: error.message });
  }
  throw error;
}

async function readStreamToBuffer(stream: AsyncIterable<Uint8Array | Buffer>): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks);
}

const createEnrollmentTokenSchema = z.object({
  name: z.string().trim().max(80).optional(),
  nodeId: z.string().trim().max(48).optional(),
  tags: z.array(z.string().trim().max(32)).max(24).optional(),
  maxUses: z.number().int().min(1).max(1000).optional(),
  expiresInMinutes: z.number().positive().max(60 * 24 * 365).optional()
});

const enrollBodySchema = z.object({
  token: z.string().min(1),
  nodeId: z.string().trim().max(48).optional(),
  name: z.string().trim().max(80).optional(),
  tags: z.array(z.string().trim().max(32)).max(24).optional(),
  platform: z.string().trim().max(64).optional(),
  arch: z.string().trim().max(64).optional(),
  agentVersion: z.string().trim().max(64).optional(),
  capabilities: z.record(z.string(), z.unknown()).optional()
});

const updateNodeSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  tags: z.array(z.string().trim().max(32)).max(24).optional(),
  color: z.string().trim().max(32).nullable().optional(),
  icon: z.string().trim().max(64).nullable().optional(),
  enabled: z.boolean().optional(),
  sortOrder: z.number().int().optional()
});

const distributeProvidersSchema = z.object({
  sourceNodeId: z.string().min(1),
  providerIds: z.array(z.string().min(1)).optional(),
  targetNodeIds: z.array(z.string().min(1)).min(1),
  mode: z.enum(["merge", "replace"]).optional().default("merge")
});

const distributePluginsSchema = z.object({
  targetNodeIds: z.array(z.string().min(1)).min(1),
  registryUrl: z.string().url().optional(),
  packageId: z.string().min(1).max(128).optional(),
  version: z.string().min(1).max(64).optional(),
  archiveBase64: z.string().min(1).optional()
});

export function registerHubRoutes(app: FastifyInstance, options: HubRoutesOptions): void {
  const {
    store,
    hubStore,
    broker,
    auth,
    localNodeEnabled,
    getLocalListenTarget,
    localTunnelAuthSecret
  } = options;

  const enrollThrottle = new LoginThrottle({
    maxAttempts: 20,
    windowMs: 60_000,
    lockMs: 60_000
  });

  async function callNodeRaw(
    nodeId: string,
    method: string,
    path: string,
    body: Buffer | null,
    contentType: string | null,
    actor: string
  ): Promise<{ statusCode: number; body: Buffer }> {
    const headers: Record<string, string> = {
      [TUNNEL_ACTOR_HEADER]: actor,
      accept: "application/json"
    };
    if (contentType) {
      headers["content-type"] = contentType;
    }
    if (body) {
      headers["content-length"] = String(body.byteLength);
    }

    if (nodeId === "local") {
      if (!localNodeEnabled) {
        throw Object.assign(new Error("主控未启用本机节点"), { statusCode: 404 });
      }
      const target = getLocalListenTarget();
      if (!target || (!target.socketPath && target.port === undefined)) {
        throw Object.assign(new Error("本机节点尚未就绪"), { statusCode: 503 });
      }
      if (localTunnelAuthSecret) {
        headers[TUNNEL_AUTH_HEADER] = localTunnelAuthSecret;
      }
      headers["host"] = "127.0.0.1";

      return await new Promise<{ statusCode: number; body: Buffer }>((resolve, reject) => {
        const reqOpts: http.RequestOptions = target.socketPath
          ? { socketPath: target.socketPath, method, path, headers }
          : { host: target.host ?? "127.0.0.1", port: target.port, method, path, headers };
        const req = http.request(reqOpts, (res) => {
          const chunks: Buffer[] = [];
          res.on("data", (chunk: Buffer) => chunks.push(chunk));
          res.on("end", () => {
            resolve({
              statusCode: res.statusCode ?? 500,
              body: Buffer.concat(chunks)
            });
          });
          res.on("error", reject);
        });
        req.on("error", reject);
        if (body && body.byteLength > 0) {
          req.write(body);
        }
        req.end();
      });
    }

    const node = hubStore.getNode(nodeId);
    if (!node) {
      throw Object.assign(new Error(`节点 ${nodeId} 不存在`), { statusCode: 404 });
    }
    if (!node.enabled) {
      throw Object.assign(new Error(`节点 ${nodeId} 已禁用`), { statusCode: 403 });
    }
    const mux = broker.getMux(nodeId);
    if (!mux) {
      throw Object.assign(new Error(`节点 ${nodeId} 离线`), { statusCode: 503 });
    }

    const res = await mux.requestHttp({
      method,
      path,
      headers,
      ...(body ? { body } : {})
    });
    const resBuf = await readStreamToBuffer(res.body);
    return { statusCode: res.statusCode, body: resBuf };
  }

  async function callNodeJson<T = unknown>(
    nodeId: string,
    method: string,
    path: string,
    payload?: unknown,
    actor = "hub-admin"
  ): Promise<T> {
    const body = payload !== undefined ? Buffer.from(JSON.stringify(payload), "utf8") : null;
    const contentType = payload !== undefined ? "application/json; charset=utf-8" : null;
    const res = await callNodeRaw(nodeId, method, path, body, contentType, actor);
    const text = res.body.toString("utf8");
    let parsed: unknown = null;
    if (text.trim()) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = text;
      }
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      const msg =
        parsed && typeof parsed === "object" && "error" in parsed && typeof (parsed as { error?: unknown }).error === "string"
          ? (parsed as { error: string }).error
          : `HTTP ${res.statusCode}`;
      throw Object.assign(new Error(msg), { statusCode: res.statusCode });
    }
    return parsed as T;
  }

  app.get("/api/hub/status", { preHandler: auth }, async () => {
    return await broker.getStatus();
  });

  app.get("/api/hub/nodes", { preHandler: auth }, async () => {
    return {
      nodes: await broker.listNodeSummaries(),
      localNodeEnabled
    };
  });

  app.post("/api/hub/enrollment-tokens", { preHandler: auth }, async (req, reply) => {
    const body = createEnrollmentTokenSchema.parse(req.body ?? {});
    try {
      const created = hubStore.createEnrollmentToken({
        ...(body.nodeId ? { presetNodeId: body.nodeId } : {}),
        ...(body.name ? { presetName: body.name } : {}),
        ...(body.tags ? { presetTags: body.tags } : {}),
        ...(body.maxUses !== undefined ? { maxUses: body.maxUses } : {}),
        ...(body.expiresInMinutes !== undefined ? { expiresInMinutes: body.expiresInMinutes } : {})
      });
      const hubUrl = deriveHubUrl(req);
      const command = buildAgentCommand(hubUrl, created.token);
      const systemdUnit = buildSystemdUnit(hubUrl);
      return reply.code(201).send({
        ...created.record,
        token: created.token,
        record: created.record,
        hubUrl,
        command,
        systemdUnit
      });
    } catch (error) {
      return handleHubError(error, reply);
    }
  });

  app.get("/api/hub/enrollment-tokens", { preHandler: auth }, async () => {
    return { tokens: hubStore.listEnrollmentTokens() };
  });

  app.delete("/api/hub/enrollment-tokens/:id", { preHandler: auth }, async (req, reply) => {
    const id = (req.params as { id: string }).id;
    const deleted = hubStore.deleteEnrollmentToken(id);
    if (!deleted) {
      return reply.code(404).send({ error: "Enrollment token not found" });
    }
    return { ok: true };
  });

  // Public enrollment endpoint (rate-limited per IP)
  app.post("/api/hub/enroll", async (req, reply) => {
    const ip = req.ip?.trim().slice(0, 128) || "unknown";
    const waitMs = enrollThrottle.reserve([`enroll:${ip}`]);
    if (waitMs > 0) {
      reply.header("retry-after", String(Math.max(1, Math.ceil(waitMs / 1000))));
      return reply.code(429).send({ error: loginRetryMessage(waitMs) });
    }

    const body = enrollBodySchema.parse(req.body ?? {});
    try {
      const enrolled = hubStore.consumeEnrollmentToken({
        token: body.token,
        ...(body.nodeId ? { nodeId: body.nodeId } : {}),
        ...(body.name ? { name: body.name } : {}),
        ...(body.tags ? { tags: body.tags } : {}),
        ...(body.platform ? { platform: body.platform } : {}),
        ...(body.arch ? { arch: body.arch } : {}),
        ...(body.agentVersion ? { agentVersion: body.agentVersion } : {}),
        ...(body.capabilities ? { capabilities: body.capabilities } : {}),
        ip
      });
      broker.broadcastNodesChanged();
      return reply.code(201).send({
        nodeId: enrolled.node.id,
        name: enrolled.node.name,
        nodeSecret: enrolled.nodeSecret
      });
    } catch (error) {
      return handleHubError(error, reply);
    }
  });

  // Reverse tunnel WebSocket endpoint (authenticated inside broker.handleIncomingConnection)
  app.get("/api/hub/tunnel", { websocket: true }, (socket, req) => {
    broker.handleIncomingConnection(socket as unknown as TunnelSocketLike, req);
  });

  app.put("/api/hub/nodes/:nodeId", { preHandler: auth }, async (req, reply) => {
    const nodeId = (req.params as { nodeId: string }).nodeId;
    const patch = updateNodeSchema.parse(req.body ?? {});

    if (nodeId === "local") {
      if (!localNodeEnabled) {
        return reply.code(404).send({ code: "NODE_NOT_FOUND", error: "主控未启用本机节点" });
      }
      const current = readHubLocalNodeMeta(store);
      const next: HubLocalNodeMeta = {
        name: patch.name !== undefined ? patch.name : current.name,
        tags: patch.tags !== undefined ? patch.tags : current.tags,
        color: patch.color !== undefined ? patch.color : current.color,
        icon: patch.icon !== undefined ? patch.icon : current.icon
      };
      store.updateSettings({ hubLocalNode: next });
      broker.broadcastNodesChanged();
      const summaries = await broker.listNodeSummaries();
      const localSummary = summaries.find((n) => n.id === "local");
      return { node: localSummary };
    }

    const updated = hubStore.updateNode(nodeId, {
      ...(patch.name !== undefined ? { name: patch.name } : {}),
      ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
      ...(patch.color !== undefined ? { color: patch.color } : {}),
      ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
      ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {})
    });
    if (!updated) {
      return reply.code(404).send({ code: "NODE_NOT_FOUND", error: "客户端节点不存在" });
    }
    if (patch.enabled === false) {
      broker.disconnectNode(nodeId, "Node disabled", 4003);
    }
    broker.broadcastNodesChanged();
    const summaries = await broker.listNodeSummaries();
    const summary = summaries.find((n) => n.id === nodeId);
    return { node: summary ?? updated };
  });

  app.post("/api/hub/nodes/:nodeId/rotate-secret", { preHandler: auth }, async (req, reply) => {
    const nodeId = (req.params as { nodeId: string }).nodeId;
    if (nodeId === "local") {
      return reply.code(400).send({ error: "本机节点不支持轮换密钥" });
    }
    const rotated = hubStore.rotateNodeSecret(nodeId);
    if (!rotated) {
      return reply.code(404).send({ code: "NODE_NOT_FOUND", error: "客户端节点不存在" });
    }
    broker.disconnectNode(nodeId, "Node secret rotated", 4001);
    const hubUrl = deriveHubUrl(req);
    const combinedToken = `${nodeId}.${rotated.nodeSecret}`;
    const command = buildAgentCommand(hubUrl, combinedToken);
    return {
      nodeId,
      nodeSecret: rotated.nodeSecret,
      command
    };
  });

  app.delete("/api/hub/nodes/:nodeId", { preHandler: auth }, async (req, reply) => {
    const nodeId = (req.params as { nodeId: string }).nodeId;
    if (nodeId === "local") {
      return reply.code(400).send({ error: "不能删除本机节点" });
    }
    broker.disconnectNode(nodeId, "Node removed", 4001);
    const deleted = hubStore.deleteNode(nodeId);
    if (!deleted) {
      return reply.code(404).send({ code: "NODE_NOT_FOUND", error: "客户端节点不存在" });
    }
    broker.broadcastNodesChanged();
    return { ok: true };
  });

  app.post("/api/hub/providers/distribute", { preHandler: auth }, async (req) => {
    const body = distributeProvidersSchema.parse(req.body ?? {});
    const actor = req.user?.username ?? "hub-admin";

    const sourceList = await callNodeJson<Array<{ id: string; name: string; kind: string }>>(
      body.sourceNodeId,
      "GET",
      "/api/providers",
      undefined,
      actor
    );
    const selectedIds = body.providerIds?.length ? new Set(body.providerIds) : null;
    const toExport = selectedIds
      ? sourceList.filter((item) => selectedIds.has(item.id))
      : sourceList;

    const exportedPayloads: Array<Record<string, unknown>> = [];
    for (const provider of toExport) {
      const exported = await callNodeJson<Record<string, unknown>>(
        body.sourceNodeId,
        "GET",
        `/api/providers/${encodeURIComponent(provider.id)}/export`,
        undefined,
        actor
      );
      exportedPayloads.push(exported);
    }

    const results: Array<{ nodeId: string; ok: boolean; imported?: number; error?: string }> = [];

    for (const targetNodeId of body.targetNodeIds) {
      try {
        if (body.mode === "replace" && exportedPayloads.length > 0) {
          const existingList = await callNodeJson<Array<{ id: string; name: string; kind: string }>>(
            targetNodeId,
            "GET",
            "/api/providers",
            undefined,
            actor
          );
          for (const exp of exportedPayloads) {
            const expName = typeof exp.name === "string" ? exp.name : "";
            const expKind = typeof exp.kind === "string" ? exp.kind : "codex";
            const matches = existingList.filter(
              (item) => item.name === expName && item.kind === expKind
            );
            for (const match of matches) {
              await callNodeJson(
                targetNodeId,
                "DELETE",
                `/api/providers/${encodeURIComponent(match.id)}`,
                undefined,
                actor
              );
            }
          }
        }

        for (const payload of exportedPayloads) {
          await callNodeJson(targetNodeId, "POST", "/api/providers/import", payload, actor);
        }
        results.push({ nodeId: targetNodeId, ok: true, imported: exportedPayloads.length });
      } catch (err) {
        results.push({
          nodeId: targetNodeId,
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }

    return { results };
  });

  app.post("/api/hub/plugins/distribute", { preHandler: auth }, async (req, reply) => {
    const body = distributePluginsSchema.parse(req.body ?? {});
    const actor = req.user?.username ?? "hub-admin";

    let archiveBuffer: Buffer;
    if (body.archiveBase64) {
      archiveBuffer = Buffer.from(body.archiveBase64, "base64");
      if (archiveBuffer.byteLength === 0) {
        return reply.code(400).send({ error: "插件包内容不能为空" });
      }
      if (archiveBuffer.byteLength > MAX_PLUGIN_ARCHIVE_BYTES) {
        return reply.code(413).send({ error: "插件包超过 48 MB 上限" });
      }
    } else if (body.registryUrl && body.packageId && body.version) {
      if (
        body.packageId.includes("..") ||
        body.packageId.includes("/") ||
        body.packageId.includes("\\") ||
        body.version.includes("..") ||
        body.version.includes("/") ||
        body.version.includes("\\")
      ) {
        return reply.code(400).send({ error: "非法的插件包名或版本号" });
      }
      const base = assertSafeDistributionUrl(body.registryUrl);
      const downloadUrl = `${base.toString().replace(/\/+$/, "")}/api/registry/packages/${encodeURIComponent(body.packageId)}/${encodeURIComponent(body.version)}/download`;
      assertSafeDistributionUrl(downloadUrl);

      let response: Response | null = null;
      try {
        let currentUrl = downloadUrl;
        for (let redirect = 0; redirect <= 5; redirect += 1) {
          assertSafeDistributionUrl(currentUrl);
          response = await fetch(currentUrl, {
            signal: AbortSignal.timeout(30_000),
            redirect: "manual",
            headers: { accept: "application/octet-stream, */*" }
          });
          if (![301, 302, 303, 307, 308].includes(response.status)) break;
          const location = response.headers.get("location");
          await response.body?.cancel();
          if (!location || redirect === 5) {
            throw new Error("插件源重定向次数超限或缺少目标地址");
          }
          currentUrl = new URL(location, currentUrl).toString();
        }
      } catch (err) {
        return reply.code(502).send({
          error: `下载插件包失败: ${err instanceof Error ? err.message : String(err)}`
        });
      }
      if (!response) {
        return reply.code(502).send({ error: "插件源未返回响应" });
      }
      if (!response.ok) {
        return reply.code(502).send({ error: `插件源返回 HTTP ${response.status}` });
      }
      const contentLength = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_PLUGIN_ARCHIVE_BYTES) {
        return reply.code(413).send({ error: "插件包超过 48 MB 上限" });
      }
      const reader = response.body?.getReader();
      if (!reader) {
        return reply.code(502).send({ error: "插件源未返回下载内容" });
      }
      const chunks: Buffer[] = [];
      let receivedBytes = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          receivedBytes += value.byteLength;
          if (receivedBytes > MAX_PLUGIN_ARCHIVE_BYTES) {
            await reader.cancel();
            return reply.code(413).send({ error: "插件包超过 48 MB 上限" });
          }
          chunks.push(Buffer.from(value));
        }
      } finally {
        reader.releaseLock();
      }
      archiveBuffer = Buffer.concat(chunks, receivedBytes);
    } else {
      return reply.code(400).send({
        error: "必须提供 archiveBase64 或 registryUrl + packageId + version"
      });
    }

    const results: Array<{ nodeId: string; ok: boolean; pluginId?: string; error?: string }> = [];

    for (const targetNodeId of body.targetNodeIds) {
      try {
        const res = await callNodeRaw(
          targetNodeId,
          "POST",
          "/api/plugins/install",
          archiveBuffer,
          "application/octet-stream",
          actor
        );
        const text = res.body.toString("utf8");
        let parsed: Record<string, unknown> | null = null;
        try {
          parsed = text.trim() ? (JSON.parse(text) as Record<string, unknown>) : null;
        } catch {
          parsed = null;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          const msg =
            parsed && typeof parsed.error === "string" ? parsed.error : `HTTP ${res.statusCode}`;
          results.push({ nodeId: targetNodeId, ok: false, error: msg });
        } else {
          const pluginObj =
            parsed && typeof parsed.plugin === "object" && parsed.plugin !== null
              ? (parsed.plugin as { id?: string })
              : null;
          results.push({
            nodeId: targetNodeId,
            ok: true,
            ...(pluginObj?.id ? { pluginId: pluginObj.id } : {})
          });
        }
      } catch (err) {
        results.push({
          nodeId: targetNodeId,
          ok: false,
          error: err instanceof Error ? err.message : String(err)
        });
      }
    }

    return { results };
  });
}
