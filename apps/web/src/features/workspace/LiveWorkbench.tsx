import type { AgentEntry, ClientType } from "@codex-omni/protocol";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import { Drawer } from "vaul";
import {
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Copy,
  ExternalLink,
  FileCode2,
  LoaderCircle,
  Maximize2,
  Network,
  PanelRight,
  PanelRightClose,
  SlidersHorizontal,
  SquareTerminal,
  Wrench
} from "lucide-react";
import { toast } from "sonner";
import { ClientIcon } from "@/components/ClientIcon";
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
import { copyTextToClipboard } from "@/lib/clipboard";
import { cn, formatMessageTime } from "@/lib/utils";
import type { TimelineItem } from "@/types";
import { AgentTeamPanel, type AgentTeamSharedProps } from "./AgentTeam";
import { isAgentAlive } from "./agent-team";
import { GitDiffView } from "./GitDiffView";
import { ScrollableWorkbenchPane } from "./ScrollableWorkbenchPane";
import {
  clampLiveWorkbenchWidth,
  extractLiveTurnSummary,
  type LiveReasoningSegment,
  type LiveWorkbenchFileSummary,
  type LiveWorkbenchMode,
  type LiveWorkbenchStep,
  type LiveWorkbenchTab
} from "./live-workbench";
import { formatDuration, type RunState } from "./workspace-model";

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
  onToggle
}: {
  segment: LiveReasoningSegment;
  isLatest: boolean;
  forceOpen: boolean;
  manualOpen: boolean | undefined;
  onToggle: () => void;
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
  streaming
}: {
  segments: LiveReasoningSegment[];
  totalText: string;
  streaming: boolean;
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

function LiveExecutionTab({
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  runningAgents,
  onSwitchToAgents,
  onOpenFile
}: {
  events: TimelineItem[];
  runState: RunState | null;
  clientType?: ClientType | undefined;
  runTokenLabel?: string | undefined;
  runFirstResponse?: string | undefined;
  runningAgents: AgentEntry[];
  onSwitchToAgents: () => void;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
}) {
  const isRunning = runState?.status === "running";
  const now = useLiveNow(isRunning);
  const summary = useMemo(() => extractLiveTurnSummary(events), [events]);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [outputCollapsed, setOutputCollapsed] = useState(false);
  const [stepsCollapsed, setStepsCollapsed] = useState(false);
  const [showAllSteps, setShowAllSteps] = useState(false);
  const outputBoxRef = useRef<HTMLPreElement | null>(null);

  const selectedStep: LiveWorkbenchStep | null = useMemo(() => {
    if (selectedStepId) {
      const match = summary.steps.find((step) => step.id === selectedStepId);
      if (match) return match;
    }
    return summary.activeStep;
  }, [selectedStepId, summary.activeStep, summary.steps]);

  // Follow the latest running step automatically when a new step starts
  useEffect(() => {
    if (summary.activeStep?.running) {
      setSelectedStepId(null);
    }
  }, [summary.activeStep?.id, summary.activeStep?.running]);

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

  const watchKey = `${summary.reasoningCount}:${summary.reasoningText.length}:${summary.steps.length}:${selectedStepId ?? ""}:${outputCollapsed ? 1 : 0}:${stepsCollapsed ? 1 : 0}:${showAllSteps ? 1 : 0}:${runningAgents.length}`;

  return (
    <ScrollableWorkbenchPane hintLabel="向下滚动查看更多执行内容" watchKey={watchKey}>
      {/* Compact Run Status Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-border/80 bg-card px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {isRunning ? (
            <span className="omni-pulse-dot live-accent-dot size-2 shrink-0 rounded-full" />
          ) : (
            <span className="grid size-5 shrink-0 place-items-center rounded-md border border-border/70 bg-muted/50 text-foreground">
              <ClientIcon client={clientType} />
            </span>
          )}
          <span className="truncate text-xs font-semibold text-foreground">
            {isRunning ? (
              <KokonutWaveText text={statusHeadline} className="font-semibold text-foreground" />
            ) : (
              statusHeadline
            )}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
          {elapsed ? (
            <span className={isRunning ? "font-medium text-foreground" : ""}>{elapsed}</span>
          ) : null}
          {runFirstResponse ? <span>首响 {runFirstResponse}</span> : null}
          {runTokenLabel ? <span>{runTokenLabel}</span> : null}
        </div>
      </div>

      {/* Empty State */}
      {!summary.hasActivity && !isRunning && !runningAgents.length ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
          <span className="mx-auto mb-2.5 grid size-9 place-items-center rounded-xl border border-border/75 bg-background text-foreground">
            <ClientIcon client={clientType} />
          </span>
          <p className="text-xs font-semibold text-foreground">实时执行区已就绪</p>
          <p className="mx-auto mt-1 max-w-[16rem] text-[11.5px] leading-relaxed text-muted-foreground">
            发送指令后，思考流、命令输出与文件改动会在这里实时呈现，主对话流不再原地闪现跳动。
          </p>
        </div>
      ) : null}

      {/* Segmented Thinking Stream Card */}
      {summary.reasoningSegments.length > 0 ? (
        <ReasoningSegmentsCard
          segments={summary.reasoningSegments}
          totalText={summary.reasoningText}
          streaming={summary.reasoningStreaming}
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
            <div className="flex shrink-0 items-center gap-1.5">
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
              <CopyMiniButton text={selectedStep.output || selectedStep.request} />
            </div>
          </div>

          {!outputCollapsed ? (
            <>
              {selectedStep.request ? (
                <div className="no-scrollbar max-h-20 overflow-y-auto overscroll-contain border-b border-border/60 bg-muted/30 px-3 py-1.5 font-mono text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {selectedStep.command ? `$ ${selectedStep.request}` : selectedStep.request}
                </div>
              ) : null}

              {selectedStep.kind === "file" && selectedStep.files.length > 0 ? (
                <div className="no-scrollbar max-h-60 space-y-2 overflow-y-auto overscroll-contain p-2.5">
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
                <pre
                  ref={outputBoxRef}
                  className="no-scrollbar max-h-56 overflow-y-auto overscroll-contain bg-muted/40 px-3 py-2.5 font-mono text-[11px] leading-relaxed text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]"
                >
                  {selectedStep.output}
                </pre>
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
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => {
                          setSelectedStepId(step.id);
                          setOutputCollapsed(false);
                        }}
                        className={cn(
                          "live-workbench-step-enter flex w-full items-center gap-2 px-3 py-2 text-left text-[11.5px] transition-colors",
                          step.running || isSelected
                            ? "bg-muted/65 text-foreground"
                            : "hover:bg-muted/40"
                        )}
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
    </ScrollableWorkbenchPane>
  );
}

function LiveChangesTab({
  files,
  totalAdded,
  totalRemoved,
  onOpenFile
}: {
  files: LiveWorkbenchFileSummary[];
  totalAdded: number;
  totalRemoved: number;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
}) {
  const [openPaths, setOpenPaths] = useState<Record<string, boolean>>({});
  if (!files.length) {
    return (
      <div className="flex flex-1 items-center justify-center p-4">
        <div className="w-full rounded-xl border border-dashed border-border/80 bg-card/60 px-4 py-8 text-center">
          <FileCode2 className="mx-auto mb-2.5 size-6 text-muted-foreground/70" />
          <p className="text-xs font-semibold text-foreground">当前对话暂无文件改动</p>
          <p className="mt-1 text-[11.5px] text-muted-foreground">
            编辑或新建文件后，这里会自动汇总变更列表与 Diff 预览。
          </p>
        </div>
      </div>
    );
  }
  const watchKey = `${files.length}:${Object.entries(openPaths)
    .filter(([, value]) => value)
    .map(([key]) => key)
    .join(",")}`;
  return (
    <ScrollableWorkbenchPane hintLabel="向下滚动查看更多文件变更" watchKey={watchKey}>
      <div className="flex items-center justify-between rounded-xl border border-border/80 bg-card px-3 py-2 text-xs">
        <span className="font-medium text-foreground">共 {files.length} 个文件</span>
        {totalAdded > 0 || totalRemoved > 0 ? (
          <span className="font-mono text-[11px] tabular-nums">
            <span className="text-[var(--live-accent)]">+{totalAdded}</span>
            <span className="mx-1 text-muted-foreground">/</span>
            <span className="text-destructive">-{totalRemoved}</span>
          </span>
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
              <div className="flex items-center gap-2 px-3 py-2">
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
  events: TimelineItem[];
  runState: RunState | null;
  clientType?: ClientType | undefined;
  runTokenLabel?: string | undefined;
  runFirstResponse?: string | undefined;
  agentProps: AgentTeamSharedProps;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
};

function WorkbenchInner({
  activeTab,
  onTabChange,
  mode,
  onModeChange,
  onCollapse,
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  agentProps,
  onOpenFile,
  isOverlay = false
}: {
  activeTab: LiveWorkbenchTab;
  onTabChange: (tab: LiveWorkbenchTab) => void;
  mode: LiveWorkbenchMode;
  onModeChange: (mode: LiveWorkbenchMode) => void;
  onCollapse?: (() => void) | undefined;
  events: TimelineItem[];
  runState: RunState | null;
  clientType?: ClientType | undefined;
  runTokenLabel?: string | undefined;
  runFirstResponse?: string | undefined;
  agentProps: AgentTeamSharedProps;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  isOverlay?: boolean;
}) {
  const summary = useMemo(() => extractLiveTurnSummary(events), [events]);
  const runningAgents = useMemo(
    () => agentProps.agents.filter(isAgentAlive),
    [agentProps.agents]
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-sidebar">
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-background px-3 py-2.5">
        <SlidingSegmentedControl
          ariaLabel="实时工作台视图"
          size="sm"
          value={activeTab}
          onChange={onTabChange}
          className="min-w-0 flex-1 border border-border/75 bg-muted/55"
          options={[
            {
              value: "live",
              label: "实时执行",
              shortLabel: "实时",
              badge: runState?.status === "running" ? "•" : null
            },
            {
              value: "agents",
              label: "子代理",
              shortLabel: "子代理",
              badge: runningAgents.length || agentProps.agents.length || null
            },
            {
              value: "changes",
              label: "变更",
              shortLabel: "变更",
              badge: summary.files.length || null
            }
          ]}
        />
        <div className="flex shrink-0 items-center gap-0.5">
          {!isOverlay ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-7 rounded-lg text-muted-foreground hover:text-foreground"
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
          ) : null}
          {onCollapse && !isOverlay ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-7 rounded-lg text-muted-foreground hover:text-foreground"
              aria-label="收起工作台"
              title="收起工作台"
              onClick={onCollapse}
            >
              <PanelRightClose className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>

      {activeTab === "live" ? (
        <LiveExecutionTab
          events={events}
          runState={runState}
          clientType={clientType}
          runTokenLabel={runTokenLabel}
          runFirstResponse={runFirstResponse}
          runningAgents={runningAgents}
          onSwitchToAgents={() => onTabChange("agents")}
          onOpenFile={onOpenFile}
        />
      ) : activeTab === "agents" ? (
        <AgentTeamPanel
          {...agentProps}
          active
          onCloseOverlay={isOverlay ? onCollapse : undefined}
        />
      ) : (
        <LiveChangesTab
          files={summary.files}
          totalAdded={summary.totalAdded}
          totalRemoved={summary.totalRemoved}
          onOpenFile={(path, line) => {
            onOpenFile?.(path, line);
            if (isOverlay) onCollapse?.();
          }}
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

/** Desktop docked resizable Live Workbench (>= 1280px) */
export function LiveWorkbenchDesktopPanel({
  open,
  onOpenChange,
  mode,
  onModeChange,
  width,
  onWidthChange,
  activeTab,
  onTabChange,
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  agentProps,
  onOpenFile
}: LiveWorkbenchProps) {
  const [dragging, setDragging] = useState(false);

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

  if (!open) return null;

  return (
    <aside
      aria-label="实时工作台"
      style={{ width }}
      className="live-workbench-panel hidden shrink-0 xl:flex"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="调整工作台宽度"
        onPointerDown={onResizeStart}
        className={cn("live-workbench-resize", dragging && "is-dragging")}
      />
      <WorkbenchInner
        activeTab={activeTab}
        onTabChange={onTabChange}
        mode={mode}
        onModeChange={onModeChange}
        onCollapse={() => onOpenChange(false)}
        events={events}
        runState={runState}
        clientType={clientType}
        runTokenLabel={runTokenLabel}
        runFirstResponse={runFirstResponse}
        agentProps={agentProps}
        onOpenFile={onOpenFile}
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
  events,
  runState,
  clientType,
  runTokenLabel,
  runFirstResponse,
  agentProps,
  onOpenFile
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
                查看实时思考流、命令输出、子代理协作与文件变更
              </Drawer.Description>
            </div>
            <WorkbenchInner
              activeTab={activeTab}
              onTabChange={onTabChange}
              mode={mode}
              onModeChange={onModeChange}
              onCollapse={() => onOpenChange(false)}
              events={events}
              runState={runState}
              clientType={clientType}
              runTokenLabel={runTokenLabel}
              runFirstResponse={runFirstResponse}
              agentProps={agentProps}
              onOpenFile={onOpenFile}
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
          <SheetDescription>查看实时思考流、命令输出、子代理协作与文件变更</SheetDescription>
        </SheetHeader>
        <WorkbenchInner
          activeTab={activeTab}
          onTabChange={onTabChange}
          mode={mode}
          onModeChange={onModeChange}
          onCollapse={() => onOpenChange(false)}
          events={events}
          runState={runState}
          clientType={clientType}
          runTokenLabel={runTokenLabel}
          runFirstResponse={runFirstResponse}
          agentProps={agentProps}
          onOpenFile={onOpenFile}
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
                className="no-scrollbar max-h-[5.4rem] overflow-y-auto overscroll-contain px-3 py-2"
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
