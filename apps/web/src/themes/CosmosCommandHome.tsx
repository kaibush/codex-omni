import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Compass,
  FolderPlus,
  Monitor,
  Search,
  Sparkles
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import { KOKONUT_EASE, SpotlightCard } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Celestial Orbital Command Home view
 * (used by "cosmos" Midnight Cosmos & "ocean" Abyssal Ocean).
 */
export function CosmosCommandHome({
  greeting,
  projects,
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

  const recentSessions = useMemo(
    () =>
      sessions
        .filter((s) =>
          q ? `${s.sessionTitle} ${s.projectName}`.toLowerCase().includes(q) : true
        )
        .slice(0, 6),
    [q, sessions]
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 pb-28 pt-8 sm:px-8 sm:pt-12">
      <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6">
        {/* Orbital Bridge Hero */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: KOKONUT_EASE }}
          className="relative min-w-0 max-w-full overflow-hidden rounded-3xl border border-border/80 bg-card/75 p-5 shadow-2xl backdrop-blur-2xl sm:p-8"
        >
          {/* Decorative Rotating Orbital Rings */}
          <svg
            aria-hidden="true"
            viewBox="0 0 320 320"
            className="omni-orbit-spin pointer-events-none absolute -right-20 -top-20 size-80 opacity-30"
          >
            <circle
              cx="160"
              cy="160"
              r="128"
              fill="none"
              stroke="var(--live-accent)"
              strokeDasharray="6 8"
              strokeWidth="1.2"
            />
            <circle
              cx="160"
              cy="160"
              r="86"
              fill="none"
              stroke="var(--live-accent)"
              strokeWidth="0.9"
              opacity="0.7"
            />
            <circle cx="160" cy="32" r="4" fill="var(--live-accent)" />
            <circle cx="246" cy="160" r="3" fill="var(--live-accent)" />
          </svg>

          <div className="relative flex flex-col gap-5">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-2.5 py-0.5 text-[var(--live-accent)]">
                <Compass className="size-3" />
                ORBITAL BRIDGE
              </span>
              {host ? (
                <span>
                  CPU {Math.round(host.cpu.usage)}% · MEM {Math.round(host.memory.usage)}% · DISK{" "}
                  {Math.round(host.storage.usage)}%
                </span>
              ) : null}
            </div>

            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <h1 className="studio-display text-2xl font-semibold tracking-tight text-foreground sm:text-4xl">
                  {greeting}
                </h1>
                <p className="mt-1.5 text-xs text-muted-foreground sm:text-sm">
                  {runningSessions.length > 0
                    ? `${runningSessions.length} 个远端轨段任务正在推进中。`
                    : "所有节点稳定待命，随时切入工程轨道。"}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" className="h-9 rounded-full px-4 text-xs" onClick={onNewProject}>
                  <FolderPlus className="size-3.5" />
                  新建星轨工程
                </Button>
                {onOpenRunningCenter ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 rounded-full bg-background/50 px-3.5 text-xs backdrop-blur-md"
                    onClick={onOpenRunningCenter}
                  >
                    <Activity className="size-3.5" />
                    运行 ({activeRunsCount})
                  </Button>
                ) : null}
                {onOpenDesktop ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 rounded-full bg-background/50 px-3.5 text-xs backdrop-blur-md"
                    onClick={onOpenDesktop}
                  >
                    <Monitor className="size-3.5" />
                    {desktopStatus?.status === "running" ? desktopStatus.display : "虚拟桌面"}
                  </Button>
                ) : null}
              </div>
            </div>

            <label className="flex h-11 items-center gap-2.5 rounded-2xl border border-border/80 bg-background/55 px-3.5 backdrop-blur-md focus-within:border-[var(--live-accent)]">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="扫描星轨工程或会话记录…"
                className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-xs"
              />
              <Sparkles className="size-3.5 opacity-60" style={{ color: "var(--live-accent)" }} />
            </label>
          </div>
        </motion.section>

        {/* Satellite Project Nodes */}
        <section className="min-w-0 space-y-3">
          <div className="flex items-center justify-between px-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            <span>ORBITAL NODES · {filteredProjects.length}</span>
            <span>CLICK TO DOCK</span>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filteredProjects.map((project, idx) => (
              <SpotlightCard
                key={project.id}
                className="min-w-0 rounded-2xl border border-border/75 bg-card/75 backdrop-blur-xl transition-all hover:-translate-y-1 hover:border-[var(--live-accent-border)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="group flex w-full flex-col gap-2 p-4 text-left"
                >
                  <div className="flex items-center justify-between">
                    <span
                      className="rounded-full px-2 py-0.5 font-mono text-[10px]"
                      style={{
                        backgroundColor: "var(--live-accent-soft)",
                        color: "var(--live-accent)"
                      }}
                    >
                      SAT-{String(idx + 1).padStart(2, "0")}
                    </span>
                    <ArrowUpRight className="size-3.5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <div className="truncate text-sm font-semibold text-foreground">
                    {project.name}
                  </div>
                  <div className="truncate font-mono text-[10.5px] text-muted-foreground">
                    {project.displayPath}
                  </div>
                </button>
              </SpotlightCard>
            ))}
          </div>
        </section>

        {/* Recent Deep-Space Transmissions */}
        {recentSessions.length > 0 ? (
          <section className="min-w-0 space-y-2.5">
            <div className="px-1 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              RECENT TRANSMISSIONS · {recentSessions.length}
            </div>
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              {recentSessions.map((item) => (
                <button
                  key={item.sessionId}
                  type="button"
                  onClick={() => onOpenSession(item)}
                  className="flex min-w-0 w-full items-center gap-3 rounded-2xl border border-border/75 bg-card/70 p-3 text-left backdrop-blur-xl transition-colors hover:border-[var(--live-accent-border)]"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--live-accent-soft)] text-[var(--live-accent)]">
                    <SessionIcon session={item} className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-medium text-foreground">
                      {item.sessionTitle || "未命名对话"}
                    </div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">
                      {item.projectName} · {clientName(item.clientType)}
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                    {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}
