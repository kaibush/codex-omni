import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { clientName } from "@codex-omni/protocol";
import { useTheme } from "@/context/theme-provider";
import { useRealtimeWsConnected } from "@/lib/realtime-ws";
import { playDetentClick, playShutterSnap, useTactileSound } from "@/lib/tactile-audio";
import { getUiThemeMeta } from "@/themes/registry";
import type { ThemeHomeViewProps } from "@/themes/home-types";
import {
  Activity,
  ArrowUpRight,
  Command,
  FolderPlus,
  KeyRound,
  LayoutDashboard,
  List,
  LoaderCircle,
  MessageSquareText,
  Monitor,
  Search,
  Settings,
  Star,
  Volume2,
  VolumeX,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import {
  FracturedWord,
  KokonutWaveText,
  SlidingSegmentedControl
} from "@/components/ui/motion-primitives";
import { api } from "@/lib/api";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import type { DesktopStatus, HostInfo, Project, RecentRun } from "@/types";
import { recentRunStatusLabel } from "./RecentSessionsSwitcher";
import { SpatialWorkbenchStage } from "./SpatialWorkbenchStage";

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

type SessionFilter = "all" | "running" | "codex" | "claude-code";
type HomeViewMode = "desk" | "ledger";

const HOME_MODE_STORAGE_KEY = "codex-omni:studio-home-mode";

function readHomeViewMode(): HomeViewMode {
  if (typeof window === "undefined") return "desk";
  try {
    return window.localStorage.getItem(HOME_MODE_STORAGE_KEY) === "ledger" ? "ledger" : "desk";
  } catch {
    return "desk";
  }
}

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

function useLiveClock() {
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString("en-GB", { hour12: false })
  );
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(new Date().toLocaleTimeString("en-GB", { hour12: false }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);
  return clock;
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
  const [homeMode, setHomeMode] = useState<HomeViewMode>(readHomeViewMode);
  const [soundOn, toggleSound] = useTactileSound();
  const searchInputRef = useRef<HTMLInputElement>(null);
  const liveClock = useLiveClock();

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

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const changeHomeMode = (next: HomeViewMode) => {
    setHomeMode(next);
    playDetentClick();
    try {
      window.localStorage.setItem(HOME_MODE_STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  };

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
      aria-label="最近对话"
      className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain bg-background"
    >
      {/* Left Architectural Vertical-RL Colophon Spine (XL+ Desktop) */}
      <aside
        aria-hidden="true"
        className="sticky top-0 hidden h-[calc(100svh-3rem)] w-10 shrink-0 flex-col items-center justify-between border-r border-border/80 bg-[var(--studio-canvas)]/55 py-6 font-mono text-[9.5px] tracking-[0.22em] text-muted-foreground uppercase select-none xl:flex"
      >
        <span className="omni-vertical-spine">CODEX OMNI // STUDIO</span>
        <span className="h-14 w-px bg-border" />
        <span className="omni-vertical-spine tabular-nums">
          {String(projects.length).padStart(2, "0")} REPO · {String(sessions.length).padStart(2, "0")} LOG
        </span>
      </aside>

      {/* Main Architectural Stage & Ledger */}
      <div className="mx-auto flex w-full min-w-0 max-w-[76rem] flex-1 flex-col gap-6 px-4 pb-12 pt-5 sm:gap-7 sm:px-7 sm:pt-7">
        {/* Top Calibration & Mode Switch Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border pb-3 font-mono text-[10.5px]">
          <div className="flex items-center gap-2.5 text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.14em] text-foreground uppercase">
              <span
                aria-hidden="true"
                className={`size-1.5 rounded-full ${liveTotal > 0 ? "omni-pulse-dot" : ""}`}
                style={{
                  backgroundColor: liveTotal > 0 ? "var(--live-accent)" : "var(--foreground)"
                }}
              />
              {liveTotal > 0 ? `${liveTotal} LIVE` : "STANDBY"}
            </span>
            <span className="text-border">/</span>
            <span className="tabular-nums">{liveClock}</span>
            <span className="hidden text-border sm:inline">/</span>
            <span className="hidden tabular-nums sm:inline">
              {projects.length} 工程 · {sessions.length} 会话
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {/* Desktop Dual-Paradigm Switch: Spatial Desk <-> Architectural Ledger */}
            <div className="hidden lg:inline-flex">
              <SlidingSegmentedControl
                ariaLabel="首页空间视角"
                size="sm"
                value={homeMode}
                onChange={changeHomeMode}
                options={[
                  {
                    value: "desk",
                    label: "空间桌台",
                    icon: <LayoutDashboard className="size-3" />
                  },
                  {
                    value: "ledger",
                    label: "建筑名录",
                    icon: <List className="size-3" />
                  }
                ]}
              />
            </div>

            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundOn}
              title={soundOn ? "关闭机械触感微音效" : "开启机械触感微音效"}
              className="hidden h-[1.95rem] items-center gap-1.5 rounded-[0.45rem] border border-border bg-card px-2.5 font-mono text-[10px] font-medium tracking-[0.06em] text-muted-foreground uppercase transition-colors hover:border-foreground/35 hover:text-foreground sm:inline-flex"
            >
              {soundOn ? <Volume2 className="size-3 text-foreground" /> : <VolumeX className="size-3" />}
              <span>{soundOn ? "SND ON" : "SND OFF"}</span>
            </button>

            {onOpenPalette ? (
              <button
                type="button"
                onClick={() => {
                  playDetentClick();
                  onOpenPalette();
                }}
                className="hidden h-[1.95rem] items-center gap-1.5 rounded-[0.45rem] border border-border bg-card px-2.5 font-mono text-[10.5px] text-muted-foreground transition-colors hover:border-foreground/35 hover:text-foreground sm:inline-flex"
              >
                <Command className="size-3" />
                <span>检索</span>
                <kbd className="rounded-[2px] border border-border bg-muted px-1 text-[9.5px]">⌘K</kbd>
              </button>
            ) : null}
          </div>
        </div>

        {/* Monumental Industrial Display Masthead + Razor-Sharp Hairline Command Filter */}
        <div className="grid grid-cols-1 items-end gap-4 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
            <h1
              id="workspace-home-title"
              className="studio-display text-[clamp(1.75rem,3vw,2.65rem)] leading-[1.06] font-bold tracking-[-0.035em] text-foreground [text-wrap:balance]"
            >
              <FracturedWord text="接管工程现场。" />
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
              直入本地仓库目录，或续接活跃的 Codex / Claude Code 实时执行会话。
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch lg:col-span-6">
            <div className="group relative flex min-w-0 flex-1 items-center rounded-[0.45rem] border border-border bg-card transition-colors focus-within:border-foreground">
              <Search className="pointer-events-none ml-3 size-4 shrink-0 text-muted-foreground transition-colors group-focus-within:text-foreground" />
              <input
                ref={searchInputRef}
                type="search"
                aria-label="搜索最近对话"
                placeholder="筛选工程、会话或供应商（按 / 聚焦）…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="h-10 min-w-0 flex-1 bg-transparent px-2.5 text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
              />
              {search ? (
                <button
                  type="button"
                  aria-label="清除搜索"
                  onClick={() => setSearch("")}
                  className="mr-1.5 grid size-7 shrink-0 place-items-center rounded-[3px] text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              ) : (
                <kbd className="mr-2.5 hidden rounded-[2px] border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                  /
                </kbd>
              )}
            </div>

            <Button
              type="button"
              onClick={() => {
                playShutterSnap();
                onNewProject();
              }}
              className="h-10 shrink-0 rounded-[0.45rem] bg-foreground px-4 text-xs font-semibold text-background hover:bg-foreground/90"
            >
              <FolderPlus className="size-3.5" />
              打开工程
            </Button>
          </div>
        </div>

        {/* Live Running Stream Banner (Only when active runs exist) */}
        {runningSessions.length > 0 ? (
          <div
            className="border bg-[var(--live-accent-soft)] p-3 sm:p-3.5"
            style={{ borderColor: "var(--live-accent-border)" }}
          >
            <div className="mb-2 flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-2 font-mono text-[11px] font-semibold"
                style={{ color: "var(--live-accent)" }}
              >
                <span
                  className="omni-pulse-dot size-1.5 rounded-full"
                  style={{ backgroundColor: "var(--live-accent)" }}
                />
                <KokonutWaveText text={`LIVE STREAM · ${runningSessions.length} 个任务执行中`} />
              </div>
              {onOpenRunningCenter ? (
                <button
                  type="button"
                  onClick={onOpenRunningCenter}
                  className="font-mono text-[10.5px] text-foreground underline-offset-4 hover:underline"
                >
                  打开运行中心 ↗
                </button>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {runningSessions.slice(0, 3).map((session) => (
                <button
                  key={session.sessionId}
                  type="button"
                  onClick={() => {
                    playShutterSnap();
                    onOpenSession(session);
                  }}
                  className="group flex min-w-0 items-center gap-2.5 border border-border bg-card px-3 py-2 text-left transition-colors hover:border-foreground"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-[3px] border border-border bg-muted/50">
                    <SessionIcon session={session} className="size-3.5" labelled />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-foreground">
                      {session.sessionTitle}
                    </span>
                    <span className="block truncate font-mono text-[10px] text-muted-foreground">
                      {session.projectName}
                    </span>
                  </span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* Signature Centerpiece: Interactive Inertial Spatial Specimen Desk (Desktop Desk Mode) */}
        {homeMode === "desk" ? (
          <SpatialWorkbenchStage
            projects={filteredProjects}
            sessions={sessions}
            runningSessions={runningSessions}
            host={host}
            desktopStatus={desktopStatus.data}
            activeRunsCount={liveTotal}
            providersCount={providersCount}
            onOpenProject={onOpenProject}
            onOpenSession={onOpenSession}
            onNewProject={onNewProject}
            onOpenPalette={onOpenPalette}
            onOpenRunningCenter={onOpenRunningCenter}
            onOpenProviders={onOpenProviders}
            onOpenDesktop={onOpenDesktop}
            onOpenSettings={onOpenSettings}
          />
        ) : null}

        {/* Architectural Split-Axis Ledger: Hard 1px Structural Grid (Zero Puffy Card Soup) */}
        <div className="grid grid-cols-1 items-start gap-6 border-t border-border pt-6 lg:grid-cols-12 lg:gap-0">
          {/* Left Axis (5 cols): Repository Directory + Machined Utility Strip */}
          <div className="flex min-w-0 flex-col gap-4 lg:col-span-5 lg:border-r lg:border-border lg:pr-7">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.16em] text-foreground uppercase">
                  工程空间
                </h2>
                <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                  [{String(filteredProjects.length).padStart(2, "0")}]
                </span>
              </div>
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex items-center gap-1 font-mono text-[11px] text-muted-foreground transition-colors hover:text-foreground"
              >
                <FolderPlus className="size-3" />
                <span>新增目录</span>
              </button>
            </div>

            {projectsPending ? (
              <div className="flex items-center gap-2 border border-border bg-card px-3.5 py-6 font-mono text-xs text-muted-foreground">
                <LoaderCircle className="size-3.5 animate-spin" />
                正在读取工程目录…
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="border border-dashed border-border bg-[var(--studio-canvas)]/55 px-4 py-7 text-center">
                <p className="text-xs font-semibold text-foreground">
                  {query ? "没有匹配的工程" : "尚未挂载本地工程"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {query ? "尝试更换检索关键词" : "选择一个代码仓库目录即可开启工作台。"}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border border-y border-border">
                {filteredProjects.map((project, idx) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => {
                      playShutterSnap();
                      onOpenProject(project.id);
                    }}
                    className="group flex w-full min-w-0 items-center gap-3 bg-card px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--studio-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className="w-5 shrink-0 font-mono text-[10px] text-muted-foreground/75 tabular-nums">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="grid size-7 shrink-0 place-items-center rounded-[3px] border border-border bg-muted/55 font-mono text-[10.5px] font-bold text-foreground transition-colors group-hover:border-foreground group-hover:bg-foreground group-hover:text-background">
                      {projectMonogram(project.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-semibold text-foreground">
                          {project.name}
                        </span>
                        {project.pinnedAt ? (
                          <Star
                            aria-label="已置顶"
                            className="size-3 shrink-0 fill-current text-foreground/75"
                          />
                        ) : null}
                      </span>
                      <span
                        className="block truncate font-mono text-[10.5px] text-muted-foreground"
                        title={project.displayPath}
                      >
                        {project.displayPath}
                      </span>
                    </span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                  </button>
                ))}
              </div>
            )}

            {/* Compact 2×2 Architectural Utility Console (Visible on Mobile & Ledger Mode — zero duplication) */}
            <div
              className={`grid grid-cols-2 gap-px border border-border bg-border ${
                homeMode === "desk" ? "lg:hidden" : ""
              }`}
            >
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="flex items-center justify-between bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                  <Activity className="size-3.5 text-muted-foreground" />
                  运行中心
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                  {liveTotal}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenProviders}
                className="flex items-center justify-between bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                  <KeyRound className="size-3.5 text-muted-foreground" />
                  供应商
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums text-foreground">
                  {providersCount}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="flex items-center justify-between bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                  <Monitor className="size-3.5 text-muted-foreground" />
                  虚拟桌面
                </span>
                <span className="font-mono text-[10.5px] text-muted-foreground">
                  {desktopStatus.data?.status === "running"
                    ? desktopStatus.data.display
                    : "按需"}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center justify-between bg-card px-3 py-2.5 text-left transition-colors hover:bg-muted"
              >
                <span className="inline-flex items-center gap-2 text-xs font-medium text-foreground">
                  <Settings className="size-3.5 text-muted-foreground" />
                  系统设置
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">
                  {host?.app.version ? `v${host.app.version}` : "SYS"}
                </span>
              </button>
            </div>
          </div>

          {/* Right Axis (7 cols): Recent Conversations Architectural Folio */}
          <div className="flex min-w-0 flex-col gap-3 lg:col-span-7 lg:pl-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-[11px] font-semibold tracking-[0.16em] text-foreground uppercase">
                  最近会话
                </h2>
                <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                  [{String(visibleSessions.length).padStart(2, "0")}]
                </span>
              </div>

              {sessions.length > 0 ? (
                <SlidingSegmentedControl
                  ariaLabel="筛选最近会话"
                  size="sm"
                  value={filter}
                  onChange={(next) => {
                    playDetentClick();
                    setFilter(next);
                  }}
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
                className="flex items-center justify-center gap-2 border border-border bg-card py-12 font-mono text-xs text-muted-foreground"
                role="status"
              >
                <LoaderCircle className="size-3.5 animate-spin" /> 正在读取最近对话
              </div>
            ) : recent.isError ? (
              <div className="border border-border bg-card p-7 text-center" role="alert">
                <p className="text-xs text-muted-foreground">最近对话加载失败，请重试。</p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 rounded-[0.4rem] px-3.5"
                  onClick={() => void recent.refetch()}
                >
                  重新加载
                </Button>
              </div>
            ) : sessions.length === 0 ? (
              <div className="flex flex-col items-start justify-between gap-4 border border-border bg-[var(--studio-canvas)]/55 p-6 sm:flex-row sm:items-center">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-[3px] border border-border bg-card text-muted-foreground">
                    <MessageSquareText className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">暂无最近对话</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      从左侧选择工程目录，或点击任一工程标本窗口直接发起新会话。
                    </p>
                  </div>
                </div>
                {filteredProjects[0] ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="shrink-0 rounded-[0.4rem]"
                    onClick={() => onOpenProject(filteredProjects[0]!.id)}
                  >
                    进入 {filteredProjects[0]!.name}
                    <ArrowUpRight className="size-3.5" />
                  </Button>
                ) : null}
              </div>
            ) : visibleSessions.length === 0 ? (
              <div
                className="border border-border bg-card py-10 text-center font-mono text-xs text-muted-foreground"
                role="status"
              >
                没有匹配的最近对话
              </div>
            ) : (
              <ul
                className="divide-y divide-border border-y border-border"
                aria-label="最近对话列表"
              >
                {visibleSessions.map((session, idx) => (
                  <li key={session.sessionId}>
                    <button
                      type="button"
                      onClick={() => {
                        playShutterSnap();
                        onOpenSession(session);
                      }}
                      title={`${session.sessionTitle} · ${session.projectName}`}
                      className="group flex w-full min-w-0 items-center gap-3 bg-card px-2.5 py-2.5 text-left transition-colors hover:bg-[var(--studio-canvas)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3"
                    >
                      <span className="hidden w-5 shrink-0 font-mono text-[10px] text-muted-foreground/75 tabular-nums sm:inline">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="grid size-7 shrink-0 place-items-center rounded-[3px] border border-border bg-muted/45 transition-colors group-hover:border-foreground/35 group-hover:bg-background">
                        <SessionIcon session={session} className="size-3.5" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold tracking-[-0.01em] text-foreground">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-0.5 flex min-w-0 items-center gap-2 text-[11px] text-muted-foreground">
                          <span className="max-w-[11rem] truncate font-mono text-[10.5px] text-foreground/80">
                            {session.projectName}
                          </span>
                          {session.providerName ? (
                            <span className="truncate font-mono text-[10px] opacity-80">
                              / {session.providerName}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 text-[10.5px] text-muted-foreground">
                        <span className={`timeline-recent-badge is-${session.status}`}>
                          {recentRunStatusLabel[session.status]}
                        </span>
                        <time
                          className="font-mono text-[10px] tabular-nums"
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
