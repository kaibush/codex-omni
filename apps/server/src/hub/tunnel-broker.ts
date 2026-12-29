import type { FastifyBaseLogger, FastifyRequest } from "fastify";
import {
  TUNNEL_PROTOCOL_VERSION,
  TunnelMux,
  type ControlMessage,
  type NodeTelemetry,
  type TunnelSocketLike
} from "@codex-omni/node-tunnel";
import { currentAppVersion } from "../app-version.js";
import type { RealtimeHub } from "../realtime-hub.js";
import type { HubStore } from "./hub-store.js";
import type { HubLocalNodeMeta, HubNodeSummary, HubStatusResponse } from "./types.js";

const HANDSHAKE_TIMEOUT_MS = 10_000;
const TELEMETRY_PERSIST_INTERVAL_MS = 15_000;
const BROADCAST_THROTTLE_MS = 1_000;

export interface TunnelBrokerOptions {
  hubStore: HubStore;
  realtimeHub: RealtimeHub;
  localNodeEnabled: boolean;
  getLocalTelemetry?: () => Promise<NodeTelemetry> | NodeTelemetry;
  getLocalMeta?: () => HubLocalNodeMeta;
  logger?: FastifyBaseLogger;
}

interface LiveConnectionEntry {
  mux: TunnelMux;
  socket: TunnelSocketLike;
  telemetry: NodeTelemetry | null;
  connectedAt: number;
  lastTelemetryPersistedAt: number;
}

function parseBearerCredentials(authHeader: unknown): { nodeId: string; secret: string } | null {
  if (typeof authHeader !== "string") return null;
  const trimmed = authHeader.trim();
  if (!trimmed.toLowerCase().startsWith("bearer ")) return null;
  const token = trimmed.slice(7).trim();
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx >= token.length - 1) return null;
  return {
    nodeId: token.slice(0, dotIdx).trim(),
    secret: token.slice(dotIdx + 1).trim()
  };
}

function extractClientIp(request?: FastifyRequest): string | null {
  const ip = request?.ip?.trim();
  return ip ? ip.slice(0, 128) : null;
}

export class TunnelBroker {
  private readonly hubStore: HubStore;
  private readonly realtimeHub: RealtimeHub;
  readonly localNodeEnabled: boolean;
  private readonly getLocalTelemetry: (() => Promise<NodeTelemetry> | NodeTelemetry) | undefined;
  private readonly getLocalMeta: (() => HubLocalNodeMeta) | undefined;
  private readonly logger: FastifyBaseLogger | undefined;

  private readonly startedAt = Date.now();
  private readonly connections = new Map<string, LiveConnectionEntry>();
  private readonly pendingHandshakeTimers = new Set<ReturnType<typeof setTimeout>>();

  private closed = false;
  private lastBroadcastAt = 0;
  private broadcastTimer: ReturnType<typeof setTimeout> | null = null;
  private broadcastInFlight = false;
  private broadcastPending = false;

  constructor(options: TunnelBrokerOptions) {
    this.hubStore = options.hubStore;
    this.realtimeHub = options.realtimeHub;
    this.localNodeEnabled = options.localNodeEnabled;
    this.getLocalTelemetry = options.getLocalTelemetry;
    this.getLocalMeta = options.getLocalMeta;
    this.logger = options.logger;
  }

  handleIncomingConnection(socket: TunnelSocketLike, request?: FastifyRequest): void {
    if (this.closed) {
      try {
        socket.close(1001, "Hub shutting down");
      } catch {
        // ignore
      }
      return;
    }

    const mux = new TunnelMux(socket, { side: "hub" });
    const bearerFallback = parseBearerCredentials(request?.headers?.authorization);
    const clientIp = extractClientIp(request);

    let authenticatedNodeId: string | null = null;
    let activeEntry: LiveConnectionEntry | null = null;
    let handshakeDone = false;

    const handshakeTimer = setTimeout(() => {
      this.pendingHandshakeTimers.delete(handshakeTimer);
      if (!handshakeDone && !mux.isClosed) {
        this.logger?.warn({ ip: clientIp }, "hub tunnel handshake timed out");
        try {
          mux.sendControl({
            type: "hello_ack",
            ok: false,
            code: "handshake_timeout",
            reason: "handshake_timeout",
            error: "Handshake timed out"
          });
        } catch {
          // ignore
        }
        mux.close(4001, "Handshake timeout");
      }
    }, HANDSHAKE_TIMEOUT_MS);
    this.pendingHandshakeTimers.add(handshakeTimer);

    const clearHandshakeTimer = () => {
      clearTimeout(handshakeTimer);
      this.pendingHandshakeTimers.delete(handshakeTimer);
    };

    mux.onControl((msg: ControlMessage) => {
      if (this.closed) return;

      if (!handshakeDone) {
        if (msg.type !== "hello") {
          handshakeDone = true;
          clearHandshakeTimer();
          try {
            mux.sendControl({
              type: "hello_ack",
              ok: false,
              code: "protocol_error",
              reason: "protocol_error",
              error: "Expected hello control message"
            });
          } catch {
            // ignore
          }
          mux.close(4001, "Expected hello");
          return;
        }

        handshakeDone = true;
        clearHandshakeTimer();

        const nodeId = msg.nodeId?.trim() || bearerFallback?.nodeId || "";
        const secret = msg.secret?.trim() || bearerFallback?.secret || "";

        const verified = this.hubStore.verifyNodeCredentials(nodeId, secret);
        if (!verified.ok) {
          const code = verified.reason === "disabled" ? "disabled" : "auth_failed";
          const wsCode = verified.reason === "disabled" ? 4003 : 4001;
          const error =
            verified.reason === "disabled" ? "Node is disabled" : "Invalid node credentials";
          this.logger?.warn({ nodeId, reason: verified.reason, ip: clientIp }, "hub tunnel auth rejected");
          try {
            mux.sendControl({
              type: "hello_ack",
              ok: false,
              code,
              reason: code,
              error
            });
          } catch {
            // ignore
          }
          mux.close(wsCode, error);
          return;
        }

        const now = Date.now();
        const initialTelemetry = msg.telemetry ?? null;
        const entry: LiveConnectionEntry = {
          mux,
          socket,
          telemetry: initialTelemetry,
          connectedAt: now,
          lastTelemetryPersistedAt: initialTelemetry ? now : 0
        };

        const existing = this.connections.get(nodeId);
        // Set new entry before closing the replaced mux so its close handler does not evict us.
        this.connections.set(nodeId, entry);
        authenticatedNodeId = nodeId;
        activeEntry = entry;

        if (existing && existing.mux !== mux) {
          this.logger?.info({ nodeId }, "replacing existing node tunnel connection");
          try {
            existing.mux.sendControl({
              type: "kick",
              reason: "replaced_by_new_connection",
              code: "replaced_by_new_connection"
            });
          } catch {
            // ignore
          }
          existing.mux.close(1000, "Replaced by new connection");
        }

        this.hubStore.recordNodeConnected(nodeId, {
          ...(initialTelemetry?.platform !== undefined ? { platform: initialTelemetry.platform } : {}),
          ...(initialTelemetry?.arch !== undefined ? { arch: initialTelemetry.arch } : {}),
          ...(initialTelemetry?.version !== undefined ? { agentVersion: initialTelemetry.version } : {}),
          ...(initialTelemetry?.capabilities !== undefined
            ? { capabilities: { ...initialTelemetry.capabilities } }
            : {}),
          ip: clientIp
        });

        if (initialTelemetry) {
          this.hubStore.recordNodeTelemetry(
            nodeId,
            initialTelemetry as unknown as Record<string, unknown>
          );
        }

        try {
          mux.sendControl({
            type: "hello_ack",
            ok: true,
            protocolVersion: TUNNEL_PROTOCOL_VERSION,
            nodeId,
            serverTime: Date.now()
          });
        } catch (err) {
          this.logger?.warn({ err, nodeId }, "failed to send hello_ack");
          mux.close(1011, "Failed to send hello_ack");
          return;
        }

        this.logger?.info({ nodeId, ip: clientIp }, "hub tunnel connected");
        this.broadcastNodesChanged();
        return;
      }

      // Post-authentication control messages
      if (!authenticatedNodeId || !activeEntry) return;

      if (msg.type === "ping") {
        try {
          mux.sendControl({
            type: "pong",
            ts: msg.ts,
            ...(msg.seq !== undefined ? { seq: msg.seq } : {})
          });
        } catch {
          // ignore
        }
        return;
      }

      if (msg.type === "telemetry") {
        activeEntry.telemetry = msg.telemetry;
        const now = Date.now();
        if (now - activeEntry.lastTelemetryPersistedAt >= TELEMETRY_PERSIST_INTERVAL_MS) {
          activeEntry.lastTelemetryPersistedAt = now;
          try {
            this.hubStore.recordNodeTelemetry(
              authenticatedNodeId,
              msg.telemetry as unknown as Record<string, unknown>
            );
          } catch (err) {
            this.logger?.warn({ err, nodeId: authenticatedNodeId }, "failed to persist node telemetry");
          }
        }
        this.broadcastNodesChanged();
      }
    });

    mux.onClose(() => {
      clearHandshakeTimer();
      if (authenticatedNodeId && activeEntry) {
        const current = this.connections.get(authenticatedNodeId);
        if (current === activeEntry) {
          this.connections.delete(authenticatedNodeId);
          this.logger?.info({ nodeId: authenticatedNodeId }, "hub tunnel disconnected");
          this.broadcastNodesChanged();
        }
      }
    });
  }

  getMux(nodeId: string): TunnelMux | null {
    const entry = this.connections.get(nodeId);
    if (!entry || entry.mux.isClosed) return null;
    return entry.mux;
  }

  isOnline(nodeId: string): boolean {
    if (nodeId === "local") return this.localNodeEnabled;
    const entry = this.connections.get(nodeId);
    return Boolean(entry && !entry.mux.isClosed);
  }

  disconnectNode(nodeId: string, reason = "Disconnected by hub", code = 1000): void {
    const entry = this.connections.get(nodeId);
    if (!entry) return;
    this.connections.delete(nodeId);
    const kickCode = code === 4003 ? "disabled" : code === 4001 ? "auth_failed" : "kicked";
    try {
      entry.mux.sendControl({
        type: "kick",
        reason,
        code: kickCode
      });
    } catch {
      // ignore
    }
    entry.mux.close(code, reason.slice(0, 120));
    this.broadcastNodesChanged();
  }

  async listNodeSummaries(): Promise<HubNodeSummary[]> {
    const summaries: HubNodeSummary[] = [];

    if (this.localNodeEnabled) {
      let localTelemetry: NodeTelemetry | null = null;
      if (this.getLocalTelemetry) {
        try {
          localTelemetry = await this.getLocalTelemetry();
        } catch (err) {
          this.logger?.warn({ err }, "failed to collect local node telemetry");
        }
      }
      const meta: HubLocalNodeMeta = this.getLocalMeta
        ? this.getLocalMeta()
        : { name: "本机", tags: [], color: null, icon: null };
      const now = Date.now();
      summaries.push({
        id: "local",
        name: meta.name || "本机",
        isLocal: true,
        online: true,
        enabled: true,
        tags: meta.tags ?? [],
        color: meta.color ?? null,
        icon: meta.icon ?? null,
        platform: localTelemetry?.platform ?? process.platform,
        arch: localTelemetry?.arch ?? process.arch,
        agentVersion: localTelemetry?.version ?? currentAppVersion(),
        capabilities: (localTelemetry?.capabilities ?? {}) as Record<string, unknown>,
        telemetry: localTelemetry,
        lastConnectedAt: this.startedAt,
        lastSeenAt: now,
        lastIp: "127.0.0.1",
        sortOrder: -1,
        createdAt: this.startedAt,
        updatedAt: now
      });
    }

    const remoteNodes = this.hubStore.listNodes();
    for (const node of remoteNodes) {
      const live = this.connections.get(node.id);
      const online = Boolean(live && !live.mux.isClosed);
      const telemetry =
        live?.telemetry ??
        (node.lastTelemetry ? (node.lastTelemetry as unknown as NodeTelemetry) : null);
      summaries.push({
        id: node.id,
        name: node.name,
        isLocal: false,
        online,
        enabled: node.enabled,
        tags: node.tags,
        color: node.color,
        icon: node.icon,
        platform: telemetry?.platform ?? node.platform,
        arch: telemetry?.arch ?? node.arch,
        agentVersion: telemetry?.version ?? node.agentVersion,
        capabilities: telemetry?.capabilities
          ? { ...node.capabilities, ...telemetry.capabilities }
          : node.capabilities,
        telemetry,
        lastConnectedAt: live?.connectedAt ?? node.lastConnectedAt,
        lastSeenAt: telemetry?.timestamp ?? node.lastSeenAt,
        lastIp: node.lastIp,
        sortOrder: node.sortOrder,
        createdAt: node.createdAt,
        updatedAt: node.updatedAt
      });
    }

    return summaries;
  }

  async getStatus(): Promise<HubStatusResponse> {
    const remoteRecords = this.hubStore.listNodes();
    const remoteNodes = remoteRecords.length;
    let onlineNodes = this.localNodeEnabled ? 1 : 0;
    for (const rec of remoteRecords) {
      if (this.isOnline(rec.id)) {
        onlineNodes += 1;
      }
    }
    const totalNodes = remoteNodes + (this.localNodeEnabled ? 1 : 0);
    // Explicit hub deployments should expose onboarding before the first enrollment.
    const mode: "standalone" | "hub" =
      process.env.CODEX_OMNI_HUB === "true" || remoteNodes > 0 || !this.localNodeEnabled
        ? "hub"
        : "standalone";
    return {
      hubEnabled: true,
      localNodeEnabled: this.localNodeEnabled,
      mode,
      onlineNodes,
      totalNodes,
      remoteNodes
    };
  }

  broadcastNodesChanged(): void {
    if (this.closed) return;
    const elapsed = Date.now() - this.lastBroadcastAt;
    if (elapsed >= BROADCAST_THROTTLE_MS && !this.broadcastInFlight) {
      void this.flushBroadcast();
      return;
    }
    this.broadcastPending = true;
    if (!this.broadcastTimer) {
      const waitMs = Math.max(50, BROADCAST_THROTTLE_MS - elapsed);
      this.broadcastTimer = setTimeout(() => {
        this.broadcastTimer = null;
        if (!this.closed && this.broadcastPending) {
          this.broadcastPending = false;
          void this.flushBroadcast();
        }
      }, waitMs);
    }
  }

  private async flushBroadcast(): Promise<void> {
    if (this.closed || this.broadcastInFlight) return;
    this.broadcastInFlight = true;
    this.lastBroadcastAt = Date.now();
    try {
      const nodes = await this.listNodeSummaries();
      if (!this.closed) {
        this.realtimeHub.broadcastGlobal({
          type: "hub.nodes.changed",
          payload: { nodes }
        });
      }
    } catch (err) {
      this.logger?.warn({ err }, "failed to broadcast hub.nodes.changed");
    } finally {
      this.broadcastInFlight = false;
      if (!this.closed && this.broadcastPending && !this.broadcastTimer) {
        this.broadcastPending = false;
        this.broadcastTimer = setTimeout(() => {
          this.broadcastTimer = null;
          if (!this.closed) {
            void this.flushBroadcast();
          }
        }, BROADCAST_THROTTLE_MS);
      }
    }
  }

  closeAll(): void {
    if (this.closed) return;
    this.closed = true;

    if (this.broadcastTimer) {
      clearTimeout(this.broadcastTimer);
      this.broadcastTimer = null;
    }
    for (const timer of this.pendingHandshakeTimers) {
      clearTimeout(timer);
    }
    this.pendingHandshakeTimers.clear();

    const entries = [...this.connections.values()];
    this.connections.clear();
    for (const entry of entries) {
      try {
        entry.mux.close(1001, "Hub shutting down");
      } catch {
        // ignore
      }
    }
  }
}
