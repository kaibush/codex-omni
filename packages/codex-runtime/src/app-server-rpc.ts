import { spawn } from "node:child_process";
import { onJsonRecord } from "@codex-omni/agent-runtime";
import { encodeJsonLine, type BridgeRequest } from "@codex-omni/protocol";
import type { CodexOptions } from "@openai/codex-sdk";
import { bundledCodexCliPath } from "./codex-versions.js";
import { workerEnvironment } from "./environment.js";

type NativeSkill = {
  name: string;
  description: string;
  enabled: boolean;
  path: string;
  pluginId: string | null;
};

// Use the same bundled CLI as a turn. skills/list includes skills from installed
// plugins, system skills and ancestor directories, without creating a thread.
export function listCodexSkills(cwd: string, runtimeHome: string) {
  return withAppServerRpc(
    { cwd, requestId: "skills" },
    { env: workerEnvironment({ runtimeHome }) },
    "codex_omni_skills",
    "读取技能",
    async (call) => {
      const result = await call("skills/list", { cwds: [cwd], forceReload: true });
      const skills: NativeSkill[] = result.data[0]?.skills ?? [];
      return skills.map(({ name, description, enabled, path, pluginId }) => ({
        name,
        description,
        enabled,
        path,
        pluginId
      }));
    },
    5000
  );
}

export async function withAppServerRpc<T>(
  request: Pick<BridgeRequest, "cwd" | "requestId">,
  launch: CodexOptions,
  clientName: string,
  actionLabel: string,
  run: (call: (method: string, params: unknown) => Promise<any>) => Promise<T>,
  timeoutMs = 30_000
): Promise<T> {
  const binary = bundledCodexCliPath();
  if (!binary) throw new Error(`找不到内置 Codex CLI，无法${actionLabel}`);
  const args = [
    "app-server",
    ...(launch.configOverrides ?? []).flatMap((value) => ["-c", value]),
    "-c",
    "mcp_servers={}"
  ];
  const child = spawn(binary, args, {
    cwd: request.cwd,
    env: launch.env,
    detached: process.platform !== "win32",
    stdio: ["pipe", "pipe", "ignore"]
  });
  let sequence = 0;
  let closed = false;
  const pending = new Map<
    number,
    { resolve: (value: any) => void; reject: (error: Error) => void }
  >();
  const rejectAll = () => {
    closed = true;
    for (const entry of pending.values())
      entry.reject(new Error(`Codex 服务已退出，无法${actionLabel}`));
    pending.clear();
  };
  child.on("error", rejectAll);
  // The final RPC response can still be buffered when `exit` fires.
  child.on("close", rejectAll);
  child.stdin.on("error", rejectAll);
  const stopReading = onJsonRecord(child.stdout, request.requestId, (data) => {
    if (typeof data?.id !== "number") return;
    const entry = pending.get(data.id);
    if (!entry) return;
    pending.delete(data.id);
    if (data.error) {
      // Native errors can echo configuration or transcript text.
      entry.reject(new Error(`Codex 无法${actionLabel}`));
    } else entry.resolve(data.result);
  });
  const call = (method: string, params: unknown): Promise<any> => {
    if (closed) return Promise.reject(new Error("Codex 服务已退出"));
    return new Promise((resolve, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${actionLabel}超时`));
      }, timeoutMs);
      pending.set(id, {
        resolve: (value) => {
          clearTimeout(timeout);
          resolve(value);
        },
        reject: (error) => {
          clearTimeout(timeout);
          reject(error);
        }
      });
      child.stdin.write(encodeJsonLine({ id, method, params }));
    });
  };
  try {
    await call("initialize", {
      clientInfo: { name: clientName, version: "1" },
      capabilities: { experimentalApi: true }
    });
    child.stdin.write(encodeJsonLine({ method: "initialized" }));
    return await run(call);
  } finally {
    stopReading();
    try {
      if (process.platform !== "win32" && child.pid) process.kill(-child.pid, "SIGKILL");
      else child.kill();
    } catch {
      /* The service may already have exited. */
    }
    rejectAll();
  }
}
