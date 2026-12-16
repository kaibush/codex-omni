import net from "node:net";

export type VncWebSocket = {
  readyState: number;
  OPEN: number;
  bufferedAmount?: number;
  send(data: Buffer, options?: { binary?: boolean }): void;
  close(code?: number, reason?: string): void;
  pause?(): void;
  resume?(): void;
  on(event: string, listener: (...args: any[]) => void): void;
};

function toBuffer(data: unknown): Buffer {
  if (Buffer.isBuffer(data)) return data;
  if (Array.isArray(data)) return Buffer.concat(data.map((item) => toBuffer(item)));
  if (data instanceof ArrayBuffer) return Buffer.from(data);
  if (ArrayBuffer.isView(data)) {
    return Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  }
  return Buffer.from(String(data));
}

export function bridgeVncWebSocket(
  socket: VncWebSocket,
  port: number,
  options: {
    host?: string;
    onClose?: () => void;
    onError?: (error: Error) => void;
  } = {}
): () => void {
  const tcp = net.createConnection({ host: options.host ?? "127.0.0.1", port });
  let closed = false;
  const pendingChunks: Buffer[] = [];
  let tcpReady = false;

  const cleanup = (wsCode?: number, wsReason?: string) => {
    if (closed) return;
    closed = true;
    pendingChunks.length = 0;
    if (!tcp.destroyed) tcp.destroy();
    if (socket.readyState === socket.OPEN) {
      try {
        socket.close(wsCode, wsReason);
      } catch {
        // Ignore close errors on torn-down sockets.
      }
    }
    options.onClose?.();
  };

  tcp.once("connect", () => {
    tcpReady = true;
    while (pendingChunks.length > 0 && !closed) {
      const chunk = pendingChunks.shift()!;
      const ok = tcp.write(chunk);
      if (!ok) break;
    }
  });

  tcp.on("drain", () => {
    while (pendingChunks.length > 0 && !closed) {
      const chunk = pendingChunks.shift()!;
      if (!tcp.write(chunk)) return;
    }
    socket.resume?.();
  });

  tcp.on("data", (chunk: Buffer) => {
    if (closed || socket.readyState !== socket.OPEN) return;
    try {
      socket.send(chunk, { binary: true });
    } catch {
      cleanup(1011, "VNC send failed");
    }
  });

  tcp.once("error", (error: Error) => {
    options.onError?.(error);
    cleanup(1011, "VNC backend error");
  });

  tcp.once("close", () => {
    cleanup(1000, "VNC disconnected");
  });

  socket.on("message", (data: unknown) => {
    if (closed) return;
    const chunk = toBuffer(data);
    if (!tcpReady || pendingChunks.length > 0) {
      pendingChunks.push(chunk);
      if (pendingChunks.length > 64) socket.pause?.();
      return;
    }
    if (!tcp.write(chunk)) {
      socket.pause?.();
    }
  });

  socket.on("close", () => cleanup());
  socket.on("error", () => cleanup(1011, "WebSocket error"));

  return () => cleanup();
}
