import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import { ArrowUpRight, FolderPlus, Monitor, Search, Settings } from "lucide-react";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Bold Neo-Brutalist / International Swiss Print Poster Home view
 * (used by "brutalist" and "swiss-print").
 */
export function BrutalistPosterHome({
  greeting,
  projects,
  sessions,
  runningSessions,
  host,
  desktopStatus,
  activeRunsCount,
  onOpenDesktop,
  onOpenSettings,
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

  const recentSessions = useMemo(() => sessions.slice(0, 6), [sessions]);

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-6">
        {/* Oversized Poster Masthead */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: KOKONUT_EASE }}
          className="brutal-card min-w-0 max-w-full rounded-md border-2 border-border bg-card p-5 sm:p-8"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-border pb-4">
            <span className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-widest">
              <span
                className="inline-block size-3 rounded-xs"
                style={{ backgroundColor: "var(--live-accent)" }}
              />
              ISSUE // OMNI WORKSPACE
            </span>
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs font-semibold">
              <span className="rounded-xs border border-border bg-secondary px-2 py-0.5">
                PROJECTS: {projects.length}
              </span>
              <span className="rounded-xs border border-border bg-secondary px-2 py-0.5">
                LIVE: {Math.max(activeRunsCount, runningSessions.length)}
              </span>
              {host ? (
                <span className="rounded-xs border border-border bg-secondary px-2 py-0.5">
                  CPU {Math.round(host.cpu.usage)}% · MEM {Math.round(host.memory.usage)}%
                </span>
              ) : null}
            </div>
          </div>

          <div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="studio-display text-3xl font-black tracking-tight text-foreground sm:text-5xl">
                {greeting}
              </h1>
              <p className="mt-2 font-mono text-xs uppercase tracking-wider text-muted-foreground">
                HIGH-CONTRAST GRID // ZERO DISTRACTION // DIRECT EXECUTION
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={onNewProject}
                className="brutal-card inline-flex h-10 items-center gap-2 rounded-sm border-2 border-border bg-primary px-4 text-xs font-bold text-primary-foreground"
              >
                <FolderPlus className="size-4" />
                新建工程
              </button>
              {onOpenDesktop ? (
                <button
                  type="button"
                  onClick={onOpenDesktop}
                  className="brutal-card inline-flex h-10 items-center gap-1.5 rounded-sm border-2 border-border bg-card px-3.5 text-xs font-bold text-foreground"
                >
                  <Monitor className="size-4" />
                  {desktopStatus?.status === "running" ? `桌面 ${desktopStatus.display}` : "虚拟桌面"}
                </button>
              ) : null}
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="brutal-card inline-flex h-10 items-center gap-1.5 rounded-sm border-2 border-border bg-card px-3.5 text-xs font-bold text-foreground"
                >
                  <Settings className="size-4" />
                  设置
                </button>
              ) : null}
            </div>
          </div>
        </motion.section>

        {/* Search Strip */}
        <label className="brutal-card flex h-12 items-center gap-3 rounded-md border-2 border-border bg-card px-4">
          <Search className="size-4 shrink-0" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="INDEX SEARCH · 输入工程名或路径..."
            className="min-w-0 flex-1 bg-transparent font-mono text-base font-medium outline-none sm:text-xs"
          />
        </label>

        {/* Numbered Poster Grid + Recent Ledger */}
        <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between font-mono text-xs font-bold uppercase">
              <span>01 // WORKSPACE INDEX</span>
              <span>{filteredProjects.length} ITEMS</span>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredProjects.map((project, idx) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="brutal-card group flex min-w-0 flex-col justify-between gap-3 rounded-md border-2 border-border bg-card p-4 text-left"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-mono text-2xl font-black leading-none opacity-25">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black text-foreground">
                      {project.name}
                    </div>
                    <div className="mt-1 truncate font-mono text-[11px] text-muted-foreground">
                      {project.displayPath}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="min-w-0 space-y-3">
            <div className="flex items-center justify-between font-mono text-xs font-bold uppercase">
              <span>02 // RECENT LEDGER</span>
              <span>{recentSessions.length} RUNS</span>
            </div>
            <div className="brutal-card divide-y-2 divide-border overflow-hidden rounded-md border-2 border-border bg-card">
              {recentSessions.length === 0 ? (
                <div className="p-8 text-center font-mono text-xs text-muted-foreground">
                  EMPTY LEDGER
                </div>
              ) : (
                recentSessions.map((item) => (
                  <button
                    key={item.sessionId}
                    type="button"
                    onClick={() => onOpenSession(item)}
                    className="flex w-full items-center justify-between gap-3 p-3.5 text-left transition-colors hover:bg-accent"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-bold text-foreground">
                        {item.sessionTitle || "未命名对话"}
                      </div>
                      <div className="mt-0.5 font-mono text-[10.5px] text-muted-foreground">
                        {item.projectName} · {clientName(item.clientType)}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] font-bold">
                      {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
