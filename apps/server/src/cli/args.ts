export type CliStartOptions = {
  host?: string;
  port?: string;
  data?: string;
  origin?: string;
  staticDir?: string;
  hub?: boolean;
  localNode?: boolean;
  hubUrl?: string;
  hubToken?: string;
};

export type CliAgentOptions = {
  hubUrl: string;
  token?: string;
  name?: string;
  nodeId?: string;
  tags?: string[];
  data?: string;
};

export type CliCommand =
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "start"; options: CliStartOptions }
  | { kind: "hub"; options: CliStartOptions }
  | { kind: "agent"; options: CliAgentOptions }
  | { kind: "user-create"; username: string; password: string }
  | { kind: "error"; message: string };

function takeValue(args: string[], index: number, flag: string) {
  const value = args[index + 1];
  if (!value || value.startsWith("-")) {
    throw new Error(`${flag} 需要参数`);
  }
  return { value, consumed: 2 };
}

function parseServerFlags(
  flagArgs: string[],
  mode: "start" | "hub"
): CliCommand {
  const options: CliStartOptions = mode === "hub" ? { hub: true } : {};
  for (let index = 0; index < flagArgs.length; ) {
    const flag = flagArgs[index] ?? "";
    if (flag === "-h" || flag === "--help") return { kind: "help" };
    if (flag === "-v" || flag === "--version") return { kind: "version" };
    if (flag === "--hub" && mode === "start") {
      options.hub = true;
      index += 1;
      continue;
    }
    if (flag === "--no-hub" && mode === "start") {
      options.hub = false;
      index += 1;
      continue;
    }
    if (flag === "--no-local-node") {
      options.localNode = false;
      index += 1;
      continue;
    }
    if (
      flag === "--host" ||
      flag === "--port" ||
      flag === "--data" ||
      flag === "--origin" ||
      flag === "--static" ||
      (mode === "start" && (flag === "--hub-url" || flag === "--hub-token"))
    ) {
      const taken = takeValue(flagArgs, index, flag);
      if (flag === "--host") options.host = taken.value;
      if (flag === "--port") options.port = taken.value;
      if (flag === "--data") options.data = taken.value;
      if (flag === "--origin") options.origin = taken.value;
      if (flag === "--static") options.staticDir = taken.value;
      if (flag === "--hub-url") options.hubUrl = taken.value;
      if (flag === "--hub-token") options.hubToken = taken.value;
      index += taken.consumed;
      continue;
    }
    return { kind: "error", message: `未知参数 ${flag}` };
  }
  return { kind: mode, options };
}

export function parseCliArgs(argv: string[]): CliCommand {
  const args = argv.slice(2);
  try {
    if (args.length === 0) return { kind: "start", options: {} };
    const first = args[0] ?? "";
    if (first === "-h" || first === "--help" || first === "help") return { kind: "help" };
    if (first === "-v" || first === "--version" || first === "version") return { kind: "version" };

    if (first === "user") {
      const action = args[1];
      if (action !== "create") {
        return { kind: "error", message: "用法: codex-omni user create --username NAME --password PASSWORD" };
      }
      let username = "";
      let password = "";
      for (let index = 2; index < args.length; ) {
        const flag = args[index] ?? "";
        if (flag === "--username" || flag === "--password") {
          const taken = takeValue(args, index, flag);
          if (flag === "--username") username = taken.value;
          else password = taken.value;
          index += taken.consumed;
          continue;
        }
        return { kind: "error", message: `未知参数 ${flag}` };
      }
      if (!username || !password || password.length < 8) {
        return {
          kind: "error",
          message: "用法: codex-omni user create --username NAME --password PASSWORD（密码至少 8 位）"
        };
      }
      return { kind: "user-create", username, password };
    }

    if (first === "hub") {
      return parseServerFlags(args.slice(1), "hub");
    }

    if (first === "agent") {
      const agentArgs = args.slice(1);
      let hubUrl = "";
      let token: string | undefined;
      let name: string | undefined;
      let nodeId: string | undefined;
      let data: string | undefined;
      const tags: string[] = [];

      for (let index = 0; index < agentArgs.length; ) {
        const flag = agentArgs[index] ?? "";
        if (flag === "-h" || flag === "--help") return { kind: "help" };
        if (flag === "-v" || flag === "--version") return { kind: "version" };
        if (
          flag === "--hub" ||
          flag === "--token" ||
          flag === "--name" ||
          flag === "--node-id" ||
          flag === "--tags" ||
          flag === "--data"
        ) {
          const taken = takeValue(agentArgs, index, flag);
          if (flag === "--hub") hubUrl = taken.value;
          if (flag === "--token") token = taken.value;
          if (flag === "--name") name = taken.value;
          if (flag === "--node-id") nodeId = taken.value;
          if (flag === "--data") data = taken.value;
          if (flag === "--tags") {
            for (const part of taken.value.split(",")) {
              const clean = part.trim();
              if (clean && !tags.includes(clean)) tags.push(clean);
            }
          }
          index += taken.consumed;
          continue;
        }
        return { kind: "error", message: `未知参数 ${flag}` };
      }

      if (!hubUrl) {
        return {
          kind: "error",
          message:
            "用法: codex-omni agent --hub <url> [--token <token>] [--name <name>] [--node-id <id>] [--tags <a,b>] [--data <file>]"
        };
      }

      const options: CliAgentOptions = {
        hubUrl,
        ...(token ? { token } : {}),
        ...(name ? { name } : {}),
        ...(nodeId ? { nodeId } : {}),
        ...(tags.length > 0 ? { tags } : {}),
        ...(data ? { data } : {})
      };
      return { kind: "agent", options };
    }

    const startArgs = first === "start" ? args.slice(1) : args;
    if (first !== "start" && !first.startsWith("-")) {
      return { kind: "error", message: `未知命令 ${first}` };
    }
    return parseServerFlags(startArgs, "start");
  } catch (error) {
    return { kind: "error", message: error instanceof Error ? error.message : String(error) };
  }
}

export function applyStartOptions(options: CliStartOptions) {
  if (options.host) process.env.CODEX_OMNI_HOST = options.host;
  if (options.port) process.env.CODEX_OMNI_PORT = options.port;
  if (options.data) process.env.CODEX_OMNI_DATABASE = options.data;
  if (options.origin) process.env.CODEX_OMNI_ORIGIN = options.origin;
  if (options.staticDir) process.env.CODEX_OMNI_STATIC = options.staticDir;
  if (options.hub === true) process.env.CODEX_OMNI_HUB = "true";
  if (options.hub === false) process.env.CODEX_OMNI_HUB = "false";
  if (options.localNode === false) process.env.CODEX_OMNI_LOCAL_NODE = "false";
  if (options.hubUrl) process.env.CODEX_OMNI_HUB_URL = options.hubUrl;
  if (options.hubToken) process.env.CODEX_OMNI_HUB_TOKEN = options.hubToken;
}

export const CLI_HELP = `Codex Omni

用法:
  codex-omni [start] [选项]
  codex-omni hub [--no-local-node] [选项]
  codex-omni agent --hub <url> [--token <token>] [--name <name>] [--node-id <id>] [--tags <a,b>] [--data <file>]
  codex-omni user create --username NAME --password PASSWORD

服务选项:
  --host <addr>       监听地址，默认 127.0.0.1
  --port <port>       端口，默认 8790
  --data <file>       SQLite 路径，默认 ./data/codex-omni.db
  --origin <url>      CORS Origin 白名单，逗号分隔
  --static <dir>      前端静态目录；不传则自动使用打包内的 public
  --hub / --no-hub    启用或关闭主控（Hub）控制面（默认启用）
  --no-local-node     主控不列出本机节点，停用本机定时任务、桌面自启和主机指标
  --hub-url <url>     混合模式：同时将当前节点连接到远程主控
  --hub-token <tok>   混合模式注册令牌或凭据
  -h, --help          显示帮助
  -v, --version       显示版本

节点代理选项 (agent):
  --hub <url>         主控地址（必填）
  --token <token>     一次性注册令牌（omni_enroll_...）或凭据（<nodeId>.<secret>）
  --name <name>       节点显示名称
  --node-id <id>      自定义节点 ID
  --tags <a,b>        节点标签，逗号分隔
  --data <file>       本地 SQLite 路径

示例:
  npx @kaibush/codex-omni
  codex-omni start --port 8790
  codex-omni hub --no-local-node --host 0.0.0.0 --port 8790
  codex-omni agent --hub https://hub.example.com --token omni_enroll_xxx --name gpu-01
  codex-omni user create --username admin --password 'change-this-password'
`;
