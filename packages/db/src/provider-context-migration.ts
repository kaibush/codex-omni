// The old API-key template inserted this exact pair for every unknown model.
// Only remove that generated root shape; hand-written/extended roots and other
// values are deliberately left alone. The caller restricts this to API-key homes.
export function removeLegacyGeneratedContextDefaults(content: string) {
  const lines = content.split("\n");
  const firstTable = lines.findIndex((line) => /^\s*\[/.test(line));
  const rootEnd = firstTable < 0 ? lines.length : firstTable;
  const assignments = new Map<string, { value: string; line: number }>();
  for (let index = 0; index < rootEnd; index += 1) {
    const line = lines[index]!.trim();
    if (!line) continue;
    const match = line.match(
      /^(model|model_provider|model_context_window|model_auto_compact_token_limit)\s*=\s*(.+)$/
    );
    if (!match || assignments.has(match[1]!)) return content;
    assignments.set(match[1]!, { value: match[2]!, line: index });
  }
  const window = assignments.get("model_context_window");
  const compact = assignments.get("model_auto_compact_token_limit");
  if (assignments.size !== 4 || window?.value !== "256000" || compact?.value !== "230400")
    return content;
  return lines.filter((_, index) => index !== window.line && index !== compact.line).join("\n");
}

export function migrateLegacyGeneratedProviderConfig(content: string) {
  let customProvider = false;
  return removeLegacyGeneratedContextDefaults(content)
    .split("\n")
    .map((line) => {
      if (/^\s*\[/.test(line)) customProvider = /^\s*\[model_providers\.custom\]\s*$/.test(line);
      // SDK 0.153 no longer accepts the old API-key template's Chat wire mode.
      if (customProvider && /^\s*wire_api\s*=\s*"chat"\s*$/.test(line)) {
        return line.replace('"chat"', '"responses"');
      }
      return line;
    })
    .join("\n");
}

export const PROVIDER_STREAM_IDLE_TIMEOUT_MS = 600_000;

const UNSUPPORTED_TOP_KEYS = new Set([
  "stream",
  "include",
  "api_protocol",
  "store",
  "disable_response_storage",
  "model_supports_reasoning_summaries"
]);

const REMOVED_FEATURES = new Set([
  "multi_agent",
  "multi_agent_mode",
  "collaboration_modes",
  "apply_patch_freeform",
  "apply_patch_preserve_line_endings",
  "apps_mcp_path_override",
  "code_mode_buffered_exec",
  "code_mode_host_grpc",
  "code_mode_tool_description_first",
  "codex_git_commit",
  "command_sessions_world_state",
  "elevated_windows_sandbox",
  "enable_fanout",
  "experimental_windows_sandbox"
]);

function stripComment(line: string) {
  let inString = false;
  let quote = "";
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (inString) {
      if (char === quote && line[index - 1] !== "\\") inString = false;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = true;
      quote = char;
      continue;
    }
    if (char === "#") return line.slice(0, index);
  }
  return line;
}

function bracketBalance(value: string) {
  let delta = 0;
  let inString = false;
  let quote = "";
  for (let index = 0; index < value.length; index += 1) {
    const char = value[index];
    if (inString) {
      if (char === quote && value[index - 1] !== "\\") inString = false;
      continue;
    }
    if (char === '"' || char === "'") {
      inString = true;
      quote = char;
      continue;
    }
    if (char === "#") break;
    if (char === "[" || char === "{") delta += 1;
    else if (char === "]" || char === "}") delta -= 1;
  }
  return delta;
}

/** Remove Codex config.toml keys unsupported/removed by Codex CLI 0.174+. */
export function sanitizeUnsupportedCodexConfig(content: string) {
  if (!content.trim()) return content;
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const output: string[] = [];
  let section = "";
  let skipDepth = 0;
  let changed = false;

  for (const rawLine of lines) {
    if (skipDepth > 0) {
      skipDepth = Math.max(0, skipDepth + bracketBalance(rawLine));
      changed = true;
      continue;
    }
    const clean = stripComment(rawLine).trim();
    if (!clean) {
      output.push(rawLine);
      continue;
    }
    const tableMatch = clean.match(/^\[\s*([^\]]+?)\s*\]$/);
    if (tableMatch) {
      section = tableMatch[1]!.trim();
      output.push(rawLine);
      continue;
    }
    const assignment = clean.match(/^([A-Za-z0-9_.-]+|"(?:\\.|[^"\\])*"|'[^']*')\s*=\s*([\s\S]*)$/);
    if (!assignment) {
      output.push(rawLine);
      continue;
    }
    const key = assignment[1]!.trim().replace(/^(['"])(.*)\1$/, "$2");
    const rhs = assignment[2] ?? "";
    const dropRoot = !section && UNSUPPORTED_TOP_KEYS.has(key);
    const dropDottedFeature =
      !section && key.startsWith("features.") && REMOVED_FEATURES.has(key.slice(9));
    const dropSectionFeature = section === "features" && REMOVED_FEATURES.has(key);
    if (dropRoot || dropDottedFeature || dropSectionFeature) {
      changed = true;
      const depth = bracketBalance(rhs);
      if (depth > 0) skipDepth = depth;
      continue;
    }
    output.push(rawLine);
  }

  const pruned: string[] = [];
  for (let index = 0; index < output.length; index += 1) {
    const rawLine = output[index]!;
    if (/^\[\s*features\s*\]$/.test(stripComment(rawLine).trim())) {
      let next = index + 1;
      while (next < output.length && !stripComment(output[next]!).trim()) next += 1;
      const nextClean = next < output.length ? stripComment(output[next]!).trim() : "";
      if (next >= output.length || /^\[\s*[^\]]+\s*\]$/.test(nextClean)) {
        changed = true;
        index = next - 1;
        continue;
      }
    }
    pruned.push(rawLine);
  }
  if (!changed) return content;
  const normalized = pruned
    .join(newline)
    .replace(new RegExp(`(${newline}){3,}`, "g"), `${newline}${newline}`)
    .replace(new RegExp(`^(${newline})+`), "");
  const trailing = content.endsWith("\n") ? newline : "";
  return normalized.trimEnd() ? `${normalized.trimEnd()}${trailing}` : "";
}

// Codex reads this setting from a named provider table, not from the root config.
// Preserve larger user-configured timeouts instead of overwriting them.
export function setProviderStreamIdleTimeout(content: string) {
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const isProviderTable = (line: string) => {
    const match = line.match(/^\s*\[\s*([^\]]+?)\s*\]\s*(?:#.*)?$/);
    return Boolean(
      match &&
        /^model_providers\.(?:[A-Za-z0-9_-]+|"(?:\\.|[^"\\])*"|'[^']+')$/.test(
          match[1]!.trim()
        )
    );
  };
  const isTable = (line: string) => /^\s*\[[^\]]+\]\s*(?:#.*)?$/.test(line);
  let providerStart = -1;
  let settingFound = false;
  let changed = false;
  const finishProvider = (end: number) => {
    if (providerStart < 0 || settingFound) return end;
    lines.splice(providerStart + 1, 0, `stream_idle_timeout_ms = ${PROVIDER_STREAM_IDLE_TIMEOUT_MS}`);
    changed = true;
    return end + 1;
  };
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]!;
    if (isTable(line)) {
      index = finishProvider(index);
      providerStart = isProviderTable(line) ? index : -1;
      settingFound = false;
      continue;
    }
    const match =
      providerStart >= 0 ? line.match(/^\s*stream_idle_timeout_ms\s*=\s*(\d+)\s*(?:#.*)?$/) : null;
    if (providerStart < 0 || !/^\s*stream_idle_timeout_ms\s*=/.test(line)) continue;
    settingFound = true;
    const configured = match ? Number(match[1]) : 0;
    if (configured >= PROVIDER_STREAM_IDLE_TIMEOUT_MS) continue;
    const next = `stream_idle_timeout_ms = ${PROVIDER_STREAM_IDLE_TIMEOUT_MS}`;
    if (line !== next) {
      lines[index] = next;
      changed = true;
    }
  }
  finishProvider(lines.length);
  return changed ? lines.join(newline) : content;
}

const CLAUDE_STREAM_IDLE_TIMEOUT_KEY = "CLAUDE_STREAM_IDLE_TIMEOUT_MS";

// Claude Code reads this from settings env. Leave an explicit custom value alone.
export function setClaudeStreamIdleTimeout(content: string | null | undefined) {
  const source = content ?? "";
  let parsed: unknown;
  try {
    parsed = source.trim() ? JSON.parse(source) : {};
  } catch {
    return content ?? null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return content ?? null;
  const settings = parsed as Record<string, unknown>;
  const currentEnv = settings.env;
  if (currentEnv != null && (typeof currentEnv !== "object" || Array.isArray(currentEnv)))
    return content ?? null;
  const env = { ...((currentEnv as Record<string, unknown> | undefined) ?? {}) };
  const timeout = String(PROVIDER_STREAM_IDLE_TIMEOUT_MS);
  const current = env[CLAUDE_STREAM_IDLE_TIMEOUT_KEY];
  if (typeof current === "string" && current.trim()) return content ?? "";
  env[CLAUDE_STREAM_IDLE_TIMEOUT_KEY] = timeout;
  return JSON.stringify(
    { ...settings, env },
    null,
    source.includes("\n") || !source.trim() ? 2 : undefined
  );
}
