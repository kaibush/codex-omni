import type { AgentEntry } from "@codex-omni/protocol";
import { api } from "@/lib/api";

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
