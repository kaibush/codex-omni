import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction
} from "react";
import { useQueries } from "@tanstack/react-query";
import { numberedDuplicateTitles } from "@codex-omni/protocol";
import {
  Activity,
  Archive,
  ArchiveRestore,
  ArrowUpDown,
  Blocks,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Download,
  Folder,
  FolderInput,
  FolderPlus,
  GitFork,
  History,
  KeyRound,
  ListChecks,
  LoaderCircle,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Search,
  Settings,
  ShieldQuestion,
  Star,
  TerminalSquare,
  Trash2,
  Wifi,
  WifiOff
} from "lucide-react";
import { toast } from "sonner";
import { BrandMark } from "@/components/BrandMark";
import { ClientIcon } from "@/components/ClientIcon";
import { SessionIcon } from "@/components/SessionIcon";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyMenuItemProps } from "@/lib/clipboard";
import { requestSystemUpdateCheck } from "@/lib/system-update";
import { sessionListTime, type SessionListSort } from "@/lib/session-title";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import type { HostInfo, Project, Session } from "@/types";
import { SESSION_COLORS, SESSION_ICONS, sessionIcon } from "./session-appearance";
import { groupProjectSessions, projectSessionsQuery } from "./project-sessions";
import {
  clampSidebarWidth,
  loadExpandedProjectIds,
  persistExpandedProjectIds,
  toggleExpandedProjectId,
  type ConnectionState,
  type WorkspaceView
} from "./workspace-model";

function SettingsToolsMenu({
  projectId,
  side = "top",
  align = "start",
  setTaskBoardOpen,
  setKnowledgeOpen,
  setSkillsOpen,
  setScheduleOpen,
  setApprovalOpen,
  setSettingsOpen,
  children
}: {
  projectId: string;
  side?: "top" | "right" | "bottom" | "left";
  align?: "start" | "center" | "end";
  setTaskBoardOpen: (open: boolean) => void;
  setKnowledgeOpen: (open: boolean) => void;
  setSkillsOpen: (open: boolean) => void;
  setScheduleOpen: (open: boolean) => void;
  setApprovalOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align={align} className="min-w-48">
        <DropdownMenuItem disabled={!projectId} onSelect={() => setTaskBoardOpen(true)}>
          <ListChecks />
          任务看板
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setApprovalOpen(true)}>
          <ShieldQuestion />
          审批审计
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!projectId} onSelect={() => setKnowledgeOpen(true)}>
          <BookOpen />
          项目规则
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!projectId} onSelect={() => setSkillsOpen(true)}>
          <Blocks />
          Skills / MCP
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!projectId} onSelect={() => setScheduleOpen(true)}>
          <Clock3 />
          定时任务
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setSettingsOpen(true)}>
          <Settings />
          系统信息
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function WorkspaceSidebar({
  sidebar,
  isMobile,
  sidebarCollapsed,
  sidebarWidth,
  setSidebar,
  setSidebarCollapsed,
  setSidebarWidth,
  beginNewSession,
  startSessionPending,
  projectId,
  setPaletteOpen,
  showArchived,
  setShowArchived,
  setNewProject,
  projectList,
  projectSort,
  setProjectSort,
  sessionSort,
  setSessionSort,
  openWorkspace,
  renamingProjectId,
  setRenamingProjectId,
  projectRenameDraft,
  setProjectRenameDraft,
  saveProjectName,
  beginRenameProject,
  beginChangeProjectPath,
  updateProject,
  deleteProject,
  projectSessions,
  sessionId,
  workspaceView,
  sessionLoading,
  providerNames,
  renamingSessionId,
  setRenamingSessionId,
  renameDraft,
  setRenameDraft,
  saveSessionTitle,
  beginRenameSession,
  startSessionLongPress,
  cancelSessionLongPress,
  forkSessionFrom,
  updateSession,
  archiveSession,
  exportSession,
  copySession,
  onDeleteSessions,
  deletingSessions,
  activeRunsCount,
  pendingApprovalCount,
  connection,
  setTaskBoardOpen,
  setKnowledgeOpen,
  setSkillsOpen,
  setScheduleOpen,
  setRunningCenterOpen,
  setApprovalOpen,
  setProviderManager,
  setSettingsOpen,
  providersCount,
  host
}: {
  sidebar: boolean;
  isMobile: boolean;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  setSidebar: Dispatch<SetStateAction<boolean>>;
  setSidebarCollapsed: Dispatch<SetStateAction<boolean>>;
  setSidebarWidth: Dispatch<SetStateAction<number>>;
  beginNewSession: () => void;
  startSessionPending: boolean;
  projectId: string;
  setPaletteOpen: (open: boolean) => void;
  showArchived: boolean;
  setShowArchived: Dispatch<SetStateAction<boolean>>;
  setNewProject: (open: boolean) => void;
  projectList: Project[];
  projectSort: "created" | "updated";
  setProjectSort: (value: "created" | "updated") => void;
  sessionSort: SessionListSort;
  setSessionSort: (value: SessionListSort) => void;
  openWorkspace: (
    projectId: string,
    sessionId?: string,
    replace?: boolean,
    view?: "chat" | "files" | "git" | "terminal" | "terminal-chat"
  ) => void;
  renamingProjectId: string;
  setRenamingProjectId: Dispatch<SetStateAction<string>>;
  projectRenameDraft: string;
  setProjectRenameDraft: Dispatch<SetStateAction<string>>;
  saveProjectName: (id: string) => void;
  beginRenameProject: (project: Project) => void;
  beginChangeProjectPath: (project: Project) => void;
  updateProject: {
    mutate: (input: {
      id: string;
      changes: { name?: string; path?: string; pinned?: boolean };
    }) => void;
  };
  deleteProject: { mutate: (id: string) => void };
  projectSessions: Session[];
  sessionId: string;
  workspaceView: WorkspaceView;
  sessionLoading: boolean;
  providerNames: Map<string, string>;
  renamingSessionId: string;
  setRenamingSessionId: Dispatch<SetStateAction<string>>;
  renameDraft: string;
  setRenameDraft: Dispatch<SetStateAction<string>>;
  saveSessionTitle: (id: string) => void;
  beginRenameSession: (session: Session) => void;
  startSessionLongPress: (session: Session) => void;
  cancelSessionLongPress: () => void;
  forkSessionFrom: (messageId?: string, sourceId?: string) => void;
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
  onDeleteSessions: (sessions: Session[], onSuccess?: () => void) => void;
  deletingSessions: boolean;
  activeRunsCount: number;
  pendingApprovalCount: number;
  connection: ConnectionState;
  setTaskBoardOpen: (open: boolean) => void;
  setKnowledgeOpen: (open: boolean) => void;
  setSkillsOpen: (open: boolean) => void;
  setScheduleOpen: (open: boolean) => void;
  setRunningCenterOpen: (open: boolean) => void;
  setApprovalOpen: (open: boolean) => void;
  setProviderManager: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  providersCount: number;
  host?: HostInfo | undefined;
}) {
  const [expandedProjectIds, setExpandedProjectIds] = useState<string[]>(() =>
    loadExpandedProjectIds()
  );
  const [selectingProjectId, setSelectingProjectId] = useState("");
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [locateTarget, setLocateTarget] = useState<{
    projectId: string;
    sessionId: string;
  } | null>(null);
  const projectListRef = useRef<HTMLDivElement>(null);
  const currentProjectRef = useRef<HTMLDivElement>(null);
  const currentSessionRef = useRef<HTMLDivElement>(null);
  const sessionTitleInputRef = useRef<HTMLInputElement>(null);
  const expandedProjects = projectList.filter((project) => expandedProjectIds.includes(project.id));
  const sessionQueries = useQueries({
    queries: expandedProjects.map((project) => ({
      ...projectSessionsQuery(project.id),
      enabled: sidebar && (!sidebarCollapsed || isMobile),
      refetchInterval: 30_000
    }))
  });
  const projectQueries = new Map(
    expandedProjects.map((project, index) => [project.id, sessionQueries[index]!])
  );
  const archivedCount = sessionQueries.reduce(
    (count, query) => count + (query.data?.filter((session) => session.archivedAt).length ?? 0),
    0
  );
  const selectionSessions = projectQueries.get(selectingProjectId)?.data ?? [];
  const selectionGroups = groupProjectSessions(selectionSessions, sessionSort, showArchived);
  const selectionTitles = numberedDuplicateTitles(
    selectionSessions.filter((session) => session.kind === "terminal-chat")
  );
  const selectingProjectExpanded = expandedProjects.some(
    (project) => project.id === selectingProjectId
  );
  const openHome = () => {
    openWorkspace("", "", false, "chat");
    if (isMobile) setSidebar(false);
  };
  const openTerminal = () => {
    if (!projectId) return;
    openWorkspace(projectId, sessionId, false, "terminal");
    if (isMobile) setSidebar(false);
  };
  useEffect(() => {
    setSelectingProjectId("");
    setSelectedSessionIds([]);
  }, [projectId]);
  useEffect(() => {
    if (selectingProjectExpanded) return;
    setSelectingProjectId("");
    setSelectedSessionIds([]);
  }, [selectingProjectExpanded]);
  const visibleSessionIds = selectionGroups.flatMap((group) =>
    group.items.map((session) => session.id)
  );
  const selectedSessions = selectionSessions.filter(
    (session) => selectedSessionIds.includes(session.id) && visibleSessionIds.includes(session.id)
  );
  const allVisibleSelected =
    visibleSessionIds.length > 0 &&
    visibleSessionIds.every((id) => selectedSessionIds.includes(id));
  const toggleSessionSelected = (id: string) => {
    setSelectedSessionIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id]
    );
  };
  const stopSelectingSessions = () => {
    setSelectingProjectId("");
    setSelectedSessionIds([]);
  };
  const expandProject = (id: string) => {
    setExpandedProjectIds((current) => {
      if (current.includes(id)) return current;
      const next = [...current, id];
      persistExpandedProjectIds(next);
      return next;
    });
  };
  const openProject = (id: string) => {
    expandProject(id);
    openWorkspace(id, "", false, "chat");
    if (isMobile) setSidebar(false);
  };
  const toggleProjectExpanded = (id: string) => {
    setExpandedProjectIds((current) => {
      const next = toggleExpandedProjectId(current, id);
      persistExpandedProjectIds(next);
      return next;
    });
  };
  const locateCurrentProject = () => {
    if (!projectId) return;
    expandProject(projectId);
    setSidebarCollapsed(false);
    setLocateTarget({ projectId, sessionId });
  };
  // Wait for expansion and session loading to mount the current conversation row.
  useEffect(() => {
    if (!locateTarget) return;
    const container = projectListRef.current;
    const projectRow = currentProjectRef.current;
    if (
      locateTarget.projectId !== projectId ||
      locateTarget.sessionId !== sessionId ||
      !container ||
      !projectRow
    ) {
      setLocateTarget(null);
      return;
    }
    const query = projectQueries.get(projectId);
    if (sessionId && query?.isPending) return;
    const currentSession = (query?.data ?? projectSessions).find((s) => s.id === sessionId);
    if (currentSession?.archivedAt && !showArchived) {
      setShowArchived(true);
      return;
    }
    const target = currentSessionRef.current ?? projectRow;
    const targetBounds = target.getBoundingClientRect();
    const containerBounds = container.getBoundingClientRect();
    container.scrollTo({
      top:
        container.scrollTop +
        targetBounds.top -
        containerBounds.top -
        (container.clientHeight - targetBounds.height) / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth"
    });
    setLocateTarget(null);
  });
  const locateCurrentProjectButton = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={sessionId ? "定位当前对话" : "定位当前项目"}
          disabled={!projectList.some((project) => project.id === projectId)}
          onClick={locateCurrentProject}
        >
          <MessageSquare data-icon="inline-start" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side={sidebarCollapsed && !isMobile ? "right" : "top"}>
        {sessionId ? "展开所在项目并定位当前对话" : "展开并定位当前项目"}
      </TooltipContent>
    </Tooltip>
  );

  return (
    <>
      {isMobile && sidebar && (
        <button
          type="button"
          aria-label="关闭项目侧栏"
          className="fixed inset-0 z-30 bg-black/45 backdrop-blur-sm"
          onClick={() => setSidebar(false)}
        />
      )}
      {sidebar && (
        <aside
          className={`workspace-sidebar fixed inset-y-0 left-0 z-40 flex shrink-0 flex-col shadow-2xl md:relative md:z-auto md:shadow-none ${
            sidebarCollapsed && !isMobile
              ? "is-collapsed w-12"
              : isMobile
                ? "w-[min(88vw,20rem)]"
                : ""
          }`}
          style={sidebarCollapsed || isMobile ? undefined : { width: sidebarWidth }}
        >
          <div
            className={`flex h-12 shrink-0 items-center border-b border-border ${
              sidebarCollapsed && !isMobile ? "justify-center px-1" : "gap-2.5 px-2.5"
            }`}
          >
            {!(sidebarCollapsed && !isMobile) ? (
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="最近对话首页"
                title="最近对话首页"
                onClick={openHome}
              >
                <BrandMark className="size-8 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm">Codex Omni</b>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    项目与会话工作台
                  </span>
                </span>
              </button>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="size-8 shrink-0"
              aria-label={sidebarCollapsed && !isMobile ? "展开项目侧栏" : "折叠项目侧栏"}
              onClick={() => {
                if (isMobile) setSidebar(false);
                else setSidebarCollapsed((value) => !value);
              }}
            >
              {sidebarCollapsed && !isMobile ? (
                <PanelLeftOpen className="size-4 shrink-0" />
              ) : (
                <PanelLeftClose className="size-4 shrink-0" />
              )}
            </Button>
          </div>
          {sidebarCollapsed && !isMobile ? (
            <div className="flex min-h-0 flex-1 flex-col items-center gap-1 px-1 py-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon"
                    variant="ghost"
                    className={`size-8 shrink-0 rounded-lg${!projectId ? " bg-sidebar-accent" : ""}`}
                    aria-label="最近对话首页"
                    onClick={openHome}
                  >
                    <History className="size-4 shrink-0" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">最近对话首页</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon"
                    className="size-8 shrink-0"
                    onClick={beginNewSession}
                    disabled={!projectId || startSessionPending}
                    aria-label="新建对话"
                  >
                    <MessageSquarePlus className="size-4 shrink-0" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">新建对话</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon"
                    variant="outline"
                    className="size-8 shrink-0"
                    onClick={() => setPaletteOpen(true)}
                    aria-label="搜索所有"
                  >
                    <Search className="size-4 shrink-0" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">搜索所有</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    size="icon"
                    variant={workspaceView === "terminal" ? "secondary" : "ghost"}
                    className="size-8 shrink-0"
                    disabled={!projectId}
                    aria-label="打开终端"
                    onClick={openTerminal}
                  >
                    <TerminalSquare className="size-4 shrink-0" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent side="right">终端</TooltipContent>
              </Tooltip>
              <div className="mt-1 flex min-h-0 w-full flex-1 flex-col items-center gap-1 overflow-auto">
                {projectList.map((project) => {
                  const running = (project.id === projectId ? projectSessions : []).some(
                    (session) => session.status === "running"
                  );
                  return (
                    <Tooltip key={project.id}>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          className={`relative grid size-8 shrink-0 place-items-center rounded-lg ${
                            project.id === projectId
                              ? "bg-sidebar-accent text-foreground"
                              : "text-muted-foreground hover:bg-muted"
                          }`}
                          aria-label={project.name}
                          onClick={() => {
                            openProject(project.id);
                            setSidebarCollapsed(false);
                          }}
                        >
                          <Folder className="size-4 shrink-0" />
                          {project.pinnedAt ? (
                            <Star className="absolute -right-0.5 -top-0.5 size-2.5 fill-amber-400 text-amber-400" />
                          ) : null}
                          {running ? (
                            <span className="absolute bottom-1 right-1 size-1.5 rounded-full bg-emerald-500" />
                          ) : null}
                        </button>
                      </TooltipTrigger>
                      <TooltipContent side="right">
                        {project.name}
                        {running ? " · 运行中" : ""}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
              <div className="mt-auto flex flex-col items-center gap-1 pb-2">
                {locateCurrentProjectButton}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="relative grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
                      aria-label="运行中心"
                      onClick={() => setRunningCenterOpen(true)}
                    >
                      <Activity className="size-4 shrink-0" />
                      {activeRunsCount > 0 ? (
                        <span className="absolute -right-0.5 -top-0.5 rounded-full bg-primary px-1 text-[9px] text-primary-foreground">
                          {activeRunsCount}
                        </span>
                      ) : null}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">运行中 {activeRunsCount}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="relative grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
                      aria-label="供应商"
                      onClick={() => setProviderManager(true)}
                    >
                      <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                        <ClientIcon client="codex" className="size-3.5" />
                        <ClientIcon client="claude-code" className="size-3.5" />
                      </span>
                      {providersCount > 0 ? (
                        <span className="absolute -right-0.5 -top-0.5 rounded-full bg-muted px-1 text-[9px] text-muted-foreground">
                          {providersCount}
                        </span>
                      ) : null}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">
                    Codex / Claude Code · 供应商 {providersCount}
                  </TooltipContent>
                </Tooltip>
                <SettingsToolsMenu
                  projectId={projectId}
                  side="right"
                  align="end"
                  setTaskBoardOpen={setTaskBoardOpen}
                  setKnowledgeOpen={setKnowledgeOpen}
                  setSkillsOpen={setSkillsOpen}
                  setScheduleOpen={setScheduleOpen}
                  setApprovalOpen={setApprovalOpen}
                  setSettingsOpen={setSettingsOpen}
                >
                  <button
                    type="button"
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted"
                    aria-label="系统设置"
                    title={host?.app.version ? `系统设置 · v${host.app.version}` : "系统设置"}
                  >
                    <Settings className="size-4 shrink-0" />
                  </button>
                </SettingsToolsMenu>
              </div>
            </div>
          ) : (
            <>
              <div className="shrink-0 px-2.5 pb-1.5 pt-2.5">
                <Button
                  className="w-full justify-start"
                  onClick={beginNewSession}
                  disabled={!projectId || startSessionPending}
                >
                  <MessageSquarePlus className="size-4" />
                  新建对话
                </Button>
                <button
                  type="button"
                  className="mt-1.5 flex h-8 w-full items-center gap-2 rounded-lg border border-border bg-background px-2.5 text-left text-xs text-muted-foreground hover:bg-muted"
                  onClick={() => setPaletteOpen(true)}
                >
                  <Search className="size-3.5" />
                  <span className="min-w-0 flex-1 truncate">搜索所有</span>
                  <kbd className="command-kbd">
                    {typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
                      ? "⌘K"
                      : "Ctrl+K"}
                  </kbd>
                </button>
                <button
                  type="button"
                  className={`mt-1 flex h-8 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs disabled:pointer-events-none disabled:opacity-50 ${
                    workspaceView === "terminal"
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                  disabled={!projectId}
                  aria-label="打开终端"
                  onClick={openTerminal}
                >
                  <TerminalSquare className="size-3.5" />
                  <span className="min-w-0 flex-1 truncate">终端</span>
                </button>
                <button
                  type="button"
                  className={`mt-1 flex h-7 w-full items-center gap-2 rounded-lg px-2.5 text-left text-xs ${
                    showArchived
                      ? "bg-primary/10 font-medium text-primary"
                      : "text-muted-foreground hover:bg-muted"
                  }`}
                  onClick={() => setShowArchived((value) => !value)}
                >
                  {showArchived ? (
                    <ArchiveRestore className="size-3.5" />
                  ) : (
                    <Archive className="size-3.5" />
                  )}
                  <span className="min-w-0 flex-1 truncate">
                    {showArchived ? "隐藏归档" : "显示归档"}
                  </span>
                  <span className="tabular-nums" title="已展开项目中的归档会话">
                    {archivedCount}
                  </span>
                </button>
              </div>
              <div ref={projectListRef} className="mt-1 min-h-0 flex-1 overflow-auto px-2 pb-1.5">
                <div className="mb-1 flex items-center gap-0.5 px-1 text-[11px] font-medium tracking-wider text-muted-foreground/70 uppercase">
                  <span className="min-w-0 flex-1 truncate">工程项目</span>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        type="button"
                        className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="工程排序规则"
                        title={projectSort === "updated" ? "最近更新" : "创建时间"}
                      >
                        <ArrowUpDown className="size-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-36">
                      <DropdownMenuItem onSelect={() => setProjectSort("created")}>
                        创建时间
                        {projectSort === "created" ? <Check className="ms-auto size-3.5" /> : null}
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setProjectSort("updated")}>
                        最近更新
                        {projectSort === "updated" ? <Check className="ms-auto size-3.5" /> : null}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <button
                    type="button"
                    className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                    aria-label="新建工程"
                    onClick={() => setNewProject(true)}
                  >
                    <FolderPlus className="size-3.5" />
                  </button>
                </div>
                {projectList.map((project) => {
                  const query = projectQueries.get(project.id);
                  const projectSessions = query?.data ?? [];
                  const sessionGroups = groupProjectSessions(
                    projectSessions,
                    sessionSort,
                    showArchived
                  );
                  const sessionDisplayTitles = numberedDuplicateTitles(
                    projectSessions.filter((session) => session.kind === "terminal-chat")
                  );
                  const selectingSessions = selectingProjectId === project.id;
                  return (
                    <div key={project.id} className="mb-1" data-project-id={project.id}>
                      <div
                        ref={project.id === projectId ? currentProjectRef : undefined}
                        className={`project-row group flex w-full items-center gap-0.5 rounded-lg px-1 py-1 text-sm ${project.id === projectId ? "active font-medium" : ""}`}
                      >
                        {renamingProjectId === project.id ? (
                          <Input
                            autoFocus
                            value={projectRenameDraft}
                            onChange={(event) => setProjectRenameDraft(event.target.value)}
                            onBlur={() => saveProjectName(project.id)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter") saveProjectName(project.id);
                              if (event.key === "Escape") {
                                setRenamingProjectId("");
                                setProjectRenameDraft("");
                              }
                            }}
                            className="h-7 min-w-0 flex-1 px-2 text-sm"
                            aria-label="编辑工程名称"
                          />
                        ) : (
                          <>
                            <button
                              type="button"
                              aria-label={
                                expandedProjectIds.includes(project.id)
                                  ? `折叠 ${project.name}`
                                  : `展开 ${project.name}`
                              }
                              aria-expanded={expandedProjectIds.includes(project.id)}
                              aria-controls={`project-sessions-${project.id}`}
                              className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleProjectExpanded(project.id);
                              }}
                            >
                              {expandedProjectIds.includes(project.id) ? (
                                <ChevronDown className="size-3" />
                              ) : (
                                <ChevronRight className="size-3" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={project.name}
                              title="打开工程对话"
                              onClick={() => openProject(project.id)}
                              onDoubleClick={(event) => {
                                event.preventDefault();
                                beginRenameProject(project);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-0.5 text-left"
                            >
                              <Folder className="size-4 shrink-0 text-primary" />
                              <span className="min-w-0 truncate">
                                <span className="block truncate">
                                  {project.pinnedAt ? "★ " : ""}
                                  {project.name}
                                </span>
                                <span className="block truncate text-[10px] font-normal text-muted-foreground">
                                  {formatCompactDateTime(
                                    projectSort === "updated"
                                      ? project.updatedAt
                                      : project.createdAt
                                  )}
                                </span>
                              </span>
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          aria-label={project.pinnedAt ? "取消收藏" : "收藏工程"}
                          className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
                          onClick={(event) => {
                            event.stopPropagation();
                            updateProject.mutate({
                              id: project.id,
                              changes: { pinned: !project.pinnedAt }
                            });
                          }}
                        >
                          <Star
                            className={`size-3.5 ${project.pinnedAt ? "fill-amber-400 text-amber-400" : ""}`}
                          />
                        </button>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={`${project.name} 菜单`}
                              className="shrink-0 rounded-md p-1 text-muted-foreground opacity-100 hover:bg-accent md:opacity-0 md:group-hover:opacity-100"
                            >
                              <MoreHorizontal className="size-3.5" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => openProject(project.id)}>
                              <Folder /> 打开项目
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem onSelect={() => beginRenameProject(project)}>
                              <Pencil /> 重命名
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => beginChangeProjectPath(project)}>
                              <FolderInput /> 切换路径
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() =>
                                updateProject.mutate({
                                  id: project.id,
                                  changes: { pinned: !project.pinnedAt }
                                })
                              }
                            >
                              <Star /> {project.pinnedAt ? "取消收藏" : "收藏"}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              {...copyMenuItemProps(project.displayPath, (copied) =>
                                copied ? toast.success("已复制路径") : toast.error("复制失败")
                              )}
                            >
                              <Copy /> 复制路径
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              onSelect={() => {
                                if (
                                  !window.confirm(
                                    `删除项目「${project.name}」及其对话？磁盘上的项目文件不会删除。`
                                  )
                                )
                                  return;
                                deleteProject.mutate(project.id);
                              }}
                            >
                              <Trash2 /> 删除
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                      {expandedProjectIds.includes(project.id) && (
                        <div
                          id={`project-sessions-${project.id}`}
                          role="group"
                          className="ml-4 mt-0.5 border-l border-border pl-1.5"
                          aria-label={`${project.name} 的会话`}
                        >
                          <div className="mb-0.5 flex items-center justify-between gap-1 px-1">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className="flex h-8 min-w-0 items-center gap-1 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-label="对话排序规则"
                                  title={sessionSort === "updated" ? "更新时间" : "创建时间"}
                                >
                                  <ArrowUpDown className="size-3.5 shrink-0" />
                                  <span className="truncate">
                                    {sessionSort === "updated" ? "更新时间" : "创建时间"}
                                  </span>
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="min-w-36">
                                <DropdownMenuItem onSelect={() => setSessionSort("created")}>
                                  创建时间
                                  {sessionSort === "created" ? (
                                    <Check className="ms-auto size-3.5" />
                                  ) : null}
                                </DropdownMenuItem>
                                <DropdownMenuItem onSelect={() => setSessionSort("updated")}>
                                  更新时间
                                  {sessionSort === "updated" ? (
                                    <Check className="ms-auto size-3.5" />
                                  ) : null}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            <button
                              type="button"
                              className={`h-8 rounded-lg px-2.5 text-xs ${
                                selectingSessions
                                  ? "bg-muted text-foreground"
                                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
                              }`}
                              aria-pressed={selectingSessions}
                              onClick={() => {
                                if (selectingSessions) stopSelectingSessions();
                                else {
                                  setSelectingProjectId(project.id);
                                  setSelectedSessionIds([]);
                                }
                              }}
                            >
                              {selectingSessions ? "完成" : "多选"}
                            </button>
                          </div>
                          {query?.isPending ? (
                            <p
                              role="status"
                              className="flex items-center gap-2 px-3 py-4 text-xs text-muted-foreground"
                            >
                              <LoaderCircle className="size-3.5 animate-spin" /> 正在加载会话…
                            </p>
                          ) : null}
                          {query?.isError ? (
                            <Alert className="rounded-lg px-2 py-1">
                              <AlertDescription className="flex items-center justify-between gap-1">
                                <span>会话加载失败</span>
                                <Button variant="ghost" onClick={() => void query.refetch()}>
                                  重试
                                </Button>
                              </AlertDescription>
                            </Alert>
                          ) : null}
                          {sessionGroups.map((group) => (
                            <section key={group.key} className="mb-1">
                              <div className="flex h-5 items-center px-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                                {group.label} · {group.items.length}
                              </div>
                              {group.items.map((s) => {
                                const displayTitle = sessionDisplayTitles?.get(s.id) ?? s.title;
                                return (
                                  <div
                                    key={s.id}
                                    ref={s.id === sessionId ? currentSessionRef : undefined}
                                    className={`session-row group my-px flex min-h-8 w-full items-center gap-0.5 rounded-md px-1 py-0.5 text-xs ${
                                      s.id === sessionId ? "active" : "text-muted-foreground"
                                    } ${s.archivedAt ? "opacity-75" : ""}`}
                                    style={
                                      s.color
                                        ? {
                                            boxShadow: `inset 3px 0 0 ${SESSION_COLORS.find((item) => item.id === s.color)?.swatch ?? "transparent"}`
                                          }
                                        : undefined
                                    }
                                  >
                                    {selectingSessions ? (
                                      <input
                                        type="checkbox"
                                        className="ml-1 size-4 shrink-0 accent-primary"
                                        checked={selectedSessionIds.includes(s.id)}
                                        aria-label={`选择 ${displayTitle}`}
                                        onChange={() => toggleSessionSelected(s.id)}
                                        onClick={(event) => event.stopPropagation()}
                                      />
                                    ) : null}
                                    {(() => {
                                      const Icon = sessionIcon(s.icon);
                                      return Icon ? (
                                        <Icon className="ml-1 size-3.5 shrink-0" />
                                      ) : (
                                        <span
                                          title={
                                            s.status === "running"
                                              ? "任务进行中"
                                              : s.status === "failed"
                                                ? "任务异常中断"
                                                : s.status === "cancelled"
                                                  ? "已手动终止"
                                                  : s.status === "interrupted"
                                                    ? "任务未完成（已中断）"
                                                    : "空闲"
                                          }
                                          className={`ml-1 size-1.5 shrink-0 rounded-full ${
                                            s.status === "running"
                                              ? "omni-pulse-dot bg-emerald-500 text-emerald-500"
                                              : s.status === "failed"
                                                ? "bg-red-500"
                                                : s.status === "cancelled"
                                                  ? "bg-muted-foreground"
                                                  : s.status === "interrupted"
                                                    ? "bg-amber-500"
                                                    : "bg-border"
                                          }`}
                                        />
                                      );
                                    })()}
                                    {renamingSessionId === s.id ? (
                                      <Input
                                        ref={sessionTitleInputRef}
                                        autoFocus
                                        value={renameDraft}
                                        onChange={(event) => setRenameDraft(event.target.value)}
                                        onBlur={() => saveSessionTitle(s.id)}
                                        onKeyDown={(event) => {
                                          if (event.key === "Enter") saveSessionTitle(s.id);
                                          if (event.key === "Escape") {
                                            setRenamingSessionId("");
                                            setRenameDraft("");
                                          }
                                        }}
                                        className="h-7 min-w-0 flex-1 px-2 text-xs"
                                        aria-label="重命名 Session"
                                      />
                                    ) : (
                                      <button
                                        type="button"
                                        title={displayTitle}
                                        onClick={() => {
                                          if (selectingSessions) {
                                            toggleSessionSelected(s.id);
                                            return;
                                          }
                                          openWorkspace(
                                            s.projectId,
                                            s.id,
                                            false,
                                            s.kind === "terminal-chat" ? "terminal-chat" : "chat"
                                          );
                                          if (isMobile) setSidebar(false);
                                        }}
                                        onDoubleClick={() => {
                                          if (!selectingSessions) beginRenameSession(s);
                                        }}
                                        onContextMenu={(event) => {
                                          event.preventDefault();
                                          if (!selectingSessions) beginRenameSession(s);
                                        }}
                                        onTouchStart={() => {
                                          if (!selectingSessions) startSessionLongPress(s);
                                        }}
                                        onTouchEnd={cancelSessionLongPress}
                                        onTouchMove={cancelSessionLongPress}
                                        onTouchCancel={cancelSessionLongPress}
                                        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md px-1 py-0.5 text-left"
                                      >
                                        <SessionIcon session={s} className="size-3.5" labelled />
                                        <span className="min-w-0 flex-1">
                                          <span className="flex items-center gap-1">
                                            {s.pinnedAt ? (
                                              <Pin className="size-3 shrink-0 text-primary" />
                                            ) : null}
                                            <span className="truncate">{displayTitle}</span>
                                            {s.id === sessionId && sessionLoading && (
                                              <LoaderCircle className="size-3 shrink-0 animate-spin text-primary" />
                                            )}
                                          </span>
                                          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground">
                                            <span
                                              className="truncate font-mono"
                                              title={`${sessionSort === "created" ? "创建于" : "更新于"} ${formatDateTime(sessionListTime(s, sessionSort))}`}
                                            >
                                              {formatCompactDateTime(
                                                sessionListTime(s, sessionSort)
                                              )}
                                            </span>
                                            {s.providerId ? (
                                              <span className="truncate">
                                                · {providerNames.get(s.providerId)}
                                              </span>
                                            ) : null}
                                          </span>
                                        </span>
                                      </button>
                                    )}
                                    {!selectingSessions ? (
                                      <DropdownMenu>
                                        <DropdownMenuTrigger asChild>
                                          <button
                                            type="button"
                                            className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground opacity-100 hover:bg-accent hover:text-foreground md:opacity-0 md:group-hover:opacity-100"
                                            aria-label={`${displayTitle} 的更多操作`}
                                          >
                                            <MoreHorizontal className="size-3.5" />
                                          </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent
                                          align="end"
                                          className="w-48"
                                          onCloseAutoFocus={(event) => {
                                            if (renamingSessionId === s.id) {
                                              event.preventDefault();
                                              sessionTitleInputRef.current?.focus();
                                            }
                                          }}
                                        >
                                          <DropdownMenuItem onSelect={() => beginRenameSession(s)}>
                                            <Pencil /> 重命名
                                          </DropdownMenuItem>
                                          <div className="flex flex-wrap gap-1 px-2 py-1.5">
                                            {SESSION_COLORS.map((color) => (
                                              <button
                                                key={color.id}
                                                type="button"
                                                className={`size-4 rounded-full ${color.className} ${s.color === color.id ? "ring-2 ring-offset-1 ring-foreground" : ""}`}
                                                aria-label={`颜色 ${color.id}`}
                                                onClick={() =>
                                                  updateSession.mutate({
                                                    id: s.id,
                                                    changes: {
                                                      color: s.color === color.id ? null : color.id
                                                    }
                                                  })
                                                }
                                              />
                                            ))}
                                          </div>
                                          <div className="flex flex-wrap gap-1 px-2 pb-1.5">
                                            {SESSION_ICONS.map((item) => {
                                              const Icon = item.icon;
                                              return (
                                                <button
                                                  key={item.id}
                                                  type="button"
                                                  className={`grid size-6 place-items-center rounded-md ${s.icon === item.id ? "bg-muted text-foreground" : "text-muted-foreground hover:bg-muted"}`}
                                                  aria-label={item.label}
                                                  onClick={() =>
                                                    updateSession.mutate({
                                                      id: s.id,
                                                      changes: {
                                                        icon: s.icon === item.id ? null : item.id
                                                      }
                                                    })
                                                  }
                                                >
                                                  <Icon className="size-3.5" />
                                                </button>
                                              );
                                            })}
                                          </div>
                                          <DropdownMenuItem
                                            onSelect={() => {
                                              const next = window.prompt(
                                                "标签，用逗号分隔",
                                                (s.tags ?? []).join(", ")
                                              );
                                              if (next == null) return;
                                              updateSession.mutate({
                                                id: s.id,
                                                changes: {
                                                  tags: next
                                                    .split(/[,，]/)
                                                    .map((item) => item.trim())
                                                    .filter(Boolean)
                                                    .slice(0, 8)
                                                }
                                              });
                                            }}
                                          >
                                            标签
                                            {(s.tags ?? []).length
                                              ? ` · ${(s.tags ?? []).join(" / ")}`
                                              : ""}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onSelect={() => {
                                              void forkSessionFrom(undefined, s.id);
                                            }}
                                          >
                                            <GitFork /> 从此处分叉
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onSelect={() =>
                                              updateSession.mutate({
                                                id: s.id,
                                                changes: { pinned: !s.pinnedAt }
                                              })
                                            }
                                          >
                                            {s.pinnedAt ? <PinOff /> : <Pin />}
                                            {s.pinnedAt ? "取消置顶" : "置顶"}
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onSelect={() => archiveSession(s, !s.archivedAt)}
                                          >
                                            {s.archivedAt ? <ArchiveRestore /> : <Archive />}
                                            {s.archivedAt ? "恢复归档" : "归档"}
                                          </DropdownMenuItem>
                                          <DropdownMenuSeparator />
                                          {s.kind !== "terminal-chat" ? (
                                            <DropdownMenuItem onSelect={() => copySession(s.id)}>
                                              <Copy /> 复制对话
                                            </DropdownMenuItem>
                                          ) : null}
                                          <DropdownMenuItem
                                            onSelect={() => exportSession(s.id, "markdown")}
                                          >
                                            <Download /> 导出 Markdown
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            onSelect={() => exportSession(s.id, "json")}
                                          >
                                            <Download /> 导出 JSON
                                          </DropdownMenuItem>
                                          <DropdownMenuItem
                                            {...copyMenuItemProps(s.id, (copied) =>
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
                                            onSelect={() =>
                                              onDeleteSessions([{ ...s, title: displayTitle }])
                                            }
                                          >
                                            <Trash2 /> 删除
                                          </DropdownMenuItem>
                                        </DropdownMenuContent>
                                      </DropdownMenu>
                                    ) : null}
                                  </div>
                                );
                              })}
                              {group.key === "archived" && group.items.length === 0 ? (
                                <p className="px-2 py-3 text-[11px] text-muted-foreground">
                                  暂无归档会话
                                </p>
                              ) : null}
                            </section>
                          ))}
                          {query?.isSuccess &&
                          sessionGroups.every((group) => group.items.length === 0) ? (
                            <p className="px-3 py-6 text-center text-[11px] text-muted-foreground">
                              暂无会话
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {selectingProjectId ? (
                <div className="shrink-0 border-t border-border bg-background px-2 py-2">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="h-8 shrink-0 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                      onClick={stopSelectingSessions}
                    >
                      完成
                    </button>
                    <button
                      type="button"
                      className="h-8 shrink-0 rounded-lg px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
                      disabled={!visibleSessionIds.length || deletingSessions}
                      onClick={() =>
                        setSelectedSessionIds(allVisibleSelected ? [] : visibleSessionIds)
                      }
                    >
                      {allVisibleSelected ? "取消全选" : "全选"}
                    </button>
                    <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                      已选 {selectedSessions.length}
                    </span>
                    <Button
                      type="button"
                      variant="destructive"
                      className="h-8 shrink-0 rounded-lg px-3"
                      disabled={!selectedSessions.length || deletingSessions}
                      onClick={() => {
                        onDeleteSessions(
                          selectedSessions.map((session) => ({
                            ...session,
                            title: selectionTitles.get(session.id) ?? session.title
                          })),
                          stopSelectingSessions
                        );
                      }}
                    >
                      {deletingSessions ? "删除中" : "删除"}
                    </Button>
                  </div>
                </div>
              ) : null}
              <div className="shrink-0 border-t border-border bg-background/60 p-2 pb-[max(.5rem,env(safe-area-inset-bottom))]">
                <div className="mb-1 flex items-center gap-1">
                  <div className="sidebar-status-strip min-w-0 flex-1" aria-label="工作台状态">
                    <span title="运行中的 Session">
                      <Activity className="size-3" />
                      运行中 {activeRunsCount}
                    </span>
                    <span title="待审批">
                      <ShieldQuestion className="size-3" />
                      待审批 {pendingApprovalCount}
                    </span>
                    <span
                      title={
                        connection === "connected"
                          ? "服务已连接"
                          : connection === "reconnecting"
                            ? "正在重连"
                            : connection === "connecting"
                              ? "正在连接"
                              : "服务已断开"
                      }
                    >
                      {connection === "connected" ? (
                        <Wifi className="size-3 text-emerald-500" />
                      ) : connection === "disconnected" ? (
                        <WifiOff className="size-3 text-red-500" />
                      ) : (
                        <LoaderCircle className="size-3 animate-spin text-amber-500" />
                      )}
                      {connection === "connected"
                        ? "已连接"
                        : connection === "reconnecting"
                          ? "重连中"
                          : connection === "connecting"
                            ? "连接中"
                            : "已断开"}
                    </span>
                  </div>
                  {locateCurrentProjectButton}
                </div>
                <div className="sidebar-tools">
                  <button
                    type="button"
                    onClick={() => setRunningCenterOpen(true)}
                    className="sidebar-action"
                  >
                    <Activity />
                    运行中心
                    <span className="ml-auto rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                      {activeRunsCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProviderManager(true)}
                    className="sidebar-action"
                    aria-label="供应商"
                  >
                    <KeyRound />
                    供应商
                    <span className="ml-auto flex shrink-0 items-center gap-2">
                      <ClientIcon client="codex" labelled />
                      <ClientIcon client="claude-code" labelled />
                      <span className="text-[10px] text-muted-foreground">{providersCount}</span>
                    </span>
                  </button>
                  <SettingsToolsMenu
                    projectId={projectId}
                    setTaskBoardOpen={setTaskBoardOpen}
                    setKnowledgeOpen={setKnowledgeOpen}
                    setSkillsOpen={setSkillsOpen}
                    setScheduleOpen={setScheduleOpen}
                    setApprovalOpen={setApprovalOpen}
                    setSettingsOpen={setSettingsOpen}
                  >
                    <button type="button" className="sidebar-action">
                      <Settings />
                      系统设置
                      <ChevronRight className="ml-auto size-4 text-muted-foreground" />
                    </button>
                  </SettingsToolsMenu>
                </div>
                {host ? (
                  <button
                    type="button"
                    className="sidebar-host"
                    title="检查更新"
                    aria-label={`检查更新 v${host.app.version}`}
                    onClick={() => requestSystemUpdateCheck()}
                  >
                    <span title={`版本 v${host.app.version}`}>v{host.app.version}</span>
                    <span>检查更新</span>
                  </button>
                ) : null}
              </div>
            </>
          )}
          {!(sidebarCollapsed || isMobile) ? (
            <div
              className="sidebar-resize-handle"
              role="separator"
              aria-orientation="vertical"
              aria-label="调整侧栏宽度"
              onPointerDown={(event) => {
                event.preventDefault();
                const handle = event.currentTarget;
                handle.classList.add("is-dragging");
                const startX = event.clientX;
                const startWidth = sidebarWidth;
                const move = (next: PointerEvent) => {
                  setSidebarWidth(clampSidebarWidth(startWidth + next.clientX - startX));
                };
                const up = () => {
                  handle.classList.remove("is-dragging");
                  window.removeEventListener("pointermove", move);
                  window.removeEventListener("pointerup", up);
                };
                window.addEventListener("pointermove", move);
                window.addEventListener("pointerup", up);
              }}
            />
          ) : null}
        </aside>
      )}
    </>
  );
}
