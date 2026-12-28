import type { OmniWorkbenchViewSpec } from "@codex-omni/plugin-sdk";
import { useOmniKernel } from "@/kernel/PluginHostProvider";
import { isSafeMode, RegionFaultBoundary, useRegionRevision } from "@/kernel/region-slot";
import type { AgentEntry, ClientType, GitStatusSummary } from "@codex-omni/protocol";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import { Drawer } from "vaul";
import {
  Activity,
  ArrowLeftRight,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Circle,
  CircleAlert,
  Copy,
  ExternalLink,
  FileCode2,
  Filter,
  GitBranch,
  GitCommitHorizontal,
  GitCompare,
  ListOrdered,
  ListTodo,
  LoaderCircle,
  LocateFixed,
  Maximize2,
  Minus,
  Network,
  PanelRight,
  PanelRightClose,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquareTerminal,
  Terminal,
  Wrench,
  X,
  Zap
} from "lucide-react";
import { toast } from "sonner";
import { ClientIcon } from "@/components/ClientIcon";
import { useTheme } from "@/context/theme-provider";
import { resolveWorkbenchStatusOrb } from "@/themes/surface-registry";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import {
  BorderBeam,
  KokonutWaveText,
  SlidingSegmentedControl
} from "@/components/ui/motion-primitives";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { readSavedGitRepository } from "@/lib/realtime-ws";
import type { PlanItem } from "@/lib/tool-event";
import { cn, formatMessageTime } from "@/lib/utils";
import type { Project, SessionOutlineItem, TimelineItem } from "@/types";
import { AgentTeamPanel, type AgentTeamSharedProps } from "./AgentTeam";
import { isAgentAlive } from "./agent-team";
import { GitDiffView } from "./GitDiffView";
import { ScrollableWorkbenchPane } from "./ScrollableWorkbenchPane";
import {
  clampLiveWorkbenchWidth,
  computeOutlineTelemetry,
  deriveExecutionPipeline,
  extractLiveTurnSummary,
  filterStepOutput,
  LIVE_WORKBENCH_DEFAULT_WIDTH,
  LIVE_WORKBENCH_ULTRA_WIDTH,
  LIVE_WORKBENCH_WIDE_WIDTH,
  type LivePendingApproval,
  type LiveReasoningSegment,
  type LiveWorkbenchFileSummary,
  type LiveWorkbenchMode,
  type LiveWorkbenchStep,
  type LiveWorkbenchTab
} from "./live-workbench";
import { formatDuration, type RunState } from "./workspace-model";

const EmbeddedTerminalPanel = lazy(() =>
  import("./TerminalPanel").then((module) => ({ default: module.TerminalPanel }))
);

const QUICK_ENGINEERING_MACROS: ReadonlyArray<{
  id: string;
  label: string;
  hint: string;
  prompt: string;
}> = [
  {
    id: "review",
    label: "审查变更",
    hint: "检查当前未提交代码",
    prompt: "请检查当前仓库未提交的 Git 改动，重点排查边界条件、类型安全、潜在 bug 和性能问题，并给出可直接落地的修复建议。"
  },
  {
    id: "test",
    label: "跑测修错",
    hint: "运行测试并定位失败",
    prompt: "请运行当前项目的类型检查与相关单元测试；如有失败或警告，直接定位根因并修复后重新验证。"
  },
  {
    id: "arch",
    label: "梳理架构",
    hint: "绘制关键数据流",
    prompt: "请结合当前仓库代码，用简洁的结构图梳理核心模块、数据流向与关键入口文件。"
  },
  {
    id: "summary",
    label: "变更总结",
    hint: "输出可发布说明",
    prompt: "请汇总本轮对话与当前仓库改动，输出一份结构清晰的中文变更说明与验证清单。"
  }
];

const MODE_OPTIONS: Array<{ value: LiveWorkbenchMode; label: string; hint: string }> = [
  { value: "always", label: "默认一直展开", hint: "桌面宽屏默认常驻右侧工作台" },
  { value: "running", label: "仅运行时自动展开", hint: "任务执行时自动展开，空闲可收起" },
  { value: "manual", label: "手动控制", hint: "仅点击顶栏「工作台」按钮时打开" }
];

function useLiveNow(active: boolean) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

function CopyMiniButton({ text, label = "复制" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  if (!text) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        void copyTextToClipboard(text).then((ok) => {
          if (!ok) {
            toast.error("复制失败");
            return;
          }
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1400);
        });
      }}
      className="inline-flex h-6 items-center gap-1 rounded-md border border-border/70 bg-background/80 px-1.5 font-mono text-[10px] text-muted-foreground transition-colors hover:text-foreground"
      title={copied ? "已复制" : label}
    >
      {copied ? (
        <Check className="size-3 text-foreground" />
      ) : (
        <Copy className="size-3" />
      )}
      {copied ? "已复制" : label}
    </button>
  );
}

function ReasoningSegmentRow({
  segment,
  isLatest,
  forceOpen,
  manualOpen,
  onToggle,
  onJumpToMessage
}: {
  segment: LiveReasoningSegment;
  isLatest: boolean;
  forceOpen: boolean;
  manualOpen: boolean | undefined;
  onToggle: () => void;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
}) {
  const expanded = forceOpen ? true : (manualOpen ?? (segment.streaming || isLatest));
  const badgeNumber = String(segment.index).padStart(2, "0");

  return (
    <div
      data-reasoning-segment={segment.id}
      className={cn(
        "live-workbench-step-enter transition-colors",
        expanded ? "bg-card" : "bg-card hover:bg-muted/35"
      )}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              expanded && "rotate-90"
            )}
          />
          <span
            className={cn(
              "inline-flex h-4 shrink-0 items-center rounded px-1 font-mono text-[10px] font-semibold tabular-nums",
              segment.streaming || isLatest
                ? "bg-foreground text-background"
                : "bg-muted text-muted-foreground"
            )}
          >
            #{badgeNumber}
          </span>
          {expanded ? (
            <span className="flex min-w-0 flex-1 items-center gap-2 font-mono text-[10.5px] text-muted-foreground tabular-nums">
              {segment.createdAt ? <span>{formatMessageTime(segment.createdAt)}</span> : null}
              <span>{segment.charCount.toLocaleString()} 字</span>
              {segment.nextStepTitle ? (
                <span className="truncate opacity-80">· {segment.nextStepTitle}</span>
              ) : null}
              {segment.streaming ? (
                <LoaderCircle className="size-3 shrink-0 animate-spin text-foreground" />
              ) : null}
            </span>
          ) : (
            <>
              <span
                className="min-w-0 flex-1 truncate text-xs text-foreground/85"
                title={segment.title}
              >
                {segment.title}
              </span>
              {segment.createdAt ? (
                <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                  {formatMessageTime(segment.createdAt)}
                </span>
              ) : null}
            </>
          )}
        </button>
        {expanded && onJumpToMessage && segment.messageId ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onJumpToMessage(segment.messageId!);
            }}
            title="定位到主对话流"
            aria-label="定位到主对话流"
            className="grid size-6 shrink-0 place-items-center rounded-md border border-border/70 bg-background/80 text-muted-foreground transition-colors hover:text-foreground"
          >
            <LocateFixed className="size-3" />
          </button>
        ) : null}
        {expanded ? <CopyMiniButton text={segment.text} /> : null}
      </div>
      {expanded ? (
        <div className="px-3.5 pt-0.5 pb-3 text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {segment.text}
          {segment.streaming ? <span className="stream-cursor" aria-hidden="true" /> : null}
        </div>
      ) : null}
    </div>
  );
}

function ReasoningSegmentsCard({
  segments,
  totalText,
  streaming,
  onJumpToMessage
}: {
  segments: LiveReasoningSegment[];
  totalText: string;
  streaming: boolean;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
}) {
  const [expandAll, setExpandAll] = useState(false);
  const [showAllRows, setShowAllRows] = useState(false);
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  if (!segments.length) return null;

  const latestId = segments.at(-1)?.id;
  const ordered = segments.slice().reverse();
  const visibleRows = expandAll || showAllRows ? ordered : ordered.slice(0, 4);
  const hiddenCount = ordered.length - visibleRows.length;

  return (
    <section className="relative shrink-0 overflow-hidden rounded-xl border border-border/80 bg-card">
      {streaming ? <BorderBeam active duration={6} /> : null}
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-semibold text-foreground">
          <Brain
            className={cn(
              "size-3.5 shrink-0",
              streaming ? "text-foreground" : "text-muted-foreground"
            )}
          />
          {streaming ? (
            <KokonutWaveText text="思考流" className="font-semibold text-foreground" />
          ) : (
            <span>思考流</span>
          )}
          <span className="font-mono text-[10.5px] font-normal text-muted-foreground tabular-nums">
            {segments.length} 组 · {totalText.length.toLocaleString()} 字
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {segments.length > 1 ? (
            <button
              type="button"
              onClick={() => {
                setExpandAll((value) => !value);
                setToggled({});
              }}
              className="inline-flex h-6 items-center gap-1 rounded-md border border-border/70 bg-background/80 px-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              {expandAll ? "仅看最新" : "全部展开"}
            </button>
          ) : null}
          <CopyMiniButton text={totalText} label={segments.length > 1 ? "复制全部" : "复制"} />
        </div>
      </div>
      <div className="divide-y divide-border/70">
        {visibleRows.map((segment) => (
          <ReasoningSegmentRow
            key={segment.id}
            segment={segment}
            isLatest={segment.id === latestId}
            forceOpen={expandAll}
            manualOpen={toggled[segment.id]}
            onJumpToMessage={onJumpToMessage}
            onToggle={() => {
              if (expandAll) {
                setExpandAll(false);
                const nextState: Record<string, boolean> = {};
                for (const item of segments) {
                  nextState[item.id] = item.id !== segment.id;
                }
                setToggled(nextState);
                return;
              }
              const currentlyOpen =
                toggled[segment.id] ?? (segment.streaming || segment.id === latestId);
              setToggled((current) => ({ ...current, [segment.id]: !currentlyOpen }));
            }}
          />
        ))}
      </div>
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={() => setShowAllRows(true)}
          className="flex w-full items-center justify-center border-t border-border/70 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
        >
          查看更早的 {hiddenCount} 组思考
        </button>
      ) : showAllRows && ordered.length > 4 && !expandAll ? (
        <button
          type="button"
          onClick={() => setShowAllRows(false)}
          className="flex w-full items-center justify-center border-t border-border/70 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
        >
          收起更早思考
        </button>
      ) : null}
    </section>
  );
}

function PendingApprovalsStrip({
  approvals,
  onRespondApproval,
  onJumpToMessage
}: {
  approvals: LivePendingApproval[];
  onRespondApproval?: ((approvalId: string, decision: "accept" | "decline") => void) | undefined;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
}) {
  if (!approvals.length) return null;
  return (
    <section className="shrink-0 overflow-hidden rounded-xl border border-amber-500/40 bg-amber-500/8">
      <div className="flex items-center justify-between gap-2 border-b border-amber-500/25 px-3 py-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-amber-700 dark:text-amber-300">
          <ShieldAlert className="size-3.5 shrink-0" />
          待审批操作 · {approvals.length}
        </span>
      </div>
      <div className="divide-y divide-amber-500/20">
        {approvals.slice(0, 3).map((item) => (
          <div key={item.id} className="space-y-1.5 px-3 py-2">
            <p className="line-clamp-2 font-mono text-[11px] leading-relaxed text-foreground">
              {item.command}
            </p>
            <div className="flex items-center gap-1.5">
              {onRespondApproval ? (
                <>
                  <button
                    type="button"
                    onClick={() => onRespondApproval(item.approvalId, "accept")}
                    className="inline-flex h-6 items-center gap-1 rounded-md bg-foreground px-2 text-[11px] font-medium text-background transition-opacity hover:opacity-90"
                  >
                    <Check className="size-3" /> 允许
                  </button>
                  <button
                    type="button"
                    onClick={() => onRespondApproval(item.approvalId, "decline")}
                    className="inline-flex h-6 items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <X className="size-3" /> 拒绝
                  </button>
                </>
              ) : null}
              {onJumpToMessage && item.messageId ? (
                <button
                  type="button"
                  onClick={() => onJumpToMessage(item.messageId!)}
                  className="ml-auto inline-flex h-6 items-center gap-1 rounded-md border border-border/70 bg-background/80 px-1.5 text-[10.5px] text-muted-foreground hover:text-foreground"
                >
                  <LocateFixed className="size-3" /> 定位
                </button>
              ) : null}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function PlanChecklistCard({
  items,
  completedCount,
  onOpenTaskBoard
}: {
  items: PlanItem[];
  completedCount: number;
  onOpenTaskBoard?: (() => void) | undefined;
}) {
  const [collapsed, setCollapsed] = useState(false);
  if (!items.length) return null;
  const percent = Math.round((completedCount / items.length) * 100);

  return (
    <section className="shrink-0 overflow-hidden rounded-xl border border-border/80 bg-card">
      <div className="flex items-center justify-between gap-2 px-3 py-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={() => setCollapsed((v) => !v)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              !collapsed && "rotate-90"
            )}
          />
          <ListTodo className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="text-xs font-semibold text-foreground">执行计划</span>
          <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
            {completedCount}/{items.length}
          </span>
        </button>
        {onOpenTaskBoard ? (
          <button
            type="button"
            onClick={onOpenTaskBoard}
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border/70 bg-background/80 px-1.5 text-[10.5px] text-muted-foreground transition-colors hover:text-foreground"
          >
            任务看板
          </button>
        ) : null}
      </div>
      <div className="h-0.5 w-full bg-muted">
        <div
          className="h-full transition-[width] duration-300"
          style={{ width: `${percent}%`, backgroundColor: "var(--live-accent)" }}
        />
      </div>
      {!collapsed ? (
        <ul className="divide-y divide-border/60">
          {items.map((item, idx) => (
            <li
              key={`${idx}:${item.text}`}
              className="flex items-start gap-2 px-3 py-1.5 text-[11.5px] leading-snug"
            >
              {item.status === "completed" ? (
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-[var(--live-accent)]" />
              ) : item.status === "in_progress" ? (
                <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin text-foreground" />
              ) : (
                <Circle className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60" />
              )}
              <span
                className={cn(
                  "min-w-0 flex-1",
                  item.status === "completed"
                    ? "text-muted-foreground line-through"
                    : item.status === "in_progress"
                      ? "font-medium text-foreground"
                      : "text-foreground/85"
                )}
              >
                {item.text}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function LiveExecutionTab({
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  contextEstimate,
  runningAgents,
  onSwitchToAgents,
  onOpenFile,
  onJumpToMessage,
  onOpenTaskBoard,
  onRespondApproval,
  onStopRun,
  onInsertPrompt
}: {
  events: TimelineItem[];
  runState: RunState | null;
  clientType?: ClientType | undefined;
  runTokenLabel?: string | undefined;
  runFirstResponse?: string | undefined;
  contextEstimate?: string | null | undefined;
  runningAgents: AgentEntry[];
  onSwitchToAgents: () => void;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
  onOpenTaskBoard?: (() => void) | undefined;
  onRespondApproval?: ((approvalId: string, decision: "accept" | "decline") => void) | undefined;
  onStopRun?: (() => void) | undefined;
  onInsertPrompt?: ((prompt: string) => void) | undefined;
}) {
  const isRunning = runState?.status === "running";
  const now = useLiveNow(isRunning);
  const summary = useMemo(() => extractLiveTurnSummary(events), [events]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [outputCollapsed, setOutputCollapsed] = useState(false);
  const [stepsCollapsed, setStepsCollapsed] = useState(false);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const [logFilterOpen, setLogFilterOpen] = useState(false);
  const [logQuery, setLogQuery] = useState("");
  const [logErrorsOnly, setLogErrorsOnly] = useState(false);
  const outputBoxRef = useRef<HTMLPreElement | null>(null);

  const selectedStep: LiveWorkbenchStep | null = useMemo(() => {
    if (selectedStepId) {
      const match = summary.steps.find((step) => step.id === selectedStepId);
      if (match) return match;
    }
    return summary.activeStep;
  }, [selectedStepId, summary.activeStep, summary.steps]);

  const filteredOutput = useMemo(
    () =>
      filterStepOutput(selectedStep?.output ?? "", {
        query: logQuery,
        errorsOnly: logErrorsOnly
      }),
    [selectedStep?.output, logQuery, logErrorsOnly]
  );

  // Follow the latest running step automatically when a new step starts
  useEffect(() => {
    if (summary.activeStep?.running) {
      setSelectedStepId(null);
    }
  }, [summary.activeStep?.id, summary.activeStep?.running]);

  useEffect(() => {
    setLogQuery("");
    setLogErrorsOnly(false);
  }, [selectedStep?.id]);

  useEffect(() => {
    if (!selectedStep?.running) return;
    const node = outputBoxRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [selectedStep?.output, selectedStep?.running]);

  const elapsed = runState?.startedAt
    ? formatDuration(
        Math.max(0, (isRunning ? now : (runState.endedAt ?? now)) - runState.startedAt)
      )
    : "";

  const statusHeadline = isRunning
    ? summary.reasoningStreaming
      ? "正在思考"
      : summary.runningStepsCount > 0
        ? "正在执行工具"
        : runState?.reconnecting
          ? `重连中 ${runState.reconnecting.attempt}/${runState.reconnecting.maxAttempts}`
          : "任务执行中"
    : summary.hasActivity
      ? "最近一轮执行"
      : "等待任务";

  const pipelineStages = useMemo(
    () => deriveExecutionPipeline(summary, isRunning),
    [summary, isRunning]
  );

  const { uiTheme } = useTheme();
  const ThemedStatusOrb = resolveWorkbenchStatusOrb(uiTheme);
  const watchKey = `${summary.reasoningCount}:${summary.reasoningText.length}:${summary.steps.length}:${summary.planItems.length}:${summary.pendingApprovals.length}:${selectedStepId ?? ""}:${outputCollapsed ? 1 : 0}:${stepsCollapsed ? 1 : 0}:${showAllSteps ? 1 : 0}:${runningAgents.length}`;

  return (
    <ScrollableWorkbenchPane hintLabel="向下滚动查看更多执行内容" watchKey={watchKey}>
      {/* Mission Control Live Telemetry HUD */}
      <section className="relative shrink-0 overflow-hidden rounded-xl border border-border/80 bg-card p-3">
        {isRunning ? <BorderBeam active duration={4.5} /> : null}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {ThemedStatusOrb ? (
              <Suspense
                fallback={
                  <span className="grid size-6 shrink-0 place-items-center rounded-md border border-border/75 bg-muted/50 text-foreground">
                    <ClientIcon client={clientType} />
                  </span>
                }
              >
                <ThemedStatusOrb isRunning={isRunning} />
              </Suspense>
            ) : isRunning ? (
              <span
                aria-hidden="true"
                className="flex h-4 items-end gap-[2px] rounded-md bg-[var(--live-accent-soft)] px-1.5 py-0.5"
              >
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className="omni-eq-bar w-[2px] rounded-full"
                    style={{
                      height: "11px",
                      backgroundColor: "var(--live-accent)",
                      animationDelay: `${idx * 120}ms`
                    }}
                  />
                ))}
              </span>
            ) : (
              <span className="grid size-6 shrink-0 place-items-center rounded-md border border-border/75 bg-muted/50 text-foreground">
                <ClientIcon client={clientType} />
              </span>
            )}
            <div className="min-w-0">
              <div className="truncate text-xs font-semibold text-foreground">
                {isRunning ? (
                  <KokonutWaveText text={statusHeadline} className="font-semibold text-foreground" />
                ) : (
                  statusHeadline
                )}
              </div>
              <div className="font-mono text-[10px] text-muted-foreground tabular-nums">
                {summary.steps.length} 步骤 · {summary.files.length} 文件
                {runningAgents.length > 0 ? ` · ${runningAgents.length} 子代理` : ""}
              </div>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {elapsed ? (
              <span
                className={cn(
                  "rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums",
                  isRunning
                    ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] font-semibold text-[var(--live-accent)]"
                    : "border-border/75 bg-muted/40 text-muted-foreground"
                )}
              >
                {elapsed}
              </span>
            ) : null}
            {isRunning && onStopRun ? (
              <button
                type="button"
                onClick={onStopRun}
                title="中断当前执行"
                aria-label="中断当前执行"
                className="inline-flex h-6 items-center gap-1 rounded-md border border-destructive/40 bg-destructive/10 px-2 text-[10.5px] font-medium text-destructive transition-colors hover:bg-destructive/20"
              >
                <Square className="size-2.5 fill-current" />
                <span>停止</span>
              </button>
            ) : null}
          </div>
        </div>

        {/* 4-Stage Execution Pipeline */}
        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {pipelineStages.map((stage) => {
            const active = stage.state === "active";
            const done = stage.state === "done";
            return (
              <div
                key={stage.id}
                className={cn(
                  "flex items-center justify-center gap-1 rounded-md border px-1.5 py-1 font-mono text-[10px] transition-colors",
                  active
                    ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] font-semibold text-[var(--live-accent)]"
                    : done
                      ? "border-border/80 bg-background text-foreground"
                      : "border-border/55 bg-muted/30 text-muted-foreground/75"
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    active
                      ? "omni-pulse-dot live-accent-dot"
                      : done
                        ? "bg-[var(--live-accent)]"
                        : "bg-border"
                  )}
                />
                <span>{stage.label}</span>
              </div>
            );
          })}
        </div>

        {/* Telemetry Readout Strip */}
        {runFirstResponse || runTokenLabel || contextEstimate ? (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/65 pt-2 font-mono text-[10px] text-muted-foreground tabular-nums">
            {runFirstResponse ? <span>首响 {runFirstResponse}</span> : null}
            {runTokenLabel ? <span>{runTokenLabel}</span> : null}
            {!runTokenLabel && contextEstimate ? <span>{contextEstimate}</span> : null}
          </div>
        ) : null}
      </section>

      {/* Pending Approvals Direct Action Strip */}
      <PendingApprovalsStrip
        approvals={summary.pendingApprovals}
        onRespondApproval={onRespondApproval}
        onJumpToMessage={onJumpToMessage}
      />

      {/* Plan Progress Checklist */}
      <PlanChecklistCard
        items={summary.planItems}
        completedCount={summary.planCompletedCount}
        onOpenTaskBoard={onOpenTaskBoard}
      />

      {/* Empty State */}
      {!summary.hasActivity && !isRunning && !runningAgents.length ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
          <span className="mx-auto mb-2.5 grid size-9 place-items-center rounded-xl border border-border/75 bg-background text-foreground">
            <ClientIcon client={clientType} />
          </span>
          <p className="text-xs font-semibold text-foreground">实时执行区已就绪</p>
          <p className="mx-auto mt-1 max-w-[16rem] text-[11.5px] leading-relaxed text-muted-foreground">
            发送指令后，思考流、计划进度、命令输出与文件改动会在这里实时呈现；空闲时也可切到「变更 / 大纲」查看仓库状态与对话结构。
          </p>
        </div>
      ) : null}

      {/* Segmented Thinking Stream Card */}
      {summary.reasoningSegments.length > 0 ? (
        <ReasoningSegmentsCard
          segments={summary.reasoningSegments}
          totalText={summary.reasoningText}
          streaming={summary.reasoningStreaming}
          onJumpToMessage={onJumpToMessage}
        />
      ) : null}

      {/* Active / Selected Command & Tool Output Card */}
      {selectedStep ? (
        <section className="relative shrink-0 overflow-hidden rounded-xl border border-border/80 bg-card">
          {selectedStep.running && !outputCollapsed ? <BorderBeam active duration={5.5} /> : null}
          <div
            className={cn(
              "flex items-center justify-between gap-2 px-3 py-2",
              !outputCollapsed && "border-b border-border/70"
            )}
          >
            <button
              type="button"
              aria-expanded={!outputCollapsed}
              onClick={() => setOutputCollapsed((value) => !value)}
              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
            >
              <ChevronRight
                className={cn(
                  "size-3.5 shrink-0 text-muted-foreground transition-transform",
                  !outputCollapsed && "rotate-90"
                )}
              />
              {selectedStep.kind === "file" ? (
                <FileCode2 className="size-3.5 shrink-0 text-muted-foreground" />
              ) : selectedStep.command ? (
                <SquareTerminal
                  className={cn(
                    "size-3.5 shrink-0",
                    selectedStep.running ? "text-foreground" : "text-muted-foreground"
                  )}
                />
              ) : (
                <Wrench
                  className={cn(
                    "size-3.5 shrink-0",
                    selectedStep.running ? "text-foreground" : "text-muted-foreground"
                  )}
                />
              )}
              <span className="shrink-0 text-xs font-semibold text-foreground">
                {selectedStep.kind === "file"
                  ? "文件变更"
                  : selectedStep.command
                    ? "命令输出"
                    : "工具输出"}
              </span>
              {outputCollapsed && selectedStep.title ? (
                <span className="min-w-0 truncate font-mono text-[10.5px] font-normal text-muted-foreground">
                  · {selectedStep.title}
                </span>
              ) : null}
            </button>
            <div className="flex shrink-0 items-center gap-1">
              {selectedStep.running ? (
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-muted-foreground">
                  <LoaderCircle className="size-3 animate-spin text-foreground" />
                  执行中
                </span>
              ) : selectedStep.failed ? (
                <span className="inline-flex items-center gap-1 font-mono text-[10.5px] text-destructive">
                  <CircleAlert className="size-3" />
                  失败
                </span>
              ) : null}
              {selectedStep.kind !== "file" && selectedStep.output ? (
                <button
                  type="button"
                  onClick={() => setLogFilterOpen((value) => !value)}
                  title="过滤日志 / 只看错误"
                  aria-label="过滤日志"
                  aria-pressed={logFilterOpen || Boolean(logQuery) || logErrorsOnly}
                  className={cn(
                    "grid size-6 shrink-0 place-items-center rounded-md border text-muted-foreground transition-colors",
                    logFilterOpen || logQuery || logErrorsOnly
                      ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                      : "border-border/70 bg-background/80 hover:text-foreground"
                  )}
                >
                  <Filter className="size-3" />
                </button>
              ) : null}
              {onJumpToMessage && selectedStep.messageId ? (
                <button
                  type="button"
                  onClick={() => onJumpToMessage(selectedStep.messageId!)}
                  title="定位到主对话流"
                  aria-label="定位到主对话流"
                  className="grid size-6 shrink-0 place-items-center rounded-md border border-border/70 bg-background/80 text-muted-foreground transition-colors hover:text-foreground"
                >
                  <LocateFixed className="size-3" />
                </button>
              ) : null}
              <CopyMiniButton text={selectedStep.output || selectedStep.request} />
            </div>
          </div>

          {!outputCollapsed ? (
            <>
              {selectedStep.request ? (
                <div className="subtle-scrollbar max-h-20 overflow-y-auto overscroll-contain border-b border-border/60 bg-muted/30 px-3 py-1.5 font-mono text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {selectedStep.command ? `$ ${selectedStep.request}` : selectedStep.request}
                </div>
              ) : null}

              {selectedStep.kind !== "file" &&
              selectedStep.output &&
              (logFilterOpen || logQuery || logErrorsOnly) ? (
                <div className="flex items-center gap-1.5 border-b border-border/60 bg-background/70 px-2.5 py-1.5">
                  <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-md border border-border/75 bg-background px-2 py-0.5">
                    <Search className="size-3 shrink-0 text-muted-foreground" />
                    <input
                      value={logQuery}
                      onChange={(event) => setLogQuery(event.target.value)}
                      placeholder="过滤输出关键词…"
                      className="min-w-0 flex-1 bg-transparent font-mono text-[11px] outline-none"
                    />
                    {logQuery ? (
                      <button
                        type="button"
                        onClick={() => setLogQuery("")}
                        aria-label="清空日志筛选"
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() => setLogErrorsOnly((value) => !value)}
                    aria-pressed={logErrorsOnly}
                    className={cn(
                      "inline-flex h-6 shrink-0 items-center gap-1 rounded-md border px-2 font-mono text-[10.5px] transition-colors",
                      logErrorsOnly
                        ? "border-destructive/40 bg-destructive/10 text-destructive"
                        : "border-border/75 bg-background text-muted-foreground hover:text-foreground"
                    )}
                  >
                    只看错误
                  </button>
                  <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                    {filteredOutput.matchedLines}/{filteredOutput.totalLines}
                  </span>
                </div>
              ) : null}

              {selectedStep.kind === "file" && selectedStep.files.length > 0 ? (
                <div className="subtle-scrollbar max-h-60 space-y-2 overflow-y-auto overscroll-contain p-2.5">
                  {selectedStep.files.map((entry) => (
                    <div key={entry.path} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="truncate font-mono text-foreground">{entry.path}</span>
                        {onOpenFile ? (
                          <button
                            type="button"
                            onClick={() => onOpenFile(entry.path, null)}
                            className="inline-flex shrink-0 items-center gap-1 text-[10.5px] text-muted-foreground hover:text-foreground"
                          >
                            打开 <ExternalLink className="size-2.5" />
                          </button>
                        ) : null}
                      </div>
                      {entry.diff ? (
                        <GitDiffView diff={entry.diff} path={entry.path} />
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : selectedStep.output ? (
                filteredOutput.text ? (
                  <pre
                    ref={outputBoxRef}
                    className="subtle-scrollbar max-h-56 overflow-y-auto overscroll-contain bg-muted/40 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]"
                  >
                    {filteredOutput.text}
                  </pre>
                ) : (
                  <div className="bg-muted/30 px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                    没有匹配当前筛选条件的日志行
                  </div>
                )
              ) : (
                <div className="bg-muted/30 px-3 py-2.5 font-mono text-[11px] text-muted-foreground">
                  {selectedStep.running ? "正在等待输出…" : "无输出内容"}
                </div>
              )}
            </>
          ) : null}
        </section>
      ) : null}

      {/* Active Sub-Agents Preview Strip (Running + Standby) */}
      {runningAgents.length > 0 ? (
        <section className="shrink-0 space-y-1.5">
          <div className="flex items-center justify-between px-0.5 text-[11px] font-medium text-muted-foreground">
            <span>活跃子代理 · {runningAgents.length}</span>
            <button
              type="button"
              onClick={onSwitchToAgents}
              className="font-medium text-foreground/80 hover:text-foreground"
            >
              管理子代理 →
            </button>
          </div>
          <div className="overflow-hidden rounded-xl border border-border/80 bg-card divide-y divide-border/70">
            {runningAgents.slice(0, 3).map((agent) => {
              const busy = agent.status === "running";
              return (
                <button
                  key={`${agent.runId}:${agent.id}`}
                  type="button"
                  onClick={onSwitchToAgents}
                  className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-muted/45"
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      busy
                        ? "omni-pulse-dot live-accent-dot"
                        : "bg-amber-500/80"
                    )}
                  />
                  <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                    {agent.name}
                  </span>
                  <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    {busy ? "运行中" : "待命"} · {formatDuration(Math.max(0, now - agent.startedAt))}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Execution Steps List (Latest First, bounded height & collapsible so it never squeezes thinking/output) */}
      {summary.steps.length > 0 ? (
        <section className="shrink-0 overflow-hidden rounded-xl border border-border/80 bg-card">
          <button
            type="button"
            aria-expanded={!stepsCollapsed}
            onClick={() => setStepsCollapsed((value) => !value)}
            className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[11.5px] font-semibold text-foreground transition-colors hover:bg-muted/40"
          >
            <span className="inline-flex items-center gap-1.5">
              <ChevronRight
                className={cn(
                  "size-3.5 text-muted-foreground transition-transform",
                  !stepsCollapsed && "rotate-90"
                )}
              />
              <span>执行步骤</span>
            </span>
            <span className="font-mono text-[10.5px] font-normal text-muted-foreground tabular-nums">
              {summary.runningStepsCount > 0 ? `进行中 ${summary.runningStepsCount} / ` : ""}共{" "}
              {summary.steps.length} 步
            </span>
          </button>
          {!stepsCollapsed ? (
            <>
              <div className="divide-y divide-border/70 border-t border-border/70">
                {(showAllSteps ? summary.steps.slice().reverse() : summary.steps.slice().reverse().slice(0, 6)).map(
                  (step) => {
                    const isSelected = selectedStep?.id === step.id;
                    return (
                      <div
                        key={step.id}
                        className={cn(
                          "live-workbench-step-enter flex w-full items-center gap-1 px-2 py-1.5 text-[11.5px] transition-colors",
                          step.running || isSelected
                            ? "bg-muted/65 text-foreground"
                            : "hover:bg-muted/40"
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedStepId(step.id);
                            setOutputCollapsed(false);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 px-1 py-0.5 text-left"
                        >
                          {step.running ? (
                            <LoaderCircle className="size-3 shrink-0 animate-spin text-foreground" />
                          ) : step.failed ? (
                            <CircleAlert className="size-3 shrink-0 text-destructive" />
                          ) : (
                            <Check className="size-3 shrink-0 text-muted-foreground" />
                          )}
                          <span
                            className={cn(
                              "min-w-0 flex-1 truncate font-mono",
                              isSelected || step.running
                                ? "font-medium text-foreground"
                                : "text-foreground/80"
                            )}
                            title={step.request || step.title}
                          >
                            {step.title}
                          </span>
                          {step.createdAt ? (
                            <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
                              {formatMessageTime(step.createdAt)}
                            </span>
                          ) : null}
                        </button>
                        {onJumpToMessage && step.messageId ? (
                          <button
                            type="button"
                            onClick={() => onJumpToMessage(step.messageId!)}
                            title="定位到主对话流"
                            aria-label={`定位步骤 ${step.title}`}
                            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-background hover:text-foreground"
                          >
                            <LocateFixed className="size-3" />
                          </button>
                        ) : null}
                      </div>
                    );
                  }
                )}
              </div>
              {summary.steps.length > 6 ? (
                <button
                  type="button"
                  onClick={() => setShowAllSteps((value) => !value)}
                  className="flex w-full items-center justify-center border-t border-border/70 py-1.5 text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                >
                  {showAllSteps ? "收起多余步骤" : `展开其余 ${summary.steps.length - 6} 步`}
                </button>
              ) : null}
            </>
          ) : null}
        </section>
      ) : null}

      {/* Quick Engineering Macro Launchpad */}
      {onInsertPrompt ? (
        <section className="shrink-0 space-y-1.5">
          <div className="flex items-center gap-1.5 px-0.5 font-mono text-[10.5px] font-medium tracking-wider text-muted-foreground uppercase">
            <Zap className="size-3 text-[var(--live-accent)]" />
            <span>快捷工程指令</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {QUICK_ENGINEERING_MACROS.map((macro) => (
              <button
                key={macro.id}
                type="button"
                onClick={() => {
                  onInsertPrompt(macro.prompt);
                  toast.success(`已填入「${macro.label}」指令`);
                }}
                className="group flex flex-col items-start gap-0.5 rounded-xl border border-border/75 bg-card px-2.5 py-2 text-left transition-colors hover:border-[var(--live-accent-border)] hover:bg-muted/45"
              >
                <span className="text-[11.5px] font-semibold text-foreground group-hover:text-[var(--live-accent)]">
                  {macro.label}
                </span>
                <span className="line-clamp-1 text-[10px] text-muted-foreground">{macro.hint}</span>
              </button>
            ))}
          </div>
        </section>
      ) : null}
    </ScrollableWorkbenchPane>
  );
}

type WorkbenchGitFile = {
  path: string;
  indexStatus: string;
  worktreeStatus: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  conflict: boolean;
};

type WorkbenchGitStatus = {
  isRepository: boolean;
  branch?: string;
  ahead?: number;
  behind?: number;
  hasUpstream?: boolean;
  files: WorkbenchGitFile[];
};

function gitBadgeCode(file: WorkbenchGitFile): string {
  if (file.conflict) return "C";
  if (file.untracked) return "?";
  const code = (file.worktreeStatus !== " " ? file.worktreeStatus : file.indexStatus).trim();
  return code || "M";
}

function LiveChangesTab({
  projectId,
  gitSummary,
  files,
  totalAdded,
  totalRemoved,
  onOpenFile,
  onJumpToMessage,
  onOpenGitTab,
  onInsertPrompt
}: {
  projectId?: string | undefined;
  gitSummary?: GitStatusSummary | null | undefined;
  files: LiveWorkbenchFileSummary[];
  totalAdded: number;
  totalRemoved: number;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
  onOpenGitTab?: (() => void) | undefined;
  onInsertPrompt?: ((prompt: string) => void) | undefined;
}) {
  const [scope, setScope] = useState<"turn" | "git">(() =>
    files.length === 0 && (gitSummary?.changedCount ?? 0) > 0 ? "git" : "turn"
  );
  const [openPaths, setOpenPaths] = useState<Record<string, boolean>>({});
  const [gitStatus, setGitStatus] = useState<WorkbenchGitStatus | null>(null);
  const [gitLoading, setGitLoading] = useState(false);
  const [gitDiffs, setGitDiffs] = useState<Record<string, string>>({});
  const [gitOpenPaths, setGitOpenPaths] = useState<Record<string, boolean>>({});
  const [busyPath, setBusyPath] = useState("");
  const [gitAction, setGitAction] = useState<"" | "stage-all" | "commit" | "suggest">("");
  const [commitMessage, setCommitMessage] = useState("");

  const gitRepo = gitSummary?.repository || (projectId ? readSavedGitRepository(projectId) : undefined);

  const gitApiUrl = useCallback(
    (endpoint: string, extraParams?: Record<string, string>) => {
      if (!projectId) return "";
      const params = new URLSearchParams(extraParams);
      if (gitRepo) params.set("repository", gitRepo);
      const query = params.toString();
      return `/api/projects/${projectId}/git/${endpoint}${query ? `?${query}` : ""}`;
    },
    [gitRepo, projectId]
  );

  const loadGitStatus = useCallback(async () => {
    if (!projectId) return;
    setGitLoading(true);
    try {
      const next = await api<WorkbenchGitStatus>(gitApiUrl("status"));
      setGitStatus(next);
    } catch {
      // Keep previous list on transient error.
    } finally {
      setGitLoading(false);
    }
  }, [gitApiUrl, projectId]);

  useEffect(() => {
    if (scope !== "git" || !projectId) return;
    void loadGitStatus();
  }, [scope, projectId, gitSummary?.signature, loadGitStatus]);

  const toggleGitDiff = async (file: WorkbenchGitFile) => {
    const key = file.path;
    const nextOpen = !gitOpenPaths[key];
    setGitOpenPaths((current) => ({ ...current, [key]: nextOpen }));
    if (!nextOpen || !projectId) return;
    try {
      const res = await api<{ diff: string }>(
        gitApiUrl("diff", {
          path: file.path,
          staged: file.staged && !file.unstaged ? "true" : "false"
        })
      );
      setGitDiffs((current) => ({ ...current, [key]: res.diff || "暂无文本差异" }));
    } catch {
      setGitDiffs((current) => ({ ...current, [key]: "读取差异失败" }));
    }
  };

  const toggleStage = async (file: WorkbenchGitFile) => {
    if (!projectId || busyPath || gitAction) return;
    const action = file.staged && !file.unstaged ? "unstage" : "stage";
    setBusyPath(file.path);
    try {
      await api(gitApiUrl(action), {
        method: "POST",
        body: JSON.stringify({ paths: [file.path] })
      });
      await loadGitStatus();
      toast.success(action === "stage" ? `已暂存 ${file.path}` : `已取消暂存 ${file.path}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    } finally {
      setBusyPath("");
    }
  };

  const discardFile = async (file: WorkbenchGitFile) => {
    if (!projectId || busyPath || gitAction) return;
    if (!window.confirm(`丢弃 ${file.path} 的本地修改？此操作不可恢复。`)) return;
    setBusyPath(file.path);
    try {
      await api(gitApiUrl("discard"), {
        method: "POST",
        body: JSON.stringify({ paths: [file.path] })
      });
      setGitDiffs((current) => {
        if (!(file.path in current)) return current;
        const next = { ...current };
        delete next[file.path];
        return next;
      });
      setGitOpenPaths((current) => {
        if (!current[file.path]) return current;
        const next = { ...current };
        delete next[file.path];
        return next;
      });
      await loadGitStatus();
      toast.success(`已丢弃修改 ${file.path}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "丢弃失败");
    } finally {
      setBusyPath("");
    }
  };

  const stageAllUnstaged = async (paths: string[]) => {
    if (!projectId || !paths.length || busyPath || gitAction) return;
    setGitAction("stage-all");
    try {
      await api(gitApiUrl("stage"), {
        method: "POST",
        body: JSON.stringify({ paths })
      });
      await loadGitStatus();
      toast.success(`已暂存全部 ${paths.length} 个文件`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "暂存失败");
    } finally {
      setGitAction("");
    }
  };

  const suggestCommit = async () => {
    if (!projectId || busyPath || gitAction) return;
    setGitAction("suggest");
    try {
      const result = await api<{ message: string }>(gitApiUrl("suggest-message"), {
        method: "POST",
        body: JSON.stringify({ kind: "commit" })
      });
      if (result.message?.trim()) {
        setCommitMessage(result.message.trim());
      } else {
        toast.info("未生成提交说明，请手动填写");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "生成提交说明失败");
    } finally {
      setGitAction("");
    }
  };

  const quickCommit = async (stagedCount: number) => {
    const trimmed = commitMessage.trim();
    if (!projectId || !trimmed || stagedCount === 0 || busyPath || gitAction) return;
    setGitAction("commit");
    try {
      const result = await api<{ ok: boolean; output: string; hash: string }>(
        gitApiUrl("commit"),
        {
          method: "POST",
          body: JSON.stringify({ message: trimmed })
        }
      );
      setCommitMessage("");
      setGitDiffs({});
      setGitOpenPaths({});
      await loadGitStatus();
      toast.success(`提交完成 · ${result.hash}`, {
        description: result.output || undefined
      });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "提交失败");
    } finally {
      setGitAction("");
    }
  };

  const gitCount = gitSummary?.changedCount ?? gitStatus?.files.length ?? 0;
  const gitFiles = gitStatus?.files ?? [];
  const stagedGitFiles = gitFiles.filter((file) => file.staged);
  const unstagedGitFiles = gitFiles.filter((file) => file.unstaged && !file.conflict);
  const watchKey = `${scope}:${files.length}:${gitFiles.length}:${gitSummary?.signature ?? ""}:${Object.keys(openPaths).length}:${Object.keys(gitOpenPaths).length}`;

  return (
    <ScrollableWorkbenchPane hintLabel="向下滚动查看更多文件变更" watchKey={watchKey}>
      {projectId ? (
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div className="inline-flex rounded-lg border border-border/75 bg-muted/50 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setScope("turn")}
              className={cn(
                "inline-flex h-6 items-center gap-1 rounded-md px-2 font-medium transition-colors",
                scope === "turn"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span>本轮改动</span>
              {files.length > 0 ? (
                <span className="font-mono text-[10px] opacity-75 tabular-nums">{files.length}</span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => setScope("git")}
              className={cn(
                "inline-flex h-6 items-center gap-1 rounded-md px-2 font-medium transition-colors",
                scope === "git"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <GitCompare className="size-3" />
              <span>仓库 Git</span>
              {gitCount > 0 ? (
                <span className="font-mono text-[10px] text-[var(--live-accent)] tabular-nums">
                  {gitCount}
                </span>
              ) : null}
            </button>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {onInsertPrompt && (gitFiles.length > 0 || files.length > 0) ? (
              <button
                type="button"
                onClick={() => {
                  const list = (
                    scope === "git" && gitFiles.length > 0
                      ? gitFiles.map((entry) => entry.path)
                      : files.map((entry) => entry.path)
                  ).slice(0, 12);
                  onInsertPrompt(
                    `请重点审查以下变更文件的代码质量、边界条件与潜在回归问题：\n${list.map((p) => `- ${p}`).join("\n")}`
                  );
                  toast.success("已将代码审查指令填入输入框");
                }}
                title="一键让 AI 审查当前变更"
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-2 text-[10.5px] font-medium text-[var(--live-accent)] transition-opacity hover:opacity-90"
              >
                <Sparkles className="size-3" />
                <span>AI 审查</span>
              </button>
            ) : null}
            {onOpenGitTab ? (
              <button
                type="button"
                onClick={onOpenGitTab}
                className="inline-flex h-6 shrink-0 items-center gap-1 rounded-md border border-border/75 bg-card px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Git 面板
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {scope === "git" && projectId ? (
        <>
          <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[11px] font-medium text-foreground">
              <GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{gitSummary?.branch || gitStatus?.branch || "工作区"}</span>
              {(gitSummary?.ahead ?? 0) > 0 ? (
                <span className="text-[10px] text-[var(--live-accent)] tabular-nums">
                  ↑{gitSummary!.ahead}
                </span>
              ) : null}
              {(gitSummary?.behind ?? 0) > 0 ? (
                <span className="text-[10px] text-amber-600 tabular-nums dark:text-amber-400">
                  ↓{gitSummary!.behind}
                </span>
              ) : null}
            </span>
            <span className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
              {gitLoading ? "同步中…" : `${gitFiles.length} 个未提交`}
            </span>
          </div>

          {!gitLoading && gitStatus && !gitStatus.isRepository ? (
            <div className="rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center text-xs text-muted-foreground">
              当前工程目录不是 Git 仓库
            </div>
          ) : !gitLoading && gitFiles.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
              <CheckCircle2 className="mx-auto mb-2 size-5 text-[var(--live-accent)]" />
              <p className="text-xs font-semibold text-foreground">工作区干净</p>
              <p className="mt-1 text-[11px] text-muted-foreground">
                有文件改动时会通过实时通道自动刷新此处列表。
              </p>
            </div>
          ) : (
            <>
              <div className="space-y-2 rounded-xl border border-border/80 bg-card p-2.5">
                <textarea
                  rows={2}
                  value={commitMessage}
                  onChange={(event) => setCommitMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                      event.preventDefault();
                      void quickCommit(stagedGitFiles.length);
                    }
                  }}
                  placeholder={
                    stagedGitFiles.length > 0
                      ? "输入提交说明（⌘/Ctrl + Enter 快速提交）…"
                      : "先点击 + 暂存文件，或点下方「暂存全部」后提交…"
                  }
                  className="w-full resize-none rounded-lg border border-border/75 bg-background px-2.5 py-1.5 text-xs leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:border-[var(--live-accent-border)] focus:outline-none"
                />
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-muted-foreground">
                    <span className="font-mono tabular-nums">
                      已暂存 {stagedGitFiles.length}/{gitFiles.length}
                    </span>
                    {unstagedGitFiles.length > 0 ? (
                      <button
                        type="button"
                        disabled={Boolean(busyPath) || Boolean(gitAction)}
                        onClick={() =>
                          void stageAllUnstaged(unstagedGitFiles.map((file) => file.path))
                        }
                        className="rounded-md border border-border/75 bg-background px-1.5 py-0.5 font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
                      >
                        {gitAction === "stage-all" ? "暂存中…" : "暂存全部"}
                      </button>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={
                        stagedGitFiles.length === 0 || Boolean(busyPath) || Boolean(gitAction)
                      }
                      onClick={() => void suggestCommit()}
                      title="AI 根据已暂存改动生成提交说明"
                      className="inline-flex h-6 items-center gap-1 rounded-md border border-border/75 bg-background px-2 text-[10.5px] font-medium text-muted-foreground transition-colors hover:text-foreground disabled:opacity-45"
                    >
                      {gitAction === "suggest" ? (
                        <LoaderCircle className="size-3 animate-spin" />
                      ) : (
                        <Sparkles className="size-3" />
                      )}
                      <span>AI 生成</span>
                    </button>
                    <button
                      type="button"
                      disabled={
                        stagedGitFiles.length === 0 ||
                        !commitMessage.trim() ||
                        Boolean(busyPath) ||
                        Boolean(gitAction)
                      }
                      onClick={() => void quickCommit(stagedGitFiles.length)}
                      className="inline-flex h-6 items-center gap-1 rounded-md bg-foreground px-2.5 text-[10.5px] font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-40"
                    >
                      {gitAction === "commit" ? (
                        <LoaderCircle className="size-3 animate-spin" />
                      ) : (
                        <GitCommitHorizontal className="size-3" />
                      )}
                      <span>提交</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                {gitFiles.map((file) => {
                  const expanded = Boolean(gitOpenPaths[file.path]);
                  const badge = gitBadgeCode(file);
                  const fullyStaged = file.staged && !file.unstaged;
                  const canDiscard = file.unstaged && !file.conflict;
                  return (
                    <div
                      key={file.path}
                      className="overflow-hidden rounded-xl border border-border/80 bg-card"
                    >
                      <div className="flex items-center gap-1 px-2.5 py-2">
                        <button
                          type="button"
                          onClick={() => void toggleGitDiff(file)}
                          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                        >
                          <ChevronRight
                            className={cn(
                              "size-3.5 shrink-0 text-muted-foreground transition-transform",
                              expanded && "rotate-90"
                            )}
                          />
                          <span
                            className={cn(
                              "inline-grid size-4 shrink-0 place-items-center rounded font-mono text-[10px] font-semibold",
                              file.conflict
                                ? "bg-destructive/15 text-destructive"
                                : fullyStaged
                                  ? "bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                                  : "bg-muted text-foreground"
                            )}
                          >
                            {badge}
                          </span>
                          <span
                            className="min-w-0 flex-1 truncate font-mono text-[11px] text-foreground"
                            title={file.path}
                          >
                            {file.path}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={busyPath === file.path || Boolean(gitAction)}
                          onClick={() => void toggleStage(file)}
                          title={fullyStaged ? "取消暂存" : "暂存文件"}
                          aria-label={fullyStaged ? `取消暂存 ${file.path}` : `暂存 ${file.path}`}
                          className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
                        >
                          {fullyStaged ? <Minus className="size-3" /> : <Plus className="size-3" />}
                        </button>
                        {canDiscard ? (
                          <button
                            type="button"
                            disabled={busyPath === file.path || Boolean(gitAction)}
                            onClick={() => void discardFile(file)}
                            title="丢弃本地修改"
                            aria-label={`丢弃修改 ${file.path}`}
                            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50"
                          >
                            <RotateCcw className="size-3" />
                          </button>
                        ) : null}
                        {onOpenFile ? (
                          <button
                            type="button"
                            onClick={() => onOpenFile(file.path, null)}
                            title="在文件面板打开"
                            aria-label={`打开 ${file.path}`}
                            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          >
                            <ExternalLink className="size-3" />
                          </button>
                        ) : null}
                      </div>
                      {expanded ? (
                        <div className="border-t border-border/70 p-2">
                          {gitDiffs[file.path] ? (
                            <GitDiffView diff={gitDiffs[file.path]!} path={file.path} />
                          ) : (
                            <div className="py-3 text-center font-mono text-[11px] text-muted-foreground">
                              正在加载差异…
                            </div>
                          )}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </>
      ) : !files.length ? (
        <div className="flex flex-1 items-center justify-center py-6">
          <div className="w-full rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
            <FileCode2 className="mx-auto mb-2.5 size-6 text-muted-foreground/70" />
            <p className="text-xs font-semibold text-foreground">当前对话暂无文件改动</p>
            <p className="mt-1 text-[11.5px] text-muted-foreground">
              {gitCount > 0
                ? `仓库当前有 ${gitCount} 个未提交改动，可切换到上方「仓库 Git」查看。`
                : "编辑或新建文件后，这里会自动汇总变更列表与 Diff 预览。"}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="space-y-1.5 rounded-xl border border-border/80 bg-card px-3 py-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-foreground">共 {files.length} 个文件</span>
              {totalAdded > 0 || totalRemoved > 0 ? (
                <span className="font-mono text-[11px] tabular-nums">
                  <span className="text-[var(--live-accent)]">+{totalAdded}</span>
                  <span className="mx-1 text-muted-foreground">/</span>
                  <span className="text-destructive">-{totalRemoved}</span>
                </span>
              ) : null}
            </div>
            {totalAdded + totalRemoved > 0 ? (
              <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <span
                  className="h-full bg-[var(--live-accent)] transition-all"
                  style={{ width: `${Math.round((totalAdded / (totalAdded + totalRemoved)) * 100)}%` }}
                />
                <span
                  className="h-full bg-destructive/80 transition-all"
                  style={{
                    width: `${Math.round((totalRemoved / (totalAdded + totalRemoved)) * 100)}%`
                  }}
                />
              </div>
            ) : null}
          </div>
          <div className="space-y-2">
            {files.map((file) => {
              const expanded = openPaths[file.path] ?? files.length <= 2;
              return (
                <div
                  key={file.path}
                  className="overflow-hidden rounded-xl border border-border/80 bg-card"
                >
                  <div className="flex items-center gap-1.5 px-3 py-2">
                    <button
                      type="button"
                      onClick={() =>
                        setOpenPaths((current) => ({ ...current, [file.path]: !expanded }))
                      }
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <ChevronRight
                        className={cn(
                          "size-3.5 shrink-0 text-muted-foreground transition-transform",
                          expanded && "rotate-90"
                        )}
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] font-medium text-foreground">
                        {file.path}
                      </span>
                    </button>
                    {file.added > 0 || file.removed > 0 ? (
                      <span className="shrink-0 font-mono text-[10.5px] tabular-nums">
                        <span className="text-[var(--live-accent)]">+{file.added}</span>{" "}
                        <span className="text-destructive">-{file.removed}</span>
                      </span>
                    ) : null}
                    {onJumpToMessage && file.messageId ? (
                      <button
                        type="button"
                        onClick={() => onJumpToMessage(file.messageId!)}
                        title="定位到主对话流"
                        aria-label={`定位 ${file.path}`}
                        className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <LocateFixed className="size-3" />
                      </button>
                    ) : null}
                    {onOpenFile ? (
                      <button
                        type="button"
                        onClick={() => onOpenFile(file.path, null)}
                        title="在文件面板打开"
                        aria-label={`打开 ${file.path}`}
                        className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                      >
                        <ExternalLink className="size-3" />
                      </button>
                    ) : null}
                  </div>
                  {expanded && file.diff ? (
                    <div className="border-t border-border/70 p-2">
                      <GitDiffView diff={file.diff} path={file.path} />
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </>
      )}
    </ScrollableWorkbenchPane>
  );
}

function SwarmTopologyCard({
  agents,
  clientType
}: {
  agents: AgentEntry[];
  clientType?: ClientType | undefined;
}) {
  const visible = agents.slice(0, 6);
  const runningCount = agents.filter(isAgentAlive).length;
  if (!visible.length) return null;

  return (
    <section className="mx-3 mt-2.5 shrink-0 overflow-hidden rounded-xl border border-border/80 bg-card p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
          <Network className="size-3.5 text-[var(--live-accent)]" />
          <span>代理协作拓扑</span>
        </span>
        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
          {runningCount} 活跃 / {agents.length} 总计
        </span>
      </div>
      <div className="relative flex flex-col items-center gap-2">
        <div className="relative z-[1] inline-flex items-center gap-1.5 rounded-full border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-2.5 py-1 text-[10.5px] font-semibold text-foreground">
          <ClientIcon client={clientType} />
          <span>主控编排</span>
          {runningCount > 0 ? (
            <span className="omni-pulse-dot live-accent-dot size-1.5 rounded-full" />
          ) : null}
        </div>
        <svg
          aria-hidden="true"
          viewBox="0 0 240 26"
          className="-my-1.5 h-6 w-full max-w-[240px] overflow-visible"
        >
          {visible.map((agent, idx) => {
            const count = visible.length;
            const targetX = count === 1 ? 120 : 22 + (idx / (count - 1)) * 196;
            const alive = isAgentAlive(agent);
            return (
              <path
                key={`${agent.runId}:${agent.id}`}
                d={`M 120 0 C 120 14, ${targetX} 12, ${targetX} 26`}
                fill="none"
                stroke={alive ? "var(--live-accent)" : "var(--border)"}
                strokeWidth={alive ? 1.6 : 1.1}
                className={alive ? "omni-swarm-flow" : undefined}
              />
            );
          })}
        </svg>
        <div
          className="grid w-full gap-1.5"
          style={{ gridTemplateColumns: `repeat(${Math.min(visible.length, 3)}, minmax(0, 1fr))` }}
        >
          {visible.map((agent) => {
            const alive = isAgentAlive(agent);
            return (
              <div
                key={`${agent.runId}:${agent.id}`}
                className={cn(
                  "flex min-w-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[10px]",
                  alive
                    ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-foreground"
                    : "border-border/75 bg-background/80 text-muted-foreground"
                )}
              >
                <span
                  className={cn(
                    "size-1.5 shrink-0 rounded-full",
                    alive ? "omni-pulse-dot live-accent-dot" : "bg-muted-foreground/45"
                  )}
                />
                <span className="min-w-0 flex-1 truncate font-mono">{agent.name}</span>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function LiveTerminalTab({
  project,
  onOpenTerminalTab
}: {
  project?: Project | undefined;
  onOpenTerminalTab?: (() => void) | undefined;
}) {
  if (!project) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
          <Terminal className="mx-auto mb-2.5 size-6 text-muted-foreground/70" />
          <p className="text-xs font-semibold text-foreground">未选择工程</p>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            打开任意工程后，可直接在右侧并排操作真实项目终端。
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <Suspense
        fallback={
          <div className="grid h-full place-items-center text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2">
              <LoaderCircle className="size-3.5 animate-spin" /> 正在连接并排终端…
            </span>
          </div>
        }
      >
        <EmbeddedTerminalPanel
          key={`workbench-term:${project.id}:${project.realPath}`}
          project={project}
          compact
          onOpenFullTerminal={onOpenTerminalTab}
        />
      </Suspense>
    </div>
  );
}

function LiveOutlineTab({
  items,
  events,
  onJumpToMessage
}: {
  items: SessionOutlineItem[];
  events: TimelineItem[];
  onJumpToMessage?: ((messageId: string) => void) | undefined;
}) {
  const [query, setQuery] = useState("");
  const telemetryMap = useMemo(() => computeOutlineTelemetry(events), [events]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items
      .map((item, idx) => ({ item, turnNumber: idx + 1, stats: telemetryMap.get(item.id) }))
      .filter(({ item }) => !q || item.title.toLowerCase().includes(q));
  }, [items, query, telemetryMap]);

  if (!items.length) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
          <ListOrdered className="mx-auto mb-2.5 size-6 text-muted-foreground/70" />
          <p className="text-xs font-semibold text-foreground">暂无对话大纲</p>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            发送第一条消息后，这里会自动生成按轮次索引的快捷目录。
          </p>
        </div>
      </div>
    );
  }

  return (
    <ScrollableWorkbenchPane
      hintLabel="向下滚动查看更多轮次"
      watchKey={`${items.length}:${filtered.length}`}
    >
      <div className="flex shrink-0 items-center gap-1.5 rounded-lg border border-border/80 bg-card px-2.5 py-1.5">
        <Search className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`搜索 ${items.length} 条对话轮次…`}
          className="min-w-0 flex-1 bg-transparent text-xs outline-none"
        />
        {query ? (
          <button
            type="button"
            onClick={() => setQuery("")}
            aria-label="清空大纲搜索"
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="size-3" />
          </button>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-6 text-center text-xs text-muted-foreground">
          没有匹配的轮次
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border/80 bg-card divide-y divide-border/70">
          {filtered.map(({ item, turnNumber, stats }) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onJumpToMessage?.(item.id)}
              className="flex w-full items-start gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/45"
            >
              <span className="mt-0.5 inline-flex h-4 shrink-0 items-center rounded bg-muted px-1 font-mono text-[10px] font-medium text-muted-foreground tabular-nums">
                #{String(turnNumber).padStart(2, "0")}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block line-clamp-2 text-xs leading-snug text-foreground/90">
                  {item.title}
                </span>
                {stats && (stats.tools > 0 || stats.files > 0 || stats.errors > 0) ? (
                  <span className="mt-1 flex flex-wrap items-center gap-1 font-mono text-[9.5px] tabular-nums">
                    {stats.tools > 0 ? (
                      <span className="rounded bg-muted px-1 py-0.5 text-muted-foreground">
                        {stats.tools} 工具
                      </span>
                    ) : null}
                    {stats.files > 0 ? (
                      <span className="rounded bg-[var(--live-accent-soft)] px-1 py-0.5 text-[var(--live-accent)]">
                        {stats.files} 文件
                      </span>
                    ) : null}
                    {stats.errors > 0 ? (
                      <span className="rounded bg-destructive/12 px-1 py-0.5 text-destructive">
                        {stats.errors} 报错
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </span>
              {item.createdAt ? (
                <span className="mt-0.5 shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                  {formatMessageTime(item.createdAt)}
                </span>
              ) : null}
            </button>
          ))}
        </div>
      )}
    </ScrollableWorkbenchPane>
  );
}

export type LiveWorkbenchProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: LiveWorkbenchMode;
  onModeChange: (mode: LiveWorkbenchMode) => void;
  width: number;
  onWidthChange: (width: number) => void;
  activeTab: LiveWorkbenchTab;
  onTabChange: (tab: LiveWorkbenchTab) => void;
  projectId?: string | undefined;
  project?: Project | undefined;
  gitSummary?: GitStatusSummary | null | undefined;
  outlineItems?: SessionOutlineItem[] | undefined;
  contextEstimate?: string | null | undefined;
  events: TimelineItem[];
  runState: RunState | null;
  clientType?: ClientType | undefined;
  runTokenLabel?: string | undefined;
  runFirstResponse?: string | undefined;
  agentProps: AgentTeamSharedProps;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
  onOpenGitTab?: (() => void) | undefined;
  onOpenTerminalTab?: (() => void) | undefined;
  onOpenTaskBoard?: (() => void) | undefined;
  onRespondApproval?: ((approvalId: string, decision: "accept" | "decline") => void) | undefined;
  onStopRun?: (() => void) | undefined;
};

function WorkbenchInner({
  activeTab,
  onTabChange,
  mode,
  onModeChange,
  onCollapse,
  width,
  onToggleWideWidth,
  projectId,
  project,
  gitSummary,
  outlineItems = [],
  contextEstimate,
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  agentProps,
  onOpenFile,
  onJumpToMessage,
  onOpenGitTab,
  onOpenTerminalTab,
  onOpenTaskBoard,
  onRespondApproval,
  onStopRun,
  isOverlay = false
}: {
  activeTab: LiveWorkbenchTab;
  onTabChange: (tab: LiveWorkbenchTab) => void;
  mode: LiveWorkbenchMode;
  onModeChange: (mode: LiveWorkbenchMode) => void;
  onCollapse?: (() => void) | undefined;
  width?: number | undefined;
  onToggleWideWidth?: (() => void) | undefined;
  projectId?: string | undefined;
  project?: Project | undefined;
  gitSummary?: GitStatusSummary | null | undefined;
  outlineItems?: SessionOutlineItem[] | undefined;
  contextEstimate?: string | null | undefined;
  events: TimelineItem[];
  runState: RunState | null;
  clientType?: ClientType | undefined;
  runTokenLabel?: string | undefined;
  runFirstResponse?: string | undefined;
  agentProps: AgentTeamSharedProps;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  onJumpToMessage?: ((messageId: string) => void) | undefined;
  onOpenGitTab?: (() => void) | undefined;
  onOpenTerminalTab?: (() => void) | undefined;
  onOpenTaskBoard?: (() => void) | undefined;
  onRespondApproval?: ((approvalId: string, decision: "accept" | "decline") => void) | undefined;
  onStopRun?: (() => void) | undefined;
  isOverlay?: boolean;
}) {
  const host = useOmniKernel();
  const kernel = isSafeMode() ? null : host;
  useRegionRevision(kernel);
  const views = kernel?.regions.getSlotItems<OmniWorkbenchViewSpec>("views:workbench.right") ?? [];
  const viewKey = (v: typeof views[number]) => `plugin:${v.pluginId}:${v.id}` as const;
  const selected = views.find(view => viewKey(view) === activeTab);
  const PluginView = selected?.item.component;
  useEffect(() => {
    if (activeTab.startsWith("plugin:") && !selected) onTabChange("live");
  }, [activeTab, selected, onTabChange]);
  const summary = useMemo(() => extractLiveTurnSummary(events), [events]);
  const runningAgents = useMemo(
    () => agentProps.agents.filter(isAgentAlive),
    [agentProps.agents]
  );
  const changesBadge = Math.max(summary.files.length, gitSummary?.changedCount ?? 0) || null;
  const isWide = (width ?? LIVE_WORKBENCH_DEFAULT_WIDTH) >= LIVE_WORKBENCH_WIDE_WIDTH - 24;

  const jumpAndCloseOverlay = onJumpToMessage
    ? (messageId: string) => {
        onJumpToMessage(messageId);
        if (isOverlay) onCollapse?.();
      }
    : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-sidebar">
      <div className="flex shrink-0 flex-col gap-1.5 border-b border-border/80 bg-background px-2.5 py-2">
        {!isOverlay ? (
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-semibold text-foreground">
              {runState?.status === "running" ? (
                <span
                  aria-hidden="true"
                  className="omni-pulse-dot live-accent-dot size-1.5 shrink-0 rounded-full"
                />
              ) : (
                <PanelRight className="size-3.5 shrink-0 text-muted-foreground" />
              )}
              <span className="truncate">实时工作台</span>
            </div>
            <div className="flex shrink-0 items-center gap-0.5">
              {onToggleWideWidth ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 rounded-md text-muted-foreground hover:text-foreground"
                  aria-label={isWide ? "恢复标准宽度" : "加宽工作台"}
                  title={isWide ? "切换工作台宽度 (388/560/700px)" : "加宽工作台看终端与 Diff"}
                  onClick={onToggleWideWidth}
                >
                  <ArrowLeftRight className="size-3.5" />
                </Button>
              ) : null}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-6 rounded-md text-muted-foreground hover:text-foreground"
                    aria-label="工作台显示偏好"
                    title="工作台显示偏好"
                  >
                    <SlidersHorizontal className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56 rounded-xl">
                  <DropdownMenuLabel className="text-[11px] text-muted-foreground">
                    右侧工作台显示方式
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {MODE_OPTIONS.map((option) => (
                    <DropdownMenuItem
                      key={option.value}
                      onSelect={() => onModeChange(option.value)}
                      className="flex flex-col items-start gap-0.5 py-2"
                    >
                      <span className="flex w-full items-center justify-between gap-2 text-xs font-medium">
                        <span>{option.label}</span>
                        {mode === option.value ? (
                          <Check className="size-3.5 text-foreground" />
                        ) : null}
                      </span>
                      <span className="text-[10.5px] text-muted-foreground">{option.hint}</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              {onCollapse ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-6 rounded-md text-muted-foreground hover:text-foreground"
                  aria-label="收起工作台"
                  title="收起为右侧状态轨"
                  onClick={onCollapse}
                >
                  <PanelRightClose className="size-3.5" />
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
        <SlidingSegmentedControl
          ariaLabel="实时工作台视图"
          size="sm"
          value={activeTab}
          onChange={onTabChange}
          className="is-workbench-tabs border border-border/75 bg-muted/55"
          options={[
            {
              value: "live",
              label: "实时",
              shortLabel: "实时",
              badge: runState?.status === "running" ? "•" : summary.pendingApprovals.length || null
            },
            {
              value: "changes",
              label: "变更",
              shortLabel: "变更",
              badge: changesBadge
            },
            {
              value: "terminal",
              label: "终端",
              shortLabel: "终端",
              badge: null
            },
            {
              value: "agents",
              label: "子代理",
              shortLabel: "代理",
              badge: runningAgents.length || agentProps.agents.length || null
            },
            {
              value: "outline",
              label: "大纲",
              shortLabel: "大纲",
              badge: outlineItems.length || null
            }
          ]}
        />
      </div>

      {views.length > 0 && (
        <div className="flex shrink-0 gap-1 overflow-x-auto border-b px-2 py-1">
          {views.map(view => (
            <button key={viewKey(view)} type="button" aria-pressed={selected === view}
              className="shrink-0 rounded-md px-2 py-1 text-xs hover:bg-muted aria-pressed:bg-accent"
              onClick={() => onTabChange(viewKey(view))}>
              {view.item.title}
            </button>
          ))}
        </div>
      )}
      {selected && PluginView && kernel ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <RegionFaultBoundary key={activeTab} regionId="views:workbench.right" pluginId={selected.pluginId}
            fallback={null} onFault={(pid, rid, error) => void kernel.reportPluginRenderFault(pid, rid, error)}>
            <PluginView projectId={projectId || null} sessionId={agentProps.sessionId || null} />
          </RegionFaultBoundary>
        </div>
      ) : activeTab === "live" || activeTab.startsWith("plugin:") ? (
        <LiveExecutionTab
          events={events}
          runState={runState}
          clientType={clientType}
          runTokenLabel={runTokenLabel}
          runFirstResponse={runFirstResponse}
          contextEstimate={contextEstimate}
          runningAgents={runningAgents}
          onSwitchToAgents={() => onTabChange("agents")}
          onOpenFile={onOpenFile}
          onJumpToMessage={jumpAndCloseOverlay}
          onOpenTaskBoard={onOpenTaskBoard}
          onRespondApproval={onRespondApproval}
          onStopRun={onStopRun}
          onInsertPrompt={agentProps.onInsertPrompt}
        />
      ) : activeTab === "terminal" ? (
        <LiveTerminalTab
          project={project}
          onOpenTerminalTab={
            onOpenTerminalTab
              ? () => {
                  onOpenTerminalTab();
                  if (isOverlay) onCollapse?.();
                }
              : undefined
          }
        />
      ) : activeTab === "agents" ? (
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <SwarmTopologyCard agents={agentProps.agents} clientType={clientType} />
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <AgentTeamPanel
              {...agentProps}
              active
              onCloseOverlay={isOverlay ? onCollapse : undefined}
            />
          </div>
        </div>
      ) : activeTab === "changes" ? (
        <LiveChangesTab
          projectId={projectId}
          gitSummary={gitSummary}
          files={summary.files}
          totalAdded={summary.totalAdded}
          totalRemoved={summary.totalRemoved}
          onOpenFile={(path, line) => {
            onOpenFile?.(path, line);
            if (isOverlay) onCollapse?.();
          }}
          onJumpToMessage={jumpAndCloseOverlay}
          onOpenGitTab={() => {
            onOpenGitTab?.();
            if (isOverlay) onCollapse?.();
          }}
          onInsertPrompt={agentProps.onInsertPrompt}
        />
      ) : (
        <LiveOutlineTab
          items={outlineItems}
          events={events}
          onJumpToMessage={jumpAndCloseOverlay}
        />
      )}
    </div>
  );
}

/** Header toggle pill — unified single entry for Live Execution + Sub-Agents + Changes */
export function LiveWorkbenchTrigger({
  open,
  onToggle,
  running,
  runningAgentsCount,
  totalAgentsCount,
  stale
}: {
  open: boolean;
  onToggle: () => void;
  running: boolean;
  runningAgentsCount: number;
  totalAgentsCount: number;
  stale: boolean;
}) {
  const activeCount = runningAgentsCount;
  const isLive = running || activeCount > 0;
  const tooltip = stale
    ? "工作台 · 子代理状态读取异常"
    : running
      ? `实时工作台 · 任务运行中${activeCount ? ` · ${activeCount} 个子代理` : ""}`
      : totalAgentsCount > 0
        ? `工作台 · ${totalAgentsCount} 条子代理记录 · 点击${open ? "收起" : "展开"}`
        : `工作台 · 实时执行 / 子代理 / 变更（点击${open ? "收起" : "展开"}）`;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onToggle}
          aria-pressed={open}
          aria-label={`工作台与代理协作，${runningAgentsCount} 个运行中，共 ${totalAgentsCount} 个`}
          className={cn(
            "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors active:scale-[0.97] sm:h-7 sm:px-2.5",
            stale
              ? "border-destructive/35 bg-destructive/8 text-destructive"
              : open
                ? "border-foreground/20 bg-muted text-foreground"
                : isLive
                  ? "border-border/80 bg-card text-foreground hover:bg-muted"
                  : "border-border/70 bg-muted/45 text-muted-foreground hover:bg-muted hover:text-foreground"
          )}
        >
          {isLive && !stale ? (
            <span
              aria-hidden="true"
              className="omni-pulse-dot live-accent-dot size-1.5 shrink-0 rounded-full"
            />
          ) : (
            <PanelRight className="size-3.5 shrink-0" />
          )}
          <span className="hidden xl:inline">工作台</span>
          {activeCount > 0 ? (
            <span className="inline-flex items-center gap-0.5 font-mono text-[11px] tabular-nums">
              <Network className="size-3 opacity-80" />
              {activeCount}
            </span>
          ) : null}
        </button>
      </TooltipTrigger>
      <TooltipContent side="bottom">{tooltip}</TooltipContent>
    </Tooltip>
  );
}

/** Desktop docked resizable Live Workbench (>= 1280px) with 40px collapsed icon rail */
export function LiveWorkbenchDesktopPanel({
  open,
  onOpenChange,
  mode,
  onModeChange,
  width,
  onWidthChange,
  activeTab,
  onTabChange,
  projectId,
  project,
  gitSummary,
  outlineItems = [],
  contextEstimate,
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  agentProps,
  onOpenFile,
  onJumpToMessage,
  onOpenGitTab,
  onOpenTerminalTab,
  onOpenTaskBoard,
  onRespondApproval,
  onStopRun
}: LiveWorkbenchProps) {
  const [dragging, setDragging] = useState(false);
  const summary = useMemo(() => extractLiveTurnSummary(events), [events]);
  const runningAgentsCount = useMemo(
    () => agentProps.agents.filter(isAgentAlive).length,
    [agentProps.agents]
  );
  const changesCount = Math.max(summary.files.length, gitSummary?.changedCount ?? 0);

  const toggleWideWidth = () => {
    if (width < LIVE_WORKBENCH_WIDE_WIDTH - 24) {
      onWidthChange(LIVE_WORKBENCH_WIDE_WIDTH);
    } else if (width < LIVE_WORKBENCH_ULTRA_WIDTH - 24) {
      onWidthChange(LIVE_WORKBENCH_ULTRA_WIDTH);
    } else {
      onWidthChange(LIVE_WORKBENCH_DEFAULT_WIDTH);
    }
  };

  const onResizeStart = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    setDragging(true);
    const onMove = (moveEvent: PointerEvent) => {
      onWidthChange(clampLiveWorkbenchWidth(startWidth + (startX - moveEvent.clientX)));
    };
    const onUp = () => {
      setDragging(false);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  if (!open) {
    const railItems: Array<{
      tab: LiveWorkbenchTab;
      label: string;
      icon: typeof Activity;
      badge: number | null;
      pulse?: boolean;
    }> = [
      {
        tab: "live",
        label: "实时执行",
        icon: Activity,
        badge: summary.pendingApprovals.length || null,
        pulse: runState?.status === "running"
      },
      {
        tab: "changes",
        label: "变更与 Git",
        icon: GitCompare,
        badge: changesCount || null
      },
      {
        tab: "terminal",
        label: "并排终端",
        icon: Terminal,
        badge: null
      },
      {
        tab: "agents",
        label: "子代理",
        icon: Network,
        badge: runningAgentsCount || agentProps.agents.length || null
      },
      {
        tab: "outline",
        label: "对话大纲",
        icon: ListOrdered,
        badge: outlineItems.length || null
      }
    ];
    return (
      <aside
        aria-label="右侧工作台快捷轨"
        className="hidden w-10 shrink-0 flex-col items-center gap-1.5 border-l border-border/80 bg-sidebar/80 py-2.5 xl:flex"
      >
        {railItems.map((item) => {
          const Icon = item.icon;
          return (
            <Tooltip key={item.tab}>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => {
                    onTabChange(item.tab);
                    onOpenChange(true);
                  }}
                  aria-label={`打开${item.label}`}
                  className={cn(
                    "relative grid size-7 shrink-0 place-items-center rounded-lg border transition-colors",
                    item.pulse
                      ? "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                      : "border-transparent text-muted-foreground hover:border-border/75 hover:bg-muted/65 hover:text-foreground"
                  )}
                >
                  <Icon className="size-3.5 shrink-0" />
                  {item.pulse ? (
                    <span
                      aria-hidden="true"
                      className="omni-pulse-dot live-accent-dot absolute -top-0.5 -right-0.5 size-1.5 rounded-full"
                    />
                  ) : item.badge ? (
                    <span className="absolute -top-1 -right-1 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-foreground px-1 font-mono text-[8.5px] font-semibold text-background tabular-nums">
                      {item.badge > 99 ? "99+" : item.badge}
                    </span>
                  ) : null}
                </button>
              </TooltipTrigger>
              <TooltipContent side="left">
                {item.label}
                {item.badge ? ` (${item.badge})` : ""}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </aside>
    );
  }

  return (
    <aside
      aria-label="实时工作台"
      style={{ width }}
      className="live-workbench-panel hidden shrink-0 xl:flex"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="调整工作台宽度（双击切换宽窄视图）"
        title="拖拽调整宽度，双击切换标准/宽视图"
        onPointerDown={onResizeStart}
        onDoubleClick={toggleWideWidth}
        className={cn("live-workbench-resize", dragging && "is-dragging")}
      />
      <WorkbenchInner
        activeTab={activeTab}
        onTabChange={onTabChange}
        mode={mode}
        onModeChange={onModeChange}
        onCollapse={() => onOpenChange(false)}
        width={width}
        onToggleWideWidth={toggleWideWidth}
        projectId={projectId}
        project={project}
        gitSummary={gitSummary}
        outlineItems={outlineItems}
        contextEstimate={contextEstimate}
        events={events}
        runState={runState}
        clientType={clientType}
        runTokenLabel={runTokenLabel}
        runFirstResponse={runFirstResponse}
        agentProps={agentProps}
        onOpenFile={onOpenFile}
        onJumpToMessage={onJumpToMessage}
        onOpenGitTab={onOpenGitTab}
        onOpenTerminalTab={onOpenTerminalTab}
        onOpenTaskBoard={onOpenTaskBoard}
        onRespondApproval={onRespondApproval}
        onStopRun={onStopRun}
      />
    </aside>
  );
}

/** Narrow desktop / tablet Sheet (640px ~ 1279px) & Mobile iOS Vaul Drawer (< 640px) */
export function LiveWorkbenchOverlay({
  open,
  onOpenChange,
  isMobile,
  mode,
  onModeChange,
  activeTab,
  onTabChange,
  projectId,
  project,
  gitSummary,
  outlineItems,
  contextEstimate,
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  agentProps,
  onOpenFile,
  onJumpToMessage,
  onOpenGitTab,
  onOpenTerminalTab,
  onOpenTaskBoard,
  onRespondApproval,
  onStopRun
}: Omit<LiveWorkbenchProps, "width" | "onWidthChange"> & { isMobile: boolean }) {
  if (isMobile) {
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px]" />
          <Drawer.Content className="fixed inset-x-0 bottom-0 z-50 flex h-[78dvh] max-h-[78dvh] flex-col overflow-hidden rounded-t-3xl border-t border-border bg-sidebar shadow-2xl outline-none">
            <div className="flex shrink-0 flex-col items-center bg-background pt-2.5 pb-1">
              <div className="h-1 w-9 rounded-full bg-border" />
              <Drawer.Title className="sr-only">实时工作台</Drawer.Title>
              <Drawer.Description className="sr-only">
                查看实时思考流、命令输出、并排终端、子代理协作、仓库变更与对话大纲
              </Drawer.Description>
            </div>
            <WorkbenchInner
              activeTab={activeTab}
              onTabChange={onTabChange}
              mode={mode}
              onModeChange={onModeChange}
              onCollapse={() => onOpenChange(false)}
              projectId={projectId}
              project={project}
              gitSummary={gitSummary}
              outlineItems={outlineItems}
              contextEstimate={contextEstimate}
              events={events}
              runState={runState}
              clientType={clientType}
              runTokenLabel={runTokenLabel}
              runFirstResponse={runFirstResponse}
              agentProps={agentProps}
              onOpenFile={onOpenFile}
              onJumpToMessage={onJumpToMessage}
              onOpenGitTab={onOpenGitTab}
              onOpenTerminalTab={onOpenTerminalTab}
              onOpenTaskBoard={onOpenTaskBoard}
              onRespondApproval={onRespondApproval}
              onStopRun={onStopRun}
              isOverlay
            />
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.Root>
    );
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        className="flex h-dvh w-full flex-col gap-0 p-0 sm:max-w-md motion-reduce:animate-none"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>实时工作台</SheetTitle>
          <SheetDescription>查看实时思考流、命令输出、并排终端、子代理协作、仓库变更与对话大纲</SheetDescription>
        </SheetHeader>
        <WorkbenchInner
          activeTab={activeTab}
          onTabChange={onTabChange}
          mode={mode}
          onModeChange={onModeChange}
          onCollapse={() => onOpenChange(false)}
          projectId={projectId}
          project={project}
          gitSummary={gitSummary}
          outlineItems={outlineItems}
          contextEstimate={contextEstimate}
          events={events}
          runState={runState}
          clientType={clientType}
          runTokenLabel={runTokenLabel}
          runFirstResponse={runFirstResponse}
          agentProps={agentProps}
          onOpenFile={onOpenFile}
          onJumpToMessage={onJumpToMessage}
          onOpenGitTab={onOpenGitTab}
          onOpenTerminalTab={onOpenTerminalTab}
          onOpenTaskBoard={onOpenTaskBoard}
          onRespondApproval={onRespondApproval}
          onStopRun={onStopRun}
          isOverlay
        />
      </SheetContent>
    </Sheet>
  );
}

const MOBILE_LIVE_EXPANDED_KEY = "codex-omni:mobile-live:expanded";

function loadMobileLiveExpanded(): boolean {
  try {
    const raw = localStorage.getItem(MOBILE_LIVE_EXPANDED_KEY);
    if (raw === "0") return false;
    if (raw === "1") return true;
  } catch {
    // ignore storage failures
  }
  return true;
}

function persistMobileLiveExpanded(expanded: boolean) {
  try {
    localStorage.setItem(MOBILE_LIVE_EXPANDED_KEY, expanded ? "1" : "0");
  } catch {
    // ignore storage failures
  }
}

function tailLines(text: string, maxLines = 18, maxChars = 1200) {
  const trimmed = text.trim();
  if (!trimmed) return "";
  const clipped = trimmed.length > maxChars ? trimmed.slice(-maxChars) : trimmed;
  const lines = clipped.split("\n");
  return lines.length > maxLines ? lines.slice(-maxLines).join("\n") : clipped;
}

/** Mobile & narrow-screen collapsible inline live thinking & execution preview card */
export function MobileLiveIsland({
  events,
  runState,
  agents,
  onOpen
}: {
  events: TimelineItem[];
  runState: RunState | null;
  agents: AgentEntry[];
  onOpen: (tab: LiveWorkbenchTab) => void;
}) {
  const isRunning = runState?.status === "running";
  const now = useLiveNow(isRunning);
  const summary = useMemo(() => extractLiveTurnSummary(events), [events]);
  const runningAgents = useMemo(() => agents.filter(isAgentAlive), [agents]);
  const [expanded, setExpanded] = useState(loadMobileLiveExpanded);
  const [manualPane, setManualPane] = useState<"reasoning" | "step" | null>(null);
  const previewScrollRef = useRef<HTMLDivElement | null>(null);

  const latestSegment = summary.reasoningSegments.at(-1) ?? null;
  const hasReasoning = Boolean(latestSegment?.text.trim());
  const hasStep = Boolean(summary.activeStep);
  const hasBothPanes = hasReasoning && hasStep;

  // Auto-follow whichever stream is actively updating unless user pinned a pane
  const autoPane: "reasoning" | "step" = summary.reasoningStreaming
    ? "reasoning"
    : summary.activeStep?.running
      ? "step"
      : hasReasoning
        ? "reasoning"
        : "step";
  const activePane: "reasoning" | "step" =
    manualPane === "reasoning" && hasReasoning
      ? "reasoning"
      : manualPane === "step" && hasStep
        ? "step"
        : autoPane;

  // Reset manual pane override when a fresh run starts
  useEffect(() => {
    setManualPane(null);
  }, [runState?.startedAt]);

  const reasoningPreview = useMemo(
    () => (latestSegment ? tailLines(latestSegment.text, 16, 1000) : ""),
    [latestSegment]
  );
  const stepOutputPreview = useMemo(
    () => (summary.activeStep?.output ? tailLines(summary.activeStep.output, 14, 900) : ""),
    [summary.activeStep?.output]
  );

  // Auto-scroll inline preview to the newest streaming tail
  useEffect(() => {
    const node = previewScrollRef.current;
    if (!node || !expanded) return;
    node.scrollTop = node.scrollHeight;
  }, [expanded, activePane, reasoningPreview, stepOutputPreview, summary.activeStep?.id]);

  // Only show when actively running or sub-agents are alive (zero clutter when idle)
  if (!isRunning && runningAgents.length === 0) return null;

  const targetTab: LiveWorkbenchTab =
    !isRunning && runningAgents.length > 0 ? "agents" : "live";

  const headline = summary.reasoningStreaming
    ? "正在思考"
    : summary.activeStep?.running
      ? summary.activeStep.command
        ? "正在执行命令"
        : "正在调用工具"
      : runningAgents.length > 0
        ? `${runningAgents.length} 个子代理运行中`
        : "任务执行中";

  const elapsed = runState?.startedAt
    ? formatDuration(Math.max(0, now - runState.startedAt))
    : "";

  const metaChips = [
    summary.steps.length > 0 ? `${summary.steps.length} 步` : "",
    summary.files.length > 0 ? `${summary.files.length} 变更` : "",
    runningAgents.length > 0 ? `${runningAgents.length} 子代理` : ""
  ].filter(Boolean);

  const compactSummary =
    activePane === "reasoning" && latestSegment
      ? latestSegment.title
      : summary.activeStep?.title ||
        (latestSegment ? latestSegment.title : "") ||
        (runningAgents.length > 0
          ? runningAgents.map((a) => a.name || "子代理").slice(0, 2).join("、")
          : "");

  const toggleExpanded = () => {
    setExpanded((current) => {
      const next = !current;
      persistMobileLiveExpanded(next);
      return next;
    });
  };

  return (
    <div className="chat-content-width mx-auto w-full px-3 pb-1.5 sm:px-5 xl:hidden">
      <div
        data-mobile-live-card="true"
        className="relative overflow-hidden rounded-2xl border border-border/85 bg-card shadow-xs"
      >
        <BorderBeam active={isRunning} duration={6} />

        {/* Header Strip: Live status + elapsed + mini pane switch + collapse/expand + open drawer */}
        <div className="flex items-center gap-2 px-3 py-2">
          <button
            type="button"
            onClick={() => onOpen(targetTab)}
            className="flex min-w-0 flex-1 items-center gap-2 text-left"
          >
            <span className="omni-pulse-dot live-accent-dot size-2 shrink-0 rounded-full" />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <KokonutWaveText
                  text={headline}
                  className="truncate font-semibold text-foreground"
                />
                {elapsed ? (
                  <span className="shrink-0 font-mono text-[11px] font-medium text-muted-foreground tabular-nums">
                    {elapsed}
                  </span>
                ) : null}
                {metaChips.length > 0 ? (
                  <span className="hidden truncate font-mono text-[10px] font-normal text-muted-foreground/80 min-[360px]:inline">
                    · {metaChips.join(" · ")}
                  </span>
                ) : null}
              </span>
              {!expanded && compactSummary ? (
                <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted-foreground">
                  {compactSummary}
                </span>
              ) : null}
            </span>
          </button>

          {expanded && hasBothPanes ? (
            <div
              role="tablist"
              aria-label="切换实时预览内容"
              className="inline-flex shrink-0 items-center rounded-full border border-border/70 bg-muted/50 p-0.5 text-[10.5px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activePane === "reasoning"}
                onClick={() => setManualPane("reasoning")}
                className={cn(
                  "rounded-full px-2 py-0.5 font-medium transition-colors",
                  activePane === "reasoning"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground"
                )}
              >
                思考
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activePane === "step"}
                onClick={() => setManualPane("step")}
                className={cn(
                  "rounded-full px-2 py-0.5 font-medium transition-colors",
                  activePane === "step"
                    ? "bg-background text-foreground shadow-2xs"
                    : "text-muted-foreground"
                )}
              >
                执行
              </button>
            </div>
          ) : null}

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={toggleExpanded}
              aria-label={expanded ? "收起实时预览" : "展开实时预览"}
              aria-expanded={expanded}
              className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
            >
              {expanded ? <ChevronDown className="size-3.5" /> : <ChevronUp className="size-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => onOpen(targetTab)}
              aria-label="展开完整实时工作台"
              className="inline-flex size-7 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
            >
              <Maximize2 className="size-3.5" />
            </button>
          </div>
        </div>

        {/* Inline 3-4 line live stream preview body */}
        {expanded ? (
          <div className="border-t border-border/55 bg-muted/25">
            <button
              type="button"
              onClick={() => onOpen(targetTab)}
              aria-label="查看完整实时思考与执行详情"
              className="block w-full text-left active:bg-muted/45"
            >
              <div
                ref={previewScrollRef}
                className="subtle-scrollbar max-h-[5.4rem] overflow-y-auto overscroll-contain px-3 py-2"
              >
                {activePane === "reasoning" && latestSegment ? (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="inline-flex shrink-0 items-center rounded bg-foreground/8 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-foreground/85 tabular-nums">
                        #{String(latestSegment.index).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-foreground/90">
                        {latestSegment.title}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground tabular-nums">
                        {latestSegment.charCount} 字
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap break-words text-[12px] leading-[1.45] text-muted-foreground">
                      {reasoningPreview}
                    </p>
                  </div>
                ) : summary.activeStep ? (
                  <div className="space-y-1 font-mono text-[11px] leading-[1.45]">
                    <div className="flex items-center gap-1.5 text-foreground/90">
                      {summary.activeStep.command ? (
                        <SquareTerminal className="size-3 shrink-0 text-muted-foreground" />
                      ) : (
                        <Wrench className="size-3 shrink-0 text-muted-foreground" />
                      )}
                      <span className="min-w-0 flex-1 truncate font-medium">
                        {summary.activeStep.command
                          ? `$ ${summary.activeStep.title}`
                          : summary.activeStep.title}
                      </span>
                    </div>
                    {stepOutputPreview ? (
                      <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-[1.4] text-muted-foreground">
                        {stepOutputPreview}
                      </pre>
                    ) : (
                      <p className="text-[11px] text-muted-foreground/75">
                        {summary.activeStep.running ? "正在等待输出…" : "执行完成"}
                      </p>
                    )}
                  </div>
                ) : runningAgents.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {runningAgents.slice(0, 4).map((agent) => (
                      <span
                        key={agent.id}
                        className="inline-flex max-w-full items-center gap-1.5 rounded-full border border-border/70 bg-background/80 px-2 py-0.5 text-[11px] text-foreground"
                      >
                        <span
                          className={cn(
                            "size-1.5 shrink-0 rounded-full",
                            agent.status === "running"
                              ? "omni-pulse-dot bg-emerald-500 text-emerald-500"
                              : "bg-amber-500"
                          )}
                        />
                        <span className="truncate font-medium">
                          {agent.name || "子代理"}
                        </span>
                        <span className="shrink-0 text-[10px] text-muted-foreground">
                          {agent.status === "running" ? "运行中" : "待命中"}
                        </span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11.5px] text-muted-foreground">
                    正在等待模型首响，点击可查看完整实时工作台…
                  </p>
                )}
              </div>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
