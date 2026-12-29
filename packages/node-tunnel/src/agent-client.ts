import WebSocket from "ws";
import { createLocalHttpHandler, createLocalWsHandler, type LocalTarget } from "./local-bridge.js";
import { TunnelMux } from "./mux.js";
import {
  TUNNEL_PROTOCOL_VERSION,
  type ControlMessage,
  type NodeTelemetry
} from "./protocol.js";

export type TunnelAgentStatus =
  | "connecting"
  | "connected"
  | "reconnecting"
  | "stopped"
  | "auth_failed";

export interface TunnelLogger {
  info: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
}

export interface TunnelAgentClientOptions {
  hubUrl: string;
  nodeId: string;
  nodeSecret: string;
  target: LocalTarget;
  getTelemetry?: () => Promise<NodeTelemetry> | NodeTelemetry;
  telemetryIntervalMs?: number;
  heartbeatIntervalMs?: number;
  heartbeatTimeoutMs?: number;
  helloTimeoutMs?: number;
  onStatusChange?: (status: TunnelAgentStatus, detail?: string) => void;
  logger?: TunnelLogger;
}

const BACKOFF_SCHEDULE_MS = [500, 1000, 2000, 5000, 15000] as const;
const DEFAULT_TELEMETRY_INTERVAL_MS = 5_000;
const DEFAULT_HEARTBEAT_INTERVAL_MS = 15_000;
const DEFAULT_HEARTBEAT_TIMEOUT_MS = 10_000;
const DEFAULT_HELLO_TIMEOUT_MS = 10_000;
const TUNNEL_PATH_SUFFIX = "/api/hub/tunnel";

const NOOP_LOGGER: TunnelLogger = {
  info: () => {},
  warn: () => {},
  error: () => {}
};

function isAuthFailureReason(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.toLowerCase();
  return (
    normalized === "auth_failed" ||
    normalized === "disabled" ||
    normalized === "unauthorized" ||
    normalized === "forbidden" ||
    normalized === "invalid_credentials" ||
    normalized === "node_disabled"
  );
}

export function buildTunnelWsUrl(hubUrl: string): string {
  const url = new URL(hubUrl);
  if (url.protocol === "http:") {
    url.protocol = "ws:";
  } else if (url.protocol === "https:") {
    url.protocol = "wss:";
  } else if (url.protocol !== "ws:" && url.protocol !== "wss:") {
    throw new Error(`Unsupported hubUrl protocol: ${url.protocol}`);
  }

  const trimmedPath = url.pathname.replace(/\/+$/, "");
  if (trimmedPath.endsWith(TUNNEL_PATH_SUFFIX)) {
    url.pathname = trimmedPath;
  } else {
    url.pathname = `${trimmedPath}${TUNNEL_PATH_SUFFIX}`;
  }
  url.hash = "";
  return url.toString();
}

export class TunnelAgentClient {
  private readonly wsUrl: string;
  private readonly nodeId: string;
  private readonly nodeSecret: string;
  private readonly target: LocalTarget;
  private readonly getTelemetry: (() => Promise<NodeTelemetry> | NodeTelemetry) | undefined;
  private readonly telemetryIntervalMs: number;
  private readonly heartbeatIntervalMs: number;
  private readonly heartbeatTimeoutMs: number;
  private readonly helloTimeoutMs: number;
  private readonly onStatusChange:
    | ((status: TunnelAgentStatus, detail?: string) => void)
    | undefined;
  private readonly logger: TunnelLogger;

  private ws: WebSocket | null = null;
  private mux: TunnelMux | null = null;
  private currentStatus: TunnelAgentStatus = "stopped";
  private started = false;
  private stopped = true;
  private authFailed = false;
  private authenticated = false;
  private reconnectAttempt = 0;
  private pingSeq = 0;
  private telemetryInFlight = false;

  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private helloTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatIntervalTimer: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  private telemetryTimer: ReturnType<typeof setInterval> | null = null;

  constructor(options: TunnelAgentClientOptions) {
    this.wsUrl = buildTunnelWsUrl(options.hubUrl);
    this.nodeId = options.nodeId;
    this.nodeSecret = options.nodeSecret;
    this.target = options.target;
    this.getTelemetry = options.getTelemetry;
    this.telemetryIntervalMs = options.telemetryIntervalMs ?? DEFAULT_TELEMETRY_INTERVAL_MS;
    this.heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;
    this.heartbeatTimeoutMs = options.heartbeatTimeoutMs ?? DEFAULT_HEARTBEAT_TIMEOUT_MS;
    this.helloTimeoutMs = options.helloTimeoutMs ?? DEFAULT_HELLO_TIMEOUT_MS;
    this.onStatusChange = options.onStatusChange;
    this.logger = options.logger ?? NOOP_LOGGER;
  }

  get status(): TunnelAgentStatus {
    return this.currentStatus;
  }

  start(): void {
    if (this.started && !this.stopped) return;
    this.started = true;
    this.stopped = false;
    this.authFailed = false;
    this.reconnectAttempt = 0;
    this.connect();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.started = false;
    this.authenticated = false;
    this.clearAllTimers();

    const ws = this.ws;
    const mux = this.mux;
    this.ws = null;
    this.mux = null;

    if (mux && !mux.isClosed) {
      mux.close(1000, "Agent stopped");
    }

    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      await new Promise<void>((resolve) => {
        const forceTimer = setTimeout(() => {
          try {
            ws.terminate();
          } catch {
            // ignore
          }
          resolve();
        }, 1000);
        ws.once("close", () => {
          clearTimeout(forceTimer);
          resolve();
        });
        try {
          if (ws.readyState === WebSocket.CONNECTING) {
            ws.terminate();
          } else {
            ws.close(1000, "Agent stopped");
          }
        } catch {
          clearTimeout(forceTimer);
          resolve();
        }
      });
    }

    this.setStatus("stopped");
  }

  async pushTelemetryNow(): Promise<boolean> {
    if (!this.getTelemetry || !this.authenticated || !this.mux || this.mux.isClosed) {
      return false;
    }
    if (this.telemetryInFlight) return false;
    this.telemetryInFlight = true;
    try {
      const telemetry = await this.getTelemetry();
      if (!this.authenticated || !this.mux || this.mux.isClosed) {
        return false;
      }
      this.mux.sendControl({ type: "telemetry", telemetry });
      return true;
    } catch (err) {
      this.logger.warn("[node-tunnel] failed to collect/send telemetry:", err);
      return false;
    } finally {
      this.telemetryInFlight = false;
    }
  }

  private setStatus(status: TunnelAgentStatus, detail?: string): void {
    if (this.currentStatus === status && detail === undefined) return;
    this.currentStatus = status;
    try {
      this.onStatusChange?.(status, detail);
    } catch {
      // isolate callback errors
    }
  }

  private connect(): void {
    if (this.stopped || this.authFailed) return;

    this.clearConnectionTimers();
    this.authenticated = false;
    this.setStatus(this.reconnectAttempt === 0 ? "connecting" : "reconnecting");

    const ws = new WebSocket(this.wsUrl, {
      headers: {
        Authorization: `Bearer ${this.nodeId}.${this.nodeSecret}`
      }
    });
    this.ws = ws;

    ws.on("unexpected-response", (_req, res) => {
      if (this.ws !== ws) return;
      const statusCode = res.statusCode ?? 0;
      res.resume();
      if (statusCode === 401 || statusCode === 403) {
        this.authFailed = true;
        this.logger.error(`[node-tunnel] hub rejected authentication (HTTP ${statusCode})`);
        this.setStatus("auth_failed", `HTTP ${statusCode}`);
      } else {
        this.logger.warn(`[node-tunnel] unexpected hub handshake response: HTTP ${statusCode}`);
      }
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    });

    ws.on("open", () => {
      if (this.ws !== ws || this.stopped) {
        try {
          ws.close(1000, "Stale connection");
        } catch {
          // ignore
        }
        return;
      }
      void this.onSocketOpen(ws);
    });

    ws.on("error", (err) => {
      if (this.ws !== ws) return;
      if (!this.stopped) {
        this.logger.warn(`[node-tunnel] socket error: ${err.message}`);
      }
    });

    ws.on("close", (code, reasonBuf) => {
      if (this.ws !== ws) return;
      const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString("utf8") : "";
      this.ws = null;
      this.mux = null;
      this.authenticated = false;
      this.clearConnectionTimers();

      if (this.stopped) return;

      if (code === 4001 || code === 4003) {
        this.authFailed = true;
        const detail = reason || `WebSocket closed (${code})`;
        this.logger.error(`[node-tunnel] authentication failed (${code}): ${detail}`);
        this.setStatus("auth_failed", detail);
        return;
      }

      if (this.authFailed) return;

      this.scheduleReconnect(reason || `Connection closed (${code})`);
    });
  }

  private async onSocketOpen(ws: WebSocket): Promise<void> {
    const mux = new TunnelMux(ws, { side: "agent" });
    this.mux = mux;

    mux.onControl((msg) => {
      this.handleControlMessage(ws, mux, msg);
    });

    let initialTelemetry: NodeTelemetry | undefined;
    if (this.getTelemetry) {
      try {
        initialTelemetry = await this.getTelemetry();
      } catch (err) {
        this.logger.warn("[node-tunnel] failed to collect initial telemetry:", err);
      }
    }

    if (this.ws !== ws || this.stopped || mux.isClosed) {
      return;
    }

    try {
      mux.sendControl({
        type: "hello",
        nodeId: this.nodeId,
        secret: this.nodeSecret,
        protocolVersion: TUNNEL_PROTOCOL_VERSION,
        ...(initialTelemetry ? { telemetry: initialTelemetry } : {})
      });
    } catch (err) {
      this.logger.warn("[node-tunnel] failed to send hello:", err);
      try {
        ws.terminate();
      } catch {
        // ignore
      }
      return;
    }

    if (this.helloTimeoutMs > 0) {
      this.helloTimer = setTimeout(() => {
        if (this.ws === ws && !this.authenticated) {
          this.logger.warn("[node-tunnel] hello_ack timed out; terminating socket");
          try {
            ws.terminate();
          } catch {
            // ignore
          }
        }
      }, this.helloTimeoutMs);
    }
  }

  private handleControlMessage(ws: WebSocket, mux: TunnelMux, msg: ControlMessage): void {
    if (this.ws !== ws) return;

    switch (msg.type) {
      case "hello_ack": {
        if (this.helloTimer) {
          clearTimeout(this.helloTimer);
          this.helloTimer = null;
        }
        if (msg.ok) {
          this.authenticated = true;
          this.reconnectAttempt = 0;
          mux.setHttpHandler(createLocalHttpHandler(this.target));
          mux.setWsHandler(createLocalWsHandler(this.target));
          this.startHeartbeat(ws, mux);
          this.startTelemetryLoop();
          this.logger.info(`[node-tunnel] connected to hub as node ${this.nodeId}`);
          this.setStatus("connected");
        } else {
          const detail = msg.reason ?? msg.error ?? msg.code ?? "hello_ack rejected";
          if (
            isAuthFailureReason(msg.reason) ||
            isAuthFailureReason(msg.code) ||
            isAuthFailureReason(msg.error)
          ) {
            this.authFailed = true;
            this.logger.error(`[node-tunnel] hello_ack auth failure: ${detail}`);
            this.setStatus("auth_failed", detail);
          } else {
            this.logger.warn(`[node-tunnel] hello_ack rejected: ${detail}`);
          }
          try {
            ws.close(1008, detail.slice(0, 120));
          } catch {
            // ignore
          }
        }
        break;
      }

      case "pong": {
        if (this.heartbeatTimeoutTimer) {
          clearTimeout(this.heartbeatTimeoutTimer);
          this.heartbeatTimeoutTimer = null;
        }
        break;
      }

      case "ping": {
        if (!mux.isClosed) {
          try {
            mux.sendControl({
              type: "pong",
              ts: msg.ts,
              ...(msg.seq !== undefined ? { seq: msg.seq } : {})
            });
          } catch {
            // ignore
          }
        }
        break;
      }

      case "kick": {
        const detail = msg.reason ?? msg.code ?? "kicked by hub";
        this.logger.warn(`[node-tunnel] kicked by hub: ${detail}`);
        if (isAuthFailureReason(msg.reason) || isAuthFailureReason(msg.code)) {
          this.authFailed = true;
          this.setStatus("auth_failed", detail);
        }
        try {
          ws.close(1000, detail.slice(0, 120));
        } catch {
          // ignore
        }
        break;
      }

      case "error": {
        this.logger.warn(`[node-tunnel] hub control error (${msg.code ?? "UNKNOWN"}): ${msg.message}`);
        break;
      }

      case "hello":
      case "telemetry":
        break;
    }
  }

  private startHeartbeat(ws: WebSocket, mux: TunnelMux): void {
    if (this.heartbeatIntervalMs <= 0) return;

    this.heartbeatIntervalTimer = setInterval(() => {
      if (this.ws !== ws || !this.authenticated || mux.isClosed) return;

      try {
        this.pingSeq += 1;
        mux.sendControl({ type: "ping", ts: Date.now(), seq: this.pingSeq });
      } catch {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        return;
      }

      if (!this.heartbeatTimeoutTimer) {
        this.heartbeatTimeoutTimer = setTimeout(() => {
          this.heartbeatTimeoutTimer = null;
          if (this.ws === ws) {
            this.logger.warn("[node-tunnel] heartbeat pong timeout; terminating stale tunnel");
            try {
              ws.terminate();
            } catch {
              // ignore
            }
          }
        }, this.heartbeatTimeoutMs);
      }
    }, this.heartbeatIntervalMs);
  }

  private startTelemetryLoop(): void {
    if (!this.getTelemetry || this.telemetryIntervalMs <= 0) return;
    this.telemetryTimer = setInterval(() => {
      void this.pushTelemetryNow();
    }, this.telemetryIntervalMs);
  }

  private scheduleReconnect(detail: string): void {
    if (this.stopped || this.authFailed) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const idx = Math.min(this.reconnectAttempt, BACKOFF_SCHEDULE_MS.length - 1);
    const baseDelay = BACKOFF_SCHEDULE_MS[idx] ?? 15000;
    const jitterMultiplier = 1 + Math.random() * 0.2;
    const delayMs = Math.round(baseDelay * jitterMultiplier);
    this.reconnectAttempt += 1;

    this.logger.info(`[node-tunnel] reconnecting in ${delayMs}ms (${detail})`);
    this.setStatus("reconnecting", detail);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delayMs);
  }

  private clearConnectionTimers(): void {
    if (this.helloTimer) {
      clearTimeout(this.helloTimer);
      this.helloTimer = null;
    }
    if (this.heartbeatIntervalTimer) {
      clearInterval(this.heartbeatIntervalTimer);
      this.heartbeatIntervalTimer = null;
    }
    if (this.heartbeatTimeoutTimer) {
      clearTimeout(this.heartbeatTimeoutTimer);
      this.heartbeatTimeoutTimer = null;
    }
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
  }

  private clearAllTimers(): void {
    this.clearConnectionTimers();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }
}
