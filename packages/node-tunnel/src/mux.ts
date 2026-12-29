import { Readable } from "node:stream";
import {
  CHUNK_SIZE,
  DEFAULT_STREAM_WINDOW,
  FrameType,
  MAX_FRAME_PAYLOAD_BYTES,
  WINDOW_ACK_THRESHOLD,
  WS_FLAG_BINARY,
  decodeFrame,
  decodeJsonPayload,
  decodeWindowUpdate,
  encodeFrame,
  encodeJsonPayload,
  encodeWindowUpdate,
  type ControlMessage,
  type EncodeFrameInput,
  type HttpHeaders,
  type HttpRequestHead,
  type HttpResponseHead,
  type StreamRstPayload,
  type TunnelFrame,
  type WsClosePayload,
  type WsOpenAckPayload,
  type WsOpenPayload
} from "./protocol.js";

const WS_READY_STATE_OPEN = 1;
const DEFAULT_HEAD_TIMEOUT_MS = 60_000;
const DEFAULT_WS_OPEN_TIMEOUT_MS = 15_000;

export interface TunnelSocketLike {
  readonly readyState: number;
  readonly bufferedAmount?: number;
  send(data: Uint8Array | Buffer): void;
  close(code?: number, reason?: string): void;
  on(event: "message", cb: (data: Buffer | ArrayBuffer | Buffer[]) => void): unknown;
  on(event: "close", cb: (code: number, reason: Buffer) => void): unknown;
  on(event: "error", cb: (err: Error) => void): unknown;
}

export type TunnelMuxSide = "hub" | "agent";

export interface TunnelMuxOptions {
  side: TunnelMuxSide;
  initialWindow?: number;
  windowAckThreshold?: number;
  chunkSize?: number;
  defaultHeadTimeoutMs?: number;
  defaultWsOpenTimeoutMs?: number;
}

export interface TunnelHttpRequestOptions {
  method: string;
  path: string;
  headers: HttpHeaders;
  body?: Buffer | Uint8Array | Readable | AsyncIterable<Uint8Array | Buffer> | null;
  signal?: AbortSignal;
  headTimeoutMs?: number;
}

export interface TunnelHttpResponse {
  statusCode: number;
  statusMessage: string;
  headers: HttpHeaders;
  body: Readable;
  cancel: (reason?: string) => void;
}

export interface TunnelHttpIncoming {
  readonly streamId: number;
  readonly head: HttpRequestHead;
  readonly body: Readable;
  readonly aborted: boolean;
  onAbort(cb: (reason: Error) => void): () => void;
  sendHead(head: HttpResponseHead): void;
  writeData(chunk: Buffer | Uint8Array): Promise<void>;
  end(): void;
  reset(message?: string, code?: string): void;
}

export type TunnelHttpHandler = (req: TunnelHttpIncoming) => void | Promise<void>;

export interface TunnelWsOpenOptions {
  path: string;
  headers: HttpHeaders;
  protocols?: string[];
  timeoutMs?: number;
}

export interface TunnelWsHandle {
  readonly streamId: number;
  readonly protocol: string | undefined;
  readonly closed: boolean;
  send(data: Buffer | Uint8Array | string, isBinary: boolean): void;
  close(code?: number, reason?: string): void;
  onMessage(cb: (data: Buffer, isBinary: boolean) => void): () => void;
  onClose(cb: (code: number, reason: string) => void): () => void;
}

export interface TunnelWsIncoming {
  readonly streamId: number;
  readonly path: string;
  readonly headers: HttpHeaders;
  readonly protocols?: string[];
  readonly closed: boolean;
  accept(protocol?: string): void;
  reject(statusCode?: number, error?: string): void;
  send(data: Buffer | Uint8Array | string, isBinary: boolean): void;
  close(code?: number, reason?: string): void;
  onMessage(cb: (data: Buffer, isBinary: boolean) => void): () => void;
  onClose(cb: (code: number, reason: string) => void): () => void;
}

export type TunnelWsHandler = (ws: TunnelWsIncoming) => void | Promise<void>;

export class TunnelStreamError extends Error {
  readonly code: string;

  constructor(message: string, code = "STREAM_RESET") {
    super(message);
    this.name = "TunnelStreamError";
    this.code = code;
  }
}

export class TunnelWsOpenError extends Error {
  readonly statusCode: number | undefined;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "TunnelWsOpenError";
    this.statusCode = statusCode;
  }
}

export function rawDataToBuffer(data: Buffer | ArrayBuffer | Uint8Array | Buffer[]): Buffer {
  if (Buffer.isBuffer(data)) {
    return data;
  }
  if (Array.isArray(data)) {
    return Buffer.concat(data);
  }
  if (data instanceof ArrayBuffer) {
    return Buffer.from(data);
  }
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  throw new TypeError("Unsupported WebSocket raw data type");
}

function toBuffer(chunk: Buffer | Uint8Array | string): Buffer {
  if (Buffer.isBuffer(chunk)) return chunk;
  if (typeof chunk === "string") return Buffer.from(chunk, "utf8");
  return Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
}

function createAbortError(reason: unknown): Error {
  if (reason instanceof Error) return reason;
  const msg = typeof reason === "string" && reason.length > 0 ? reason : "Request aborted";
  return new TunnelStreamError(msg, "ABORTED");
}

interface SendWindowWaiter {
  resolve: () => void;
  reject: (err: Error) => void;
}

class SendFlowControl {
  window: number;
  closed = false;
  closeError: Error | null = null;
  private waiters: SendWindowWaiter[] = [];

  constructor(initialWindow: number) {
    this.window = initialWindow;
  }

  addCredits(delta: number): void {
    if (this.closed) return;
    this.window += delta;
    if (this.window > 0 && this.waiters.length > 0) {
      const toWake = this.waiters;
      this.waiters = [];
      for (const waiter of toWake) {
        waiter.resolve();
      }
    }
  }

  waitForCredits(): Promise<void> {
    if (this.closed) {
      return Promise.reject(this.closeError ?? new TunnelStreamError("Stream closed", "CLOSED"));
    }
    if (this.window > 0) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      this.waiters.push({ resolve, reject });
    });
  }

  fail(err: Error): void {
    if (this.closed) return;
    this.closed = true;
    this.closeError = err;
    const toFail = this.waiters;
    this.waiters = [];
    for (const waiter of toFail) {
      waiter.reject(err);
    }
  }
}

class FlowControlledReadable extends Readable {
  private readonly pendingChunks: Buffer[] = [];
  private readonly ackThreshold: number;
  private readonly onConsume: (bytes: number) => void;
  private readonly onLocalCancel: (err: Error | null) => void;
  private canPush = false;
  private remoteEnded = false;
  private remoteAborted = false;
  private eofPushed = false;
  private unackedConsumed = 0;

  constructor(options: {
    highWaterMark: number;
    ackThreshold: number;
    onConsume: (bytes: number) => void;
    onLocalCancel: (err: Error | null) => void;
  }) {
    super({ highWaterMark: options.highWaterMark });
    this.ackThreshold = options.ackThreshold;
    this.onConsume = options.onConsume;
    this.onLocalCancel = options.onLocalCancel;
  }

  enqueueChunk(chunk: Buffer): void {
    if (this.destroyed || this.remoteEnded || this.remoteAborted) return;
    if (chunk.byteLength === 0) return;
    this.pendingChunks.push(chunk);
    this.drain();
  }

  markRemoteEnd(): void {
    if (this.destroyed || this.remoteEnded || this.remoteAborted) return;
    this.remoteEnded = true;
    this.drain();
  }

  abortFromRemote(err: Error): void {
    if (this.remoteAborted) return;
    this.remoteAborted = true;
    this.pendingChunks.length = 0;
    if (!this.destroyed) {
      this.destroy(err);
    }
  }

  override _read(): void {
    this.canPush = true;
    this.drain();
  }

  override _destroy(err: Error | null, callback: (error?: Error | null) => void): void {
    this.pendingChunks.length = 0;
    if (!this.remoteEnded && !this.remoteAborted && !this.eofPushed) {
      this.onLocalCancel(err);
    }
    callback(err);
  }

  private drain(): void {
    if (this.destroyed || this.remoteAborted) return;

    while (this.canPush && this.pendingChunks.length > 0) {
      const chunk = this.pendingChunks.shift();
      if (!chunk) break;
      const keepGoing = this.push(chunk);
      this.unackedConsumed += chunk.byteLength;
      if (this.unackedConsumed >= this.ackThreshold) {
        const delta = this.unackedConsumed;
        this.unackedConsumed = 0;
        this.onConsume(delta);
      }
      if (!keepGoing) {
        this.canPush = false;
        break;
      }
    }

    if (this.remoteEnded && this.pendingChunks.length === 0 && !this.eofPushed) {
      this.eofPushed = true;
      this.push(null);
    }
  }
}

interface OutgoingHttpStream {
  readonly kind: "outgoing";
  readonly streamId: number;
  readonly sendFlow: SendFlowControl;
  readonly recvBody: FlowControlledReadable;
  reqSendDone: boolean;
  resHeadReceived: boolean;
  resRecvDone: boolean;
  closed: boolean;
  headTimer: ReturnType<typeof setTimeout> | null;
  resolveHead: ((res: TunnelHttpResponse) => void) | null;
  rejectHead: ((err: Error) => void) | null;
  cleanupSignal: (() => void) | null;
}

interface IncomingHttpStream {
  readonly kind: "incoming";
  readonly streamId: number;
  readonly sendFlow: SendFlowControl;
  readonly recvBody: FlowControlledReadable;
  reqRecvDone: boolean;
  resHeadSent: boolean;
  resSendDone: boolean;
  aborted: boolean;
  closed: boolean;
  readonly abortListeners: Set<(reason: Error) => void>;
}

type HttpStreamRecord = OutgoingHttpStream | IncomingHttpStream;

interface WsStreamRecord {
  readonly streamId: number;
  readonly direction: "outgoing" | "incoming";
  accepted: boolean;
  closed: boolean;
  protocol: string | undefined;
  closeCode: number;
  closeReason: string;
  openTimer: ReturnType<typeof setTimeout> | null;
  resolveOpen: ((handle: TunnelWsHandle) => void) | null;
  rejectOpen: ((err: Error) => void) | null;
  readonly pendingMessages: Array<{ data: Buffer; isBinary: boolean }>;
  readonly messageListeners: Set<(data: Buffer, isBinary: boolean) => void>;
  readonly closeListeners: Set<(code: number, reason: string) => void>;
}

export class TunnelMux {
  private readonly socket: TunnelSocketLike;
  private readonly side: TunnelMuxSide;
  private readonly initialWindow: number;
  private readonly windowAckThreshold: number;
  private readonly chunkSize: number;
  private readonly defaultHeadTimeoutMs: number;
  private readonly defaultWsOpenTimeoutMs: number;

  private nextStreamId: number;
  private closed = false;

  private httpHandler: TunnelHttpHandler | null = null;
  private wsHandler: TunnelWsHandler | null = null;

  private readonly httpStreams = new Map<number, HttpStreamRecord>();
  private readonly wsStreams = new Map<number, WsStreamRecord>();
  private readonly controlListeners = new Set<(msg: ControlMessage) => void>();
  private readonly closeListeners = new Set<(code: number, reason: string) => void>();

  constructor(socket: TunnelSocketLike, options: TunnelMuxOptions) {
    this.socket = socket;
    this.side = options.side;
    this.initialWindow = options.initialWindow ?? DEFAULT_STREAM_WINDOW;
    this.windowAckThreshold = options.windowAckThreshold ?? WINDOW_ACK_THRESHOLD;
    this.chunkSize = options.chunkSize ?? CHUNK_SIZE;
    this.defaultHeadTimeoutMs = options.defaultHeadTimeoutMs ?? DEFAULT_HEAD_TIMEOUT_MS;
    this.defaultWsOpenTimeoutMs = options.defaultWsOpenTimeoutMs ?? DEFAULT_WS_OPEN_TIMEOUT_MS;
    this.nextStreamId = this.side === "hub" ? 1 : 2;

    this.socket.on("message", (raw) => {
      this.handleRawMessage(raw);
    });
    this.socket.on("close", (code, reasonBuf) => {
      const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString("utf8") : "";
      this.handleSocketClose(code, reason);
    });
    this.socket.on("error", (err) => {
      this.handleSocketClose(1006, err.message || "Socket error");
    });
  }

  get isClosed(): boolean {
    return this.closed;
  }

  get activeStreamCount(): number {
    return this.httpStreams.size + this.wsStreams.size;
  }

  setHttpHandler(handler: TunnelHttpHandler | null): void {
    this.httpHandler = handler;
  }

  setWsHandler(handler: TunnelWsHandler | null): void {
    this.wsHandler = handler;
  }

  sendControl(msg: ControlMessage): void {
    this.sendFrame({
      streamId: 0,
      type: FrameType.CONTROL,
      payload: encodeJsonPayload(msg)
    });
  }

  onControl(cb: (msg: ControlMessage) => void): () => void {
    this.controlListeners.add(cb);
    return () => {
      this.controlListeners.delete(cb);
    };
  }

  onClose(cb: (code: number, reason: string) => void): () => void {
    this.closeListeners.add(cb);
    return () => {
      this.closeListeners.delete(cb);
    };
  }

  close(code = 1000, reason = ""): void {
    if (this.closed) return;
    try {
      if (this.socket.readyState === WS_READY_STATE_OPEN || this.socket.readyState === 0) {
        this.socket.close(code, reason);
      }
    } catch {
      // ignore close errors on already-closing sockets
    }
    this.handleSocketClose(code, reason);
  }

  requestHttp(options: TunnelHttpRequestOptions): Promise<TunnelHttpResponse> {
    if (this.closed) {
      return Promise.reject(new TunnelStreamError("Tunnel is closed", "TUNNEL_CLOSED"));
    }
    if (options.signal?.aborted) {
      return Promise.reject(createAbortError(options.signal.reason));
    }

    const streamId = this.allocateStreamId();
    const sendFlow = new SendFlowControl(this.initialWindow);
    const recvBody = new FlowControlledReadable({
      highWaterMark: this.windowAckThreshold,
      ackThreshold: this.windowAckThreshold,
      onConsume: (delta) => {
        this.trySendFrame({
          streamId,
          type: FrameType.WINDOW_UPDATE,
          payload: encodeWindowUpdate(delta)
        });
      },
      onLocalCancel: (err) => {
        this.cancelOutgoingHttp(stream, err?.message ?? "Response stream cancelled", "CANCELLED");
      }
    });

    const stream: OutgoingHttpStream = {
      kind: "outgoing",
      streamId,
      sendFlow,
      recvBody,
      reqSendDone: false,
      resHeadReceived: false,
      resRecvDone: false,
      closed: false,
      headTimer: null,
      resolveHead: null,
      rejectHead: null,
      cleanupSignal: null
    };

    this.httpStreams.set(streamId, stream);

    const headPromise = new Promise<TunnelHttpResponse>((resolve, reject) => {
      stream.resolveHead = resolve;
      stream.rejectHead = reject;
    });

    const timeoutMs = options.headTimeoutMs ?? this.defaultHeadTimeoutMs;
    if (timeoutMs > 0) {
      stream.headTimer = setTimeout(() => {
        this.cancelOutgoingHttp(stream, `HTTP response head timed out after ${timeoutMs}ms`, "HEAD_TIMEOUT");
      }, timeoutMs);
    }

    if (options.signal) {
      const signal = options.signal;
      const onAbort = () => {
        const err = createAbortError(signal.reason);
        this.cancelOutgoingHttp(stream, err.message, "ABORTED", err);
      };
      signal.addEventListener("abort", onAbort, { once: true });
      stream.cleanupSignal = () => {
        signal.removeEventListener("abort", onAbort);
      };
    }

    try {
      const headPayload: HttpRequestHead = {
        method: options.method,
        path: options.path,
        headers: options.headers
      };
      this.sendFrame({
        streamId,
        type: FrameType.HTTP_REQ_HEAD,
        payload: encodeJsonPayload(headPayload)
      });
    } catch (err) {
      const error = err instanceof Error ? err : new Error(String(err));
      this.cleanupOutgoingHttp(stream, error, false);
      return Promise.reject(error);
    }

    void this.pumpOutgoingHttpBody(stream, options.body ?? null);

    return headPromise;
  }

  openWebSocket(options: TunnelWsOpenOptions): Promise<TunnelWsHandle> {
    if (this.closed) {
      return Promise.reject(new TunnelWsOpenError("Tunnel is closed", 503));
    }

    const streamId = this.allocateStreamId();
    const record: WsStreamRecord = {
      streamId,
      direction: "outgoing",
      accepted: false,
      closed: false,
      protocol: undefined,
      closeCode: 1000,
      closeReason: "",
      openTimer: null,
      resolveOpen: null,
      rejectOpen: null,
      pendingMessages: [],
      messageListeners: new Set(),
      closeListeners: new Set()
    };

    this.wsStreams.set(streamId, record);

    const openPromise = new Promise<TunnelWsHandle>((resolve, reject) => {
      record.resolveOpen = resolve;
      record.rejectOpen = reject;
    });

    const timeoutMs = options.timeoutMs ?? this.defaultWsOpenTimeoutMs;
    if (timeoutMs > 0) {
      record.openTimer = setTimeout(() => {
        if (!record.accepted && !record.closed) {
          record.closed = true;
          this.wsStreams.delete(streamId);
          this.trySendFrame({
            streamId,
            type: FrameType.WS_CLOSE,
            payload: encodeJsonPayload({ code: 1006, reason: "WS open timeout" } satisfies WsClosePayload)
          });
          record.rejectOpen?.(new TunnelWsOpenError(`WebSocket open timed out after ${timeoutMs}ms`, 504));
          record.resolveOpen = null;
          record.rejectOpen = null;
        }
      }, timeoutMs);
    }

    try {
      const payload: WsOpenPayload = {
        path: options.path,
        headers: options.headers,
        ...(options.protocols && options.protocols.length > 0 ? { protocols: options.protocols } : {})
      };
      this.sendFrame({
        streamId,
        type: FrameType.WS_OPEN,
        payload: encodeJsonPayload(payload)
      });
    } catch (err) {
      if (record.openTimer) clearTimeout(record.openTimer);
      record.closed = true;
      this.wsStreams.delete(streamId);
      const error = err instanceof Error ? err : new Error(String(err));
      return Promise.reject(error);
    }

    return openPromise;
  }

  private allocateStreamId(): number {
    for (let attempts = 0; attempts < 1024; attempts += 1) {
      const id = this.nextStreamId;
      this.nextStreamId += 2;
      if (this.nextStreamId > 0xfffffffe) {
        this.nextStreamId = this.side === "hub" ? 1 : 2;
      }
      if (!this.httpStreams.has(id) && !this.wsStreams.has(id)) {
        return id;
      }
    }
    throw new Error("Exhausted tunnel stream IDs");
  }

  private sendFrame(frame: EncodeFrameInput): void {
    if (this.closed || this.socket.readyState !== WS_READY_STATE_OPEN) {
      throw new TunnelStreamError("Tunnel socket is not open", "TUNNEL_CLOSED");
    }
    const encoded = encodeFrame(frame);
    this.socket.send(encoded);
  }

  private trySendFrame(frame: EncodeFrameInput): boolean {
    if (this.closed || this.socket.readyState !== WS_READY_STATE_OPEN) {
      return false;
    }
    try {
      this.socket.send(encodeFrame(frame));
      return true;
    } catch {
      return false;
    }
  }

  private async sendDataWithFlowControl(
    streamId: number,
    sendFlow: SendFlowControl,
    data: Buffer | Uint8Array
  ): Promise<void> {
    const buf = toBuffer(data);
    let offset = 0;
    while (offset < buf.byteLength) {
      if (this.closed || sendFlow.closed) {
        throw sendFlow.closeError ?? new TunnelStreamError("Stream closed", "CLOSED");
      }
      while (sendFlow.window <= 0) {
        await sendFlow.waitForCredits();
        if (this.closed || sendFlow.closed) {
          throw sendFlow.closeError ?? new TunnelStreamError("Stream closed", "CLOSED");
        }
      }
      const chunkLen = Math.min(buf.byteLength - offset, this.chunkSize, sendFlow.window);
      sendFlow.window -= chunkLen;
      this.sendFrame({
        streamId,
        type: FrameType.STREAM_DATA,
        payload: buf.subarray(offset, offset + chunkLen)
      });
      offset += chunkLen;
    }
  }

  private async pumpOutgoingHttpBody(
    stream: OutgoingHttpStream,
    body: Buffer | Uint8Array | Readable | AsyncIterable<Uint8Array | Buffer> | null
  ): Promise<void> {
    try {
      if (body !== null) {
        if (Buffer.isBuffer(body) || body instanceof Uint8Array) {
          if (body.byteLength > 0) {
            await this.sendDataWithFlowControl(stream.streamId, stream.sendFlow, body);
          }
        } else {
          for await (const part of body) {
            if (stream.closed || this.closed) return;
            const buf = toBuffer(part);
            if (buf.byteLength > 0) {
              await this.sendDataWithFlowControl(stream.streamId, stream.sendFlow, buf);
            }
          }
        }
      }

      if (stream.closed || this.closed) return;
      stream.reqSendDone = true;
      this.sendFrame({
        streamId: stream.streamId,
        type: FrameType.STREAM_END
      });
      this.maybeDeleteHttpStream(stream);
    } catch (err) {
      if (stream.closed || this.closed) return;
      const error = err instanceof Error ? err : new Error(String(err));
      this.cancelOutgoingHttp(stream, error.message, "BODY_ERROR", error);
    }
  }

  private cancelOutgoingHttp(
    stream: OutgoingHttpStream,
    reason: string,
    code: string,
    explicitError?: Error
  ): void {
    if (stream.closed) return;
    const err = explicitError ?? new TunnelStreamError(reason, code);
    this.cleanupOutgoingHttp(stream, err, true, code);
  }

  private cleanupOutgoingHttp(
    stream: OutgoingHttpStream,
    err: Error,
    sendRst: boolean,
    rstCode = "RESET"
  ): void {
    if (stream.closed) return;
    stream.closed = true;
    if (stream.headTimer) {
      clearTimeout(stream.headTimer);
      stream.headTimer = null;
    }
    if (stream.cleanupSignal) {
      stream.cleanupSignal();
      stream.cleanupSignal = null;
    }
    stream.sendFlow.fail(err);
    this.httpStreams.delete(stream.streamId);

    if (sendRst) {
      const payload: StreamRstPayload = { code: rstCode, message: err.message };
      this.trySendFrame({
        streamId: stream.streamId,
        type: FrameType.STREAM_RST,
        payload: encodeJsonPayload(payload)
      });
    }

    if (stream.rejectHead) {
      const reject = stream.rejectHead;
      stream.resolveHead = null;
      stream.rejectHead = null;
      reject(err);
      // Prevent unhandled error on never-returned readable
      stream.recvBody.on("error", () => {});
      stream.recvBody.abortFromRemote(err);
    } else if (!stream.resRecvDone) {
      stream.recvBody.abortFromRemote(err);
    }
  }

  private maybeDeleteHttpStream(stream: HttpStreamRecord): void {
    if (stream.closed) return;
    if (stream.kind === "outgoing") {
      if (stream.reqSendDone && stream.resRecvDone) {
        stream.closed = true;
        if (stream.cleanupSignal) {
          stream.cleanupSignal();
          stream.cleanupSignal = null;
        }
        this.httpStreams.delete(stream.streamId);
      }
    } else if (stream.reqRecvDone && stream.resSendDone) {
      stream.closed = true;
      this.httpStreams.delete(stream.streamId);
    }
  }

  private handleRawMessage(raw: Buffer | ArrayBuffer | Buffer[]): void {
    if (this.closed) return;
    let frame: TunnelFrame;
    try {
      const buf = rawDataToBuffer(raw);
      frame = decodeFrame(buf);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Malformed tunnel frame";
      this.close(1002, msg.slice(0, 120));
      return;
    }

    this.dispatchFrame(frame);
  }

  private dispatchFrame(frame: TunnelFrame): void {
    switch (frame.type) {
      case FrameType.CONTROL:
        this.handleControlFrame(frame);
        break;
      case FrameType.HTTP_REQ_HEAD:
        this.handleHttpReqHead(frame);
        break;
      case FrameType.HTTP_RES_HEAD:
        this.handleHttpResHead(frame);
        break;
      case FrameType.STREAM_DATA:
        this.handleStreamData(frame);
        break;
      case FrameType.STREAM_END:
        this.handleStreamEnd(frame);
        break;
      case FrameType.STREAM_RST:
        this.handleStreamRst(frame);
        break;
      case FrameType.WINDOW_UPDATE:
        this.handleWindowUpdate(frame);
        break;
      case FrameType.WS_OPEN:
        this.handleWsOpen(frame);
        break;
      case FrameType.WS_OPEN_ACK:
        this.handleWsOpenAck(frame);
        break;
      case FrameType.WS_FRAME:
        this.handleWsFrame(frame);
        break;
      case FrameType.WS_CLOSE:
        this.handleWsClose(frame);
        break;
    }
  }

  private handleControlFrame(frame: TunnelFrame): void {
    let msg: ControlMessage;
    try {
      msg = decodeJsonPayload<ControlMessage>(frame.payload);
    } catch {
      this.close(1002, "Malformed control payload");
      return;
    }
    for (const listener of [...this.controlListeners]) {
      try {
        listener(msg);
      } catch {
        // isolate control listener errors
      }
    }
  }

  private handleHttpReqHead(frame: TunnelFrame): void {
    if (!this.httpHandler) {
      this.trySendFrame({
        streamId: frame.streamId,
        type: FrameType.STREAM_RST,
        payload: encodeJsonPayload({
          code: "NO_HANDLER",
          message: "No HTTP handler registered"
        } satisfies StreamRstPayload)
      });
      return;
    }

    let head: HttpRequestHead;
    try {
      head = decodeJsonPayload<HttpRequestHead>(frame.payload);
    } catch {
      this.trySendFrame({
        streamId: frame.streamId,
        type: FrameType.STREAM_RST,
        payload: encodeJsonPayload({
          code: "BAD_HEAD",
          message: "Malformed HTTP request head"
        } satisfies StreamRstPayload)
      });
      return;
    }

    const streamId = frame.streamId;
    const sendFlow = new SendFlowControl(this.initialWindow);
    const recvBody = new FlowControlledReadable({
      highWaterMark: this.windowAckThreshold,
      ackThreshold: this.windowAckThreshold,
      onConsume: (delta) => {
        this.trySendFrame({
          streamId,
          type: FrameType.WINDOW_UPDATE,
          payload: encodeWindowUpdate(delta)
        });
      },
      onLocalCancel: () => {
        // Incoming handler destroyed request body early; do not reset response unless handler calls reset()
      }
    });

    const stream: IncomingHttpStream = {
      kind: "incoming",
      streamId,
      sendFlow,
      recvBody,
      reqRecvDone: false,
      resHeadSent: false,
      resSendDone: false,
      aborted: false,
      closed: false,
      abortListeners: new Set()
    };

    this.httpStreams.set(streamId, stream);

    const incoming: TunnelHttpIncoming = {
      streamId,
      head,
      body: recvBody,
      get aborted() {
        return stream.aborted;
      },
      onAbort: (cb) => {
        if (stream.aborted) {
          cb(stream.sendFlow.closeError ?? new TunnelStreamError("Stream aborted", "ABORTED"));
          return () => {};
        }
        stream.abortListeners.add(cb);
        return () => {
          stream.abortListeners.delete(cb);
        };
      },
      sendHead: (resHead: HttpResponseHead) => {
        if (stream.closed || stream.aborted || stream.resHeadSent) return;
        stream.resHeadSent = true;
        this.sendFrame({
          streamId,
          type: FrameType.HTTP_RES_HEAD,
          payload: encodeJsonPayload(resHead)
        });
      },
      writeData: async (chunk: Buffer | Uint8Array) => {
        if (stream.closed || stream.aborted) {
          throw stream.sendFlow.closeError ?? new TunnelStreamError("Stream closed", "CLOSED");
        }
        await this.sendDataWithFlowControl(streamId, stream.sendFlow, chunk);
      },
      end: () => {
        if (stream.closed || stream.aborted || stream.resSendDone) return;
        stream.resSendDone = true;
        this.trySendFrame({
          streamId,
          type: FrameType.STREAM_END
        });
        this.maybeDeleteHttpStream(stream);
      },
      reset: (message = "Stream reset", code = "STREAM_RESET") => {
        if (stream.closed) return;
        const err = new TunnelStreamError(message, code);
        stream.aborted = true;
        stream.closed = true;
        stream.sendFlow.fail(err);
        this.httpStreams.delete(streamId);
        this.trySendFrame({
          streamId,
          type: FrameType.STREAM_RST,
          payload: encodeJsonPayload({ code, message } satisfies StreamRstPayload)
        });
        stream.recvBody.on("error", () => {});
        stream.recvBody.abortFromRemote(err);
      }
    };

    const handler = this.httpHandler;
    Promise.resolve()
      .then(() => handler(incoming))
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        incoming.reset(message, "HANDLER_ERROR");
      });
  }

  private handleHttpResHead(frame: TunnelFrame): void {
    const stream = this.httpStreams.get(frame.streamId);
    if (!stream || stream.kind !== "outgoing" || stream.closed || stream.resHeadReceived) {
      return;
    }

    let head: HttpResponseHead;
    try {
      head = decodeJsonPayload<HttpResponseHead>(frame.payload);
    } catch {
      this.cancelOutgoingHttp(stream, "Malformed HTTP response head", "BAD_HEAD");
      return;
    }

    stream.resHeadReceived = true;
    if (stream.headTimer) {
      clearTimeout(stream.headTimer);
      stream.headTimer = null;
    }

    const resolve = stream.resolveHead;
    stream.resolveHead = null;
    stream.rejectHead = null;
    resolve?.({
      statusCode: head.statusCode,
      statusMessage: head.statusMessage,
      headers: head.headers,
      body: stream.recvBody,
      cancel: (reason = "Request cancelled") => {
        this.cancelOutgoingHttp(stream, reason, "CANCELLED");
      }
    });
  }

  private handleStreamData(frame: TunnelFrame): void {
    const stream = this.httpStreams.get(frame.streamId);
    if (!stream || stream.closed) return;
    stream.recvBody.enqueueChunk(frame.payload);
  }

  private handleStreamEnd(frame: TunnelFrame): void {
    const stream = this.httpStreams.get(frame.streamId);
    if (!stream || stream.closed) return;

    if (stream.kind === "outgoing") {
      stream.resRecvDone = true;
      stream.recvBody.markRemoteEnd();
      if (!stream.resHeadReceived) {
        this.cleanupOutgoingHttp(
          stream,
          new TunnelStreamError("Stream ended before HTTP response head", "PREMATURE_END"),
          false
        );
        return;
      }
    } else {
      stream.reqRecvDone = true;
      stream.recvBody.markRemoteEnd();
    }
    this.maybeDeleteHttpStream(stream);
  }

  private handleStreamRst(frame: TunnelFrame): void {
    const stream = this.httpStreams.get(frame.streamId);
    if (!stream || stream.closed) return;

    let code = "STREAM_RESET";
    let message = "Stream reset by peer";
    if (frame.payload.byteLength > 0) {
      try {
        const parsed = decodeJsonPayload<StreamRstPayload>(frame.payload);
        if (parsed.code) code = parsed.code;
        if (parsed.message) message = parsed.message;
      } catch {
        // keep defaults
      }
    }

    const err = new TunnelStreamError(message, code);

    if (stream.kind === "outgoing") {
      this.cleanupOutgoingHttp(stream, err, false);
    } else {
      stream.aborted = true;
      stream.closed = true;
      stream.sendFlow.fail(err);
      this.httpStreams.delete(stream.streamId);
      stream.recvBody.on("error", () => {});
      stream.recvBody.abortFromRemote(err);
      for (const listener of [...stream.abortListeners]) {
        try {
          listener(err);
        } catch {
          // ignore
        }
      }
      stream.abortListeners.clear();
    }
  }

  private handleWindowUpdate(frame: TunnelFrame): void {
    const stream = this.httpStreams.get(frame.streamId);
    if (!stream || stream.closed) return;
    let delta: number;
    try {
      delta = decodeWindowUpdate(frame.payload);
    } catch {
      return;
    }
    stream.sendFlow.addCredits(delta);
  }

  private handleWsOpen(frame: TunnelFrame): void {
    if (!this.wsHandler) {
      this.trySendFrame({
        streamId: frame.streamId,
        type: FrameType.WS_OPEN_ACK,
        payload: encodeJsonPayload({
          ok: false,
          statusCode: 503,
          error: "No WebSocket handler registered"
        } satisfies WsOpenAckPayload)
      });
      return;
    }

    let payload: WsOpenPayload;
    try {
      payload = decodeJsonPayload<WsOpenPayload>(frame.payload);
    } catch {
      this.trySendFrame({
        streamId: frame.streamId,
        type: FrameType.WS_OPEN_ACK,
        payload: encodeJsonPayload({
          ok: false,
          statusCode: 400,
          error: "Malformed WS_OPEN payload"
        } satisfies WsOpenAckPayload)
      });
      return;
    }

    const streamId = frame.streamId;
    const record: WsStreamRecord = {
      streamId,
      direction: "incoming",
      accepted: false,
      closed: false,
      protocol: undefined,
      closeCode: 1000,
      closeReason: "",
      openTimer: null,
      resolveOpen: null,
      rejectOpen: null,
      pendingMessages: [],
      messageListeners: new Set(),
      closeListeners: new Set()
    };

    this.wsStreams.set(streamId, record);

    const incoming: TunnelWsIncoming = {
      streamId,
      path: payload.path,
      headers: payload.headers,
      ...(payload.protocols ? { protocols: payload.protocols } : {}),
      get closed() {
        return record.closed;
      },
      accept: (protocol?: string) => {
        if (record.closed || record.accepted) return;
        record.accepted = true;
        record.protocol = protocol;
        const ack: WsOpenAckPayload = {
          ok: true,
          ...(protocol !== undefined && protocol.length > 0 ? { protocol } : {})
        };
        this.trySendFrame({
          streamId,
          type: FrameType.WS_OPEN_ACK,
          payload: encodeJsonPayload(ack)
        });
      },
      reject: (statusCode = 502, error = "WebSocket rejected") => {
        if (record.closed || record.accepted) return;
        record.closed = true;
        this.wsStreams.delete(streamId);
        const ack: WsOpenAckPayload = {
          ok: false,
          statusCode,
          error
        };
        this.trySendFrame({
          streamId,
          type: FrameType.WS_OPEN_ACK,
          payload: encodeJsonPayload(ack)
        });
      },
      send: (data: Buffer | Uint8Array | string, isBinary: boolean) => {
        this.sendWsFrame(record, data, isBinary);
      },
      close: (code?: number, reason?: string) => {
        this.closeWsStreamLocal(record, code, reason);
      },
      onMessage: (cb) => this.addWsMessageListener(record, cb),
      onClose: (cb) => this.addWsCloseListener(record, cb)
    };

    const handler = this.wsHandler;
    Promise.resolve()
      .then(() => handler(incoming))
      .catch((err) => {
        const message = err instanceof Error ? err.message : String(err);
        if (!record.accepted && !record.closed) {
          incoming.reject(502, message);
        } else if (!record.closed) {
          incoming.close(1011, message.slice(0, 120));
        }
      });
  }

  private handleWsOpenAck(frame: TunnelFrame): void {
    const record = this.wsStreams.get(frame.streamId);
    if (!record || record.direction !== "outgoing" || record.closed || record.accepted) {
      return;
    }

    if (record.openTimer) {
      clearTimeout(record.openTimer);
      record.openTimer = null;
    }

    let ack: WsOpenAckPayload;
    try {
      ack = decodeJsonPayload<WsOpenAckPayload>(frame.payload);
    } catch {
      record.closed = true;
      this.wsStreams.delete(record.streamId);
      record.rejectOpen?.(new TunnelWsOpenError("Malformed WS_OPEN_ACK payload", 502));
      record.resolveOpen = null;
      record.rejectOpen = null;
      return;
    }

    if (!ack.ok) {
      record.closed = true;
      this.wsStreams.delete(record.streamId);
      record.rejectOpen?.(
        new TunnelWsOpenError(ack.error ?? "WebSocket open rejected", ack.statusCode)
      );
      record.resolveOpen = null;
      record.rejectOpen = null;
      return;
    }

    record.accepted = true;
    record.protocol = ack.protocol;

    const handle: TunnelWsHandle = {
      streamId: record.streamId,
      get protocol() {
        return record.protocol;
      },
      get closed() {
        return record.closed;
      },
      send: (data: Buffer | Uint8Array | string, isBinary: boolean) => {
        this.sendWsFrame(record, data, isBinary);
      },
      close: (code?: number, reason?: string) => {
        this.closeWsStreamLocal(record, code, reason);
      },
      onMessage: (cb) => this.addWsMessageListener(record, cb),
      onClose: (cb) => this.addWsCloseListener(record, cb)
    };

    const resolve = record.resolveOpen;
    record.resolveOpen = null;
    record.rejectOpen = null;
    resolve?.(handle);
  }

  private handleWsFrame(frame: TunnelFrame): void {
    const record = this.wsStreams.get(frame.streamId);
    if (!record || record.closed) return;

    const isBinary = (frame.flags & WS_FLAG_BINARY) !== 0;
    if (record.messageListeners.size === 0) {
      record.pendingMessages.push({ data: frame.payload, isBinary });
      return;
    }
    for (const listener of [...record.messageListeners]) {
      try {
        listener(frame.payload, isBinary);
      } catch {
        // isolate listener errors
      }
    }
  }

  private handleWsClose(frame: TunnelFrame): void {
    const record = this.wsStreams.get(frame.streamId);
    if (!record || record.closed) return;

    let code = 1000;
    let reason = "";
    if (frame.payload.byteLength > 0) {
      try {
        const parsed = decodeJsonPayload<WsClosePayload>(frame.payload);
        if (typeof parsed.code === "number") code = parsed.code;
        if (typeof parsed.reason === "string") reason = parsed.reason;
      } catch {
        // keep defaults
      }
    }

    if (record.openTimer) {
      clearTimeout(record.openTimer);
      record.openTimer = null;
    }

    record.closed = true;
    record.closeCode = code;
    record.closeReason = reason;
    this.wsStreams.delete(record.streamId);

    if (record.rejectOpen) {
      const reject = record.rejectOpen;
      record.resolveOpen = null;
      record.rejectOpen = null;
      reject(new TunnelWsOpenError(reason || `WebSocket closed before open (${code})`, 502));
      return;
    }

    for (const listener of [...record.closeListeners]) {
      try {
        listener(code, reason);
      } catch {
        // ignore
      }
    }
    record.closeListeners.clear();
    record.messageListeners.clear();
  }

  private sendWsFrame(
    record: WsStreamRecord,
    data: Buffer | Uint8Array | string,
    isBinary: boolean
  ): void {
    if (record.closed || this.closed) return;
    const payload = toBuffer(data);
    if (payload.byteLength > MAX_FRAME_PAYLOAD_BYTES) {
      throw new RangeError(
        `WebSocket frame (${payload.byteLength} bytes) exceeds maximum (${MAX_FRAME_PAYLOAD_BYTES} bytes)`
      );
    }
    this.sendFrame({
      streamId: record.streamId,
      type: FrameType.WS_FRAME,
      flags: isBinary ? WS_FLAG_BINARY : 0,
      payload
    });
  }

  private closeWsStreamLocal(record: WsStreamRecord, code = 1000, reason = ""): void {
    if (record.closed) return;
    if (record.openTimer) {
      clearTimeout(record.openTimer);
      record.openTimer = null;
    }
    record.closed = true;
    record.closeCode = code;
    record.closeReason = reason;
    this.wsStreams.delete(record.streamId);

    const payload: WsClosePayload = { code, reason };
    this.trySendFrame({
      streamId: record.streamId,
      type: FrameType.WS_CLOSE,
      payload: encodeJsonPayload(payload)
    });

    for (const listener of [...record.closeListeners]) {
      try {
        listener(code, reason);
      } catch {
        // ignore
      }
    }
    record.closeListeners.clear();
    record.messageListeners.clear();
  }

  private addWsMessageListener(
    record: WsStreamRecord,
    cb: (data: Buffer, isBinary: boolean) => void
  ): () => void {
    record.messageListeners.add(cb);
    if (record.pendingMessages.length > 0) {
      const queued = record.pendingMessages.splice(0);
      for (const item of queued) {
        try {
          cb(item.data, item.isBinary);
        } catch {
          // isolate listener errors
        }
      }
    }
    return () => {
      record.messageListeners.delete(cb);
    };
  }

  private addWsCloseListener(
    record: WsStreamRecord,
    cb: (code: number, reason: string) => void
  ): () => void {
    if (record.closed) {
      queueMicrotask(() => {
        try {
          cb(record.closeCode, record.closeReason);
        } catch {
          // ignore
        }
      });
      return () => {};
    }
    record.closeListeners.add(cb);
    return () => {
      record.closeListeners.delete(cb);
    };
  }

  private handleSocketClose(code: number, reason: string): void {
    if (this.closed) return;
    this.closed = true;

    const tunnelErr = new TunnelStreamError(
      reason ? `Tunnel closed (${code}): ${reason}` : `Tunnel closed (${code})`,
      "TUNNEL_CLOSED"
    );

    const httpEntries = [...this.httpStreams.values()];
    this.httpStreams.clear();
    for (const stream of httpEntries) {
      if (stream.closed) continue;
      if (stream.kind === "outgoing") {
        this.cleanupOutgoingHttp(stream, tunnelErr, false);
      } else {
        stream.aborted = true;
        stream.closed = true;
        stream.sendFlow.fail(tunnelErr);
        stream.recvBody.on("error", () => {});
        stream.recvBody.abortFromRemote(tunnelErr);
        for (const listener of [...stream.abortListeners]) {
          try {
            listener(tunnelErr);
          } catch {
            // ignore
          }
        }
        stream.abortListeners.clear();
      }
    }

    const wsEntries = [...this.wsStreams.values()];
    this.wsStreams.clear();
    for (const record of wsEntries) {
      if (record.closed) continue;
      if (record.openTimer) {
        clearTimeout(record.openTimer);
        record.openTimer = null;
      }
      record.closed = true;
      record.closeCode = 1006;
      record.closeReason = reason || "Tunnel closed";
      if (record.rejectOpen) {
        const reject = record.rejectOpen;
        record.resolveOpen = null;
        record.rejectOpen = null;
        reject(new TunnelWsOpenError(tunnelErr.message, 503));
      } else {
        for (const listener of [...record.closeListeners]) {
          try {
            listener(1006, record.closeReason);
          } catch {
            // ignore
          }
        }
      }
      record.closeListeners.clear();
      record.messageListeners.clear();
    }

    for (const listener of [...this.closeListeners]) {
      try {
        listener(code, reason);
      } catch {
        // ignore
      }
    }
  }
}
