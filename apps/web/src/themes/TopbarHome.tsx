import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Cpu,
  FolderGit2,
  FolderPlus,
  Monitor,
  Search
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Top-Nav Shell ("topbar") bespoke Home view:
 * Executive Vercel / Linear style full-width dashboard with KPI metric strip,
 * structured project directory table, and live activity feed.
 */
export function TopbarHome({
  greeting,
  projects,
  projectsPending,
  sessions,
  runningSessions,
  host,
  desktopStatus,
  activeRunsCount,
  onOpenRunningCenter,
  onOpenDesktop,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredProjects = useMemo(
    () => projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  const recentSessions = useMemo(() => sessions.slice(0, 7), [sessions]);

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
        {/* Executive Title + Quick Actions */}
        <div className="flex min-w-0 flex-wrap items-end justify-between gap-4 border-b border-border/75 pb-5">
          <div className="min-w-0">
            <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
              OVERVIEW // WORKSPACE COMMAND
            </p>
            <h1 className="studio-display mt-1 text-2xl font-semibold tracking-tight text-foreground">
              {greeting}
            </h1>
          </div>
          <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
            <label className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs focus-within:border-[var(--live-accent)] sm:w-56 sm:flex-none">
              <Search className="size-3.5 shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选工程..."
                className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-xs"
              />
            </label>
            <Button type="button" size="sm" className="h-9 shrink-0 rounded-lg px-3.5 text-xs" onClick={onNewProject}>
              <FolderPlus className="size-3.5" />
              新建工程
            </Button>
          </div>
        </div>

        {/* 4-Card Executive KPI Strip */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, ease: KOKONUT_EASE }}
          className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {[
            {
              label: "工程目录",
              value: String(projects.length),
              sub: "全部本地代码空间",
              icon: FolderGit2,
              onClick: undefined
            },
            {
              label: "活跃任务",
              value: String(Math.max(activeRunsCount, runningSessions.length)),
              sub: runningSessions.length > 0 ? "正在执行流式任务" : "当前空闲待命",
              icon: Activity,
              onClick: onOpenRunningCenter
            },
            {
              label: "宿主机负载",
              value: host ? `${Math.round(host.cpu.usage)}%` : "—",
              sub: host ? `内存 ${Math.round(host.memory.usage)}% · 磁盘 ${Math.round(host.storage.usage)}%` : "采样中",
              icon: Cpu,
              onClick: undefined
            },
            {
              label: "轻量虚拟桌面",
              value: desktopStatus?.status === "running" ? desktopStatus.display ?? "ON" : "待机",
              sub: desktopStatus?.status === "running" ? desktopStatus.resolution : "点击按需启动",
              icon: Monitor,
              onClick: onOpenDesktop
            }
          ].map((kpi) => {
            const Icon = kpi.icon;
            const Wrapper = kpi.onClick ? "button" : "div";
            return (
              <Wrapper
                key={kpi.label}
                {...(kpi.onClick ? { type: "button" as const, onClick: kpi.onClick } : {})}
                className="group flex flex-col justify-between gap-2 rounded-xl border border-border/80 bg-card p-4 text-left transition-all hover:border-[var(--live-accent-border)] hover:shadow-sm"
              >
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>{kpi.label}</span>
                  <Icon className="size-4" style={{ color: "var(--live-accent)" }} />
                </div>
                <div className="font-mono text-2xl font-semibold tracking-tight text-foreground">
                  {kpi.value}
                </div>
                <div className="truncate text-[11px] text-muted-foreground">{kpi.sub}</div>
              </Wrapper>
            );
          })}
        </motion.div>

        {/* Full-Width Split: Structured Project Directory + Live Activity Stream */}
        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card">
            <div className="flex items-center justify-between border-b border-border/75 bg-muted/35 px-4 py-2.5 text-xs font-medium text-muted-foreground">
              <span>工程列表</span>
              <span className="font-mono text-[11px]">{filteredProjects.length} 项</span>
            </div>
            {projectsPending ? (
              <div className="space-y-2 p-4">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/50" />
                ))}
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">暂无匹配工程</div>
            ) : (
              <div className="divide-y divide-border/65">
                {filteredProjects.map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="group flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-accent/45"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium text-foreground">
                          {project.name}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                        {project.displayPath}
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border/75 bg-background px-2.5 py-1 text-[11px] font-medium text-muted-foreground transition-colors group-hover:border-[var(--live-accent)] group-hover:text-foreground">
                      进入
                      <ArrowUpRight className="size-3" />
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="min-w-0 overflow-hidden rounded-xl border border-border/80 bg-card">
            <div className="flex items-center justify-between border-b border-border/75 bg-muted/35 px-4 py-2.5 text-xs font-medium text-muted-foreground">
              <span>最近会话动态</span>
              <span className="font-mono text-[11px]">{recentSessions.length} 条</span>
            </div>
            {recentSessions.length === 0 ? (
              <div className="p-10 text-center text-xs text-muted-foreground">暂无会话记录</div>
            ) : (
              <div className="divide-y divide-border/65">
                {recentSessions.map((item) => (
                  <button
                    key={item.sessionId}
                    type="button"
                    onClick={() => onOpenSession(item)}
                    className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/45"
                  >
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-muted/70">
                      <SessionIcon session={item} className="size-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-foreground">
                        {item.sessionTitle || "未命名对话"}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <span className="truncate">{item.projectName}</span>
                        <span>·</span>
                        <span className="font-mono text-[10px]">{clientName(item.clientType)}</span>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                      {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
