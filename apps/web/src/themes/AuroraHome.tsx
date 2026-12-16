import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  Activity,
  ArrowUpRight,
  Command,
  Cpu,
  FolderPlus,
  HardDrive,
  KeyRound,
  MemoryStick,
  Monitor,
  Search,
  Settings,
  Sparkles,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import { KOKONUT_EASE, SpotlightCard } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import { recentRunStatusLabel } from "@/features/workspace/RecentSessionsSwitcher";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Spatial Glass ("aurora") bespoke Home view:
 * Floating frosted-glass Hero Command Capsule + 2-column Bento Deck + Ambient Telemetry Pill.
 */
export function AuroraHome({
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
  const q = query.trim().toLowerCase();

  const filteredSessions = useMemo(
    () =>
      sessions
        .filter((s) =>
          q
            ? `${s.sessionTitle} ${s.projectName} ${s.providerName ?? ""}`.toLowerCase().includes(q)
            : true
        )
        .slice(0, 6),
    [q, sessions]
  );

  const filteredProjects = useMemo(
    () =>
      projects
        .filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true))
        .slice(0, 8),
    [projects, q]
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 py-6 sm:px-8 sm:py-9">
      <div className="mx-auto flex w-full min-w-0 max-w-5xl flex-col gap-5">
        {/* Floating Spatial Hero Capsule */}
        <motion.section
          initial={{ opacity: 0, y: 14, scale: 0.99 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.48, ease: KOKONUT_EASE }}
          className="relative min-w-0 max-w-full overflow-hidden rounded-3xl border border-border/80 bg-card/75 p-5 shadow-[0_24px_60px_-28px_rgba(14,165,233,0.32)] backdrop-blur-2xl sm:p-8"
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-16 size-64 rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle, color-mix(in oklab, var(--live-accent) 28%, transparent) 0%, transparent 70%)"
            }}
          />

          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border/70 bg-background/50 px-3 py-1 font-mono text-[11px] text-muted-foreground backdrop-blur-md">
                <Sparkles className="size-3 text-sky-500" />
                <span>SPATIAL GLASS WORKSPACE</span>
                {runningSessions.length > 0 ? (
                  <span className="ml-1 inline-flex items-center gap-1 text-emerald-500">
                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                    {runningSessions.length} 运行中
                  </span>
                ) : null}
              </div>
              <h1 className="studio-display text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                {greeting}
              </h1>
              <p className="max-w-xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
                悬浮玻璃工作台，实时连接宿主机工程、终端流与虚拟桌面。
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                className="h-9 rounded-full px-4 text-xs shadow-sm"
                onClick={onNewProject}
              >
                <FolderPlus className="size-3.5" />
                新建项目
              </Button>
              {onOpenPalette ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 rounded-full bg-background/55 px-3.5 text-xs backdrop-blur-md"
                  onClick={onOpenPalette}
                >
                  <Command className="size-3.5" />
                  快速跳转
                </Button>
              ) : null}
            </div>
          </div>

          {/* Glass Search + Quick Launch Dock */}
          <div className="relative mt-6 grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
            <label className="flex h-11 min-w-0 items-center gap-2.5 rounded-2xl border border-border/80 bg-background/60 px-3.5 backdrop-blur-md transition-all focus-within:border-sky-400/70 focus-within:ring-2 focus-within:ring-sky-400/20">
              <Search className="size-4 shrink-0 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="筛选项目或最近对话…"
                className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/75 sm:text-xs"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setQuery("")}
                  className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </label>

            <div className="grid min-w-0 grid-cols-4 gap-2">
              {[
                {
                  label: "运行中心",
                  meta: activeRunsCount ? `${activeRunsCount} 活跃` : "空闲",
                  icon: Activity,
                  onClick: onOpenRunningCenter
                },
                {
                  label: "虚拟桌面",
                  meta: desktopStatus?.status === "running" ? desktopStatus.display ?? "运行中" : "按需启动",
                  icon: Monitor,
                  onClick: onOpenDesktop
                },
                {
                  label: "供应商",
                  meta: `${providersCount} 配置`,
                  icon: KeyRound,
                  onClick: onOpenProviders
                },
                {
                  label: "设置",
                  meta: "工作台",
                  icon: Settings,
                  onClick: onOpenSettings
                }
              ].map((tile) => {
                const Icon = tile.icon;
                return (
                  <button
                    key={tile.label}
                    type="button"
                    aria-label={tile.label}
                    onClick={tile.onClick}
                    className="group flex h-11 min-w-0 items-center justify-center gap-2 rounded-2xl border border-border/75 bg-background/55 px-2 text-left backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-sky-400/50 hover:bg-background/80 hover:shadow-md xl:justify-start xl:px-3"
                  >
                    <Icon className="size-4 shrink-0 text-sky-600 transition-transform group-hover:scale-110 dark:text-sky-400" />
                    <span className="hidden min-w-0 flex-col xl:flex">
                      <span className="truncate text-[11px] font-medium text-foreground">
                        {tile.label}
                      </span>
                      <span className="truncate font-mono text-[10px] text-muted-foreground">
                        {tile.meta}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </motion.section>

        {/* Two-Column Floating Glass Bento Deck */}
        <div className="grid min-w-0 grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          {/* Left: Recent Conversations Glass Deck */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.08, ease: KOKONUT_EASE }}
            className="flex min-w-0 max-w-full flex-col gap-3 rounded-3xl border border-border/75 bg-card/70 p-4 backdrop-blur-2xl sm:p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                最近对话流
              </h2>
              <span className="font-mono text-[11px] text-muted-foreground">
                {filteredSessions.length} / {sessions.length}
              </span>
            </div>

            {filteredSessions.length === 0 ? (
              <div className="grid min-h-40 place-items-center rounded-2xl border border-dashed border-border/70 text-xs text-muted-foreground">
                {query ? "没有匹配的对话" : "还没有对话记录，从右侧选择一个项目开始"}
              </div>
            ) : (
              <div className="grid gap-2">
                {filteredSessions.map((item) => (
                  <SpotlightCard
                    key={item.sessionId}
                    className="rounded-2xl border border-border/70 bg-background/55 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-sky-400/50"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenSession(item)}
                      className="flex w-full items-start gap-3 p-3 text-left"
                    >
                      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-300">
                        <SessionIcon session={item} className="size-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium text-foreground">
                            {item.sessionTitle || "未命名对话"}
                          </span>
                          <span className="shrink-0 font-mono text-[10px] text-muted-foreground">
                            {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <span className="truncate">{item.projectName}</span>
                          <span>·</span>
                          <span className="font-mono text-[10px]">{clientName(item.clientType)}</span>
                          {item.status === "running" ? (
                            <span className="ml-auto inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-600 dark:text-emerald-300">
                              <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                              {recentRunStatusLabel[item.status]}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  </SpotlightCard>
                ))}
              </div>
            )}
          </motion.section>

          {/* Right: Project Spaces Glass Grid + Host Telemetry */}
          <motion.section
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.14, ease: KOKONUT_EASE }}
            className="flex min-w-0 max-w-full flex-col gap-4 rounded-3xl border border-border/75 bg-card/70 p-4 backdrop-blur-2xl sm:p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                工程空间
              </h2>
              <span className="font-mono text-[11px] text-muted-foreground">
                {projects.length} 个项目
              </span>
            </div>

            {projectsPending ? (
              <div className="grid grid-cols-2 gap-2.5">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/50" />
                ))}
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="grid min-h-36 place-items-center rounded-2xl border border-dashed border-border/70 text-xs text-muted-foreground">
                暂无工程，点击右上角「新建项目」
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredProjects.map((project) => (
                  <SpotlightCard
                    key={project.id}
                    className="rounded-2xl border border-border/70 bg-background/55 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-sky-400/50"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="group flex w-full flex-col gap-1.5 p-3 text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {project.name}
                        </span>
                        <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-sky-500" />
                      </div>
                      <span className="truncate font-mono text-[10px] text-muted-foreground">
                        {project.displayPath}
                      </span>
                    </button>
                  </SpotlightCard>
                ))}
              </div>
            )}

            {/* Ambient Host Telemetry Strip */}
            {host ? (
              <div className="mt-auto grid min-w-0 grid-cols-3 gap-1.5 rounded-2xl border border-border/70 bg-background/50 p-2.5 font-mono text-[11px] backdrop-blur-md">
                <div className="flex min-w-0 items-center gap-1">
                  <Cpu className="size-3.5 shrink-0 text-sky-500" />
                  <span className="truncate text-muted-foreground">CPU</span>
                  <span className="ml-auto shrink-0 font-semibold">{Math.round(host.cpu.usage)}%</span>
                </div>
                <div className="flex min-w-0 items-center gap-1">
                  <MemoryStick className="size-3.5 shrink-0 text-indigo-500" />
                  <span className="truncate text-muted-foreground">MEM</span>
                  <span className="ml-auto shrink-0 font-semibold">{Math.round(host.memory.usage)}%</span>
                </div>
                <div className="flex min-w-0 items-center gap-1">
                  <HardDrive className="size-3.5 shrink-0 text-teal-500" />
                  <span className="truncate text-muted-foreground">DSK</span>
                  <span className="ml-auto shrink-0 font-semibold">{Math.round(host.storage.usage)}%</span>
                </div>
              </div>
            ) : null}
          </motion.section>
        </div>
      </div>
    </div>
  );
}
