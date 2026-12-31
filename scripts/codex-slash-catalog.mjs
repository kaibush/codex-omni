import { readFile, writeFile } from "node:fs/promises";

const catalogFile = new URL("../apps/server/src/codex-slash-catalog.json", import.meta.url);
const packageFile = new URL("../packages/codex-runtime/package.json", import.meta.url);
const pkg = JSON.parse(await readFile(packageFile, "utf8"));
export const codexPin = pkg.dependencies?.["@openai/codex-sdk"];
if (!/^\d+\.\d+\.\d+$/.test(codexPin)) {
  throw new Error("@openai/codex-sdk 必须钉死稳定版");
}

export async function checkCodexSlashCatalog() {
  const catalog = JSON.parse(await readFile(catalogFile, "utf8"));
  if (catalog.version !== codexPin || !catalog.commands?.length) {
    throw new Error("Codex 命令目录与 SDK 版本不一致，请运行 pnpm update:codex-commands");
  }
  console.log("Codex " + catalog.version + " · " + catalog.commands.length + " 个斜杠命令及别名");
}

if (process.argv[2] === "--write") {
  // app-server does not expose TUI commands. Generate from the exact bundled release.
  const url = "https://raw.githubusercontent.com/openai/codex/rust-v" + codexPin + "/codex-rs/tui/src/slash_command.rs";
  const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok) throw new Error("无法读取 Codex 命令表，HTTP " + response.status);
  const source = await response.text();
  const body = /pub enum SlashCommand\s*\{([^}]+)\}/.exec(source)?.[1];
  if (!body || !source.includes('#[strum(serialize_all = "kebab-case")]')) {
    throw new Error("Codex 命令表格式已变化，请更新解析器");
  }
  const descriptions = new Map();
  for (const [, variants, literal] of source.matchAll(/^\s*((?:SlashCommand::\w+(?:\s*\|\s*)?)+)\s*=>\s*(?:\{\s*)?("(?:\\.|[^"\\])*")/gm)) {
    for (const [, variant] of variants.matchAll(/SlashCommand::(\w+)/g)) {
      descriptions.set(variant, JSON.parse(literal));
    }
  }
  // Reject unfamiliar enum syntax instead of silently generating a partial list.
  const entries = body.replace(/\/\/[^\n]*/g, "").trim().split(/,\s*(?![^[]*\])/).filter(Boolean);
  const names = new Set();
  const commands = entries.flatMap((entry) => {
    const match = /^(?:#\[strum\(([^)]+)\)\]\s*)?(\w+)$/.exec(entry.trim());
    if (!match || !descriptions.has(match[2])) throw new Error("无法解析 Codex 命令 " + entry);
    const attrs = (match[1] ?? "").split(/,\s*/).filter(Boolean);
    const spellings = attrs.map((attr) => {
      const alias = /^(?:serialize|to_string)\s*=\s*"([a-z0-9-]+)"$/.exec(attr);
      if (!alias) throw new Error("未知 Codex 命令属性 " + attr);
      return alias[1];
    });
    const fallback = match[2].replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
    return (spellings.length ? spellings : [fallback]).map((name) => {
      if (names.has(name)) throw new Error("Codex 命令重复 " + name);
      names.add(name);
      return { name, description: descriptions.get(match[2]) };
    });
  });
  await writeFile(catalogFile, JSON.stringify({ version: codexPin, commands }, null, 2) + "\n");
  await checkCodexSlashCatalog();
}
