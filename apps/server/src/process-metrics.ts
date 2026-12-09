import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export type ProcessEntry = {
  pid: number;
  ppid: number;
  rssBytes: number;
  cpuPercent: number;
};

export type ProcessTreeMetric = {
  rssBytes: number;
  cpuPercent: number;
  processCount: number;
};

export function parsePsProcessTable(output: string): ProcessEntry[] {
  const entries: ProcessEntry[] = [];
  for (const rawLine of output.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 4) continue;
    const pid = Number(parts[0]);
    const ppid = Number(parts[1]);
    const rssKb = Number(parts[2]);
    const cpuPercent = Number(parts[3]);
    if (
      !Number.isInteger(pid) ||
      pid <= 0 ||
      !Number.isInteger(ppid) ||
      ppid < 0 ||
      !Number.isFinite(rssKb) ||
      rssKb < 0 ||
      !Number.isFinite(cpuPercent) ||
      cpuPercent < 0
    ) {
      continue;
    }
    entries.push({
      pid,
      ppid,
      rssBytes: Math.round(rssKb * 1024),
      cpuPercent
    });
  }
  return entries;
}

export function aggregateProcessTreeMetrics(
  entries: ProcessEntry[],
  rootPids: number[]
): Map<number, ProcessTreeMetric> {
  const byPid = new Map<number, ProcessEntry>();
  const childrenByParent = new Map<number, number[]>();
  for (const entry of entries) {
    byPid.set(entry.pid, entry);
    const list = childrenByParent.get(entry.ppid);
    if (list) list.push(entry.pid);
    else childrenByParent.set(entry.ppid, [entry.pid]);
  }

  const results = new Map<number, ProcessTreeMetric>();
  for (const rootPid of rootPids) {
    if (!Number.isInteger(rootPid) || rootPid <= 0 || results.has(rootPid)) continue;
    if (!byPid.has(rootPid)) {
      results.set(rootPid, { rssBytes: 0, cpuPercent: 0, processCount: 0 });
      continue;
    }
    const visited = new Set<number>();
    const stack = [rootPid];
    let rssBytes = 0;
    let cpuPercent = 0;
    while (stack.length > 0) {
      const current = stack.pop()!;
      if (visited.has(current)) continue;
      visited.add(current);
      const entry = byPid.get(current);
      if (entry) {
        rssBytes += entry.rssBytes;
        cpuPercent += entry.cpuPercent;
      }
      const children = childrenByParent.get(current);
      if (children) {
        for (const childPid of children) {
          if (!visited.has(childPid)) stack.push(childPid);
        }
      }
    }
    results.set(rootPid, {
      rssBytes,
      cpuPercent: Math.round(cpuPercent * 10) / 10,
      processCount: visited.size
    });
  }
  return results;
}

export async function collectProcessTreeMetrics(
  rootPids: number[]
): Promise<Map<number, ProcessTreeMetric>> {
  const uniquePids = [...new Set(rootPids.filter((pid) => Number.isInteger(pid) && pid > 0))];
  if (!uniquePids.length || process.platform === "win32") {
    return new Map();
  }
  try {
    const { stdout } = await execFileAsync("ps", ["-eo", "pid=,ppid=,rss=,pcpu="], {
      timeout: 2000,
      maxBuffer: 4 * 1024 * 1024
    });
    return aggregateProcessTreeMetrics(parsePsProcessTable(stdout), uniquePids);
  } catch {
    return new Map();
  }
}
