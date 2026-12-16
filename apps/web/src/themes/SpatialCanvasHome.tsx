import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Cpu,
  FolderPlus,
  HardDrive,
  MemoryStick,
  Monitor,
  Search,
  Sparkles
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Spatial Computing Window Canvas ("canvas-spatial")
 * Used by "apple-vision", "nordic-frost", & "rainy-lo-fi".
 * VisionOS-inspired floating translucent glass panes with specular white edge
 * refraction, spatial telemetry orbs, and layered window cards.
 */
export function SpatialCanvasHome({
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
    () =>
      projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  const recentSessions = useMemo(() => sessions.slice(0, 6), [sessions]);

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 pb-28 pt-7 sm:px-8 sm:pt-11">
      <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-6">
        {/* Top Floating Spatial Pill Search */}
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: KOKONUT_EASE }}
          className="mx-auto flex w-full max-w-2xl flex-col items-center gap-3 text-center"
        >
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-card/65 px-3 py-1 font-mono text-[10.5px] text-muted-foreground shadow-sm backdrop-blur-2xl">
            <Sparkles className="size-3" style={{ color: "var(--live-accent)" }} />
            <span>SPATIAL WINDOW CANVAS</span>
          </span>
          <h1 className="studio-display text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {greeting}
          </h1>
          <label className="mt-1 flex h-12 w-full items-center gap-3 rounded-full border border-white/35 bg-card/70 px-5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.35)] backdrop-blur-2xl focus-within:border-[var(--live-accent)]">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="空间检索工程浮窗或对话..."
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/75 sm:text-sm"
            />
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-primary px-3 text-xs font-medium text-primary-foreground shadow-sm transition-transform hover:scale-105"
            >
              <FolderPlus className="size-3.5" />
              <span className="hidden sm:inline">新建</span>
            </button>
          </label>
        </motion.div>

        {/* Floating Spatial Glass Window Panes */}
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Primary Spatial Project Pane */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, delay: 0.06, ease: KOKONUT_EASE }}
            className="min-w-0 max-w-full rounded-[2rem] border border-white/30 bg-card/65 p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_28px_70px_-26px_rgba(0,0,0,0.42)] backdrop-blur-2xl sm:p-6 lg:col-span-7"
          >
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="flex gap-1.5">
                  <span className="size-2.5 rounded-full bg-foreground/20" />
                  <span className="size-2.5 rounded-full bg-foreground/20" />
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: "var(--live-accent)" }}
                  />
                </span>
                <span className="text-xs font-semibold text-foreground">空间工程浮窗</span>
              </div>
              <span className="font-mono text-[11px] text-muted-foreground">
                {filteredProjects.length} WINDOWS
              </span>
            </div>

            <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
              {filteredProjects.map((project) => (
                <motion.button
                  key={project.id}
                  type="button"
                  whileHover={{ y: -4, scale: 1.015 }}
                  whileTap={{ scale: 0.98 }}
                  onClick={() => onOpenProject(project.id)}
                  className="group flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-white/25 bg-background/45 p-4 text-left shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] backdrop-blur-xl transition-colors hover:border-[var(--live-accent-border)] hover:bg-background/65"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {project.name}
                    </span>
                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <span className="truncate font-mono text-[10.5px] text-muted-foreground">
                    {project.displayPath}
                  </span>
                </motion.button>
              ))}
            </div>
          </motion.section>

          {/* Secondary Spatial Telemetry & Conversations Pane */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.48, delay: 0.12, ease: KOKONUT_EASE }}
            className="flex min-w-0 max-w-full flex-col gap-4 rounded-[2rem] border border-white/30 bg-card/65 p-5 shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_28px_70px_-26px_rgba(0,0,0,0.42)] backdrop-blur-2xl sm:p-6 lg:col-span-5"
          >
            {/* Telemetry Glass Pills */}
            <div className="grid grid-cols-3 gap-2">
              {[
                { label: "CPU", val: host ? `${Math.round(host.cpu.usage)}%` : "—", icon: Cpu },
                {
                  label: "MEM",
                  val: host ? `${Math.round(host.memory.usage)}%` : "—",
                  icon: MemoryStick
                },
                {
                  label: "DISK",
                  val: host ? `${Math.round(host.storage.usage)}%` : "—",
                  icon: HardDrive
                }
              ].map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="flex flex-col items-center gap-1 rounded-2xl border border-white/20 bg-background/45 py-2.5 text-center backdrop-blur-md"
                  >
                    <Icon className="size-3.5" style={{ color: "var(--live-accent)" }} />
                    <span className="font-mono text-sm font-bold text-foreground">{stat.val}</span>
                    <span className="font-mono text-[9.5px] text-muted-foreground">
                      {stat.label}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-background/50 px-3 text-xs font-medium text-foreground backdrop-blur-md transition-colors hover:bg-background/75"
              >
                <Activity className="size-3.5" style={{ color: "var(--live-accent)" }} />
                <span>运行 ({Math.max(activeRunsCount, runningSessions.length)})</span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="inline-flex h-10 items-center justify-center gap-1.5 rounded-2xl border border-white/25 bg-background/50 px-3 text-xs font-medium text-foreground backdrop-blur-md transition-colors hover:bg-background/75"
              >
                <Monitor className="size-3.5" style={{ color: "var(--live-accent)" }} />
                <span className="truncate">
                  {desktopStatus?.status === "running" ? desktopStatus.display : "虚拟桌面"}
                </span>
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-medium text-muted-foreground">最近空间会话</div>
              {recentSessions.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-border/70 p-6 text-center text-xs text-muted-foreground">
                  暂无最近对话
                </div>
              ) : (
                <div className="space-y-1.5">
                  {recentSessions.map((item) => (
                    <button
                      key={item.sessionId}
                      type="button"
                      onClick={() => onOpenSession(item)}
                      className="flex w-full min-w-0 items-center gap-2.5 rounded-2xl border border-white/20 bg-background/45 p-2.5 text-left transition-colors hover:border-[var(--live-accent-border)] hover:bg-background/70"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-[var(--live-accent-soft)] text-[var(--live-accent)]">
                        <SessionIcon session={item} className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-foreground">
                          {item.sessionTitle || "未命名对话"}
                        </div>
                        <div className="truncate text-[10.5px] text-muted-foreground">
                          {item.projectName} · {clientName(item.clientType)}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                        {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </motion.section>
        </div>
      </div>
    </div>
  );
}
