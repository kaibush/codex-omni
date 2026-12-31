import type { ThreadGoal } from "@/types";

export type { ThreadGoal, ThreadGoalStatus } from "@/types";

export function isThreadGoalLocked(goal: { status: string } | null | undefined) {
  return goal?.status === "budget_limited" || goal?.status === "usage_limited";
}

export function formatTokenCount(value: number) {
  return Math.max(0, Math.round(value)).toLocaleString("zh-CN");
}

export function threadGoalBannerCopy(goal: ThreadGoal) {
  const used = formatTokenCount(goal.tokensUsed);
  const budget = goal.tokenBudget == null ? "未设置" : formatTokenCount(goal.tokenBudget);
  const titles: Record<ThreadGoal["status"], string> = {
    active: "正在执行目标",
    paused: "目标已暂停",
    complete: "目标已完成",
    blocked: "目标受阻",
    usage_limited: "目标用量已达上限",
    budget_limited: "目标额度已用尽"
  };
  const detail = goal.status === "budget_limited"
    ? "用 /goal resume --budget 新总额 继续，或清除目标。"
    : goal.status === "usage_limited" ? "用量恢复后可继续，或清除目标。" : "";
  return {
    title: titles[goal.status],
    summary: `已用 ${used} / ${budget} tokens。${detail}`,
    objective: goal.objective.trim()
  };
}
