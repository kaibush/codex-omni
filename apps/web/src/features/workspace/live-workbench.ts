import {
  isCommandTool,
  isPlanTool,
  isRuntimePlaceholder,
  parsePlanItems,
  toolCallOutput,
  toolCallRequest,
  toolCallTitle,
  type PlanItem
} from "@/lib/tool-event";
import type { TimelineItem } from "@/types";
import { fileChangeEntries, type FileChangeEntry } from "./file-change";

export type LiveWorkbenchTab = "live" | "changes" | "terminal" | "agents" | "outline" | `plugin:${string}`;
export type LiveWorkbenchMode = "always" | "running" | "manual";

export const LIVE_WORKBENCH_OPEN_KEY = "codex-omni:live-workbench:open";
export const LIVE_WORKBENCH_MODE_KEY = "codex-omni:live-workbench:mode";
export const LIVE_WORKBENCH_WIDTH_KEY = "codex-omni:live-workbench:width";
export const LIVE_WORKBENCH_MIN_WIDTH = 320;
export const LIVE_WORKBENCH_MAX_WIDTH = 760;
export const LIVE_WORKBENCH_DEFAULT_WIDTH = 388;
export const LIVE_WORKBENCH_WIDE_WIDTH = 560;
export const LIVE_WORKBENCH_ULTRA_WIDTH = 700;

export function clampLiveWorkbenchWidth(value: number) {
  return Math.min(
    LIVE_WORKBENCH_MAX_WIDTH,
    Math.max(LIVE_WORKBENCH_MIN_WIDTH, Math.round(value))
  );
}

export function loadLiveWorkbenchMode(): LiveWorkbenchMode {
  try {
    const raw = localStorage.getItem(LIVE_WORKBENCH_MODE_KEY);
    if (raw === "always" || raw === "running" || raw === "manual") return raw;
  } catch {
    // private browsing
  }
  return "always";
}

export function persistLiveWorkbenchMode(mode: LiveWorkbenchMode) {
  try {
    localStorage.setItem(LIVE_WORKBENCH_MODE_KEY, mode);
  } catch {
    // ignore storage failure
  }
}

export function loadLiveWorkbenchOpen(): boolean {
  try {
    const raw = localStorage.getItem(LIVE_WORKBENCH_OPEN_KEY);
    if (raw === "0") return false;
    if (raw === "1") return true;
  } catch {
    // private browsing
  }
  return true;
}

export function persistLiveWorkbenchOpen(open: boolean) {
  try {
    localStorage.setItem(LIVE_WORKBENCH_OPEN_KEY, open ? "1" : "0");
  } catch {
    // ignore storage failure
  }
}

export function loadLiveWorkbenchWidth(): number {
  try {
    const raw = Number(localStorage.getItem(LIVE_WORKBENCH_WIDTH_KEY));
    if (Number.isFinite(raw) && raw > 0) return clampLiveWorkbenchWidth(raw);
  } catch {
    // private browsing
  }
  return LIVE_WORKBENCH_DEFAULT_WIDTH;
}

export function persistLiveWorkbenchWidth(width: number) {
  try {
    localStorage.setItem(LIVE_WORKBENCH_WIDTH_KEY, String(clampLiveWorkbenchWidth(width)));
  } catch {
    // ignore storage failure
  }
}

export type LiveReasoningSegment = {
  id: string;
  messageId?: string | undefined;
  index: number;
  title: string;
  text: string;
  charCount: number;
  streaming: boolean;
  createdAt?: number | undefined;
  nextStepTitle?: string | undefined;
};

export type LiveWorkbenchStep = {
  id: string;
  messageId?: string | undefined;
  kind: "tool" | "file";
  title: string;
  request: string;
  output: string;
  command: boolean;
  running: boolean;
  failed: boolean;
  createdAt?: number | undefined;
  files: FileChangeEntry[];
};

export type LiveWorkbenchFileSummary = {
  path: string;
  kind: string;
  added: number;
  removed: number;
  diff?: string | undefined;
  updatedAt?: number | undefined;
  messageId?: string | undefined;
};

export type LivePendingApproval = {
  id: string;
  approvalId: string;
  command: string;
  messageId?: string | undefined;
  createdAt?: number | undefined;
};

export type LiveTurnSummary = {
  reasoningSegments: LiveReasoningSegment[];
  reasoningText: string;
  reasoningCount: number;
  reasoningStreaming: boolean;
  steps: LiveWorkbenchStep[];
  activeStep: LiveWorkbenchStep | null;
  runningStepsCount: number;
  files: LiveWorkbenchFileSummary[];
  totalAdded: number;
  totalRemoved: number;
  planItems: PlanItem[];
  planCompletedCount: number;
  pendingApprovals: LivePendingApproval[];
  hasActivity: boolean;
};

const ERROR_LINE_PATTERN =
  /\b(error|err|fail(?:ed|ure)?|exception|panic|fatal|enoent|eacces|typeerror|referenceerror|syntaxerror|assertionerror)\b|error TS\d+|FAIL\s|✕|✗|×\s|exit(?:ed)? with code [1-9]/i;

export function filterStepOutput(
  output: string,
  options: { query: string; errorsOnly: boolean }
): { text: string; matchedLines: number; totalLines: number } {
  if (!output) return { text: "", matchedLines: 0, totalLines: 0 };
  const lines = output.split("\n");
  const normalizedQuery = options.query.trim().toLowerCase();
  if (!normalizedQuery && !options.errorsOnly) {
    return { text: output, matchedLines: lines.length, totalLines: lines.length };
  }
  const filtered = lines.filter((line) => {
    if (options.errorsOnly && !ERROR_LINE_PATTERN.test(line)) return false;
    if (normalizedQuery && !line.toLowerCase().includes(normalizedQuery)) return false;
    return true;
  });
  return {
    text: filtered.join("\n"),
    matchedLines: filtered.length,
    totalLines: lines.length
  };
}

function summarizeReasoningTitle(text: string, index: number): string {
  const firstLine =
    text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean) ?? "";
  const cleaned = firstLine
    .replace(/^#+\s*/, "")
    .replace(/^\*\*(.+?)\*\*$/, "$1")
    .replace(/^[-*]\s+/, "")
    .trim();
  if (!cleaned) return `思考片段 #${index}`;
  return cleaned.length > 56 ? `${cleaned.slice(0, 56)}…` : cleaned;
}

function countDiffLines(diff?: string) {
  if (!diff) return { added: 0, removed: 0 };
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++") || line.startsWith("---")) continue;
    if (line.startsWith("+")) added += 1;
    else if (line.startsWith("-")) removed += 1;
  }
  return { added, removed };
}

function collectTurnWindow(events: TimelineItem[]): TimelineItem[] {
  const clean = events.filter(
    (item) => !item.historyContext && !isRuntimePlaceholder(item.data, item.text)
  );
  if (!clean.length) return [];
  let lastUserIndex = -1;
  for (let index = clean.length - 1; index >= 0; index -= 1) {
    if (clean[index]?.kind === "user") {
      lastUserIndex = index;
      break;
    }
  }
  const latestSlice = lastUserIndex >= 0 ? clean.slice(lastUserIndex + 1) : clean;
  const hasProcessInLatest = latestSlice.some(
    (item) => item.kind === "reasoning" || item.kind === "tool" || item.kind === "file"
  );
  if (hasProcessInLatest || lastUserIndex <= 0) return latestSlice;

  // If the newest user turn hasn't emitted process items yet, inspect the previous turn
  // so the right workbench stays informative instead of flashing empty.
  let previousUserIndex = -1;
  for (let index = lastUserIndex - 1; index >= 0; index -= 1) {
    if (clean[index]?.kind === "user") {
      previousUserIndex = index;
      break;
    }
  }
  return clean.slice(previousUserIndex + 1, lastUserIndex);
}

export function extractLiveTurnSummary(events: TimelineItem[]): LiveTurnSummary {
  const turnItems = collectTurnWindow(events);
  const reasoningSegments: LiveReasoningSegment[] = [];
  let reasoningStreaming = false;
  const steps: LiveWorkbenchStep[] = [];
  const fileMap = new Map<string, LiveWorkbenchFileSummary>();

  for (const item of turnItems) {
    if (item.kind === "reasoning") {
      const text = item.text?.trim() ?? "";
      if (item.streaming) reasoningStreaming = true;
      if (text) {
        const index = reasoningSegments.length + 1;
        reasoningSegments.push({
          id: item.id,
          messageId: item.messageId ?? item.id,
          index,
          title: summarizeReasoningTitle(text, index),
          text,
          charCount: text.length,
          streaming: item.streaming === true,
          createdAt: item.createdAt
        });
      }
      continue;
    }
    if (item.kind === "tool") {
      const command = isCommandTool(item.data);
      const request = toolCallRequest(item.data);
      const output = toolCallOutput(item.data, item.text);
      const title = toolCallTitle(item.data) || request || (command ? "执行命令" : "工具调用");
      const status = typeof item.data?.status === "string" ? item.data.status : "";
      const running = item.streaming === true || status === "in_progress";
      const failed = status === "failed";
      const lastReasoning = reasoningSegments.at(-1);
      if (lastReasoning && !lastReasoning.nextStepTitle) {
        lastReasoning.nextStepTitle = title;
      }
      steps.push({
        id: item.id,
        messageId: item.messageId ?? item.id,
        kind: "tool",
        title,
        request,
        output,
        command,
        running,
        failed,
        createdAt: item.createdAt,
        files: []
      });
      continue;
    }
    if (item.kind === "file") {
      const entries = fileChangeEntries(item.data, item.text);
      const title =
        entries.length === 1
          ? entries[0]!.path
          : entries.length > 1
            ? `${entries[0]!.path} 等 ${entries.length} 个文件`
            : "文件变更";
      const lastReasoning = reasoningSegments.at(-1);
      if (lastReasoning && !lastReasoning.nextStepTitle) {
        lastReasoning.nextStepTitle = title;
      }
      const running = item.streaming === true;
      steps.push({
        id: item.id,
        messageId: item.messageId ?? item.id,
        kind: "file",
        title,
        request: "",
        output: item.text ?? "",
        command: false,
        running,
        failed: false,
        createdAt: item.createdAt,
        files: entries
      });
      for (const entry of entries) {
        const counts = countDiffLines(entry.diff);
        const existing = fileMap.get(entry.path);
        fileMap.set(entry.path, {
          path: entry.path,
          kind: entry.kind || existing?.kind || "update",
          added: counts.added || existing?.added || 0,
          removed: counts.removed || existing?.removed || 0,
          diff: entry.diff ?? existing?.diff,
          updatedAt: item.createdAt ?? existing?.updatedAt,
          messageId: item.messageId ?? item.id
        });
      }
    }
  }

  // Also collect file changes across the loaded session window for the "变更" tab
  // when the latest turn itself has no file edits yet.
  if (fileMap.size === 0) {
    for (const item of events) {
      if (item.kind !== "file") continue;
      for (const entry of fileChangeEntries(item.data, item.text)) {
        const counts = countDiffLines(entry.diff);
        const existing = fileMap.get(entry.path);
        fileMap.set(entry.path, {
          path: entry.path,
          kind: entry.kind || existing?.kind || "update",
          added: counts.added || existing?.added || 0,
          removed: counts.removed || existing?.removed || 0,
          diff: entry.diff ?? existing?.diff,
          updatedAt: item.createdAt ?? existing?.updatedAt,
          messageId: item.messageId ?? item.id
        });
      }
    }
  }

  let planItems: PlanItem[] = [];
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const item = events[index];
    if (!item || item.kind !== "tool" || !isPlanTool(item.data)) continue;
    const parsed = parsePlanItems(item.data);
    if (parsed.length > 0) {
      planItems = parsed;
      break;
    }
  }
  const planCompletedCount = planItems.filter((item) => item.status === "completed").length;

  const pendingApprovals: LivePendingApproval[] = [];
  for (const item of events) {
    if (item.kind !== "approval") continue;
    const status = typeof item.data?.status === "string" ? item.data.status : "pending";
    if (status !== "pending") continue;
    const approvalId = String(item.data?.approvalId ?? item.id.replace(/^approval-/, ""));
    if (!approvalId) continue;
    pendingApprovals.push({
      id: item.id,
      approvalId,
      command: String(item.data?.command ?? item.text ?? "待审批操作"),
      messageId: item.messageId ?? item.id,
      createdAt: item.createdAt
    });
  }

  const runningStep = [...steps].reverse().find((step) => step.running) ?? null;
  const activeStep = runningStep ?? steps.at(-1) ?? null;
  const files = [...fileMap.values()].sort(
    (left, right) => (right.updatedAt ?? 0) - (left.updatedAt ?? 0)
  );
  let totalAdded = 0;
  let totalRemoved = 0;
  for (const file of files) {
    totalAdded += file.added;
    totalRemoved += file.removed;
  }

  const reasoningText = reasoningSegments.map((segment) => segment.text).join("\n\n");

  return {
    reasoningSegments,
    reasoningText,
    reasoningCount: reasoningSegments.length,
    reasoningStreaming,
    steps,
    activeStep,
    runningStepsCount: steps.filter((step) => step.running).length,
    files,
    totalAdded,
    totalRemoved,
    planItems,
    planCompletedCount,
    pendingApprovals,
    hasActivity: Boolean(
      reasoningSegments.length ||
        steps.length ||
        files.length ||
        planItems.length ||
        pendingApprovals.length
    )
  };
}

export type ExecutionPipelineStage = {
  id: "think" | "tool" | "file" | "done";
  label: string;
  state: "done" | "active" | "pending";
};

export function deriveExecutionPipeline(
  summary: LiveTurnSummary,
  isRunning: boolean
): ExecutionPipelineStage[] {
  const hasThinking = summary.reasoningCount > 0;
  const hasTools = summary.steps.some((step) => step.kind === "tool");
  const hasFiles = summary.files.length > 0 || summary.steps.some((step) => step.kind === "file");
  const toolRunning = summary.steps.some((step) => step.kind === "tool" && step.running);
  const fileRunning = summary.steps.some((step) => step.kind === "file" && step.running);

  const thinkState: ExecutionPipelineStage["state"] = summary.reasoningStreaming
    ? "active"
    : hasThinking || hasTools || hasFiles
      ? "done"
      : isRunning
        ? "active"
        : "pending";

  const toolState: ExecutionPipelineStage["state"] = toolRunning
    ? "active"
    : hasTools
      ? "done"
      : "pending";

  const fileState: ExecutionPipelineStage["state"] = fileRunning
    ? "active"
    : hasFiles
      ? "done"
      : "pending";

  const doneState: ExecutionPipelineStage["state"] =
    !isRunning && summary.hasActivity ? "done" : "pending";

  return [
    { id: "think", label: "思考", state: thinkState },
    { id: "tool", label: "工具", state: toolState },
    { id: "file", label: "改动", state: fileState },
    { id: "done", label: "完成", state: doneState }
  ];
}

export type OutlineTurnTelemetry = {
  tools: number;
  files: number;
  errors: number;
  reasoning: number;
};

export function computeOutlineTelemetry(
  events: TimelineItem[]
): Map<string, OutlineTurnTelemetry> {
  const map = new Map<string, OutlineTurnTelemetry>();
  let currentTurnId = "";

  for (const item of events) {
    if (item.historyContext || isRuntimePlaceholder(item.data, item.text)) continue;
    if (item.kind === "user") {
      currentTurnId = item.messageId ?? item.id;
      if (currentTurnId && !map.has(currentTurnId)) {
        map.set(currentTurnId, { tools: 0, files: 0, errors: 0, reasoning: 0 });
      }
      continue;
    }
    if (!currentTurnId) continue;
    const entry = map.get(currentTurnId);
    if (!entry) continue;
    if (item.kind === "reasoning") {
      entry.reasoning += 1;
    } else if (item.kind === "tool") {
      entry.tools += 1;
      if (typeof item.data?.status === "string" && item.data.status === "failed") {
        entry.errors += 1;
      }
    } else if (item.kind === "file") {
      entry.files += Math.max(1, fileChangeEntries(item.data, item.text).length);
    } else if (item.kind === "error") {
      entry.errors += 1;
    }
  }
  return map;
}
