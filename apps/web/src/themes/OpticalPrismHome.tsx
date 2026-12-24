import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import {
  Activity,
  ArrowUpRight,
  FolderPlus,
  KeyRound,
  LoaderCircle,
  Monitor,
  Search,
  Settings,
  Star,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { recentRunStatusLabel } from "@/features/workspace/RecentSessionsSwitcher";
import { formatCompactDateTime } from "@/lib/utils";
import { useThemeActivity } from "./activity-signal";
import type { ThemeHomeViewProps } from "./home-types";

function projectMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "PR";
  const parts = clean.split(/[-_\s/]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

/**
 * 01 · 曜镜 Spatial Glass (`optical-prism`) Home Surface
 * Asymmetric Floating Frosted Glass Islands:
 * - Left 1.32fr Hero Featured Workspace Glass Island (live status + spotlight search + featured thread)
 * - Right 0.92fr Stacked Frosted Glass Islands (Workspaces + Recent Active Sessions)
 * Soft rounded geometry, zero horizontal stripes, optical prism rim luminance on live AI runs.
 */
export function OpticalPrismHome({
  greeting,
  projects,
  projectsPending,
  sessions,
  runningSessions,
  sessionsPending,
  desktopStatus,
  activeRunsCount,
  providersCount,
  onOpenRunningCenter,
  onOpenProviders,
  onOpenDesktop,
  onOpenSettings,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const [search, setSearch] = useState("");
  const activity = useThemeActivity();
  const query = search.trim().toLocaleLowerCase();

  const filteredProjects = useMemo(() => {
    if (!query) return projects;
    return projects.filter((p) =>
      [p.name, p.displayPath].filter(Boolean).join(" ").toLocaleLowerCase().includes(query)
    );
  }, [projects, query]);

  const filteredSessions = useMemo(() => {
    if (!query) return sessions;
    return sessions.filter((s) =>
      [s.sessionTitle, s.projectName, s.providerName, clientName(s.clientType)]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [query, sessions]);

  const sessionCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.projectId, (map.get(s.projectId) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const liveTotal = Math.max(activeRunsCount, runningSessions.length);
  const featuredSession = runningSessions[0] ?? filteredSessions[0];
  const featuredProject =
    filteredProjects.find((p) => p.pinnedAt) ?? filteredProjects[0] ?? projects[0];

  return (
    <section
      aria-label="曜镜琉璃展台"
      className="relative min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain px-4 pb-16 pt-4 sm:px-8 sm:pt-7"
    >
      <div className="mx-auto grid w-full max-w-[1100px] grid-cols-1 items-start gap-5 lg:grid-cols-[1.32fr_0.92fr]">
        {/* Left 1.32fr: Hero Featured Glass Island */}
        <div className="prism-glass-island prism-hero-island flex min-w-0 flex-col gap-6 rounded-[28px] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 rounded-full bg-muted/75 px-3.5 py-1.5 font-mono text-[11px] text-muted-foreground">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${
                  liveTotal > 0 || activity.phase !== "idle" ? "omni-pulse-dot" : ""
                }`}
                style={{
                  backgroundColor:
                    liveTotal > 0 || activity.phase !== "idle"
                      ? "var(--live-accent)"
                      : "var(--muted-foreground)"
                }}
              />
              <span>
                SPATIAL GLASS ·{" "}
                {liveTotal > 0 ? `${liveTotal} 任务运行中` : `${projects.length} 工程已就绪`}
              </span>
            </span>
            <span className="rounded-full bg-muted/75 px-3 py-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              {activity.label}
            </span>
          </div>

          <div className="space-y-2.5">
            <h1 className="studio-display text-[clamp(1.85rem,3.3vw,2.75rem)] leading-[1.12] font-bold tracking-[-0.036em] text-foreground [text-wrap:balance]">
              {greeting}
            </h1>
            <p className="max-w-[48ch] text-sm leading-relaxed text-muted-foreground">
              主舞台聚焦当前活跃工程与实时进度，其余模块浮于柔和磨砂玻璃孤岛之中；AI 运行时棱镜微光沿岛屿边缘平滑唤醒。
            </p>
          </div>

          {/* Rounded Capsule Search & Quick Open Bar */}
          <div className="flex items-center gap-2 rounded-full border border-border/90 bg-card/95 p-1.5 pl-4 shadow-[0_10px_28px_-16px_rgba(15,23,42,0.15)] transition-all focus-within:border-[var(--live-accent-border)]">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label="搜索最近对话"
              placeholder="检索工程、会话标题或供应商…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/75"
            />
            {search ? (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => setSearch("")}
                className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90"
            >
              <FolderPlus className="size-3.5" />
              <span>打开工程</span>
            </button>
          </div>

          {/* Featured Live Workspace / Session Preview Plate */}
          {featuredSession ? (
            <button
              type="button"
              onClick={() => onOpenSession(featuredSession)}
              className="group flex w-full flex-col gap-2 rounded-[22px] border border-border/80 bg-muted/45 p-4.5 text-left transition-all hover:border-foreground/20 hover:bg-card/85"
            >
              <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-muted-foreground">
                <span className="truncate uppercase">
                  FEATURED · {featuredSession.projectName}
                </span>
                <span className="shrink-0">
                  {recentRunStatusLabel[featuredSession.status]} ·{" "}
                  {formatCompactDateTime(featuredSession.endedAt ?? featuredSession.startedAt)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-[15px] font-semibold text-foreground">
                  {featuredSession.sessionTitle}
                </span>
                <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
              </div>
              <span className="text-xs text-muted-foreground">
                {featuredSession.providerName
                  ? `${featuredSession.providerName} · 点击直接接管实时对话与执行轨`
                  : "点击直接接管实时对话、文件改动与终端执行轨"}
              </span>
            </button>
          ) : featuredProject ? (
            <button
              type="button"
              onClick={() => onOpenProject(featuredProject.id)}
              className="group flex w-full items-center justify-between gap-3 rounded-[22px] border border-border/80 bg-muted/45 p-4.5 text-left transition-all hover:border-foreground/20 hover:bg-card/85"
            >
              <div className="min-w-0">
                <div className="font-mono text-[11px] text-muted-foreground uppercase">
                  READY WORKSPACE
                </div>
                <div className="mt-1 truncate text-[15px] font-semibold text-foreground">
                  进入 {featuredProject.name} 开启新会话
                </div>
                <div className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                  {featuredProject.displayPath}
                </div>
              </div>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
            </button>
          ) : null}

          {/* Quick Utility Pills Row */}
          <div className="flex flex-wrap items-center gap-2">
            {onOpenRunningCenter ? (
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
              >
                <Activity className="size-3.5" />
                <span>运行中心</span>
                <span className="font-mono text-[11px] tabular-nums">{liveTotal}</span>
              </button>
            ) : null}
            {onOpenProviders ? (
              <button
                type="button"
                onClick={onOpenProviders}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
              >
                <KeyRound className="size-3.5" />
                <span>供应商</span>
                <span className="font-mono text-[11px] tabular-nums">{providersCount}</span>
              </button>
            ) : null}
            {onOpenDesktop ? (
              <button
                type="button"
                onClick={onOpenDesktop}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
              >
                <Monitor className="size-3.5" />
                <span>
                  {desktopStatus?.status === "running"
                    ? `桌面 ${desktopStatus.display}`
                    : "虚拟桌面"}
                </span>
              </button>
            ) : null}
            {onOpenSettings ? (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/70 px-3.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
              >
                <Settings className="size-3.5" />
                <span>系统设置</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* Right 0.92fr: Stacked Frosted Glass Modules */}
        <aside className="flex min-w-0 flex-col gap-4">
          {/* Workspaces Glass Island */}
          <div className="prism-glass-island flex flex-col gap-3 rounded-[28px] p-5">
            <div className="flex items-center justify-between font-mono text-[11px] tracking-[0.1em] text-muted-foreground uppercase">
              <span>工程空间</span>
              <span className="tabular-nums">{String(filteredProjects.length).padStart(2, "0")}</span>
            </div>

            {projectsPending ? (
              <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                正在读取工程…
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 px-4 py-6 text-center text-xs text-muted-foreground">
                {query ? "没有匹配的工程" : "点击左侧「打开工程」添加本地代码目录"}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {filteredProjects.slice(0, 6).map((project) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="group flex w-full min-w-0 items-center gap-3 rounded-[16px] border border-border/75 bg-card/65 px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:border-foreground/20 hover:bg-card"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] border border-border/75 bg-muted/65 font-mono text-[11px] font-semibold text-foreground">
                      {projectMonogram(project.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13.5px] font-semibold text-foreground">
                          {project.name}
                        </span>
                        {project.pinnedAt ? (
                          <Star className="size-3 shrink-0 fill-amber-400 text-amber-400" />
                        ) : null}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                        {project.displayPath}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-full bg-muted/80 px-2.5 py-0.5 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                      {sessionCountByProject.get(project.id) ?? 0} 会话
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Recent Active Sessions Glass Island */}
          <div className="prism-glass-island flex flex-col gap-3 rounded-[28px] p-5">
            <div className="flex items-center justify-between font-mono text-[11px] tracking-[0.1em] text-muted-foreground uppercase">
              <span>近期活跃会话</span>
              <span>CLAUDE · CODEX</span>
            </div>

            {sessionsPending ? (
              <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                正在同步最近会话…
              </div>
            ) : filteredSessions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border/80 px-4 py-6 text-center text-xs text-muted-foreground">
                暂无近期对话记录
              </div>
            ) : (
              <ul className="flex flex-col gap-2" aria-label="最近对话列表">
                {filteredSessions.slice(0, 6).map((session) => (
                  <li key={session.sessionId}>
                    <button
                      type="button"
                      onClick={() => onOpenSession(session)}
                      className="group flex w-full min-w-0 items-center gap-3 rounded-[16px] border border-border/75 bg-card/65 px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:border-foreground/20 hover:bg-card"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[10px] border border-border/70 bg-muted/55">
                        <SessionIcon session={session} className="size-3.5" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold text-foreground">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                          {[session.projectName, session.providerName].filter(Boolean).join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                        {formatCompactDateTime(session.endedAt ?? session.startedAt)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
