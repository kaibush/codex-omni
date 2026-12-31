import { HostRegion, ExtensionMenu, ExtensionViews, HeaderPluginTools } from "@/kernel/extensions";
import { MobilePluginTools } from "@/kernel/MobilePluginTools";
import { bindConversation, useExtensionSessions, summarize } from "@/kernel/session-services";
import { bindFiles, registerEmptySafeWorkspaceServices } from "@/kernel/client-services";
import { usePluginHost } from "@/kernel/PluginHostProvider";
import {
  clientType,
  claudeOptionsSchema,
  codexReasoningEffortSchema,
  type AgentEntry,
  type ClientType,
  type SubagentDeltaPayload
} from "@codex-omni/protocol";
import {
  LiveWorkbenchDesktopPanel,
  LiveWorkbenchOverlay,
  LiveWorkbenchTrigger,
  MobileLiveIsland
} from "./LiveWorkbench";
import {
  loadLiveWorkbenchMode,
  loadLiveWorkbenchOpen,
  loadLiveWorkbenchWidth,
  persistLiveWorkbenchMode,
  persistLiveWorkbenchOpen,
  persistLiveWorkbenchWidth,
  type LiveWorkbenchMode,
  type LiveWorkbenchTab
} from "./live-workbench";
import {
  agentDirective,
  agentModelPreset,
  applySubagentDelta,
  controlAgent,
  isAgentAlive,
  type SubagentLiveStream
} from "./agent-team";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  applyTextPatch,
  compactTimelineItem,
  numberedDuplicateTitles,
  type TurnAttachment
} from "@codex-omni/protocol";
import { useLocation, useNavigate, useParams } from "react-router";
import { LoaderCircle, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { useTheme } from "@/context/theme-provider";
import { publishThemeActivity, type ThemeActivityPhase } from "@/themes/activity-signal";
import { getUiThemeMeta } from "@/themes/registry";
import {
  OmniServices,
  type OmniHostRuntimeTelemetry,
  type OmniProjectsService,
  type OmniRouterService,
  type OmniRuntimeService,
  type OmniSessionsService
} from "@codex-omni/plugin-sdk";
import { OmniRegion } from "@/kernel/region-slot";
import { PluginStatusBar, ThemeSceneAction, useOmniKernel } from "@/kernel/PluginHostProvider";
import { FloatingOsDock } from "@/themes/FloatingOsDock";
import { TopNavShellBar } from "@/themes/TopNavShellBar";
import { CommandStatusBar } from "@/themes/CommandStatusBar";
import { deleteSessionBatch, forkWorkspaceSession } from "./session-actions";
import { api, apiText, apiUpload, cancelRun } from "@/lib/api";
import { gitStatusSummaryQueryKey, readSavedGitRepository, useRealtimeWs } from "@/lib/realtime-ws";
import type { GitStatusSummary } from "@codex-omni/protocol";
import { copyTextToClipboard } from "@/lib/clipboard";
import { useDocumentTitle, workspaceDocumentTitle } from "@/lib/document-title";
import { defaultWorkspaceView, desktopPath, settingsPath, workspacePath } from "@/lib/routes";
import { FirstTurnModelDialog } from "@/features/workspace/FirstTurnModelDialog";
import {
  firstTurnPromptKind,
  loadConfirmedFirstTurns,
  rememberConfirmedFirstTurn,
  sessionHasUserMessage,
  type FirstTurnKind
} from "@/lib/first-turn-model";
import { shouldContinueWithProvider, timelineHasConversation } from "@/lib/provider-continuation";
import { isThreadGoalLocked, threadGoalBannerCopy } from "@/lib/thread-goal";
import {
  loadComposerModels,
  persistComposerModel,
  persistComposerProviderId,
  resolveComposerModel
} from "@/lib/composer-selection";
import { useComposerSelection } from "@/lib/use-composer-selection";
import {
  isPlaceholderSessionTitle,
  readSessionListSort,
  sortSessionsByLatest,
  titleFromFirstMessage,
  writeSessionListSort,
  type SessionListSort
} from "@/lib/session-title";
import {
  beginRunningTaskState,
  patchTaskState,
  reconcileTaskState,
  resolveTaskState
} from "@/lib/task-state";
import { isDeferredLiveTimelineEvent, isStreamProgressEvent } from "@/lib/live-follow";
import {
  capHistoryPreserveVisible,
  capLiveTimelineEvents,
  capPausedTimelineEvents,
  capTimelineEvents,
  displayTimelineEvents,
  historyAnchorId,
  HISTORY_TIMELINE_MAX_CHARS,
  HISTORY_TIMELINE_MAX_ITEMS,
  isTimelineView,
  liveTimelineHistoryCursor,
  LIVE_TIMELINE_FLUSH_MAX_BATCH,
  LIVE_TIMELINE_FLUSH_MS,
  mergeSessionTimeline
} from "@/lib/timeline";
import { existingPlanTimelineId, isPlanTool, mergeToolEventData } from "@/lib/tool-event";
import { timelineEventMetadata } from "@/lib/timeline-order";
import { createId, formatDataSize } from "@/lib/utils";
import type {
  Message,
  MessageCursor,
  Project,
  Provider,
  QueuedTurn,
  PromptTemplate,
  RuntimeInfo,
  Session,
  SessionDetailPage,
  SessionOutlineItem,
  SessionSnapshot,
  TerminalChatSession,
  ThreadGoal,
  TimelineItem
} from "@/types";
import { ApprovalAuditDialog } from "@/features/workspace/ApprovalAuditDialog";
import { CommandPalette } from "@/features/workspace/CommandPalette";
import type { PaletteAction } from "@/features/workspace/command-palette";
import { quoteMarkdown, sanitizeFileRef } from "@/features/workspace/markdown-refs";
import {
  findTimelineItemByMessageId,
  mergeSessionOutline
} from "@/features/workspace/timeline-outline";
import { ChangeProjectPathDialog } from "@/features/workspace/ChangeProjectPathDialog";
import {
  DeleteSessionsDialog,
  type SessionToDelete
} from "@/features/workspace/DeleteSessionsDialog";
import { NewProjectDialog } from "@/features/workspace/NewProjectDialog";
import { NewSessionDialog, type NewSessionSelection } from "@/features/workspace/NewSessionDialog";
import {
  RewindSessionDialog,
  type RewindMode,
  type RewindBoundary
} from "@/features/workspace/RewindSessionDialog";
import { messageRewindDraft } from "@/features/workspace/message-rewind";
import { ProviderContinuationDialog } from "@/features/workspace/ProviderContinuationDialog";
import { ProviderDialog } from "@/features/workspace/ProviderDialog";
import {
  approvalSummary,
  ATTACHMENT_UPLOAD_DIR,
  attachmentUploadPath,
  buildAttachmentPrompt,
  collectComposerAttachments,
  formatContextEstimate,
  mergeAttachments,
  parseComposerDraft,
  queuedAttachmentMeta,
  restoreQueuedDraft,
  timelineAttachments,
  sendBlockReason,
  stringifyComposerDraft,
  type ComposerAttachment,
  type FileLike
} from "@/features/workspace/composer-attachments";
import {
  expandSlashCommand,
  extractMentions,
  findSlashCommand,
  rememberSlashCommand,
  type SlashCommand
} from "@/features/workspace/composer-mentions";
import { buildSlashCommands, requiresCommandTurn, resolveSlashCommand, type ClientCommandSnapshot, type ComposerSheet } from "./slash-commands";
import {
  resolveOpenableFilePath,
  type FilePreview,
  type FileSearchMatch,
  type OpenFileRequest
} from "@/features/workspace/file-workspace";
import { RecentSessionsOverlay } from "@/features/workspace/RecentSessionsSwitcher";
import { RunningCenterDialog, useActiveRuns } from "@/features/workspace/RunningCenterDialog";
import {
  TerminalProcessesButton,
  TerminalProcessesDialog,
  useTerminalProcesses
} from "@/features/workspace/TerminalProcessesDialog";
import { ProjectKnowledgeDialog } from "@/features/workspace/ProjectKnowledgeDialog";
import { ScheduleDialog } from "@/features/workspace/ScheduleDialog";
import { SkillsMcpDialog } from "@/features/workspace/SkillsMcpDialog";
import { writeDiffViewPreference } from "@/features/workspace/git-diff";
import type { ProjectGroup, SkillsCatalogResponse } from "@/types";
import { TaskBoardDialog } from "@/features/workspace/TaskBoardDialog";
import {
  defaultWorkspaceSettings,
  type WorkspaceSettings
} from "@/features/workspace/SettingsDialog";
import { WorkspaceComposer } from "@/features/workspace/WorkspaceComposer";
import { HostResourceStatus } from "@/features/workspace/HostResourceStatus";
import { WorkspaceHeader } from "@/features/workspace/WorkspaceHeader";
import { WorkspaceHome } from "@/features/workspace/WorkspaceHome";
import { WorkspaceSidebar } from "@/features/workspace/WorkspaceSidebar";
import { projectSessionsQuery } from "@/features/workspace/project-sessions";
import { projectsQuery, providersQuery, settingsQuery } from "@/features/workspace/workspace-queries";
import { WorkspaceTimeline } from "@/features/workspace/WorkspaceTimeline";
import { ChatPreviewProvider } from "@/features/workspace/ChatPreview";
import { terminalKeepaliveClassName } from "@/features/workspace/terminal-chrome";
import { messageRetryPayload } from "@/features/workspace/message-retry";
import {
  SESSION_PAGE_SIZE,
  boundOutboundCommands,
  formatDuration,
  formatTokens,
  fromMessage,
  isVisibleTimelineMessage,
  loadOutboundCommands,
  loadSidebarWidth,
  persistOutboundCommands,
  persistSidebarWidth,
  readProjectSort,
  reconnectNoticeFrom,
  replayCursorKey,
  upsert,
  writeProjectSort,
  type QueuedCommand,
  type ReplayCursor,
  type RunState,
  type WorkspaceView
} from "@/features/workspace/workspace-model";

const ProjectFilesPanel = lazy(() =>
  import("@/features/workspace/ProjectFilesPanel").then((module) => ({
    default: module.ProjectFilesPanel
  }))
);
const TerminalPanel = lazy(() =>
  import("@/features/workspace/TerminalPanel").then((module) => ({
    default: module.TerminalPanel
  }))
);
const TerminalChatPanel = lazy(() =>
  import("@/features/workspace/TerminalChatPanel").then((module) => ({
    default: module.TerminalChatPanel
  }))
);
const DesktopPanel = lazy(() =>
  import("@/features/workspace/DesktopPanel").then((module) => ({
    default: module.DesktopPanel
  }))
);

export function Workspace() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const omniKernel = useOmniKernel();
  const { resolvedTheme, setTheme, uiTheme, resolvedLayout } = useTheme();
  const activeLayoutMode = resolvedLayout.layoutMode;
  const drawerMode: "left" | "right" | false =
    activeLayoutMode === "dock" || activeLayoutMode === "zen-focus"
      ? "left"
      : activeLayoutMode === "topbar"
        ? "right"
        : false;
  const prevLayoutModeRef = useRef(activeLayoutMode);
  const params = useParams<{ projectId?: string; sessionId?: string; section?: string }>();
  const projectId = params.projectId ?? "";
  const sessionId = params.sessionId ?? "";
  const [switchingProvider, setSwitchingProvider] = useState(false);
  const pendingProviderSend = useRef<{
    text: string | null | undefined;
    attachments: TurnAttachment[];
    model: string;
  } | null>(null);
  const [input, setInput] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const attachInputRef = useRef<HTMLInputElement>(null);
  const [attachments, setAttachments] = useState<ComposerAttachment[]>([]);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  const [preparingAttachments, setPreparingAttachments] = useState(false);
  const attachmentReads = useRef({ pending: 0 });
  const [attachError, setAttachError] = useState("");
  const [dragActive, setDragActive] = useState(false);
  const [sending, setSending] = useState(false);
  const [mentionItems, setMentionItems] = useState<FileSearchMatch[]>([]);
  const [mentionRange, setMentionRange] = useState<{ start: number; query: string } | null>(null);
  const [slashOpen, setSlashOpen] = useState(false);
  const [exportOptions, setExportOptions] = useState<{
    id: string;
    format: "markdown" | "json";
    reasoning: boolean;
    tools: boolean;
  } | null>(null);
  const [events, setEvents] = useState<TimelineItem[]>([]);
  const hasVisibleEvents = Boolean(sessionId && events.length);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  const [isWideDesktop, setIsWideDesktop] = useState(() => window.innerWidth >= 1280);
  const [sidebar, setSidebar] = useState(() => window.innerWidth >= 768);
  const [workbenchMode, setWorkbenchMode] = useState<LiveWorkbenchMode>(loadLiveWorkbenchMode);
  const [workbenchOpen, setWorkbenchOpen] = useState<boolean>(() => {
    const mode = loadLiveWorkbenchMode();
    if (mode === "always") return loadLiveWorkbenchOpen();
    return false;
  });
  const [workbenchOverlayOpen, setWorkbenchOverlayOpen] = useState(false);
  const [workbenchWidth, setWorkbenchWidth] = useState<number>(loadLiveWorkbenchWidth);
  const [workbenchTab, setWorkbenchTab] = useState<LiveWorkbenchTab>("live");
  const [newProject, setNewProject] = useState(false);
  const [pathProject, setPathProject] = useState<Project | null>(null);
  const [newSessionOpen, setNewSessionOpen] = useState(false);
  const [rewindMessageId, setRewindMessageId] = useState("");
  const [rewinding, setRewinding] = useState(false);
  const [sessionDeletion, setSessionDeletion] = useState<{
    sessions: SessionToDelete[];
    onSuccess?: () => void;
  } | null>(null);
  const [providerManager, setProviderManager] = useState(false);
  const [runningCenterOpen, setRunningCenterOpen] = useState(false);
  const [terminalProcessesOpen, setTerminalProcessesOpen] = useState(false);
  const [requestedTerminalId, setRequestedTerminalId] = useState("");
  const [taskBoardOpen, setTaskBoardOpen] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [continuation, setContinuation] = useState<Provider | null>(null);
  const [firstTurnPrompt, setFirstTurnPrompt] = useState<{
    sessionId: string;
    kind: FirstTurnKind;
    overrideText: string | null;
    retryAttachments: TurnAttachment[];
    providerId: string;
    model: string;
  } | null>(null);
  const confirmedFirstTurns = useRef(loadConfirmedFirstTurns());
  const {
    connection,
    connected: wsConnected,
    reconnectAttempt,
    socketRef: socket,
    subscribeSession,
    resubscribeSession,
    subscribeProject,
    addMessageListener,
    addOpenListener
  } = useRealtimeWs();
  const [runState, setRunState] = useState<RunState | null>(null);
  const [subagentStreams, setSubagentStreams] = useState<Record<string, SubagentLiveStream>>({});
  const [sendNotice, setSendNotice] = useState("");
  const [clearingGoal, setClearingGoal] = useState(false);
  const [composerSheet, setComposerSheet] = useState<ComposerSheet>("none");
  const [workspaceView, setWorkspaceView] = useState<WorkspaceView>(() =>
    defaultWorkspaceView(params.sessionId)
  );
  const [terminalChatVisited, setTerminalChatVisited] = useState(false);
  const [filesVisited, setFilesVisited] = useState(false);
  const lastTerminalChatSessionId = useRef("");
  const openFileNonce = useRef(0);
  const workspaceViewRef = useRef(workspaceView);
  workspaceViewRef.current = workspaceView;
  const openWorkspace = useCallback(
    (nextProjectId: string, nextSessionId = "", replace = false, view?: WorkspaceView) => {
      setWorkspaceView(view ?? defaultWorkspaceView(nextSessionId));
      const path =
        !nextProjectId && routeLocation.pathname.startsWith("/nodes/local")
          ? "/nodes/local"
          : workspacePath(nextProjectId, nextSessionId);
      if (routeLocation.pathname === path) return;
      navigate(path, { replace });
    },
    [navigate, routeLocation.pathname]
  );
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [highlightMessageId, setHighlightMessageId] = useState("");
  const [messageHits, setMessageHits] = useState<
    Array<{ projectId: string; sessionId: string; messageId: string }>
  >([]);
  const [dirtyCount, setDirtyCount] = useState(0);
  const [gitCount, setGitCount] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("codex-omni:sidebar-collapsed") === "1";
    } catch {
      return false;
    }
  });
  const [projectSort, setProjectSortState] = useState<"created" | "updated">(() =>
    readProjectSort()
  );
  const [sessionSort, setSessionSortState] = useState<SessionListSort>(() => readSessionListSort());
  const [recentOpen, setRecentOpen] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(loadSidebarWidth);
  const [renamingProjectId, setRenamingProjectId] = useState("");
  const [projectRenameDraft, setProjectRenameDraft] = useState("");
  const [createFile, setCreateFile] = useState<{ content: string; language: string } | null>(null);
  const [createFilePath, setCreateFilePath] = useState("");
  const [openFileRequest, setOpenFileRequest] = useState<OpenFileRequest | null>(null);
  const activeProjectRef = useRef<Project | undefined>(undefined);
  const requestOpenFile = useCallback((path: string, line: number | null) => {
    const project = activeProjectRef.current;
    const cleaned = sanitizeFileRef(path);
    const opened = resolveOpenableFilePath(cleaned, project?.realPath, project?.displayPath);
    if (!opened) {
      toast.error("无法打开该文件路径。");
      return;
    }
    openFileNonce.current += 1;
    setFilesVisited(true);
    setWorkspaceView("files");
    setOpenFileRequest({
      path: cleaned,
      line: line ?? opened.line,
      nonce: openFileNonce.current
    });
  }, []);
  const [editorCommand, setEditorCommand] = useState<"goto-line" | "toggle-outline" | null>(null);
  const [enhanceNonce, setEnhanceNonce] = useState(0);
  const [focusCommit, setFocusCommit] = useState<{ hash: string; nonce: number } | null>(null);
  const focusCommitNonce = useRef(0);
  const openGitCommit = (hash: string) => {
    focusCommitNonce.current += 1;
    setFocusCommit({ hash, nonce: focusCommitNonce.current });
    setWorkspaceView("git");
  };
  const [showArchived, setShowArchived] = useState(false);
  const [renamingSessionId, setRenamingSessionId] = useState("");
  // Mount only the initiating editor so header/sidebar autoFocus cannot trigger blur-save.
  const [sessionRenameLocation, setSessionRenameLocation] = useState<"header" | "sidebar">(
    "header"
  );
  const [renameDraft, setRenameDraft] = useState("");
  const longPressTimer = useRef<number | null>(null);
  const [queuedTurns, setQueuedTurns] = useState<QueuedTurn[]>([]);
  const [insertingQueueId, setInsertingQueueId] = useState("");
  const [editingQueueId, setEditingQueueId] = useState("");
  const [queueDraft, setQueueDraft] = useState("");
  const [historyCursor, setHistoryCursor] = useState<MessageCursor | null>(null);
  const [hasOlderMessages, setHasOlderMessages] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [newerCursor, setNewerCursor] = useState<MessageCursor | null>(null);
  const [newerMessagesLoading, setNewerMessagesLoading] = useState(false);
  const [timelineLockId, setTimelineLockId] = useState<string | undefined>();
  const [followingLive, setFollowingLive] = useState(true);
  const [liveReturnNonce, setLiveReturnNonce] = useState(0);
  const [hasDeferredLiveEvents, setHasDeferredLiveEvents] = useState(false);
  const queuedCommands = useRef<QueuedCommand[]>(loadOutboundCommands());
  const replayCursors = useRef(new Map<string, ReplayCursor>());
  const [draftSessionKey, setDraftSessionKey] = useState("");
  const pendingDraftSave = useRef<(() => void) | null>(null);
  const continuedDraft = useRef<{
    sessionId: string;
    value: ReturnType<typeof parseComposerDraft>;
  } | null>(null);
  const cachedProjectId = useRef(projectId);
  const pendingContinuationSend = useRef<{
    sessionId: string;
    message: string | null;
    retryAttachments: TurnAttachment[];
    providerId: string;
  } | null>(null);
  const chatScroll = useRef<HTMLDivElement | null>(null);
  const stickToBottom = useRef(true);
  const historyLoadingRef = useRef(false);
  const historyRequestId = useRef(0);
  const historyRevision = useRef(0);
  const historyExpanded = useRef(false);
  const historyScrollSnapshot = useRef<{ height: number; top: number } | null>(null);
  const currentSessionId = useRef(sessionId);
  const clockOffsetRef = useRef(0);
  const liveEventsRef = useRef<TimelineItem[]>([]);
  const eventsRef = useRef<TimelineItem[]>([]);
  const contextBackfilledSessionRef = useRef("");
  const cachedSessionId = useRef(sessionId);
  currentSessionId.current = sessionId;
  eventsRef.current = events;
  const restoreLiveTimeline = useCallback(
    (invalidate = true) => {
      stickToBottom.current = true;
      historyExpanded.current = false;
      historyScrollSnapshot.current = null;
      // Returning to the live tail starts a fresh paging window. A completed
      // history walk may have exhausted its cursor even when the cached latest
      // page still has older messages. An unchanged refetch will not rerun the
      // page effect, so restore the cursor here as well as the cards.
      historyRequestId.current += 1;
      historyLoadingRef.current = false;
      setHistoryLoading(false);
      setNewerCursor(null);
      setNewerMessagesLoading(false);
      const latestPage = qc.getQueryData<SessionDetailPage>(["session", sessionId]);
      let nextLive = liveEventsRef.current;
      if (latestPage && latestPage.session.id === sessionId) {
        const historical = latestPage.messages
          .filter(isVisibleTimelineMessage)
          .map((message) => fromMessage(message));
        if (historical.length) {
          const resolved = resolveTaskState({
            sessionStatus: latestPage.session.status,
            messages: latestPage.latestRun
              ? [...latestPage.messages, latestPage.latestRun]
              : latestPage.messages
          });
          nextLive = capLiveTimelineEvents(
            mergeSessionTimeline({
              historical,
              current: nextLive,
              historyExpanded: false,
              preserveConversation: true,
              settled: Boolean(resolved && resolved.status !== "running")
            })
          );
          liveEventsRef.current = nextLive;
        }
      }
      // Never wipe the timeline to [] if liveEventsRef was not yet hydrated
      // (for example after jumping via outline before latest-page cache settled).
      const restored = nextLive.length
        ? capLiveTimelineEvents(nextLive)
        : capLiveTimelineEvents(eventsRef.current);
      if (restored.length) liveEventsRef.current = restored;
      const liveCursor = liveTimelineHistoryCursor(restored);
      if (latestPage) {
        setHistoryCursor(liveCursor ?? latestPage.nextCursor);
        setHasOlderMessages(Boolean(liveCursor) || latestPage.hasMore);
      }
      setTimelineLockId(undefined);
      setHighlightMessageId("");
      setFollowingLive(true);
      setHasDeferredLiveEvents(false);
      setEvents(restored);
      setLiveReturnNonce((value) => value + 1);
      if (invalidate && sessionId) void qc.invalidateQueries({ queryKey: ["session", sessionId] });
    },
    [qc, sessionId]
  );
  const pauseLiveTimeline = useCallback(() => {
    if (!hasVisibleEvents || !stickToBottom.current) return;
    stickToBottom.current = false;
    setFollowingLive(false);
  }, [hasVisibleEvents]);
  const resumeLiveTimeline = useCallback(() => {
    restoreLiveTimeline(true);
  }, [restoreLiveTimeline]);
  const handleTimelineLockHandled = useCallback(() => {
    setTimelineLockId((current) => (current ? undefined : current));
  }, []);
  const detail = useQuery({
    queryKey: ["session", sessionId],
    queryFn: ({ signal }) =>
      api<SessionDetailPage>(`/api/sessions/${sessionId}?limit=${SESSION_PAGE_SIZE}`, { signal }),
    enabled: Boolean(sessionId),
    refetchOnWindowFocus: false
  });
  const projects = useQuery(projectsQuery);
  const providers = useQuery(providersQuery);
  const settings = useQuery(settingsQuery);
  const templates = useQuery({
    queryKey: ["templates"],
    queryFn: () => api<PromptTemplate[]>("/api/templates")
  });
  const projectGroupsQuery = useQuery({
    queryKey: ["project-groups"],
    queryFn: () => api<ProjectGroup[]>("/api/project-groups")
  });
  const runtime = useQuery({
    queryKey: ["runtime"],
    queryFn: () => api<RuntimeInfo>("/api/runtime"),
    // Real-time host metrics arrive over the shared WebSocket every 2s.
    // Only fall back to HTTP polling when WebSocket is disconnected.
    refetchInterval: connection === "connected" ? false : 30_000
  });
  const activeRuns = useActiveRuns(true);
  const terminalProcesses = useTerminalProcesses(
    true,
    terminalProcessesOpen ? 3000 : wsConnected ? false : 30_000
  );
  const pendingApprovalQuery = useQuery({
    queryKey: ["approvals", "pending"],
    queryFn: () => api<Array<{ id: string }>>("/api/approvals?status=pending&limit=50"),
    refetchInterval: wsConnected ? false : 15_000
  });
  const gitSummaryQuery = useQuery<GitStatusSummary | null>({
    queryKey: gitStatusSummaryQueryKey(projectId),
    queryFn: () => null,
    enabled: false
  });
  const effectiveGitCount = projectId ? (gitSummaryQuery.data?.changedCount ?? gitCount) : 0;
  const workspaceSettings = { ...defaultWorkspaceSettings, ...(settings.data ?? {}) };
  useEffect(() => {
    const serverPref = settings.data?.diffViewMode;
    if (!serverPref) return;
    writeDiffViewPreference(serverPref);
  }, [settings.data?.diffViewMode]);
  useEffect(() => {
    const serverProjectSort = settings.data?.sidebarProjectSort;
    if (!serverProjectSort) return;
    setProjectSortState(serverProjectSort);
    writeProjectSort(serverProjectSort);
  }, [settings.data?.sidebarProjectSort]);
  useEffect(() => {
    const serverSessionSort = settings.data?.sidebarSessionSort;
    if (!serverSessionSort) return;
    setSessionSortState(serverSessionSort);
    writeSessionListSort(serverSessionSort);
  }, [settings.data?.sidebarSessionSort]);
  const savePreferences = useMutation({
    mutationFn: (patch: {
      diffViewMode?: "auto" | "split" | "unified";
      sidebarProjectViewMode?: "flat" | "grouped";
      sidebarUngroupedCollapsed?: boolean;
      sidebarExpandedProjectIds?: string[];
      sidebarProjectSort?: "created" | "updated";
      sidebarSessionSort?: "created" | "updated";
    }) =>
      api<WorkspaceSettings>("/api/settings/preferences", {
        method: "PUT",
        body: JSON.stringify(patch)
      }),
    onMutate: (patch) => {
      qc.setQueryData<WorkspaceSettings>(["settings"], (current) => ({
        ...defaultWorkspaceSettings,
        ...(current ?? {}),
        ...patch
      }));
    },
    onSuccess: (updated) => {
      qc.setQueryData(["settings"], updated);
    }
  });
  const setProjectSort = useCallback(
    (next: "created" | "updated") => {
      setProjectSortState(next);
      writeProjectSort(next);
      savePreferences.mutate({ sidebarProjectSort: next });
    },
    [savePreferences]
  );
  const setSessionSort = useCallback(
    (next: SessionListSort) => {
      setSessionSortState(next);
      writeSessionListSort(next);
      savePreferences.mutate({ sidebarSessionSort: next });
    },
    [savePreferences]
  );
  useEffect(() => {
    if (!wsConnected) setInsertingQueueId("");
  }, [wsConnected]);
  useEffect(() => {
    setGitCount(0);
    if (!projectId) return;
    return subscribeProject(projectId, readSavedGitRepository(projectId));
  }, [projectId, subscribeProject]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k") return;
      if (event.ctrlKey && !event.metaKey && workspaceView === "terminal") return;
      event.preventDefault();
      setPaletteOpen(true);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [workspaceView]);
  useEffect(() => {
    try {
      localStorage.setItem("codex-omni:sidebar-collapsed", sidebarCollapsed ? "1" : "0");
    } catch {
      // ignore storage failures
    }
  }, [sidebarCollapsed]);
  useEffect(() => {
    persistSidebarWidth(sidebarWidth);
  }, [sidebarWidth]);
  useEffect(() => {
    if (!highlightMessageId) return;
    const timer = window.setTimeout(() => setHighlightMessageId(""), 5000);
    return () => window.clearTimeout(timer);
  }, [highlightMessageId]);
  const sessions = useQuery({
    ...projectSessionsQuery(projectId),
    enabled: Boolean(projectId)
  });
  const projectSessions = useMemo(() => sortSessionsByLatest(sessions.data ?? []), [sessions.data]);
  const sessionDisplayTitles = useMemo(
    () =>
      numberedDuplicateTitles(
        projectSessions.filter((session) => session.kind === "terminal-chat")
      ),
    [projectSessions]
  );
  const projectList = useMemo(() => {
    const list = [...(projects.data ?? [])];
    list.sort((left, right) => {
      const leftPinned = left.pinnedAt ?? 0;
      const rightPinned = right.pinnedAt ?? 0;
      if (Boolean(leftPinned) !== Boolean(rightPinned)) return rightPinned ? 1 : -1;
      if (leftPinned && rightPinned && leftPinned !== rightPinned) return rightPinned - leftPinned;
      const leftValue = projectSort === "updated" ? left.updatedAt : left.createdAt;
      const rightValue = projectSort === "updated" ? right.updatedAt : right.createdAt;
      return (
        rightValue - leftValue ||
        right.createdAt - left.createdAt ||
        left.name.localeCompare(right.name)
      );
    });
    return list;
  }, [projectSort, projects.data]);
  const {
    providerId,
    model,
    clientType: composerClient,
    ready: composerReady,
    selectProvider,
    setModel,
    setComposerClient
  } = useComposerSelection({
    sessionId,
    session: detail.data?.session,
    projectProviderId: projects.data?.find((project) => project.id === projectId)?.providerId,
    providers: providers.data
  });
  const modelSaves = useRef(new Map<string, Promise<Session>>());
  const outlineQuery = useQuery({
    queryKey: ["session-outline", sessionId],
    queryFn: () => api<{ items: SessionOutlineItem[] }>(`/api/sessions/${sessionId}/outline`),
    enabled: Boolean(sessionId),
    refetchOnWindowFocus: false
  });
  const agentQuery = useQuery({
    queryKey: ["session-agents", sessionId],
    queryFn: ({ signal }) => api<AgentEntry[]>(`/api/sessions/${sessionId}/agents`, { signal }),
    enabled: Boolean(sessionId) && detail.isSuccess,
    refetchInterval: runState?.status === "running" ? (wsConnected ? 6000 : 2500) : false,
    retry: 1
  });
  useEffect(() => {
    setSubagentStreams({});
  }, [sessionId]);

  const agents = agentQuery.data ?? [];
  useEffect(() => {
    if (
      projectId &&
      projects.isSuccess &&
      !projects.data.some((project) => project.id === projectId)
    ) {
      openWorkspace("", "", true);
    }
  }, [projectId, projects.data, projects.isSuccess, openWorkspace]);
  useEffect(() => {
    const updateViewport = () => {
      const mobile = window.innerWidth < 768;
      const wide = window.innerWidth >= 1280;
      setIsMobile(mobile);
      setIsWideDesktop(wide);
      if (!mobile) setSidebar(true);
      if (wide) setWorkbenchOverlayOpen(false);
    };
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);
  useEffect(() => {
    persistLiveWorkbenchMode(workbenchMode);
  }, [workbenchMode]);
  useEffect(() => {
    persistLiveWorkbenchOpen(workbenchOpen);
  }, [workbenchOpen]);
  useEffect(() => {
    persistLiveWorkbenchWidth(workbenchWidth);
  }, [workbenchWidth]);
  useEffect(() => {
    if (workbenchMode === "running" && runState?.status === "running") {
      setWorkbenchOpen(true);
    }
  }, [runState?.status, workbenchMode]);

  const prevRunStatusRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    const runningCount = activeRuns.data?.length ?? 0;
    const status = runState?.status;
    let phase: ThemeActivityPhase = "idle";
    let label = "READY";

    if (status === "running") {
      phase = "thinking";
      label = "THINKING";
      for (let i = events.length - 1; i >= 0; i -= 1) {
        const entry = events[i]!;
        if (entry.kind === "user") break;
        if (entry.streaming && entry.kind === "assistant") {
          phase = "streaming";
          label = "STREAMING";
          break;
        }
        if (entry.streaming && entry.kind === "tool") {
          phase = "tool";
          label = "TOOL";
          break;
        }
        if (entry.streaming && entry.kind === "reasoning") {
          phase = "thinking";
          label = "THINKING";
          break;
        }
      }
      if (phase === "thinking" && runState?.firstResponseAt) {
        phase = "tool";
        label = "WORKING";
      }
    } else if (runningCount > 0) {
      phase = "tool";
      label = `${runningCount} RUNNING`;
    } else if (prevRunStatusRef.current === "running" && status) {
      phase = "done";
      label = "DONE";
    }

    prevRunStatusRef.current = status;
    publishThemeActivity({ phase, label, activeRunsCount: runningCount });
  }, [activeRuns.data?.length, events, runState?.firstResponseAt, runState?.status]);
  useEffect(() => {
    const previous = cachedSessionId.current;
    if (previous && previous !== sessionId) {
      qc.removeQueries({ queryKey: ["session", previous] });
    }
    const previousProject = cachedProjectId.current;
    if (previousProject && previousProject !== projectId) {
      qc.removeQueries({ queryKey: ["sessions", previousProject], type: "inactive" });
      qc.removeQueries({ queryKey: ["terminals", previousProject] });
    }
    cachedSessionId.current = sessionId;
    cachedProjectId.current = projectId;
    historyRevision.current = 0;
    setEvents([]);
    setRunState(null);
    setSendNotice("");
    setClearingGoal(false);
    setContinuation(null);
    setQueuedTurns([]);
    setInsertingQueueId("");
    setEditingQueueId("");
    setQueueDraft("");
    setAttachments([]);
    setAttachError("");
    attachmentReads.current = { pending: 0 };
    setPreparingAttachments(false);
    setDragActive(false);
    setSending(false);
    stickToBottom.current = true;
    setHistoryCursor(null);
    setNewerCursor(null);
    setNewerMessagesLoading(false);
    setHasOlderMessages(false);
    setHistoryLoading(false);
    setFollowingLive(true);
    setHasDeferredLiveEvents(false);
    historyRequestId.current += 1;
    historyLoadingRef.current = false;
    historyExpanded.current = false;
    historyScrollSnapshot.current = null;
    liveEventsRef.current = [];
    eventsRef.current = [];
    contextBackfilledSessionRef.current = "";
    setTimelineLockId(undefined);
  }, [projectId, qc, sessionId]);
  useEffect(() => {
    if (followingLive) liveEventsRef.current = events;
  }, [events, followingLive]);
  useEffect(() => {
    // Flush the previous conversation before reading the next draft. A quick
    // switch can otherwise cancel the debounced write and lose the last edit.
    pendingDraftSave.current?.();
    pendingDraftSave.current = null;
    const key = sessionId ? `codex-omni:draft:${projectId}:${sessionId}` : "";
    setDraftSessionKey(key);
    const pending = continuedDraft.current?.sessionId === sessionId ? continuedDraft.current : null;
    const draft = pending?.value ?? parseComposerDraft(key ? localStorage.getItem(key) : null);
    if (pending) continuedDraft.current = null;
    setInput(draft.text);
    setSlashOpen(false);
    setComposerSheet("none");
    setAttachments(draft.attachments);
    setAttachError("");
  }, [projectId, sessionId]);
  useEffect(() => {
    // The key is restored in the same state update as text and attachments,
    // so an old render cannot write its draft under the newly selected ID.
    const key = draftSessionKey;
    if (!key) return;
    const save = () => {
      try {
        if (input || attachments.length)
          localStorage.setItem(key, stringifyComposerDraft(input, attachments));
        else localStorage.removeItem(key);
      } catch {
        // A full browser cache must not prevent selecting another conversation.
      }
    };
    pendingDraftSave.current = save;
    const timer = window.setTimeout(() => {
      save();
      if (pendingDraftSave.current === save) pendingDraftSave.current = null;
    }, 200);
    return () => window.clearTimeout(timer);
  }, [attachments, draftSessionKey, input]);
  useEffect(() => () => pendingDraftSave.current?.(), []);
  const clearRewoundTimeline = useCallback((session: Session) => {
    historyRevision.current = session.historyRevision ?? 0;
    historyRequestId.current += 1;
    historyLoadingRef.current = false;
    historyExpanded.current = false;
    historyScrollSnapshot.current = null;
    liveEventsRef.current = [];
    eventsRef.current = [];
    contextBackfilledSessionRef.current = "";
    stickToBottom.current = true;
    setEvents([]);
    setRunState(null);
    setHistoryCursor(null);
    setNewerCursor(null);
    setNewerMessagesLoading(false);
    setHasOlderMessages(false);
    setHistoryLoading(false);
    setFollowingLive(true);
    setHasDeferredLiveEvents(false);
    setTimelineLockId(undefined);
    setMessageHits([]);
    setHighlightMessageId("");
    replayCursors.current.delete(session.id);
    try {
      localStorage.removeItem(replayCursorKey(session.id));
    } catch {
      /* Optional replay cache. */
    }
  }, []);
  useEffect(() => {
    if (!detail.data || detail.data.session.id !== sessionId) return;
    const revision = detail.data.session.historyRevision ?? 0;
    // A rewind replaces history. Neither a late HTTP page nor live rows from
    // the previous revision may be merged back into the current conversation.
    if (revision < historyRevision.current) return;
    if (revision > historyRevision.current) {
      clearRewoundTimeline(detail.data.session);
      void qc.invalidateQueries({ queryKey: ["session-outline", sessionId] });
    }
    const messages = detail.data.messages;
    const historical = messages
      .filter(isVisibleTimelineMessage)
      .map((message) => fromMessage(message));
    // Keep already loaded older pages while a paging request is in flight.
    // React Query may refresh the latest page during that request; treating
    // the timeline as collapsed here would briefly rebuild it from only the
    // newest page and make the newly loaded rows disappear.
    const expanded = historyExpanded.current || historyLoadingRef.current;
    const following = stickToBottom.current;
    const resolved = resolveTaskState({
      sessionStatus: detail.data.session.status,
      messages: detail.data.latestRun ? [...messages, detail.data.latestRun] : messages
    });

    // Once history paging has started, keep the visible timeline stable while
    // the latest-page query is refreshed in the background. WebSocket events
    // continue to update liveEventsRef; returning to the latest view will
    // reconcile them through restoreLiveTimeline().
    if (!following && expanded) {
      liveEventsRef.current = capLiveTimelineEvents(
        mergeSessionTimeline({
          historical,
          current: liveEventsRef.current,
          historyExpanded: false,
          preserveConversation: true,
          settled: Boolean(resolved && resolved.status !== "running")
        })
      );
      setRunState((current) => reconcileTaskState(current, resolved));
      return;
    }

    setEvents((current) => {
      liveEventsRef.current = capLiveTimelineEvents(
        mergeSessionTimeline({
          historical,
          current: liveEventsRef.current,
          historyExpanded: false,
          preserveConversation: true,
          settled: Boolean(resolved && resolved.status !== "running")
        })
      );
      const merged = mergeSessionTimeline({
        historical,
        current: following ? liveEventsRef.current : current,
        historyExpanded: expanded,
        preserveConversation: true,
        settled: Boolean(resolved && resolved.status !== "running")
      });
      return following
        ? capLiveTimelineEvents(merged)
        : capPausedTimelineEvents(merged, historical);
    });
    if (!expanded) {
      setHistoryCursor(detail.data.nextCursor);
      setHasOlderMessages(detail.data.hasMore);
    }
    setRunState((current) => reconcileTaskState(current, resolved));
  }, [
    detail.data?.messages,
    detail.data?.latestRun,
    detail.data?.session.status,
    detail.data?.session.historyRevision,
    sessionId,
    qc,
    clearRewoundTimeline
  ]);
  useEffect(() => {
    if (!sessionId || !stickToBottom.current) return;
    const cursor = liveTimelineHistoryCursor(events);
    if (!cursor) return;
    setHasOlderMessages(true);
    setHistoryCursor((current) =>
      current?.id === cursor.id && current.createdAt === cursor.createdAt ? current : cursor
    );
  }, [events, sessionId]);
  useLayoutEffect(() => {
    const container = chatScroll.current;
    if (!container) return;
    if (timelineLockId) {
      historyScrollSnapshot.current = null;
      return;
    }
    const snapshot = historyScrollSnapshot.current;
    if (snapshot) {
      container.scrollTop = snapshot.top + (container.scrollHeight - snapshot.height);
      historyScrollSnapshot.current = null;
      return;
    }
    // The project list and welcome screen share the scroller, but start at the top.
    if (!hasVisibleEvents || !stickToBottom.current || historyLoadingRef.current) return;
    container.scrollTop = container.scrollHeight;
  }, [events, hasVisibleEvents, runState, timelineLockId]);
  const providerIdRef = useRef(providerId);
  providerIdRef.current = providerId;
  const workspaceSettingsRef = useRef(workspaceSettings);
  workspaceSettingsRef.current = workspaceSettings;
  const resetRewoundSession = useCallback(
    async (session: Session) => {
      if (
        currentSessionId.current !== session.id ||
        (session.historyRevision ?? 0) <= historyRevision.current
      )
        return;
      clearRewoundTimeline(session);
      await qc.cancelQueries({ queryKey: ["session", session.id] });
      if (
        currentSessionId.current !== session.id ||
        (session.historyRevision ?? 0) !== historyRevision.current
      )
        return;
      qc.setQueryData<SessionDetailPage>(["session", session.id], {
        session,
        messages: [],
        latestRun: null,
        hasMore: false,
        nextCursor: null,
        threadGoal: null
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["session", session.id] }),
        qc.invalidateQueries({ queryKey: ["session-outline", session.id] }),
        qc.invalidateQueries({ queryKey: ["sessions", session.projectId] }),
        qc.invalidateQueries({ queryKey: ["active-runs"] }),
        qc.invalidateQueries({ queryKey: ["recent-run-sessions"] }),
        qc.invalidateQueries({ queryKey: ["run-stats"] }),
        qc.invalidateQueries({ queryKey: ["approvals"] }),
        qc.invalidateQueries({ queryKey: ["approval-stats"] })
      ]);
    },
    [qc, clearRewoundTimeline]
  );
  useEffect(() => {
    persistComposerProviderId(providerId);
  }, [providerId]);
  useEffect(() => {
    let disposed = false;
    let timelineFlushTimer: number | undefined;
    let agentTimer: number | undefined;
    let timelineFlushRaf: number | undefined;
    let settledTurn = false;
    let timelineUpdates: Array<(current: TimelineItem[]) => TimelineItem[]> = [];
    const clearTimelineFlush = () => {
      if (timelineFlushTimer !== undefined) {
        window.clearTimeout(timelineFlushTimer);
        timelineFlushTimer = undefined;
      }
      if (timelineFlushRaf !== undefined) {
        window.cancelAnimationFrame(timelineFlushRaf);
        timelineFlushRaf = undefined;
      }
    };
    const flushTimelineUpdates = () => {
      clearTimelineFlush();
      if (!timelineUpdates.length || disposed) {
        timelineUpdates = [];
        return;
      }
      const updates = timelineUpdates;
      timelineUpdates = [];
      setEvents((current) => updates.reduce((next, update) => update(next), current));
    };
    const enqueueTimelineUpdate = (update: (current: TimelineItem[]) => TimelineItem[]) => {
      const revision = historyRevision.current;
      timelineUpdates.push((displayed) => {
        if (revision !== historyRevision.current) return displayed;
        const following = stickToBottom.current;
        const base = following ? displayed : liveEventsRef.current;
        const next = capLiveTimelineEvents(update(base));
        liveEventsRef.current = next;
        return following ? next : displayed;
      });
      if (timelineUpdates.length >= LIVE_TIMELINE_FLUSH_MAX_BATCH) {
        flushTimelineUpdates();
        return;
      }
      if (timelineFlushRaf === undefined && timelineFlushTimer === undefined) {
        if (typeof window.requestAnimationFrame === "function" && !document.hidden) {
          timelineFlushRaf = window.requestAnimationFrame(flushTimelineUpdates);
        } else {
          timelineFlushTimer = window.setTimeout(flushTimelineUpdates, LIVE_TIMELINE_FLUSH_MS);
        }
      }
    };

    const recordCursor = (requestId: unknown, seq: unknown) => {
      if (typeof requestId !== "string" || typeof seq !== "number") return;
      const current = replayCursors.current.get(sessionId);
      const next =
        current?.requestId === requestId
          ? { requestId, lastSeq: Math.max(current.lastSeq, seq) }
          : { requestId, lastSeq: seq };
      replayCursors.current.set(sessionId, next);
      try {
        localStorage.setItem(replayCursorKey(sessionId), JSON.stringify(next));
      } catch {
        // Cursor persistence is an optimization; in-memory replay remains available.
      }
    };
    const refreshSession = () => {
      flushTimelineUpdates();
      void qc.invalidateQueries({ queryKey: ["sessions", projectId] });
      void qc.invalidateQueries({ queryKey: ["session", sessionId] });
      void qc.invalidateQueries({ queryKey: ["active-runs"] });
    };
    const cachedCursor = () => {
      const inMemory = replayCursors.current.get(sessionId);
      if (inMemory) return inMemory;
      try {
        const stored = JSON.parse(localStorage.getItem(replayCursorKey(sessionId)) ?? "null");
        if (stored && typeof stored.requestId === "string" && typeof stored.lastSeq === "number") {
          replayCursors.current.set(sessionId, stored);
          return stored as ReplayCursor;
        }
      } catch {
        localStorage.removeItem(replayCursorKey(sessionId));
      }
      return undefined;
    };

    const flushPendingCommands = (ws: WebSocket) => {
      if (disposed || ws.readyState !== WebSocket.OPEN) return;
      const pendingCommands = queuedCommands.current;
      for (const pending of pendingCommands) ws.send(pending.data);
      if (pendingCommands.length) setSendNotice("正在确认待发送消息");
    };

    const removeMessageListener = addMessageListener((event) => {
      if (disposed) return;
      if (event.type === "server.error") {
        const text = String(event.payload?.message ?? "Server command failed");
        if (typeof event.payload?.clientId === "string") {
          setInsertingQueueId((current) => (current === event.payload.clientId ? "" : current));
          queuedCommands.current = queuedCommands.current.filter(
            (item) => item.id !== event.payload.clientId
          );
          persistOutboundCommands(queuedCommands.current);
        }
        if (!event.sessionId || event.sessionId === sessionId) {
          setSendNotice(text);
          const errorKey =
            typeof event.requestId === "string" &&
            event.requestId &&
            event.payload?.continuation === true &&
            typeof event.payload?.kind === "string"
              ? `error-${event.requestId}-continuation.${event.payload.kind}`
              : `server-error-${Date.now()}`;
          enqueueTimelineUpdate((current) =>
            upsert(current, errorKey, {
              kind: "error",
              text,
              ...(typeof event.payload?.messageId === "string"
                ? { messageId: event.payload.messageId }
                : {}),
              providerId: providerIdRef.current,
              createdAt:
                typeof event.payload?.createdAt === "number" ? event.payload.createdAt : Date.now()
            })
          );
        }
        return;
      }
      if (event.type === "queue.acknowledged") {
        const queueId = String(event.payload?.queueId ?? "");
        if (queueId) {
          if (event.payload?.status !== "queued") {
            setInsertingQueueId((current) => (current === queueId ? "" : current));
          }
          queuedCommands.current = queuedCommands.current.filter((item) => item.id !== queueId);
          persistOutboundCommands(queuedCommands.current);
        }
        if (
          event.sessionId === sessionId &&
          (event.payload?.status === "running" || event.payload?.status === "steered")
        ) {
          setQueuedTurns((current) => current.filter((item) => item.id !== queueId));
          setSendNotice(event.payload?.status === "steered" ? "已插入当前对话" : "正在启动任务");
        }
        return;
      }
      if (event.sessionId !== sessionId) return;
      if (event.type === "subagent.delta") {
        const deltaPayload = (event.payload ?? {}) as SubagentDeltaPayload;
        setSubagentStreams((current) => applySubagentDelta(current, deltaPayload));
        if (deltaPayload.kind === "state" || deltaPayload.kind === "item_done") {
          if (agentTimer === undefined) {
            agentTimer = window.setTimeout(() => {
              agentTimer = undefined;
              void qc.invalidateQueries({ queryKey: ["session-agents", sessionId] });
            }, 350);
          }
        }
        return;
      }
      if (["turn.completed", "run.failed", "run.interrupted"].includes(event.type)) {
        setSubagentStreams({});
      }
      const payload = (event.payload ?? {}) as Record<string, any>;
      if (
        agentTimer === undefined &&
        (payload.subagent ||
          payload.taskId ||
          payload.receiverThreadIds ||
          [
            "Agent",
            "Task",
            "SendMessage",
            "spawn_agent",
            "wait_agent",
            "close_agent",
            "send_input",
            "resume_agent"
          ].includes(payload.tool) ||
          [
            "session.rewound",
            "session.snapshot",
            "turn.completed",
            "run.failed",
            "run.interrupted"
          ].includes(event.type))
      ) {
        agentTimer = window.setTimeout(() => {
          agentTimer = undefined;
          void qc.invalidateQueries({ queryKey: ["session-agents", sessionId] });
        }, 500);
      }

      if (event.type === "session.rewound" && payload.session) {
        timelineUpdates = [];
        clearTimelineFlush();
        settledTurn = false;
        void resetRewoundSession(payload.session);
        return;
      }

      if (event.type === "session.snapshot") {
        const snapshot = payload as SessionSnapshot;
        if ((snapshot.session?.historyRevision ?? 0) < historyRevision.current) return;
        // Hidden tabs can miss session.rewound. Rebuild their history when they
        // subscribe again instead of merging a shorter history into stale rows.
        const replaceHistory = (snapshot.session?.historyRevision ?? 0) > historyRevision.current;
        if (replaceHistory && snapshot.session) {
          timelineUpdates = [];
          clearTimelineFlush();
          void resetRewoundSession(snapshot.session);
        }
        settledTurn = Boolean(
          (snapshot.run && snapshot.run.status !== "running") ||
          (!snapshot.run &&
            snapshot.session?.status &&
            snapshot.session.status !== "idle" &&
            snapshot.session.status !== "running")
        );
        if (snapshot.session && !replaceHistory) {
          qc.setQueriesData<Session[]>({ queryKey: ["sessions", projectId] }, (current) =>
            current?.map((item) =>
              item.id === snapshot.session.id ? { ...item, ...snapshot.session } : item
            )
          );
          qc.setQueryData<SessionDetailPage>(["session", sessionId], (current) =>
            current &&
            (current.session.historyRevision ?? 0) === (snapshot.session.historyRevision ?? 0)
              ? {
                  ...current,
                  session: snapshot.session,
                  ...(snapshot.threadGoal !== undefined ? { threadGoal: snapshot.threadGoal } : {})
                }
              : current
          );
        }
        setQueuedTurns(snapshot.queue ?? []);
        if (typeof snapshot.serverTime === "number") {
          clockOffsetRef.current = snapshot.serverTime - Date.now();
        }
        if (snapshot.run) {
          const reconnecting = reconnectNoticeFrom(snapshot.run.reconnecting);
          setRunState({
            startedAt: snapshot.run.startedAt,
            runId: snapshot.run.id,
            ...(snapshot.run.firstResponseAt
              ? { firstResponseAt: snapshot.run.firstResponseAt }
              : {}),
            ...(snapshot.run.endedAt ? { endedAt: snapshot.run.endedAt } : {}),
            ...(snapshot.run.usage ? { usage: snapshot.run.usage } : {}),
            status: snapshot.run.status,
            ...(snapshot.run.reason ? { reason: snapshot.run.reason } : {}),
            ...(reconnecting ? { reconnecting } : {})
          });
        } else if (snapshot.session?.status && snapshot.session.status !== "idle") {
          setRunState({
            startedAt: snapshot.session.updatedAt,
            endedAt: snapshot.session.updatedAt,
            status: snapshot.session.status
          });
        } else {
          setRunState(null);
        }
        if (!stickToBottom.current && snapshot.approvals?.length) {
          setHasDeferredLiveEvents(true);
        }
        enqueueTimelineUpdate((current) =>
          (snapshot.approvals ?? []).reduce(
            (items, approval) =>
              upsert(items, `approval-${approval.id}`, {
                kind: "approval",
                text: approval.command,
                data: {
                  ...(approval.payload ?? {}),
                  approvalId: approval.id,
                  command: approval.command,
                  status: "pending"
                },
                providerId: providerIdRef.current,
                createdAt: approval.createdAt
              }),
            current
          )
        );
        if (snapshot.replayTruncated) {
          recordCursor(event.requestId, event.seq);
          setSendNotice("实时事件较多，已从持久记录恢复最新状态");
        }
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        return;
      }
      if (event.type === "thread.goal.updated") {
        const goal = (payload.goal ?? null) as ThreadGoal | null;
        qc.setQueryData<SessionDetailPage>(["session", sessionId], (current) =>
          current ? { ...current, threadGoal: goal } : current
        );
        const text = String(payload.message ?? "");
        if (text) {
          enqueueTimelineUpdate((current) =>
            upsert(current, `error-${sessionId}-thread.goal`, {
              kind: "error",
              text,
              data: {
                tool: "thread_goal",
                title: payload.title,
                message: text,
                status: goal?.status,
                goal
              },
              providerId: providerIdRef.current,
              createdAt: Date.now()
            })
          );
        }
        return;
      }

      recordCursor(event.requestId, event.seq);
      if (event.type === "queue.updated") {
        setQueuedTurns(Array.isArray(payload.items) ? payload.items : []);
        return;
      }
      if (event.type === "approval.resolved") {
        enqueueTimelineUpdate((current) =>
          current.map((item) =>
            item.id === `approval-${payload.approvalId}`
              ? {
                  ...item,
                  text:
                    payload.status === "declined"
                      ? "已拒绝该命令"
                      : payload.status === "cancelled"
                        ? "确认已取消"
                        : "已允许该命令",
                  data: { ...item.data, ...payload }
                }
              : item
          )
        );
        return;
      }
      if (event.type === "user.message") {
        settledTurn = false;
        if (!stickToBottom.current) setHasDeferredLiveEvents(true);
        enqueueTimelineUpdate((current) =>
          upsert(current, String(payload.id ?? `user-${event.requestId}`), {
            kind: "user",
            ...(typeof payload.id === "string" ? { messageId: payload.id } : {}),
            text: String(payload.message ?? ""),
            providerId: payload.providerId ?? providerIdRef.current,
            data: {
              attachments: timelineAttachments(payload),
              ...(typeof payload.displayMessage === "string"
                ? { displayMessage: payload.displayMessage }
                : {}),
              ...(payload.turnOptions ? { turnOptions: payload.turnOptions } : {}),
              ...(payload.continuation === true ? { continuation: true } : {}),
              ...(payload.continuationRetry === true ? { continuationRetry: true } : {}),
              ...(payload.failureRetry === true ? { failureRetry: true } : {})
            },
            createdAt: payload.createdAt ?? Date.now()
          })
        );
        void qc.invalidateQueries({ queryKey: ["sessions", projectId] });
        void qc.invalidateQueries({ queryKey: ["session-outline", sessionId] });
        return;
      }
      if (event.type === "run.reconnecting") {
        const reconnecting = reconnectNoticeFrom(payload);
        setRunState((current) =>
          patchTaskState(current, {
            status: "running",
            ...(typeof event.requestId === "string" ? { runId: event.requestId } : {}),
            ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
            ...(reconnecting ? { reconnecting } : {})
          })
        );
        return;
      }
      if (event.type === "run.started" || event.type === "turn.started") {
        settledTurn = false;
        setRunState((current) => {
          const next = beginRunningTaskState(current, {
            ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
            ...(typeof event.requestId === "string" ? { runId: event.requestId } : {})
          });
          return event.type === "run.started"
            ? patchTaskState(next, { status: "running", reconnecting: null })
            : next;
        });
        void qc.invalidateQueries({ queryKey: ["active-runs"] });
      } else if (event.type === "turn.completed") {
        settledTurn = true;
        setRunState((current) =>
          patchTaskState(current, {
            status: "completed",
            ...(typeof event.requestId === "string" ? { runId: event.requestId } : {}),
            ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
            ...(typeof payload.firstResponseAt === "number"
              ? { firstResponseAt: payload.firstResponseAt }
              : {}),
            endedAt: payload.endedAt ?? Date.now(),
            ...(payload.usage ? { usage: payload.usage } : {})
          })
        );
        refreshSession();
      } else if (event.type === "run.failed") {
        settledTurn = true;
        setRunState((current) =>
          patchTaskState(current, {
            status: "failed",
            ...(typeof event.requestId === "string" ? { runId: event.requestId } : {}),
            ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
            endedAt: payload.endedAt ?? Date.now(),
            ...(payload.usage ? { usage: payload.usage } : {}),
            ...(payload.reason || payload.message
              ? { reason: String(payload.reason ?? payload.message) }
              : {})
          })
        );
        refreshSession();
      } else if (event.type === "run.cancelled") {
        settledTurn = true;
        setRunState((current) =>
          patchTaskState(current, {
            status: "cancelled",
            ...(typeof event.requestId === "string" ? { runId: event.requestId } : {}),
            ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
            endedAt: payload.endedAt ?? Date.now(),
            ...(payload.reason ? { reason: String(payload.reason) } : {})
          })
        );
        refreshSession();
      } else if (event.type === "run.interrupted") {
        settledTurn = true;
        setRunState((current) =>
          patchTaskState(current, {
            status: "interrupted",
            ...(typeof event.requestId === "string" ? { runId: event.requestId } : {}),
            ...(typeof payload.startedAt === "number" ? { startedAt: payload.startedAt } : {}),
            endedAt: payload.endedAt ?? Date.now(),
            ...(payload.reason ? { reason: String(payload.reason) } : {})
          })
        );
        refreshSession();
      } else if (isStreamProgressEvent(event.type)) {
        setRunState((current) =>
          !current ||
          (current.status === "running" && current.firstResponseAt && !current.reconnecting)
            ? current
            : patchTaskState(current, {
                status: "running",
                ...(typeof event.requestId === "string" ? { runId: event.requestId } : {}),
                reconnecting: null,
                ...(!current.firstResponseAt
                  ? {
                      firstResponseAt:
                        typeof payload.firstResponseAt === "number"
                          ? payload.firstResponseAt
                          : Date.now() + clockOffsetRef.current
                    }
                  : {})
              })
        );
      }
      if (!stickToBottom.current && isDeferredLiveTimelineEvent(event.type)) {
        setHasDeferredLiveEvents(true);
      }
      const skipNewCards = settledTurn;
      const metadata = timelineEventMetadata(payload);
      enqueueTimelineUpdate((current) => {
        const put = (id: string, next: Omit<TimelineItem, "id">) => {
          if (
            skipNewCards &&
            !metadata.messageId &&
            !current.some((item) => item.id === id) &&
            next.kind !== "user" &&
            next.kind !== "approval" &&
            next.kind !== "error"
          ) {
            return current;
          }
          return upsert(current, id, compactTimelineItem({ ...next, ...metadata }));
        };
        if (event.type === "assistant.delta" || event.type === "assistant.completed") {
          const id = `assistant-${event.requestId}-${payload.itemId}`;
          const previous = current.find((item) => item.id === id);
          const settledReasoning = current.map((item) =>
            item.kind === "reasoning" &&
            item.streaming &&
            item.id.startsWith(`reasoning-${event.requestId}-`)
              ? { ...item, streaming: false }
              : item
          );
          const base = settledReasoning.some((item, index) => item !== current[index])
            ? settledReasoning
            : current;
          const next = upsert(
            base,
            id,
            compactTimelineItem({
              kind: "assistant",
              text: applyTextPatch(previous?.text ?? "", payload),
              data: {
                ...previous?.data,
                ...(payload.clientType ? { clientType: payload.clientType } : {})
              },
              providerId: providerIdRef.current,
              streaming: event.type !== "assistant.completed",
              createdAt: payload.createdAt ?? previous?.createdAt ?? Date.now(),
              ...metadata
            })
          );
          if (skipNewCards && !metadata.messageId && !current.some((item) => item.id === id)) {
            return current;
          }
          return next;
        }
        if (event.type === "reasoning.delta") {
          const id = `reasoning-${event.requestId}-${payload.itemId}`;
          const previous = current.find((item) => item.id === id);
          const nextText = applyTextPatch(previous?.text ?? "", payload);
          if (!previous && !nextText.trim()) return current;
          return put(id, {
            kind: "reasoning",
            text: nextText,
            providerId: providerIdRef.current,
            streaming: payload.phase !== "completed"
          });
        }
        if (
          event.type === "turn.completed" ||
          event.type === "run.cancelled" ||
          event.type === "run.interrupted"
        ) {
          const cleaned =
            event.type === "turn.completed"
              ? current.filter((item) => item.id !== `error-${event.requestId}-run.failed`)
              : current;
          return cleaned.map((item) =>
            item.streaming &&
            (item.kind === "reasoning" || item.kind === "assistant") &&
            (!event.requestId || item.id.includes(`-${event.requestId}-`))
              ? { ...item, streaming: false }
              : item
          );
        }
        if (event.type === "tool.started" || event.type === "tool.output") {
          const itemId = String(payload.itemId ?? "").trim();
          const fallbackId = `tool-${event.requestId}-${itemId}`;
          const id =
            (isPlanTool(payload)
              ? existingPlanTimelineId(current, String(event.requestId ?? ""), payload)
              : undefined) ?? fallbackId;
          const previous = current.find((item) => item.id === id);
          const output = applyTextPatch(previous?.text ?? String(previous?.data?.output ?? ""), {
            text: payload.output,
            delta: payload.outputDelta
          });
          const rest = { ...(payload as Record<string, unknown>) };
          delete rest.outputDelta;
          const data = {
            ...(isPlanTool(payload) || isPlanTool(previous?.data)
              ? mergeToolEventData(previous?.data, rest)
              : { ...previous?.data, ...rest }),
            output
          };
          return put(id, {
            kind: "tool",
            data,
            text: output,
            providerId: providerIdRef.current,
            streaming: event.type === "tool.started" || rest.status === "in_progress",
            ...(typeof payload.createdAt === "number" ? { createdAt: payload.createdAt } : {})
          });
        }
        if (event.type === "file.change")
          return put(`file-${event.requestId}-${payload.itemId}`, {
            kind: "file",
            data: payload,
            providerId: providerIdRef.current
          });
        if (event.type === "approval.requested")
          return upsert(current, `approval-${payload.approvalId}`, {
            kind: "approval",
            data: { ...payload, status: "pending" },
            text: payload.command,
            providerId: providerIdRef.current,
            ...metadata
          });
        if (event.type === "run.failed")
          return upsert(current, `error-${event.requestId}-run.failed`, {
            kind: "error",
            text: payload.message ?? payload.reason ?? "Codex 运行失败",
            providerId: providerIdRef.current,
            createdAt:
              typeof payload.endedAt === "number"
                ? payload.endedAt
                : typeof payload.startedAt === "number"
                  ? payload.startedAt
                  : Date.now(),
            ...metadata
          });
        return current;
      });
    });

    const removeOpenListener = addOpenListener(flushPendingCommands);
    const unsubscribeCurrentSession = sessionId
      ? subscribeSession(sessionId, cachedCursor)
      : undefined;
    if (socket.current?.readyState === WebSocket.OPEN) {
      flushPendingCommands(socket.current);
    }

    return () => {
      disposed = true;
      removeMessageListener();
      removeOpenListener();
      unsubscribeCurrentSession?.();
      if (agentTimer) window.clearTimeout(agentTimer);
      clearTimelineFlush();
      timelineUpdates = [];
    };
  }, [
    sessionId,
    projectId,
    qc,
    resetRewoundSession,
    addMessageListener,
    addOpenListener,
    subscribeSession,
    socket
  ]);
  const activeProject = projects.data?.find((p) => p.id === projectId);
  activeProjectRef.current = activeProject;
  const activeSession =
    (detail.data?.session?.id === sessionId && detail.data.session.projectId === projectId
      ? detail.data.session
      : null) ??
    sessions.data?.find((s) => s.id === sessionId && s.projectId === projectId) ??
    null;

  // Bind live Workspace state into OmniKernel IoC Core Services so any plugin
  // (e.g. custom Sidebar replacement, Workbench tab, Statusbar widget) can read & drive the real host.
  const extensionIndex = useExtensionSessions(sessionId, sessions.data);
  const pluginHost = usePluginHost();
  const aiPlugins =
    pluginHost?.installedPlugins
      .filter((p) => p.enabled && p.manifest.permissions.includes("server:ai-tools"))
      .map((p) => p.sha256) ?? [];
  const extensionAgents = useQuery({
    queryKey: ["plugin-agents", ...aiPlugins],
    enabled: !!aiPlugins.length,
    queryFn: () => api<{ models: { id: string }[] }>("/api/plugins/_runtime/agents")
  });
  const conversationListeners = useRef(new Set<() => void>());
  const pendingPluginFile = useRef<{ projectId: string; path: string; line: number | null } | null>(
    null
  );
  useEffect(() => {
    const pending = pendingPluginFile.current;
    if (activeProject && pending?.projectId === activeProject.id) {
      pendingPluginFile.current = null;
      requestOpenFile(pending.path, pending.line);
    }
  }, [activeProject, requestOpenFile]);
  const omniBridgeRef = useRef({
    pathname: routeLocation.pathname,
    projectId,
    sessionId,
    projectList,
    activeProject,
    index: extensionIndex,
    input,
    events,
    running: runState?.status === "running",
    activeSession,
    runtimeData: runtime.data,
    wsConnected,
    isMobile,
    drawerMode,
    setSidebar,
    navigate,
    openWorkspace,
    qc
  });
  omniBridgeRef.current = {
    pathname: routeLocation.pathname,
    projectId,
    sessionId,
    projectList,
    activeProject,
    index: extensionIndex,
    input,
    events,
    running: runState?.status === "running",
    activeSession,
    runtimeData: runtime.data,
    wsConnected,
    isMobile,
    drawerMode,
    setSidebar,
    navigate,
    openWorkspace,
    qc
  };
  const omniRouterListenersRef = useRef(new Set<() => void>());
  const omniProjectsListenersRef = useRef(new Set<() => void>());
  const omniSessionsListenersRef = useRef(new Set<() => void>());
  const omniRuntimeListenersRef = useRef(new Set<(snap: OmniHostRuntimeTelemetry) => void>());

  useEffect(() => {
    if (!omniKernel) return;
    const toProjectSummary = (p: Project) => ({
      id: p.id,
      name: p.name,
      path: p.displayPath || p.realPath,
      groupId: p.groupId ?? undefined,
      pinned: Boolean(p.pinnedAt),
      updatedAt: new Date(p.updatedAt).toISOString()
    });
    const toSessionSummary = (s: Session) => omniBridgeRef.current.index.get(s.id) ?? summarize(s);
    const readRuntimeSnapshot = (): OmniHostRuntimeTelemetry => {
      const host = omniBridgeRef.current.runtimeData?.host;
      return {
        version: host?.app.version ?? "0.0.0",
        cpuPercent: Math.round((host?.cpu.usage ?? 0) * 100),
        memoryPercent: Math.round((host?.memory.usage ?? 0) * 100),
        diskPercent: Math.round((host?.storage.usage ?? 0) * 100),
        wsConnected: omniBridgeRef.current.wsConnected
      };
    };

    const routerService: OmniRouterService = {
      get currentPath() {
        return omniBridgeRef.current.pathname;
      },
      get activeProjectId() {
        return omniBridgeRef.current.projectId || null;
      },
      get activeSessionId() {
        return omniBridgeRef.current.sessionId || null;
      },
      navigate(path: string) {
        omniBridgeRef.current.navigate(path);
      },
      openHome() {
        omniBridgeRef.current.navigate(
          omniBridgeRef.current.pathname.startsWith("/nodes/local")
            ? "/nodes/local"
            : workspacePath()
        );
        if (omniBridgeRef.current.isMobile || omniBridgeRef.current.drawerMode) {
          omniBridgeRef.current.setSidebar(false);
        }
      },
      openProject(targetProjectId: string) {
        omniBridgeRef.current.openWorkspace(targetProjectId, "", false, "chat");
        if (omniBridgeRef.current.isMobile || omniBridgeRef.current.drawerMode) {
          omniBridgeRef.current.setSidebar(false);
        }
      },
      openSession(targetProjectId: string, targetSessionId: string) {
        omniBridgeRef.current.openWorkspace(targetProjectId, targetSessionId, false, "chat");
        if (omniBridgeRef.current.isMobile || omniBridgeRef.current.drawerMode) {
          omniBridgeRef.current.setSidebar(false);
        }
      },
      openSettings(section?: string) {
        omniBridgeRef.current.navigate(settingsPath(section));
        if (omniBridgeRef.current.isMobile || omniBridgeRef.current.drawerMode) {
          omniBridgeRef.current.setSidebar(false);
        }
      },
      subscribe(listener: () => void) {
        omniRouterListenersRef.current.add(listener);
        return () => {
          omniRouterListenersRef.current.delete(listener);
        };
      }
    };

    const projectsService: OmniProjectsService = {
      list() {
        return omniBridgeRef.current.projectList.map(toProjectSummary);
      },
      getActive() {
        const cur = omniBridgeRef.current.activeProject;
        return cur ? toProjectSummary(cur) : null;
      },
      async create(input) {
        const created = await api<Project>("/api/projects", {
          method: "POST",
          body: JSON.stringify({ name: input.name, path: input.path, groupId: input.groupId })
        });
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["projects"] });
        return toProjectSummary(created);
      },
      async remove(targetProjectId: string) {
        await api(`/api/projects/${encodeURIComponent(targetProjectId)}`, { method: "DELETE" });
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["projects"] });
      },
      async updatePath(targetProjectId: string, nextPath: string) {
        await api(`/api/projects/${encodeURIComponent(targetProjectId)}`, {
          method: "PUT",
          body: JSON.stringify({ path: nextPath })
        });
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["projects"] });
      },
      subscribe(listener: () => void) {
        omniProjectsListenersRef.current.add(listener);
        return () => {
          omniProjectsListenersRef.current.delete(listener);
        };
      }
    };

    const sessionsService: OmniSessionsService = {
      listByProject(targetProjectId: string, options?: { includeArchived?: boolean }) {
        return [...omniBridgeRef.current.index.values()]
          .filter(
            (s) => s.projectId === targetProjectId && (options?.includeArchived || !s.archived)
          )
          .map((s) => ({ ...s }));
      },
      getActive() {
        const cur = omniBridgeRef.current.activeSession;
        return cur ? toSessionSummary(cur) : null;
      },
      supportsFork: true,
      async create(targetProjectId, options) {
        const sourceId = options?.forkFromSessionId;
        if (sourceId !== undefined) {
          const { index, qc } = omniBridgeRef.current;
          if (!sourceId || index.get(sourceId)?.projectId !== targetProjectId) {
            throw new Error("未找到要分叉的项目对话");
          }
          const fork = await forkWorkspaceSession(sourceId);
          await Promise.all([
            qc.invalidateQueries({ queryKey: ["sessions", targetProjectId] }),
            qc.invalidateQueries({ queryKey: ["plugin-sessions"] })
          ]);
          routerService.openSession(fork.projectId, fork.id);
          return toSessionSummary(fork);
        }
        const created = await api<Session>(
          `/api/projects/${encodeURIComponent(targetProjectId)}/sessions`,
          {
            method: "POST",
            body: JSON.stringify({
              title: options?.title ?? "新对话",
              clientType: options?.client === "claude" ? "claude-code" : "codex"
            })
          }
        );
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["sessions"] });
        omniBridgeRef.current.openWorkspace(targetProjectId, created.id, false, "chat");
        return toSessionSummary(created);
      },
      async rename(targetSessionId: string, title: string) {
        await api(`/api/sessions/${encodeURIComponent(targetSessionId)}`, {
          method: "PUT",
          body: JSON.stringify({ title })
        });
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["sessions"] });
      },
      async setArchived(targetSessionId: string, archived: boolean) {
        await api(`/api/sessions/${encodeURIComponent(targetSessionId)}`, {
          method: "PUT",
          body: JSON.stringify({ archived })
        });
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["sessions"] });
      },
      supportsPurgeSource: true,
      async removeMany(sessionIds, options) {
        if (options) {
          const { qc } = omniBridgeRef.current;
          const result = await deleteSessionBatch({ ids: sessionIds, purgeSource: options.purgeSource === true });
          for (const id of result.deleted) qc.removeQueries({ queryKey: ["session", id] });
          await Promise.all([
            qc.invalidateQueries({ queryKey: ["sessions"] }),
            qc.invalidateQueries({ queryKey: ["plugin-sessions"] }),
            qc.invalidateQueries({ queryKey: ["terminal-chat-sessions"] })
          ]);
          return result;
        }
        await Promise.all(
          sessionIds.map((id) =>
            api(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" })
          )
        );
        await omniBridgeRef.current.qc.invalidateQueries({ queryKey: ["sessions"] });
      },
      async rewindToTurn(targetSessionId: string, turnId: string) {
        await api(`/api/sessions/${encodeURIComponent(targetSessionId)}/rewind`, {
          method: "POST",
          body: JSON.stringify({ messageId: turnId })
        });
      },
      subscribe(listener: () => void) {
        omniSessionsListenersRef.current.add(listener);
        return () => {
          omniSessionsListenersRef.current.delete(listener);
        };
      }
    };

    const runtimeService: OmniRuntimeService = {
      getSnapshot: readRuntimeSnapshot,
      subscribe(listener: (snap: OmniHostRuntimeTelemetry) => void) {
        omniRuntimeListenersRef.current.add(listener);
        return () => {
          omniRuntimeListenersRef.current.delete(listener);
        };
      }
    };

    const release = [
      bindFiles(omniKernel, (id, path, line) => {
        if (id === omniBridgeRef.current.projectId) requestOpenFile(path, line ?? null);
        else {
          pendingPluginFile.current = { projectId: id, path, line: line ?? null };
          omniBridgeRef.current.openWorkspace(id, "", false, "chat");
        }
      }),
      bindConversation(
        omniKernel,
        () => omniBridgeRef.current,
        setInput,
        conversationListeners.current
      ),
      omniKernel.provideCoreService(OmniServices.Router, routerService),
      omniKernel.provideCoreService(OmniServices.Projects, projectsService),
      omniKernel.provideCoreService(OmniServices.JobsSessions, sessionsService),
      omniKernel.provideCoreService(OmniServices.Runtime, runtimeService)
    ];
    void omniKernel.reconcileGraph();
    return () => {
      for (const remove of release) remove();
      registerEmptySafeWorkspaceServices(omniKernel);
      void omniKernel.reconcileGraph();
    };
  }, [omniKernel, requestOpenFile]);

  useEffect(() => {
    for (const fn of conversationListeners.current) {
      try {
        fn();
      } catch {
        /* isolate observers */
      }
    }
  }, [events, input, runState, sessionId, extensionIndex]);
  useEffect(() => {
    void omniKernel?.hooks.emit("session:switched", { projectId, sessionId });
    for (const fn of omniRouterListenersRef.current) fn();
  }, [projectId, sessionId, omniKernel]);

  useEffect(() => {
    for (const fn of omniProjectsListenersRef.current) fn();
  }, [projectList, activeProject?.id]);

  useEffect(() => {
    for (const fn of omniSessionsListenersRef.current) fn();
  }, [extensionIndex, activeSession?.id]);

  useEffect(() => {
    const host = runtime.data?.host;
    const snap: OmniHostRuntimeTelemetry = {
      version: host?.app.version ?? "0.0.0",
      cpuPercent: Math.round((host?.cpu.usage ?? 0) * 100),
      memoryPercent: Math.round((host?.memory.usage ?? 0) * 100),
      diskPercent: Math.round((host?.storage.usage ?? 0) * 100),
      wsConnected
    };
    for (const fn of omniRuntimeListenersRef.current) fn(snap);
  }, [runtime.data, wsConnected]);
  useEffect(() => {
    if (activeSession?.kind === "terminal-chat") {
      lastTerminalChatSessionId.current = activeSession.id;
      setWorkspaceView("terminal-chat");
      setTerminalChatVisited(true);
    }
  }, [activeSession?.id, activeSession?.kind]);
  useEffect(() => {
    const pending = pendingContinuationSend.current;
    if (pending && pending.sessionId === sessionId) {
      const message = pending.message?.trim() ?? null;
      if (message === "" && !pending.retryAttachments.length) {
        pendingContinuationSend.current = null;
        return;
      }
      setFirstTurnPrompt({
        sessionId,
        kind: "continue",
        overrideText: message,
        retryAttachments: pending.retryAttachments,
        providerId: pending.providerId,
        model: ""
      });
      return;
    }
    if (pending) pendingContinuationSend.current = null;
    setFirstTurnPrompt((current) => (current?.sessionId === sessionId ? current : null));
  }, [projectId, sessionId]);
  useEffect(() => {
    setTerminalChatVisited(workspaceViewRef.current === "terminal-chat");
    setFilesVisited(workspaceViewRef.current === "files" || workspaceViewRef.current === "git");
  }, [projectId]);
  useEffect(() => {
    if (workspaceView === "terminal-chat") setTerminalChatVisited(true);
    if (workspaceView === "files" || workspaceView === "git") setFilesVisited(true);
  }, [workspaceView]);
  useDocumentTitle(
    workspaceDocumentTitle({
      projectName: activeProject?.name,
      sessionTitle: activeSession?.title,
      view: workspaceView
    })
  );
  const sessionLoading = Boolean(sessionId) && detail.isPending;
  const selectedProvider = providers.data?.find((p) => p.id === providerId) ?? null;
  const loadOlderMessages = useCallback(async () => {
    const initialCursor = historyCursor;
    if (!sessionId || !hasOlderMessages || !initialCursor || historyLoadingRef.current) return;
    const requestId = ++historyRequestId.current;
    historyLoadingRef.current = true;
    historyExpanded.current = true;
    stickToBottom.current = false;
    setFollowingLive(false);
    setHistoryLoading(true);
    try {
      const view = isTimelineView(workspaceSettingsRef.current.timelineView)
        ? workspaceSettingsRef.current.timelineView
        : "folded";
      const currentEvents = eventsRef.current;
      const beforeDisplayCount = displayTimelineEvents(currentEvents, view).length;
      const known = new Set(
        currentEvents.filter((item) => !item.historyContext).map((item) => item.id)
      );
      let cursor: MessageCursor | null = initialCursor;
      let nextHasMore: boolean = hasOlderMessages;
      let collected: TimelineItem[] = [];
      const maxPages = view === "folded" ? 3 : 1;
      for (let pageIndex = 0; pageIndex < maxPages && cursor && nextHasMore; pageIndex += 1) {
        const pageCursor: MessageCursor = cursor;
        const queryParams = new URLSearchParams({
          limit: String(SESSION_PAGE_SIZE),
          beforeCreatedAt: String(pageCursor.createdAt),
          beforeId: pageCursor.id
        });
        const older: SessionDetailPage = await api<SessionDetailPage>(
          `/api/sessions/${sessionId}?${queryParams}`
        );
        if (currentSessionId.current !== sessionId || historyRequestId.current !== requestId)
          return;
        const olderEvents = older.messages
          .filter(isVisibleTimelineMessage)
          .map((message) => fromMessage(message));
        const fresh = olderEvents.filter((item) => !known.has(item.id));
        for (const item of fresh) known.add(item.id);
        collected = [...fresh, ...collected];
        cursor = older.nextCursor;
        nextHasMore = older.hasMore;
        if (view !== "folded") break;
        const hasConversation = collected.some(
          (item) => item.kind === "user" || item.kind === "assistant"
        );
        const previewNext = collected.length
          ? capHistoryPreserveVisible(collected, currentEvents)
          : currentEvents;
        const addedDisplay = displayTimelineEvents(previewNext, view).length - beforeDisplayCount;
        if (hasConversation && addedDisplay >= 2) break;
        if (addedDisplay >= 4) break;
      }
      stickToBottom.current = false;
      setFollowingLive(false);
      if (!collected.length) {
        historyScrollSnapshot.current = null;
      } else {
        const next = capHistoryPreserveVisible(collected, currentEvents);
        const anchorId = historyAnchorId(currentEvents.filter((item) => !item.historyContext));
        if (anchorId) {
          historyScrollSnapshot.current = null;
          setTimelineLockId(anchorId);
        } else {
          const container = chatScroll.current;
          historyScrollSnapshot.current = container
            ? { height: container.scrollHeight, top: container.scrollTop }
            : null;
        }
        setEvents(next);
      }
      setHistoryCursor(cursor);
      setHasOlderMessages(nextHasMore);
    } catch (error) {
      if (currentSessionId.current === sessionId && historyRequestId.current === requestId) {
        historyScrollSnapshot.current = null;
        setTimelineLockId(undefined);
        setSendNotice(error instanceof Error ? error.message : "更早的历史加载失败");
      }
    } finally {
      if (historyRequestId.current === requestId) {
        historyLoadingRef.current = false;
        if (currentSessionId.current === sessionId) setHistoryLoading(false);
      }
    }
  }, [hasOlderMessages, historyCursor, sessionId]);
  const hasConversationInTimeline = useMemo(() => timelineHasConversation(events), [events]);
  useEffect(() => {
    if (
      !sessionId ||
      !detail.isSuccess ||
      !hasOlderMessages ||
      !historyCursor ||
      !hasVisibleEvents ||
      hasConversationInTimeline ||
      !stickToBottom.current ||
      historyExpanded.current ||
      historyLoadingRef.current ||
      contextBackfilledSessionRef.current === sessionId
    ) {
      return;
    }
    if (displayTimelineEvents(eventsRef.current, "folded").length > 4) return;
    contextBackfilledSessionRef.current = sessionId;
    const revision = historyRevision.current;
    const startCursor = historyCursor;
    const startHasMore = hasOlderMessages;
    void (async () => {
      try {
        let cursor: MessageCursor | null = startCursor;
        let hasMore: boolean = startHasMore;
        let collected: TimelineItem[] = [];
        const known = new Set(eventsRef.current.map((item) => item.id));
        for (let pageIndex = 0; pageIndex < 2 && cursor && hasMore; pageIndex += 1) {
          const pageCursor: MessageCursor = cursor;
          const queryParams = new URLSearchParams({
            limit: "100",
            beforeCreatedAt: String(pageCursor.createdAt),
            beforeId: pageCursor.id
          });
          const older: SessionDetailPage = await api<SessionDetailPage>(
            `/api/sessions/${sessionId}?${queryParams}`
          );
          if (
            currentSessionId.current !== sessionId ||
            historyRevision.current !== revision ||
            !stickToBottom.current ||
            historyExpanded.current ||
            historyLoadingRef.current
          ) {
            return;
          }
          const olderEvents = older.messages
            .filter(isVisibleTimelineMessage)
            .map((message) => fromMessage(message))
            .filter((item) => !known.has(item.id));
          for (const item of olderEvents) known.add(item.id);
          collected = [...olderEvents, ...collected];
          cursor = older.nextCursor;
          hasMore = older.hasMore;
          if (collected.some((item) => item.kind === "user" || item.kind === "assistant")) break;
        }
        if (!collected.length) return;
        setEvents((current) => {
          if (
            currentSessionId.current !== sessionId ||
            historyRevision.current !== revision ||
            !stickToBottom.current ||
            historyExpanded.current
          ) {
            return current;
          }
          const currentIds = new Set(current.map((item) => item.id));
          const uniqueOlder = collected.filter((item) => !currentIds.has(item.id));
          if (!uniqueOlder.length) return current;
          const next = capLiveTimelineEvents([...uniqueOlder, ...current]);
          liveEventsRef.current = next;
          return next;
        });
      } catch {
        // Optional context backfill; keep the live timeline untouched on error.
      }
    })();
  }, [
    detail.isSuccess,
    hasConversationInTimeline,
    hasOlderMessages,
    hasVisibleEvents,
    historyCursor,
    sessionId
  ]);
  const jumpToOutlineMessage = useCallback(
    async (messageId: string) => {
      if (!sessionId || !messageId) return;
      const requestId = ++historyRequestId.current;
      historyLoadingRef.current = false;
      historyScrollSnapshot.current = null;
      setHistoryLoading(false);
      setNewerMessagesLoading(false);
      const loaded = findTimelineItemByMessageId(eventsRef.current, messageId);
      stickToBottom.current = false;
      historyExpanded.current = true;
      setFollowingLive(false);
      setHighlightMessageId(loaded?.id ?? messageId);
      if (loaded) {
        setTimelineLockId(loaded.id);
        return;
      }
      historyLoadingRef.current = true;
      setHistoryLoading(true);
      try {
        const page = await api<SessionDetailPage>(
          `/api/sessions/${sessionId}?limit=${SESSION_PAGE_SIZE}&aroundId=${encodeURIComponent(messageId)}`
        );
        if (currentSessionId.current !== sessionId || historyRequestId.current !== requestId)
          return;
        const next = page.messages
          .filter(isVisibleTimelineMessage)
          .map((message) => fromMessage(message));
        const target = findTimelineItemByMessageId(next, messageId);
        setEvents(next);
        setHistoryCursor(page.nextCursor);
        setNewerCursor(page.newerCursor ?? null);
        setHasOlderMessages(page.hasMore);
        setTimelineLockId(target?.id ?? messageId);
        setHighlightMessageId(target?.id ?? messageId);
      } catch (error) {
        if (currentSessionId.current === sessionId && historyRequestId.current === requestId) {
          setTimelineLockId(undefined);
          setSendNotice(error instanceof Error ? error.message : "定位消息失败");
        }
      } finally {
        if (historyRequestId.current === requestId) {
          historyLoadingRef.current = false;
          if (currentSessionId.current === sessionId) setHistoryLoading(false);
        }
      }
    },
    [sessionId]
  );
  useEffect(() => {
    const applyHash = () => {
      const hash = decodeURIComponent(window.location.hash.replace(/^#/, ""));
      if (hash) void jumpToOutlineMessage(hash);
    };
    applyHash();
    window.addEventListener("hashchange", applyHash);
    return () => window.removeEventListener("hashchange", applyHash);
  }, [jumpToOutlineMessage]);
  useEffect(() => {
    // Search results set a highlight while the session initially
    // follows live. Route them through the same one-time history navigation.
    if (!sessionId || !highlightMessageId || !stickToBottom.current) return;
    void jumpToOutlineMessage(highlightMessageId);
  }, [highlightMessageId, jumpToOutlineMessage, sessionId]);
  const loadNewerMessages = useCallback(async () => {
    if (!sessionId || !newerCursor || historyLoadingRef.current || stickToBottom.current) return;
    const requestId = ++historyRequestId.current;
    historyLoadingRef.current = true;
    setNewerMessagesLoading(true);
    try {
      const query = new URLSearchParams({
        limit: String(SESSION_PAGE_SIZE),
        afterCreatedAt: String(newerCursor.createdAt),
        afterId: newerCursor.id
      });
      const page = await api<SessionDetailPage>(`/api/sessions/${sessionId}?${query}`);
      if (currentSessionId.current !== sessionId || historyRequestId.current !== requestId) return;
      const current = eventsRef.current;
      const known = new Set(current.map((item) => item.messageId ?? item.id));
      const fresh = page.messages
        .filter(isVisibleTimelineMessage)
        .filter((message) => !known.has(message.id))
        .map((message) => fromMessage(message));
      if (fresh.length) {
        const next = capTimelineEvents([...current, ...fresh], {
          keep: "tail",
          maxItems: HISTORY_TIMELINE_MAX_ITEMS,
          maxChars: HISTORY_TIMELINE_MAX_CHARS
        });
        // If the bounded window drops its oldest rows, preserve a card at the
        // viewport, and allow those rows to be paged back in when scrolling up.
        if (next[0]?.id !== current[0]?.id) {
          const container = chatScroll.current;
          const top = container?.getBoundingClientRect().top ?? 0;
          const visible = container
            ? [...container.querySelectorAll<HTMLElement>("[data-virtual-id]")].find(
                (node) => node.getBoundingClientRect().bottom > top
              )
            : undefined;
          if (visible?.dataset.virtualId) setTimelineLockId(visible.dataset.virtualId);
          const first = next.find((item) => item.messageId && !item.historyContext);
          if (first?.messageId && first.createdAt != null) {
            setHistoryCursor({ id: first.messageId, createdAt: first.createdAt });
            setHasOlderMessages(true);
          }
        }
        setEvents(next);
      }
      setNewerCursor(page.newerCursor ?? null);
    } catch (error) {
      if (currentSessionId.current === sessionId && historyRequestId.current === requestId) {
        setSendNotice(error instanceof Error ? error.message : "后续历史加载失败");
      }
    } finally {
      if (historyRequestId.current === requestId) {
        historyLoadingRef.current = false;
        setNewerMessagesLoading(false);
      }
    }
  }, [newerCursor, sessionId]);
  const loadFullMessage = useCallback(async (item: TimelineItem) => {
    if (!item.messageId) return;
    try {
      const message = await api<Message>(`/api/messages/${item.messageId}`);
      const full = fromMessage(message, { preview: false });
      setEvents((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, ...full, id: entry.id } : entry))
      );
    } catch (error) {
      setSendNotice(error instanceof Error ? error.message : "完整内容加载失败");
    }
  }, []);
  const pendingApprovals = useMemo(
    () =>
      events.filter(
        (item) => item.kind === "approval" && (!item.data?.status || item.data.status === "pending")
      ),
    [events]
  );
  const promptHistory = useMemo(() => {
    const items: string[] = [];
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const entry = events[index];
      if (!entry || entry.kind !== "user") continue;
      const trimmed = (entry.text ?? "").trim();
      if (!trimmed || items[items.length - 1] === trimmed) continue;
      items.push(trimmed);
      if (items.length >= 30) break;
    }
    return items;
  }, [events]);
  const blockReason = sendBlockReason({
    hasSession: Boolean(activeSession) && composerReady,
    hasProvider: Boolean(providerId),
    hasContent: Boolean(input.trim() || attachments.length),
    sending,
    preparingAttachments
  });
  const approvalNotice = approvalSummary(pendingApprovals.length);
  const contextEstimate = formatContextEstimate(input, attachments);
  const pluginModel = model.startsWith("omni:");
  const commandInput = slashOpen || /^\s*[$/]/.test(input);
  const clientResources = useQuery({
    queryKey: ["active-skills", projectId, composerClient, providerId, "commands"],
    queryFn: () =>
      api<ClientCommandSnapshot>(
        `/api/projects/${projectId}/client-resources?commands=true&providerId=${encodeURIComponent(providerId)}`
      ),
    enabled: Boolean(projectId && providerId && commandInput && !pluginModel && composerReady),
    staleTime: 30_000
  });
  const activeSkills = useQuery({
    queryKey: ["active-skills", projectId, composerClient, providerId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (projectId) params.set("projectId", projectId);
      params.set("clientType", composerClient);
      params.set("includeNested", "true");
      if (providerId) params.set("providerId", providerId);
      return api<SkillsCatalogResponse>(`/api/skills?${params.toString()}`);
    },
    enabled: Boolean(projectId) && (!sessionId || composerReady),
    staleTime: 30_000
  });
  useEffect(() => {
    if (!slashOpen) return;
    void qc.refetchQueries({ queryKey: ["active-skills", projectId, composerClient, providerId], stale: true });
  }, [qc, slashOpen, projectId, composerClient, providerId]);
  const kernelRevision = useSyncExternalStore(
    useCallback((notify) => omniKernel?.subscribe(notify) ?? (() => {}), [omniKernel]),
    () => omniKernel?.getRevision() ?? 0
  );
  const capabilities = composerClient === "claude-code"
    ? events.findLast((item) => item.data?.tool === "client_capabilities" && item.providerId === providerId)
    : undefined;
  const commandSources = useMemo(() => {
    void kernelRevision;
    return {
      client: composerClient,
      pluginModel,
      plugins: omniKernel?.commandCatalog() ?? [],
      templates: templates.data ?? [],
      skills: activeSkills.data?.skills ?? [],
      capabilities: capabilities?.data,
      capabilitiesAt: capabilities?.createdAt ?? 0,
      resourcesAt: clientResources.dataUpdatedAt,
      snapshot: clientResources.data
    };
  }, [composerClient, pluginModel, omniKernel, kernelRevision, templates.data, activeSkills.data,
    capabilities, clientResources.data, clientResources.dataUpdatedAt]);
  const slashCommands = useMemo(() => buildSlashCommands(commandSources), [commandSources]);
  const lastAssistantText =
    [...events].reverse().find((item) => item.kind === "assistant")?.text ?? "";
  const availableModels = useMemo(
    () => [
      ...new Set([
        ...(model ? [model] : []),
        ...(selectedProvider?.models ?? []),
        ...(extensionAgents.data?.models.map((m) => m.id) ?? [])
      ])
    ],
    [model, selectedProvider?.models, extensionAgents.data]
  );
  const saveSessionModel = (session: Session, selectedProviderId: string, nextModel: string) => {
    const updateCache = (value: string | null) => {
      qc.setQueryData<SessionDetailPage>(["session", session.id], (current) =>
        current && current.session.providerId === selectedProviderId
          ? { ...current, session: { ...current.session, model: value } }
          : current
      );
      qc.setQueriesData<Session[]>({ queryKey: ["sessions", session.projectId] }, (current) =>
        current?.map((entry) =>
          entry.id === session.id && entry.providerId === selectedProviderId
            ? { ...entry, model: value }
            : entry
        )
      );
    };
    updateCache(nextModel || null);
    // Preserve the order of rapid model changes for each conversation.
    const previous = modelSaves.current.get(session.id) ?? Promise.resolve();
    const saved = previous
      .catch(() => undefined)
      .then(() =>
        api<Session>(`/api/sessions/${session.id}/model`, {
          method: "PUT",
          body: JSON.stringify({ providerId: selectedProviderId, model: nextModel || null })
        })
      );
    modelSaves.current.set(session.id, saved);
    void saved.then(
      (updated) => {
        if (modelSaves.current.get(session.id) !== saved) return;
        modelSaves.current.delete(session.id);
        updateCache(updated.model ?? null);
      },
      () => {
        if (modelSaves.current.get(session.id) !== saved) return;
        modelSaves.current.delete(session.id);
        void qc.invalidateQueries({ queryKey: ["session", session.id] });
      }
    );
    return saved;
  };
  const chooseModel = (nextModel: string) => {
    if (!composerReady || switchingProvider) return;
    setModel(nextModel);
    persistComposerModel(providerId, nextModel);
    if (activeSession) {
      void saveSessionModel(activeSession, providerId, nextModel).catch((error) => {
        if (currentSessionId.current === activeSession.id)
          setSendNotice(error instanceof Error ? error.message : "模型保存失败");
      });
    }
  };
  const providerNames = useMemo(
    () => new Map(providers.data?.map((p) => [p.id, p.name]) ?? []),
    [providers.data]
  );
  const applyCurrentProvider = async (target: Provider, nextModel?: string) => {
    if (activeSession) {
      await modelSaves.current.get(activeSession.id);
      if (clientType(target.kind) !== clientType(activeSession.clientType))
        throw new Error("对话客户端不能更换，请新建全新对话");
      const updated = await api<Session>(`/api/sessions/${activeSession.id}/provider`, {
        method: "PUT",
        body: JSON.stringify({ providerId: target.id })
      });
      qc.setQueryData<SessionDetailPage>(["session", activeSession.id], (current) =>
        current ? { ...current, session: updated } : current
      );
      qc.setQueriesData<Session[]>({ queryKey: ["sessions", projectId] }, (current) =>
        (current ?? []).map((entry) => (entry.id === updated.id ? updated : entry))
      );
      selectProvider(target.id, nextModel ?? updated.model ?? "");
      await qc.invalidateQueries({ queryKey: ["session", activeSession.id] });
    } else {
      selectProvider(target.id);
    }
  };
  const chooseProvider = (id: string) => {
    if (!composerReady) return;
    const target = providers.data?.find((entry) => entry.id === id);
    if (!target || (id === activeSession?.providerId && id === providerId)) return;
    if (activeSession && clientType(target.kind) !== clientType(activeSession.clientType)) {
      setSendNotice("对话客户端不能更换，请新建全新对话");
      return;
    }
    if (runState?.status === "running" || switchingProvider) {
      setSendNotice("请等待当前任务结束后切换供应商");
      return;
    }
    pendingProviderSend.current = null;
    if (
      activeSession &&
      shouldContinueWithProvider({
        sessionProviderId: activeSession.providerId,
        selectedProviderId: id,
        hasConversation: timelineHasConversation(events),
        continuationMode: activeSession.continuationMode,
        threadId: activeSession.threadId
      })
    ) {
      setContinuation(target);
      return;
    }
    setSwitchingProvider(true);
    void applyCurrentProvider(target)
      .catch((error) => setSendNotice(error instanceof Error ? error.message : "切换失败"))
      .finally(() => setSwitchingProvider(false));
  };
  const chooseClient = (kind: ClientType) => {
    if (runState?.status === "running") return;
    if (activeSession && kind !== clientType(activeSession.clientType)) {
      setSendNotice("切换客户端请新建对话");
      return;
    }
    const compatible = providers.data?.filter((entry) => clientType(entry.kind) === kind) ?? [];
    const target = compatible.find((entry) => entry.isDefault) ?? compatible[0];
    if (target) chooseProvider(target.id);
    else {
      selectProvider("");
      setComposerClient(kind);
      setProviderManager(true);
    }
  };
  const startSession = useMutation({
    mutationFn: async ({
      projectId: targetProjectId,
      source,
      client,
      providerId: requestedProviderId
    }: NewSessionSelection) => {
      const compatible = providers.data?.filter((entry) => clientType(entry.kind) === client) ?? [];
      const targetProvider =
        (requestedProviderId
          ? compatible.find((entry) => entry.id === requestedProviderId)
          : undefined) ??
        compatible.find((entry) => entry.isDefault) ??
        compatible[0];
      if (source) {
        if (source.projectId !== targetProjectId || clientType(source.clientType) !== client)
          throw new Error("只能续接所选项目中同一客户端的历史对话");
        return api<Session>(`/api/sessions/${source.id}/continue`, {
          method: "POST",
          body: JSON.stringify({
            clientType: client,
            ...(targetProvider ? { providerId: targetProvider.id } : {}),
            title: source.title
          })
        });
      }
      const request = {
        method: "POST",
        body: JSON.stringify({
          clientType: client,
          providerId: targetProvider?.id ?? null,
          model:
            resolveComposerModel({
              current: "",
              available: targetProvider?.models ?? [],
              preferred: targetProvider ? loadComposerModels()[targetProvider.id] : null,
              fallback: targetProvider?.model
            }) || null
        })
      };
      if (targetProjectId) {
        return api<Session>(`/api/projects/${targetProjectId}/sessions`, request);
      }
      const { project, session } = await api<{ project: Project; session: Session }>(
        "/api/projects/default/sessions",
        request
      );
      qc.setQueryData<Project[]>(["projects"], (current) => [
        project,
        ...(current ?? []).filter((entry) => entry.id !== project.id)
      ]);
      void qc.invalidateQueries({ queryKey: ["projects"] });
      return session;
    },
    onSuccess: (s) => {
      qc.setQueriesData<Session[]>({ queryKey: ["sessions", s.projectId] }, (current) => [
        s,
        ...(current ?? []).filter((session) => session.id !== s.id)
      ]);
      openWorkspace(s.projectId, s.id, false, "chat");
      if (isMobile || drawerMode) setSidebar(false);
      setNewSessionOpen(false);
      void qc.invalidateQueries({ queryKey: ["sessions", s.projectId] });
    },
    onError: (error) => {
      window.alert(error instanceof Error ? error.message : "新建对话失败");
    }
  });
  const beginNewSession = () => setNewSessionOpen(true);
  const changeWorkspaceView = (view: WorkspaceView) => {
    if (view === "chat" && activeSession?.kind === "terminal-chat") {
      const chatSession = projectSessions.find((session) => session.kind !== "terminal-chat");
      openWorkspace(projectId, chatSession?.id ?? "", false, "chat");
      return;
    }
    if (view === "terminal-chat" && activeSession?.kind !== "terminal-chat") {
      const terminalSession =
        projectSessions.find((session) => session.id === lastTerminalChatSessionId.current) ??
        projectSessions.find((session) => session.kind === "terminal-chat");
      openWorkspace(projectId, terminalSession?.id ?? "", false, "terminal-chat");
      return;
    }
    setWorkspaceView(view);
  };
  useEffect(() => {
    if (!omniKernel) return;
    const handler = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const view = omniKernel.regions
        .getSlotItems("views:workbench.right")
        .find((v) => v.id === id);
      if (!view) return;
      setWorkbenchTab(`plugin:${view.pluginId}:${id}`);
      setWorkspaceView("chat");
      if (isWideDesktop) setWorkbenchOpen(true);
      else setWorkbenchOverlayOpen(true);
    };
    window.addEventListener("omni:open-view", handler);
    return () => window.removeEventListener("omni:open-view", handler);
  }, [isWideDesktop, omniKernel]);
  const runPaletteAction = (action: PaletteAction) => {
    if (action.type === "plugin") {
      void omniKernel?.executeCommand(action.command).catch((e) => toast.error(String(e)));
      return;
    }
    if (action.type === "new-session") {
      beginNewSession();
      return;
    }
    if (action.type === "new-project") {
      setNewProject(true);
      return;
    }
    if (action.type === "open-view") {
      changeWorkspaceView(action.view);
      return;
    }
    if (action.type === "open-settings") {
      navigate(settingsPath());
      return;
    }
    if (action.type === "open-providers") {
      setProviderManager(true);
      return;
    }
    if (action.type === "open-running-center") {
      setRunningCenterOpen(true);
      return;
    }
    if (action.type === "open-terminal-processes") {
      setTerminalProcessesOpen(true);
      return;
    }
    if (action.type === "open-recent-sessions") {
      setRecentOpen(true);
      if (isMobile) setSidebar(false);
      return;
    }
    if (action.type === "open-tasks") {
      setTaskBoardOpen(true);
      return;
    }
    if (action.type === "open-knowledge") {
      setKnowledgeOpen(true);
      return;
    }
    if (action.type === "open-skills") {
      setSkillsOpen(true);
      return;
    }
    if (action.type === "open-schedules") {
      setScheduleOpen(true);
      return;
    }
    if (action.type === "open-approvals") {
      setApprovalOpen(true);
      return;
    }
    if (action.type === "toggle-theme") {
      setTheme(resolvedTheme === "dark" ? "light" : "dark");
      return;
    }
    if (action.type === "refresh") {
      void qc.invalidateQueries();
      return;
    }
    if (action.type === "toggle-sidebar") {
      if (isMobile) setSidebar((value) => !value);
      else setSidebarCollapsed((value) => !value);
      return;
    }
    if (action.type === "goto-line") {
      changeWorkspaceView("files");
      setEditorCommand("goto-line");
      return;
    }
    if (action.type === "toggle-outline") {
      changeWorkspaceView("files");
      setEditorCommand("toggle-outline");
      return;
    }
    if (action.type === "enhance-prompt") {
      changeWorkspaceView("chat");
      setEnhanceNonce((value) => value + 1);
      return;
    }
    if (action.type === "project") {
      openWorkspace(action.projectId);
      return;
    }
    if (action.type === "session") {
      openWorkspace(action.projectId, action.sessionId, false, "chat");
      return;
    }
    if (action.type === "message") {
      openWorkspace(action.projectId, action.sessionId, false, "chat");
      setHighlightMessageId(action.messageId);
      setMessageHits(
        action.hits ?? [
          { projectId: action.projectId, sessionId: action.sessionId, messageId: action.messageId }
        ]
      );
      return;
    }
    if (action.type === "file") {
      openWorkspace(action.projectId, sessionId || "", false, "files");
      requestOpenFile(action.path, action.line);
      return;
    }
    if (action.type === "git-commit") {
      openWorkspace(action.projectId, sessionId || "", false, "git");
      openGitCommit(action.hash);
      return;
    }
    if (action.type === "git-branch") {
      openWorkspace(action.projectId, sessionId || "", false, "git");
    }
  };
  const deleteSessions = useMutation({
    mutationFn: deleteSessionBatch,
    onSuccess: (result, input) => {
      const removed = new Set(result.deleted);
      const remaining = (sessions.data ?? []).filter((session) => !removed.has(session.id));
      qc.setQueriesData<Session[]>({ queryKey: ["sessions"] }, (current) =>
        current?.filter((session) => !removed.has(session.id))
      );
      qc.setQueriesData<{ items: TerminalChatSession[] }>(
        { queryKey: ["terminal-chat-sessions"] },
        (current) =>
          current
            ? { items: current.items.filter((item) => !removed.has(item.sessionId)) }
            : current
      );
      if (removed.has(sessionId)) {
        const deleted = (sessions.data ?? []).find((session) => session.id === sessionId);
        const terminalChat = deleted?.kind === "terminal-chat" || workspaceView === "terminal-chat";
        const next = terminalChat
          ? remaining.find((session) => session.kind === "terminal-chat")
          : remaining[0];
        openWorkspace(
          projectId,
          next?.id ?? "",
          true,
          next?.kind === "terminal-chat" || terminalChat ? "terminal-chat" : "chat"
        );
      }
      for (const id of result.deleted) void qc.removeQueries({ queryKey: ["session", id] });
      void qc.invalidateQueries({ queryKey: ["sessions"] });
      void qc.invalidateQueries({ queryKey: ["terminal-chat-sessions"] });
      if (input.purgeSource && result.skippedSharedThreads) {
        toast.success(
          `已删除 ${result.deleted.length} 个对话。有 ${result.skippedSharedThreads} 条原始数据仍被其他会话使用，已保留。`
        );
      } else if (input.purgeSource) {
        toast.success(
          result.purgedBytes
            ? `已删除 ${result.deleted.length} 个对话，释放 ${formatDataSize(result.purgedBytes)}`
            : `已删除 ${result.deleted.length} 个对话，未找到可清理的原始数据`
        );
      } else {
        toast.success(`已删除 ${result.deleted.length} 个对话`);
      }
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "删除对话失败");
    }
  });
  const requestDeleteSessions = (targets: SessionToDelete[], onSuccess?: () => void) => {
    if (!targets.length || deleteSessions.isPending) return;
    setSessionDeletion({
      sessions: targets.map((session) => ({
        ...session,
        title: sessionDisplayTitles.get(session.id) ?? session.title
      })),
      ...(onSuccess ? { onSuccess } : {})
    });
  };
  const updateSession = useMutation({
    mutationFn: ({
      id,
      changes
    }: {
      id: string;
      changes: {
        title?: string;
        pinned?: boolean;
        archived?: boolean;
        color?: string | null;
        icon?: string | null;
        tags?: string[];
      };
    }) =>
      api<Session>(`/api/sessions/${id}`, {
        method: "PUT",
        body: JSON.stringify(changes)
      }),
    onSuccess: (updated) => {
      qc.setQueriesData<Session[]>({ queryKey: ["sessions", updated.projectId] }, (current) =>
        current?.map((session) => (session.id === updated.id ? updated : session))
      );
      qc.setQueryData<SessionDetailPage>(["session", updated.id], (current) =>
        current ? { ...current, session: updated } : current
      );
      void qc.invalidateQueries({ queryKey: ["sessions", updated.projectId] });
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Session 更新失败";
      setSendNotice(message);
      toast.error(message);
    }
  });
  const updateProject = useMutation({
    mutationFn: ({
      id,
      changes
    }: {
      id: string;
      changes: {
        name?: string;
        path?: string;
        pinned?: boolean;
        opened?: boolean;
        groupId?: string | null;
      };
    }) =>
      api<Project>(`/api/projects/${id}`, {
        method: "PUT",
        body: JSON.stringify(changes)
      }),
    onSuccess: (updated, variables) => {
      if (!updated) return;
      const previous = qc
        .getQueryData<Project[]>(["projects"])
        ?.find((item) => item.id === updated.id);
      qc.setQueryData<Project[]>(["projects"], (current) =>
        current?.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
      );
      void qc.invalidateQueries({ queryKey: ["projects"] });
      if (variables.changes.path && previous?.realPath !== updated.realPath) {
        void qc.invalidateQueries({ queryKey: ["terminals", updated.id] });
        void qc.invalidateQueries({ queryKey: ["terminal-chat-sessions", updated.id] });
        void qc.invalidateQueries({ queryKey: ["sessions", updated.id] });
        void qc.invalidateQueries({ queryKey: ["active-runs"] });
        toast.success("工程路径已切换，对话记录已保留");
      }
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "工程更新失败";
      toast.error(message);
    }
  });
  const saveProjectGroup = useMutation({
    mutationFn: async (payload: {
      id?: string;
      name: string;
      color: string;
      icon: string | null;
      projectIds?: string[];
    }) => {
      if (payload.id) {
        const updated = await api<ProjectGroup>(`/api/project-groups/${payload.id}`, {
          method: "PUT",
          body: JSON.stringify({
            name: payload.name,
            color: payload.color,
            icon: payload.icon
          })
        });
        if (payload.projectIds !== undefined) {
          await api<{ projects: Project[] }>(`/api/project-groups/${payload.id}/projects`, {
            method: "PUT",
            body: JSON.stringify({ projectIds: payload.projectIds })
          });
        }
        return updated;
      }
      return api<ProjectGroup>("/api/project-groups", {
        method: "POST",
        body: JSON.stringify(payload)
      });
    },
    onSuccess: async (_group, variables) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["project-groups"] }),
        qc.invalidateQueries({ queryKey: ["projects"] })
      ]);
      toast.success(variables.id ? "分组已更新" : `已创建分组「${variables.name}」`);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "保存分组失败");
    }
  });
  const toggleGroupCollapsed = useMutation({
    mutationFn: ({ id, collapsed }: { id: string; collapsed: boolean }) =>
      api<ProjectGroup>(`/api/project-groups/${id}`, {
        method: "PUT",
        body: JSON.stringify({ collapsed })
      }),
    onMutate: ({ id, collapsed }) => {
      qc.setQueryData<ProjectGroup[]>(["project-groups"], (current) =>
        current?.map((group) => (group.id === id ? { ...group, collapsed } : group))
      );
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: ["project-groups"] });
    }
  });
  const reorderProjectGroups = useMutation({
    mutationFn: (ids: string[]) =>
      api<ProjectGroup[]>("/api/project-groups/reorder", {
        method: "PUT",
        body: JSON.stringify({ ids })
      }),
    onMutate: (ids) => {
      qc.setQueryData<ProjectGroup[]>(["project-groups"], (current) => {
        if (!current) return current;
        const map = new Map(current.map((item) => [item.id, item]));
        return ids
          .map((id, index) => {
            const item = map.get(id);
            return item ? { ...item, sortOrder: index } : null;
          })
          .filter((item): item is ProjectGroup => Boolean(item));
      });
    },
    onSuccess: (groups) => {
      qc.setQueryData<ProjectGroup[]>(["project-groups"], groups);
    },
    onError: () => {
      void qc.invalidateQueries({ queryKey: ["project-groups"] });
      toast.error("分组排序失败");
    }
  });
  const deleteProjectGroup = useMutation({
    mutationFn: (id: string) =>
      api<{ ok: boolean }>(`/api/project-groups/${id}`, { method: "DELETE" }),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["project-groups"] }),
        qc.invalidateQueries({ queryKey: ["projects"] })
      ]);
      toast.success("已解散分组，工程已归回未分组");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "解散分组失败");
    }
  });
  const deleteProject = useMutation({
    mutationFn: (id: string) => api<{ ok: boolean }>(`/api/projects/${id}`, { method: "DELETE" }),
    onSuccess: (_result, id) => {
      const remaining = (projects.data ?? []).filter((project) => project.id !== id);
      qc.setQueryData<Project[]>(["projects"], remaining);
      if (projectId === id) openWorkspace("", "", true);
      void qc.invalidateQueries({ queryKey: ["projects"] });
      void qc.removeQueries({ queryKey: ["sessions", id] });
    },
    onError: (error) => {
      window.alert(error instanceof Error ? error.message : "删除项目失败");
    }
  });
  const addAttachments = async (files: FileLike[]) => {
    if (!files.length || sending) return;
    const batch = attachmentReads.current;
    batch.pending += 1;
    setPreparingAttachments(true);
    setAttachError("");
    try {
      const incoming = await collectComposerAttachments([], files, createId);
      if (attachmentReads.current !== batch) return;
      const result = mergeAttachments(attachmentsRef.current, incoming.items);
      attachmentsRef.current = result.items;
      setAttachments(result.items);
      const message = result.error ?? incoming.error ?? "";
      setAttachError(message);
      setSendNotice(message);
    } catch (error) {
      if (attachmentReads.current !== batch) return;
      const message = error instanceof Error ? error.message : "添加附件失败";
      setAttachError(message);
      setSendNotice(message);
    } finally {
      batch.pending -= 1;
      if (attachmentReads.current === batch) setPreparingAttachments(batch.pending > 0);
    }
  };
  const composeTurnPayload = async (raw: string, files: ComposerAttachment[], commands = slashCommands) => {
    let message = expandSlashCommand(raw.trim(), commands, {
      projectName: activeProject?.name,
      sessionTitle: activeSession?.title
    });
    // Keep the native command and objective intact. Codex resolves file paths in its own workspace.
    const mentions = findSlashCommand(raw, commands)?.codexCommand ? [] : extractMentions(raw);
    if (mentions.length && projectId) {
      const chunks: string[] = [];
      for (const filePath of mentions) {
        try {
          const file = await api<FilePreview>(
            `/api/projects/${projectId}/file?path=${encodeURIComponent(filePath)}`
          );
          chunks.push(`<file path="${file.path}">\n${file.content.slice(0, 80_000)}\n</file>`);
        } catch {
          chunks.push(`<file path="${filePath}">无法读取该文件</file>`);
        }
      }
      message = message ? `${message}\n\n${chunks.join("\n\n")}` : chunks.join("\n\n");
    }
    const uploaded: Array<{
      name: string;
      path: string;
      kind: ComposerAttachment["kind"];
      text?: string;
    }> = [];
    if (files.length) {
      if (!projectId) throw new Error("请先选择工程");
      if (files.some((file) => !file.existingPath))
        try {
          await api(`/api/projects/${projectId}/files`, {
            method: "POST",
            body: JSON.stringify({ path: ATTACHMENT_UPLOAD_DIR, type: "directory" })
          });
        } catch (error) {
          const notice = error instanceof Error ? error.message : String(error);
          if (!notice.includes("已存在")) throw error;
        }
      for (const file of files) {
        if (file.existingPath) {
          uploaded.push({ name: file.name, path: file.existingPath, kind: file.kind });
          continue;
        }
        const path = attachmentUploadPath(file.name);
        const copy = new ArrayBuffer(file.bytes.byteLength);
        new Uint8Array(copy).set(file.bytes);
        await apiUpload(
          `/api/projects/${projectId}/files/upload?path=${encodeURIComponent(path)}&overwrite=true`,
          copy
        );
        uploaded.push({
          name: file.name,
          path,
          kind: file.kind,
          ...(file.text ? { text: file.text } : {})
        });
      }
      const prompt = buildAttachmentPrompt(uploaded);
      message = message ? `${message}\n\n${prompt}` : prompt;
    }
    if (!message.trim()) throw new Error("请输入消息或添加附件");
    return {
      message,
      displayMessage: raw.trim() || uploaded.map((item) => item.name).join("、"),
      attachments: uploaded.map(({ name, path, kind }) => ({ name, path, kind }))
    };
  };
  const runSlashAction = async (command: SlashCommand, args = "") => {
    const action = command.action;
    if (!action || sending) return;
    if (args && (typeof action !== "string" || !["model", "effort", "rename", "export", "side"].includes(action))) {
      toast.error(`${command.name} 不接受参数`);
      return;
    }
    if (action === "fork" || action === "side") {
      if (!await forkSessionFrom(undefined, sessionId, args)) return;
    } else if (action === "pwd" || action === "rollout") {
      try {
        const path = action === "pwd" ? activeProject?.realPath
          : (await api<{ path: string }>(`/api/sessions/${sessionId}/rollout-path`)).path;
        if (path) toast.message(path, { action: { label: "复制", onClick: () => void copyTextToClipboard(path) } });
      } catch (error) {
        return toast.error(error instanceof Error ? error.message : "路径读取失败");
      }
    } else if (action === "archive" || action === "delete") {
      if (!activeSession) return;
      if (action === "archive") archiveSession(activeSession, true);
      else requestDeleteSessions([activeSession]);
    } else if (action === "presets") {
      navigate(settingsPath("templates"));
    } else if (action === "rename") {
      if (!activeSession) return;
      if (args) updateSession.mutate({ id: sessionId, changes: { title: args } });
      else beginRenameSession(activeSession, "header");
    } else if (action === "copy") {
      const item = events.findLast((entry) => entry.kind === "assistant" && entry.text?.trim());
      if (!item?.text) return toast.error("还没有可复制的助手回复");
      try {
        const text = item.data?.previewTruncated && item.messageId
          ? (await api<Message>(`/api/messages/${item.messageId}`)).content : item.text;
        if (!(await copyTextToClipboard(text))) return toast.error("复制失败，请长按回复复制");
        toast.success("已复制最近一条回复");
      } catch {
        return toast.error("读取完整回复失败");
      }
    } else if (action === "rewind") {
      const last = events.findLast((entry) => entry.kind === "user" && !entry.data?.steer);
      if (!last) return toast.error("还没有可回退的提问");
      setRewindMessageId(last.messageId ?? last.id);
    } else if (action === "export") {
      if (args && !/^(md|markdown|json)$/i.test(args)) return toast.error("请选择 Markdown 或 JSON");
      exportSession(sessionId, args.toLowerCase() === "json" ? "json" : "markdown");
    } else if (action === "mention") {
      setInput("@");
      setMentionRange({ start: 0, query: "" });
      requestAnimationFrame(() => inputRef.current?.focus());
    } else if (action === "plugins") navigate(settingsPath("plugins"));
    else if (action === "stop") {
      if (runState?.status !== "running") return toast.message("当前没有运行中的任务");
      cancelTurn();
    } else if (action === "reload-skills") {
      const results = await Promise.all([activeSkills.refetch(), clientResources.refetch()]);
      if (results.some((result) => result.isError)) return toast.error("读取技能和指令失败");
      toast.success("已刷新技能和指令");
    } else if (typeof action === "object") runPaletteAction(action);
    else if (action === "help") setPaletteOpen(true);
    else if (action === "agents" || action === "live") {
      setWorkbenchTab(action);
      if (isWideDesktop) setWorkbenchOpen(true);
      else setWorkbenchOverlayOpen(true);
    } else if (action === "plan" || action === "execute") {
      try {
        await saveWorkspaceSettings({ ...workspaceSettings, executionMode: action });
      } catch {
        return; // saveWorkspaceSettings restores the previous settings and displays the error.
      }
      toast.success(action === "plan" ? "已切换到计划模式" : "已切换到执行模式");
    } else if (action === "effort" && args) {
      const settings = { ...workspaceSettings };
      if (composerClient === "claude-code") {
        const effort = claudeOptionsSchema.shape.effort.safeParse(args);
        if (!effort.success && args !== "disabled") return toast.error("请使用 low、medium、high、xhigh、max 或 disabled");
        settings.claude = args === "disabled"
          ? { ...settings.claude, thinking: "disabled" }
          : { ...settings.claude, thinking: "adaptive", effort: effort.data };
      } else {
        const effort = codexReasoningEffortSchema.safeParse(args);
        if (!effort.success && args !== "default") return toast.error("请使用 default、none、minimal、low、medium、high 或 xhigh");
        settings.reasoningEffort = effort.data ?? "";
      }
      try {
        await saveWorkspaceSettings(settings);
      } catch {
        return;
      }
      toast.success(`思考等级已设为 ${args}`);
    } else if (action === "model" && args) {
      if (!availableModels.includes(args)) {
        toast.error("请从当前供应商的可用模型中选择");
        setComposerSheet("model");
        return;
      }
      chooseModel(args);
    } else setComposerSheet(action);
    rememberSlashCommand(command.name);
    if (currentSessionId.current === sessionId) {
      setSlashOpen(false);
      setInput((current) => (current === input ? "" : current));
    }
  };
  const send = () => {
    void submitMessage();
  };
  const submitMessage = async (
    overrideText?: string | null,
    retryAttachments: TurnAttachment[] = [],
    options?: { skipPrompt?: boolean; providerId?: string; model?: string }
  ) => {
    const usingOverride = overrideText != null;
    const raw = (usingOverride ? overrideText : input).trim();
    const files = usingOverride ? [] : attachments;
    if (!usingOverride && raw.startsWith("/") && omniKernel && !sending) {
      try {
        if (await omniKernel.trySlash(raw)) {
          rememberSlashCommand(raw.split(/\s+/)[0]!);
          setSlashOpen(false);
          if (currentSessionId.current === sessionId)
            setInput((current) => (current === input ? "" : current));
          return;
        }
      } catch (error) {
        toast.error(String(error));
        return;
      }
    }
    let sources = commandSources;
    let commands = slashCommands;
    // Pasting a command and immediately sending it can beat both discovery requests.
    if (!usingOverride && !sending && !pluginModel && /^[$/]/.test(raw) &&
        (activeSkills.isFetching || (raw.startsWith("/") && (clientResources.isFetching || !clientResources.isFetched)))) {
      setSending(true);
      try {
        const [skills, resources] = await Promise.all([
          activeSkills.isFetching ? activeSkills.refetch({ cancelRefetch: false }) : activeSkills,
          clientResources.isFetching || !clientResources.isFetched
            ? clientResources.refetch({ cancelRefetch: false }) : clientResources
        ]);
        if (currentSessionId.current !== sessionId) return;
        sources = {
          ...sources,
          skills: skills.data?.skills ?? [],
          snapshot: resources.data,
          resourcesAt: resources.dataUpdatedAt
        };
        commands = buildSlashCommands(sources);
      } finally {
        setSending(false);
      }
    }
    const route = resolveSlashCommand(raw, commands, sources);
    if (route.kind === "error") return toast.error(route.error);
    if (route.kind === "plugin") return toast.error("插件未接收该命令，请检查插件状态");
    if (route.kind === "action") {
      if (usingOverride) return toast.message("请在输入框中直接使用工作台命令");
      await runSlashAction(route.command, route.args);
      return;
    }
    if (route.kind === "terminal") {
      setSlashOpen(false);
      return toast.message(`${route.name} 暂未接入工作台`, {
        description: "可用性取决于终端的版本和配置。请在终端对话中粘贴命令。",
        action: {
          label: "复制并打开终端",
          onClick: async () => {
            if (!await copyTextToClipboard(raw)) return toast.error("复制失败，请手动复制命令");
            if (currentSessionId.current === sessionId) runPaletteAction({ type: "open-view", view: "terminal-chat" });
          }
        }
      });
    }
    if (route.kind === "control") {
      if (usingOverride) return toast.message("请在输入框中直接操作目标");
      const goal = detail.data?.threadGoal;
      if (route.action === "status") {
        const copy = goal && threadGoalBannerCopy(goal);
        toast.message(copy ? `${copy.title} · ${copy.objective}` : "当前对话还没有目标", {
          description: copy ? copy.summary : "输入 /goal 目标内容 开始持续执行，可用 /goal --budget 50000 目标内容 设置 token 预算。"
        });
      } else if (!goal) return toast.message("当前对话还没有目标");
      else if (route.action === "pause") await pauseGoal();
      else await clearThreadGoal();
      rememberSlashCommand("/goal");
      if (currentSessionId.current === sessionId) {
        setSlashOpen(false);
        setInput((current) => current === input ? "" : current);
      }
      return;
    }
    const planRequest = route.kind === "message" && route.plan;
    if (route.kind === "native") {
      if (files.length || retryAttachments.length)
        return toast.error(`Codex /${route.native.name} 仅支持文本，请移除附件后发送`);
      if (route.native.name === "compact" && !activeSession?.threadId)
        return toast.error("当前对话还没有可压缩的 Codex 上下文");
      if (route.native.name === "goal") {
        if (workspaceSettings.executionMode === "plan") return toast.error("请切换到执行模式后再启动目标");
        const current = detail.data?.threadGoal;
        if (route.native.goal.action === "resume") {
          if (!current) return toast.error("当前对话没有可恢复的目标");
          if (runState?.status === "running") return toast.message("请等待当前任务结束或暂停目标后再恢复");
          const budget = route.native.goal.tokenBudget ?? current.tokenBudget;
          if (budget != null && budget <= current.tokensUsed)
            return toast.error(`请用 /goal resume --budget 设置大于 ${current.tokensUsed} 的总预算`);
        }
      }
    }
    const directive = !usingOverride && agentDirective(raw, agents);
    if (directive) {
      if (sending) return;
      if (!directive.agent || agentQuery.isError)
        return toast.error("代理不可用，请重新选择运行中的代理");
      if (!directive.message || directive.message.length > 16000 || files.length)
        return toast.error("请填写 1 至 16000 字的代理指令，暂不支持附件");
      setSending(true);
      try {
        await controlAgent(sessionId, directive.agent, directive.message);
        if (currentSessionId.current !== sessionId) return;
        setInput((current) => (current === input ? "" : current));
        toast.success("已提交主代理转发，等待执行记录确认");
      } catch (error) {
        if (currentSessionId.current === sessionId)
          toast.error(error instanceof Error ? error.message : "提交失败");
      } finally {
        setSending(false);
        void qc.invalidateQueries({ queryKey: ["session-agents", sessionId] });
      }
      return;
    }
    const chosenProviderId = options?.providerId || providerId;
    const chosenModel = options?.model ?? model;
    const reason = sendBlockReason({
      hasSession: Boolean(activeSession) && composerReady,
      hasProvider: Boolean(chosenProviderId),
      hasContent: Boolean(raw || files.length),
      sending,
      preparingAttachments: attachmentReads.current.pending > 0
    });
    if (reason) {
      setSendNotice(reason);
      if (!chosenProviderId) setProviderManager(true);
      return;
    }
    if (!activeSession) return;
    const chosenProvider = providers.data?.find((entry) => entry.id === chosenProviderId);
    if (
      chosenProvider &&
      clientType(chosenProvider.kind) !== clientType(activeSession.clientType)
    ) {
      setSendNotice("供应商与会话客户端不匹配，请选择同一客户端的供应商");
      return;
    }
    if (
      !options?.skipPrompt &&
      shouldContinueWithProvider({
        sessionProviderId: activeSession.providerId,
        selectedProviderId: chosenProviderId,
        hasConversation: timelineHasConversation(events),
        continuationMode: activeSession.continuationMode,
        threadId: activeSession.threadId
      })
    ) {
      pendingProviderSend.current = {
        text: overrideText,
        attachments: retryAttachments,
        model: chosenModel
      };
      setContinuation(providers.data?.find((entry) => entry.id === chosenProviderId) ?? null);
      return;
    }
    const promptKind = options?.skipPrompt
      ? null
      : firstTurnPromptKind({
          sessionKind: activeSession.kind,
          threadId: activeSession.threadId,
          continuationMode: activeSession.continuationMode,
          hasUserMessage: sessionHasUserMessage(
            events,
            detail.data?.session?.id === sessionId ? detail.data.messages : null
          ),
          confirmed: confirmedFirstTurns.current.has(sessionId),
          hasPendingTurn:
            runState?.status === "running" ||
            queuedTurns.some((item) => item.sessionId === sessionId) ||
            queuedCommands.current.some((item) => item.sessionId === sessionId && item.message)
        });
    if (promptKind) {
      setFirstTurnPrompt({
        sessionId,
        kind: promptKind,
        overrideText: usingOverride ? raw : null,
        retryAttachments,
        providerId: chosenProviderId,
        model: chosenModel
      });
      return;
    }
    setSending(true);
    try {
      const targetProvider = providers.data?.find((entry) => entry.id === chosenProviderId);
      if (targetProvider && activeSession.providerId !== targetProvider.id)
        await applyCurrentProvider(targetProvider, chosenModel);
      await saveSessionModel(activeSession, chosenProviderId, chosenModel);
      if (currentSessionId.current !== activeSession.id) return;
      const composed = usingOverride
        ? {
            message: raw,
            displayMessage: raw,
            attachments: retryAttachments
          }
        : await composeTurnPayload(raw, files, commands);
      if (omniKernel) {
        const context = { projectId, sessionId };
        const prompt = await omniKernel.hooks.runWaterfall(
          "prompt:transform",
          composed.message,
          context
        );
        const result = await omniKernel.hooks.runAround(
          "conversation:send",
          { ...context, prompt },
          async (args) => args.prompt
        );
        if (!result || currentSessionId.current !== sessionId) return;
        if (route.kind === "native" && result.trim() !== raw)
          return toast.error("插件更改了原生命令，请检查提示词转换设置");
        composed.message = result;
      }
      if (isPlaceholderSessionTitle(activeSession.title)) {
        const title = titleFromFirstMessage(composed.displayMessage);
        qc.setQueriesData<Session[]>({ queryKey: ["sessions", projectId] }, (current) =>
          (current ?? []).map((session) =>
            session.id === sessionId ? { ...session, title } : session
          )
        );
        qc.setQueryData<SessionDetailPage>(["session", sessionId], (current) =>
          current ? { ...current, session: { ...current.session, title } } : current
        );
      }
      restoreLiveTimeline(false);
      const clientId = createId();
      const now = Date.now();
      // The steer channel only carries text and files. Native commands and explicit skills
      // need turn initialization to resolve their mode, RPC or skill paths.
      const queueOnly = workspaceSettings.sendMode === "queue" ||
        (runState?.status === "running" && requiresCommandTurn(raw, commands));
      const mode = planRequest ? "plan" : workspaceSettings.executionMode;
      const steering =
        !chosenModel?.startsWith("omni:") &&
        runState?.status === "running" &&
        !queueOnly &&
        socket.current?.readyState === WebSocket.OPEN;
      const targetClient = clientType(
        providers.data?.find((entry) => entry.id === chosenProviderId)?.kind
      );
      const preset = agentModelPreset(chosenProviderId);
      const subagentModel = preset === "inherit" ? chosenModel : preset;
      const codexReasoningEffort =
        targetClient === "codex" && workspaceSettings.reasoningEffort
          ? workspaceSettings.reasoningEffort
          : undefined;
      const command = JSON.stringify({
        type: steering ? "turn.steer" : "turn.enqueue",
        ...(!steering ? { autoStart: true } : {}),
        clientId,
        projectId,
        sessionId,
        message: composed.message,
        displayMessage: composed.displayMessage,
        ...(composed.attachments.length ? { attachments: composed.attachments } : {}),
        providerId: chosenProviderId,
        ...(chosenModel ? { model: chosenModel } : {}),
        ...(subagentModel ? { subagentModel } : {}),
        ...(codexReasoningEffort ? { reasoningEffort: codexReasoningEffort } : {}),
        sandbox: workspaceSettings.sandbox,
        approvalPolicy: workspaceSettings.approvalPolicy,
        networkAccessEnabled: workspaceSettings.networkAccessEnabled,
        mode,
        ...(targetClient === "claude-code" ? { claude: workspaceSettings.claude ?? {} } : {})
      });
      if (!steering) {
        queuedCommands.current = boundOutboundCommands([
          ...queuedCommands.current.filter((item) => item.id !== clientId),
          { id: clientId, sessionId, data: command, message: composed.displayMessage }
        ]);
        persistOutboundCommands(queuedCommands.current);
        setQueuedTurns((current) => [
          ...current.filter((item) => item.id !== clientId),
          {
            id: clientId,
            sessionId,
            projectId,
            providerId: chosenProviderId,
            message: composed.message,
            options: {
              autoStart: true,
              ...(chosenModel ? { model: chosenModel } : {}),
              ...(subagentModel ? { subagentModel } : {}),
              ...(codexReasoningEffort ? { reasoningEffort: codexReasoningEffort } : {}),
              sandbox: workspaceSettings.sandbox,
              approvalPolicy: workspaceSettings.approvalPolicy,
              networkAccessEnabled: workspaceSettings.networkAccessEnabled,
              mode,
              ...(targetClient === "claude-code" ? { claude: workspaceSettings.claude ?? {} } : {}),
              displayMessage: composed.displayMessage,
              ...(composed.attachments.length ? { attachments: composed.attachments } : {})
            },
            createdAt: now,
            updatedAt: now
          }
        ]);
      }
      if (socket.current?.readyState === WebSocket.OPEN) {
        socket.current.send(command);
        setSendNotice(
          queueOnly
            ? "已加入队列，当前任务结束后自动发送；空闲时立即发送"
            : steering
              ? "已插入当前对话"
              : "正在启动任务"
        );
      } else {
        setSendNotice(
          queueOnly
            ? "消息已暂存，连接恢复后排队发送；空闲时立即发送"
            : "连接正在恢复，连接成功后会自动发送"
        );
      }
      if (!usingOverride) {
        setSlashOpen(false);
        setInput((current) => (current === input ? "" : current));
        setAttachments((current) => (current === attachments ? [] : current));
        setAttachError("");
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "发送失败";
      setSendNotice(message);
      setAttachError(message);
    } finally {
      setSending(false);
    }
  };
  const retryMessage = async (item: TimelineItem) => {
    try {
      const retry = await messageRetryPayload(item, (id) => api<Message>(`/api/messages/${id}`));
      await submitMessage(retry.message, retry.attachments);
    } catch (error) {
      setSendNotice(error instanceof Error ? error.message : "重试消息加载失败");
    }
  };
  const removeQueuedTurn = (queueId: string) => {
    const pending = queuedCommands.current.find((command) => command.id === queueId);
    if (pending) {
      queuedCommands.current = boundOutboundCommands([
        ...queuedCommands.current.filter((command) => command.id !== queueId),
        {
          id: queueId,
          sessionId,
          data: JSON.stringify({ type: "queue.remove", sessionId, queueId }),
          message: ""
        }
      ]);
      persistOutboundCommands(queuedCommands.current);
      setQueuedTurns((current) => current.filter((item) => item.id !== queueId));
      if (socket.current?.readyState === WebSocket.OPEN) {
        socket.current.send(queuedCommands.current.find((command) => command.id === queueId)!.data);
      }
      return;
    }
    if (socket.current?.readyState !== WebSocket.OPEN) {
      setSendNotice("连接恢复后再删除服务端队列消息");
      return;
    }
    socket.current.send(JSON.stringify({ type: "queue.remove", sessionId, queueId }));
  };
  const updateQueuedTurn = async (queueId: string, message: string) => {
    const trimmed = message.trim();
    if (!trimmed) return;
    const currentItem = queuedTurns.find((item) => item.id === queueId);
    const existingAttachments = queuedAttachmentMeta(currentItem?.options);
    const route = resolveSlashCommand(trimmed, slashCommands, commandSources);
    if (route.kind === "error") return toast.error(route.error);
    if (route.kind !== "native" && route.kind !== "message")
      return toast.error("请在输入框中直接操作该命令");
    if (route.kind === "native" && existingAttachments.length)
      return toast.error("Codex 原生命令仅支持文本，请移除附件后发送");
    let composedMessage = trimmed;
    try {
      const composed = await composeTurnPayload(trimmed, []);
      composedMessage = existingAttachments.length
        ? `${composed.message}\n\n${buildAttachmentPrompt(existingAttachments)}`
        : composed.message;
    } catch (error) {
      setSendNotice(error instanceof Error ? error.message : "更新队列失败");
      return;
    }
    const pending = queuedCommands.current.find((command) => command.id === queueId);
    if (pending) {
      const parsed = JSON.parse(pending.data);
      pending.message = trimmed;
      pending.data = JSON.stringify({
        ...parsed,
        message: composedMessage,
        displayMessage: trimmed
      });
      queuedCommands.current = boundOutboundCommands(queuedCommands.current);
      persistOutboundCommands(queuedCommands.current);
      setQueuedTurns((current) =>
        current.map((item) =>
          item.id === queueId
            ? {
                ...item,
                message: composedMessage,
                options: { ...item.options, displayMessage: trimmed },
                updatedAt: Date.now()
              }
            : item
        )
      );
      if (socket.current?.readyState === WebSocket.OPEN) {
        socket.current.send(
          JSON.stringify({
            type: "queue.update",
            sessionId,
            queueId,
            message: composedMessage,
            displayMessage: trimmed
          })
        );
      }
    } else if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(
        JSON.stringify({
          type: "queue.update",
          sessionId,
          queueId,
          message: composedMessage,
          displayMessage: trimmed
        })
      );
      setQueuedTurns((current) =>
        current.map((item) =>
          item.id === queueId
            ? {
                ...item,
                message: composedMessage,
                options: { ...item.options, displayMessage: trimmed },
                updatedAt: Date.now()
              }
            : item
        )
      );
    } else {
      setSendNotice("连接恢复后再编辑服务端队列消息");
      return;
    }
    setEditingQueueId("");
    setQueueDraft("");
  };
  const moveQueuedTurn = (queueId: string, direction: "up" | "down") => {
    setQueuedTurns((current) => {
      const index = current.findIndex((item) => item.id === queueId);
      const target = direction === "up" ? index - 1 : index + 1;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item!);
      return next;
    });
    if (socket.current?.readyState !== WebSocket.OPEN) {
      setSendNotice("连接恢复后再调整队列顺序");
      return;
    }
    socket.current.send(JSON.stringify({ type: "queue.move", sessionId, queueId, direction }));
  };
  const insertQueuedTurn = (queueId: string) => {
    if (insertingQueueId) return;
    const queued = queuedTurns.find((item) => item.id === queueId);
    if (runState?.status === "running" && queued && requiresCommandTurn(queued.message, slashCommands)) {
      setSendNotice("这条命令需要在新回合执行，已保留在队列中");
      return;
    }
    if (socket.current?.readyState !== WebSocket.OPEN) {
      setSendNotice("连接恢复后再直接插入消息");
      return;
    }
    setInsertingQueueId(queueId);
    socket.current.send(JSON.stringify({ type: "queue.steer", sessionId, queueId }));
    setSendNotice("正在插入队列消息");
  };
  const restoreQueuedTurn = (item: QueuedTurn) => {
    if (insertingQueueId === item.id) return;
    const pending = queuedCommands.current.some((command) => command.id === item.id);
    if (!pending && socket.current?.readyState !== WebSocket.OPEN) {
      setSendNotice("连接恢复后再把队列消息放回输入框");
      return;
    }
    const restored = restoreQueuedDraft(input, attachments, item, createId);
    if (restored.error) {
      setSendNotice(restored.error);
      return;
    }
    setInput(restored.text);
    setAttachments(restored.attachments);
    setAttachError("");
    if (editingQueueId === item.id) {
      setEditingQueueId("");
      setQueueDraft("");
    }
    setQueuedTurns((current) => current.filter((entry) => entry.id !== item.id));
    removeQueuedTurn(item.id);
    setSendNotice(
      restored.appended ? "已追加到输入框，原草稿仍保留" : "已放回输入框，可继续编辑后发送"
    );
    requestAnimationFrame(() => {
      const field = inputRef.current;
      if (!field) return;
      field.focus();
      const end = field.value.length;
      field.setSelectionRange(end, end);
    });
  };
  const beginRenameSession = (session: Session, location: "header" | "sidebar") => {
    setSessionRenameLocation(location);
    setRenamingSessionId(session.id);
    setRenameDraft(session.title);
  };
  const cancelSessionLongPress = () => {
    if (longPressTimer.current !== null) {
      window.clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };
  const startSessionLongPress = (session: Session) => {
    cancelSessionLongPress();
    longPressTimer.current = window.setTimeout(() => {
      beginRenameSession(session, "sidebar");
      longPressTimer.current = null;
    }, 550);
  };
  const forkSessionFrom = async (messageId?: string, sourceId = sessionId, draft = "") => {
    if (!sourceId) return;
    try {
      const target = await forkWorkspaceSession(sourceId, messageId);
      await qc.invalidateQueries({ queryKey: ["sessions", target.projectId] });
      if (draft) continuedDraft.current = { sessionId: target.id, value: { text: draft, attachments: [] } };
      openWorkspace(target.projectId || projectId, target.id, false, "chat");
      toast.success("已创建分叉会话");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "分叉失败");
    }
  };
  const rewindSession = async (mode: RewindMode, boundary: RewindBoundary) => {
    if (!rewindMessageId || rewinding || !sessionId) return;
    setRewinding(true);
    try {
      const originalDraft = stringifyComposerDraft(input, attachments);
      const result = await api<{
        session: Session;
        backupSessionId: string | null;
        draft: Message | null;
        removedMessages: number;
        removedTurns: number;
      }>(`/api/sessions/${sessionId}/rewind`, {
        method: "POST",
        body: JSON.stringify({
          messageId: rewindMessageId,
          mode: mode === "fork" ? "fork" : "current",
          boundary,
          backup: mode === "backup"
        })
      });
      const draft = messageRewindDraft(result.draft);
      const preservedId = result.backupSessionId ?? (mode === "fork" ? sessionId : null);
      try {
        if (preservedId)
          localStorage.setItem(`codex-omni:draft:${projectId}:${preservedId}`, originalDraft);
        localStorage.setItem(
          `codex-omni:draft:${projectId}:${result.session.id}`,
          stringifyComposerDraft(draft.text, draft.attachments)
        );
      } catch {
        toast.message("对话已回退，但浏览器空间不足，无法持久保存输入草稿");
      }
      if (mode === "fork") {
        continuedDraft.current = { sessionId: result.session.id, value: draft };
        await qc.invalidateQueries({ queryKey: ["sessions", result.session.projectId] });
        openWorkspace(result.session.projectId, result.session.id, false, "chat");
      } else if (currentSessionId.current === result.session.id) {
        await resetRewoundSession(result.session);
        if (currentSessionId.current !== result.session.id) return;
        setInput(draft.text);
        setAttachments(draft.attachments);
        setAttachError("");
        resubscribeSession(result.session.id);
      }
      setRewindMessageId("");
      requestAnimationFrame(() => inputRef.current?.focus());
      toast.success(
        mode === "fork"
          ? "已分叉并回退，可以修改后继续"
          : `已在当前对话撤销 ${result.removedTurns} 轮，移除 ${result.removedMessages} 条消息和执行记录`,
        result.backupSessionId
          ? {
              action: {
                label: "查看备份",
                onClick: () =>
                  openWorkspace(result.session.projectId, result.backupSessionId!, false, "chat")
              }
            }
          : undefined
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "回退失败");
    } finally {
      setRewinding(false);
    }
  };
  const reloadSession = () => {
    void detail.refetch();
    resubscribeSession(sessionId);
    toast.message("正在重新加载会话");
  };
  const pauseGoal = async () => {
    try {
      const result = await api<{ threadGoal: ThreadGoal | null }>(`/api/sessions/${sessionId}/pause-goal`, { method: "POST" });
      qc.setQueryData<SessionDetailPage>(["session", sessionId], (current) =>
        current ? { ...current, threadGoal: result.threadGoal } : current
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "暂停失败");
    }
  };
  const clearThreadGoal = async () => {
    if (!sessionId) return;
    if (runState?.status === "running") {
      toast.error("请先停止当前任务，再清除目标");
      return;
    }
    if (
      !window.confirm(
        "确定清除当前 Codex 目标和预算记录？对话历史会保留。"
      )
    )
      return;
    setClearingGoal(true);
    try {
      await api(`/api/sessions/${sessionId}/clear-goal`, { method: "POST" });
      qc.setQueryData<SessionDetailPage>(["session", sessionId], (current) =>
        current ? { ...current, threadGoal: null } : current
      );
      toast.success("已清除目标");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清除失败");
    } finally {
      setClearingGoal(false);
    }
  };
  const clearRunRecords = async () => {
    if (!sessionId) return;
    if (!window.confirm("清理当前会话的运行记录、工具输出和推理？用户与助手消息会保留。")) return;
    try {
      await api(`/api/sessions/${sessionId}/clear-runs`, { method: "POST" });
      await qc.invalidateQueries({ queryKey: ["session", sessionId] });
      setEvents((current) =>
        current.filter(
          (item) =>
            item.kind === "user" ||
            item.kind === "assistant" ||
            item.kind === "approval" ||
            item.kind === "system"
        )
      );
      toast.success("已清理运行记录");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "清理失败");
    }
  };
  const saveSessionTitle = (id: string) => {
    const title = renameDraft.trim();
    setRenamingSessionId("");
    setRenameDraft("");
    if (!title) return;
    const current = qc
      .getQueriesData<Session[]>({ queryKey: ["sessions"] })
      .flatMap(([, items]) => items ?? [])
      .find((session) => session.id === id);
    if (current?.title === title) return;
    updateSession.mutate({ id, changes: { title } });
  };
  const beginRenameProject = (project: Project) => {
    setRenamingProjectId(project.id);
    setProjectRenameDraft(project.name);
  };
  const saveProjectName = (id: string) => {
    const name = projectRenameDraft.trim();
    setRenamingProjectId("");
    setProjectRenameDraft("");
    if (!name) return;
    const current = (projects.data ?? []).find((project) => project.id === id);
    if (current?.name === name) return;
    updateProject.mutate({ id, changes: { name } });
  };
  const quoteToInput = (text: string) => {
    const quoted = quoteMarkdown(text);
    if (!quoted) return;
    setInput((current) =>
      current.trim() ? `${current.trim()}\n\n${quoted}\n\n` : `${quoted}\n\n`
    );
    requestAnimationFrame(() => inputRef.current?.focus());
  };
  const copyMessageLink = async (id: string) => {
    const url = `${window.location.origin}${workspacePath(projectId, sessionId)}#${encodeURIComponent(id)}`;
    const copied = await copyTextToClipboard(url);
    if (copied) {
      window.history.replaceState(null, "", `#${encodeURIComponent(id)}`);
      toast.success("已复制消息链接");
    } else toast.error("复制失败");
  };
  const copySession = async (id: string) => {
    const cached = qc.getQueryData<SessionDetailPage>(["session", id]);
    try {
      const fromCache = cached?.messages
        ?.filter(
          (message) =>
            message.content.trim() &&
            (message.role === "user" ||
              message.role === "assistant" ||
              message.role === "reasoning")
        )
        .map((message) => {
          const heading =
            message.role === "user" ? "用户" : message.role === "assistant" ? "助手" : "推理";
          return `## ${heading}\n\n${message.content.trim()}`;
        })
        .join("\n\n");
      const text =
        fromCache ||
        (await apiText(`/api/sessions/${id}/export?format=markdown&reasoning=true&tools=true`));
      if (!text.trim()) {
        toast.error("这条对话还没有可复制的内容");
        return;
      }
      const copied = await copyTextToClipboard(text);
      if (copied) toast.success("对话已复制");
      else toast.error("复制失败，请长按消息选择文字");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "复制对话失败");
    }
  };
  const jumpMessageHit = (offset: number) => {
    if (!messageHits.length) return;
    const current = Math.max(
      0,
      messageHits.findIndex((hit) => hit.messageId === highlightMessageId)
    );
    const next = messageHits[(current + offset + messageHits.length) % messageHits.length];
    if (!next) return;
    openWorkspace(next.projectId, next.sessionId, false, "chat");
    setHighlightMessageId(next.messageId);
  };
  const createFileFromSnippet = async () => {
    if (!createFile || !projectId) return;
    const path = createFilePath.trim();
    if (!path) return;
    try {
      await api(`/api/projects/${projectId}/files`, {
        method: "POST",
        body: JSON.stringify({ path, type: "file", content: createFile.content })
      });
      setCreateFile(null);
      setWorkspaceView("files");
      requestOpenFile(path, null);
      toast.success("已创建文件", { description: path });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "创建文件失败");
    }
  };
  const archiveSession = (session: Session, archived: boolean) => {
    if (archived) setShowArchived(true);
    const archivedAt = archived ? Date.now() : null;
    qc.setQueryData<Session[]>(["sessions", session.projectId], (current) =>
      (current ?? []).map((item) => (item.id === session.id ? { ...item, archivedAt } : item))
    );
    void updateSession
      .mutateAsync({ id: session.id, changes: { archived } })
      .then((updated) => {
        qc.setQueryData<Session[]>(["sessions", updated.projectId], (current) =>
          (current ?? []).map((item) =>
            item.id === updated.id
              ? { ...item, ...updated, archivedAt: updated.archivedAt ?? archivedAt }
              : item
          )
        );
        toast.success(archived ? `已归档「${session.title}」` : `已恢复「${session.title}」`);
      })
      .catch(() => {
        void qc.invalidateQueries({ queryKey: ["sessions", session.projectId] });
      });
  };
  const exportSession = (
    id: string,
    format: "markdown" | "json",
    options?: { reasoning?: boolean; tools?: boolean }
  ) => {
    if (!options) {
      setExportOptions({ id, format, reasoning: true, tools: true });
      return;
    }
    const link = document.createElement("a");
    link.href = `/api/sessions/${id}/export?format=${format}&reasoning=${options.reasoning !== false}&tools=${options.tools !== false}`;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };
  const runElapsed =
    runState && runState.status !== "running"
      ? formatDuration((runState.endedAt ?? Date.now()) - runState.startedAt)
      : "";
  const runFirstResponse = runState?.firstResponseAt
    ? formatDuration(runState.firstResponseAt - runState.startedAt)
    : "";
  const runTokenCount =
    runState?.usage?.total_tokens ??
    runState?.usage?.totalTokens ??
    ((runState?.usage?.input_tokens ?? runState?.usage?.inputTokens ?? 0) +
      (runState?.usage?.output_tokens ?? runState?.usage?.outputTokens ?? 0) ||
      undefined);
  const runTokenLabel = formatTokens(runTokenCount);
  const saveWorkspaceSettings = async (next: WorkspaceSettings) => {
    const previous = qc.getQueryData(["settings"]);
    qc.setQueryData(["settings"], next);
    try {
      await api("/api/settings", { method: "PUT", body: JSON.stringify(next) });
    } catch (error) {
      qc.setQueryData(["settings"], previous);
      toast.error(error instanceof Error ? error.message : "保存设置失败");
      throw error;
    }
  };
  const mergedOutlineItems = useMemo(
    () => mergeSessionOutline(outlineQuery.data?.items ?? [], events),
    [events, outlineQuery.data?.items]
  );
  const respondApprovalFromWorkbench = useCallback(
    (approvalId: string, decision: "accept" | "decline") => {
      if (socket.current?.readyState !== WebSocket.OPEN) {
        setSendNotice("连接已断开，恢复连接后再提交确认");
        return;
      }
      void (omniKernel?.hooks
        .runAround(
          "approval:respond",
          { sessionId, requestId: approvalId, decision },
          async (args) => {
            socket.current?.send(
              JSON.stringify({
                type: "approval.respond",
                sessionId: args.sessionId,
                requestId: args.requestId,
                decision: args.decision
              })
            );
            setEvents((current) =>
              current.map((event) =>
                event.id === "approval-" + approvalId
                  ? {
                      ...event,
                      kind: "approval" as const,
                      text: decision === "decline" ? "已拒绝该命令" : "已允许本次命令",
                      data: {
                        ...event.data,
                        decision,
                        status: decision === "decline" ? "declined" : "accepted"
                      }
                    }
                  : event
              )
            );
            return true;
          }
        ) ?? Promise.resolve(false))
        .catch((error) => setSendNotice(error instanceof Error ? error.message : String(error)));
    },
    [sessionId, socket, omniKernel, setEvents, setSendNotice]
  );
  const cancelTurn = async () => {
    if (!sessionId) return;
    try {
      // HTTP acknowledges the stop even while the live socket is reconnecting.
      const { ok } = await cancelRun(sessionId, runState?.runId);
      if (currentSessionId.current !== sessionId) return;
      if (!ok || socket.current?.readyState !== WebSocket.OPEN) {
        resubscribeSession(sessionId);
        void qc.invalidateQueries({ queryKey: ["session", sessionId] });
        void qc.invalidateQueries({ queryKey: ["active-runs"] });
      }
    } catch (error) {
      if (currentSessionId.current === sessionId)
        toast.error(error instanceof Error ? error.message : "停止任务失败");
    }
  };
  useEffect(() => {
    const prev = prevLayoutModeRef.current;
    prevLayoutModeRef.current = activeLayoutMode;
    const isOverlayNow =
      activeLayoutMode === "dock" ||
      activeLayoutMode === "topbar" ||
      activeLayoutMode === "zen-focus";
    const wasOverlay = prev === "dock" || prev === "topbar" || prev === "zen-focus";
    if (isOverlayNow) {
      setSidebar(false);
    } else if (wasOverlay && !isMobile) {
      setSidebar(true);
    }
  }, [activeLayoutMode, isMobile]);

  const workspace = (
    <div
      className={`workspace-shell flex min-h-0 flex-1 overflow-hidden bg-background text-foreground${isMobile && sidebar ? " is-sidebar-open" : ""}`}
      style={{ ["--ui-font-size" as string]: `${workspaceSettings.uiFontSize}px` }}
    >
      {activeLayoutMode === "topbar" ? (
        <HostRegion name="shell.activitybar" data={{ projectId, sessionId }}>
          <TopNavShellBar
            projects={projectList}
            activeProjectId={projectId}
            drawerOpen={sidebar}
            activeRunsCount={activeRuns.data?.length ?? 0}
            onGoHome={() => {
              setSidebar(false);
              navigate(workspacePath());
            }}
            onSelectProject={(id) => {
              openWorkspace(id, "", false, "chat");
              setSidebar(false);
            }}
            onNewProject={() => setNewProject(true)}
            onToggleDrawer={() => setSidebar((open) => !open)}
            onOpenPalette={() => setPaletteOpen(true)}
            onOpenRunningCenter={() => setRunningCenterOpen(true)}
            onOpenDesktop={() => navigate(desktopPath())}
            onOpenProviders={() => setProviderManager(true)}
            onOpenSettings={() => navigate(settingsPath())}
          />
        </HostRegion>
      ) : null}
      <OmniRegion
        kernel={omniKernel}
        regionId="shell.sidebar"
        wrapReplacement={(content, pluginId) => {
          const isDrawer = isMobile || drawerMode;
          if (isDrawer && !sidebar) return null;
          const clampedWidth = Math.max(248, Math.min(400, sidebarWidth || 300));
          return (
            <>
              {isDrawer ? (
                <div
                  aria-hidden="true"
                  className="fixed inset-0 z-30 bg-black/40 backdrop-blur-[2px]"
                  onClick={() => setSidebar(false)}
                />
              ) : null}
              <div
                data-plugin-sidebar-shell={pluginId ?? "custom"}
                className={
                  isDrawer
                    ? "workspace-sidebar fixed inset-y-0 left-0 z-40 flex h-full w-[min(86vw,340px)] max-w-full shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar shadow-2xl"
                    : "workspace-sidebar relative flex h-full shrink-0 flex-col overflow-hidden border-r border-border bg-sidebar"
                }
                style={
                  isDrawer
                    ? undefined
                    : { width: clampedWidth, minWidth: clampedWidth, maxWidth: clampedWidth }
                }
              >
                <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto">
                  {content}
                </div>
                <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/80 bg-sidebar/95 px-2.5 py-2 text-[11px] text-muted-foreground">
                  <span className="truncate font-mono text-[10px] opacity-80">
                    {pluginId ?? "sidebar-plugin"}
                  </span>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        if (isDrawer) setSidebar(false);
                        navigate(settingsPath("plugins"));
                      }}
                      className="inline-flex h-6 items-center rounded-md border border-border/80 bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      管理/卸载
                    </button>
                    {isDrawer ? (
                      <button
                        type="button"
                        onClick={() => setSidebar(false)}
                        className="inline-flex h-6 items-center rounded-md border border-border/80 bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                      >
                        关闭
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </>
          );
        }}
        fallback={
          <WorkspaceSidebar
            drawerMode={drawerMode}
            projectGroups={projectGroupsQuery.data ?? []}
            serverViewMode={settings.data?.sidebarProjectViewMode}
            serverUngroupedCollapsed={settings.data?.sidebarUngroupedCollapsed}
            serverExpandedProjectIds={settings.data?.sidebarExpandedProjectIds}
            onChangeViewMode={(mode) => savePreferences.mutate({ sidebarProjectViewMode: mode })}
            onChangeUngroupedCollapsed={(collapsed) =>
              savePreferences.mutate({ sidebarUngroupedCollapsed: collapsed })
            }
            onChangeExpandedProjectIds={(ids) =>
              savePreferences.mutate({ sidebarExpandedProjectIds: ids })
            }
            savingProjectGroup={saveProjectGroup.isPending}
            onSaveProjectGroup={async (payload) => {
              await saveProjectGroup.mutateAsync(payload);
            }}
            onToggleGroupCollapsed={(id, collapsed) =>
              toggleGroupCollapsed.mutate({ id, collapsed })
            }
            onDeleteProjectGroup={(id) => deleteProjectGroup.mutate(id)}
            onReorderProjectGroups={(ids) => reorderProjectGroups.mutate(ids)}
            sidebar={sidebar}
            isMobile={isMobile}
            sidebarCollapsed={sidebarCollapsed}
            sidebarWidth={sidebarWidth}
            setSidebar={setSidebar}
            setSidebarCollapsed={setSidebarCollapsed}
            setSidebarWidth={setSidebarWidth}
            beginNewSession={beginNewSession}
            startSessionPending={startSession.isPending}
            projectId={projectId}
            setPaletteOpen={setPaletteOpen}
            showArchived={showArchived}
            setShowArchived={setShowArchived}
            setNewProject={setNewProject}
            projectList={projectList}
            projectSort={projectSort}
            setProjectSort={setProjectSort}
            sessionSort={sessionSort}
            setSessionSort={setSessionSort}
            openWorkspace={openWorkspace}
            renamingProjectId={renamingProjectId}
            setRenamingProjectId={setRenamingProjectId}
            projectRenameDraft={projectRenameDraft}
            setProjectRenameDraft={setProjectRenameDraft}
            saveProjectName={saveProjectName}
            beginRenameProject={beginRenameProject}
            beginChangeProjectPath={setPathProject}
            updateProject={updateProject}
            deleteProject={deleteProject}
            projectSessions={projectSessions}
            sessionId={sessionId}
            workspaceView={workspaceView}
            sessionLoading={sessionLoading}
            providerNames={providerNames}
            renamingSessionId={sessionRenameLocation === "sidebar" ? renamingSessionId : ""}
            setRenamingSessionId={setRenamingSessionId}
            renameDraft={renameDraft}
            setRenameDraft={setRenameDraft}
            saveSessionTitle={saveSessionTitle}
            beginRenameSession={(session) => beginRenameSession(session, "sidebar")}
            startSessionLongPress={startSessionLongPress}
            cancelSessionLongPress={cancelSessionLongPress}
            forkSessionFrom={forkSessionFrom}
            updateSession={updateSession}
            archiveSession={archiveSession}
            exportSession={exportSession}
            copySession={(id) => void copySession(id)}
            onDeleteSessions={requestDeleteSessions}
            deletingSessions={deleteSessions.isPending}
            activeRunsCount={activeRuns.data?.length ?? 0}
            pendingApprovalCount={pendingApprovalQuery.data?.length ?? pendingApprovals.length}
            connection={connection}
            setTaskBoardOpen={setTaskBoardOpen}
            setKnowledgeOpen={setKnowledgeOpen}
            setSkillsOpen={setSkillsOpen}
            setScheduleOpen={setScheduleOpen}
            setRunningCenterOpen={setRunningCenterOpen}
            setApprovalOpen={setApprovalOpen}
            setProviderManager={setProviderManager}
            setSettingsOpen={(open) => {
              if (open) navigate(settingsPath());
            }}
            providersCount={providers.data?.length ?? 0}
            host={runtime.data?.host}
          />
        }
      />
      <ExtensionViews container="page.route" projectId={projectId} sessionId={sessionId} />
      <HostRegion name="shell.stage" data={{ projectId, sessionId }}>
        <main className="workspace-main relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {activeProject ? (
            <>
              <ExtensionMenu id="header/actions" context={{ projectId, sessionId }} />
              <HostRegion name="shell.header" data={{ projectId, sessionId }}>
                <WorkspaceHeader
                  agentTeam={
                    sessionId ? (
                      <LiveWorkbenchTrigger
                        open={isWideDesktop ? workbenchOpen : workbenchOverlayOpen}
                        running={runState?.status === "running"}
                        runningAgentsCount={agents.filter(isAgentAlive).length}
                        totalAgentsCount={agents.length}
                        stale={agentQuery.isError}
                        onToggle={() => {
                          if (isWideDesktop) {
                            setWorkbenchOpen((current) => !current);
                          } else {
                            setWorkbenchOverlayOpen((current) => !current);
                          }
                        }}
                      />
                    ) : null
                  }
                  host={runtime.data?.host}
                  sidebar={sidebar}
                  isMobile={isMobile}
                  setSidebar={setSidebar}
                  activeProject={activeProject}
                  activeSession={activeSession ?? undefined}
                  sessionDisplayTitle={
                    activeSession
                      ? (sessionDisplayTitles.get(activeSession.id) ?? activeSession.title)
                      : undefined
                  }
                  renamingSessionId={sessionRenameLocation === "header" ? renamingSessionId : ""}
                  setRenamingSessionId={setRenamingSessionId}
                  renameDraft={renameDraft}
                  setRenameDraft={setRenameDraft}
                  saveSessionTitle={saveSessionTitle}
                  beginRenameSession={(session) => beginRenameSession(session, "header")}
                  runState={runState}
                  selectedProvider={selectedProvider ?? undefined}
                  runtimeClientHome={
                    activeSession?.clientType === "claude-code"
                      ? runtime.data?.defaultClaudeHome
                      : runtime.data?.defaultCodexHome
                  }
                  runElapsed={runElapsed}
                  runFirstResponse={runFirstResponse}
                  runTokenLabel={runTokenLabel}
                  workspaceView={workspaceView}
                  changeWorkspaceView={changeWorkspaceView}
                  dirtyCount={dirtyCount}
                  gitCount={effectiveGitCount}
                  forkSessionFrom={forkSessionFrom}
                  reloadSession={reloadSession}
                  clearRunRecords={clearRunRecords}
                  threadGoalLocked={isThreadGoalLocked(detail.data?.threadGoal)}
                  onClearThreadGoal={() => void clearThreadGoal()}
                  updateSession={updateSession}
                  archiveSession={archiveSession}
                  exportSession={exportSession}
                  copySession={(id) => void copySession(id)}
                  onDeleteSession={(session) => requestDeleteSessions([session])}
                  deletingSessions={deleteSessions.isPending}
                  recentOpen={recentOpen}
                  onToggleRecent={() => {
                    setRecentOpen((open) => {
                      const next = !open;
                      if (next && isMobile) setSidebar(false);
                      return next;
                    });
                  }}
                  terminalProcessesSummary={terminalProcesses.data?.summary}
                  onOpenTerminalProcesses={() => setTerminalProcessesOpen(true)}
                  activeRunsCount={activeRuns.data?.length ?? 0}
                  onOpenRunningCenter={() => setRunningCenterOpen(true)}
                  onOpenMobileWorkbench={
                    sessionId ? () => setWorkbenchOverlayOpen(true) : undefined
                  }
                />
              </HostRegion>
              <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
                {workspaceView !== "terminal-chat" && (
                  <ChatPreviewProvider key={`${projectId}:${sessionId}`} project={activeProject}>
                    <div
                      className={
                        workspaceView === "chat" ? "flex min-h-0 flex-1 overflow-hidden" : "hidden"
                      }
                    >
                      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
                        <HostRegion name="chat.timeline" data={{ projectId, sessionId }}>
                          <WorkspaceTimeline
                            workspaceView={workspaceView}
                            messageHits={messageHits}
                            highlightMessageId={highlightMessageId}
                            jumpMessageHit={jumpMessageHit}
                            setMessageHits={setMessageHits}
                            events={events}
                            setHighlightMessageId={setHighlightMessageId}
                            chatScroll={chatScroll}
                            stickToBottom={stickToBottom}
                            followingLive={followingLive}
                            liveReturnNonce={liveReturnNonce}
                            hasDeferredLiveEvents={hasDeferredLiveEvents}
                            pauseLiveTimeline={pauseLiveTimeline}
                            resumeLiveTimeline={resumeLiveTimeline}
                            loadOlderMessages={loadOlderMessages}
                            loadNewerMessages={loadNewerMessages}
                            hasNewerMessages={Boolean(newerCursor)}
                            newerMessagesLoading={newerMessagesLoading}
                            hasOlderMessages={hasOlderMessages}
                            historyLoading={historyLoading}
                            historyExpanded={historyExpanded.current}
                            timelineLockId={timelineLockId}
                            onTimelineLockHandled={handleTimelineLockHandled}
                            activeSession={activeSession ?? undefined}
                            projectPath={activeProject?.realPath}
                            projectDisplayPath={activeProject?.displayPath}
                            sessionLoading={sessionLoading}
                            detailError={detail.isError}
                            refetchDetail={() => void detail.refetch()}
                            workspaceSettings={workspaceSettings}
                            providerNames={providerNames}
                            forkSessionFrom={forkSessionFrom}
                            setWorkspaceView={setWorkspaceView}
                            setOpenFileRequest={requestOpenFile}
                            setInput={setInput}
                            setAttachments={setAttachments}
                            inputRef={inputRef}
                            submitMessage={submitMessage}
                            retryMessage={retryMessage}
                            onRewind={(item) => setRewindMessageId(item.messageId ?? item.id)}
                            quoteToInput={quoteToInput}
                            copyMessageLink={copyMessageLink}
                            setCreateFile={setCreateFile}
                            setCreateFilePath={setCreateFilePath}
                            socket={socket}
                            sessionId={sessionId}
                            setSendNotice={setSendNotice}
                            setEvents={setEvents}
                            beginNewSession={beginNewSession}
                            startSessionPending={startSession.isPending}
                            recentSessions={projectSessions
                              .filter((session) => !session.archivedAt)
                              .slice(0, 12)}
                            sessionsPending={sessions.isPending}
                            onOpenSession={(id) =>
                              openWorkspace(
                                projectId,
                                id,
                                false,
                                projectSessions.find((session) => session.id === id)?.kind ===
                                  "terminal-chat"
                                  ? "terminal-chat"
                                  : "chat"
                              )
                            }
                            recentOpen={recentOpen}
                            onCloseRecent={() => setRecentOpen(false)}
                            onShowRecent={() => {
                              setRecentOpen(true);
                              if (isMobile) setSidebar(false);
                            }}
                            runState={runState}
                            connection={connection}
                            sendNotice={sendNotice}
                            saveWorkspaceSettings={saveWorkspaceSettings}
                            loadFullMessage={loadFullMessage}
                            threadGoal={detail.data?.threadGoal ?? null}
                            clearingGoal={clearingGoal}
                            onPauseThreadGoal={() => void pauseGoal()}
                            onResumeThreadGoal={() => void submitMessage("/goal resume")}
                            onClearThreadGoal={() => void clearThreadGoal()}
                            outlineItems={mergedOutlineItems}
                            onJumpOutline={(id) => void jumpToOutlineMessage(id)}
                            offloadLiveStream={Boolean(
                              sessionId && (workbenchOpen || !isWideDesktop)
                            )}
                          />
                        </HostRegion>
                        {sessionId ? (
                          <MobileLiveIsland
                            events={events}
                            runState={runState}
                            agents={agentQuery.isError ? [] : agents}
                            onOpen={(tab) => {
                              setWorkbenchTab(tab);
                              setWorkbenchOverlayOpen(true);
                            }}
                          />
                        ) : null}
                        <ExtensionMenu id="composer/toolbar" context={{ projectId, sessionId }} />
                        <OmniRegion
                          kernel={omniKernel}
                          regionId="shell.composer"
                          fallback={
                            <WorkspaceComposer
                              agents={agentQuery.isError ? [] : agents}
                              workspaceView={workspaceView}
                              activeSession={activeSession ?? undefined}
                              dragActive={dragActive}
                              setDragActive={setDragActive}
                              addAttachments={addAttachments}
                              queuedTurns={queuedTurns}
                              runState={runState}
                              editingQueueId={editingQueueId}
                              queueDraft={queueDraft}
                              setQueueDraft={setQueueDraft}
                              setEditingQueueId={setEditingQueueId}
                              updateQueuedTurn={updateQueuedTurn}
                              removeQueuedTurn={removeQueuedTurn}
                              moveQueuedTurn={moveQueuedTurn}
                              insertQueuedTurn={insertQueuedTurn}
                              restoreQueuedTurn={restoreQueuedTurn}
                              insertingQueueId={insertingQueueId}
                              selectedProvider={selectedProvider ?? undefined}
                              mentionRange={mentionRange}
                              slashOpen={slashOpen}
                              slashCommands={slashCommands}
                              commandsLoading={activeSkills.isFetching || clientResources.isFetching}
                              onSlashAction={runSlashAction}
                              input={input}
                              setInput={setInput}
                              inputRef={inputRef}
                              mentionItems={mentionItems}
                              setMentionRange={setMentionRange}
                              setMentionItems={setMentionItems}
                              setSlashOpen={setSlashOpen}
                              attachments={attachments}
                              setAttachments={setAttachments}
                              attachError={attachError}
                              preparingAttachments={preparingAttachments}
                              attachInputRef={attachInputRef}
                              projectId={projectId}
                              providerId={providerId}
                              setProviderId={chooseProvider}
                              clientType={composerClient}
                              onClientChange={chooseClient}
                              providers={providers.data?.filter(
                                (entry) => clientType(entry.kind) === composerClient
                              )}
                              connection={connection}
                              reconnectAttempt={reconnectAttempt}
                              runtimeClientHome={
                                activeSession?.clientType === "claude-code"
                                  ? runtime.data?.defaultClaudeHome
                                  : runtime.data?.defaultCodexHome
                              }
                              workspaceSettings={workspaceSettings}
                              approvalNotice={approvalNotice}
                              pendingApprovalsCount={pendingApprovals.length}
                              contextEstimate={contextEstimate}
                              activeSheet={composerSheet}
                              openPanel={setComposerSheet}
                              saveWorkspaceSettings={saveWorkspaceSettings}
                              model={model}
                              setModel={chooseModel}
                              availableModels={availableModels}
                              cancelTurn={cancelTurn}
                              blockReason={blockReason}
                              send={send}
                              sendNotice={sendNotice}
                              activeProject={activeProject}
                              enhanceNonce={enhanceNonce}
                              hasConversation={timelineHasConversation(events)}
                              continuationOpen={Boolean(continuation)}
                              promptHistory={promptHistory}
                            />
                          }
                        />
                      </div>
                      {sessionId && isWideDesktop ? (
                        <HostRegion name="shell.workbench" data={{ projectId, sessionId }}>
                          <LiveWorkbenchDesktopPanel
                            open={workbenchOpen}
                            onOpenChange={setWorkbenchOpen}
                            mode={workbenchMode}
                            onModeChange={(nextMode) => {
                              setWorkbenchMode(nextMode);
                              if (nextMode === "always") setWorkbenchOpen(true);
                              else if (nextMode === "running") {
                                setWorkbenchOpen(runState?.status === "running");
                              }
                            }}
                            width={workbenchWidth}
                            onWidthChange={setWorkbenchWidth}
                            activeTab={workbenchTab}
                            onTabChange={setWorkbenchTab}
                            projectId={projectId}
                            project={activeProject ?? undefined}
                            gitSummary={gitSummaryQuery.data ?? null}
                            outlineItems={mergedOutlineItems}
                            contextEstimate={contextEstimate}
                            events={events}
                            runState={runState}
                            clientType={activeSession?.clientType ?? composerClient}
                            runTokenLabel={runTokenLabel ?? undefined}
                            runFirstResponse={runFirstResponse ?? undefined}
                            onOpenFile={requestOpenFile}
                            onJumpToMessage={(id) => void jumpToOutlineMessage(id)}
                            onOpenGitTab={() => changeWorkspaceView("git")}
                            onOpenTerminalTab={() => changeWorkspaceView("terminal")}
                            onOpenTaskBoard={() => setTaskBoardOpen(true)}
                            onRespondApproval={respondApprovalFromWorkbench}
                            onStopRun={() => void cancelTurn()}
                            agentProps={{
                              agents,
                              liveStreams: subagentStreams,
                              sessionId,
                              providerId,
                              providerName: selectedProvider?.name ?? "",
                              client: composerClient,
                              models: availableModels,
                              mainModel: model,
                              stale: agentQuery.isError,
                              refreshing: agentQuery.isFetching,
                              onInsertPrompt: (prompt) => {
                                setInput(prompt);
                                requestAnimationFrame(() => inputRef.current?.focus());
                              },
                              onMentionAgent: (mention) => {
                                setInput((current) => {
                                  const trimmed = current.trimStart();
                                  return trimmed.startsWith(mention.trim())
                                    ? current
                                    : `${mention}${trimmed}`;
                                });
                                requestAnimationFrame(() => inputRef.current?.focus());
                              },
                              refresh: () =>
                                void qc.invalidateQueries({
                                  queryKey: ["session-agents", sessionId]
                                })
                            }}
                          />
                        </HostRegion>
                      ) : null}
                    </div>
                    {sessionId && !isWideDesktop ? (
                      <HostRegion name="shell.workbench" data={{ projectId, sessionId }}>
                        <LiveWorkbenchOverlay
                          open={workbenchOverlayOpen}
                          onOpenChange={setWorkbenchOverlayOpen}
                          isMobile={isMobile}
                          mode={workbenchMode}
                          onModeChange={setWorkbenchMode}
                          activeTab={workbenchTab}
                          onTabChange={setWorkbenchTab}
                          projectId={projectId}
                          project={activeProject ?? undefined}
                          gitSummary={gitSummaryQuery.data ?? null}
                          outlineItems={mergedOutlineItems}
                          contextEstimate={contextEstimate}
                          events={events}
                          runState={runState}
                          clientType={activeSession?.clientType ?? composerClient}
                          runTokenLabel={runTokenLabel ?? undefined}
                          runFirstResponse={runFirstResponse ?? undefined}
                          onOpenFile={requestOpenFile}
                          onJumpToMessage={(id) => void jumpToOutlineMessage(id)}
                          onOpenGitTab={() => changeWorkspaceView("git")}
                          onOpenTerminalTab={() => changeWorkspaceView("terminal")}
                          onOpenTaskBoard={() => setTaskBoardOpen(true)}
                          onRespondApproval={respondApprovalFromWorkbench}
                          onStopRun={() => void cancelTurn()}
                          agentProps={{
                            agents,
                            liveStreams: subagentStreams,
                            sessionId,
                            providerId,
                            providerName: selectedProvider?.name ?? "",
                            client: composerClient,
                            models: availableModels,
                            mainModel: model,
                            stale: agentQuery.isError,
                            refreshing: agentQuery.isFetching,
                            onInsertPrompt: (prompt) => {
                              setInput(prompt);
                              requestAnimationFrame(() => inputRef.current?.focus());
                            },
                            onMentionAgent: (mention) => {
                              setInput((current) => {
                                const trimmed = current.trimStart();
                                return trimmed.startsWith(mention.trim())
                                  ? current
                                  : `${mention}${trimmed}`;
                              });
                              requestAnimationFrame(() => inputRef.current?.focus());
                            },
                            refresh: () =>
                              void qc.invalidateQueries({ queryKey: ["session-agents", sessionId] })
                          }}
                        />
                      </HostRegion>
                    ) : null}
                  </ChatPreviewProvider>
                )}
                {activeProject && filesVisited ? (
                  <div
                    className={terminalKeepaliveClassName(
                      workspaceView === "files" || workspaceView === "git"
                    )}
                    aria-hidden={workspaceView !== "files" && workspaceView !== "git"}
                    {...(workspaceView === "files" || workspaceView === "git"
                      ? {}
                      : { inert: true })}
                  >
                    <Suspense
                      fallback={
                        <div role="status" className="grid h-full place-items-center text-sm text-muted-foreground">
                          正在加载文件与 Git…
                        </div>
                      }
                    >
                      <ProjectFilesPanel
                        key={`${activeProject.id}:${activeProject.realPath}`}
                        project={activeProject}
                        view={workspaceView === "git" ? "git" : "files"}
                        onViewChange={setWorkspaceView}
                        openFileRequest={openFileRequest}
                        onOpenFileHandled={() => setOpenFileRequest(null)}
                        editorCommand={editorCommand}
                        onCommandHandled={() => setEditorCommand(null)}
                        focusCommit={focusCommit}
                        onOpenCommit={openGitCommit}
                        onDirtyCount={setDirtyCount}
                        onGitCount={setGitCount}
                      />
                    </Suspense>
                  </div>
                ) : null}
                {activeProject && workspaceView === "terminal" && (
                  <div className="min-h-0 flex-1 overflow-hidden">
                    <Suspense
                      fallback={
                        <div className="grid h-full place-items-center text-sm text-muted-foreground">
                          <span className="flex items-center gap-2">
                            <LoaderCircle className="size-4 animate-spin" /> 正在加载终端
                          </span>
                        </div>
                      }
                    >
                      <TerminalPanel
                        key={`${activeProject.id}:${activeProject.realPath}`}
                        project={activeProject}
                        requestedTerminalId={requestedTerminalId}
                      />
                    </Suspense>
                  </div>
                )}
                {activeProject && workspaceView === "desktop" && (
                  <div className="min-h-0 flex-1 overflow-hidden">
                    <Suspense
                      fallback={
                        <div className="grid h-full place-items-center text-sm text-muted-foreground">
                          <span className="flex items-center gap-2">
                            <LoaderCircle className="size-4 animate-spin" /> 正在加载虚拟桌面
                          </span>
                        </div>
                      }
                    >
                      <DesktopPanel
                        projectId={activeProject.id}
                        defaultResolution={workspaceSettings.desktopResolution}
                      />
                    </Suspense>
                  </div>
                )}
                {activeProject && terminalChatVisited ? (
                  <div
                    className={terminalKeepaliveClassName(workspaceView === "terminal-chat")}
                    aria-hidden={workspaceView !== "terminal-chat"}
                    {...(workspaceView === "terminal-chat" ? {} : { inert: true })}
                  >
                    <Suspense
                      fallback={
                        <div className="grid h-full place-items-center text-sm text-muted-foreground">
                          <LoaderCircle className="size-4 animate-spin" />
                          正在加载终端对话
                        </div>
                      }
                    >
                      <TerminalChatPanel
                        key={`${activeProject.id}:${activeProject.realPath}`}
                        project={activeProject}
                        sessionId={sessionId}
                        active={workspaceView === "terminal-chat"}
                        onOpenSession={(nextSessionId) =>
                          openWorkspace(projectId, nextSessionId, false, "terminal-chat")
                        }
                        onDeleteSession={(session) => requestDeleteSessions([session])}
                        deletingSessions={deleteSessions.isPending}
                      />
                    </Suspense>
                  </div>
                ) : null}
                <RecentSessionsOverlay
                  open={recentOpen}
                  activeSessionId={sessionId || undefined}
                  sort={sessionSort}
                  onSort={setSessionSort}
                  onClose={() => setRecentOpen(false)}
                  onOpen={(nextProjectId, nextSessionId, kind) => {
                    setRecentOpen(false);
                    openWorkspace(
                      nextProjectId,
                      nextSessionId,
                      false,
                      kind === "terminal-chat" ? "terminal-chat" : "chat"
                    );
                    if (isMobile) setSidebar(false);
                  }}
                />
              </div>
            </>
          ) : (
            <>
              {activeLayoutMode !== "topbar" ? (
                <header className="workspace-header flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/55 px-3 sm:px-6">
                  <div className="flex min-w-0 items-center gap-2">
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
                    <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                      <span
                        className="size-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: "var(--live-accent)" }}
                        aria-hidden="true"
                      />
                      <span className="truncate whitespace-nowrap">OMNI</span>
                      <span className="hidden whitespace-nowrap text-muted-foreground/60 sm:inline">
                        / {getUiThemeMeta(uiTheme).enName.toUpperCase()}
                      </span>
                    </span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <HostResourceStatus
                      host={runtime.data?.host}
                      className="inline-flex h-7 rounded-full border border-border/70 bg-muted/45 px-2.5"
                    />
                    <TerminalProcessesButton
                      summary={terminalProcesses.data?.summary}
                      onClick={() => setTerminalProcessesOpen(true)}
                    />
                    <ThemeSceneAction />
                    <ThemeSwitch />
                    <HeaderPluginTools />
                  </div>
                </header>
              ) : null}
              {projectId && projects.isPending ? (
                <div
                  className="flex min-h-0 flex-1 items-center justify-center gap-2 text-sm text-muted-foreground"
                  role="status"
                >
                  <LoaderCircle className="size-4 animate-spin" /> 正在读取工程
                </div>
              ) : (
                <HostRegion name="stage.home" data={{ projectId, sessionId }}>
                  <WorkspaceHome
                    projects={projectList}
                    projectsPending={projects.isPending}
                    host={runtime.data?.host}
                    activeRunsCount={activeRuns.data?.length ?? 0}
                    providersCount={providers.data?.length ?? 0}
                    onOpenPalette={() => setPaletteOpen(true)}
                    onOpenRunningCenter={() => setRunningCenterOpen(true)}
                    onOpenProviders={() => setProviderManager(true)}
                    onOpenDesktop={() => navigate(desktopPath())}
                    onOpenSettings={() => navigate(settingsPath())}
                    onNewSession={beginNewSession}
                    onNewProject={() => setNewProject(true)}
                    onOpenProject={(id) => {
                      openWorkspace(id, "", false, "chat");
                      if (isMobile) setSidebar(false);
                    }}
                    onOpenSession={(session) => {
                      openWorkspace(
                        session.projectId,
                        session.sessionId,
                        false,
                        session.kind === "terminal-chat" ? "terminal-chat" : "chat"
                      );
                      if (isMobile) setSidebar(false);
                    }}
                  />
                </HostRegion>
              )}
            </>
          )}
          {resolvedLayout.statusbarMode !== "hide" ? (
            <div
              className={`workspace-statusbar shrink-0 ${resolvedLayout.statusbarMode === "auto" ? "hidden md:block" : "block"}`}
              data-statusbar-mode={resolvedLayout.statusbarMode}
            >
              <HostRegion name="shell.statusbar">
                {activeLayoutMode === "command-split" ? (
                  <CommandStatusBar
                    host={runtime.data?.host}
                    activeRunsCount={activeRuns.data?.length ?? 0}
                    projectName={activeProject?.name}
                    onOpenPalette={() => setPaletteOpen(true)}
                    onOpenRunningCenter={() => setRunningCenterOpen(true)}
                    onOpenDesktop={() => navigate(desktopPath())}
                    onNewProject={() => setNewProject(true)}
                    onOpenSettings={() => navigate(settingsPath())}
                  />
                ) : null}
                <PluginStatusBar />
              </HostRegion>
            </div>
          ) : null}
        </main>
      </HostRegion>
      {activeLayoutMode === "dock" ? (
        <HostRegion name="shell.activitybar" data={{ projectId, sessionId }}>
          <FloatingOsDock
            hasActiveProject={Boolean(activeProject)}
            sidebarOpen={sidebar}
            activeRunsCount={activeRuns.data?.length ?? 0}
            onGoHome={() => {
              setSidebar(false);
              navigate(workspacePath());
            }}
            onToggleDrawer={() => setSidebar((open) => !open)}
            onOpenPalette={() => setPaletteOpen(true)}
            onNewProject={() => setNewProject(true)}
            onOpenRunningCenter={() => setRunningCenterOpen(true)}
            onOpenDesktop={() => navigate(desktopPath())}
            onOpenProviders={() => setProviderManager(true)}
            onOpenSettings={() => navigate(settingsPath())}
          />
        </HostRegion>
      ) : null}
      {sessionDeletion ? (
        <DeleteSessionsDialog
          sessions={sessionDeletion.sessions}
          busy={deleteSessions.isPending}
          onCancel={() => setSessionDeletion(null)}
          onConfirm={(purgeSource) => {
            if (deleteSessions.isPending) return;
            deleteSessions.mutate(
              { ids: sessionDeletion.sessions.map((session) => session.id), purgeSource },
              {
                onSuccess: () => {
                  setSessionDeletion(null);
                  sessionDeletion.onSuccess?.();
                }
              }
            );
          }}
        />
      ) : null}
      {rewindMessageId ? (
        <RewindSessionDialog
          key={rewindMessageId}
          sessionId={sessionId}
          messageId={rewindMessageId}
          nativeHistory={activeSession?.clientType === "codex" && Boolean(activeSession.threadId)}
          currentBlocked={
            runState?.status === "running" ||
            activeSession?.status === "running" ||
            queuedTurns.length > 0
          }
          busy={rewinding}
          onCancel={() => setRewindMessageId("")}
          onConfirm={(mode, boundary) => void rewindSession(mode, boundary)}
        />
      ) : null}
      <NewSessionDialog
        key={projectId}
        projects={projectList}
        initialProjectId={projectId}
        defaultProjectPath={runtime.data?.defaultProjectPath}
        initialClient={composerClient}
        open={newSessionOpen}
        onOpenChange={setNewSessionOpen}
        providers={providers.data ?? []}
        providerNames={providerNames}
        busy={startSession.isPending}
        onConfirm={(selection) => startSession.mutate(selection)}
      />
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        projectId={projectId || undefined}
        onRun={runPaletteAction}
      />
      <Dialog open={Boolean(createFile)} onOpenChange={(open) => !open && setCreateFile(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>在项目中创建文件</DialogTitle>
            <DialogDescription>把代码块保存为工程文件并在编辑器中打开。</DialogDescription>
          </DialogHeader>
          <Input
            value={createFilePath}
            onChange={(event) => setCreateFilePath(event.target.value)}
            placeholder="src/snippet.ts"
            aria-label="文件路径"
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateFile(null)}>
              取消
            </Button>
            <Button type="button" onClick={() => void createFileFromSnippet()}>
              创建并打开
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <RunningCenterDialog
        open={runningCenterOpen}
        onOpenChange={setRunningCenterOpen}
        onOpenSession={(nextProjectId, nextSessionId) => {
          openWorkspace(nextProjectId, nextSessionId, false, "chat");
          if (isMobile) setSidebar(false);
        }}
      />
      <TerminalProcessesDialog
        open={terminalProcessesOpen}
        onOpenChange={setTerminalProcessesOpen}
        onOpenTerminal={(item) => {
          if (item.kind === "terminal-chat" && item.sessionId) {
            openWorkspace(item.projectId, item.sessionId, false, "terminal-chat");
          } else {
            setRequestedTerminalId(item.id);
            openWorkspace(item.projectId, "", false, "terminal");
          }
          if (isMobile) setSidebar(false);
        }}
      />
      <ChangeProjectPathDialog
        project={pathProject}
        open={Boolean(pathProject)}
        onOpenChange={(open) => {
          if (!open) setPathProject(null);
        }}
        onSave={async (path) => {
          if (!pathProject) return;
          await updateProject.mutateAsync({ id: pathProject.id, changes: { path } });
        }}
      />
      <NewProjectDialog
        open={newProject}
        onOpenChange={setNewProject}
        providers={providers.data ?? []}
        onCreate={async (body) => {
          const p = await api<Project>("/api/projects", {
            method: "POST",
            body: JSON.stringify(body)
          });
          await qc.invalidateQueries({ queryKey: ["projects"] });
          openWorkspace(p.id, "", false, "chat");
        }}
      />
      <ProviderDialog
        initialClient={composerClient}
        open={providerManager}
        onOpenChange={setProviderManager}
        providers={providers.data ?? []}
        onSelect={chooseProvider}
        onDelete={async (id) => {
          const result = await api<{ ok: boolean }>(`/api/providers/${id}`, { method: "DELETE" });
          if (!result.ok) throw new Error("Provider 不存在或已删除");
          qc.setQueryData<Provider[]>(["providers"], (current) =>
            (current ?? []).filter((provider) => provider.id !== id)
          );
          const remaining = await qc.fetchQuery({
            queryKey: ["providers"],
            queryFn: () => api<Provider[]>("/api/providers")
          });
          if (providerId === id) selectProvider(remaining[0]?.id ?? "");
          await qc.invalidateQueries({ queryKey: ["projects"] });
        }}
        onSave={async (body) => {
          const result = await api<Provider>(
            body.id ? `/api/providers/${body.id}` : "/api/providers",
            {
              method: body.id ? "PUT" : "POST",
              body: JSON.stringify(body)
            }
          );
          if (result.isDefault) persistComposerProviderId(result.id);
          await qc.invalidateQueries({ queryKey: ["providers"] });
          return result;
        }}
        onRefresh={async () => {
          await qc.invalidateQueries({ queryKey: ["providers"] });
        }}
      />
      <TaskBoardDialog
        open={taskBoardOpen}
        onOpenChange={setTaskBoardOpen}
        projectId={projectId}
        sessionId={sessionId}
        planText={lastAssistantText}
        onOpenSession={(id) => openWorkspace(projectId, id, false, "chat")}
      />
      <ProjectKnowledgeDialog
        open={knowledgeOpen}
        onOpenChange={setKnowledgeOpen}
        projectId={projectId}
      />
      <SkillsMcpDialog
        open={skillsOpen}
        onOpenChange={setSkillsOpen}
        projectId={projectId}
        providers={providers.data ?? []}
      />
      <ScheduleDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        projectId={projectId}
        sessionId={sessionId}
      />
      <ApprovalAuditDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        projectId={projectId || undefined}
        sessionId={sessionId || undefined}
        onOpenSession={(nextProjectId, nextSessionId) => {
          openWorkspace(nextProjectId, nextSessionId, false, "chat");
          if (isMobile) setSidebar(false);
        }}
      />
      <Dialog
        open={Boolean(exportOptions)}
        onOpenChange={(open) => !open && setExportOptions(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>导出对话</DialogTitle>
            <DialogDescription>选择要包含的内容范围后下载。</DialogDescription>
          </DialogHeader>
          {exportOptions && (
            <div className="space-y-3 text-sm">
              <label className="flex items-center justify-between gap-3">
                包含推理
                <Switch
                  checked={exportOptions.reasoning}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, reasoning: checked })
                  }
                />
              </label>
              <label className="flex items-center justify-between gap-3">
                包含工具输出和文件变更
                <Switch
                  checked={exportOptions.tools}
                  onCheckedChange={(checked) =>
                    setExportOptions({ ...exportOptions, tools: checked })
                  }
                />
              </label>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setExportOptions(null)}>
              取消
            </Button>
            <Button
              type="button"
              onClick={() => {
                if (!exportOptions) return;
                exportSession(exportOptions.id, exportOptions.format, {
                  reasoning: exportOptions.reasoning,
                  tools: exportOptions.tools
                });
                setExportOptions(null);
              }}
            >
              下载
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <FirstTurnModelDialog
        open={firstTurnPrompt?.sessionId === sessionId}
        kind={firstTurnPrompt?.kind ?? null}
        providers={(providers.data ?? []).filter(
          (entry) => clientType(entry.kind) === composerClient
        )}
        providerId={firstTurnPrompt?.providerId || providerId}
        model={firstTurnPrompt?.model || model}
        busy={sending}
        onOpenChange={(open) => {
          if (open) return;
          pendingContinuationSend.current = null;
          if (firstTurnPrompt?.overrideText && !input.trim())
            setInput(firstTurnPrompt.overrideText);
          setFirstTurnPrompt(null);
        }}
        onConfirm={(nextProviderId, nextModel) => {
          const request = firstTurnPrompt;
          if (!request || request.sessionId !== sessionId) return;
          pendingContinuationSend.current = null;
          rememberConfirmedFirstTurn(request.sessionId, confirmedFirstTurns.current);
          selectProvider(nextProviderId, nextModel);
          persistComposerModel(nextProviderId, nextModel);
          setFirstTurnPrompt(null);
          void submitMessage(request.overrideText, request.retryAttachments, {
            skipPrompt: true,
            providerId: nextProviderId,
            model: nextModel
          });
        }}
      />
      <ProviderContinuationDialog
        open={Boolean(continuation)}
        onOpenChange={(open) => {
          if (!open && !switchingProvider) {
            setContinuation(null);
            pendingProviderSend.current = null;
          }
        }}
        source={activeSession}
        target={continuation}
        busy={switchingProvider}
        onConfirm={async (mode) => {
          if (!activeSession || !continuation || switchingProvider) return;
          setSwitchingProvider(true);
          try {
            if (mode === "same-session") {
              const target = continuation;
              const pending = pendingProviderSend.current;
              await applyCurrentProvider(target);
              setContinuation(null);
              pendingProviderSend.current = null;
              if (pending)
                await submitMessage(pending.text, pending.attachments, {
                  skipPrompt: true,
                  providerId: target.id,
                  model: pending.model
                });
            } else {
              const target = await api<Session>(`/api/sessions/${activeSession.id}/continue`, {
                method: "POST",
                body: JSON.stringify({ providerId: continuation.id })
              });
              const pending = pendingProviderSend.current;
              continuedDraft.current = {
                sessionId: target.id,
                value: {
                  text: pending?.text ?? input,
                  attachments: pending?.text != null ? [] : attachments
                }
              };
              pendingContinuationSend.current = pending
                ? {
                    sessionId: target.id,
                    message: pending.text ?? null,
                    retryAttachments: pending.attachments,
                    providerId: continuation.id
                  }
                : null;
              await qc.invalidateQueries({ queryKey: ["sessions", projectId] });
              openWorkspace(target.projectId || projectId, target.id, false, "chat");
              setContinuation(null);
              pendingProviderSend.current = null;
            }
          } catch (error) {
            setSendNotice(error instanceof Error ? error.message : "切换供应商失败");
          } finally {
            setSwitchingProvider(false);
          }
        }}
      />
    </div>
  );
  return (
    <MobilePluginTools
      isMobile={isMobile}
      projectId={projectId || null}
      sessionId={sessionId || null}
    >
      {workspace}
    </MobilePluginTools>
  );
}
