import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import { motion } from "motion/react";
import {
  ArrowRight,
  BookOpen,
  FolderPlus,
  Monitor,
  Search,
  Settings,
  X
} from "lucide-react";
import { KOKONUT_EASE } from "@/components/ui/motion-primitives";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Zen Paper ("zen") bespoke Home view:
 * Serene single-column editorial reading desk with serif typography,
 * quiet chronological journal list, and warm bookmark project shelf.
 */
export function ZenPaperHome({
  greeting,
  projects,
  projectsPending,
  sessions,
  runningSessions,
  desktopStatus,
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
        .slice(0, 8),
    [q, sessions]
  );

  const filteredProjects = useMemo(
    () => projects.filter((p) => (q ? `${p.name} ${p.displayPath}`.toLowerCase().includes(q) : true)),
    [projects, q]
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-5 py-10 sm:px-10 sm:py-14">
      <div className="mx-auto flex w-full min-w-0 max-w-[44rem] flex-col gap-10">
        {/* Editorial Serif Header */}
        <motion.header
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, ease: KOKONUT_EASE }}
          className="min-w-0 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px]">
              <BookOpen className="size-3.5" style={{ color: "var(--live-accent)" }} />
              <span>静谧纸墨 · 专注工作台</span>
            </span>
            <div className="flex items-center gap-3">
              {onOpenDesktop ? (
                <button
                  type="button"
                  onClick={onOpenDesktop}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Monitor className="size-3.5" />
                  <span>{desktopStatus?.status === "running" ? "桌面运行中" : "虚拟桌面"}</span>
                </button>
              ) : null}
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Settings className="size-3.5" />
                  <span>设置</span>
                </button>
              ) : null}
            </div>
          </div>

          <h1 className="studio-display text-3xl font-semibold leading-snug text-foreground sm:text-4xl">
            {greeting}
          </h1>

          {runningSessions.length > 0 ? (
            <p className="text-xs text-muted-foreground">
              当前有 <span style={{ color: "var(--live-accent)" }}>{runningSessions.length}</span>{" "}
              条对话正在后台推进中，点击下方条目即可继续阅读。
            </p>
          ) : null}

          {/* Minimalist Underline Search */}
          <label className="flex items-center gap-2.5 border-b border-border pb-2.5 pt-2 transition-colors focus-within:border-[var(--live-accent)]">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="检索最近对话或工程书签…"
              className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground/70 sm:text-sm"
            />
            {query ? (
              <button
                type="button"
                aria-label="清空"
                onClick={() => setQuery("")}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </label>
        </motion.header>

        {/* Project Bookmarks Shelf */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.08, ease: KOKONUT_EASE }}
          className="space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-medium tracking-wide text-muted-foreground">工程书签</h2>
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1 text-xs transition-colors hover:opacity-80"
              style={{ color: "var(--live-accent)" }}
            >
              <FolderPlus className="size-3.5" />
              <span>新建工程</span>
            </button>
          </div>
          {projectsPending ? (
            <div className="flex gap-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-9 w-28 animate-pulse rounded-lg bg-muted/60" />
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {filteredProjects.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => onOpenProject(project.id)}
                  className="group inline-flex items-center gap-2 rounded-lg border border-border/80 bg-card px-3.5 py-2 text-xs font-medium text-foreground transition-all hover:border-[var(--live-accent-border)] hover:bg-accent/50"
                >
                  <span>{project.name}</span>
                  <ArrowRight className="size-3 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:opacity-100" />
                </button>
              ))}
            </div>
          )}
        </motion.section>

        {/* Quiet Chronological Reading List */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.14, ease: KOKONUT_EASE }}
          className="space-y-2"
        >
          <h2 className="text-xs font-medium tracking-wide text-muted-foreground">最近记录</h2>
          {filteredSessions.length === 0 ? (
            <p className="py-8 text-sm text-muted-foreground">
              此刻安静无事，从上方选择一个工程开启新篇章。
            </p>
          ) : (
            <div className="divide-y divide-border/65 border-t border-border/65">
              {filteredSessions.map((item) => (
                <button
                  key={item.sessionId}
                  type="button"
                  onClick={() => onOpenSession(item)}
                  className="group flex w-full items-baseline justify-between gap-4 py-3.5 text-left transition-colors hover:bg-accent/25"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      {item.status === "running" ? (
                        <span
                          className="size-1.5 shrink-0 animate-pulse rounded-full"
                          style={{ backgroundColor: "var(--live-accent)" }}
                        />
                      ) : null}
                      <span className="studio-display truncate text-[15px] font-medium text-foreground group-hover:underline group-hover:decoration-[var(--live-accent)] group-hover:underline-offset-4">
                        {item.sessionTitle || "无题对话"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span>{item.projectName}</span>
                      <span>·</span>
                      <span className="font-mono text-[11px]">{clientName(item.clientType)}</span>
                    </div>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {formatCompactDateTime(item.endedAt ?? item.startedAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </motion.section>
      </div>
    </div>
  );
}
