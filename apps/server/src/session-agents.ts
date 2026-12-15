import type { MessageRow } from "@codex-omni/db";
import type { AgentEntry } from "@codex-omni/protocol";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function status(value: unknown): AgentEntry["status"] {
  switch (value) {
    case "running":
    case "pendingInit":
    case "in_progress":
    case "inProgress":
      return "running";
    case "completed":
      return "completed";
    case "failed":
    case "errored":
      return "failed";
    case "interrupted":
    case "stopped":
    case "shutdown":
    case "killed":
      return "stopped";
    default:
      return "unknown";
  }
}

export function sessionAgents(rows: MessageRow[], activeRunId?: string) {
  const entries = new Map<string, AgentEntry>();
  const tools = new Map<string, AgentEntry>();
  const codexThreads = new Set<string>();
  const closedThreads = new Set<string>();
  const events = rows.map((row) => {
    const data = JSON.parse(row.dataJson ?? "{}") ?? {};
    const runId = text(data.agentTarget?.runId) || row.itemId?.split(":")[0] || "history";
    return { row, data, runId };
  });
  const add = (id: string, runId: string, row: MessageRow) => {
    const key = `${runId}:${id}`;
    const entry: AgentEntry = entries.get(key) ?? {
      id,
      runId,
      name: "",
      parentId: "",
      prompt: "",
      status: "unknown",
      controllable: false,
      startedAt: row.createdAt,
      updatedAt: row.updatedAt,
      logs: []
    };
    entries.set(key, entry);
    return entry;
  };
  for (const { row, data, runId } of events) {
    if (data.tool === "Agent" || data.tool === "Task") {
      const taskId = text(data.taskId) || text(data.result?.agentId);
      const entry = add(taskId || row.id, runId, row);
      tools.set(`${runId}:${data.itemId}`, entry);
      entry.name = text(data.input?.name) || text(data.nickname) || text(data.agentRole);
      entry.prompt = text(data.prompt) || text(data.input?.prompt) || text(data.description);
      entry.status = status(data.status);
      entry.controllable = Boolean(taskId);
    } else if (data.tool === "spawn_agent" && Array.isArray(data.receiverThreadIds)) {
      for (const id of data.receiverThreadIds) {
        if (!text(id)) continue;
        const entry = add(id, runId, row);
        codexThreads.add(`${runId}:${id}`);
        entry.name = text(data.nickname) || entry.name;
        entry.prompt = text(data.prompt) || text(data.input?.message) || entry.prompt;
        entry.parentId = text(data.senderThreadId);
        entry.status = data.status === "failed" ? "failed" : "running";
        entry.controllable = true;
      }
    }
  }
  for (const { row, data, runId } of events.sort(
    (left, right) => left.row.updatedAt - right.row.updatedAt
  )) {
    const find = (id: unknown) => entries.get(`${runId}:${text(id)}`);
    const log = (entry: AgentEntry, title: string, detail: string) => {
      entry.updatedAt = Math.max(row.updatedAt, entry.updatedAt);
      entry.logs.push({
        id: row.id,
        title,
        text: detail.length > 16000 ? detail.slice(0, 16000) + "\n…（已截断）" : detail,
        at: row.updatedAt,
        status: text(data.status)
      });
    };
    const parent = tools.get(`${runId}:${data.parentToolUseId}`);
    const task = tools.get(`${runId}:${data.itemId}`);
    if (task && (data.tool === "Agent" || data.tool === "Task")) {
      task.parentId = text(data.parentTaskId) || parent?.id || "";
      log(
        task,
        task.status === "running" ? "任务进度" : "任务结果",
        text(data.summary) || row.content || text(data.description)
      );
      continue;
    }
    if (data.agentTarget) {
      const target = find(data.agentTarget.id);
      if (target) log(target, "已提交主代理转发", row.content);
      continue;
    }
    const child = find(data.agentThreadId) ?? parent;
    if (child) {
      const childKey = `${child.runId}:${child.id}`;
      if (text(data.agentModel)) child.model = text(data.agentModel);
      child.name = text(data.nickname) || child.name || text(data.agentRole);
      if (data.tool === "subagent_state") {
        const next = status(data.status);
        if (next !== "unknown") child.status = next;
        if (["shutdown", "killed"].includes(String(data.status))) closedThreads.add(childKey);
        child.updatedAt = Math.max(child.updatedAt, row.updatedAt);
        if (!row.content) continue;
      }
      const title =
        data.tool === "subagent_message"
          ? "代理回复"
          : data.tool === "subagent_reasoning"
            ? "执行摘要"
            : data.tool === "subagent_state"
              ? "任务状态"
              : text(data.tool);
      log(
        child,
        title,
        [
          text(data.command) || text(data.path),
          row.content || (data.input ? JSON.stringify(data.input) : "")
        ]
          .filter(Boolean)
          .join("\n")
      );
      continue;
    }
    const states = data.agentStatus ?? {};
    const ids = new Set<string>([
      ...(Array.isArray(data.receiverThreadIds) ? data.receiverThreadIds : []),
      ...Object.keys(states),
      text(data.input?.to),
      text(data.input?.target)
    ]);
    for (const id of ids) {
      const entry = find(id);
      if (!entry) continue;
      const entryKey = `${entry.runId}:${entry.id}`;
      const state = states[id];
      const next = status(
        state?.status ?? (typeof state === "string" ? state : Object.keys(state ?? {})[0])
      );
      if (data.tool === "send_input") {
        const sentPrompt = text(data.prompt) || text(data.input?.message);
        if (sentPrompt) log(entry, "主代理发送", sentPrompt);
        else entry.updatedAt = Math.max(entry.updatedAt, row.updatedAt);
        if (data.status !== "failed" && !closedThreads.has(entryKey)) {
          entry.status = "running";
        }
        continue;
      }
      if (data.tool === "close_agent") {
        if (data.status === "completed" || next === "stopped") {
          closedThreads.add(entryKey);
          entry.status = "stopped";
        } else if (next !== "unknown") {
          entry.status = next;
        }
        entry.updatedAt = Math.max(entry.updatedAt, row.updatedAt);
        continue;
      }
      if (next !== "unknown") entry.status = next;
      if (data.tool === "resume_agent" && data.status === "completed") {
        closedThreads.delete(entryKey);
        if (!state || next === "unknown" || next === "completed") entry.status = "running";
      }
      const result = text(state?.message) || text(state?.completed) || text(state?.errored);
      if (result) log(entry, "代理结果", result);
      else if (data.tool === "SendMessage")
        log(entry, "主代理发送", text(data.prompt) || text(data.input?.message));
      else if (next !== "unknown")
        entry.updatedAt = Math.max(entry.updatedAt, row.updatedAt);
    }
  }
  for (const [key, entry] of entries.entries()) {
    entry.name ||= `代理 ${entry.id.slice(-6)}`;
    if (!entries.has(`${entry.runId}:${entry.parentId}`) || entry.parentId === entry.id)
      entry.parentId = "";
    const inActiveRun = entry.runId === activeRunId;
    if (
      inActiveRun &&
      codexThreads.has(key) &&
      !closedThreads.has(key) &&
      entry.status === "completed"
    ) {
      entry.status = "idle";
    }
    if (entry.status === "running" && !inActiveRun) entry.status = "unknown";
    if (entry.status === "idle" && !inActiveRun) entry.status = "completed";
    entry.controllable &&= (entry.status === "running" || entry.status === "idle") && inActiveRun;
  }
  return [...entries.values()].sort((left, right) => right.startedAt - left.startedAt);
}
