import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { listCodexSkills } from "@codex-omni/codex-runtime";
import { listClaudeCommands } from "@codex-omni/claude-runtime";
import type { ClientType } from "@codex-omni/protocol";
import { listClaudeResources } from "./claude-resources.js";
import { parseSkillFrontmatter, readSkillMetadata } from "./skills-mcp.js";

// Codex's terminal expands legacy /prompts:<name> locally, outside app-server.
async function codexPrompts(home: string) {
  const dir = path.join(home, "prompts");
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const prompts = [];
  let remaining = 2_000_000;
  for (const entry of entries) {
    if (!entry.isFile() || !/^[\p{L}\p{N}_.-]+\.md$/u.test(entry.name)) continue;
    const file = path.join(dir, entry.name);
    const size = (await stat(file).catch(() => null))?.size;
    if (!size || size > Math.min(remaining, 200_000)) continue;
    const content = await readFile(file, "utf8").catch(() => "");
    const meta = parseSkillFrontmatter(content);
    const prompt = content.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "").trim();
    if (!prompt || meta.raw["user-invocable"]?.toLowerCase() === "false") continue;
    remaining -= size;
    prompts.push({
      kind: "prompt",
      name: `prompts:${entry.name.slice(0, -3)}`,
      description: meta.description || "Codex 提示词",
      argumentHint: meta.raw["argument-hint"],
      prompt
    });
  }
  return prompts;
}

async function discover(client: ClientType, cwd: string, home: string) {
  if (client === "codex") {
    const [skills, prompts] = await Promise.all([
      listCodexSkills(cwd, home).catch(() => []),
      codexPrompts(home)
    ]);
    const commands = [];
    for (const skill of skills) {
      // Client plugins can publish subcommands in SKILL.md outside our managed roots.
      const meta =
        skill.enabled && skill.path && path.basename(skill.path) === "SKILL.md"
          ? await readSkillMetadata(skill.path)
          : undefined;
      commands.push({
        kind: "skill",
        name: skill.name,
        description: skill.description,
        enabled:
          skill.enabled && meta?.frontmatter.raw["user-invocable"]?.toLowerCase() !== "false",
        ...(skill.pluginId ? { pluginId: skill.pluginId } : {}),
        ...(meta?.commands.length ? { commands: meta.commands } : {})
      });
    }
    return [...commands, ...prompts];
  }
  const commands = await listClaudeCommands(cwd, home).catch(() => null);
  if (commands) return commands.map((command) => ({ ...command, kind: "command", sdk: true }));
  return listClaudeResources(cwd, home);
}

const pending = new Map<string, ReturnType<typeof discover>>();

export function listClientCommands(client: ClientType, cwd: string, home: string) {
  const key = JSON.stringify([client, cwd, home]);
  const existing = pending.get(key);
  if (existing) return existing;
  const task = discover(client, cwd, home).finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
