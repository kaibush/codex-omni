import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BotMessageSquare,
  Clock3,
  Cpu,
  ExternalLink,
  Folder,
  LoaderCircle,
  MemoryStick,
  PowerOff,
  RefreshCw,
  RotateCcw,
  Square,
  TerminalSquare,
  Trash2,
  Users
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/utils";
import type { TerminalProcessItem, TerminalProcessOverview } from "@/types";

type FilterKey = "all" | "running" | "idle" | "inactive";

const statusLabel: Record<TerminalProcessItem["status"], string> = {
  running: "运行中",
  provisioning: "启动中",
  detached: "已分离",
  exited: "已退出",
  failed: "异常",
  stopped: "已停止",
  needs_attention: "需处理"
};

function formatMemory(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 MB";
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  if (mb >= 100) return `${mb.toFixed(0)} MB`;
  return `${mb.toFixed(1)} MB`;
}

function formatDuration(since: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - since) / 1000));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `${days}天${hours % 24}小时`;
  }
  if (hours > 0) return `${hours}小时${minutes}分`;
  if (minutes > 0) return `${minutes}分${seconds % 60}秒`;
  return `${seconds}秒`;
}

export function useTerminalProcesses(enabled = true, refetchInterval: number | false = 15_000) {
  return useQuery({
    queryKey: ["terminal-processes"],
    queryFn: () => api<TerminalProcessOverview>("/api/terminal-processes"),
    enabled,
    refetchInterval: enabled ? refetchInterval : false
  });
}

export function TerminalProcessesButton({
  summary,
  onClick
}: {
  summary?: TerminalProcessOverview["summary"] | undefined;
  onClick: () => void;
}) {
  const running = summary?.running ?? 0;
  const idle = summary?.idleRunning ?? 0;
  const totalRss = summary?.totalRssBytes ?? 0;
  const tooltip =
    running > 0
      ? `终端进程 · ${running} 运行中${idle ? `（${idle} 空闲）` : ""} · ${formatMemory(totalRss)}`
      : "终端进程管理（当前无运行中终端）";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          aria-label="终端进程管理"
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors active:scale-[0.97] sm:h-7 sm:px-2.5 ${
            running > 0
              ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-[var(--live-accent)] hover:opacity-90"
              : "border-border/80 bg-muted/45 text-muted-foreground hover:bg-muted hover:text-foreground"
          }`}
        >
          <TerminalSquare className="size-3.5 shrink-0" />
          <span className="font-mono text-[11px] tabular-nums">{running}</span>
          {running > 0 ? (
            <span
              aria-hidden="true"
              className="omni-pulse-dot hidden size-1.5 rounded-full bg-emerald-500 text-emerald-500 sm:inline-block"
            />
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{tooltip}</TooltipContent>
    </Tooltip>
  );
}

export function TerminalProcessesDialog({
  open,
  onOpenChange,
  onOpenTerminal
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenTerminal: (item: TerminalProcessItem) => void;
}) {
  const [filter, setFilter] = useState<FilterKey>("all");
  const [busyKey, setBusyKey] = useState("");
  const queryClient = useQueryClient();
  const query = useTerminalProcesses(open, 3000);

  const data = query.data;
  const items = data?.items ?? [];
  const summary = data?.summary ?? {
    total: 0,
    running: 0,
    idleRunning: 0,
    inactive: 0,
    totalRssBytes: 0,
    totalCpuPercent: 0
  };

  const filtered = useMemo(() => {
    if (filter === "running") return items.filter((item) => item.running);
    if (filter === "idle") return items.filter((item) => item.running && item.subscriberCount === 0);
    if (filter === "inactive") return items.filter((item) => !item.running);
    return items;
  }, [filter, items]);

  const invalidateAll = async (projectId?: string) => {
    await queryClient.invalidateQueries({ queryKey: ["terminal-processes"] });
    await queryClient.invalidateQueries({ queryKey: ["runtime"] });
    if (projectId) {
      await queryClient.invalidateQueries({ queryKey: ["terminals", projectId] });
      await queryClient.invalidateQueries({ queryKey: ["terminal-chat-sessions", projectId] });
      await queryClient.invalidateQueries({ queryKey: ["sessions", projectId] });
    } else {
      await queryClient.invalidateQueries({ queryKey: ["terminals"] });
      await queryClient.invalidateQueries({ queryKey: ["terminal-chat-sessions"] });
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    }
  };

  const closeOrdinaryTerminal = async (item: TerminalProcessItem) => {
    setBusyKey(`close:${item.id}`);
    try {
      await api(`/api/terminals/${item.id}`, { method: "DELETE" });
      await invalidateAll(item.projectId);
      toast.success(`已关闭终端「${item.title}」`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "关闭终端失败");
    } finally {
      setBusyKey("");
    }
  };

  const stopTerminalChat = async (item: TerminalProcessItem) => {
    setBusyKey(`stop:${item.id}`);
    try {
      await api(`/api/terminal-sessions/${item.id}/stop`, { method: "POST" });
      await invalidateAll(item.projectId);
      toast.success(`已停止终端对话「${item.title}」，资源已释放`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "停止终端对话失败");
    } finally {
      setBusyKey("");
    }
  };

  const restartTerminalChat = async (item: TerminalProcessItem) => {
    setBusyKey(`restart:${item.id}`);
    try {
      await api(`/api/terminal-sessions/${item.id}/restart`, { method: "POST" });
      await invalidateAll(item.projectId);
      toast.success(`已重启终端对话「${item.title}」`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "重启终端对话失败");
    } finally {
      setBusyKey("");
    }
  };

  const deleteTerminalChat = async (item: TerminalProcessItem) => {
    if (!window.confirm(`彻底删除终端对话「${item.title}」及其历史输出记录？`)) return;
    setBusyKey(`delete:${item.id}`);
    try {
      await api(`/api/terminal-sessions/${item.id}`, { method: "DELETE" });
      await invalidateAll(item.projectId);
      toast.success(`已删除终端对话「${item.title}」`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "删除终端对话失败");
    } finally {
      setBusyKey("");
    }
  };

  const runCleanup = async (scope: "idle" | "running" | "inactive") => {
    if (scope === "running") {
      if (
        !window.confirm(
          `确认停止全部 ${summary.running} 个运行中的终端进程？\n普通终端会直接关闭；终端对话仅停止进程释放资源，保留历史记录。`
        )
      ) {
        return;
      }
    } else if (scope === "inactive") {
      const inactiveChats = items.filter((item) => !item.running && item.kind === "terminal-chat").length;
      if (
        inactiveChats > 0 &&
        !window.confirm(
          `确认清理全部 ${summary.inactive} 个已退出/已停止项？\n其中 ${inactiveChats} 条终端对话记录及其历史输出将被一并删除。`
        )
      ) {
        return;
      }
    }
    setBusyKey(`cleanup:${scope}`);
    try {
      const result = await api<{
        ok: boolean;
        affected: number;
        closedTerminals: number;
        stoppedTerminalChats: number;
        removedTerminalChats: number;
      }>("/api/terminal-processes/cleanup", {
        method: "POST",
        body: JSON.stringify({ scope })
      });
      await invalidateAll();
      if (result.affected === 0) {
        toast.message("没有需要处理的终端");
      } else {
        const parts = [
          result.closedTerminals ? `关闭 ${result.closedTerminals} 个普通终端` : "",
          result.stoppedTerminalChats ? `停止 ${result.stoppedTerminalChats} 个终端对话进程` : "",
          result.removedTerminalChats ? `删除 ${result.removedTerminalChats} 条已停止终端对话` : ""
        ].filter(Boolean);
        toast.success(parts.join("，"));
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "批量清理失败");
    } finally {
      setBusyKey("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[86dvh] max-w-4xl flex-col overflow-hidden p-0">
        <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3.5 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <DialogTitle className="flex items-center gap-2 text-base">
              <TerminalSquare className="size-4 text-primary" />
              终端进程管理
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs">
              统一查看跨工程的所有普通终端与终端对话进程树占用，随时跳转或停止释放物理内存与 CPU。
            </DialogDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="mr-6 h-8 shrink-0 gap-1.5 rounded-lg px-2.5 text-xs"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <RefreshCw className={`size-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
            刷新
          </Button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-3.5 sm:p-5">
          {/* KPI Summary Strip */}
          <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-muted/35 px-3 py-2.5">
              <div className="text-[11px] text-muted-foreground">运行中 / 总计</div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {summary.running}
                <span className="text-xs font-normal text-muted-foreground"> / {summary.total}</span>
              </div>
            </div>
            <div
              className={`rounded-xl border px-3 py-2.5 ${
                summary.idleRunning > 0
                  ? "border-amber-500/35 bg-amber-500/[0.06]"
                  : "border-border bg-muted/35"
              }`}
            >
              <div className="text-[11px] text-muted-foreground">无连接空闲</div>
              <div
                className={`mt-0.5 font-mono text-lg font-semibold tabular-nums ${
                  summary.idleRunning > 0 ? "text-amber-700 dark:text-amber-300" : ""
                }`}
              >
                {summary.idleRunning}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/35 px-3 py-2.5">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <MemoryStick className="size-3" /> 进程树内存
              </div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {formatMemory(summary.totalRssBytes)}
              </div>
            </div>
            <div className="rounded-xl border border-border bg-muted/35 px-3 py-2.5">
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <Cpu className="size-3" /> 进程树 CPU
              </div>
              <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums">
                {summary.totalCpuPercent.toFixed(1)}%
              </div>
            </div>
          </div>

          {/* Filters + One-Click Bulk Actions */}
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/80 bg-muted/40 p-1">
              {(
                [
                  ["all", `全部 ${summary.total}`],
                  ["running", `运行中 ${summary.running}`],
                  ["idle", `空闲 ${summary.idleRunning}`],
                  ["inactive", `已停止 ${summary.inactive}`]
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    filter === key
                      ? "bg-background text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={summary.idleRunning === 0 || Boolean(busyKey)}
                onClick={() => void runCleanup("idle")}
              >
                <PowerOff className="size-3.5" />
                停止空闲 ({summary.idleRunning})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs"
                disabled={summary.inactive === 0 || Boolean(busyKey)}
                onClick={() => void runCleanup("inactive")}
              >
                <Trash2 className="size-3.5" />
                清理已停止 ({summary.inactive})
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="h-8 text-xs"
                disabled={summary.running === 0 || Boolean(busyKey)}
                onClick={() => void runCleanup("running")}
              >
                <Square className="size-3.5" />
                全部停止 ({summary.running})
              </Button>
            </div>
          </div>

          {/* Process List */}
          {query.isPending ? (
            <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              正在采集终端进程与资源占用…
            </div>
          ) : query.isError ? (
            <div className="rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-sm text-destructive">
              {query.error instanceof Error ? query.error.message : "读取终端进程列表失败"}
            </div>
          ) : filtered.length > 0 ? (
            <div className="space-y-2.5">
              {filtered.map((item) => {
                const isIdle = item.running && item.subscriberCount === 0;
                const itemBusy = busyKey.endsWith(`:${item.id}`);
                return (
                  <article
                    key={`${item.kind}:${item.id}`}
                    className={`rounded-xl border bg-card p-3.5 transition-colors ${
                      isIdle ? "border-amber-500/35" : "border-border"
                    }`}
                  >
                    <div className="flex flex-wrap items-start gap-3">
                      <span
                        className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg ${
                          item.running
                            ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {item.kind === "terminal-chat" ? (
                          <BotMessageSquare className="size-4" />
                        ) : (
                          <TerminalSquare className="size-4" />
                        )}
                      </span>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                            {item.kind === "terminal-chat" ? "终端对话" : "普通终端"}
                          </span>
                          <b className="truncate text-sm">{item.title}</b>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              item.running
                                ? "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {item.running ? (
                              <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
                            ) : null}
                            {statusLabel[item.status]}
                          </span>
                          {isIdle ? (
                            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                              无人观看 · 可释放
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1 font-medium text-foreground/80">
                            <Folder className="size-3" />
                            {item.projectName}
                          </span>
                          {item.running ? (
                            <>
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-foreground">
                                <MemoryStick className="size-3 text-muted-foreground" />
                                {formatMemory(item.rssBytes)}
                              </span>
                              <span className="inline-flex items-center gap-1 font-mono text-[11px] tabular-nums text-foreground">
                                <Cpu className="size-3 text-muted-foreground" />
                                {item.cpuPercent.toFixed(1)}%
                              </span>
                              {item.processCount > 1 ? (
                                <span className="rounded bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] tabular-nums">
                                  {item.processCount} 个进程
                                </span>
                              ) : null}
                            </>
                          ) : null}
                        </div>
                      </div>

                      <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 text-xs"
                          disabled={Boolean(busyKey)}
                          onClick={() => {
                            onOpenTerminal(item);
                            onOpenChange(false);
                          }}
                        >
                          <ExternalLink className="size-3.5" />
                          打开
                        </Button>
                        {item.kind === "terminal" ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            className="h-8 text-xs"
                            disabled={itemBusy || Boolean(busyKey)}
                            onClick={() => void closeOrdinaryTerminal(item)}
                          >
                            <Square className="size-3.5" />
                            关闭
                          </Button>
                        ) : item.running ? (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              className="h-8 text-xs"
                              disabled={itemBusy || Boolean(busyKey)}
                              onClick={() => void stopTerminalChat(item)}
                            >
                              <Square className="size-3.5" />
                              停止
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8 text-muted-foreground hover:text-destructive"
                              aria-label={`删除 ${item.title}`}
                              title="彻底删除终端对话"
                              disabled={itemBusy || Boolean(busyKey)}
                              onClick={() => void deleteTerminalChat(item)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs"
                              disabled={itemBusy || Boolean(busyKey)}
                              onClick={() => void restartTerminalChat(item)}
                            >
                              <RotateCcw className="size-3.5" />
                              重启
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              className="size-8 text-muted-foreground hover:text-destructive"
                              aria-label={`删除 ${item.title}`}
                              title="删除终端对话记录"
                              disabled={itemBusy || Boolean(busyKey)}
                              onClick={() => void deleteTerminalChat(item)}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    <dl className="mt-2.5 grid gap-1.5 border-t border-border/70 pt-2.5 font-mono text-[11px] text-muted-foreground sm:grid-cols-2 lg:grid-cols-4">
                      <div className="flex items-center gap-1.5">
                        <Cpu className="size-3 shrink-0" />
                        <span>PID {item.pid ?? "—"}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Users className="size-3 shrink-0" />
                        <span>浏览器连接 {item.subscriberCount}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock3 className="size-3 shrink-0" />
                        <span title={formatDateTime(item.createdAt)}>
                          {item.running
                            ? `已运行 ${formatDuration(item.createdAt)}`
                            : `更新于 ${formatDateTime(item.updatedAt)}`}
                        </span>
                      </div>
                      <div className="truncate" title={item.command}>
                        命令 {item.command}
                      </div>
                      <div className="truncate sm:col-span-2 lg:col-span-4" title={item.cwd}>
                        目录 {item.cwd}
                      </div>
                    </dl>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="grid place-items-center py-14 text-center">
              <span className="grid size-12 place-items-center rounded-xl bg-muted text-muted-foreground">
                <TerminalSquare className="size-5" />
              </span>
              <b className="mt-3 text-sm">
                {filter === "all" ? "当前没有打开的终端或终端对话" : "该筛选条件下没有终端"}
              </b>
              <p className="mt-1 text-xs text-muted-foreground">
                所有工程里打开的内置终端和终端对话都会汇总在这里，方便随时查看内存占用并关闭释放资源。
              </p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
