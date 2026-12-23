import { describe, expect, it, vi } from "vitest";
import { RealtimeHub, type RealtimeSocket } from "./realtime-hub.js";

function mockSocket(open = true): RealtimeSocket & { sent: unknown[] } {
  const sent: unknown[] = [];
  return {
    OPEN: 1,
    readyState: open ? 1 : 3,
    sent,
    send(data: string) {
      sent.push(JSON.parse(data));
    }
  };
}

describe("RealtimeHub", () => {
  it("broadcasts global and project-scoped events and cleans up on unregister", () => {
    const hub = new RealtimeHub();
    const a = mockSocket();
    const b = mockSocket();
    const closed = mockSocket(false);

    const disposeA = hub.register(a);
    hub.register(b);
    hub.register(closed);
    hub.subscribeProject("p1", a);
    hub.subscribeProject("p2", b);

    hub.broadcastGlobal({ type: "runs.changed", payload: { reason: "started" } });
    expect(a.sent).toEqual([{ type: "runs.changed", payload: { reason: "started" } }]);
    expect(b.sent).toEqual([{ type: "runs.changed", payload: { reason: "started" } }]);
    expect(closed.sent).toEqual([]);

    hub.broadcastProject("p1", { type: "fs.changed", payload: { paths: ["a.ts"] } });
    expect(a.sent).toHaveLength(2);
    expect(a.sent[1]).toEqual({
      type: "fs.changed",
      projectId: "p1",
      payload: { paths: ["a.ts"] }
    });
    expect(b.sent).toHaveLength(1);

    disposeA();
    expect(hub.projectSubscriberCount("p1")).toBe(0);
    expect(hub.connectionCount).toBe(2);

    hub.broadcastProject("p1", { type: "fs.changed", payload: { paths: ["b.ts"] } });
    expect(a.sent).toHaveLength(2);
  });

  it("isolates sockets that throw during send", () => {
    const hub = new RealtimeHub();
    const broken: RealtimeSocket = {
      OPEN: 1,
      readyState: 1,
      send: vi.fn(() => {
        throw new Error("socket closed");
      })
    };
    const healthy = mockSocket();
    hub.register(broken);
    hub.register(healthy);

    expect(() => hub.broadcastGlobal({ type: "approvals.changed" })).not.toThrow();
    expect(healthy.sent).toEqual([{ type: "approvals.changed" }]);
  });
});
