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
const AtelierNoirHome = lazy(() =>
  import("@/themes/AtelierNoirHome").then((m) => ({ default: m.AtelierNoirHome }))
);
const KyotoEditorialHome = lazy(() =>
  import("@/themes/KyotoEditorialHome").then((m) => ({ default: m.KyotoEditorialHome }))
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
  AuroraGridBackdrop,
  KokonutWaveText,
  SlidingSegmentedControl,
  SpotlightCard
} from "@/components/ui/motion-primitives";
import { api } from "@/lib/api";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import type { DesktopStatus, HostInfo, Project, RecentRun } from "@/types";
import { recentRunStatusLabel } from "./RecentSessionsSwitcher";

type SessionFilter = "all" | "running" | "codex" | "claude-code";

function editorialGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 6) return "深夜工作台，专注推进。";
  if (hour < 12) return "早安，继续推进工程。";
  if (hour < 18) return "下午好，开始构建。";
  return "晚安，随时接管工程。";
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
                          : homeStyle === "atelier-noir"
                            ? AtelierNoirHome
                            : homeStyle === "kyoto-editorial"
                              ? KyotoEditorialHome
                              : CosmosCommandHome;
    return (
      <Suspense fallback={<div className="flex min-h-0 flex-1" />}>
        <ThemedHome {...themeProps} />
      </Suspense>
    );
  }

  return (
    <section
      className="relative min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain px-4 pb-12 pt-6 sm:px-8 sm:pt-10"
      aria-labelledby="workspace-home-title"
    >
      <AuroraGridBackdrop tone="subtle" />

      <div className="relative z-[1] mx-auto flex w-full max-w-6xl flex-col gap-7 sm:gap-9">
        {/* Editorial Hero + Elevated Spotlight Command Deck */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.23, 1, 0.32, 1] }}
          className="flex flex-col gap-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/85 px-3 py-1 font-mono text-[11px] text-muted-foreground shadow-2xs backdrop-blur-xs">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${
                  liveTotal > 0 ? "omni-pulse-dot bg-emerald-500 text-emerald-500" : "bg-foreground/45"
                }`}
              />
              <span>
                {liveTotal > 0
                  ? `${liveTotal} 个实时任务运行中`
                  : `${projects.length} 个工程空间 · ${sessions.length} 条近期记录`}
              </span>
            </div>
            {onOpenPalette ? (
              <button
                type="button"
                onClick={onOpenPalette}
                className="hidden items-center gap-1.5 rounded-full border border-border/75 bg-card/80 px-3 py-1 font-mono text-[11px] text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground sm:inline-flex"
              >
                <Command className="size-3" />
                <span>全局检索</span>
                <kbd className="ml-0.5 rounded bg-muted px-1 py-0.5 text-[10px]">⌘K</kbd>
              </button>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <h1
              id="workspace-home-title"
              className="studio-display text-[1.75rem] leading-[1.12] font-bold tracking-[-0.035em] text-foreground sm:text-[2.5rem]"
            >
              {editorialGreeting()}
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              直接切入本地代码工程或接管进行中的 Codex / Claude Code 会话。
            </p>
          </div>

          {/* Kokonut-style Elevated Spotlight Search & New Project Bar */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="group relative flex min-w-0 flex-1 items-center rounded-2xl border border-border/85 bg-card shadow-[0_8px_28px_-14px_rgba(0,0,0,0.12)] transition-all focus-within:border-foreground/35 focus-within:shadow-[0_12px_32px_-12px_rgba(0,0,0,0.18)]">
              <Search className="pointer-events-none ml-4 size-4 shrink-0 text-muted-foreground transition-colors group-focus-within:text-foreground" />
              <input
                type="search"
                aria-label="搜索最近对话"
                placeholder="检索工程、会话标题或供应商…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-12 min-w-0 flex-1 bg-transparent px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => setSearch("")}
                  className="mr-2 grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={onNewProject}
                className="mr-1.5 hidden h-9 shrink-0 items-center gap-1.5 rounded-xl bg-foreground px-3.5 text-xs font-medium text-background transition-transform hover:opacity-90 active:scale-[0.98] sm:inline-flex"
              >
                <FolderPlus className="size-3.5" />
                打开工程
              </button>
            </div>
            <Button
              type="button"
              onClick={onNewProject}
              className="h-11 rounded-2xl bg-foreground text-background hover:bg-foreground/90 sm:hidden"
            >
              <FolderPlus className="size-4" />
              打开工程
            </Button>
          </div>
        </motion.div>

        {/* Live Runs Spotlight Strip */}
        {runningSessions.length > 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.05 }}
            className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.045] p-3.5 sm:p-4"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <span className="omni-pulse-dot size-2 rounded-full bg-emerald-500" />
                <KokonutWaveText text={`正在实时执行 (${runningSessions.length})`} />
              </div>
              {onOpenRunningCenter ? (
                <button
                  type="button"
                  onClick={onOpenRunningCenter}
                  className="font-mono text-[11px] text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                >
                  查看全部
                </button>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {runningSessions.slice(0, 3).map((session) => (
                <button
                  key={session.sessionId}
                  type="button"
                  onClick={() => onOpenSession(session)}
                  className="group flex min-w-0 items-center gap-3 rounded-xl border border-emerald-500/20 bg-background/90 px-3 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:border-emerald-500/40 hover:shadow-sm"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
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
                  <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                </button>
              ))}
            </div>
          </motion.div>
        ) : null}

        {/* Asymmetric Studio Bento Grid */}
        <div className="grid grid-cols-1 items-start gap-7 lg:grid-cols-12">
          {/* Left / Top Bento: Workspaces Matrix */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-5">
            <div className="flex items-center justify-between px-0.5">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                  工程空间
                </h2>
                <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                  {filteredProjects.length}
                </span>
              </div>
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <FolderPlus className="size-3.5" />
                添加
              </button>
            </div>

            {projectsPending ? (
              <div className="flex items-center gap-2 rounded-2xl border border-border/70 bg-card/60 px-4 py-8 text-xs text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                正在读取工程空间…
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/50 px-5 py-8 text-center">
                <p className="text-sm font-medium text-foreground">
                  {query ? "没有匹配的工程" : "还没有添加工程"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {query ? "试试其他关键词" : "选择一个本地代码目录即可开启工作台。"}
                </p>
                {!query ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onNewProject}
                    className="mt-4 rounded-full"
                  >
                    <FolderPlus className="size-3.5" />
                    打开工程
                  </Button>
                ) : null}
              </div>
            ) : (
              <div className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-1 lg:grid lg:grid-cols-1 lg:overflow-visible lg:pb-0">
                {filteredProjects.map((project, idx) => (
                  <motion.div
                    key={project.id}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.24, delay: Math.min(idx * 0.03, 0.2) }}
                    className="w-[228px] shrink-0 snap-start lg:w-auto"
                  >
                    <SpotlightCard className="group rounded-2xl border border-border/80 bg-card/90 shadow-2xs hover:-translate-y-0.5 hover:shadow-md">
                      <button
                        type="button"
                        onClick={() => onOpenProject(project.id)}
                        className="flex w-full min-w-0 items-center gap-3 p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <span className="relative grid size-10 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/60 font-mono text-xs font-bold tracking-tight text-foreground transition-colors group-hover:border-foreground group-hover:bg-foreground group-hover:text-background">
                          {projectMonogram(project.name)}
                          {project.pinnedAt ? (
                            <Star className="absolute -right-1 -top-1 size-3 fill-amber-400 text-amber-400" />
                          ) : null}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-foreground">
                            {project.name}
                          </span>
                          <span
                            className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground"
                            title={project.displayPath}
                          >
                            {project.displayPath}
                          </span>
                        </span>
                        <ArrowUpRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                      </button>
                    </SpotlightCard>
                  </motion.div>
                ))}
              </div>
            )}

            {/* Quick Studio Telemetry & Utility Bento Tiles */}
            <div className="mt-1 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="group flex flex-col items-start gap-2 rounded-2xl border border-border/75 bg-card/75 p-3 text-left transition-all hover:border-foreground/25 hover:bg-card"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <Activity className="size-4" />
                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {liveTotal}
                  </span>
                </span>
                <span className="text-xs font-medium text-foreground">运行中心</span>
              </button>
              <button
                type="button"
                onClick={onOpenProviders}
                className="group flex flex-col items-start gap-2 rounded-2xl border border-border/75 bg-card/75 p-3 text-left transition-all hover:border-foreground/25 hover:bg-card"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <KeyRound className="size-4" />
                  <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                    {providersCount}
                  </span>
                </span>
                <span className="text-xs font-medium text-foreground">供应商</span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="group flex flex-col items-start gap-2 rounded-2xl border border-border/75 bg-card/75 p-3 text-left transition-all hover:border-foreground/25 hover:bg-card"
              >
                <span className="flex w-full items-center justify-between text-muted-foreground group-hover:text-foreground">
                  <Monitor className="size-4" />
                  <span className="inline-flex items-center gap-1 font-mono text-[10px] text-muted-foreground">
                    {desktopStatus.data?.status === "running" ? (
                      <>
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {desktopStatus.data.display}
                        </span>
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
                className="group flex flex-col items-start gap-2 rounded-2xl border border-border/75 bg-card/75 p-3 text-left transition-all hover:border-foreground/25 hover:bg-card"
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
              <div className="flex items-center justify-between rounded-2xl border border-border/65 bg-muted/30 px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground tabular-nums sm:hidden">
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

          {/* Right / Main Bento: Recent Conversations Stream */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                  最近会话
                </h2>
                <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground tabular-nums">
                  {visibleSessions.length}
                </span>
              </div>
              {sessions.length > 0 ? (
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
              ) : null}
            </div>

            {recent.isPending ? (
              <div
                className="flex items-center justify-center gap-2 rounded-2xl border border-border/70 bg-card/60 py-14 text-sm text-muted-foreground"
                role="status"
              >
                <LoaderCircle className="size-4 animate-spin" /> 正在读取最近对话
              </div>
            ) : recent.isError ? (
              <div
                className="rounded-2xl border border-border bg-card/80 p-8 text-center"
                role="alert"
              >
                <p className="text-sm text-muted-foreground">最近对话加载失败，请重试。</p>
                <Button
                  variant="outline"
                  className="mt-3 h-9 rounded-full px-4"
                  onClick={() => void recent.refetch()}
                >
                  重新加载
                </Button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border bg-card/60 px-6 py-12 text-center">
                <MessageSquareText className="mx-auto size-6 text-muted-foreground" />
                <h3 className="mt-3 text-sm font-semibold text-foreground">暂无最近对话</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  从左侧任一工程空间开始一条全新的实时对话。
                </p>
              </div>
            ) : visibleSessions.length === 0 ? (
              <div
                className="rounded-2xl border border-border/70 bg-card/60 py-12 text-center text-sm text-muted-foreground"
                role="status"
              >
                没有匹配的最近对话
              </div>
            ) : (
              <ul className="flex flex-col gap-2" aria-label="最近对话列表">
                {visibleSessions.map((session, idx) => (
                  <motion.li
                    key={session.sessionId}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.22, delay: Math.min(idx * 0.025, 0.22) }}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenSession(session)}
                      title={`${session.sessionTitle} · ${session.projectName}`}
                      className="group flex w-full min-w-0 items-center gap-3.5 rounded-2xl border border-border/80 bg-card/90 px-3.5 py-3 text-left shadow-2xs transition-all hover:-translate-y-0.5 hover:border-foreground/25 hover:bg-card hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-4 sm:py-3.5"
                    >
                      <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/50 transition-colors group-hover:border-foreground/20 group-hover:bg-background">
                        <SessionIcon session={session} className="size-4" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold tracking-[-0.01em] text-foreground">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                          <span className="max-w-[11rem] truncate rounded-md bg-muted/75 px-1.5 py-0.5 font-mono text-[10.5px] text-foreground/80">
                            {session.projectName}
                          </span>
                          {session.providerName ? (
                            <span className="truncate text-[11px]">{session.providerName}</span>
                          ) : null}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1.5 text-[11px] text-muted-foreground">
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
                  </motion.li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
