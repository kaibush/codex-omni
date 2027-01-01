import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { onJsonRecord } from "@codex-omni/agent-runtime";
import {
  encodeJsonLine,
  parseReconnectNotice,
  sanitizeCodexExecError,
  type ApprovalResponse,
  type BridgeEvent,
  type BridgeRequest,
  type TurnAttachment
} from "@codex-omni/protocol";
import { isCodexImageAttachment, sanitizeCodexAttachments } from "./codex-input.js";
import { bundledCodexCliPath } from "./codex-versions.js";
import { createCollabRolloutTailer } from "./collab-rollout.js";
import { createAgentThreads } from "./agent-threads.js";
import { codexLaunchOptions } from "./configuration.js";
import { gitMetadataWritableRoots } from "./git-metadata.js";
import { resolveCodexModelRuntimeConfig } from "./model-runtime-config.js";

const HANDSHAKE_TIMEOUT_MS = 30_000;
const STDERR_BUFFER_LIMIT = 32_768;

type RecordValue = Record<string, unknown>;

function asRecord(value: unknown): RecordValue | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : null;
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function asIdList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((entry) => String(entry ?? "").trim()).filter(Boolean);
  if (typeof value === "string" && value.trim()) return [value.trim()];
  return [];
}

function normalizeStatus(raw: unknown, completed: boolean) {
  const value = asString(raw).trim();
  if (!value) return completed ? "completed" : "in_progress";
  if (value === "inProgress") return "in_progress";
  return value;
}

function normalizePatchKind(kind: unknown): "add" | "delete" | "update" {
  if (typeof kind === "string") {
    if (kind === "add" || kind === "delete" || kind === "update") return kind;
    return "update";
  }
  const record = asRecord(kind);
  const type = asString(record?.type);
  if (type === "add" || type === "delete" || type === "update") return type;
  return "update";
}

function normalizeCollabTool(raw: unknown) {
  const value = asString(raw).trim();
  if (!value) return "collab";
  const map: Record<string, string> = {
    spawnAgent: "spawn_agent",
    sendInput: "send_input",
    sendMessage: "send_input",
    followupTask: "send_input",
    interruptAgent: "close_agent",
    resumeAgent: "resume_agent",
    wait: "wait_agent",
    closeAgent: "close_agent"
  };
  return map[value] ?? value;
}

function extractReasoningText(item: RecordValue) {
  const extract = (value: unknown) =>
    Array.isArray(value)
      ? value
          .map((part) => (typeof part === "string" ? part : ""))
          .filter((part) => Boolean(part.trim()))
          .join("\n\n")
      : "";
  const summary = extract(item.summary);
  if (summary) return summary;
  return extract(item.content);
}

function normalizeTokenUsage(value: unknown): Record<string, number> | null {
  const root = asRecord(value);
  if (!root) return null;
  const total = asRecord(root.total) ?? asRecord(root.last) ?? root;
  const result: Record<string, number> = {};
  const map: Array<[string[], string]> = [
    [["inputTokens", "input_tokens"], "input_tokens"],
    [["cachedInputTokens", "cached_input_tokens"], "cached_input_tokens"],
    [["cacheWriteInputTokens", "cache_write_input_tokens"], "cache_write_input_tokens"],
    [["outputTokens", "output_tokens"], "output_tokens"],
    [["reasoningOutputTokens", "reasoning_output_tokens"], "reasoning_output_tokens"],
    [["totalTokens", "total_tokens"], "total_tokens"]
  ];
  for (const [sources, target] of map) {
    for (const source of sources) {
      const num = total[source];
      if (typeof num === "number" && Number.isFinite(num)) {
        result[target] = num;
        break;
      }
    }
  }
  const contextWindow = root.modelContextWindow ?? root.model_context_window;
  if (typeof contextWindow === "number" && Number.isFinite(contextWindow)) {
    result.model_context_window = contextWindow;
  }
  return Object.keys(result).length ? result : null;
}

function numericUsage(value: unknown): Record<string, number> {
  const record = asRecord(value);
  if (!record) return {};
  const result: Record<string, number> = {};
  for (const [key, entry] of Object.entries(record)) {
    if (typeof entry === "number" && Number.isFinite(entry)) result[key] = entry;
  }
  return result;
}

export type AppServerUserInput =
  | { type: "text"; text: string; text_elements: unknown[] }
  | { type: "localImage"; path: string }
  | { type: "skill"; name: string; path: string };

export function buildAppServerInput(
  message: string,
  attachments: TurnAttachment[] | undefined,
  cwd: string,
  invokedSkills?: Array<{ name: string; path: string }>
): AppServerUserInput[] {
  const images = sanitizeCodexAttachments(cwd, attachments).filter(isCodexImageAttachment);
  const input: AppServerUserInput[] = [{ type: "text", text: message, text_elements: [] }];
  for (const item of images) {
    input.push({ type: "localImage", path: item.path });
  }
  const seenSkills = new Set<string>();
  for (const skill of invokedSkills ?? []) {
    const name = skill.name.trim();
    const skillPath = skill.path.trim();
    if (!name || !skillPath || seenSkills.has(skillPath)) continue;
    seenSkills.add(skillPath);
    input.push({ type: "skill", name, path: skillPath });
  }
  return input;
}

export function buildSandboxPolicy(request: BridgeRequest) {
  if (request.sandbox === "danger-full-access") {
    return { type: "dangerFullAccess" as const };
  }
  if (request.sandbox === "read-only") {
    return {
      type: "readOnly" as const,
      networkAccess: request.networkAccessEnabled
    };
  }
  const writableRoots = [request.cwd, ...gitMetadataWritableRoots(request.cwd)];
  return {
    type: "workspaceWrite" as const,
    writableRoots: [...new Set(writableRoots)],
    networkAccess: request.networkAccessEnabled,
    excludeTmpdirEnvVar: false,
    excludeSlashTmp: false
  };
}

export type ApprovalPromptRequest = {
  approvalId: string;
  itemId: string;
  tool: string;
  command: string;
  kind?: "permission" | "question" | "plan" | "elicitation";
  questions?: unknown;
  input?: unknown;
  reason?: string;
};

export type AppServerTurnControls = {
  send: (event: BridgeEvent) => void;
  requestApproval: (prompt: ApprovalPromptRequest) => Promise<ApprovalResponse>;
  pullSteerInput: () => { message: string; attachments?: TurnAttachment[] } | undefined;
  hasSteerInput: () => boolean;
  onSteerInput?: (listener: () => void) => () => void;
  onStopTask?: (handler: (id: string) => Promise<void>) => void;
  codexPathOverride?: string;
};

export async function runCodexAppServerSession(
  request: BridgeRequest,
  controls: AppServerTurnControls
): Promise<{ failed: boolean; exitCode: number }> {
  const startedAt = Date.now();
  let seq = 0;
  let segment = 0;
  let firstResponseAt: number | undefined;
  let activeThreadId = request.threadId ?? "";
  let activeTurnId = "";
  let emittedThreadStarted = false;

  const envelope = (
    type: BridgeEvent["type"],
    payload: unknown,
    ids: { threadId?: string; turnId?: string } = {}
  ): BridgeEvent => ({
    protocolVersion: 1,
    requestId: request.requestId,
    projectId: request.projectId,
    sessionId: request.sessionId,
    ...(ids.threadId ?? activeThreadId ? { threadId: ids.threadId ?? activeThreadId } : {}),
    ...(ids.turnId ?? activeTurnId ? { turnId: ids.turnId ?? activeTurnId } : {}),
    seq: ++seq,
    type,
    payload
  });

  const scopedItemId = (rawId: string) => {
    const value = rawId.trim();
    if (!value) return value;
    return segment > 0 ? `s${segment}:${value}` : value;
  };

  const withTiming = (payload: RecordValue) => {
    firstResponseAt ??= Date.now();
    return { ...payload, startedAt, firstResponseAt };
  };

  const emitFailure = (error: unknown, fallback?: string) => {
    controls.send(
      envelope("run.failed", {
        message: sanitizeCodexExecError(
          error instanceof Error ? error.message : String(error),
          fallback
        ),
        status: "failed",
        startedAt,
        firstResponseAt,
        endedAt: Date.now()
      })
    );
  };

  controls.send(
    envelope("run.started", {
      runtimeKey: request.runtimeKey,
      providerConfigured: Boolean(request.apiKey || request.authJson),
      startedAt
    })
  );

  let initialInput: AppServerUserInput[];
  try {
    // Validate and resolve attachments before launching the CLI subprocess.
    initialInput = buildAppServerInput(
      request.message,
      request.attachments,
      request.cwd,
      request.skills?.invoked
    );
  } catch (error) {
    emitFailure(error);
    return { failed: true, exitCode: 1 };
  }

  let launch: ReturnType<typeof codexLaunchOptions>;
  let modelRuntime: ReturnType<typeof resolveCodexModelRuntimeConfig>;
  try {
    modelRuntime = resolveCodexModelRuntimeConfig(request);
    launch = codexLaunchOptions(request);
  } catch (error) {
    emitFailure(error);
    return { failed: true, exitCode: 1 };
  }

  const binary = controls.codexPathOverride || bundledCodexCliPath();
  if (!binary) {
    emitFailure(new Error("找不到内置 Codex CLI，无法启动流式会话"));
    return { failed: true, exitCode: 1 };
  }

  const configOverrides = [
    ...(launch.configOverrides ?? []),
    // The CLI otherwise encodes untrusted skill hints as a function_call_output
    // with no corresponding call_id, which strict Responses providers reject.
    ...(request.skills?.implicitSkillContext ? ["features.untrusted_as_tool_output=false"] : []),
    ...(request.subagentModel
      ? [`agents.default_subagent_model=${JSON.stringify(request.subagentModel)}`]
      : []),
    ...(modelRuntime.contextWindow ? [`model_context_window=${modelRuntime.contextWindow}`] : []),
    ...(modelRuntime.autoCompactTokenLimit
      ? [`model_auto_compact_token_limit=${modelRuntime.autoCompactTokenLimit}`]
      : []),
    `sandbox_workspace_write.network_access=${request.networkAccessEnabled}`
  ];

  const args = ["app-server", "--stdio", ...configOverrides.flatMap((entry) => ["-c", entry])];

  let child: ChildProcessWithoutNullStreams;
  try {
    child = spawn(binary, args, {
      cwd: request.cwd,
      env: launch.env,
      stdio: ["pipe", "pipe", "pipe"]
    });
  } catch (error) {
    emitFailure(error);
    return { failed: true, exitCode: 1 };
  }

  let stderrBuffer = "";
  child.stderr.on("data", (chunk: Buffer | string) => {
    stderrBuffer += String(chunk);
    if (stderrBuffer.length > STDERR_BUFFER_LIMIT) {
      stderrBuffer = stderrBuffer.slice(stderrBuffer.length - STDERR_BUFFER_LIMIT);
    }
  });

  const collabTailer = createCollabRolloutTailer(request.runtimeHome);
  if (request.threadId) collabTailer.setThreadId(request.threadId, { fromEnd: true });
  const seenNativeToolItems = new Set<string>();
  const flushCollab = () => {
    for (const event of collabTailer.flush()) {
      agents.observe(activeThreadId, event.tool, event.receiverThreadIds ?? []);
      const key = `${event.tool}:${event.itemId}`;
      if (event.tool === "view_image" && seenNativeToolItems.has("view_image")) continue;
      if (seenNativeToolItems.has(event.itemId) || seenNativeToolItems.has(key)) continue;
      const phase = event.phase === "started" ? "started" : "completed";
      controls.send(
        envelope(
          phase === "started" ? "tool.started" : "tool.output",
          withTiming({
            ...event,
            itemId: scopedItemId(String(event.itemId ?? "")),
            phase,
            status: event.status ?? (phase === "started" ? "in_progress" : "completed")
          })
        )
      );
    }
  };
  const collabTimer = setInterval(flushCollab, 250);
  collabTimer.unref();

  let rpcId = 0;
  let closed = false;
  let lastFailureMessage = "";
  let uncountedReconnects = 0;
  let fatalFailed = false;
  let latestUsage: Record<string, number> | null = null;

  const pendingRpc = new Map<
    number,
    { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: NodeJS.Timeout }
  >();

  type TurnSettler = {
    resolve: (result: { status: string; errorMessage?: string }) => void;
    reject: (error: Error) => void;
  };
  let currentTurnSettler: TurnSettler | null = null;
  let segmentHasFinalResponse = false;
  let reviewResult: { itemId: string; text: string } | undefined;
  let turnUserMessageCount = 0;
  let liveSteerBlockedForTurn = false;
  let liveSteerPromise: Promise<void> | null = null;
  type SteerInput = { message: string; attachments?: TurnAttachment[] };
  const deferredSteers: SteerInput[] = [];
  const hasPendingSteer = () => deferredSteers.length > 0 || controls.hasSteerInput();
  const pullNextSteer = (): SteerInput | undefined =>
    deferredSteers.shift() ?? controls.pullSteerInput();
  const streamedMessageText = new Map<string, string>();
  const streamedReasoningText = new Map<string, string>();
  const streamedReasoningSource = new Map<string, "summary" | "raw">();
  const beginSegment = () => {
    collabTailer.beginSegment();
    segmentHasFinalResponse = false;
    reviewResult = undefined;
    turnUserMessageCount = 0;
    uncountedReconnects = 0;
    streamedMessageText.clear();
    streamedReasoningText.clear();
    streamedReasoningSource.clear();
    activeTurnId = "";
  };

  // thread/goal/set owns the whole sequence of turns. A completed turn can
  // precede either a new turn or the final goal notification in the same read.
  let goalStatus = "";
  let goalWait: NodeJS.Timeout | undefined;
  const waitForGoalTurn = () => {
    clearTimeout(goalWait);
    goalWait = setTimeout(() => {
      currentTurnSettler?.reject(new Error("Codex 未启动目标回合，请检查目标状态后再恢复"));
    }, HANDSHAKE_TIMEOUT_MS);
    goalWait.unref();
  };

  const writeRpc = (payload: unknown) => {
    if (closed || child.stdin.destroyed || !child.stdin.writable) return;
    child.stdin.write(encodeJsonLine(payload));
  };

  const callRpc = <T = RecordValue>(method: string, params: unknown, timeoutMs = HANDSHAKE_TIMEOUT_MS) => {
    if (closed) {
      return Promise.reject(new Error(lastFailureMessage || "Codex app-server 已退出"));
    }
    return new Promise<T>((resolve, reject) => {
      const id = ++rpcId;
      const timer = setTimeout(() => {
        pendingRpc.delete(id);
        reject(new Error(`Codex app-server 请求 ${method} 超时`));
      }, timeoutMs);
      timer.unref();
      pendingRpc.set(id, {
        resolve: (value) => resolve(value as T),
        reject,
        timer
      });
      writeRpc({ id, method, params });
    });
  };

  const agents = createAgentThreads(
    callRpc,
    (payload) => {
      controls.send(envelope("tool.output", payload));
    },
    (payload) => {
      controls.send(envelope("subagent.delta", payload));
    }
  );
  controls.onStopTask?.(agents.stop);
  const agentTimer = setInterval(agents.poll, 800);
  agentTimer.unref();

  const failPending = (reason: Error) => {
    closed = true;
    for (const entry of pendingRpc.values()) {
      clearTimeout(entry.timer);
      entry.reject(reason);
    }
    pendingRpc.clear();
    if (currentTurnSettler) {
      const settler = currentTurnSettler;
      currentTurnSettler = null;
      settler.reject(reason);
    }
  };

  const flushLiveSteers = () => {
    if (liveSteerPromise) return liveSteerPromise;
    const run = async () => {
      while (
        !closed &&
        !liveSteerBlockedForTurn &&
        currentTurnSettler &&
        activeThreadId &&
        activeTurnId &&
        hasPendingSteer()
      ) {
        const steered = pullNextSteer();
        if (!steered) break;
        const expectedTurnId = activeTurnId;
        let input: AppServerUserInput[];
        try {
          input = buildAppServerInput(steered.message, steered.attachments, request.cwd);
        } catch {
          continue;
        }
        try {
          await callRpc(
            "turn/steer",
            {
              threadId: activeThreadId,
              expectedTurnId,
              input
            },
            HANDSHAKE_TIMEOUT_MS
          );
        } catch {
          // If the active turn finished concurrently or cannot be steered (e.g. /compact),
          // keep the message at the front so the post-turn loop runs it immediately next.
          deferredSteers.unshift(steered);
          liveSteerBlockedForTurn = true;
          break;
        }
      }
    };
    liveSteerPromise = run().finally(() => {
      liveSteerPromise = null;
      if (
        !closed &&
        !liveSteerBlockedForTurn &&
        currentTurnSettler &&
        activeThreadId &&
        activeTurnId &&
        hasPendingSteer()
      ) {
        void flushLiveSteers();
      }
    });
    return liveSteerPromise;
  };

  const unsubscribeSteer = controls.onSteerInput?.(() => {
    void flushLiveSteers();
  });

  const promptApproval = async (prompt: ApprovalPromptRequest): Promise<ApprovalResponse> => {
    controls.send(envelope("approval.requested", withTiming(prompt)));
    return controls.requestApproval(prompt);
  };

  const handleServerRequest = async (id: unknown, method: string, params: RecordValue) => {
    const itemId = scopedItemId(asString(params.itemId) || asString(params.callId) || String(id));
    if (method === "item/commandExecution/requestApproval" || method === "execCommandApproval") {
      const command =
        asString(params.command) ||
        (Array.isArray(params.command) ? params.command.map(String).join(" ") : "") ||
        asString(params.reason) ||
        "执行命令";
      const reason = asString(params.reason);
      const response = await promptApproval({
        approvalId: asString(params.approvalId) || randomUUID(),
        itemId,
        tool: "command",
        command,
        kind: "permission",
        ...(reason ? { reason } : {}),
        input: params
      });
      writeRpc({ id, result: { decision: response.decision } });
      return;
    }
    if (method === "item/fileChange/requestApproval" || method === "applyPatchApproval") {
      const reason = asString(params.reason);
      const command = reason || asString(params.grantRoot) || "修改工作区文件";
      const response = await promptApproval({
        approvalId: randomUUID(),
        itemId,
        tool: "file_change",
        command,
        kind: "permission",
        ...(reason ? { reason } : {}),
        input: params
      });
      writeRpc({ id, result: { decision: response.decision } });
      return;
    }
    if (method === "item/tool/requestUserInput") {
      const response = await promptApproval({
        approvalId: randomUUID(),
        itemId,
        tool: "request_user_input",
        command: "Codex 需要你回答问题",
        kind: "question",
        questions: params.questions,
        input: params
      });
      const answers: Record<string, { answers: string[] }> = {};
      if (response.answers) {
        for (const [key, value] of Object.entries(response.answers)) {
          answers[key] = { answers: [value] };
        }
      }
      writeRpc({ id, result: { answers } });
      return;
    }
    // Decline unknown interactive requests instead of deadlocking the server.
    writeRpc({ id, result: { decision: "decline" } });
  };

  const emitThreadStartedOnce = (threadId: string) => {
    const cleaned = threadId.trim();
    if (!cleaned) return;
    activeThreadId = cleaned;
    collabTailer.setThreadId(cleaned, { fromEnd: Boolean(request.threadId) });
    if (emittedThreadStarted) return;
    emittedThreadStarted = true;
    controls.send(envelope("thread.started", { threadId: cleaned }, { threadId: cleaned }));
  };

  const handleItemLifecycle = (item: RecordValue, completed: boolean) => {
    const type = asString(item.type);
    const rawId = asString(item.id) || `item-${seq + 1}`;
    const itemId = scopedItemId(rawId);
    const phase = completed ? "completed" : "started";

    if (type === "userMessage") {
      if (!completed) return;
      turnUserMessageCount += 1;
      if (turnUserMessageCount > 1) {
        // Live `turn/steer` injected a follow-up user message inside the active turn.
        // Advance the segment prefix so any reused item ids remain isolated.
        segment += 1;
        collabTailer.beginSegment();
        segmentHasFinalResponse = false;
        streamedMessageText.clear();
        streamedReasoningText.clear();
        streamedReasoningSource.clear();
      }
      return;
    }

    if (type === "exitedReviewMode" && completed) {
      // Some CLI versions follow this item with the same review as an agentMessage.
      reviewResult = { itemId, text: asString(item.review) };
      return;
    }

    if (type === "agentMessage") {
      if (!completed) return;
      const text = asString(item.text);
      const messagePhase = asString(item.phase);
      const streamed = streamedMessageText.get(itemId) ?? "";
      const finalText = text || streamed;
      if (!finalText && !streamed) return;
      controls.send(
        envelope(
          "assistant.completed",
          withTiming({
            itemId,
            phase: "completed",
            ...(messagePhase ? { messagePhase } : {}),
            text: finalText
          })
        )
      );
      // Commentary messages emitted before tool work are progress notices, not final answers.
      if (messagePhase !== "commentary" && finalText.trim()) {
        segmentHasFinalResponse = true;
      }
      return;
    }

    if (type === "reasoning") {
      if (!completed) return;
      const extracted = extractReasoningText(item);
      const streamed = streamedReasoningText.get(itemId) ?? "";
      const finalText = extracted || streamed;
      if (!finalText.trim()) return;
      controls.send(
        envelope(
          "reasoning.delta",
          withTiming({
            itemId,
            phase: "completed",
            text: finalText
          })
        )
      );
      return;
    }

    if (type === "commandExecution") {
      seenNativeToolItems.add(rawId);
      segmentHasFinalResponse = false;
      controls.send(
        envelope(
          completed ? "tool.output" : "tool.started",
          withTiming({
            itemId,
            tool: "command",
            command: asString(item.command),
            exitCode: typeof item.exitCode === "number" ? item.exitCode : undefined,
            status: normalizeStatus(item.status, completed),
            phase,
            ...(completed ? { output: asString(item.aggregatedOutput) } : {})
          })
        )
      );
      return;
    }

    if (type === "fileChange") {
      seenNativeToolItems.add(rawId);
      segmentHasFinalResponse = false;
      const rawChanges = Array.isArray(item.changes) ? item.changes : [];
      const changes = rawChanges
        .map((entry) => asRecord(entry))
        .filter((entry): entry is RecordValue => Boolean(entry))
        .map((entry) => ({
          path: asString(entry.path),
          kind: normalizePatchKind(entry.kind),
          ...(asString(entry.diff) ? { diff: asString(entry.diff) } : {})
        }))
        .filter((entry) => Boolean(entry.path));
      controls.send(
        envelope(
          "file.change",
          withTiming({
            itemId,
            changes,
            status: normalizeStatus(item.status, completed),
            phase
          })
        )
      );
      return;
    }

    if (type === "mcpToolCall") {
      seenNativeToolItems.add(rawId);
      segmentHasFinalResponse = false;
      controls.send(
        envelope(
          completed ? "tool.output" : "tool.started",
          withTiming({
            itemId,
            tool: `mcp__${asString(item.server)}__${asString(item.tool)}`,
            input: item.arguments,
            result: item.result,
            error: item.error,
            status: normalizeStatus(item.status, completed),
            phase
          })
        )
      );
      return;
    }

    if (type === "webSearch") {
      seenNativeToolItems.add(rawId);
      segmentHasFinalResponse = false;
      controls.send(
        envelope(
          completed ? "tool.output" : "tool.started",
          withTiming({
            itemId,
            tool: "web_search",
            query: asString(item.query),
            status: completed ? "completed" : "in_progress",
            phase
          })
        )
      );
      return;
    }

    if (type === "imageView") {
      seenNativeToolItems.add(rawId);
      seenNativeToolItems.add("view_image");
      segmentHasFinalResponse = false;
      const filePath = asString(item.path);
      controls.send(
        envelope(
          completed ? "tool.output" : "tool.started",
          withTiming({
            itemId,
            tool: "view_image",
            path: filePath,
            input: filePath ? { path: filePath } : undefined,
            status: completed ? "completed" : "in_progress",
            phase
          })
        )
      );
      return;
    }

    if (type === "collabAgentToolCall") {
      agents.observe(
        activeThreadId,
        normalizeCollabTool(item.tool),
        asIdList(item.receiverThreadIds)
      );
      seenNativeToolItems.add(rawId);
      segmentHasFinalResponse = false;
      controls.send(
        envelope(
          completed ? "tool.output" : "tool.started",
          withTiming({
            itemId,
            tool: normalizeCollabTool(item.tool),
            prompt: asString(item.prompt) || undefined,
            senderThreadId: asString(item.senderThreadId) || undefined,
            receiverThreadIds: asIdList(item.receiverThreadIds),
            agentStatus: item.agentsStates,
            status: normalizeStatus(item.status, completed),
            phase
          })
        )
      );
      return;
    }

    if (type === "contextCompaction") {
      if (!completed) return;
      controls.send(
        envelope(
          "tool.output",
          withTiming({
            itemId,
            tool: "context_compacted",
            output: "Codex 已压缩上下文",
            status: "completed",
            phase: "completed"
          })
        )
      );
      return;
    }

    if (type === "plan" && completed) {
      const planText = asString(item.text);
      if (planText.trim()) {
        controls.send(
          envelope(
            "tool.output",
            withTiming({
              itemId,
              tool: "plan",
              output: planText,
              status: "completed",
              phase: "completed"
            })
          )
        );
      }
    }
  };

  const handleNotification = (method: string, params: RecordValue) => {
    const threadId = asString(params.threadId) || asString(asRecord(params.thread)?.id);
    if (threadId && activeThreadId && threadId !== activeThreadId) {
      // Route sub-agent thread deltas to dedicated subagent.delta stream without polluting the primary timeline.
      agents.handleNotification(method, params, activeThreadId);
      return;
    }

    if (method === "thread/started") {
      if (threadId) emitThreadStartedOnce(threadId);
      return;
    }

    if (method === "thread/goal/updated" || method === "thread/goal/cleared") {
      const goal = asRecord(params.goal);
      goalStatus = asString(goal?.status) || "cleared";
      // A running server may spawn a newer worker during an in-place build.
      // Older protocol-v1 readers reject unknown event types and kill the run.
      if (request.supportsThreadGoalEvents) controls.send(envelope("thread.goal.updated", { goal }));
      if (goalWait && segment > 0 && goalStatus !== "active") {
        clearTimeout(goalWait);
        goalWait = undefined;
        currentTurnSettler?.resolve({ status: "completed" });
        currentTurnSettler = null;
      }
      return;
    }

    if (method === "turn/started") {
      if (goalWait) {
        clearTimeout(goalWait);
        goalWait = undefined;
        if (segment > 0) beginSegment();
      }
      const turn = asRecord(params.turn);
      const id = asString(turn?.id);
      if (id) activeTurnId = id;
      controls.send(envelope("turn.started", {}, activeTurnId ? { turnId: activeTurnId } : {}));
      if (activeTurnId) void flushLiveSteers();
      return;
    }

    if (method === "item/agentMessage/delta") {
      const delta = asString(params.delta);
      if (!delta) return;
      const itemId = scopedItemId(asString(params.itemId) || "assistant");
      streamedMessageText.set(itemId, (streamedMessageText.get(itemId) ?? "") + delta);
      controls.send(
        envelope(
          "assistant.delta",
          withTiming({
            itemId,
            phase: "updated",
            delta
          })
        )
      );
      return;
    }

    if (method === "item/reasoning/summaryPartAdded") {
      const itemId = scopedItemId(asString(params.itemId) || "reasoning");
      const current = streamedReasoningText.get(itemId) ?? "";
      if (current.trim() && !current.endsWith("\n\n")) {
        const separator = current.endsWith("\n") ? "\n" : "\n\n";
        streamedReasoningText.set(itemId, current + separator);
        controls.send(
          envelope(
            "reasoning.delta",
            withTiming({
              itemId,
              phase: "updated",
              delta: separator
            })
          )
        );
      }
      return;
    }

    if (method === "item/reasoning/summaryTextDelta" || method === "item/reasoning/textDelta") {
      const delta = asString(params.delta);
      if (!delta) return;
      const itemId = scopedItemId(asString(params.itemId) || "reasoning");
      const incomingSource = method === "item/reasoning/summaryTextDelta" ? "summary" : "raw";
      const existingSource = streamedReasoningSource.get(itemId);
      // Avoid duplicating reasoning when a model emits both summary and raw trace deltas.
      if (existingSource && existingSource !== incomingSource) return;
      streamedReasoningSource.set(itemId, incomingSource);
      streamedReasoningText.set(itemId, (streamedReasoningText.get(itemId) ?? "") + delta);
      controls.send(
        envelope(
          "reasoning.delta",
          withTiming({
            itemId,
            phase: "updated",
            delta
          })
        )
      );
      return;
    }

    if (method === "item/commandExecution/outputDelta") {
      const delta = asString(params.delta);
      if (!delta) return;
      const itemId = scopedItemId(asString(params.itemId) || "command");
      controls.send(
        envelope(
          "tool.output",
          withTiming({
            itemId,
            tool: "command",
            status: "in_progress",
            phase: "updated",
            outputDelta: delta
          })
        )
      );
      return;
    }

    if (method === "turn/plan/updated") {
      const plan = Array.isArray(params.plan) ? params.plan : [];
      const items = plan
        .map((entry) => asRecord(entry))
        .filter((entry): entry is RecordValue => Boolean(entry))
        .map((entry) => ({
          text: asString(entry.step),
          status: asString(entry.status) || "pending",
          completed: asString(entry.status) === "completed"
        }))
        .filter((entry) => Boolean(entry.text));
      if (!items.length) return;
      controls.send(
        envelope(
          "tool.output",
          withTiming({
            itemId: scopedItemId("turn-plan"),
            tool: "update_plan",
            items,
            status: items.every((item) => item.completed) ? "completed" : "in_progress",
            phase: "updated"
          })
        )
      );
      return;
    }

    if (method === "thread/tokenUsage/updated") {
      const parsed = normalizeTokenUsage(params.tokenUsage);
      if (parsed) latestUsage = { ...(latestUsage ?? {}), ...parsed };
      return;
    }

    if (method === "item/started" || method === "item/completed") {
      uncountedReconnects = 0;
      const item = asRecord(params.item);
      if (item) handleItemLifecycle(item, method === "item/completed");
      flushCollab();
      return;
    }

    if (method === "error") {
      const err = asRecord(params.error);
      const baseMessage = asString(err?.message) || asString(params.message) || "Codex 运行异常";
      const details = asString(err?.additionalDetails);
      const combined = details ? `${baseMessage} (${details})` : baseMessage;
      const reconnecting = parseReconnectNotice(combined);
      const willRetry = params.willRetry === true;

      if (willRetry) {
        if (reconnecting) {
          controls.send(
            envelope("run.reconnecting", {
              ...reconnecting,
              status: "running",
              startedAt,
              firstResponseAt
            })
          );
        } else {
          uncountedReconnects += 1;
          controls.send(
            envelope("run.reconnecting", {
              message: combined,
              reason: details || combined,
              attempt: uncountedReconnects,
              maxAttempts: Math.max(5, uncountedReconnects),
              status: "running",
              startedAt,
              firstResponseAt
            })
          );
        }
        if (combined) lastFailureMessage = combined;
        return;
      }

      lastFailureMessage = reconnecting?.reason ?? combined;
      return;
    }

    if (method === "turn/completed") {
      flushCollab();
      const turn = asRecord(params.turn);
      const status = asString(turn?.status) || "completed";
      if (status === "completed" && !segmentHasFinalResponse && reviewResult?.text.trim()) {
        controls.send(envelope("assistant.completed", withTiming({ ...reviewResult, phase: "completed" })));
        segmentHasFinalResponse = true;
      }
      const err = asRecord(turn?.error);
      const errMessage = [asString(err?.message), asString(err?.additionalDetails)]
        .filter(Boolean)
        .join(" ");
      if (errMessage) lastFailureMessage = errMessage;
      if (request.codexCommand === "goal" && status === "completed" && goalStatus === "active") {
        segment += 1;
        activeTurnId = "";
        waitForGoalTurn();
        return;
      }
      if (currentTurnSettler) {
        const settler = currentTurnSettler;
        currentTurnSettler = null;
        settler.resolve({
          status,
          ...(errMessage ? { errorMessage: errMessage } : {})
        });
      }
    }
  };

  const stopReading = onJsonRecord(child.stdout, request.requestId, (message) => {
    if (!message) return;

    // Response to our RPC request
    if (message.id !== undefined && typeof message.method !== "string") {
      const id = Number(message.id);
      const entry = pendingRpc.get(id);
      if (!entry) return;
      pendingRpc.delete(id);
      clearTimeout(entry.timer);
      if (message.error) {
        const err = asRecord(message.error);
        const msg = asString(err?.message) || "Codex app-server RPC 失败";
        const data = asRecord(err?.data);
        const detail = asString(data?.detail);
        entry.reject(new Error(detail ? `${msg}: ${detail}` : msg));
      } else {
        entry.resolve(message.result);
      }
      return;
    }

    // Server-initiated request requiring a JSON-RPC reply
    if (message.id !== undefined && typeof message.method === "string") {
      void handleServerRequest(message.id, message.method, asRecord(message.params) ?? {}).catch(
        (error) => {
          writeRpc({
            id: message.id,
            error: {
              code: -32000,
              message: error instanceof Error ? error.message : String(error)
            }
          });
        }
      );
      return;
    }

    // Server notification
    if (typeof message.method === "string") {
      handleNotification(message.method, asRecord(message.params) ?? {});
    }
  });

  child.on("error", (error) => {
    failPending(error);
  });
  // `exit` can precede the final RPC response or completion notification.
  // Reject pending work only once stdout and stderr have drained.
  child.on("close", (code, signal) => {
    const detail = signal ? `signal ${signal}` : `code ${code ?? 1}`;
    const stderrText = stderrBuffer.trim();
    const fallback = lastFailureMessage || stderrText || `Codex app-server exited with ${detail}`;
    failPending(new Error(fallback));
  });
  child.stdin.on("error", () => {
    // Handled by child close listener.
  });

  try {
    await callRpc("initialize", {
      clientInfo: { name: "codex-backend", version: "" },
      capabilities: { experimentalApi: true }
    });
    writeRpc({ method: "initialized" });

    const extraSkillRoots = request.skills?.extraRoots?.filter((item) => item.trim());
    if (extraSkillRoots?.length) {
      try {
        await callRpc("skills/extraRoots/set", { extraRoots: [...new Set(extraSkillRoots)] });
      } catch {
        // Older Codex CLI binaries may not expose skills/extraRoots/set; continue safely.
      }
    }

    const threadMethod = request.threadId ? "thread/resume" : "thread/start";
    const threadParams: RecordValue = {
      ...(request.threadId ? { threadId: request.threadId, excludeTurns: true } : {}),
      cwd: request.cwd,
      sandbox: request.sandbox,
      approvalPolicy: request.approvalPolicy,
      ...(request.model ? { model: request.model } : {}),
      ...(request.reasoningEffort
        ? { config: { model_reasoning_effort: request.reasoningEffort } }
        : {})
    };
    const threadResult = await callRpc<RecordValue>(threadMethod, threadParams);
    const resolvedThreadId =
      asString(asRecord(threadResult?.thread)?.id) || request.threadId || "";
    if (!resolvedThreadId) {
      throw new Error(`Codex ${threadMethod} 未返回 threadId`);
    }
    emitThreadStartedOnce(resolvedThreadId);

    // Native review targets and goals have no turn/start input. Preserve
    // imported history and workspace rules as user context, outside the goal.
    if ((request.goal || request.reviewTarget) && request.conversationContext) {
      await callRpc("thread/inject_items", {
        threadId: activeThreadId,
        items: [{ type: "message", role: "user", content: [{ type: "input_text", text: request.conversationContext }] }]
      });
    }

    const sandboxPolicy = buildSandboxPolicy(request);
    let nextInput: AppServerUserInput[] = initialInput;

    while (true) {
      beginSegment();
      const command = segment === 0 ? request.codexCommand : undefined;
      liveSteerBlockedForTurn = Boolean(command);

      const turnSettled = new Promise<{ status: string; errorMessage?: string }>(
        (resolve, reject) => {
          currentTurnSettler = { resolve, reject };
        }
      );

      const turnParams: RecordValue = {
        threadId: activeThreadId,
        input: nextInput,
        cwd: request.cwd,
        approvalPolicy: request.approvalPolicy,
        sandboxPolicy,
        ...(request.model ? { model: request.model } : {}),
        ...(request.reasoningEffort ? { effort: request.reasoningEffort } : {})
      };
      if (request.skills) {
        const hints = request.skills.implicitSkillContext;
        turnParams.additionalContext = hints
          ? { skills: { kind: "untrusted", name: "available_skill_descriptions", value: hints } }
          : {};
      }

      let start: Promise<RecordValue>;
      if (command === "compact") {
        start = callRpc("thread/compact/start", { threadId: activeThreadId });
      } else if (command === "review") {
        const instructions = request.message.trim();
        start = callRpc("review/start", {
          threadId: activeThreadId,
          target: request.reviewTarget ?? (instructions ? { type: "custom", instructions } : { type: "uncommittedChanges" }),
          delivery: "inline"
        });
      } else if (command === "goal") {
        const goal = request.goal;
        if (!goal || (goal.action === "resume" && !request.threadId)) throw new Error("缺少有效的 Codex 目标");
        goalStatus = "active";
        waitForGoalTurn();
        start = callRpc("thread/goal/set", {
          threadId: activeThreadId,
          origin: "user",
          status: "active",
          ...(goal.action === "start" ? { objective: goal.objective, tokenBudget: goal.tokenBudget ?? null }
            : { tokenBudget: goal.tokenBudget })
        }).then((result) => {
          const status = asString(asRecord(result.goal)?.status);
          if (status && status !== "active" && goalWait && !segment)
            throw new Error(`Codex 目标未激活（${status}），请检查额度和目标状态`);
          return result;
        });
      } else {
        start = callRpc("turn/start", turnParams);
      }
      // On a rejected RPC the worker can exit before turn/completed. Observe both promises.
      const [, outcome] = await Promise.all([
        start.then((result) => {
          const startedTurnId = asString(asRecord(result.turn)?.id);
          if (startedTurnId) activeTurnId = startedTurnId;
          if (activeTurnId) void flushLiveSteers();
        }),
        turnSettled
      ]);
      if (liveSteerPromise) {
        await liveSteerPromise;
      }
      activeTurnId = "";
      flushCollab();

      if (outcome.status === "failed") {
        fatalFailed = true;
        emitFailure(outcome.errorMessage || lastFailureMessage || "Codex 回合执行失败", lastFailureMessage);
        return { failed: true, exitCode: 1 };
      }

      if (outcome.status === "interrupted") {
        if (hasPendingSteer()) {
          const steered = pullNextSteer()!;
          nextInput = buildAppServerInput(steered.message, steered.attachments, request.cwd);
          segment += 1;
          continue;
        }
        fatalFailed = true;
        emitFailure(lastFailureMessage || "Codex 回合已中断", lastFailureMessage);
        return { failed: true, exitCode: 1 };
      }

      await agents.drain();
      // If a steer arrived right as the turn was finishing (or mid-turn steer was rejected),
      // continue on the same resident app-server thread under a fresh segment prefix.
      if (hasPendingSteer()) {
        const steered = pullNextSteer()!;
        nextInput = buildAppServerInput(steered.message, steered.attachments, request.cwd);
        segment += 1;
        continue;
      }

      const rolloutUsage = collabTailer.latestTokenUsage();
      const mergedUsage = {
        ...numericUsage(latestUsage),
        ...numericUsage(rolloutUsage)
      };
      const hasFinalResponse = collabTailer.hasFinalResponse() ?? segmentHasFinalResponse;
      controls.send(
        envelope("turn.completed", {
          usage: mergedUsage,
          ...(command === "goal" ? { goalStatus } : {}),
          status: "completed",
          hasFinalResponse,
          startedAt,
          firstResponseAt,
          endedAt: Date.now()
        })
      );
      return { failed: false, exitCode: 0 };
    }
  } catch (error) {
    if (!fatalFailed) {
      emitFailure(error, lastFailureMessage || stderrBuffer.trim());
    }
    return { failed: true, exitCode: 1 };
  } finally {
    clearTimeout(goalWait);
    unsubscribeSteer?.();
    clearInterval(agentTimer);
    clearInterval(collabTimer);
    flushCollab();
    stopReading();
    closed = true;
    for (const entry of pendingRpc.values()) {
      clearTimeout(entry.timer);
    }
    pendingRpc.clear();
    try {
      if (!child.stdin.destroyed) child.stdin.end();
    } catch {
      /* ignore */
    }
    try {
      if (!child.killed && child.exitCode === null) child.kill("SIGTERM");
    } catch {
      /* ignore */
    }
  }
}
