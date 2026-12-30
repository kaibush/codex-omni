import { spawn, execFile, type ChildProcess } from "node:child_process";
import { once } from "node:events";
import { constants as fsConstants } from "node:fs";
import { access, chmod, mkdir, unlink } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export const DESKTOP_RESOLUTION_PRESETS = [
  { id: "1440x900", label: "1440 × 900（默认宽屏）", width: 1440, height: 900 },
  { id: "1920x1080", label: "1920 × 1080（全高清）", width: 1920, height: 1080 },
  { id: "1280x800", label: "1280 × 800（轻量省流）", width: 1280, height: 800 },
  { id: "900x1440", label: "900 × 1440（iPhone 竖屏）", width: 900, height: 1440 },
  { id: "2560x1440", label: "2560 × 1440（2K 高分）", width: 2560, height: 1440 }
] as const;

export const DEFAULT_DESKTOP_RESOLUTION = "1440x900";
const MIN_DESKTOP_WIDTH = 640;
const MAX_DESKTOP_WIDTH = 3840;
const MIN_DESKTOP_HEIGHT = 480;
const MAX_DESKTOP_HEIGHT = 2160;
const DISPLAY_SEARCH_START = 197;
const DISPLAY_SEARCH_END = 249;
const MAX_LOG_LINES = 120;

export type DesktopRunStatus = "stopped" | "starting" | "running" | "stopping" | "error";

export type DesktopBinaries = {
  xvfb: string | null;
  openbox: string | null;
  x11vnc: string | null;
  xdpyinfo: string | null;
  browser: string | null;
  terminal: string | null;
};

export type DesktopStatus = {
  supported: boolean;
  unsupportedReason: string | null;
  available: boolean;
  missingBinaries: string[];
  binaries: DesktopBinaries;
  status: DesktopRunStatus;
  display: string | null;
  width: number;
  height: number;
  resolution: string;
  vncPort: number | null;
  startedAt: number | null;
  activeViewers: number;
  browser: { proxyServer: string | null } | null;
  lastError: string | null;
  pids: {
    xvfb: number | null;
    openbox: number | null;
    x11vnc: number | null;
  };
  logs: string[];
};

export function parseDesktopResolution(
  input?: string | null,
  fallbackWidth = 1440,
  fallbackHeight = 900
): { width: number; height: number; resolution: string } {
  const match = input?.trim().match(/^(\d{3,4})\s*[x×]\s*(\d{3,4})$/i);
  const rawWidth = match ? Number(match[1]) : fallbackWidth;
  const rawHeight = match ? Number(match[2]) : fallbackHeight;
  const width = clampEven(rawWidth, MIN_DESKTOP_WIDTH, MAX_DESKTOP_WIDTH, fallbackWidth);
  const height = clampEven(rawHeight, MIN_DESKTOP_HEIGHT, MAX_DESKTOP_HEIGHT, fallbackHeight);
  return { width, height, resolution: `${width}x${height}` };
}

function clampEven(value: number, min: number, max: number, fallback: number): number {
  const safe = Number.isFinite(value) ? Math.round(value) : fallback;
  const clamped = Math.min(max, Math.max(min, safe));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

export function parseDisplayNumber(display?: string | null): number | null {
  const trimmed = display?.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^:(0|[1-9][0-9]{0,4})$/);
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isInteger(num) && num >= 0 && num <= 65535 ? num : null;
}

function normalizeBrowserProxy(raw?: string | null): string | null {
  if (raw == null) return null;
  const value = raw.trim();
  const url = URL.parse(value);
  if (
    !url?.hostname ||
    url.port === "0" ||
    !/^(?:https?|socks[45]):\/\/(?:[\w.-]+|\[[\da-f:.]+\])(?::\d+)?\/?$/i.test(value)
  ) {
    throw new Error("请输入有效的 HTTP、HTTPS、SOCKS4 或 SOCKS5 代理地址，例如 http://127.0.0.1:7890");
  }
  return `${url.protocol}//${url.host.toLowerCase()}`;
}

async function isExecutable(filePath: string): Promise<boolean> {
  try {
    await access(filePath, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

export async function findExecutable(
  candidates: readonly string[],
  envPath: string | undefined = process.env.PATH
): Promise<string | null> {
  const dirs = (envPath ?? "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin")
    .split(path.delimiter)
    .filter(Boolean);
  for (const candidate of candidates) {
    if (path.isAbsolute(candidate)) {
      if (await isExecutable(candidate)) return candidate;
      continue;
    }
    for (const dir of dirs) {
      const full = path.join(dir, candidate);
      if (await isExecutable(full)) return full;
    }
  }
  return null;
}

export async function detectDesktopBinaries(): Promise<DesktopBinaries> {
  const [xvfb, openbox, x11vnc, xdpyinfo, browser, terminal] = await Promise.all([
    findExecutable(["Xvfb"]),
    findExecutable(["openbox"]),
    findExecutable(["x11vnc"]),
    findExecutable(["xdpyinfo"]),
    findExecutable(["google-chrome", "chromium", "chromium-browser"]),
    findExecutable(["x-terminal-emulator", "xterm", "xfce4-terminal", "gnome-terminal"])
  ]);
  return { xvfb, openbox, x11vnc, xdpyinfo, browser, terminal };
}

function xSocketPath(displayNum: number): string {
  return `/tmp/.X11-unix/X${displayNum}`;
}

function xLockPath(displayNum: number): string {
  return `/tmp/.X${displayNum}-lock`;
}

export async function isUnixSocketLive(address: string, timeoutMs = 400): Promise<boolean> {
  return await new Promise((resolve) => {
    const socket = net.createConnection({ path: address });
    const timer = setTimeout(() => {
      socket.destroy();
      resolve(true);
    }, timeoutMs);
    socket.once("connect", () => {
      clearTimeout(timer);
      socket.destroy();
      resolve(true);
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timer);
      if (error.code === "ENOENT" || error.code === "ECONNREFUSED") {
        resolve(false);
        return;
      }
      resolve(true);
    });
  });
}

export async function isDisplayLive(displayNum: number): Promise<boolean> {
  const fsSocket = xSocketPath(displayNum);
  const abstractSocket = `\0${fsSocket}`;
  if (await isUnixSocketLive(fsSocket)) return true;
  if (await isUnixSocketLive(abstractSocket)) return true;
  return false;
}

export async function allocateFreeDisplay(preferred?: string | null): Promise<number> {
  const preferredNum = parseDisplayNumber(preferred);
  if (preferredNum !== null && !(await isDisplayLive(preferredNum))) {
    return preferredNum;
  }
  for (let num = DISPLAY_SEARCH_START; num <= DISPLAY_SEARCH_END; num += 1) {
    if (!(await isDisplayLive(num))) return num;
  }
  throw new Error("未找到可用的虚拟显示编号 (:197-:249 均被占用)");
}

export async function allocateLocalPort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("无法分配本地 VNC 端口")));
        return;
      }
      const { port } = addr;
      server.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

export async function probeRfbGreeting(port: number, timeoutMs = 1500): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host: "127.0.0.1", port });
    let buffer = Buffer.alloc(0);
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error("VNC 握手超时")), timeoutMs);
    socket.on("data", (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      if (buffer.length >= 12) {
        const greeting = buffer.subarray(0, 12).toString("ascii");
        if (greeting.startsWith("RFB 003.")) finish();
        else finish(new Error(`非法的 VNC 握手响应: ${greeting}`));
      }
    });
    socket.once("error", (err) => finish(err));
    socket.once("end", () => {
      if (!settled) finish(new Error("VNC 连接在握手前关闭"));
    });
  });
}

async function prepareX11Tmp(): Promise<void> {
  for (const dir of ["/tmp", "/tmp/.X11-unix"]) {
    await mkdir(dir, { recursive: true });
    try {
      await chmod(dir, 0o1777);
    } catch {
      // Non-root users cannot chmod /tmp if already owned by root; ignore safely.
    }
  }
}

async function clearStaleDisplayFiles(displayNum: number): Promise<void> {
  if (await isDisplayLive(displayNum)) {
    throw new Error(`虚拟显示 :${displayNum} 已被其他 X 服务占用`);
  }
  await Promise.all([
    unlink(xLockPath(displayNum)).catch(() => undefined),
    unlink(xSocketPath(displayNum)).catch(() => undefined)
  ]);
}

async function terminateProcess(child: ChildProcess | null, graceMs = 2500): Promise<void> {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) {
        try {
          child.kill("SIGKILL");
        } catch {
          // already exited
        }
      }
      setTimeout(finish, 300);
    }, graceMs);
    child.once("exit", finish);
    try {
      child.kill("SIGTERM");
    } catch {
      finish();
    }
  });
}

export type DesktopResizeInput = {
  width?: number | undefined;
  height?: number | undefined;
  resolution?: string | undefined;
};
export type DesktopManagerOptions = {
  dataDir: string;
  platform?: NodeJS.Platform;
  preferredDisplay?: string;
  detectBinaries?: () => Promise<DesktopBinaries>;
};

export class DesktopManager {
  private readonly dataDir: string;
  private readonly platform: NodeJS.Platform;
  private readonly preferredDisplay: string | undefined;
  private readonly detectBinariesFn: () => Promise<DesktopBinaries>;

  private statusValue: DesktopRunStatus = "stopped";
  private displayNum: number | null = null;
  private vncPort: number | null = null;
  private width = 1440;
  private height = 900;
  private startedAt: number | null = null;
  private lastError: string | null = null;
  private activeViewers = 0;
  private logs: string[] = [];

  private xvfbChild: ChildProcess | null = null;
  private openboxChild: ChildProcess | null = null;
  private x11vncChild: ChildProcess | null = null;
  private browserChildren = new Set<ChildProcess>();
  private terminalChildren = new Set<ChildProcess>();
  private browserProxyServer: string | null = null;
  private pendingBrowserLaunch = Promise.resolve();
  private cachedBinaries: DesktopBinaries | null = null;
  private pendingTransition: Promise<DesktopStatus> | null = null;
  private statusListeners = new Set<(status: DesktopStatus) => void>();

  constructor(options: DesktopManagerOptions) {
    this.dataDir = options.dataDir;
    this.platform = options.platform ?? process.platform;
    this.preferredDisplay = options.preferredDisplay ?? process.env.CODEX_OMNI_DESKTOP_DISPLAY;
    this.detectBinariesFn = options.detectBinaries ?? detectDesktopBinaries;
  }

  private pushLog(source: string, message: string): void {
    const text = message.trim();
    if (!text) return;
    const stamp = new Date().toISOString().slice(11, 19);
    for (const line of text.split(/\r?\n/)) {
      const clean = line.trim();
      if (!clean) continue;
      this.logs.push(`[${stamp} ${source}] ${clean}`);
    }
    if (this.logs.length > MAX_LOG_LINES) {
      this.logs = this.logs.slice(-MAX_LOG_LINES);
    }
  }

  private attachLogs(source: string, child: ChildProcess): void {
    child.stdout?.on("data", (chunk: Buffer) => this.pushLog(source, chunk.toString("utf8")));
    child.stderr?.on("data", (chunk: Buffer) => this.pushLog(source, chunk.toString("utf8")));
  }

  activeDisplay(): string | null {
    return this.statusValue === "running" && this.displayNum !== null
      ? `:${this.displayNum}`
      : null;
  }

  getVncTarget(): { port: number; display: string } | null {
    if (this.statusValue !== "running" || this.vncPort === null || this.displayNum === null) {
      return null;
    }
    return { port: this.vncPort, display: `:${this.displayNum}` };
  }

  subscribe(listener: (status: DesktopStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private notifyStatusChange(): void {
    if (this.statusListeners.size === 0) return;
    void this.getStatus()
      .then((status) => {
        for (const listener of this.statusListeners) {
          try {
            listener(status);
          } catch {
            // Isolate faulty listeners.
          }
        }
      })
      .catch(() => undefined);
  }

  registerViewer(): () => void {
    this.activeViewers += 1;
    this.notifyStatusChange();
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.activeViewers = Math.max(0, this.activeViewers - 1);
      this.notifyStatusChange();
    };
  }

  async getStatus(refreshBinaries = false): Promise<DesktopStatus> {
    if (!this.cachedBinaries || refreshBinaries) {
      this.cachedBinaries = await this.detectBinariesFn();
    }
    const supported = this.platform === "linux";
    const unsupportedReason = supported
      ? null
      : `轻量虚拟桌面仅支持 Linux 宿主机（当前系统：${this.platform}）`;
    const missingBinaries: string[] = [];
    if (supported) {
      if (!this.cachedBinaries.xvfb) missingBinaries.push("xvfb");
      if (!this.cachedBinaries.openbox) missingBinaries.push("openbox");
      if (!this.cachedBinaries.x11vnc) missingBinaries.push("x11vnc");
    }
    const available = supported && missingBinaries.length === 0;
    return {
      supported,
      unsupportedReason,
      available,
      missingBinaries,
      binaries: this.cachedBinaries,
      status: this.statusValue,
      display: this.displayNum !== null ? `:${this.displayNum}` : null,
      width: this.width,
      height: this.height,
      resolution: `${this.width}x${this.height}`,
      vncPort: this.vncPort,
      startedAt: this.startedAt,
      activeViewers: this.activeViewers,
      browser: this.browserChildren.size ? { proxyServer: this.browserProxyServer } : null,
      lastError: this.lastError,
      pids: {
        xvfb: this.xvfbChild?.pid ?? null,
        openbox: this.openboxChild?.pid ?? null,
        x11vnc: this.x11vncChild?.pid ?? null
      },
      logs: [...this.logs]
    };
  }

  async start(input?: DesktopResizeInput): Promise<DesktopStatus> {
    if (this.pendingTransition) {
      await this.pendingTransition.catch(() => undefined);
    }
    if (this.statusValue === "running") {
      if (input?.resolution || (input?.width && input?.height)) {
        const parsed = parseDesktopResolution(
          input.resolution ?? `${input.width}x${input.height}`,
          this.width,
          this.height
        );
        if (parsed.width !== this.width || parsed.height !== this.height) {
          return await this.restart(parsed);
        }
      }
      return await this.getStatus();
    }
    const transition = this.startInternal(input);
    this.pendingTransition = transition;
    try {
      return await transition;
    } finally {
      if (this.pendingTransition === transition) this.pendingTransition = null;
    }
  }

  async restart(input?: DesktopResizeInput): Promise<DesktopStatus> {
    if (this.pendingTransition) {
      await this.pendingTransition.catch(() => undefined);
    }
    await this.stop();
    return await this.start(input);
  }

  async stop(): Promise<DesktopStatus> {
    if (this.pendingTransition) {
      await this.pendingTransition.catch(() => undefined);
    }
    const transition = this.stopInternal();
    this.pendingTransition = transition;
    try {
      return await transition;
    } finally {
      if (this.pendingTransition === transition) this.pendingTransition = null;
    }
  }

  async shutdown(): Promise<void> {
    await this.stop().catch(() => undefined);
  }

  launchBrowser(rawUrl?: string, proxyServer?: string | null) {
    // Chrome shares a single process per profile. Serialize launches across desktop viewers.
    const launch = this.pendingBrowserLaunch.then(() =>
      this.launchBrowserInternal(rawUrl, proxyServer)
    );
    this.pendingBrowserLaunch = launch.then(
      () => undefined,
      () => undefined
    );
    return launch;
  }

  private async launchBrowserInternal(rawUrl?: string, rawProxyServer?: string | null) {
    if (this.statusValue !== "running" || this.displayNum === null) {
      throw new Error("虚拟桌面未运行，请先启动桌面");
    }
    const binaries = this.cachedBinaries ?? (await this.detectBinariesFn());
    if (!binaries.browser) {
      throw new Error("宿主机未检测到 Chrome / Chromium 浏览器");
    }
    const targetUrl = rawUrl?.trim() || "about:blank";
    if (!/^(https?:\/\/|about:blank$)/i.test(targetUrl)) {
      throw new Error("仅支持 http://、https:// 或 about:blank 地址");
    }
    const proxyServer = normalizeBrowserProxy(rawProxyServer);
    const profileDir = path.join(this.dataDir, "desktop-browser");
    await mkdir(profileDir, { recursive: true });
    if (this.browserChildren.size && proxyServer !== this.browserProxyServer) {
      await Promise.all([...this.browserChildren].map((child) => terminateProcess(child)));
      if (this.browserChildren.size) throw new Error("浏览器尚未退出，请稍后重试");
    }
    const display = this.activeDisplay();
    if (!display) throw new Error("虚拟桌面已停止");
    const args = [
      `--user-data-dir=${profileDir}`,
      proxyServer ? `--proxy-server=${proxyServer}` : "--no-proxy-server",
      `--window-size=${Math.max(640, this.width - 24)},${Math.max(480, this.height - 48)}`,
      "--window-position=12,12",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-dev-shm-usage",
      ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []),
      targetUrl
    ];
    const child = spawn(binaries.browser, args, {
      env: { ...process.env, DISPLAY: display },
      stdio: ["ignore", "pipe", "pipe"]
    });
    await once(child, "spawn");
    this.browserProxyServer = proxyServer;
    this.browserChildren.add(child);
    this.attachLogs("browser", child);
    child.once("exit", () => {
      this.browserChildren.delete(child);
      if (!this.browserChildren.size) this.notifyStatusChange();
    });
    this.pushLog("desktop", `已启动浏览器 (${path.basename(binaries.browser)}) -> ${targetUrl}`);
    if (this.browserChildren.size === 1) this.notifyStatusChange();
    return { pid: child.pid ?? null, url: targetUrl };
  }

  async launchTerminal(cwd?: string): Promise<{ pid: number | null }> {
    if (this.statusValue !== "running" || this.displayNum === null) {
      throw new Error("虚拟桌面未运行，请先启动桌面");
    }
    const binaries = this.cachedBinaries ?? (await this.detectBinariesFn());
    if (!binaries.terminal) {
      throw new Error("宿主机未检测到图形终端（如 xterm / x-terminal-emulator）");
    }
    const child = spawn(binaries.terminal, [], {
      cwd: cwd || process.cwd(),
      env: { ...process.env, DISPLAY: `:${this.displayNum}` },
      stdio: ["ignore", "pipe", "pipe"]
    });
    this.terminalChildren.add(child);
    this.attachLogs("x-term", child);
    child.once("exit", () => this.terminalChildren.delete(child));
    return { pid: child.pid ?? null };
  }

  private async startInternal(input?: DesktopResizeInput): Promise<DesktopStatus> {
    const status = await this.getStatus(true);
    if (!status.supported) {
      this.statusValue = "error";
      this.lastError = status.unsupportedReason;
      throw new Error(status.unsupportedReason ?? "当前系统不支持虚拟桌面");
    }
    if (!status.available) {
      const msg = `宿主机缺少依赖：${status.missingBinaries.join("、")}（Ubuntu/Debian 可执行：sudo apt install -y xvfb openbox x11vnc）`;
      this.statusValue = "error";
      this.lastError = msg;
      throw new Error(msg);
    }

    const parsed = parseDesktopResolution(
      input?.resolution ?? (input?.width && input?.height ? `${input.width}x${input.height}` : undefined),
      this.width,
      this.height
    );
    this.width = parsed.width;
    this.height = parsed.height;
    this.statusValue = "starting";
    this.lastError = null;
    this.logs = [];
    this.notifyStatusChange();

    let allocatedDisplay: number | null = null;
    try {
      await prepareX11Tmp();
      allocatedDisplay = await allocateFreeDisplay(this.preferredDisplay);
      await clearStaleDisplayFiles(allocatedDisplay);
      const displayStr = `:${allocatedDisplay}`;
      const port = await allocateLocalPort();

      this.displayNum = allocatedDisplay;
      this.vncPort = port;

      const xvfb = spawn(
        status.binaries.xvfb!,
        [displayStr, "-screen", "0", `${this.width}x${this.height}x24`, "-nolisten", "tcp"],
        { stdio: ["ignore", "pipe", "pipe"] }
      );
      this.xvfbChild = xvfb;
      this.attachLogs("xvfb", xvfb);
      this.watchUnexpectedExit("Xvfb", xvfb);

      await this.waitUntilReady("Xvfb", xvfb, async () => {
        if (status.binaries.xdpyinfo) {
          await execFileAsync(status.binaries.xdpyinfo, ["-display", displayStr], { timeout: 1000 });
        } else if (!(await isDisplayLive(allocatedDisplay!))) {
          throw new Error("X11 socket 尚未就绪");
        }
      });

      const env = { ...process.env, DISPLAY: displayStr };
      const xsetroot = await findExecutable(["xsetroot"]);
      if (xsetroot) {
        await execFileAsync(xsetroot, ["-display", displayStr, "-solid", "#181a1f"], {
          env,
          timeout: 1500
        }).catch(() => undefined);
      }
      const openbox = spawn(status.binaries.openbox!, [], {
        env,
        stdio: ["ignore", "pipe", "pipe"]
      });
      this.openboxChild = openbox;
      this.attachLogs("openbox", openbox);
      this.watchUnexpectedExit("Openbox", openbox);

      const x11vnc = spawn(
        status.binaries.x11vnc!,
        [
          "-display",
          displayStr,
          "-rfbport",
          String(port),
          "-listen",
          "127.0.0.1",
          "-forever",
          "-shared",
          "-nopw",
          "-quiet",
          "-xkb"
        ],
        { env, stdio: ["ignore", "pipe", "pipe"] }
      );
      this.x11vncChild = x11vnc;
      this.attachLogs("x11vnc", x11vnc);
      this.watchUnexpectedExit("x11vnc", x11vnc);

      await this.waitUntilReady("x11vnc", x11vnc, async () => {
        await probeRfbGreeting(port, 1000);
      });

      this.statusValue = "running";
      this.startedAt = Date.now();
      this.pushLog("desktop", `虚拟桌面已就绪 (${displayStr}, ${this.width}x${this.height}, VNC 127.0.0.1:${port})`);
      this.notifyStatusChange();
      return await this.getStatus();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.lastError = message;
      this.pushLog("desktop", `启动失败: ${message}`);
      await this.cleanupChildren(allocatedDisplay);
      this.statusValue = "error";
      this.notifyStatusChange();
      throw error;
    }
  }

  private watchUnexpectedExit(name: string, child: ChildProcess): void {
    child.once("exit", (code, signal) => {
      if (this.statusValue !== "running") return;
      const isOwned =
        child === this.xvfbChild || child === this.openboxChild || child === this.x11vncChild;
      if (!isOwned) return;
      const reason = `${name} 意外退出 (code=${code ?? "null"}, signal=${signal ?? "null"})`;
      this.lastError = reason;
      this.pushLog("desktop", reason);
      void this.cleanupChildren(this.displayNum).then(() => {
        this.statusValue = "error";
        this.notifyStatusChange();
      });
    });
  }

  private async waitUntilReady(
    name: string,
    child: ChildProcess,
    probe: () => Promise<void>,
    timeoutMs = 10_000
  ): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`${name} 启动后立即退出 (code=${child.exitCode ?? child.signalCode})`);
      }
      try {
        await probe();
        return;
      } catch (err) {
        if (Date.now() >= deadline) {
          const detail = err instanceof Error ? err.message : String(err);
          throw new Error(`${name} 就绪检查超时: ${detail}`);
        }
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  }

  private async stopInternal(): Promise<DesktopStatus> {
    if (this.statusValue === "stopped" && !this.xvfbChild && !this.openboxChild && !this.x11vncChild) {
      return await this.getStatus();
    }
    this.statusValue = "stopping";
    this.notifyStatusChange();
    const displayToClean = this.displayNum;
    await this.cleanupChildren(displayToClean);
    this.statusValue = "stopped";
    this.lastError = null;
    this.pushLog("desktop", "虚拟桌面已停止");
    this.notifyStatusChange();
    return await this.getStatus();
  }

  private async cleanupChildren(displayToClean: number | null): Promise<void> {
    const x11vnc = this.x11vncChild;
    const openbox = this.openboxChild;
    const xvfb = this.xvfbChild;
    this.x11vncChild = null;
    this.openboxChild = null;
    this.xvfbChild = null;

    this.displayNum = null;
    await this.pendingBrowserLaunch;
    const appChildren = [...this.browserChildren, ...this.terminalChildren];
    this.browserChildren.clear();
    this.terminalChildren.clear();

    await Promise.all(appChildren.map((child) => terminateProcess(child, 1500)));
    await terminateProcess(x11vnc, 2000);
    await terminateProcess(openbox, 1500);
    await terminateProcess(xvfb, 2000);

    if (displayToClean !== null) {
      await Promise.all([
        unlink(xLockPath(displayToClean)).catch(() => undefined),
        unlink(xSocketPath(displayToClean)).catch(() => undefined)
      ]);
    }
    this.vncPort = null;
    this.startedAt = null;
  }
}
