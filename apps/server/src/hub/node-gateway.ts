import { timingSafeEqual } from "node:crypto";
import http from "node:http";
import type { Readable } from "node:stream";
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import {
  createLocalWsHandler,
  rawDataToBuffer,
  sanitizeWsCloseCode,
  TunnelStreamError,
  TunnelWsOpenError,
  type HttpHeaders,
  type TunnelWsHandle,
  type TunnelWsIncoming
} from "@codex-omni/node-tunnel";
import { TUNNEL_ACTOR_HEADER, TUNNEL_AUTH_HEADER } from "../auth.js";
import type { ListenTarget } from "../server-app.js";
import type { HubStore } from "./hub-store.js";
import type { TunnelBroker } from "./tunnel-broker.js";

export interface NodeGatewayOptions {
  hubStore: HubStore;
  broker: TunnelBroker;
  auth: preHandlerHookHandler;
  localNodeEnabled: boolean;
  getLocalListenTarget: () => ListenTarget | null;
  localTunnelAuthSecret?: string;
  devToken?: string;
}

const MAX_GATEWAY_BODY_BYTES = 64 * 1024 * 1024;

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "te",
  "trailer",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection"
]);

const REMOTE_REQUEST_STRIP_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  "host",
  "cookie",
  "authorization",
  "x-csrf-token",
  TUNNEL_AUTH_HEADER,
  TUNNEL_ACTOR_HEADER
]);

const LOCAL_REQUEST_STRIP_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  "host",
  TUNNEL_AUTH_HEADER,
  TUNNEL_ACTOR_HEADER
]);

const REMOTE_RESPONSE_STRIP_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  "set-cookie"
]);

const WS_PROXY_ROUTES = [
  { route: "/api/nodes/:nodeId/api/ws", upstream: "/api/ws" },
  { route: "/api/nodes/:nodeId/api/terminal/ws", upstream: "/api/terminal/ws" },
  { route: "/api/nodes/:nodeId/api/terminal-chat/ws", upstream: "/api/terminal-chat/ws" },
  { route: "/api/nodes/:nodeId/api/desktop/ws", upstream: "/api/desktop/ws" }
] as const;

type BrowserWsLike = {
  readonly readyState: number;
  readonly OPEN: number;
  send(data: Buffer | string, options?: { binary?: boolean }): void;
  close(code?: number, reason?: string): void;
  on(event: "message", cb: (data: Buffer | ArrayBuffer | Buffer[], isBinary: boolean) => void): unknown;
  on(event: "close", cb: (code: number, reason: Buffer) => void): unknown;
  on(event: "error", cb: (err: Error) => void): unknown;
};

function parseConnectionTokens(value: string | string[] | undefined): Set<string> {
  const tokens = new Set<string>();
  if (!value) return tokens;
  const list = Array.isArray(value) ? value : [value];
  for (const entry of list) {
    for (const part of entry.split(",")) {
      const clean = part.trim().toLowerCase();
      if (clean) tokens.add(clean);
    }
  }
  return tokens;
}

function filterHeaders(
  input: Record<string, string | string[] | undefined>,
  stripSet: Set<string>
): HttpHeaders {
  const connTokens = parseConnectionTokens(input["connection"] ?? input["Connection"]);
  const out: HttpHeaders = {};
  for (const [rawKey, value] of Object.entries(input)) {
    if (value === undefined) continue;
    const key = rawKey.toLowerCase();
    if (stripSet.has(key) || connTokens.has(key) || key.startsWith("proxy-")) {
      continue;
    }
    out[key] = value;
  }
  return out;
}

function verifyDevBearerToken(req: FastifyRequest, configuredToken?: string): boolean {
  const expected = (configuredToken ?? process.env.CODEX_OMNI_PLUGIN_DEV_TOKEN ?? "").trim();
  if (!expected) return false;
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.byteLength !== providedBuf.byteLength) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

function extractQueryString(rawUrl: string): string {
  const qIdx = rawUrl.indexOf("?");
  return qIdx >= 0 ? rawUrl.slice(qIdx) : "";
}

function hasRequestBody(req: FastifyRequest): boolean {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD") return false;
  const contentLength = req.headers["content-length"];
  const transferEncoding = req.headers["transfer-encoding"];
  if (transferEncoding !== undefined) return true;
  if (contentLength !== undefined && contentLength !== "0") return true;
  return false;
}

function truncateCloseReason(reason: string): string {
  if (!reason) return "";
  const buf = Buffer.from(reason, "utf8");
  if (buf.byteLength <= 123) return reason;
  let end = 123;
  while (end > 0 && ((buf[end] ?? 0) & 0xc0) === 0x80) {
    end -= 1;
  }
  return buf.subarray(0, end).toString("utf8");
}

function closeBrowserSocket(socket: BrowserWsLike, code?: number, reason = ""): void {
  if (socket.readyState !== socket.OPEN && socket.readyState !== 0) return;
  try {
    const valid = sanitizeWsCloseCode(code);
    if (valid !== undefined) {
      socket.close(valid, truncateCloseReason(reason));
    } else {
      socket.close();
    }
  } catch {
    // ignore close errors on closing sockets
  }
}

function parseRequestedProtocols(req: FastifyRequest): string[] | undefined {
  const raw = req.headers["sec-websocket-protocol"];
  if (!raw) return undefined;
  const items = (Array.isArray(raw) ? raw : [raw])
    .flatMap((v) => v.split(","))
    .map((v) => v.trim())
    .filter(Boolean);
  return items.length > 0 ? items : undefined;
}

function invokePreHandler(
  app: FastifyInstance,
  fn: preHandlerHookHandler,
  req: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const done = (err?: Error) => (err ? reject(err) : resolve());
    const result: unknown = fn.call(app, req, reply, done);
    if (result && typeof (result as { then?: unknown }).then === "function") {
      (result as Promise<unknown>).then(() => resolve(), reject);
    }
  });
}

function createBrowserWsIncomingAdapter(
  socket: BrowserWsLike,
  path: string,
  headers: HttpHeaders,
  protocols?: string[]
): TunnelWsIncoming {
  const messageListeners = new Set<(data: Buffer, isBinary: boolean) => void>();
  const closeListeners = new Set<(code: number, reason: string) => void>();
  const pendingFromClient: Array<{ data: Buffer; isBinary: boolean }> = [];
  let accepted = false;
  let closed = false;

  const fireClose = (code: number, reason: string) => {
    if (closed) return;
    closed = true;
    pendingFromClient.length = 0;
    for (const cb of closeListeners) {
      try {
        cb(code, reason);
      } catch {
        // ignore
      }
    }
    closeListeners.clear();
    messageListeners.clear();
  };

  socket.on("message", (raw, isBinary) => {
    if (closed) return;
    const data = rawDataToBuffer(raw);
    if (!accepted || messageListeners.size === 0) {
      pendingFromClient.push({ data, isBinary });
      return;
    }
    for (const cb of messageListeners) {
      try {
        cb(data, isBinary);
      } catch {
        // ignore
      }
    }
  });

  socket.on("close", (code, reasonBuf) => {
    const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString("utf8") : "";
    fireClose(code, reason);
  });

  socket.on("error", (err) => {
    fireClose(1006, err.message || "Browser WebSocket error");
  });

  return {
    streamId: 0,
    path,
    headers,
    ...(protocols ? { protocols } : {}),
    get closed() {
      return closed;
    },
    accept() {
      if (closed || accepted) return;
      accepted = true;
      if (pendingFromClient.length > 0 && messageListeners.size > 0) {
        const queued = pendingFromClient.splice(0, pendingFromClient.length);
            for (const item of queued) {
          for (const cb of messageListeners) {
            try {
              cb(item.data, item.isBinary);
            } catch {
              // ignore
            }
          }
        }
      }
    },
    reject(statusCode = 502, error = "Upstream WebSocket rejected") {
      if (closed) return;
      closed = true;
      pendingFromClient.length = 0;
        closeBrowserSocket(socket, statusCode === 404 ? 4404 : 4503, error);
    },
    send(data, isBinary) {
      if (closed || socket.readyState !== socket.OPEN) return;
      try {
        const buf = Buffer.isBuffer(data)
          ? data
          : typeof data === "string"
            ? Buffer.from(data, "utf8")
            : Buffer.from(data.buffer, data.byteOffset, data.byteLength);
        socket.send(isBinary ? buf : buf.toString("utf8"), { binary: isBinary });
      } catch {
        fireClose(1011, "Failed to write to browser WebSocket");
      }
    },
    close(code = 1000, reason = "") {
      if (closed) return;
      closed = true;
      pendingFromClient.length = 0;
        closeBrowserSocket(socket, code, reason);
    },
    onMessage(cb) {
      messageListeners.add(cb);
      if (accepted && pendingFromClient.length > 0) {
        const queued = pendingFromClient.splice(0, pendingFromClient.length);
            for (const item of queued) {
          try {
            cb(item.data, item.isBinary);
          } catch {
            // ignore
          }
        }
      }
      return () => {
        messageListeners.delete(cb);
      };
    },
    onClose(cb) {
      closeListeners.add(cb);
      return () => {
        closeListeners.delete(cb);
      };
    }
  };
}

export async function registerNodeGateway(
  app: FastifyInstance,
  options: NodeGatewayOptions
): Promise<void> {
  const {
    hubStore,
    broker,
    auth,
    localNodeEnabled,
    getLocalListenTarget,
    localTunnelAuthSecret,
    devToken
  } = options;

  const gatewayHttpAuth: preHandlerHookHandler = async (req, reply) => {
    const params = req.params as { nodeId?: string; "*"?: string };
    const wildcard = params["*"] ?? "";
    if (
      req.method.toUpperCase() === "PUT" &&
      wildcard === "plugins/_dev/hot-push" &&
      verifyDevBearerToken(req, devToken)
    ) {
      req.user = { id: "plugin-dev", username: "plugin-dev", role: "admin" };
      req.authSessionId = "plugin-dev";
      return;
    }
    await invokePreHandler(app, auth, req, reply);
  };

  // Encapsulated plugin with raw stream content-type parser so binary bodies stream unmodified
  await app.register(async (scoped) => {
    scoped.removeAllContentTypeParsers();
    scoped.addContentTypeParser("*", (_req, payload, done) => done(null, payload));

    scoped.all(
      "/api/nodes/:nodeId/api/*",
      { preHandler: gatewayHttpAuth, bodyLimit: MAX_GATEWAY_BODY_BYTES },
      async (req, reply) => {
        const params = req.params as { nodeId: string; "*"?: string };
        const nodeId = params.nodeId;
        const wildcard = params["*"] ?? "";
        const search = extractQueryString(req.url);
        const targetPath = `/api/${wildcard}${search}`;
        const actor = req.user?.username ?? "hub-admin";
        const bodyStream = hasRequestBody(req) ? (req.body as Readable) : undefined;

        if (nodeId === "local") {
          if (!localNodeEnabled) {
            return reply.code(404).send({
              code: "NODE_NOT_FOUND",
              nodeId,
              error: "主控未启用本机节点"
            });
          }

          const target = getLocalListenTarget();
          if (!target || (!target.socketPath && target.port === undefined)) {
            return reply.code(503).send({
              code: "NODE_OFFLINE",
              nodeId,
              error: "本机节点服务尚未就绪"
            });
          }

          const forwardedHeaders = filterHeaders(
            req.headers as Record<string, string | string[] | undefined>,
            LOCAL_REQUEST_STRIP_HEADERS
          );
          if (localTunnelAuthSecret) {
            delete forwardedHeaders["cookie"];
            delete forwardedHeaders["x-csrf-token"];
            delete forwardedHeaders["authorization"];
            forwardedHeaders[TUNNEL_AUTH_HEADER] = localTunnelAuthSecret;
            forwardedHeaders[TUNNEL_ACTOR_HEADER] = actor;
          }
          forwardedHeaders["host"] = "127.0.0.1";

          const reqOpts: http.RequestOptions = target.socketPath
            ? {
                socketPath: target.socketPath,
                method: req.method,
                path: targetPath,
                headers: forwardedHeaders
              }
            : {
                host: target.host ?? "127.0.0.1",
                port: target.port,
                method: req.method,
                path: targetPath,
                headers: forwardedHeaders
              };

          reply.hijack();
          await new Promise<void>((resolve) => {
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              resolve();
            };

            const upstreamReq = http.request(reqOpts, (upstreamRes) => {
              const responseHeaders = filterHeaders(
                upstreamRes.headers as Record<string, string | string[] | undefined>,
                HOP_BY_HOP_HEADERS
              );
              if (!reply.raw.headersSent) {
                reply.raw.writeHead(upstreamRes.statusCode ?? 200, responseHeaders);
              }
              upstreamRes.on("error", () => {
                if (!reply.raw.writableEnded) reply.raw.destroy();
                finish();
              });
              upstreamRes.on("end", finish);
              upstreamRes.pipe(reply.raw);
            });

            reply.raw.on("close", () => {
              if (!reply.raw.writableEnded) {
                upstreamReq.destroy();
              }
              finish();
            });

            upstreamReq.on("error", (err) => {
              if (!reply.raw.headersSent) {
                reply.raw.writeHead(502, { "content-type": "application/json; charset=utf-8" });
                reply.raw.end(
                  JSON.stringify({
                    code: "LOCAL_PROXY_ERROR",
                    nodeId,
                    error: err.message || "本机节点代理请求失败"
                  })
                );
              } else if (!reply.raw.writableEnded) {
                reply.raw.destroy();
              }
              finish();
            });

            if (bodyStream) {
              bodyStream.on("error", () => {
                upstreamReq.destroy();
                finish();
              });
              bodyStream.pipe(upstreamReq);
            } else {
              upstreamReq.end();
            }
          });
          return;
        }

        // Remote node lookup
        const node = hubStore.getNode(nodeId);
        if (!node) {
          return reply.code(404).send({
            code: "NODE_NOT_FOUND",
            nodeId,
            error: "客户端节点不存在"
          });
        }
        if (!node.enabled) {
          return reply.code(403).send({
            code: "NODE_DISABLED",
            nodeId,
            error: "客户端节点已禁用"
          });
        }

        const mux = broker.getMux(nodeId);
        if (!mux) {
          return reply.code(503).send({
            code: "NODE_OFFLINE",
            nodeId,
            lastSeenAt: node.lastSeenAt,
            error: "客户端节点离线，等待重连"
          });
        }

        const forwardedHeaders = filterHeaders(
          req.headers as Record<string, string | string[] | undefined>,
          REMOTE_REQUEST_STRIP_HEADERS
        );
        forwardedHeaders[TUNNEL_ACTOR_HEADER] = actor;

        const ac = new AbortController();
        const onClientAbort = () => {
          if (!reply.raw.writableEnded) {
            ac.abort("Client disconnected");
          }
        };
        req.raw.on("aborted", onClientAbort);
        reply.raw.on("close", onClientAbort);

        let upstream;
        try {
          upstream = await mux.requestHttp({
            method: req.method,
            path: targetPath,
            headers: forwardedHeaders,
            ...(bodyStream ? { body: bodyStream } : {}),
            signal: ac.signal
          });
        } catch (err) {
          req.raw.off("aborted", onClientAbort);
          reply.raw.off("close", onClientAbort);
          if (ac.signal.aborted) {
            return;
          }
          const isOffline =
            err instanceof TunnelStreamError && err.code === "TUNNEL_CLOSED";
          if (isOffline) {
            return reply.code(503).send({
              code: "NODE_OFFLINE",
              nodeId,
              lastSeenAt: node.lastSeenAt,
              error: "客户端节点连接已断开"
            });
          }
          const isTimeout =
            err instanceof TunnelStreamError && err.code === "HEAD_TIMEOUT";
          return reply.code(isTimeout ? 504 : 502).send({
            code: isTimeout ? "NODE_TIMEOUT" : "NODE_PROXY_ERROR",
            nodeId,
            error: err instanceof Error ? err.message : "节点请求转发失败"
          });
        }

        reply.hijack();
        const responseHeaders = filterHeaders(
          upstream.headers as Record<string, string | string[] | undefined>,
          REMOTE_RESPONSE_STRIP_HEADERS
        );
        reply.raw.writeHead(upstream.statusCode, upstream.statusMessage || undefined, responseHeaders);

        await new Promise<void>((resolve) => {
          let settled = false;
          const finish = () => {
            if (settled) return;
            settled = true;
            req.raw.off("aborted", onClientAbort);
            reply.raw.off("close", onClientAbort);
            resolve();
          };

          upstream.body.on("error", () => {
            if (!reply.raw.writableEnded) {
              reply.raw.destroy();
            }
            finish();
          });
          reply.raw.on("error", () => {
            upstream.cancel("Client write error");
            finish();
          });
          reply.raw.on("finish", finish);
          reply.raw.on("close", () => {
            if (!reply.raw.writableEnded) {
              upstream.cancel("Client disconnected");
            }
            finish();
          });

          upstream.body.pipe(reply.raw);
        });
      }
    );
  });

  // 4 WebSocket proxy routes
  for (const { route, upstream } of WS_PROXY_ROUTES) {
    app.get(route, { websocket: true, preValidation: auth }, (rawSocket, req) => {
      const socket = rawSocket as unknown as BrowserWsLike;
      const params = req.params as { nodeId: string };
      const nodeId = params.nodeId;
      const search = extractQueryString(req.url);
      const targetPath = `${upstream}${search}`;
      const actor = req.user?.username ?? "hub-admin";
      const protocols = parseRequestedProtocols(req);

      if (nodeId === "local") {
        if (!localNodeEnabled) {
          closeBrowserSocket(socket, 4404, "Local node disabled");
          return;
        }
        const target = getLocalListenTarget();
        if (!target || (!target.socketPath && target.port === undefined)) {
          closeBrowserSocket(socket, 4503, "Local server unavailable");
          return;
        }

        const forwardedHeaders = filterHeaders(
          req.headers as Record<string, string | string[] | undefined>,
          LOCAL_REQUEST_STRIP_HEADERS
        );
        const injectHeaders: Record<string, string> = {};
        if (localTunnelAuthSecret) {
          delete forwardedHeaders["cookie"];
          delete forwardedHeaders["x-csrf-token"];
          delete forwardedHeaders["authorization"];
          injectHeaders[TUNNEL_AUTH_HEADER] = localTunnelAuthSecret;
          injectHeaders[TUNNEL_ACTOR_HEADER] = actor;
        }

        const handler = createLocalWsHandler({
          ...target,
          ...(Object.keys(injectHeaders).length > 0 ? { injectHeaders } : {})
        });
        const incoming = createBrowserWsIncomingAdapter(
          socket,
          targetPath,
          forwardedHeaders,
          protocols
        );
        void handler(incoming);
        return;
      }

      const node = hubStore.getNode(nodeId);
      if (!node) {
        closeBrowserSocket(socket, 4404, "Node not found");
        return;
      }
      if (!node.enabled) {
        closeBrowserSocket(socket, 4403, "Node disabled");
        return;
      }

      const mux = broker.getMux(nodeId);
      if (!mux) {
        closeBrowserSocket(socket, 4503, "Node offline");
        return;
      }

      const forwardedHeaders = filterHeaders(
        req.headers as Record<string, string | string[] | undefined>,
        REMOTE_REQUEST_STRIP_HEADERS
      );
      forwardedHeaders[TUNNEL_ACTOR_HEADER] = actor;

      // Buffer any client messages sent while the tunneled WS handshake is in-flight
      const pendingMessages: Array<{ data: Buffer; isBinary: boolean }> = [];
          let tunnelWs: TunnelWsHandle | null = null;
      let browserClosed = false;

      socket.on("message", (raw, isBinary) => {
        if (browserClosed) return;
        const data = rawDataToBuffer(raw);
        if (tunnelWs) {
          if (!tunnelWs.closed) {
            tunnelWs.send(data, isBinary);
          }
        } else {
          pendingMessages.push({ data, isBinary });
            }
      });

      socket.on("close", (code, reasonBuf) => {
        browserClosed = true;
        pendingMessages.length = 0;
        const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString("utf8") : "";
        if (tunnelWs && !tunnelWs.closed) {
          tunnelWs.close(sanitizeWsCloseCode(code) ?? 1000, reason);
        }
      });

      socket.on("error", (err) => {
        browserClosed = true;
        pendingMessages.length = 0;
        if (tunnelWs && !tunnelWs.closed) {
          tunnelWs.close(1011, err.message || "Browser WebSocket error");
        }
      });

      void mux
        .openWebSocket({
          path: targetPath,
          headers: forwardedHeaders,
          ...(protocols ? { protocols } : {})
        })
        .then((handle) => {
          if (browserClosed) {
            if (!handle.closed) handle.close(1000, "Client closed");
            return;
          }
          tunnelWs = handle;

          handle.onMessage((data, isBinary) => {
            if (browserClosed || socket.readyState !== socket.OPEN) return;
            try {
              socket.send(isBinary ? data : data.toString("utf8"), { binary: isBinary });
            } catch {
              browserClosed = true;
              if (!handle.closed) handle.close(1011, "Client write error");
            }
          });

          handle.onClose((code, reason) => {
            if (browserClosed) return;
            browserClosed = true;
            closeBrowserSocket(socket, code, reason);
          });

          if (pendingMessages.length > 0) {
            const queued = pendingMessages.splice(0, pendingMessages.length);
            for (const msg of queued) {
              if (!handle.closed) {
                handle.send(msg.data, msg.isBinary);
              }
            }
          }
        })
        .catch((err) => {
          pendingMessages.length = 0;
          if (browserClosed) return;
          browserClosed = true;
          const message = err instanceof Error ? err.message : "Failed to open tunneled WebSocket";
          const code =
            err instanceof TunnelWsOpenError && err.statusCode === 404 ? 4404 : 4503;
          closeBrowserSocket(socket, code, message);
        });
    });
  }
}
