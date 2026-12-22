import {
  useEffect,
  useMemo,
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
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Blocks,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Clock3,
  Copy,
  Crosshair,
  Download,
  Folder,
  FolderInput,
  FolderKanban,
  FolderPlus,
  GitFork,
  History,
  KeyRound,
  Layers,
  ListChecks,
  ListTree,
  LoaderCircle,
  MessageSquarePlus,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Settings,
  ShieldQuestion,
  Star,
  TerminalSquare,
  Trash2,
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
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SlidingSegmentedControl } from "@/components/ui/motion-primitives";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { copyMenuItemProps } from "@/lib/clipboard";
import { requestSystemUpdateCheck } from "@/lib/system-update";
import { sessionListTime, type SessionListSort } from "@/lib/session-title";
import { formatCompactDateTime, formatDateTime } from "@/lib/utils";
import type { HostInfo, Project, ProjectGroup, Session } from "@/types";
import { SESSION_COLORS, SESSION_ICONS, sessionIcon } from "./session-appearance";
import { groupProjectSessions, projectSessionsQuery } from "./project-sessions";
import {
  UNGROUPED_SECTION_ID,
  buildGroupedProjectSections,
  readSidebarProjectViewMode,
  readUngroupedCollapsed,
  reorderGroupIds,
  writeSidebarProjectViewMode,
  writeUngroupedCollapsed,
  type SidebarProjectViewMode
} from "./project-groups";
import { ProjectGroupFormDialog, ProjectGroupIcon } from "./ProjectGroupDialog";
import {
  clampSidebarWidth,
  loadExpandedProjectIds,
  persistExpandedProjectIds,
  toggleExpandedProjectId,
  type ConnectionState,
  type WorkspaceView
} from "./workspace-model";

function workspaceMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "W";
  const parts = clean.split(/[-_\s/]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function SettingsToolsMenu({
  projectId,
  side = "top",
  align = "end",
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
      <DropdownMenuContent side={side} align={align} className="min-w-48 rounded-xl">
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
  host,
  drawerMode = false,
  projectGroups = [],
  serverViewMode,
  serverUngroupedCollapsed,
  serverExpandedProjectIds,
  onChangeViewMode,
  onChangeUngroupedCollapsed,
  onChangeExpandedProjectIds,
  onSaveProjectGroup,
  onToggleGroupCollapsed,
  onDeleteProjectGroup,
  onReorderProjectGroups,
  savingProjectGroup = false
}: {
  drawerMode?: "left" | "right" | false;
  projectGroups?: ProjectGroup[];
  serverViewMode?: SidebarProjectViewMode | undefined;
  serverUngroupedCollapsed?: boolean | undefined;
  serverExpandedProjectIds?: string[] | undefined;
  onChangeViewMode?: (mode: SidebarProjectViewMode) => void;
  onChangeUngroupedCollapsed?: (collapsed: boolean) => void;
  onChangeExpandedProjectIds?: (ids: string[]) => void;
  onSaveProjectGroup?: (payload: {
    id?: string;
    name: string;
    color: string;
    icon: string | null;
    projectIds?: string[];
  }) => Promise<void> | void;
  onToggleGroupCollapsed?: (id: string, collapsed: boolean) => void;
  onDeleteProjectGroup?: (id: string) => void;
  onReorderProjectGroups?: (ids: string[]) => void;
  savingProjectGroup?: boolean;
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
      changes: { name?: string; path?: string; pinned?: boolean; groupId?: string | null };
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
  const serverExpandedKey =
    serverExpandedProjectIds !== undefined ? serverExpandedProjectIds.join("\u0000") : null;
  useEffect(() => {
    if (serverExpandedKey === null || !serverExpandedProjectIds) return;
    setExpandedProjectIds(serverExpandedProjectIds);
    persistExpandedProjectIds(serverExpandedProjectIds);
  }, [serverExpandedKey]);
  const [viewMode, setViewMode] = useState<SidebarProjectViewMode>(() =>
    readSidebarProjectViewMode()
  );
  const [ungroupedCollapsed, setUngroupedCollapsed] = useState<boolean>(() =>
    readUngroupedCollapsed()
  );
  useEffect(() => {
    if (!serverViewMode) return;
    setViewMode(serverViewMode);
    writeSidebarProjectViewMode(serverViewMode);
  }, [serverViewMode]);
  useEffect(() => {
    if (serverUngroupedCollapsed === undefined) return;
    setUngroupedCollapsed(serverUngroupedCollapsed);
    writeUngroupedCollapsed(serverUngroupedCollapsed);
  }, [serverUngroupedCollapsed]);
  const [groupDialogOpen, setGroupDialogOpen] = useState(false);
  const [editingGroup, setEditingGroup] = useState<ProjectGroup | null>(null);
  const [initialGroupProjectId, setInitialGroupProjectId] = useState<string | null>(null);
  const [draggingProjectId, setDraggingProjectId] = useState<string | null>(null);
  const [draggingGroupId, setDraggingGroupId] = useState<string | null>(null);
  const [dropTargetSectionId, setDropTargetSectionId] = useState<string | null>(null);
  const [selectingProjectId, setSelectingProjectId] = useState("");
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [locateTarget, setLocateTarget] = useState<{
    projectId: string;
    sessionId: string;
  } | null>(null);

  const groupedSections = useMemo(
    () => buildGroupedProjectSections(projectList, projectGroups, ungroupedCollapsed),
    [projectList, projectGroups, ungroupedCollapsed]
  );
  const groupById = useMemo(
    () => new Map(projectGroups.map((group) => [group.id, group])),
    [projectGroups]
  );

  const changeViewMode = (next: SidebarProjectViewMode) => {
    setViewMode(next);
    writeSidebarProjectViewMode(next);
    onChangeViewMode?.(next);
  };

  const toggleSectionCollapsed = (sectionId: string, currentlyCollapsed: boolean) => {
    if (sectionId === UNGROUPED_SECTION_ID) {
      const next = !currentlyCollapsed;
      setUngroupedCollapsed(next);
      writeUngroupedCollapsed(next);
      onChangeUngroupedCollapsed?.(next);
      return;
    }
    onToggleGroupCollapsed?.(sectionId, !currentlyCollapsed);
  };

  const openCreateGroupDialog = (presetProjectId: string | null = null) => {
    setEditingGroup(null);
    setInitialGroupProjectId(presetProjectId);
    setGroupDialogOpen(true);
  };

  const openEditGroupDialog = (group: ProjectGroup) => {
    setEditingGroup(group);
    setInitialGroupProjectId(null);
    setGroupDialogOpen(true);
  };

  const moveProjectToGroup = (targetProject: Project, nextGroupId: string | null) => {
    if ((targetProject.groupId ?? null) === nextGroupId) return;
    updateProject.mutate({ id: targetProject.id, changes: { groupId: nextGroupId } });
    if (nextGroupId) {
      const group = groupById.get(nextGroupId);
      if (group?.collapsed) onToggleGroupCollapsed?.(group.id, false);
      toast.success(`已将「${targetProject.name}」移入「${group?.name ?? "分组"}」`);
    } else {
      toast.success(`已将「${targetProject.name}」移出分组`);
    }
  };

  const nudgeGroupOrder = (groupId: string, direction: -1 | 1) => {
    const orderedIds = [...projectGroups]
      .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
      .map((item) => item.id);
    const index = orderedIds.indexOf(groupId);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= orderedIds.length) return;
    const next = [...orderedIds];
    [next[index], next[targetIndex]] = [next[targetIndex]!, next[index]!];
    onReorderProjectGroups?.(next);
  };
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
    if (expandedProjectIds.includes(id)) return;
    const next = [...expandedProjectIds, id];
    setExpandedProjectIds(next);
    persistExpandedProjectIds(next);
    onChangeExpandedProjectIds?.(next);
  };
  const openProject = (id: string) => {
    expandProject(id);
    openWorkspace(id, "", false, "chat");
    if (isMobile || drawerMode) setSidebar(false);
  };
  const toggleProjectExpanded = (id: string) => {
    const next = toggleExpandedProjectId(expandedProjectIds, id);
    setExpandedProjectIds(next);
    persistExpandedProjectIds(next);
    onChangeExpandedProjectIds?.(next);
  };
  const locateCurrentProject = () => {
    if (!projectId) return;
    const currentProject = projectList.find((item) => item.id === projectId);
    if (viewMode === "grouped" && currentProject) {
      if (currentProject.groupId) {
        const group = groupById.get(currentProject.groupId);
        if (group?.collapsed) onToggleGroupCollapsed?.(group.id, false);
      } else if (ungroupedCollapsed) {
        setUngroupedCollapsed(false);
        writeUngroupedCollapsed(false);
        onChangeUngroupedCollapsed?.(false);
      }
    }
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
        <button
          type="button"
          className="grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-35"
          aria-label={sessionId ? "定位当前对话" : "定位当前项目"}
          disabled={!projectList.some((project) => project.id === projectId)}
          onClick={locateCurrentProject}
        >
          <Crosshair className="size-3.5" />
        </button>
      </TooltipTrigger>
      <TooltipContent side={sidebarCollapsed && !isMobile ? "right" : "top"}>
        {sessionId ? "展开所在项目并定位当前对话" : "展开并定位当前项目"}
      </TooltipContent>
    </Tooltip>
  );

  const isCollapsedRail = sidebarCollapsed && !isMobile;

  const isOverlayDrawer = Boolean(drawerMode);

  return (
    <>
      {(isMobile || isOverlayDrawer) && sidebar && (
        <button
          type="button"
          aria-label="关闭项目侧栏"
          className="fixed inset-0 z-30 bg-black/45 backdrop-blur-xs"
          onClick={() => setSidebar(false)}
        />
      )}
      {sidebar && (
        <aside
          className={`workspace-sidebar fixed z-40 flex shrink-0 flex-col shadow-2xl ${
            isOverlayDrawer
              ? drawerMode === "right"
                ? "inset-y-3 right-3 w-[min(86vw,21rem)] rounded-2xl border border-border/80 backdrop-blur-2xl"
                : "inset-y-3 left-3 w-[min(86vw,21rem)] rounded-2xl border border-border/80 backdrop-blur-2xl"
              : `inset-y-0 left-0 md:relative md:z-auto md:shadow-none ${
                  isCollapsedRail
                    ? "is-collapsed w-[3.25rem]"
                    : isMobile
                      ? "w-[min(86vw,21rem)] rounded-r-[22px]"
                      : ""
                }`
          }`}
          style={sidebarCollapsed || isMobile || isOverlayDrawer ? undefined : { width: sidebarWidth }}
        >
          {/* Minimal Studio Brand Bar */}
          <div
            className={`flex h-13 shrink-0 items-center ${
              isCollapsedRail ? "justify-center px-1" : "justify-between gap-2 px-3"
            }`}
          >
            {!isCollapsedRail ? (
              <button
                type="button"
                className="group flex min-w-0 flex-1 items-center gap-2.5 rounded-xl py-1 text-left transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                aria-label="最近对话首页"
                title="返回工作台首页"
                onClick={openHome}
              >
                <BrandMark className="size-7 shrink-0 rounded-lg" />
                <span className="min-w-0 flex-1">
                  <span className="studio-display flex items-center gap-1.5 truncate text-[14px] font-bold tracking-tight text-foreground">
                    Omni
                    <span className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                      Studio
                    </span>
                  </span>
                </span>
              </button>
            ) : null}
            <div className="flex shrink-0 items-center gap-1">
              {!isCollapsedRail ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      onClick={beginNewSession}
                      disabled={!projectId || startSessionPending}
                      aria-label="新建对话"
                      title="新建对话"
                      className="grid size-8 shrink-0 place-items-center rounded-xl bg-foreground text-background shadow-2xs transition-transform hover:opacity-90 active:scale-95 disabled:opacity-35"
                    >
                      <MessageSquarePlus className="size-4" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="bottom">新建对话</TooltipContent>
                </Tooltip>
              ) : null}
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
                aria-label={isCollapsedRail ? "展开项目侧栏" : "折叠项目侧栏"}
                onClick={() => {
                  if (isMobile) setSidebar(false);
                  else setSidebarCollapsed((value) => !value);
                }}
              >
                {isCollapsedRail ? (
                  <PanelLeftOpen className="size-4 shrink-0" />
                ) : (
                  <PanelLeftClose className="size-4 shrink-0" />
                )}
              </Button>
            </div>
          </div>

          {isCollapsedRail ? (
            /* Collapsed Tactile Studio Rail (Watermelon Dock feel) */
            <div className="flex min-h-0 flex-1 flex-col items-center gap-1.5 px-1.5 py-2">
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className={`grid size-9 shrink-0 place-items-center rounded-xl transition-all hover:scale-105 ${
                      !projectId
                        ? "bg-foreground text-background shadow-xs"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                    aria-label="最近对话首页"
                    onClick={openHome}
                  >
                    <History className="size-4 shrink-0" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">工作台首页</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-xl bg-foreground text-background shadow-2xs transition-all hover:scale-105 disabled:opacity-35"
                    onClick={beginNewSession}
                    disabled={!projectId || startSessionPending}
                    aria-label="新建对话"
                  >
                    <MessageSquarePlus className="size-4 shrink-0" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">新建对话</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/75 bg-background text-muted-foreground transition-all hover:scale-105 hover:text-foreground"
                    onClick={() => setPaletteOpen(true)}
                    aria-label="搜索所有"
                  >
                    <Search className="size-4 shrink-0" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">全局搜索 ⌘K</TooltipContent>
              </Tooltip>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className={`grid size-9 shrink-0 place-items-center rounded-xl transition-all hover:scale-105 disabled:opacity-35 ${
                      workspaceView === "terminal"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:bg-muted hover:text-foreground"
                    }`}
                    disabled={!projectId}
                    aria-label="打开终端"
                    onClick={openTerminal}
                  >
                    <TerminalSquare className="size-4 shrink-0" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">终端</TooltipContent>
              </Tooltip>

              <div className="my-1 h-px w-6 bg-border/80" />

              <div className="no-scrollbar flex min-h-0 w-full flex-1 flex-col items-center gap-1.5 overflow-auto py-0.5">
                {viewMode === "grouped"
                  ? groupedSections
                      .filter((section) => section.projects.length > 0)
                      .map((section, sectionIndex) => (
                        <div
                          key={section.id}
                          className="flex w-full flex-col items-center gap-1.5"
                        >
                          {sectionIndex > 0 ? (
                            <div
                              className="my-0.5 h-px w-6 bg-border/75"
                              title={section.name}
                            />
                          ) : null}
                          {section.projects.map((project) => {
                            const running = (
                              project.id === projectId ? projectSessions : []
                            ).some((session) => session.status === "running");
                            const active = project.id === projectId;
                            return (
                              <Tooltip key={project.id}>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    className={`relative grid size-9 shrink-0 place-items-center rounded-xl font-mono text-[11px] font-bold transition-all hover:scale-105 ${
                                      active
                                        ? "bg-foreground text-background shadow-xs"
                                        : "bg-muted/75 text-foreground/80 hover:bg-muted"
                                    }`}
                                    aria-label={project.name}
                                    onClick={() => {
                                      openProject(project.id);
                                      setSidebarCollapsed(false);
                                    }}
                                  >
                                    {workspaceMonogram(project.name)}
                                    {!section.isUngrouped ? (
                                      <span
                                        aria-hidden="true"
                                        className="absolute -left-0.5 -top-0.5 size-2 rounded-full ring-2 ring-sidebar"
                                        style={{ backgroundColor: section.color }}
                                      />
                                    ) : null}
                                    {project.pinnedAt ? (
                                      <Star className="absolute -right-0.5 -top-0.5 size-2.5 fill-amber-400 text-amber-400" />
                                    ) : null}
                                    {running ? (
                                      <span className="absolute bottom-1 right-1 size-1.5 rounded-full bg-emerald-500" />
                                    ) : null}
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent side="right">
                                  {section.isUngrouped
                                    ? project.name
                                    : `${section.name} · ${project.name}`}
                                  {running ? " · 运行中" : ""}
                                </TooltipContent>
                              </Tooltip>
                            );
                          })}
                        </div>
                      ))
                  : projectList.map((project) => {
                      const running = (project.id === projectId ? projectSessions : []).some(
                        (session) => session.status === "running"
                      );
                      const active = project.id === projectId;
                      return (
                        <Tooltip key={project.id}>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              className={`relative grid size-9 shrink-0 place-items-center rounded-xl font-mono text-[11px] font-bold transition-all hover:scale-105 ${
                                active
                                  ? "bg-foreground text-background shadow-xs"
                                  : "bg-muted/75 text-foreground/80 hover:bg-muted"
                              }`}
                              aria-label={project.name}
                              onClick={() => {
                                openProject(project.id);
                                setSidebarCollapsed(false);
                              }}
                            >
                              {workspaceMonogram(project.name)}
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

              <div className="mt-auto flex flex-col items-center gap-1.5 border-t border-border/60 pt-2 pb-1">
                {locateCurrentProjectButton}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="relative grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-all hover:scale-105 hover:bg-muted hover:text-foreground"
                      aria-label="运行中心"
                      onClick={() => setRunningCenterOpen(true)}
                    >
                      <Activity className="size-4 shrink-0" />
                      {activeRunsCount > 0 ? (
                        <span className="absolute -right-0.5 -top-0.5 rounded-full bg-emerald-500 px-1 font-mono text-[9px] font-semibold text-white">
                          {activeRunsCount}
                        </span>
                      ) : null}
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="right">运行中心 · {activeRunsCount}</TooltipContent>
                </Tooltip>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      className="relative grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-all hover:scale-105 hover:bg-muted hover:text-foreground"
                      aria-label="供应商"
                      onClick={() => setProviderManager(true)}
                    >
                      <span className="flex shrink-0 items-center gap-0.5" aria-hidden="true">
                        <ClientIcon client="codex" className="size-3.5" />
                        <ClientIcon client="claude-code" className="size-3.5" />
                      </span>
                      {providersCount > 0 ? (
                        <span className="absolute -right-0.5 -top-0.5 rounded-full bg-muted px-1 font-mono text-[9px] text-muted-foreground">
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
                    className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-all hover:scale-105 hover:bg-muted hover:text-foreground"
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
              {/* Unified Raycast-Style Command Strip (replaces 4 stacked old rows!) */}
              <div className="shrink-0 px-3 pb-2.5 pt-1">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-xl border border-border/75 bg-background/85 px-2.5 text-left text-xs text-muted-foreground shadow-2xs transition-colors hover:border-foreground/25 hover:text-foreground"
                    onClick={() => setPaletteOpen(true)}
                  >
                    <Search className="size-3.5 shrink-0" />
                    <span className="min-w-0 flex-1 truncate">搜索所有…</span>
                    <kbd className="command-kbd font-mono">
                      {typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform)
                        ? "⌘K"
                        : "Ctrl+K"}
                    </kbd>
                  </button>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className={`grid size-9 shrink-0 place-items-center rounded-xl border transition-colors disabled:pointer-events-none disabled:opacity-35 ${
                          workspaceView === "terminal"
                            ? "border-foreground bg-foreground text-background"
                            : "border-border/75 bg-background/85 text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                        }`}
                        disabled={!projectId}
                        aria-label="打开终端"
                        title="打开终端"
                        onClick={openTerminal}
                      >
                        <TerminalSquare className="size-4" />
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">终端</TooltipContent>
                  </Tooltip>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <button
                        type="button"
                        className={`relative grid size-9 shrink-0 place-items-center rounded-xl border transition-colors ${
                          showArchived
                            ? "border-foreground bg-foreground text-background"
                            : "border-border/75 bg-background/85 text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                        }`}
                        aria-label={showArchived ? "隐藏归档" : "显示归档"}
                        aria-pressed={showArchived}
                        title={
                          showArchived
                            ? `隐藏归档（${archivedCount}）`
                            : `显示归档（${archivedCount}）`
                        }
                        onClick={() => setShowArchived((value) => !value)}
                      >
                        {showArchived ? (
                          <ArchiveRestore className="size-4" />
                        ) : (
                          <Archive className="size-4" />
                        )}
                        {archivedCount > 0 ? (
                          <span
                            className={`absolute -right-1 -top-1 rounded-full px-1 font-mono text-[9px] font-semibold tabular-nums ${
                              showArchived
                                ? "bg-background text-foreground ring-1 ring-border"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {archivedCount}
                          </span>
                        ) : null}
                      </button>
                    </TooltipTrigger>
                    <TooltipContent side="bottom">
                      {showArchived ? "隐藏归档会话" : `显示归档会话 (${archivedCount})`}
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>

              {/* Workspaces & Conversations Tree */}
              <div ref={projectListRef} className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-2.5 pb-2">
                <div className="mb-2 flex items-center gap-1 px-0.5">
                  <SlidingSegmentedControl<SidebarProjectViewMode>
                    size="sm"
                    className="is-compact shrink-0"
                    ariaLabel="工作区侧栏视角"
                    value={viewMode}
                    onChange={changeViewMode}
                    options={[
                      {
                        value: "flat",
                        label: "目录",
                        icon: <ListTree className="size-3" />,
                        title: "按工作区目录平铺显示"
                      },
                      {
                        value: "grouped",
                        label: "分组",
                        icon: <FolderKanban className="size-3" />,
                        title: "按自定义虚拟分组归类显示"
                      }
                    ]}
                  />
                  <span className="rounded-full bg-muted/80 px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground tabular-nums">
                    {projectList.length}
                  </span>
                  <div className="ml-auto flex items-center gap-0.5">
                    {viewMode === "grouped" && onSaveProjectGroup ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <button
                            type="button"
                            className="grid size-6 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                            aria-label="新建虚拟分组"
                            title="新建虚拟分组"
                            onClick={() => openCreateGroupDialog(null)}
                          >
                            <Layers className="size-3.5" />
                          </button>
                        </TooltipTrigger>
                        <TooltipContent side="bottom">新建虚拟分组</TooltipContent>
                      </Tooltip>
                    ) : null}
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          className="grid size-6 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                          aria-label="工程排序规则"
                          title={projectSort === "updated" ? "最近更新" : "创建时间"}
                        >
                          <ArrowUpDown className="size-3.5" />
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="min-w-36 rounded-xl">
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
                      className="grid size-6 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                      aria-label="新建工程"
                      title="打开或添加工程"
                      onClick={() => setNewProject(true)}
                    >
                      <FolderPlus className="size-3.5" />
                    </button>
                  </div>
                </div>

                {(() => {
                  const renderProjectBlock = (project: Project) => {
                  const query = projectQueries.get(project.id);
                  const projectSessionsList = query?.data ?? [];
                  const sessionGroups = groupProjectSessions(
                    projectSessionsList,
                    sessionSort,
                    showArchived
                  );
                  const sessionDisplayTitles = numberedDuplicateTitles(
                    projectSessionsList.filter((session) => session.kind === "terminal-chat")
                  );
                  const selectingSessions = selectingProjectId === project.id;
                  const isExpanded = expandedProjectIds.includes(project.id);
                  const isCurrentProject = project.id === projectId;
                  const hasActiveSession =
                    isCurrentProject &&
                    isExpanded &&
                    projectSessionsList.some((item) => item.id === sessionId);

                  return (
                    <div
                      key={project.id}
                      className={`mb-1 last:mb-0 ${draggingProjectId === project.id ? "opacity-50" : ""}`}
                      data-project-id={project.id}
                    >
                      <div
                        ref={isCurrentProject ? currentProjectRef : undefined}
                        draggable={viewMode === "grouped" && renamingProjectId !== project.id}
                        onDragStart={(event) => {
                          if (viewMode !== "grouped") return;
                          event.stopPropagation();
                          setDraggingProjectId(project.id);
                          setDraggingGroupId(null);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/x-omni-project", project.id);
                        }}
                        onDragEnd={() => {
                          setDraggingProjectId(null);
                          setDropTargetSectionId(null);
                        }}
                        className={`project-row group flex w-full items-center gap-1 rounded-[10px] px-1.5 py-1.5 text-sm transition-colors ${
                          isCurrentProject
                            ? hasActiveSession
                              ? "is-current-project bg-foreground/[0.06] font-medium text-foreground"
                              : "is-current-project bg-background/95 font-medium text-foreground shadow-2xs ring-1 ring-border/70"
                            : "text-foreground/85 hover:bg-muted/75"
                        }`}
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
                              aria-label={isExpanded ? `折叠 ${project.name}` : `展开 ${project.name}`}
                              aria-expanded={isExpanded}
                              aria-controls={`project-sessions-${project.id}`}
                              className="grid size-6 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                              onClick={(event) => {
                                event.stopPropagation();
                                toggleProjectExpanded(project.id);
                              }}
                            >
                              {isExpanded ? (
                                <ChevronDown className="size-3.5" />
                              ) : (
                                <ChevronRight className="size-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              aria-label={project.name}
                              title={`${project.name}\n${project.displayPath}`}
                              onClick={() => openProject(project.id)}
                              onDoubleClick={(event) => {
                                event.preventDefault();
                                beginRenameProject(project);
                              }}
                              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg py-0.5 text-left"
                            >
                              <span
                                className={`relative grid size-7 shrink-0 place-items-center rounded-lg font-mono text-[10.5px] font-bold tracking-tight transition-colors ${
                                  isCurrentProject
                                    ? "bg-foreground text-background"
                                    : "bg-muted text-foreground/75 group-hover:bg-foreground/10"
                                }`}
                              >
                                {workspaceMonogram(project.name)}
                                {project.pinnedAt ? (
                                  <span
                                    aria-hidden="true"
                                    className="absolute -right-0.5 -top-0.5 size-2 rounded-full bg-amber-400 ring-2 ring-sidebar"
                                  />
                                ) : null}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[13px] font-medium leading-tight">
                                  {project.name}
                                </span>
                                <span className="mt-0.5 block truncate font-mono text-[10px] font-normal text-muted-foreground/80">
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
                        <div
                          className={`flex shrink-0 items-center gap-0.5 md:absolute md:right-1 md:top-1/2 md:-translate-y-1/2 md:rounded-lg md:pl-2 md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:focus-within:opacity-100 ${
                            isCurrentProject && !hasActiveSession
                              ? "md:bg-gradient-to-l md:from-background md:via-background/95 md:to-transparent"
                              : "md:bg-gradient-to-l md:from-muted md:via-muted/95 md:to-transparent"
                          }`}
                        >
                          <button
                            type="button"
                            aria-label={project.pinnedAt ? "取消收藏" : "收藏工程"}
                            className="hidden size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-background/80 hover:text-foreground md:grid"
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
                                className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-background/80 hover:text-foreground"
                              >
                                <MoreHorizontal className="size-3.5" />
                              </button>
                            </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="rounded-xl">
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
                            <DropdownMenuSub>
                              <DropdownMenuSubTrigger>
                                <Layers /> 移动到分组
                              </DropdownMenuSubTrigger>
                              <DropdownMenuSubContent className="min-w-44 rounded-xl">
                                {projectGroups.map((group) => (
                                  <DropdownMenuItem
                                    key={group.id}
                                    onSelect={() => moveProjectToGroup(project, group.id)}
                                  >
                                    <span
                                      className="size-2 shrink-0 rounded-full"
                                      style={{ backgroundColor: group.color }}
                                    />
                                    <span className="truncate">{group.name}</span>
                                    {project.groupId === group.id ? (
                                      <Check className="ms-auto size-3.5" />
                                    ) : null}
                                  </DropdownMenuItem>
                                ))}
                                {projectGroups.length > 0 ? <DropdownMenuSeparator /> : null}
                                {project.groupId ? (
                                  <DropdownMenuItem
                                    onSelect={() => moveProjectToGroup(project, null)}
                                  >
                                    移出分组（未分组）
                                  </DropdownMenuItem>
                                ) : null}
                                {onSaveProjectGroup ? (
                                  <DropdownMenuItem
                                    onSelect={() => openCreateGroupDialog(project.id)}
                                  >
                                    <Plus /> 新建分组并移入
                                  </DropdownMenuItem>
                                ) : null}
                              </DropdownMenuSubContent>
                            </DropdownMenuSub>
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
                      </div>

                      {isExpanded && (
                        <div
                          id={`project-sessions-${project.id}`}
                          role="group"
                          className="ml-2.5 mt-1 border-l border-border/45 pl-2"
                          aria-label={`${project.name} 的会话`}
                        >
                          <div className="mb-1 flex items-center justify-between gap-1 px-1">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <button
                                  type="button"
                                  className="flex h-6 min-w-0 items-center gap-1 rounded-md px-1.5 font-mono text-[10.5px] text-muted-foreground hover:bg-muted hover:text-foreground"
                                  aria-label="对话排序规则"
                                  title={sessionSort === "updated" ? "更新时间" : "创建时间"}
                                >
                                  <ArrowUpDown className="size-3 shrink-0" />
                                  <span className="truncate">
                                    {sessionSort === "updated" ? "更新时间" : "创建时间"}
                                  </span>
                                </button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="min-w-36 rounded-xl">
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
                              className={`h-6 rounded-md px-2 text-[11px] transition-colors ${
                                selectingSessions
                                  ? "bg-foreground font-medium text-background"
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
                              className="flex items-center gap-2 px-2 py-3.5 text-xs text-muted-foreground"
                            >
                              <LoaderCircle className="size-3.5 animate-spin" /> 正在加载会话…
                            </p>
                          ) : null}
                          {query?.isError ? (
                            <Alert className="rounded-xl px-2 py-1">
                              <AlertDescription className="flex items-center justify-between gap-1">
                                <span>会话加载失败</span>
                                <Button variant="ghost" onClick={() => void query.refetch()}>
                                  重试
                                </Button>
                              </AlertDescription>
                            </Alert>
                          ) : null}

                          {sessionGroups.map((group) => (
                            <section key={group.key} className="mb-1.5">
                              <div className="flex h-5 items-center px-1.5 font-mono text-[9.5px] font-semibold tracking-[0.12em] text-muted-foreground/70 uppercase">
                                {group.label} · {group.items.length}
                              </div>
                              {group.items.map((s) => {
                                const displayTitle = sessionDisplayTitles?.get(s.id) ?? s.title;
                                const isActiveSession = s.id === sessionId;
                                return (
                                  <div
                                    key={s.id}
                                    ref={isActiveSession ? currentSessionRef : undefined}
                                    className={`session-row group my-0.5 flex min-h-9 w-full items-center gap-1 rounded-[9px] px-1.5 py-1 text-xs transition-all ${
                                      isActiveSession
                                        ? "is-active-session bg-background font-medium text-foreground shadow-2xs ring-1 ring-border/75"
                                        : "text-muted-foreground hover:bg-background/65 hover:text-foreground"
                                    } ${s.archivedAt ? "opacity-70" : ""}`}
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
                                        <Icon className="ml-0.5 size-3.5 shrink-0" />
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
                                          className={`ml-0.5 size-1.5 shrink-0 rounded-full ${
                                            s.status === "running"
                                              ? "omni-pulse-dot bg-emerald-500 text-emerald-500"
                                              : s.status === "failed"
                                                ? "bg-red-500"
                                                : s.status === "cancelled"
                                                  ? "bg-muted-foreground/50"
                                                  : s.status === "interrupted"
                                                    ? "bg-amber-500"
                                                    : "bg-foreground/20"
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
                                        className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg px-0.5 py-0.5 text-left"
                                      >
                                        <SessionIcon session={s} className="size-3.5" labelled />
                                        <span className="min-w-0 flex-1">
                                          <span className="flex items-center gap-1">
                                            {s.pinnedAt ? (
                                              <Pin className="size-3 shrink-0 text-foreground/70" />
                                            ) : null}
                                            <span className="truncate text-[12.5px] leading-snug">
                                              {displayTitle}
                                            </span>
                                            {isActiveSession && sessionLoading && (
                                              <LoaderCircle className="size-3 shrink-0 animate-spin text-foreground" />
                                            )}
                                          </span>
                                          <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[10px] text-muted-foreground/80">
                                            <span
                                              className="shrink-0 font-mono"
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
                                            className={`grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground opacity-100 transition-opacity hover:bg-muted hover:text-foreground md:absolute md:right-1 md:top-1/2 md:-translate-y-1/2 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 ${
                                              isActiveSession
                                                ? "md:bg-background/95"
                                                : "md:bg-muted/95"
                                            }`}
                                            aria-label={`${displayTitle} 的更多操作`}
                                          >
                                            <MoreHorizontal className="size-3.5" />
                                          </button>
                                        </DropdownMenuTrigger>
                                        <DropdownMenuContent
                                          align="end"
                                          className="w-48 rounded-xl"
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
                            <p className="px-3 py-5 text-center text-[11px] text-muted-foreground">
                              暂无会话
                            </p>
                          ) : null}
                        </div>
                      )}
                    </div>
                  );
                  };

                  if (viewMode === "flat") {
                    return projectList.map(renderProjectBlock);
                  }

                  return (
                    <div className="space-y-2">
                      {projectGroups.length === 0 && onSaveProjectGroup ? (
                        <div className="rounded-xl border border-dashed border-border/80 bg-muted/25 px-3 py-2.5 text-center">
                          <p className="text-[11px] text-muted-foreground">
                            创建虚拟分组，将不同目录的项目归类整理
                          </p>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="mt-2 h-7 px-2.5 text-xs"
                            onClick={() => openCreateGroupDialog(null)}
                          >
                            <Plus className="size-3.5" /> 新建第一个分组
                          </Button>
                        </div>
                      ) : null}
                      {groupedSections.map((section, sectionIndex) => {
                        const isDropTarget = dropTargetSectionId === section.id;
                        const customGroupCount = projectGroups.length;
                        return (
                          <section
                            key={section.id}
                            data-group-section-id={section.id}
                            onDragOver={(event) => {
                              if (!draggingProjectId && !draggingGroupId) return;
                              if (draggingGroupId && section.isUngrouped) return;
                              event.preventDefault();
                              event.dataTransfer.dropEffect = "move";
                              if (dropTargetSectionId !== section.id) {
                                setDropTargetSectionId(section.id);
                              }
                            }}
                            onDragLeave={(event) => {
                              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
                                if (dropTargetSectionId === section.id) {
                                  setDropTargetSectionId(null);
                                }
                              }
                            }}
                            onDrop={(event) => {
                              event.preventDefault();
                              setDropTargetSectionId(null);
                              const droppedProjectId =
                                event.dataTransfer.getData("text/x-omni-project") ||
                                draggingProjectId;
                              if (droppedProjectId) {
                                const target = projectList.find(
                                  (item) => item.id === droppedProjectId
                                );
                                if (target) {
                                  moveProjectToGroup(
                                    target,
                                    section.isUngrouped ? null : section.id
                                  );
                                }
                                setDraggingProjectId(null);
                                return;
                              }
                              const droppedGroupId =
                                event.dataTransfer.getData("text/x-omni-group") || draggingGroupId;
                              if (droppedGroupId && !section.isUngrouped && droppedGroupId !== section.id) {
                                const orderedIds = [...projectGroups]
                                  .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
                                  .map((item) => item.id);
                                onReorderProjectGroups?.(
                                  reorderGroupIds(orderedIds, droppedGroupId, section.id)
                                );
                              }
                              setDraggingGroupId(null);
                            }}
                            className={`transition-colors ${
                              isDropTarget
                                ? "rounded-[14px] bg-primary/8 p-1 ring-1 ring-primary/50"
                                : !section.collapsed
                                  ? "rounded-[14px] bg-muted/35 p-1 ring-1 ring-border/55"
                                  : "rounded-[10px]"
                            }`}
                          >
                            <div
                              draggable={!section.isUngrouped}
                              onDragStart={(event) => {
                                if (section.isUngrouped) return;
                                setDraggingGroupId(section.id);
                                setDraggingProjectId(null);
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("text/x-omni-group", section.id);
                              }}
                              onDragEnd={() => {
                                setDraggingGroupId(null);
                                setDropTargetSectionId(null);
                              }}
                              className={`group/hdr flex items-center gap-1 rounded-[9px] px-1.5 py-1 text-xs transition-colors hover:bg-muted/65 ${
                                !section.collapsed ? "mb-1 border-b border-border/35 pb-1.5" : ""
                              }`}
                            >
                              <button
                                type="button"
                                aria-expanded={!section.collapsed}
                                className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                                onClick={() =>
                                  toggleSectionCollapsed(section.id, section.collapsed)
                                }
                              >
                                {section.collapsed ? (
                                  <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
                                ) : (
                                  <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
                                )}
                                {section.isUngrouped ? (
                                  <span className="size-2 shrink-0 rounded-full border border-muted-foreground/60" />
                                ) : section.icon ? (
                                  <ProjectGroupIcon
                                    icon={section.icon}
                                    className="size-3.5 shrink-0"
                                    style={{ color: section.color }}
                                  />
                                ) : (
                                  <span
                                    className="size-2 shrink-0 rounded-full"
                                    style={{ backgroundColor: section.color }}
                                  />
                                )}
                                <span
                                  className={`truncate font-medium ${
                                    section.isUngrouped
                                      ? "text-muted-foreground"
                                      : "text-foreground/90"
                                  }`}
                                >
                                  {section.name}
                                </span>
                                <span className="rounded-full bg-muted/80 px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground tabular-nums">
                                  {section.projects.length}
                                </span>
                              </button>
                              {!section.isUngrouped && section.group ? (
                                <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover/hdr:opacity-100">
                                  <button
                                    type="button"
                                    className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                    aria-label={`管理 ${section.name} 内的工程`}
                                    title="编辑分组 / 批量归类工程"
                                    onClick={() => openEditGroupDialog(section.group!)}
                                  >
                                    <Plus className="size-3" />
                                  </button>
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <button
                                        type="button"
                                        className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                                        aria-label={`${section.name} 分组菜单`}
                                      >
                                        <MoreHorizontal className="size-3" />
                                      </button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="min-w-40 rounded-xl">
                                      <DropdownMenuItem
                                        onSelect={() => openEditGroupDialog(section.group!)}
                                      >
                                        <Pencil /> 编辑与批量归类
                                      </DropdownMenuItem>
                                      {sectionIndex > 0 ? (
                                        <DropdownMenuItem
                                          onSelect={() => nudgeGroupOrder(section.id, -1)}
                                        >
                                          <ArrowUp /> 上移分组
                                        </DropdownMenuItem>
                                      ) : null}
                                      {sectionIndex < customGroupCount - 1 ? (
                                        <DropdownMenuItem
                                          onSelect={() => nudgeGroupOrder(section.id, 1)}
                                        >
                                          <ArrowDown /> 下移分组
                                        </DropdownMenuItem>
                                      ) : null}
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        variant="destructive"
                                        onSelect={() => {
                                          if (
                                            !window.confirm(
                                              `解散分组「${section.name}」？组内工程将回到「未分组」，不会删除任何工程或对话。`
                                            )
                                          )
                                            return;
                                          onDeleteProjectGroup?.(section.id);
                                        }}
                                      >
                                        <Trash2 /> 解散分组
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              ) : null}
                            </div>

                            {!section.collapsed ? (
                              <div className="space-y-0.5">
                                {section.projects.length > 0 ? (
                                  section.projects.map(renderProjectBlock)
                                ) : (
                                  <p className="px-2 py-2 text-[11px] text-muted-foreground/75">
                                    暂无工程，拖拽工程到此处或点击「+」归入
                                  </p>
                                )}
                              </div>
                            ) : null}
                          </section>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {selectingProjectId ? (
                <div className="shrink-0 border-t border-border/70 bg-background/90 px-3 py-2">
                  <div className="flex items-center gap-1.5">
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

              {/* Bottom Tactile Studio Utility Dock (3-Tile Grid + Single-Line Telemetry Footer) */}
              <div className="shrink-0 border-t border-border/65 bg-sidebar/95 px-2.5 pt-2.5 pb-[max(0.6rem,env(safe-area-inset-bottom))]">
                <div className="grid grid-cols-3 gap-1 rounded-2xl border border-border/70 bg-muted/50 p-1">
                  <button
                    type="button"
                    onClick={() => setRunningCenterOpen(true)}
                    className="group relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium text-muted-foreground transition-all hover:bg-background hover:text-foreground hover:shadow-2xs"
                  >
                    <span className="relative">
                      <Activity className="size-4" />
                      {activeRunsCount > 0 ? (
                        <span className="absolute -right-2.5 -top-1.5 rounded-full bg-emerald-500 px-1 font-mono text-[9px] font-bold leading-3.5 text-white tabular-nums">
                          {activeRunsCount}
                        </span>
                      ) : null}
                    </span>
                    <span>运行中心</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProviderManager(true)}
                    aria-label="供应商"
                    className="group relative flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium text-muted-foreground transition-all hover:bg-background hover:text-foreground hover:shadow-2xs"
                  >
                    <span className="relative">
                      <KeyRound className="size-4" />
                      {providersCount > 0 ? (
                        <span className="absolute -right-2.5 -top-1.5 rounded-full bg-foreground/10 px-1 font-mono text-[9px] font-semibold leading-3.5 text-foreground tabular-nums">
                          {providersCount}
                        </span>
                      ) : null}
                    </span>
                    <span>供应商</span>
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
                    <button
                      type="button"
                      className="group flex flex-col items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-medium text-muted-foreground transition-all hover:bg-background hover:text-foreground hover:shadow-2xs"
                    >
                      <Settings className="size-4" />
                      <span>系统设置</span>
                    </button>
                  </SettingsToolsMenu>
                </div>

                {/* Single-line Live Status + Locate + Version Footer */}
                <div className="mt-2 flex items-center justify-between gap-1.5 px-1 text-[11px] text-muted-foreground">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className="inline-flex items-center gap-1.5 truncate font-mono text-[10.5px]"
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
                        <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" />
                      ) : connection === "disconnected" ? (
                        <WifiOff className="size-3 shrink-0 text-red-500" />
                      ) : (
                        <LoaderCircle className="size-3 shrink-0 animate-spin text-amber-500" />
                      )}
                      <span>
                        {connection === "connected"
                          ? "在线"
                          : connection === "reconnecting"
                            ? "重连中"
                            : connection === "connecting"
                              ? "连接中"
                              : "离线"}
                      </span>
                    </span>
                    {pendingApprovalCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => setApprovalOpen(true)}
                        className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-600 dark:text-amber-400"
                        title="待审批"
                      >
                        <ShieldQuestion className="size-3" />
                        {pendingApprovalCount}
                      </button>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {locateCurrentProjectButton}
                    {host ? (
                      <button
                        type="button"
                        className="rounded-lg px-1.5 py-1 font-mono text-[10.5px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="检查更新"
                        aria-label={`检查更新 v${host.app.version}`}
                        onClick={() => requestSystemUpdateCheck()}
                      >
                        v{host.app.version}
                      </button>
                    ) : null}
                  </div>
                </div>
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
      {onSaveProjectGroup ? (
        <ProjectGroupFormDialog
          open={groupDialogOpen}
          onOpenChange={setGroupDialogOpen}
          editing={editingGroup}
          projects={projectList}
          groups={projectGroups}
          initialProjectId={initialGroupProjectId}
          saving={savingProjectGroup}
          onSubmit={async (payload) => {
            await onSaveProjectGroup(payload);
            setGroupDialogOpen(false);
            if (viewMode !== "grouped") changeViewMode("grouped");
          }}
        />
      ) : null}
    </>
  );
}
