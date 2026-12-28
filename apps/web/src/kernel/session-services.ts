import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  OmniServices,
  type OmniKernel,
  type OmniSessionSummary,
  type OmniTimelineEvent
} from "@codex-omni/plugin-sdk";
import { api } from "@/lib/api";
import { useRealtimeWs } from "@/lib/realtime-ws";
import type { Session, TimelineItem, Message } from "@/types";
import {
  parseComposerDraft,
  stringifyComposerDraft,
  attachmentKind
} from "@/features/workspace/composer-attachments";
import { usePluginHost } from "./PluginHostProvider";
import { json } from "./client-services";

type Row = Pick<
  Session,
  | "id"
  | "title"
  | "projectId"
  | "clientType"
  | "providerId"
  | "model"
  | "archivedAt"
  | "status"
  | "lastMessageAt"
  | "updatedAt"
> & {
  lastRunId?: string | null;
  runStatus?: OmniSessionSummary["runStatus"] | null;
  stopReason?: string | null;
  pendingApprovals?: number;
  endedAt?: number | null;
};
export function summarize(row: Row, unread = false): OmniSessionSummary {
  return {
    id: row.id,
    projectId: row.projectId,
    title: row.title,
    client: row.clientType === "claude-code" ? "claude" : "codex",
    providerId: row.providerId ?? undefined,
    model: row.model ?? undefined,
    archived: Boolean(row.archivedAt),
    isRunning: row.status === "running",
    unread,
    runStatus: row.runStatus ?? undefined,
    stopReason: row.stopReason ?? undefined,
    lastRunId: row.lastRunId ?? undefined,
    pendingApprovals: row.pendingApprovals ?? 0,
    updatedAt: new Date(
      Math.max(row.endedAt ?? 0, row.lastMessageAt ?? 0, row.updatedAt)
    ).toISOString()
  };
}
export function useExtensionSessions(active: string, local: Session[] | undefined) {
  const host = usePluginHost(),
    qc = useQueryClient();
  const { addMessageListener, connected: wsConnected } = useRealtimeWs();
  const user = host?.userId ?? "local";
  const canRead =
    host?.installedPlugins.some(
      (p) =>
        p.enabled &&
        (p.manifest.permissions.includes("workspace:read") ||
          p.manifest.permissions.includes("conversation:control"))
    ) ?? false;
  const key = useMemo(() => ["plugin-sessions", user], [user]);
  const query = useQuery({
    queryKey: key,
    enabled: canRead,
    queryFn: () => api<Row[]>("/api/plugins/_runtime/sessions"),
    refetchInterval: canRead ? 60000 : false
  });
  const [read, setRead] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem("omni:read:" + user) ?? "{}") ?? {};
    } catch {
      return {};
    }
  });
  useEffect(() => {
    if (!canRead) return;
    const refresh = () => void qc.invalidateQueries({ queryKey: key });
    let timer: number | undefined;
    const stop = addMessageListener((event) => {
      if (
        ["runs.changed", "sessions.changed", "approvals.changed", "projects.changed"].includes(
          event.type
        ) &&
        timer === undefined
      )
        timer = window.setTimeout(() => {
          timer = undefined;
          refresh();
        }, 160);
    });
    if (wsConnected) refresh();
    return () => {
      stop();
      window.clearTimeout(timer);
    };
  }, [canRead, addMessageListener, wsConnected, qc, key]);
  useEffect(() => {
    if (!query.data || !canRead) return;
    const next: Record<string, string> = {};
    for (const row of query.data)
      next[row.id] =
        row.status === "running"
          ? (read[row.id] ?? "")
          : row.id === active || read[row.id] === undefined
            ? (row.lastRunId ?? "")
            : read[row.id]!;
    if (JSON.stringify(next) !== JSON.stringify(read)) {
      setRead(next);
      try {
        localStorage.setItem("omni:read:" + user, JSON.stringify(next));
      } catch {
        /* private mode */
      }
    }
  }, [query.data, active, user, read, canRead]);
  return useMemo(() => {
    const index = new Map<string, OmniSessionSummary>();
    if (canRead)
      for (const row of query.data ?? [])
        index.set(
          row.id,
          summarize(
            row,
            Boolean(
              row.lastRunId &&
              row.status !== "running" &&
              row.id !== active &&
              read[row.id] !== undefined &&
              read[row.id] !== row.lastRunId
            )
          )
        );
    for (const row of local ?? []) {
      const prior = index.get(row.id);
      if (!prior) index.set(row.id, summarize(row));
      else prior.title = row.title;
    }
    return index;
  }, [active, query.data, read, local, canRead]);
}
function timeline(item: TimelineItem): OmniTimelineEvent {
  const kind =
    item.kind === "activity"
      ? "tool_call"
      : item.kind === "tool"
        ? "tool_result"
        : item.kind === "error" || item.kind === "file"
          ? "system"
          : item.kind;
  return {
    id: item.id,
    kind,
    content: item.text ?? "",
    createdAt: new Date(item.createdAt ?? 0).toISOString(),
    toolName: item.data?.tool,
    metadata: item.data ? structuredClone(item.data) : {}
  };
}
export function bindConversation(
  kernel: OmniKernel,
  current: () => {
    sessionId: string;
    input: string;
    events: TimelineItem[];
    running: boolean;
    index: Map<string, OmniSessionSummary>;
  },
  setInput: (value: string) => void,
  listeners: Set<() => void>
) {
  const cache = new Map<string, OmniTimelineEvent[]>();
  const session = (id = current().sessionId) => {
    const row = current().index.get(id);
    if (!row) throw new Error("未找到会话");
    return row;
  };
  const draftKey = (id: string) => "codex-omni:draft:" + session(id).projectId + ":" + id;
  const send = async (data: unknown) => {
    await api("/api/plugins/_runtime/conversation", json(data));
  };
  return kernel.provideCoreService(OmniServices.Conversation, {
    getEvents(id = current().sessionId) {
      return id === current().sessionId
        ? current().events.map(timeline)
        : structuredClone(cache.get(id) ?? []);
    },
    async loadEvents(id) {
      const { messages } = await api<{ messages: Message[] }>(
        "/api/sessions/" + encodeURIComponent(id) + "?limit=200"
      );
      const events = messages.map((m) =>
        timeline({
          id: m.id,
          kind: m.role === "run" ? "system" : m.role,
          text: m.content,
          createdAt: m.createdAt,
          data: m.dataJson ? JSON.parse(m.dataJson) : {}
        })
      );
      if (cache.size >= 10) cache.delete(cache.keys().next().value!);
      cache.set(id, events);
      return structuredClone(events);
    },
    getPhase(id = current().sessionId) {
      const row = current().index.get(id);
      if (row?.pendingApprovals) return "awaiting-approval";
      if (id !== current().sessionId) return row?.isRunning ? "thinking" : "idle";
      if (!current().running && !row?.isRunning) return "idle";
      const last = current().events.at(-1);
      return last?.kind === "assistant"
        ? "streaming"
        : last?.kind === "tool" || last?.kind === "activity"
          ? "tool"
          : "thinking";
    },
    getComposerDraft(id = current().sessionId) {
      return id === current().sessionId
        ? current().input
        : parseComposerDraft(localStorage.getItem(draftKey(id))).text;
    },
    setComposerDraft(text, id = current().sessionId) {
      if (id === current().sessionId) setInput(text);
      else {
        const key = draftKey(id);
        localStorage.setItem(
          key,
          stringifyComposerDraft(text, parseComposerDraft(localStorage.getItem(key)).attachments)
        );
      }
    },
    async sendPrompt(input) {
      const row = session(input.sessionId);
      const args = { sessionId: row.id, projectId: row.projectId };
      const prompt = await kernel.hooks.runWaterfall("prompt:transform", input.prompt, args);
      await kernel.hooks.runAround("conversation:send", { ...args, prompt }, (data) =>
        send({
          type: "turn.enqueue",
          autoStart: true,
          ...args,
          message: data.prompt,
          providerId: row.providerId,
          model: input.model,
          reasoningEffort: input.reasoningEffort,
          attachments: input.attachments?.map((path) => ({
            path,
            name: path.split("/").at(-1),
            kind: attachmentKind(path)
          }))
        })
      );
    },
    async abortRun(id = current().sessionId) {
      await api("/api/runs/" + encodeURIComponent(session(id).id) + "/cancel", { method: "POST" });
    },
    async resolveApproval(requestId, decision) {
      await kernel.hooks.runAround(
        "approval:respond",
        {
          sessionId: session().id,
          requestId,
          decision: decision === "approve" ? "accept" : "decline"
        },
        (data) => send({ ...data, type: "approval.respond" })
      );
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  });
}
