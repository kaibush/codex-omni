import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { bundledCodexCliPath, listCodexSkills } from "@codex-omni/codex-runtime";
import { listClaudeCommands } from "@codex-omni/claude-runtime";
import { codexCommands, type ClientType } from "@codex-omni/protocol";
import codexCatalog from "./codex-slash-catalog.json" with { type: "json" };
import { listClaudeResources } from "./claude-resources.js";
import { parseSkillFrontmatter, readSkillMetadata } from "./skills-mcp.js";

const execFileAsync = promisify(execFile);
let codexVersion: Promise<string | undefined> | undefined;

export function codexCommandCatalog(version: string | undefined) {
  return codexCatalog.version === version ? codexCatalog.commands : [];
}

function runningCodexVersion() {
  return codexVersion ??= execFileAsync(bundledCodexCliPath(), ["--version"], { timeout: 2000 })
    .then(({ stdout }) => /^codex(?:-cli)?\s+(\S+)$/.exec(stdout.trim())?.[1])
    .catch(() => {
      codexVersion = undefined;
      return undefined;
    });
}

export async function checkCodexTurnCommand(message: string, mode?: string) {
  const [token = ""] = message.trimStart().split(/\s/, 1);
  if (!/^\/[a-z][a-z0-9-]*$/.test(token)) return;
  // The web composer forwards /plan with an objective as a plan-mode turn.
  if (token === "/plan" && mode === "plan" && /^\/plan\s+\S/.test(message)) return;
  const name = token.slice(1);
  if (Object.hasOwn(codexCommands.native, name)) return;
  if (codexCommands.internal.includes(name) || (await runningCodexCatalog()).commands.some((item) => item.name === name))
    throw new Error(`/${name} 请使用工作台入口或客户端终端`);
}

async function runningCodexCatalog() {
  const version = await runningCodexVersion();
  return { version, commands: codexCommandCatalog(version) };
}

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
    const [skills, prompts, { version, commands: native }] = await Promise.all([
      listCodexSkills(cwd, home).catch(() => []),
      codexPrompts(home),
      runningCodexCatalog()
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
    return {
      version,
      catalogAvailable: native.length > 0,
      resources: [...native.map((command) => ({ ...command, kind: "native" })), ...commands, ...prompts]
    };
  }
  const snapshot = await listClaudeCommands(cwd, home).catch(() => null);
  if (snapshot) return {
    version: snapshot.version,
    catalogAvailable: true,
    resources: snapshot.commands.map((command) => ({ ...command, kind: "command" }))
  };
  return { catalogAvailable: false, resources: await listClaudeResources(cwd, home) };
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
