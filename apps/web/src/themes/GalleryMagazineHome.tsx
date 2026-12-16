import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import { ArrowUpRight, FolderPlus, Monitor, Play, Search, Settings } from "lucide-react";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Editorial Cover-Story Monograph Home ("gallery-magazine")
 * Used by "vogue-noir", "ink-shan", & "dune-sand".
 * Huge serif luxury masthead, asymmetric feature cover card, numbered exhibition
 * project plates, and refined monograph reading index.
 */
export function GalleryMagazineHome({
  greeting,
  projects,
  sessions,
  runningSessions,
  host,
  desktopStatus,
  onOpenDesktop,
  onOpenSettings,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredProjects = useMemo(
    () =>
      projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  const featuredSession = runningSessions[0] ?? sessions[0];
  const recentSessions = useMemo(() => sessions.slice(0, 6), [sessions]);

  const issueDate = useMemo(
    () =>
      new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric"
      })
        .format(new Date())
        .toUpperCase(),
    []
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-5 py-7 sm:px-10 sm:py-10">
      <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-8">
        {/* Luxury Editorial Masthead */}
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: KOKONUT_EASE }}
          className="border-y border-border/85 py-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] uppercase tracking-[0.22em] text-muted-foreground">
            <span>MONOGRAPH // {issueDate}</span>
            <div className="flex flex-wrap items-center gap-3">
              {host ? <span>CPU {Math.round(host.cpu.usage)}%</span> : null}
              {onOpenDesktop ? (
                <button
                  type="button"
                  onClick={onOpenDesktop}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  <Monitor className="size-3" />
                  <span>{desktopStatus?.status === "running" ? desktopStatus.display : "DESK"}</span>
                </button>
              ) : null}
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 hover:text-foreground"
                >
                  <Settings className="size-3" />
                  <span>CFG</span>
                </button>
              ) : null}
            </div>
          </div>

          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <h1 className="studio-display text-4xl font-semibold leading-[1.08] tracking-tight text-foreground sm:text-5xl">
              {greeting}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex h-9 min-w-0 items-center gap-2 border-b border-border/90 px-1 text-xs focus-within:border-[var(--live-accent)]">
                <Search className="size-3.5 shrink-0 text-muted-foreground" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="索引工程..."
                  className="w-36 min-w-0 bg-transparent text-base outline-none sm:text-xs"
                />
              </label>
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-3.5 text-xs font-medium tracking-wide text-background transition-opacity hover:opacity-85"
              >
                <FolderPlus className="size-3.5" />
                <span>新建卷宗</span>
              </button>
            </div>
          </div>
        </motion.header>

        {/* Cover Feature Story (Latest / Running Session) */}
        {featuredSession ? (
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.06, ease: KOKONUT_EASE }}
            className="flex flex-col justify-between gap-4 border-b border-border/75 pb-7 sm:flex-row sm:items-end"
          >
            <div className="min-w-0 space-y-2">
              <span
                className="inline-block border px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.2em]"
                style={{
                  borderColor: "var(--live-accent)",
                  color: "var(--live-accent)"
                }}
              >
                COVER STORY · {featuredSession.projectName}
              </span>
              <h2 className="studio-display truncate text-2xl font-medium text-foreground sm:text-3xl">
                {featuredSession.sessionTitle || "未命名篇章"}
              </h2>
              <p className="font-mono text-[11px] text-muted-foreground">
                {clientName(featuredSession.clientType)} ·{" "}
                {formatCompactDateTime(featuredSession.endedAt ?? featuredSession.startedAt)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenSession(featuredSession)}
              className="inline-flex h-10 shrink-0 items-center gap-2 border border-border bg-card/80 px-5 text-xs font-medium tracking-wider uppercase text-foreground transition-colors hover:border-[var(--live-accent)] hover:text-[var(--live-accent)]"
            >
              <Play className="size-3.5" />
              <span>续读此篇</span>
            </button>
          </motion.section>
        ) : null}

        {/* Asymmetric Exhibition Plates + Monograph Index */}
        <div className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
          <section className="min-w-0 space-y-4">
            <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.2em] text-muted-foreground">
              <span>EXHIBITION PLATES</span>
              <span>{filteredProjects.length} WORKS</span>
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
              {filteredProjects.map((project, idx) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="group flex min-w-0 flex-col justify-between gap-5 border border-border/80 bg-card/75 p-5 text-left backdrop-blur-md transition-all hover:border-[var(--live-accent)]"
                >
                  <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.2em] text-muted-foreground">
                    <span>PLATE {String(idx + 1).padStart(2, "0")}</span>
                    <ArrowUpRight className="size-3.5 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <div className="min-w-0">
                    <div className="studio-display truncate text-lg font-medium text-foreground">
                      {project.name}
                    </div>
                    <div className="mt-1 truncate font-mono text-[10.5px] text-muted-foreground">
                      {project.displayPath}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          <section className="min-w-0 space-y-4">
            <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.2em] text-muted-foreground">
              <span>ARCHIVE INDEX</span>
              <span>{recentSessions.length}</span>
            </div>
            <div className="divide-y divide-border/70 border-t border-border/70">
              {recentSessions.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">暂无卷宗记录</div>
              ) : (
                recentSessions.map((item) => (
                  <button
                    key={item.sessionId}
                    type="button"
                    onClick={() => onOpenSession(item)}
                    className="group flex w-full min-w-0 items-baseline justify-between gap-3 py-3.5 text-left transition-colors hover:pl-1"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="studio-display truncate text-sm font-medium text-foreground group-hover:underline group-hover:decoration-[var(--live-accent)] group-hover:underline-offset-4">
                        {item.sessionTitle || "无题"}
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted-foreground">
                        {item.projectName} · {clientName(item.clientType)}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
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
