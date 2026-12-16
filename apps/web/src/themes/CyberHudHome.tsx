import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ChevronRight,
  Command,
  FolderPlus,
  KeyRound,
  Monitor,
  Search,
  Settings,
  TerminalSquare
} from "lucide-react";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

function SegmentedGauge({ label, percent }: { label: string; percent: number }) {
  const safe = Math.max(0, Math.min(100, Math.round(percent)));
  const filledBars = Math.round((safe / 100) * 10);
  return (
    <div className="flex flex-col gap-1.5 rounded-md border border-border/80 bg-card/85 px-3 py-2 font-mono">
      <div className="flex items-center justify-between text-[10px] uppercase tracking-wider">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold text-foreground">{safe}%</span>
      </div>
      <div className="grid grid-cols-10 gap-0.5">
        {Array.from({ length: 10 }).map((_, idx) => (
          <span
            key={idx}
            className="h-1.5 rounded-[1px] transition-colors"
            style={{
              backgroundColor:
                idx < filledBars
                  ? safe >= 85
                    ? "var(--destructive)"
                    : "var(--live-accent)"
                  : "color-mix(in oklab, var(--muted-foreground) 20%, transparent)"
            }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * Tactical HUD ("cyber") bespoke Home view:
 * Mission-control telemetry gauges, terminal-style operations feed, and
 * HUD corner-bracketed project matrix.
 */
export function CyberHudHome({
  projects,
  projectsPending,
  sessions,
  runningSessions,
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
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredSessions = useMemo(
    () =>
      sessions
        .filter((s) => (q ? `${s.sessionTitle} ${s.projectName}`.toLowerCase().includes(q) : true))
        .slice(0, 8),
    [q, sessions]
  );

  const filteredProjects = useMemo(
    () =>
      projects
        .filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true))
        .slice(0, 9),
    [projects, q]
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-5 font-mono sm:px-6 sm:py-6">
      <div className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4">
        {/* Top Mission Control Header */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: KOKONUT_EASE }}
          className="hud-bracket-card flex min-w-0 max-w-full flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card/90 px-4 py-3"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-sm border text-xs font-bold"
              style={{
                borderColor: "var(--live-accent-border)",
                backgroundColor: "var(--live-accent-soft)",
                color: "var(--live-accent)"
              }}
            >
              <TerminalSquare className="size-4" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-widest text-foreground">
                <span>OMNI // TACTICAL DECK</span>
                <span
                  className="inline-flex items-center gap-1 rounded-sm px-1.5 py-0.5 text-[10px]"
                  style={{
                    backgroundColor: "var(--live-accent-soft)",
                    color: "var(--live-accent)"
                  }}
                >
                  <span
                    className="size-1.5 animate-pulse rounded-full"
                    style={{ backgroundColor: "var(--live-accent)" }}
                  />
                  {runningSessions.length > 0 ? `LIVE:${runningSessions.length}` : "STANDBY"}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                PROJECTS:{projects.length} · SESSIONS:{sessions.length} · PROVIDERS:{providersCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            {[
              { label: "NEW_PROJ", icon: FolderPlus, onClick: onNewProject, primary: true },
              { label: "CMD_K", icon: Command, onClick: onOpenPalette },
              {
                label: `RUNS(${activeRunsCount})`,
                icon: Activity,
                onClick: onOpenRunningCenter
              },
              {
                label: desktopStatus?.status === "running" ? `X11:${desktopStatus.display}` : "X11_OFF",
                icon: Monitor,
                onClick: onOpenDesktop
              },
              { label: "KEYS", icon: KeyRound, onClick: onOpenProviders },
              { label: "CFG", icon: Settings, onClick: onOpenSettings }
            ].map((cmd) => {
              const Icon = cmd.icon;
              return (
                <button
                  key={cmd.label}
                  type="button"
                  onClick={cmd.onClick}
                  className="inline-flex h-8 items-center gap-1.5 rounded-sm border px-2.5 text-[11px] font-medium transition-all hover:brightness-110"
                  style={
                    cmd.primary
                      ? {
                          borderColor: "var(--live-accent)",
                          backgroundColor: "var(--live-accent-soft)",
                          color: "var(--live-accent)"
                        }
                      : {
                          borderColor: "var(--border)",
                          backgroundColor: "var(--background)"
                        }
                  }
                >
                  <Icon className="size-3.5" />
                  <span>{cmd.label}</span>
                </button>
              );
            })}
          </div>
        </motion.div>

        {/* Telemetry Bar + Command Filter */}
        <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
          <SegmentedGauge label="HOST // CPU" percent={host?.cpu.usage ?? 0} />
          <SegmentedGauge label="HOST // MEM" percent={host?.memory.usage ?? 0} />
          <SegmentedGauge label="HOST // DISK" percent={host?.storage.usage ?? 0} />
          <label className="flex min-w-0 items-center gap-2 rounded-md border border-border/80 bg-card/85 px-3 py-2 focus-within:border-[var(--live-accent)]">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="GREP PROJECTS / RUNS..."
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/70 sm:text-xs"
            />
          </label>
        </div>

        {/* Main Split: Live Operations Feed + Project Matrix */}
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.06, ease: KOKONUT_EASE }}
            className="hud-bracket-card flex min-w-0 max-w-full flex-col overflow-hidden rounded-md border border-border bg-card/85"
          >
            <div className="flex items-center justify-between border-b border-border/75 px-3.5 py-2 text-[11px] uppercase tracking-wider text-muted-foreground">
              <span>OPERATIONS // FEED</span>
              <span>COUNT: {filteredSessions.length}</span>
            </div>
            <div className="divide-y divide-border/50">
              {filteredSessions.length === 0 ? (
                <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                  [NO ACTIVE RECORDS]
                </div>
              ) : (
                filteredSessions.map((item) => {
                  const isLive = item.status === "running";
                  return (
                    <button
                      key={item.sessionId}
                      type="button"
                      onClick={() => onOpenSession(item)}
                      className="group flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-accent/60"
                    >
                      <span
                        className="shrink-0 rounded-sm px-1.5 py-0.5 text-[10px] font-semibold"
                        style={
                          isLive
                            ? {
                                backgroundColor: "var(--live-accent-soft)",
                                color: "var(--live-accent)"
                              }
                            : { backgroundColor: "var(--muted)", color: "var(--muted-foreground)" }
                        }
                      >
                        {isLive ? "LIVE" : "IDLE"}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                        {item.sessionTitle || "UNTITLED_SESSION"}
                      </span>
                      <span className="hidden shrink-0 text-[10px] text-muted-foreground sm:inline">
                        {item.projectName} · {clientName(item.clientType)}
                      </span>
                      <span className="shrink-0 text-[10px] text-muted-foreground/80">
                        {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                      </span>
                      <ChevronRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                    </button>
                  );
                })
              )}
            </div>
          </motion.section>

          <motion.section
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.12, ease: KOKONUT_EASE }}
            className="flex min-w-0 max-w-full flex-col gap-2.5"
          >
            <div className="flex items-center justify-between px-1 text-[11px] uppercase tracking-wider text-muted-foreground">
              <span>WORKSPACES // MATRIX</span>
              <span>{filteredProjects.length} TARGETS</span>
            </div>
            {projectsPending ? (
              <div className="grid grid-cols-2 gap-2">
                {Array.from({ length: 4 }).map((_, idx) => (
                  <div key={idx} className="h-20 animate-pulse rounded-md bg-muted/50" />
                ))}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredProjects.map((project, index) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="hud-bracket-card group flex flex-col gap-1 rounded-md border border-border bg-card/85 p-3 text-left transition-colors hover:bg-accent/55"
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground">
                      <span>NODE_{String(index + 1).padStart(2, "0")}</span>
                      <ChevronRight className="size-3 transition-transform group-hover:translate-x-0.5" />
                    </div>
                    <div className="truncate text-xs font-semibold text-foreground">
                      {project.name}
                    </div>
                    <div className="truncate text-[10px] text-muted-foreground/85">
                      {project.displayPath}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </motion.section>
        </div>
      </div>
    </div>
  );
}
