import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import type { GitStatusSummary } from "@codex-omni/protocol";
import { wsUrl } from "@/lib/api";
import { SYSTEM_VERSION_QUERY_KEY, type SystemVersionInfo } from "@/lib/system-update";
import type { ConnectionState } from "@/features/workspace/workspace-model";
import type { DesktopStatus, RuntimeInfo } from "@/types";

export type SessionReplayCursor = { requestId: string; lastSeq: number };
export type RealtimeMessage = Record<string, any>;
export type RealtimeMessageListener = (event: RealtimeMessage) => void;
export type RealtimeOpenListener = (ws: WebSocket) => void;

export const gitStatusSummaryQueryKey = (projectId: string) =>
  ["git-status-summary", projectId] as const;

export function readSavedGitRepository(projectId: string): string | undefined {
  if (!projectId) return undefined;
  try {
    const value = localStorage.getItem(`git-repository:${projectId}`)?.trim();
    return value || undefined;
  } catch {
    return undefined;
  }
}

export type RealtimeWsContextValue = {
  connection: ConnectionState;
  connected: boolean;
  reconnectAttempt: number;
  socketRef: { current: WebSocket | null };
  send: (payload: string | Record<string, unknown>) => boolean;
  subscribeSession: (
    sessionId: string,
    getCursor?: () => SessionReplayCursor | undefined
  ) => () => void;
  resubscribeSession: (sessionId: string) => void;
  subscribeProject: (projectId: string, repository?: string) => () => void;
  updateProjectRepository: (projectId: string, repository?: string) => void;
  getGitStatusSummary: (projectId: string) => GitStatusSummary | undefined;
  addMessageListener: (listener: RealtimeMessageListener) => () => void;
  addOpenListener: (listener: RealtimeOpenListener) => () => void;
};

const noopUnsubscribe = () => {};

const defaultSocketRef: { current: WebSocket | null } = { current: null };

const defaultContextValue: RealtimeWsContextValue = {
  connection: "disconnected",
  connected: false,
  reconnectAttempt: 0,
  socketRef: defaultSocketRef,
  send: () => false,
  subscribeSession: () => noopUnsubscribe,
  resubscribeSession: () => {},
  subscribeProject: () => noopUnsubscribe,
  updateProjectRepository: () => {},
  getGitStatusSummary: () => undefined,
  addMessageListener: () => noopUnsubscribe,
  addOpenListener: () => noopUnsubscribe
};

const RealtimeWsContext = createContext<RealtimeWsContextValue>(defaultContextValue);

type SessionSubEntry = {
  count: number;
  getCursor?: (() => SessionReplayCursor | undefined) | undefined;
};

type ProjectSubEntry = {
  count: number;
  repository?: string | undefined;
};

export function RealtimeWsProvider({
  enabled = true,
  nodeId,
  wsUrlOverride,
  children
}: {
  enabled?: boolean;
  nodeId?: string | undefined;
  wsUrlOverride?: string | undefined;
  children: ReactNode;
}) {
  const qc = useQueryClient();
  const [connection, setConnection] = useState<ConnectionState>(
    enabled ? "connecting" : "disconnected"
  );
  const [pageVisible, setPageVisible] = useState(() =>
    typeof document === "undefined" ? true : document.visibilityState === "visible"
  );
  const [reconnectNonce, setReconnectNonce] = useState(0);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const socketRef = useRef<WebSocket | null>(null);
  const reconnectAttempts = useRef(0);
  const hasConnectedOnce = useRef(false);
  const sessionSubs = useRef(new Map<string, SessionSubEntry>());
  const projectSubs = useRef(new Map<string, ProjectSubEntry>());
  const gitSummaries = useRef(new Map<string, GitStatusSummary>());
  const messageListeners = useRef(new Set<RealtimeMessageListener>());
  const openListeners = useRef(new Set<RealtimeOpenListener>());
  const invalidateTimers = useRef(new Map<string, number>());

  useEffect(() => {
    const onVisibilityChange = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, []);

  const clearInvalidateTimers = useCallback(() => {
    for (const timer of invalidateTimers.current.values()) {
      window.clearTimeout(timer);
    }
    invalidateTimers.current.clear();
  }, []);

  const scheduleInvalidate = useCallback(
    (id: string, queryKey: QueryKey, delayMs = 150) => {
      if (invalidateTimers.current.has(id)) return;
      const timer = window.setTimeout(() => {
        invalidateTimers.current.delete(id);
        void qc.invalidateQueries({ queryKey });
      }, delayMs);
      invalidateTimers.current.set(id, timer);
    },
    [qc]
  );

  const sendRaw = useCallback((ws: WebSocket | null, payload: string | Record<string, unknown>) => {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    try {
      ws.send(typeof payload === "string" ? payload : JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }, []);

  const send = useCallback(
    (payload: string | Record<string, unknown>) => sendRaw(socketRef.current, payload),
    [sendRaw]
  );

  const sendSessionSubscribe = useCallback(
    (ws: WebSocket | null, sessionId: string, entry: SessionSubEntry) => {
      const cursor = entry.getCursor?.();
      sendRaw(ws, {
        type: "session.subscribe",
        sessionId,
        ...(cursor ? { lastRequestId: cursor.requestId, lastSeq: cursor.lastSeq } : {})
      });
    },
    [sendRaw]
  );

  const sendProjectSubscribe = useCallback(
    (ws: WebSocket | null, projectId: string, repository?: string) => {
      sendRaw(ws, {
        type: "project.subscribe",
        projectId,
        ...(repository ? { repository } : {})
      });
    },
    [sendRaw]
  );

  const subscribeSession = useCallback(
    (sessionId: string, getCursor?: () => SessionReplayCursor | undefined) => {
      if (!sessionId) return noopUnsubscribe;
      const existing = sessionSubs.current.get(sessionId);
      if (existing) {
        existing.count += 1;
        if (getCursor) existing.getCursor = getCursor;
      } else {
        const entry: SessionSubEntry = { count: 1, getCursor };
        sessionSubs.current.set(sessionId, entry);
        sendSessionSubscribe(socketRef.current, sessionId, entry);
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const current = sessionSubs.current.get(sessionId);
        if (!current) return;
        current.count -= 1;
        if (current.count <= 0) {
          sessionSubs.current.delete(sessionId);
          sendRaw(socketRef.current, { type: "session.unsubscribe", sessionId });
        }
      };
    },
    [sendRaw, sendSessionSubscribe]
  );

  const resubscribeSession = useCallback(
    (sessionId: string) => {
      if (!sessionId) return;
      const ws = socketRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        setReconnectNonce((value) => value + 1);
        return;
      }
      const entry = sessionSubs.current.get(sessionId);
      if (entry) {
        sendSessionSubscribe(ws, sessionId, entry);
      } else {
        sendRaw(ws, { type: "session.subscribe", sessionId });
      }
    },
    [sendRaw, sendSessionSubscribe]
  );

  const subscribeProject = useCallback(
    (projectId: string, repository?: string) => {
      if (!projectId) return noopUnsubscribe;
      const normalizedRepo = repository?.trim() || undefined;
      const existing = projectSubs.current.get(projectId);
      if (existing) {
        existing.count += 1;
        if (normalizedRepo && existing.repository !== normalizedRepo) {
          existing.repository = normalizedRepo;
          sendProjectSubscribe(socketRef.current, projectId, normalizedRepo);
        }
      } else {
        projectSubs.current.set(projectId, { count: 1, repository: normalizedRepo });
        sendProjectSubscribe(socketRef.current, projectId, normalizedRepo);
      }
      let released = false;
      return () => {
        if (released) return;
        released = true;
        const current = projectSubs.current.get(projectId);
        if (!current) return;
        current.count -= 1;
        if (current.count <= 0) {
          projectSubs.current.delete(projectId);
          sendRaw(socketRef.current, { type: "project.unsubscribe", projectId });
        }
      };
    },
    [sendProjectSubscribe, sendRaw]
  );

  const updateProjectRepository = useCallback(
    (projectId: string, repository?: string) => {
      if (!projectId) return;
      const entry = projectSubs.current.get(projectId);
      if (!entry) return;
      const normalizedRepo = repository?.trim() || undefined;
      if (entry.repository === normalizedRepo) return;
      entry.repository = normalizedRepo;
      sendProjectSubscribe(socketRef.current, projectId, normalizedRepo);
    },
    [sendProjectSubscribe]
  );

  const getGitStatusSummary = useCallback(
    (projectId: string) => (projectId ? gitSummaries.current.get(projectId) : undefined),
    []
  );

  const addMessageListener = useCallback((listener: RealtimeMessageListener) => {
    messageListeners.current.add(listener);
    return () => {
      messageListeners.current.delete(listener);
    };
  }, []);

  const addOpenListener = useCallback((listener: RealtimeOpenListener) => {
    openListeners.current.add(listener);
    return () => {
      openListeners.current.delete(listener);
    };
  }, []);

  const handleGlobalEvent = useCallback(
    (event: RealtimeMessage) => {
      const type = event.type;
      if (type === "host.metrics" && event.payload?.sample) {
        const update = event.payload as {
          sample: { at: number; cpu: number; memory: number; storage: number; load1: number };
          uptimeSec?: number;
          cpu?: RuntimeInfo["host"]["cpu"];
          memory?: RuntimeInfo["host"]["memory"];
          storage?: RuntimeInfo["host"]["storage"];
        };
        qc.setQueryData<RuntimeInfo>(["runtime"], (current) => {
          if (!current) return current;
          const previousHistory = current.host.history ?? [];
          const last = previousHistory.at(-1);
          const nextHistory =
            last && last.at === update.sample.at
              ? [...previousHistory.slice(0, -1), update.sample]
              : [...previousHistory, update.sample].slice(-60);
          return {
            ...current,
            host: {
              ...current.host,
              ...(typeof update.uptimeSec === "number" ? { uptimeSec: update.uptimeSec } : {}),
              sampledAt: update.sample.at,
              ...(update.cpu ? { cpu: update.cpu } : {}),
              ...(update.memory ? { memory: update.memory } : {}),
              ...(update.storage ? { storage: update.storage } : {}),
              history: nextHistory
            }
          };
        });
        return;
      }

      if (type === "desktop.status" && event.payload && typeof event.payload === "object") {
        qc.setQueryData<DesktopStatus>(["desktop-status"], event.payload as DesktopStatus);
        return;
      }

      if (type === "system.update" && event.payload && typeof event.payload === "object") {
        qc.setQueryData<SystemVersionInfo>(
          SYSTEM_VERSION_QUERY_KEY,
          event.payload as SystemVersionInfo
        );
        return;
      }

      if (type === "git.status.changed" && event.payload && typeof event.payload === "object") {
        const summary = event.payload as GitStatusSummary;
        const projectId =
          typeof event.projectId === "string" && event.projectId
            ? event.projectId
            : summary.projectId;
        if (projectId) {
          gitSummaries.current.set(projectId, summary);
          qc.setQueryData<GitStatusSummary>(gitStatusSummaryQueryKey(projectId), summary);
        }
        return;
      }

      if (type === "approvals.changed") {
        scheduleInvalidate("approvals", ["approvals"], 120);
        scheduleInvalidate("approval-stats", ["approval-stats"], 180);
        return;
      }

      if (type === "runs.changed") {
        scheduleInvalidate("active-runs", ["active-runs"], 120);
        scheduleInvalidate("recent-run-sessions", ["recent-run-sessions"], 180);
        scheduleInvalidate("run-stats", ["run-stats"], 250);
        return;
      }

      if (type === "sessions.changed") {
        const projectId = typeof event.projectId === "string" ? event.projectId : "";
        if (projectId) {
          scheduleInvalidate(`sessions:${projectId}`, ["sessions", projectId], 150);
        } else {
          scheduleInvalidate("sessions:all", ["sessions"], 150);
        }
        scheduleInvalidate("recent-run-sessions", ["recent-run-sessions"], 200);
        return;
      }

      if (type === "terminals.changed") {
        const projectId = typeof event.projectId === "string" ? event.projectId : "";
        if (projectId) {
          scheduleInvalidate(`terminals:${projectId}`, ["terminals", projectId], 150);
          scheduleInvalidate(
            `terminal-chat-sessions:${projectId}`,
            ["terminal-chat-sessions", projectId],
            150
          );
        } else {
          scheduleInvalidate("terminals:all", ["terminals"], 150);
          scheduleInvalidate("terminal-chat-sessions:all", ["terminal-chat-sessions"], 150);
        }
        scheduleInvalidate("terminal-processes", ["terminal-processes"], 200);
        return;
      }

      if (type === "tasks.changed") {
        const projectId = typeof event.projectId === "string" ? event.projectId : "";
        if (projectId) {
          scheduleInvalidate(`tasks:${projectId}`, ["tasks", projectId], 150);
        } else {
          scheduleInvalidate("tasks:all", ["tasks"], 150);
        }
        return;
      }

      if (type === "schedules.changed") {
        const projectId = typeof event.projectId === "string" ? event.projectId : "";
        if (projectId) {
          scheduleInvalidate(`schedules:${projectId}`, ["schedules", projectId], 150);
        } else {
          scheduleInvalidate("schedules:all", ["schedules"], 150);
        }
        return;
      }

      if (type === "providers.changed") {
        scheduleInvalidate("providers", ["providers"], 150);
        return;
      }

      if (type === "settings.changed") {
        scheduleInvalidate("settings", ["settings"], 150);
        return;
      }

      if (type === "hub.nodes.changed" && Array.isArray(event.payload?.nodes)) {
        window.dispatchEvent(
          new CustomEvent("omni:hub-nodes-changed", { detail: event.payload.nodes })
        );
        return;
      }

      if (type === "projects.changed") {
        scheduleInvalidate("projects", ["projects"], 150);
        scheduleInvalidate("project-groups", ["project-groups"], 150);
      }
    },
    [qc, scheduleInvalidate]
  );

  useEffect(() => {
    if (!enabled || !pageVisible || typeof WebSocket === "undefined") {
      setConnection("disconnected");
      return;
    }

    let disposed = false;
    let reconnectTimer: number | undefined;
    setConnection(reconnectAttempts.current ? "reconnecting" : "connecting");

    const ws = new WebSocket(wsUrlOverride ?? wsUrl(nodeId));
    socketRef.current = ws;

    ws.onopen = () => {
      if (disposed) return;
      const isReconnect = hasConnectedOnce.current;
      hasConnectedOnce.current = true;
      reconnectAttempts.current = 0;
      setReconnectAttempt(0);
      setConnection("connected");

      for (const [projectId, entry] of projectSubs.current) {
        sendProjectSubscribe(ws, projectId, entry.repository);
      }
      for (const [sessionId, entry] of sessionSubs.current) {
        sendSessionSubscribe(ws, sessionId, entry);
      }
      for (const listener of openListeners.current) {
        try {
          listener(ws);
        } catch {
          // Isolate listener errors.
        }
      }
      if (isReconnect) {
        scheduleInvalidate("reconnect:active-runs", ["active-runs"], 100);
        scheduleInvalidate("reconnect:approvals", ["approvals"], 150);
        scheduleInvalidate("reconnect:desktop", ["desktop-status"], 200);
        scheduleInvalidate("reconnect:terminals", ["terminal-processes"], 250);
      }
    };

    ws.onerror = () => {
      if (!disposed) setConnection("reconnecting");
    };

    ws.onclose = () => {
      if (disposed) return;
      if (socketRef.current === ws) socketRef.current = null;
      reconnectAttempts.current += 1;
      setReconnectAttempt(reconnectAttempts.current);
      setConnection(reconnectAttempts.current >= 5 ? "disconnected" : "reconnecting");
      reconnectTimer = window.setTimeout(
        () => setReconnectNonce((value) => value + 1),
        Math.min(8000, 800 * 2 ** Math.min(reconnectAttempts.current - 1, 4))
      );
    };

    ws.onmessage = (message) => {
      let event: RealtimeMessage;
      try {
        event = JSON.parse(String(message.data));
      } catch {
        return;
      }
      handleGlobalEvent(event);
      for (const listener of messageListeners.current) {
        try {
          listener(event);
        } catch {
          // Isolate subscriber errors.
        }
      }
    };

    return () => {
      disposed = true;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      if (socketRef.current === ws) socketRef.current = null;
      if (ws.readyState === WebSocket.CONNECTING) {
        ws.onopen = () => ws.close();
        return;
      }
      if (ws.readyState === WebSocket.OPEN) ws.close();
    };
  }, [
    enabled,
    pageVisible,
    reconnectNonce,
    nodeId,
    wsUrlOverride,
    handleGlobalEvent,
    scheduleInvalidate,
    sendProjectSubscribe,
    sendSessionSubscribe
  ]);

  useEffect(() => clearInvalidateTimers, [clearInvalidateTimers]);

  const value = useMemo<RealtimeWsContextValue>(
    () => ({
      connection,
      connected: connection === "connected",
      reconnectAttempt,
      socketRef,
      send,
      subscribeSession,
      resubscribeSession,
      subscribeProject,
      updateProjectRepository,
      getGitStatusSummary,
      addMessageListener,
      addOpenListener
    }),
    [
      connection,
      reconnectAttempt,
      send,
      subscribeSession,
      resubscribeSession,
      subscribeProject,
      updateProjectRepository,
      getGitStatusSummary,
      addMessageListener,
      addOpenListener
    ]
  );

  return <RealtimeWsContext.Provider value={value}>{children}</RealtimeWsContext.Provider>;
}

export function useRealtimeWs(): RealtimeWsContextValue {
  return useContext(RealtimeWsContext);
}

export function useRealtimeWsConnected(): boolean {
  return useContext(RealtimeWsContext).connected;
}
