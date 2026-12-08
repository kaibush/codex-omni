import { useRef, type Dispatch, type SetStateAction } from "react";
import {
  Archive,
  ArchiveRestore,
  Ban,
  BotMessageSquare,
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

  return (
    <header className="workspace-header flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-1.5 sm:gap-3 sm:px-5 xl:flex-nowrap xl:py-0">
      <div className="order-1 flex min-w-0 flex-1 items-center gap-2">
        {(!sidebar || isMobile) && (
          <Button
            size="icon"
            variant="ghost"
            className="size-8 shrink-0"
            aria-label="打开项目侧栏"
            onClick={() => setSidebar(true)}
          >
            <Menu className="size-4" />
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="flex min-w-0 items-center gap-2 text-sm font-semibold tracking-tight">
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
                    className="min-w-0 truncate text-left hover:text-primary"
                    onDoubleClick={() => beginRenameSession(activeSession)}
                    title="双击重命名"
                  >
                    {sessionDisplayTitle ?? activeSession.title}
                  </button>
                )}
                {runState && (
                  <span
                    className={`hidden shrink-0 items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[10px] font-medium sm:inline-flex ${
                      runState.reconnecting
                        ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                        : runState.status === "running"
                          ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                          : runState.status === "completed"
                            ? "border-border/70 bg-muted/80 text-muted-foreground"
                            : runState.status === "cancelled"
                              ? "border-border/70 bg-muted/80 text-muted-foreground"
                              : runState.status === "interrupted"
                                ? "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400"
                                : "border-destructive/25 bg-destructive/10 text-destructive"
                    }`}
                  >
                    {runState.status === "running" && (
                      <span
                        aria-hidden="true"
                        className="omni-pulse-dot size-1.5 rounded-full bg-current"
                      />
                    )}
                    {runState.reconnecting
                      ? `重连中 ${runState.reconnecting.attempt}/${runState.reconnecting.maxAttempts}`
                      : taskStatusLabel(runState.status)}
                  </span>
                )}
              </>
            ) : (
              <span className="min-w-0 truncate">{activeProject.name}</span>
            )}
          </h1>
          <p
            className="mt-0.5 hidden truncate text-[11px] leading-4 text-muted-foreground sm:block"
            title={[
              activeProject.displayPath,
              activeSession?.createdAt ? `会话 ${formatDateTime(activeSession.createdAt)}` : "",
              selectedProvider?.runtimeHome
                ? `客户端目录 ${selectedProvider.runtimeHome}`
                : runtimeClientHome
                  ? `客户端目录 ${runtimeClientHome}`
                  : ""
            ]
              .filter(Boolean)
              .join("\n")}
          >
            {[
              activeProject.displayPath,
              activeSession?.createdAt
                ? `会话 ${formatCompactDateTime(activeSession.createdAt)}`
                : "",
              runState && runState.status !== "running" && runElapsed ? `耗时 ${runElapsed}` : "",
              runFirstResponse ? `首响 ${runFirstResponse}` : "",
              runTokenLabel ? `tokens ${runTokenLabel}` : "",
              selectedProvider?.runtimeHome ?? runtimeClientHome
            ]
              .filter(Boolean)
              .join(" · ")}
            {runState?.status === "running" ? (
              <>
                {" · 耗时 "}
                <LiveDuration startedAt={runState.startedAt} />
              </>
            ) : null}
          </p>
        </div>
      </div>
      <div className="workspace-header-actions order-2 flex shrink-0 items-center gap-1 sm:order-3">
        <RecentSessionsToggle tone="header" open={recentOpen} onToggle={onToggleRecent} />
        <ThemeSwitch />
      </div>
      <div className="workspace-header-views order-3 flex w-full min-w-0 flex-nowrap items-center gap-1 overflow-x-auto sm:order-2 sm:w-auto">
        <Tabs
          className="shrink-0"
          value={workspaceView}
          onValueChange={(value) => changeWorkspaceView(value as WorkspaceView)}
        >
          <TabsList className="shrink-0">
            <TabsTrigger
              title="对话"
              aria-label="对话"
              value="chat"
              className="px-1.5 text-xs sm:px-3"
            >
              <MessageSquareText />
              <span className="hidden sm:inline">对话</span>
            </TabsTrigger>
            <TabsTrigger
              title="终端对话"
              aria-label="终端对话"
              value="terminal-chat"
              className="px-1.5 text-xs sm:px-3"
            >
              <BotMessageSquare />
              <span className="hidden sm:inline">终端对话</span>
            </TabsTrigger>
            <TabsTrigger
              title="文件"
              aria-label="文件"
              value="files"
              className="px-1.5 text-xs sm:px-3"
            >
              <Files />
              <span className="hidden sm:inline">{dirtyCount ? `文件 ${dirtyCount}` : "文件"}</span>
            </TabsTrigger>
            <TabsTrigger
              title="Git"
              aria-label="Git"
              value="git"
              className="px-1.5 text-xs sm:px-3"
            >
              <GitCompare />
              <span className="hidden sm:inline">{gitCount ? `Git ${gitCount}` : "Git"}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
        {workspaceView === "terminal" ? (
          <span
            className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-muted px-2.5 text-xs font-medium text-foreground"
            aria-current="page"
          >
            <TerminalSquare className="size-3.5" />
            终端
          </span>
        ) : null}
        {activeSession ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 shrink-0 sm:size-8"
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
        <HostResourceStatus host={host} className="ml-auto sm:pl-2" />
      </div>
    </header>
  );
}
