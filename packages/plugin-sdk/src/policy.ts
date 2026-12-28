import type { OmniPluginPermission as Permission } from "./manifest.js";

export function operationPermission(id: string, method: string): Permission | undefined {
  switch (id) {
    case "omni.projects":
    case "omni.sessions":
    case "omni.files":
    case "omni.git":
      return /^(create|remove|removeMany|updatePath|rename|setArchived|rewindToTurn|writeFile|stage|unstage|commit)$/.test(
        method
      )
        ? "workspace:write"
        : "workspace:read";
    case "omni.conversation":
    case "omni.agents":
      return /^(sendPrompt|abortRun|resolveApproval|setComposerDraft|executeTool)$/.test(method)
        ? "conversation:control"
        : "workspace:read";
    case "omni.language":
    case "omni.runtime":
      return "workspace:read";
    case "omni.terminal":
      return "terminal:control";
    case "omni.window":
      return "ui:workbench";
    case "omni.storage":
      return "storage:kv";
    case "omni.theme":
      return ["resolvedPolarity", "activeThemeId"].includes(method) ? undefined : "ui:theme";
    case "omni.rpc":
    case "server.ws":
      return "server:rpc";
    case "server.http":
      return method === "webhook" ? "server:webhook" : "server:rpc";
    case "server.db":
      return method.startsWith("kv") ? "storage:kv" : "server:sqlite";
    case "server.ai":
      return "server:ai-tools";
    case "server.cron":
      return "server:cron";
  }
}

export function hookPermission(name: string, observe: boolean): Permission | undefined {
  if (/^(conversation|approval|prompt|turn|tool|run|assistant|reasoning):/.test(name))
    return observe ? "workspace:read" : "conversation:control";
  if (/^(session|project|files|git|fs|editor|language):/.test(name))
    return observe ? "workspace:read" : "workspace:write";
  if (name.startsWith("terminal:")) return "terminal:control";
}

/** Manifest ranges are deliberately limited to exact, minimum, caret, tilde and wildcard. */
export function satisfies(version: string, range: string): boolean {
  if (range === "*" || version === range) return true;
  if (version.includes("-") || !/^(>=|~|\^)/.test(range)) return false;
  const actual = version.split(".").map(Number);
  const minimum = range
    .replace(/^(>=|~|\^)/, "")
    .split(".")
    .map(Number);
  const diff = actual.findIndex((n, i) => n !== minimum[i]);
  if (diff < 0) return true;
  if (actual[diff]! < minimum[diff]!) return false;
  if (range.startsWith(">=")) return true;
  if (range.startsWith("~")) return diff === 2;
  const significant = minimum.findIndex((n) => n !== 0);
  return significant >= 0 && diff > significant;
}

export async function withDeadline<T>(
  work: Promise<T>,
  timeout: number,
  label: string,
  signal?: AbortSignal
): Promise<T> {
  signal?.throwIfAborted();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abort: (() => void) | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(label + " timed out")), timeout);
        abort = () => reject(signal?.reason);
        signal?.addEventListener("abort", abort, { once: true });
      })
    ]);
  } finally {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener("abort", abort);
  }
}
