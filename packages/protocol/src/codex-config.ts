export const UNSUPPORTED_CODEX_TOP_KEYS = new Set([
  // OpenAI Responses API request fields that are not valid Codex config.toml keys
  "stream",
  "include",
  "api_protocol",
  "store",
  // Removed in newer Codex CLI versions (rejected under --strict-config)
  "disable_response_storage",
  "model_supports_reasoning_summaries"
]);

export const REMOVED_CODEX_FEATURES = new Set([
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

function stripTomlComment(line: string) {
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

function unwrapKey(raw: string) {
  const trimmed = raw.trim();
  const doubleQuoted = trimmed.match(/^"(.*)"$/);
  if (doubleQuoted) return doubleQuoted[1]!;
  const singleQuoted = trimmed.match(/^'(.*)'$/);
  if (singleQuoted) return singleQuoted[1]!;
  return trimmed;
}

function bracketBalanceDelta(value: string) {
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

function isModelProviderTable(section: string) {
  return /^model_providers\.(?:[A-Za-z0-9_-]+|"(?:\\.|[^"\\])*"|'[^']+')$/.test(section.trim());
}

export type SanitizeCodexConfigResult = {
  content: string;
  removedKeys: string[];
  changed: boolean;
};

/**
 * Remove Codex config.toml keys that current Codex CLI (0.174+) rejects or has
 * removed, and normalize legacy `wire_api = "chat"` under provider tables.
 */
export function sanitizeCodexConfigToml(content: string): SanitizeCodexConfigResult {
  if (!content.trim()) return { content, removedKeys: [], changed: false };
  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const lines = content.split(/\r?\n/);
  const output: string[] = [];
  const removedKeys: string[] = [];
  let changed = false;

  let section = "";
  let skipDepth = 0;

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index]!;
    if (skipDepth > 0) {
      skipDepth = Math.max(0, skipDepth + bracketBalanceDelta(rawLine));
      changed = true;
      continue;
    }
    const clean = stripTomlComment(rawLine).trim();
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
    const key = unwrapKey(assignment[1]!);
    const rhs = assignment[2] ?? "";

    const removeRoot = !section && UNSUPPORTED_CODEX_TOP_KEYS.has(key);
    const removeDottedFeature =
      !section && key.startsWith("features.") && REMOVED_CODEX_FEATURES.has(key.slice(9));
    const removeSectionFeature = section === "features" && REMOVED_CODEX_FEATURES.has(key);

    if (removeRoot || removeDottedFeature || removeSectionFeature) {
      const label = section ? `${section}.${key}` : key;
      if (!removedKeys.includes(label)) removedKeys.push(label);
      changed = true;
      const depth = bracketBalanceDelta(rhs);
      if (depth > 0) skipDepth = depth;
      continue;
    }

    if (isModelProviderTable(section) && key === "wire_api") {
      const chatMatch = rawLine.match(/^(\s*wire_api\s*=\s*)(["'])chat\2(.*)$/);
      if (chatMatch) {
        output.push(`${chatMatch[1]}"responses"${chatMatch[3]}`);
        if (!removedKeys.includes(`${section}.wire_api=chat`)) {
          removedKeys.push(`${section}.wire_api=chat`);
        }
        changed = true;
        continue;
      }
    }

    output.push(rawLine);
  }

  // Drop empty [features] table if all its keys were stripped.
  const pruned: string[] = [];
  for (let index = 0; index < output.length; index += 1) {
    const rawLine = output[index]!;
    const clean = stripTomlComment(rawLine).trim();
    if (/^\[\s*features\s*\]$/.test(clean)) {
      let next = index + 1;
      while (next < output.length && !stripTomlComment(output[next]!).trim()) {
        next += 1;
      }
      const nextClean = next < output.length ? stripTomlComment(output[next]!).trim() : "";
      if (next >= output.length || /^\[\s*[^\]]+\s*\]$/.test(nextClean)) {
        changed = true;
        index = next - 1;
        continue;
      }
    }
    pruned.push(rawLine);
  }

  if (!changed) return { content, removedKeys: [], changed: false };
  const normalized = pruned
    .join(newline)
    .replace(new RegExp(`(${newline}){3,}`, "g"), `${newline}${newline}`)
    .replace(new RegExp(`^(${newline})+`), "");
  const trailingNewline = content.endsWith("\n") ? newline : "";
  const finalContent = normalized.trimEnd() ? `${normalized.trimEnd()}${trailingNewline}` : "";
  return {
    content: finalContent,
    removedKeys,
    changed: finalContent !== content
  };
}
