export const TUNNEL_PROTOCOL_VERSION = 1;

export const FRAME_HEADER_BYTES = 10;
export const MAX_FRAME_PAYLOAD_BYTES = 4 * 1024 * 1024;
export const DEFAULT_STREAM_WINDOW = 256 * 1024;
export const WINDOW_ACK_THRESHOLD = 64 * 1024;
export const CHUNK_SIZE = 32 * 1024;

export const WS_FLAG_BINARY = 1;

export const FrameType = {
  CONTROL: 1,
  HTTP_REQ_HEAD: 2,
  HTTP_RES_HEAD: 3,
  STREAM_DATA: 4,
  STREAM_END: 5,
  STREAM_RST: 6,
  WS_OPEN: 7,
  WS_OPEN_ACK: 8,
  WS_FRAME: 9,
  WS_CLOSE: 10,
  WINDOW_UPDATE: 11
} as const;

export type FrameType = (typeof FrameType)[keyof typeof FrameType];

const MIN_FRAME_TYPE = FrameType.CONTROL;
const MAX_FRAME_TYPE = FrameType.WINDOW_UPDATE;

export interface TunnelFrame {
  streamId: number;
  type: FrameType;
  flags: number;
  payload: Buffer;
}

export interface EncodeFrameInput {
  streamId: number;
  type: FrameType;
  flags?: number;
  payload?: Uint8Array | Buffer;
}

export interface NodeCapabilities {
  codex?: boolean;
  claude?: boolean;
  desktop?: boolean;
  serverPlugins?: boolean;
}

export interface NodeTelemetryHighlightApproval {
  id: string;
  projectId: string;
  projectName: string;
  sessionId: string;
  sessionTitle: string;
  tool: string;
}

export interface NodeTelemetryHighlightSession {
  projectId: string;
  projectName: string;
  sessionId: string;
  title: string;
  clientType: string;
}

export interface NodeTelemetry {
  timestamp: number;
  version?: string;
  platform?: string;
  arch?: string;
  capabilities?: NodeCapabilities;
  cpuPercent?: number;
  memUsedBytes?: number;
  memTotalBytes?: number;
  diskFreeBytes?: number;
  diskTotalBytes?: number;
  projects: number;
  activeRuns: number;
  pendingApprovals: number;
  activeTerminals: number;
  desktopRunning: boolean;
  highlights?: {
    pendingApprovals: NodeTelemetryHighlightApproval[];
    activeSessions: NodeTelemetryHighlightSession[];
  };
}

export type ControlMessage =
  | {
      type: "hello";
      nodeId: string;
      secret: string;
      protocolVersion: number;
      telemetry?: NodeTelemetry;
    }
  | {
      type: "hello_ack";
      ok: boolean;
      protocolVersion?: number;
      nodeId?: string;
      reason?: string;
      error?: string;
      code?: string;
      serverTime?: number;
    }
  | {
      type: "ping";
      ts: number;
      seq?: number;
    }
  | {
      type: "pong";
      ts: number;
      seq?: number;
    }
  | {
      type: "telemetry";
      telemetry: NodeTelemetry;
    }
  | {
      type: "error";
      code?: string;
      message: string;
    }
  | {
      type: "kick";
      reason?: string;
      code?: string;
    };

export type HttpHeaders = Record<string, string | string[]>;

export interface HttpRequestHead {
  method: string;
  path: string;
  headers: HttpHeaders;
}

export interface HttpResponseHead {
  statusCode: number;
  statusMessage: string;
  headers: HttpHeaders;
}

export interface WsOpenPayload {
  path: string;
  headers: HttpHeaders;
  protocols?: string[];
}

export interface WsOpenAckPayload {
  ok: boolean;
  statusCode?: number;
  protocol?: string;
  error?: string;
}

export interface WsClosePayload {
  code?: number;
  reason?: string;
}

export interface StreamRstPayload {
  code?: string;
  message?: string;
}

const EMPTY_BUFFER = Buffer.alloc(0);

export function isValidFrameType(value: number): value is FrameType {
  return Number.isInteger(value) && value >= MIN_FRAME_TYPE && value <= MAX_FRAME_TYPE;
}

export function encodeFrame(frame: EncodeFrameInput): Buffer {
  const { streamId, type } = frame;
  const flags = frame.flags ?? 0;
  const payload = frame.payload ?? EMPTY_BUFFER;

  if (!Number.isInteger(streamId) || streamId < 0 || streamId > 0xffffffff) {
    throw new RangeError(`Invalid tunnel streamId: ${streamId}`);
  }
  if (!isValidFrameType(type)) {
    throw new RangeError(`Invalid tunnel frame type: ${type}`);
  }
  if (!Number.isInteger(flags) || flags < 0 || flags > 0xff) {
    throw new RangeError(`Invalid tunnel frame flags: ${flags}`);
  }
  const payloadLength = payload.byteLength;
  if (payloadLength > MAX_FRAME_PAYLOAD_BYTES) {
    throw new RangeError(
      `Tunnel frame payload (${payloadLength} bytes) exceeds maximum (${MAX_FRAME_PAYLOAD_BYTES} bytes)`
    );
  }

  const out = Buffer.allocUnsafe(FRAME_HEADER_BYTES + payloadLength);
  out.writeUInt32BE(streamId, 0);
  out.writeUInt8(type, 4);
  out.writeUInt8(flags, 5);
  out.writeUInt32BE(payloadLength, 6);
  if (payloadLength > 0) {
    if (Buffer.isBuffer(payload)) {
      payload.copy(out, FRAME_HEADER_BYTES);
    } else {
      out.set(payload, FRAME_HEADER_BYTES);
    }
  }
  return out;
}

export function decodeFrame(raw: Uint8Array): TunnelFrame {
  const buf = Buffer.isBuffer(raw)
    ? raw
    : Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);

  if (buf.byteLength < FRAME_HEADER_BYTES) {
    throw new RangeError(
      `Truncated tunnel frame header: expected at least ${FRAME_HEADER_BYTES} bytes, got ${buf.byteLength}`
    );
  }

  const streamId = buf.readUInt32BE(0);
  const type = buf.readUInt8(4);
  const flags = buf.readUInt8(5);
  const length = buf.readUInt32BE(6);

  if (!isValidFrameType(type)) {
    throw new RangeError(`Unknown tunnel frame type: ${type}`);
  }
  if (length > MAX_FRAME_PAYLOAD_BYTES) {
    throw new RangeError(
      `Tunnel frame declared payload (${length} bytes) exceeds maximum (${MAX_FRAME_PAYLOAD_BYTES} bytes)`
    );
  }
  const expectedTotal = FRAME_HEADER_BYTES + length;
  if (buf.byteLength !== expectedTotal) {
    throw new RangeError(
      `Tunnel frame length mismatch: header declares ${length} payload bytes (${expectedTotal} total), got ${buf.byteLength}`
    );
  }

  return {
    streamId,
    type,
    flags,
    payload: length === 0 ? EMPTY_BUFFER : buf.subarray(FRAME_HEADER_BYTES)
  };
}

export function encodeJsonPayload(value: unknown): Buffer {
  return Buffer.from(JSON.stringify(value), "utf8");
}

export function decodeJsonPayload<T>(payload: Buffer): T {
  if (payload.byteLength === 0) {
    throw new SyntaxError("Empty JSON frame payload");
  }
  return JSON.parse(payload.toString("utf8")) as T;
}

export function encodeWindowUpdate(delta: number): Buffer {
  if (!Number.isInteger(delta) || delta <= 0 || delta > 0xffffffff) {
    throw new RangeError(`Invalid WINDOW_UPDATE delta: ${delta}`);
  }
  const buf = Buffer.allocUnsafe(4);
  buf.writeUInt32BE(delta, 0);
  return buf;
}

export function decodeWindowUpdate(payload: Buffer): number {
  if (payload.byteLength !== 4) {
    throw new RangeError(
      `Invalid WINDOW_UPDATE payload length: expected 4 bytes, got ${payload.byteLength}`
    );
  }
  const delta = payload.readUInt32BE(0);
  if (delta <= 0) {
    throw new RangeError(`Invalid WINDOW_UPDATE delta: ${delta}`);
  }
  return delta;
}
