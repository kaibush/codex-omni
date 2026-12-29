import { randomBytes } from "node:crypto";
import { access, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createLocalWsHandler,
  type TunnelWsIncoming
} from "@codex-omni/node-tunnel";
import { buildOmniPackage } from "../plugin-host.js";
import { createNodeServer, type NodeServerHandle } from "../server-app.js";
import {
  registerHub,
  startAgentMode,
  type AgentRunnerHandle,
  type HubNodeSummary,
  type HubStatusResponse,
  type RegisteredHub
} from "./index.js";

async function waitFor<T>(
  check: () => Promise<T | false | null | undefined> | T | false | null | undefined,
  timeoutMs = 15_000,
  intervalMs = 50
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }
  throw new Error(
    `Timed out after ${timeoutMs}ms waiting for condition${lastError ? `: ${String(lastError)}` : ""}`
  );
}

interface TestWsClient {
  sendJson: (value: unknown) => void;
  nextMessage: (predicate?: (msg: Record<string, unknown>) => boolean, timeoutMs?: number) => Promise<Record<string, unknown>>;
  close: () => void;
}

function openTestWebSocket(options: {
  host: string;
  port: number;
  path: string;
  cookie: string;
}): Promise<TestWsClient> {
  return new Promise((resolve, reject) => {
    const messages: Array<Record<string, unknown>> = [];
    const waiters: Array<{
      predicate: (msg: Record<string, unknown>) => boolean;
      resolve: (msg: Record<string, unknown>) => void;
      reject: (err: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }> = [];

    const messageListeners = new Set<(data: Buffer, isBinary: boolean) => void>();
    const closeListeners = new Set<(code: number, reason: string) => void>();
    let closed = false;

    const handler = createLocalWsHandler({
      host: options.host,
      port: options.port,
      injectHeaders: { cookie: options.cookie }
    });

    const clientApi: TestWsClient = {
      sendJson(value: unknown) {
        const buf = Buffer.from(JSON.stringify(value), "utf8");
        for (const cb of messageListeners) {
          cb(buf, false);
        }
      },
      nextMessage(predicate = () => true, timeoutMs = 10_000) {
        const existingIdx = messages.findIndex(predicate);
        if (existingIdx >= 0) {
          const [found] = messages.splice(existingIdx, 1);
          return Promise.resolve(found!);
        }
        if (closed) {
          return Promise.reject(new Error("WebSocket already closed"));
        }
        return new Promise((res, rej) => {
          const timer = setTimeout(() => {
            const idx = waiters.findIndex((w) => w.resolve === res);
            if (idx >= 0) waiters.splice(idx, 1);
            rej(new Error(`Timed out waiting for WS message (${timeoutMs}ms)`));
          }, timeoutMs);
          waiters.push({ predicate, resolve: res, reject: rej, timer });
        });
      },
      close() {
        if (closed) return;
        closed = true;
        for (const cb of closeListeners) {
          cb(1000, "test close");
        }
      }
    };

    const incoming: TunnelWsIncoming = {
      streamId: 1,
      path: options.path,
      headers: {},
      get closed() {
        return closed;
      },
      accept() {
        resolve(clientApi);
      },
      reject(statusCode, error) {
        closed = true;
        reject(new Error(`WS rejected (${statusCode}): ${error}`));
      },
      send(data) {
        const text = Buffer.isBuffer(data)
          ? data.toString("utf8")
          : typeof data === "string"
            ? data
            : Buffer.from(data).toString("utf8");
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(text) as Record<string, unknown>;
        } catch {
          return;
        }
        const waiterIdx = waiters.findIndex((w) => w.predicate(parsed));
        if (waiterIdx >= 0) {
          const [waiter] = waiters.splice(waiterIdx, 1);
          clearTimeout(waiter!.timer);
          waiter!.resolve(parsed);
        } else {
          messages.push(parsed);
        }
      },
      close() {
        closed = true;
        for (const w of waiters.splice(0, waiters.length)) {
          clearTimeout(w.timer);
          w.reject(new Error("WebSocket closed before expected message"));
        }
      },
      onMessage(cb) {
        messageListeners.add(cb);
        return () => messageListeners.delete(cb);
      },
      onClose(cb) {
        closeListeners.add(cb);
        return () => closeListeners.delete(cb);
      }
    };

    void handler(incoming);
  });
}

describe("Hub + Multi-Node Agent Integration", () => {
  let tmpRoot = "";
  let hubServer: NodeServerHandle;
  let hub: RegisteredHub;
  let hubUrl = "";
  let hubPort = 0;
  let sessionCookie = "";
  let csrfToken = "";

  let agentADataPath = "";
  let agentBDataPath = "";
  let agentAProjectDir = "";
  let agentBProjectDir = "";
  let localProjectDir = "";

  let agentA: AgentRunnerHandle | null = null;
  let agentB: AgentRunnerHandle | null = null;
  let agentANodeId = "";
  let agentBNodeId = "";
  let agentAProjectId = "";

  async function hubFetch(
    pathname: string,
    init: RequestInit = {}
  ): Promise<Response> {
    const headers = new Headers(init.headers);
    if (sessionCookie) headers.set("cookie", sessionCookie);
    if (csrfToken && !["GET", "HEAD", "OPTIONS"].includes((init.method ?? "GET").toUpperCase())) {
      headers.set("x-csrf-token", csrfToken);
    }
    return fetch(`${hubUrl}${pathname}`, {
      ...init,
      headers
    });
  }

  beforeAll(async () => {
    tmpRoot = await mkdtemp(path.join(os.tmpdir(), "omni-hub-int-"));
    const hubDataPath = path.join(tmpRoot, "hub", "hub.db");
    agentADataPath = path.join(tmpRoot, "agent-a", "agent-a.db");
    agentBDataPath = path.join(tmpRoot, "agent-b", "agent-b.db");
    agentAProjectDir = path.join(tmpRoot, "proj-a");
    agentBProjectDir = path.join(tmpRoot, "proj-b");
    localProjectDir = path.join(tmpRoot, "proj-local");

    await Promise.all([
      import("node:fs/promises").then((fs) =>
        Promise.all([
          fs.mkdir(agentAProjectDir, { recursive: true }),
          fs.mkdir(agentBProjectDir, { recursive: true }),
          fs.mkdir(localProjectDir, { recursive: true })
        ])
      )
    ]);

    hubServer = await createNodeServer({
      dataPath: hubDataPath,
      host: "127.0.0.1",
      port: 0,
      staticDir: null,
      enableScheduledJobs: false,
      enableUpdateCheck: false,
      enableDesktopAutoStart: false,
      enableHostMetrics: false,
      logger: false,
      registerExtraRoutes: async (ctx) => {
        hub = await registerHub(ctx, { localNodeEnabled: true });
      }
    });

    const listened = await hubServer.listen();
    hubUrl = listened.url;
    hubPort = listened.port!;

    // Set up initial admin user on Hub
    const setupRes = await fetch(`${hubUrl}/api/auth/setup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "super-secret-password" })
    });
    expect(setupRes.status).toBe(200);
    const setCookie = setupRes.headers.get("set-cookie");
    expect(setCookie).toBeTruthy();
    sessionCookie = setCookie!.split(";")[0]!;
    const setupData = (await setupRes.json()) as { csrfToken: string };
    csrfToken = setupData.csrfToken;
  }, 30_000);

  afterAll(async () => {
    await agentA?.stop().catch(() => undefined);
    await agentB?.stop().catch(() => undefined);
    await hubServer?.close().catch(() => undefined);
    if (tmpRoot) {
      await rm(tmpRoot, { recursive: true, force: true }).catch(() => undefined);
    }
  }, 30_000);

  it("shows the Hub with the local node before the first enrollment when explicitly enabled", async () => {
    vi.stubEnv("CODEX_OMNI_HUB", "true");
    try {
      const res = await hubFetch("/api/hub/status");
      expect(await res.json()).toMatchObject({
        mode: "hub", localNodeEnabled: true, onlineNodes: 1, remoteNodes: 0
      });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("1. enrolls Agent A and Agent B over real tunnels and reports live telemetry", async () => {
    // Initially standalone mode (0 remote nodes)
    const initStatusRes = await hubFetch("/api/hub/status");
    expect(initStatusRes.status).toBe(200);
    const initStatus = (await initStatusRes.json()) as HubStatusResponse;
    expect(initStatus).toEqual({
      hubEnabled: true,
      localNodeEnabled: true,
      mode: "standalone",
      onlineNodes: 1,
      totalNodes: 1,
      remoteNodes: 0
    });

    // Create enrollment tokens for Agent A and Agent B
    const tokARes = await hubFetch("/api/hub/enrollment-tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nodeId: "agent-a",
        name: "GPU Worker A",
        tags: ["gpu", "linux"]
      })
    });
    expect(tokARes.status).toBe(201);
    const tokA = (await tokARes.json()) as { token: string; command: string; systemdUnit: string };
    expect(tokA.token.startsWith("omni_enroll_")).toBe(true);
    expect(tokA.command).toContain("codex-omni agent --hub ");
    expect(tokA.command).toContain(`--token ${tokA.token}`);
    expect(tokA.systemdUnit).toContain("[Service]");
    expect(tokA.systemdUnit).toContain("WorkingDirectory=/var/lib/codex-omni-agent");
    expect(tokA.systemdUnit).toContain("codex-omni agent --hub ");
    expect(tokA.systemdUnit).not.toContain("--token");
    expect(tokA.systemdUnit).not.toContain(tokA.token);

    const tokBRes = await hubFetch("/api/hub/enrollment-tokens", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        nodeId: "agent-b",
        name: "Build Box B",
        tags: ["build"]
      })
    });
    expect(tokBRes.status).toBe(201);
    const tokB = (await tokBRes.json()) as { token: string };

    // Start Agent A & Agent B
    agentA = await startAgentMode({
      hubUrl,
      token: tokA.token,
      dataPath: agentADataPath,
      enableDesktopAutoStart: false,
      enableScheduledJobs: false,
      enableUpdateCheck: false,
      enableHostMetrics: false,
      telemetryIntervalMs: 500,
      logger: false
    });
    agentANodeId = agentA.nodeId;
    expect(agentANodeId).toBe("agent-a");

    agentB = await startAgentMode({
      hubUrl,
      token: tokB.token,
      dataPath: agentBDataPath,
      enableDesktopAutoStart: false,
      enableScheduledJobs: false,
      enableUpdateCheck: false,
      enableHostMetrics: false,
      telemetryIntervalMs: 500,
      logger: false
    });
    agentBNodeId = agentB.nodeId;
    expect(agentBNodeId).toBe("agent-b");

    // Wait for both agents to appear online in GET /api/hub/nodes with telemetry
    const nodes = await waitFor(async () => {
      const res = await hubFetch("/api/hub/nodes");
      if (!res.ok) return false;
      const body = (await res.json()) as { nodes: HubNodeSummary[] };
      const local = body.nodes.find((n) => n.id === "local");
      const a = body.nodes.find((n) => n.id === "agent-a");
      const b = body.nodes.find((n) => n.id === "agent-b");
      if (local?.online && a?.online && b?.online && a.telemetry && b.telemetry) {
        return body.nodes;
      }
      return false;
    });

    expect(nodes[0]?.id).toBe("local");
    expect(nodes[0]?.isLocal).toBe(true);
    const nodeA = nodes.find((n) => n.id === "agent-a")!;
    const nodeB = nodes.find((n) => n.id === "agent-b")!;
    expect(nodeA.name).toBe("GPU Worker A");
    expect(nodeA.tags).toEqual(["gpu", "linux"]);
    expect(nodeA.telemetry?.platform).toBe(process.platform);
    expect(nodeA.telemetry?.projects).toBe(0);
    expect(nodeB.name).toBe("Build Box B");
    expect(nodeB.online).toBe(true);

    // Hub status should now report hub mode with 3 online nodes
    const statusRes = await hubFetch("/api/hub/status");
    const status = (await statusRes.json()) as HubStatusResponse;
    expect(status).toEqual({
      hubEnabled: true,
      localNodeEnabled: true,
      mode: "hub",
      onlineNodes: 3,
      totalNodes: 3,
      remoteNodes: 2
    });

    // Persisted node-credentials.json exists for Agent B
    await expect(
      access(path.join(path.dirname(agentBDataPath), "node-credentials.json"))
    ).resolves.toBeUndefined();
  }, 20_000);

  it("2. enforces strict DB isolation across local, Agent A, and Agent B", async () => {
    // Create project on Agent A via Hub gateway
    const createProjRes = await hubFetch(`/api/nodes/${agentANodeId}/api/projects`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "AgentA Project", path: agentAProjectDir })
    });
    expect(createProjRes.status).toBe(200);
    const createdProj = (await createProjRes.json()) as { id: string; name: string };
    agentAProjectId = createdProj.id;
    expect(createdProj.name).toBe("AgentA Project");

    // Update runtime settings on Agent A
    const currentSettingsRes = await hubFetch(`/api/nodes/${agentANodeId}/api/settings`);
    expect(currentSettingsRes.status).toBe(200);
    const currentSettings = (await currentSettingsRes.json()) as Record<string, unknown>;
    const settingsRes = await hubFetch(`/api/nodes/${agentANodeId}/api/settings`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...currentSettings, uiFontSize: 18, reasoningEffort: "high" })
    });
    expect(settingsRes.status).toBe(200);
    const updatedSettings = (await settingsRes.json()) as { uiFontSize: number; reasoningEffort: string };
    expect(updatedSettings.uiFontSize).toBe(18);
    expect(updatedSettings.reasoningEffort).toBe("high");

    // Create provider on Agent A
    const provRes = await hubFetch(`/api/nodes/${agentANodeId}/api/providers`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "AgentA-Only-Provider",
        kind: "codex",
        homeMode: "api-key",
        apiKey: "sk-agent-a-only-key",
        baseUrl: "https://agent-a.example.invalid/v1",
        model: "gpt-5.4"
      })
    });
    expect(provRes.status).toBe(200);

    // Verify Agent A DB has the project, settings, and provider
    expect(agentA!.server!.store.listProjects().map((p) => p.name)).toEqual(["AgentA Project"]);
    expect(agentA!.server!.store.listProviders().map((p) => p.name)).toEqual(["AgentA-Only-Provider"]);

    // Verify Agent B DB and Hub DB are completely untouched!
    expect(agentB!.server!.store.listProjects()).toHaveLength(0);
    expect(agentB!.server!.store.listProviders()).toHaveLength(0);
    expect(hubServer.store.listProjects()).toHaveLength(0);
    expect(hubServer.store.listProviders()).toHaveLength(0);

    // Verify settings on Agent B and Local are still defaults (uiFontSize !== 18)
    const bSettingsRes = await hubFetch(`/api/nodes/${agentBNodeId}/api/settings`);
    const bSettings = (await bSettingsRes.json()) as { uiFontSize: number };
    expect(bSettings.uiFontSize).toBe(14);

    // Verify /api/nodes/local/api/projects proxies transparently to local node
    const localProjRes = await hubFetch("/api/nodes/local/api/projects", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "Local Hub Project", path: localProjectDir })
    });
    expect(localProjRes.status).toBe(200);
    expect(hubServer.store.listProjects().map((p) => p.name)).toEqual(["Local Hub Project"]);
    expect(agentA!.server!.store.listProjects()).toHaveLength(1);
  });

  it("3. proxies binary upload, full download, and HTTP 206 Range requests byte-for-byte", async () => {
    const payload = randomBytes(128 * 1024 + 37);

    // Upload binary file to Agent A through tunnel
    const uploadRes = await hubFetch(
      `/api/nodes/${agentANodeId}/api/projects/${agentAProjectId}/files/upload?path=sample.bin&overwrite=true`,
      {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: payload
      }
    );
    expect(uploadRes.status).toBe(200);

    // Download full binary file through tunnel
    const dlRes = await hubFetch(
      `/api/nodes/${agentANodeId}/api/projects/${agentAProjectId}/files/download?path=sample.bin`
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("accept-ranges")).toBe("bytes");
    const fullBuf = Buffer.from(await dlRes.arrayBuffer());
    expect(fullBuf.equals(payload)).toBe(true);

    // HTTP 206 Range request through tunnel
    const start = 1024;
    const end = 5119;
    const rangeRes = await hubFetch(
      `/api/nodes/${agentANodeId}/api/projects/${agentAProjectId}/files/download?path=sample.bin`,
      {
        headers: { range: `bytes=${start}-${end}` }
      }
    );
    expect(rangeRes.status).toBe(206);
    expect(rangeRes.headers.get("content-range")).toBe(
      `bytes ${start}-${end}/${payload.byteLength}`
    );
    const rangeBuf = Buffer.from(await rangeRes.arrayBuffer());
    expect(rangeBuf.equals(payload.subarray(start, end + 1))).toBe(true);
  });

  it("4. proxies WebSocket traffic bidirectionally on /api/nodes/<agentA>/api/ws", async () => {
    const ws = await openTestWebSocket({
      host: "127.0.0.1",
      port: hubPort,
      path: `/api/nodes/${agentANodeId}/api/ws`,
      cookie: sessionCookie
    });

    try {
      // Create a session on Agent A via HTTP proxy and expect sessions.changed over tunneled WS
      const createSessionPromise = ws.nextMessage(
        (msg) => msg.type === "sessions.changed"
      );

      const sessRes = await hubFetch(
        `/api/nodes/${agentANodeId}/api/projects/${agentAProjectId}/sessions`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ title: "Tunneled WS Session" })
        }
      );
      expect(sessRes.status).toBe(200);
      const session = (await sessRes.json()) as { id: string };

      const changedEvent = await createSessionPromise;
      expect(changedEvent.type).toBe("sessions.changed");

      // Send session.subscribe over tunneled WS and verify receiving session.snapshot from Agent A
      const snapshotPromise = ws.nextMessage(
        (msg) => msg.type === "session.snapshot" && msg.sessionId === session.id
      );
      ws.sendJson({ type: "session.subscribe", sessionId: session.id });
      const snapshot = await snapshotPromise;
      expect(snapshot.type).toBe("session.snapshot");
      expect(snapshot.sessionId).toBe(session.id);
    } finally {
      ws.close();
    }
  });

  it("5. distributes providers and plugins from Hub to Agent A and Agent B", async () => {
    // Create a provider on local Hub
    const createLocalProvRes = await hubFetch("/api/providers", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Shared-Cluster-Provider",
        kind: "codex",
        homeMode: "api-key",
        apiKey: "sk-shared-cluster-secret-123",
        baseUrl: "https://cluster.example.invalid/v1",
        model: "gpt-5.4"
      })
    });
    expect(createLocalProvRes.status).toBe(200);
    const localProv = (await createLocalProvRes.json()) as { id: string };

    // Distribute provider from local -> agent-a and agent-b
    const distRes = await hubFetch("/api/hub/providers/distribute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        sourceNodeId: "local",
        providerIds: [localProv.id],
        targetNodeIds: [agentANodeId, agentBNodeId],
        mode: "replace"
      })
    });
    expect(distRes.status).toBe(200);
    const distBody = (await distRes.json()) as {
      results: Array<{ nodeId: string; ok: boolean; imported?: number; error?: string }>;
    };
    expect(distBody.results).toEqual([
      { nodeId: agentANodeId, ok: true, imported: 1 },
      { nodeId: agentBNodeId, ok: true, imported: 1 }
    ]);

    // Verify secrets & config arrived in both agents' SQLite DBs
    const aProv = agentA!.server!.store
      .listProviders()
      .find((p) => p.name === "Shared-Cluster-Provider");
    const bProv = agentB!.server!.store
      .listProviders()
      .find((p) => p.name === "Shared-Cluster-Provider");
    expect(aProv?.apiKey).toBe("sk-shared-cluster-secret-123");
    expect(aProv?.baseUrl).toBe("https://cluster.example.invalid/v1");
    expect(bProv?.apiKey).toBe("sk-shared-cluster-secret-123");
    expect(bProv?.baseUrl).toBe("https://cluster.example.invalid/v1");

    // Distribute a .omni-pkg plugin to Agent A and Agent B
    const { archiveBuffer } = buildOmniPackage({
      manifest: {
        schemaVersion: 3,
        id: "acme.hub-distributed",
        name: "Hub Distributed Plugin",
        version: "1.0.0",
        kind: "workbench",
        author: "test",
        description: "Test distributed plugin",
        permissions: ["ui:workbench"],
        entrypoints: {
          client: "dist/client.mjs"
        },
        contributes: {}
      },
      files: {
        "dist/client.mjs": {
          encoding: "utf8",
          content: "export default { activate() {} };\n"
        }
      }
    });

    const pluginDistRes = await hubFetch("/api/hub/plugins/distribute", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetNodeIds: [agentANodeId, agentBNodeId],
        archiveBase64: archiveBuffer.toString("base64")
      })
    });
    expect(pluginDistRes.status).toBe(200);
    const pluginDistBody = (await pluginDistRes.json()) as {
      results: Array<{ nodeId: string; ok: boolean; pluginId?: string }>;
    };
    expect(pluginDistBody.results).toEqual([
      { nodeId: agentANodeId, ok: true, pluginId: "acme.hub-distributed" },
      { nodeId: agentBNodeId, ok: true, pluginId: "acme.hub-distributed" }
    ]);
    expect(agentA!.server!.store.getInstalledPlugin("acme.hub-distributed")?.version).toBe("1.0.0");
    expect(agentB!.server!.store.getInstalledPlugin("acme.hub-distributed")?.version).toBe("1.0.0");
  });

  it("6. returns 503 NODE_OFFLINE when Agent B stops, then reconnects using persisted credentials", async () => {
    await agentB!.stop();
    agentB = null;

    await waitFor(() => !hub.broker.isOnline(agentBNodeId));

    const offlineRes = await hubFetch(`/api/nodes/${agentBNodeId}/api/projects`);
    expect(offlineRes.status).toBe(503);
    const offlineBody = (await offlineRes.json()) as { code: string; nodeId: string };
    expect(offlineBody.code).toBe("NODE_OFFLINE");
    expect(offlineBody.nodeId).toBe(agentBNodeId);

    await expect(
      startAgentMode({ hubUrl: `${hubUrl}/other`, dataPath: agentBDataPath })
    ).rejects.toThrow("主控地址与 --hub 不一致");

    // Restart Agent B WITHOUT passing --token (loads from persisted node-credentials.json!)
    agentB = await startAgentMode({
      hubUrl,
      dataPath: agentBDataPath,
      enableDesktopAutoStart: false,
      enableScheduledJobs: false,
      enableUpdateCheck: false,
      enableHostMetrics: false,
      logger: false
    });
    expect(agentB.nodeId).toBe(agentBNodeId);

    await waitFor(() => hub.broker.isOnline(agentBNodeId));

    const onlineRes = await hubFetch(`/api/nodes/${agentBNodeId}/api/projects`);
    expect(onlineRes.status).toBe(200);
    expect(await onlineRes.json()).toEqual([]);
  }, 20_000);

  it("7. disables Agent A (403 NODE_DISABLED) and rejects old credentials after secret rotation", async () => {
    const oldAgentASecret = agentA!.nodeSecret;

    // Disable Agent A
    const disableRes = await hubFetch(`/api/hub/nodes/${agentANodeId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: false })
    });
    expect(disableRes.status).toBe(200);

    await waitFor(() => !hub.broker.isOnline(agentANodeId));

    const disabledReq = await hubFetch(`/api/nodes/${agentANodeId}/api/projects`);
    expect(disabledReq.status).toBe(403);
    const disabledBody = (await disabledReq.json()) as { code: string; nodeId: string };
    expect(disabledBody.code).toBe("NODE_DISABLED");
    expect(disabledBody.nodeId).toBe(agentANodeId);

    // Cleanly stop old agentA instance
    await agentA!.stop();
    agentA = null;

    // Re-enable Agent A and rotate its secret
    const enableRes = await hubFetch(`/api/hub/nodes/${agentANodeId}`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ enabled: true })
    });
    expect(enableRes.status).toBe(200);

    const rotateRes = await hubFetch(`/api/hub/nodes/${agentANodeId}/rotate-secret`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({})
    });
    expect(rotateRes.status).toBe(200);
    const rotated = (await rotateRes.json()) as {
      nodeId: string;
      nodeSecret: string;
      command: string;
    };
    expect(rotated.nodeId).toBe(agentANodeId);
    expect(rotated.nodeSecret).not.toBe(oldAgentASecret);
    expect(rotated.command).toContain(`${agentANodeId}.${rotated.nodeSecret}`);

    // Trying to connect with the OLD secret must fail with auth_failed
    let oldStatus = "";
    const staleAgent = await startAgentMode({
      hubUrl,
      nodeId: agentANodeId,
      nodeSecret: oldAgentASecret,
      dataPath: agentADataPath,
      enableDesktopAutoStart: false,
      enableScheduledJobs: false,
      enableUpdateCheck: false,
      enableHostMetrics: false,
      onStatusChange: (status) => {
        oldStatus = status;
      },
      logger: false
    });
    try {
      await waitFor(() => oldStatus === "auth_failed");
      expect(hub.broker.isOnline(agentANodeId)).toBe(false);
    } finally {
      await staleAgent.stop();
    }

    // Connecting with the NEW rotated secret succeeds!
    agentA = await startAgentMode({
      hubUrl,
      token: `${agentANodeId}.${rotated.nodeSecret}`,
      dataPath: agentADataPath,
      enableDesktopAutoStart: false,
      enableScheduledJobs: false,
      enableUpdateCheck: false,
      enableHostMetrics: false,
      logger: false
    });
    await waitFor(() => hub.broker.isOnline(agentANodeId));

    const okRes = await hubFetch(`/api/nodes/${agentANodeId}/api/projects`);
    expect(okRes.status).toBe(200);
    const projs = (await okRes.json()) as Array<{ name: string }>;
    expect(projs.map((p) => p.name)).toEqual(["AgentA Project"]);
  }, 25_000);
});
