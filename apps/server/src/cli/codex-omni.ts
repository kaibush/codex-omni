#!/usr/bin/env node
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Store } from "@codex-omni/db";
import { createUser, initAuth } from "../auth.js";
import { resolveDatabasePath } from "../database-path.js";
import { startAgentMode } from "../hub/agent-runner.js";
import { applyStartOptions, CLI_HELP, parseCliArgs } from "./args.js";

const here = path.dirname(fileURLToPath(import.meta.url));

async function readVersion() {
  const pkgPath = path.resolve(here, "../../package.json");
  try {
    const pkg = JSON.parse(await readFile(pkgPath, "utf8")) as { version?: string };
    return pkg.version ?? "0.1.0";
  } catch {
    return "0.1.0";
  }
}

async function createAdmin(username: string, password: string) {
  const database = resolveDatabasePath();
  await mkdir(path.dirname(database), { recursive: true });
  const store = new Store(database);
  initAuth(store.db);
  await createUser(store.db, username, password, "admin");
  store.db.close();
  console.log(`已创建管理员 ${username}`);
}

const command = parseCliArgs(process.argv);
if (command.kind === "help") {
  console.log(CLI_HELP.trimEnd());
  process.exit(0);
}
if (command.kind === "version") {
  console.log(await readVersion());
  process.exit(0);
}
if (command.kind === "error") {
  console.error(command.message);
  process.exit(1);
}
if (command.kind === "user-create") {
  await createAdmin(command.username, command.password);
  process.exit(0);
}
if (command.kind === "agent") {
  const token = command.options.token ?? process.env.CODEX_OMNI_HUB_TOKEN;
  const agent = await startAgentMode({
    hubUrl: command.options.hubUrl,
    ...(token ? { token } : {}),
    ...(command.options.name ? { name: command.options.name } : {}),
    ...(command.options.nodeId ? { nodeId: command.options.nodeId } : {}),
    ...(command.options.tags ? { tags: command.options.tags } : {}),
    ...(command.options.data ? { dataPath: command.options.data } : {}),
    logger: true
  });

  console.log(`Codex Omni Agent 已启动 (nodeId=${agent.nodeId}, hub=${command.options.hubUrl})`);

  let stopping = false;
  const shutdown = (signal: NodeJS.Signals) => {
    if (stopping) return;
    stopping = true;
    console.log(`收到 ${signal}，正在关闭节点代理...`);
    void agent.stop().finally(() => process.exit(0));
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} else {
  applyStartOptions(command.options);
  await import("../index.js");
}
