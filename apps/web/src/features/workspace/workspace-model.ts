import {
  compactTimelineItem,
  parseReconnectNotice,
  type ReconnectNotice
} from "@codex-omni/protocol";
import type { Message, TimelineItem } from "@/types";
import type { TaskState } from "@/lib/task-state";
import { compareTimelineItems, compareTimelineVersions } from "@/lib/timeline-order";
import { scopedAppearanceStorageKey } from "@/themes/appearance-sync";

export type ConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";
export type RunState = TaskState;
export type QueuedCommand = { id: string; sessionId: string; data: string; message: string };
export type WorkspaceView = "chat" | "files" | "git" | "terminal" | "terminal-chat" | "desktop";
export type ReplayCursor = { requestId: string; lastSeq: number };

export const SESSION_PAGE_SIZE = 50;
export const OUTBOUND_TURNS_STORAGE_KEY = "codex-omni:outbound-turns:v1";
export const MAX_OUTBOUND_COMMANDS = 32;
export const MAX_OUTBOUND_COMMAND_BYTES = 4 * 1024 * 1024;
export const SIDEBAR_WIDTH_KEY = "codex-omni:sidebar-width";
export const SIDEBAR_WIDTH_MIN = 240;
export const SIDEBAR_WIDTH_MAX = 420;
export const SIDEBAR_WIDTH_DEFAULT = 288;

export const clampSidebarWidth = (value: number) =>
  Math.min(SIDEBAR_WIDTH_MAX, Math.max(SIDEBAR_WIDTH_MIN, Math.round(value)));

export const loadSidebarWidth = () => {
  try {
    const value = Number(localStorage.getItem(SIDEBAR_WIDTH_KEY));
    if (Number.isFinite(value)) return clampSidebarWidth(value);
  } catch {
    // private browsing
  }
  return SIDEBAR_WIDTH_DEFAULT;
};

export const persistSidebarWidth = (value: number) => {
  try {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, String(clampSidebarWidth(value)));
  } catch {
    // private browsing
  }
};

export const SIDEBAR_PROJECT_EXPANDED_KEY = "codex-omni:sidebar-project-expanded";
export const SIDEBAR_PROJECT_SORT_KEY = "codex-omni:project-sort";

export const loadExpandedProjectIds = (pathname?: string): string[] => {
  try {
    const key = scopedAppearanceStorageKey(SIDEBAR_PROJECT_EXPANDED_KEY, pathname);
    const raw =
      localStorage.getItem(key) ??
      (pathname === undefined ? localStorage.getItem(SIDEBAR_PROJECT_EXPANDED_KEY) : null);
    const value = JSON.parse(raw ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
};

export const persistExpandedProjectIds = (ids: Iterable<string>, pathname?: string): void => {
  try {
    const key = scopedAppearanceStorageKey(SIDEBAR_PROJECT_EXPANDED_KEY, pathname);
    localStorage.setItem(key, JSON.stringify([...ids]));
  } catch {
    // private browsing
  }
};

export const readProjectSort = (pathname?: string): "created" | "updated" => {
  try {
    const key = scopedAppearanceStorageKey(SIDEBAR_PROJECT_SORT_KEY, pathname);
    const raw =
      localStorage.getItem(key) ??
      (pathname === undefined ? localStorage.getItem(SIDEBAR_PROJECT_SORT_KEY) : null);
    return raw === "updated" ? "updated" : "created";
  } catch {
    return "created";
  }
};

export const writeProjectSort = (sort: "created" | "updated", pathname?: string): void => {
  try {
    const key = scopedAppearanceStorageKey(SIDEBAR_PROJECT_SORT_KEY, pathname);
    localStorage.setItem(key, sort);
  } catch {
    // private browsing
  }
};

export const toggleExpandedProjectId = (ids: readonly string[], projectId: string): string[] =>
  ids.includes(projectId) ? ids.filter((id) => id !== projectId) : [...ids, projectId];

export const loadOutboundCommands = (): QueuedCommand[] => {
  try {
    const value = JSON.parse(localStorage.getItem(OUTBOUND_TURNS_STORAGE_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    const valid = value.filter(
      (item): item is QueuedCommand =>
        item &&
        typeof item.id === "string" &&
        typeof item.sessionId === "string" &&
        typeof item.data === "string" &&
        typeof item.message === "string"
    );
    return boundOutboundCommands(valid);
  } catch {
    return [];
  }
};

export const persistOutboundCommands = (commands: QueuedCommand[]) => {
  try {
    const bounded = boundOutboundCommands(commands);
    if (bounded.length) localStorage.setItem(OUTBOUND_TURNS_STORAGE_KEY, JSON.stringify(bounded));
    else localStorage.removeItem(OUTBOUND_TURNS_STORAGE_KEY);
  } catch {
    // localStorage can be unavailable in private browsing; server-side queue remains authoritative.
  }
};

export const boundOutboundCommands = (commands: QueuedCommand[]) => {
  const result: QueuedCommand[] = [];
  let bytes = 2;
  for (let index = commands.length - 1; index >= 0; index -= 1) {
    const command = commands[index]!;
    const size = command.data.length + command.message.length;
    if (result.length >= MAX_OUTBOUND_COMMANDS) break;
    if (result.length > 0 && bytes + size > MAX_OUTBOUND_COMMAND_BYTES) break;
    result.push(command);
    bytes += size;
  }
  return result.reverse();
};

export const formatDuration = (milliseconds: number) => {
  const seconds = Math.max(0, milliseconds) / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}秒`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.floor(seconds % 60);
  return rest ? `${minutes}分${rest}秒` : `${minutes}分`;
};
export const formatTokens = (value?: number) => {
  if (value == null) return null;
  if (value < 1000) return value.toLocaleString();
  return `${(value / 1000).toFixed(value >= 10000 ? 0 : 1).replace(/\.0$/, "")}k`;
};
export const parseData = (value: string | null) => {
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
};
export const reconnectNoticeFrom = (value: unknown): ReconnectNotice | undefined => {
  if (!value || typeof value !== "object") return undefined;
  const payload = value as Record<string, unknown>;
  const parsed = parseReconnectNotice(payload.message);
  if (parsed) return parsed;
  if (typeof payload.attempt !== "number" || typeof payload.maxAttempts !== "number")
    return undefined;
  return {
    message:
      typeof payload.message === "string"
        ? payload.message
        : `Reconnecting... ${payload.attempt}/${payload.maxAttempts}`,
    attempt: payload.attempt,
    maxAttempts: payload.maxAttempts,
    ...(typeof payload.reason === "string" ? { reason: payload.reason } : {})
  };
};
export const replayCursorKey = (id: string) => `codex-omni:replay:${id}`;
export const timelineMessageId = (message: Message) => {
  if (message.role === "approval") {
    const data = parseData(message.dataJson);
    const approvalId = data?.approvalId ?? message.itemId?.replace(/^approval:/, "");
    return approvalId ? `approval-${approvalId}` : message.id;
  }
  if (message.role === "user" || !message.itemId) return message.id;
  const [requestId, ...itemParts] = message.itemId.split(":");
  if (
    requestId &&
    itemParts.length &&
    ["assistant", "reasoning", "tool", "file", "error"].includes(message.role)
  ) {
    return `${message.role}-${requestId}-${itemParts.join(":")}`;
  }
  return `${message.role}-${message.itemId}`;
};
export const fromMessage = (m: Message, options?: { preview?: boolean }): TimelineItem => {
  const data = parseData(m.dataJson);
  const item: TimelineItem = {
    id: timelineMessageId(m),
    messageId: m.id,
    kind:
      m.role === "system"
        ? "system"
        : m.role === "run"
          ? "system"
          : (m.role as TimelineItem["kind"]),
    text: m.content,
    data,
    providerId: m.providerId,
    streaming:
      m.eventType === "assistant.delta" ||
      m.eventType === "tool.started" ||
      (["reasoning", "tool", "file"].includes(m.role) &&
        (data?.phase === "started" || data?.phase === "updated" || data?.status === "in_progress")),
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
    ...(typeof data?.eventSeq === "number" ? { eventSeq: data.eventSeq } : {})
  };
  return compactTimelineItem(item, options);
};
export const isVisibleTimelineMessage = (message: Message) =>
  message.role !== "run" &&
  !(message.role === "error" && parseReconnectNotice(message.content) !== null);

export function upsert(items: TimelineItem[], id: string, next: Omit<TimelineItem, "id">) {
  const previous = items.find((item) => item.id === id);
  if (previous) {
    // A history response can overtake a queued WebSocket batch. Do not apply
    // its old deltas again or let replay reopen an already completed card.
    if (
      (next.eventSeq != null && previous.eventSeq != null && next.eventSeq <= previous.eventSeq) ||
      compareTimelineVersions(next, previous) < 0
    )
      return items;
  }
  const entry = {
    ...previous,
    ...next,
    id,
    createdAt: next.messageId
      ? (next.createdAt ?? previous?.createdAt ?? Date.now())
      : (previous?.createdAt ?? next.createdAt ?? Date.now())
  };
  const result = previous
    ? items.map((item) => (item.id === id ? entry : item))
    : [...items, entry];
  return result.sort(compareTimelineItems);
}
