import { useOmniKernel } from "@/kernel/PluginHostProvider";
import { HostRegion, ExtensionMenu } from "@/kernel/extensions";
import type { ApprovalResponse } from "@codex-omni/protocol";
import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
  type RefObject
} from "react";
import {
  ArrowDown,
  ArrowUpRight,
  Bug,
  ChevronRight,
  CircleAlert,
  Clock3,
  Compass,
  History,
  LoaderCircle,
  MessageSquarePlus,
  Pin,
  ShieldCheck,
  TestTube2
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AuroraGridBackdrop,
  KOKONUT_EASE,
  MagneticPull,
  SplitTextReveal,
  SpotlightCard
} from "@/components/ui/motion-primitives";
import { SessionIcon } from "@/components/SessionIcon";
import { useTheme } from "@/context/theme-provider";
import { resolveEmptyProjectSurface, resolveEmptySessionSurface } from "@/themes/surface-registry";
import {
  liveFollowActionFromScroll,
  shouldPauseLiveFollowFromKey,
  shouldPauseLiveFollowFromPointer,
  shouldPauseLiveFollowFromWheel
} from "@/lib/live-follow";
import { formatCompactDateTime, isScrolledToBottom } from "@/lib/utils";
import type { ThreadGoal } from "@/lib/thread-goal";
import type { Session, SessionOutlineItem, TimelineItem } from "@/types";
import { EventCard } from "./EventCard";
import { ThreadGoalBanner } from "./ThreadGoalBanner";
import { VirtualTimeline } from "./VirtualTimeline";
import { TimelineErrorBoundary } from "./TimelineErrorBoundary";
import { TimelineOutlinePanel, TimelineOutlineToggle, useTimelineOutline } from "./TimelineOutline";
import { RunStatusBubble } from "./WorkspaceStatus";
import type { ConnectionState, RunState } from "./workspace-model";
import type { ComposerAttachment } from "./composer-attachments";
import { snippetFileName } from "./markdown-refs";
import type { WorkspaceSettings } from "./SettingsDialog";
import {
  displayTimelineEvents,
  isTimelineView,
  TIMELINE_VIEW_OPTIONS,
  type TimelineView
} from "@/lib/timeline";

const QUICK_START_PROMPTS = [
  {
    icon: Compass,
    title: "梳理工程架构",
    description: "概览目录结构、核心入口与模块边界",
    prompt: "请先梳理当前工程的目录结构、核心启动入口和主要模块职责，用清晰的结构总结。"
  },
  {
    icon: Bug,
    title: "排查定位问题",
    description: "结合日志与代码链路定位根因并修复",
    prompt: "帮我排查下面这个问题，先定位根因再给出最小可验证的修复方案："
  },
  {
    icon: ShieldCheck,
    title: "审查近期改动",
    description: "检查 Git 变更中的边界风险与改进建议",
    prompt: "请查看当前 Git 工作区和最近提交的改动，按严重程度列出潜在 Bug、边界遗漏和可优化点。"
  },
  {
    icon: TestTube2,
    title: "补齐自动化测试",
    description: "覆盖关键路径与异常分支并运行验证",
    prompt: "请检查当前工程的测试覆盖情况，为核心逻辑补充关键边界测试用例并运行验证。"
  }
];

function useAutoHide(timeoutMs = 1800) {
  const [visible, setVisible] = useState(true);
  const pinnedRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearTimer = () => {
    if (!timerRef.current) return;
    clearTimeout(timerRef.current);
    timerRef.current = null;
  };
  const reveal = useCallback(() => {
    setVisible(true);
    clearTimer();
    if (pinnedRef.current) return;
    timerRef.current = setTimeout(() => setVisible(false), timeoutMs);
  }, [timeoutMs]);
  const pin = useCallback(() => {
    pinnedRef.current = true;
    clearTimer();
    setVisible(true);
  }, []);
  const unpin = useCallback(() => {
    pinnedRef.current = false;
    reveal();
  }, [reveal]);
  useEffect(() => {
    reveal();
    return clearTimer;
  }, [reveal]);
  return { visible, reveal, pin, unpin };
}

export function WorkspaceTimeline({
  workspaceView,
  messageHits,
  highlightMessageId,
  jumpMessageHit,
  setMessageHits,
  events,
  chatScroll,
  stickToBottom,
  followingLive,
  liveReturnNonce = 0,
  hasDeferredLiveEvents,
  pauseLiveTimeline,
  resumeLiveTimeline,
  loadOlderMessages,
  loadNewerMessages,
  hasNewerMessages,
  newerMessagesLoading,
  hasOlderMessages,
  historyLoading,
  historyExpanded,
  timelineLockId,
  onTimelineLockHandled,
  activeSession,
  projectPath,
  projectDisplayPath,
  sessionLoading,
  detailError,
  refetchDetail,
  workspaceSettings,
  providerNames,
  forkSessionFrom,
  onRewind,
  setOpenFileRequest,
  setInput,
  setAttachments,
  inputRef,
  submitMessage,
  retryMessage,
  quoteToInput,
  copyMessageLink,
  setCreateFile,
  setCreateFilePath,
  socket,
  sessionId,
  setSendNotice,
  setEvents,
  beginNewSession,
  startSessionPending,
  recentSessions,
  sessionsPending,
  onOpenSession,
  recentOpen = false,
  onCloseRecent,
  onShowRecent,
  runState,
  connection,
  sendNotice,
  saveWorkspaceSettings,
  loadFullMessage,
  threadGoal,
  clearingGoal,
  onPauseThreadGoal,
  onResumeThreadGoal,
  onClearThreadGoal,
  outlineItems,
  onJumpOutline,
  offloadLiveStream = false
}: {
  workspaceView: "chat" | "files" | "git" | "terminal" | "terminal-chat" | "desktop";
  messageHits: Array<{ projectId: string; sessionId: string; messageId: string }>;
  highlightMessageId: string;
  jumpMessageHit: (offset: number) => void;
  setMessageHits: Dispatch<
    SetStateAction<Array<{ projectId: string; sessionId: string; messageId: string }>>
  >;
  events: TimelineItem[];
  setHighlightMessageId: (id: string) => void;
  chatScroll: RefObject<HTMLElement | null>;
  stickToBottom: { current: boolean };
  followingLive: boolean;
  liveReturnNonce?: number | undefined;
  hasDeferredLiveEvents: boolean;
  pauseLiveTimeline: () => void;
  resumeLiveTimeline: () => void;
  loadOlderMessages: () => void;
  loadNewerMessages: () => void;
  hasNewerMessages: boolean;
  newerMessagesLoading: boolean;
  hasOlderMessages: boolean;
  historyLoading: boolean;
  historyExpanded: boolean;
  timelineLockId?: string | undefined;
  onTimelineLockHandled?: (() => void) | undefined;
  activeSession: Session | undefined;
  projectPath?: string | undefined;
  projectDisplayPath?: string | undefined;
  sessionLoading: boolean;
  detailError: boolean;
  refetchDetail: () => void;
  workspaceSettings: WorkspaceSettings;
  providerNames: Map<string, string>;
  forkSessionFrom: (messageId?: string, sourceId?: string) => void;
  onRewind: (item: TimelineItem) => void;
  setWorkspaceView: (view: "chat" | "files" | "git" | "terminal" | "terminal-chat") => void;
  setOpenFileRequest: (path: string, line: number | null) => void;
  setInput: Dispatch<SetStateAction<string>>;
  setAttachments: Dispatch<SetStateAction<ComposerAttachment[]>>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  submitMessage: (text?: string) => void;
  retryMessage: (item: TimelineItem) => void;
  quoteToInput: (text: string) => void;
  copyMessageLink: (id: string) => void;
  setCreateFile: (value: { content: string; language: string } | null) => void;
  setCreateFilePath: (value: string) => void;
  socket: { current: WebSocket | null };
  sessionId: string;
  setSendNotice: (value: string) => void;
  setEvents: Dispatch<SetStateAction<TimelineItem[]>>;
  beginNewSession: () => void;
  startSessionPending: boolean;
  recentSessions: Session[];
  sessionsPending: boolean;
  onOpenSession: (sessionId: string) => void;
  recentOpen?: boolean;
  onCloseRecent?: () => void;
  onShowRecent?: () => void;
  runState: RunState | null;
  connection: ConnectionState;
  sendNotice: string;
  saveWorkspaceSettings: (settings: WorkspaceSettings) => Promise<void>;
  loadFullMessage: (item: TimelineItem) => void;
  threadGoal?: ThreadGoal | null;
  clearingGoal?: boolean;
  onPauseThreadGoal?: (() => void) | undefined;
  onResumeThreadGoal?: (() => void) | undefined;
  onClearThreadGoal?: () => void;
  outlineItems: SessionOutlineItem[];
  onJumpOutline: (id: string) => void;
  offloadLiveStream?: boolean | undefined;
}) {
  const { resolvedLayout } = useTheme();
  const ThemedEmptyProjectStage = resolveEmptyProjectSurface(resolvedLayout.emptyStageStyle);
  const ThemedEmptySessionStage = resolveEmptySessionSurface(resolvedLayout.emptyStageStyle);
  const detail = { isError: detailError, refetch: refetchDetail };
  const timelineView: TimelineView = isTimelineView(workspaceSettings.timelineView)
    ? workspaceSettings.timelineView
    : "folded";
  // A project route has no active session. Ignore the previous session's
  // events during the route transition so they cannot mask the recent list.
  const displayEvents = useMemo(
    () => (sessionId ? displayTimelineEvents(events, timelineView) : []),
    [events, sessionId, timelineView]
  );
  const showReasoning = timelineView !== "folded" || workspaceSettings.showReasoning;
  const timelineItems = useMemo(
    () =>
      displayEvents.filter((item) => {
        if (item.kind !== "reasoning") return true;
        return showReasoning && Boolean(item.text?.trim());
      }),
    [displayEvents, showReasoning]
  );
  const liveActivity = useMemo<"thinking" | "responding" | "working" | "waiting">(() => {
    if (runState?.status !== "running") return "waiting";
    for (let index = events.length - 1; index >= 0; index -= 1) {
      const entry = events[index]!;
      if (entry.kind === "user") break;
      if (entry.streaming && entry.kind === "reasoning") return "thinking";
      if (entry.streaming && entry.kind === "assistant" && entry.text?.trim()) return "responding";
      if (entry.streaming && entry.kind === "tool") return "working";
    }
    return runState.firstResponseAt ? "working" : "waiting";
  }, [events, runState?.firstResponseAt, runState?.status]);
  const latestSession = recentSessions[0];
  const viewToggle = useAutoHide();
  const outline = useTimelineOutline(outlineItems);
  useEffect(() => {
    if (!recentOpen) return;
    outline.setOutlineOpen(false);
  }, [recentOpen]);
  const pointerScroll = useRef<{
    id: number;
    clientY: number;
    scrollTop: number;
  } | null>(null);
  const touchScroll = useRef<{ clientY: number; scrollTop: number } | null>(null);
  const lastScrollTop = useRef(0);
  useEffect(() => {
    pointerScroll.current = null;
    touchScroll.current = null;
    lastScrollTop.current = 0;
  }, [sessionId]);
  const syncLastScrollTop = useCallback((scrollTop: number) => {
    lastScrollTop.current = scrollTop;
  }, []);
  useEffect(() => {
    // A page containing only hidden run records may not grow the list or emit
    // another scroll event. Keep paging while the viewport is still at its edge.
    const container = chatScroll.current;
    if (
      workspaceView !== "chat" ||
      followingLive ||
      !hasNewerMessages ||
      historyLoading ||
      newerMessagesLoading ||
      timelineLockId ||
      !container
    )
      return;
    if (container.scrollHeight - container.scrollTop - container.clientHeight < 200)
      loadNewerMessages();
  }, [
    chatScroll,
    followingLive,
    hasNewerMessages,
    historyLoading,
    loadNewerMessages,
    newerMessagesLoading,
    timelineItems,
    timelineLockId,
    workspaceView
  ]);
  const onOpenFile = useCallback(
    (path: string, line: number | null) => {
      setOpenFileRequest(path, line);
    },
    [setOpenFileRequest]
  );
  const onCreateFile = useCallback(
    (content: string, language: string) => {
      setCreateFile({ content, language });
      setCreateFilePath(snippetFileName(language));
    },
    [setCreateFile, setCreateFilePath]
  );
  const onReply = useCallback((text: string) => void submitMessage(text), [submitMessage]);
  const onOpenThread = useCallback(
    (threadId: string) => {
      const match = recentSessions.find((session) => session.threadId === threadId);
      if (!match) return false;
      onOpenSession(match.id);
      return true;
    },
    [onOpenSession, recentSessions]
  );
  const omniKernel = useOmniKernel();
  const onApproval = useCallback(
    (
      requestId: string,
      decision: "accept" | "acceptForSession" | "decline",
      response?: Omit<ApprovalResponse, "decision">
    ) => {
      if (socket.current?.readyState !== WebSocket.OPEN) {
        setSendNotice("连接已断开，恢复连接后再提交确认");
        return;
      }
      void (omniKernel?.hooks
        .runAround(
          "approval:respond",
          { sessionId, requestId, decision, response },
          async (args) => {
            socket.current?.send(
              JSON.stringify({
                type: "approval.respond",
                sessionId: args.sessionId,
                requestId: args.requestId,
                ...args.response,
                decision: args.decision
              })
            );
            setEvents((current) =>
              current.map((event) =>
                event.id === "approval-" + requestId
                  ? {
                      ...event,
                      kind: "approval" as const,
                      text:
                        decision === "decline"
                          ? "已拒绝该命令"
                          : decision === "acceptForSession"
                            ? "已允许本会话后续命令"
                            : "已允许本次命令",
                      data: {
                        ...event.data,
                        ...response,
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
    [sessionId, setEvents, setSendNotice, socket, omniKernel]
  );
  return (
    <div
      className={`chat-pane relative min-h-0 min-w-0 flex-1 overflow-hidden overscroll-none ${workspaceView === "chat" ? "" : "hidden"}`}
    >
      {messageHits.length > 1 ? (
        <div className="message-hit-bar">
          <span>
            消息{" "}
            {Math.max(1, messageHits.findIndex((hit) => hit.messageId === highlightMessageId) + 1)}/
            {messageHits.length}
          </span>
          <button
            type="button"
            className="rounded-md px-1.5 py-0.5 hover:bg-muted"
            onClick={() => jumpMessageHit(-1)}
          >
            上一条
          </button>
          <button
            type="button"
            className="rounded-md px-1.5 py-0.5 hover:bg-muted"
            onClick={() => jumpMessageHit(1)}
          >
            下一条
          </button>
          <button
            type="button"
            className="rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted"
            onClick={() => setMessageHits([])}
          >
            关闭
          </button>
        </div>
      ) : null}
      {sessionId || outline.hasItems ? (
        <div className="timeline-chrome">
          {sessionId ? (
            <div
              className={`timeline-view-float${viewToggle.visible ? " is-visible" : ""}`}
              onPointerEnter={viewToggle.pin}
              onPointerLeave={viewToggle.unpin}
            >
              <div className="timeline-view-toggle" role="group" aria-label="时间线显示">
                {TIMELINE_VIEW_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    className={timelineView === option.value ? "is-active" : undefined}
                    aria-pressed={timelineView === option.value}
                    title={option.hint}
                    onClick={() => {
                      if (option.value === timelineView) return;
                      void saveWorkspaceSettings({
                        ...workspaceSettings,
                        timelineView: option.value
                      });
                    }}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {outline.hasItems ? (
            <TimelineOutlineToggle
              open={outline.open}
              onToggle={() => {
                const next = !outline.open;
                outline.setOutlineOpen(next);
                if (next) onCloseRecent?.();
              }}
            />
          ) : null}
        </div>
      ) : null}
      <TimelineOutlinePanel
        open={outline.open}
        items={outlineItems}
        activeId={highlightMessageId}
        onJump={(id) => outline.jump(id, onJumpOutline)}
        onClose={() => outline.setOutlineOpen(false)}
      />
      {threadGoal && threadGoal.status !== "complete" && onClearThreadGoal ? (
        <ThreadGoalBanner
          goal={threadGoal}
          busy={Boolean(clearingGoal)}
          disabled={runState?.status === "running"}
          onPause={onPauseThreadGoal}
          onResume={onResumeThreadGoal}
          onClear={onClearThreadGoal}
          onFork={() => {
            void forkSessionFrom();
          }}
        />
      ) : null}
      <AnimatePresence>
        {sessionId && !followingLive ? (
          <motion.div
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            transition={{ duration: 0.18, ease: KOKONUT_EASE }}
            className="absolute bottom-4 left-1/2 z-20 -translate-x-1/2"
          >
            <Button
              type="button"
              variant="outline"
              className="omni-glass-surface h-8 rounded-full px-3 text-xs font-medium transition-transform hover:-translate-y-0.5 active:scale-[0.98]"
              onPointerDown={(event) => event.stopPropagation()}
              onTouchStart={(event) => event.stopPropagation()}
              onClick={resumeLiveTimeline}
            >
              {hasDeferredLiveEvents ? (
                <span
                  aria-hidden="true"
                  className="omni-pulse-dot size-1.5 rounded-full bg-emerald-500 text-emerald-500"
                />
              ) : null}
              <ArrowDown className="size-3.5 text-primary" />
              {hasDeferredLiveEvents ? "有新消息" : "返回最新"}
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
      {sessionLoading && (
        <div
          className="timeline-loading-overlay absolute inset-0 z-10 overflow-hidden bg-background/88 px-3 py-5 backdrop-blur-[1px] sm:px-5 lg:px-8"
          role="status"
          aria-label="正在加载对话"
        >
          <div className="chat-content-width mx-auto flex flex-col gap-5">
            <div className="ml-auto flex w-[78%] max-w-md flex-col gap-2 rounded-2xl border border-border/60 bg-muted/45 p-4">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3 w-12" />
              </div>
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-4/5" />
            </div>
            <div className="flex flex-col gap-2.5 px-1">
              <div className="flex items-center gap-2">
                <Skeleton className="size-5 rounded-md" />
                <Skeleton className="h-3.5 w-24" />
              </div>
              <div className="ml-2 flex flex-col gap-2 border-l-2 border-border/70 pl-3">
                <Skeleton className="h-3 w-52" />
                <Skeleton className="h-3 w-40" />
              </div>
              <Skeleton className="h-3.5 w-[92%]" />
              <Skeleton className="h-3.5 w-[84%]" />
              <Skeleton className="h-3.5 w-[60%]" />
            </div>
            <div className="ml-auto flex w-[62%] max-w-sm flex-col gap-2 rounded-2xl border border-border/60 bg-muted/45 p-4">
              <Skeleton className="h-3.5 w-full" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          </div>
        </div>
      )}
      {detail.isError && !sessionLoading && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-background/80 backdrop-blur-[2px]">
          <div className="flex max-w-sm flex-col items-center gap-3 rounded-2xl border border-border bg-card px-5 py-4 text-center shadow-lg">
            <CircleAlert className="size-5 text-red-500" />
            <div>
              <p className="text-sm font-medium text-foreground">对话加载失败</p>
              <p className="mt-0.5 text-xs text-muted-foreground">请检查网络后重试</p>
            </div>
            <Button size="sm" variant="outline" onClick={() => void detail.refetch()}>
              重新加载
            </Button>
          </div>
        </div>
      )}
      <section
        ref={chatScroll}
        onWheel={(event) => {
          // Mark the gesture before the browser emits its scroll event. This
          // prevents a same-frame message/run update from snapping the first
          // upward wheel tick back to the bottom.
          if (shouldPauseLiveFollowFromWheel(event.deltaY)) pauseLiveTimeline();
          viewToggle.reveal();
        }}
        onPointerDown={(event) => {
          viewToggle.reveal();
          pointerScroll.current = {
            id: event.pointerId,
            clientY: event.clientY,
            scrollTop: chatScroll.current?.scrollTop ?? 0
          };
        }}
        onPointerMove={(event) => {
          viewToggle.reveal();
          const gesture = pointerScroll.current;
          if (!gesture || gesture.id !== event.pointerId) return;
          const currentTop = chatScroll.current?.scrollTop ?? gesture.scrollTop;
          if (
            shouldPauseLiveFollowFromPointer({
              clientY: event.clientY,
              startClientY: gesture.clientY,
              scrollTop: currentTop,
              startScrollTop: gesture.scrollTop
            })
          ) {
            pauseLiveTimeline();
          }
        }}
        onPointerUp={() => {
          pointerScroll.current = null;
        }}
        onPointerCancel={() => {
          pointerScroll.current = null;
        }}
        onTouchStart={(event) => {
          const touch = event.touches[0];
          if (!touch) return;
          touchScroll.current = {
            clientY: touch.clientY,
            scrollTop: chatScroll.current?.scrollTop ?? 0
          };
        }}
        onTouchMove={(event) => {
          // Native touch scrolling cancels pointer events on mobile browsers.
          // Keep touch intent independently so live follow is released before
          // the virtual list can pin the first upward swipe back to the tail.
          const gesture = touchScroll.current;
          const touch = event.touches[0];
          if (!gesture || !touch) return;
          if (
            shouldPauseLiveFollowFromPointer({
              clientY: touch.clientY,
              startClientY: gesture.clientY,
              scrollTop: chatScroll.current?.scrollTop ?? gesture.scrollTop,
              startScrollTop: gesture.scrollTop
            })
          )
            pauseLiveTimeline();
        }}
        onTouchEnd={() => {
          touchScroll.current = null;
        }}
        onTouchCancel={() => {
          touchScroll.current = null;
        }}
        onKeyDownCapture={(event) => {
          if (shouldPauseLiveFollowFromKey(event.key)) pauseLiveTimeline();
        }}
        onScroll={() => {
          const container = chatScroll.current;
          if (!container) return;
          // A mouse-wheel tick in Chrome can move less than 96px.  Treating
          // that whole range as "at bottom" makes the layout effect below
          // snap the first upward scroll back to the bottom.
          const previousTop = lastScrollTop.current;
          const nextTop = container.scrollTop;
          const atBottom = isScrolledToBottom(container, 12);
          const followAction = liveFollowActionFromScroll({
            atBottom,
            following: stickToBottom.current,
            previousTop,
            nextTop,
            pointerActive: Boolean(pointerScroll.current || touchScroll.current)
          });
          if (
            followAction === "resume" &&
            !historyLoading &&
            !historyExpanded &&
            !hasNewerMessages &&
            !timelineLockId
          ) {
            resumeLiveTimeline();
          } else if (followAction === "pause") pauseLiveTimeline();
          lastScrollTop.current = nextTop;
          const overflow = container.scrollHeight - container.clientHeight;
          if (
            !stickToBottom.current &&
            !historyLoading &&
            !timelineLockId &&
            overflow > 48 &&
            container.scrollTop < 72
          ) {
            void loadOlderMessages();
          }
          if (
            !stickToBottom.current &&
            !historyLoading &&
            !newerMessagesLoading &&
            !timelineLockId &&
            hasNewerMessages &&
            container.scrollHeight - container.scrollTop - container.clientHeight < 200
          ) {
            void loadNewerMessages();
          }
        }}
        className="chat-scroll subtle-scrollbar absolute inset-0 min-w-0 overflow-x-hidden overflow-y-auto px-3 sm:px-5 lg:px-8"
      >
        {!sessionLoading && !detail.isError && (
          <div className="chat-content-width mx-auto flex min-w-0 flex-col gap-2.5 py-3 sm:gap-3 sm:py-4">
            {historyLoading ? (
              <div className="timeline-history-loading" role="status">
                <LoaderCircle className="size-3.5 animate-spin" />
                正在加载更早的对话
              </div>
            ) : hasOlderMessages ? (
              <div className="flex justify-center pb-1">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onPointerDown={pauseLiveTimeline}
                  onClick={() => void loadOlderMessages()}
                  className="text-xs text-muted-foreground"
                >
                  <Clock3 className="size-3.5" />
                  加载更早的对话
                </Button>
              </div>
            ) : null}
            {activeSession?.parentSessionId && (
              <div className="rounded-xl border border-border bg-muted px-4 py-3 text-xs text-foreground">
                {activeSession.continuationMode === "fork"
                  ? "这是分叉对话，原对话仍可查看。"
                  : "已换用其他供应商继续对话，原对话仍可查看。"}
              </div>
            )}
            {timelineItems.length ? (
              <TimelineErrorBoundary
                resetKey={`${timelineView}:${timelineItems[0]?.id}:${timelineItems.length}`}
                fallback={
                  <div className="grid min-h-[45dvh] place-items-center px-4 text-center sm:min-h-[55vh]">
                    <div>
                      <p className="font-medium">对话渲染失败</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        加载更早记录时出错了，刷新页面可以恢复。
                      </p>
                    </div>
                  </div>
                }
              >
                <VirtualTimeline
                  key={timelineView}
                  items={timelineItems}
                  scrollRef={chatScroll}
                  stickToBottom={stickToBottom}
                  followingLive={followingLive}
                  scrollBottomNonce={liveReturnNonce}
                  onScrollPositionSync={syncLastScrollTop}
                  scrollToId={highlightMessageId || undefined}
                  lockItemId={timelineLockId}
                  onLockHandled={onTimelineLockHandled}
                  renderItem={(item, _index, meta) => (
                    <HostRegion name="chat.eventCard" data={{ item, sessionId }}>
                      <EventCard
                        item={item}
                        clientType={activeSession?.clientType}
                        lite={meta.lite}
                        liteHeight={meta.height}
                        onLoadFull={item.messageId ? () => loadFullMessage(item) : undefined}
                        highlighted={
                          highlightMessageId === item.id || highlightMessageId === item.messageId
                        }
                        defaultOpen={
                          timelineView === "expanded" ||
                          (timelineView === "flat" &&
                            item.kind !== "reasoning" &&
                            workspaceSettings.expandToolCalls &&
                            item.streaming !== false)
                        }
                        autoCollapseReasoning={workspaceSettings.autoCollapseReasoning !== false}
                        offloadLiveStream={offloadLiveStream && timelineView === "folded"}
                        hidden={item.kind === "reasoning" && !showReasoning}
                        showProviderLabel={workspaceSettings.showProviderLabels}
                        providerName={
                          item.providerId ? providerNames.get(item.providerId) : undefined
                        }
                        projectId={activeSession?.projectId}
                        projectPath={projectPath}
                        projectDisplayPath={projectDisplayPath}
                        onReply={onReply}
                        onOpenThread={onOpenThread}
                        onFork={
                          item.kind === "user"
                            ? () => void forkSessionFrom(item.messageId ?? item.id)
                            : undefined
                        }
                        onRewind={
                          (item.kind === "user" || item.kind === "assistant") &&
                          item.streaming !== true
                            ? () => onRewind(item)
                            : undefined
                        }
                        onEdit={
                          item.kind === "user"
                            ? () => {
                                setInput(item.text ?? "");
                                setAttachments([]);
                                requestAnimationFrame(() => inputRef.current?.focus());
                              }
                            : undefined
                        }
                        onRetry={item.kind === "user" ? () => void retryMessage(item) : undefined}
                        onQuote={
                          item.kind === "user" || item.kind === "assistant"
                            ? () => quoteToInput(item.text ?? "")
                            : undefined
                        }
                        onCopyLink={() => void copyMessageLink(item.id)}
                        onCreateFile={onCreateFile}
                        onOpenFile={onOpenFile}
                        onApproval={onApproval}
                        onStopTask={
                          runState?.status === "running"
                            ? (taskId) => {
                                if (socket.current?.readyState !== WebSocket.OPEN) {
                                  setSendNotice("连接已断开，恢复连接后重试");
                                  return;
                                }
                                socket.current.send(
                                  JSON.stringify({ type: "task.stop", sessionId, taskId })
                                );
                              }
                            : undefined
                        }
                      />
                      <ExtensionMenu
                        id="chat/message/context"
                        context={{ sessionId, messageId: item.id }}
                      />
                    </HostRegion>
                  )}
                />
              </TimelineErrorBoundary>
            ) : !activeSession ? (
              <HostRegion name="stage.emptyProject">
                {ThemedEmptyProjectStage ? (
                  <Suspense fallback={<div className="min-h-[45dvh]" />}>
                    <ThemedEmptyProjectStage
                      recentSessions={recentSessions}
                      latestSession={latestSession}
                      sessionsPending={sessionsPending}
                      startSessionPending={startSessionPending}
                      providerNames={providerNames}
                      projectDisplayPath={projectDisplayPath}
                      onOpenSession={onOpenSession}
                      beginNewSession={beginNewSession}
                      onShowRecent={onShowRecent}
                    />
                  </Suspense>
                ) : (
                  <div className="relative mx-auto flex w-full max-w-2xl flex-col gap-6 overflow-hidden rounded-3xl border border-border/70 bg-card/65 px-4 py-10 sm:px-8 sm:py-14">
                    <AuroraGridBackdrop tone="subtle" className="rounded-3xl" />
                    <div className="relative z-[1] text-center">
                      <p className="font-mono text-[10.5px] font-semibold tracking-[0.2em] text-muted-foreground uppercase">
                        WORKSPACE SESSIONS
                      </p>
                      <h2 className="studio-display mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
                        <SplitTextReveal text="选择对话继续工作" delayStepMs={24} />
                      </h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                        {sessionsPending
                          ? "正在读取这个工程的对话记录…"
                          : latestSession
                            ? "直达最近一次会话，或开启一条全新工程对话。"
                            : "这个工程还没有对话，开启你的第一条实时工程会话。"}
                      </p>
                      <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
                        {latestSession ? (
                          <MagneticPull>
                            <Button
                              size="lg"
                              className="omni-shimmer-btn rounded-full px-5"
                              onClick={() => onOpenSession(latestSession.id)}
                              disabled={startSessionPending}
                            >
                              <SessionIcon
                                session={latestSession}
                                className="text-primary-foreground dark:text-primary-foreground"
                                labelled
                              />
                              打开最近对话
                            </Button>
                          </MagneticPull>
                        ) : null}
                        <MagneticPull>
                          <Button
                            size="lg"
                            className={
                              latestSession
                                ? "rounded-full px-4"
                                : "omni-shimmer-btn rounded-full px-5"
                            }
                            variant={latestSession ? "outline" : "default"}
                            onClick={beginNewSession}
                            disabled={startSessionPending}
                          >
                            <MessageSquarePlus className="size-4" />
                            新建对话
                          </Button>
                        </MagneticPull>
                        {onShowRecent ? (
                          <Button
                            variant="ghost"
                            size="lg"
                            className="rounded-full px-4"
                            onClick={onShowRecent}
                          >
                            <History className="size-4" />
                            全部最近对话
                          </Button>
                        ) : null}
                      </div>
                    </div>
                    {sessionsPending ? (
                      <div className="relative z-[1] flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
                        <LoaderCircle className="size-4 animate-spin" />
                        正在读取对话
                      </div>
                    ) : recentSessions.length ? (
                      <div className="relative z-[1] space-y-2">
                        <div className="flex items-center justify-between px-1">
                          <p className="font-mono text-[10.5px] font-semibold tracking-[0.16em] text-muted-foreground uppercase">
                            RECENT · {recentSessions.length}
                          </p>
                        </div>
                        {recentSessions.map((session) => (
                          <SpotlightCard
                            key={session.id}
                            className="group rounded-2xl border border-border/80 bg-card/90 shadow-2xs hover:-translate-y-0.5 hover:shadow-md"
                          >
                            <button
                              type="button"
                              onClick={() => onOpenSession(session.id)}
                              className="flex w-full items-center gap-3.5 px-4 py-3 text-left"
                            >
                              <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/55 text-foreground">
                                <SessionIcon session={session} labelled />
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="flex min-w-0 items-center gap-1.5">
                                  {session.pinnedAt ? (
                                    <Pin className="size-3 shrink-0 text-foreground/70" />
                                  ) : null}
                                  <span className="truncate text-sm font-semibold text-foreground">
                                    {session.title}
                                  </span>
                                </span>
                                <span className="mt-0.5 block truncate font-mono text-[11px] text-muted-foreground">
                                  {[
                                    formatCompactDateTime(
                                      session.lastMessageAt ?? session.updatedAt
                                    ),
                                    session.providerId
                                      ? providerNames.get(session.providerId)
                                      : null
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                              </span>
                              <ChevronRight className="size-4 shrink-0 text-muted-foreground/50 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-foreground" />
                            </button>
                          </SpotlightCard>
                        ))}
                      </div>
                    ) : null}
                  </div>
                )}
              </HostRegion>
            ) : (
              <HostRegion name="stage.emptySession">
                {ThemedEmptySessionStage ? (
                  <Suspense fallback={<div className="min-h-[45dvh]" />}>
                    <ThemedEmptySessionStage
                      quickStartPrompts={QUICK_START_PROMPTS}
                      projectDisplayPath={projectDisplayPath}
                      sessionTitle={activeSession.title}
                      onPickPrompt={(prompt) => {
                        setInput(prompt);
                        requestAnimationFrame(() => inputRef.current?.focus());
                      }}
                      onSubmitPrompt={(prompt) => {
                        void submitMessage(prompt);
                      }}
                    />
                  </Suspense>
                ) : (
                  <div className="relative grid min-h-[45dvh] place-items-center overflow-hidden rounded-3xl border border-border/70 bg-card/65 px-4 py-6 sm:min-h-[55vh] sm:px-8 sm:py-10">
                    <AuroraGridBackdrop tone="subtle" className="rounded-3xl" />
                    <div className="relative z-[1] mx-auto w-full max-w-2xl text-center">
                      <div className="mx-auto inline-flex items-center gap-2 rounded-full border border-border/80 bg-background/85 px-3 py-1 font-mono text-[10.5px] font-medium tracking-[0.16em] text-muted-foreground uppercase">
                        <span className="size-1.5 rounded-full bg-emerald-500" />
                        OMNI STUDIO · READY
                      </div>
                      <h2 className="studio-display mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
                        <SplitTextReveal text="开始处理这个工程" delayStepMs={22} />
                      </h2>
                      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
                        实时呈现思考过程、命令执行流与代码改动，完成后自动折叠不占屏。
                      </p>
                      <div className="mt-7 grid gap-2.5 text-left sm:grid-cols-2">
                        {QUICK_START_PROMPTS.map(
                          ({ icon: Icon, title, description, prompt }, idx) => (
                            <SpotlightCard
                              key={title}
                              className="group rounded-2xl border border-border/80 bg-card/90 shadow-2xs hover:-translate-y-0.5 hover:shadow-md"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setInput(prompt);
                                  requestAnimationFrame(() => inputRef.current?.focus());
                                }}
                                className="flex h-full w-full items-start gap-3.5 p-4 text-left"
                              >
                                <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/60 text-foreground transition-colors duration-150 group-hover:border-foreground group-hover:bg-foreground group-hover:text-background">
                                  <Icon className="size-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="flex items-center justify-between gap-2">
                                    <span className="studio-display truncate text-sm font-semibold text-foreground">
                                      {title}
                                    </span>
                                    <span className="flex items-center gap-1 font-mono text-[10px] text-muted-foreground/60">
                                      0{idx + 1}
                                      <ArrowUpRight className="size-3.5 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                                    </span>
                                  </span>
                                  <span className="mt-1 block text-xs leading-relaxed text-muted-foreground">
                                    {description}
                                  </span>
                                </span>
                              </button>
                            </SpotlightCard>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </HostRegion>
            )}
            {newerMessagesLoading ? (
              <div className="timeline-history-loading" role="status">
                <LoaderCircle className="size-3.5 animate-spin" />
                正在加载后续对话
              </div>
            ) : hasNewerMessages ? (
              <div className="flex justify-center pb-1">
                <Button type="button" size="sm" variant="ghost" onClick={loadNewerMessages}>
                  <ArrowDown className="size-3.5" />
                  加载后续对话
                </Button>
              </div>
            ) : null}
            {Boolean(activeSession?.historyRevision) && !runState && (
              <Alert role="status">
                <AlertDescription>
                  当前对话已回退，后续发送将从上方保留的历史继续。可以修改输入后重新发送。
                </AlertDescription>
              </Alert>
            )}
            {sessionId && runState?.status === "running" && (
              <div
                className={
                  connection === "connected" && !sendNotice && !runState.reconnecting
                    ? "hidden xl:block"
                    : undefined
                }
              >
                <RunStatusBubble
                  clientType={activeSession?.clientType}
                  state={runState}
                  connection={connection}
                  notice={sendNotice}
                  activity={liveActivity}
                />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
