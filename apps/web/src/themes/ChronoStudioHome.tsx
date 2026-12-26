import { useMemo, useState } from "react";
import { clientName } from "@codex-omni/protocol";
import {
  ArrowUpRight,
  Compass,
  FolderPlus,
  LoaderCircle,
  Search,
  ShieldCheck,
  Sparkles,
  TestTube2,
  Wrench,
  X
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { formatCompactDateTime } from "@/lib/utils";
import { useThemeActivity } from "./activity-signal";
import type { ThemeHomeViewProps } from "./home-types";
import { useTheme } from "@/context/theme-provider";
import { useLayoutPreferences, type ChronoDialSkin } from "./layout-config";

const DIAL_SKIN_OPTIONS: ReadonlyArray<{ id: ChronoDialSkin; label: string }> = [
  { id: "vernier", label: "游标环" },
  { id: "arc", label: "弧光环" },
  { id: "orbit", label: "星轨环" }
];

const BLUEPRINTS = [
  {
    code: "01",
    tag: "ARCHITECTURE",
    icon: Compass,
    title: "梳理工程架构",
    desc: "快速测绘核心入口、模块边界与前后端协议流向。"
  },
  {
    code: "02",
    tag: "DIAGNOSE",
    icon: Wrench,
    title: "根因追踪与修复",
    desc: "结合运行日志与真实代码链路，定位问题并给出最小可验证修复。"
  },
  {
    code: "03",
    tag: "CODE REVIEW",
    icon: ShieldCheck,
    title: "审查近期改动",
    desc: "逐文件检视未提交变更与近期提交，标记边界风险与优化建议。"
  },
  {
    code: "04",
    tag: "TEST SUITE",
    icon: TestTube2,
    title: "补齐自动化测试",
    desc: "覆盖核心路径与异常分支，并自动运行测试验证通过。"
  }
] as const;

/**
 * 03 · 时仪 Chrono Studio (`chrono-studio`) Home Surface
 * Rounded Titanium Dual-Pane Engineering Cockpit:
 * - Paired with the native Left Engineering Rail (`layoutMode: "left-rail"`)
 * - Compact workspace cockpit header + built-in 1-click Dial Skin Switcher
 *   (`游标环` / `弧光环` / `星轨环`) synced to Theme Engine SDK (`dialSkin`)
 * - 2×2 Engineering Blueprint Launchpad + clean recent sessions strip
 * - Spacious lower-right breathing room for the 60fps Chrono Halo Canvas
 */
export function ChronoStudioHome({
  projects,
  projectsPending,
  sessions,
  runningSessions,
  sessionsPending,
  host,
  activeRunsCount,
  onOpenProject,
  onOpenSession,
  onNewProject
}: ThemeHomeViewProps) {
  const { uiTheme } = useTheme();
  const [search, setSearch] = useState("");
  const activity = useThemeActivity();
  const { preferences, updatePreferences } = useLayoutPreferences(uiTheme);
  const activeDialSkin: ChronoDialSkin =
    preferences.dialSkin === "theme-auto" ? "vernier" : preferences.dialSkin;

  const query = search.trim().toLocaleLowerCase();
  const primaryProject = projects.find((p) => p.pinnedAt) ?? projects[0];
  const liveTotal = Math.max(activeRunsCount, runningSessions.length);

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

  return (
    <section
      aria-label="时仪工程驾驶舱"
      className="relative min-h-0 min-w-0 w-full max-w-full flex-1 overflow-x-hidden overflow-y-auto overscroll-x-none overscroll-y-contain px-4 pb-20 pt-4 sm:px-7 sm:pt-6"
    >
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6">
        {/* Compact Titanium Cockpit Banner + Built-In 3-Skin Dial Switcher */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span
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
                <span>CHRONO STUDIO</span>
              </span>
              <span>·</span>
              <span className="tabular-nums">{activity.label}</span>
              {host ? (
                <>
                  <span>·</span>
                  <span className="tabular-nums">
                    CPU {Math.round(host.cpu.usage)}% / MEM {Math.round(host.memory.usage)}%
                  </span>
                </>
              ) : null}
            </div>
            <h1 className="studio-display mt-1.5 truncate text-[clamp(1.5rem,2.5vw,2.1rem)] font-bold tracking-[-0.03em] text-foreground">
              {primaryProject ? `${primaryProject.name} 工程驾驶舱` : "时仪工程驾驶舱"}
            </h1>
            {primaryProject ? (
              <p className="mt-1 truncate font-mono text-[11.5px] text-muted-foreground">
                {primaryProject.displayPath}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Built-in Chrono Dial Skin Switcher (游标环 / 弧光环 / 星轨环) */}
            <div
              role="group"
              aria-label="切换时仪表盘皮肤"
              className="inline-flex items-center gap-1 rounded-full border border-border/85 bg-card/85 p-1 backdrop-blur-md"
            >
              <span className="hidden items-center gap-1 pl-2 pr-1 font-mono text-[10.5px] text-muted-foreground sm:inline-flex">
                <Sparkles className="size-3" />
                <span>表盘</span>
              </span>
              {DIAL_SKIN_OPTIONS.map((opt) => {
                const active = opt.id === activeDialSkin;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    data-dial-skin={opt.id}
                    onClick={() => updatePreferences({ dialSkin: opt.id })}
                    className={`rounded-full px-3 py-1 text-[11.5px] font-medium transition-colors ${
                      active
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() =>
                primaryProject ? onOpenProject(primaryProject.id) : onNewProject()
              }
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90"
            >
              <FolderPlus className="size-3.5" />
              <span>{primaryProject ? "进入工程" : "打开工程"}</span>
            </button>
          </div>
        </div>

        {/* Rounded Command Search Capsule */}
        <div className="flex items-center gap-2.5 rounded-full border border-border/90 bg-card/90 p-1.5 pl-4 shadow-[0_10px_28px_-18px_rgba(16,21,31,0.14)] backdrop-blur-md">
          <Search className="size-4 shrink-0 text-muted-foreground" />
          <input
            type="search"
            aria-label="搜索最近对话"
            placeholder="快速检索近期会话，或点击下方工程蓝图进入工作区…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground/75"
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
            type="button"
            onClick={onNewProject}
            className="inline-flex h-9 shrink-0 items-center rounded-full border border-border bg-muted/65 px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
          >
            添加目录
          </button>
        </div>

        {/* 2×2 Engineering Blueprint Launch Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {BLUEPRINTS.map(({ code, tag, icon: Icon, title, desc }) => (
            <button
              key={code}
              type="button"
              onClick={() =>
                primaryProject ? onOpenProject(primaryProject.id) : onNewProject()
              }
              className="chrono-cockpit-card group flex flex-col justify-between gap-4 rounded-[20px] border border-border/80 bg-card/72 p-4.5 text-left backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-foreground/22 hover:bg-card"
            >
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-[12px] border border-border/75 bg-muted/65 text-foreground">
                  <Icon className="size-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[14.5px] font-semibold text-foreground">
                    {code} · {title}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{desc}</p>
                </div>
              </div>
              <div className="flex items-center justify-between font-mono text-[10.5px] text-muted-foreground">
                <span>{tag}</span>
                <span className="inline-flex items-center gap-1 transition-colors group-hover:text-foreground">
                  进入工程
                  <ArrowUpRight className="size-3" />
                </span>
              </div>
            </button>
          ))}
        </div>

        {/* Compact Recent Sessions Strip (leaves bottom-right spacious for the Chrono Halo Dial!) */}
        <div className="max-w-2xl space-y-2.5">
          <div className="flex items-center justify-between px-1 font-mono text-[11px] tracking-[0.12em] text-muted-foreground uppercase">
            <span>最近工程会话</span>
            <span className="tabular-nums">{filteredSessions.length}</span>
          </div>

          {projectsPending || sessionsPending ? (
            <div className="flex items-center gap-2 rounded-[18px] border border-border/75 bg-card/70 px-4 py-6 text-xs text-muted-foreground">
              <LoaderCircle className="size-4 animate-spin" />
              正在同步工程与会话记录…
            </div>
          ) : filteredSessions.length === 0 ? (
            <div className="rounded-[18px] border border-border/75 bg-card/70 px-4 py-6 text-xs text-muted-foreground">
              {query ? "没有匹配的近期会话" : "暂无近期对话，点上方任意蓝图或左侧工程即可开始。"}
            </div>
          ) : (
            <ul className="flex flex-col gap-2" aria-label="最近对话列表">
              {filteredSessions.slice(0, 4).map((session) => (
                <li key={session.sessionId}>
                  <button
                    type="button"
                    onClick={() => onOpenSession(session)}
                    className="flex w-full min-w-0 items-center gap-3 rounded-[16px] border border-border/75 bg-card/72 px-4 py-3 text-left backdrop-blur-md transition-all hover:border-foreground/22 hover:bg-card"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-muted/65">
                      <SessionIcon session={session} className="size-3.5" labelled />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-semibold text-foreground">
                        {session.sessionTitle}
                      </span>
                      <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                        {[session.projectName, session.providerName].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                      {formatCompactDateTime(session.endedAt ?? session.startedAt)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
