import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type RefObject,
  type SetStateAction
} from "react";
import {
  Activity,
  Archive,
  ArchiveRestore,
  Ban,
  BotMessageSquare,
  ChevronDown,
  Copy,
  Download,
  Eraser,
  Files,
  GitCompare,
  GitFork,
  History,
  Menu,
  MessageSquareText,
  Monitor,
  Moon,
  MoreHorizontal,
  Palette,
  PanelRight,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  TerminalSquare,
  Trash2
} from "lucide-react";
import { toast } from "sonner";
import { SessionIcon } from "@/components/SessionIcon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SlidingSegmentedControl } from "@/components/ui/motion-primitives";
import { HeaderPluginTools } from "@/kernel/extensions";
import { ThemeSceneAction } from "@/kernel/PluginHostProvider";
import { requestOpenThemeStudio, ThemeSwitch } from "@/components/theme-switch";
import { useTheme } from "@/context/theme-provider";
import { getUiThemeMeta } from "@/themes/registry";
import { useResolvedHeaderConfig } from "@/themes/header-config";
import { HostResourceStatus } from "./HostResourceStatus";
import { NodeSwitcher, useHasNodeSwitcher } from "@/features/hub/NodeSwitcher";
import { RecentSessionsToggle } from "./RecentSessionsSwitcher";
import { TerminalProcessesButton } from "./TerminalProcessesDialog";
import { api } from "@/lib/api";
import { copyMenuItemProps } from "@/lib/clipboard";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import { taskStatusLabel } from "@/lib/task-state";
import type {
  HostInfo,
  Project,
  Provider,
  Session,
  SessionCheckpoint,
  TerminalProcessOverview
} from "@/types";
import { LiveDuration } from "./WorkspaceStatus";
import type { RunState, WorkspaceView } from "./workspace-model";

function useCompactPhoneHeader(): boolean {
  const [compact, setCompact] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(max-width: 639px)").matches
      : false
  );

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const update = () => setCompact(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return compact;
}

type HeaderActionSlot = {
  id: string;
  node: ReactNode;
  className?: string | undefined;
};

function useHorizontalScrollFade(
  scrollRef: RefObject<HTMLElement | null>,
  itemsRef: RefObject<HTMLElement | null>,
  enabled: boolean
) {
  useEffect(() => {
    const scroll = scrollRef.current;
    const items = itemsRef.current;
    if (!scroll || !items) return;
    if (!enabled) {
      scroll.removeAttribute("data-scroll-fade");
      return;
    }

    const updateFade = () => {
      const { clientWidth, scrollWidth, scrollLeft } = scroll;
      const overflow = scrollWidth - clientWidth;
      if (overflow <= 2) {
        scroll.dataset.scrollFade = "none";
        return;
      }
      const hasLeft = scrollLeft > 2;
      const hasRight = overflow - scrollLeft > 2;
      scroll.dataset.scrollFade =
        hasLeft && hasRight ? "both" : hasLeft ? "left" : hasRight ? "right" : "none";
    };
    updateFade();
    const observer = new ResizeObserver(updateFade);
    observer.observe(scroll);
    observer.observe(items);
    scroll.addEventListener("scroll", updateFade, { passive: true });
    return () => {
      observer.disconnect();
      scroll.removeEventListener("scroll", updateFade);
    };
  }, [scrollRef, itemsRef, enabled]);
}

function HeaderActions({
  children,
  enableScrollFade
}: {
  children: ReactNode;
  enableScrollFade: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const itemsRef = useRef<HTMLDivElement>(null);
  useHorizontalScrollFade(scrollRef, itemsRef, enableScrollFade);

  return (
    <div
      ref={scrollRef}
      className="workspace-header-actions-scroll no-scrollbar min-w-0 flex-1 overflow-x-auto"
      data-scroll-fade="none"
      role="group"
      aria-label="顶栏快捷操作"
    >
      <div
        ref={itemsRef}
        className="workspace-header-items flex w-max min-w-full items-center justify-end gap-0.5 sm:gap-1"
      >
        {children}
      </div>
    </div>
  );
}

export function WorkspaceHeader({
  agentTeam,
  host,
  sidebar,
  isMobile,
  setSidebar,
  activeProject,
  activeSession,
  sessionDisplayTitle,
  renamingSessionId,
  setRenamingSessionId,
  renameDraft,
  setRenameDraft,
  saveSessionTitle,
  beginRenameSession,
  runState,
  selectedProvider,
  runtimeClientHome,
  runElapsed,
  runFirstResponse,
  runTokenLabel,
  workspaceView,
  changeWorkspaceView,
  dirtyCount,
  gitCount,
  forkSessionFrom,
  reloadSession,
  clearRunRecords,
  threadGoalLocked,
  onClearThreadGoal,
  updateSession,
  archiveSession,
  exportSession,
  copySession,
  onDeleteSession,
  deletingSessions,
  recentOpen,
  onToggleRecent,
  terminalProcessesSummary,
  onOpenTerminalProcesses,
  onOpenMobileWorkbench,
  activeRunsCount = 0,
  onOpenRunningCenter
}: {
  agentTeam?: React.ReactNode;
  host?: HostInfo | undefined;
  sidebar: boolean;
  isMobile: boolean;
  setSidebar: Dispatch<SetStateAction<boolean>>;
  activeProject: Project;
  activeSession: Session | undefined;
  sessionDisplayTitle?: string | undefined;
  renamingSessionId: string;
  setRenamingSessionId: Dispatch<SetStateAction<string>>;
  renameDraft: string;
  setRenameDraft: Dispatch<SetStateAction<string>>;
  saveSessionTitle: (id: string) => void;
  beginRenameSession: (session: Session) => void;
  runState: RunState | null;
  selectedProvider: Provider | undefined;
  runtimeClientHome: string | undefined;
  runElapsed: string;
  runFirstResponse: string;
  runTokenLabel: string | null;
  workspaceView: WorkspaceView;
  changeWorkspaceView: (view: WorkspaceView) => void;
  dirtyCount: number;
  gitCount: number;
  forkSessionFrom: (messageId?: string, sourceId?: string) => void;
  reloadSession: () => void;
  clearRunRecords: () => void;
  threadGoalLocked?: boolean;
  onClearThreadGoal?: () => void;
  updateSession: {
    mutate: (input: {
      id: string;
      changes: {
        title?: string;
        pinned?: boolean;
        archived?: boolean;
        color?: string | null;
        icon?: string | null;
        tags?: string[];
      };
    }) => void;
  };
  archiveSession: (session: Session, archived: boolean) => void;
  exportSession: (id: string, format: "markdown" | "json") => void;
  copySession: (id: string) => void;
  onDeleteSession: (session: Session) => void;
  deletingSessions: boolean;
  recentOpen: boolean;
  onToggleRecent: () => void;
  terminalProcessesSummary?: TerminalProcessOverview["summary"] | undefined;
  onOpenTerminalProcesses?: (() => void) | undefined;
  onOpenMobileWorkbench?: (() => void) | undefined;
  activeRunsCount?: number | undefined;
  onOpenRunningCenter?: (() => void) | undefined;
}) {
  const sessionTitleInputRef = useRef<HTMLInputElement>(null);
  const stripScrollRef = useRef<HTMLElement>(null);
  const stripItemsRef = useRef<HTMLDivElement>(null);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const { resolvedTheme, setTheme, uiTheme } = useTheme();
  const headerConfig = useResolvedHeaderConfig(uiTheme);
  const isPhoneHeader = useCompactPhoneHeader();
  const hasNodeSwitcher = useHasNodeSwitcher();
  const runningTerminalCount = terminalProcessesSummary?.running ?? 0;
  const liveTotalCount =
    Math.max(activeRunsCount, runState?.status === "running" ? 1 : 0) + runningTerminalCount;
  const showLivePulse =
    headerConfig.isWidgetVisible("live-pulse") &&
    headerConfig.livePulseMode !== "off" &&
    (headerConfig.livePulseMode === "always" || liveTotalCount > 0);
  const showViewSwitcher = headerConfig.isWidgetVisible("view-switcher");
  const showRecentWidget = headerConfig.isWidgetVisible("recent-sessions");
  const showTerminalWidget = headerConfig.isWidgetVisible("terminal-processes");
  const showAgentTeamWidget = headerConfig.isWidgetVisible("agent-team");
  const showHostMetricsWidget = headerConfig.isWidgetVisible("host-metrics");
  const showThemeStudioWidget = headerConfig.isWidgetVisible("theme-studio");
  const visibleRightCustomWidgets = headerConfig.customWidgets.filter(
    (w) => (w.position ?? "right") === "right" && headerConfig.isCustomWidgetVisible(w)
  );
  const visibleStripCustomWidgets = headerConfig.customWidgets.filter(
    (w) => w.position === "strip" && headerConfig.isCustomWidgetVisible(w)
  );
  const showMobileStripBar =
    isPhoneHeader && showViewSwitcher && headerConfig.mobileViewMode === "strip";
  useHorizontalScrollFade(stripScrollRef, stripItemsRef, showMobileStripBar);
  const hasUtilityRailItems =
    hasNodeSwitcher ||
    showViewSwitcher ||
    showRecentWidget ||
    (showLivePulse && Boolean(onOpenRunningCenter)) ||
    (showTerminalWidget && Boolean(onOpenTerminalProcesses)) ||
    visibleRightCustomWidgets.length > 0 ||
    (showThemeStudioWidget && !activeSession);
  const showMobileUtilityRail =
    isPhoneHeader &&
    headerConfig.effectivePreset === "adaptive" &&
    headerConfig.mobileViewMode === "dropdown" &&
    hasUtilityRailItems;
  const nodeInSecondaryBar =
    isPhoneHeader && hasNodeSwitcher && (showMobileUtilityRail || showMobileStripBar);
  const hideRecentRunningBadge = showLivePulse && liveTotalCount > 0;
  const compactMinimalViewPill =
    !showMobileUtilityRail && (hasNodeSwitcher || showLivePulse || showRecentWidget);
  const currentViewLabel =
    workspaceView === "terminal-chat"
      ? "终端对话"
      : workspaceView === "files"
        ? dirtyCount
          ? `文件 ${dirtyCount}`
          : "文件"
        : workspaceView === "git"
          ? gitCount
            ? `Git ${gitCount}`
            : "Git"
          : workspaceView === "desktop"
            ? "桌面"
            : workspaceView === "terminal"
              ? "终端"
              : "对话";
  const CurrentViewIcon =
    workspaceView === "terminal-chat"
      ? BotMessageSquare
      : workspaceView === "files"
        ? Files
        : workspaceView === "git"
          ? GitCompare
          : workspaceView === "desktop"
            ? Monitor
            : workspaceView === "terminal"
              ? TerminalSquare
              : MessageSquareText;

  const titleTooltip = activeSession
    ? [
        sessionDisplayTitle ?? activeSession.title,
        activeProject.displayPath,
        activeSession.createdAt ? `会话 ${formatDateTime(activeSession.createdAt)}` : "",
        runElapsed && runState?.status !== "running" ? `耗时 ${runElapsed}` : "",
        runFirstResponse ? `首响 ${runFirstResponse}` : "",
        runTokenLabel ? `${runTokenLabel} tok` : "",
        selectedProvider?.runtimeHome
          ? `客户端目录 ${selectedProvider.runtimeHome}`
          : runtimeClientHome
            ? `客户端目录 ${runtimeClientHome}`
            : ""
      ]
        .filter(Boolean)
        .join("\n")
    : activeProject.displayPath;

  const mobileViewDropdown =
    showViewSwitcher && headerConfig.mobileViewMode === "dropdown" ? (
      <div
        className="workspace-header-mobile-view flex min-w-0 shrink-0 items-center sm:hidden"
        data-compact={compactMinimalViewPill ? "true" : "false"}
      >
        <DropdownMenu open={viewMenuOpen} onOpenChange={setViewMenuOpen}>
          <DropdownMenuTrigger
            asChild
            onPointerDownCapture={(event) => {
              // Skip Radix's press handler, but let WebKit turn a tap into a click.
              if (event.pointerType === "touch") event.stopPropagation();
            }}
            onClick={() => setViewMenuOpen(true)}
          >
            <button
              type="button"
              aria-label="切换工作区视图"
              title={currentViewLabel}
              className="wh-pill inline-flex h-8 items-center gap-1.5 rounded-full border border-border/80 bg-card px-2.5 text-xs font-medium text-foreground shadow-2xs active:scale-[0.97]"
            >
              <CurrentViewIcon className="size-3.5 shrink-0 opacity-85" />
              <span className="workspace-header-mobile-view-label truncate">
                {currentViewLabel}
              </span>
              <ChevronDown className="size-3 shrink-0 opacity-55" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={showMobileUtilityRail ? "start" : "end"} className="w-44 rounded-xl">
            <DropdownMenuItem onSelect={() => changeWorkspaceView("chat")}>
              <MessageSquareText /> 对话
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => changeWorkspaceView("terminal-chat")}>
              <BotMessageSquare /> 终端对话
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => changeWorkspaceView("files")}>
              <Files /> {dirtyCount ? `文件 (${dirtyCount})` : "文件"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => changeWorkspaceView("git")}>
              <GitCompare /> {gitCount ? `Git (${gitCount})` : "Git"}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => changeWorkspaceView("desktop")}>
              <Monitor /> 桌面
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => changeWorkspaceView("terminal")}>
              <TerminalSquare /> 终端
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    ) : null;

  const livePulseButton =
    showLivePulse && onOpenRunningCenter ? (
      <button
        type="button"
        onClick={onOpenRunningCenter}
        aria-label={liveTotalCount > 0 ? `${liveTotalCount} 个运行中任务` : "运行中心"}
        title="运行中心（查看所有运行中的会话、子代理与进程）"
        className={`wh-pill workspace-header-pulse inline-flex sm:-order-1 h-7 shrink-0 items-center gap-1.5 rounded-full border px-2 font-mono text-[11px] font-medium transition-colors ${
          liveTotalCount > 0
            ? "is-live border-emerald-500/40 bg-emerald-500/12 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-400"
            : "is-muted border-border/70 bg-muted/45 text-muted-foreground hover:text-foreground"
        }`}
      >
        {liveTotalCount > 0 ? (
          <span
            aria-hidden="true"
            className="omni-pulse-dot size-1.5 shrink-0 rounded-full bg-emerald-500 text-emerald-500"
          />
        ) : (
          <Activity className="size-3 shrink-0 opacity-65" aria-hidden="true" />
        )}
        <span className="tabular-nums">
          {liveTotalCount}
          {liveTotalCount > 0 ? (
            <span className={showMobileUtilityRail ? "hidden min-[360px]:inline sm:inline" : "hidden sm:inline"}>
              {" "}运行
            </span>
          ) : null}
        </span>
      </button>
    ) : null;

  const recentWidgetNode = showRecentWidget ? (
    <span className="workspace-header-slot workspace-header-recent inline-flex">
      <RecentSessionsToggle
        tone="header"
        open={recentOpen}
        hideBadge={hideRecentRunningBadge}
        onToggle={onToggleRecent}
      />
    </span>
  ) : null;

  const terminalWidgetNode =
    showTerminalWidget && onOpenTerminalProcesses ? (
      <span className="workspace-header-slot workspace-header-terminal inline-flex sm:-order-1">
        <TerminalProcessesButton
          summary={terminalProcessesSummary}
          onClick={onOpenTerminalProcesses}
        />
      </span>
    ) : null;

  const themeSwitchNode = showThemeStudioWidget ? (
    <span
      className={`workspace-header-slot workspace-header-theme ${activeSession ? "hidden sm:inline-flex" : "inline-flex"}`}
    >
      <ThemeSwitch />
    </span>
  ) : null;

  // Unified priority-ordered slot list so future built-in and plugin widgets adapt consistently.
  const extensionRightSlots: HeaderActionSlot[] = visibleRightCustomWidgets.map((widget) => ({
    id: `custom:${widget.id}`,
    className: "workspace-header-slot workspace-header-custom-slot",
    node: widget.render({ uiTheme, activeRunsCount })
  }));

  const overflowMenuNode = activeSession ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="wh-ghost relative size-8 shrink-0 rounded-full"
          aria-label="Session 更多操作"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-52 rounded-xl"
        onCloseAutoFocus={(event) => {
          if (renamingSessionId === activeSession.id) {
            event.preventDefault();
            sessionTitleInputRef.current?.focus();
          }
        }}
      >
        {workspaceView === "chat" && onOpenMobileWorkbench ? (
          <DropdownMenuItem
            className={showAgentTeamWidget ? "sm:hidden" : undefined}
            onSelect={onOpenMobileWorkbench}
          >
            <PanelRight /> 实时工作台与子代理
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          className={showRecentWidget ? "sm:hidden" : undefined}
          onSelect={onToggleRecent}
        >
          <History /> 最近对话
        </DropdownMenuItem>
        {onOpenTerminalProcesses ? (
          <DropdownMenuItem
            className={showTerminalWidget ? "sm:hidden" : undefined}
            onSelect={onOpenTerminalProcesses}
          >
            <TerminalSquare /> 终端进程管理（{runningTerminalCount}）
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          className="sm:hidden"
          onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
        >
          {resolvedTheme === "dark" ? <Sun /> : <Moon />}
          {resolvedTheme === "dark" ? "切换到浅色主题" : "切换到深色主题"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className={showThemeStudioWidget ? "sm:hidden" : undefined}
          onSelect={() => requestOpenThemeStudio("themes")}
        >
          <Palette /> 外观与主题工坊（{getUiThemeMeta(uiTheme).name}）
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => requestOpenThemeStudio("header")}>
          <SlidersHorizontal /> 自定义顶栏与组件
        </DropdownMenuItem>
        <HeaderPluginTools projectId={activeProject.id} sessionId={activeSession.id} />
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => beginRenameSession(activeSession)}>
          <Pencil /> 重命名
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => changeWorkspaceView("terminal")}>
          <TerminalSquare /> 打开终端
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void forkSessionFrom()}>
          <GitFork /> 从此处分叉
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={reloadSession}>
          <RefreshCw /> 重新加载
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void clearRunRecords()}>
          <Eraser /> 清理运行记录
        </DropdownMenuItem>
        {threadGoalLocked && onClearThreadGoal ? (
          <DropdownMenuItem onSelect={() => onClearThreadGoal()}>
            <Ban /> 清除卡住的目标
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          onSelect={() =>
            updateSession.mutate({
              id: activeSession.id,
              changes: { pinned: !activeSession.pinnedAt }
            })
          }
        >
          {activeSession.pinnedAt ? <PinOff /> : <Pin />}
          {activeSession.pinnedAt ? "取消置顶" : "置顶"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => archiveSession(activeSession, !activeSession.archivedAt)}
        >
          {activeSession.archivedAt ? <ArchiveRestore /> : <Archive />}
          {activeSession.archivedAt ? "恢复归档" : "归档"}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {activeSession.kind !== "terminal-chat" ? (
          <DropdownMenuItem onSelect={() => copySession(activeSession.id)}>
            <Copy /> 复制对话
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onSelect={() => exportSession(activeSession.id, "markdown")}>
          <Download /> 导出 Markdown
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => exportSession(activeSession.id, "json")}>
          <Download /> 导出 JSON
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            void (async () => {
              try {
                const items = await api<SessionCheckpoint[]>(
                  `/api/sessions/${activeSession.id}/checkpoints`
                );
                if (!items.length) {
                  toast.message("还没有检查点");
                  return;
                }
                const latest = items[0]!;
                const files = latest.files.slice(0, 8).join("、") || "无文件变更";
                if (
                  !window.confirm(
                    `恢复到「${latest.title}」？\nHEAD ${latest.gitHead?.slice(0, 7) ?? "-"}\n${files}\n当前未提交变更会先被 stash。`
                  )
                )
                  return;
                await api(`/api/checkpoints/${latest.id}/restore`, {
                  method: "POST"
                });
                toast.success("已恢复到 turn 前检查点");
              } catch (error) {
                toast.error(error instanceof Error ? error.message : "恢复失败");
              }
            })();
          }}
        >
          <RotateCcw /> 恢复最近检查点
        </DropdownMenuItem>
        <DropdownMenuItem
          {...copyMenuItemProps(activeSession.id, (copied) =>
            copied
              ? toast.success("已复制 Session ID")
              : toast.error("复制失败，请长按选择 Session ID")
          )}
        >
          <Copy /> 复制 Session ID
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={deletingSessions}
          onSelect={() => onDeleteSession(activeSession)}
        >
          <Trash2 /> 删除
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : (
    <HeaderPluginTools projectId={activeProject.id} />
  );

  return (
    <header
      className="workspace-header @container relative flex shrink-0 flex-col"
      data-header-preset={headerConfig.effectivePreset}
      data-mobile-view-mode={showViewSwitcher ? headerConfig.mobileViewMode : "hidden"}
      data-mobile-rail={showMobileUtilityRail ? "adaptive" : showMobileStripBar ? "strip" : "single"}
    >
      <div className="workspace-header-main relative items-center gap-2 px-3 py-1.5 sm:gap-3 sm:px-5">
        {/* Left: Spatial Breadcrumb (Linear / Vercel style on desktop; clean iOS native bar on mobile) */}
        <div className="workspace-header-context flex min-w-0 items-center gap-2">
          {(!sidebar || isMobile) && (
            <>
              <Button
                size="icon"
                variant="ghost"
                className="wh-ghost size-8 shrink-0 rounded-full text-foreground/85 hover:bg-muted"
                aria-label="打开项目侧栏"
                onClick={() => setSidebar(true)}
              >
                <Menu className="size-4" />
              </Button>
              {!nodeInSecondaryBar ? (
                <NodeSwitcher compact className="wh-pill workspace-header-node shrink-0" />
              ) : null}
            </>
          )}

          <div className="workspace-header-title min-w-0 flex-1">
            {activeSession ? (
              <div className="flex items-center gap-1.5 sm:hidden">
                <span className="truncate font-mono text-[10.5px] font-medium text-muted-foreground/85">
                  {activeProject.name}
                </span>
                {runState?.status === "running" && !showLivePulse ? (
                  <span
                    aria-label={runState.reconnecting ? "重连中" : "运行中"}
                    className="omni-pulse-dot size-1.5 shrink-0 rounded-full bg-emerald-500 text-emerald-500"
                  />
                ) : null}
              </div>
            ) : null}

            <div className="flex min-w-0 items-center gap-1.5">
              {/* Desktop breadcrumb project prefix */}
              <span className="workspace-header-breadcrumb hidden min-w-0 max-w-[40%] shrink-0 items-center gap-1.5 sm:inline-flex">
                <span
                  className="workspace-header-project-chip max-w-[9rem] truncate rounded-md bg-muted/65 px-1.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground"
                  title={activeProject.displayPath}
                >
                  {activeProject.name}
                </span>
                {activeSession ? (
                  <span className="font-mono text-xs text-muted-foreground/45" aria-hidden="true">
                    /
                  </span>
                ) : null}
              </span>

              <h1 className="studio-display flex min-w-0 flex-1 items-center gap-1.5 text-[14.5px] font-semibold tracking-tight sm:text-[14.5px]">
                {activeSession ? (
                  <>
                    <span className="hidden shrink-0 sm:inline-flex">
                      <SessionIcon session={activeSession} className="size-3.5" labelled />
                    </span>
                    {renamingSessionId === activeSession.id ? (
                      <Input
                        ref={sessionTitleInputRef}
                        autoFocus
                        value={renameDraft}
                        onChange={(event) => setRenameDraft(event.target.value)}
                        onBlur={() => saveSessionTitle(activeSession.id)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") saveSessionTitle(activeSession.id);
                          if (event.key === "Escape") {
                            setRenamingSessionId("");
                            setRenameDraft("");
                          }
                        }}
                        className="h-7 min-w-0 max-w-md px-2 text-sm"
                        aria-label="编辑 Session 标题"
                      />
                    ) : (
                      <button
                        type="button"
                        className="min-w-0 truncate text-left transition-opacity hover:opacity-75"
                        onDoubleClick={() => beginRenameSession(activeSession)}
                        title={titleTooltip}
                      >
                        {sessionDisplayTitle ?? activeSession.title}
                      </button>
                    )}
                    {runState?.status === "running" ? (
                      <span
                        aria-label={runState.reconnecting ? "重连中" : "运行中"}
                        className="hidden shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-600 sm:inline-flex dark:text-emerald-400"
                      >
                        <span
                          aria-hidden="true"
                          className="omni-pulse-dot size-1.5 rounded-full bg-current"
                        />
                        <span>
                          {runState.reconnecting
                            ? `重连 ${runState.reconnecting.attempt}/${runState.reconnecting.maxAttempts}`
                            : taskStatusLabel(runState.status)}
                        </span>
                        <span className="hidden text-emerald-600/80 xl:inline dark:text-emerald-400/80">
                          · <LiveDuration startedAt={runState.startedAt} />
                        </span>
                      </span>
                    ) : null}
                  </>
                ) : (
                  <span className="min-w-0 truncate sm:hidden">{activeProject.name}</span>
                )}
              </h1>
            </div>

            {/* Ultra-quiet wide desktop inline telemetry (only when idle & space allows) */}
            {activeSession && runState?.status !== "running" && (runElapsed || runTokenLabel) ? (
              <p className="mt-0.5 hidden truncate font-mono text-[10px] leading-3 text-muted-foreground/70 2xl:block">
                {[
                  activeSession.createdAt ? formatCompactDateTime(activeSession.createdAt) : "",
                  runElapsed || "",
                  runFirstResponse ? `首响 ${runFirstResponse}` : "",
                  runTokenLabel ? `${runTokenLabel} tok` : ""
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            ) : null}
          </div>
        </div>

        {/* Desktop Centered Floating Glass Capsule View Switcher (>= 640px) */}
        {showViewSwitcher ? (
          <div className="workspace-header-views hidden min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex">
            <SlidingSegmentedControl
              ariaLabel="工作区视图"
              size="sm"
              className="workspace-header-segmented shrink-0 border border-border/70 bg-card/95 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.08)]"
              value={workspaceView}
              onChange={(value) => changeWorkspaceView(value)}
              options={[
                {
                  value: "chat",
                  label: "对话",
                  shortLabel: "对话",
                  icon: <MessageSquareText className="size-3.5" />,
                  title: "对话"
                },
                {
                  value: "terminal-chat",
                  label: "终端对话",
                  shortLabel: "终端对话",
                  icon: <BotMessageSquare className="size-3.5" />,
                  title: "终端对话"
                },
                {
                  value: "files",
                  label: "文件",
                  shortLabel: "文件",
                  icon: <Files className="size-3.5" />,
                  title: "文件",
                  badge: dirtyCount || null
                },
                {
                  value: "git",
                  label: "Git",
                  shortLabel: "Git",
                  icon: <GitCompare className="size-3.5" />,
                  title: "Git",
                  badge: gitCount || null
                },
                {
                  value: "desktop",
                  label: "桌面",
                  shortLabel: "桌面",
                  icon: <Monitor className="size-3.5" />,
                  title: "虚拟桌面"
                },
                {
                  value: "terminal",
                  label: "终端",
                  shortLabel: "终端",
                  icon: <TerminalSquare className="size-3.5" />,
                  title: "终端"
                }
              ]}
            />
          </div>
        ) : null}

        {/* Right Utility Actions (Pluggable Slot System) */}
        {showMobileUtilityRail ? (
          <div className="workspace-header-more flex shrink-0 items-center">{overflowMenuNode}</div>
        ) : (
          <div className="workspace-header-actions flex min-w-0 items-center gap-0.5 sm:order-3 sm:gap-1">
            <HeaderActions enableScrollFade>
              {isPhoneHeader ? mobileViewDropdown : null}
              {livePulseButton}
              {showAgentTeamWidget && workspaceView === "chat" && agentTeam ? (
                <span className="workspace-header-slot hidden sm:-order-1 sm:inline-flex">
                  {agentTeam}
                </span>
              ) : null}
              {showHostMetricsWidget ? (
                <HostResourceStatus
                  host={host}
                  className="hidden h-7 sm:-order-1 rounded-full border border-border/65 bg-muted/45 px-2.5 md:inline-flex"
                />
              ) : null}
              {recentWidgetNode}
              {terminalWidgetNode}
              <ThemeSceneAction />
              {extensionRightSlots.map((slot) => (
                <span key={slot.id} className={`${slot.className ?? ""} inline-flex shrink-0 items-center`}>
                  {slot.node}
                </span>
              ))}
              {themeSwitchNode}
            </HeaderActions>
            {overflowMenuNode}
          </div>
        )}
      </div>

      {/* Adaptive Mobile Balanced Utility Rail (< 640px when preset === "adaptive" & mode === "dropdown") */}
      {showMobileUtilityRail ? (
        <div className="workspace-header-utility flex min-w-0 w-full items-center justify-between gap-1.5 border-t border-border/45 bg-muted/[0.16] px-2 sm:hidden">
          <div className="workspace-header-utility-left flex min-w-0 shrink-0 items-center gap-1">
            {nodeInSecondaryBar && (!sidebar || isMobile) ? (
              <NodeSwitcher compact className="wh-pill workspace-header-node shrink-0" />
            ) : null}
            {mobileViewDropdown}
          </div>
          <div className="workspace-header-actions flex min-w-0 flex-1 items-center justify-end">
            <HeaderActions enableScrollFade>
              {livePulseButton}
              {recentWidgetNode}
              {terminalWidgetNode}
              <ThemeSceneAction />
              {extensionRightSlots.map((slot) => (
                <span key={slot.id} className={`${slot.className ?? ""} inline-flex shrink-0 items-center`}>
                  {slot.node}
                </span>
              ))}
              {themeSwitchNode}
            </HeaderActions>
          </div>
        </div>
      ) : null}

      {/* Mobile 1-Tap Horizontal View Switcher Strip (< 640px when mobileViewMode === "strip") */}
      {showViewSwitcher && headerConfig.mobileViewMode === "strip" ? (
        <div className="workspace-header-strip-bar flex min-w-0 w-full max-w-full items-center border-t border-border/45 bg-muted/[0.18] sm:hidden">
          {nodeInSecondaryBar && (!sidebar || isMobile) ? (
            <div className="workspace-header-strip-node flex shrink-0 items-center pl-1.5 pr-0.5">
              <NodeSwitcher compact className="wh-pill workspace-header-node shrink-0" />
              <span className="ml-1 h-4 w-px shrink-0 bg-border/65" aria-hidden="true" />
            </div>
          ) : null}
          <nav
            ref={stripScrollRef}
            aria-label="快捷工作区视图切换"
            data-scroll-fade="none"
            className="workspace-header-strip no-scrollbar flex min-w-0 flex-1 items-center overflow-x-auto px-1.5"
          >
            <div ref={stripItemsRef} className="flex w-max items-center gap-0.5">
              {(
                [
                  { id: "chat", label: "对话", icon: MessageSquareText, badge: 0 },
                  { id: "terminal-chat", label: "终端对话", icon: BotMessageSquare, badge: 0 },
                  { id: "files", label: "文件", icon: Files, badge: dirtyCount },
                  { id: "git", label: "Git", icon: GitCompare, badge: gitCount },
                  { id: "desktop", label: "桌面", icon: Monitor, badge: 0 },
                  { id: "terminal", label: "终端", icon: TerminalSquare, badge: 0 }
                ] as const
              ).map((item) => {
                const active = workspaceView === item.id;
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-current={active ? "page" : undefined}
                    onClick={() => changeWorkspaceView(item.id)}
                    className="wh-tab inline-flex h-11 shrink-0 items-center gap-1.5 px-2.5 text-[12px] font-medium transition-colors"
                  >
                    <Icon className="size-3.5 shrink-0" />
                    <span>{item.label}</span>
                    {item.badge > 0 ? (
                      <span className="rounded-full bg-foreground/10 px-1.5 py-0.5 font-mono text-[9.5px] leading-none tabular-nums">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
              {visibleStripCustomWidgets.map((widget) => (
                <span key={widget.id} className="inline-flex shrink-0 items-center">
                  {widget.render({ uiTheme, activeRunsCount })}
                </span>
              ))}
            </div>
          </nav>
        </div>
      ) : null}

      {/* Live Host Telemetry Micro-Strip (< 768px — optional via host-metrics widget toggle) */}
      {showHostMetricsWidget && host ? (
        <div className="workspace-header-telemetry no-scrollbar flex h-[26px] min-w-0 items-center justify-between gap-2 overflow-x-auto border-t border-border/45 bg-muted/30 px-3 font-mono text-[10.5px] text-muted-foreground tabular-nums md:hidden">
          <HostResourceStatus
            host={host}
            showLabels
            className="h-auto gap-3 text-[10.5px]"
          />
          <span className="inline-flex shrink-0 items-center gap-1.5 opacity-85">
            {runState?.status === "running" ? (
              <>
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
                <LiveDuration startedAt={runState.startedAt} />
              </>
            ) : runTokenLabel ? (
              `${runTokenLabel} tok`
            ) : runElapsed ? (
              runElapsed
            ) : null}
          </span>
        </div>
      ) : null}
    </header>
  );
}
