import { EventEmitter } from "node:events";
import type { FSWatcher } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectGitWatcher, summarizeGitStatus } from "./project-git-watcher.js";
import type { RealtimeSocket } from "./realtime-hub.js";

function mockSocket(): RealtimeSocket & { sent: Array<{ type: string; projectId?: string; payload: any }> } {
  const sent: Array<{ type: string; projectId?: string; payload: any }> = [];
  return {
    OPEN: 1,
    readyState: 1,
    sent,
    send(data: string) {
      sent.push(JSON.parse(data));
    }
  };
}

describe("ProjectGitWatcher", () => {
  const watchers: ProjectGitWatcher[] = [];
  afterEach(() => {
    while (watchers.length) watchers.pop()?.shutdown();
  });

  it("deduplicates MM files in changedCount while keeping section counts", () => {
    const summary = summarizeGitStatus(
      "p1",
      "/repo",
      {
        isRepository: true,
        branch: "main",
        ahead: 2,
        behind: 1,
        hasUpstream: true,
        files: [
          {
            path: "a.ts",
            indexStatus: "M",
            worktreeStatus: "M",
            staged: true,
            unstaged: true,
            untracked: false,
            conflict: false
          },
          {
            path: "b.ts",
            indexStatus: "?",
            worktreeStatus: "?",
            staged: false,
            unstaged: true,
            untracked: true,
            conflict: false
          }
        ]
      },
      1000
    );
    expect(summary).toMatchObject({
      changedCount: 2,
      stagedCount: 1,
      unstagedCount: 2,
      untrackedCount: 1,
      conflictCount: 0,
      branch: "main",
      ahead: 2,
      behind: 1
    });
  });

  it("pushes initial snapshot, deduplicates unchanged status, broadcasts changes on notify, and cleans up", async () => {
    let files = [
      {
        path: "src/a.ts",
        indexStatus: " ",
        worktreeStatus: "M",
        staged: false,
        unstaged: true,
        untracked: false,
        conflict: false
      }
    ];
    const readStatus = vi.fn(async () => ({
      isRepository: true as const,
      branch: "main",
      ahead: 0,
      behind: 0,
      hasUpstream: true,
      files: [...files]
    }));
    const closeSpy = vi.fn();
    const fakeWatch = vi.fn(() => {
      const emitter = new EventEmitter() as FSWatcher;
      emitter.close = closeSpy;
      return emitter;
    });

    const watcher = new ProjectGitWatcher({
      resolveRepository: async (projectId, repository) => ({
        projectId,
        repository: repository ?? "/repo"
      }),
      readStatus,
      resolveGitDir: async () => null,
      watchDir: fakeWatch as unknown as typeof import("node:fs").watch,
      debounceMs: 20,
      pollIntervalMs: 0,
      freshCacheMs: 0
    });
    watchers.push(watcher);

    const s1 = mockSocket();
    const s2 = mockSocket();
    await watcher.subscribe("p1", s1);
    expect(s1.sent).toHaveLength(1);
    expect(s1.sent[0]?.payload.changedCount).toBe(1);
    expect(watcher.activeWatchCount).toBe(1);

    // Second subscriber receives current snapshot; unchanged status doesn't re-send to s1
    await watcher.subscribe("p1", s2);
    expect(s2.sent).toHaveLength(1);
    expect(s1.sent).toHaveLength(1);

    // Notify with changed files -> both sockets receive updated count
    files = [
      ...files,
      {
        path: "src/b.ts",
        indexStatus: "?",
        worktreeStatus: "?",
        staged: false,
        unstaged: true,
        untracked: true,
        conflict: false
      }
    ];
    watcher.notifyProject("p1", true);
    await vi.waitFor(() => {
      expect(s1.sent).toHaveLength(2);
      expect(s2.sent).toHaveLength(2);
    });
    expect(s1.sent[1]?.payload.changedCount).toBe(2);

    // Unsubscribing both cleans up the watched entry
    watcher.unsubscribeProject("p1", s1);
    expect(watcher.activeWatchCount).toBe(1);
    watcher.unsubscribeSocket(s2);
    expect(watcher.activeWatchCount).toBe(0);
  });

  it("ignores stale subscribe resolution if socket unsubscribed while resolving", async () => {
    let resolveRepo!: (value: { projectId: string; repository: string }) => void;
    const watcher = new ProjectGitWatcher({
      resolveRepository: () =>
        new Promise((resolve) => {
          resolveRepo = resolve;
        }),
      readStatus: async () => ({ isRepository: false as const, files: [] }),
      resolveGitDir: async () => null,
      pollIntervalMs: 0
    });
    watchers.push(watcher);

    const socket = mockSocket();
    const pending = watcher.subscribe("p1", socket);
    watcher.unsubscribeSocket(socket);
    resolveRepo({ projectId: "p1", repository: "/repo" });
    await pending;

    expect(watcher.activeWatchCount).toBe(0);
    expect(socket.sent).toHaveLength(0);
  });
});
