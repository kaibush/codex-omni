import { useRef, type Dispatch, type SetStateAction } from "react";
import {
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
  Menu,
  MessageSquareText,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  RefreshCw,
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
import { ThemeSwitch } from "@/components/theme-switch";
import { HostResourceStatus } from "./HostResourceStatus";
import { RecentSessionsToggle } from "./RecentSessionsSwitcher";
import { api } from "@/lib/api";
import { copyMenuItemProps } from "@/lib/clipboard";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import { taskStatusLabel } from "@/lib/task-state";
import type { HostInfo, Project, Provider, Session, SessionCheckpoint } from "@/types";
import { LiveDuration } from "./WorkspaceStatus";
import type { RunState, WorkspaceView } from "./workspace-model";

export function WorkspaceHeader({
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
  onToggleRecent
}: {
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
}) {
  const sessionTitleInputRef = useRef<HTMLInputElement>(null);
  const currentViewLabel =
    workspaceView === "terminal-chat"
      ? "终端"
      : workspaceView === "files"
        ? dirtyCount
          ? `文件 ${dirtyCount}`
          : "文件"
        : workspaceView === "git"
          ? gitCount
            ? `Git ${gitCount}`
            : "Git"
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
          : workspaceView === "terminal"
            ? TerminalSquare
            : MessageSquareText;

  return (
    <header className="workspace-header flex shrink-0 items-center gap-2 px-3 py-1.5 sm:gap-3 sm:px-5 sm:py-0">
      <div className="order-1 flex min-w-0 flex-1 items-center gap-2">
        {(!sidebar || isMobile) && (
          <Button
            size="icon"
            variant="ghost"
            className="size-8 shrink-0 rounded-full"
            aria-label="打开项目侧栏"
            onClick={() => setSidebar(true)}
          >
            <Menu className="size-4" />
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="studio-display flex min-w-0 items-center gap-1.5 text-[15px] font-semibold tracking-tight">
            {activeSession ? (
              <>
                <SessionIcon session={activeSession} labelled />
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
                    className="min-w-0 truncate text-left hover:opacity-75"
                    onDoubleClick={() => beginRenameSession(activeSession)}
                    title={[
                      sessionDisplayTitle ?? activeSession.title,
                      activeProject.displayPath,
                      activeSession.createdAt ? `会话 ${formatDateTime(activeSession.createdAt)}` : "",
                      selectedProvider?.runtimeHome
                        ? `客户端目录 ${selectedProvider.runtimeHome}`
                        : runtimeClientHome
                          ? `客户端目录 ${runtimeClientHome}`
                          : ""
                    ]
                      .filter(Boolean)
                      .join("\n")}
                  >
                    {sessionDisplayTitle ?? activeSession.title}
                  </button>
                )}
                {runState?.status === "running" ? (
                  <span
                    aria-label={runState.reconnecting ? "重连中" : "运行中"}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-400"
                  >
                    <span
                      aria-hidden="true"
                      className="omni-pulse-dot size-1.5 rounded-full bg-current"
                    />
                    <span className="hidden sm:inline">
                      {runState.reconnecting
                        ? `重连 ${runState.reconnecting.attempt}/${runState.reconnecting.maxAttempts}`
                        : taskStatusLabel(runState.status)}
                    </span>
                  </span>
                ) : null}
              </>
            ) : (
              <span className="min-w-0 truncate">{activeProject.name}</span>
            )}
          </h1>
          <p className="mt-0.5 hidden truncate font-mono text-[11px] leading-3.5 text-muted-foreground/80 lg:block">
            {[
              activeProject.name,
              activeSession?.createdAt ? formatCompactDateTime(activeSession.createdAt) : "",
              runState && runState.status !== "running" && runElapsed ? runElapsed : "",
              runFirstResponse ? `首响 ${runFirstResponse}` : "",
              runTokenLabel ? `${runTokenLabel} tok` : ""
            ]
              .filter(Boolean)
              .join(" · ")}
            {runState?.status === "running" ? (
              <>
                {" · "}
                <LiveDuration startedAt={runState.startedAt} />
              </>
            ) : null}
          </p>
        </div>
      </div>

      {/* Single-row Mobile View Switcher Dropdown (< 640px — eliminates the old 2nd header row!) */}
      <div className="order-2 flex shrink-0 items-center sm:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="切换工作区视图"
              className="inline-flex h-8 items-center gap-1 rounded-full border border-border/80 bg-muted/60 px-2.5 text-xs font-medium text-foreground"
            >
              <CurrentViewIcon className="size-3.5" />
              <span>{currentViewLabel}</span>
              <ChevronDown className="size-3 opacity-55" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40">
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
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Desktop Center Floating Sliding Views (>= 640px) */}
      <div className="workspace-header-views order-2 hidden min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex">
        <SlidingSegmentedControl
          ariaLabel="工作区视图"
          size="sm"
          className="shrink-0"
          value={workspaceView === "terminal" ? ("" as WorkspaceView) : workspaceView}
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
              shortLabel: "终端",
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
            }
          ]}
        />
        {workspaceView === "terminal" ? (
          <span
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 text-xs font-medium text-foreground"
            aria-current="page"
          >
            <TerminalSquare className="size-3.5" />
            终端
          </span>
        ) : null}
      </div>

      <div className="workspace-header-actions order-3 flex shrink-0 items-center gap-1 sm:order-3">
        <HostResourceStatus host={host} className="hidden lg:inline-flex" />
        <RecentSessionsToggle tone="header" open={recentOpen} onToggle={onToggleRecent} />
        <ThemeSwitch />
        {activeSession ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8 shrink-0 rounded-full"
                aria-label="Session 更多操作"
              >
                <MoreHorizontal className="size-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              className="w-48"
              onCloseAutoFocus={(event) => {
                if (renamingSessionId === activeSession.id) {
                  event.preventDefault();
                  sessionTitleInputRef.current?.focus();
                }
              }}
            >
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
                恢复最近检查点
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
        ) : null}
      </div>
    </header>
  );
}
