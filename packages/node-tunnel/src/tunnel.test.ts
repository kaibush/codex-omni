import crypto from "node:crypto";
import fs from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket, WebSocketServer } from "ws";
import {
  DEFAULT_STREAM_WINDOW,
  FRAME_HEADER_BYTES,
  FrameType,
  MAX_FRAME_PAYLOAD_BYTES,
  TunnelAgentClient,
  TunnelMux,
  TunnelStreamError,
  TunnelWsOpenError,
  WS_FLAG_BINARY,
  buildTunnelWsUrl,
  decodeFrame,
  decodeWindowUpdate,
  encodeFrame,
  encodeWindowUpdate,
  sanitizeWsCloseCode,
  type ControlMessage,
  type LocalTarget,
  type NodeTelemetry,
  type TunnelAgentStatus
} from "./index.js";

async function collectReadable(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

function sha256(buf: Buffer): string {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function waitFor(
  predicate: () => boolean,
  timeoutMs = 5_000,
  intervalMs = 20
): Promise<void> {
  if (predicate()) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for condition`));
      }
    }, intervalMs);
  });
}

interface LocalAppFixture {
  server: http.Server;
  wss: WebSocketServer;
  target: LocalTarget;
  abortedStreamPaths: string[];
  close: () => Promise<void>;
}

async function createLocalAppFixture(mode: "tcp" | "unix"): Promise<LocalAppFixture> {
  const abortedStreamPaths: string[] = [];
  const binaryAsset = crypto.randomBytes(64 * 1024);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");

    if (url.pathname === "/api/json") {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", () => {
        const bodyText = Buffer.concat(chunks).toString("utf8");
        res.writeHead(200, { "content-type": "application/json" });
        res.end(
          JSON.stringify({
            method: req.method,
            query: url.searchParams.get("q"),
            host: req.headers["host"],
            injected: req.headers["x-local-trust"],
            hopByHop: req.headers["proxy-authorization"] ?? null,
            body: bodyText ? JSON.parse(bodyText) : null
          })
        );
      });
      return;
    }

    if (url.pathname === "/api/echo-binary") {
      const hash = crypto.createHash("sha256");
      let size = 0;
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => {
        hash.update(c);
        size += c.byteLength;
        chunks.push(c);
      });
      req.on("end", () => {
        const all = Buffer.concat(chunks);
        res.writeHead(200, {
          "content-type": "application/octet-stream",
          "content-length": String(all.byteLength),
          "x-received-size": String(size),
          "x-received-sha256": hash.digest("hex")
        });
        res.end(all);
      });
      return;
    }

    if (url.pathname === "/api/range") {
      const rangeHeader = req.headers["range"];
      if (typeof rangeHeader === "string") {
        const match = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
        if (match && match[1]) {
          const start = Number(match[1]);
          const end = match[2] ? Number(match[2]) : binaryAsset.byteLength - 1;
          const slice = binaryAsset.subarray(start, end + 1);
          res.writeHead(206, "Partial Content", {
            "content-type": "application/octet-stream",
            "accept-ranges": "bytes",
            "content-range": `bytes ${start}-${end}/${binaryAsset.byteLength}`,
            "content-length": String(slice.byteLength)
          });
          res.end(slice);
          return;
        }
      }
      res.writeHead(200, {
        "content-type": "application/octet-stream",
        "accept-ranges": "bytes",
        "content-length": String(binaryAsset.byteLength)
      });
      res.end(binaryAsset);
      return;
    }

    if (url.pathname === "/api/slow-stream") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.write("chunk-0\n");
      let i = 1;
      const timer = setInterval(() => {
        if (res.destroyed || res.writableEnded) {
          clearInterval(timer);
          return;
        }
        res.write(`chunk-${i}\n`);
        i += 1;
      }, 25);
      res.on("close", () => {
        clearInterval(timer);
        if (!res.writableEnded) {
          abortedStreamPaths.push(url.pathname);
        }
      });
      return;
    }

    res.writeHead(404, { "content-type": "text/plain" });
    res.end("not found");
  });

  const wss = new WebSocketServer({
    noServer: true,
    handleProtocols: (protocols) => {
      if (protocols.has("codex-v1")) return "codex-v1";
      return false;
    }
  });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname === "/ws/reject-401") {
      socket.write("HTTP/1.1 401 Unauthorized\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      socket.destroy();
      return;
    }
    if (url.pathname === "/ws/reject-503") {
      socket.write(
        "HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
      );
      socket.destroy();
      return;
    }
    if (url.pathname === "/ws/echo") {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit("connection", ws, req);
      });
      return;
    }
    socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    socket.destroy();
  });

  wss.on("connection", (ws, req) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    ws.send(
      JSON.stringify({
        welcome: true,
        since: url.searchParams.get("since"),
        injected: req.headers["x-local-trust"] ?? null
      })
    );
    ws.on("message", (data, isBinary) => {
      if (!isBinary && data.toString("utf8") === "close-me-4002") {
        ws.close(4002, "custom-close");
        return;
      }
      ws.send(data, { binary: isBinary });
    });
  });

  let tmpDir: string | null = null;
  let target: LocalTarget;

  if (mode === "unix") {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "codex-tunnel-test-"));
    const socketPath = path.join(tmpDir, "local.sock");
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(socketPath, () => {
        server.off("error", reject);
        resolve();
      });
    });
    target = {
      socketPath,
      injectHeaders: { "x-local-trust": "secret-local-token" }
    };
  } else {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        server.off("error", reject);
        resolve();
      });
    });
    const addr = server.address() as AddressInfo;
    target = {
      host: "127.0.0.1",
      port: addr.port,
      injectHeaders: { "x-local-trust": "secret-local-token" }
    };
  }

  return {
    server,
    wss,
    target,
    abortedStreamPaths,
    close: async () => {
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
      if (tmpDir) {
        await fs.rm(tmpDir, { recursive: true, force: true });
      }
    }
  };
}

interface HubFixture {
  server: http.Server;
  wss: WebSocketServer;
  hubUrl: string;
  connections: Array<{
    ws: WebSocket;
    mux: TunnelMux;
    authHeader: string | undefined;
    hellos: Array<Extract<ControlMessage, { type: "hello" }>>;
    telemetries: NodeTelemetry[];
    pings: Array<Extract<ControlMessage, { type: "ping" }>>;
    windowUpdateFrames: number;
  }>;
  setBehavior: (next: {
    rejectAuth?: "hello_ack" | "ws_4001" | false;
    respondToPing?: boolean;
  }) => void;
  close: () => Promise<void>;
}

async function createHubFixture(subpath = ""): Promise<HubFixture> {
  let rejectAuth: "hello_ack" | "ws_4001" | false = false;
  let respondToPing = true;

  const connections: HubFixture["connections"] = [];
  const server = http.createServer((_req, res) => {
    res.writeHead(404);
    res.end();
  });
  const wss = new WebSocketServer({ noServer: true });

  const expectedPath = `${subpath.replace(/\/+$/, "")}/api/hub/tunnel`;

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    if (url.pathname !== expectedPath) {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  wss.on("connection", (ws, req) => {
    const record: HubFixture["connections"][number] = {
      ws,
      mux: null as unknown as TunnelMux,
      authHeader: req.headers["authorization"],
      hellos: [],
      telemetries: [],
      pings: [],
      windowUpdateFrames: 0
    };

    // Observe raw frames before TunnelMux processes them to verify WINDOW_UPDATE frames
    ws.on("message", (raw) => {
      try {
        const buf = Buffer.isBuffer(raw) ? raw : Buffer.from(raw as ArrayBuffer);
        const frame = decodeFrame(buf);
        if (frame.type === FrameType.WINDOW_UPDATE) {
          record.windowUpdateFrames += 1;
        }
      } catch {
        // ignore
      }
    });

    const mux = new TunnelMux(ws, { side: "hub" });
    record.mux = mux;
    connections.push(record);

    mux.onControl((msg) => {
      if (msg.type === "hello") {
        record.hellos.push(msg);
        if (msg.telemetry) {
          record.telemetries.push(msg.telemetry);
        }
        if (rejectAuth === "ws_4001") {
          ws.close(4001, "invalid_secret");
          return;
        }
        if (rejectAuth === "hello_ack") {
          mux.sendControl({
            type: "hello_ack",
            ok: false,
            reason: "auth_failed"
          });
          return;
        }
        mux.sendControl({
          type: "hello_ack",
          ok: true,
          protocolVersion: 1,
          nodeId: msg.nodeId,
          serverTime: Date.now()
        });
      } else if (msg.type === "telemetry") {
        record.telemetries.push(msg.telemetry);
      } else if (msg.type === "ping") {
        record.pings.push(msg);
        if (respondToPing) {
          mux.sendControl({
            type: "pong",
            ts: msg.ts,
            ...(msg.seq !== undefined ? { seq: msg.seq } : {})
          });
        }
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });

  const addr = server.address() as AddressInfo;
  const hubUrl = `http://127.0.0.1:${addr.port}${subpath}`;

  return {
    server,
    wss,
    hubUrl,
    connections,
    setBehavior: (next) => {
      if (next.rejectAuth !== undefined) rejectAuth = next.rejectAuth;
      if (next.respondToPing !== undefined) respondToPing = next.respondToPing;
    },
    close: async () => {
      for (const client of wss.clients) {
        client.terminate();
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) {
      await fn();
    }
  }
});

describe("protocol framing & helpers", () => {
  it("round-trips valid frames with headers, flags, and binary payloads", () => {
    const payload = Buffer.from([0x00, 0x01, 0xfe, 0xff, 0x42]);
    const encoded = encodeFrame({
      streamId: 123456789,
      type: FrameType.WS_FRAME,
      flags: WS_FLAG_BINARY,
      payload
    });

    expect(encoded.byteLength).toBe(FRAME_HEADER_BYTES + payload.byteLength);
    const decoded = decodeFrame(new Uint8Array(encoded));
    expect(decoded.streamId).toBe(123456789);
    expect(decoded.type).toBe(FrameType.WS_FRAME);
    expect(decoded.flags).toBe(WS_FLAG_BINARY);
    expect(decoded.payload.equals(payload)).toBe(true);

    const empty = decodeFrame(encodeFrame({ streamId: 1, type: FrameType.STREAM_END }));
    expect(empty.streamId).toBe(1);
    expect(empty.type).toBe(FrameType.STREAM_END);
    expect(empty.flags).toBe(0);
    expect(empty.payload.byteLength).toBe(0);
  });

  it("rejects malformed frames and invalid bounds", () => {
    // Truncated header
    expect(() => decodeFrame(Buffer.alloc(9))).toThrow(RangeError);

    // Unknown frame type
    const badType = Buffer.alloc(10);
    badType.writeUInt8(99, 4);
    expect(() => decodeFrame(badType)).toThrow(RangeError);

    // Length mismatch (declares 10 bytes, only 4 present)
    const mismatch = Buffer.alloc(14);
    mismatch.writeUInt8(FrameType.STREAM_DATA, 4);
    mismatch.writeUInt32BE(10, 6);
    expect(() => decodeFrame(mismatch)).toThrow(RangeError);

    // Declared payload exceeding MAX_FRAME_PAYLOAD_BYTES
    const oversizedHeader = Buffer.alloc(10);
    oversizedHeader.writeUInt8(FrameType.STREAM_DATA, 4);
    oversizedHeader.writeUInt32BE(MAX_FRAME_PAYLOAD_BYTES + 1, 6);
    expect(() => decodeFrame(oversizedHeader)).toThrow(RangeError);

    // Encode validation
    expect(() =>
      encodeFrame({ streamId: -1, type: FrameType.CONTROL })
    ).toThrow(RangeError);
    expect(() =>
      encodeFrame({ streamId: 1, type: FrameType.CONTROL, flags: 256 })
    ).toThrow(RangeError);
    expect(() =>
      encodeFrame({
        streamId: 1,
        type: FrameType.STREAM_DATA,
        payload: Buffer.alloc(MAX_FRAME_PAYLOAD_BYTES + 1)
      })
    ).toThrow(RangeError);

    // WINDOW_UPDATE encode/decode
    expect(decodeWindowUpdate(encodeWindowUpdate(65536))).toBe(65536);
    expect(() => encodeWindowUpdate(0)).toThrow(RangeError);
    expect(() => decodeWindowUpdate(Buffer.alloc(3))).toThrow(RangeError);
    expect(() => decodeWindowUpdate(Buffer.alloc(4))).toThrow(RangeError);
  });

  it("builds tunnel WebSocket URLs preserving subpaths and sanitizes WS close codes", () => {
    expect(buildTunnelWsUrl("http://hub.local:8790")).toBe("ws://hub.local:8790/api/hub/tunnel");
    expect(buildTunnelWsUrl("https://hub.example.com/codex/")).toBe(
      "wss://hub.example.com/codex/api/hub/tunnel"
    );
    expect(buildTunnelWsUrl("https://hub.example.com/codex/api/hub/tunnel")).toBe(
      "wss://hub.example.com/codex/api/hub/tunnel"
    );
    expect(() => buildTunnelWsUrl("ftp://example.com")).toThrow();

    expect(sanitizeWsCloseCode(1000)).toBe(1000);
    expect(sanitizeWsCloseCode(4001)).toBe(4001);
    expect(sanitizeWsCloseCode(1005)).toBeUndefined();
    expect(sanitizeWsCloseCode(1006)).toBeUndefined();
    expect(sanitizeWsCloseCode(1015)).toBeUndefined();
    expect(sanitizeWsCloseCode(999)).toBeUndefined();
  });
});

describe.each(["tcp", "unix"] as const)("end-to-end tunnel over %s local target", (mode) => {
  it("handles concurrent HTTP, 1.5MB flow-controlled binary, 206 Range, abort, and WS proxying", async () => {
    const app = await createLocalAppFixture(mode);
    cleanups.push(() => app.close());

    const hub = await createHubFixture("/subpath");
    cleanups.push(() => hub.close());

    const statuses: TunnelAgentStatus[] = [];
    let telemetryCounter = 0;

    const agent = new TunnelAgentClient({
      hubUrl: hub.hubUrl,
      nodeId: "node-alpha",
      nodeSecret: "super-secret-123",
      target: app.target,
      telemetryIntervalMs: 60_000,
      heartbeatIntervalMs: 120,
      heartbeatTimeoutMs: 500,
      getTelemetry: () => {
        telemetryCounter += 1;
        return {
          timestamp: Date.now(),
          version: "0.1.0",
          platform: process.platform,
          arch: process.arch,
          capabilities: { codex: true, claude: true, desktop: false, serverPlugins: true },
          projects: telemetryCounter,
          activeRuns: 1,
          pendingApprovals: 0,
          activeTerminals: 2,
          desktopRunning: false
        };
      },
      onStatusChange: (status) => {
        statuses.push(status);
      }
    });
    cleanups.push(() => agent.stop());

    agent.start();

    await waitFor(() => agent.status === "connected" && hub.connections.length === 1);
    const conn = hub.connections[0]!;
    expect(conn.authHeader).toBe("Bearer node-alpha.super-secret-123");
    expect(conn.hellos).toHaveLength(1);
    expect(conn.telemetries.length).toBeGreaterThanOrEqual(1);

    // 1. Concurrent HTTP JSON requests + header sanitization/injection
    const jsonResults = await Promise.all(
      Array.from({ length: 6 }, async (_, idx) => {
        const res = await conn.mux.requestHttp({
          method: "POST",
          path: `/api/json?q=item-${idx}`,
          headers: {
            "content-type": "application/json",
            "proxy-authorization": "should-be-stripped",
            "x-local-trust": "spoofed-attempt"
          },
          body: Buffer.from(JSON.stringify({ idx }))
        });
        const body = await collectReadable(res.body);
        return { statusCode: res.statusCode, json: JSON.parse(body.toString("utf8")) };
      })
    );

    for (let idx = 0; idx < jsonResults.length; idx += 1) {
      const entry = jsonResults[idx]!;
      expect(entry.statusCode).toBe(200);
      expect(entry.json).toEqual({
        method: "POST",
        query: `item-${idx}`,
        host: "127.0.0.1",
        injected: "secret-local-token",
        hopByHop: null,
        body: { idx }
      });
    }

    // 2. 1.5 MB binary upload + download exercising WINDOW_UPDATE flow control
    const largeSize = 1_536 * 1024; // 1.5 MiB > DEFAULT_STREAM_WINDOW (256 KiB)
    expect(largeSize).toBeGreaterThan(DEFAULT_STREAM_WINDOW * 4);
    const largePayload = crypto.randomBytes(largeSize);
    const expectedHash = sha256(largePayload);
    const windowUpdatesBefore = conn.windowUpdateFrames;

    const binRes = await conn.mux.requestHttp({
      method: "POST",
      path: "/api/echo-binary",
      headers: {
        "content-type": "application/octet-stream",
        "content-length": String(largePayload.byteLength)
      },
      body: Readable.from(
        (function* () {
          for (let off = 0; off < largePayload.byteLength; off += 48 * 1024) {
            yield largePayload.subarray(off, Math.min(off + 48 * 1024, largePayload.byteLength));
          }
        })()
      )
    });
    expect(binRes.statusCode).toBe(200);
    const echoedBinary = await collectReadable(binRes.body);
    expect(echoedBinary.byteLength).toBe(largeSize);
    expect(sha256(echoedBinary)).toBe(expectedHash);
    expect(binRes.headers["x-received-sha256"]).toBe(expectedHash);
    // Agent must have sent multiple WINDOW_UPDATE frames to accept 1.5 MiB upload
    expect(conn.windowUpdateFrames - windowUpdatesBefore).toBeGreaterThanOrEqual(10);

    // 3. HTTP 206 Partial Content Range request
    const fullRangeRes = await conn.mux.requestHttp({
      method: "GET",
      path: "/api/range",
      headers: {}
    });
    const fullAsset = await collectReadable(fullRangeRes.body);
    expect(fullRangeRes.statusCode).toBe(200);

    const partialRes = await conn.mux.requestHttp({
      method: "GET",
      path: "/api/range",
      headers: { range: "bytes=1024-4095" }
    });
    const partialBody = await collectReadable(partialRes.body);
    expect(partialRes.statusCode).toBe(206);
    expect(partialRes.headers["content-range"]).toBe(
      `bytes 1024-4095/${fullAsset.byteLength}`
    );
    expect(partialBody.equals(fullAsset.subarray(1024, 4096))).toBe(true);

    // 4. Client-aborted streaming response triggers STREAM_RST and aborts local upstream
    const abortCtrl = new AbortController();
    const slowRes = await conn.mux.requestHttp({
      method: "GET",
      path: "/api/slow-stream",
      headers: {},
      signal: abortCtrl.signal
    });
    expect(slowRes.statusCode).toBe(200);

    const streamErrPromise = new Promise<Error>((resolve) => {
      slowRes.body.on("error", (err) => resolve(err));
    });

    const firstChunk = await new Promise<Buffer>((resolve, reject) => {
      slowRes.body.once("data", (chunk: Buffer) => resolve(chunk));
      slowRes.body.once("error", reject);
    });
    expect(firstChunk.toString("utf8")).toContain("chunk-0");

    abortCtrl.abort("client-navigated-away");
    const streamErr = await streamErrPromise;
    expect(streamErr).toBeInstanceOf(TunnelStreamError);
    await waitFor(() => app.abortedStreamPaths.includes("/api/slow-stream"));

    // 5. Bidirectional text + binary WebSocket proxying (with colon in query string!)
    const wsHandle = await conn.mux.openWebSocket({
      path: "/ws/echo?since=2026-01-01T00:00:00Z",
      headers: { "x-local-trust": "spoofed" },
      protocols: ["codex-v1"]
    });
    expect(wsHandle.protocol).toBe("codex-v1");

    const wsMessages: Array<{ data: Buffer; isBinary: boolean }> = [];
    wsHandle.onMessage((data, isBinary) => {
      wsMessages.push({ data, isBinary });
    });

    await waitFor(() => wsMessages.length >= 1);
    const welcome = JSON.parse(wsMessages[0]!.data.toString("utf8"));
    expect(welcome).toEqual({
      welcome: true,
      since: "2026-01-01T00:00:00Z",
      injected: "secret-local-token"
    });
    expect(wsMessages[0]!.isBinary).toBe(false);

    wsHandle.send("hello-tunnel-text", false);
    const binFrame = Buffer.from([0xde, 0xad, 0xbe, 0xef, 0x00, 0x11]);
    wsHandle.send(binFrame, true);

    await waitFor(() => wsMessages.length >= 3);
    expect(wsMessages[1]!.isBinary).toBe(false);
    expect(wsMessages[1]!.data.toString("utf8")).toBe("hello-tunnel-text");
    expect(wsMessages[2]!.isBinary).toBe(true);
    expect(wsMessages[2]!.data.equals(binFrame)).toBe(true);

    const wsClosedPromise = new Promise<{ code: number; reason: string }>((resolve) => {
      wsHandle.onClose((code, reason) => resolve({ code, reason }));
    });
    wsHandle.send("close-me-4002", false);
    const closedInfo = await wsClosedPromise;
    expect(closedInfo).toEqual({ code: 4002, reason: "custom-close" });

    // 6. Upstream WS 401 and 503 rejections propagate statusCode
    await expect(
      conn.mux.openWebSocket({ path: "/ws/reject-401", headers: {} })
    ).rejects.toMatchObject({
      name: "TunnelWsOpenError",
      statusCode: 401
    } satisfies Partial<TunnelWsOpenError>);

    await expect(
      conn.mux.openWebSocket({ path: "/ws/reject-503", headers: {} })
    ).rejects.toMatchObject({
      name: "TunnelWsOpenError",
      statusCode: 503
    } satisfies Partial<TunnelWsOpenError>);

    // 7. Heartbeat ping/pong and explicit telemetry push
    await waitFor(() => conn.pings.length >= 1);
    const pushed = await agent.pushTelemetryNow();
    expect(pushed).toBe(true);
    await waitFor(() => conn.telemetries.length >= 2);
    expect(conn.telemetries[conn.telemetries.length - 1]!.projects).toBeGreaterThanOrEqual(2);

    // Ensure no leaked streams after all operations finished
    await waitFor(() => conn.mux.activeStreamCount === 0);
    expect(statuses).toContain("connecting");
    expect(statuses).toContain("connected");
  });
});

describe("reconnect, heartbeat timeout, and auth failure handling", () => {
  it("automatically reconnects after server disconnect and after heartbeat timeout", async () => {
    const app = await createLocalAppFixture("tcp");
    cleanups.push(() => app.close());

    const hub = await createHubFixture();
    cleanups.push(() => hub.close());

    const statuses: TunnelAgentStatus[] = [];
    const agent = new TunnelAgentClient({
      hubUrl: hub.hubUrl,
      nodeId: "node-reconn",
      nodeSecret: "secret-reconn",
      target: app.target,
      heartbeatIntervalMs: 100,
      heartbeatTimeoutMs: 150,
      telemetryIntervalMs: 60_000,
      onStatusChange: (status) => statuses.push(status)
    });
    cleanups.push(() => agent.stop());

    agent.start();
    await waitFor(() => agent.status === "connected" && hub.connections.length === 1);

    // Force disconnect from hub side -> agent should reconnect
    hub.connections[0]!.ws.terminate();
    await waitFor(() => hub.connections.length === 2 && agent.status === "connected", 6_000);

    // Verify HTTP works on the reconnected tunnel
    const res = await hub.connections[1]!.mux.requestHttp({
      method: "GET",
      path: "/api/json?q=after-reconnect",
      headers: {}
    });
    const body = JSON.parse((await collectReadable(res.body)).toString("utf8"));
    expect(body.query).toBe("after-reconnect");

    // Stop responding to pings -> heartbeat watchdog should terminate & reconnect
    hub.setBehavior({ respondToPing: false });
    await waitFor(() => hub.connections.length === 3, 6_000);
    hub.setBehavior({ respondToPing: true });
    await waitFor(() => agent.status === "connected", 6_000);
    expect(statuses).toContain("reconnecting");
  });

  it("stops reconnecting on hello_ack auth_failed and on WS close 4001", async () => {
    const app = await createLocalAppFixture("tcp");
    cleanups.push(() => app.close());

    const hub = await createHubFixture();
    cleanups.push(() => hub.close());

    // Case 1: hello_ack { ok: false, reason: "auth_failed" }
    hub.setBehavior({ rejectAuth: "hello_ack" });
    const statuses1: Array<{ status: TunnelAgentStatus; detail?: string }> = [];
    const agent1 = new TunnelAgentClient({
      hubUrl: hub.hubUrl,
      nodeId: "node-bad",
      nodeSecret: "wrong",
      target: app.target,
      onStatusChange: (status, detail) =>
        statuses1.push({ status, ...(detail !== undefined ? { detail } : {}) })
    });
    cleanups.push(() => agent1.stop());

    agent1.start();
    await waitFor(() => agent1.status === "auth_failed");
    await new Promise((r) => setTimeout(r, 700));
    expect(hub.connections).toHaveLength(1);
    expect(statuses1.some((s) => s.status === "reconnecting")).toBe(false);

    // Case 2: WS close 4001
    hub.setBehavior({ rejectAuth: "ws_4001" });
    const statuses2: TunnelAgentStatus[] = [];
    const agent2 = new TunnelAgentClient({
      hubUrl: hub.hubUrl,
      nodeId: "node-bad-2",
      nodeSecret: "wrong",
      target: app.target,
      onStatusChange: (status) => statuses2.push(status)
    });
    cleanups.push(() => agent2.stop());

    agent2.start();
    await waitFor(() => agent2.status === "auth_failed");
    await new Promise((r) => setTimeout(r, 700));
    expect(hub.connections).toHaveLength(2);
    expect(statuses2).not.toContain("reconnecting");
  });
});
