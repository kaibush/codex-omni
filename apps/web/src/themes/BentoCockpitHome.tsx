import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  FolderPlus,
  KeyRound,
  Monitor,
  Play,
  Settings,
  Zap
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import { BorderBeam, KOKONUT_EASE, SpotlightCard } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

function RingGauge({
  label,
  percent,
  color
}: {
  label: string;
  percent: number;
  color: string;
}) {
  const safe = Math.max(0, Math.min(100, Math.round(percent)));
  const r = 24;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - safe / 100);
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative grid size-16 place-items-center">
        <svg className="size-16 -rotate-90" viewBox="0 0 60 60">
          <circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke="currentColor"
            strokeWidth="4.5"
            className="text-muted/70"
          />
          <motion.circle
            cx="30"
            cy="30"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            initial={{ strokeDashoffset: circumference }}
            animate={{ strokeDashoffset: offset }}
            transition={{ duration: 0.9, ease: KOKONUT_EASE }}
          />
        </svg>
        <span className="absolute font-mono text-xs font-semibold text-foreground">{safe}%</span>
      </div>
      <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

/**
 * Right-Rail Cockpit ("bento") bespoke Home view:
 * Asymmetric kinetic Bento Mosaic with BorderBeam featured session card,
 * animated SVG circular telemetry rings, and violet spotlight project tiles.
 */
export function BentoCockpitHome({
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
  const heroSession = runningSessions[0] ?? sessions[0];

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-6 sm:px-8 sm:py-8">
      <div className="mx-auto grid w-full min-w-0 max-w-5xl grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Featured Hero Session Card with Animated BorderBeam (col-span-7) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: KOKONUT_EASE }}
          className="relative flex min-w-0 max-w-full flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card p-5 sm:p-6 lg:col-span-7"
        >
          <BorderBeam duration={8} />
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-2.5 py-0.5 font-mono text-[10.5px] font-medium text-[var(--live-accent)]">
              <Zap className="size-3" />
              <span>RIGHT-RAIL COCKPIT</span>
            </div>
            <h1 className="studio-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {greeting}
            </h1>
            <p className="text-xs leading-relaxed text-muted-foreground">
              主工作舞台居左全幅展开，工程与会话控制塔收纳于右侧，专注编写与审查。
            </p>
          </div>

          {heroSession ? (
            <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border border-border/75 bg-background/70 p-3.5">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[var(--live-accent-soft)] text-[var(--live-accent)]">
                  <SessionIcon session={heroSession} className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-foreground">
                    {heroSession.sessionTitle || "最近对话"}
                  </div>
                  <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                    {heroSession.projectName} · {clientName(heroSession.clientType)} ·{" "}
                    {formatCompactDateTime(heroSession.endedAt ?? heroSession.startedAt)}
                  </div>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-8 shrink-0 rounded-lg px-3 text-xs"
                onClick={() => onOpenSession(heroSession)}
              >
                <Play className="size-3" />
                继续
              </Button>
            </div>
          ) : (
            <div className="mt-6 flex items-center gap-2">
              <Button type="button" size="sm" className="h-9 rounded-lg px-4 text-xs" onClick={onNewProject}>
                <FolderPlus className="size-3.5" />
                新建工程
              </Button>
            </div>
          )}
        </motion.section>

        {/* Animated Circular SVG Ring Telemetry Bento Card (col-span-5) */}
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.08, ease: KOKONUT_EASE }}
          className="flex min-w-0 max-w-full flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 lg:col-span-5"
        >
          <div className="flex min-w-0 items-center justify-between gap-2">
            <span className="shrink-0 text-xs font-semibold text-muted-foreground">宿主机实时环表</span>
            <span className="min-w-0 truncate font-mono text-[10px] text-muted-foreground">
              {host?.hostname ?? "LOCALHOST"}
            </span>
          </div>
          <div className="flex items-center justify-around gap-2 py-2">
            <RingGauge label="CPU" percent={host?.cpu.usage ?? 0} color="var(--live-accent)" />
            <RingGauge label="MEM" percent={host?.memory.usage ?? 0} color="#38bdf8" />
            <RingGauge
              label="DISK"
              percent={host?.storage.usage ?? 0}
              color={(host?.storage.usage ?? 0) >= 85 ? "#f43f5e" : "#10b981"}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: `运行中心 (${activeRunsCount})`, icon: Activity, onClick: onOpenRunningCenter },
              {
                label: desktopStatus?.status === "running" ? `桌面 ${desktopStatus.display}` : "虚拟桌面",
                icon: Monitor,
                onClick: onOpenDesktop
              },
              { label: `供应商 (${providersCount})`, icon: KeyRound, onClick: onOpenProviders },
              { label: "系统设置", icon: Settings, onClick: onOpenSettings }
            ].map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.label}
                  type="button"
                  onClick={action.onClick}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border/70 bg-background/60 px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
                >
                  <Icon className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
                  <span className="truncate">{action.label}</span>
                </button>
              );
            })}
          </div>
        </motion.section>

        {/* Bottom Full-Width Kinetic Project Mosaic (col-span-12) */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, delay: 0.14, ease: KOKONUT_EASE }}
          className="min-w-0 max-w-full rounded-2xl border border-border/80 bg-card p-5 lg:col-span-12"
        >
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-muted-foreground">
              工程矩阵 · {projects.length}
            </h2>
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1 text-xs font-medium transition-opacity hover:opacity-80"
              style={{ color: "var(--live-accent)" }}
            >
              <FolderPlus className="size-3.5" />
              添加工程
            </button>
          </div>
          <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {projects.slice(0, 9).map((project) => (
              <SpotlightCard
                key={project.id}
                className="min-w-0 rounded-xl border border-border/75 bg-background/60 transition-all hover:-translate-y-0.5 hover:border-[var(--live-accent-border)]"
              >
                <button
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="group flex w-full flex-col gap-1 p-3.5 text-left"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-semibold text-foreground">
                      {project.name}
                    </span>
                    <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </div>
                  <span className="truncate font-mono text-[10.5px] text-muted-foreground">
                    {project.displayPath}
                  </span>
                </button>
              </SpotlightCard>
            ))}
          </div>
        </motion.section>
      </div>
    </div>
  );
}
