import { motion } from "motion/react";
import {
  Activity,
  Command,
  FolderPlus,
  Home,
  KeyRound,
  Monitor,
  PanelRight,
  Settings
} from "lucide-react";
import { BrandMark } from "@/components/BrandMark";
import { ThemeSwitch } from "@/components/theme-switch";
import { useTheme } from "@/context/theme-provider";
import type { Project } from "@/types";

/**
 * Full-width Top-Nav Command Shell bar (used by "topbar" theme).
 * Replaces the permanent left sidebar with horizontal project tabs and a
 * right-side slide-over session drawer.
 */
export function TopNavShellBar({
  projects,
  activeProjectId,
  drawerOpen,
  activeRunsCount,
  onGoHome,
  onSelectProject,
  onNewProject,
  onToggleDrawer,
  onOpenPalette,
  onOpenRunningCenter,
  onOpenDesktop,
  onOpenProviders,
  onOpenSettings
}: {
  projects: Project[];
  activeProjectId: string;
  drawerOpen: boolean;
  activeRunsCount: number;
  onGoHome: () => void;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  onToggleDrawer: () => void;
  onOpenPalette: () => void;
  onOpenRunningCenter: () => void;
  onOpenDesktop: () => void;
  onOpenProviders: () => void;
  onOpenSettings: () => void;
}) {
  const { uiTheme } = useTheme();
  const isBrutalist = uiTheme === "brutalist";

  return (
    <div className="relative z-20 flex w-full max-w-full shrink-0 flex-col">
      {isBrutalist ? (
        <div
          aria-hidden="true"
          className="flex h-6 w-full items-center overflow-hidden border-b-2 border-border bg-foreground font-mono text-[10px] font-bold tracking-[0.18em] text-background uppercase"
        >
          <div className="brutalist-marquee-track">
            {Array.from({ length: 6 }).map((_, idx) => (
              <span key={idx} className="inline-flex shrink-0 items-center gap-4 px-4">
                <span>CODEX OMNI // SWISS POSTER EDITION</span>
                <span className="inline-block size-1.5 bg-[var(--live-accent)]" />
                <span>LIVE RUNS: {String(activeRunsCount).padStart(2, "0")}</span>
                <span className="inline-block size-1.5 bg-[var(--live-accent)]" />
                <span>PROJECTS: {String(projects.length).padStart(2, "0")}</span>
                <span className="inline-block size-1.5 bg-[var(--live-accent)]" />
              </span>
            ))}
          </div>
        </div>
      ) : null}
      <header
      aria-label="顶部全局工作台导航"
      className="theme-topnav-bar relative z-20 flex h-12 w-full max-w-full shrink-0 items-center justify-between gap-2 overflow-hidden border-b border-border/80 bg-card/90 px-3 backdrop-blur-xl sm:gap-3 sm:px-5"
    >
      {/* Left: Brand + Horizontal Project Tabs */}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-muted/70"
        >
          <BrandMark className="size-6 rounded-md" />
          <span className="hidden font-semibold tracking-tight sm:inline">Omni</span>
        </button>

        <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border/80" />

        <nav className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
          <button
            type="button"
            onClick={onGoHome}
            className={`relative inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
              !activeProjectId
                ? "text-foreground"
                : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            {!activeProjectId ? (
              <motion.span
                layoutId="topbar-nav-active-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-lg bg-accent/80 ring-1 ring-[var(--live-accent-border)]"
              />
            ) : null}
            <Home className="relative z-[1] size-3.5" />
            <span className="relative z-[1]">总览</span>
          </button>

          {projects.slice(0, 8).map((project) => {
            const active = project.id === activeProjectId;
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => onSelectProject(project.id)}
                className={`relative inline-flex h-8 max-w-[10rem] shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition-colors ${
                  active
                    ? "text-foreground"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                }`}
              >
                {active ? (
                  <motion.span
                    layoutId="topbar-nav-active-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-accent/80 ring-1 ring-[var(--live-accent-border)]"
                  />
                ) : null}
                <span className="relative z-[1] truncate">{project.name}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={onNewProject}
            title="新建工程"
            aria-label="新建工程"
            className="grid size-7 shrink-0 place-items-center rounded-lg border border-dashed border-border text-muted-foreground transition-colors hover:border-[var(--live-accent)] hover:text-foreground"
          >
            <FolderPlus className="size-3.5" />
          </button>
        </nav>
      </div>

      {/* Right: Executive Utilities + Right-Side Session Drawer Trigger */}
      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onOpenPalette}
          title="全局检索 (⌘K)"
          aria-label="全局检索"
          className="hidden h-8 items-center gap-1.5 rounded-lg border border-border/75 bg-background/80 px-2.5 text-xs text-muted-foreground transition-colors hover:text-foreground lg:inline-flex"
        >
          <Command className="size-3.5" />
          <span>检索</span>
          <kbd className="rounded bg-muted px-1 font-mono text-[10px]">⌘K</kbd>
        </button>

        <button
          type="button"
          onClick={onOpenRunningCenter}
          title="运行中心"
          aria-label="运行中心"
          className="relative grid size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
        >
          <Activity className="size-4" />
          {activeRunsCount > 0 ? (
            <span
              className="absolute right-1 top-1 size-2 animate-pulse rounded-full"
              style={{ backgroundColor: "var(--live-accent)" }}
            />
          ) : null}
        </button>

        <button
          type="button"
          onClick={onOpenDesktop}
          title="虚拟桌面"
          aria-label="虚拟桌面"
          className="hidden size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground sm:grid"
        >
          <Monitor className="size-4" />
        </button>

        <button
          type="button"
          onClick={onOpenProviders}
          title="供应商与模型"
          aria-label="供应商与模型"
          className="hidden size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground md:grid"
        >
          <KeyRound className="size-4" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title="系统设置"
          aria-label="系统设置"
          className="hidden size-8 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground sm:grid"
        >
          <Settings className="size-4" />
        </button>

        <button
          type="button"
          onClick={onToggleDrawer}
          aria-pressed={drawerOpen}
          title="展开/收起右侧项目与会话抽屉"
          className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            drawerOpen
              ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
              : "border-border/75 bg-background/80 text-foreground hover:bg-muted/70"
          }`}
        >
          <PanelRight className="size-3.5" />
          <span className="hidden sm:inline">会话</span>
        </button>

        <ThemeSwitch />
      </div>
    </header>
    </div>
  );
}
