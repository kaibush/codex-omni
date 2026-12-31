import { z } from "zod/v3";

// Omni routes and internal exclusions. The runtime catalog is generated separately.
export const codexCommands = {
  "native": {
    "goal": "设置持续目标，支持 --budget 数量、status、pause、resume、clear",
    "compact": "压缩当前对话的上下文",
    "review": "审查未提交的变更，支持 --base 分支、--commit 提交或审查要求"
  },
  "internal": [
    "test-approval",
    "debug-m-drop",
    "debug-m-update"
  ]
};
export type CodexCommand = keyof typeof codexCommands.native;
export const codexCommandSchema = z.enum(Object.keys(codexCommands.native) as [CodexCommand, ...CodexCommand[]]);
const budget = z.number().int().positive().safe().optional();
export const goalRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start"), objective: z.string().trim().min(1), tokenBudget: budget }),
  z.object({ action: z.literal("resume"), tokenBudget: budget })
]);
export const reviewTargetSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("baseBranch"), branch: z.string().min(1) }),
  z.object({ type: z.literal("commit"), sha: z.string().min(1), title: z.null() })
]);

type ParsedCodexCommand =
  | { name: "compact" }
  | { name: "review"; instructions: string; target?: z.infer<typeof reviewTargetSchema> }
  | { name: "goal"; goal: z.infer<typeof goalRequestSchema> | { action: "status" | "pause" | "clear" } }
  | { name: CodexCommand; error: string };

export function parseCodexCommand(message: string): ParsedCodexCommand | undefined {
  const text = message.trim();
  const first = text.split(/\s/, 1)[0]!;
  if (!first.startsWith("/") || !Object.hasOwn(codexCommands.native, first.slice(1))) return;
  const args = text.slice(first.length).trim();
  if (first === "/compact") {
    return args ? { name: "compact", error: "Codex /compact 请单独发送，无需参数" } : { name: "compact" };
  }
  if (first === "/review") {
    if (!args.startsWith("--")) return { name: "review", instructions: args };
    const match = /^--(base|commit)(?:\s+|=)([^-\s]\S*)$/.exec(args);
    if (!match) return { name: "review", error: "请使用 /review --base 分支、/review --commit 提交或 /review 审查要求" };
    const target = match[1] === "base"
      ? { type: "baseBranch" as const, branch: match[2]! }
      : { type: "commit" as const, sha: match[2]!, title: null };
    return { name: "review", instructions: "", target };
  }
  if (!args || args === "status") return { name: "goal", goal: { action: "status" } };
  if (args === "pause" || args === "clear") return { name: "goal", goal: { action: args } };
  const resume = /^resume(?:\s+--|$)/.test(args);
  let objective = resume ? args.slice("resume".length).trim() : args;
  let tokenBudget: number | undefined;
  if (objective.startsWith("--")) {
    const match = /^--budget(?:\s+|=)(\d+)(?:\s+|$)/.exec(objective);
    tokenBudget = Number(match?.[1]);
    if (!match || !Number.isSafeInteger(tokenBudget) || tokenBudget < 1)
      return { name: "goal", error: "请填写正整数 token 预算，例如 /goal --budget 50000 完成任务" };
    objective = objective.slice(match[0].length).trim();
  }
  if (resume && !objective) return { name: "goal", goal: { action: "resume", tokenBudget } };
  if (!objective || resume || /^(?:status|pause|clear)\s+--/.test(objective))
    return { name: "goal", error: "请使用 /goal [--budget 数量] 目标内容 或 /goal resume [--budget 数量]" };
  return { name: "goal", goal: { action: "start", objective, tokenBudget } };
}
