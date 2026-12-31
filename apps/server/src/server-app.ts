import { claudeRuntimeInfo } from "@codex-omni/claude-runtime";
import { listClaudeResources } from "./claude-resources.js";
import { listClientCommands } from "./client-commands.js";
import { CLIENTS, clientType, clientTypeSchema, claudeOptionsSchema } from "@codex-omni/protocol";
import { claudeProviderFiles, claudeMcpList, updateClaudeMcp } from "./client-provider.js";
import { clientRuntimeHome, ensureClientHome } from "./client-home.js";
import {
  selectSessionProvider,
  switchSessionProvider,
  updateSessionModel
} from "./session-runtime.js";
import { randomBytes } from "node:crypto";
import { mkdir, realpath, unlink } from "node:fs/promises";
import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import websocket from "@fastify/websocket";
import { z } from "zod/v3";
import { Store, setProviderStreamIdleTimeout, type ProviderRow } from "@codex-omni/db";
import {
  createSkillInputSchema,
  importGitSkillsInputSchema,
  defaultFailureRetrySettings,
  failureRetrySettingsSchema,
  codexReasoningEffortSchema,
  DEFAULT_PROVIDER_AUTH_TEMPLATE,
  DEFAULT_PROVIDER_CONFIG_TEMPLATE,
  nextNumberedTitle,
  normalizeProviderHomeMode,
  providerInputSchema,
  sanitizeCodexConfigToml,
  skillBindingInputSchema,
  skillClientCompatSchema,
  skillScopeTypeSchema,
  skillsSettingsSchema,
  updateSkillInputSchema,
  wsCommandSchema
} from "@codex-omni/protocol";
import { findRolloutFile, parseCodexProviderConfig } from "@codex-omni/codex-runtime";
import {
  authenticate,
  createInitialAdmin,
  hasUsers,
  initAuth,
  login,
  LOGIN_SESSION_MAX_AGE
} from "./auth.js";
import { LoginThrottle, loginRetryMessage, loginThrottleKeys } from "./login-throttle.js";
import { collectProcessTreeMetrics } from "./process-metrics.js";
import { ProjectGitWatcher } from "./project-git-watcher.js";
import { RealtimeHub } from "./realtime-hub.js";
import {
  MAX_BRAND_ICON_BYTES,
  brandingForRequest,
  clearBrandIcon,
  readBrandIconFile,
  readBranding,
  saveBrandIcon
} from "./branding.js";
import {
  MAX_WALLPAPER_BYTES,
  clearWallpaper,
  parseByteRange,
  readWallpaperFile,
  saveWallpaper,
  wallpaperForRequest
} from "./wallpaper.js";
import {
  browseDirectory,
  readFilesystemBinaryFile,
  readFilesystemTextFile,
  statFilesystemFile
} from "./filesystem.js";
import {
  buildApiKeyProviderFiles,
  parseMcpServers,
  parseModelsFromConfigToml,
  parseTomlStringValue,
  removeMcpServer,
  setMcpServerEnabled,
  upsertMcpServer
} from "./config-toml.js";
import {
  cloneProviderName,
  enhancePrompt,
  filterModels,
  parseProviderImport,
  parseProviderRuntimeSettings,
  serializeProviderExport,
  testProviderConnection
} from "./provider-ops.js";
import { parsePlanTasks, summarizeRuns } from "./workspace-loop.js";
import { readAgentsMarkdown, writeAgentsMarkdown } from "./project-knowledge.js";
import { listProjectSkills, listProviderSkills } from "./skills-mcp.js";
import { SkillsService } from "./skills-service.js";
import {
  publicOperation,
  recordOperation,
  snapshotForUndo,
  undoOperation
} from "./operation-log.js";
import { nextRunAt, startScheduledJobs } from "./scheduled-jobs.js";
import { RunManager } from "./run-manager.js";
import { TerminalManager, terminalHostLabel } from "./terminal-manager.js";
import { TerminalChatManager } from "./terminal-chat-manager.js";
import { compactMessageForClient } from "./session-history.js";
import { backfillSessionRolloutTools } from "./session-rollout.js";
import { clearThreadGoal, readThreadGoal } from "./thread-goal.js";
import { isCodexThreadId, purgeProviderThreads } from "./provider-thread-cleanup.js";
import { searchWorkspace } from "./workspace-search.js";
import { createHostMetricsMonitor } from "./host-info.js";
import { codexAgentModels, collectCodexRuntimeInfo } from "./codex-runtime-info.js";
import { UpdateCheckService } from "./update-check.js";
import { registerStaticFiles, resolveStaticDir } from "./static-dir.js";
import { resolveDatabasePath } from "./database-path.js";
import {
  discoverGitRepositories,
  resolveGitRepository,
  applyGitHunk,
  checkoutGitBranch,
  createGitBranch,
  deleteGitBranch,
  discardGitFiles,
  gitBlame,
  gitCommitDetail,
  gitDiff,
  gitRemoteAction,
  gitStatus,
  listGitBranches,
  listGitLogPage,
  resolveGitConflict,
  restoreGitCheckpoint,
  suggestGitMessage
} from "./project-git.js";
import {
  MAX_EDITABLE_FILE_BYTES,
  MAX_UPLOAD_BYTES,
  copyProjectEntry,
  createProjectEntry,
  deleteProjectEntries,
  deleteProjectEntry,
  listProjectDirectory,
  readProjectBinaryFile,
  readProjectTextFile,
  renameProjectEntry,
  searchProjectFiles,
  statProjectFile,
  writeProjectBinaryFile,
  writeProjectTextFile
} from "./project-file.js";
import { analyzeProjectDocument } from "./project-language.js";
import { resolveProjectDirectory } from "./project-path.js";
import { DEFAULT_DESKTOP_RESOLUTION, DesktopManager } from "./desktop-manager.js";
import { bridgeVncWebSocket } from "./desktop-bridge.js";
import { registerPluginHostRoutes } from "./plugin-host.js";
import { currentAppVersion } from "./app-version.js";

const execFileAsync = promisify(execFile);

export type NodeTelemetrySnapshot = {
  timestamp: number;
  version: string;
  platform: NodeJS.Platform;
  arch: string;
  capabilities: {
    codex: boolean;
    claude: boolean;
    desktop: boolean;
    serverPlugins: boolean;
  };
  cpuPercent: number;
  memUsedBytes: number;
  memTotalBytes: number;
  diskFreeBytes: number;
  diskTotalBytes: number;
  projects: number;
  activeRuns: number;
  pendingApprovals: number;
  activeTerminals: number;
  desktopRunning: boolean;
  highlights: {
    pendingApprovals: Array<{
      id: string;
      projectId: string;
      projectName: string;
      sessionId: string;
      sessionTitle: string;
      tool: string;
      command: string | null;
      createdAt: number;
    }>;
    activeSessions: Array<{
      id: string;
      projectId: string;
      projectName: string;
      sessionId: string;
      title: string;
      clientType: string;
      startedAt: number;
    }>;
  };
};

export type ListenTarget = {
  host?: string;
  port?: number;
  socketPath?: string;
};

export type NodeServerContext = {
  app: FastifyInstance;
  store: Store;
  dataPath: string;
  dataDir: string;
  auth: ReturnType<typeof authenticate>;
  realtimeHub: RealtimeHub;
  runs: RunManager;
  terminals: TerminalManager;
  terminalChats: TerminalChatManager;
  desktop: DesktopManager;
  hostMetrics: ReturnType<typeof createHostMetricsMonitor>;
  updateCheck: UpdateCheckService;
  localNodeEnabled: boolean;
  localTunnelAuthSecret: string;
  getListenTarget: () => ListenTarget | null;
  getTelemetrySnapshot: () => Promise<NodeTelemetrySnapshot>;
};

export type NodeServerOptions = {
  dataPath?: string;
  host?: string;
  port?: number;
  socketPath?: string;
  staticDir?: string | null;
  origin?: string;
  instance?: string;
  tunnelAuthSecret?: string;
  localNodeEnabled?: boolean;
  enableScheduledJobs?: boolean;
  enableUpdateCheck?: boolean;
  enableDesktopAutoStart?: boolean;
  enableHostMetrics?: boolean;
  logger?: boolean;
  registerExtraRoutes?: (ctx: NodeServerContext) => Promise<void> | void;
};

export type NodeServerHandle = NodeServerContext & {
  listen: () => Promise<{ url: string; host?: string; port?: number; socketPath?: string }>;
  close: () => Promise<void>;
};

export async function createNodeServer(options: NodeServerOptions = {}): Promise<NodeServerHandle> {
  const root = path.resolve(process.cwd());
  const dataPath = options.dataPath
    ? options.dataPath === ":memory:"
      ? ":memory:"
      : path.resolve(options.dataPath)
    : resolveDatabasePath(root);
  const dataDir = dataPath === ":memory:" ? root : path.dirname(dataPath);
  if (dataPath !== ":memory:") {
    await mkdir(dataDir, { recursive: true });
  }
  const brandingDir = path.join(dataDir, "branding");
  const wallpaperDir = path.join(dataDir, "wallpaper");
  const pluginsDir = path.join(dataDir, "plugins");
  const defaultProjectPath = path.join(await realpath(dataDir), "default-project");
  const store = new Store(dataPath);
  initAuth(store.db);
  const app = Fastify({
    logger: options.logger ?? true,
    // Only private/loopback peers can supply X-Forwarded-For. Direct clients cannot spoof their IP.
    trustProxy: ["loopback", "linklocal", "uniquelocal"]
  });
  app.addContentTypeParser("application/octet-stream", { parseAs: "buffer" }, (_req, body, done) => {
    done(null, body);
  });
  await app.register(cookie);
  const configuredOrigins = (options.origin ?? process.env.CODEX_OMNI_ORIGIN ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  await app.register(cors, {
    origin: (origin, callback) => {
      if (!origin || configuredOrigins.length === 0 || configuredOrigins.includes("*")) {
        callback(null, true);
        return;
      }
      callback(null, configuredOrigins.includes(origin));
    },
    credentials: true
  });
  await app.register(websocket);
  const localNodeEnabled = options.localNodeEnabled ?? true;
  const localTunnelAuthSecret =
    options.tunnelAuthSecret?.trim() || randomBytes(32).toString("hex");
  const auth = authenticate(store.db, { tunnelAuthSecret: localTunnelAuthSecret });

const runtimeRoot = path.join(dataDir, "runtime");
const defaultCodexHome = clientRuntimeHome("codex", runtimeRoot);
const httpError = (statusCode: number, message: string) =>
  Object.assign(new Error(message), { statusCode });
const routeParam = (req: { params: unknown }, name: string) => {
  const value = z.record(z.string(), z.unknown()).parse(req.params ?? {})[name];
  const parsed = z.string().min(1).safeParse(value);
  if (!parsed.success) throw httpError(400, `缺少路径参数 ${name}`);
  return parsed.data;
};
const routeId = (req: { params: unknown }) => routeParam(req, "id");
const queryValue = (req: { query: unknown }, name: string) => {
  const value = z.record(z.string(), z.unknown()).parse(req.query ?? {})[name];
  return typeof value === "string" ? value : undefined;
};
const providerHome = (provider: ProviderRow) =>
  ensureClientHome(clientType(provider.kind), runtimeRoot);
const sessionThreadGoal = async (session: {
  threadId: string | null;
  providerId: string | null;
  projectId: string;
  clientType?: string;
}) => {
  if (session.clientType === "claude-code" || !session.threadId) return null;
  const project = store.getProject(session.projectId);
  const provider = store.getProvider(session.providerId ?? project?.providerId ?? "");
  if (!provider) return null;
  try {
    return readThreadGoal(await providerHome(provider), session.threadId);
  } catch {
    return null;
  }
};
const realtimeHub = new RealtimeHub();
const desktop = new DesktopManager({ dataDir: dataDir });
const unsubscribeDesktopStatus = desktop.subscribe((payload) => {
  realtimeHub.broadcastGlobal({ type: "desktop.status", payload });
});
const skillsService = new SkillsService(store, runtimeRoot, {
  managedRoot: path.join(dataDir, "skills")
});
void skillsService.syncClientProjections().catch(() => {});
const getProjectRoot = async (projectId: string) => {
  const project = store.getProject(projectId);
  if (!project) throw new Error("Project not found");
  return { project, rootPath: await realpath(project.realPath) };
};
const gitWatcher = new ProjectGitWatcher({
  resolveRepository: async (projectId, repository) => {
    const { rootPath } = await getProjectRoot(projectId);
    if (!repository) return { projectId, repository: rootPath };
    try {
      return { projectId, repository: await resolveGitRepository(rootPath, repository) };
    } catch {
      return { projectId, repository: rootPath };
    }
  }
});
const notifyProjectFs = (projectId: string, paths: string[] = [], immediateGit = false) => {
  if (!projectId) return;
  gitWatcher.notifyProject(projectId, immediateGit);
  realtimeHub.broadcastProject(projectId, {
    type: "fs.changed",
    payload: { paths }
  });
};
const runs = new RunManager(
  store,
  runtimeRoot,
  undefined,
  () => desktop.activeDisplay(),
  skillsService,
  (event) => {
    if (event.type === "project.fs.changed") {
      if (!event.projectId) return;
      const payload = (event.payload ?? {}) as { paths?: string[] };
      notifyProjectFs(event.projectId, Array.isArray(payload.paths) ? payload.paths : []);
      return;
    }
    realtimeHub.broadcastGlobal(event);
  }
);
const terminals = new TerminalManager(
  () => desktop.activeDisplay(),
  ({ projectId, terminalId, reason }) => {
    realtimeHub.broadcastGlobal({
      type: "terminals.changed",
      projectId,
      payload: { kind: "terminal", terminalId, reason }
    });
  }
);
const terminalChats = new TerminalChatManager(
  store,
  ({ projectId, terminalId, sessionId, reason }) => {
    realtimeHub.broadcastGlobal({
      type: "terminals.changed",
      projectId,
      sessionId,
      payload: { kind: "terminal-chat", terminalId, reason }
    });
    realtimeHub.broadcastGlobal({
      type: "sessions.changed",
      projectId,
      sessionId,
      payload: { reason: `terminal-chat:${reason}` }
    });
  }
);
const updateCheck = new UpdateCheckService();
const unsubscribeUpdateCheck = updateCheck.subscribe((payload) => {
  realtimeHub.broadcastGlobal({ type: "system.update", payload });
});
const hostMetrics = createHostMetricsMonitor(dataDir);
runs.reconcileStartup();
terminalChats.restore();

  const instance = (options.instance ?? process.env.CODEX_OMNI_INSTANCE ?? "").trim();
  const enableScheduledJobs =
    options.enableScheduledJobs ?? (localNodeEnabled && instance !== "dev");
  const enableUpdateCheck = options.enableUpdateCheck ?? true;
  const enableDesktopAutoStart = options.enableDesktopAutoStart ?? localNodeEnabled;
  const enableHostMetrics = options.enableHostMetrics ?? localNodeEnabled;
  const stopScheduledJobs = !enableScheduledJobs
    ? () => undefined
    : startScheduledJobs(store, runs, ({ projectId, sessionId, jobId }) => {
        realtimeHub.broadcastGlobal({
          type: "schedules.changed",
          projectId,
          payload: { jobId, reason: "triggered" }
        });
        realtimeHub.broadcastGlobal({
          type: "sessions.changed",
          projectId,
          sessionId,
          payload: { reason: "schedule-triggered" }
        });
      });

const runGit = async (
  cwd: string,
  args: string[],
  options: { allowExitCodeOne?: boolean } = {}
) => {
  try {
    const result = await execFileAsync("git", args, {
      cwd,
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024
    });
    return { stdout: result.stdout, stderr: result.stderr };
  } catch (reason) {
    const error = reason as Error & { code?: number; stdout?: string; stderr?: string };
    if (options.allowExitCodeOne && error.code === 1)
      return { stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
    throw new Error((error.stderr || error.stdout || error.message).trim());
  }
};
const gitPathList = z.array(z.string().min(1)).min(1).max(500);
const publicProvider = (provider: ReturnType<typeof store.getProvider>) => {
  if (!provider) return null;
  let models: string[] = [];
  let explicitModels = false;
  let messageEnvVars: Record<string, string> = {};
  try {
    if (provider.modelsJson != null) {
      const parsed = JSON.parse(provider.modelsJson);
      if (Array.isArray(parsed)) {
        models = parsed;
        explicitModels = true;
      }
    }
  } catch {
    models = [];
  }
  models = models.map((model) => String(model).trim()).filter(Boolean);
  if (!explicitModels && !models.length) models = parseModelsFromConfigToml(provider.configToml);
  if (provider.model && !models.includes(provider.model)) models.unshift(provider.model);
  try {
    messageEnvVars = provider.envJson ? JSON.parse(provider.envJson) : {};
  } catch {
    messageEnvVars = {};
  }
  const homeMode = normalizeProviderHomeMode(provider.homeMode);
  return {
    id: provider.id,
    name: provider.name,
    kind: provider.kind,
    settingsJson: provider.settingsJson ?? null,
    mcpServersJson: provider.mcpServersJson ?? null,
    model: provider.model,
    contextWindow: provider.contextWindow,
    autoCompactTokenLimit: provider.autoCompactTokenLimit,
    models,
    baseUrl: provider.baseUrl,
    apiKey: provider.apiKey ? "••••••••" : null,
    configToml: provider.configToml,
    authJson: provider.authJson ? "configured" : null,
    messageEnvVars,
    isDefault: Boolean(provider.isDefault),
    homeMode,
    runtimeHome: clientRuntimeHome(clientType(provider.kind), runtimeRoot)
  };
};
const persistProvider = (provider: ProviderRow, patch: Partial<ProviderRow> = {}) =>
  store.upsertProvider({
    ...provider,
    ...patch,
    name: patch.name ?? provider.name
  });
const parseProviderInput = (value: unknown) => {
  const parsed = providerInputSchema.safeParse(value);
  if (!parsed.success) throw httpError(400, parsed.error.issues[0]?.message ?? "供应商配置无效");
  return parsed.data;
};
const providerFilesFromInput = async (
  input: ReturnType<typeof providerInputSchema.parse>,
  current?: ProviderRow
) => {
  if (current && input.kind && input.kind !== current.kind)
    throw httpError(400, "已有供应商不能更换客户端，请新建供应商");
  if ((input.kind ?? current?.kind) === "claude-code") {
    try {
      return await claudeProviderFiles(input, current);
    } catch (error) {
      throw httpError(400, error instanceof Error ? error.message : String(error));
    }
  }
  const homeMode =
    input.homeMode ??
    (current
      ? normalizeProviderHomeMode(current.homeMode)
      : input.configToml?.trim() && input.authJson?.trim()
        ? "managed"
        : "api-key");
  // The masked value means "keep the existing secret". An explicitly empty
  // field means clear it; do not silently fall back to the old value.
  const requestedApiKey =
    input.apiKey === undefined || input.apiKey === "••••••••"
      ? (current?.apiKey ?? null)
      : input.apiKey;
  const apiKey = requestedApiKey?.trim() || null;
  const authJson =
    input.authJson === "configured"
      ? (current?.authJson ?? null)
      : (input.authJson ?? current?.authJson ?? null);
  const runtimeSettings = parseProviderRuntimeSettings({
    contextWindow: input.contextWindow === undefined ? current?.contextWindow : input.contextWindow,
    autoCompactTokenLimit:
      input.autoCompactTokenLimit === undefined
        ? current?.autoCompactTokenLimit
        : input.autoCompactTokenLimit
  });
  if (homeMode === "api-key") {
    const key = apiKey?.trim();
    if (!key) throw httpError(400, "API Key 为必填项");
    const files = buildApiKeyProviderFiles({
      name: input.name,
      model: input.model ?? current?.model ?? null,
      baseUrl: input.baseUrl ?? current?.baseUrl ?? null,
      apiKey: key
    });
    return {
      homeMode,
      ...runtimeSettings,
      configToml: files.configToml,
      authJson: files.authJson,
      apiKey: key,
      model: input.model ?? current?.model ?? null,
      baseUrl: input.baseUrl ?? current?.baseUrl ?? null
    };
  }
  if (homeMode === "native") {
    return {
      homeMode,
      ...runtimeSettings,
      configToml: null,
      authJson: null,
      apiKey: null,
      baseUrl: null,
      model: input.model ?? current?.model ?? null
    };
  }
  const configToml = input.configToml ?? current?.configToml;
  if (!configToml?.trim()) throw httpError(400, "config.toml 为必填项");
  if (!authJson?.trim()) throw httpError(400, "auth.json 为必填项");
  if (authJson !== current?.authJson) {
    try {
      JSON.parse(authJson);
    } catch {
      throw httpError(400, "auth.json 必须是有效的 JSON");
    }
  }
  const sanitizedConfigToml = sanitizeCodexConfigToml(configToml).content;
  try {
    parseCodexProviderConfig(sanitizedConfigToml, authJson);
  } catch (error) {
    throw httpError(400, error instanceof Error ? error.message : "供应商配置无效");
  }
  return {
    homeMode,
    ...runtimeSettings,
    configToml: setProviderStreamIdleTimeout(sanitizedConfigToml),
    authJson,
    model: /^\s*model\s*=/.test(sanitizedConfigToml)
      ? parseTomlStringValue(sanitizedConfigToml, ["model"]) || null
      : (input.model ?? current?.model ?? null),
    baseUrl: /^\s*base_url\s*=/.test(sanitizedConfigToml)
      ? parseTomlStringValue(sanitizedConfigToml, ["base_url"]) || null
      : (input.baseUrl ?? current?.baseUrl ?? null),
    // Managed auth.json is the source of truth. Passing a separately stored
    // API key to the SDK would override a key edited in auth.json.
    apiKey: null
  };
};
const defaultSettings = {
  claude: {
    permissionMode: "default" as const,
    effort: "high" as const,
    thinking: "adaptive" as const
  },
  reasoningEffort: "" as const,
  sandbox: "workspace-write" as const,
  approvalPolicy: "on-request" as const,
  networkAccessEnabled: true,
  continuationEnabled: true,
  continuationTriggers: ["继续", "继续完成", "继续排查", "继续处理", "接着做", "接着完成"],
  continuationDirective:
    "这是一个继续执行请求。不要只回复计划、进度说明或“我先检查”。请立即调用必要的工具读取当前文件/截图并实际完成未完成的工作；只有完成修改和验证后才结束本轮。",
  ...defaultFailureRetrySettings,
  showReasoning: true,
  autoCollapseReasoning: true,
  expandToolCalls: true,
  timelineView: "folded" as const,
  sendWithEnter: true,
  sendMode: "queue" as const,
  showProviderLabels: true,
  executionMode: "execute" as const,
  uiFontSize: 14,
  diffViewMode: "auto" as "auto" | "split" | "unified",
  sidebarProjectViewMode: "flat" as "flat" | "grouped",
  sidebarUngroupedCollapsed: false,
  sidebarExpandedProjectIds: [] as string[],
  sidebarProjectSort: "created" as "created" | "updated",
  sidebarSessionSort: "created" as "created" | "updated",
  desktopAutoStart: false,
  desktopResolution: DEFAULT_DESKTOP_RESOLUTION,
  providerConfigTemplate: DEFAULT_PROVIDER_CONFIG_TEMPLATE,
  providerAuthTemplate: DEFAULT_PROVIDER_AUTH_TEMPLATE
};
const sessionCookie = {
  maxAge: LOGIN_SESSION_MAX_AGE,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.COOKIE_SECURE === "true",
  path: "/"
};
const loginBurstThrottle = new LoginThrottle({
  maxAttempts: 20,
  windowMs: 60_000,
  lockMs: 60_000
});
const loginIpThrottle = new LoginThrottle({
  maxAttempts: 8,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000
});
const loginAccountThrottle = new LoginThrottle({
  maxAttempts: 20,
  windowMs: 15 * 60_000,
  lockMs: 15 * 60_000
});
const clientAddress = (req: { ip: string }) => {
  const ip = req.ip?.trim();
  return ip ? ip.slice(0, 128) : "unknown";
};
const reserveLoginFailure = (keys: { ip: string; account: string; pair: string }) => {
  const ipKeys = [keys.ip, keys.pair];
  const accountKeys = [keys.account];
  const wait = Math.max(
    loginIpThrottle.retryAfter(ipKeys),
    loginAccountThrottle.retryAfter(accountKeys)
  );
  if (wait > 0) return wait;
  return Math.max(loginIpThrottle.reserve(ipKeys), loginAccountThrottle.reserve(accountKeys));
};
const releaseLoginFailure = (keys: { ip: string; account: string; pair: string }) => {
  loginIpThrottle.release([keys.ip, keys.pair]);
  loginAccountThrottle.release([keys.account]);
};
const rejectLoginThrottle = (
  reply: {
    header: (name: string, value: string) => unknown;
    code: (status: number) => { send: (body: unknown) => unknown };
  },
  retryAfterMs: number
) => {
  const seconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  reply.header("retry-after", String(seconds));
  return reply.code(429).send({ error: loginRetryMessage(retryAfterMs) });
};
app.get("/api/health", async () => ({ ok: true }));
app.get("/api/auth/status", async () => ({ setupRequired: !hasUsers(store.db) }));
app.post("/api/auth/setup", async (req, reply) => {
  const burstWait = loginBurstThrottle.reserve([`ip:${clientAddress(req)}`]);
  if (burstWait > 0) return rejectLoginThrottle(reply, burstWait);
  const body = z
    .object({
      username: z
        .string()
        .trim()
        .min(1)
        .max(64)
        .regex(/^[a-zA-Z0-9._-]+$/, "用户名仅支持字母、数字、点、下划线和短横线"),
      password: z.string().min(8).max(200)
    })
    .parse(req.body);
  const failureKeys = loginThrottleKeys(clientAddress(req), body.username);
  const failureWait = reserveLoginFailure(failureKeys);
  if (failureWait > 0) return rejectLoginThrottle(reply, failureWait);
  const created = await createInitialAdmin(store.db, body.username, body.password);
  if (!created) return reply.code(409).send({ error: "管理员账户已存在，请直接登录" });
  const result = await login(store.db, body.username, body.password);
  if (!result) return reply.code(500).send({ error: "创建账户后登录失败" });
  releaseLoginFailure(failureKeys);
  reply.setCookie("codex_web_session", result.token, sessionCookie);
  return { user: result.user, csrfToken: result.csrf };
});
app.post("/api/auth/login", async (req, reply) => {
  const burstWait = loginBurstThrottle.reserve([`ip:${clientAddress(req)}`]);
  if (burstWait > 0) return rejectLoginThrottle(reply, burstWait);
  const body = z.object({ username: z.string(), password: z.string() }).parse(req.body);
  const failureKeys = loginThrottleKeys(clientAddress(req), body.username);
  const failureWait = reserveLoginFailure(failureKeys);
  if (failureWait > 0) return rejectLoginThrottle(reply, failureWait);
  const result = await login(store.db, body.username, body.password);
  if (!result) return reply.code(401).send({ error: "Account or password is incorrect" });
  releaseLoginFailure(failureKeys);
  reply.setCookie("codex_web_session", result.token, sessionCookie);
  return { user: result.user, csrfToken: result.csrf };
});
app.get("/api/auth/session", { preHandler: auth }, async (req) => {
  const row = store.db
    .prepare("SELECT csrf_token as csrf FROM login_sessions WHERE id=?")
    .get(req.authSessionId) as { csrf: string } | undefined;
  return { user: req.user, csrfToken: row?.csrf };
});
app.post("/api/auth/logout", { preHandler: auth }, async (req, reply) => {
  store.db.prepare("DELETE FROM login_sessions WHERE id=?").run(req.authSessionId);
  reply.clearCookie("codex_web_session", { path: "/" });
  return { ok: true };
});
app.get("/api/providers", { preHandler: auth }, async () =>
  store.listProviders().map((provider) => publicProvider(provider))
);
app.get("/api/providers/:id", { preHandler: auth }, async (req) => {
  return publicProvider(store.getProvider(routeId(req)));
});
app.post("/api/providers", { preHandler: auth }, async (req) => {
  const input = parseProviderInput(req.body);
  const files = await providerFilesFromInput(input);
  return publicProvider(
    store.upsertProvider({
      name: input.name,
      kind: input.kind ?? "codex",
      model: files.model ?? input.model ?? null,
      contextWindow: files.contextWindow ?? null,
      autoCompactTokenLimit: files.autoCompactTokenLimit ?? null,
      modelsJson: JSON.stringify(input.models ?? []),
      baseUrl: files.baseUrl ?? input.baseUrl ?? null,
      apiKey: files.apiKey,
      configToml: files.configToml,
      authJson: files.authJson,
      envJson: JSON.stringify(input.messageEnvVars ?? {}),
      isDefault: input.isDefault ? 1 : 0,
      homeMode: files.homeMode,
      settingsJson: "settingsJson" in files ? files.settingsJson : null,
      mcpServersJson: "mcpServersJson" in files ? files.mcpServersJson : null
    })
  );
});
app.put("/api/providers/:id", { preHandler: auth }, async (req) => {
  const id = routeId(req);
  const current = store.getProvider(id);
  if (!current) throw httpError(404, "Provider not found");
  const input = parseProviderInput(req.body);
  const files = await providerFilesFromInput(input, current);
  return publicProvider(
    store.upsertProvider({
      id,
      name: input.name,
      kind: input.kind ?? current.kind,
      model: files.model,
      contextWindow: files.contextWindow ?? null,
      autoCompactTokenLimit: files.autoCompactTokenLimit ?? null,
      modelsJson: input.models === undefined ? current.modelsJson : JSON.stringify(input.models),
      baseUrl: files.baseUrl,
      apiKey: files.apiKey,
      configToml: files.configToml,
      authJson: files.authJson,
      envJson:
        input.messageEnvVars === undefined ? current.envJson : JSON.stringify(input.messageEnvVars),
      isDefault: (input.isDefault ?? Boolean(current.isDefault)) ? 1 : 0,
      homeMode: files.homeMode,
      settingsJson: "settingsJson" in files ? files.settingsJson : null,
      mcpServersJson: "mcpServersJson" in files ? files.mcpServersJson : null
    })
  );
});
app.delete("/api/providers/:id", { preHandler: auth }, async (req, reply) => {
  const deleted = store.deleteProvider(routeId(req));
  if (!deleted) return reply.code(404).send({ error: "Provider not found" });
  return { ok: true };
});
app.get("/api/providers/:id/export", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const published = publicProvider(provider);
  return serializeProviderExport({
    name: provider.name,
    kind: provider.kind,
    settingsJson: provider.settingsJson ?? null,
    mcpServersJson: provider.mcpServersJson ?? null,
    model: provider.model,
    contextWindow: provider.contextWindow,
    autoCompactTokenLimit: provider.autoCompactTokenLimit,
    models: published?.models ?? [],
    baseUrl: provider.baseUrl,
    apiKey: provider.homeMode === "api-key" ? provider.apiKey : null,
    configToml: provider.configToml,
    authJson: provider.authJson,
    messageEnvVars: published?.messageEnvVars ?? {},
    homeMode: provider.homeMode
  });
});
app.post("/api/providers/import", { preHandler: auth }, async (req) => {
  const input = parseProviderImport(req.body);
  const files = await providerFilesFromInput(input);
  return publicProvider(
    store.upsertProvider({
      name: input.name,
      kind: input.kind,
      model: input.model,
      contextWindow: files.contextWindow ?? null,
      autoCompactTokenLimit: files.autoCompactTokenLimit ?? null,
      modelsJson: JSON.stringify(input.models),
      baseUrl: input.baseUrl,
      apiKey: files.apiKey,
      configToml: files.configToml,
      authJson: files.authJson,
      envJson: JSON.stringify(input.messageEnvVars),
      homeMode: files.homeMode,
      settingsJson: "settingsJson" in files ? files.settingsJson : null,
      mcpServersJson: "mcpServersJson" in files ? files.mcpServersJson : null
    })
  );
});
app.post("/api/providers/:id/clone", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  return publicProvider(
    store.upsertProvider({
      name: cloneProviderName(provider.name),
      kind: provider.kind,
      settingsJson: provider.settingsJson ?? null,
      mcpServersJson: provider.mcpServersJson ?? null,
      model: provider.model,
      contextWindow: provider.contextWindow,
      autoCompactTokenLimit: provider.autoCompactTokenLimit,
      modelsJson: provider.modelsJson,
      baseUrl: provider.baseUrl,
      apiKey: provider.homeMode === "api-key" ? provider.apiKey : null,
      configToml: provider.configToml,
      authJson: provider.authJson,
      envJson: provider.envJson,
      isDefault: 0,
      homeMode: provider.homeMode
    })
  );
});
app.post("/api/providers/:id/test", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const result = await testProviderConnection({
    kind: provider.kind,
    settingsJson: provider.settingsJson ?? null,
    messageEnvVars: JSON.parse(provider.envJson ?? "{}"),
    homeMode: provider.homeMode,
    baseUrl: provider.baseUrl,
    apiKey: provider.homeMode === "api-key" ? provider.apiKey : null,
    configToml: provider.configToml,
    authJson: provider.authJson
  });
  // Keep the fetched catalog with the provider. The chat composer reads its
  // model list from /api/providers, so a successful fetch must not disappear
  // with the dialog that initiated it.
  if (result.models.length) {
    store.upsertProvider({
      ...provider,
      modelsJson: JSON.stringify(result.models)
    });
  }
  return result;
});
app.post("/api/providers/:id/enhance", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const body = z
    .object({ text: z.string().min(1).max(20_000), model: z.string().optional() })
    .parse(req.body);
  return enhancePrompt({
    kind: provider.kind,
    settingsJson: provider.settingsJson ?? null,
    models: publicProvider(provider)?.models ?? [],
    messageEnvVars: JSON.parse(provider.envJson ?? "{}"),
    homeMode: provider.homeMode,
    baseUrl: provider.baseUrl,
    apiKey: provider.homeMode === "api-key" ? provider.apiKey : null,
    configToml: provider.configToml,
    authJson: provider.authJson,
    model: body.model ?? provider.model ?? null,
    text: body.text
  });
});
app.get("/api/providers/:id/models", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const query = z.string().optional().parse(queryValue(req, "q"));
  const published = publicProvider(provider);
  const result = await testProviderConnection({
    kind: provider.kind,
    settingsJson: provider.settingsJson ?? null,
    messageEnvVars: JSON.parse(provider.envJson ?? "{}"),
    homeMode: provider.homeMode,
    baseUrl: provider.baseUrl,
    apiKey: provider.homeMode === "api-key" ? provider.apiKey : null,
    configToml: provider.configToml,
    authJson: provider.authJson
  });
  if (result.models.length)
    persistProvider(provider, { modelsJson: JSON.stringify(result.models) });
  const models = filterModels(
    result.models.length ? result.models : (published?.models ?? []),
    query
  );
  return { models, fetched: result.fetched ?? 0, error: result.ok ? undefined : result.error };
});
app.delete("/api/providers/:id/models", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const updated = persistProvider(provider, {
    modelsJson: JSON.stringify([]),
    model: null
  });
  return publicProvider(updated);
});
app.get("/api/clients", { preHandler: auth }, async () => CLIENTS);
app.get("/api/clients/codex/agent-models", { preHandler: auth }, async () => codexAgentModels());
app.get("/api/runtime", { preHandler: auth }, async () => ({
  defaultProjectPath,
  defaultCodexHome,
  clientsRoot: path.join(runtimeRoot, "clients"),
  clients: CLIENTS,
  defaultClaudeHome: clientRuntimeHome("claude-code", runtimeRoot),
  host: await hostMetrics.getHostInfo(),
  claude: claudeRuntimeInfo(),
  codex: await collectCodexRuntimeInfo()
}));
app.get("/api/system/version", { preHandler: auth }, async () => updateCheck.snapshot());
app.post("/api/system/update/check", { preHandler: auth }, async () => updateCheck.check());
app.get("/api/settings", { preHandler: auth }, async () => store.getSettings(defaultSettings));
app.put("/api/settings", { preHandler: auth }, async (req) => {
  const parsed = z
    .object({
      claude: claudeOptionsSchema.optional(),
      reasoningEffort: z.union([z.literal(""), codexReasoningEffortSchema]).optional(),
      sandbox: z.enum(["read-only", "workspace-write", "danger-full-access"]),
      approvalPolicy: z.enum(["untrusted", "on-request", "never"]),
      networkAccessEnabled: z.boolean(),
      continuationEnabled: z.boolean().optional(),
      continuationTriggers: z
        .array(z.string().trim().min(1).max(100))
        .max(20)
        .transform((values) => [...new Set(values)])
        .optional(),
      continuationDirective: z.string().trim().max(4000).optional(),
      ...failureRetrySettingsSchema.partial().shape,
      showReasoning: z.boolean(),
      autoCollapseReasoning: z.boolean().optional(),
      expandToolCalls: z.boolean(),
      timelineView: z.enum(["folded", "flat", "expanded"]).optional(),
      sendWithEnter: z.boolean(),
      sendMode: z.enum(["queue", "steer"]).optional(),
      showProviderLabels: z.boolean(),
      executionMode: z.enum(["plan", "execute"]).optional(),
      uiFontSize: z
        .union([z.literal(13), z.literal(14), z.literal(15), z.literal(16), z.literal(18)])
        .optional(),
      diffViewMode: z.enum(["auto", "split", "unified"]).optional(),
      sidebarProjectViewMode: z.enum(["flat", "grouped"]).optional(),
      sidebarUngroupedCollapsed: z.boolean().optional(),
      sidebarExpandedProjectIds: z.array(z.string().min(1).max(128)).max(200).optional(),
      sidebarProjectSort: z.enum(["created", "updated"]).optional(),
      sidebarSessionSort: z.enum(["created", "updated"]).optional(),
      desktopAutoStart: z.boolean().optional(),
      desktopResolution: z.string().trim().min(3).max(24).optional(),
      providerConfigTemplate: z.string().min(1).max(20_000).optional(),
      providerAuthTemplate: z.string().min(1).max(20_000).optional()
    })
    .safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw httpError(400, issue ? `${issue.path.join(".")}: ${issue.message}` : "设置无效");
  }
  const settings = parsed.data;
  store.updateSettings(settings);
  return settings;
});
app.put("/api/settings/preferences", { preHandler: auth }, async (req) => {
  const parsed = z
    .object({
      diffViewMode: z.enum(["auto", "split", "unified"]).optional(),
      sidebarProjectViewMode: z.enum(["flat", "grouped"]).optional(),
      sidebarUngroupedCollapsed: z.boolean().optional(),
      sidebarExpandedProjectIds: z.array(z.string().min(1).max(128)).max(200).optional(),
      sidebarProjectSort: z.enum(["created", "updated"]).optional(),
      sidebarSessionSort: z.enum(["created", "updated"]).optional()
    })
    .refine((value) => Object.keys(value).length > 0, "No preferences provided")
    .safeParse(req.body ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw httpError(400, issue ? `${issue.path.join(".")}: ${issue.message}` : "偏好设置无效");
  }
  store.updateSettings(parsed.data);
  return store.getSettings(defaultSettings);
});
const headerConfigSchema = z.object({
  preset: z.enum(["theme-auto", "strip", "adaptive", "minimal", "telemetry"]),
  mobileViewMode: z.enum(["auto", "strip", "dropdown"]),
  livePulseMode: z.enum(["auto", "active-only", "always", "off"]),
  widgets: z.record(z.string().max(64), z.boolean()).default({}),
  customWidgetVisibility: z.record(z.string().max(64), z.boolean()).default({})
});

const defaultAppearanceSettings = {
  themeMode: "system" as "light" | "dark" | "system",
  uiTheme: "studio",
  appearanceScope: "per-theme" as "per-theme" | "global",
  headerConfig: {
    preset: "theme-auto" as "theme-auto" | "strip" | "adaptive" | "minimal" | "telemetry",
    mobileViewMode: "auto" as "auto" | "strip" | "dropdown",
    livePulseMode: "auto" as "auto" | "active-only" | "always" | "off",
    widgets: {} as Record<string, boolean>,
    customWidgetVisibility: {} as Record<string, boolean>
  },
  layoutConfig: {} as Record<string, string>,
  layoutThemeOverrides: {} as Record<string, Record<string, string>>,
  headerThemeOverrides: {} as Record<
    string,
    {
      preset: "theme-auto" | "strip" | "adaptive" | "minimal" | "telemetry";
      mobileViewMode: "auto" | "strip" | "dropdown";
      livePulseMode: "auto" | "active-only" | "always" | "off";
      widgets: Record<string, boolean>;
      customWidgetVisibility: Record<string, boolean>;
    }
  >,
  customThemePlugins: [] as Array<Record<string, unknown>>
};

const appearanceSettingsSchema = z.object({
  themeMode: z.enum(["light", "dark", "system"]).optional(),
  uiTheme: z.string().trim().min(1).max(64).optional(),
  appearanceScope: z.enum(["per-theme", "global"]).optional(),
  headerConfig: headerConfigSchema.optional(),
  layoutConfig: z.record(z.string().max(48), z.string().max(1024)).optional(),
  layoutThemeOverrides: z
    .record(z.string().max(64), z.record(z.string().max(48), z.string().max(1024)))
    .optional(),
  headerThemeOverrides: z.record(z.string().max(64), headerConfigSchema).optional(),
  customThemePlugins: z.array(z.record(z.string(), z.unknown())).max(50).optional()
});

function sanitizeHeaderConfigRecord(raw: unknown) {
  const headerRaw = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    preset:
      headerRaw.preset === "theme-auto" ||
      headerRaw.preset === "strip" ||
      headerRaw.preset === "adaptive" ||
      headerRaw.preset === "minimal" ||
      headerRaw.preset === "telemetry"
        ? headerRaw.preset
        : defaultAppearanceSettings.headerConfig.preset,
    mobileViewMode:
      headerRaw.mobileViewMode === "auto" ||
      headerRaw.mobileViewMode === "strip" ||
      headerRaw.mobileViewMode === "dropdown"
        ? headerRaw.mobileViewMode
        : defaultAppearanceSettings.headerConfig.mobileViewMode,
    livePulseMode:
      headerRaw.livePulseMode === "auto" ||
      headerRaw.livePulseMode === "active-only" ||
      headerRaw.livePulseMode === "always" ||
      headerRaw.livePulseMode === "off"
        ? headerRaw.livePulseMode
        : defaultAppearanceSettings.headerConfig.livePulseMode,
    widgets:
      headerRaw.widgets && typeof headerRaw.widgets === "object" && !Array.isArray(headerRaw.widgets)
        ? (headerRaw.widgets as Record<string, boolean>)
        : {},
    customWidgetVisibility:
      headerRaw.customWidgetVisibility &&
      typeof headerRaw.customWidgetVisibility === "object" &&
      !Array.isArray(headerRaw.customWidgetVisibility)
        ? (headerRaw.customWidgetVisibility as Record<string, boolean>)
        : {}
  };
}

function readAppearanceSettings() {
  const stored = store.getSettings({ appearance: defaultAppearanceSettings }).appearance;
  const candidate =
    stored && typeof stored === "object" ? (stored as Record<string, unknown>) : {};
  const rawLayoutOverrides =
    candidate.layoutThemeOverrides &&
    typeof candidate.layoutThemeOverrides === "object" &&
    !Array.isArray(candidate.layoutThemeOverrides)
      ? (candidate.layoutThemeOverrides as Record<string, unknown>)
      : {};
  const layoutThemeOverrides: Record<string, Record<string, string>> = {};
  for (const [themeKey, entry] of Object.entries(rawLayoutOverrides).slice(0, 80)) {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      layoutThemeOverrides[themeKey.slice(0, 64)] = entry as Record<string, string>;
    }
  }
  const rawHeaderOverrides =
    candidate.headerThemeOverrides &&
    typeof candidate.headerThemeOverrides === "object" &&
    !Array.isArray(candidate.headerThemeOverrides)
      ? (candidate.headerThemeOverrides as Record<string, unknown>)
      : {};
  const headerThemeOverrides: typeof defaultAppearanceSettings.headerThemeOverrides = {};
  for (const [themeKey, entry] of Object.entries(rawHeaderOverrides).slice(0, 80)) {
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      headerThemeOverrides[themeKey.slice(0, 64)] = sanitizeHeaderConfigRecord(entry);
    }
  }
  return {
    themeMode:
      candidate.themeMode === "light" ||
      candidate.themeMode === "dark" ||
      candidate.themeMode === "system"
        ? candidate.themeMode
        : defaultAppearanceSettings.themeMode,
    uiTheme:
      typeof candidate.uiTheme === "string" && candidate.uiTheme.trim()
        ? candidate.uiTheme.trim().slice(0, 64)
        : defaultAppearanceSettings.uiTheme,
    appearanceScope:
      candidate.appearanceScope === "global" || candidate.appearanceScope === "per-theme"
        ? candidate.appearanceScope
        : defaultAppearanceSettings.appearanceScope,
    headerConfig: sanitizeHeaderConfigRecord(candidate.headerConfig),
    layoutConfig:
      candidate.layoutConfig &&
      typeof candidate.layoutConfig === "object" &&
      !Array.isArray(candidate.layoutConfig)
        ? (candidate.layoutConfig as Record<string, string>)
        : {},
    layoutThemeOverrides,
    headerThemeOverrides,
    customThemePlugins: Array.isArray(candidate.customThemePlugins)
      ? (candidate.customThemePlugins.slice(0, 50) as Array<Record<string, unknown>>)
      : []
  };
}

app.get("/api/appearance", async (_req, reply) => {
  reply.header("cache-control", "no-store");
  return readAppearanceSettings();
});

app.put("/api/appearance", { preHandler: auth }, async (req) => {
  const parsed = appearanceSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw httpError(400, issue ? `${issue.path.join(".")}: ${issue.message}` : "外观配置无效");
  }
  const current = readAppearanceSettings();
  const patch = parsed.data;
  const next = {
    themeMode: patch.themeMode ?? current.themeMode,
    uiTheme: patch.uiTheme ?? current.uiTheme,
    appearanceScope: patch.appearanceScope ?? current.appearanceScope,
    headerConfig: patch.headerConfig ?? current.headerConfig,
    layoutConfig: patch.layoutConfig ?? current.layoutConfig,
    layoutThemeOverrides: patch.layoutThemeOverrides ?? current.layoutThemeOverrides,
    headerThemeOverrides: patch.headerThemeOverrides ?? current.headerThemeOverrides,
    customThemePlugins: patch.customThemePlugins ?? current.customThemePlugins
  };
  if (JSON.stringify(next).length > 512 * 1024) {
    throw httpError(400, "外观与主题插件配置过大（上限 512 KB）");
  }
  store.updateSettings({ appearance: next });
  return next;
});

app.get("/api/appearance/wallpaper", async (req, reply) => {
  const file = await readWallpaperFile(wallpaperDir);
  if (!file) return reply.code(404).send({ error: "尚未设置背景图片或动态壁纸" });
  reply.header("content-type", file.contentType);
  reply.header("accept-ranges", "bytes");
  reply.header("x-content-type-options", "nosniff");
  reply.header("content-security-policy", "default-src 'none'");
  reply.header(
    "cache-control",
    queryValue(req, "v") ? "public, max-age=31536000, immutable" : "no-cache"
  );
  const rangeHeader =
    typeof req.headers.range === "string" ? req.headers.range : undefined;
  const parsedRange = parseByteRange(rangeHeader, file.buffer.byteLength);
  if (parsedRange === "invalid") {
    reply.header("content-range", `bytes */${file.buffer.byteLength}`);
    return reply.code(416).send();
  }
  if (parsedRange) {
    const chunk = file.buffer.subarray(parsedRange.start, parsedRange.end + 1);
    reply.header(
      "content-range",
      `bytes ${parsedRange.start}-${parsedRange.end}/${file.buffer.byteLength}`
    );
    reply.header("content-length", String(chunk.byteLength));
    return reply.code(206).send(chunk);
  }
  reply.header("content-length", String(file.buffer.byteLength));
  return reply.send(file.buffer);
});

app.put(
  "/api/appearance/wallpaper",
  { preHandler: auth, bodyLimit: MAX_WALLPAPER_BYTES + 128 * 1024 },
  async (req) => {
    if (!Buffer.isBuffer(req.body)) throw httpError(400, "请使用二进制上传");
    try {
      return wallpaperForRequest(
        await saveWallpaper(wallpaperDir, req.body),
        req.headers["x-forwarded-prefix"]
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const known = message.startsWith("背景") || message.startsWith("只支持");
      throw httpError(400, known ? message : "背景媒体文件无效");
    }
  }
);

app.delete("/api/appearance/wallpaper", { preHandler: auth }, async () =>
  clearWallpaper(wallpaperDir)
);

const pluginRuntime = registerPluginHostRoutes(app, {
  store,
  pluginsDir,
  auth,
  realtimeHub,
  devToken: process.env.CODEX_OMNI_PLUGIN_DEV_TOKEN
});

runs.setPluginRuntime(pluginRuntime);
app.post("/api/plugins/_runtime/conversation", {preHandler: auth}, async req => {
  const command = wsCommandSchema.parse(req.body);
  if (command.type === "turn.enqueue") return runs.enqueueTurn(command);
  if (command.type === "approval.respond") { runs.respondApproval(command); return {ok:true}; }
  throw Object.assign(new Error("Unsupported conversation command"),{statusCode:400});
});

app.get("/api/branding", async (req, reply) => {
  reply.header("cache-control", "no-store");
  return brandingForRequest(await readBranding(brandingDir), req.headers["x-forwarded-prefix"]);
});
app.get("/api/branding/icon", async (req, reply) => {
  const file = await readBrandIconFile(brandingDir);
  if (!file) return reply.code(404).send({ error: "尚未设置图标" });
  reply.header("content-type", file.contentType);
  reply.header("x-content-type-options", "nosniff");
  reply.header("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'");
  reply.header(
    "cache-control",
    queryValue(req, "v") ? "public, max-age=31536000, immutable" : "no-cache"
  );
  return reply.send(file.buffer);
});
app.put(
  "/api/branding/icon",
  { preHandler: auth, bodyLimit: MAX_BRAND_ICON_BYTES + 64 * 1024 },
  async (req) => {
    if (!Buffer.isBuffer(req.body)) throw httpError(400, "请使用二进制上传");
    try {
      return brandingForRequest(
        await saveBrandIcon(brandingDir, req.body),
        req.headers["x-forwarded-prefix"]
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      const known =
        message.startsWith("图标") || message.startsWith("只支持") || message.startsWith("SVG");
      throw httpError(400, known ? message : "图标无效");
    }
  }
);
app.delete("/api/branding/icon", { preHandler: auth }, async () => clearBrandIcon(brandingDir));
app.get("/api/projects", { preHandler: auth }, async () =>
  store.listProjects().map((project) =>
    project.realPath === defaultProjectPath ? { ...project, isDefault: true } : project
  )
);
const publicProjectGroup = (row: ReturnType<typeof store.getProjectGroup>) =>
  row
    ? {
        ...row,
        collapsed: Boolean(row.collapsed)
      }
    : null;
app.get("/api/project-groups", { preHandler: auth }, async () =>
  store.listProjectGroups().map((row) => publicProjectGroup(row)!)
);
app.post("/api/project-groups", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      name: z.string().trim().min(1).max(60),
      color: z
        .string()
        .trim()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      icon: z.string().trim().max(32).nullable().optional(),
      projectIds: z.array(z.string().min(1)).max(500).optional()
    })
    .parse(req.body ?? {});
  const created = store.createProjectGroup({
    name: body.name,
    ...(body.color ? { color: body.color } : {}),
    ...(body.icon !== undefined ? { icon: body.icon } : {})
  });
  if (body.projectIds?.length) {
    store.setGroupProjects(created.id, body.projectIds);
  }
  return publicProjectGroup(created);
});
app.put("/api/project-groups/reorder", { preHandler: auth }, async (req) => {
  const body = z.object({ ids: z.array(z.string().min(1)).max(200) }).parse(req.body ?? {});
  return store.reorderProjectGroups(body.ids).map((row) => publicProjectGroup(row)!);
});
app.put("/api/project-groups/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const existing = store.getProjectGroup(id);
  if (!existing) return reply.code(404).send({ error: "Project group not found" });
  const body = z
    .object({
      name: z.string().trim().min(1).max(60).optional(),
      color: z
        .string()
        .trim()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      icon: z.string().trim().max(32).nullable().optional(),
      sortOrder: z.number().int().min(0).max(10000).optional(),
      collapsed: z.boolean().optional()
    })
    .parse(req.body ?? {});
  const updated = store.updateProjectGroup(id, {
    ...(body.name !== undefined ? { name: body.name } : {}),
    ...(body.color !== undefined ? { color: body.color } : {}),
    ...(body.icon !== undefined ? { icon: body.icon } : {}),
    ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
    ...(body.collapsed !== undefined ? { collapsed: body.collapsed } : {})
  });
  return publicProjectGroup(updated);
});
app.put("/api/project-groups/:id/projects", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const existing = store.getProjectGroup(id);
  if (!existing) return reply.code(404).send({ error: "Project group not found" });
  const body = z.object({ projectIds: z.array(z.string().min(1)).max(500) }).parse(req.body ?? {});
  return { projects: store.setGroupProjects(id, body.projectIds) };
});
app.delete("/api/project-groups/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const existing = store.getProjectGroup(id);
  if (!existing) return reply.code(404).send({ error: "Project group not found" });
  store.deleteProjectGroup(id);
  return { ok: true };
});
app.get("/api/filesystem/browse", { preHandler: auth }, async (req) => {
  const pathValue = z.string().optional().parse(queryValue(req, "path"));
  return browseDirectory(pathValue);
});
app.get("/api/filesystem/file", { preHandler: auth }, async (req) => {
  const pathValue = z.string().min(1).parse(queryValue(req, "path"));
  return readFilesystemTextFile(pathValue);
});
app.get("/api/filesystem/file/meta", { preHandler: auth }, async (req) => {
  const pathValue = z.string().min(1).parse(queryValue(req, "path"));
  return statFilesystemFile(pathValue);
});
app.get("/api/filesystem/file/download", { preHandler: auth }, async (req, reply) => {
  const pathValue = z.string().min(1).parse(queryValue(req, "path"));
  const inline = queryValue(req, "inline") === "1" || queryValue(req, "inline") === "true";
  const file = await readFilesystemBinaryFile(pathValue);
  reply.header("content-type", file.contentType);
  reply.header(
    "content-disposition",
    `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`
  );
  if (inline && file.contentType.startsWith("image/")) {
    reply.header("cache-control", "no-store");
  }
  reply.header("x-file-path", encodeURIComponent(file.path));
  return reply.send(file.buffer);
});
app.get("/api/projects/:id/files", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const relativePath = z
    .string()
    .optional()
    .parse(queryValue(req, "path") ?? "");
  return listProjectDirectory(rootPath, relativePath ?? "");
});
app.get("/api/projects/:id/files/search", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const query = z
    .object({
      q: z.string().min(1),
      content: z.enum(["true", "false"]).optional()
    })
    .parse(req.query);
  return searchProjectFiles({
    rootPath,
    query: query.q,
    content: query.content === "true"
  });
});
app.post("/api/projects/:id/language", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const body = z
    .object({
      path: z.string().min(1),
      content: z.string().max(400_000),
      line: z.number().int().min(1).optional(),
      column: z.number().int().min(1).optional()
    })
    .parse(req.body);
  return analyzeProjectDocument({
    rootPath,
    relativePath: body.path,
    content: body.content,
    ...(body.line ? { line: body.line } : {}),
    ...(body.column ? { column: body.column } : {})
  });
});
app.get("/api/projects/:id/files/download", { preHandler: auth }, async (req, reply) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const relativePath = z.string().min(1).parse(queryValue(req, "path"));
  const inline = queryValue(req, "inline") === "1" || queryValue(req, "inline") === "true";
  const file = await readProjectBinaryFile(rootPath, relativePath);
  reply.header("content-type", file.contentType);
  reply.header("accept-ranges", "bytes");
  reply.header(
    "content-disposition",
    `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name)}`
  );
  if (inline && file.contentType.startsWith("image/")) {
    reply.header("cache-control", "no-store");
  }
  reply.header("x-file-path", encodeURIComponent(file.path));
  const rangeHeader =
    typeof req.headers.range === "string" ? req.headers.range : undefined;
  const parsedRange = parseByteRange(rangeHeader, file.buffer.byteLength);
  if (parsedRange === "invalid") {
    reply.header("content-range", `bytes */${file.buffer.byteLength}`);
    return reply.code(416).send();
  }
  if (parsedRange) {
    const chunk = file.buffer.subarray(parsedRange.start, parsedRange.end + 1);
    reply.header(
      "content-range",
      `bytes ${parsedRange.start}-${parsedRange.end}/${file.buffer.byteLength}`
    );
    reply.header("content-length", String(chunk.byteLength));
    return reply.code(206).send(chunk);
  }
  reply.header("content-length", String(file.buffer.byteLength));
  return reply.send(file.buffer);
});
app.post("/api/projects/:id/files", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getProjectRoot(projectId);
  const body = z
    .object({
      path: z.string().min(1),
      type: z.enum(["file", "directory"]),
      content: z.string().optional()
    })
    .parse(req.body);
  const result = await createProjectEntry({
    rootPath,
    relativePath: body.path,
    type: body.type,
    ...(body.content === undefined ? {} : { content: body.content })
  });
  notifyProjectFs(projectId, [body.path]);
  return result;
});
app.post("/api/projects/:id/files/rename", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getProjectRoot(projectId);
  const body = z.object({ from: z.string().min(1), to: z.string().min(1) }).parse(req.body);
  const result = await renameProjectEntry({ rootPath, from: body.from, to: body.to });
  notifyProjectFs(projectId, [body.from, body.to]);
  return result;
});
app.post("/api/projects/:id/files/copy", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getProjectRoot(projectId);
  const body = z.object({ from: z.string().min(1), to: z.string().min(1) }).parse(req.body);
  const result = await copyProjectEntry({ rootPath, from: body.from, to: body.to });
  notifyProjectFs(projectId, [body.to]);
  return result;
});
app.delete("/api/projects/:id/files", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getProjectRoot(projectId);
  const relativePath = z.string().min(1).parse(queryValue(req, "path"));
  const result = await deleteProjectEntry(rootPath, relativePath);
  notifyProjectFs(projectId, [relativePath]);
  return result;
});
app.post("/api/projects/:id/files/delete", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getProjectRoot(projectId);
  const body = z.object({ paths: z.array(z.string().min(1)).min(1).max(200) }).parse(req.body);
  const result = await deleteProjectEntries(rootPath, body.paths);
  notifyProjectFs(projectId, body.paths);
  return result;
});
app.put(
  "/api/projects/:id/files/upload",
  { preHandler: auth, bodyLimit: MAX_UPLOAD_BYTES + 64 * 1024 },
  async (req) => {
    const projectId = routeId(req);
    const { rootPath } = await getProjectRoot(projectId);
    const query = z
      .object({
        path: z.string().min(1),
        overwrite: z.enum(["true", "false"]).optional()
      })
      .parse(req.query);
    if (!Buffer.isBuffer(req.body)) {
      throw Object.assign(new Error("请使用二进制上传"), { statusCode: 400 });
    }
    const result = await writeProjectBinaryFile({
      rootPath,
      relativePath: query.path,
      buffer: req.body,
      overwrite: query.overwrite === "true"
    });
    notifyProjectFs(projectId, [query.path]);
    return result;
  }
);
app.get("/api/projects/:id/file", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const relativePath = z.string().min(1).parse(queryValue(req, "path"));
  return readProjectTextFile(rootPath, relativePath);
});
app.get("/api/projects/:id/file/meta", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const relativePath = z.string().min(1).parse(queryValue(req, "path"));
  return statProjectFile(rootPath, relativePath);
});
app.put(
  "/api/projects/:id/file",
  { preHandler: auth, bodyLimit: MAX_EDITABLE_FILE_BYTES * 6 + 64 * 1024 },
  async (req) => {
    const projectId = routeId(req);
    const { rootPath } = await getProjectRoot(projectId);
    const body = z
      .object({
        path: z.string().min(1),
        content: z.string(),
        revision: z.string().min(1)
      })
      .parse(req.body);
    const result = await writeProjectTextFile({
      rootPath,
      relativePath: body.path,
      content: body.content,
      expectedRevision: body.revision
    });
    notifyProjectFs(projectId, [body.path]);
    return result;
  }
);
const getGitRoot = async (req: Parameters<typeof routeId>[0] & { query: unknown }) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const repository = z.string().min(1).optional().parse(queryValue(req, "repository"));
  return { rootPath: await resolveGitRepository(rootPath, repository) };
};
app.get("/api/projects/:id/git/repositories", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  return discoverGitRepositories(rootPath);
});
app.get("/api/projects/:id/git/status", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  return gitStatus(rootPath);
});
app.get("/api/projects/:id/git/diff", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  if (queryValue(req,"path") === undefined) {
    const staged = queryValue(req,"staged") === "true";
    return {diff:(await runGit(rootPath,["diff","--no-ext-diff",...(staged?["--cached"]:[]),"--"])).stdout};
  }
  const query = z
    .object({
      path: z.string().min(1),
      staged: z.enum(["true", "false"]).default("false"),
      commit: z
        .string()
        .regex(/^[0-9a-fA-F]{4,40}$/)
        .optional()
    })
    .parse(req.query);
  return gitDiff(
    rootPath,
    query.path,
    query.staged === "true",
    query.commit ? { commit: query.commit } : {}
  );
});
app.post("/api/projects/:id/git/stage", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getGitRoot(req);
  const { paths } = z.object({ paths: gitPathList }).parse(req.body);
  const undo = await snapshotForUndo(rootPath);
  await runGit(rootPath, ["add", "--", ...paths]);
  recordOperation(store, {
    projectId,
    kind: "git.stage",
    title: `暂存 ${paths.length} 个文件`,
    detail: { paths },
    undo
  });
  return { ok: true };
});
app.post("/api/projects/:id/git/unstage", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getGitRoot(req);
  const { paths } = z.object({ paths: gitPathList }).parse(req.body);
  const undo = await snapshotForUndo(rootPath);
  try {
    await runGit(rootPath, ["restore", "--staged", "--", ...paths]);
  } catch {
    await runGit(rootPath, ["rm", "--cached", "-r", "--", ...paths]);
  }
  recordOperation(store, {
    projectId,
    kind: "git.unstage",
    title: `取消暂存 ${paths.length} 个文件`,
    detail: { paths },
    undo
  });
  return { ok: true };
});
app.post("/api/projects/:id/git/commit", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getGitRoot(req);
  const { message } = z.object({ message: z.string().trim().min(1).max(5000) }).parse(req.body);
  const result = await runGit(rootPath, ["commit", "-m", message]);
  const hash = (await runGit(rootPath, ["rev-parse", "--short", "HEAD"])).stdout.trim();
  recordOperation(store, {
    projectId,
    kind: "git.commit",
    title: `提交 ${hash}`,
    detail: { hash, message }
  });
  return { ok: true, output: result.stdout.trim(), hash };
});
app.post("/api/projects/:id/git/suggest-message", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const { kind } = z
    .object({ kind: z.enum(["commit", "summary", "release"]).default("commit") })
    .parse(req.body ?? {});
  return suggestGitMessage(rootPath, kind);
});
app.post("/api/projects/:id/git/hunk", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const body = z
    .object({
      path: z.string().min(1),
      staged: z.boolean().optional(),
      hunkIndex: z.number().int().min(0),
      action: z.enum(["stage", "unstage", "discard"])
    })
    .parse(req.body);
  const undo = body.action === "discard" ? await snapshotForUndo(rootPath) : undefined;
  const result = await applyGitHunk({
    rootPath,
    relativePath: body.path,
    staged: body.staged === true,
    hunkIndex: body.hunkIndex,
    action: body.action
  });
  recordOperation(store, {
    projectId: routeId(req),
    kind: `git.hunk.${body.action}`,
    title: `${body.action} ${body.path} hunk ${body.hunkIndex + 1}`,
    detail: { path: body.path, hunkIndex: body.hunkIndex, action: body.action },
    undo
  });
  return result;
});
app.post("/api/projects/:id/git/discard", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  const { rootPath } = await getGitRoot(req);
  const { paths } = z.object({ paths: gitPathList }).parse(req.body);
  const undo = await snapshotForUndo(rootPath);
  const result = await discardGitFiles(rootPath, paths);
  recordOperation(store, {
    projectId,
    kind: "git.discard",
    title: `丢弃 ${paths.length} 个文件的本地修改`,
    detail: { paths },
    undo
  });
  return result;
});
app.get("/api/projects/:id/git/branches", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  return { branches: await listGitBranches(rootPath) };
});
app.post("/api/projects/:id/git/branches", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const body = z
    .object({ name: z.string().min(1).max(200), checkout: z.boolean().optional() })
    .parse(req.body);
  return createGitBranch(rootPath, body.name, body.checkout === true);
});
app.post("/api/projects/:id/git/checkout", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const body = z.object({ name: z.string().min(1).max(200) }).parse(req.body);
  return checkoutGitBranch(rootPath, body.name);
});
app.delete("/api/projects/:id/git/branches", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const name = z.string().min(1).parse(queryValue(req, "name"));
  return deleteGitBranch(rootPath, name);
});
app.get("/api/projects/:id/git/log", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const query = z
    .object({
      limit: z.coerce.number().int().min(1).max(200).optional(),
      skip: z.coerce.number().int().min(0).max(200_000).optional(),
      all: z.enum(["1", "0", "true", "false"]).optional(),
      q: z.string().max(200).optional()
    })
    .parse(req.query ?? {});
  return listGitLogPage(rootPath, {
    limit: query.limit ?? 40,
    skip: query.skip ?? 0,
    all: query.all === "1" || query.all === "true",
    ...(query.q ? { q: query.q } : {})
  });
});
app.get("/api/projects/:id/git/blame", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const relativePath = z.string().min(1).parse(queryValue(req, "path"));
  return gitBlame(rootPath, relativePath);
});
app.post(
  "/api/projects/:id/git/blame",
  { preHandler: auth, bodyLimit: MAX_EDITABLE_FILE_BYTES * 6 + 64 * 1024 },
  async (req) => {
    const { rootPath } = await getGitRoot(req);
    const body = z.object({ path: z.string().min(1), content: z.string() }).parse(req.body);
    return gitBlame(rootPath, body.path, body.content);
  }
);
app.get("/api/projects/:id/git/commit/:hash", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  return gitCommitDetail(rootPath, routeParam(req, "hash"));
});
app.post("/api/projects/:id/git/remote", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const body = z.object({ action: z.enum(["fetch", "pull", "push"]) }).parse(req.body);
  return gitRemoteAction(rootPath, body.action);
});
app.post("/api/projects/:id/git/conflict", { preHandler: auth }, async (req) => {
  const { rootPath } = await getGitRoot(req);
  const body = z
    .object({
      path: z.string().min(1),
      strategy: z.enum(["ours", "theirs", "mark"])
    })
    .parse(req.body);
  return resolveGitConflict(rootPath, body.path, body.strategy);
});
app.post("/api/projects", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      name: z.string().min(1),
      path: z.string().min(1),
      providerId: z.string().nullable().optional(),
      groupId: z.string().nullable().optional()
    })
    .parse(req.body);
  if (body.groupId && !store.getProjectGroup(body.groupId)) {
    throw httpError(404, "指定的项目分组不存在");
  }
  const resolved = await resolveProjectDirectory(body.path);
  const occupied = store.getProjectByRealPath(resolved.realPath);
  if (occupied) throw httpError(409, `该路径已被工程「${occupied.name}」占用`);
  return store.createProject({
    name: body.name,
    displayPath: resolved.displayPath,
    realPath: resolved.realPath,
    ...(body.providerId !== undefined ? { providerId: body.providerId } : {}),
    ...(body.groupId !== undefined ? { groupId: body.groupId } : {})
  });
});
app.put("/api/projects/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const current = store.getProject(id);
  if (!current) return reply.code(404).send({ error: "Project not found" });
  const input = z
    .object({
      name: z.string().trim().min(1).max(120).optional(),
      path: z.string().trim().min(1).optional(),
      pinned: z.boolean().optional(),
      opened: z.boolean().optional(),
      groupId: z.string().nullable().optional()
    })
    .refine((value) => Object.keys(value).length > 0, "No changes provided")
    .parse(req.body ?? {});
  if (input.groupId && !store.getProjectGroup(input.groupId)) {
    throw httpError(404, "指定的项目分组不存在");
  }
  let displayPath: string | undefined;
  let realPath: string | undefined;
  if (input.path !== undefined) {
    const resolved = await resolveProjectDirectory(input.path);
    const occupied = store.getProjectByRealPath(resolved.realPath);
    if (occupied && occupied.id !== id) {
      throw httpError(
        409,
        `该路径已被工程「${occupied.name}」占用，无法切换。请先删除占用该路径的工程，再把原工程切过来以保留对话。`
      );
    }
    displayPath = resolved.displayPath;
    realPath = resolved.realPath;
  }
  const previousRealPath = current.realPath;
  let updated;
  try {
    updated = store.updateProject(id, {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(displayPath !== undefined ? { displayPath } : {}),
      ...(realPath !== undefined ? { realPath } : {}),
      ...(input.pinned !== undefined ? { pinnedAt: input.pinned ? Date.now() : null } : {}),
      ...(input.opened ? { lastOpenedAt: Date.now() } : {}),
      ...(input.groupId !== undefined ? { groupId: input.groupId } : {})
    });
  } catch (error) {
    const code = String((error as { code?: string }).code ?? "");
    if (code.includes("CONSTRAINT")) {
      throw httpError(409, "该路径已被其他工程占用");
    }
    throw error;
  }
  if (realPath && realPath !== previousRealPath) {
    for (const session of store.listSessions(id, { includeArchived: true, status: "running" })) {
      runs.cancel(session.id);
    }
    terminals.closeProject(id);
    terminalChats.relocateProject(id, previousRealPath, realPath);
  }
  return updated;
});
app.delete("/api/projects/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const project = store.getProject(id);
  if (!project) return reply.code(404).send({ error: "Project not found" });
  for (const session of store.listSessions(id)) runs.cancel(session.id);
  terminalChats.closeProject(id);
  terminals.closeProject(id);
  store.deleteProject(id);
  return { ok: true };
});
app.get("/api/search", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      q: z.string().trim().min(1).max(200),
      projectId: z.string().min(1).optional(),
      scope: z.enum(["all", "project", "session", "message", "file", "git"]).optional(),
      status: z.enum(["idle", "running", "failed", "cancelled", "interrupted"]).optional()
    })
    .parse(req.query ?? {});
  let rootPath: string | undefined;
  if (query.projectId) {
    try {
      rootPath = (await getProjectRoot(query.projectId)).rootPath;
    } catch {
      rootPath = undefined;
    }
  }
  return searchWorkspace({
    store,
    query: query.q,
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(rootPath ? { rootPath } : {}),
    ...(query.scope ? { scope: query.scope } : {}),
    ...(query.status ? { status: query.status } : {})
  });
});
app.get("/api/projects/:id/sessions", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      q: z.string().max(200).optional(),
      archived: z.enum(["true", "false"]).optional(),
      status: z.enum(["idle", "running", "failed", "cancelled", "interrupted"]).optional()
    })
    .parse(req.query ?? {});
  return store.listSessions(routeId(req), {
    ...(query.q ? { query: query.q } : {}),
    includeArchived: query.archived === "true",
    ...(query.status ? { status: query.status } : {})
  });
});
const createSessionSchema = z.object({
  title: z.string().optional(),
  providerId: z.string().nullable().optional(),
  model: z.string().trim().min(1).nullable().optional(),
  clientType: clientTypeSchema.optional(),
  kind: z.enum(["chat", "terminal-chat"]).optional()
});
const createProjectSession = (projectId: string, body: z.infer<typeof createSessionSchema>) =>
  store.createSession({
    projectId,
    ...selectSessionProvider(store, {
      projectId,
      ...(body.providerId ? { providerId: body.providerId } : {}),
      ...(body.clientType ? { clientType: body.clientType } : {})
    }),
    ...(body.model !== undefined ? { model: body.model } : {}),
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.providerId !== undefined ? { providerId: body.providerId } : {}),
    ...(body.kind !== undefined ? { kind: body.kind } : {})
  });
app.post("/api/projects/:id/sessions", { preHandler: auth }, async (req) =>
  createProjectSession(routeId(req), createSessionSchema.parse(req.body ?? {}))
);
app.post("/api/projects/default/sessions", { preHandler: auth }, async (req) => {
  const body = createSessionSchema.parse(req.body ?? {});
  try {
    await mkdir(defaultProjectPath, { recursive: true, mode: 0o700 });
  } catch {
    throw httpError(500, "无法创建默认项目目录，请检查目录权限或选择其他项目");
  }
  const directory = await resolveProjectDirectory(defaultProjectPath);
  if (directory.realPath !== defaultProjectPath) {
    throw httpError(409, "默认项目目录不能是符号链接");
  }
  const { project, session, created } = store.db
    .transaction(() => {
      const existing = store.getProjectByRealPath(directory.realPath);
      const project = existing ?? store.createProject({ name: "默认项目", ...directory });
      return { project, session: createProjectSession(project.id, body), created: !existing };
    })
    .immediate();
  if (created) realtimeHub.broadcastGlobal({ type: "projects.changed" });
  realtimeHub.broadcastGlobal({ type: "sessions.changed", projectId: project.id });
  return { project: { ...project, isDefault: true }, session };
});
app.get("/api/sessions/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const session = store.getSession(id);
  if (!session) return reply.code(404).send({ error: "Session not found" });
  const project = store.getProject(session.projectId);
  const provider = store.getProvider(session.providerId ?? project?.providerId ?? "");
  const query = z
    .object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      beforeCreatedAt: z.coerce.number().int().optional(),
      beforeId: z.string().min(1).optional(),
      afterCreatedAt: z.coerce.number().int().optional(),
      afterId: z.string().min(1).optional(),
      aroundId: z.string().min(1).optional()
    })
    .superRefine((value, context) => {
      if ((value.beforeCreatedAt == null) !== (value.beforeId == null)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "beforeCreatedAt and beforeId must be provided together"
        });
      }
      if ((value.afterCreatedAt == null) !== (value.afterId == null)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "afterCreatedAt and afterId must be provided together"
        });
      }
      if (value.afterId && value.beforeId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Cannot combine before and after cursors"
        });
      }
      if (value.aroundId && (value.beforeCreatedAt != null || value.afterCreatedAt != null)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: "aroundId cannot be combined with pagination cursors"
        });
      }
    })
    .parse(req.query ?? {});
  // Pagination should only read SQLite. Re-walking Codex rollout JSONL on every
  // "load older messages" request is what made history scrolling feel stuck.
  if (
    session.clientType === "codex" &&
    provider &&
    session.threadId &&
    query.beforeCreatedAt == null &&
    query.afterCreatedAt == null &&
    !query.aroundId
  ) {
    try {
      backfillSessionRolloutTools({
        store,
        sessionId: session.id,
        threadId: session.threadId,
        providerId: session.providerId,
        codexHome: await providerHome(provider)
      });
    } catch {
      // Rollout files are optional; keep the session readable if Codex home is missing.
    }
  }
  const page = query.aroundId
    ? store.listMessagePageAround(id, query.aroundId, { limit: query.limit })
    : store.listMessagePage(id, {
        limit: query.limit,
        ...(query.beforeCreatedAt != null && query.beforeId
          ? { before: { createdAt: query.beforeCreatedAt, id: query.beforeId } }
          : {}),
        ...(query.afterCreatedAt != null && query.afterId
          ? { after: { createdAt: query.afterCreatedAt, id: query.afterId } }
          : {})
      });
  if (!page) return reply.code(404).send({ error: "Message not found" });
  const latestRun = store.getLatestRunMessage(id);
  return {
    session,
    ...page,
    messages: page.messages.map((row) => compactMessageForClient(row)),
    latestRun: latestRun ? compactMessageForClient(latestRun) : null,
    threadGoal: await sessionThreadGoal(session)
  };
});
app.get("/api/sessions/:id/agents", { preHandler: auth }, async (req, reply) => {
  const session = store.getSession(routeId(req));
  if (!session) return reply.code(404).send({ error: "Session not found" });
  const { target } = z.object({ target: z.string().optional() }).parse(req.query);
  const agents = runs.agents(session.id);
  if (target) return agents.find((agent) => `${agent.runId}:${agent.id}` === target)?.logs ?? [];
  return agents.map((agent) => ({
    ...agent,
    logs: agent.logs.slice(-1).map((log) => ({ ...log, text: "" }))
  }));
});
app.post("/api/sessions/:id/agents", { preHandler: auth }, async (req, reply) => {
  const command = z
    .object({
      id: z.string().min(1),
      runId: z.string().min(1),
      action: z.enum(["stop", "forward"]),
      message: z.string().trim().min(1).max(16000).optional()
    })
    .parse(req.body);
  if (command.action === "forward" && !command.message)
    return reply.code(400).send({ error: "请输入指令" });
  try {
    await runs.controlAgent(
      routeId(req),
      { id: command.id, runId: command.runId },
      command.action === "forward" ? command.message : undefined
    );
    return { accepted: true };
  } catch (error) {
    return reply.code(409).send({ error: error instanceof Error ? error.message : String(error) });
  }
});
app.get("/api/sessions/:id/outline", { preHandler: auth }, async (req, reply) => {
  const session = store.getSession(routeId(req));
  if (!session) return reply.code(404).send({ error: "Session not found" });
  return { items: store.listSessionUserOutline(session.id) };
});
app.put("/api/sessions/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const current = store.getSession(id);
  if (!current) return reply.code(404).send({ error: "Session not found" });
  const input = z
    .object({
      title: z.string().trim().min(1).max(200).optional(),
      pinned: z.boolean().optional(),
      archived: z.boolean().optional(),
      color: z.string().trim().max(32).nullable().optional(),
      icon: z.string().trim().max(32).nullable().optional(),
      tags: z.array(z.string().trim().min(1).max(24)).max(8).optional()
    })
    .refine((value) => Object.keys(value).length > 0, "No changes provided")
    .parse(req.body ?? {});
  const updated = store.updateSession(id, {
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.pinned !== undefined ? { pinnedAt: input.pinned ? Date.now() : null } : {}),
    ...(input.archived !== undefined ? { archivedAt: input.archived ? Date.now() : null } : {}),
    ...(input.color !== undefined ? { color: input.color || null } : {}),
    ...(input.icon !== undefined ? { icon: input.icon || null } : {}),
    ...(input.tags !== undefined ? { tagsJson: JSON.stringify(input.tags) } : {})
  });
  if (input.title !== undefined && current.kind === "terminal-chat") {
    const terminalSession = store.getTerminalSessionBySession(id);
    if (terminalSession) terminalChats.rename(terminalSession.id, input.title);
  }
  return updated;
});
app.get("/api/sessions/:id/export", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const session = store.getSession(id);
  if (!session) return reply.code(404).send({ error: "Session not found" });
  const project = store.getProject(session.projectId);
  const query = z
    .object({
      format: z.enum(["markdown", "json"]).default("markdown"),
      reasoning: z.enum(["true", "false"]).default("true"),
      tools: z.enum(["true", "false"]).default("true")
    })
    .parse(req.query ?? {});
  const messages = store.listMessages(id).filter((message) => {
    if (message.role === "reasoning" && query.reasoning !== "true") return false;
    if (["tool", "file", "approval", "run"].includes(message.role) && query.tools !== "true")
      return false;
    return true;
  });
  const safeName = session.title.replace(/[\\/:*?"<>|\r\n]+/g, "-").slice(0, 80) || "session";
  if (query.format === "json") {
    reply.header("Content-Type", "application/json; charset=utf-8");
    reply.header(
      "Content-Disposition",
      `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}.json`
    );
    return JSON.stringify({ project, session, messages }, null, 2);
  }
  const roleLabels: Record<string, string> = {
    user: "用户",
    assistant: "Codex",
    reasoning: "推理",
    tool: "工具",
    file: "文件变更",
    approval: "审批",
    error: "错误",
    run: "运行状态",
    system: "系统"
  };
  const markdown = [
    `# ${session.title}`,
    "",
    project ? `- 工程：${project.name}` : "",
    `- Session ID：\`${session.id}\``,
    session.threadId ? `- Codex Thread ID：\`${session.threadId}\`` : "",
    "",
    ...messages.flatMap((message) => [
      `## ${roleLabels[message.role] ?? message.role}`,
      "",
      message.content || "_(无文本内容)_",
      ""
    ])
  ]
    .filter((line) => line !== "")
    .join("\n\n");
  reply.header("Content-Type", "text/markdown; charset=utf-8");
  reply.header(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${encodeURIComponent(safeName)}.md`
  );
  return markdown;
});
app.post("/api/sessions/bulk-delete", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      ids: z.array(z.string().min(1)).min(1).max(200),
      purgeSource: z.boolean().optional()
    })
    .parse(req.body ?? {});
  const deleted: string[] = [];
  const threads = new Map<string, Set<string>>();
  for (const id of [...new Set(body.ids)]) {
    const session = store.getSession(id);
    if (!session) continue;
    runs.cancel(id);
    const terminalSession = store.getTerminalSessionBySession(id);
    if (terminalSession) terminalChats.remove(terminalSession.id);
    if (
      body.purgeSource &&
      session.clientType === "codex" &&
      session.threadId &&
      isCodexThreadId(session.threadId)
    ) {
      const home = clientRuntimeHome("codex", runtimeRoot);
      const bucket = threads.get(home) ?? new Set<string>();
      bucket.add(session.threadId);
      threads.set(home, bucket);
    }
    store.deleteSession(id);
    deleted.push(id);
  }
  let purgedFiles = 0;
  let purgedBytes = 0;
  let skippedSharedThreads = 0;
  for (const [home, threadIds] of threads) {
    const removable: string[] = [];
    for (const threadId of threadIds) {
      if (store.hasSessionWithThread(threadId)) {
        skippedSharedThreads += 1;
        continue;
      }
      removable.push(threadId);
    }
    if (!removable.length) continue;
    try {
      const purged = await purgeProviderThreads(home, removable);
      purgedFiles += purged.files;
      purgedBytes += purged.bytes;
    } catch {
      // Keep the session deletion even when the provider home cannot be cleaned.
    }
  }
  return { ok: true, deleted, purgedFiles, purgedBytes, skippedSharedThreads };
});
app.delete("/api/sessions/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const session = store.getSession(id);
  if (!session) return reply.code(404).send({ error: "Session not found" });
  runs.cancel(id);
  const terminalSession = store.getTerminalSessionBySession(id);
  if (terminalSession) terminalChats.remove(terminalSession.id);
  store.deleteSession(id);
  return { ok: true };
});
app.put("/api/sessions/:id/provider", { preHandler: auth }, async (req) => {
  const body = z.object({ providerId: z.string().min(1) }).parse(req.body);
  return switchSessionProvider(store, routeId(req), body.providerId);
});
app.put("/api/sessions/:id/model", { preHandler: auth }, async (req) => {
  const parsed = z
    .object({
      providerId: z.string().min(1),
      model: z.string().trim().min(1).nullable()
    })
    .safeParse(req.body);
  if (!parsed.success) throw httpError(400, parsed.error.issues[0]?.message ?? "模型选择无效");
  const body = parsed.data;
  return updateSessionModel(store, routeId(req), body.providerId, body.model);
});
app.post("/api/sessions/:id/continue", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      providerId: z.string().nullable().optional(),
      clientType: clientTypeSchema.optional(),
      title: z.string().optional(),
      model: z.string().optional()
    })
    .parse(req.body ?? {});
  return runs.continueSession(routeId(req), {
    ...(body.providerId !== undefined ? { providerId: body.providerId } : {}),
    ...(body.clientType !== undefined ? { clientType: body.clientType } : {}),
    ...(body.title !== undefined ? { title: body.title } : {}),
    ...(body.model !== undefined ? { model: body.model } : {})
  });
});
app.post("/api/sessions/:id/fork", { preHandler: auth }, async (req, reply) => {
  const source = store.getSession(routeId(req));
  if (!source) return reply.code(404).send({ error: "Session not found" });
  const body = z.object({ messageId: z.string().min(1).optional() }).parse(req.body ?? {});
  const forked = store.forkSession(source.id, body.messageId);
  if (!forked) return reply.code(404).send({ error: "Session not found" });
  return forked;
});
app.get("/api/sessions/:id/rewind", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      messageId: z.string().min(1),
      boundary: z.enum(["turn", "after"]).default("turn")
    })
    .parse(req.query);
  const { point, removedMessages, removedTurns } = store.sessionRewindPlan(
    routeId(req),
    query.messageId,
    query.boundary
  );
  return { point, removedMessages, removedTurns };
});
app.post("/api/sessions/:id/rewind", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      messageId: z.string().min(1),
      mode: z.enum(["fork", "current"]).default("current"),
      boundary: z.enum(["turn", "after"]).default("turn"),
      backup: z.boolean().default(false)
    })
    .parse(req.body ?? {});
  return runs.rewindSession(routeId(req), body.messageId, body.mode, {
    boundary: body.boundary,
    backup: body.backup
  });
});
app.post("/api/sessions/:id/clear-runs", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const session = store.getSession(id);
  if (!session) return reply.code(404).send({ error: "Session not found" });
  if (session.status === "running") {
    return reply.code(409).send({ error: "Cannot clear run records while the session is running" });
  }
  return store.clearSessionRunRecords(id);
});
app.get("/api/sessions/:id/rollout-path", { preHandler: auth }, async (req) => {
  const session = store.getSession(routeId(req));
  if (!session) throw httpError(404, "Session not found");
  const file = session.clientType === "codex" && session.threadId &&
    findRolloutFile(clientRuntimeHome("codex", runtimeRoot), session.threadId);
  if (!file) throw httpError(404, "当前会话还没有 Codex 记录文件");
  return { path: file };
});
app.post("/api/sessions/:id/pause-goal", { preHandler: auth }, async (req) => {
  return { threadGoal: runs.pauseGoal(routeId(req)) };
});
app.post("/api/sessions/:id/clear-goal", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const session = store.getSession(id);
  if (!session) return reply.code(404).send({ error: "Session not found" });
  if (session.clientType === "claude-code" || !session.threadId) {
    return reply.code(400).send({ error: "当前会话还没有 Codex 线程，没有可清除的目标" });
  }
  if (session.status === "running") {
    return reply.code(409).send({ error: "请先停止当前任务，再清除目标" });
  }
  const project = store.getProject(session.projectId);
  const provider = store.getProvider(session.providerId ?? project?.providerId ?? "");
  if (!provider) return reply.code(400).send({ error: "当前会话没有可用的供应商" });
  let home: string;
  try {
    home = await providerHome(provider);
  } catch (error) {
    const message = error instanceof Error ? error.message : "无法打开 Codex 目录";
    return reply.code(400).send({ error: message });
  }
  const existing = readThreadGoal(home, session.threadId);
  if (!existing) return { ok: true, cleared: false, threadGoal: null };
  try {
    const cleared = clearThreadGoal(home, session.threadId);
    runs.notifyThreadGoal(session.id, null);
    return { ok: true, cleared, threadGoal: null };
  } catch (error) {
    const status = Number((error as { statusCode?: number }).statusCode);
    const message = error instanceof Error ? error.message : "清除目标失败";
    return reply.code(status >= 400 && status < 600 ? status : 500).send({ error: message });
  }
});
app.get("/api/approvals", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      projectId: z.string().min(1).optional(),
      sessionId: z.string().min(1).optional(),
      status: z.enum(["pending", "accepted", "declined", "cancelled", "expired"]).optional(),
      limit: z.coerce.number().int().min(1).max(200).optional()
    })
    .parse(req.query ?? {});
  return store.listApprovals({
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.sessionId ? { sessionId: query.sessionId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.limit ? { limit: query.limit } : {})
  });
});
app.get("/api/approvals/stats", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      projectId: z.string().min(1).optional(),
      sessionId: z.string().min(1).optional()
    })
    .parse(req.query ?? {});
  return store.approvalStats({
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.sessionId ? { sessionId: query.sessionId } : {})
  });
});
app.get("/api/runs/active", { preHandler: auth }, async () => runs.listActiveRuns());
app.get("/api/runs/recent-sessions", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      limit: z.coerce.number().int().min(1).max(200).default(50),
      sort: z.enum(["created", "updated"]).default("updated")
    })
    .parse(req.query ?? {});
  return store.listRecentRunSessions(query.limit, query.sort);
});
app.get("/api/stats", { preHandler: auth }, async (req) => {
  const query = z
    .object({
      projectId: z.string().optional(),
      sessionId: z.string().optional()
    })
    .parse(req.query);
  const items = store.listRuns({
    ...(query.projectId ? { projectId: query.projectId } : {}),
    ...(query.sessionId ? { sessionId: query.sessionId } : {}),
    limit: 100
  });
  return summarizeRuns(items);
});
app.get("/api/templates", { preHandler: auth }, async () => store.listPromptTemplates());
app.post("/api/templates", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      name: z.string().trim().min(1).max(80),
      command: z.string().trim().max(40).optional(),
      content: z.string().trim().min(1).max(20_000)
    })
    .parse(req.body);
  return store.upsertPromptTemplate({
    name: body.name,
    command: body.command
      ? body.command.startsWith("/")
        ? body.command
        : `/${body.command}`
      : null,
    content: body.content
  });
});
app.put("/api/templates/:id", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      name: z.string().trim().min(1).max(80),
      command: z.string().trim().max(40).optional(),
      content: z.string().trim().min(1).max(20_000)
    })
    .parse(req.body);
  return store.upsertPromptTemplate({
    id: routeId(req),
    name: body.name,
    command: body.command
      ? body.command.startsWith("/")
        ? body.command
        : `/${body.command}`
      : null,
    content: body.content
  });
});
app.delete("/api/templates/:id", { preHandler: auth }, async (req, reply) => {
  if (!store.deletePromptTemplate(routeId(req)))
    return reply.code(404).send({ error: "Template not found" });
  return { ok: true };
});
app.get("/api/projects/:id/tasks", { preHandler: auth }, async (req) => {
  await getProjectRoot(routeId(req));
  return store.listTasks(routeId(req)).map((task) => {
    const session = task.sessionId ? store.getSession(task.sessionId) : undefined;
    return {
      ...task,
      session: session ? { kind: session.kind, clientType: session.clientType } : null,
      relatedFiles: task.relatedFilesJson ? JSON.parse(task.relatedFilesJson) : []
    };
  });
});
app.post("/api/projects/:id/tasks", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  await getProjectRoot(projectId);
  const body = z
    .object({
      title: z.string().trim().min(1).max(200),
      description: z.string().max(4000).optional(),
      status: z.enum(["todo", "doing", "done", "blocked"]).optional(),
      sessionId: z.string().optional(),
      relatedFiles: z.array(z.string()).optional(),
      relatedCommit: z.string().optional()
    })
    .parse(req.body);
  return store.upsertTask({
    projectId,
    title: body.title,
    description: body.description ?? null,
    status: body.status ?? "todo",
    sessionId: body.sessionId ?? null,
    relatedFilesJson: JSON.stringify(body.relatedFiles ?? []),
    relatedCommit: body.relatedCommit ?? null
  });
});
app.post("/api/projects/:id/tasks/from-plan", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  await getProjectRoot(projectId);
  const body = z
    .object({
      text: z.string().min(1),
      sessionId: z.string().optional()
    })
    .parse(req.body);
  const titles = parsePlanTasks(body.text);
  if (!titles.length) throw Object.assign(new Error("没有从计划中解析到任务"), { statusCode: 400 });
  return titles.map((title) =>
    store.upsertTask({
      projectId,
      title,
      sessionId: body.sessionId ?? null,
      status: "todo"
    })
  );
});
app.put("/api/tasks/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const existing = store.getTask(id);
  if (!existing) return reply.code(404).send({ error: "Task not found" });
  const body = z
    .object({
      title: z.string().trim().min(1).max(200),
      description: z.string().max(4000).optional(),
      status: z.enum(["todo", "doing", "done", "blocked"]).optional(),
      sessionId: z.string().nullable().optional(),
      relatedFiles: z.array(z.string()).optional(),
      relatedCommit: z.string().nullable().optional()
    })
    .parse(req.body);
  return store.upsertTask({
    id,
    projectId: existing.projectId,
    title: body.title,
    description: body.description ?? existing.description,
    status: body.status ?? existing.status,
    sessionId: body.sessionId === undefined ? existing.sessionId : body.sessionId,
    relatedFilesJson: JSON.stringify(
      body.relatedFiles ?? JSON.parse(existing.relatedFilesJson ?? "[]")
    ),
    relatedCommit: body.relatedCommit === undefined ? existing.relatedCommit : body.relatedCommit
  });
});
app.delete("/api/tasks/:id", { preHandler: auth }, async (req, reply) => {
  if (!store.deleteTask(routeId(req))) return reply.code(404).send({ error: "Task not found" });
  return { ok: true };
});
app.get("/api/sessions/:id/checkpoints", { preHandler: auth }, async (req, reply) => {
  const session = store.getSession(routeId(req));
  if (!session) return reply.code(404).send({ error: "Session not found" });
  return store.listCheckpoints(session.id).map((item) => ({
    id: item.id,
    sessionId: item.sessionId,
    projectId: item.projectId,
    runId: item.runId,
    title: item.title,
    gitHead: item.gitHead,
    gitBranch: item.gitBranch,
    files: item.filesJson ? JSON.parse(item.filesJson) : [],
    createdAt: item.createdAt
  }));
});
app.post("/api/checkpoints/:id/restore", { preHandler: auth }, async (req, reply) => {
  const checkpoint = store.getCheckpoint(routeId(req));
  if (!checkpoint) return reply.code(404).send({ error: "Checkpoint not found" });
  const { rootPath } = await getProjectRoot(checkpoint.projectId);
  const result = await restoreGitCheckpoint(rootPath, {
    isRepository: Boolean(checkpoint.gitHead),
    head: checkpoint.gitHead,
    branch: checkpoint.gitBranch,
    status: checkpoint.gitStatus ?? "",
    patch: checkpoint.patch ?? "",
    files: checkpoint.filesJson ? JSON.parse(checkpoint.filesJson) : []
  });
  recordOperation(store, {
    projectId: checkpoint.projectId,
    sessionId: checkpoint.sessionId,
    kind: "checkpoint.restore",
    title: `恢复检查点 ${checkpoint.title}`,
    detail: { checkpointId: checkpoint.id }
  });
  return result;
});
app.get("/api/projects/:id/notes", { preHandler: auth }, async (req) => {
  await getProjectRoot(routeId(req));
  return store.listProjectNotes(routeId(req)).map((note) => ({
    ...note,
    enabled: Boolean(note.enabled)
  }));
});
app.post("/api/projects/:id/notes", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  await getProjectRoot(projectId);
  const body = z
    .object({
      kind: z.enum(["rule", "command", "env", "note"]).optional(),
      title: z.string().trim().min(1).max(80),
      content: z.string().trim().min(1).max(20_000),
      enabled: z.boolean().optional()
    })
    .parse(req.body);
  const note = store.upsertProjectNote({ projectId, ...body });
  return { ...note, enabled: Boolean(note.enabled) };
});
app.put("/api/notes/:id", { preHandler: auth }, async (req, reply) => {
  const existing = store.getProjectNote(routeId(req));
  if (!existing) return reply.code(404).send({ error: "Note not found" });
  const body = z
    .object({
      kind: z.enum(["rule", "command", "env", "note"]).optional(),
      title: z.string().trim().min(1).max(80),
      content: z.string().trim().min(1).max(20_000),
      enabled: z.boolean().optional()
    })
    .parse(req.body);
  const note = store.upsertProjectNote({
    id: existing.id,
    projectId: existing.projectId,
    kind: body.kind ?? existing.kind,
    title: body.title,
    content: body.content,
    enabled: body.enabled
  });
  return { ...note, enabled: Boolean(note.enabled) };
});
app.delete("/api/notes/:id", { preHandler: auth }, async (req, reply) => {
  if (!store.deleteProjectNote(routeId(req)))
    return reply.code(404).send({ error: "Note not found" });
  return { ok: true };
});
app.get("/api/sessions/:id/stars", { preHandler: auth }, async (req, reply) => {
  const session = store.getSession(routeId(req));
  if (!session) return reply.code(404).send({ error: "Session not found" });
  return { ids: store.listSessionStars(session.id) };
});

app.get("/api/messages/:id", { preHandler: auth }, async (req, reply) => {
  const message = store.getMessage(routeId(req));
  if (!message) return reply.code(404).send({ error: "Message not found" });
  return compactMessageForClient(message, { preview: false });
});
app.put("/api/messages/:id/star", { preHandler: auth }, async (req, reply) => {
  const { starred } = z.object({ starred: z.boolean() }).parse(req.body ?? {});
  const result = store.setMessageStarred(routeId(req), starred);
  if (!result) return reply.code(404).send({ error: "Message not found" });
  return result;
});
app.get("/api/projects/:id/agents-md", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const client = clientTypeSchema.parse(queryValue(req, "clientType") ?? "codex");
  return readAgentsMarkdown(rootPath, client === "claude-code" ? "CLAUDE.md" : "AGENTS.md");
});
app.put("/api/projects/:id/agents-md", { preHandler: auth }, async (req) => {
  const { rootPath } = await getProjectRoot(routeId(req));
  const body = z
    .object({
      content: z.string().max(200_000),
      revision: z.string().optional(),
      clientType: clientTypeSchema.optional()
    })
    .parse(req.body);
  return writeAgentsMarkdown(
    rootPath,
    body.content,
    body.revision,
    body.clientType === "claude-code" ? "CLAUDE.md" : "AGENTS.md"
  );
});
app.get("/api/skills", { preHandler: auth }, async (req) => {
  const projectId = queryValue(req, "projectId");
  const providerId = queryValue(req, "providerId");
  const clientParam = queryValue(req, "clientType");
  const scopeTypeParam = queryValue(req, "scopeType");
  const scopeIdParam = queryValue(req, "scopeId");
  const provider = providerId ? store.getProvider(providerId) : undefined;
  if (providerId && !provider) throw httpError(404, "Provider not found");
  const resolvedClient = clientParam
    ? clientTypeSchema.parse(clientParam)
    : provider
      ? clientType(provider.kind)
      : undefined;
  const projectRoot = projectId ? (await getProjectRoot(projectId)).rootPath : undefined;
  const scopeType = scopeTypeParam ? skillScopeTypeSchema.parse(scopeTypeParam) : undefined;
  return skillsService.getCatalog({
    includeNested: queryValue(req, "includeNested") === "true",
    ...(projectId ? { projectId } : {}),
    ...(projectRoot ? { projectRoot } : {}),
    ...(resolvedClient ? { clientType: resolvedClient } : {}),
    ...(providerId ? { providerId } : {}),
    ...(scopeType ? { scopeType } : {}),
    ...(scopeIdParam ? { scopeId: scopeIdParam } : {})
  });
});
app.get("/api/skills/:slug", { preHandler: auth }, async (req, reply) => {
  const slug = routeParam(req, "slug");
  const projectId = queryValue(req, "projectId");
  const providerId = queryValue(req, "providerId");
  const clientParam = queryValue(req, "clientType");
  const projectRoot = projectId ? (await getProjectRoot(projectId)).rootPath : undefined;
  const detail = await skillsService.getSkillDetail(slug, {
    ...(projectId ? { projectId } : {}),
    ...(projectRoot ? { projectRoot } : {}),
    ...(clientParam ? { clientType: clientTypeSchema.parse(clientParam) } : {}),
    ...(providerId ? { providerId } : {})
  });
  if (!detail) return reply.code(404).send({ error: "Skill not found" });
  return detail;
});
app.post("/api/skills", { preHandler: auth }, async (req) => {
  const body = createSkillInputSchema.parse(req.body ?? {});
  return skillsService.createManagedSkill(body);
});
app.put("/api/skills/settings", { preHandler: auth }, async (req) => {
  const body = skillsSettingsSchema.partial().parse(req.body ?? {});
  const next = await skillsService.updateSettings(body);
  return { settings: next };
});
app.put("/api/skills/bindings", { preHandler: auth }, async (req) => {
  const body = skillBindingInputSchema.parse(req.body ?? {});
  return skillsService.setBinding(body);
});
app.post("/api/skills/sync", { preHandler: auth }, async () => {
  await skillsService.syncClientProjections();
  return skillsService.getCatalog();
});
app.post("/api/skills/import/local", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      sourcePath: z.string().trim().min(1).max(4096),
      mode: z.enum(["copy", "link"]).optional(),
      overwrite: z.boolean().optional(),
      clientCompat: skillClientCompatSchema.optional()
    })
    .parse(req.body ?? {});
  return skillsService.importLocalSkills(body);
});
app.post("/api/skills/import/git", { preHandler: auth }, async (req) => {
  const body = importGitSkillsInputSchema.parse(req.body ?? {});
  return skillsService.importGitSkills(body);
});
app.post("/api/skills/:slug/update-git", { preHandler: auth }, async (req) => {
  return skillsService.updateGitSkill(routeParam(req, "slug"));
});
app.put("/api/skills/:slug", { preHandler: auth }, async (req) => {
  const slug = routeParam(req, "slug");
  const body = updateSkillInputSchema.parse(req.body ?? {});
  return skillsService.updateManagedSkill(slug, body);
});
app.delete("/api/skills/:slug", { preHandler: auth }, async (req) => {
  const slug = routeParam(req, "slug");
  return skillsService.deleteManagedSkill(slug);
});
app.get("/api/projects/:id/skills", { preHandler: auth }, async (req) => {
  const { project, rootPath } = await getProjectRoot(routeId(req));
  const selectedProviderId = queryValue(req, "providerId") ?? project.providerId;
  const provider = selectedProviderId ? store.getProvider(selectedProviderId) : undefined;
  if (selectedProviderId && !provider) throw httpError(404, "Provider not found");
  const clientParam = queryValue(req, "clientType");
  const client = clientParam
    ? clientTypeSchema.parse(clientParam)
    : provider?.kind === "claude-code"
      ? "claude-code"
      : "codex";
  const home = provider ? await providerHome(provider) : defaultCodexHome;
  const [projectSkills, providerSkills, catalog] = await Promise.all([
    listProjectSkills(rootPath, client),
    listProviderSkills(home),
    skillsService.getCatalog({
      projectId: project.id,
      projectRoot: rootPath,
      clientType: client,
      ...(selectedProviderId ? { providerId: selectedProviderId } : {})
    })
  ]);
  return {
    project: projectSkills,
    provider: providerSkills,
    catalog: catalog.skills,
    settings: catalog.settings,
    summary: catalog.summary
  };
});
app.get("/api/projects/:id/client-resources", { preHandler: auth }, async (req) => {
  const { project, rootPath } = await getProjectRoot(routeId(req));
  const provider = store.getProvider(queryValue(req, "providerId") ?? project.providerId ?? "");
  if (!provider) throw httpError(404, "Provider not found");
  if (queryValue(req, "commands") === "true") {
    const home = await providerHome(provider);
    return { resources: await listClientCommands(clientType(provider.kind), rootPath, home) };
  }
  if (provider.kind !== "claude-code") return { resources: [] };
  return { resources: await listClaudeResources(rootPath, await providerHome(provider)) };
});
app.get("/api/providers/:id/mcp", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  return {
    servers:
      provider.kind === "claude-code"
        ? claudeMcpList(provider)
        : parseMcpServers(provider.configToml)
  };
});
app.post("/api/providers/:id/mcp", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const body = z
    .object({
      name: z
        .string()
        .trim()
        .min(1)
        .max(40)
        .regex(/^[A-Za-z0-9_-]+$/),
      enabled: z.boolean().optional(),
      command: z.string().trim().max(200).optional(),
      args: z.array(z.string().trim().min(1).max(200)).max(20).optional(),
      url: z.string().trim().max(500).optional(),
      env: z.record(z.string(), z.string()).optional()
    })
    .parse(req.body);
  if (provider.kind === "claude-code") {
    const updated = persistProvider(provider, updateClaudeMcp(provider, body.name, body));
    return { servers: claudeMcpList(updated) };
  }
  const configToml = upsertMcpServer(provider.configToml ?? "", {
    name: body.name,
    enabled: body.enabled !== false,
    command: body.command?.trim() || null,
    args: body.args ?? [],
    url: body.url?.trim() || null,
    env: body.env ?? {},
    extra: {}
  });
  persistProvider(provider, { configToml });
  return { servers: parseMcpServers(configToml) };
});
app.post("/api/providers/:id/mcp/:name/toggle", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const name = routeParam(req, "name");
  const body = z.object({ enabled: z.boolean() }).parse(req.body);
  if (provider.kind === "claude-code") {
    const updated = persistProvider(
      provider,
      updateClaudeMcp(provider, name, { enabled: body.enabled })
    );
    return { servers: claudeMcpList(updated) };
  }
  const configToml = setMcpServerEnabled(provider.configToml ?? "", name, body.enabled);
  persistProvider(provider, { configToml });
  return { servers: parseMcpServers(configToml) };
});
app.delete("/api/providers/:id/mcp/:name", { preHandler: auth }, async (req, reply) => {
  const provider = store.getProvider(routeId(req));
  if (!provider) return reply.code(404).send({ error: "Provider not found" });
  const name = routeParam(req, "name");
  if (provider.kind === "claude-code") {
    const updated = persistProvider(provider, updateClaudeMcp(provider, name, null));
    return { servers: claudeMcpList(updated) };
  }
  const configToml = removeMcpServer(provider.configToml ?? "", name);
  persistProvider(provider, { configToml });
  return { servers: parseMcpServers(configToml) };
});
app.get("/api/projects/:id/operations", { preHandler: auth }, async (req) => {
  await getProjectRoot(routeId(req));
  return store.listOperationEvents(routeId(req)).map(publicOperation);
});
app.post("/api/operations/:id/undo", { preHandler: auth }, async (req, reply) => {
  const event = store.getOperationEvent(routeId(req));
  if (!event) return reply.code(404).send({ error: "Operation not found" });
  const { rootPath } = await getProjectRoot(event.projectId);
  const result = await undoOperation(store, rootPath, event.id);
  recordOperation(store, {
    projectId: event.projectId,
    sessionId: event.sessionId,
    kind: "operation.undo",
    title: `撤销：${event.title}`,
    detail: { operationId: event.id }
  });
  notifyProjectFs(event.projectId, [], true);
  return result;
});
app.get("/api/projects/:id/schedules", { preHandler: auth }, async (req) => {
  await getProjectRoot(routeId(req));
  return store.listScheduledJobs(routeId(req)).map((job) => {
    const session = job.sessionId ? store.getSession(job.sessionId) : undefined;
    return {
      ...job,
      session: session ? { kind: session.kind, clientType: session.clientType } : null,
      enabled: Boolean(job.enabled)
    };
  });
});
app.post("/api/projects/:id/schedules", { preHandler: auth }, async (req) => {
  const projectId = routeId(req);
  await getProjectRoot(projectId);
  const body = z
    .object({
      title: z.string().trim().min(1).max(80),
      prompt: z.string().trim().min(1).max(20_000),
      cadence: z.enum(["interval", "daily"]),
      intervalMinutes: z
        .number()
        .int()
        .min(5)
        .max(24 * 60)
        .optional(),
      dailyAt: z
        .string()
        .regex(/^\d{1,2}:\d{2}$/)
        .optional(),
      sessionId: z.string().min(1).optional(),
      enabled: z.boolean().optional()
    })
    .parse(req.body);
  const job = store.upsertScheduledJob({
    projectId,
    sessionId: body.sessionId ?? null,
    title: body.title,
    prompt: body.prompt,
    cadence: body.cadence,
    intervalMinutes: body.intervalMinutes ?? null,
    dailyAt: body.dailyAt ?? null,
    enabled: body.enabled,
    nextRunAt: nextRunAt({
      cadence: body.cadence,
      intervalMinutes: body.intervalMinutes,
      dailyAt: body.dailyAt
    })
  });
  return { ...job, enabled: Boolean(job.enabled) };
});
app.put("/api/schedules/:id", { preHandler: auth }, async (req, reply) => {
  const existing = store.getScheduledJob(routeId(req));
  if (!existing) return reply.code(404).send({ error: "Schedule not found" });
  const body = z
    .object({
      title: z.string().trim().min(1).max(80),
      prompt: z.string().trim().min(1).max(20_000),
      cadence: z.enum(["interval", "daily"]),
      intervalMinutes: z
        .number()
        .int()
        .min(5)
        .max(24 * 60)
        .optional(),
      dailyAt: z
        .string()
        .regex(/^\d{1,2}:\d{2}$/)
        .optional(),
      sessionId: z.string().min(1).nullable().optional(),
      enabled: z.boolean().optional()
    })
    .parse(req.body);
  const job = store.upsertScheduledJob({
    id: existing.id,
    projectId: existing.projectId,
    sessionId: body.sessionId === undefined ? existing.sessionId : body.sessionId,
    title: body.title,
    prompt: body.prompt,
    cadence: body.cadence,
    intervalMinutes: body.intervalMinutes ?? null,
    dailyAt: body.dailyAt ?? null,
    enabled: body.enabled,
    nextRunAt: nextRunAt({
      cadence: body.cadence,
      intervalMinutes: body.intervalMinutes,
      dailyAt: body.dailyAt
    })
  });
  return { ...job, enabled: Boolean(job.enabled) };
});
app.delete("/api/schedules/:id", { preHandler: auth }, async (req, reply) => {
  if (!store.deleteScheduledJob(routeId(req)))
    return reply.code(404).send({ error: "Schedule not found" });
  return { ok: true };
});
app.post("/api/runs/:sessionId/cancel", { preHandler: auth }, async (req, reply) => {
  const sessionId = routeParam(req, "sessionId");
  if (!store.getSession(sessionId)) return reply.code(404).send({ error: "Session not found" });
  const { runId } = z.object({ runId: z.string().min(1).optional() }).parse(req.body ?? {});
  return { ok: runs.cancel(sessionId, runId) };
});
app.get("/api/projects/:id/terminals", { preHandler: auth }, async (req, reply) => {
  const projectId = routeId(req);
  if (!store.getProject(projectId)) return reply.code(404).send({ error: "Project not found" });
  return { host: terminalHostLabel(), items: terminals.list(projectId) };
});
app.post("/api/projects/:id/terminals", { preHandler: auth }, async (req, reply) => {
  const projectId = routeId(req);
  const { project, rootPath } = await getProjectRoot(projectId);
  const input = z
    .object({
      cwd: z.string().trim().min(1).optional(),
      name: z.string().trim().min(1).max(80).optional(),
      cols: z.number().int().min(20).max(400).optional(),
      rows: z.number().int().min(5).max(200).optional()
    })
    .parse(req.body ?? {});
  try {
    const cwd = input.cwd ? (await resolveProjectDirectory(path.resolve(rootPath,input.cwd))).realPath : rootPath;
    const relative = path.relative(rootPath,cwd);
    if (relative === ".." || relative.startsWith(".."+path.sep) || path.isAbsolute(relative)) return reply.code(400).send({error:"终端目录必须在工程内"});
    return terminals.create({
      projectId,
      projectName: project.name,
      cwd,
      ...(input.name ? { name: input.name } : {}),
      ...(input.cols ? { cols: input.cols } : {}),
      ...(input.rows ? { rows: input.rows } : {})
    });
  } catch (error) {
    return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
  }
});
app.post("/api/terminals/:id/input", {preHandler:auth}, async (req,reply)=>{
  const {data}=z.object({data:z.string().max(65536)}).parse(req.body);
  if (!terminals.input(routeId(req),data)) return reply.code(404).send({error:"Terminal not found"});
  return {ok:true};
});
app.patch("/api/terminals/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
  const terminal = terminals.rename(id, name);
  return terminal ?? reply.code(404).send({ error: "Terminal not found" });
});
app.delete("/api/terminals/:id", { preHandler: auth }, async (req, reply) => {
  const deleted = terminals.close(routeId(req));
  if (!deleted) return reply.code(404).send({ error: "Terminal not found" });
  return { ok: true };
});
app.get("/api/terminal-processes", { preHandler: auth }, async () => {
  const ordinaryList = terminals.list();
  const chatList = terminalChats.list();
  const projectMap = new Map(store.listProjects().map((project) => [project.id, project.name]));
  const profileMap = new Map(
    store.listTerminalProfiles().map((profile) => [profile.id, profile.name])
  );
  const activePids: number[] = [];
  for (const item of ordinaryList) {
    if (item.status === "running" && item.pid) activePids.push(item.pid);
  }
  for (const item of chatList) {
    if ((item.state === "running" || item.state === "provisioning") && item.pid) {
      activePids.push(item.pid);
    }
  }
  const metrics = await collectProcessTreeMetrics(activePids);

  const items = [
    ...ordinaryList.map((item) => {
      const running = item.status === "running";
      const metric = running && item.pid ? metrics.get(item.pid) : undefined;
      return {
        id: item.id,
        kind: "terminal" as const,
        projectId: item.projectId,
        projectName: projectMap.get(item.projectId) ?? item.projectName,
        sessionId: null as string | null,
        title: item.name,
        command: item.shell,
        cwd: item.cwd,
        status: item.status,
        running,
        pid: running ? item.pid : null,
        subscriberCount: item.subscriberCount,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        rssBytes: metric?.rssBytes ?? 0,
        cpuPercent: metric?.cpuPercent ?? 0,
        processCount: metric?.processCount ?? (running && item.pid ? 1 : 0),
        restartPolicy: null as "manual" | "on-unexpected-exit" | null
      };
    }),
    ...chatList.map((item) => {
      const running = item.state === "running" || item.state === "provisioning";
      const metric = running && item.pid ? metrics.get(item.pid) : undefined;
      const commandLabel = item.command.trim() || profileMap.get(item.profileId) || "Shell";
      return {
        id: item.id,
        kind: "terminal-chat" as const,
        projectId: item.projectId,
        projectName: projectMap.get(item.projectId) ?? "未知工程",
        sessionId: item.sessionId,
        title: item.title,
        command: commandLabel,
        cwd: item.cwd,
        status: item.state,
        running,
        pid: running ? item.pid : null,
        subscriberCount: item.subscriberCount,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        rssBytes: metric?.rssBytes ?? 0,
        cpuPercent: metric?.cpuPercent ?? 0,
        processCount: metric?.processCount ?? (running && item.pid ? 1 : 0),
        restartPolicy: item.restartPolicy
      };
    })
  ].sort((left, right) => {
    if (left.running !== right.running) return left.running ? -1 : 1;
    if (right.rssBytes !== left.rssBytes) return right.rssBytes - left.rssBytes;
    return right.updatedAt - left.updatedAt;
  });

  const runningItems = items.filter((item) => item.running);
  return {
    collectedAt: Date.now(),
    summary: {
      total: items.length,
      running: runningItems.length,
      idleRunning: runningItems.filter((item) => item.subscriberCount === 0).length,
      inactive: items.length - runningItems.length,
      totalRssBytes: runningItems.reduce((sum, item) => sum + item.rssBytes, 0),
      totalCpuPercent:
        Math.round(runningItems.reduce((sum, item) => sum + item.cpuPercent, 0) * 10) / 10
    },
    items
  };
});
app.post("/api/terminal-processes/cleanup", { preHandler: auth }, async (req) => {
  const { scope } = z
    .object({ scope: z.enum(["idle", "running", "inactive"]) })
    .parse(req.body ?? {});
  let closedTerminals = 0;
  let stoppedTerminalChats = 0;
  let removedTerminalChats = 0;

  for (const item of terminals.list()) {
    const running = item.status === "running";
    if (
      (scope === "idle" && running && item.subscriberCount === 0) ||
      (scope === "running" && running) ||
      (scope === "inactive" && !running)
    ) {
      if (terminals.close(item.id)) closedTerminals += 1;
    }
  }

  for (const item of terminalChats.list()) {
    const running = item.state === "running" || item.state === "provisioning";
    if ((scope === "idle" && running && item.subscriberCount === 0) || (scope === "running" && running)) {
      if (terminalChats.stop(item.id)) stoppedTerminalChats += 1;
    } else if (scope === "inactive" && !running) {
      terminalChats.remove(item.id);
      if (store.getSession(item.sessionId)) store.deleteSession(item.sessionId);
      removedTerminalChats += 1;
    }
  }

  return {
    ok: true,
    scope,
    closedTerminals,
    stoppedTerminalChats,
    removedTerminalChats,
    affected: closedTerminals + stoppedTerminalChats + removedTerminalChats
  };
});
app.get("/api/terminal-profiles", { preHandler: auth }, async () => ({
  profiles: store.listTerminalProfiles()
}));
app.post("/api/terminal-profiles", { preHandler: auth }, async (req) => {
  const body = z
    .object({
      name: z.string().trim().min(1).max(80),
      command: z.string().max(4000).default("")
    })
    .parse(req.body ?? {});
  return store.upsertTerminalProfile({
    name: body.name,
    command: body.command.trim()
  });
});
app.put("/api/terminal-profiles/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  if (!store.getTerminalProfile(id))
    return reply.code(404).send({ error: "Terminal profile not found" });
  const body = z
    .object({
      name: z.string().trim().min(1).max(80),
      command: z.string().max(4000).default("")
    })
    .parse(req.body ?? {});
  return store.upsertTerminalProfile({
    id,
    name: body.name,
    command: body.command.trim()
  });
});
app.delete("/api/terminal-profiles/:id", { preHandler: auth }, async (req, reply) => {
  if (!store.deleteTerminalProfile(routeId(req)))
    return reply.code(404).send({ error: "Terminal profile not found" });
  return { ok: true };
});
app.get("/api/projects/:id/terminal-sessions", { preHandler: auth }, async (req, reply) => {
  const projectId = routeId(req);
  if (!store.getProject(projectId)) return reply.code(404).send({ error: "Project not found" });
  return { items: terminalChats.list(projectId) };
});
app.post("/api/projects/:id/terminal-sessions", { preHandler: auth }, async (req, reply) => {
  const projectId = routeId(req);
  const { rootPath } = await getProjectRoot(projectId);
  const body = z
    .object({
      title: z.string().trim().max(120).optional(),
      profileId: z.string().min(1).default("shell"),
      restartPolicy: z.enum(["manual", "on-unexpected-exit"]).default("manual")
    })
    .parse(req.body ?? {});
  const profile = store.getTerminalProfile(body.profileId);
  if (!profile) return reply.code(400).send({ error: "不支持的终端 profile" });
  const existingTitles = store.listTerminalSessions(projectId).map((item) => item.title);
  const title = body.title?.trim() || nextNumberedTitle(existingTitles, profile.name);
  const session = store.createSession({ projectId, title, kind: "terminal-chat" });
  try {
    const terminal = terminalChats.create({
      projectId,
      sessionId: session.id,
      title: session.title,
      cwd: rootPath,
      profileId: body.profileId,
      restartPolicy: body.restartPolicy
    });
    return { session, terminal };
  } catch (error) {
    const created = store.getTerminalSessionBySession(session.id);
    if (created) terminalChats.remove(created.id);
    store.deleteSession(session.id);
    return reply.code(400).send({ error: error instanceof Error ? error.message : String(error) });
  }
});
app.get("/api/terminal-sessions/:id", { preHandler: auth }, async (req, reply) => {
  const terminal = terminalChats.get(routeId(req));
  return terminal ?? reply.code(404).send({ error: "Terminal session not found" });
});
app.put("/api/terminal-sessions/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const body = z
    .object({
      title: z.string().trim().min(1).max(120).optional(),
      restartPolicy: z.enum(["manual", "on-unexpected-exit"]).optional()
    })
    .refine(
      (value) => value.title !== undefined || value.restartPolicy !== undefined,
      "No changes provided"
    )
    .parse(req.body ?? {});
  const patch: { title?: string; restartPolicy?: "manual" | "on-unexpected-exit" } = {};
  if (body.title !== undefined) patch.title = body.title;
  if (body.restartPolicy !== undefined) patch.restartPolicy = body.restartPolicy;
  const terminal = terminalChats.configure(id, patch);
  return terminal ? { terminal } : reply.code(404).send({ error: "Terminal session not found" });
});
app.post("/api/terminal-sessions/:id/restart", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  if (!terminalChats.restart(id))
    return reply.code(404).send({ error: "Terminal session not found" });
  return { ok: true, terminal: terminalChats.get(id) };
});
app.post("/api/terminal-sessions/:id/stop", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  if (!terminalChats.stop(id)) return reply.code(404).send({ error: "Terminal session not found" });
  return { ok: true, terminal: terminalChats.get(id) };
});
app.delete("/api/terminal-sessions/:id", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  const existing = terminalChats.get(id);
  if (!existing) return reply.code(404).send({ error: "Terminal session not found" });
  terminalChats.remove(id);
  if (store.getSession(existing.sessionId)) store.deleteSession(existing.sessionId);
  return { ok: true };
});
app.get("/api/terminal-sessions/:id/history", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  if (!terminalChats.get(id)) return reply.code(404).send({ error: "Terminal session not found" });
  const query = z
    .object({
      afterSeq: z.coerce.number().int().min(0).default(0),
      beforeSeq: z.coerce.number().int().min(1).optional(),
      limit: z.coerce.number().int().min(1).max(20000).default(5000)
    })
    .parse(req.query ?? {});
  return {
    items:
      query.beforeSeq === undefined
        ? store.listTerminalEvents(id, query.afterSeq, query.limit)
        : store.listTerminalEventsBefore(id, query.beforeSeq, query.limit)
  };
});
app.get("/api/terminal-sessions/:id/transcript", { preHandler: auth }, async (req, reply) => {
  const id = routeId(req);
  if (!terminalChats.get(id)) return reply.code(404).send({ error: "Terminal session not found" });
  const query = z
    .object({
      q: z.string().trim().min(1).max(200),
      limit: z.coerce.number().int().min(1).max(500).default(100)
    })
    .parse(req.query ?? {});
  return { items: store.searchTerminalEvents(id, query.q, query.limit) };
});
app.addHook("onResponse", (req, reply, done) => {
  if (
    req.method === "GET" ||
    req.method === "HEAD" ||
    req.method === "OPTIONS" ||
    reply.statusCode < 200 ||
    reply.statusCode >= 300
  ) {
    done();
    return;
  }
  const route = req.routeOptions?.url ?? "";
  const params = (req.params ?? {}) as Record<string, string | undefined>;
  if (
    route.startsWith("/api/projects/:id/git/") &&
    route !== "/api/projects/:id/git/suggest-message" &&
    route !== "/api/projects/:id/git/blame"
  ) {
    if (params.id) gitWatcher.notifyProject(params.id, true);
  } else if (route.startsWith("/api/providers")) {
    realtimeHub.broadcastGlobal({ type: "providers.changed" });
  } else if (route.startsWith("/api/settings")) {
    realtimeHub.broadcastGlobal({ type: "settings.changed" });
  } else if (
    route === "/api/projects" ||
    route === "/api/projects/:id" ||
    route.startsWith("/api/project-groups")
  ) {
    realtimeHub.broadcastGlobal({ type: "projects.changed" });
  } else if (route === "/api/projects/:id/sessions") {
    realtimeHub.broadcastGlobal({
      type: "sessions.changed",
      ...(params.id ? { projectId: params.id } : {})
    });
  } else if (route.startsWith("/api/sessions")) {
    realtimeHub.broadcastGlobal({
      type: "sessions.changed",
      ...(params.id ? { sessionId: params.id } : {})
    });
    if (route.endsWith("/clear-runs") || route.endsWith("/rewind")) {
      realtimeHub.broadcastGlobal({
        type: "runs.changed",
        ...(params.id ? { sessionId: params.id } : {})
      });
    }
  } else if (route.startsWith("/api/runs/")) {
    realtimeHub.broadcastGlobal({
      type: "runs.changed",
      ...(params.id ? { sessionId: params.id } : {})
    });
  } else if (route.startsWith("/api/projects/:id/tasks") || route.startsWith("/api/tasks")) {
    realtimeHub.broadcastGlobal({
      type: "tasks.changed",
      ...(route.startsWith("/api/projects/:id/") && params.id ? { projectId: params.id } : {})
    });
  } else if (
    route.startsWith("/api/projects/:id/schedules") ||
    route.startsWith("/api/schedules")
  ) {
    realtimeHub.broadcastGlobal({
      type: "schedules.changed",
      ...(route.startsWith("/api/projects/:id/") && params.id ? { projectId: params.id } : {})
    });
  } else if (route === "/api/terminal-processes/cleanup") {
    realtimeHub.broadcastGlobal({
      type: "terminals.changed",
      payload: { reason: "cleanup" }
    });
    realtimeHub.broadcastGlobal({
      type: "sessions.changed",
      payload: { reason: "terminal-cleanup" }
    });
  }
  done();
});

app.get("/api/ws", { websocket: true, preValidation: auth }, (socket) => {
  const unregisterRealtime = realtimeHub.register(socket);
  const unsubscribeHostMetrics = hostMetrics.subscribe((payload) => {
    if (socket.readyState !== socket.OPEN) return;
    try {
      socket.send(JSON.stringify({ type: "host.metrics", payload }));
    } catch {
      // Socket closed mid-send; close handler cleans up subscription.
    }
  });
  const sendError = (error: unknown, clientId?: string, sessionId?: string) => {
    if (socket.readyState !== socket.OPEN) return;
    socket.send(
      JSON.stringify({
        type: "server.error",
        ...(sessionId ? { sessionId } : {}),
        payload: {
          message: error instanceof Error ? error.message : String(error),
          ...(clientId ? { clientId } : {})
        }
      })
    );
  };
  socket.on("message", (data: unknown) => {
    try {
      const command = wsCommandSchema.parse(JSON.parse(String(data)));
      if (command.type === "project.subscribe") {
        realtimeHub.subscribeProject(command.projectId, socket);
        void gitWatcher.subscribe(command.projectId, socket, command.repository);
        return;
      }
      if (command.type === "project.unsubscribe") {
        realtimeHub.unsubscribeProject(command.projectId, socket);
        gitWatcher.unsubscribeProject(command.projectId, socket);
        return;
      }
      void runs
        .handle(command, socket)
        .catch((error) =>
          sendError(
            error,
            command.type === "turn.enqueue" || command.type === "turn.steer"
              ? command.clientId
              : command.type === "queue.steer"
                ? command.queueId
                : undefined,
            command.sessionId
          )
        );
    } catch (error) {
      sendError(error);
    }
  });
  socket.on("close", () => {
    unsubscribeHostMetrics();
    unregisterRealtime();
    gitWatcher.unsubscribeSocket(socket);
    runs.unsubscribeSocket(socket);
  });
});
const terminalCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("terminal.subscribe"),
    terminalId: z.string().min(1),
    lastSeq: z.number().int().min(0).optional()
  }),
  z.object({
    type: z.literal("terminal.input"),
    terminalId: z.string().min(1),
    data: z.string().max(256 * 1024)
  }),
  z.object({
    type: z.literal("terminal.resize"),
    terminalId: z.string().min(1),
    cols: z.number().int().min(20).max(400),
    rows: z.number().int().min(5).max(200)
  })
]);
const terminalChatCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("terminal.subscribe"),
    terminalId: z.string().min(1),
    lastSeq: z.number().int().min(0).optional()
  }),
  z.object({
    type: z.literal("terminal.input"),
    terminalId: z.string().min(1),
    data: z.string().max(256 * 1024)
  }),
  z.object({
    type: z.literal("terminal.resize"),
    terminalId: z.string().min(1),
    cols: z.number().int().min(20).max(400),
    rows: z.number().int().min(5).max(200)
  })
]);
app.get("/api/terminal/ws", { websocket: true, preValidation: auth }, (socket) => {
  const sendError = (error: unknown) => {
    if (socket.readyState !== socket.OPEN) return;
    socket.send(
      JSON.stringify({
        type: "terminal.error",
        payload: { message: error instanceof Error ? error.message : String(error) }
      })
    );
  };
  socket.on("message", (data: unknown) => {
    try {
      const command = terminalCommandSchema.parse(JSON.parse(String(data)));
      if (command.type === "terminal.subscribe") {
        terminals.subscribe(command.terminalId, socket, command.lastSeq);
      } else if (command.type === "terminal.input") {
        if (!terminals.input(command.terminalId, command.data))
          throw new Error("Terminal is no longer running");
      } else if (!terminals.resize(command.terminalId, command.cols, command.rows)) {
        throw new Error("Terminal is no longer running");
      }
    } catch (error) {
      sendError(error);
    }
  });
  socket.on("close", () => terminals.unsubscribeSocket(socket));
});
app.get("/api/terminal-chat/ws", { websocket: true, preValidation: auth }, (socket) => {
  const sendError = (error: unknown) => {
    if (socket.readyState === socket.OPEN)
      socket.send(
        JSON.stringify({
          type: "terminal.error",
          payload: { message: error instanceof Error ? error.message : String(error) }
        })
      );
  };
  socket.on("message", (data: unknown) => {
    try {
      const command = terminalChatCommandSchema.parse(JSON.parse(String(data)));
      if (command.type === "terminal.subscribe")
        terminalChats.subscribe(command.terminalId, socket, command.lastSeq ?? 0);
      else if (command.type === "terminal.input") {
        if (!terminalChats.input(command.terminalId, command.data))
          throw new Error("Terminal session is not running");
      } else if (!terminalChats.resize(command.terminalId, command.cols, command.rows))
        throw new Error("Terminal session is not running");
    } catch (error) {
      sendError(error);
    }
  });
  socket.on("close", () => terminalChats.unsubscribeSocket(socket));
});
const desktopResizeBodySchema = z
  .object({
    width: z.number().int().min(640).max(3840).optional(),
    height: z.number().int().min(480).max(2160).optional(),
    resolution: z.string().trim().min(3).max(24).optional()
  })
  .optional();
app.get("/api/desktop/status", { preHandler: auth }, async () => {
  return await desktop.getStatus(true);
});
app.post("/api/desktop/start", { preHandler: auth }, async (req) => {
  const body = desktopResizeBodySchema.parse(req.body);
  const currentSettings = store.getSettings(defaultSettings);
  try {
    return await desktop.start({
      resolution: body?.resolution ?? (!body?.width && !body?.height ? currentSettings.desktopResolution : undefined),
      ...(body?.width ? { width: body.width } : {}),
      ...(body?.height ? { height: body.height } : {})
    });
  } catch (error) {
    throw httpError(400, error instanceof Error ? error.message : String(error));
  }
});
app.post("/api/desktop/stop", { preHandler: auth }, async () => {
  return await desktop.stop();
});
app.post("/api/desktop/restart", { preHandler: auth }, async (req) => {
  const body = desktopResizeBodySchema.parse(req.body);
  try {
    return await desktop.restart(body);
  } catch (error) {
    throw httpError(400, error instanceof Error ? error.message : String(error));
  }
});
app.post("/api/desktop/browser", { preHandler: auth }, async (req) => {
  try {
    const body = z
      .object({
        url: z.string().trim().max(2000).optional(),
        proxyServer: z.string().trim().max(512).nullish()
      })
      .optional()
      .parse(req.body);
    return await desktop.launchBrowser(body?.url, body?.proxyServer);
  } catch (error) {
    throw httpError(400, error instanceof Error ? error.message : String(error));
  }
});
app.post("/api/desktop/terminal", { preHandler: auth }, async (req) => {
  const body = z.object({ projectId: z.string().min(1).optional() }).optional().parse(req.body);
  let cwd: string | undefined;
  if (body?.projectId) {
    try {
      cwd = (await getProjectRoot(body.projectId)).rootPath;
    } catch {
      cwd = undefined;
    }
  }
  try {
    return await desktop.launchTerminal(cwd);
  } catch (error) {
    throw httpError(400, error instanceof Error ? error.message : String(error));
  }
});
app.get("/api/desktop/ws", { websocket: true, preValidation: auth }, (socket) => {
  const target = desktop.getVncTarget();
  if (!target) {
    socket.close(1013, "Virtual desktop is not running");
    return;
  }
  const releaseViewer = desktop.registerViewer();
  bridgeVncWebSocket(socket, target.port, {
    onClose: releaseViewer,
    onError: (error) => app.log.warn({ err: error }, "desktop VNC bridge error")
  });
});

  const getTelemetrySnapshot = async (): Promise<NodeTelemetrySnapshot> => {
    const [hostInfo, desktopStatus] = await Promise.all([
      hostMetrics.getHostInfo(),
      desktop.getStatus(false)
    ]);
    const activeRuns = runs.listActiveRuns();
    const approvalStats = store.approvalStats();
    const pendingApprovalItems = store.listApprovals({ status: "pending", limit: 10 });
    const activeTerminals =
      terminals.list().filter((item) => item.status === "running").length +
      terminalChats
        .list()
        .filter((item) => item.state === "running" || item.state === "provisioning").length;

    return {
      timestamp: Date.now(),
      version: currentAppVersion(),
      platform: process.platform,
      arch: process.arch,
      capabilities: {
        codex: true,
        claude: true,
        desktop: desktopStatus.available,
        serverPlugins: process.env.CODEX_OMNI_ALLOW_SERVER_PLUGINS !== "false"
      },
      cpuPercent: hostInfo.cpu.usage,
      memUsedBytes: hostInfo.memory.used,
      memTotalBytes: hostInfo.memory.total,
      diskFreeBytes: hostInfo.storage.free,
      diskTotalBytes: hostInfo.storage.total,
      projects: store.listProjects().length,
      activeRuns: activeRuns.length,
      pendingApprovals: approvalStats.pending,
      activeTerminals,
      desktopRunning: desktopStatus.status === "running",
      highlights: {
        pendingApprovals: pendingApprovalItems.map((item) => ({
          id: item.id,
          projectId: item.projectId,
          projectName: item.projectName,
          sessionId: item.sessionId,
          sessionTitle: item.sessionTitle,
          tool: item.tool,
          command: item.command,
          createdAt: item.createdAt
        })),
        activeSessions: activeRuns.slice(0, 10).map((run) => ({
          id: run.id,
          projectId: run.projectId,
          projectName: run.projectName,
          sessionId: run.sessionId,
          title: run.sessionTitle,
          clientType: run.clientType,
          startedAt: run.startedAt
        }))
      }
    };
  };

  const socketPath = options.socketPath?.trim() || undefined;
  app.addHook("onClose", async () => {
    stopScheduledJobs();
    unsubscribeDesktopStatus();
    unsubscribeUpdateCheck();
    gitWatcher.shutdown();
    hostMetrics.stop();
    await updateCheck.stop();
    await desktop.shutdown();
    runs.shutdown();
    terminals.shutdown();
    terminalChats.shutdown();
    store.db.close();
    if (socketPath) {
      await unlink(socketPath).catch(() => undefined);
    }
  });

  let currentListenTarget: ListenTarget | null = null;
  const getListenTarget = (): ListenTarget | null =>
    currentListenTarget ? { ...currentListenTarget } : null;

  const ctx: NodeServerContext = {
    app,
    store,
    dataPath,
    dataDir,
    auth,
    realtimeHub,
    runs,
    terminals,
    terminalChats,
    desktop,
    hostMetrics,
    updateCheck,
    localNodeEnabled,
    localTunnelAuthSecret,
    getListenTarget,
    getTelemetrySnapshot
  };

  if (options.registerExtraRoutes) {
    await options.registerExtraRoutes(ctx);
  }

  const resolvedStaticDir =
    options.staticDir === null
      ? null
      : options.staticDir !== undefined
        ? options.staticDir || null
        : resolveStaticDir() || null;
  if (resolvedStaticDir) {
    await registerStaticFiles(app, resolvedStaticDir);
  }

  const startBackgroundServices = () => {
    if (enableHostMetrics) hostMetrics.start();
    if (enableUpdateCheck) updateCheck.start();
    if (enableDesktopAutoStart) {
      const bootSettings = store.getSettings(defaultSettings);
      if (bootSettings.desktopAutoStart || process.env.CODEX_OMNI_DESKTOP_AUTOSTART === "1") {
        void desktop
          .start({ resolution: bootSettings.desktopResolution })
          .catch((error) => app.log.warn({ err: error }, "virtual desktop auto-start skipped"));
      }
    }
  };

  let closePromise: Promise<void> | null = null;
  const close = () => {
    if (!closePromise) {
      closePromise = app.close().then(() => undefined);
    }
    return closePromise;
  };

  const listen = async (): Promise<{
    url: string;
    host?: string;
    port?: number;
    socketPath?: string;
  }> => {
    if (socketPath) {
      await mkdir(path.dirname(socketPath), { recursive: true });
      await unlink(socketPath).catch(() => undefined);
      await app.listen({ path: socketPath });
      currentListenTarget = { socketPath };
      startBackgroundServices();
      return { url: `unix://${socketPath}`, socketPath };
    }
    const host = options.host ?? process.env.CODEX_OMNI_HOST ?? "127.0.0.1";
    const port = options.port ?? Number(process.env.CODEX_OMNI_PORT ?? 8790);
    await app.listen({ host, port });
    const addr = app.server.address();
    const actualPort = typeof addr === "object" && addr ? addr.port : port;
    const loopbackHost =
      host === "0.0.0.0" || host === "" ? "127.0.0.1" : host === "::" ? "::1" : host;
    currentListenTarget = { host: loopbackHost, port: actualPort };
    startBackgroundServices();
    return { url: `http://${host}:${actualPort}`, host, port: actualPort };
  };

  return {
    ...ctx,
    listen,
    close
  };
}
