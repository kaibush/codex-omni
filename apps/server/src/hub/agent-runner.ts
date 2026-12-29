import { randomBytes } from "node:crypto";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  TunnelAgentClient,
  type NodeTelemetry,
  type TunnelAgentStatus,
  type TunnelLogger
} from "@codex-omni/node-tunnel";
import { currentAppVersion } from "../app-version.js";
import { TUNNEL_AUTH_HEADER } from "../auth.js";
import { resolveDatabasePath } from "../database-path.js";
import { createNodeServer, type NodeServerHandle } from "../server-app.js";

export interface ExistingLocalTarget {
  host?: string;
  port?: number;
  socketPath?: string;
  tunnelAuthSecret: string;
  getTelemetry: () => Promise<NodeTelemetry> | NodeTelemetry;
}

export interface AgentRunnerOptions {
  hubUrl: string;
  token?: string;
  nodeId?: string;
  nodeSecret?: string;
  name?: string;
  tags?: string[];
  dataPath?: string;
  credentialsPath?: string;
  existingLocalTarget?: ExistingLocalTarget;
  enableDesktopAutoStart?: boolean;
  enableScheduledJobs?: boolean;
  enableUpdateCheck?: boolean;
  enableHostMetrics?: boolean;
  telemetryIntervalMs?: number;
  heartbeatIntervalMs?: number;
  onStatusChange?: (status: TunnelAgentStatus, detail?: string) => void;
  logger?: boolean;
}

export interface AgentRunnerHandle {
  nodeId: string;
  nodeSecret: string;
  server: NodeServerHandle | null;
  client: TunnelAgentClient;
  stop: () => Promise<void>;
}

interface PersistedNodeCredentials {
  hubUrl: string;
  nodeId: string;
  nodeSecret: string;
}

function normalizeHubBaseUrl(hubUrl: string): string {
  const url = new URL(hubUrl);
  if (url.protocol === "ws:") url.protocol = "http:";
  else if (url.protocol === "wss:") url.protocol = "https:";
  url.pathname = url.pathname.replace(/\/api\/hub\/tunnel\/?$/, "").replace(/\/+$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/+$/, "");
}

async function readPersistedCredentials(
  credentialsPath: string
): Promise<PersistedNodeCredentials | null> {
  try {
    const raw = await readFile(credentialsPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedNodeCredentials>;
    if (
      typeof parsed.nodeId === "string" &&
      parsed.nodeId.trim() &&
      typeof parsed.nodeSecret === "string" &&
      parsed.nodeSecret.trim()
    ) {
      return {
        hubUrl: typeof parsed.hubUrl === "string" ? parsed.hubUrl : "",
        nodeId: parsed.nodeId.trim(),
        nodeSecret: parsed.nodeSecret.trim()
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function writePersistedCredentials(
  credentialsPath: string,
  creds: PersistedNodeCredentials
): Promise<void> {
  await mkdir(path.dirname(credentialsPath), { recursive: true });
  await writeFile(credentialsPath, `${JSON.stringify(creds, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600
  });
  await chmod(credentialsPath, 0o600).catch(() => undefined);
}

async function enrollWithHub(
  hubUrl: string,
  options: {
    token: string;
    nodeId?: string;
    name?: string;
    tags?: string[];
  }
): Promise<{ nodeId: string; nodeSecret: string; name: string }> {
  const baseUrl = normalizeHubBaseUrl(hubUrl);
  const enrollUrl = `${baseUrl}/api/hub/enroll`;
  const payload = {
    token: options.token,
    ...(options.nodeId ? { nodeId: options.nodeId } : {}),
    ...(options.name ? { name: options.name } : {}),
    ...(options.tags?.length ? { tags: options.tags } : {}),
    platform: process.platform,
    arch: process.arch,
    agentVersion: currentAppVersion(),
    capabilities: {
      codex: true,
      claude: true,
      desktop: false,
      serverPlugins: process.env.CODEX_OMNI_ALLOW_SERVER_PLUGINS !== "false"
    }
  };

  const res = await fetch(enrollUrl, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20_000)
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  try {
    parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    parsed = {};
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed.error === "string" && parsed.error
        ? parsed.error
        : `HTTP ${res.status}`;
    throw new Error(`向主控注册节点失败 (${enrollUrl}): ${errMsg}`);
  }

  const nodeId = typeof parsed.nodeId === "string" ? parsed.nodeId : "";
  const nodeSecret = typeof parsed.nodeSecret === "string" ? parsed.nodeSecret : "";
  const name = typeof parsed.name === "string" ? parsed.name : nodeId;
  if (!nodeId || !nodeSecret) {
    throw new Error("主控返回的节点凭据无效");
  }
  return { nodeId, nodeSecret, name };
}

export async function startAgentMode(options: AgentRunnerOptions): Promise<AgentRunnerHandle> {
  const hubUrl = options.hubUrl?.trim();
  if (!hubUrl) {
    throw new Error("缺少 --hub <url> 主控地址");
  }

  const root = path.resolve(process.cwd());
  const resolvedDataPath = options.dataPath
    ? options.dataPath === ":memory:"
      ? ":memory:"
      : path.resolve(options.dataPath)
    : resolveDatabasePath(root);
  const dataDir = resolvedDataPath === ":memory:" ? root : path.dirname(resolvedDataPath);
  const credentialsPath =
    options.credentialsPath ?? path.join(dataDir, "node-credentials.json");

  let nodeId = options.nodeId?.trim() || "";
  let nodeSecret = options.nodeSecret?.trim() || "";
  const rawToken = options.token?.trim() || "";

  if (nodeId && nodeSecret) {
    // Provided directly
  } else if (rawToken.startsWith("omni_enroll_")) {
    const enrolled = await enrollWithHub(hubUrl, {
      token: rawToken,
      ...(options.nodeId ? { nodeId: options.nodeId } : {}),
      ...(options.name ? { name: options.name } : {}),
      ...(options.tags ? { tags: options.tags } : {})
    });
    nodeId = enrolled.nodeId;
    nodeSecret = enrolled.nodeSecret;
    await writePersistedCredentials(credentialsPath, {
      hubUrl: normalizeHubBaseUrl(hubUrl),
      nodeId,
      nodeSecret
    });
  } else if (rawToken.includes(".")) {
    const dotIdx = rawToken.indexOf(".");
    nodeId = rawToken.slice(0, dotIdx).trim();
    nodeSecret = rawToken.slice(dotIdx + 1).trim();
    if (!nodeId || !nodeSecret) {
      throw new Error("无效的节点凭据格式，应为 <nodeId>.<secret> 或 omni_enroll_...");
    }
    await writePersistedCredentials(credentialsPath, {
      hubUrl: normalizeHubBaseUrl(hubUrl),
      nodeId,
      nodeSecret
    });
  } else {
    const persisted = await readPersistedCredentials(credentialsPath);
    if (!persisted) {
      throw new Error(
        `未找到节点凭据文件 (${credentialsPath})。请使用 --token <enrollment-token> 或 --token <nodeId>.<secret> 启动节点代理。`
      );
    }
    if (persisted.hubUrl !== normalizeHubBaseUrl(hubUrl)) {
      throw new Error("节点凭据对应的主控地址与 --hub 不一致。请检查主控地址、数据目录或重新提供凭据。");
    }
    nodeId = persisted.nodeId;
    nodeSecret = persisted.nodeSecret;
  }

  let server: NodeServerHandle | null = null;
  let target: {
    host?: string;
    port?: number;
    socketPath?: string;
    injectHeaders: Record<string, string>;
  };
  let getTelemetry: () => Promise<NodeTelemetry> | NodeTelemetry;

  if (options.existingLocalTarget) {
    target = {
      ...(options.existingLocalTarget.host ? { host: options.existingLocalTarget.host } : {}),
      ...(options.existingLocalTarget.port !== undefined
        ? { port: options.existingLocalTarget.port }
        : {}),
      ...(options.existingLocalTarget.socketPath
        ? { socketPath: options.existingLocalTarget.socketPath }
        : {}),
      injectHeaders: {
        [TUNNEL_AUTH_HEADER]: options.existingLocalTarget.tunnelAuthSecret
      }
    };
    getTelemetry = options.existingLocalTarget.getTelemetry;
  } else {
    const tunnelAuthSecret = randomBytes(32).toString("hex");
    const candidateSocketPath =
      process.platform !== "win32" && resolvedDataPath !== ":memory:"
        ? path.join(dataDir, "runtime", `agent-${process.pid}-${randomBytes(4).toString("hex")}.sock`)
        : undefined;
    // Unix domain socket paths are limited to ~104-108 bytes across POSIX platforms.
    const socketPath =
      candidateSocketPath && Buffer.byteLength(candidateSocketPath, "utf8") <= 96
        ? candidateSocketPath
        : undefined;

    server = await createNodeServer({
      dataPath: resolvedDataPath,
      ...(socketPath ? { socketPath } : { host: "127.0.0.1", port: 0 }),
      staticDir: null,
      tunnelAuthSecret,
      enableDesktopAutoStart: options.enableDesktopAutoStart ?? false,
      ...(options.enableScheduledJobs !== undefined
        ? { enableScheduledJobs: options.enableScheduledJobs }
        : {}),
      ...(options.enableUpdateCheck !== undefined
        ? { enableUpdateCheck: options.enableUpdateCheck }
        : { enableUpdateCheck: false }),
      ...(options.enableHostMetrics !== undefined
        ? { enableHostMetrics: options.enableHostMetrics }
        : {}),
      logger: options.logger ?? true
    });

    const listened = await server.listen();
    target = {
      ...(listened.host ? { host: listened.host } : {}),
      ...(listened.port !== undefined ? { port: listened.port } : {}),
      ...(listened.socketPath ? { socketPath: listened.socketPath } : {}),
      injectHeaders: {
        [TUNNEL_AUTH_HEADER]: tunnelAuthSecret
      }
    };
    getTelemetry = server.getTelemetrySnapshot;
  }

  const clientLogger: TunnelLogger | undefined =
    options.logger === false
      ? undefined
      : {
          info: (...args) => console.log(...args),
          warn: (...args) => console.warn(...args),
          error: (...args) => console.error(...args)
        };

  const client = new TunnelAgentClient({
    hubUrl,
    nodeId,
    nodeSecret,
    target,
    getTelemetry,
    ...(options.telemetryIntervalMs !== undefined
      ? { telemetryIntervalMs: options.telemetryIntervalMs }
      : {}),
    ...(options.heartbeatIntervalMs !== undefined
      ? { heartbeatIntervalMs: options.heartbeatIntervalMs }
      : {}),
    ...(options.onStatusChange ? { onStatusChange: options.onStatusChange } : {}),
    ...(clientLogger ? { logger: clientLogger } : {})
  });

  client.start();

  let stopPromise: Promise<void> | null = null;
  const stop = () => {
    if (!stopPromise) {
      stopPromise = (async () => {
        await client.stop();
        if (server) {
          await server.close();
        }
      })();
    }
    return stopPromise;
  };

  return {
    nodeId,
    nodeSecret,
    server,
    client,
    stop
  };
}
