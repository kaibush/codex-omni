import { Ban, GitFork, Target } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isThreadGoalLocked, threadGoalBannerCopy, type ThreadGoal } from "@/lib/thread-goal";

export function ThreadGoalBanner({
  goal,
  busy = false,
  disabled = false,
  onPause,
  onResume,
  onClear,
  onFork
}: {
  goal: ThreadGoal | null | undefined;
  busy?: boolean;
  disabled?: boolean;
  onPause?: (() => void) | undefined;
  onResume?: (() => void) | undefined;
  onClear: () => void;
  onFork?: () => void;
}) {
  if (!goal) return null;
  const locked = isThreadGoalLocked(goal);
  const running = disabled && goal.status === "active";
  const copy = threadGoalBannerCopy(goal);
  return (
    <div className="thread-goal-banner" data-locked={locked} role="status">
      {locked ? <Ban className="mt-0.5 size-4 shrink-0 text-amber-700" /> : <Target className="mt-0.5 size-4 shrink-0" />}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground" title={copy.objective}>
          {goal.status === "active" && !running ? "目标待恢复" : copy.title} · {copy.objective}
        </p>
        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">{copy.summary}</p>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {running && onPause ? (
          <Button type="button" size="sm" variant="outline" onClick={onPause}>暂停目标</Button>
        ) : null}
        {!disabled && onResume && goal.status !== "budget_limited" && goal.status !== "complete" ? (
          <Button type="button" size="sm" disabled={busy} onClick={onResume}>恢复目标</Button>
        ) : null}
        {locked && onFork ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 rounded-lg"
            onClick={onFork}
          >
            <GitFork className="size-3.5" />
            分叉新会话
          </Button>
        ) : null}
        {!running && <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-8 rounded-lg"
          disabled={busy || disabled}
          title={disabled ? "请先停止当前任务" : "清除目标"}
          onClick={onClear}
        >
          {busy ? "正在清除…" : "清除目标"}
        </Button>}
      </div>
    </div>
  );
}
