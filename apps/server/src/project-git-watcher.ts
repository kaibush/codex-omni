import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { watch as fsWatch, type FSWatcher } from "node:fs";
import { access } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { GitStatusSummary } from "@codex-omni/protocol";
import { gitStatus } from "./project-git.js";
import type { RealtimeSocket } from "./realtime-hub.js";

const execFileAsync = promisify(execFile);

type GitStatusResult = Awaited<ReturnType<typeof gitStatus>>;

export type ProjectGitWatcherOptions = {
  resolveRepository: (
    projectId: string,
    repository?: string
  ) => Promise<{ projectId: string; repository: string } | null>;
  readStatus?: (repoPath: string) => Promise<GitStatusResult>;
  resolveGitDir?: (repoPath: string) => Promise<string | null>;
  watchDir?: typeof fsWatch;
  debounceMs?: number;
  pollIntervalMs?: number;
  freshCacheMs?: number;
  now?: () => number;
};

type WatchedEntry = {
  key: string;
  projectId: string;
  repository: string;
  subscribers: Set<RealtimeSocket>;
  watchers: FSWatcher[];
  debounceTimer: ReturnType<typeof setTimeout> | null;
  pollTimer: ReturnType<typeof setTimeout> | null;
  inFlight: Promise<GitStatusSummary | null> | null;
  pendingRefresh: boolean;
  lastSummary: GitStatusSummary | null;
  disposed: boolean;
};

async function defaultResolveGitDir(repoPath: string): Promise<string | null> {
  try {
    const { stdout } = await execFileAsync("git", ["rev-parse", "--git-dir"], {
      cwd: repoPath,
      encoding: "utf8",
      timeout: 5_000
    });
    const raw = stdout.trim();
    if (!raw) return null;
    return path.resolve(repoPath, raw);
  } catch {
    return null;
  }
}

export function summarizeGitStatus(
  projectId: string,
  repository: string,
  status: GitStatusResult,
  updatedAt: number
): GitStatusSummary {
  if (!status.isRepository) {
    return {
      projectId,
      repository,
      isRepository: false,
      branch: "",
      ahead: 0,
      behind: 0,
      hasUpstream: false,
      changedCount: 0,
      stagedCount: 0,
      unstagedCount: 0,
      untrackedCount: 0,
      conflictCount: 0,
      signature: "non-repo",
      updatedAt
    };
  }

  let stagedCount = 0;
  let unstagedCount = 0;
  let untrackedCount = 0;
  let conflictCount = 0;
  for (const file of status.files) {
    if (file.conflict) {
      conflictCount += 1;
      continue;
    }
    if (file.staged) stagedCount += 1;
    if (file.unstaged) unstagedCount += 1;
    if (file.untracked) untrackedCount += 1;
  }

  const hash = createHash("sha1");
  hash.update(
    `${status.branch}\0${status.ahead}\0${status.behind}\0${status.hasUpstream ? 1 : 0}\0`
  );
  const sorted = [...status.files].sort((left, right) => left.path.localeCompare(right.path));
  for (const file of sorted) {
    hash.update(`${file.indexStatus}${file.worktreeStatus}:${file.path}\0`);
  }

  return {
    projectId,
    repository,
    isRepository: true,
    branch: status.branch,
    ahead: status.ahead,
    behind: status.behind,
    hasUpstream: status.hasUpstream,
    changedCount: status.files.length,
    stagedCount,
    unstagedCount,
    untrackedCount,
    conflictCount,
    signature: hash.digest("hex"),
    updatedAt
  };
}

export class ProjectGitWatcher {
  private readonly resolveRepository: ProjectGitWatcherOptions["resolveRepository"];
  private readonly readStatus: (repoPath: string) => Promise<GitStatusResult>;
  private readonly resolveGitDir: (repoPath: string) => Promise<string | null>;
  private readonly watchDir: typeof fsWatch;
  private readonly debounceMs: number;
  private readonly pollIntervalMs: number;
  private readonly freshCacheMs: number;
  private readonly now: () => number;

  private entries = new Map<string, WatchedEntry>();
  private socketProjects = new Map<RealtimeSocket, Map<string, string>>();
  private socketProjectTokens = new Map<RealtimeSocket, Map<string, number>>();
  private closedSockets = new WeakSet<RealtimeSocket>();
  private stopped = false;

  constructor(options: ProjectGitWatcherOptions) {
    this.resolveRepository = options.resolveRepository;
    this.readStatus = options.readStatus ?? gitStatus;
    this.resolveGitDir = options.resolveGitDir ?? defaultResolveGitDir;
    this.watchDir = options.watchDir ?? fsWatch;
    this.debounceMs = options.debounceMs ?? 300;
    this.pollIntervalMs = options.pollIntervalMs ?? 4_000;
    this.freshCacheMs = options.freshCacheMs ?? 800;
    this.now = options.now ?? (() => Date.now());
  }

  private nextToken(socket: RealtimeSocket, projectId: string): number {
    let tokens = this.socketProjectTokens.get(socket);
    if (!tokens) {
      tokens = new Map<string, number>();
      this.socketProjectTokens.set(socket, tokens);
    }
    const next = (tokens.get(projectId) ?? 0) + 1;
    tokens.set(projectId, next);
    return next;
  }

  private isTokenCurrent(socket: RealtimeSocket, projectId: string, token: number): boolean {
    if (this.stopped || this.closedSockets.has(socket) || socket.readyState !== socket.OPEN) {
      return false;
    }
    return this.socketProjectTokens.get(socket)?.get(projectId) === token;
  }

  async subscribe(
    projectId: string,
    socket: RealtimeSocket,
    repository?: string
  ): Promise<GitStatusSummary | null> {
    if (this.stopped || !projectId || socket.readyState !== socket.OPEN) return null;
    this.closedSockets.delete(socket);
    const token = this.nextToken(socket, projectId);
    let resolved: { projectId: string; repository: string } | null = null;
    try {
      resolved = await this.resolveRepository(projectId, repository);
    } catch {
      return null;
    }
    if (!resolved || !this.isTokenCurrent(socket, projectId, token)) return null;

    const key = `${resolved.projectId}\0${resolved.repository}`;
    const currentProjects = this.socketProjects.get(socket) ?? new Map<string, string>();
    const previousKey = currentProjects.get(projectId);
    if (previousKey && previousKey !== key) {
      this.detachSocketFromKey(previousKey, socket);
    }
    currentProjects.set(projectId, key);
    this.socketProjects.set(socket, currentProjects);

    let entry = this.entries.get(key);
    const isNewEntry = !entry;
    if (!entry) {
      entry = {
        key,
        projectId: resolved.projectId,
        repository: resolved.repository,
        subscribers: new Set<RealtimeSocket>(),
        watchers: [],
        debounceTimer: null,
        pollTimer: null,
        inFlight: null,
        pendingRefresh: false,
        lastSummary: null,
        disposed: false
      };
      this.entries.set(key, entry);
    }
    entry.subscribers.add(socket);

    if (isNewEntry) {
      void this.attachGitWatchers(entry);
      this.schedulePoll(entry);
    }

    if (entry.lastSummary && this.now() - entry.lastSummary.updatedAt <= this.freshCacheMs) {
      this.sendSummary(socket, entry.lastSummary);
      return entry.lastSummary;
    }

    return await this.refreshEntry(entry, { targetSocket: socket });
  }

  unsubscribeProject(projectId: string, socket: RealtimeSocket): void {
    this.nextToken(socket, projectId);
    const currentProjects = this.socketProjects.get(socket);
    if (!currentProjects) return;
    const key = currentProjects.get(projectId);
    if (key) {
      currentProjects.delete(projectId);
      this.detachSocketFromKey(key, socket);
    }
    if (currentProjects.size === 0) {
      this.socketProjects.delete(socket);
    }
  }

  unsubscribeSocket(socket: RealtimeSocket): void {
    this.closedSockets.add(socket);
    this.socketProjectTokens.delete(socket);
    const currentProjects = this.socketProjects.get(socket);
    if (!currentProjects) return;
    for (const key of currentProjects.values()) {
      this.detachSocketFromKey(key, socket);
    }
    this.socketProjects.delete(socket);
  }

  notifyProject(projectId: string, immediate = false): void {
    if (this.stopped || !projectId) return;
    for (const entry of this.entries.values()) {
      if (entry.projectId !== projectId || entry.disposed) continue;
      if (immediate) {
        if (entry.debounceTimer) {
          clearTimeout(entry.debounceTimer);
          entry.debounceTimer = null;
        }
        void this.refreshEntry(entry);
      } else {
        this.scheduleRefresh(entry, this.debounceMs);
      }
    }
  }

  shutdown(): void {
    this.stopped = true;
    for (const entry of this.entries.values()) {
      this.disposeEntry(entry);
    }
    this.entries.clear();
    this.socketProjects.clear();
    this.socketProjectTokens.clear();
  }

  get activeWatchCount(): number {
    return this.entries.size;
  }

  private detachSocketFromKey(key: string, socket: RealtimeSocket): void {
    const entry = this.entries.get(key);
    if (!entry) return;
    entry.subscribers.delete(socket);
    if (entry.subscribers.size === 0) {
      this.disposeEntry(entry);
      this.entries.delete(key);
    }
  }

  private disposeEntry(entry: WatchedEntry): void {
    entry.disposed = true;
    if (entry.debounceTimer) {
      clearTimeout(entry.debounceTimer);
      entry.debounceTimer = null;
    }
    if (entry.pollTimer) {
      clearTimeout(entry.pollTimer);
      entry.pollTimer = null;
    }
    for (const watcher of entry.watchers) {
      try {
        watcher.close();
      } catch {
        // Ignore watcher close errors.
      }
    }
    entry.watchers = [];
    entry.subscribers.clear();
  }

  private async attachGitWatchers(entry: WatchedEntry): Promise<void> {
    const gitDir = await this.resolveGitDir(entry.repository);
    if (!gitDir || entry.disposed || this.stopped) return;
    const dirsToWatch = [gitDir, path.join(gitDir, "refs", "heads")];
    for (const dir of dirsToWatch) {
      if (entry.disposed || this.stopped) return;
      try {
        await access(dir);
      } catch {
        continue;
      }
      if (entry.disposed || this.stopped) return;
      try {
        const watcher = this.watchDir(dir, { persistent: false }, (_eventType, filename) => {
          if (entry.disposed || this.stopped) return;
          const name = typeof filename === "string" ? filename : "";
          if (name.endsWith(".lock")) return;
          this.scheduleRefresh(entry, this.debounceMs);
        });
        watcher.on("error", () => {
          // Directory may vanish or platform watcher may fail; polling fallback stays active.
        });
        entry.watchers.push(watcher);
      } catch {
        // Ignore platforms or environments where fs.watch cannot attach.
      }
    }
  }

  private schedulePoll(entry: WatchedEntry): void {
    if (entry.disposed || this.stopped || this.pollIntervalMs <= 0) return;
    if (entry.pollTimer) clearTimeout(entry.pollTimer);
    entry.pollTimer = setTimeout(() => {
      entry.pollTimer = null;
      if (entry.disposed || this.stopped) return;
      void this.refreshEntry(entry).finally(() => {
        if (!entry.disposed && !this.stopped) {
          this.schedulePoll(entry);
        }
      });
    }, this.pollIntervalMs);
    entry.pollTimer.unref?.();
  }

  private scheduleRefresh(entry: WatchedEntry, delayMs: number): void {
    if (entry.disposed || this.stopped) return;
    if (entry.debounceTimer) clearTimeout(entry.debounceTimer);
    entry.debounceTimer = setTimeout(() => {
      entry.debounceTimer = null;
      if (!entry.disposed && !this.stopped) {
        void this.refreshEntry(entry);
      }
    }, delayMs);
    entry.debounceTimer.unref?.();
  }

  private async refreshEntry(
    entry: WatchedEntry,
    options: { targetSocket?: RealtimeSocket } = {}
  ): Promise<GitStatusSummary | null> {
    if (entry.disposed || this.stopped) return null;
    if (entry.inFlight) {
      entry.pendingRefresh = true;
      const result = await entry.inFlight;
      if (result && options.targetSocket && entry.subscribers.has(options.targetSocket)) {
        this.sendSummary(options.targetSocket, result);
      }
      return result;
    }

    const run = (async (): Promise<GitStatusSummary | null> => {
      try {
        const raw = await this.readStatus(entry.repository);
        if (entry.disposed || this.stopped) return null;
        const summary = summarizeGitStatus(entry.projectId, entry.repository, raw, this.now());
        const changed = entry.lastSummary?.signature !== summary.signature;
        entry.lastSummary = summary;
        if (changed) {
          this.broadcastSummary(entry, summary);
        } else if (options.targetSocket && entry.subscribers.has(options.targetSocket)) {
          this.sendSummary(options.targetSocket, summary);
        }
        return summary;
      } catch {
        return null;
      }
    })().finally(() => {
      entry.inFlight = null;
      if (entry.pendingRefresh && !entry.disposed && !this.stopped) {
        entry.pendingRefresh = false;
        this.scheduleRefresh(entry, Math.min(150, this.debounceMs));
      }
    });

    entry.inFlight = run;
    return await run;
  }

  private sendSummary(socket: RealtimeSocket, summary: GitStatusSummary): void {
    if (socket.readyState !== socket.OPEN) return;
    try {
      socket.send(
        JSON.stringify({
          type: "git.status.changed",
          projectId: summary.projectId,
          payload: summary
        })
      );
    } catch {
      // Socket closed mid-send.
    }
  }

  private broadcastSummary(entry: WatchedEntry, summary: GitStatusSummary): void {
    const body = JSON.stringify({
      type: "git.status.changed",
      projectId: summary.projectId,
      payload: summary
    });
    for (const socket of entry.subscribers) {
      if (socket.readyState !== socket.OPEN) continue;
      try {
        socket.send(body);
      } catch {
        // Isolate faulty sockets.
      }
    }
  }
}
