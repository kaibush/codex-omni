import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import {
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  FolderPlus,
  Search,
  Star,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { formatCompactDateTime } from "@/lib/utils";
import { useThemeActivity } from "./activity-signal";
import type { ThemeHomeViewProps } from "./home-types";

/**
 * 02 · 玄台 Monolith Lens (`monolith-lens`) Home Surface
 * Pure Zen Single-Focus Stage:
 * - ~70% calm breathing negative space
 * - One centered sculptural rounded Command Lens (`rounded-[30px]`) that smoothly
 *   spring-morphs open a Dynamic Island live status tray when AI is running
 * - Single centered row of rounded Workspace Pills + opt-in collapsible Recent Sessions drawer
 */
export function MonolithLensHome({
  greeting,
  projects,
  sessions,
  runningSessions,
  activeRunsCount,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const [search, setSearch] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activity = useThemeActivity();
  const query = search.trim().toLocaleLowerCase();

  const filteredProjects = useMemo(() => {
    if (!query) return projects;
    return projects.filter((p) =>
      [p.name, p.displayPath].filter(Boolean).join(" ").toLocaleLowerCase().includes(query)
    );
  }, [projects, query]);

  const filteredSessions = useMemo(() => {
    if (!query) return sessions;
    return sessions.filter((s) =>
      [s.sessionTitle, s.projectName, s.providerName, clientName(s.clientType)]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase()
        .includes(query)
    );
  }, [query, sessions]);

  const sessionCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.projectId, (map.get(s.projectId) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const liveTotal = Math.max(activeRunsCount, runningSessions.length);
  const showMorphTray = liveTotal > 0 || activity.phase !== "idle" || Boolean(query);
  const activeRun = runningSessions[0];
  const expandedDrawer = drawerOpen || Boolean(query);

  return (
    <section
      aria-label="玄台单焦点舞台"
      className="relative flex min-h-0 min-w-0 w-full max-w-full flex-1 flex-col items-center justify-center overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain px-4 pb-16 pt-8 sm:px-8"
    >
      <div className="mx-auto flex w-full max-w-[680px] flex-col items-center gap-6 text-center">
        {/* Whisper-Minimal Status Pill */}
        <span className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/85 px-3.5 py-1.5 font-mono text-[11px] tracking-[0.1em] text-muted-foreground backdrop-blur-md">
          <span
            aria-hidden="true"
            className={`size-2 rounded-full ${
              liveTotal > 0 || activity.phase !== "idle" ? "omni-pulse-dot" : ""
            }`}
            style={{
              backgroundColor:
                liveTotal > 0 || activity.phase !== "idle"
                  ? "var(--live-accent)"
                  : "var(--muted-foreground)"
            }}
          />
          <span>MONOLITH LENS · 纯粹单焦点</span>
        </span>

        {/* Monumental Balanced Headline */}
        <div className="space-y-2.5">
          <h1 className="studio-display text-[clamp(2rem,4.5vw,3.35rem)] leading-[1.1] font-semibold tracking-[-0.04em] text-foreground [text-wrap:balance]">
            {greeting}
          </h1>
          <p className="mx-auto max-w-[42ch] text-sm leading-relaxed text-muted-foreground">
            屏息留白，聚焦正中指令透镜；有实时任务运行时自动平滑展开状态托盘。
          </p>
        </div>

        {/* Sculptural Morphing Command Lens (Dynamic Island Physics) */}
        <div className="monolith-lens-shell w-full rounded-[30px] border border-border bg-card/92 p-2.5 shadow-[0_28px_70px_-26px_rgba(17,18,20,0.16)] backdrop-blur-xl transition-all duration-300">
          <form
            className="flex items-center gap-2.5 py-1 pl-3.5 pr-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (filteredSessions[0] && query) {
                onOpenSession(filteredSessions[0]);
              } else if (filteredProjects[0]) {
                onOpenProject(filteredProjects[0].id);
              } else {
                onNewProject();
              }
            }}
          >
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              type="search"
              aria-label="搜索最近对话"
              placeholder="检索工程或会话，回车直达工作台…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 min-w-0 flex-1 bg-transparent text-[15.5px] text-foreground outline-none placeholder:text-muted-foreground/70"
            />
            {search ? (
              <button
                type="button"
                aria-label="清除搜索"
                onClick={() => setSearch("")}
                className="grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
            <button
              type="submit"
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-foreground px-5 text-xs font-medium text-background transition-opacity hover:opacity-90"
            >
              {filteredProjects[0] ? "进入" : "新建"}
              <ArrowUpRight className="size-3.5" />
            </button>
          </form>

          {/* Dynamic Island Expansion Tray */}
          <div
            className={`grid transition-[grid-template-rows,opacity,margin] duration-400 ease-out ${
              showMorphTray ? "mt-2 grid-rows-[1fr] opacity-100" : "mt-0 grid-rows-[0fr] opacity-0"
            }`}
          >
            <div className="overflow-hidden">
              {activeRun ? (
                <button
                  type="button"
                  onClick={() => onOpenSession(activeRun)}
                  className="flex w-full items-center justify-between gap-3 rounded-[20px] border border-border/75 bg-muted/55 px-4 py-3 text-left transition-colors hover:bg-muted"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <span
                      className="omni-pulse-dot size-2 shrink-0 rounded-full"
                      style={{ backgroundColor: "var(--live-accent)" }}
                    />
                    <span className="truncate text-xs font-medium text-foreground">
                      {activeRun.sessionTitle}
                    </span>
                  </span>
                  <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                    {activeRun.projectName} · 接管 ↗
                  </span>
                </button>
              ) : query ? (
                <div className="flex items-center justify-between gap-2 rounded-[20px] border border-border/70 bg-muted/45 px-4 py-2.5 text-left font-mono text-[11px] text-muted-foreground">
                  <span>
                    匹配到 {filteredProjects.length} 个工程 · {filteredSessions.length} 条会话
                  </span>
                  <span>Enter 直达</span>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-[20px] border border-border/70 bg-muted/45 px-4 py-2.5 text-left font-mono text-[11px] text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <span
                      className="size-2 rounded-full"
                      style={{ backgroundColor: "var(--live-accent)" }}
                    />
                    <span>工作台状态：{activity.label}</span>
                  </span>
                  <span>{projects.length} 工程</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Single Centered Row of Rounded Workspace Pills */}
        <div className="flex flex-wrap items-center justify-center gap-2.5">
          {filteredProjects.slice(0, 6).map((project) => (
            <button
              key={project.id}
              type="button"
              onClick={() => onOpenProject(project.id)}
              className="inline-flex items-center gap-2 rounded-full border border-border/80 bg-card/85 px-4 py-2 text-[13px] font-medium text-foreground shadow-2xs backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-foreground/25 hover:shadow-sm"
            >
              {project.pinnedAt ? (
                <Star className="size-3 fill-amber-400 text-amber-400" />
              ) : null}
              <span>{project.name}</span>
              <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                {sessionCountByProject.get(project.id) ?? 0}
              </span>
            </button>
          ))}
          <button
            type="button"
            onClick={onNewProject}
            className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border bg-transparent px-3.5 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/30 hover:text-foreground"
          >
            <FolderPlus className="size-3.5" />
            <span>添加工程</span>
          </button>
        </div>

        {/* Opt-in Collapsible Recent Sessions Drawer */}
        {sessions.length > 0 ? (
          <div className="flex w-full max-w-[620px] flex-col items-center">
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-card/80 px-4 py-1.5 text-xs font-medium text-muted-foreground backdrop-blur-md transition-colors hover:border-foreground/25 hover:text-foreground"
            >
              <span>
                {expandedDrawer
                  ? "收起最近会话"
                  : `展开最近会话 (${filteredSessions.length})`}
              </span>
              {expandedDrawer ? (
                <ChevronUp className="size-3.5" />
              ) : (
                <ChevronDown className="size-3.5" />
              )}
            </button>

            <div
              className={`grid w-full transition-[grid-template-rows,opacity] duration-350 ease-out ${
                expandedDrawer ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
              }`}
            >
              <div className="overflow-hidden">
                <ul
                  aria-label="最近对话列表"
                  className="mt-3 flex flex-col gap-1 rounded-[24px] border border-border/80 bg-card/90 p-2 text-left shadow-sm backdrop-blur-xl"
                >
                  {filteredSessions.slice(0, 6).map((session) => (
                    <li key={session.sessionId}>
                      <button
                        type="button"
                        onClick={() => onOpenSession(session)}
                        className="flex w-full min-w-0 items-center gap-3 rounded-[16px] px-3.5 py-2.5 text-left transition-colors hover:bg-muted/75"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-muted/70">
                          <SessionIcon session={session} className="size-3.5" labelled />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium text-foreground">
                            {session.sessionTitle}
                          </span>
                          <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                            {[session.projectName, session.providerName]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground">
                          {formatCompactDateTime(session.endedAt ?? session.startedAt)} ↗
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
