import { readFile, statfs } from "node:fs/promises";
import os from "node:os";
import { resolveAppVersion } from "./app-version.js";

export type HostResource = {
  total: number;
  used: number;
  free: number;
  usage: number;
};

export type CpuTimes = {
  idle: number;
  total: number;
};

export type HostMetricSample = {
  at: number;
  cpu: number;
  memory: number;
  storage: number;
  load1: number;
};

export type HostInfo = {
  app: { name: string; version: string };
  node: string;
  hostname: string;
  platform: NodeJS.Platform;
  arch: string;
  release: string;
  uptimeSec: number;
  sampledAt?: number;
  cpu: {
    model: string;
    cores: number;
    load1: number;
    load5: number;
    load15: number;
    usage: number;
  };
  memory: HostResource;
  storage: HostResource & { path: string };
  history?: HostMetricSample[];
};

export type HostMetricsUpdate = {
  sample: HostMetricSample;
  uptimeSec: number;
  cpu: HostInfo["cpu"];
  memory: HostInfo["memory"];
  storage: HostInfo["storage"];
};

function readAppMeta() {
  return {
    name: "codex-omni",
    version: resolveAppVersion()
  };
}

export function usagePercent(used: number, total: number) {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((used / total) * 100)));
}

export function readCpuTimes(cpus = os.cpus()): CpuTimes {
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const times = cpu.times;
    idle += times.idle;
    total += times.user + times.nice + times.sys + times.idle + times.irq;
  }
  return { idle, total };
}

export function cpuUsageFromTimes(previous: CpuTimes, current: CpuTimes) {
  const total = current.total - previous.total;
  if (total <= 0) return 0;
  const idle = current.idle - previous.idle;
  return usagePercent(total - idle, total);
}

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// /proc/stat: user nice system idle iowait irq softirq steal. guest and
// guest_nice are already included in user and nice, so they are not added again.
// Match htop's default aggregate meter: steal counts as busy, iowait stays idle.
export function parseProcCpuTimes(text: string): CpuTimes | null {
  const line = text.split("\n").find((line) => /^cpu\s/.test(line));
  if (!line) return null;
  const times = line.trim().split(/\s+/).slice(1, 9).map(Number);
  if (times.length < 8 || times.some((value) => !Number.isFinite(value) || value < 0)) return null;
  return {
    idle: times[3]! + times[4]!,
    total: times.reduce((sum, value) => sum + value, 0)
  };
}

async function readHostCpuTimes(): Promise<CpuTimes> {
  if (process.platform === "linux") {
    try {
      const times = parseProcCpuTimes(await readFile("/proc/stat", "utf8"));
      if (times) return times;
    } catch {
      // Non-Linux hosts and unavailable procfs fall back to Node's CPU counters.
    }
  }
  return readCpuTimes();
}

export function createCpuUsageSampler(
  read = readHostCpuTimes,
  wait = delay,
  now = () => performance.now()
) {
  let pending: Promise<number> | null = null;
  let sampledAt = -Infinity;
  let cached = 0;
  return function sample(): Promise<number> {
    if (pending) return pending;
    if (now() - sampledAt < 1000) return Promise.resolve(cached);
    pending = (async () => {
      const previous = await read();
      await wait(1000);
      const current = await read();
      cached = cpuUsageFromTimes(previous, current);
      sampledAt = now();
      return cached;
    })().finally(() => {
      pending = null;
    });
    return pending;
  };
}

export const sampleCpuUsage = createCpuUsageSampler();

export async function readMemory(): Promise<HostResource> {
  const total = os.totalmem();
  let available = os.freemem();
  try {
    const text = await readFile("/proc/meminfo", "utf8");
    const match = text.match(/^MemAvailable:\s+(\d+)\s+kB/m);
    if (match?.[1]) available = Number(match[1]) * 1024;
  } catch {
    // Fall back to os.freemem() when /proc/meminfo is unavailable.
  }
  const used = Math.max(0, total - available);
  return { total, used, free: available, usage: usagePercent(used, total) };
}

async function readStorage(storagePath: string): Promise<HostInfo["storage"]> {
  try {
    const stats = await statfs(storagePath);
    const block = Number(stats.bsize);
    const total = Number(stats.blocks) * block;
    const free = Number(stats.bavail) * block;
    const used = Math.max(0, total - free);
    return { path: storagePath, total, used, free, usage: usagePercent(used, total) };
  } catch {
    return { path: storagePath, total: 0, used: 0, free: 0, usage: 0 };
  }
}

export async function collectHostInfo(storagePath: string): Promise<HostInfo> {
  const app = readAppMeta();
  const cpus = os.cpus();
  const cores = cpus.length || 1;
  const load = os.loadavg();
  const load1 = load[0] ?? 0;
  const load5 = load[1] ?? 0;
  const load15 = load[2] ?? 0;
  const [memory, usage, storage] = await Promise.all([
    readMemory(),
    sampleCpuUsage(),
    readStorage(storagePath)
  ]);
  return {
    app,
    node: process.version,
    hostname: os.hostname(),
    platform: os.platform(),
    arch: os.arch(),
    release: os.release(),
    uptimeSec: Math.round(os.uptime()),
    sampledAt: Date.now(),
    cpu: {
      model: (cpus[0]?.model ?? "未知").replace(/\s+/g, " ").trim(),
      cores,
      load1,
      load5,
      load15,
      usage
    },
    memory,
    storage
  };
}

export type HostMetricsMonitorOptions = {
  idleIntervalMs?: number;
  activeIntervalMs?: number;
  storageIntervalMs?: number;
  historySize?: number;
  readCpu?: () => Promise<CpuTimes>;
  readMem?: () => Promise<HostResource>;
  readDisk?: () => Promise<HostInfo["storage"]>;
  now?: () => number;
};

export function createHostMetricsMonitor(
  storagePath: string,
  options: HostMetricsMonitorOptions = {}
) {
  const idleIntervalMs = options.idleIntervalMs ?? 5_000;
  const activeIntervalMs = options.activeIntervalMs ?? 2_000;
  const storageIntervalMs = options.storageIntervalMs ?? 30_000;
  const historySize = options.historySize ?? 60;
  const readCpu = options.readCpu ?? readHostCpuTimes;
  const readMem = options.readMem ?? readMemory;
  const readDisk = options.readDisk ?? (() => readStorage(storagePath));
  const now = options.now ?? (() => Date.now());

  const app = readAppMeta();
  const cpus = os.cpus();
  const cores = cpus.length || 1;
  const cpuModel = (cpus[0]?.model ?? "未知").replace(/\s+/g, " ").trim();

  let previousCpu: CpuTimes | null = null;
  let cachedStorage: HostInfo["storage"] = {
    path: storagePath,
    total: 0,
    used: 0,
    free: 0,
    usage: 0
  };
  let storageSampledAt = -Infinity;
  let latest: HostInfo | null = null;
  const history: HostMetricSample[] = [];
  const listeners = new Set<(update: HostMetricsUpdate) => void>();
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running = false;
  let inFlight: Promise<HostInfo> | null = null;

  const currentIntervalMs = () => (listeners.size > 0 ? activeIntervalMs : idleIntervalMs);

  const scheduleNext = () => {
    if (!running) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      void tick().finally(() => scheduleNext());
    }, currentIntervalMs());
    timer.unref?.();
  };

  const tick = async (emit = true): Promise<HostInfo> => {
    if (inFlight) return inFlight;
    inFlight = (async () => {
      const ts = now();
      const shouldReadStorage = ts - storageSampledAt >= storageIntervalMs || !latest;
      const [cpuTimes, memory, nextStorage] = await Promise.all([
        readCpu(),
        readMem(),
        shouldReadStorage ? readDisk() : Promise.resolve(cachedStorage)
      ]);
      if (shouldReadStorage) {
        cachedStorage = nextStorage;
        storageSampledAt = ts;
      }
      const usage = previousCpu ? cpuUsageFromTimes(previousCpu, cpuTimes) : 0;
      const hadPrevious = previousCpu !== null;
      previousCpu = cpuTimes;
      const load = os.loadavg();
      const load1 = Number((load[0] ?? 0).toFixed(2));
      const load5 = Number((load[1] ?? 0).toFixed(2));
      const load15 = Number((load[2] ?? 0).toFixed(2));
      const sample: HostMetricSample = {
        at: ts,
        cpu: usage,
        memory: memory.usage,
        storage: cachedStorage.usage,
        load1
      };
      // Only push into history once we have a real CPU delta (or after initial baseline)
      if (hadPrevious || history.length === 0) {
        if (!hadPrevious && history.length === 0) {
          history.push(sample);
        } else {
          if (history.length === 1 && history[0]!.cpu === 0 && ts - history[0]!.at < 3000) {
            history[0] = sample;
          } else {
            history.push(sample);
            if (history.length > historySize) history.shift();
          }
        }
      }
      const cpu: HostInfo["cpu"] = {
        model: cpuModel,
        cores,
        load1,
        load5,
        load15,
        usage
      };
      const uptimeSec = Math.round(os.uptime());
      latest = {
        app,
        node: process.version,
        hostname: os.hostname(),
        platform: os.platform(),
        arch: os.arch(),
        release: os.release(),
        uptimeSec,
        sampledAt: ts,
        cpu,
        memory,
        storage: cachedStorage,
        history: [...history]
      };
      if (emit && listeners.size > 0) {
        const update: HostMetricsUpdate = {
          sample,
          uptimeSec,
          cpu,
          memory,
          storage: cachedStorage
        };
        for (const listener of listeners) {
          try {
            listener(update);
          } catch {
            // Isolate faulty subscribers
          }
        }
      }
      return latest;
    })().finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  return {
    start() {
      if (running) return;
      running = true;
      void tick(false).finally(() => scheduleNext());
    },
    stop() {
      running = false;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      listeners.clear();
    },
    tick,
    async getHostInfo(): Promise<HostInfo> {
      if (latest) return { ...latest, history: [...history] };
      return tick(false);
    },
    subscribe(listener: (update: HostMetricsUpdate) => void) {
      const wasEmpty = listeners.size === 0;
      listeners.add(listener);
      if (running && wasEmpty) {
        // Accelerate cadence immediately when the first live viewer connects
        scheduleNext();
      }
      return () => {
        listeners.delete(listener);
        if (running && listeners.size === 0) {
          // Relax back to low-frequency background cadence when no live viewers remain
          scheduleNext();
        }
      };
    },
    get subscriberCount() {
      return listeners.size;
    },
    get history() {
      return [...history];
    }
  };
}
