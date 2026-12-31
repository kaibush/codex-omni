import { z } from "zod/v3";
import {
  approvalResponseFields,
  claudeOptionsSchema,
  clientTypeSchema,
  codexReasoningEffortSchema
} from "./clients.js";
import { runtimeSkillsConfigSchema } from "./skills.js";
import { codexCommandSchema, goalRequestSchema, reviewTargetSchema } from "./codex-commands.js";
export * from "./codex-commands.js";
export * from "./clients.js";
export * from "./codex-config.js";
export * from "./failure-retry.js";
export * from "./json-line.js";
export * from "./skills.js";
export * from "./skill-recommendations.js";

export type SubagentDeltaPayload = {
  agentThreadId: string;
  kind: "reasoning" | "message" | "command" | "state" | "item_done";
  itemId?: string | undefined;
  delta?: string | undefined;
  text?: string | undefined;
  command?: string | undefined;
  status?: string | undefined;
  at?: number | undefined;
};

export type AgentEntry = {
  id: string;
  runId: string;
  name: string;
  model?: string;
  parentId: string;
  prompt: string;
  status: "running" | "idle" | "completed" | "failed" | "stopped" | "unknown";
  startedAt: number;
  updatedAt: number;
  controllable: boolean;
  logs: { id: string; at: number; title: string; text: string; status: string }[];
};

export const sandboxSchema = z.enum(["read-only", "workspace-write", "danger-full-access"]);
export const approvalPolicySchema = z.enum(["untrusted", "on-request", "never"]);

export type ReconnectNotice = {
  message: string;
  attempt: number;
  maxAttempts: number;
  reason?: string;
};

export function parseReconnectNotice(value: unknown): ReconnectNotice | null {
  if (typeof value !== "string") return null;
  const message = value.trim();
  const match = message.match(
    /^Reconnecting(?:\.{3}|…)?\s*(\d+)\s*\/\s*(\d+)(?:\s*\(([\s\S]*)\))?$/i
  );
  if (!match) return null;
  const attempt = Number(match[1]);
  const maxAttempts = Number(match[2]);
  if (!Number.isSafeInteger(attempt) || !Number.isSafeInteger(maxAttempts) || maxAttempts < 1) {
    return null;
  }
  const reason = match[3]?.trim();
  return {
    message,
    attempt,
    maxAttempts,
    ...(reason ? { reason } : {})
  };
}

const CODEX_STDIN_BANNER =
  /^(?:reading (?:prompt|additional input) from stdin\.{3}|reading prompt from stdin\u2026)$/i;
const CODEX_EXEC_EXIT = /^Codex Exec exited with ((?:code|signal)\s+\S+):\s*([\s\S]*)$/i;
const GENERIC_WORKER_EXIT = /^Bridge worker exited with (?:\d+|signal \S+)$/i;

function usefulCodexStderr(stderr: string) {
  return stderr
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !CODEX_STDIN_BANNER.test(line))
    .join("\n")
    .trim();
}

export function isGenericCodexExecError(value: unknown) {
  if (typeof value !== "string") return false;
  const message = value.trim();
  if (!message) return true;
  if (CODEX_STDIN_BANNER.test(message) || GENERIC_WORKER_EXIT.test(message)) return true;
  const match = message.match(CODEX_EXEC_EXIT);
  if (!match) return false;
  return !usefulCodexStderr(match[2] ?? "");
}

export function sanitizeCodexExecError(value: unknown, fallback?: string) {
  const message = typeof value === "string" ? value.trim() : "";
  const fallbackText = typeof fallback === "string" ? fallback.trim() : "";
  const usableFallback = fallbackText && !isGenericCodexExecError(fallbackText) ? fallbackText : "";
  const match = message.match(CODEX_EXEC_EXIT);
  if (match) {
    const stderr = usefulCodexStderr(match[2] ?? "");
    if (stderr) return stderr;
    if (usableFallback) return usableFallback;
    return `Codex 进程异常退出（${match[1]}），未返回具体错误信息`;
  }
  if (message && !isGenericCodexExecError(message)) return message;
  if (usableFallback) return usableFallback;
  if (isGenericCodexExecError(message)) return "Codex 进程异常退出，未返回具体错误信息";
  return message || "Codex 运行失败";
}

export function firstUsefulFailureMessage(...values: unknown[]) {
  for (const value of values) {
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (text && !isGenericCodexExecError(text)) return text;
  }
  return "";
}

export const providerHomeModeSchema = z.enum(["managed", "api-key", "native"]);
export type ProviderHomeMode = z.infer<typeof providerHomeModeSchema>;

export const DEFAULT_PROVIDER_CONFIG_TEMPLATE = `model = "{{model}}"
model_provider = "custom"

[model_providers.custom]
name = "{{name}}"
base_url = "{{baseUrl}}"
wire_api = "responses"
stream_idle_timeout_ms = 600000
`;
export const DEFAULT_PROVIDER_AUTH_TEMPLATE = `{
  "OPENAI_API_KEY": "{{apiKey}}"
}`;

export function normalizeProviderHomeMode(value: string | null | undefined): ProviderHomeMode {
  return value === "api-key" || value === "native" ? value : "managed";
}

const modelRuntimeSettingsFields = {
  contextWindow: z
    .number()
    .int("上下文窗口必须为整数")
    .positive("上下文窗口必须大于 0")
    .max(Number.MAX_SAFE_INTEGER)
    .nullable()
    .optional(),
  autoCompactTokenLimit: z
    .number()
    .int("自动压缩阈值必须为整数")
    .positive("自动压缩阈值必须大于 0")
    .max(Number.MAX_SAFE_INTEGER)
    .nullable()
    .optional()
};

function validateModelRuntimeSettings(
  value: {
    contextWindow?: number | null | undefined;
    autoCompactTokenLimit?: number | null | undefined;
  },
  ctx: z.RefinementCtx
) {
  if (
    value.contextWindow != null &&
    value.autoCompactTokenLimit != null &&
    value.autoCompactTokenLimit >= value.contextWindow
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["autoCompactTokenLimit"],
      message: "自动压缩阈值必须小于上下文窗口"
    });
  }
}

export const modelRuntimeSettingsSchema = z
  .object(modelRuntimeSettingsFields)
  .superRefine(validateModelRuntimeSettings);
export type ModelRuntimeSettings = z.infer<typeof modelRuntimeSettingsSchema>;

export const providerSchema = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.string(),
  model: z.string().nullable(),
  ...modelRuntimeSettingsFields,
  models: z.array(z.string()),
  baseUrl: z.string().nullable(),
  apiKey: z.string().nullable(),
  configToml: z.string().nullable(),
  authJson: z.string().nullable(),
  messageEnvVars: z.record(z.string(), z.string()),
  isDefault: z.boolean(),
  homeMode: providerHomeModeSchema,
  settingsJson: z.string().nullable().optional(),
  mcpServersJson: z.string().nullable().optional(),
  runtimeHome: z.string().optional()
});
export type Provider = z.infer<typeof providerSchema>;

export const providerInputSchema = z
  .object({
    id: z.string().optional(),
    name: z.string().min(1),
    kind: clientTypeSchema.optional(),
    model: z.string().nullable().optional(),
    ...modelRuntimeSettingsFields,
    models: z.array(z.string().min(1)).optional(),
    baseUrl: z.string().nullable().optional(),
    apiKey: z.string().nullable().optional(),
    configToml: z.string().nullable().optional(),
    authJson: z.string().nullable().optional(),
    messageEnvVars: z.record(z.string(), z.string()).optional(),
    isDefault: z.boolean().optional(),
    homeMode: providerHomeModeSchema.optional(),
    settingsJson: z.string().nullable().optional(),
    mcpServersJson: z.string().nullable().optional()
  })
  .superRefine(validateModelRuntimeSettings);
export type ProviderInput = z.infer<typeof providerInputSchema>;

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  displayPath: z.string(),
  realPath: z.string(),
  providerId: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number()
});
export type Project = z.infer<typeof projectSchema>;
export const sessionSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  clientType: clientTypeSchema.optional(),
  threadId: z.string().nullable(),
  title: z.string(),
  status: z.enum(["idle", "running", "failed", "cancelled", "interrupted"]),
  providerId: z.string().nullable(),
  parentSessionId: z.string().nullable().optional(),
  continuationMode: z.string().nullable().optional(),
  lastMessageAt: z.number().nullable(),
  pinnedAt: z.number().nullable().optional(),
  archivedAt: z.number().nullable().optional(),
  color: z.string().nullable().optional(),
  icon: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
  createdAt: z.number(),
  updatedAt: z.number()
});
export type Session = z.infer<typeof sessionSchema>;

export const eventSchema = z.object({
  protocolVersion: z.literal(1),
  requestId: z.string(),
  projectId: z.string(),
  sessionId: z.string(),
  threadId: z.string().optional(),
  turnId: z.string().optional(),
  seq: z.number().int(),
  type: z.enum([
    "run.started",
    "thread.started",
    "thread.goal.updated",
    "turn.started",
    "user.message",
    "reasoning.delta",
    "assistant.delta",
    "assistant.completed",
    "tool.started",
    "tool.output",
    "subagent.delta",
    "file.change",
    "approval.requested",
    "run.reconnecting",
    "turn.completed",
    "run.interrupted",
    "run.failed"
  ]),
  payload: z.unknown()
});
export type BridgeEvent = z.infer<typeof eventSchema>;

export const turnAttachmentSchema = z.object({
  name: z.string().min(1),
  path: z
    .string()
    .min(1)
    .max(4096)
    .refine((value) => Boolean(value.trim()) && !value.includes("\0"), {
      message: "Attachment path is invalid"
    }),
  kind: z.enum(["image", "text", "file"])
});
export type TurnAttachment = z.infer<typeof turnAttachmentSchema>;

export const turnOptionsSchema = z.object({
  model: z.string().optional(),
  subagentModel: z.string().trim().min(1).max(256).regex(/^\S+$/).optional(),
  reasoningEffort: codexReasoningEffortSchema.optional(),
  sandbox: sandboxSchema.optional(),
  approvalPolicy: approvalPolicySchema.optional(),
  networkAccessEnabled: z.boolean().optional(),
  mode: z.enum(["plan", "execute"]).optional(),
  claude: claudeOptionsSchema.optional(),
  attachments: z.array(turnAttachmentSchema).max(8).optional(),
  invokedSkills: z.array(z.string().trim().min(1).max(120)).max(16).optional()
});

export const runCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("turn.start"),
    projectId: z.string(),
    sessionId: z.string(),
    message: z.string().min(1),
    providerId: z.string().optional(),
    ...turnOptionsSchema.shape
  }),
  z.object({
    type: z.literal("turn.enqueue"),
    clientId: z.string().min(1).max(120).optional(),
    // Omitted/false keeps the message pending until an explicit queue action.
    autoStart: z.boolean().optional(),
    projectId: z.string(),
    sessionId: z.string(),
    message: z.string().min(1),
    displayMessage: z.string().optional(),
    providerId: z.string().optional(),
    ...turnOptionsSchema.shape
  }),
  z.object({
    type: z.literal("turn.steer"),
    clientId: z.string().min(1).max(120).optional(),
    projectId: z.string(),
    sessionId: z.string(),
    message: z.string().min(1),
    displayMessage: z.string().optional(),
    providerId: z.string().optional(),
    ...turnOptionsSchema.shape
  }),
  z.object({ type: z.literal("turn.cancel"), sessionId: z.string(), turnId: z.string() }),
  z.object({
    type: z.literal("session.subscribe"),
    sessionId: z.string(),
    lastRequestId: z.string().optional(),
    lastSeq: z.number().int().min(0).optional()
  }),
  z.object({
    type: z.literal("session.unsubscribe"),
    sessionId: z.string()
  }),
  z.object({ type: z.literal("queue.remove"), sessionId: z.string(), queueId: z.string() }),
  z.object({ type: z.literal("queue.steer"), sessionId: z.string(), queueId: z.string() }),
  z.object({
    type: z.literal("queue.update"),
    sessionId: z.string(),
    queueId: z.string(),
    message: z.string().min(1),
    displayMessage: z.string().optional()
  }),
  z.object({ type: z.literal("queue.start-next"), sessionId: z.string() }),
  z.object({
    type: z.literal("queue.move"),
    sessionId: z.string(),
    queueId: z.string(),
    direction: z.enum(["up", "down"])
  }),
  z.object({
    type: z.literal("approval.respond"),
    sessionId: z.string(),
    requestId: z.string(),
    ...approvalResponseFields
  }),
  z.object({
    type: z.literal("task.stop"),
    sessionId: z.string(),
    taskId: z.string().min(1).max(200)
  }),
  z.object({
    type: z.literal("run.retry"),
    projectId: z.string(),
    sessionId: z.string(),
    message: z.string().min(1),
    providerId: z.string().optional(),
    messageId: z.string().min(1).optional(),
    ...turnOptionsSchema.shape
  })
]);
export type RunCommand = z.infer<typeof runCommandSchema>;

export const projectSubscriptionCommandSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("project.subscribe"),
    projectId: z.string().min(1),
    repository: z.string().min(1).optional()
  }),
  z.object({
    type: z.literal("project.unsubscribe"),
    projectId: z.string().min(1)
  })
]);
export type ProjectSubscriptionCommand = z.infer<typeof projectSubscriptionCommandSchema>;

export const wsCommandSchema = z.union([runCommandSchema, projectSubscriptionCommandSchema]);
export type WsCommand = z.infer<typeof wsCommandSchema>;

export const gitStatusSummarySchema = z.object({
  projectId: z.string(),
  repository: z.string(),
  isRepository: z.boolean(),
  branch: z.string(),
  ahead: z.number().int().min(0),
  behind: z.number().int().min(0),
  hasUpstream: z.boolean(),
  changedCount: z.number().int().min(0),
  stagedCount: z.number().int().min(0),
  unstagedCount: z.number().int().min(0),
  untrackedCount: z.number().int().min(0),
  conflictCount: z.number().int().min(0),
  signature: z.string(),
  updatedAt: z.number()
});
export type GitStatusSummary = z.infer<typeof gitStatusSummarySchema>;

export const pendingApprovalSchema = z.object({
  id: z.string(),
  runId: z.string(),
  sessionId: z.string(),
  itemId: z.string().nullable(),
  tool: z.string(),
  command: z.string(),
  status: z.string(),
  decision: z.string().nullable(),
  payload: z.unknown().optional(),
  createdAt: z.number(),
  resolvedAt: z.number().nullable()
});
export type PendingApproval = z.infer<typeof pendingApprovalSchema>;

export const queuedTurnSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  projectId: z.string(),
  providerId: z.string().nullable(),
  message: z.string(),
  options: z.record(z.string(), z.unknown()),
  createdAt: z.number(),
  updatedAt: z.number()
});
export type QueuedTurn = z.infer<typeof queuedTurnSchema>;

export const activeRunSchema = z.object({
  clientType: clientTypeSchema.optional(),
  clientPid: z.number().nullable().optional(),
  id: z.string(),
  sessionId: z.string(),
  sessionTitle: z.string(),
  projectId: z.string(),
  projectName: z.string(),
  providerId: z.string().nullable(),
  providerName: z.string().nullable(),
  threadId: z.string().nullable(),
  status: z.string(),
  model: z.string().nullable(),
  cwd: z.string(),
  workerPid: z.number().nullable(),
  codexPid: z.number().nullable(),
  serviceInstanceId: z.string(),
  startedAt: z.number(),
  firstResponseAt: z.number().nullable(),
  lastEventAt: z.number(),
  heartbeatAt: z.number().nullable(),
  lastSeq: z.number(),
  subscriberCount: z.number(),
  runtimeAlive: z.boolean(),
  reconnecting: z.unknown().nullable()
});
export type ActiveRun = z.infer<typeof activeRunSchema>;

export const bridgeRequestSchema = z
  .object({
    protocolVersion: z.literal(1),
    requestId: z.string(),
    projectId: z.string(),
    sessionId: z.string(),
    threadId: z.string().optional(),
    clientType: clientTypeSchema.optional(),
    cwd: z.string(),
    runtimeKey: z.string(),
    runtimeHome: z.string(),
    codexCommand: codexCommandSchema.optional(),
    supportsThreadGoalEvents: z.boolean().optional(),
    goal: goalRequestSchema.optional(),
    reviewTarget: reviewTargetSchema.optional(),
    settingsJson: z.string().optional(),
    mcpServersJson: z.string().optional(),
    homeMode: providerHomeModeSchema.optional(),
    mode: z.enum(["plan", "execute"]).optional(),
    claude: claudeOptionsSchema.optional(),
    message: z.string(),
    conversationContext: z.string().max(200_000).optional(),
    model: z.string().optional(),
    subagentModel: turnOptionsSchema.shape.subagentModel,
    reasoningEffort: codexReasoningEffortSchema.optional(),
    ...modelRuntimeSettingsFields,
    baseUrl: z.string().optional(),
    apiKey: z.string().optional(),
    configToml: z.string().optional(),
    authJson: z.string().optional(),
    messageEnvVars: z.record(z.string(), z.string()).optional(),
    attachments: turnOptionsSchema.shape.attachments,
    skills: runtimeSkillsConfigSchema.optional(),
    sandbox: sandboxSchema,
    approvalPolicy: approvalPolicySchema,
    networkAccessEnabled: z.boolean()
  })
  .superRefine(validateModelRuntimeSettings);
export type BridgeRequest = z.infer<typeof bridgeRequestSchema>;

export type AppServerNotification = { method: string; params?: any };

export const authStatusSchema = z.object({
  setupRequired: z.boolean()
});
export type AuthStatus = z.infer<typeof authStatusSchema>;

export const filesystemEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  readable: z.boolean(),
  symlink: z.boolean()
});
export const filesystemBrowseSchema = z.object({
  path: z.string(),
  parent: z.string().nullable(),
  roots: z.array(z.object({ name: z.string(), path: z.string() })),
  breadcrumbs: z.array(z.object({ name: z.string(), path: z.string() })),
  entries: z.array(filesystemEntrySchema)
});
export type FilesystemBrowse = z.infer<typeof filesystemBrowseSchema>;

export {
  MAX_TOOL_OUTPUT_CHARS,
  applyTextPatch,
  compactStreamEvent,
  textPatch,
  truncateToolText
} from "./stream-patch.js";
export {
  TIMELINE_ASSISTANT_PREVIEW_CHARS,
  TIMELINE_JSON_STRING_CHARS,
  TIMELINE_PREVIEW_CHARS,
  compactJsonData,
  compactTimelineItem,
  previewLimitForKind,
  previewText
} from "./timeline-preview.js";
export { nextNumberedTitle, numberedDuplicateTitles } from "./session-title.js";
