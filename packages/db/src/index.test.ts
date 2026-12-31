import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Store } from "./index.js";
let store: Store | undefined;
afterEach(() => store?.db.close());
describe("Store", () => {
  it("lists recent run sessions by default, keeping only the latest run per session", () => {
    store = new Store(":memory:");
    const provider = store.upsertProvider({ name: "Provider" });
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp", providerId: provider.id });
    const sessions = Array.from({ length: 51 }, (_, index) => {
      const session = store!.createSession({ projectId: project.id, providerId: provider.id, title: `Session ${index}` });
      store!.createRun({ id: `run-${index}`, sessionId: session.id, projectId: project.id, providerId: provider.id, serviceInstanceId: "test", cwd: "/tmp", startedAt: index + 1 });
      return session;
    });
    store.createRun({ id: "run-latest", sessionId: sessions[0]!.id, projectId: project.id, providerId: provider.id, serviceInstanceId: "test", cwd: "/tmp", startedAt: 100 });
    const recent = store.listRecentRunSessions();
    expect(recent).toHaveLength(50);
    expect(recent[0]).toMatchObject({ id: "run-latest", sessionTitle: "Session 0", projectName: "Project", providerName: "Provider" });
    expect(recent.filter((item) => item.sessionId === sessions[0]!.id)).toHaveLength(1);
    expect(recent.at(-1)?.sessionTitle).toBe("Session 2");
    expect(store.listRecentRunSessions(200)).toHaveLength(51);
  });
  it("breaks same-millisecond run ties by insertion order", () => {
    store = new Store(":memory:");
    const provider = store.upsertProvider({ name: "Provider" });
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp", providerId: provider.id });
    const session = store.createSession({ projectId: project.id, providerId: provider.id });
    store.createRun({ id: "run-z", sessionId: session.id, projectId: project.id, providerId: provider.id, serviceInstanceId: "test", cwd: "/tmp", startedAt: 100 });
    store.createRun({ id: "run-a", sessionId: session.id, projectId: project.id, providerId: provider.id, serviceInstanceId: "test", cwd: "/tmp", startedAt: 100 });

    expect(store.getLatestRun(session.id)?.id).toBe("run-a");
    expect(store.listRuns({ sessionId: session.id }).map((run) => run.id)).toEqual(["run-a", "run-z"]);
    expect(store.listRunningRuns().map((run) => run.id)).toEqual(["run-a", "run-z"]);
    expect(store.listRecentRunSessions().find((item) => item.sessionId === session.id)?.id).toBe("run-a");
  });
  it("can list the same sessions by creation time instead of the latest run", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const older = store.createSession({ projectId: project.id, title: "Older" });
    const newer = store.createSession({ projectId: project.id, title: "Newer" });
    store.db.prepare("UPDATE sessions SET created_at=? WHERE id=?").run(10, older.id);
    store.db.prepare("UPDATE sessions SET created_at=? WHERE id=?").run(40, newer.id);
    store.createRun({
      id: "older-run",
      sessionId: older.id,
      projectId: project.id,
      serviceInstanceId: "test",
      cwd: "/tmp",
      startedAt: 90
    });
    store.createRun({
      id: "newer-run",
      sessionId: newer.id,
      projectId: project.id,
      serviceInstanceId: "test",
      cwd: "/tmp",
      startedAt: 20
    });
    expect(store.listRecentRunSessions(10, "updated").map((item) => item.id)).toEqual([
      "older-run",
      "newer-run"
    ]);
    expect(store.listRecentRunSessions(10, "created")).toMatchObject([
      { id: "newer-run", sessionCreatedAt: 40 },
      { id: "older-run", sessionCreatedAt: 10 }
    ]);
  });
  it("keeps the session client in recent runs, search and approvals without a provider", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const identities = [
      { kind: "chat", clientType: "codex" },
      { kind: "chat", clientType: "claude-code" },
      { kind: "terminal-chat", clientType: "codex" }
    ] as const;
    for (const [index, identity] of identities.entries()) {
      const session = store.createSession({
        projectId: project.id,
        title: `Identity ${index}`,
        ...identity
      });
      store.addMessage({
        sessionId: session.id,
        role: "assistant",
        content: "identity marker 图标",
        providerId: null,
        eventType: "assistant.completed"
      });
      const runId = `identity-run-${index}`;
      store.createRun({
        id: runId,
        sessionId: session.id,
        projectId: project.id,
        serviceInstanceId: "test",
        cwd: "/tmp",
        startedAt: index + 1
      });
      store.upsertApproval({
        id: `identity-approval-${index}`,
        runId,
        sessionId: session.id,
        tool: "command",
        command: "pnpm test"
      });
      expect(
        store.listRecentRunSessions().find((item) => item.sessionId === session.id)
      ).toMatchObject(identity);
      expect(store.searchSessions("Identity").find((item) => item.id === session.id)).toMatchObject(
        identity
      );
      for (const query of ["identity marker", "图标"]) {
        expect(store.searchMessages(query).find((item) => item.sessionId === session.id)).toMatchObject(
          identity
        );
      }
      expect(store.listApprovals({ sessionId: session.id })[0]).toMatchObject(identity);
    }
  });
  it("persists, preserves on partial updates, and clears provider model limits", () => {
    store = new Store(":memory:");
    const provider = store.upsertProvider({
      name: "Small",
      contextWindow: 32000,
      autoCompactTokenLimit: 28000
    });
    expect(store.getProvider(provider.id)).toMatchObject({
      contextWindow: 32000,
      autoCompactTokenLimit: 28000
    });
    store.upsertProvider({ id: provider.id, name: "Renamed" });
    expect(store.listProviders()[0]).toMatchObject({
      contextWindow: 32000,
      autoCompactTokenLimit: 28000
    });
    store.upsertProvider({
      id: provider.id,
      name: "Defaults",
      contextWindow: null,
      autoCompactTokenLimit: null
    });
    expect(store.getProvider(provider.id)).toMatchObject({
      contextWindow: null,
      autoCompactTokenLimit: null
    });
  });
  it("creates provider, project and continuation session", () => {
    store = new Store(":memory:");
    const provider = store.upsertProvider({ name: "Provider A" });
    const project = store.createProject({
      name: "Project",
      displayPath: "/tmp",
      realPath: "/tmp",
      providerId: provider.id
    });
    const source = store.createSession({ projectId: project.id, providerId: provider.id });
    const target = store.createSession({
      projectId: project.id,
      providerId: provider.id,
      parentSessionId: source.id,
      continuationMode: "portable-context"
    });
    expect(target.parentSessionId).toBe(source.id);
  });
  it("renames, pins and sorts projects by last opened", () => {
    store = new Store(":memory:");
    const first = store.createProject({ name: "Alpha", displayPath: "/tmp/a", realPath: "/tmp/a" });
    const second = store.createProject({
      name: "Beta",
      displayPath: "/tmp/b",
      realPath: "/tmp/b"
    });
    store.updateProject(first.id, { lastOpenedAt: 10 });
    store.updateProject(second.id, { lastOpenedAt: 20, name: "Beta Lab" });
    expect(store.listProjects().map((item) => item.name)).toEqual(["Beta Lab", "Alpha"]);
    store.updateProject(first.id, { pinnedAt: 30 });
    expect(store.listProjects()[0]?.id).toBe(first.id);
  });
  it("changes a project path without deleting sessions", () => {
    store = new Store(":memory:");
    const db = store;
    const project = db.createProject({
      name: "grok-iq",
      displayPath: "/tmp/grok-iq",
      realPath: "/tmp/grok-iq"
    });
    const session = db.createSession({ projectId: project.id, title: "旧对话" });
    db.addMessage({
      sessionId: session.id,
      role: "user",
      content: "keep me",
      providerId: null,
      eventType: "user.message"
    });
    const terminal = db.createTerminalSession({
      projectId: project.id,
      sessionId: session.id,
      profileId: "shell",
      title: "Shell",
      cwd: "/tmp/grok-iq/apps"
    });
    const updated = db.updateProject(project.id, {
      displayPath: "/tmp/grok-iq-plus",
      realPath: "/tmp/grok-iq-plus"
    });
    expect(updated).toMatchObject({
      id: project.id,
      displayPath: "/tmp/grok-iq-plus",
      realPath: "/tmp/grok-iq-plus"
    });
    expect(db.getProjectByRealPath("/tmp/grok-iq-plus")?.id).toBe(project.id);
    expect(db.getSession(session.id)).toMatchObject({
      id: session.id,
      projectId: project.id,
      title: "旧对话"
    });
    expect(db.listMessages(session.id).map((message) => message.content)).toEqual(["keep me"]);
    expect(
      db.updateTerminalSession(terminal.id, { cwd: "/tmp/grok-iq-plus/apps" })?.cwd
    ).toBe("/tmp/grok-iq-plus/apps");
    const other = db.createProject({
      name: "other",
      displayPath: "/tmp/other",
      realPath: "/tmp/other"
    });
    expect(() => db.updateProject(other.id, { realPath: "/tmp/grok-iq-plus" })).toThrow();
    expect(db.listSessions(project.id)).toHaveLength(1);
  });
  it("looks up a message by item id", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "P", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    store.upsertEventMessage({
      sessionId: session.id,
      role: "assistant",
      content: "hello",
      eventType: "assistant.delta",
      itemId: "req:item"
    });
    expect(store.getMessageByItemId(session.id, "req:item")?.content).toBe("hello");
    const byItem = store.getMessageByItemId(session.id, "req:item");
    expect(byItem && store.getMessage(byItem.id)?.content).toBe("hello");
  });
  it("manages one default provider and persistent settings", () => {
    store = new Store(":memory:");
    const first = store.upsertProvider({ name: "Provider A", isDefault: 1 });
    const second = store.upsertProvider({ name: "Provider B", isDefault: 1 });
    expect(store.getProvider(first.id)?.isDefault).toBe(0);
    expect(store.getProvider(second.id)?.isDefault).toBe(1);
    store.updateSettings({ sandbox: "read-only", showReasoning: false });
    expect(store.getSettings({ sandbox: "workspace-write", showReasoning: true })).toEqual({
      sandbox: "read-only",
      showReasoning: false
    });
    expect(store.deleteProvider(second.id)).toBe(true);
    expect(store.getProvider(first.id)?.isDefault).toBe(1);
  });
  it("lists the default provider first and newer providers above older ones", () => {
    store = new Store(":memory:");
    const older = store.upsertProvider({ name: "Alpha" });
    const newer = store.upsertProvider({ name: "Zulu" });
    const preferred = store.upsertProvider({ name: "Middle", isDefault: 1 });
    store.db.prepare("UPDATE providers SET created_at=? WHERE id=?").run(10, older.id);
    store.db.prepare("UPDATE providers SET created_at=? WHERE id=?").run(30, newer.id);
    store.db.prepare("UPDATE providers SET created_at=? WHERE id=?").run(20, preferred.id);
    expect(store.listProviders().map((provider) => provider.name)).toEqual([
      "Middle",
      "Zulu",
      "Alpha"
    ]);
  });
  it("stores provider configuration mode without a per-provider HOME", () => {
    store = new Store(":memory:");
    const managed = store.upsertProvider({ name: "Managed" });
    expect(managed.homeMode).toBe("managed");
    const external = store.upsertProvider({
      name: "External",
      homeMode: "native"
    });
    expect(store.getProvider(external.id)?.homeMode).toBe("native");
  });
  it("stores an independent model catalog for each provider", () => {
    store = new Store(":memory:");
    const first = store.upsertProvider({
      name: "Provider A",
      model: "model-a",
      modelsJson: JSON.stringify(["model-a", "model-a-fast"])
    });
    const second = store.upsertProvider({
      name: "Provider B",
      model: "model-b",
      modelsJson: JSON.stringify(["model-b"])
    });
    expect(JSON.parse(store.getProvider(first.id)?.modelsJson ?? "[]")).toEqual([
      "model-a",
      "model-a-fast"
    ]);
    expect(JSON.parse(store.getProvider(second.id)?.modelsJson ?? "[]")).toEqual(["model-b"]);
  });
  it("deletes the only provider and leaves no default reference", () => {
    store = new Store(":memory:");
    const provider = store.upsertProvider({ name: "Only Provider", isDefault: 1 });
    expect(store.deleteProvider(provider.id)).toBe(true);
    expect(store.listProviders()).toEqual([]);
  });
  it("updates a thread without requiring a status parameter", () => {
    store = new Store(":memory:");
    const db = store;
    const project = db.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = db.createSession({ projectId: project.id });
    expect(() => db.updateSession(session.id, { threadId: "thread-1" })).not.toThrow();
    expect(db.getSession(session.id)?.threadId).toBe("thread-1");
  });
  it("marks sessions interrupted by a server restart", () => {
    store = new Store(":memory:");
    const db = store;
    const project = db.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = db.createSession({ projectId: project.id });
    db.updateSession(session.id, { status: "running" });
    expect(db.resetInterruptedSessions()).toBe(1);
    expect(db.getSession(session.id)?.status).toBe("interrupted");
    expect(db.listMessages(session.id)[0]).toMatchObject({
      role: "run",
      eventType: "run.interrupted"
    });
  });
  it("only interrupts sessions for the given service instance", () => {
    store = new Store(":memory:");
    const db = store;
    const project = db.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const mine = db.createSession({ projectId: project.id });
    const other = db.createSession({ projectId: project.id });
    db.updateSession(mine.id, { status: "running" });
    db.updateSession(other.id, { status: "running" });
    db.createRun({
      id: "run-prod",
      sessionId: mine.id,
      projectId: project.id,
      serviceInstanceId: "prod",
      cwd: "/tmp",
      startedAt: Date.now()
    });
    db.createRun({
      id: "run-dev",
      sessionId: other.id,
      projectId: project.id,
      serviceInstanceId: "dev",
      cwd: "/tmp",
      startedAt: Date.now()
    });
    expect(db.resetInterruptedSessions("prod")).toBe(1);
    expect(db.getSession(mine.id)?.status).toBe("interrupted");
    expect(db.getSession(other.id)?.status).toBe("running");
    expect(db.getRun("run-prod")?.status).toBe("interrupted");
    expect(db.getRun("run-dev")?.status).toBe("running");
  });
  it("keeps a session running when another instance still has an active run", () => {
    store = new Store(":memory:");
    const db = store;
    const project = db.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = db.createSession({ projectId: project.id });
    db.updateSession(session.id, { status: "running" });
    db.createRun({
      id: "run-prod",
      sessionId: session.id,
      projectId: project.id,
      serviceInstanceId: "prod",
      cwd: "/tmp",
      startedAt: Date.now()
    });
    db.createRun({
      id: "run-dev",
      sessionId: session.id,
      projectId: project.id,
      serviceInstanceId: "dev",
      cwd: "/tmp",
      startedAt: Date.now()
    });
    expect(db.resetInterruptedSessions("prod")).toBe(0);
    expect(db.getSession(session.id)?.status).toBe("running");
    expect(db.getRun("run-prod")?.status).toBe("interrupted");
    expect(db.getRun("run-dev")?.status).toBe("running");
  });
  it("upserts streamed tool events and preserves structured data", () => {
    store = new Store(":memory:");
    const db = store;
    const project = db.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = db.createSession({ projectId: project.id });
    db.upsertEventMessage({
      sessionId: session.id,
      role: "tool",
      content: "started",
      eventType: "tool.started",
      itemId: "request-1:tool-1",
      dataJson: JSON.stringify({ status: "running" })
    });
    db.upsertEventMessage({
      sessionId: session.id,
      role: "tool",
      content: "done",
      eventType: "tool.output",
      itemId: "request-1:tool-1",
      dataJson: JSON.stringify({ status: "completed" })
    });
    const messages = db.listMessages(session.id);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      role: "tool",
      content: "done",
      eventType: "tool.output",
      itemId: "request-1:tool-1"
    });
    db.upsertEventMessage({
      sessionId: session.id,
      role: "tool",
      content: "next turn",
      eventType: "tool.output",
      itemId: "request-2:tool-1"
    });
    expect(db.listMessages(session.id)).toHaveLength(2);
    db.upsertEventMessage({
      sessionId: session.id,
      role: "tool",
      content: "spawned",
      eventType: "tool.output",
      itemId: "jsonl:call-spawn",
      createdAt: 1_788_070_945_680
    });
    expect(db.getMessageByItemId(session.id, "jsonl:call-spawn")?.createdAt).toBe(
      1_788_070_945_680
    );
  });

  it("returns the stored message position on both insert and update", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    const input = {
      sessionId: session.id,
      role: "tool" as const,
      content: "started",
      eventType: "tool.started",
      itemId: "run:tool",
      createdAt: 100
    };
    const first = store.upsertEventMessage(input);
    const updated = store.upsertEventMessage({
      ...input,
      content: "done",
      eventType: "tool.output",
      createdAt: 200
    });
    expect(first.id).toBeTruthy();
    expect(updated).toMatchObject({ id: first.id, createdAt: 100 });
    expect(store.getMessage(first.id)).toMatchObject({ ...updated, content: "done" });
  });

  it("pages backward through messages without gaps when timestamps match", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    for (const content of ["one", "two", "three", "four", "five"]) {
      store.addMessage({
        sessionId: session.id,
        role: "user",
        content,
        providerId: null,
        eventType: "user.message"
      });
    }
    store.db
      .prepare("UPDATE messages SET created_at=1000,updated_at=1000 WHERE session_id=?")
      .run(session.id);
    const all = store.listMessages(session.id);
    const first = store.listMessagePage(session.id, { limit: 2 });
    const second = store.listMessagePage(session.id, {
      limit: 2,
      before: first.nextCursor!
    });
    const third = store.listMessagePage(session.id, {
      limit: 2,
      before: second.nextCursor!
    });
    expect(first.hasMore).toBe(true);
    expect(second.hasMore).toBe(true);
    expect(third.hasMore).toBe(false);
    expect(
      [...third.messages, ...second.messages, ...first.messages].map((message) => message.id)
    ).toEqual(all.map((message) => message.id));
  });

  it("lists every user question in outline order", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    store.addMessage({
      sessionId: session.id,
      role: "user",
      content: "第一个问题\n细节",
      providerId: null,
      eventType: "user.message",
      createdAt: 1000
    });
    store.addMessage({
      sessionId: session.id,
      role: "assistant",
      content: "回复",
      providerId: null,
      eventType: "assistant.message",
      createdAt: 1001
    });
    store.addMessage({
      sessionId: session.id,
      role: "user",
      content: "第二个问题",
      providerId: null,
      eventType: "user.message",
      createdAt: 1002
    });
    const outline = store.listSessionUserOutline(session.id);
    expect(outline.map((item) => item.title)).toEqual(["第一个问题", "第二个问题"]);
  });

  it("loads a message page around a target user question", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    const ids: string[] = [];
    for (let index = 0; index < 10; index += 1) {
      const row = store.addMessage({
        sessionId: session.id,
        role: index % 2 === 0 ? "user" : "assistant",
        content: `m${index}`,
        providerId: null,
        eventType: "message",
        createdAt: 1000 + index
      });
      ids.push(row.id);
    }
    const target = ids[4]!;
    const page = store.listMessagePageAround(session.id, target, { limit: 5 });
    expect(page).not.toBeNull();
    expect(page!.messages.some((message) => message.id === target)).toBe(true);
    expect(page!.messages).toHaveLength(5);
    expect(page!.hasMore).toBe(true);
    expect(page!.nextCursor?.id).toBe(page!.messages[0]!.id);
    expect(page!.newerCursor?.id).toBe(page!.messages.at(-1)!.id);
    const next = store.listMessagePage(session.id, { limit: 5, after: page!.newerCursor! });
    expect(next.messages.map((message) => message.content)).toEqual(["m7", "m8", "m9"]);
    expect(next.newerCursor).toBeNull();
    expect(store.listMessagePageAround(session.id, "missing", { limit: 5 })).toBeNull();
  });

  it("pages forward without gaps or duplicates when timestamps are identical", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    for (let index = 0; index < 12; index += 1) {
      store.addMessage({
        sessionId: session.id,
        role: "user",
        content: `m${index}`,
        providerId: null,
        eventType: "user.message",
        createdAt: 1000
      });
    }
    const all = store.listMessages(session.id);
    const around = store.listMessagePageAround(session.id, all[0]!.id, { limit: 3 })!;
    const loaded = [...around.messages];
    let cursor = around.newerCursor;
    while (cursor) {
      const page = store.listMessagePage(session.id, { limit: 3, after: cursor });
      loaded.push(...page.messages);
      cursor = page.newerCursor;
    }
    expect(loaded.map((message) => message.id)).toEqual(all.map((message) => message.id));
    expect(store.listMessagePageAround(session.id, all.at(-1)!.id)!.newerCursor).toBeNull();
  });

  it("deletes a session and names it from the first user message", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    expect(session.title).toBe("新对话");
    store.addMessage({
      sessionId: session.id,
      role: "user",
      content: "帮我看看登录页面。然后再改 websocket",
      providerId: null,
      eventType: "user.message"
    });
    expect(store.getSession(session.id)?.title).toBe("帮我看看登录页面");
    expect(store.deleteSession(session.id)).toBe(true);
    expect(store.getSession(session.id)).toBeUndefined();
    expect(store.listSessions(project.id)).toEqual([]);
  });

  it("seeds default terminal profiles and stores custom launch commands", () => {
    store = new Store(":memory:");
    expect(store.listTerminalProfiles().map((item) => item.id)).toEqual(["codex", "claude-code", "shell"]);
    const created = store.upsertTerminalProfile({
      name: "Grok Claude",
      command: "IS_SANDBOX=1 claude --dangerously-skip-permissions --settings ~/.claude/settings.grok.json"
    });
    expect(created.command).toContain("IS_SANDBOX=1");
    const updated = store.upsertTerminalProfile({
      id: "claude-code",
      name: "Claude Code",
      command: "IS_SANDBOX=1 claude --dangerously-skip-permissions"
    });
    expect(updated.command).toBe("IS_SANDBOX=1 claude --dangerously-skip-permissions");
    expect(store.deleteTerminalProfile(created.id)).toBe(true);
    expect(store.getTerminalProfile(created.id)).toBeUndefined();
    expect(store.getTerminalProfile("claude-code")?.command).toContain("claude");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id, title: "Claude Code", kind: "terminal-chat" });
    const terminal = store.createTerminalSession({
      projectId: project.id,
      sessionId: session.id,
      profileId: "claude-code",
      command: "IS_SANDBOX=1 claude --dangerously-skip-permissions",
      title: session.title,
      cwd: "/tmp"
    });
    expect(store.getTerminalSession(terminal.id)?.command).toBe("IS_SANDBOX=1 claude --dangerously-skip-permissions");
  });

  it("cascades terminal sessions when a session is deleted", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id, title: "shell 终端", kind: "terminal-chat" });
    const terminal = store.createTerminalSession({
      projectId: project.id,
      sessionId: session.id,
      profileId: "shell",
      title: session.title,
      cwd: "/tmp"
    });
    store.addTerminalEvent({ terminalId: terminal.id, seq: 1, kind: "output", data: "hello" });
    expect(store.deleteSession(session.id)).toBe(true);
    expect(store.getTerminalSession(terminal.id)).toBeUndefined();
    expect(store.listTerminalSessions(project.id)).toEqual([]);
    expect(store.listTerminalEvents(terminal.id)).toEqual([]);
  });

  it("deletes a project and cascades sessions and messages", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const other = store.createProject({
      name: "Other",
      displayPath: "/tmp/other",
      realPath: "/tmp/other"
    });
    const session = store.createSession({ projectId: project.id });
    const continued = store.createSession({
      projectId: project.id,
      parentSessionId: session.id,
      continuationMode: "portable-context"
    });
    store.addMessage({
      sessionId: session.id,
      role: "user",
      content: "hello",
      providerId: null,
      eventType: "user.message"
    });
    const kept = store.createSession({
      projectId: other.id,
      parentSessionId: session.id
    });
    expect(store.deleteProject(project.id)).toBe(true);
    expect(store.getProject(project.id)).toBeUndefined();
    expect(store.getSession(session.id)).toBeUndefined();
    expect(store.getSession(continued.id)).toBeUndefined();
    expect(store.listMessages(session.id)).toEqual([]);
    expect(store.getProject(other.id)?.id).toBe(other.id);
    expect(store.getSession(kept.id)).toMatchObject({ id: kept.id, parentSessionId: null });
    expect(store.deleteProject("missing")).toBe(false);
  });

  it("lists newest sessions first", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const older = store.createSession({ projectId: project.id, title: "旧对话" });
    const newer = store.createSession({ projectId: project.id, title: "新对话" });
    store.db
      .prepare("UPDATE sessions SET created_at=1, updated_at=1, last_message_at=NULL WHERE id=?")
      .run(older.id);
    store.db
      .prepare("UPDATE sessions SET created_at=2, updated_at=3, last_message_at=NULL WHERE id=?")
      .run(newer.id);
    expect(store.listSessions(project.id).map((session) => session.id)).toEqual([
      newer.id,
      older.id
    ]);
  });

  it("searches, pins, archives and restores sessions", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const alpha = store.createSession({ projectId: project.id, title: "Alpha session" });
    const beta = store.createSession({ projectId: project.id, title: "Beta session" });
    store.addMessage({
      sessionId: beta.id,
      role: "assistant",
      content: "unique websocket answer",
      providerId: null,
      eventType: "assistant.completed"
    });
    expect(store.listSessions(project.id, { query: "websocket" }).map((item) => item.id)).toEqual([
      beta.id
    ]);
    store.updateSession(alpha.id, { pinnedAt: 100 });
    expect(store.listSessions(project.id)[0]?.id).toBe(alpha.id);
    store.updateSession(alpha.id, { archivedAt: 200 });
    expect(store.listSessions(project.id).some((item) => item.id === alpha.id)).toBe(false);
    expect(
      store.listSessions(project.id, { includeArchived: true }).find((item) => item.id === alpha.id)
        ?.archivedAt
    ).toBe(200);
    store.updateSession(alpha.id, { archivedAt: null });
    expect(store.listSessions(project.id).some((item) => item.id === alpha.id)).toBe(true);
    store.updateSession(alpha.id, {
      color: "sky",
      icon: "bug",
      tagsJson: JSON.stringify(["frontend"])
    });
    const decorated = store.getSession(alpha.id);
    expect(decorated?.color).toBe("sky");
    expect(decorated?.icon).toBe("bug");
    expect(decorated?.tags).toEqual(["frontend"]);
    const message = store.addMessage({
      sessionId: alpha.id,
      role: "user",
      content: "keep this",
      providerId: null,
      eventType: "user"
    });
    expect(store.setMessageStarred(message.id, true)?.starred).toBe(true);
    expect(store.listSessionStars(alpha.id)).toEqual([message.id]);
    store.setMessageStarred(message.id, false);
    expect(store.listSessionStars(alpha.id)).toEqual([]);
  });

  it("indexes messages for full-text search", () => {
    store = new Store(":memory:");
    const project = store.createProject({
      name: "Search Project",
      displayPath: "/tmp",
      realPath: "/tmp/search"
    });
    const session = store.createSession({ projectId: project.id, title: "Palette session" });
    store.addMessage({
      sessionId: session.id,
      role: "user",
      content: "please inspect the websocket reconnect path",
      providerId: null,
      eventType: "user"
    });
    store.addMessage({
      sessionId: session.id,
      role: "assistant",
      content: "the reconnect uses requestId plus seq",
      providerId: null,
      eventType: "assistant.completed"
    });
    expect(store.searchSessions("Palette").map((item) => item.id)).toEqual([session.id]);
    const hits = store.searchMessages("websocket reconnect");
    expect(hits[0]?.sessionId).toBe(session.id);
    expect(hits[0]?.snippet.toLowerCase()).toContain("websocket");
    store.upsertEventMessage({
      sessionId: session.id,
      role: "assistant",
      content: "updated answer about snapshot replay",
      providerId: null,
      eventType: "assistant.completed",
      itemId: "assistant-1"
    });
    expect(store.searchMessages("snapshot replay")[0]?.snippet).toContain("snapshot");
  });

  it("persists run replay, approvals and ordered queued turns", () => {
    store = new Store(":memory:");
    const provider = store.upsertProvider({ name: "Provider" });
    const project = store.createProject({
      name: "Project",
      displayPath: "/tmp",
      realPath: "/tmp",
      providerId: provider.id
    });
    const session = store.createSession({ projectId: project.id, providerId: provider.id });
    const run = store.createRun({
      id: "run-1",
      sessionId: session.id,
      projectId: project.id,
      providerId: provider.id,
      serviceInstanceId: "server-1",
      cwd: "/tmp",
      startedAt: 10
    });
    store.appendRunEvent(run.id, session.id, 0, JSON.stringify({ type: "run.started", seq: 0 }));
    store.appendRunEvent(
      run.id,
      session.id,
      1,
      JSON.stringify({ type: "assistant.delta", seq: 1 })
    );
    expect(store.listRunEvents(run.id, 0)).toEqual([
      expect.objectContaining({ seq: 1, eventJson: expect.stringContaining("assistant.delta") })
    ]);
    store.upsertApproval({
      id: "approval-1",
      runId: run.id,
      sessionId: session.id,
      tool: "command",
      command: "pnpm test"
    });
    expect(store.listPendingApprovals(session.id)).toHaveLength(1);
    expect(store.resolveApproval("approval-1", "accepted", "accept")?.status).toBe("accepted");
    const first = store.enqueueTurn({
      id: "client-1",
      sessionId: session.id,
      projectId: project.id,
      providerId: provider.id,
      message: "first",
      optionsJson: "{}"
    });
    const duplicate = store.enqueueTurn({
      id: "client-1",
      sessionId: session.id,
      projectId: project.id,
      providerId: provider.id,
      message: "duplicate",
      optionsJson: "{}"
    });
    const second = store.enqueueTurn({
      sessionId: session.id,
      projectId: project.id,
      providerId: provider.id,
      message: "second",
      optionsJson: "{}"
    });
    expect(duplicate.id).toBe(first.id);
    expect(new Set(store.listQueuedTurns(session.id).map((item) => item.id))).toEqual(
      new Set([first.id, second.id])
    );
    expect(store.updateQueuedTurn(second.id, "updated")?.message).toBe("updated");
    const third = store.enqueueTurn({
      sessionId: session.id,
      projectId: project.id,
      providerId: provider.id,
      message: "third",
      optionsJson: "{}"
    });
    expect(store.listQueuedTurns(session.id).map((item) => item.message)).toEqual([
      "duplicate",
      "updated",
      "third"
    ]);
    expect(store.moveQueuedTurn(session.id, third.id, "up").map((item) => item.message)).toEqual([
      "duplicate",
      "third",
      "updated"
    ]);
    expect(store.moveQueuedTurn(session.id, first.id, "up").map((item) => item.message)).toEqual([
      "duplicate",
      "third",
      "updated"
    ]);
    expect(store.deleteQueuedTurn(first.id)).toBe(true);
  });
  it("lists prompt templates newest first by creation time, breaking ties by insertion order", () => {
    store = new Store(":memory:");
    store.upsertPromptTemplate({ id: "z", name: "B", content: "first" });
    store.upsertPromptTemplate({ id: "a", name: "C", content: "second" });
    store.upsertPromptTemplate({ id: "old", name: "A", content: "oldest" });
    store.db.exec("UPDATE prompt_templates SET created_at = CASE WHEN id = 'old' THEN 100 ELSE 200 END");
    store.upsertPromptTemplate({ id: "old", name: "A", content: "edited" });

    expect(store.listPromptTemplates().map((item) => item.id)).toEqual(["a", "z", "old"]);
  });
  it("stores prompt templates, tasks and checkpoints", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id });
    const template = store.upsertPromptTemplate({
      name: "审查",
      command: "/review-extra",
      content: "请审查"
    });
    expect(store.listPromptTemplates()).toEqual([expect.objectContaining({ id: template.id })]);
    const task = store.upsertTask({
      projectId: project.id,
      sessionId: session.id,
      title: "修分页"
    });
    expect(store.getTask(task.id)?.status).toBe("todo");
    store.upsertTask({
      id: task.id,
      projectId: project.id,
      title: "修分页",
      status: "doing",
      sessionId: session.id
    });
    expect(store.listTasks(project.id)[0]?.status).toBe("doing");
    const checkpoint = store.addCheckpoint({
      sessionId: session.id,
      projectId: project.id,
      title: "执行前检查点",
      gitHead: "abc123",
      patch: "diff --git a/a b/a"
    });
    expect(store.listCheckpoints(session.id)[0]?.id).toBe(checkpoint.id);
    expect(store.deleteTask(task.id)).toBe(true);
    expect(store.deletePromptTemplate(template.id)).toBe(true);
  });

  it("stores project notes, operations and scheduled jobs", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const note = store.upsertProjectNote({
      projectId: project.id,
      kind: "rule",
      title: "测试约定",
      content: "先跑测试再提交"
    });
    expect(store.listProjectNotes(project.id)[0]?.title).toBe("测试约定");
    store.upsertProjectNote({
      id: note.id,
      projectId: project.id,
      title: "测试约定",
      content: "先跑测试再提交",
      enabled: false
    });
    expect(store.getProjectNote(note.id)?.enabled).toBe(0);
    const event = store.addOperationEvent({
      projectId: project.id,
      kind: "git.discard",
      title: "丢弃 src/a.ts",
      undoJson: JSON.stringify({ type: "git-checkpoint", head: "abc" })
    });
    expect(store.listOperationEvents(project.id)[0]?.id).toBe(event.id);
    const job = store.upsertScheduledJob({
      projectId: project.id,
      title: "每日测试",
      prompt: "请运行测试并汇报结果",
      cadence: "daily",
      dailyAt: "09:00",
      nextRunAt: Date.now() - 1000
    });
    expect(store.dueScheduledJobs()[0]?.id).toBe(job.id);
    expect(store.deleteProjectNote(note.id)).toBe(true);
    expect(store.deleteScheduledJob(job.id)).toBe(true);
  });

  it("filters sessions by status and returns search snippets", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const idle = store.createSession({ projectId: project.id, title: "Idle notes" });
    const running = store.createSession({ projectId: project.id, title: "Running notes" });
    store.updateSession(running.id, { status: "running" });
    store.addMessage({
      sessionId: idle.id,
      role: "user",
      content: "please inspect websocket snapshot replay",
      providerId: null,
      eventType: "user.message"
    });
    expect(store.listSessions(project.id, { status: "running" }).map((item) => item.id)).toEqual([
      running.id
    ]);
    const hits = store.searchSessions("websocket", { status: "idle" });
    expect(hits.map((item) => item.id)).toEqual([idle.id]);
    expect(hits[0]?.snippet.toLowerCase()).toContain("websocket");
  });

  it("lists approval history, forks a session and clears run records", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const session = store.createSession({ projectId: project.id, title: "Audit session" });
    const user = store.addMessage({
      sessionId: session.id,
      role: "user",
      content: "run tests",
      providerId: null,
      eventType: "user.message"
    });
    const assistant = store.addMessage({
      sessionId: session.id,
      role: "assistant",
      content: "I will run tests",
      providerId: null,
      eventType: "assistant.completed"
    });
    store.db.prepare("UPDATE messages SET created_at=1, updated_at=1 WHERE id=?").run(user.id);
    store.db.prepare("UPDATE messages SET created_at=2, updated_at=2 WHERE id=?").run(assistant.id);
    store.addMessage({
      sessionId: session.id,
      role: "tool",
      content: "pnpm test output",
      providerId: null,
      eventType: "tool.output",
      itemId: "tool-1"
    });
    store.createRun({
      id: "run-1",
      sessionId: session.id,
      projectId: project.id,
      serviceInstanceId: "svc",
      cwd: "/tmp",
      startedAt: Date.now()
    });
    store.updateRun("run-1", { status: "completed" });
    store.appendRunEvent("run-1", session.id, 1, "{}");
    store.upsertApproval({
      id: "approval-1",
      runId: "run-1",
      sessionId: session.id,
      tool: "command",
      command: "pnpm test"
    });
    store.resolveApproval("approval-1", "accepted", "accept");
    expect(store.listApprovals({ projectId: project.id })[0]).toMatchObject({
      id: "approval-1",
      status: "accepted",
      projectName: "Project",
      sessionTitle: "Audit session"
    });
    expect(store.approvalStats({ projectId: project.id })).toMatchObject({
      total: 1,
      accepted: 1,
      pending: 0
    });
    const forked = store.forkSession(session.id, user.id);
    expect(forked?.continuationMode).toBe("fork");
    expect(store.listMessages(forked!.id).map((item) => item.role)).toEqual(["user"]);
    store.clearSessionRunRecords(session.id);
    expect(store.listMessages(session.id).map((item) => item.role)).toEqual(["user", "assistant"]);
    expect(store.listRuns({ sessionId: session.id })).toEqual([]);
  });

  it("rejects a foreign or missing fork point without copying later conversation", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const source = store.createSession({ projectId: project.id });
    const other = store.createSession({ projectId: project.id });
    const foreign = store.addMessage({
      sessionId: other.id,
      role: "user",
      content: "other",
      providerId: null,
      eventType: "user.message"
    });
    expect(store.forkSession(source.id, foreign.id)).toBeUndefined();
    expect(store.forkSession(source.id, "missing")).toBeUndefined();
    expect(store.listSessions(project.id)).toHaveLength(2);
  });

  it("preserves fork order and attachment metadata even when source timestamps collide", () => {
    store = new Store(":memory:");
    const project = store.createProject({ name: "Project", displayPath: "/tmp", realPath: "/tmp" });
    const source = store.createSession({ projectId: project.id });
    store.updateSession(source.id, { threadId: "parent-thread" });
    for (let index = 0; index < 20; index += 1)
      store.addMessage({
        sessionId: source.id,
        role: "user",
        content: `message-${index}`,
        providerId: null,
        eventType: "user.message",
        createdAt: 1,
        dataJson: JSON.stringify({ attachments: [{ path: "image.png" }] })
      });
    const original = store.listMessages(source.id);
    const fork = store.forkSession(source.id)!;
    const copied = store.listMessages(fork.id);
    expect(fork.threadId).toBeNull();
    expect(copied.map((item) => item.content)).toEqual(original.map((item) => item.content));
    expect(copied.map((item) => item.dataJson)).toEqual(original.map((item) => item.dataJson));
    expect(
      copied.every((item, index) => index === 0 || item.createdAt > copied[index - 1]!.createdAt)
    ).toBe(true);
    expect(store.getSession(source.id)?.threadId).toBe("parent-thread");
  });

  it("manages virtual project groups, batch assignment, reordering, and safe dissolution", () => {
    store = new Store(":memory:");
    const p1 = store.createProject({ name: "Core", displayPath: "/tmp/core", realPath: "/tmp/core" });
    const p2 = store.createProject({ name: "Web", displayPath: "/tmp/web", realPath: "/tmp/web" });
    const g1 = store.createProjectGroup({ name: "核心产品", color: "#6366f1", icon: "rocket" });
    const g2 = store.createProjectGroup({ name: "实验区", color: "#10b981", icon: "flask" });
    expect(store.listProjectGroups().map((g) => g.id)).toEqual([g1.id, g2.id]);

    store.setGroupProjects(g1.id, [p1.id, p2.id]);
    expect(store.getProject(p1.id)?.groupId).toBe(g1.id);
    expect(store.getProject(p2.id)?.groupId).toBe(g1.id);

    // Reorder groups
    store.reorderProjectGroups([g2.id, g1.id]);
    expect(store.listProjectGroups().map((g) => g.id)).toEqual([g2.id, g1.id]);

    // Collapse & rename
    const updated = store.updateProjectGroup(g1.id, { name: "核心线", collapsed: true });
    expect(updated).toMatchObject({ name: "核心线", collapsed: 1 });

    // Dissolving a group clears group_id on member projects without deleting the projects
    expect(store.deleteProjectGroup(g1.id)).toBe(true);
    expect(store.getProject(p1.id)?.groupId).toBeNull();
    expect(store.getProject(p2.id)?.groupId).toBeNull();
    expect(store.listProjects()).toHaveLength(2);
  });

  it("does not drop or rebuild already-current indexes on subsequent opens", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "codex-omni-db-index-"));
    const dbPath = path.join(dir, "test.db");
    let first: Store | undefined;
    let second: Store | undefined;
    try {
      first = new Store(dbPath);
      const project = first.createProject({ name: "P", displayPath: "/tmp", realPath: "/tmp" });
      const session = first.createSession({ projectId: project.id });
      const schemaVersionBefore = first.db.pragma("schema_version", { simple: true });

      second = new Store(dbPath);
      expect(second.db.pragma("schema_version", { simple: true })).toBe(schemaVersionBefore);

      // Existing connection must continue upserting event messages without ON CONFLICT errors.
      const inserted = first.upsertEventMessage({
        sessionId: session.id,
        role: "run",
        content: "running",
        eventType: "run.running",
        itemId: `${session.id}:current-run`
      });
      const updated = first.upsertEventMessage({
        sessionId: session.id,
        role: "run",
        content: "done",
        eventType: "run.completed",
        itemId: `${session.id}:current-run`
      });
      expect(updated.id).toBe(inserted.id);
    } finally {
      second?.db.close();
      first?.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("atomically upgrades legacy idx_messages_session_item and idx_queued_turns_session definitions", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "codex-omni-db-legacy-idx-"));
    const dbPath = path.join(dir, "legacy.db");
    let first: Store | undefined;
    let upgraded: Store | undefined;
    let reopened: Store | undefined;
    try {
      first = new Store(dbPath);
      const project = first.createProject({ name: "P", displayPath: "/tmp", realPath: "/tmp" });
      const session = first.createSession({ projectId: project.id });
      // Simulate legacy index definitions (partial/non-unique messages index & pre-position queued_turns index).
      first.db.exec("DROP INDEX idx_messages_session_item");
      first.db.exec(
        "CREATE INDEX idx_messages_session_item ON messages(session_id,item_id) WHERE item_id IS NOT NULL"
      );
      first.db.exec("DROP INDEX idx_queued_turns_session");
      first.db.exec(
        "CREATE INDEX idx_queued_turns_session ON queued_turns(session_id,created_at,id)"
      );
      first.db.close();
      first = undefined;

      upgraded = new Store(dbPath);
      const indexes = upgraded.db
        .prepare(
          "SELECT name, sql FROM sqlite_master WHERE type='index' AND name IN ('idx_messages_session_item','idx_queued_turns_session') ORDER BY name"
        )
        .all() as Array<{ name: string; sql: string }>;
      expect(indexes).toEqual([
        {
          name: "idx_messages_session_item",
          sql: "CREATE UNIQUE INDEX idx_messages_session_item ON messages(session_id,item_id)"
        },
        {
          name: "idx_queued_turns_session",
          sql: "CREATE INDEX idx_queued_turns_session ON queued_turns(session_id,position,created_at,id)"
        }
      ]);
      const upserted = upgraded.upsertEventMessage({
        sessionId: session.id,
        role: "run",
        content: "ok",
        eventType: "run.completed",
        itemId: `${session.id}:current-run`
      });
      expect(upserted.id).toBeTruthy();

      const schemaVersionAfterUpgrade = upgraded.db.pragma("schema_version", { simple: true });
      reopened = new Store(dbPath);
      expect(reopened.db.pragma("schema_version", { simple: true })).toBe(schemaVersionAfterUpgrade);
    } finally {
      reopened?.db.close();
      upgraded?.db.close();
      first?.db.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
