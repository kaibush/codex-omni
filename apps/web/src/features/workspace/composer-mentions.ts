import type { CodexCommand } from "@codex-omni/protocol";
import type { PaletteAction } from "./command-palette";

export const SLASH_COMMANDS = [
  {
    name: "/review",
    title: "审查变更",
    prompt: "请审查当前工作区的代码变更：指出风险、回归点和建议测试，不要直接提交。"
  },
  {
    name: "/test",
    title: "运行测试",
    prompt: "请运行当前项目测试。若失败，定位原因并修复，最后汇报结果。"
  },
  {
    name: "/commit",
    title: "提交变更",
    prompt: "请查看当前 Git 变更，撰写简洁的提交说明，确认范围后提交。不要 push。"
  },
  {
    name: "/explain",
    title: "解释代码",
    prompt: "请解释当前上下文中的代码或变更，重点说明行为、边界条件和调用关系。"
  }
] as const;

export type SlashCommand = {
  name: string;
  title: string;
  source?: string;
  codexCommand?: CodexCommand;
  pluginId?: string;
  terminal?: boolean;
  prompt?: string;
  codexPrompt?: boolean;
  invocation?: string;
  action?:
    | PaletteAction
    | "model"
    | "effort"
    | "tools"
    | "plan"
    | "execute"
    | "live"
    | "agents"
    | "help"
    | "rename"
    | "archive"
    | "delete"
    | "pwd"
    | "rollout"
    | "side"
    | "presets"
    | "fork"
    | "copy"
    | "rewind"
    | "export"
    | "mention"
    | "plugins"
    | "stop"
    | "reload-skills";
};

export type SlashExpandContext = {
  projectName?: string | undefined;
  sessionTitle?: string | undefined;
};

const RECENT_SLASH_KEY = "codex-omni:recent-slash:v1";

export function loadRecentSlashCommands() {
  try {
    const value = JSON.parse(localStorage.getItem(RECENT_SLASH_KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

export function rememberSlashCommand(name: string) {
  try {
    const next = [name, ...loadRecentSlashCommands().filter((item) => item !== name)].slice(0, 8);
    localStorage.setItem(RECENT_SLASH_KEY, JSON.stringify(next));
  } catch {
    // private browsing
  }
}

export function slashSuggestions(items: SlashCommand[], query: string) {
  const recent = loadRecentSlashCommands();
  const needle = query.toLowerCase();
  const rank = (item: SlashCommand) => {
    const name = item.name.toLowerCase();
    if (name === needle) return 0;
    if (name.startsWith(needle)) return 1;
    if (name.includes(needle.slice(1))) return 2;
    return 3;
  };
  const recency = (name: string) => {
    const index = recent.indexOf(name);
    return index < 0 ? recent.length : index;
  };
  return items
    .filter(
      (item) =>
        item.name[0] === query[0] &&
        [item.name, item.title, item.source].some((value) =>
          value?.toLowerCase().includes(needle.slice(1))
        )
    )
    .sort((a, b) => rank(a) - rank(b) || recency(a.name) - recency(b.name));
}

export function findSlashCommand(input: string, commands: readonly SlashCommand[]) {
  const text = input.trim();
  return commands.find(
    ({ name }) => text === name || (text.startsWith(name) && /\s/.test(text.charAt(name.length)))
  );
}

function expandCodexPrompt(prompt: string, args: string) {
  const tokens = args.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g) ?? [];
  const values = tokens.map((token) => token.replace(/"([^"]*)"|'([^']*)'/g, (_, a, b) => a ?? b));
  const named = new Map<string, string>();
  for (const token of values) {
    const separator = token.indexOf("=");
    if (separator > 0) named.set(token.slice(0, separator), token.slice(separator + 1));
  }
  return prompt.replace(/\$(\$|[1-9]|[A-Z][A-Z0-9_]*)/g, (_, key: string) => {
    if (key === "$") return "$";
    if (key === "ARGUMENTS") return args;
    if (/^[1-9]$/.test(key)) return values[Number(key) - 1] ?? "";
    const value = named.get(key);
    if (value === undefined) throw new Error(`请补充提示词参数 ${key}=…`);
    return value;
  });
}

export function expandSlashCommand(
  input: string,
  commands: readonly SlashCommand[] = SLASH_COMMANDS,
  context: SlashExpandContext = {}
) {
  const trimmed = input.trim();
  const command = findSlashCommand(trimmed, commands);
  if (!command) return input;
  rememberSlashCommand(command.name);
  if (command.invocation) return command.invocation + trimmed.slice(command.name.length);
  if (command.prompt === undefined) return input;
  const rest = trimmed.slice(command.name.length).trim();
  if (command.codexPrompt) return expandCodexPrompt(command.prompt, rest);
  const values: Record<string, string> = {
    input: rest,
    date: new Date().toISOString().slice(0, 10),
    project: context.projectName ?? "",
    session: context.sessionTitle ?? ""
  };
  const expanded = command.prompt.replace(
    /\{\{\s*(input|date|project|session)\s*\}\}/gi,
    (_, key: string) => {
      return values[key.toLowerCase()] ?? "";
    }
  );
  if (rest && !/\{\{\s*input\s*\}\}/i.test(command.prompt)) return `${expanded}\n\n${rest}`;
  return expanded;
}

export function mentionQuery(input: string, caret: number) {
  const before = input.slice(0, caret);
  const at = before.lastIndexOf("@");
  if (at < 0) return null;
  if (at > 0 && /[\w./]/.test(before[at - 1] ?? "")) return null;
  const token = before.slice(at + 1);
  if (token.includes("\n") || token.includes(" ")) return null;
  return { start: at, query: token };
}

export function slashQuery(input: string, caret: number) {
  const before = input.slice(0, caret);
  if (/^\/[^\s/]*$/.test(before)) return before;
  return before.match(/(?:^|\s)(\$[\p{L}\p{N}_.:-]*)$/u)?.[1] ?? null;
}

export function extractMentions(message: string) {
  return [...new Set((message.match(/@[\w./-]+/g) ?? []).map((item) => item.slice(1)))];
}

export function insertAt(input: string, start: number, caret: number, value: string) {
  return `${input.slice(0, start)}${value}${input.slice(caret)}`;
}
