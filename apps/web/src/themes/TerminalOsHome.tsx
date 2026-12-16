import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ChevronRight,
  FolderPlus,
  KeyRound,
  Monitor,
  Settings,
  Terminal
} from "lucide-react";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Interactive Terminal OS Home ("terminal-os")
 * Used by "matrix-core" & "arcade-8bit" (and available to third-party plugins).
 * Real interactive CLI command prompt (`new`, `desktop`, `runs`, `settings`, or
 * project name + Enter) + live process table & hex system telemetry.
 */
export function TerminalOsHome({
  greeting,
  projects,
  sessions,
  runningSessions,
  host,
  desktopStatus,
  activeRunsCount,
  providersCount,
  onOpenRunningCenter,
  onOpenDesktop,
  onOpenProviders,
  onOpenSettings,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const [cmd, setCmd] = useState("");
  const q = cmd.trim().toLowerCase();

  const filteredProjects = useMemo(
    () =>
      projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  const recentSessions = useMemo(() => sessions.slice(0, 6), [sessions]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = q;
    if (!raw) return;
    if (raw === "new" || raw === "mkdir" || raw === "init") {
      setCmd("");
      onNewProject();
      return;
    }
    if (raw === "desktop" || raw === "x11" || raw === "vnc") {
      setCmd("");
      onOpenDesktop?.();
      return;
    }
    if (raw === "runs" || raw === "ps" || raw === "top") {
      setCmd("");
      onOpenRunningCenter?.();
      return;
    }
    if (raw === "settings" || raw === "cfg") {
      setCmd("");
      onOpenSettings?.();
      return;
    }
    if (filteredProjects[0]) {
      onOpenProject(filteredProjects[0].id);
    }
  };

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-5 font-mono sm:px-8 sm:py-7">
      <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-5">
        {/* Interactive Terminal Shell Window */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: KOKONUT_EASE }}
          className="min-w-0 max-w-full overflow-hidden rounded-lg border-2 border-[var(--live-accent-border)] bg-card/85 shadow-2xl backdrop-blur-xl"
        >
          {/* Window Chrome */}
          <div className="flex items-center justify-between gap-2 border-b border-border/80 bg-muted/45 px-3.5 py-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-2">
              <Terminal className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
              <span className="truncate font-bold tracking-wider text-foreground">
                OMNI_SHELL://KERNEL_V3
              </span>
            </div>
            <span className="shrink-0 text-[10px] text-muted-foreground">
              {host
                ? `CPU:${Math.round(host.cpu.usage)}% MEM:${Math.round(host.memory.usage)}%`
                : "ONLINE"}
            </span>
          </div>

          <div className="space-y-3 p-4 text-xs sm:p-5">
            <div className="space-y-1 text-[11px] leading-relaxed text-muted-foreground">
              <p style={{ color: "var(--live-accent)" }}>
                &gt; BOOT SEQUENCE COMPLETE // {greeting}
              </p>
              <p className="truncate">
                &gt; MOUNTED_REPOS={projects.length} · ACTIVE_DAEMONS=
                {Math.max(activeRunsCount, runningSessions.length)} · PROVIDERS={providersCount} ·
                X11={desktopStatus?.status === "running" ? desktopStatus.display : "STANDBY"}
              </p>
            </div>

            {/* Real Interactive Command Prompt */}
            <form
              onSubmit={handleSubmit}
              className="flex min-w-0 items-center gap-2 rounded-md border border-[var(--live-accent-border)] bg-background/80 px-3 py-2.5 focus-within:border-[var(--live-accent)]"
            >
              <span className="shrink-0 font-bold" style={{ color: "var(--live-accent)" }}>
                root@omni:~$
              </span>
              <input
                value={cmd}
                onChange={(e) => setCmd(e.target.value)}
                placeholder="输入工程名或指令 (new / desktop / runs / settings) 回车执行..."
                className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground/70 sm:text-xs"
              />
            </form>

            {/* Quick CLI Macros */}
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {[
                { label: "$ init --project", icon: FolderPlus, onClick: onNewProject, hi: true },
                {
                  label: `$ ps --live (${activeRunsCount})`,
                  icon: Activity,
                  onClick: onOpenRunningCenter
                },
                {
                  label:
                    desktopStatus?.status === "running"
                      ? `$ x11 --attach ${desktopStatus.display}`
                      : "$ x11 --boot",
                  icon: Monitor,
                  onClick: onOpenDesktop
                },
                { label: `$ keys (${providersCount})`, icon: KeyRound, onClick: onOpenProviders },
                { label: "$ sysctl --config", icon: Settings, onClick: onOpenSettings }
              ].map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.label}
                    type="button"
                    onClick={m.onClick}
                    className="inline-flex h-8 items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition-all hover:-translate-y-0.5"
                    style={
                      m.hi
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
                    <Icon className="size-3.5 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.section>

        {/* Split Process Directory + Live Telemetry Log */}
        <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <section className="min-w-0 overflow-hidden rounded-lg border border-border/85 bg-card/85 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border/75 px-3.5 py-2 text-[11px] text-muted-foreground">
              <span>$ ls -la /workspaces</span>
              <span>{filteredProjects.length} ENTRIES</span>
            </div>
            <div className="divide-y divide-border/50">
              {filteredProjects.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">[EMPTY DIRECTORY]</div>
              ) : (
                filteredProjects.map((project, idx) => (
                  <button
                    key={project.id}
                    type="button"
                    onClick={() => onOpenProject(project.id)}
                    className="group flex w-full min-w-0 items-center gap-3 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-accent/55"
                  >
                    <span className="shrink-0 text-[10px]" style={{ color: "var(--live-accent)" }}>
                      [{String(idx + 1).padStart(2, "0")}]
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-bold text-foreground">{project.name}</div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {project.displayPath}
                      </div>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-muted-foreground group-hover:text-foreground">
                      CD
                      <ChevronRight className="size-3" />
                    </span>
                  </button>
                ))
              )}
            </div>
          </section>

          <section className="min-w-0 overflow-hidden rounded-lg border border-border/85 bg-card/85 backdrop-blur-xl">
            <div className="flex items-center justify-between border-b border-border/75 px-3.5 py-2 text-[11px] text-muted-foreground">
              <span>$ tail -f /var/log/sessions</span>
              <span>{recentSessions.length} LINES</span>
            </div>
            <div className="divide-y divide-border/50">
              {recentSessions.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">[NO SESSION LOGS]</div>
              ) : (
                recentSessions.map((item) => (
                  <button
                    key={item.sessionId}
                    type="button"
                    onClick={() => onOpenSession(item)}
                    className="flex w-full min-w-0 items-center gap-2.5 px-3.5 py-2.5 text-left text-xs transition-colors hover:bg-accent/55"
                  >
                    <span
                      className="shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-bold"
                      style={{
                        backgroundColor: "var(--live-accent-soft)",
                        color: "var(--live-accent)"
                      }}
                    >
                      {item.status === "running" ? "RUN" : "OK"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium text-foreground">
                        {item.sessionTitle || "UNTITLED"}
                      </div>
                      <div className="truncate text-[10px] text-muted-foreground">
                        {item.projectName} · {clientName(item.clientType)}
                      </div>
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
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
