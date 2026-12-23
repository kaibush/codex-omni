import { lazy, Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import { useTheme } from "@/context/theme-provider";
import { useRealtimeWsConnected } from "@/lib/realtime-ws";
import { getUiThemeMeta } from "@/themes/registry";
import type { ThemeHomeViewProps } from "@/themes/home-types";

const AuroraHome = lazy(() =>
  import("@/themes/AuroraHome").then((m) => ({ default: m.AuroraHome }))
);
const CyberHudHome = lazy(() =>
  import("@/themes/CyberHudHome").then((m) => ({ default: m.CyberHudHome }))
);
const ZenPaperHome = lazy(() =>
  import("@/themes/ZenPaperHome").then((m) => ({ default: m.ZenPaperHome }))
);
const DockOsHome = lazy(() =>
  import("@/themes/DockOsHome").then((m) => ({ default: m.DockOsHome }))
);
const TopbarHome = lazy(() =>
  import("@/themes/TopbarHome").then((m) => ({ default: m.TopbarHome }))
);
const BentoCockpitHome = lazy(() =>
  import("@/themes/BentoCockpitHome").then((m) => ({ default: m.BentoCockpitHome }))
);
const BrutalistPosterHome = lazy(() =>
  import("@/themes/BrutalistPosterHome").then((m) => ({ default: m.BrutalistPosterHome }))
);
const CosmosCommandHome = lazy(() =>
  import("@/themes/CosmosCommandHome").then((m) => ({ default: m.CosmosCommandHome }))
);
const TerminalOsHome = lazy(() =>
  import("@/themes/TerminalOsHome").then((m) => ({ default: m.TerminalOsHome }))
);
const SpatialCanvasHome = lazy(() =>
  import("@/themes/SpatialCanvasHome").then((m) => ({ default: m.SpatialCanvasHome }))
);
const GalleryMagazineHome = lazy(() =>
  import("@/themes/GalleryMagazineHome").then((m) => ({ default: m.GalleryMagazineHome }))
);
import {
  Activity,
  ArrowUpRight,
  Command,
  Cpu,
  FolderPlus,
  HardDrive,
  KeyRound,
  LoaderCircle,
  MemoryStick,
  MessageSquareText,
  Monitor,
  Search,
  Settings,
  Star,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import {
  BorderBeam,
  KokonutWaveText,
  SlidingSegmentedControl
} from "@/components/ui/motion-primitives";
import { api } from "@/lib/api";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import type { DesktopStatus, HostInfo, Project, RecentRun } from "@/types";
import { recentRunStatusLabel } from "./RecentSessionsSwitcher";

type SessionFilter = "all" | "running" | "codex" | "claude-code";

function editorialGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return "深夜工程台";
  if (hour < 12) return "早安，继续构建";
  if (hour < 18) return "午后工作台";
  return "晚间工程台";
}

function projectMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "P";
  const parts = clean.split(/[-_\s/]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function WorkspaceHome({
  projects,
  projectsPending,
  host,
  activeRunsCount = 0,
  providersCount = 0,
  onOpenPalette,
  onOpenRunningCenter,
  onOpenProviders,
  onOpenDesktop,
  onOpenSettings,
  onOpenProject,
  onOpenSession,
  onNewProject
}: {
  projects: Project[];
  projectsPending: boolean;
  host?: HostInfo | undefined;
  activeRunsCount?: number;
  providersCount?: number;
  onOpenPalette?: () => void;
  onOpenRunningCenter?: () => void;
  onOpenProviders?: () => void;
  onOpenDesktop?: () => void;
  onOpenSettings?: () => void;
  onOpenProject: (id: string) => void;
  onOpenSession: (session: RecentRun) => void;
  onNewProject: () => void;
}) {
  const { uiTheme } = useTheme();
  const wsConnected = useRealtimeWsConnected();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SessionFilter>("all");
  const recent = useQuery({
    queryKey: ["recent-run-sessions"],
    queryFn: () => api<RecentRun[]>("/api/runs/recent-sessions"),
    refetchInterval: wsConnected ? false : 10_000
  });
  const desktopStatus = useQuery({
    queryKey: ["desktop-status"],
    queryFn: () => api<DesktopStatus>("/api/desktop/status"),
    refetchInterval: wsConnected ? false : 15_000
  });
  const sessions = recent.data ?? [];
  const runningSessions = useMemo(
    () => sessions.filter((entry) => entry.status === "running"),
    [sessions]
  );
  const query = search.trim().toLocaleLowerCase();

  const filteredProjects = useMemo(() => {
    if (!query) return projects;
    return projects.filter((project) =>
      [project.name, project.displayPath]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [projects, query]);

  const visibleSessions = useMemo(() => {
    return sessions.filter((session) => {
      if (filter === "running" && session.status !== "running") return false;
      if (filter === "codex" && session.clientType === "claude-code") return false;
      if (filter === "claude-code" && session.clientType !== "claude-code") return false;
      if (!query) return true;
      return [
        session.sessionTitle,
        session.projectName,
        session.providerName,
        clientName(session.clientType)
      ]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query);
    });
  }, [filter, query, sessions]);

  const liveTotal = Math.max(activeRunsCount, runningSessions.length);

  const homeStyle = getUiThemeMeta(uiTheme).homeStyle;
  if (homeStyle !== "studio") {
    const themeProps: ThemeHomeViewProps = {
      greeting: editorialGreeting(),
      projects,
      projectsPending,
      sessions,
      runningSessions,
      sessionsPending: recent.isPending,
      host,
      desktopStatus: desktopStatus.data,
      activeRunsCount: liveTotal,
      providersCount,
      onOpenPalette,
      onOpenRunningCenter,
      onOpenProviders,
      onOpenDesktop,
      onOpenSettings,
      onOpenProject,
      onOpenSession,
      onNewProject
    };
    const ThemedHome =
      homeStyle === "aurora"
        ? AuroraHome
        : homeStyle === "cyber"
          ? CyberHudHome
          : homeStyle === "zen"
            ? ZenPaperHome
            : homeStyle === "dock"
              ? DockOsHome
              : homeStyle === "topbar"
                ? TopbarHome
                : homeStyle === "bento"
                  ? BentoCockpitHome
                  : homeStyle === "brutalist"
                    ? BrutalistPosterHome
                    : homeStyle === "terminal-os"
                      ? TerminalOsHome
                      : homeStyle === "canvas-spatial"
                        ? SpatialCanvasHome
                        : homeStyle === "gallery-magazine"
                          ? GalleryMagazineHome
                          : CosmosCommandHome;
    return (
      <Suspense fallback={<div className="flex min-h-0 flex-1" />}>
        <ThemedHome {...themeProps} />
      </Suspense>
    );
  }

  return (
    <section
      className="studio-home-shell relative min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain px-4 pb-14 pt-5 sm:px-8 sm:pt-8 lg:px-10"
      aria-labelledby="workspace-home-title"
    >
      <div className="relative z-[1] mx-auto flex w-full max-w-[74rem] flex-col gap-6 sm:gap-8">
        {/* Top Architectural Telemetry Masthead */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 pb-3 font-mono text-[11px] text-muted-foreground">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 font-medium text-foreground">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${
                  liveTotal > 0 ? "omni-pulse-dot live-accent-dot" : "bg-foreground/45"
                }`}
              />
              {liveTotal > 0 ? `${liveTotal} LIVE` : "STANDBY"}
            </span>
            <span aria-hidden="true" className="text-border">
              /
            </span>
            <span className="tabular-nums">{projects.length} PROJECTS</span>
            <span aria-hidden="true" className="hidden text-border sm:inline">
              /
            </span>
            <span className="hidden tabular-nums sm:inline">{sessions.length} SESSIONS</span>
          </div>

          <div className="flex items-center gap-3 tabular-nums">
            {host ? (
              <div className="hidden items-center gap-3 md:flex">
                <span className="inline-flex items-center gap-1">
                  <Cpu className="size-3 opacity-70" /> {host.cpu.usage}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <MemoryStick className="size-3 opacity-70" /> {host.memory.usage}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="size-3 opacity-70" /> {host.storage.usage}%
                </span>
              </div>
            ) : null}
            {onOpenPalette ? (
              <button
                type="button"
                onClick={onOpenPalette}
                className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-card px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
              >
                <Command className="size-3" />
                <span className="hidden sm:inline">检索</span>
                <kbd className="font-mono text-[10px] opacity-80">⌘K</kbd>
              </button>
            ) : null}
          </div>
        </div>

        {/* Editorial Headline + Direct Action */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
            <div className="min-w-0 space-y-1.5">
              <p className="font-mono text-[10.5px] font-medium tracking-[0.18em] text-muted-foreground uppercase">
                CODEX OMNI · WORKBENCH INDEX
              </p>
              <h1
                id="workspace-home-title"
                className="studio-display text-[2rem] leading-[1.06] font-semibold tracking-[-0.04em] text-foreground sm:text-[2.75rem]"
              >
                {editorialGreeting()}
              </h1>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-foreground px-4 text-xs font-semibold text-background transition-all hover:opacity-90 active:scale-[0.98]"
              >
                <FolderPlus className="size-3.5" />
                <span>打开工程</span>
              </button>
            </div>
          </div>

          {/* Razor-Ruled Search & Filter Command Strip */}
          <div className="flex flex-col gap-2.5 border-y border-border/80 py-2.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="group flex min-w-0 flex-1 items-center gap-2.5">
              <Search className="size-4 shrink-0 text-muted-foreground transition-colors group-focus-within:text-foreground" />
              <input
                type="search"
                aria-label="搜索最近对话"
                placeholder="筛选工程名称、路径、会话标题或模型供应商…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/65"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => setSearch("")}
                  className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>
            {sessions.length > 0 ? (
              <div className="shrink-0">
                <SlidingSegmentedControl
                  ariaLabel="筛选最近会话"
                  size="sm"
                  value={filter}
                  onChange={setFilter}
                  options={[
                    { value: "all", label: "全部", shortLabel: "全部" },
                    {
                      value: "running",
                      label: "运行中",
                      shortLabel: "运行",
                      badge: runningSessions.length || null
                    },
                    { value: "codex", label: "Codex", shortLabel: "Codex" },
                    { value: "claude-code", label: "Claude", shortLabel: "Claude" }
                  ]}
                />
              </div>
            ) : null}
          </div>
        </motion.div>

        {/* Active Live Runs Strip */}
        {runningSessions.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, delay: 0.04 }}
            className="relative overflow-hidden rounded-xl border border-[var(--live-accent-border)] bg-card p-3.5"
          >
            <BorderBeam active duration={5} />
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-mono text-[11px] font-semibold tracking-wider text-[var(--live-accent)] uppercase">
                <span className="omni-pulse-dot live-accent-dot size-2 rounded-full" />
                <KokonutWaveText text={`LIVE EXECUTION (${runningSessions.length})`} />
              </div>
              {onOpenRunningCenter ? (
                <button
                  type="button"
                  onClick={onOpenRunningCenter}
                  className="font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  运行中心 →
                </button>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {runningSessions.slice(0, 3).map((session) => (
                <button
                  key={session.sessionId}
                  type="button"
                  onClick={() => onOpenSession(session)}
                  className="group flex min-w-0 items-center gap-3 rounded-lg border border-border/80 bg-background/85 px-3 py-2.5 text-left transition-colors hover:border-[var(--live-accent-border)] hover:bg-background"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-md bg-[var(--live-accent-soft)] text-[var(--live-accent)]">
                    <SessionIcon session={session} className="size-4" labelled />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-foreground">
                      {session.sessionTitle}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                      {session.projectName}
                    </span>
                  </span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                </button>
              ))}
            </div>
          </motion.div>
        ) : null}

        {/* Hairline-Ruled 2-Column Architectural Index */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-0">
          {/* Left Column: Projects Directory + System Matrix */}
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-5 lg:border-r lg:border-border/80 lg:pr-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10.5px] text-muted-foreground">01</span>
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.16em] text-foreground uppercase">
                  工程目录
                </h2>
                <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                  ({filteredProjects.length})
                </span>
              </div>
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <FolderPlus className="size-3.5" />
                <span>新建</span>
              </button>
            </div>

            {projectsPending ? (
              <div className="flex items-center gap-2 border-y border-border/80 py-8 text-xs text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                正在读取工程目录…
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="border-y border-dashed border-border py-10 text-center">
                <p className="text-sm font-medium text-foreground">
                  {query ? "没有匹配的工程" : "尚未添加工程"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {query ? "尝试切换关键词" : "选择一个本地代码仓库即可立即进入工作台。"}
                </p>
                {!query ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onNewProject}
                    className="mt-4 rounded-lg"
                  >
                    <FolderPlus className="size-3.5" />
                    打开工程
                  </Button>
                ) : null}
              </div>
            ) : (
              <ul
                aria-label="工程目录列表"
                className="divide-y divide-border/75 border-y border-border/80"
              >
                {filteredProjects.map((project, idx) => (
                  <li key={project.id}>
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="group flex w-full min-w-0 items-center gap-3 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2"
                    >
                      <span className="w-5 shrink-0 font-mono text-[10.5px] text-muted-foreground/75 tabular-nums">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="relative grid size-8 shrink-0 place-items-center rounded-md border border-border/80 bg-card font-mono text-[11px] font-bold tracking-tight text-foreground transition-colors group-hover:border-foreground group-hover:bg-foreground group-hover:text-background">
                        {projectMonogram(project.name)}
                        {project.pinnedAt ? (
                          <Star className="absolute -right-1 -top-1 size-2.5 fill-amber-400 text-amber-400" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-foreground">
                          {project.name}
                        </span>
                        <span
                          className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground"
                          title={project.displayPath}
                        >
                          {project.displayPath}
                        </span>
                      </span>
                      <ArrowUpRight className="size-4 shrink-0 text-muted-foreground/45 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* 4-Cell Hairline System Matrix */}
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border/80 bg-border/80">
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="group flex flex-col items-start gap-2 bg-card p-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <Activity className="size-4" />
                  <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                    {liveTotal}
                  </span>
                </span>
                <span className="text-xs font-medium text-foreground">运行中心</span>
              </button>
              <button
                type="button"
                onClick={onOpenProviders}
                className="group flex flex-col items-start gap-2 bg-card p-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <KeyRound className="size-4" />
                  <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                    {providersCount}
                  </span>
                </span>
                <span className="text-xs font-medium text-foreground">供应商</span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="group flex flex-col items-start gap-2 bg-card p-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <Monitor className="size-4" />
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                    {desktopStatus.data?.status === "running" ? (
                      <>
                        <span className="live-accent-dot size-1.5 rounded-full" />
                        <span className="text-[var(--live-accent)]">{desktopStatus.data.display}</span>
                      </>
                    ) : (
                      "按需"
                    )}
                  </span>
                </span>
                <span className="text-xs font-medium text-foreground">虚拟桌面</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="group flex flex-col items-start gap-2 bg-card p-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <Settings className="size-4" />
                  <span className="font-mono text-[10px] text-muted-foreground">
                    {host?.app.version ? `v${host.app.version}` : "SYS"}
                  </span>
                </span>
                <span className="text-xs font-medium text-foreground">系统设置</span>
              </button>
            </div>

            {host ? (
              <div className="flex items-center justify-between border-y border-border/75 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums md:hidden">
                <span className="inline-flex items-center gap-1">
                  <Cpu className="size-3.5" /> CPU {host.cpu.usage}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <MemoryStick className="size-3.5" /> MEM {host.memory.usage}%
                </span>
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="size-3.5" /> DISK {host.storage.usage}%
                </span>
              </div>
            ) : null}
          </div>

          {/* Right Column: Recent Sessions Dossier */}
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-7 lg:pl-7">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[10.5px] text-muted-foreground">02</span>
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.16em] text-foreground uppercase">
                  最近会话档案
                </h2>
                <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                  ({visibleSessions.length})
                </span>
              </div>
              {filter !== "all" || query ? (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    setSearch("");
                  }}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  重置筛选
                </button>
              ) : null}
            </div>

            {recent.isPending ? (
              <div
                className="flex items-center justify-center gap-2 border-y border-border/80 py-14 text-sm text-muted-foreground"
                role="status"
              >
                <LoaderCircle className="size-4 animate-spin" /> 正在读取最近对话
              </div>
            ) : recent.isError ? (
              <div className="border-y border-border py-10 text-center" role="alert">
                <p className="text-sm text-muted-foreground">最近对话加载失败，请重试。</p>
                <Button
                  variant="outline"
                  className="mt-3 h-9 rounded-lg px-4"
                  onClick={() => void recent.refetch()}
                >
                  重新加载
                </Button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="border-y border-dashed border-border px-6 py-12 text-center">
                <MessageSquareText className="mx-auto size-6 text-muted-foreground" />
                <h3 className="mt-3 text-sm font-semibold text-foreground">暂无最近对话</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  从左侧工程目录打开任意项目即可开始实时协作。
                </p>
              </div>
            ) : visibleSessions.length === 0 ? (
              <div
                className="border-y border-border/80 py-12 text-center text-sm text-muted-foreground"
                role="status"
              >
                没有匹配的最近对话
              </div>
            ) : (
              <ul
                className="divide-y divide-border/75 border-y border-border/80"
                aria-label="最近对话列表"
              >
                {visibleSessions.map((session) => (
                  <li key={session.sessionId}>
                    <button
                      type="button"
                      onClick={() => onOpenSession(session)}
                      title={`${session.sessionTitle} · ${session.projectName}`}
                      className="group relative flex w-full min-w-0 items-center gap-3.5 py-3.5 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-2.5"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-[var(--live-accent)] opacity-0 transition-opacity group-hover:opacity-100"
                      />
                      <span className="grid size-8 shrink-0 place-items-center rounded-md border border-border/80 bg-card transition-colors group-hover:border-foreground/30">
                        <SessionIcon session={session} className="size-4" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold tracking-[-0.01em] text-foreground">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                          <span className="max-w-[11rem] truncate font-mono text-[10.5px] font-medium text-foreground/75">
                            {session.projectName}
                          </span>
                          {session.providerName ? (
                            <>
                              <span aria-hidden="true" className="text-border">
                                ·
                              </span>
                              <span className="truncate text-[11px]">{session.providerName}</span>
                            </>
                          ) : null}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-[11px] text-muted-foreground">
                        <span className={`timeline-recent-badge is-${session.status}`}>
                          {recentRunStatusLabel[session.status]}
                        </span>
                        <time
                          className="font-mono text-[10.5px] tabular-nums"
                          dateTime={new Date(session.startedAt).toISOString()}
                          title={formatDateTime(session.startedAt)}
                        >
                          {formatCompactDateTime(session.startedAt)}
                        </time>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
