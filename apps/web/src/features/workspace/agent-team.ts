import type { AgentEntry, SubagentDeltaPayload } from "@codex-omni/protocol";
import { api } from "@/lib/api";

export type SubagentLiveStream = {
  reasoning: string;
  reasoningStreaming: boolean;
  message: string;
  messageStreaming: boolean;
  command: string;
  commandOutput: string;
  commandStreaming: boolean;
  updatedAt: number;
};

export function applySubagentDelta(
  current: Record<string, SubagentLiveStream>,
  payload: SubagentDeltaPayload
): Record<string, SubagentLiveStream> {
  const id = payload.agentThreadId;
  if (!id) return current;
  const now = payload.at ?? Date.now();

  if (payload.kind === "state") {
    if (payload.status === "running") {
      return {
        ...current,
        [id]: {
          reasoning: "",
          reasoningStreaming: false,
          message: "",
          messageStreaming: false,
          command: "",
          commandOutput: "",
          commandStreaming: false,
          updatedAt: now
        }
      };
    }
    if (["completed", "failed", "interrupted", "stopped"].includes(String(payload.status))) {
      if (!(id in current)) return current;
      const next = { ...current };
      delete next[id];
      return next;
    }
    return current;
  }

  const prev: SubagentLiveStream = current[id] ?? {
    reasoning: "",
    reasoningStreaming: false,
    message: "",
    messageStreaming: false,
    command: "",
    commandOutput: "",
    commandStreaming: false,
    updatedAt: now
  };

  if (payload.kind === "reasoning") {
    const reasoning =
      payload.text !== undefined
        ? payload.text
        : `${prev.reasoning}${payload.delta ?? ""}`.slice(-16000);
    return {
      ...current,
      [id]: {
        ...prev,
        reasoning,
        reasoningStreaming: true,
        updatedAt: now
      }
    };
  }

  if (payload.kind === "message") {
    const message =
      payload.text !== undefined
        ? payload.text
        : `${prev.message}${payload.delta ?? ""}`.slice(-16000);
    return {
      ...current,
      [id]: {
        ...prev,
        message,
        messageStreaming: true,
        reasoningStreaming: false,
        updatedAt: now
      }
    };
  }

  if (payload.kind === "command") {
    const command = payload.command !== undefined ? payload.command : prev.command;
    const commandOutput =
      payload.text !== undefined
        ? payload.text
        : `${prev.commandOutput}${payload.delta ?? ""}`.slice(-16000);
    return {
      ...current,
      [id]: {
        ...prev,
        command,
        commandOutput,
        commandStreaming: true,
        updatedAt: now
      }
    };
  }

  if (payload.kind === "item_done") {
    return {
      ...current,
      [id]: {
        ...prev,
        reasoningStreaming: false,
        messageStreaming: false,
        commandStreaming: false,
        updatedAt: now
      }
    };
  }

  return current;
}

export function agentModelKey(providerId: string) {
  return `codex-omni:subagent-model:${providerId}`;
}

export function agentModelPreset(providerId: string) {
  try {
    return localStorage.getItem(agentModelKey(providerId)) ?? "";
  } catch {
    return "";
  }
}

export function isAgentAlive(agent: Pick<AgentEntry, "status">) {
  return agent.status === "running" || agent.status === "idle";
}

export function agentKey(agent: AgentEntry) {
  return `${agent.runId}:${agent.id}`;
}

export function agentMention(agent: AgentEntry) {
  return `@${agent.name.replace(/[\s@#]/g, "_")}#${agent.runId.slice(-5)}-${agent.id.slice(-8)}`;
}

export function agentDirective(input: string, agents: AgentEntry[]) {
  const match = input.trim().match(/^(@[^\s#]+#[\w-]{1,5}-[\w-]{1,8})(?:\s+([\s\S]*))?$/);
  if (!match) return null;
  const targets = agents.filter((agent) => agent.controllable && agentMention(agent) === match[1]);
  return { agent: targets.length === 1 ? targets[0] : undefined, message: match[2]?.trim() ?? "" };
}

export function controlAgent(sessionId: string, agent: AgentEntry, message?: string) {
  return api(`/api/sessions/${sessionId}/agents`, {
    method: "POST",
    body: JSON.stringify({
      id: agent.id,
      runId: agent.runId,
      action: message === undefined ? "stop" : "forward",
      message
    })
  });
}
