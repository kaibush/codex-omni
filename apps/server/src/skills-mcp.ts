import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { ClientType, SkillClientCompat } from "@codex-omni/protocol";

export type SkillInfo = {
  id: string;
  name: string;
  source: "provider" | "project";
  path: string;
  description: string;
};

export type ParsedSkillFrontmatter = {
  name?: string;
  description?: string;
  clientCompat?: SkillClientCompat;
  raw: Record<string, string>;
};

const CODEX_PROJECT_SKILL_DIRS = [".codex/skills", ".agents/skills", ".claude/skills", "skills"];
const CLAUDE_PROJECT_SKILL_DIRS = [".claude/skills", ".agents/skills", ".codex/skills"];

function unquoteYaml(value: string) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\(["'\\])/g, "$1");
  }
  return trimmed;
}

export function parseSkillFrontmatter(content: string): ParsedSkillFrontmatter {
  const normalized = content.replace(/^\uFEFF/, "");
  const match = normalized.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return { raw: {} };
  const raw: Record<string, string> = {};
  const lines = (match[1] ?? "").split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const keyMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
    if (!keyMatch) continue;
    const key = keyMatch[1]!.toLowerCase();
    const rest = keyMatch[2]!.trim();
    if (rest === "|" || rest === ">" || rest === "|-" || rest === ">-") {
      const folded = rest.startsWith(">");
      const block: string[] = [];
      while (index + 1 < lines.length) {
        const nextLine = lines[index + 1] ?? "";
        if (!nextLine.trim()) {
          block.push("");
          index += 1;
          continue;
        }
        if (!/^[ \t]+/.test(nextLine)) break;
        block.push(nextLine.trim());
        index += 1;
      }
      raw[key] = (folded ? block.join(" ") : block.join("\n")).trim();
    } else if (rest) {
      raw[key] = unquoteYaml(rest);
    } else {
      // Handle simple YAML list under key (e.g. clients:\n  - codex)
      const list: string[] = [];
      while (index + 1 < lines.length) {
        const nextLine = lines[index + 1] ?? "";
        const item = nextLine.match(/^\s*-\s+(.+)$/);
        if (!item) break;
        list.push(unquoteYaml(item[1]!));
        index += 1;
      }
      if (list.length) raw[key] = list.join(",");
    }
  }
  const compatRaw = (raw.clients || raw.client || raw.compatibility || "").toLowerCase();
  let clientCompat: SkillClientCompat | undefined;
  if (compatRaw) {
    const hasCodex = compatRaw.includes("codex");
    const hasClaude = compatRaw.includes("claude");
    if (hasCodex && !hasClaude) clientCompat = "codex";
    else if (hasClaude && !hasCodex) clientCompat = "claude-code";
    else if (hasCodex || hasClaude || compatRaw.includes("all")) clientCompat = "all";
  }
  return {
    ...(raw.name ? { name: raw.name } : {}),
    ...(raw.description ? { description: raw.description } : {}),
    ...(clientCompat ? { clientCompat } : {}),
    raw
  };
}

export function extractSkillSummary(content: string) {
  const fm = parseSkillFrontmatter(content);
  if (fm.description?.trim()) return fm.description.trim().slice(0, 320);
  const body = content.replace(/^\uFEFF/, "").replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  const heading = body.match(/^#\s+(.+)$/m)?.[1]?.trim();
  const summary = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("#") && !line.startsWith("---"));
  return (heading || summary || "").slice(0, 320);
}

export async function readSkillMetadata(skillFile: string) {
  try {
    const content = await readFile(skillFile, "utf8");
    const fm = parseSkillFrontmatter(content);
    return {
      frontmatter: fm,
      description: extractSkillSummary(content)
    };
  } catch {
    return {
      frontmatter: { raw: {} } as ParsedSkillFrontmatter,
      description: ""
    };
  }
}

async function listSkillDir(root: string, source: SkillInfo["source"], relativeRoot: string) {
  const directory = path.join(root, relativeRoot);
  let entries: string[] = [];
  try {
    entries = await readdir(directory);
  } catch {
    return [];
  }
  const skills: SkillInfo[] = [];
  for (const name of entries) {
    if (name.startsWith(".")) continue;
    const skillDir = path.join(directory, name);
    let info;
    try {
      info = await stat(skillDir);
    } catch {
      continue;
    }
    if (!info.isDirectory()) continue;
    const skillFile = path.join(skillDir, "SKILL.md");
    try {
      const fileInfo = await stat(skillFile);
      if (!fileInfo.isFile()) continue;
    } catch {
      continue;
    }
    const meta = await readSkillMetadata(skillFile);
    skills.push({
      id: `${source}:${name}`,
      name,
      source,
      path: path.posix.join(relativeRoot, name, "SKILL.md"),
      description: meta.description
    });
  }
  return skills.sort((left, right) => left.name.localeCompare(right.name));
}

export async function listProviderSkills(codexHome: string) {
  return listSkillDir(codexHome, "provider", "skills");
}

export async function listProjectSkills(projectRoot: string, client: ClientType = "codex") {
  const dirs = client === "claude-code" ? CLAUDE_PROJECT_SKILL_DIRS : CODEX_PROJECT_SKILL_DIRS;
  const groups = await Promise.all(
    dirs.map((directory) => listSkillDir(projectRoot, "project", directory))
  );
  const seen = new Set<string>();
  const skills: SkillInfo[] = [];
  for (const group of groups) {
    for (const skill of group) {
      if (seen.has(skill.name)) continue;
      seen.add(skill.name);
      skills.push(skill);
    }
  }
  return skills;
}
