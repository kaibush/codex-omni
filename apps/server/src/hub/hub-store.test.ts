import { describe, expect, it } from "vitest";
import { Store } from "@codex-omni/db";
import {
  HubStore,
  HubStoreError,
  NODE_ID_REGEX,
  RESERVED_NODE_IDS,
  initHubStore,
  isValidNodeId
} from "./hub-store.js";

function createTestHubStore() {
  const store = new Store(":memory:");
  const hubStore = new HubStore(store.db);
  return { store, hubStore };
}

describe("HubStore", () => {
  it("initializes hub tables idempotently", () => {
    const store = new Store(":memory:");
    initHubStore(store.db);
    initHubStore(store.db);
    const tables = store.db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'hub_%' ORDER BY name")
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name)).toEqual(["hub_enrollment_tokens", "hub_nodes"]);
    store.db.close();
  });

  it("validates node IDs and blocks reserved IDs", () => {
    expect(NODE_ID_REGEX.test("us-west-gpu")).toBe(true);
    expect(NODE_ID_REGEX.test("a1")).toBe(true);
    expect(NODE_ID_REGEX.test("A_bad")).toBe(false);
    expect(NODE_ID_REGEX.test("-bad")).toBe(false);
    expect(NODE_ID_REGEX.test("x")).toBe(false);
    for (const reserved of ["local", "hub", "all", "new"]) {
      expect(RESERVED_NODE_IDS.has(reserved)).toBe(true);
      expect(isValidNodeId(reserved)).toBe(false);
    }
    expect(isValidNodeId("us-gpu_1")).toBe(true);
  });

  it("creates, lists (without token_hash), and deletes enrollment tokens", () => {
    const { store, hubStore } = createTestHubStore();
    const created = hubStore.createEnrollmentToken({
      presetNodeId: "us-west-gpu",
      presetName: "US West GPU",
      presetTags: ["prod", "gpu", "prod"],
      maxUses: 2,
      expiresInMinutes: 30
    });

    expect(created.token).toMatch(/^omni_enroll_[A-Za-z0-9_-]+$/);
    expect(created.record.presetNodeId).toBe("us-west-gpu");
    expect(created.record.presetName).toBe("US West GPU");
    expect(created.record.presetTags).toEqual(["prod", "gpu"]);
    expect(created.record.maxUses).toBe(2);
    expect(created.record.usedCount).toBe(0);
    expect("token_hash" in created.record).toBe(false);
    expect("tokenHash" in created.record).toBe(false);

    const listed = hubStore.listEnrollmentTokens();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.id).toBe(created.record.id);
    expect("token_hash" in (listed[0] as Record<string, unknown>)).toBe(false);

    expect(hubStore.deleteEnrollmentToken(created.record.id)).toBe(true);
    expect(hubStore.deleteEnrollmentToken(created.record.id)).toBe(false);
    expect(hubStore.listEnrollmentTokens()).toHaveLength(0);
    store.db.close();
  });

  it("rejects invalid or reserved presetNodeId when creating enrollment tokens", () => {
    const { store, hubStore } = createTestHubStore();
    expect(() => hubStore.createEnrollmentToken({ presetNodeId: "local" })).toThrow(HubStoreError);
    expect(() => hubStore.createEnrollmentToken({ presetNodeId: "hub" })).toThrow(HubStoreError);
    expect(() => hubStore.createEnrollmentToken({ presetNodeId: "INVALID!" })).toThrow(HubStoreError);
    expect(() => hubStore.createEnrollmentToken({ maxUses: 0 })).toThrow(HubStoreError);
    expect(() => hubStore.createEnrollmentToken({ expiresInMinutes: 0 })).toThrow(HubStoreError);
    store.db.close();
  });

  it("consumes enrollment token, creates node, and enforces maxUses & expiry", () => {
    const { store, hubStore } = createTestHubStore();
    const { token, record } = hubStore.createEnrollmentToken({
      presetNodeId: "eu-box",
      presetName: "EU Box",
      presetTags: ["eu"],
      maxUses: 1,
      expiresInMinutes: 15
    });

    const enrolled = hubStore.consumeEnrollmentToken({
      token,
      tags: ["staging", "eu"],
      platform: "linux",
      arch: "x64",
      agentVersion: "0.2.0",
      capabilities: { codex: true, desktop: false },
      ip: "203.0.113.10"
    });

    expect(enrolled.node.id).toBe("eu-box");
    expect(enrolled.node.name).toBe("EU Box");
    expect(enrolled.node.tags).toEqual(["eu", "staging"]);
    expect(enrolled.node.enabled).toBe(true);
    expect(enrolled.node.platform).toBe("linux");
    expect(enrolled.node.arch).toBe("x64");
    expect(enrolled.node.agentVersion).toBe("0.2.0");
    expect(enrolled.node.capabilities).toEqual({ codex: true, desktop: false });
    expect(enrolled.node.lastIp).toBe("203.0.113.10");
    expect(enrolled.nodeSecret.length).toBeGreaterThan(20);
    expect("secret_hash" in (enrolled.node as Record<string, unknown>)).toBe(false);

    // Token usage incremented
    const afterList = hubStore.listEnrollmentTokens();
    expect(afterList.find((t) => t.id === record.id)?.usedCount).toBe(1);
    expect(afterList.find((t) => t.id === record.id)?.lastUsedAt).toBeTypeOf("number");

    // Second consume fails (exhausted)
    expect(() => hubStore.consumeEnrollmentToken({ token })).toThrowError(
      expect.objectContaining({ statusCode: 401, code: "ENROLLMENT_TOKEN_EXHAUSTED" })
    );

    // Invalid token fails
    expect(() => hubStore.consumeEnrollmentToken({ token: "omni_enroll_wrong" })).toThrowError(
      expect.objectContaining({ statusCode: 401, code: "INVALID_ENROLLMENT_TOKEN" })
    );

    // Expired token fails
    const expired = hubStore.createEnrollmentToken({ expiresInMinutes: 1 });
    store.db
      .prepare("UPDATE hub_enrollment_tokens SET expires_at = ? WHERE id = ?")
      .run(Date.now() - 1000, expired.record.id);
    expect(() => hubStore.consumeEnrollmentToken({ token: expired.token })).toThrowError(
      expect.objectContaining({ statusCode: 401, code: "ENROLLMENT_TOKEN_EXPIRED" })
    );

    store.db.close();
  });

  it("handles requested nodeId conflicts (409), reserved IDs (400), and auto-generated node IDs", () => {
    const { store, hubStore } = createTestHubStore();
    const { token } = hubStore.createEnrollmentToken({ maxUses: 5 });

    const first = hubStore.consumeEnrollmentToken({ token, nodeId: "tokyo-1", name: "Tokyo 1" });
    expect(first.node.id).toBe("tokyo-1");

    // Duplicate requested ID throws 409 and does NOT burn a use (rolled back in transaction)
    expect(() =>
      hubStore.consumeEnrollmentToken({ token, nodeId: "tokyo-1", name: "Dup" })
    ).toThrowError(expect.objectContaining({ statusCode: 409, code: "NODE_ID_CONFLICT" }));

    // Reserved requested ID throws 400 and rolls back
    expect(() =>
      hubStore.consumeEnrollmentToken({ token, nodeId: "local", name: "Bad" })
    ).toThrowError(expect.objectContaining({ statusCode: 400, code: "RESERVED_NODE_ID" }));

    expect(hubStore.listEnrollmentTokens()[0]?.usedCount).toBe(1);

    // Auto-generated ID
    const auto = hubStore.consumeEnrollmentToken({ token, name: "Auto Node" });
    expect(auto.node.id).toMatch(/^node-[a-z0-9_-]+$/);
    expect(isValidNodeId(auto.node.id)).toBe(true);
    expect(auto.node.name).toBe("Auto Node");
    expect(hubStore.listEnrollmentTokens()[0]?.usedCount).toBe(2);

    store.db.close();
  });

  it("verifies node credentials, rotates secret, disables/enables, and handles updates/telemetry", () => {
    const { store, hubStore } = createTestHubStore();
    const { token } = hubStore.createEnrollmentToken({ maxUses: 2 });
    const { node, nodeSecret } = hubStore.consumeEnrollmentToken({
      token,
      nodeId: "gpu-01",
      name: "GPU 01"
    });

    expect(hubStore.verifyNodeCredentials("missing", nodeSecret)).toEqual({
      ok: false,
      reason: "not_found"
    });
    expect(hubStore.verifyNodeCredentials(node.id, "wrong-secret")).toEqual({
      ok: false,
      reason: "invalid_secret"
    });
    const ok = hubStore.verifyNodeCredentials(node.id, nodeSecret);
    expect(ok.ok).toBe(true);
    if (ok.ok) expect(ok.node.id).toBe("gpu-01");

    // Disable node
    const disabled = hubStore.updateNode(node.id, {
      name: "GPU 01 Prod",
      tags: ["prod", "gpu"],
      color: "#ef4444",
      icon: "server",
      enabled: false,
      sortOrder: 5
    });
    expect(disabled?.enabled).toBe(false);
    expect(disabled?.name).toBe("GPU 01 Prod");
    expect(disabled?.color).toBe("#ef4444");
    expect(disabled?.icon).toBe("server");
    expect(disabled?.sortOrder).toBe(5);
    expect(hubStore.verifyNodeCredentials(node.id, nodeSecret)).toEqual({
      ok: false,
      reason: "disabled"
    });

    // Re-enable & rotate secret
    hubStore.updateNode(node.id, { enabled: true });
    const rotated = hubStore.rotateNodeSecret(node.id);
    expect(rotated).not.toBeNull();
    expect(rotated!.nodeSecret).not.toBe(nodeSecret);
    expect(hubStore.verifyNodeCredentials(node.id, nodeSecret)).toEqual({
      ok: false,
      reason: "invalid_secret"
    });
    expect(hubStore.verifyNodeCredentials(node.id, rotated!.nodeSecret).ok).toBe(true);
    expect(hubStore.rotateNodeSecret("nonexistent")).toBeNull();

    // Record connected & telemetry
    const connected = hubStore.recordNodeConnected(node.id, {
      platform: "darwin",
      arch: "arm64",
      agentVersion: "0.3.0",
      capabilities: { codex: true, claude: true, desktop: false },
      ip: "198.51.100.2"
    });
    expect(connected?.platform).toBe("darwin");
    expect(connected?.arch).toBe("arm64");
    expect(connected?.agentVersion).toBe("0.3.0");
    expect(connected?.lastIp).toBe("198.51.100.2");
    expect(connected?.lastConnectedAt).toBeTypeOf("number");

    hubStore.recordNodeTelemetry(node.id, { cpuPercent: 42, activeRuns: 1 });
    const withTelemetry = hubStore.getNode(node.id);
    expect(withTelemetry?.lastTelemetry).toEqual({ cpuPercent: 42, activeRuns: 1 });

    // Ordering by sort_order ASC, created_at ASC
    const second = hubStore.consumeEnrollmentToken({ token, nodeId: "alpha-02", name: "Alpha 02" });
    hubStore.updateNode(second.node.id, { sortOrder: 1 });
    expect(hubStore.listNodes().map((n) => n.id)).toEqual(["alpha-02", "gpu-01"]);

    // Delete node
    expect(hubStore.deleteNode(node.id)).toBe(true);
    expect(hubStore.deleteNode(node.id)).toBe(false);
    expect(hubStore.getNode(node.id)).toBeNull();
    store.db.close();
  });
});
