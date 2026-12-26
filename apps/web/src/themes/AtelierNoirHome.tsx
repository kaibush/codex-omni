import { useEffect, useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Command,
  FolderPlus,
  KeyRound,
  Monitor,
  Search,
  Settings,
  Star,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

function HardwareLedMeter({ label, percent }: { label: string; percent: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  const activeSegments = Math.round((clamped / 100) * 10);
  return (
    <div className="flex items-center gap-2 font-mono text-[10px]">
      <span className="w-8 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex items-center gap-[2px]" aria-label={`${label} ${clamped}%`}>
        {Array.from({ length: 10 }).map((_, idx) => {
          const lit = idx < activeSegments;
          const hot = idx >= 7;
          return (
            <span
              key={idx}
              className="h-2.5 w-1.5 rounded-[1px] transition-colors"
              style={{
                backgroundColor: lit
                  ? hot
                    ? "var(--live-accent)"
                    : "var(--foreground)"
                  : "color-mix(in oklab, var(--foreground) 14%, transparent)"
              }}
            />
          );
        })}
      </div>
      <span className="w-8 shrink-0 text-right tabular-nums text-foreground">{clamped}%</span>
    </div>
  );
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

/**
 * Flagship Theme #31 ("atelier-noir") bespoke Home view:
 * Dieter Rams × Teenage Engineering architectural precision console with
 * live hardware LED VU meters, ticking telemetry clock, oscilloscope plate,
 * and machined numbered workspace index.
 */
export function AtelierNoirHome({
  greeting,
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
  const clock = useLiveClock();
  const q = query.trim().toLowerCase();
  const liveTotal = Math.max(activeRunsCount, runningSessions.length);

  const filteredProjects = useMemo(
    () =>
      projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  const filteredSessions = useMemo(
    () =>
      sessions
        .filter((s) =>
          q
            ? `${s.sessionTitle} ${s.projectName} ${s.providerName ?? ""} ${clientName(s.clientType)}`
                .toLowerCase()
                .includes(q)
            : true
        )
        .slice(0, 10),
    [q, sessions]
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-5 sm:px-8 sm:py-7">
      <div className="mx-auto flex w-full min-w-0 max-w-[76rem] flex-col gap-5">
        {/* Hardware Calibration Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-border bg-card px-3.5 py-2 font-mono text-[10.5px]">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 font-bold tracking-[0.14em] text-foreground uppercase">
              <span
                className={`size-2 rounded-full ${liveTotal > 0 ? "omni-pulse-dot" : ""}`}
                style={{ backgroundColor: "var(--live-accent)" }}
              />
              ATELIER // SILVER-01
            </span>
            <span className="hidden text-muted-foreground sm:inline">|</span>
            <span className="tabular-nums text-muted-foreground">{clock}</span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {host ? (
              <div className="hidden items-center gap-4 lg:flex">
                <HardwareLedMeter label="CPU" percent={host.cpu.usage} />
                <HardwareLedMeter label="MEM" percent={host.memory.usage} />
                <HardwareLedMeter label="DSK" percent={host.storage.usage} />
              </div>
            ) : null}
            {onOpenPalette ? (
              <button
                type="button"
                onClick={onOpenPalette}
                className="inline-flex h-6 items-center gap-1.5 rounded-[3px] border border-border bg-background px-2 text-[10.5px] text-foreground transition-colors hover:border-[var(--live-accent)]"
              >
                <Command className="size-3" />
                <span>CMD</span>
                <kbd className="text-muted-foreground">⌘K</kbd>
              </button>
            ) : null}
          </div>
        </div>

        {/* Asymmetric 60 / 40 Architectural Instrument Plate */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Hero & Machined Command Input */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col justify-between gap-6 rounded-[4px] border border-border bg-card p-5 sm:p-7 lg:col-span-7"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-[0.18em] text-muted-foreground uppercase">
                <span>PRECISION WORKBENCH // SYS.{host?.app.version ?? "1.0"}</span>
                <span style={{ color: "var(--live-accent)" }}>
                  {liveTotal > 0 ? `ACTIVE RUNS: ${String(liveTotal).padStart(2, "0")}` : "READY"}
                </span>
              </div>
              <h1 className="studio-display text-[2rem] leading-[1.04] font-bold tracking-[-0.04em] text-foreground sm:text-[2.85rem]">
                {greeting}
              </h1>
              <p className="max-w-lg text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                精密多客户端代码指挥台。随时接管正在运行的工程任务、审查代码 Diff 或打开并排终端。
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="flex min-w-0 flex-1 items-center gap-2 rounded-[4px] border border-border bg-background px-3 focus-within:border-[var(--live-accent)]">
                <Search className="size-3.5 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="$ filter projects / sessions / models..."
                  className="h-10 min-w-0 flex-1 bg-transparent font-mono text-xs text-foreground outline-none placeholder:text-muted-foreground/60"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="清空筛选"
                    onClick={() => setQuery("")}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-[4px] px-4 font-mono text-xs font-bold tracking-wider uppercase transition-transform hover:opacity-92 active:translate-y-[1px]"
                style={{
                  backgroundColor: "var(--live-accent)",
                  color: "var(--live-accent-fg, #ffffff)"
                }}
              >
                <FolderPlus className="size-3.5" />
                <span>打开工程</span>
              </button>
            </div>
          </motion.section>

          {/* Right Live Telemetry & Hardware Switches */}
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col justify-between gap-4 rounded-[4px] border border-border bg-card p-5 lg:col-span-5"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.16em] text-muted-foreground uppercase">
                <span>LIVE SIGNAL MONITOR</span>
                <span className="tabular-nums text-foreground">
                  {projects.length} PRJ · {sessions.length} SES
                </span>
              </div>

              {/* Oscilloscope Readout Box */}
              <div className="relative overflow-hidden rounded-[3px] border border-border bg-background px-3 py-2.5">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 280 42"
                  className="h-10 w-full overflow-visible"
                >
                  <line x1="0" y1="21" x2="280" y2="21" stroke="var(--border)" strokeDasharray="3 3" />
                  <path
                    d="M0 21 L32 21 L44 9 L56 34 L68 15 L80 24 L120 21 L142 21 L154 6 L166 36 L178 13 L190 25 L230 21 L280 21"
                    fill="none"
                    stroke="var(--live-accent)"
                    strokeWidth="1.6"
                    strokeLinecap="square"
                  />
                </svg>
                {runningSessions.length > 0 ? (
                  <div className="mt-2 space-y-1 border-t border-border/75 pt-2">
                    {runningSessions.slice(0, 2).map((session) => (
                      <button
                        key={session.sessionId}
                        type="button"
                        onClick={() => onOpenSession(session)}
                        className="flex w-full items-center gap-2 rounded-[3px] px-1.5 py-1 text-left font-mono text-[11px] transition-colors hover:bg-muted"
                      >
                        <span
                          className="omni-pulse-dot size-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: "var(--live-accent)" }}
                        />
                        <span className="min-w-0 flex-1 truncate text-foreground">
                          {session.sessionTitle}
                        </span>
                        <ArrowUpRight className="size-3 shrink-0 text-muted-foreground" />
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-1 flex items-center justify-between font-mono text-[10px] text-muted-foreground">
                    <span>CHANNEL STANDBY</span>
                    <span>WS TELEMETRY READY</span>
                  </div>
                )}
              </div>
            </div>

            {/* 4 Tactile Hardware Toggle Switches */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="group flex items-center justify-between rounded-[3px] border border-border bg-background px-3 py-2 text-left font-mono text-[11px] transition-colors hover:border-[var(--live-accent)]"
              >
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <Activity className="size-3.5 text-[var(--live-accent)]" />
                  运行中心
                </span>
                <span className="tabular-nums text-muted-foreground">{liveTotal}</span>
              </button>
              <button
                type="button"
                onClick={onOpenProviders}
                className="group flex items-center justify-between rounded-[3px] border border-border bg-background px-3 py-2 text-left font-mono text-[11px] transition-colors hover:border-[var(--live-accent)]"
              >
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <KeyRound className="size-3.5 text-muted-foreground group-hover:text-[var(--live-accent)]" />
                  供应商
                </span>
                <span className="tabular-nums text-muted-foreground">{providersCount}</span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="group flex items-center justify-between rounded-[3px] border border-border bg-background px-3 py-2 text-left font-mono text-[11px] transition-colors hover:border-[var(--live-accent)]"
              >
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <Monitor className="size-3.5 text-muted-foreground group-hover:text-[var(--live-accent)]" />
                  虚拟桌面
                </span>
                <span className="text-[10px] text-muted-foreground">
                  {desktopStatus?.status === "running" ? desktopStatus.display : "OFF"}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="group flex items-center justify-between rounded-[3px] border border-border bg-background px-3 py-2 text-left font-mono text-[11px] transition-colors hover:border-[var(--live-accent)]"
              >
                <span className="inline-flex items-center gap-1.5 text-foreground">
                  <Settings className="size-3.5 text-muted-foreground group-hover:text-[var(--live-accent)]" />
                  系统设置
                </span>
                <span className="text-[10px] text-muted-foreground">CFG</span>
              </button>
            </div>
          </motion.section>
        </div>

        {/* Lower Split: Precision Numbered Projects + Session Telemetry Log */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="rounded-[4px] border border-border bg-card lg:col-span-5">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5 font-mono text-[10.5px] tracking-[0.14em] text-muted-foreground uppercase">
              <span>01 // WORKSPACE DIRECTORY</span>
              <span className="tabular-nums text-foreground">{filteredProjects.length}</span>
            </div>
            {projectsPending ? (
              <div className="p-6 text-center font-mono text-xs text-muted-foreground">
                SCANNING WORKSPACES...
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="p-6 text-center font-mono text-xs text-muted-foreground">
                NO WORKSPACES FOUND
              </div>
            ) : (
              <ul className="divide-y divide-border/80">
                {filteredProjects.map((project, idx) => (
                  <li key={project.id}>
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="group relative flex w-full min-w-0 items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[3px] opacity-0 transition-opacity group-hover:opacity-100"
                        style={{ backgroundColor: "var(--live-accent)" }}
                      />
                      <span className="w-5 shrink-0 font-mono text-[10.5px] tabular-nums text-muted-foreground">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5 truncate text-xs font-semibold text-foreground">
                          <span className="truncate">{project.name}</span>
                          {project.pinnedAt ? (
                            <Star
                              className="size-3 shrink-0"
                              style={{ color: "var(--live-accent)", fill: "var(--live-accent)" }}
                            />
                          ) : null}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10px] text-muted-foreground">
                          {project.displayPath}
                        </span>
                      </span>
                      <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--live-accent)]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-[4px] border border-border bg-card lg:col-span-7">
            <div className="flex items-center justify-between border-b border-border px-4 py-2.5 font-mono text-[10.5px] tracking-[0.14em] text-muted-foreground uppercase">
              <span>02 // RECENT SESSION LOG</span>
              <span className="tabular-nums text-foreground">{filteredSessions.length}</span>
            </div>
            {filteredSessions.length === 0 ? (
              <div className="p-8 text-center font-mono text-xs text-muted-foreground">
                NO MATCHING SESSIONS
              </div>
            ) : (
              <ul className="divide-y divide-border/80">
                {filteredSessions.map((session) => (
                  <li key={session.sessionId}>
                    <button
                      type="button"
                      onClick={() => onOpenSession(session)}
                      className="group flex w-full min-w-0 items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/60"
                    >
                      <span className="grid size-7 shrink-0 place-items-center rounded-[3px] border border-border bg-background">
                        <SessionIcon session={session} className="size-3.5" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-semibold text-foreground">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-0.5 flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
                          <span className="truncate text-foreground/80">{session.projectName}</span>
                          {session.providerName ? <span>· {session.providerName}</span> : null}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5 font-mono text-[10px] tabular-nums">
                        <span
                          className={
                            session.status === "running"
                              ? "font-semibold text-[var(--live-accent)]"
                              : "text-muted-foreground"
                          }
                        >
                          {session.status.toUpperCase()}
                        </span>
                        <span className="text-muted-foreground/80">
                          {formatCompactDateTime(session.startedAt)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
