import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent
} from "react";
import { clientName } from "@codex-omni/protocol";
import {
  Activity,
  ArrowUpRight,
  Command,
  FolderPlus,
  KeyRound,
  Layers,
  LoaderCircle,
  MessageSquareText,
  Monitor,
  Orbit,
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
  KokonutWaveText,
  SlidingSegmentedControl
} from "@/components/ui/motion-primitives";
import { recentRunStatusLabel } from "@/features/workspace/RecentSessionsSwitcher";
import { playDetentClick, playShutterSnap, useTactileSound } from "@/lib/tactile-audio";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import type { Project } from "@/types";
import type { ThemeHomeViewProps } from "./home-types";
import { SpatialWorkbenchStage } from "./SpatialWorkbenchStage";

type SessionFilter = "all" | "running" | "codex" | "claude-code";
type AtelierLens = "stage" | "constellation";

const LENS_STORAGE_KEY = "codex-omni:kinetic-atelier-lens";

function readLens(): AtelierLens {
  if (typeof window === "undefined") return "stage";
  try {
    return window.localStorage.getItem(LENS_STORAGE_KEY) === "constellation"
      ? "constellation"
      : "stage";
  } catch {
    return "stage";
  }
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

export function KineticFracturedWord({
  text,
  shiftPx = 3.5,
  durationMs = 240
}: {
  text: string;
  shiftPx?: number;
  durationMs?: number;
}) {
  const [active, setActive] = useState(false);
  const style = {
    "--fracture-shift": `${shiftPx}px`,
    "--fracture-duration": `${durationMs}ms`
  } as CSSProperties;

  return (
    <span
      data-state={active ? "active" : "idle"}
      aria-label={text}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") setActive(true);
      }}
      onPointerLeave={() => setActive(false)}
      className="omni-fractured-word"
      style={style}
    >
      <span className="omni-fractured-base">{text}</span>
      <span aria-hidden="true" className="omni-fractured-slice is-upper">
        {text}
      </span>
      <span aria-hidden="true" className="omni-fractured-slice is-lower">
        {text}
      </span>
    </span>
  );
}

/**
 * Precision Optical Radial Ring Gauge (SVG stroke-dashoffset + tabular numerals).
 */
function RadialArcGauge({ label, percent }: { label: string; percent: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 21;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - clamped / 100);
  const hot = clamped >= 85;

  return (
    <div className="flex flex-col items-center gap-1">
      <div className="relative grid size-13 place-items-center">
        <svg viewBox="0 0 52 52" className="size-full -rotate-90">
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke="var(--border)"
            strokeWidth="3"
          />
          <circle
            cx="26"
            cy="26"
            r={r}
            fill="none"
            stroke={hot ? "var(--live-accent)" : "var(--foreground)"}
            strokeWidth="3"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
            className="transition-[stroke-dashoffset] duration-500 ease-out"
          />
        </svg>
        <span className="absolute font-mono text-[11px] font-semibold tabular-nums text-foreground">
          {clamped}%
        </span>
      </div>
      <span className="font-mono text-[9.5px] font-medium tracking-[0.14em] text-muted-foreground uppercase">
        {label}
      </span>
    </div>
  );
}

/**
 * 3D Perspective Tilt & Specular-Sheen Repository Gallery Plate (zero React re-renders on pointer move).
 */
function MagneticTiltRepoPlate({
  project,
  sessionCount,
  index,
  onOpen
}: {
  project: Project;
  sessionCount: number;
  index: number;
  onOpen: () => void;
}) {
  const cardRef = useRef<HTMLButtonElement>(null);

  const handleMove = useCallback((event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.pointerType === "touch") return;
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    const rotY = ((px - 0.5) * 7).toFixed(2);
    const rotX = ((0.5 - py) * 7).toFixed(2);
    el.style.transform = `perspective(960px) rotateX(${rotX}deg) rotateY(${rotY}deg) translateY(-2px)`;
    el.style.setProperty("--sheen-x", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--sheen-y", `${(py * 100).toFixed(1)}%`);
    el.style.setProperty("--sheen-alpha", "1");
  }, []);

  const handleLeave = useCallback(() => {
    const el = cardRef.current;
    if (!el) return;
    el.style.transform = "perspective(960px) rotateX(0deg) rotateY(0deg) translateY(0px)";
    el.style.setProperty("--sheen-alpha", "0");
  }, []);

  return (
    <button
      ref={cardRef}
      type="button"
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
      onClick={() => {
        playShutterSnap();
        onOpen();
      }}
      className="kinetic-gallery-plate group relative flex w-full min-w-0 flex-col justify-between gap-4 overflow-hidden rounded-2xl p-4.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {/* Pointer-tracked optical specular sheen */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: "var(--sheen-alpha, 0)",
          background:
            "radial-gradient(240px circle at var(--sheen-x, 50%) var(--sheen-y, 50%), var(--live-accent-soft), transparent 72%)"
        }}
      />

      <div className="relative z-[1] flex w-full items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-border/80 bg-muted/60 font-mono text-xs font-bold tracking-tight text-foreground transition-colors duration-200 group-hover:border-[var(--live-accent-border)] group-hover:bg-[var(--live-accent)] group-hover:text-[var(--live-accent-fg,#ffffff)]">
            {projectMonogram(project.name)}
          </span>
          <div className="min-w-0">
            <span className="font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
              WORKSPACE · {String(index + 1).padStart(2, "0")}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="studio-display truncate text-[16px] font-bold tracking-tight text-foreground">
                {project.name}
              </span>
              {project.pinnedAt ? (
                <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
              ) : null}
            </div>
          </div>
        </div>

        <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border/70 bg-background/70 text-muted-foreground transition-all duration-200 group-hover:border-[var(--live-accent-border)] group-hover:bg-[var(--live-accent-soft)] group-hover:text-[var(--live-accent)]">
          <ArrowUpRight className="size-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
        </span>
      </div>

      <div className="relative z-[1] flex w-full items-center justify-between gap-3 border-t border-border/60 pt-3">
        <span
          className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground"
          title={project.displayPath}
        >
          {project.displayPath}
        </span>
        <span className="shrink-0 rounded-full bg-muted/80 px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-foreground/80 tabular-nums">
          {sessionCount} 会话
        </span>
      </div>
    </button>
  );
}

/**
 * Flagship Theme ("kinetic-draft" — 光影星枢 / Kinetic Atelier) Home Stage:
 * Zero duplicate lists, breathable porcelain & titanium spatial gallery,
 * 3D perspective repository plates, radial optical telemetry rings, and 1-click
 * switchable Interactive 2D Inertial Node Constellation.
 */
export function KineticDraftHome({
  greeting,
  projects,
  projectsPending,
  sessions,
  runningSessions,
  sessionsPending,
  host,
  desktopStatus,
  activeRunsCount,
  providersCount,
  onOpenPalette,
  onOpenRunningCenter,
  onOpenProviders,
  onOpenDesktop,
  onOpenSettings,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<SessionFilter>("all");
  const [lens, setLens] = useState<AtelierLens>(readLens);
  const [soundOn, toggleSound] = useTactileSound();
  const searchInputRef = useRef<HTMLInputElement>(null);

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

  const changeLens = (next: AtelierLens) => {
    setLens(next);
    playDetentClick();
    try {
      window.localStorage.setItem(LENS_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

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

  const sessionCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.projectId, (map.get(s.projectId) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const liveTotal = Math.max(activeRunsCount, runningSessions.length);

  return (
    <section
      aria-label="最近对话"
      className="relative min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain px-4 pb-14 pt-4 sm:px-8 sm:pt-7"
    >
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-7 sm:gap-9">
        {/* Top Floating Optical Studio Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-card/85 px-3.5 py-1.5 font-mono text-[11px] text-muted-foreground backdrop-blur-md">
            <span
              aria-hidden="true"
              className={`size-2 rounded-full ${liveTotal > 0 ? "omni-pulse-dot" : ""}`}
              style={{
                backgroundColor: liveTotal > 0 ? "var(--live-accent)" : "var(--foreground)"
              }}
            />
            <span className="font-medium text-foreground">KINETIC ATELIER</span>
            <span className="opacity-45">·</span>
            <span className="tabular-nums">
              {liveTotal > 0
                ? `${liveTotal} 任务运行中`
                : `${projects.length} 工程 · ${sessions.length} 会话`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <div className="hidden lg:inline-flex">
              <SlidingSegmentedControl
                ariaLabel="空间展台视角"
                size="sm"
                value={lens}
                onChange={changeLens}
                options={[
                  {
                    value: "stage",
                    label: "引力展台",
                    icon: <Layers className="size-3.5" />
                  },
                  {
                    value: "constellation",
                    label: "星轨拓扑",
                    icon: <Orbit className="size-3.5" />
                  }
                ]}
              />
            </div>

            <button
              type="button"
              onClick={toggleSound}
              aria-pressed={soundOn}
              title={soundOn ? "关闭触感微音效" : "开启触感微音效"}
              className="hidden h-8 items-center gap-1.5 rounded-full border border-border bg-card/85 px-3 font-mono text-[10.5px] text-muted-foreground backdrop-blur-md transition-colors hover:border-foreground/25 hover:text-foreground sm:inline-flex"
            >
              {soundOn ? (
                <Volume2 className="size-3.5 text-[var(--live-accent)]" />
              ) : (
                <VolumeX className="size-3.5" />
              )}
              <span>{soundOn ? "音效开" : "静音"}</span>
            </button>

            {onOpenPalette ? (
              <button
                type="button"
                onClick={() => {
                  playDetentClick();
                  onOpenPalette();
                }}
                className="hidden h-8 items-center gap-1.5 rounded-full border border-border bg-card/85 px-3 font-mono text-[11px] text-muted-foreground backdrop-blur-md transition-colors hover:border-foreground/25 hover:text-foreground sm:inline-flex"
              >
                <Command className="size-3" />
                <span>全局跳转</span>
                <kbd className="rounded bg-muted px-1.5 py-0.5 text-[10px]">⌘K</kbd>
              </button>
            ) : null}
          </div>
        </div>

        {/* Sculptural Asymmetric Hero + Radial Telemetry Instrument Pod */}
        <div className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12">
          {/* Left 7 Cols: Monumental Editorial Headline + Optical Spotlight Bar */}
          <div className="flex min-w-0 flex-col justify-between gap-6 lg:col-span-7">
            <div className="space-y-2.5">
              <h1
                id="workspace-home-title"
                className="studio-display text-[clamp(2rem,3.6vw,3.15rem)] leading-[1.08] font-bold tracking-[-0.038em] text-foreground [text-wrap:balance]"
              >
                <KineticFracturedWord text={greeting} />
              </h1>
              <p className="max-w-xl text-sm leading-relaxed text-muted-foreground">
                在无框全幅画境中编排本地代码工程，实时追踪 Codex 与 Claude Code 的每一帧推理与变更。
              </p>
            </div>

            {/* Optical Spotlight Command & Search Bar */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <div className="kinetic-gallery-plate group flex min-w-0 flex-1 items-center rounded-2xl px-1.5">
                <Search className="pointer-events-none ml-3 size-4 shrink-0 text-muted-foreground transition-colors group-focus-within:text-[var(--live-accent)]" />
                <input
                  ref={searchInputRef}
                  type="search"
                  aria-label="搜索最近对话"
                  placeholder="检索工程、会话或供应商…"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  className="h-12 min-w-0 flex-1 bg-transparent px-3 text-sm text-foreground outline-none placeholder:text-muted-foreground/70"
                />
                {search ? (
                  <button
                    type="button"
                    aria-label="清除搜索"
                    onClick={() => setSearch("")}
                    className="mr-1 grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : (
                  <kbd className="mr-2.5 hidden rounded-md border border-border bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
                    /
                  </kbd>
                )}
                <button
                  type="button"
                  onClick={() => {
                    playShutterSnap();
                    onNewProject();
                  }}
                  className="hidden h-9 shrink-0 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold shadow-xs transition-opacity hover:opacity-90 sm:inline-flex"
                  style={{
                    backgroundColor: "var(--live-accent)",
                    color: "var(--live-accent-fg, #ffffff)"
                  }}
                >
                  <FolderPlus className="size-3.5" />
                  打开工程
                </button>
              </div>
              <Button
                type="button"
                onClick={() => {
                  playShutterSnap();
                  onNewProject();
                }}
                className="h-11 rounded-2xl sm:hidden"
                style={{
                  backgroundColor: "var(--live-accent)",
                  color: "var(--live-accent-fg, #ffffff)"
                }}
              >
                <FolderPlus className="size-4" />
                打开工程
              </Button>
            </div>
          </div>

          {/* Right 5 Cols: Optical Radial Telemetry & Studio Triggers Pod */}
          <div className="kinetic-gallery-plate flex flex-col justify-between gap-4 rounded-2xl p-5 lg:col-span-5">
            {host ? (
              <div className="flex items-center justify-around gap-2 pt-0.5">
                <RadialArcGauge label="CPU" percent={host.cpu.usage} />
                <RadialArcGauge label="MEM" percent={host.memory.usage} />
                <RadialArcGauge label="DISK" percent={host.storage.usage} />
              </div>
            ) : (
              <div className="flex h-16 items-center justify-center text-xs text-muted-foreground">
                正在同步主机遥测…
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 border-t border-border/65 pt-3.5">
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="flex items-center justify-between rounded-xl border border-border/65 bg-background/60 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-background"
              >
                <span className="inline-flex items-center gap-2">
                  <Activity className="size-3.5 text-[var(--live-accent)]" />
                  运行中心
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums">{liveTotal}</span>
              </button>
              <button
                type="button"
                onClick={onOpenProviders}
                className="flex items-center justify-between rounded-xl border border-border/65 bg-background/60 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-background"
              >
                <span className="inline-flex items-center gap-2">
                  <KeyRound className="size-3.5 text-muted-foreground" />
                  供应商
                </span>
                <span className="font-mono text-xs font-semibold tabular-nums">
                  {providersCount}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="flex items-center justify-between rounded-xl border border-border/65 bg-background/60 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-background"
              >
                <span className="inline-flex items-center gap-2">
                  <Monitor className="size-3.5 text-muted-foreground" />
                  虚拟桌面
                </span>
                <span className="font-mono text-[10.5px] text-muted-foreground">
                  {desktopStatus?.status === "running" ? desktopStatus.display : "按需"}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center justify-between rounded-xl border border-border/65 bg-background/60 px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-background"
              >
                <span className="inline-flex items-center gap-2">
                  <Settings className="size-3.5 text-muted-foreground" />
                  系统设置
                </span>
                <span className="font-mono text-[10.5px] text-muted-foreground">
                  {host?.app.version ? `v${host.app.version}` : "SYS"}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* Live Runs Banner */}
        {runningSessions.length > 0 ? (
          <div
            className="kinetic-gallery-plate rounded-2xl p-4"
            style={{ borderColor: "var(--live-accent-border)" }}
          >
            <div className="mb-3 flex items-center justify-between gap-2">
              <div
                className="flex items-center gap-2 text-xs font-semibold"
                style={{ color: "var(--live-accent)" }}
              >
                <span
                  className="omni-pulse-dot size-2 rounded-full"
                  style={{ backgroundColor: "var(--live-accent)" }}
                />
                <KokonutWaveText text={`正在实时执行 (${runningSessions.length})`} />
              </div>
              {onOpenRunningCenter ? (
                <button
                  type="button"
                  onClick={onOpenRunningCenter}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  查看全部 →
                </button>
              ) : null}
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {runningSessions.slice(0, 3).map((session) => (
                <button
                  key={session.sessionId}
                  type="button"
                  onClick={() => onOpenSession(session)}
                  className="group flex min-w-0 items-center gap-3 rounded-xl border border-border/80 bg-background/80 px-3.5 py-2.5 text-left transition-all hover:-translate-y-0.5 hover:border-[var(--live-accent-border)]"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[var(--live-accent-soft)]">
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
          </div>
        ) : null}

        {/* Interactive Mode 2: 2D Inertial Node Constellation (when switched to 星轨拓扑) */}
        {lens === "constellation" ? (
          <div className="hidden lg:block">
            <SpatialWorkbenchStage
              projects={filteredProjects}
              sessions={visibleSessions}
              activeRunsCount={liveTotal}
              host={host}
              onOpenProject={onOpenProject}
              onOpenSession={onOpenSession}
              onNewProject={onNewProject}
            />
          </div>
        ) : null}

        {/* Interactive Mode 1 (Default on Desktop & Always on Mobile): 3D Magnetic Repo Gallery + Clean Conversation Stream */}
        <div className={lens === "constellation" ? "flex flex-col gap-7 lg:hidden" : "flex flex-col gap-8"}>
          {/* 3D Perspective Repository Gallery */}
          <div className="space-y-3.5">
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
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <FolderPlus className="size-3.5" />
                添加目录
              </button>
            </div>

            {projectsPending ? (
              <div className="kinetic-gallery-plate flex items-center gap-2 rounded-2xl px-5 py-8 text-xs text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" />
                正在读取工程空间…
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="kinetic-gallery-plate rounded-2xl px-6 py-10 text-center">
                <p className="text-sm font-semibold text-foreground">
                  {query ? "没有匹配的工程" : "还没有添加工程"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {query ? "试试其他检索词" : "选择一个本地代码仓库即可开启全幅工作台。"}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredProjects.map((project, idx) => (
                  <MagneticTiltRepoPlate
                    key={project.id}
                    project={project}
                    index={idx}
                    sessionCount={sessionCountByProject.get(project.id) ?? 0}
                    onOpen={() => onOpenProject(project.id)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Focused Single-Stream Conversation Folio */}
          <div className="space-y-3.5">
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

            {sessionsPending ? (
              <div
                className="kinetic-gallery-plate flex items-center justify-center gap-2 rounded-2xl py-12 text-sm text-muted-foreground"
                role="status"
              >
                <LoaderCircle className="size-4 animate-spin" /> 正在读取最近对话
              </div>
            ) : sessions.length === 0 ? (
              <div className="kinetic-gallery-plate flex flex-col items-center justify-between gap-4 rounded-2xl px-6 py-9 text-center sm:flex-row sm:text-left">
                <div className="flex flex-col items-center gap-3 sm:flex-row">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted/70 text-muted-foreground">
                    <MessageSquareText className="size-5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">暂无最近对话</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      点击上方任意工程卡片即可发起第一条实时工程会话。
                    </p>
                  </div>
                </div>
                {filteredProjects[0] ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 rounded-full px-4"
                    onClick={() => onOpenProject(filteredProjects[0]!.id)}
                  >
                    进入 {filteredProjects[0]!.name}
                    <ArrowUpRight className="size-3.5" />
                  </Button>
                ) : null}
              </div>
            ) : visibleSessions.length === 0 ? (
              <div
                className="kinetic-gallery-plate rounded-2xl py-12 text-center text-sm text-muted-foreground"
                role="status"
              >
                没有匹配的最近对话
              </div>
            ) : (
              <ul className="grid grid-cols-1 gap-2.5 lg:grid-cols-2" aria-label="最近对话列表">
                {visibleSessions.map((session) => (
                  <li key={session.sessionId}>
                    <button
                      type="button"
                      onClick={() => {
                        playShutterSnap();
                        onOpenSession(session);
                      }}
                      title={`${session.sessionTitle} · ${session.projectName}`}
                      className="kinetic-gallery-plate group flex w-full min-w-0 items-center gap-3.5 rounded-2xl px-4 py-3.5 text-left hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/55 transition-colors group-hover:border-[var(--live-accent-border)] group-hover:bg-[var(--live-accent-soft)]">
                        <SessionIcon session={session} className="size-4" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-semibold tracking-[-0.01em] text-foreground">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                          <span className="max-w-[11rem] truncate rounded-md bg-muted/80 px-1.5 py-0.5 font-mono text-[10.5px] text-foreground/85">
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
