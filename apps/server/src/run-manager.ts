import { RuntimeRouter } from "./runtime-router.js";
import { clientRuntimeHome, ensureClientHome } from "./client-home.js";
import { runtimeHistoryContext, selectSessionProvider } from "./session-runtime.js";
import { nanoid } from "nanoid";
import {
  INCOMPLETE_TURN_MESSAGE,
  sanitizeCodexAttachments,
  terminateRecordedWorker,
  withNativeFork,
  withNativeRewind,
  type WorkerRuntimeInfo
} from "@codex-omni/codex-runtime";
import {
  isPlaceholderSessionTitle,
  titleFromFirstMessage,
  type QueuedTurnRow,
  type RunRow,
  type RunStatus,
  type Store
} from "@codex-omni/db";
import {
  applyTextPatch,
  clientName,
  clientType,
  codexReasoningEffortSchema,
  compactStreamEvent,
  defaultFailureRetrySettings,
  firstUsefulFailureMessage,
  isGenericCodexExecError,
  parseCodexCommand,
  sanitizeCodexExecError,
  turnOptionsSchema,
  truncateToolText,
  type BridgeEvent,
  type BridgeRequest,
  type ClientType,
  type CodexReasoningEffort,
  type RunCommand,
  type TurnAttachment
} from "@codex-omni/protocol";
import { captureGitCheckpoint } from "./project-git.js";
import { checkCodexTurnCommand } from "./client-commands.js";
import { backfillSessionRolloutTools, rolloutToolPayload } from "./session-rollout.js";
import { mergeToolPayload } from "./tool-payload.js";
import { sessionAgents } from "./session-agents.js";
import { applyPlanMode, applyProjectRules } from "./workspace-loop.js";
import { buildForkContext, FORK_CONTEXT_MESSAGE_LIMIT } from "./session-context.js";
import {
  continuationRetryDirective,
  incompleteTurnReason,
  MAX_CONTINUATION_ATTEMPTS,
  MAX_CONTINUATION_NO_PROGRESS,
  type ContinuationRetryReason
} from "./turn-completion.js";
import {
  FAILURE_RETRY_USER_MESSAGE,
  failureRetryBaseDelayMs,
  failureRetryDelayMs,
  failureRetryExhaustedNotice,
  failureRetryLimit,
  failureRetryMaxDelayMs,
  failureRetryingNotice,
  isRetryableTurnFailure
} from "./failure-retry.js";
import {
  isThreadGoalLocked,
  pauseThreadGoal,
  readThreadGoal,
  threadGoalNotice,
  type ThreadGoal
} from "./thread-goal.js";
import type { SkillsService } from "./skills-service.js";

type WebSocket = {
  readyState: number;
  OPEN: number;
  send(data: string): void;
  bufferedAmount?: number;
};

// A slow/background browser must not accumulate an unbounded ws send queue.
// Stream deltas are recoverable from the persisted session snapshot, so they
// can be skipped when the socket is already backed up.
const MAX_SOCKET_BUFFERED_BYTES = 2 * 1024 * 1024;
const MAX_STREAM_EVENT_BYTES = 256 * 1024;
const DELTA_PERSIST_INTERVAL_MS = 300;

const isDroppableStreamEvent = (type: string) =>
  type === "assistant.delta" || type === "reasoning.delta" || type === "tool.output";

function normalizeReasoningEffort(value: unknown): CodexReasoningEffort | undefined {
  const parsed = codexReasoningEffortSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

const runtimeDefaults = {
  claude: {} as NonNullable<BridgeRequest["claude"]>,
  reasoningEffort: "" as "" | CodexReasoningEffort,
  sandbox: "workspace-write" as const,
  approvalPolicy: "on-request" as const,
  networkAccessEnabled: true,
  continuationEnabled: true,
  continuationTriggers: ["继续", "继续完成", "继续排查", "继续处理", "接着做", "接着完成"],
  continuationDirective:
    "这是一个继续执行请求。不要只回复计划、进度说明或“我先检查”。请立即调用必要的工具读取当前文件/截图并实际完成未完成的工作；只有完成修改和验证后才结束本轮。",
  ...defaultFailureRetrySettings
};

function isContinuationRequest(message: string, triggers: unknown) {
  const normalized = message.trim();
  if (!normalized || !Array.isArray(triggers)) return false;
  return triggers.some((trigger) => typeof trigger === "string" && trigger.trim() === normalized);
}

const continuationIgnoredTools = new Set([
  "runtime_error",
  "context_compacted",
  "client_capabilities",
  "update_plan",
  "todo_list"
]);

function eventToolName(payload: unknown) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return "";
  const tool = (payload as Record<string, unknown>).tool;
  return typeof tool === "string" ? tool : "";
}

function isContinuationExecutionEvent(event: { type: string; payload?: unknown }) {
  if (event.type === "file.change") return true;
  if (event.type !== "tool.started" && event.type !== "tool.output") return false;
  const tool = eventToolName(event.payload);
  return Boolean(tool) && !continuationIgnoredTools.has(tool);
}

function queuedAttachments(options: Record<string, any>): TurnAttachment[] {
  return turnOptionsSchema.shape.attachments.parse(options.attachments) ?? [];
}

type TurnStartCommand = Extract<RunCommand, { type: "turn.start" | "run.retry" }> & {
  continuationRetry?: boolean;
  continuationRetryReason?: ContinuationRetryReason;
  continuationRetryAttempt?: number;
  continuationNoProgressCount?: number;
  displayMessage?: string;
  failureRetry?: boolean;
  failureRetryAttempt?: number;
  failureRetryReason?: string;
};
type EnqueueCommand = Extract<RunCommand, { type: "turn.enqueue" }>;
type SteerCommand = Extract<RunCommand, { type: "turn.steer" }>;
type ClientEvent = {
  type: string;
  sessionId: string;
  requestId?: string;
  seq?: number;
  payload?: unknown;
};
type ActiveRun = {
  runId: string;
  codexCommand?: BridgeRequest["codexCommand"];
  sessionId: string;
  startedAt: number;
  timeout: NodeJS.Timeout;
};
type PendingDeltaMessage = {
  key: string;
  sessionId: string;
  providerId: string;
  role: "assistant" | "reasoning";
  eventType: "assistant.delta" | "reasoning.delta";
  itemId: string;
  content: string;
  payload: Record<string, any>;
  messageId: string | undefined;
  createdAt: number;
  updatedAt: number;
  dirty: boolean;
  lastFlushedAt: number;
  timer: NodeJS.Timeout | null;
};

const runLabels: Record<RunStatus, string> = {
  running: "任务进行中",
  completed: "任务已完成",
  failed: "任务异常中断",
  cancelled: "已手动终止",
  interrupted: "任务未完成（已中断）"
};

function failureMessageFromRunEvents(store: Store, requestId: string) {
  const messages: unknown[] = [];
  for (const event of store.listRunEvents(requestId, -1, 2000)) {
    try {
      const parsed = JSON.parse(event.eventJson) as {
        type?: string;
        payload?: Record<string, unknown>;
      };
      const payload = parsed.payload ?? {};
      if (parsed.type === "run.failed" || parsed.type === "run.reconnecting") {
        messages.push(payload.message, payload.reason);
      } else if (parsed.type === "tool.output" && payload.tool === "runtime_error") {
        messages.push(payload.error, payload.message);
      }
    } catch {
      // Ignore malformed run events when recovering a readable failure reason.
    }
  }
  return firstUsefulFailureMessage(...messages.reverse());
}

const parseJson = <T>(value: string | null | undefined, fallback: T): T => {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
};

function resolveFailureMessage(
  store: Store,
  requestId: string,
  incoming: unknown,
  previous?: string | null
) {
  const run = store.getRun(requestId);
  const reconnecting = parseJson<Record<string, unknown>>(run?.reconnectingJson, {});
  const message = sanitizeCodexExecError(
    incoming,
    firstUsefulFailureMessage(
      previous,
      reconnecting.reason,
      reconnecting.message,
      failureMessageFromRunEvents(store, requestId)
    )
  );
  const provider = run?.providerId ? store.getProvider(run.providerId) : undefined;
  return provider?.kind === "claude-code"
    ? message.replace(/^Codex (?=进程异常退出|运行失败)/, "Claude Code ")
    : message;
}

export class RunManager {
  private pluginRuntime?: import("./plugin-runtime.js").PluginRuntime;
  setPluginRuntime(runtime: import("./plugin-runtime.js").PluginRuntime) { this.pluginRuntime = runtime; }

  respondApproval(command: Extract<RunCommand, {type:"approval.respond"}>) {
      const approval = this.store.getApproval(command.requestId);
      if (!approval || approval.sessionId !== command.sessionId || approval.status !== "pending")
        throw new Error("Approval request is no longer active");
      if (
        !this.worker.respond(command.sessionId, command.requestId, command.decision, {
          ...(command.answers ? { answers: command.answers } : {}),
          ...(command.updatedInput ? { updatedInput: command.updatedInput } : {})
        })
      )
        throw new Error("Approval request is no longer active");
      const status =
        command.decision === "decline"
          ? "declined"
          : command.decision === "cancel"
            ? "cancelled"
            : "accepted";
      const resolved = this.store.resolveApproval(command.requestId, status, command.decision);
      const session = this.store.getSession(command.sessionId);
      const payload = {
        ...parseJson<Record<string, unknown>>(approval.payloadJson, {}),
        approvalId: approval.id,
        ...(command.answers ? { answers: command.answers } : {}),
        ...(command.updatedInput ? { updatedInput: command.updatedInput } : {}),
        status,
        decision: command.decision,
        resolvedAt: resolved?.resolvedAt
      };
      this.store.upsertEventMessage({
        sessionId: command.sessionId,
        role: "approval",
        content: approval.command,
        providerId: session?.providerId ?? null,
        eventType: "approval.resolved",
        itemId: `approval:${approval.id}`,
        dataJson: JSON.stringify(payload)
      });
      this.broadcast(command.sessionId, {
        type: "approval.resolved",
        sessionId: command.sessionId,
        requestId: approval.runId,
        payload
      });
      this.emitGlobal({
        type: "approvals.changed",
        projectId: session?.projectId,
        sessionId: command.sessionId,
        payload: { reason: "resolved", approvalId: approval.id, status }
      });
  }
  private worker = new RuntimeRouter();
  private subscribers = new Map<string, Set<WebSocket>>();
  private cancelling = new Set<string>();
  private reconnecting = new Set<string>();
  private activeRuns = new Map<string, ActiveRun>();
  private pendingDeltas = new Map<string, PendingDeltaMessage>();
  private steeringQueuedTurns = new Map<string, { queueId: string; pending: Promise<void> }>();
  private failureRetryAborters = new Map<string, () => void>();
  private pendingQueueStarts = new Map<string, { preferredId?: string }>();
  private rewindingSessions = new Set<string>();
  private runtimeMonitor: NodeJS.Timeout;
  readonly serviceInstanceId = process.env.CODEX_OMNI_INSTANCE?.trim() || nanoid();

  constructor(
    private store: Store,
    private runtimeRoot: string,
    private turnTimeoutMs = Math.max(
      60_000,
      Number(process.env.CODEX_OMNI_TURN_TIMEOUT_MS ?? 2 * 60 * 60 * 1000)
    ),
    private getDesktopDisplay?: () => string | null,
    private skillsService?: SkillsService,
    private onGlobalEvent?: (event: {
      type: string;
      projectId?: string | undefined;
      sessionId?: string | undefined;
      payload?: unknown;
    }) => void
  ) {
    this.runtimeMonitor = setInterval(() => this.refreshRuntimeRecords(), 3000);
    this.runtimeMonitor.unref();
  }

  private emitGlobal(event: {
    type: string;
    projectId?: string | undefined;
    sessionId?: string | undefined;
    payload?: unknown;
  }) {
    try {
      this.onGlobalEvent?.(event);
    } catch {
      // Isolate external listener errors.
    }
  }

  private buildMessageEnvVars(envJson?: string | null): Record<string, string> | undefined {
    const parsed = parseJson<Record<string, string>>(envJson, {});
    const desktopDisplay = this.getDesktopDisplay?.();
    const merged = {
      ...(desktopDisplay ? { DISPLAY: desktopDisplay } : {}),
      ...parsed
    };
    return Object.keys(merged).length ? merged : undefined;
  }

  private forkContextMessages(sessionId: string) {
    return this.store.listRecentConversationMessages(sessionId, FORK_CONTEXT_MESSAGE_LIMIT);
  }

  reconcileStartup() {
    const instance = process.env.CODEX_OMNI_INSTANCE?.trim();
    const running = this.store.listRunningRuns();
    for (const run of running) {
      if (instance && run.serviceInstanceId !== this.serviceInstanceId) continue;
      if (run.workerPid) terminateRecordedWorker(run.workerPid, run.id);
    }
    return this.store.resetInterruptedSessions(instance || undefined);
  }

  shutdown() {
    clearInterval(this.runtimeMonitor);
    this.flushAllPendingDeltas();
    for (const abort of this.failureRetryAborters.values()) abort();
    this.failureRetryAborters.clear();
    this.pendingQueueStarts.clear();
    for (const active of this.activeRuns.values()) {
      clearTimeout(active.timeout);
      this.finishRun(active.sessionId, "interrupted", { reason: "server-shutdown" });
    }
    this.worker.shutdown();
  }

  private flushDeltaEntry(key: string, drop = false) {
    const entry = this.pendingDeltas.get(key);
    if (!entry) return;
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    if (entry.dirty && (entry.role !== "assistant" || entry.content.trim())) {
      try {
        const persisted = this.store.upsertEventMessage({
          sessionId: entry.sessionId,
          role: entry.role,
          content: entry.content,
          providerId: entry.providerId,
          eventType: entry.eventType,
          itemId: entry.itemId,
          dataJson: JSON.stringify(entry.payload)
        });
        entry.messageId = persisted.id;
        entry.createdAt = persisted.createdAt;
        entry.updatedAt = persisted.updatedAt;
      } catch {
        // Ignore persistence errors if the session was deleted mid-turn.
      }
      entry.dirty = false;
      entry.lastFlushedAt = Date.now();
    }
    if (drop) this.pendingDeltas.delete(key);
  }

  private flushPendingDeltas(sessionId: string, drop = true) {
    for (const [key, entry] of [...this.pendingDeltas.entries()]) {
      if (entry.sessionId === sessionId) this.flushDeltaEntry(key, drop);
    }
  }

  private flushAllPendingDeltas() {
    for (const key of [...this.pendingDeltas.keys()]) {
      this.flushDeltaEntry(key, true);
    }
  }

  cancel(sessionId: string, expectedRunId?: string) {
    const active = this.activeRuns.get(sessionId);
    // A worker can still be draining after its terminal event. Never overwrite
    // that result or apply a delayed stop to the next run in the same session.
    if (!active || (expectedRunId && active.runId !== expectedRunId)) return false;
    this.abortFailureRetryWait(sessionId);
    this.finishRun(sessionId, "cancelled", { reason: "manual-cancel" });
    this.worker.cancel(sessionId);
    return true;
  }

  pauseGoal(sessionId: string) {
    const goal = this.sessionThreadGoal(sessionId);
    if (goal?.status === "paused") return goal;
    if (goal?.status !== "active") throw Object.assign(new Error("当前没有执行中的目标"), { statusCode: 409 });
    if (this.activeRuns.get(sessionId)?.codexCommand === "goal") {
      this.cancel(sessionId);
    } else if (this.store.getSession(sessionId)?.status === "running") {
      throw Object.assign(new Error("当前正在运行其他任务，请先停止任务"), { statusCode: 409 });
    } else {
      pauseThreadGoal(clientRuntimeHome("codex", this.runtimeRoot), goal);
      this.notifyThreadGoal(sessionId, this.sessionThreadGoal(sessionId));
    }
    return this.sessionThreadGoal(sessionId);
  }

  async rewindSession(
    sessionId: string,
    messageId: string,
    mode: "fork" | "current",
    options: { boundary?: "turn" | "after"; backup?: boolean } = {}
  ) {
    const { source, point, removedMessages } = this.store.sessionRewindPlan(
      sessionId,
      messageId,
      options.boundary
    );
    const fail = (message: string, statusCode: number): never => {
      throw Object.assign(new Error(message), { statusCode });
    };
    if (mode === "current" && !removedMessages)
      return fail("这个位置之后没有可回退的消息，请选择撤销整轮", 409);
    if (this.rewindingSessions.has(sessionId)) return fail("对话正在回退，请稍后重试", 409);
    const native = source.clientType === "codex" && Boolean(source.threadId);
    if (
      (mode === "current" || native) &&
      (this.activeRuns.has(sessionId) ||
        source.status === "running" ||
        this.store.getLatestRun(sessionId)?.status === "running" ||
        this.worker.isActive(sessionId) ||
        this.failureRetryAborters.has(sessionId) ||
        this.steeringQueuedTurns.has(sessionId))
    ) {
      throw Object.assign(new Error("请先停止当前任务，再回退对话"), { statusCode: 409 });
    }
    if (mode === "current" && this.store.listQueuedTurns(sessionId).length)
      return fail("请先处理或移除待发送队列，再回退当前对话", 409);
    const originalMessages = this.store.listMessages(sessionId);
    const commit = (threadId?: string) => {
      const current = this.store.getSession(sessionId);
      if (
        current?.threadId !== source.threadId ||
        current?.updatedAt !== source.updatedAt ||
        JSON.stringify(this.store.listMessages(sessionId)) !== JSON.stringify(originalMessages)
      )
        return fail("对话已变更，请刷新后重新选择回退位置", 409);
      return this.store.rewindSession(sessionId, messageId, mode, threadId, options);
    };
    this.rewindingSessions.add(sessionId);
    let result;
    try {
      if (native) {
        const project = this.store.getProject(source.projectId)!;
        const provider = this.store.getProvider(source.providerId ?? project.providerId ?? "");
        if (!provider) return fail("找不到对话的供应商配置", 400);
        const model = source.model ?? provider.model;
        result = await withNativeRewind(
          {
            protocolVersion: 1,
            requestId: nanoid(),
            projectId: project.id,
            sessionId,
            threadId: source.threadId!,
            cwd: project.realPath,
            runtimeKey: `${source.clientType}::${project.id}::${sessionId}`,
            runtimeHome: clientRuntimeHome("codex", this.runtimeRoot),
            homeMode:
              provider.homeMode === "native"
                ? "native"
                : provider.homeMode === "api-key"
                  ? "api-key"
                  : "managed",
            ...(model ? { model } : {}),
            ...(provider.baseUrl ? { baseUrl: provider.baseUrl } : {}),
            ...(provider.homeMode === "api-key" && provider.apiKey
              ? { apiKey: provider.apiKey }
              : {}),
            ...(provider.configToml ? { configToml: provider.configToml } : {}),
            ...(provider.authJson ? { authJson: provider.authJson } : {}),
            ...(() => {
              const envVars = this.buildMessageEnvVars(provider.envJson);
              return envVars ? { messageEnvVars: envVars } : {};
            })(),
            message: "",
            sandbox: "read-only",
            approvalPolicy: "never",
            networkAccessEnabled: false
          },
          originalMessages,
          point.id,
          commit
        );
      } else result = commit();
    } finally {
      this.rewindingSessions.delete(sessionId);
    }
    if (mode === "current") {
      this.cancelling.delete(sessionId);
      this.reconnecting.delete(sessionId);
      this.broadcast(sessionId, {
        type: "session.rewound",
        sessionId,
        payload: { session: result.session, backupSessionId: result.backupSessionId }
      });
    }
    this.emitGlobal({
      type: "sessions.changed",
      projectId: result.session.projectId,
      sessionId,
      payload: { reason: "rewound" }
    });
    this.emitGlobal({
      type: "runs.changed",
      projectId: result.session.projectId,
      sessionId,
      payload: { reason: "rewound" }
    });
    this.emitGlobal({
      type: "approvals.changed",
      projectId: result.session.projectId,
      sessionId,
      payload: { reason: "rewound" }
    });
    return result;
  }

  async continueSession(
    sessionId: string,
    options: {
      providerId?: string | null;
      clientType?: ClientType;
      title?: string;
      model?: string;
    } = {}
  ) {
    const fail = (message: string, statusCode = 400): never => {
      throw Object.assign(new Error(message), { statusCode });
    };
    const source = this.store.getSession(sessionId);
    if (!source) return fail("Source session not found", 404);
    if (options.clientType && options.clientType !== source.clientType)
      return fail("不同客户端不能互相续接对话，请新建全新对话", 400);
    const selection = selectSessionProvider(this.store, {
      projectId: source.projectId,
      ...((options.providerId ?? source.providerId)
        ? { providerId: (options.providerId ?? source.providerId)! }
        : {}),
      clientType: source.clientType
    });
    const { providerId } = selection;
    const provider = providerId ? this.store.getProvider(providerId) : undefined;
    const model =
      options.model !== undefined
        ? options.model
        : providerId === source.providerId
          ? source.model
          : (provider?.model ?? null);
    const title = options.title?.trim() || source.title;
    const native = source.clientType === "codex" && Boolean(source.threadId) && Boolean(provider);

    if (native) {
      if (this.rewindingSessions.has(sessionId)) return fail("对话正在处理中，请稍后重试", 409);
      if (
        this.activeRuns.has(sessionId) ||
        source.status === "running" ||
        this.store.getLatestRun(sessionId)?.status === "running" ||
        this.worker.isActive(sessionId) ||
        this.failureRetryAborters.has(sessionId) ||
        this.steeringQueuedTurns.has(sessionId)
      ) {
        return fail("请先停止当前任务，再新建分叉续接对话", 409);
      }
      const project = this.store.getProject(source.projectId);
      if (!project) return fail("Project not found", 404);
      this.rewindingSessions.add(sessionId);
      try {
        return await withNativeFork(
          {
            protocolVersion: 1,
            requestId: nanoid(),
            projectId: project.id,
            sessionId,
            threadId: source.threadId!,
            cwd: project.realPath,
            runtimeKey: `${source.clientType}::${project.id}::${sessionId}`,
            runtimeHome: clientRuntimeHome("codex", this.runtimeRoot),
            homeMode:
              provider!.homeMode === "native"
                ? "native"
                : provider!.homeMode === "api-key"
                  ? "api-key"
                  : "managed",
            ...(model ? { model } : {}),
            ...(provider!.baseUrl ? { baseUrl: provider!.baseUrl } : {}),
            ...(provider!.homeMode === "api-key" && provider!.apiKey
              ? { apiKey: provider!.apiKey }
              : {}),
            ...(provider!.configToml ? { configToml: provider!.configToml } : {}),
            ...(provider!.authJson ? { authJson: provider!.authJson } : {}),
            ...(() => {
              const envVars = this.buildMessageEnvVars(provider!.envJson);
              return envVars ? { messageEnvVars: envVars } : {};
            })(),
            message: "",
            sandbox: "read-only",
            approvalPolicy: "never",
            networkAccessEnabled: false
          },
          (nativeThreadId) =>
            this.store.forkSession(source.id, undefined, {
              includeTimeline: Boolean(nativeThreadId),
              providerId,
              model,
              title,
              threadId: nativeThreadId ?? null
            })!
        );
      } finally {
        this.rewindingSessions.delete(sessionId);
      }
    }

    return this.store.forkSession(source.id, undefined, {
      includeTimeline: false,
      providerId,
      model,
      title
    })!;
  }

  notifyThreadGoal(sessionId: string, goal: ThreadGoal | null) {
    this.broadcast(sessionId, {
      type: "thread.goal.updated",
      sessionId,
      payload: { goal }
    });
  }

  private sessionThreadGoal(sessionId: string) {
    try {
      const session = this.store.getSession(sessionId);
      if (session?.clientType === "claude-code" || !session?.threadId) return null;
      const project = this.store.getProject(session.projectId);
      const provider = this.store.getProvider(session.providerId ?? project?.providerId ?? "");
      if (!provider) return null;
      const home = clientRuntimeHome("codex", this.runtimeRoot);
      return readThreadGoal(home, session.threadId);
    } catch {
      return null;
    }
  }

  private async stopOrphanWorker(sessionId: string) {
    const orphan = this.activeRuns.get(sessionId);
    if (this.worker.isActive(sessionId)) {
      this.worker.cancel(sessionId);
      const deadline = Date.now() + 5000;
      while (this.worker.isActive(sessionId) && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      if (this.worker.isActive(sessionId)) {
        throw new Error("上一次任务仍在退出，请稍后重试");
      }
    }
    if (orphan && this.activeRuns.get(sessionId) === orphan) {
      clearTimeout(orphan.timeout);
      this.activeRuns.delete(sessionId);
    }
  }

  subscribe(sessionId: string, socket: WebSocket) {
    const set = this.subscribers.get(sessionId) ?? new Set();
    set.add(socket);
    this.subscribers.set(sessionId, set);
    return () => {
      this.unsubscribe(sessionId, socket);
    };
  }

  unsubscribe(sessionId: string, socket: WebSocket) {
    const set = this.subscribers.get(sessionId);
    if (!set) return;
    set.delete(socket);
    if (!set.size) this.subscribers.delete(sessionId);
  }

  unsubscribeSocket(socket: WebSocket) {
    for (const [sessionId, set] of this.subscribers) {
      set.delete(socket);
      if (!set.size) this.subscribers.delete(sessionId);
    }
  }

  private broadcast(sessionId: string, event: ClientEvent | BridgeEvent) {
    if (!event.type.endsWith(".delta")) this.pluginRuntime?.publish({...event,sessionId});
    const body = JSON.stringify({ ...event, sessionId });
    const bodyBytes = Buffer.byteLength(body);
    const droppable = isDroppableStreamEvent(event.type);
    if (droppable && bodyBytes > MAX_STREAM_EVENT_BYTES) return;
    for (const socket of this.subscribers.get(sessionId) ?? []) {
      if (socket.readyState !== socket.OPEN) continue;
      if (droppable && (socket.bufferedAmount ?? 0) > MAX_SOCKET_BUFFERED_BYTES) continue;
      socket.send(body);
    }
  }

  private send(socket: WebSocket, event: ClientEvent) {
    if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(event));
  }

  private publicQueue(sessionId: string) {
    return this.store.listQueuedTurns(sessionId).map((item) => ({
      ...item,
      options: parseJson<Record<string, unknown>>(item.optionsJson, {})
    }));
  }

  private publicApproval(input: ReturnType<Store["getApproval"]>) {
    if (!input) return null;
    const { payloadJson, ...approval } = input;
    return { ...approval, payload: parseJson(payloadJson, undefined) };
  }

  private publicRun(run: RunRow | undefined) {
    if (!run) return null;
    return {
      ...run,
      clientType: clientType(
        this.store.getSession(run.sessionId)?.clientType ??
          (run.providerId ? this.store.getProvider(run.providerId)?.kind : undefined)
      ),
      usage: parseJson<Record<string, number> | null>(run.usageJson, null),
      reconnecting: parseJson<Record<string, unknown> | null>(run.reconnectingJson, null),
      runtimeAlive: this.worker.isActive(run.sessionId) || !!this.pluginRuntime?.isActive(run.sessionId)
    };
  }

  private sendQueueSnapshot(sessionId: string) {
    this.broadcast(sessionId, {
      type: "queue.updated",
      sessionId,
      payload: { items: this.publicQueue(sessionId) }
    });
  }

  private acknowledgeQueue(sessionId: string, queueId: string, status: string) {
    this.broadcast(sessionId, {
      type: "queue.acknowledged",
      sessionId,
      payload: { queueId, status }
    });
  }

  private sendSessionSnapshot(
    sessionId: string,
    socket: WebSocket,
    cursor?: { lastRequestId?: string; lastSeq?: number }
  ) {
    this.flushPendingDeltas(sessionId, false);
    const session = this.store.getSession(sessionId);
    if (!session) throw new Error("Session not found");
    const latestRun = this.store.getLatestRun(sessionId);
    if (
      session.status === "running" &&
      latestRun?.status === "running" &&
      latestRun.serviceInstanceId === this.serviceInstanceId &&
      !this.worker.isActive(sessionId) &&
      !this.activeRuns.has(sessionId)
    ) {
      this.finishRun(sessionId, "interrupted", { reason: "worker-gone" });
    }
    const currentRun = this.store.getLatestRun(sessionId);
    const runtime = this.worker.runtimeInfo(sessionId);
    const approvals = this.store
      .listPendingApprovals(sessionId)
      .map((approval) => this.publicApproval(approval));
    let replayAfter = -1;
    if (
      currentRun &&
      cursor?.lastRequestId === currentRun.id &&
      typeof cursor.lastSeq === "number"
    ) {
      replayAfter = cursor.lastSeq;
    }
    const replay = currentRun ? this.store.listRunEvents(currentRun.id, replayAfter, 1001) : [];
    const firstReplaySeq = replay[0]?.seq;
    const replayTruncated =
      replay.length > 1000 ||
      (typeof firstReplaySeq === "number" && firstReplaySeq > replayAfter + 1);
    this.send(socket, {
      type: "session.snapshot",
      sessionId,
      ...(currentRun ? { requestId: currentRun.id, seq: currentRun.lastSeq } : {}),
      payload: {
        session: this.store.getSession(sessionId),
        run: this.publicRun(currentRun),
        runtime,
        approvals,
        queue: this.publicQueue(sessionId),
        replayTruncated,
        serverTime: Date.now(),
        threadGoal: this.sessionThreadGoal(sessionId)
      }
    });
    if (!replayTruncated) {
      for (const item of replay) {
        if (socket.readyState !== socket.OPEN) break;
        const event = parseJson<ClientEvent | null>(item.eventJson, null);
        if (event) this.send(socket, this.restoreReplayPosition(event));
      }
    }
  }

  private restoreReplayPosition(event: ClientEvent): ClientEvent {
    const payload = (event.payload ?? {}) as Record<string, unknown>;
    if (typeof payload.messageId === "string") return event;
    const itemId =
      event.type === "approval.requested"
        ? `approval:${payload.approvalId}`
        : typeof payload.itemId === "string"
          ? `${event.requestId}:${payload.itemId}`
          : event.type === "run.failed"
            ? `${event.requestId}:run.failed`
            : undefined;
    const message = itemId ? this.store.getMessageByItemId(event.sessionId, itemId) : undefined;
    if (!message) return event;
    // Events written by older versions have no position. Recover it from the
    // existing row rather than giving an old replay today's browser time.
    return {
      ...event,
      payload: {
        ...payload,
        messageId: message.id,
        createdAt: message.createdAt,
        updatedAt: message.updatedAt,
        ...(typeof event.seq === "number" ? { eventSeq: event.seq } : {})
      }
    };
  }

  private persistRun(sessionId: string, status: RunStatus, extra: Record<string, unknown> = {}) {
    const session = this.store.getSession(sessionId);
    const active = this.activeRuns.get(sessionId);
    const run = active ? this.store.getRun(active.runId) : this.store.getLatestRun(sessionId);
    const startedAt =
      (extra.startedAt as number | undefined) ?? active?.startedAt ?? run?.startedAt ?? Date.now();
    const endedAt =
      status === "running" ? undefined : ((extra.endedAt as number | undefined) ?? Date.now());
    const firstResponseAt =
      typeof extra.firstResponseAt === "number"
        ? extra.firstResponseAt
        : (run?.firstResponseAt ?? undefined);
    const runId =
      typeof extra.runId === "string" ? extra.runId : (active?.runId ?? run?.id ?? undefined);
    const resolvedReason =
      extra.reason == null
        ? undefined
        : run?.reason &&
            isGenericCodexExecError(String(extra.reason)) &&
            !isGenericCodexExecError(run.reason)
          ? String(run.reason)
          : sanitizeCodexExecError(extra.reason, run?.reason ?? "");
    const data = {
      status,
      startedAt,
      endedAt,
      ...extra,
      ...(typeof firstResponseAt === "number" ? { firstResponseAt } : {}),
      ...(runId ? { runId } : {}),
      ...(resolvedReason ? { reason: resolvedReason } : {})
    };
    this.store.upsertEventMessage({
      sessionId,
      role: "run",
      content: runLabels[status],
      providerId: session?.providerId ?? null,
      eventType: status === "completed" ? "turn.completed" : `run.${status}`,
      itemId: `${sessionId}:current-run`,
      dataJson: JSON.stringify(data)
    });
    if (run) {
      this.store.updateRun(run.id, {
        status,
        ...(typeof endedAt === "number" ? { endedAt } : {}),
        ...(typeof extra.firstResponseAt === "number"
          ? { firstResponseAt: extra.firstResponseAt }
          : {}),
        ...(extra.usage ? { usageJson: JSON.stringify(extra.usage) } : {}),
        ...(resolvedReason ? { reason: resolvedReason } : {}),
        reconnectingJson: extra.reconnecting ? JSON.stringify(extra.reconnecting) : null
      });
    }
    return data;
  }

  private finishRun(
    sessionId: string,
    status: Exclude<RunStatus, "running">,
    extra: Record<string, unknown> = {},
    broadcast = true
  ) {
    this.flushPendingDeltas(sessionId, true);
    this.pluginRuntime?.cancel(sessionId);
    if (status === "cancelled") this.cancelling.add(sessionId);
    const active = this.activeRuns.get(sessionId);
    if (active) clearTimeout(active.timeout);
    if (status !== "completed" && active?.codexCommand === "goal") {
      const goal = this.sessionThreadGoal(sessionId);
      if (goal?.status === "active") {
        try {
          pauseThreadGoal(clientRuntimeHome("codex", this.runtimeRoot), goal);
          this.notifyThreadGoal(sessionId, this.sessionThreadGoal(sessionId));
        } catch {
          this.broadcast(sessionId, { type: "server.error", sessionId, payload: { message: "目标状态写入失败，请重新检查 /goal" } });
        }
      }
    }
    const data = this.persistRun(sessionId, status, extra);
    this.store.updateSession(sessionId, { status: status === "completed" ? "idle" : status });
    this.store.resolvePendingApprovals(sessionId, status === "cancelled" ? "cancelled" : "expired");
    if (broadcast) {
      const run = active ? this.store.getRun(active.runId) : this.store.getLatestRun(sessionId);
      const event = {
        ...(run ? { protocolVersion: 1, projectId: run.projectId } : {}),
        type: status === "completed" ? "turn.completed" : `run.${status}`,
        sessionId,
        ...(run ? { requestId: run.id, seq: run.lastSeq + 1 } : {}),
        payload: data
      };
      // Cancellation, timeouts and worker loss originate here, not in the
      // SDK. Persist their terminal event so reconnect replay ends with the
      // same state as the snapshot, even when the browser missed the broadcast.
      if (run) this.store.appendRunEvent(run.id, sessionId, run.lastSeq + 1, JSON.stringify(event));
      this.broadcast(sessionId, event);
    }
    this.reconnecting.delete(sessionId);
    this.activeRuns.delete(sessionId);
    const projectId =
      this.store.getSession(sessionId)?.projectId ??
      (active ? this.store.getRun(active.runId)?.projectId : undefined);
    this.emitGlobal({
      type: "runs.changed",
      projectId,
      sessionId,
      payload: { reason: status }
    });
    this.emitGlobal({
      type: "sessions.changed",
      projectId,
      sessionId,
      payload: { reason: status }
    });
    this.emitGlobal({
      type: "approvals.changed",
      projectId,
      sessionId,
      payload: { reason: status }
    });
    if (projectId) {
      this.emitGlobal({
        type: "project.fs.changed",
        projectId,
        sessionId,
        payload: { reason: status, paths: [] }
      });
    }
  }

  private broadcastContinuationNotice(
    sessionId: string,
    providerId: string,
    requestId: string,
    message: string,
    kind: "retrying" | "warning"
  ) {
    const persisted = this.store.upsertEventMessage({
      sessionId,
      role: "error",
      content: message,
      providerId,
      eventType: `continuation.${kind}`,
      itemId: `${requestId}:continuation.${kind}`,
      dataJson: JSON.stringify({ continuation: true, kind, requestId })
    });
    this.broadcast(sessionId, {
      type: "server.error",
      sessionId,
      requestId,
      payload: {
        message,
        continuation: true,
        kind,
        messageId: persisted.id,
        createdAt: persisted.createdAt
      }
    });
  }

  private abortFailureRetryWait(sessionId: string) {
    const abort = this.failureRetryAborters.get(sessionId);
    if (!abort) return;
    abort();
  }

  private waitForFailureRetry(sessionId: string, delayMs: number) {
    if (delayMs <= 0) return Promise.resolve(true);
    this.abortFailureRetryWait(sessionId);
    return new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        this.failureRetryAborters.delete(sessionId);
        resolve(true);
      }, delayMs);
      timer.unref();
      this.failureRetryAborters.set(sessionId, () => {
        clearTimeout(timer);
        this.failureRetryAborters.delete(sessionId);
        resolve(false);
      });
    });
  }

  private failureRetryCommand(
    command: TurnStartCommand,
    attempt: number,
    reason: string
  ): TurnStartCommand {
    return {
      type: "turn.start",
      projectId: command.projectId,
      sessionId: command.sessionId,
      message: command.message,
      ...(command.providerId ? { providerId: command.providerId } : {}),
      ...(command.model ? { model: command.model } : {}),
      ...(command.subagentModel ? { subagentModel: command.subagentModel } : {}),
      ...(command.reasoningEffort ? { reasoningEffort: command.reasoningEffort } : {}),
      ...(command.sandbox ? { sandbox: command.sandbox } : {}),
      ...(command.approvalPolicy ? { approvalPolicy: command.approvalPolicy } : {}),
      ...(command.claude ? { claude: command.claude } : {}),
      ...(typeof command.networkAccessEnabled === "boolean"
        ? { networkAccessEnabled: command.networkAccessEnabled }
        : {}),
      ...(command.mode === "plan" || command.mode === "execute" ? { mode: command.mode } : {}),
      ...(command.attachments ? { attachments: command.attachments } : {}),
      ...(command.continuationRetry
        ? {
            continuationRetry: true,
            continuationRetryReason: command.continuationRetryReason,
            continuationRetryAttempt: command.continuationRetryAttempt,
            continuationNoProgressCount: command.continuationNoProgressCount
          }
        : {}),
      failureRetry: true,
      failureRetryAttempt: attempt,
      failureRetryReason: reason
    };
  }

  private async maybeRetryAfterFailure(input: {
    sessionId: string;
    requestId: string;
    providerId: string;
    command: TurnStartCommand;
  }) {
    if (this.cancelling.has(input.sessionId)) return;
    const settings = this.store.getSettings(runtimeDefaults);
    if (settings.failureRetryEnabled !== true) return;
    const run = this.store.getRun(input.requestId);
    if (run?.status !== "failed") return;
    const reason =
      run.reason ||
      this.store.getMessageByItemId(input.sessionId, `${input.requestId}:run.failed`)?.content ||
      "";
    if (!isRetryableTurnFailure(reason, settings)) return;
    const attempt = (input.command.failureRetryAttempt ?? 0) + 1;
    const maxAttempts = failureRetryLimit(settings.failureRetryMaxAttempts);
    if (attempt > maxAttempts) {
      this.broadcastContinuationNotice(
        input.sessionId,
        input.providerId,
        input.requestId,
        failureRetryExhaustedNotice({ reason, maxAttempts }),
        "warning"
      );
      return;
    }
    if (this.activeRuns.has(input.sessionId) || this.worker.isActive(input.sessionId)) return;
    const delayMs = failureRetryDelayMs(
      attempt,
      failureRetryBaseDelayMs(settings.failureRetryDelayMs),
      failureRetryMaxDelayMs(settings.failureRetryMaxDelayMs),
      settings.failureRetryBackoff
    );
    this.broadcastContinuationNotice(
      input.sessionId,
      input.providerId,
      input.requestId,
      failureRetryingNotice({ reason, attempt, maxAttempts, delayMs }),
      "retrying"
    );
    await this.startTurn(this.failureRetryCommand(input.command, attempt, reason));
  }

  private persistThreadGoalNotice(
    sessionId: string,
    providerId: string,
    requestId: string,
    goal: ThreadGoal
  ) {
    const notice = threadGoalNotice(goal);
    this.store.upsertEventMessage({
      sessionId,
      role: "error",
      content: notice.message,
      providerId,
      eventType: "thread.goal",
      itemId: `${sessionId}:thread.goal`,
      dataJson: JSON.stringify({
        tool: "thread_goal",
        kind: goal.status,
        status: goal.status,
        title: notice.title,
        message: notice.message,
        objective: goal.objective,
        tokenBudget: goal.tokenBudget,
        tokensUsed: goal.tokensUsed,
        timeUsedSeconds: goal.timeUsedSeconds,
        requestId
      })
    });
    this.broadcast(sessionId, {
      type: "thread.goal.updated",
      sessionId,
      requestId,
      payload: { goal, title: notice.title, message: notice.message }
    });
  }

  private persistEvent(sessionId: string, providerId: string, event: BridgeEvent) {
    if (this.cancelling.has(sessionId) && event.type === "run.failed") return event;
    const compact = compactStreamEvent(event);
    const message = this.persistTimelineMessage(sessionId, providerId, compact);
    const persisted = message
      ? {
          ...compact,
          payload: {
            ...(compact.payload as Record<string, unknown>),
            messageId: message.id,
            createdAt: message.createdAt,
            updatedAt: message.updatedAt,
            eventSeq: compact.seq
          }
        }
      : compact;
    // Live delivery and reconnect replay must carry the same position as the
    // history API. The browser's receipt time is not a message timestamp.
    this.store.appendRunEvent(
      persisted.requestId,
      sessionId,
      persisted.seq,
      JSON.stringify(persisted)
    );
    return persisted;
  }

  private persistTimelineMessage(sessionId: string, providerId: string, compact: BridgeEvent) {
    const payload: Record<string, any> = {
      ...(compact.payload as Record<string, any>),
      eventSeq: compact.seq
    };
    const itemId = payload.itemId as string | undefined;
    const persistentItemId = itemId ? `${compact.requestId}:${itemId}` : undefined;
    const isThrottledDelta =
      Boolean(persistentItemId) &&
      (compact.type === "assistant.delta" ||
        (compact.type === "reasoning.delta" && payload.phase !== "completed"));
    if (isThrottledDelta && persistentItemId) {
      const role = compact.type === "reasoning.delta" ? "reasoning" : "assistant";
      const cached = this.pendingDeltas.get(persistentItemId);
      if (cached) {
        cached.content = applyTextPatch(cached.content, payload);
        cached.payload = { ...cached.payload, ...payload };
        cached.updatedAt = Date.now();
        cached.dirty = true;
        if (
          (!cached.messageId && cached.content.trim()) ||
          Date.now() - cached.lastFlushedAt >= DELTA_PERSIST_INTERVAL_MS
        ) {
          this.flushDeltaEntry(persistentItemId, false);
        } else if (!cached.timer) {
          cached.timer = setTimeout(() => {
            this.flushDeltaEntry(persistentItemId, false);
          }, DELTA_PERSIST_INTERVAL_MS);
          cached.timer.unref();
        }
        return cached.messageId
          ? {
              id: cached.messageId,
              createdAt: cached.createdAt,
              updatedAt: cached.updatedAt
            }
          : undefined;
      }
      const existing = this.store.getMessageByItemId(sessionId, persistentItemId);
      const content = applyTextPatch(existing?.content ?? "", payload);
      // Keep leading whitespace in the buffer without creating an empty history
      // row. Persist as soon as the same item receives visible assistant text.
      const persisted =
        role === "assistant" && !content.trim()
          ? undefined
          : this.store.upsertEventMessage({
              sessionId,
              role,
              content,
              providerId,
              eventType: compact.type,
              itemId: persistentItemId,
              dataJson: JSON.stringify(payload)
            });
      this.pendingDeltas.set(persistentItemId, {
        key: persistentItemId,
        sessionId,
        providerId,
        role,
        eventType: compact.type as "assistant.delta" | "reasoning.delta",
        itemId: persistentItemId,
        content,
        payload,
        messageId: persisted?.id,
        createdAt: persisted?.createdAt ?? existing?.createdAt ?? Date.now(),
        updatedAt: persisted?.updatedAt ?? Date.now(),
        dirty: false,
        lastFlushedAt: Date.now(),
        timer: null
      });
      return persisted;
    }
    if (persistentItemId && this.pendingDeltas.has(persistentItemId)) {
      this.flushDeltaEntry(persistentItemId, true);
    } else if (
      compact.type === "turn.completed" ||
      compact.type === "run.failed" ||
      compact.type === "run.interrupted" ||
      compact.type === "tool.started" ||
      compact.type === "approval.requested"
    ) {
      this.flushPendingDeltas(sessionId, false);
    }
    const existing = persistentItemId
      ? this.store.getMessageByItemId(sessionId, persistentItemId)
      : undefined;
    if (compact.type === "assistant.delta" || compact.type === "assistant.completed") {
      if (persistentItemId) {
        const content = applyTextPatch(existing?.content ?? "", payload);
        // Some runtimes emit empty/whitespace assistant lifecycle events. Keep
        // those out of message history while still broadcasting the event.
        if (!content.trim()) return;
        return this.store.upsertEventMessage({
          sessionId,
          role: "assistant",
          content,
          providerId,
          eventType: compact.type,
          itemId: persistentItemId,
          dataJson: JSON.stringify(payload)
        });
      }
      return;
    }
    if (compact.type === "approval.requested") {
      const approvalId = String(payload.approvalId ?? "");
      if (!approvalId) return;
      this.store.upsertApproval({
        id: approvalId,
        runId: compact.requestId,
        sessionId,
        itemId: itemId ?? null,
        tool: String(payload.tool ?? "command"),
        command: String(payload.command ?? ""),
        payloadJson: JSON.stringify(payload)
      });
      this.emitGlobal({
        type: "approvals.changed",
        projectId: compact.projectId,
        sessionId,
        payload: { reason: "requested", approvalId }
      });
      return this.store.upsertEventMessage({
        sessionId,
        role: "approval",
        content: String(payload.command ?? ""),
        providerId,
        eventType: compact.type,
        itemId: `approval:${approvalId}`,
        dataJson: JSON.stringify({ ...payload, status: "pending" })
      });
    }
    const role =
      compact.type === "reasoning.delta"
        ? "reasoning"
        : compact.type === "tool.started" || compact.type === "tool.output"
          ? "tool"
          : compact.type === "file.change"
            ? "file"
            : compact.type === "run.failed"
              ? "error"
              : compact.type === "turn.completed" || compact.type === "run.interrupted"
                ? "run"
                : null;
    if (!role) return;
    const active = this.activeRuns.get(sessionId);
    let data: Record<string, any> =
      compact.type === "turn.completed" ||
      compact.type === "run.failed" ||
      compact.type === "run.interrupted"
        ? {
            ...payload,
            usage: payload.usage,
            startedAt: active?.startedAt,
            runId: compact.requestId
          }
        : payload;
    if (compact.type === "tool.started" || compact.type === "tool.output") {
      let existingData: unknown = {};
      try {
        existingData = existing?.dataJson ? JSON.parse(existing.dataJson) : {};
      } catch {
        existingData = {};
      }
      data = mergeToolPayload(existingData, data);
    }
    const folded =
      compact.type === "reasoning.delta"
        ? applyTextPatch(existing?.content ?? "", payload)
        : compact.type === "tool.started" || compact.type === "tool.output"
          ? applyTextPatch(existing?.content ?? "", {
              text: payload.output,
              delta: payload.outputDelta
            })
          : (payload.text ?? payload.output ?? payload.message ?? "");
    const truncated =
      compact.type === "tool.started" || compact.type === "tool.output"
        ? truncateToolText(String(folded ?? ""))
        : { text: String(folded ?? ""), truncated: false };
    return this.store.upsertEventMessage({
      sessionId,
      role,
      content: truncated.text,
      providerId,
      eventType: compact.type,
      itemId: persistentItemId ?? `${compact.requestId}:${compact.type}`,
      dataJson: JSON.stringify({
        ...data,
        ...(compact.type === "tool.started" || compact.type === "tool.output"
          ? { output: truncated.text, ...(truncated.truncated ? { truncated: true } : {}) }
          : {}),
        outputDelta: undefined
      })
    });
  }

  private updateRuntime(runId: string, runtime: WorkerRuntimeInfo) {
    const pending = !runtime.alive && this.pendingQueueStarts.get(runId);
    if (pending) this.pendingQueueStarts.delete(runId);
    const run = this.store.getRun(runId);
    if (!run) return;
    this.store.updateRun(runId, {
      workerPid: runtime.workerPid,
      codexPid: runtime.codexPid,
      workerStartedAt: runtime.startedAt,
      heartbeatAt: Date.now()
    });
    if (pending) {
      const item = pending.preferredId ? this.store.getQueuedTurn(pending.preferredId) : undefined;
      if (item) void this.startNextQueued(run.sessionId, item);
      else if (!pending.preferredId) void this.startNextQueued(run.sessionId);
    }
  }

  private refreshRuntimeRecords() {
    for (const active of this.activeRuns.values()) {
      const runtime = this.worker.runtimeInfo(active.sessionId);
      if (runtime?.alive) this.updateRuntime(active.runId, runtime);
    }
  }

  enqueueTurn(command: EnqueueCommand) {
    return this.queueCommand(command);
  }

  agents(sessionId: string) {
    return sessionAgents(
      this.store.listAgentMessages(sessionId),
      this.activeRuns.get(sessionId)?.runId
    );
  }

  async controlAgent(sessionId: string, target: { id: string; runId: string }, message?: string) {
    const session = this.store.getSession(sessionId);
    const agent = this.agents(sessionId).find(
      (entry) => entry.id === target.id && entry.runId === target.runId
    );
    if (!session || !agent?.controllable || !this.worker.isActive(sessionId))
      throw new Error("该子代理已结束或不属于当前任务");
    if (message === undefined) {
      if (agent.status === "running" && (await this.worker.stopTask(sessionId, agent.id))) {
        return;
      }
      if (session.clientType !== "claude-code") {
        await this.steerTurn(
          {
            type: "turn.steer",
            clientId: nanoid(),
            sessionId,
            projectId: session.projectId,
            displayMessage: `关闭子代理 @${agent.name}`,
            message: `请使用 close_agent 关闭子代理 ID ${JSON.stringify(agent.id)}，保持其他代理的任务不变。若该子代理已关闭，请简要说明。`
          },
          true,
          target
        );
        return;
      }
      throw new Error("客户端未接受停止请求");
    }
    const tool = session.clientType === "claude-code" ? "SendMessage" : "send_input";
    await this.steerTurn(
      {
        type: "turn.steer",
        clientId: nanoid(),
        sessionId,
        projectId: session.projectId,
        displayMessage: `@${agent.name} ${message}`,
        message: `请使用 ${tool} 将下面的用户指令转发给当前子代理 ID ${JSON.stringify(agent.id)}，保持其他代理的任务不变。若代理已结束或无法转发，请告知用户原因，不要新建代理。\n\n${message}`
      },
      true,
      target
    );
  }

  private async steerTurn(
    command: SteerCommand,
    requireActive = false,
    agentTarget?: { id: string; runId: string }
  ) {
    const session = this.store.getSession(command.sessionId);
    const project = this.store.getProject(command.projectId);
    if (!session || !project || session.projectId !== project.id)
      throw new Error("Session/project mismatch");
    const model = command.model ?? session.model ?? this.store.getProvider(session.providerId ?? "")?.model;
    if (session.clientType === "codex" && !model?.startsWith("omni:") && command.message.trimStart().startsWith("/"))
      await checkCodexTurnCommand(command.message, command.mode);
    const itemId = command.clientId ? `steer:${command.clientId}` : undefined;
    if (itemId && this.store.getMessageByItemId(command.sessionId, itemId)) {
      this.broadcast(command.sessionId, {
        type: "turn.steer.acknowledged",
        sessionId: command.sessionId,
        payload: { clientId: command.clientId, status: "accepted" }
      });
      return;
    }
    const attachments = sanitizeCodexAttachments(project.realPath, command.attachments);
    const active = this.activeRuns.get(command.sessionId);
    const needsNewTurn =
      !agentTarget &&
      ((command.mode === "plan" && /^\/plan\s/.test(command.message)) ||
        (session.clientType === "codex" && Boolean(parseCodexCommand(command.message))));
    if (!active || active.codexCommand || needsNewTurn || !this.worker.isActive(command.sessionId)) {
      if (requireActive) throw new Error("当前任务暂时无法插入消息，请稍后重试");
      this.queueCommand({
        type: "turn.enqueue",
        autoStart: true,
        ...(command.clientId ? { clientId: command.clientId } : {}),
        projectId: command.projectId,
        sessionId: command.sessionId,
        message: command.message,
        ...(command.displayMessage ? { displayMessage: command.displayMessage } : {}),
        ...(command.providerId ? { providerId: command.providerId } : {}),
        ...(command.model ? { model: command.model } : {}),
        ...(command.subagentModel ? { subagentModel: command.subagentModel } : {}),
        ...(command.sandbox ? { sandbox: command.sandbox } : {}),
        ...(command.approvalPolicy ? { approvalPolicy: command.approvalPolicy } : {}),
        ...(command.claude ? { claude: command.claude } : {}),
        ...(typeof command.networkAccessEnabled === "boolean"
          ? { networkAccessEnabled: command.networkAccessEnabled }
          : {}),
        ...(command.mode ? { mode: command.mode } : {}),
        ...(attachments.length ? { attachments } : {})
      });
      return;
    }
    if (!(await this.worker.steer(command.sessionId, command.message, attachments))) {
      if (requireActive) throw new Error("当前任务未接受插入，消息已保留在队列中");
      this.queueCommand({ ...command, type: "turn.enqueue", autoStart: true, attachments });
      return;
    }
    const providerId = this.store.getRun(active.runId)?.providerId ?? session.providerId;
    const turnOptions = {
      ...(command.model ? { model: command.model } : {}),
      ...(command.subagentModel ? { subagentModel: command.subagentModel } : {}),
      ...(command.sandbox ? { sandbox: command.sandbox } : {}),
      ...(command.approvalPolicy ? { approvalPolicy: command.approvalPolicy } : {}),
      ...(command.claude ? { claude: command.claude } : {}),
      ...(typeof command.networkAccessEnabled === "boolean"
        ? { networkAccessEnabled: command.networkAccessEnabled }
        : {}),
      ...(command.mode ? { mode: command.mode } : {}),
      ...(attachments.length ? { attachments } : {})
    };
    const persistedItemId = itemId ?? `steer:${active.runId}:${Date.now()}`;
    this.store.upsertEventMessage({
      sessionId: command.sessionId,
      role: "user",
      content: command.displayMessage ?? command.message,
      providerId,
      eventType: "user.message",
      itemId: persistedItemId,
      dataJson: JSON.stringify({ turnOptions, steer: true, pending: true, agentTarget })
    });
    const persisted = this.store.getMessageByItemId(command.sessionId, persistedItemId);
    this.broadcast(command.sessionId, {
      type: "user.message",
      sessionId: command.sessionId,
      requestId: active.runId,
      payload: {
        id: persisted?.id,
        itemId: persistedItemId,
        message: command.displayMessage ?? command.message,
        providerId,
        createdAt: persisted?.createdAt ?? Date.now(),
        turnOptions,
        steer: true
      }
    });
    this.broadcast(command.sessionId, {
      type: "turn.steer.acknowledged",
      sessionId: command.sessionId,
      payload: { ...(command.clientId ? { clientId: command.clientId } : {}), status: "accepted" }
    });
  }

  private queueCommand(command: EnqueueCommand) {
    const session = this.store.getSession(command.sessionId);
    const project = this.store.getProject(command.projectId);
    if (!session || !project || session.projectId !== project.id)
      throw new Error("Session/project mismatch");
    if (
      command.clientId &&
      this.store.getMessageByItemId(command.sessionId, `steer:${command.clientId}`)
    ) {
      this.store.deleteQueuedTurn(command.clientId);
      this.acknowledgeQueue(command.sessionId, command.clientId, "steered");
      this.sendQueueSnapshot(command.sessionId);
      return;
    }
    const existingRun = command.clientId
      ? this.store.getRunBySourceQueueId(command.clientId)
      : undefined;
    if (existingRun) {
      if (existingRun.sessionId !== command.sessionId)
        throw new Error("Queued turn id already belongs to another session");
      this.store.deleteQueuedTurn(command.clientId!);
      this.acknowledgeQueue(command.sessionId, command.clientId!, existingRun.status);
      this.sendQueueSnapshot(command.sessionId);
      return existingRun;
    }
    const attachments = sanitizeCodexAttachments(project.realPath, command.attachments);
    const queued = this.store.enqueueTurn({
      ...(command.clientId ? { id: command.clientId } : {}),
      sessionId: command.sessionId,
      projectId: command.projectId,
      providerId: command.providerId ?? session.providerId,
      message: command.message,
      optionsJson: JSON.stringify({
        autoStart: command.autoStart === true,
        ...(command.model ? { model: command.model } : {}),
        ...(command.subagentModel ? { subagentModel: command.subagentModel } : {}),
        ...(command.reasoningEffort ? { reasoningEffort: command.reasoningEffort } : {}),
        ...(command.sandbox ? { sandbox: command.sandbox } : {}),
        ...(command.approvalPolicy ? { approvalPolicy: command.approvalPolicy } : {}),
        ...(command.claude ? { claude: command.claude } : {}),
        ...(typeof command.networkAccessEnabled === "boolean"
          ? { networkAccessEnabled: command.networkAccessEnabled }
          : {}),
        ...(command.mode ? { mode: command.mode } : {}),
        ...(command.displayMessage ? { displayMessage: command.displayMessage } : {}),
        ...(attachments.length ? { attachments } : {})
      })
    });
    this.acknowledgeQueue(command.sessionId, queued.id, "queued");
    this.sendQueueSnapshot(command.sessionId);
    if (command.autoStart === true) {
      // Resume the paused goal before draining the work that was waiting on it.
      const parsed = session.clientType === "codex" && parseCodexCommand(queued.message);
      const resume = parsed && "goal" in parsed && parsed.goal.action === "resume";
      void this.startNextQueued(command.sessionId, resume ? queued : undefined);
    }
    return queued;
  }

  private queuedToCommand(item: QueuedTurnRow): TurnStartCommand {
    const options = parseJson<Record<string, any>>(item.optionsJson, {});
    const attachments = queuedAttachments(options);
    return {
      type: "turn.start",
      projectId: item.projectId,
      sessionId: item.sessionId,
      message: item.message,
      ...(item.providerId ? { providerId: item.providerId } : {}),
      ...(options.model ? { model: String(options.model) } : {}),
      ...(options.subagentModel ? { subagentModel: String(options.subagentModel) } : {}),
      ...(normalizeReasoningEffort(options.reasoningEffort)
        ? { reasoningEffort: normalizeReasoningEffort(options.reasoningEffort) }
        : {}),
      ...(options.sandbox ? { sandbox: options.sandbox } : {}),
      ...(options.approvalPolicy ? { approvalPolicy: options.approvalPolicy } : {}),
      ...(options.claude ? { claude: options.claude } : {}),
      ...(typeof options.networkAccessEnabled === "boolean"
        ? { networkAccessEnabled: options.networkAccessEnabled }
        : {}),
      ...(options.mode === "plan" || options.mode === "execute" ? { mode: options.mode } : {}),
      ...(attachments.length ? { attachments } : {}),
      ...(typeof options.displayMessage === "string" && options.displayMessage.trim()
        ? { displayMessage: options.displayMessage }
        : {})
    };
  }

  private async startNextQueued(sessionId: string, preferred?: QueuedTurnRow) {
    if (this.steeringQueuedTurns.has(sessionId)) return;
    if (this.activeRuns.has(sessionId)) return;
    // Stop is acknowledged before the child closes. Remember explicit new
    // sends during that gap, but never drain old queued work on stop alone.
    const closingRunId = this.worker.runtimeInfo(sessionId)?.requestId;
    if (closingRunId) {
      if (preferred || !this.pendingQueueStarts.has(closingRunId)) {
        this.pendingQueueStarts.set(closingRunId, preferred ? { preferredId: preferred.id } : {});
      }
      return;
    }
    const item = preferred ?? this.store.listQueuedTurns(sessionId)[0];
    if (!item) return;
    try {
      await this.startTurn(this.queuedToCommand(item), item.id);
    } catch (error) {
      this.broadcast(sessionId, {
        type: "server.error",
        sessionId,
        payload: { message: error instanceof Error ? error.message : String(error) }
      });
    }
  }

  private async steerQueuedTurn(sessionId: string, queueId: string) {
    const item = this.store.getQueuedTurn(queueId);
    if (item && item.sessionId !== sessionId) throw new Error("Queued turn not found");
    const existingRun = this.store.getRunBySourceQueueId(queueId);
    const steered = this.store.getMessageByItemId(sessionId, `steer:${queueId}`);
    if (steered || existingRun?.sessionId === sessionId) {
      if (item) this.store.deleteQueuedTurn(queueId);
      this.acknowledgeQueue(sessionId, queueId, steered ? "steered" : existingRun!.status);
      this.sendQueueSnapshot(sessionId);
      return;
    }
    if (!item) throw new Error("Queued turn not found");
    const inserting = this.steeringQueuedTurns.get(sessionId);
    if (inserting?.queueId === queueId) return inserting.pending;
    if (inserting) throw new Error("正在插入队列消息，请稍后重试");
    const command = this.queuedToCommand(item);
    if (!this.activeRuns.has(sessionId) && !this.worker.isActive(sessionId)) {
      await this.startTurn(command, queueId);
      return;
    }
    // Keep the durable row until acceptance and pause automatic queue draining
    // while an asynchronous runtime acknowledgement is in flight.
    let accepted = false;
    const pending = this.steerTurn({ ...command, type: "turn.steer", clientId: queueId }, true)
      .then(
        () => {
          accepted = true;
          this.store.deleteQueuedTurn(queueId);
          this.acknowledgeQueue(sessionId, queueId, "steered");
          this.sendQueueSnapshot(sessionId);
        },
        async (error: unknown) => {
          // The run can finish while the runtime is accepting the insertion.
          // The explicit selection still takes priority over other queued work.
          if (this.activeRuns.has(sessionId) || this.worker.isActive(sessionId)) throw error;
          this.steeringQueuedTurns.delete(sessionId);
          await this.startTurn(command, queueId);
          accepted = true;
        }
      )
      .finally(() => {
        if (this.steeringQueuedTurns.get(sessionId)?.queueId === queueId)
          this.steeringQueuedTurns.delete(sessionId);
        if (accepted && this.store.getLatestRun(sessionId)?.status === "completed") {
          void this.startNextQueued(sessionId);
        }
      });
    this.steeringQueuedTurns.set(sessionId, { queueId, pending });
    await pending;
  }

  private async startTurn(input: TurnStartCommand, sourceQueueId?: string) {
    if (this.rewindingSessions.has(input.sessionId)) throw new Error("对话正在回退，请稍后发送");
    let command = input;
    if (input.type === "run.retry" && input.messageId) {
      const source = this.store.getMessage(input.messageId);
      if (!source || source.sessionId !== input.sessionId || source.role !== "user")
        throw new Error("Retry message does not belong to this session");
      const data = parseJson<Record<string, unknown>>(source.dataJson, {});
      const previousOptions = turnOptionsSchema.parse(data.turnOptions ?? {});
      command = {
        ...previousOptions,
        ...input,
        attachments: input.attachments ?? queuedAttachments(data)
      };
    }
    const session = this.store.getSession(command.sessionId);
    const project = this.store.getProject(command.projectId);
    if (!session || !project || session.projectId !== project.id)
      throw new Error("Session/project mismatch");
    const latestRun = this.store.getLatestRun(session.id);
    if (latestRun?.status === "running" && latestRun.serviceInstanceId !== this.serviceInstanceId) {
      throw new Error("Session is handled by another server instance");
    }
    if (this.worker.isActive(session.id) || this.activeRuns.has(session.id)) {
      if (latestRun?.status === "running") {
        throw new Error("Session already has an active turn");
      }
      await this.stopOrphanWorker(session.id);
      if (this.worker.isActive(session.id) || this.activeRuns.has(session.id)) {
        throw new Error("Session already has an active turn");
      }
    }
    const attachments = sanitizeCodexAttachments(project.realPath, command.attachments);
    if (
      session.status === "running" &&
      latestRun?.status === "running" &&
      latestRun.serviceInstanceId === this.serviceInstanceId
    ) {
      this.finishRun(session.id, "interrupted", { reason: "worker-gone" });
    } else if (session.status === "running" && latestRun?.status !== "running") {
      this.store.updateSession(session.id, { status: "idle" });
    }
    const requestedProvider = command.providerId ?? session.providerId ?? project.providerId;
    if (!requestedProvider) throw new Error("Select a provider first");
    if (session.providerId && session.providerId !== requestedProvider) {
      const hasStarted = Boolean(session.threadId) || this.store.hasMessageRole(session.id, "user");
      const unboundFork = session.continuationMode === "fork" && !session.threadId;
      if (hasStarted && !unboundFork) throw new Error("provider-continuation-required");
    }
    const provider = this.store.getProvider(requestedProvider);
    if (!provider) throw new Error("Provider not found");
    if (provider.kind !== session.clientType)
      throw new Error("供应商与会话客户端不匹配；切换客户端请新建全新对话");
    const portableContext =
      runtimeHistoryContext(this.store, session.id, provider.id) ??
      (session.threadId
        ? null
        : (this.store.findMessageByEventType(session.id, "provider.continuation")?.content ??
          (session.continuationMode === "fork" && this.store.hasMessageRole(session.id, "user")
            ? buildForkContext(
                session.parentSessionId ?? session.id,
                this.forkContextMessages(session.id)
              )
            : null)));
    const continuationRetry = command.continuationRetry === true;
    const continuationRetryAttempt =
      command.continuationRetryAttempt ?? (continuationRetry ? 1 : 0);
    const failureRetry = command.failureRetry === true;
    const failureRetryAttempt = command.failureRetryAttempt ?? 0;
    const selectedModel = command.model ?? session.model ?? provider.model;
    const nativeCodex = session.clientType === "codex" && !selectedModel?.startsWith("omni:");
    const parsed = nativeCodex && !continuationRetry ? parseCodexCommand(command.message) : undefined;
    const codexCommand = parsed?.name;
    const goal = parsed && "goal" in parsed ? parsed.goal : undefined;
    const review = parsed && "instructions" in parsed ? parsed : undefined;
    const planMode = !continuationRetry && command.mode === "plan";
    const task = planMode ? command.message.replace(/^\/plan\s+/, "") : command.message;
    const userMessageText = continuationRetry
      ? "自动复核：继续执行上一轮未完成的工作"
      : failureRetry
        ? FAILURE_RETRY_USER_MESSAGE
        : planMode && session.clientType === "codex" && !codexCommand
          ? applyPlanMode(task)
          : task;
    const settings = this.store.getSettings(runtimeDefaults);
    const projectRules = applyProjectRules(
      "",
      (this.store.listProjectNotes?.(project.id) ?? [])
        .filter((note) => note.enabled)
        .map((note) => ({ title: note.title, content: note.content }))
    );
    const configuredDirective =
      typeof settings.continuationDirective === "string"
        ? settings.continuationDirective.trim()
        : "";
    const continuationDirective = continuationRetry
      ? `\n\n${continuationRetryDirective(command.continuationRetryReason ?? "continuation")}\n\n原始用户请求：\n${command.message}`
      : failureRetry
        ? `\n\n${configuredDirective || runtimeDefaults.continuationDirective}\n\n原始用户请求：\n${command.message}`
        : settings.continuationEnabled === true &&
            isContinuationRequest(userMessageText, settings.continuationTriggers) &&
            configuredDirective
          ? `\n\n${configuredDirective}`
          : "";
    const continuationApplied = Boolean(continuationDirective);
    // Parse the review arguments before prefixing rules or imported conversation history.
    // An empty review prompt selects the native uncommittedChanges target.
    let runtimeTask = userMessageText;
    if (goal) runtimeTask = goal.action === "start" ? goal.objective : "";
    if (review) {
      runtimeTask = review.instructions;
      if (!review.target && !runtimeTask && (projectRules || portableContext)) {
        runtimeTask = "请审查当前工作区中所有未提交的变更，包括已暂存、未暂存和未跟踪的文件。";
      }
    }
    const runtimeBody = projectRules
      ? `${projectRules}\n\n${runtimeTask}${continuationDirective}`
      : `${runtimeTask}${continuationDirective}`;
    const claudeOptions =
      session.clientType === "claude-code" ? { ...settings.claude, ...command.claude } : undefined;
    const runtimeMessage = claudeOptions
      ? `${userMessageText}${continuationDirective}`
      : portableContext
        ? `${portableContext}\n\nContinue from that context and answer this new user request:\n\n${runtimeBody}`
        : runtimeBody;
    const nativeContext = goal || review?.target ? [portableContext, projectRules].filter(Boolean).join("\n\n") : "";
    this.cancelling.delete(session.id);
    this.reconnecting.delete(session.id);
    const startedAt = Date.now();
    const requestId = nanoid();
    const timeout = setTimeout(() => {
      const current = this.activeRuns.get(session.id);
      if (current?.runId !== requestId) return;
      this.abortFailureRetryWait(session.id);
      this.finishRun(session.id, "failed", { reason: "turn-timeout", startedAt });
      this.worker.cancel(session.id);
    }, this.turnTimeoutMs);
    timeout.unref();
    this.activeRuns.set(session.id, {
      runId: requestId,
      codexCommand,
      sessionId: session.id,
      startedAt,
      timeout
    });
    const selectedReasoningEffort =
      session.clientType === "codex"
        ? normalizeReasoningEffort(command.reasoningEffort ?? settings.reasoningEffort)
        : undefined;
    const turnOptions = {
      ...(selectedModel ? { model: selectedModel } : {}),
      ...(command.subagentModel ? { subagentModel: command.subagentModel } : {}),
      ...(selectedReasoningEffort ? { reasoningEffort: selectedReasoningEffort } : {}),
      sandbox: planMode ? ("read-only" as const) : (command.sandbox ?? settings.sandbox),
      approvalPolicy: command.approvalPolicy ?? settings.approvalPolicy,
      networkAccessEnabled: command.networkAccessEnabled ?? settings.networkAccessEnabled,
      mode: planMode ? ("plan" as const) : ("execute" as const),
      ...(claudeOptions ? { claude: claudeOptions } : {})
    };
    this.store.createRun({
      id: requestId,
      sessionId: session.id,
      projectId: project.id,
      providerId: provider.id,
      serviceInstanceId: this.serviceInstanceId,
      model: selectedModel,
      cwd: project.realPath,
      startedAt,
      ...(sourceQueueId ? { sourceQueueId } : {})
    });
    void this.captureTurnCheckpoint(session.id, project.id, project.realPath, requestId, planMode);
    if (sourceQueueId) {
      this.store.deleteQueuedTurn(sourceQueueId);
      this.acknowledgeQueue(session.id, sourceQueueId, "running");
      this.sendQueueSnapshot(session.id);
    }
    this.store.updateSession(session.id, { status: "running", providerId: provider.id });
    this.persistRun(session.id, "running", { startedAt });
    const initialEvent: BridgeEvent = {
      protocolVersion: 1,
      requestId,
      projectId: project.id,
      sessionId: session.id,
      seq: 0,
      type: "run.started",
      payload: { status: "running", startedAt, clientType: session.clientType }
    };
    this.broadcast(session.id, this.persistEvent(session.id, provider.id, initialEvent));
    this.emitGlobal({
      type: "runs.changed",
      projectId: project.id,
      sessionId: session.id,
      payload: { reason: "started", runId: requestId }
    });
    this.emitGlobal({
      type: "sessions.changed",
      projectId: project.id,
      sessionId: session.id,
      payload: { reason: "started" }
    });
    const isFirstUserMessage = !this.store.hasMessageRole(session.id, "user");
    const userMessage = this.store.addMessage({
      sessionId: session.id,
      role: "user",
      content: userMessageText,
      providerId: provider.id,
      eventType: "user.message",
      dataJson: JSON.stringify({
        turnOptions,
        runtimeMessage,
        ...(attachments.length ? { attachments } : {}),
        ...(command.displayMessage ? { displayMessage: command.displayMessage } : {}),
        ...(continuationApplied ? { continuation: true } : {}),
        ...(continuationRetry ? { continuationRetry: true } : {}),
        ...(failureRetry ? { failureRetry: true, failureRetryAttempt } : {})
      })
    });
    this.broadcast(session.id, {
      type: "user.message",
      sessionId: session.id,
      requestId,
      payload: {
        id: userMessage.id,
        message: userMessage.content,
        providerId: userMessage.providerId,
        createdAt: userMessage.createdAt,
        turnOptions,
        ...(attachments.length ? { attachments } : {}),
        ...(command.displayMessage ? { displayMessage: command.displayMessage } : {}),
        ...(continuationApplied
          ? { continuation: true, ...(continuationRetry ? { continuationRetry: true } : {}) }
          : {}),
        ...(failureRetry ? { failureRetry: true, failureRetryAttempt } : {})
      }
    });
    if (isFirstUserMessage && isPlaceholderSessionTitle(session.title)) {
      this.store.updateSession(session.id, {
        title: titleFromFirstMessage(command.displayMessage || command.message)
      });
    }
    let completed = false;
    let completionEvent: BridgeEvent | undefined;
    let hasExecutionEvidence = false;
    let compactedThisTurn = false;
    let hasPostCompactionExecution = false;
    const assistantTextByItem = new Map<string, string>();
    const onRuntimeEvent = (rawEvent: BridgeEvent) => {
      // Late output must not resurrect a cancelled, timed-out or failed run.
      if (this.store.getRun(requestId)?.status !== "running") return;
      const event: BridgeEvent = compactStreamEvent({
        ...rawEvent,
        requestId,
        projectId: project.id,
        sessionId: session.id,
        payload: {
          ...(rawEvent.payload as Record<string, unknown>),
          clientType: session.clientType
        }
      });
      if (event.type === "turn.completed") {
        // Completion is provisional until the worker has drained and exited cleanly.
        completionEvent = event;
        return;
      }
      if (event.type === "thread.goal.updated") {
        this.notifyThreadGoal(session.id, this.sessionThreadGoal(session.id));
        return;
      }
      if (event.type === "subagent.delta") {
        this.broadcast(session.id, event);
        return;
      }
      const payload = (event.payload ?? {}) as Record<string, any>;
      if (event.type === "tool.output" && eventToolName(payload) === "context_compacted") {
        compactedThisTurn = true;
        hasPostCompactionExecution = false;
      }
      if (isContinuationExecutionEvent(event)) {
        hasExecutionEvidence = true;
        if (compactedThisTurn) hasPostCompactionExecution = true;
      }
      if (event.type === "assistant.delta" || event.type === "assistant.completed") {
        const itemId = String(payload.itemId ?? "assistant");
        assistantTextByItem.set(
          itemId,
          applyTextPatch(assistantTextByItem.get(itemId) ?? "", payload)
        );
      }
      if (event.type === "run.failed") {
        const incoming = String(payload.message ?? payload.reason ?? "");
        const previous = this.store.getMessageByItemId(session.id, `${requestId}:run.failed`);
        if (
          previous?.content &&
          isGenericCodexExecError(incoming) &&
          !isGenericCodexExecError(previous.content)
        ) {
          return;
        }
        const sanitized = resolveFailureMessage(this.store, requestId, incoming, previous?.content);
        if (sanitized && sanitized !== incoming) payload.message = sanitized;
      }
      const terminalEvent = event.type === "run.failed";
      if (event.type === "run.reconnecting") {
        this.reconnecting.add(session.id);
        this.persistRun(session.id, "running", { startedAt, reconnecting: payload });
      } else if (this.reconnecting.delete(session.id) && !terminalEvent) {
        this.persistRun(session.id, "running", { startedAt });
      }
      if (
        [
          "reasoning.delta",
          "assistant.delta",
          "assistant.completed",
          "tool.started",
          "tool.output",
          "file.change",
          "approval.requested"
        ].includes(event.type) &&
        payload.tool !== "client_capabilities"
      ) {
        const run = this.store.getRun(requestId);
        if (run && !run.firstResponseAt) {
          const observedFirstResponseAt =
            typeof payload.firstResponseAt === "number" ? payload.firstResponseAt : Date.now();
          this.store.updateRun(requestId, { firstResponseAt: observedFirstResponseAt });
          this.persistRun(session.id, "running", {
            startedAt,
            firstResponseAt: observedFirstResponseAt
          });
        }
      }
      this.broadcast(session.id, this.persistEvent(session.id, provider.id, event));
      if (event.type === "file.change") {
        const changes = Array.isArray(payload.changes) ? payload.changes : [];
        const paths = changes
          .map((item) =>
            item && typeof item === "object" && typeof (item as { path?: unknown }).path === "string"
              ? (item as { path: string }).path
              : ""
          )
          .filter(Boolean);
        this.emitGlobal({
          type: "project.fs.changed",
          projectId: project.id,
          sessionId: session.id,
          payload: { reason: "file.change", paths }
        });
      }
      if (event.type === "thread.started") {
        const threadId = String(payload.threadId ?? "");
        if (threadId) {
          this.store.updateSession(session.id, { threadId });
          this.store.updateRun(requestId, { threadId });
        }
      }
      if (event.type === "run.failed") {
        this.finishRun(
          session.id,
          "failed",
          {
            startedAt,
            firstResponseAt: payload.firstResponseAt,
            endedAt: typeof payload.endedAt === "number" ? payload.endedAt : Date.now(),
            ...(payload.message || payload.reason
              ? { reason: String(payload.message ?? payload.reason) }
              : {})
          },
          false
        );
      }
    };
    let lockedGoal: ThreadGoal | null = null;
    try {
      if (parsed && "error" in parsed) throw new Error(parsed.error);
      if (codexCommand && command.displayMessage && command.displayMessage.trim() !== command.message.trim())
        throw new Error(`请直接输入 /${codexCommand}，原生命令必须与发送内容一致`);
      if (nativeCodex && !continuationRetry && !failureRetry && command.message.trimStart().startsWith("/"))
        await checkCodexTurnCommand(command.message, command.mode);
      if (codexCommand && command.attachments?.length)
        throw new Error(`Codex /${codexCommand} 仅支持文本，请移除附件后发送`);
      if (codexCommand === "compact" && !session.threadId)
        throw new Error("当前对话还没有可压缩的 Codex 上下文");
      if (goal) {
        if (goal.action !== "start" && goal.action !== "resume") throw new Error("请在工作台直接操作目标状态");
        if (planMode) throw new Error("请切换到执行模式后再启动目标");
        if (goal.action === "resume") {
          const current = this.sessionThreadGoal(session.id);
          if (!current) throw new Error("当前对话没有可恢复的目标");
          const budget = goal.tokenBudget ?? current.tokenBudget;
          if (budget != null && budget <= current.tokensUsed)
            throw new Error(`请用 /goal resume --budget 设置大于 ${current.tokensUsed} 的总预算`);
        }
      }
      if (failureRetry && failureRetryAttempt > 0) {
        const delayMs = failureRetryDelayMs(
          failureRetryAttempt,
          failureRetryBaseDelayMs(settings.failureRetryDelayMs),
          failureRetryMaxDelayMs(settings.failureRetryMaxDelayMs),
          settings.failureRetryBackoff
        );
        if (delayMs > 0) {
          const maxAttempts = failureRetryLimit(settings.failureRetryMaxAttempts);
          const delaySec = Math.max(1, Math.round(delayMs / 1000));
          const retryPayload = {
            message: `将在 ${delaySec} 秒后自动继续执行（第 ${failureRetryAttempt}/${maxAttempts} 次）`,
            ...(command.failureRetryReason ? { reason: command.failureRetryReason } : {}),
            attempt: failureRetryAttempt,
            maxAttempts,
            status: "running" as const,
            startedAt
          };
          this.reconnecting.add(session.id);
          this.persistRun(session.id, "running", { startedAt, reconnecting: retryPayload });
          this.broadcast(session.id, {
            type: "run.reconnecting",
            sessionId: session.id,
            requestId,
            payload: retryPayload
          });
          const proceeded = await this.waitForFailureRetry(session.id, delayMs);
          this.reconnecting.delete(session.id);
          if (
            !proceeded ||
            this.cancelling.has(session.id) ||
            this.store.getRun(requestId)?.status !== "running"
          ) {
            if (this.store.getRun(requestId)?.status === "running") {
              this.finishRun(session.id, "cancelled", { reason: "failure-retry-aborted" });
            }
            return;
          }
          this.persistRun(session.id, "running", { startedAt });
        }
        const latestRetrySettings = this.store.getSettings(runtimeDefaults);
        if (latestRetrySettings.failureRetryEnabled !== true) {
          this.finishRun(session.id, "cancelled", { reason: "failure-retry-disabled" });
          return;
        }
        if (
          failureRetryAttempt > failureRetryLimit(latestRetrySettings.failureRetryMaxAttempts) ||
          !isRetryableTurnFailure(command.failureRetryReason, latestRetrySettings)
        ) {
          this.finishRun(session.id, "cancelled", { reason: "failure-retry-settings-changed" });
          return;
        }
      }
      if (selectedModel?.startsWith("omni:")) {
        if (!this.pluginRuntime) throw new Error("插件模型服务不可用");
        await this.pluginRuntime.run({model:selectedModel,requestId,sessionId:session.id,projectId:project.id,cwd:project.realPath,prompt:runtimeMessage},onRuntimeEvent);
      } else if (process.env.CODEX_OMNI_FAKE_RUNTIME === "1") {
        await this.runFakeTurn({
          requestId,
          projectId: project.id,
          sessionId: session.id,
          message: runtimeMessage,
          onEvent: onRuntimeEvent
        });
      } else {
        const runtimeHome = await ensureClientHome(session.clientType, this.runtimeRoot);
        const resolvedSkills = this.skillsService
          ? await this.skillsService
              .resolveRuntimeSkills({
                projectId: project.id,
                projectRoot: project.realPath,
                clientType: session.clientType,
                providerId: provider.id,
                message: command.message,
                ...(command.invokedSkills?.length ? { invokedSkills: command.invokedSkills } : {})
              })
              .catch(() => undefined)
          : undefined;
        if (this.store.getRun(requestId)?.status !== "running") return;
        await this.worker.run(
          {
            protocolVersion: 1,
            clientType: session.clientType,
            requestId,
            projectId: project.id,
            sessionId: session.id,
            ...(session.threadId ? { threadId: session.threadId } : {}),
            cwd: project.realPath,
            runtimeKey: `${session.clientType}::${project.id}::${session.id}`,
            runtimeHome,
            homeMode:
              provider.homeMode === "native"
                ? "native"
                : provider.homeMode === "api-key"
                  ? "api-key"
                  : "managed",
            ...(provider.settingsJson ? { settingsJson: provider.settingsJson } : {}),
            ...(provider.mcpServersJson ? { mcpServersJson: provider.mcpServersJson } : {}),
            ...(claudeOptions
              ? {
                  claude: {
                    ...claudeOptions,
                    systemPrompt: [claudeOptions.systemPrompt, projectRules]
                      .filter(Boolean)
                      .join("\n\n")
                  }
                }
              : {}),
            ...(claudeOptions && portableContext ? { conversationContext: portableContext } : {}),
            mode: turnOptions.mode,
            supportsThreadGoalEvents: true,
            ...(codexCommand ? { codexCommand } : {}),
            ...(goal?.action === "start" || goal?.action === "resume" ? { goal } : {}),
            ...(review?.target ? { reviewTarget: review.target } : {}),
            ...(nativeContext ? { conversationContext: nativeContext } : {}),
            message: runtimeMessage,
            ...(selectedModel ? { model: selectedModel } : {}),
            ...(command.subagentModel ? { subagentModel: command.subagentModel } : {}),
            ...(selectedReasoningEffort ? { reasoningEffort: selectedReasoningEffort } : {}),
            ...(provider.contextWindow != null ? { contextWindow: provider.contextWindow } : {}),
            ...(provider.autoCompactTokenLimit != null
              ? { autoCompactTokenLimit: provider.autoCompactTokenLimit }
              : {}),
            ...(provider.baseUrl ? { baseUrl: provider.baseUrl } : {}),
            ...(provider.homeMode === "api-key" && provider.apiKey
              ? { apiKey: provider.apiKey }
              : {}),
            ...(provider.configToml ? { configToml: provider.configToml } : {}),
            ...(provider.authJson ? { authJson: provider.authJson } : {}),
            ...(() => {
              const envVars = this.buildMessageEnvVars(provider.envJson);
              return envVars ? { messageEnvVars: envVars } : {};
            })(),
            ...(attachments.length ? { attachments } : {}),
            ...(resolvedSkills ? { skills: resolvedSkills } : {}),
            sandbox: turnOptions.sandbox,
            approvalPolicy: turnOptions.approvalPolicy,
            networkAccessEnabled: turnOptions.networkAccessEnabled
          },
          onRuntimeEvent,
          (runtime) => this.updateRuntime(requestId, runtime)
        );
        const latest = this.store.getSession(session.id);
        if (session.clientType === "codex")
          this.publishRolloutBackfill({
            sessionId: session.id,
            projectId: project.id,
            providerId: provider.id,
            threadId: latest?.threadId ?? session.threadId,
            codexHome: runtimeHome
          });
        try {
          const currentGoal =
            session.clientType === "codex"
              ? readThreadGoal(runtimeHome, latest?.threadId ?? session.threadId)
              : null;
          if (currentGoal && isThreadGoalLocked(currentGoal)) lockedGoal = currentGoal;
        } catch {
          lockedGoal = null;
        }
      }
      const currentRun = this.store.getRun(requestId);
      if (currentRun?.status !== "running") return;
      if (!completionEvent)
        throw new Error(
          session.clientType === "codex"
            ? INCOMPLETE_TURN_MESSAGE
            : `${clientName(session.clientType)} 事件流在返回结果前结束，任务未完成`
        );
      // Rollout/tool events can arrive after the SDK completion event. Publish the
      // terminal event last so replay cursors never skip it.
      const terminal = {
        ...completionEvent,
        seq: Math.max(completionEvent.seq, currentRun.lastSeq + 1)
      };
      const terminalPayload = (terminal.payload ?? {}) as Record<string, unknown>;
      const assistantText = [...assistantTextByItem.values()].join("\n");
      const latestAssistantText = [...assistantTextByItem.values()].at(-1) ?? "";
      const incompleteReason =
        lockedGoal || codexCommand || session.clientType === "claude-code"
          ? undefined
          : continuationRetry &&
              command.continuationRetryReason !== "missing-final-response" &&
              !hasExecutionEvidence
            ? (command.continuationRetryReason ?? "continuation")
            : incompleteTurnReason({
                message: command.message,
                planMode,
                continuationApplied,
                assistantText,
                latestAssistantText,
                hasExecutionEvidence,
                compactedThisTurn,
                hasPostCompactionExecution,
                ...(typeof terminalPayload.hasFinalResponse === "boolean"
                  ? { hasFinalResponse: terminalPayload.hasFinalResponse }
                  : {})
              });
      if (incompleteReason) {
        const noProgressCount = hasExecutionEvidence
          ? 0
          : (command.continuationNoProgressCount ?? 0) + 1;
        const retry =
          this.store.getSettings(runtimeDefaults).continuationEnabled === true &&
          continuationRetryAttempt < MAX_CONTINUATION_ATTEMPTS &&
          noProgressCount < MAX_CONTINUATION_NO_PROGRESS;
        const reason =
          incompleteReason === "missing-final-response"
            ? "上游结束了本轮执行，但没有返回最终答复；任务未确认完成。"
            : continuationRetry
              ? "自动复核后仍未观察到所需执行或验证；任务未确认完成。"
              : incompleteReason === "compaction"
                ? "上游在压缩上下文后只回复下一步计划，未继续执行；任务未完成。"
                : "上游只回复下一步计划，未观察到工具调用或文件变更；任务未完成。";
        const interrupted: BridgeEvent = {
          ...terminal,
          type: "run.interrupted",
          payload: {
            ...terminalPayload,
            status: "interrupted",
            reason,
            completionGuard: {
              reason: incompleteReason,
              upstreamTerminal: terminal.type,
              sdkTerminal: "turn.completed",
              recoveryAttempt: continuationRetryAttempt,
              noProgressCount,
              hasExecutionEvidence,
              compactedThisTurn,
              hasPostCompactionExecution
            }
          }
        };
        // A transport-level completion is not task completion. Persist this
        // decision before publishing any success or starting queued work.
        this.broadcast(session.id, this.persistEvent(session.id, provider.id, interrupted));
        this.finishRun(
          session.id,
          "interrupted",
          { ...(interrupted.payload as Record<string, unknown>), startedAt },
          false
        );
        this.broadcastContinuationNotice(
          session.id,
          provider.id,
          requestId,
          `${reason}${retry ? `正在保留原请求和权限自动续接（第 ${continuationRetryAttempt + 1}/${MAX_CONTINUATION_ATTEMPTS} 次）。` : "已停止自动复核，请查看本轮结果后决定是否继续。"}`,
          retry ? "retrying" : "warning"
        );
        if (!retry) return;
        await this.startTurn({
          ...command,
          ...turnOptions,
          attachments,
          type: "turn.start",
          projectId: project.id,
          sessionId: session.id,
          providerId: provider.id,
          message: command.message,
          continuationRetry: true,
          continuationRetryReason: incompleteReason,
          continuationRetryAttempt: continuationRetryAttempt + 1,
          continuationNoProgressCount: noProgressCount
        });
        return;
      }
      this.broadcast(session.id, this.persistEvent(session.id, provider.id, terminal));
      this.finishRun(session.id, "completed", { ...terminalPayload, startedAt }, false);
      completed = !lockedGoal && (!goal || terminalPayload.goalStatus === "complete");
      if (lockedGoal) {
        try {
          this.persistThreadGoalNotice(session.id, provider.id, requestId, lockedGoal);
        } catch {
          this.notifyThreadGoal(session.id, lockedGoal);
        }
      } else if (
        continuationApplied &&
        !hasExecutionEvidence &&
        !(
          command.continuationRetryReason === "missing-final-response" &&
          terminalPayload.hasFinalResponse === true
        ) &&
        (continuationRetry || assistantText)
      ) {
        this.broadcastContinuationNotice(
          session.id,
          provider.id,
          requestId,
          continuationRetry
            ? "自动复核后仍未观察到工具调用或文件变更，请检查模型权限或重新发送。"
            : "本轮继续请求未观察到工具调用或文件变更，请检查模型回复是否真正完成了工作。",
          "warning"
        );
      }
    } catch (error) {
      completed = false;
      if (this.store.getRun(requestId)?.status === "running") {
        const incoming = error instanceof Error ? error.message : String(error);
        const previous = this.store.getMessageByItemId(session.id, `${requestId}:run.failed`);
        const reason = resolveFailureMessage(this.store, requestId, incoming, previous?.content);
        if (!previous?.content || isGenericCodexExecError(previous.content)) {
          this.store.upsertEventMessage({
            sessionId: session.id,
            role: "error",
            content: reason,
            providerId: provider.id,
            eventType: "run.failed",
            itemId: `${requestId}:run.failed`,
            dataJson: JSON.stringify({
              message: reason,
              status: "failed",
              startedAt,
              runId: requestId
            })
          });
        }
        this.finishRun(session.id, "failed", { startedAt, reason });
      }
    } finally {
      clearTimeout(timeout);
      const cancelled =
        this.cancelling.has(session.id) || this.store.getRun(requestId)?.status === "cancelled";
      this.cancelling.delete(session.id);
      if (completed) void this.startNextQueued(session.id);
      else if (!cancelled && !codexCommand) {
        try {
          await this.maybeRetryAfterFailure({
            sessionId: session.id,
            requestId,
            providerId: provider.id,
            command
          });
        } catch (error) {
          this.broadcast(session.id, {
            type: "server.error",
            sessionId: session.id,
            payload: { message: error instanceof Error ? error.message : String(error) }
          });
        }
      }
    }
  }

  private async runFakeTurn(input: {
    requestId: string;
    projectId: string;
    sessionId: string;
    message: string;
    onEvent: (event: BridgeEvent) => void;
  }) {
    const itemId = "fake-assistant";
    const full = `已收到：${input.message}`;
    const parts = full.match(/.{1,12}/g) ?? [full];
    let text = "";
    let seq = 1;
    const emit = (type: BridgeEvent["type"], payload: Record<string, unknown>) => {
      input.onEvent({
        protocolVersion: 1,
        requestId: input.requestId,
        projectId: input.projectId,
        sessionId: input.sessionId,
        seq: seq++,
        type,
        payload
      });
    };
    for (const part of parts) {
      if (this.cancelling.has(input.sessionId)) return;
      text += part;
      emit("assistant.delta", { itemId, delta: part });
      await new Promise((resolve) => setTimeout(resolve, 15));
    }
    if (this.cancelling.has(input.sessionId)) return;
    emit("assistant.completed", { itemId, text });
    emit("file.change", {
      itemId: "fake-file",
      changes: [
        {
          path: "README.md",
          kind: "add",
          diff: "diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -0,0 +1,2 @@\n+hello\n+world\n"
        }
      ]
    });
    emit("turn.completed", { endedAt: Date.now() });
  }

  private publishRolloutBackfill(input: {
    sessionId: string;
    projectId: string;
    providerId: string;
    threadId: string | null | undefined;
    codexHome: string;
  }) {
    try {
      const changes = backfillSessionRolloutTools({
        store: this.store,
        sessionId: input.sessionId,
        threadId: input.threadId,
        providerId: input.providerId,
        codexHome: input.codexHome
      });
      for (const change of changes) {
        const separator = change.itemId.indexOf(":");
        if (separator <= 0) continue;
        this.broadcast(input.sessionId, {
          protocolVersion: 1,
          requestId: change.itemId.slice(0, separator),
          projectId: input.projectId,
          sessionId: input.sessionId,
          seq: 0,
          type: "tool.output",
          payload: {
            ...rolloutToolPayload(change.event),
            itemId: change.itemId.slice(separator + 1),
            messageId: change.message.id,
            createdAt: change.message.createdAt,
            updatedAt: change.message.updatedAt
          }
        });
      }
    } catch {
      // Rollout recovery is best-effort and must not fail the turn.
    }
  }

  private async captureTurnCheckpoint(
    sessionId: string,
    projectId: string,
    rootPath: string,
    runId: string,
    planMode: boolean
  ) {
    try {
      const snapshot = await captureGitCheckpoint(rootPath);
      this.store.addCheckpoint({
        sessionId,
        projectId,
        runId,
        title: planMode ? "计划前检查点" : "执行前检查点",
        gitHead: snapshot.head,
        gitBranch: snapshot.branch,
        gitStatus: snapshot.status,
        patch: snapshot.patch,
        filesJson: JSON.stringify(snapshot.files)
      });
    } catch {
      // Checkpoint capture is best-effort and must not fail the turn.
    }
  }

  async handle(command: RunCommand, socket: WebSocket) {
    if (command.type === "turn.cancel") {
      this.cancel(command.sessionId);
      return;
    }
    if (command.type === "session.subscribe") {
      this.subscribe(command.sessionId, socket);
      this.sendSessionSnapshot(command.sessionId, socket, {
        ...(command.lastRequestId ? { lastRequestId: command.lastRequestId } : {}),
        ...(typeof command.lastSeq === "number" ? { lastSeq: command.lastSeq } : {})
      });
      return;
    }
    if (command.type === "session.unsubscribe") {
      this.unsubscribe(command.sessionId, socket);
      return;
    }
    if (
      command.type === "turn.start" ||
      command.type === "turn.enqueue" ||
      command.type === "turn.steer" ||
      command.type === "queue.steer" ||
      command.type === "run.retry"
    ) {
      this.subscribe(command.sessionId, socket);
    }
    if (command.type === "task.stop") {
      if (!(await this.worker.stopTask(command.sessionId, command.taskId)))
        throw new Error("当前会话没有可停止的子任务");
      return;
    }
    if (command.type === "approval.respond") return this.respondApproval(command);
    if (command.type === "turn.enqueue") {
      this.queueCommand(command);
      return;
    }
    if (command.type === "turn.steer") {
      await this.steerTurn(command);
      return;
    }
    if (command.type === "queue.steer") {
      await this.steerQueuedTurn(command.sessionId, command.queueId);
      return;
    }
    if (
      (command.type === "queue.remove" || command.type === "queue.update") &&
      this.steeringQueuedTurns.get(command.sessionId)?.queueId === command.queueId
    ) {
      throw new Error("消息正在插入，请稍后再操作");
    }
    if (command.type === "queue.remove") {
      const item = this.store.getQueuedTurn(command.queueId);
      if (item && item.sessionId !== command.sessionId) throw new Error("Queued turn not found");
      if (item) this.store.deleteQueuedTurn(command.queueId);
      const existingRun = this.store.getRunBySourceQueueId(command.queueId);
      this.acknowledgeQueue(
        command.sessionId,
        command.queueId,
        existingRun?.sessionId === command.sessionId ? existingRun.status : "removed"
      );
      this.sendQueueSnapshot(command.sessionId);
      return;
    }
    if (command.type === "queue.update") {
      const item = this.store.getQueuedTurn(command.queueId);
      if (!item || item.sessionId !== command.sessionId) throw new Error("Queued turn not found");
      const options = parseJson<Record<string, unknown>>(item.optionsJson, {});
      if (command.displayMessage) options.displayMessage = command.displayMessage;
      this.store.updateQueuedTurn(command.queueId, command.message, JSON.stringify(options));
      this.sendQueueSnapshot(command.sessionId);
      return;
    }
    if (command.type === "queue.move") {
      const item = this.store.getQueuedTurn(command.queueId);
      if (!item || item.sessionId !== command.sessionId) throw new Error("Queued turn not found");
      this.store.moveQueuedTurn(command.sessionId, command.queueId, command.direction);
      this.sendQueueSnapshot(command.sessionId);
      return;
    }
    if (command.type === "queue.start-next") {
      void this.startNextQueued(command.sessionId);
      return;
    }
    await this.startTurn(command);
  }

  listActiveRuns() {
    return this.store.listRunningRuns().map((run) => {
      const session = this.store.getSession(run.sessionId);
      const project = this.store.getProject(run.projectId);
      const provider = run.providerId ? this.store.getProvider(run.providerId) : null;
      const runtime = this.worker.runtimeInfo(run.sessionId);
      return {
        id: run.id,
        sessionId: run.sessionId,
        sessionTitle: session?.title ?? run.sessionId,
        projectId: run.projectId,
        projectName: project?.name ?? run.projectId,
        providerId: run.providerId,
        providerName: provider?.name ?? null,
        clientType: clientType(session?.clientType ?? provider?.kind),
        threadId: run.threadId,
        status: run.status,
        model: run.model,
        cwd: run.cwd,
        workerPid: runtime?.workerPid ?? run.workerPid,
        codexPid: runtime?.codexPid ?? run.codexPid,
        clientPid: runtime?.clientPid ?? runtime?.codexPid ?? run.codexPid,
        serviceInstanceId: run.serviceInstanceId,
        startedAt: run.startedAt,
        firstResponseAt: run.firstResponseAt,
        lastEventAt: run.lastEventAt,
        heartbeatAt: run.heartbeatAt,
        lastSeq: run.lastSeq,
        subscriberCount: this.subscribers.get(run.sessionId)?.size ?? 0,
        runtimeAlive: Boolean(runtime?.alive),
        reconnecting: parseJson<Record<string, unknown> | null>(run.reconnectingJson, null)
      };
    });
  }
}
