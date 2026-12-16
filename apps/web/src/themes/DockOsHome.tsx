import { useEffect, useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import { ArrowUpRight, FolderPlus, Search, Sparkles, X } from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

const APP_GRADIENTS = [
  "linear-gradient(135deg, #ec4899 0%, #8b5cf6 100%)",
  "linear-gradient(135deg, #06b6d4 0%, #3b82f6 100%)",
  "linear-gradient(135deg, #f97316 0%, #ef4444 100%)",
  "linear-gradient(135deg, #10b981 0%, #0ea5e9 100%)",
  "linear-gradient(135deg, #a855f7 0%, #6366f1 100%)",
  "linear-gradient(135deg, #f59e0b 0%, #ec4899 100%)"
] as const;

function appMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "OM";
  const parts = clean.split(/[-_\s/]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function useLiveClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const time = new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(now);
  const date = new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long"
  }).format(now);
  return { time, date };
}

/**
 * Floating Dock OS ("dock") bespoke Home view:
 * Live OS wallpaper clock, Spotlight search capsule, squircle 3D glass app-icon grid,
 * and translucent notification-center style recent sessions stack.
 */
export function DockOsHome({
  greeting,
  projects,
  projectsPending,
  sessions,
  runningSessions,
  host,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const { time, date } = useLiveClock();
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const filteredProjects = useMemo(
    () => projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  const filteredSessions = useMemo(
    () =>
      sessions
        .filter((s) =>
          q ? `${s.sessionTitle} ${s.projectName}`.toLowerCase().includes(q) : true
        )
        .slice(0, 5),
    [q, sessions]
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-4 pb-28 pt-8 sm:px-8 sm:pt-12">
      <div className="mx-auto flex w-full min-w-0 max-w-4xl flex-col items-center gap-7">
        {/* Live OS Clock & Status Hero */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: KOKONUT_EASE }}
          className="flex max-w-full flex-col items-center text-center"
        >
          <div className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-0.5 rounded-full border border-white/20 bg-card/60 px-3 py-1 font-mono text-[11px] text-muted-foreground shadow-sm backdrop-blur-xl">
            <Sparkles className="size-3" style={{ color: "var(--live-accent)" }} />
            <span>{date}</span>
            {host ? (
              <>
                <span>·</span>
                <span>CPU {Math.round(host.cpu.usage)}%</span>
                <span>·</span>
                <span>MEM {Math.round(host.memory.usage)}%</span>
              </>
            ) : null}
          </div>
          <div className="studio-display mt-3 text-6xl font-semibold tracking-tight text-foreground sm:text-7xl">
            {time}
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {greeting}
            {runningSessions.length > 0 ? ` · ${runningSessions.length} 个任务后台推进中` : ""}
          </p>
        </motion.div>

        {/* Centered Frosted Spotlight Capsule */}
        <motion.label
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.42, delay: 0.06, ease: KOKONUT_EASE }}
          className="flex h-12 w-full max-w-xl items-center gap-3 rounded-2xl border border-white/25 bg-card/75 px-4 shadow-[0_20px_50px_-20px_rgba(15,23,42,0.35)] backdrop-blur-2xl transition-all focus-within:border-[var(--live-accent)] focus-within:ring-2 focus-within:ring-[var(--live-accent-soft)]"
        >
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Spotlight · 检索工程图标或最近对话…"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/75 sm:text-sm"
          />
          {query ? (
            <button
              type="button"
              aria-label="清空搜索"
              onClick={() => setQuery("")}
              className="grid size-6 place-items-center rounded-full text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </motion.label>

        {/* Squircle 3D App Icon Launcher Grid */}
        <motion.section
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, delay: 0.1, ease: KOKONUT_EASE }}
          className="w-full rounded-3xl border border-white/20 bg-card/65 p-5 shadow-xl backdrop-blur-2xl sm:p-6"
        >
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs font-semibold tracking-wide text-muted-foreground">
              工程应用启动台
            </span>
            <span className="font-mono text-[11px] text-muted-foreground">
              {filteredProjects.length} APPS
            </span>
          </div>

          {projectsPending ? (
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="mx-auto size-16 animate-pulse rounded-2xl bg-muted/50" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 md:grid-cols-6">
              {filteredProjects.map((project, index) => (
                <motion.button
                  key={project.id}
                  type="button"
                  whileHover={{ y: -5, scale: 1.05 }}
                  whileTap={{ scale: 0.96 }}
                  transition={{ type: "spring", stiffness: 420, damping: 22 }}
                  onClick={() => onOpenProject(project.id)}
                  className="group flex flex-col items-center gap-2 text-center"
                >
                  <span
                    className="grid size-14 place-items-center rounded-[18px] text-sm font-bold tracking-tight text-white shadow-[0_14px_30px_-10px_rgba(0,0,0,0.45)] ring-1 ring-white/30"
                    style={{ background: APP_GRADIENTS[index % APP_GRADIENTS.length] }}
                  >
                    {appMonogram(project.name)}
                  </span>
                  <span className="w-full truncate text-[11px] font-medium text-foreground/90">
                    {project.name}
                  </span>
                </motion.button>
              ))}

              <motion.button
                type="button"
                whileHover={{ y: -4, scale: 1.04 }}
                whileTap={{ scale: 0.96 }}
                onClick={onNewProject}
                className="group flex flex-col items-center gap-2 text-center"
              >
                <span className="grid size-14 place-items-center rounded-[18px] border border-dashed border-border/90 bg-background/45 text-muted-foreground transition-colors group-hover:border-[var(--live-accent)] group-hover:text-foreground">
                  <FolderPlus className="size-5" />
                </span>
                <span className="w-full truncate text-[11px] font-medium text-muted-foreground">
                  新建工程
                </span>
              </motion.button>
            </div>
          )}
        </motion.section>

        {/* Translucent Recent Activity Stack */}
        {filteredSessions.length > 0 ? (
          <motion.section
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.16, ease: KOKONUT_EASE }}
            className="w-full space-y-2"
          >
            <div className="px-1 text-xs font-medium text-muted-foreground">最近会话卡片</div>
            <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
              {filteredSessions.map((item) => (
                <button
                  key={item.sessionId}
                  type="button"
                  onClick={() => onOpenSession(item)}
                  className="group flex min-w-0 w-full items-center gap-3 rounded-2xl border border-white/20 bg-card/70 p-3 text-left shadow-md backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-[var(--live-accent-border)]"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-background/60">
                    <SessionIcon session={item} className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-foreground">
                      {item.sessionTitle || "未命名对话"}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span className="truncate">{item.projectName}</span>
                      <span>·</span>
                      <span className="font-mono text-[10px]">{clientName(item.clientType)}</span>
                      <span className="ml-auto font-mono text-[10px]">
                        {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                      </span>
                    </div>
                  </div>
                  <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          </motion.section>
        ) : null}
      </div>
    </div>
  );
}
