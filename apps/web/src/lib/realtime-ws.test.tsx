/** @vitest-environment jsdom */
import { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GitStatusSummary } from "@codex-omni/protocol";
import {
  RealtimeWsProvider,
  gitStatusSummaryQueryKey,
  useRealtimeWs
} from "./realtime-ws";

class FakeWebSocket {
  static OPEN = 1;
  static CONNECTING = 0;
  static CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: Array<Record<string, unknown>> = [];
  onopen: (() => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;

  constructor(public url: string) {
    FakeWebSocket.instances.push(this);
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.();
  }

  receive(payload: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }

  close() {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.();
  }
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let qc: QueryClient | null = null;

afterEach(() => {
  root?.unmount();
  root = null;
  qc?.clear();
  qc = null;
  container?.remove();
  container = null;
  FakeWebSocket.instances = [];
  vi.unstubAllGlobals();
});

function Probe({
  projectId,
  sessionId,
  repository
}: {
  projectId: string;
  sessionId: string;
  repository?: string;
}) {
  const { connection, subscribeProject, subscribeSession } = useRealtimeWs();
  useEffect(() => {
    if (!projectId) return;
    return subscribeProject(projectId, repository);
  }, [projectId, repository, subscribeProject]);

  useEffect(() => {
    if (!sessionId) return;
    return subscribeSession(sessionId, () => ({ requestId: `req-${sessionId}`, lastSeq: 3 }));
  }, [sessionId, subscribeSession]);

  return <div data-testid="state">{connection}</div>;
}

describe("RealtimeWsProvider", () => {
  it("reuses one WebSocket across session/project switches, sends explicit unsubscribes, and updates git summary cache", async () => {
    vi.stubGlobal("WebSocket", FakeWebSocket);
    qc = new QueryClient();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    root.render(
      <QueryClientProvider client={qc}>
        <RealtimeWsProvider>
          <Probe projectId="p1" sessionId="s1" repository="/repo-a" />
        </RealtimeWsProvider>
      </QueryClientProvider>
    );

    await vi.waitFor(() => expect(FakeWebSocket.instances).toHaveLength(1));
    const socket = FakeWebSocket.instances[0]!;
    socket.open();

    await vi.waitFor(() => expect(container!.textContent).toBe("connected"));
    expect(socket.sent).toEqual([
      { type: "project.subscribe", projectId: "p1", repository: "/repo-a" },
      { type: "session.subscribe", sessionId: "s1", lastRequestId: "req-s1", lastSeq: 3 }
    ]);

    // Switch project and session -> same WS connection, explicit unsubscribe + subscribe
    root.render(
      <QueryClientProvider client={qc}>
        <RealtimeWsProvider>
          <Probe projectId="p2" sessionId="s2" />
        </RealtimeWsProvider>
      </QueryClientProvider>
    );

    await vi.waitFor(() => expect(socket.sent).toHaveLength(6));
    expect(FakeWebSocket.instances).toHaveLength(1);
    expect(socket.sent.slice(2)).toEqual([
      { type: "project.unsubscribe", projectId: "p1" },
      { type: "session.unsubscribe", sessionId: "s1" },
      { type: "project.subscribe", projectId: "p2" },
      { type: "session.subscribe", sessionId: "s2", lastRequestId: "req-s2", lastSeq: 3 }
    ]);

    // Push git.status.changed -> updates React Query cache directly
    const summary: GitStatusSummary = {
      projectId: "p2",
      repository: "/repo-p2",
      isRepository: true,
      branch: "main",
      ahead: 0,
      behind: 0,
      hasUpstream: true,
      changedCount: 5,
      stagedCount: 2,
      unstagedCount: 3,
      untrackedCount: 1,
      conflictCount: 0,
      signature: "abc123",
      updatedAt: 999
    };
    socket.receive({ type: "git.status.changed", projectId: "p2", payload: summary });
    expect(qc.getQueryData(gitStatusSummaryQueryKey("p2"))).toEqual(summary);
  });
});
