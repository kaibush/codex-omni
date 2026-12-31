import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const runtimePkg = JSON.parse(
  await readFile(path.join(root, "packages/codex-runtime/package.json"), "utf8")
);
const pin = String(runtimePkg.dependencies?.["@openai/codex-sdk"] ?? "").trim();
if (!/^\d+\.\d+\.\d+$/.test(pin)) {
  throw new Error(`@openai/codex-sdk 必须钉死稳定版，当前是 ${pin || "空"}`);
}

// The app-server doesn't expose the TUI's command registry. Compare the
// matching release, including strum aliases, when the SDK pin changes.
async function checkSlashCommands(version) {
  const catalog = JSON.parse(
    await readFile(path.join(root, "packages/protocol/src/codex-commands.json"), "utf8")
  );
  const names = Object.values(catalog).flatMap((group) => Array.isArray(group) ? group : Object.keys(group));
  const known = new Set(names);
  if (known.size !== names.length) throw new Error("Codex 命令重复注册");
  const url = `https://raw.githubusercontent.com/openai/codex/rust-v${version}/codex-rs/tui/src/slash_command.rs`;
  let source;
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    source = await response.text();
  } catch (error) {
    console.warn(`check-codex-sdk: 无法读取 Codex ${version} 命令表，跳过在线对照（${error.message}）`);
    return;
  }
  const body = /pub enum SlashCommand\s*\{([^}]+)\}/.exec(source)?.[1];
  if (!body) throw new Error("Codex 命令表格式已变化，请更新解析器");
  const upstream = new Set();
  for (const match of body.matchAll(/^\s*(?:#\[strum\(([^)]+)\)\]\s*)?(\w+),/gm)) {
    const aliases = [...(match[1] ?? "").matchAll(/(?:serialize|to_string)\s*=\s*"([^"]+)"/g)];
    if (aliases.length) {
      for (const alias of aliases) upstream.add(alias[1]);
    } else {
      upstream.add(match[2].replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase());
    }
  }
  const missing = [...upstream].filter((name) => !known.has(name));
  const removed = names.filter((name) => !upstream.has(name));
  if (missing.length || removed.length) {
    throw new Error(`请更新 Codex 命令路由，新增 [${missing.join(", ")}]，移除 [${removed.join(", ")}]`);
  }
  console.log(`Codex ${version} · 已核对 ${known.size} 个斜杠命令及别名`);
}

await checkSlashCommands(pin);

try {
  const sdkPkg = JSON.parse(
    await readFile(
      path.join(root, "packages/codex-runtime/node_modules/@openai/codex-sdk/package.json"),
      "utf8"
    )
  );
  const cliDep = String(sdkPkg.dependencies?.["@openai/codex"] ?? "").trim();
  if (cliDep && cliDep !== pin) {
    throw new Error(`@openai/codex-sdk@${pin} 依赖 @openai/codex@${cliDep}，必须同版本`);
  }
} catch (error) {
  if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
    console.warn("check-codex-sdk: 未安装 @openai/codex-sdk，跳过 CLI 同版本检查");
  } else {
    throw error;
  }
}

const response = await fetch("https://registry.npmjs.org/@openai/codex-sdk/latest", {
  headers: { Accept: "application/json", "User-Agent": "CodexOmni" },
  signal: AbortSignal.timeout(10_000)
});
if (!response.ok) {
  console.warn(`check-codex-sdk: npm registry HTTP ${response.status}，跳过最新版本比较`);
  process.exit(0);
}
const payload = await response.json();
const latest = String(payload.version ?? "").trim();
if (!latest || latest.includes("-")) {
  console.warn(`check-codex-sdk: npm latest 不是稳定版（${latest || "空"}），跳过`);
  process.exit(0);
}

const parse = (value) => {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(value);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
};
const current = parse(pin);
const remote = parse(latest);
if (!current || !remote) {
  throw new Error(`无法比较 Codex SDK 版本：pin=${pin} latest=${latest}`);
}

const majorDiff = remote.major !== current.major;
const minorDiff = Math.abs(remote.minor - current.minor);
console.log(`Codex SDK pin ${pin} · npm latest ${latest}`);
if (majorDiff || minorDiff >= 2) {
  throw new Error(
    `@openai/codex-sdk 落后过多：当前 ${pin}，npm 最新稳定版 ${latest}。请升级并保持 @openai/codex 同版本。`
  );
}
if (pin !== latest) {
  console.warn(`Codex SDK 有新稳定版 ${latest}，当前钉死 ${pin}。`);
}
