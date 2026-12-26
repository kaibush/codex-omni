import { useMemo, useState } from "react";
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
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { formatCompactDateTime } from "@/lib/utils";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * Flagship Theme #32 ("kyoto-editorial") bespoke Home view:
 * Museum Japanese architectural monograph & Monocle editorial broadsheet:
 * double print rules, vermilion hanko seal stamp, vertical-rl CJK colophon,
 * generous cotton-paper negative space, and serif typographic hierarchy.
 */
export function KyotoEditorialHome({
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

  const today = useMemo(
    () =>
      new Date().toLocaleDateString("zh-CN", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }),
    []
  );

  return (
    <div className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-x-none px-5 py-7 sm:px-10 sm:py-10">
      <div className="mx-auto flex w-full min-w-0 max-w-[68rem] flex-col gap-8">
        {/* Double-Ruled Editorial Broadsheet Masthead */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b-[3px] border-double border-border pb-3.5 text-xs text-muted-foreground">
          <div className="flex items-center gap-3">
            {/* Vermilion Hanko Seal Stamp */}
            <span
              className="inline-flex items-center justify-center rounded-[2px] border px-1.5 py-0.5 font-serif text-[11px] font-bold tracking-widest"
              style={{
                borderColor: "var(--live-accent)",
                color: "var(--live-accent)",
                backgroundColor: "var(--live-accent-soft)"
              }}
            >
              {liveTotal > 0 ? "稼働" : "静思"}
            </span>
            <span className="font-mono text-[10.5px] tracking-[0.2em] uppercase">
              CODEX OMNI · ARCHIVE EDITION
            </span>
          </div>
          <div className="flex items-center gap-4 font-mono text-[10.5px] tabular-nums">
            <span>{today}</span>
            <span className="hidden sm:inline">
              {projects.length} 工程 · {sessions.length} 篇记录
            </span>
            {onOpenPalette ? (
              <button
                type="button"
                onClick={onOpenPalette}
                className="inline-flex items-center gap-1 border-b border-transparent pb-0.5 text-foreground transition-colors hover:border-[var(--live-accent)] hover:text-[var(--live-accent)]"
              >
                <Command className="size-3" />
                <span>索引 ⌘K</span>
              </button>
            ) : null}
          </div>
        </header>

        {/* Exhibition Hero + Vertical Margin Colophon */}
        <motion.section
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
          className="relative flex flex-col justify-between gap-6 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1 space-y-4">
            <p className="font-mono text-[10.5px] tracking-[0.22em] text-muted-foreground uppercase">
              NO. {String(sessions.length).padStart(3, "0")} // STUDIO MONOGRAPH
            </p>
            <h1 className="studio-display text-[2.15rem] leading-[1.15] font-semibold tracking-[-0.02em] text-foreground sm:text-[3.1rem]">
              {greeting}
            </h1>
            <p className="max-w-xl text-sm leading-[1.8] text-muted-foreground">
              以书册般克制的秩序展开代码与长篇推理。从下方目录切入工程空间，或续写未竟的会话章节。
            </p>

            {/* Understated Hairline Search Line + Vermilion Seal CTA */}
            <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-end">
              <div className="flex min-w-0 flex-1 items-center gap-2 border-b border-border pb-2 transition-colors focus-within:border-[var(--live-accent)]">
                <Search className="size-4 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="检索工程名称、路径或往期对话章节…"
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/65"
                />
                {query ? (
                  <button
                    type="button"
                    aria-label="清空检索"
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
                className="inline-flex h-9 shrink-0 items-center justify-center gap-2 rounded-[3px] px-4 text-xs font-medium transition-opacity hover:opacity-90"
                style={{
                  backgroundColor: "var(--live-accent)",
                  color: "var(--live-accent-fg, #ffffff)"
                }}
              >
                <FolderPlus className="size-3.5" />
                <span>收录新工程</span>
              </button>
            </div>
          </div>

          {/* Vertical CJK Editorial Margin Stamp (Desktop) */}
          <div
            aria-hidden="true"
            className="hidden shrink-0 select-none border-l border-border/80 pl-4 font-serif text-xs tracking-[0.45em] text-muted-foreground/80 lg:block"
            style={{ writingMode: "vertical-rl" }}
          >
            工程目錄與對話卷宗
          </div>
        </motion.section>

        {/* Active Live Runs Editorial Bookmark */}
        {runningSessions.length > 0 ? (
          <section
            className="border-y border-border bg-card/85 px-4 py-3.5"
            style={{ borderLeft: "3px solid var(--live-accent)" }}
          >
            <div className="mb-2.5 flex items-center justify-between text-xs">
              <span
                className="inline-flex items-center gap-2 font-medium"
                style={{ color: "var(--live-accent)" }}
              >
                <span
                  className="omni-pulse-dot size-1.5 rounded-full"
                  style={{ backgroundColor: "var(--live-accent)" }}
                />
                正在进行中的章节 ({runningSessions.length})
              </span>
              {onOpenRunningCenter ? (
                <button
                  type="button"
                  onClick={onOpenRunningCenter}
                  className="font-mono text-[11px] text-muted-foreground hover:text-foreground"
                >
                  运行中心 →
                </button>
              ) : null}
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {runningSessions.slice(0, 3).map((session) => (
                <button
                  key={session.sessionId}
                  type="button"
                  onClick={() => onOpenSession(session)}
                  className="group flex min-w-0 items-center gap-2.5 rounded-[3px] border border-border/80 bg-background px-3 py-2 text-left transition-colors hover:border-[var(--live-accent-border)]"
                >
                  <SessionIcon session={session} className="size-3.5 shrink-0" labelled />
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-foreground">
                    {session.sessionTitle}
                  </span>
                  <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground group-hover:text-[var(--live-accent)]" />
                </button>
              ))}
            </div>
          </section>
        ) : null}

        {/* Dual Book-Ruled Exhibition Columns */}
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-0">
          {/* Left Column: Project Index */}
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-5 lg:border-r lg:border-border/80 lg:pr-8">
            <div className="flex items-baseline justify-between border-b border-border pb-2">
              <h2 className="studio-display text-base font-semibold text-foreground">工程书架</h2>
              <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                {filteredProjects.length} 册
              </span>
            </div>

            {projectsPending ? (
              <p className="py-6 text-xs text-muted-foreground">正在整理书目…</p>
            ) : filteredProjects.length === 0 ? (
              <p className="py-6 text-xs text-muted-foreground">暂无匹配工程</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {filteredProjects.map((project, idx) => (
                  <li key={project.id}>
                    <button
                      type="button"
                      onClick={() => onOpenProject(project.id)}
                      className="group flex w-full min-w-0 items-baseline gap-3.5 py-3 text-left transition-colors hover:text-[var(--live-accent)]"
                    >
                      <span className="w-5 shrink-0 font-mono text-[10.5px] text-muted-foreground/80 tabular-nums">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-[14px] font-medium text-foreground group-hover:text-[var(--live-accent)]">
                          <span className="truncate">{project.name}</span>
                          {project.pinnedAt ? (
                            <span
                              className="size-1.5 shrink-0 rounded-full"
                              style={{ backgroundColor: "var(--live-accent)" }}
                            />
                          ) : null}
                        </span>
                        <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                          {project.displayPath}
                        </span>
                      </span>
                      <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground/50 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--live-accent)]" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Quiet Colophon Utilities */}
            <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-4 text-xs">
              <button
                type="button"
                onClick={onOpenRunningCenter}
                className="flex items-center justify-between py-1 text-muted-foreground hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Activity className="size-3.5" /> 运行中心
                </span>
                <span className="font-mono text-[11px] tabular-nums">{liveTotal}</span>
              </button>
              <button
                type="button"
                onClick={onOpenProviders}
                className="flex items-center justify-between py-1 text-muted-foreground hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <KeyRound className="size-3.5" /> 供应商
                </span>
                <span className="font-mono text-[11px] tabular-nums">{providersCount}</span>
              </button>
              <button
                type="button"
                onClick={onOpenDesktop}
                className="flex items-center justify-between py-1 text-muted-foreground hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Monitor className="size-3.5" /> 虚拟桌面
                </span>
                <span className="font-mono text-[10.5px]">
                  {desktopStatus?.status === "running" ? desktopStatus.display : "按需"}
                </span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                className="flex items-center justify-between py-1 text-muted-foreground hover:text-foreground"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Settings className="size-3.5" /> 系统设置
                </span>
                <span className="font-mono text-[10.5px]">
                  {host?.app.version ? `v${host.app.version}` : "SYS"}
                </span>
              </button>
            </div>
          </div>

          {/* Right Column: Editorial Session Chronology */}
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-7 lg:pl-8">
            <div className="flex items-baseline justify-between border-b border-border pb-2">
              <h2 className="studio-display text-base font-semibold text-foreground">近期对话卷宗</h2>
              <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                {filteredSessions.length} 篇
              </span>
            </div>

            {filteredSessions.length === 0 ? (
              <p className="py-10 text-center text-xs text-muted-foreground">暂无近期对话记录</p>
            ) : (
              <ul className="divide-y divide-border/70">
                {filteredSessions.map((session) => (
                  <li key={session.sessionId}>
                    <button
                      type="button"
                      onClick={() => onOpenSession(session)}
                      className="group flex w-full min-w-0 items-start gap-3.5 py-3.5 text-left transition-colors hover:bg-card/80 sm:px-2"
                    >
                      <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[2px] border border-border/80 bg-card">
                        <SessionIcon session={session} className="size-3.5" labelled />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="studio-display block truncate text-[15px] font-medium text-foreground group-hover:text-[var(--live-accent)]">
                          {session.sessionTitle}
                        </span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-muted-foreground">
                          <span className="text-foreground/75">{session.projectName}</span>
                          {session.providerName ? <span>· {session.providerName}</span> : null}
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                        {session.status === "running" ? (
                          <span style={{ color: "var(--live-accent)" }}>进行中</span>
                        ) : null}
                        <span>{formatCompactDateTime(session.startedAt)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
