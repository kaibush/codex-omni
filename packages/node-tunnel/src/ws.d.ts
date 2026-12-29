declare module "ws" {
  import type { EventEmitter } from "node:events";
  import type {
    ClientRequest,
    IncomingMessage,
    OutgoingHttpHeaders,
    Server as HttpServer
  } from "node:http";
  import type { Server as HttpsServer } from "node:https";
  import type { AddressInfo } from "node:net";
  import type { Duplex } from "node:stream";
  import type { URL } from "node:url";

  export type RawData = Buffer | ArrayBuffer | Buffer[];

  export interface ClientOptions {
    headers?: OutgoingHttpHeaders | undefined;
    handshakeTimeout?: number | undefined;
    maxPayload?: number | undefined;
    perMessageDeflate?: boolean | Record<string, unknown> | undefined;
    followRedirects?: boolean | undefined;
    maxRedirects?: number | undefined;
    origin?: string | undefined;
    protocolVersion?: number | undefined;
    rejectUnauthorized?: boolean | undefined;
    skipUTF8Validation?: boolean | undefined;
    createConnection?:
      | ((
          options: Record<string, unknown>,
          oncreate?: (err: Error | null, socket: Duplex) => void
        ) => Duplex)
      | undefined;
  }

  export interface SendOptions {
    mask?: boolean | undefined;
    binary?: boolean | undefined;
    compress?: boolean | undefined;
    fin?: boolean | undefined;
  }

  export interface ServerOptions {
    host?: string | undefined;
    port?: number | undefined;
    backlog?: number | undefined;
    server?: HttpServer | HttpsServer | undefined;
    path?: string | undefined;
    noServer?: boolean | undefined;
    clientTracking?: boolean | undefined;
    perMessageDeflate?: boolean | Record<string, unknown> | undefined;
    maxPayload?: number | undefined;
    skipUTF8Validation?: boolean | undefined;
    handleProtocols?:
      | ((protocols: Set<string>, request: IncomingMessage) => string | false)
      | undefined;
    verifyClient?:
      | ((
          info: { origin: string; secure: boolean; req: IncomingMessage },
          callback?: (res: boolean, code?: number, message?: string, headers?: OutgoingHttpHeaders) => void
        ) => boolean | void)
      | undefined;
  }

  export class WebSocket extends EventEmitter {
    static readonly CONNECTING: 0;
    static readonly OPEN: 1;
    static readonly CLOSING: 2;
    static readonly CLOSED: 3;

    readonly CONNECTING: 0;
    readonly OPEN: 1;
    readonly CLOSING: 2;
    readonly CLOSED: 3;

    readonly readyState: 0 | 1 | 2 | 3;
    readonly bufferedAmount: number;
    readonly protocol: string;
    readonly url: string;
    readonly extensions: string;
    binaryType: "nodebuffer" | "arraybuffer" | "fragments";

    constructor(address: string | URL, options?: ClientOptions);
    constructor(
      address: string | URL,
      protocols?: string | string[],
      options?: ClientOptions
    );

    send(
      data: string | Buffer | ArrayBuffer | ArrayBufferView | RawData,
      cb?: (err?: Error) => void
    ): void;
    send(
      data: string | Buffer | ArrayBuffer | ArrayBufferView | RawData,
      options: SendOptions,
      cb?: (err?: Error) => void
    ): void;

    close(code?: number, data?: string | Buffer): void;
    terminate(): void;
    ping(data?: unknown, mask?: boolean, cb?: (err: Error) => void): void;
    pong(data?: unknown, mask?: boolean, cb?: (err: Error) => void): void;
    pause(): void;
    resume(): void;

    on(event: "open", listener: () => void): this;
    on(event: "message", listener: (data: RawData, isBinary: boolean) => void): this;
    on(event: "close", listener: (code: number, reason: Buffer) => void): this;
    on(event: "error", listener: (err: Error) => void): this;
    on(event: "ping", listener: (data: Buffer) => void): this;
    on(event: "pong", listener: (data: Buffer) => void): this;
    on(event: "upgrade", listener: (response: IncomingMessage) => void): this;
    on(
      event: "unexpected-response",
      listener: (request: ClientRequest, response: IncomingMessage) => void
    ): this;
    on(event: string | symbol, listener: (...args: any[]) => void): this;

    once(event: "open", listener: () => void): this;
    once(event: "message", listener: (data: RawData, isBinary: boolean) => void): this;
    once(event: "close", listener: (code: number, reason: Buffer) => void): this;
    once(event: "error", listener: (err: Error) => void): this;
    once(event: "ping", listener: (data: Buffer) => void): this;
    once(event: "pong", listener: (data: Buffer) => void): this;
    once(event: "upgrade", listener: (response: IncomingMessage) => void): this;
    once(
      event: "unexpected-response",
      listener: (request: ClientRequest, response: IncomingMessage) => void
    ): this;
    once(event: string | symbol, listener: (...args: any[]) => void): this;

    off(event: string | symbol, listener: (...args: any[]) => void): this;
  }

  export class WebSocketServer extends EventEmitter {
    readonly clients: Set<WebSocket>;

    constructor(options?: ServerOptions, callback?: () => void);

    address(): AddressInfo | string | null;
    close(cb?: (err?: Error) => void): void;
    handleUpgrade(
      request: IncomingMessage,
      socket: Duplex,
      upgradeHead: Buffer,
      callback: (client: WebSocket, request: IncomingMessage) => void
    ): void;
    shouldHandle(request: IncomingMessage): boolean | Promise<boolean>;

    on(
      event: "connection",
      listener: (socket: WebSocket, request: IncomingMessage) => void
    ): this;
    on(event: "error", listener: (error: Error) => void): this;
    on(event: "headers", listener: (headers: string[], request: IncomingMessage) => void): this;
    on(event: "close", listener: () => void): this;
    on(event: "listening", listener: () => void): this;
    on(event: string | symbol, listener: (...args: any[]) => void): this;

    once(
      event: "connection",
      listener: (socket: WebSocket, request: IncomingMessage) => void
    ): this;
    once(event: "error", listener: (error: Error) => void): this;
    once(event: "headers", listener: (headers: string[], request: IncomingMessage) => void): this;
    once(event: "close", listener: () => void): this;
    once(event: "listening", listener: () => void): this;
    once(event: string | symbol, listener: (...args: any[]) => void): this;
  }

  export default WebSocket;
}
