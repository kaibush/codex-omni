import http from "node:http";
import net from "node:net";
import WebSocket from "ws";
import {
  rawDataToBuffer,
  type TunnelHttpHandler,
  type TunnelHttpIncoming,
  type TunnelWsHandler,
  type TunnelWsIncoming
} from "./mux.js";
import type { HttpHeaders } from "./protocol.js";

export interface LocalTarget {
  host?: string;
  port?: number;
  socketPath?: string;
  injectHeaders?: Record<string, string>;
}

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

const WS_HANDSHAKE_STRIP_HEADERS = new Set([
  ...HOP_BY_HOP_HEADERS,
  "host",
  "sec-websocket-key",
  "sec-websocket-version",
  "sec-websocket-extensions",
  "sec-websocket-protocol"
]);

function parseConnectionHeaderTokens(value: string | string[] | undefined): Set<string> {
  const tokens = new Set<string>();
  if (!value) return tokens;
  const list = Array.isArray(value) ? value : [value];
  for (const item of list) {
    for (const token of item.split(",")) {
      const trimmed = token.trim().toLowerCase();
      if (trimmed) tokens.add(trimmed);
    }
  }
  return tokens;
}

function sanitizeHttpHeaders(
  input: Record<string, string | string[] | undefined>,
  stripSet: Set<string>,
  injectHeaders?: Record<string, string>,
  forceHost?: string
): HttpHeaders {
  const connectionTokens = parseConnectionHeaderTokens(
    input["connection"] ?? input["Connection"]
  );
  const out: HttpHeaders = {};

  for (const [rawKey, value] of Object.entries(input)) {
    if (value === undefined) continue;
    const key = rawKey.toLowerCase();
    if (stripSet.has(key) || connectionTokens.has(key) || key.startsWith("proxy-")) {
      continue;
    }
    out[key] = value;
  }

  if (injectHeaders) {
    for (const [rawKey, value] of Object.entries(injectHeaders)) {
      out[rawKey.toLowerCase()] = value;
    }
  }

  if (forceHost !== undefined) {
    out["host"] = forceHost;
  }

  return out;
}

function normalizePath(rawPath: string): string {
  if (!rawPath) return "/";
  return rawPath.startsWith("/") ? rawPath : `/${rawPath}`;
}

export function sanitizeWsCloseCode(code: number | undefined): number | undefined {
  if (code === undefined || !Number.isInteger(code)) return undefined;
  if (code >= 1000 && code <= 1014 && code !== 1004 && code !== 1005 && code !== 1006) {
    return code;
  }
  if (code >= 3000 && code <= 4999) {
    return code;
  }
  return undefined;
}

function truncateUtf8(input: string, maxBytes: number): string {
  if (!input) return "";
  const buf = Buffer.from(input, "utf8");
  if (buf.byteLength <= maxBytes) return input;
  let end = maxBytes;
  // Avoid splitting a multi-byte UTF-8 character (continuation bytes match 10xxxxxx)
  while (end > 0 && ((buf[end] ?? 0) & 0xc0) === 0x80) {
    end -= 1;
  }
  return buf.subarray(0, end).toString("utf8");
}

export function createLocalHttpHandler(target: LocalTarget): TunnelHttpHandler {
  return (req: TunnelHttpIncoming) => {
    if (!target.socketPath && target.port === undefined) {
      req.reset("LocalTarget requires either socketPath or port", "INVALID_TARGET");
      return;
    }

    const headers = sanitizeHttpHeaders(
      req.head.headers,
      HOP_BY_HOP_HEADERS,
      target.injectHeaders,
      "127.0.0.1"
    );

    const requestOptions: http.RequestOptions = target.socketPath
      ? {
          socketPath: target.socketPath,
          method: req.head.method,
          path: normalizePath(req.head.path),
          headers
        }
      : {
          host: target.host ?? "127.0.0.1",
          port: target.port,
          method: req.head.method,
          path: normalizePath(req.head.path),
          headers
        };

    const upstreamReq = http.request(requestOptions);
    let activeRes: http.IncomingMessage | null = null;
    let finished = false;

    const disposeAbort = req.onAbort(() => {
      if (!upstreamReq.destroyed) {
        upstreamReq.destroy();
      }
      if (activeRes && !activeRes.destroyed) {
        activeRes.destroy();
      }
    });

    upstreamReq.on("error", (err) => {
      disposeAbort();
      if (finished || req.aborted) return;
      finished = true;
      req.reset(err.message || "Upstream HTTP request failed", "UPSTREAM_ERROR");
    });

    upstreamReq.on("response", (upstreamRes) => {
      activeRes = upstreamRes;
      if (req.aborted || finished) {
        upstreamRes.destroy();
        disposeAbort();
        return;
      }

      const responseHeaders = sanitizeHttpHeaders(upstreamRes.headers, HOP_BY_HOP_HEADERS);
      req.sendHead({
        statusCode: upstreamRes.statusCode ?? 200,
        statusMessage: upstreamRes.statusMessage ?? "",
        headers: responseHeaders
      });

      void (async () => {
        try {
          for await (const chunk of upstreamRes) {
            if (req.aborted || finished) {
              if (!upstreamRes.destroyed) upstreamRes.destroy();
              return;
            }
            const buf = Buffer.isBuffer(chunk)
              ? chunk
              : typeof chunk === "string"
                ? Buffer.from(chunk, "utf8")
                : Buffer.from(chunk as Uint8Array);
            if (buf.byteLength > 0) {
              await req.writeData(buf);
            }
          }
          if (!upstreamRes.complete && !req.aborted) {
            finished = true;
            req.reset("Upstream response terminated prematurely", "UPSTREAM_ABORTED");
            return;
          }
          if (!req.aborted && !finished) {
            finished = true;
            req.end();
          }
        } catch (err) {
          if (!req.aborted && !finished) {
            finished = true;
            const message = err instanceof Error ? err.message : String(err);
            req.reset(message, "UPSTREAM_STREAM_ERROR");
          }
        } finally {
          disposeAbort();
        }
      })();
    });

    req.body.on("data", (chunk: Buffer) => {
      if (upstreamReq.destroyed || upstreamReq.writableEnded) return;
      if (!upstreamReq.write(chunk)) {
        req.body.pause();
        upstreamReq.once("drain", () => {
          if (!req.body.destroyed) {
            req.body.resume();
          }
        });
      }
    });

    req.body.on("end", () => {
      if (!upstreamReq.destroyed && !upstreamReq.writableEnded) {
        upstreamReq.end();
      }
    });

    req.body.on("error", () => {
      if (!upstreamReq.destroyed) {
        upstreamReq.destroy();
      }
    });
  };
}

export function createLocalWsHandler(target: LocalTarget): TunnelWsHandler {
  return (incoming: TunnelWsIncoming) => {
    if (!target.socketPath && target.port === undefined) {
      incoming.reject(502, "LocalTarget requires either socketPath or port");
      return;
    }

    const normalizedPath = normalizePath(incoming.path);
    const headers = sanitizeHttpHeaders(
      incoming.headers,
      WS_HANDSHAKE_STRIP_HEADERS,
      target.injectHeaders
    );

    const protocols = incoming.protocols && incoming.protocols.length > 0 ? incoming.protocols : [];

    let upstreamWs: WebSocket;
    try {
      if (target.socketPath) {
        const socketPath = target.socketPath;
        // Using createConnection preserves full path & query strings even if they contain ':'
        // (ws+unix:// splits on ':' and drops anything after a second colon).
        upstreamWs = new WebSocket(`ws://127.0.0.1${normalizedPath}`, protocols, {
          headers,
          createConnection: () => net.connect({ path: socketPath })
        });
      } else {
        const host = target.host ?? "127.0.0.1";
        upstreamWs = new WebSocket(`ws://${host}:${target.port}${normalizedPath}`, protocols, {
          headers
        });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      incoming.reject(502, message);
      return;
    }

    let settled = false;

    upstreamWs.on("open", () => {
      if (settled) return;
      settled = true;
      if (incoming.closed) {
        upstreamWs.close();
        return;
      }
      incoming.accept(upstreamWs.protocol || undefined);
    });

    upstreamWs.on("unexpected-response", (_req, res) => {
      const statusCode = res.statusCode ?? 502;
      const statusMessage = res.statusMessage || `Unexpected upstream response: ${statusCode}`;
      res.resume();
      if (!settled) {
        settled = true;
        incoming.reject(statusCode, statusMessage);
      }
      try {
        upstreamWs.terminate();
      } catch {
        // ignore
      }
    });

    upstreamWs.on("error", (err) => {
      if (!settled) {
        settled = true;
        incoming.reject(502, err.message || "Upstream WebSocket connection failed");
      } else if (!incoming.closed) {
        incoming.close(1011, truncateUtf8(err.message || "Upstream WebSocket error", 123));
      }
    });

    upstreamWs.on("message", (data, isBinary) => {
      if (incoming.closed) return;
      incoming.send(rawDataToBuffer(data), isBinary);
    });

    upstreamWs.on("close", (code, reasonBuf) => {
      const reason = Buffer.isBuffer(reasonBuf) ? reasonBuf.toString("utf8") : "";
      if (!settled) {
        settled = true;
        incoming.reject(502, reason || `Upstream WebSocket closed before open (${code})`);
      } else if (!incoming.closed) {
        incoming.close(code, reason);
      }
    });

    incoming.onMessage((data, isBinary) => {
      if (upstreamWs.readyState === WebSocket.OPEN) {
        upstreamWs.send(isBinary ? data : data.toString("utf8"), { binary: isBinary });
      }
    });

    incoming.onClose((code, reason) => {
      if (upstreamWs.readyState === WebSocket.CONNECTING) {
        try {
          upstreamWs.terminate();
        } catch {
          // ignore
        }
        return;
      }
      if (upstreamWs.readyState === WebSocket.OPEN) {
        const validCode = sanitizeWsCloseCode(code);
        if (validCode !== undefined) {
          upstreamWs.close(validCode, truncateUtf8(reason, 123));
        } else {
          upstreamWs.close();
        }
      }
    });
  };
}
