import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { nanoid } from "nanoid";
import type { SqliteDatabase } from "@codex-omni/db";

export const NODE_ID_REGEX = /^[a-z0-9][a-z0-9_-]{1,47}$/;
export const RESERVED_NODE_IDS = new Set(["local", "hub", "all", "new"]);

export class HubStoreError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "HubStoreError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export type HubNodeRecord = {
  id: string;
  name: string;
  tags: string[];
  color: string | null;
  icon: string | null;
  enabled: boolean;
  platform: string | null;
  arch: string | null;
  agentVersion: string | null;
  capabilities: Record<string, unknown>;
  lastTelemetry: Record<string, unknown> | null;
  lastConnectedAt: number | null;
  lastSeenAt: number | null;
  lastIp: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
};

export type HubEnrollmentTokenRecord = {
  id: string;
  presetNodeId: string | null;
  presetName: string | null;
  presetTags: string[];
  maxUses: number;
  usedCount: number;
  expiresAt: number;
  createdAt: number;
  lastUsedAt: number | null;
};

export type CreateEnrollmentTokenInput = {
  presetNodeId?: string | null;
  presetName?: string | null;
  presetTags?: string[];
  maxUses?: number;
  expiresInMinutes?: number;
};

export type ConsumeEnrollmentTokenInput = {
  token: string;
  nodeId?: string | null;
  name?: string | null;
  tags?: string[];
  platform?: string | null;
  arch?: string | null;
  agentVersion?: string | null;
  capabilities?: Record<string, unknown>;
  ip?: string | null;
};

export type UpdateHubNodePatch = {
  name?: string;
  tags?: string[];
  color?: string | null;
  icon?: string | null;
  enabled?: boolean;
  sortOrder?: number;
};

export type RecordNodeConnectedInfo = {
  platform?: string | null;
  arch?: string | null;
  agentVersion?: string | null;
  capabilities?: Record<string, unknown>;
  ip?: string | null;
};

export type VerifyNodeCredentialsResult =
  | { ok: true; node: HubNodeRecord }
  | { ok: false; reason: "not_found" | "disabled" | "invalid_secret" };

type HubNodeDbRow = {
  id: string;
  name: string;
  tags_json: string;
  color: string | null;
  icon: string | null;
  secret_hash: string;
  enabled: number;
  platform: string | null;
  arch: string | null;
  agent_version: string | null;
  capabilities_json: string;
  last_telemetry_json: string | null;
  last_connected_at: number | null;
  last_seen_at: number | null;
  last_ip: string | null;
  sort_order: number;
  created_at: number;
  updated_at: number;
};

type HubEnrollmentTokenDbRow = {
  id: string;
  token_hash: string;
  preset_node_id: string | null;
  preset_name: string | null;
  preset_tags_json: string;
  max_uses: number;
  used_count: number;
  expires_at: number;
  created_at: number;
  last_used_at: number | null;
};

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function safeHexEqual(actualHex: string, expectedHex: string): boolean {
  const actualBuf = Buffer.from(actualHex, "utf8");
  const expectedBuf = Buffer.from(expectedHex, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

function parseJsonArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item) => String(item).trim()).filter(Boolean);
  } catch {
    return [];
  }
}

function parseJsonObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return {};
  } catch {
    return {};
  }
}

function parseNullableJsonObject(raw: string | null | undefined): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}

function normalizeTags(tags?: string[]): string[] {
  if (!tags?.length) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const clean = String(raw).trim().slice(0, 32);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 24) break;
  }
  return out;
}

export function isValidNodeId(nodeId: string): boolean {
  return NODE_ID_REGEX.test(nodeId) && !RESERVED_NODE_IDS.has(nodeId);
}

function assertValidNodeId(nodeId: string): void {
  if (RESERVED_NODE_IDS.has(nodeId)) {
    throw new HubStoreError(400, "RESERVED_NODE_ID", `Node ID "${nodeId}" is reserved`);
  }
  if (!NODE_ID_REGEX.test(nodeId)) {
    throw new HubStoreError(
      400,
      "INVALID_NODE_ID",
      `Node ID "${nodeId}" must match ${NODE_ID_REGEX.source}`
    );
  }
}

function mapNodeRow(row: HubNodeDbRow): HubNodeRecord {
  return {
    id: row.id,
    name: row.name,
    tags: parseJsonArray(row.tags_json),
    color: row.color,
    icon: row.icon,
    enabled: Boolean(row.enabled),
    platform: row.platform,
    arch: row.arch,
    agentVersion: row.agent_version,
    capabilities: parseJsonObject(row.capabilities_json),
    lastTelemetry: parseNullableJsonObject(row.last_telemetry_json),
    lastConnectedAt: row.last_connected_at,
    lastSeenAt: row.last_seen_at,
    lastIp: row.last_ip,
    sortOrder: row.sort_order,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapTokenRow(row: HubEnrollmentTokenDbRow): HubEnrollmentTokenRecord {
  return {
    id: row.id,
    presetNodeId: row.preset_node_id,
    presetName: row.preset_name,
    presetTags: parseJsonArray(row.preset_tags_json),
    maxUses: row.max_uses,
    usedCount: row.used_count,
    expiresAt: row.expires_at,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at
  };
}

export function initHubStore(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS hub_nodes (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      tags_json TEXT NOT NULL DEFAULT '[]',
      color TEXT,
      icon TEXT,
      secret_hash TEXT NOT NULL,
      enabled INTEGER NOT NULL DEFAULT 1,
      platform TEXT,
      arch TEXT,
      agent_version TEXT,
      capabilities_json TEXT NOT NULL DEFAULT '{}',
      last_telemetry_json TEXT,
      last_connected_at INTEGER,
      last_seen_at INTEGER,
      last_ip TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS hub_enrollment_tokens (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      preset_node_id TEXT,
      preset_name TEXT,
      preset_tags_json TEXT NOT NULL DEFAULT '[]',
      max_uses INTEGER NOT NULL DEFAULT 1,
      used_count INTEGER NOT NULL DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      last_used_at INTEGER
    );
  `);
}

export class HubStore {
  constructor(private readonly db: SqliteDatabase) {
    initHubStore(db);
  }

  createEnrollmentToken(input: CreateEnrollmentTokenInput = {}): {
    token: string;
    record: HubEnrollmentTokenRecord;
  } {
    const presetNodeId = input.presetNodeId?.trim() || null;
    if (presetNodeId !== null) {
      assertValidNodeId(presetNodeId);
    }
    const presetName = input.presetName?.trim() ? input.presetName.trim().slice(0, 80) : null;
    const presetTags = normalizeTags(input.presetTags);
    const maxUses = input.maxUses ?? 1;
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) {
      throw new HubStoreError(400, "INVALID_MAX_USES", "maxUses must be an integer between 1 and 1000");
    }
    const expiresInMinutes = input.expiresInMinutes ?? 60;
    if (!Number.isFinite(expiresInMinutes) || expiresInMinutes <= 0) {
      throw new HubStoreError(400, "INVALID_EXPIRY", "expiresInMinutes must be positive");
    }

    const now = Date.now();
    const expiresAt = Math.round(now + expiresInMinutes * 60_000);
    const id = nanoid(12);
    const token = `omni_enroll_${randomBytes(32).toString("base64url")}`;
    const tokenHash = sha256Hex(token);

    this.db
      .prepare(
        `INSERT INTO hub_enrollment_tokens (
          id, token_hash, preset_node_id, preset_name, preset_tags_json,
          max_uses, used_count, expires_at, created_at, last_used_at
        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, NULL)`
      )
      .run(id, tokenHash, presetNodeId, presetName, JSON.stringify(presetTags), maxUses, expiresAt, now);

    const row = this.db
      .prepare("SELECT * FROM hub_enrollment_tokens WHERE id = ?")
      .get(id) as HubEnrollmentTokenDbRow;

    return {
      token,
      record: mapTokenRow(row)
    };
  }

  listEnrollmentTokens(): HubEnrollmentTokenRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM hub_enrollment_tokens ORDER BY created_at DESC LIMIT 200")
      .all() as HubEnrollmentTokenDbRow[];
    return rows.map(mapTokenRow);
  }

  deleteEnrollmentToken(id: string): boolean {
    return this.db.prepare("DELETE FROM hub_enrollment_tokens WHERE id = ?").run(id).changes > 0;
  }

  consumeEnrollmentToken(input: ConsumeEnrollmentTokenInput): {
    node: HubNodeRecord;
    nodeSecret: string;
  } {
    const rawToken = input.token?.trim() ?? "";
    if (!rawToken) {
      throw new HubStoreError(401, "INVALID_ENROLLMENT_TOKEN", "Enrollment token is required");
    }
    const tokenHash = sha256Hex(rawToken);

    const tx = this.db.transaction(() => {
      const now = Date.now();
      const tokenRow = this.db
        .prepare("SELECT * FROM hub_enrollment_tokens WHERE token_hash = ?")
        .get(tokenHash) as HubEnrollmentTokenDbRow | undefined;

      if (!tokenRow) {
        throw new HubStoreError(401, "INVALID_ENROLLMENT_TOKEN", "Invalid enrollment token");
      }
      if (tokenRow.expires_at <= now) {
        throw new HubStoreError(401, "ENROLLMENT_TOKEN_EXPIRED", "Enrollment token has expired");
      }
      if (tokenRow.used_count >= tokenRow.max_uses) {
        throw new HubStoreError(
          401,
          "ENROLLMENT_TOKEN_EXHAUSTED",
          "Enrollment token has already been used"
        );
      }

      const presetNodeId = tokenRow.preset_node_id?.trim() || null;
      const requestedNodeId = input.nodeId?.trim() || null;
      let nodeId: string;

      if (presetNodeId) {
        assertValidNodeId(presetNodeId);
        const existing = this.db.prepare("SELECT 1 FROM hub_nodes WHERE id = ?").get(presetNodeId);
        if (existing) {
          throw new HubStoreError(409, "NODE_ID_CONFLICT", `Node ID "${presetNodeId}" already exists`);
        }
        nodeId = presetNodeId;
      } else if (requestedNodeId) {
        assertValidNodeId(requestedNodeId);
        const existing = this.db.prepare("SELECT 1 FROM hub_nodes WHERE id = ?").get(requestedNodeId);
        if (existing) {
          throw new HubStoreError(
            409,
            "NODE_ID_CONFLICT",
            `Node ID "${requestedNodeId}" already exists`
          );
        }
        nodeId = requestedNodeId;
      } else {
        let candidate = `node-${nanoid(8).toLowerCase()}`;
        let attempts = 0;
        while (
          !isValidNodeId(candidate) ||
          this.db.prepare("SELECT 1 FROM hub_nodes WHERE id = ?").get(candidate)
        ) {
          attempts += 1;
          if (attempts > 16) {
            throw new HubStoreError(500, "NODE_ID_GENERATION_FAILED", "Failed to allocate node ID");
          }
          candidate = `node-${nanoid(8).toLowerCase()}-${attempts}`;
        }
        nodeId = candidate;
      }

      const presetTags = parseJsonArray(tokenRow.preset_tags_json);
      const mergedTags = normalizeTags([...presetTags, ...(input.tags ?? [])]);
      const name = (tokenRow.preset_name?.trim() || input.name?.trim() || nodeId).slice(0, 80);
      const nodeSecret = randomBytes(32).toString("base64url");
      const secretHash = sha256Hex(nodeSecret);
      const capabilities =
        input.capabilities && typeof input.capabilities === "object" ? input.capabilities : {};

      this.db
        .prepare(
          "UPDATE hub_enrollment_tokens SET used_count = used_count + 1, last_used_at = ? WHERE id = ?"
        )
        .run(now, tokenRow.id);

      this.db
        .prepare(
          `INSERT INTO hub_nodes (
            id, name, tags_json, color, icon, secret_hash, enabled,
            platform, arch, agent_version, capabilities_json, last_telemetry_json,
            last_connected_at, last_seen_at, last_ip, sort_order, created_at, updated_at
          ) VALUES (?, ?, ?, NULL, NULL, ?, 1, ?, ?, ?, ?, NULL, NULL, ?, ?, 0, ?, ?)`
        )
        .run(
          nodeId,
          name,
          JSON.stringify(mergedTags),
          secretHash,
          input.platform ?? null,
          input.arch ?? null,
          input.agentVersion ?? null,
          JSON.stringify(capabilities),
          now,
          input.ip ?? null,
          now,
          now
        );

      const nodeRow = this.db
        .prepare("SELECT * FROM hub_nodes WHERE id = ?")
        .get(nodeId) as HubNodeDbRow;

      return {
        node: mapNodeRow(nodeRow),
        nodeSecret
      };
    });

    return tx();
  }

  verifyNodeCredentials(nodeId: string, secret: string): VerifyNodeCredentialsResult {
    const id = nodeId?.trim();
    if (!id) return { ok: false, reason: "not_found" };
    const row = this.db
      .prepare("SELECT * FROM hub_nodes WHERE id = ?")
      .get(id) as HubNodeDbRow | undefined;
    if (!row) return { ok: false, reason: "not_found" };
    if (!row.enabled) return { ok: false, reason: "disabled" };
    if (!secret || !safeHexEqual(sha256Hex(secret), row.secret_hash)) {
      return { ok: false, reason: "invalid_secret" };
    }
    return { ok: true, node: mapNodeRow(row) };
  }

  rotateNodeSecret(nodeId: string): { node: HubNodeRecord; nodeSecret: string } | null {
    const existing = this.db
      .prepare("SELECT * FROM hub_nodes WHERE id = ?")
      .get(nodeId) as HubNodeDbRow | undefined;
    if (!existing) return null;
    const nodeSecret = randomBytes(32).toString("base64url");
    const secretHash = sha256Hex(nodeSecret);
    const now = Date.now();
    this.db
      .prepare("UPDATE hub_nodes SET secret_hash = ?, updated_at = ? WHERE id = ?")
      .run(secretHash, now, nodeId);
    const updated = this.getNode(nodeId);
    if (!updated) return null;
    return { node: updated, nodeSecret };
  }

  listNodes(): HubNodeRecord[] {
    const rows = this.db
      .prepare("SELECT * FROM hub_nodes ORDER BY sort_order ASC, created_at ASC")
      .all() as HubNodeDbRow[];
    return rows.map(mapNodeRow);
  }

  getNode(nodeId: string): HubNodeRecord | null {
    const row = this.db
      .prepare("SELECT * FROM hub_nodes WHERE id = ?")
      .get(nodeId) as HubNodeDbRow | undefined;
    return row ? mapNodeRow(row) : null;
  }

  updateNode(nodeId: string, patch: UpdateHubNodePatch): HubNodeRecord | null {
    const existing = this.db
      .prepare("SELECT * FROM hub_nodes WHERE id = ?")
      .get(nodeId) as HubNodeDbRow | undefined;
    if (!existing) return null;

    const nextName =
      patch.name !== undefined ? patch.name.trim().slice(0, 80) || existing.name : existing.name;
    const nextTagsJson =
      patch.tags !== undefined ? JSON.stringify(normalizeTags(patch.tags)) : existing.tags_json;
    const nextColor = patch.color !== undefined ? patch.color : existing.color;
    const nextIcon = patch.icon !== undefined ? patch.icon : existing.icon;
    const nextEnabled = patch.enabled !== undefined ? (patch.enabled ? 1 : 0) : existing.enabled;
    const nextSortOrder = patch.sortOrder !== undefined ? patch.sortOrder : existing.sort_order;
    const now = Date.now();

    this.db
      .prepare(
        `UPDATE hub_nodes
         SET name = ?, tags_json = ?, color = ?, icon = ?, enabled = ?, sort_order = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(nextName, nextTagsJson, nextColor, nextIcon, nextEnabled, nextSortOrder, now, nodeId);

    return this.getNode(nodeId);
  }

  recordNodeConnected(nodeId: string, info: RecordNodeConnectedInfo = {}): HubNodeRecord | null {
    const existing = this.db
      .prepare("SELECT * FROM hub_nodes WHERE id = ?")
      .get(nodeId) as HubNodeDbRow | undefined;
    if (!existing) return null;

    const now = Date.now();
    const nextPlatform = info.platform !== undefined ? info.platform : existing.platform;
    const nextArch = info.arch !== undefined ? info.arch : existing.arch;
    const nextAgentVersion =
      info.agentVersion !== undefined ? info.agentVersion : existing.agent_version;
    const nextCapabilitiesJson =
      info.capabilities !== undefined
        ? JSON.stringify(info.capabilities)
        : existing.capabilities_json;
    const nextIp = info.ip !== undefined ? info.ip : existing.last_ip;

    this.db
      .prepare(
        `UPDATE hub_nodes
         SET platform = ?, arch = ?, agent_version = ?, capabilities_json = ?,
             last_ip = ?, last_connected_at = ?, last_seen_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        nextPlatform,
        nextArch,
        nextAgentVersion,
        nextCapabilitiesJson,
        nextIp,
        now,
        now,
        now,
        nodeId
      );

    return this.getNode(nodeId);
  }

  recordNodeTelemetry(nodeId: string, telemetry: Record<string, unknown>): void {
    const now = Date.now();
    this.db
      .prepare(
        `UPDATE hub_nodes
         SET last_telemetry_json = ?, last_seen_at = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(JSON.stringify(telemetry), now, now, nodeId);
  }

  deleteNode(nodeId: string): boolean {
    return this.db.prepare("DELETE FROM hub_nodes WHERE id = ?").run(nodeId).changes > 0;
  }
}
