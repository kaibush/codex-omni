import { codexCommands, parseCodexCommand, type ClientType, type CodexCommand } from "@codex-omni/protocol";
import type { PromptTemplate, SkillCatalogEntry } from "@/types";
import { findSlashCommand, SLASH_COMMANDS, type SlashCommand } from "./composer-mentions";

export type ComposerSheet = "none" | "model" | "effort" | "tools";

const workspaceCommands: SlashCommand[] = [
  { name: "/model", title: "选择模型与供应商", action: "model" },
  { name: "/plan", title: "切换到计划模式，附带任务时仅规划本轮", action: "plan" },
  { name: "/execute", title: "切换到执行模式", action: "execute" },
  { name: "/permissions", title: "运行权限与更多工具", action: "tools" },
  { name: "/effort", title: "选择思考等级", action: "effort" },
  { name: "/skills", title: "管理项目技能", action: { type: "open-skills" } },
  { name: "/mcp", title: "管理 MCP 服务器", action: { type: "open-skills" } },
  { name: "/diff", title: "查看 Git 变更", action: { type: "open-view", view: "git" } },
  { name: "/status", title: "查看当前任务与上下文用量", action: "live" },
  { name: "/agents", title: "查看子代理", action: "agents" },
  { name: "/new", title: "新建对话", action: { type: "new-session" } },
  { name: "/resume", title: "最近对话", action: { type: "open-recent-sessions" } },
  { name: "/fork", title: "从当前对话创建分叉", action: "fork" },
  { name: "/rename", title: "重命名当前对话，可附带新标题", action: "rename" },
  { name: "/archive", title: "归档当前对话", action: "archive" },
  { name: "/delete", title: "确认删除当前对话", action: "delete" },
  { name: "/pwd", title: "查看当前项目目录", action: "pwd" },
  { name: "/presets", title: "管理自定义提示词", action: "presets" },
  { name: "/copy", title: "复制最近一条助手回复", action: "copy" },
  { name: "/rewind", title: "选择如何回退到上一次提问", action: "rewind" },
  { name: "/export", title: "导出当前对话，支持 Markdown 或 JSON", action: "export" },
  { name: "/mention", title: "引用项目文件", action: "mention" },
  { name: "/plugins", title: "管理工作台插件", action: "plugins" },
  { name: "/reload-skills", title: "重新读取当前项目的技能和指令", action: "reload-skills" },
  { name: "/tasks", title: "查看项目任务", action: { type: "open-tasks" } },
  { name: "/memory", title: "管理项目知识与规则", action: { type: "open-knowledge" } },
  { name: "/ps", title: "查看终端进程", action: { type: "open-terminal-processes" } },
  {
    name: "/terminal",
    title: "打开终端对话，使用 CLI 专属命令",
    action: { type: "open-view", view: "terminal-chat" }
  },
  { name: "/theme", title: "切换深色或浅色主题", action: { type: "toggle-theme" } },
  { name: "/stop", title: "停止正在运行的任务", action: "stop" },
  { name: "/settings", title: "打开设置", action: { type: "open-settings" } },
  { name: "/help", title: "打开工作台命令面板", action: "help" }
];

const codexShortcuts: SlashCommand[] = [
  { name: "/side", title: "分叉当前对话，可附带问题作为草稿", source: "工作台", action: "side" },
  { name: "/btw", title: "分叉当前对话，可附带问题作为草稿", source: "工作台", action: "side" },
  { name: "/rollout", title: "显示当前 Codex 会话记录路径", source: "工作台", action: "rollout" },
  { name: "/cwd", title: "查看当前项目目录", source: "工作台", action: "pwd" },
  { name: "/subagents", title: "查看子代理", source: "工作台", action: "agents" },
  { name: "/config", title: "打开工作台设置", source: "工作台", action: { type: "open-settings" } },
  { name: "/memories", title: "管理项目知识与规则", source: "工作台", action: { type: "open-knowledge" } },
  { name: "/usage", title: "查看会话用量", source: "工作台", action: "live" },
  {
    name: "/recap",
    title: "回顾当前对话与待办事项",
    source: "快捷提示词",
    prompt: "请根据当前对话简要回顾目标、已经完成的工作、关键决定和仍待处理的事项。"
  },
  {
    name: "/init",
    title: "分析项目并生成 AGENTS.md",
    source: "快捷提示词",
    prompt:
      "请先检查仓库结构、现有文档与项目约定，再为本项目生成简明的 AGENTS.md，包含开发、构建、测试命令和贡献规范。若文件已存在，请保留已有指令，仅提出需要补充的内容。"
  },
  { name: "/agent", title: "查看子代理", source: "工作台", action: "agents" },
  { name: "/approvals", title: "管理运行权限", source: "工作台", action: "tools" },
  { name: "/context", title: "查看上下文与用量", source: "工作台", action: "live" },
  {
    name: "/clear",
    title: "开始新对话，保留现有历史",
    source: "工作台",
    action: { type: "new-session" }
  }
];

// Available before Claude sends the first system/init for this session.
const claudeDescriptions: Record<string, string> = {
  goal: "设置或查看 Claude Code 的持续目标",
  compact: "压缩对话，可指定要保留的内容",
  context: "查看上下文占用",
  usage: "查看用量",
  init: "为项目生成 CLAUDE.md",
  "code-review": "审查代码",
  simplify: "检查并简化最近的代码变更",
  "security-review": "检查待提交变更的安全风险",
  recap: "回顾当前对话"
};

export type ClientCommand = {
  name: string;
  kind: string;
  description: string;
  enabled?: boolean;
  aliases?: string[];
  argumentHint?: string;
  prompt?: string;
  builtin?: boolean;
  sdk?: boolean;
  pluginId?: string;
  commands?: SkillCatalogEntry["commands"];
};

type CommandSources = {
  client: ClientType;
  pluginModel: boolean;
  plugins: { slash?: string | undefined; title?: string | undefined; pluginId: string }[];
  templates: Pick<PromptTemplate, "command" | "name" | "content">[];
  skills: Pick<
    SkillCatalogEntry,
    | "slug"
    | "name"
    | "commandName"
    | "parentSlug"
    | "description"
    | "source"
    | "origin"
    | "effectiveEnabled"
    | "userInvocable"
    | "commands"
  >[];
  capabilities?: {
    commands?: unknown;
    terminalCommands?: unknown;
    skills?: unknown;
    commandDetails?: ClientCommand[];
  };
  capabilitiesAt?: number;
  resourcesAt?: number;
  resources: ClientCommand[];
};

const bare = (name: string) => name.replace(/^\//, "");
const validName = (name: string) => /^[\p{L}\p{N}][\p{L}\p{N}_.:-]*$/u.test(name);
const claudeTerminal = ["doctor", "color", "focus", "reload-plugins"];

function capabilityNames(values: unknown, fallback: string[] = []) {
  if (!Array.isArray(values)) return fallback;
  return values.filter((value): value is string => typeof value === "string").map(bare);
}

export function buildSlashCommands({
  client,
  pluginModel,
  plugins,
  templates,
  skills,
  capabilities,
  capabilitiesAt = 0,
  resourcesAt = 0,
  resources
}: CommandSources) {
  // First match wins both in the menu and on direct submission. Plugins are dispatched first
  // by the kernel, including commands whose plugin has not activated yet.
  const commands = new Map<string, SlashCommand>();
  const add = (command: SlashCommand) => {
    if (!commands.has(command.name)) commands.set(command.name, command);
  };
  for (const plugin of plugins) {
    if (plugin.slash)
      add({
        name: `/${bare(plugin.slash)}`,
        pluginId: plugin.pluginId,
        title: plugin.title || plugin.pluginId,
        source: "插件"
      });
  }

  const claude = client === "claude-code";
  const unavailable = new Set(
    claude
      ? capabilityNames(capabilities?.terminalCommands, claudeTerminal)
      : resources.filter((entry) => entry.enabled === false).map((entry) => entry.name)
  );
  if (!claude) {
    if (!pluginModel) {
      for (const [name, title] of Object.entries(codexCommands.native)) {
        // The same-named skill remains available with its $ invocation.
        add({ name: `/${name}`, title, source: "Codex", codexCommand: name as CodexCommand });
      }
    }
    for (const resource of resources) {
      if (resource.enabled === true) unavailable.delete(resource.name);
    }
  }
  const shortcuts = new Map<string, SlashCommand[]>();
  const addShortcuts = (
    owner: string,
    invocation: string,
    items: SkillCatalogEntry["commands"]
  ) => {
    for (const command of items ?? []) {
      const alias = `/${command.name}`;
      const owners = shortcuts.get(alias) ?? [];
      owners.push({
        name: alias,
        source: owner,
        title: command.description,
        invocation: `${invocation} ${command.name}`
      });
      shortcuts.set(alias, owners);
    }
  };
  const aliases: SlashCommand[] = [];
  const localInvocations = new Set<string>();
  const localSkills = pluginModel ? [] : skills;
  const slugs = new Set(localSkills.map((skill) => skill.slug));
  for (const skill of localSkills) {
    if (!skill.effectiveEnabled || skill.userInvocable === false) {
      if (skill.commandName) unavailable.add(skill.commandName);
      unavailable.add(skill.slug);
      if (!slugs.has(skill.name)) unavailable.add(skill.name);
    }
  }
  for (const skill of localSkills) {
    const name = skill.commandName ?? skill.slug;
    if (unavailable.has(name) || unavailable.has(skill.slug)) continue;
    const source =
      skill.parentSlug ??
      (skill.origin === "client"
        ? "客户端 Skill"
        : { project: "项目 Skill", managed: "全局 Skill", host: "宿主机 Skill" }[skill.source]);
    const nativeName = validName(skill.name) && !slugs.has(skill.name) ? skill.name : skill.slug;
    const invocation = claude ? `/${name}` : `$${skill.commandName ?? nativeName}`;
    localInvocations.add(invocation);
    const title = skill.description || skill.name;
    add({ name: `/${skill.slug}`, title, source, invocation });
    add({ name: `$${skill.slug}`, title, source, invocation });
    if (
      nativeName !== skill.slug &&
      (claude || !skill.commandName || skill.commandName === nativeName)
    ) {
      aliases.push({ name: `/${nativeName}`, title, source, invocation });
      aliases.push({ name: `$${nativeName}`, title, source, invocation });
    }
    addShortcuts(skill.slug, invocation, skill.commands);
  }

  if (!pluginModel && !claude) {
    codexShortcuts.forEach(add);
    for (const resource of resources) {
      if (resource.enabled === false || !validName(resource.name) || unavailable.has(resource.name))
        continue;
      const name = `/${resource.name}`;
      const title = [resource.argumentHint, resource.description].filter(Boolean).join(" ");
      if (resource.kind === "prompt" && resource.prompt) {
        add({ name, title, source: "Codex 提示词", prompt: resource.prompt, codexPrompt: true });
      } else if (resource.kind === "skill") {
        const invocation = `$${resource.name}`;
        if (localInvocations.has(invocation)) continue;
        localInvocations.add(invocation);
        const source = resource.pluginId || "Codex Skill";
        add({ name, title, source, invocation });
        add({ name: invocation, title, source, invocation });
        addShortcuts(resource.name, invocation, resource.commands);
      }
    }
  }
  if (!pluginModel && claude) {
    // commands_changed and SDK discovery both return complete snapshots. An old
    // session must not restore uninstalled commands after a refresh.
    const refreshed = resources.some((item) => item.sdk) && resourcesAt >= capabilitiesAt;
    const details =
      !refreshed && Array.isArray(capabilities?.commandDetails)
        ? capabilities.commandDetails
        : resources.filter((entry) => entry.kind === "command");
    const names = refreshed
      ? []
      : capabilityNames(capabilities?.commands, Object.keys(claudeDescriptions));
    const workspaceNames = new Set(workspaceCommands.map((entry) => entry.name));
    const addClaude = (name: string, detail?: ClientCommand) => {
      if (!validName(name) || unavailable.has(name) || name.startsWith("omni-project:")) return;
      if (workspaceNames.has(`/${name}`) && (!detail || detail.builtin)) return;
      const title = Object.hasOwn(claudeDescriptions, name)
        ? claudeDescriptions[name]!
        : detail?.description || "客户端命令";
      const item = {
        name: `/${name}`,
        title: [detail?.argumentHint, title].filter(Boolean).join(" "),
        source: "Claude Code"
      };
      add(item);
      for (const alias of capabilityNames(detail?.aliases)) {
        if (validName(alias) && !alias.startsWith("omni-project:"))
          aliases.push({ ...item, name: `/${alias}`, invocation: item.name });
      }
    };
    for (const item of details) {
      if (typeof item?.name === "string") addClaude(bare(item.name), item);
    }
    for (const name of names) addClaude(name);
    if (!refreshed) for (const name of capabilityNames(capabilities?.skills)) addClaude(name);
  }
  for (const command of SLASH_COMMANDS) add({ ...command, source: "快捷提示词" });
  for (const item of templates) {
    if (item.command)
      add({ name: item.command, title: item.name, prompt: item.content, source: "自定义提示词" });
  }
  for (const command of workspaceCommands) add({ ...command, source: "工作台" });
  for (const alias of aliases) {
    if (!unavailable.has(alias.name.slice(1))) add(alias);
  }
  for (const [name, owners] of shortcuts) {
    const qualified = owners.length > 1 || commands.has(name) || unavailable.has(bare(name));
    for (const shortcut of owners) {
      add(qualified ? { ...shortcut, name: `/${shortcut.source}:${bare(name)}` } : shortcut);
    }
  }
  // Keep frequent controls visible even with a large installed skill catalog.
  if (!pluginModel && !claude) {
    for (const [name, title] of Object.entries(codexCommands.terminal)) {
      add({ name: `/${name}`, title, source: "终端专用", terminal: true });
    }
  }
  const top = ["/model", "/plan", "/skills", "/compact", "/review", "/goal"];
  return [...commands.values()].sort(
    (a, b) => Number(top.includes(b.name)) - Number(top.includes(a.name))
  );
}

// Use the same resolution for pasted input, menu selections and queue edits.
// Only the winning command can claim an invocation, including terminal fallbacks.
export function resolveSlashCommand(input: string, commands: SlashCommand[], sources: CommandSources) {
  const text = input.trim();
  const command = findSlashCommand(text, commands);
  const args = command ? text.slice(command.name.length).trim() : "";
  if (command?.pluginId) return { kind: "plugin", command } as const;
  if (command?.action && !(command.action === "plan" && args))
    return { kind: "action", command, args } as const;
  if (command?.codexCommand) {
    const native = parseCodexCommand(text)!;
    if ("error" in native) return { kind: "error", error: native.error } as const;
    if (native.name === "goal") {
      const action = native.goal.action;
      if (action === "status" || action === "pause" || action === "clear")
        return { kind: "control", action } as const;
    }
    return { kind: "native", native } as const;
  }
  if (text.startsWith("/") && !sources.pluginModel) {
    const name = text.slice(1).split(/\s/, 1)[0]!;
    const claude = sources.client === "claude-code";
    if (command?.terminal || (!command && claude && capabilityNames(sources.capabilities?.terminalCommands, claudeTerminal).includes(name)))
      return { kind: "terminal", name: `/${name}` } as const;
    if (!command && ((!claude && codexCommands.internal.includes(name)) || name === "goal"))
      return { kind: "error", error: `当前客户端未提供 /${name} 命令` } as const;
  }
  return { kind: "message", plan: command?.action === "plan" } as const;
}

export function requiresCommandTurn(input: string, commands: SlashCommand[]) {
  const text = input.trim();
  if (!text.includes("$") && !text.startsWith("/")) return false;
  const first = text.split(/\s/, 1)[0];
  if (commands.some((command) => command.name === first && command.prompt === undefined))
    return true;
  for (const match of text.matchAll(/(?:^|\s)(\$[\p{L}\p{N}_.:-]+)/gu)) {
    if (commands.some((command) => command.name === match[1])) return true;
  }
  return false;
}
