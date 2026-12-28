import type { AgentEntry, ClientType } from "@codex-omni/protocol";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpRight,
  AtSign,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Cpu,
  LoaderCircle,
  MessageSquareText,
  Network,
  RefreshCw,
  Sparkles,
  Square,
  SquareTerminal,
  Terminal
} from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { cn } from "@/lib/utils";
import { BorderBeam } from "@/components/ui/motion-primitives";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDuration } from "./workspace-model";
import { ScrollableWorkbenchPane } from "./ScrollableWorkbenchPane";
import {
  agentKey,
  agentMention,
  agentModelKey,
  agentModelPreset,
  controlAgent,
  isAgentAlive,
  type SubagentLiveStream
} from "./agent-team";

type ModelProps = {
  providerId: string;
  providerName: string;
  client: ClientType;
  models: string[];
  mainModel: string;
};

type AgentFilter = "all" | "running" | "history";

const QUICK_DELEGATION_EXAMPLES = [
  {
    title: "前后端并行排查",
    prompt: "请拆给两个子代理，分别检查前端交互与后端接口，汇总根因和修复方案。"
  },
  {
    title: "代码审查 + 补测试",
    prompt: "请派两个子代理协作：一个审查近期改动边界风险，一个补齐关键自动化测试。"
  }
];

function AgentModel({ providerId, providerName, client, models, mainModel }: ModelProps) {
  const [preset, setPreset] = useState(() => agentModelPreset(providerId));
  const codex = client === "codex";
  const catalog = useQuery({
    queryKey: ["codex-agent-models"],
    queryFn: () => api<string[]>("/api/clients/codex/agent-models"),
    enabled: codex,
    staleTime: Infinity
  });
  const builtins = codex ? (catalog.data ?? []) : ["sonnet", "opus", "haiku"];
  const available = models.filter((name) => !codex || builtins.includes(name));
  const extra = builtins.filter((name) => !available.includes(name));
  const custom = preset && preset !== "inherit" && !available.includes(preset);
  const save = (value: string) => {
    try {
      if (value) localStorage.setItem(agentModelKey(providerId), value);
      else localStorage.removeItem(agentModelKey(providerId));
      setPreset(value);
    } catch {
      toast.error("浏览器无法保存子代理模型");
    }
  };
  return (
    <section className="mb-4 rounded-2xl border border-border/75 bg-card/85 p-3.5 shadow-2xs">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <label
          htmlFor="agent-model"
          className="inline-flex shrink-0 items-center gap-1.5 text-xs font-semibold text-foreground"
        >
          <Cpu className="size-3.5 text-muted-foreground" />
          子代理模型
        </label>
        <span className="max-w-[60%] truncate rounded-full border border-border/70 bg-muted/55 px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
          {providerName || "默认供应商"} · {codex ? "Codex" : "Claude Code"}
        </span>
      </div>
      <div className="relative">
        <select
          id="agent-model"
          className="h-11 w-full appearance-none rounded-xl border border-border/80 bg-background pr-9 pl-3 text-base text-foreground shadow-2xs transition-colors outline-none hover:border-foreground/25 focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 sm:h-9 sm:text-xs"
          value={preset}
          onChange={(event) => save(event.target.value)}
        >
          <option value="">
            {codex ? "客户端默认（通常继承父模型）" : "客户端默认（按角色选择）"}
          </option>
          {!codex && (
            <option value="inherit" disabled={!mainModel}>
              跟随主模型 · {mainModel || "未指定"}
            </option>
          )}
          {custom && !extra.includes(preset) && (
            <option value={preset}>{preset}（未在目录中）</option>
          )}
          {available.length > 0 && (
            <optgroup label="当前供应商">
              {available.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
          {extra.length > 0 && (
            <optgroup label={codex ? "Codex 内置 · 供应商支持情况未知" : "Claude 模型别名"}>
              {extra.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-3 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        按当前供应商保存在本机，从下次新任务生效。
        {codex
          ? "分工时也可在对话中单独指定模型。"
          : preset
            ? "将覆盖普通子代理的默认角色模型。"
            : "Explore 等角色默认可按角色独立选型。"}
      </p>
      {codex && catalog.isError ? (
        <button
          type="button"
          className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/8 px-2.5 py-1 text-[11px] font-medium text-destructive transition-colors hover:bg-destructive/12"
          onClick={() => void catalog.refetch()}
        >
          <AlertCircle className="size-3" />
          内置模型目录读取失败，点击重试
        </button>
      ) : (
        custom && (
          <p className="mt-2 flex items-start gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/8 px-2.5 py-1.5 text-[11px] leading-relaxed text-amber-700 dark:text-amber-300">
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
            <span>请确认当前供应商支持此模型，否则子任务可能启动失败。</span>
          </p>
        )
      )}
    </section>
  );
}

const statusLabels: Record<AgentEntry["status"], string> = {
  running: "运行中",
  idle: "待命中",
  completed: "已完成",
  stopped: "已停止",
  failed: "失败",
  unknown: "状态未知"
};

function statusTone(status: AgentEntry["status"]) {
  if (status === "running") {
    return {
      pill: "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
      dot: "omni-pulse-dot bg-emerald-500 text-emerald-500"
    };
  }
  if (status === "idle") {
    return {
      pill: "border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300",
      dot: "bg-amber-500"
    };
  }
  if (status === "completed") {
    return {
      pill: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
      dot: "bg-sky-500"
    };
  }
  if (status === "failed") {
    return {
      pill: "border-destructive/35 bg-destructive/10 text-destructive",
      dot: "bg-destructive"
    };
  }
  if (status === "stopped") {
    return {
      pill: "border-zinc-400/35 bg-zinc-500/10 text-zinc-600 dark:text-zinc-400",
      dot: "bg-zinc-400"
    };
  }
  return {
    pill: "border-orange-400/30 bg-orange-500/10 text-orange-700/85 dark:text-orange-300/85",
    dot: "bg-orange-400"
  };
}

function AgentStatusPill({ agent, now }: { agent: AgentEntry; now: number }) {
  const alive = isAgentAlive(agent);
  const tone = statusTone(agent.status);
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-medium tabular-nums",
        tone.pill
      )}
    >
      <span className={cn("size-1.5 rounded-full", tone.dot)} />
      <span>
        {statusLabels[agent.status]} ·{" "}
        {formatDuration(Math.max(0, (alive ? now : agent.updatedAt) - agent.startedAt))}
      </span>
    </span>
  );
}

function AgentLiveStreamCard({ stream }: { stream: SubagentLiveStream }) {
  const outputRef = useRef<HTMLPreElement | null>(null);
  const streaming = stream.reasoningStreaming || stream.messageStreaming || stream.commandStreaming;
  const hasContent = Boolean(
    stream.reasoning.trim() ||
    stream.message.trim() ||
    stream.command ||
    stream.commandOutput.trim()
  );

  useEffect(() => {
    const node = outputRef.current;
    if (node && stream.commandStreaming) {
      node.scrollTop = node.scrollHeight;
    }
  }, [stream.commandOutput, stream.commandStreaming]);

  if (!hasContent) return null;

  return (
    <section
      aria-label="子代理实时流式输出"
      className="relative overflow-hidden rounded-xl border border-border/80 bg-card divide-y divide-border/70"
    >
      {streaming ? <BorderBeam active duration={5.5} /> : null}
      {stream.reasoning.trim() ? (
        <div className="px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 text-foreground/85">
              <Brain className="size-3.5 text-muted-foreground" />
              <span>实时思考</span>
            </span>
            {stream.reasoningStreaming ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                <LoaderCircle className="size-2.5 animate-spin text-foreground" />
                生成中
              </span>
            ) : null}
          </div>
          <div className="text-[12px] leading-relaxed text-foreground/85 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {stream.reasoning}
            {stream.reasoningStreaming ? <span className="live-caret" aria-hidden="true" /> : null}
          </div>
        </div>
      ) : null}

      {stream.command || stream.commandOutput.trim() ? (
        <div className="px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 text-foreground/85">
              <SquareTerminal className="size-3.5 text-muted-foreground" />
              <span>实时命令输出</span>
            </span>
            {stream.commandStreaming ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                <LoaderCircle className="size-2.5 animate-spin text-foreground" />
                执行中
              </span>
            ) : null}
          </div>
          {stream.command ? (
            <div className="mb-1.5 truncate font-mono text-[11px] text-muted-foreground">
              $ {stream.command}
            </div>
          ) : null}
          {stream.commandOutput.trim() ? (
            <pre
              ref={outputRef}
              className="subtle-scrollbar max-h-44 overflow-y-auto overscroll-contain rounded-lg bg-muted/40 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]"
            >
              {stream.commandOutput}
            </pre>
          ) : null}
        </div>
      ) : null}

      {stream.message.trim() ? (
        <div className="px-3 py-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 text-foreground/85">
              <MessageSquareText className="size-3.5 text-muted-foreground" />
              <span>实时回复</span>
            </span>
            {stream.messageStreaming ? (
              <span className="inline-flex items-center gap-1 font-mono text-[10px]">
                <LoaderCircle className="size-2.5 animate-spin text-foreground" />
                输出中
              </span>
            ) : null}
          </div>
          <div className="text-xs leading-relaxed text-foreground whitespace-pre-wrap [overflow-wrap:anywhere]">
            {stream.message}
            {stream.messageStreaming ? <span className="live-caret" aria-hidden="true" /> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function AgentTaskSummaryCard({
  agent,
  onMentionAgent,
  onCloseOverlay
}: {
  agent: AgentEntry;
  onMentionAgent?: ((mention: string) => void) | undefined;
  onCloseOverlay?: (() => void) | undefined;
}) {
  const [promptOpen, setPromptOpen] = useState(true);
  const firstLine = (agent.prompt || "未提供任务描述").replace(/\s+/g, " ").trim();

  return (
    <section
      aria-label="子代理任务输入"
      className="overflow-hidden rounded-xl border border-border/80 bg-card divide-y divide-border/70"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
        <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
          <Cpu className="size-3 shrink-0" />
          <span className="truncate text-foreground/90">
            运行模型 · {agent.model || "客户端未报告"}
          </span>
        </span>
        {agent.controllable && onMentionAgent ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-6 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground"
            onClick={() => {
              onMentionAgent(`${agentMention(agent)} `);
              onCloseOverlay?.();
            }}
          >
            <AtSign className="size-3" />
            在主对话 @TA
          </Button>
        ) : null}
      </div>
      <div>
        <div className="flex items-center gap-1.5 px-3 py-2">
          <button
            type="button"
            aria-expanded={promptOpen}
            aria-label={promptOpen ? "收起完整任务输入" : "展开完整任务输入"}
            onClick={() => setPromptOpen((value) => !value)}
            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
          >
            <ChevronRight
              className={cn(
                "size-3.5 shrink-0 text-muted-foreground transition-transform",
                promptOpen && "rotate-90"
              )}
            />
            <span className="shrink-0 text-[11px] font-medium text-muted-foreground">任务输入</span>
            {!promptOpen ? (
              <span className="min-w-0 flex-1 truncate text-[11.5px] text-foreground/75">
                · {firstLine}
              </span>
            ) : null}
          </button>
          {agent.prompt ? (
            <button
              type="button"
              onClick={() => {
                void copyTextToClipboard(agent.prompt).then((ok) => {
                  if (ok) toast.success("已复制任务描述");
                });
              }}
              aria-label="复制任务描述"
              title="复制任务描述"
              className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Copy className="size-3" />
            </button>
          ) : null}
        </div>
        {promptOpen ? (
          <p className="px-3 pb-2.5 pl-8 text-xs leading-relaxed text-foreground/85 whitespace-pre-wrap [overflow-wrap:anywhere]">
            {agent.prompt || "未提供任务描述"}
          </p>
        ) : null}
      </div>
    </section>
  );
}

function AgentLogItem({ log }: { log: AgentEntry["logs"][number] }) {
  const defaultExpanded =
    log.status === "in_progress" ||
    log.title === "代理回复" ||
    log.title === "任务结果" ||
    log.title === "代理结果";
  const [open, setOpen] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);

  const isRunning = log.status === "in_progress";
  const isFailed = log.status === "failed";
  const isProse =
    log.title === "代理回复" ||
    log.title === "任务结果" ||
    log.title === "代理结果" ||
    log.title === "执行摘要" ||
    log.title === "主代理发送" ||
    log.title === "已提交主代理转发";
  const preview = log.text ? log.text.replace(/\s+/g, " ").trim() : "";

  const copyOutput = () => {
    if (!log.text) return;
    void copyTextToClipboard(log.text).then((ok) => {
      if (!ok) {
        toast.error("复制失败");
        return;
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    });
  };

  return (
    <li className={cn("transition-colors", isFailed && "bg-destructive/[0.03]")}>
      <div className="flex items-center gap-1.5 px-3 py-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
        >
          <ChevronRight
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform",
              open && "rotate-90"
            )}
          />
          <span className="shrink-0 text-xs font-medium text-foreground">{log.title}</span>
          {!open && preview ? (
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-muted-foreground/80">
              {preview}
            </span>
          ) : (
            <span className="flex-1" />
          )}
        </button>
        {isRunning ? (
          <LoaderCircle className="size-3 shrink-0 animate-spin text-foreground" />
        ) : isFailed ? (
          <span className="shrink-0 font-mono text-[10px] text-destructive">失败</span>
        ) : null}
        {open && log.text ? (
          <button
            type="button"
            onClick={copyOutput}
            aria-label="复制输出"
            title={copied ? "已复制" : "复制输出"}
            className="grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {copied ? <Check className="size-3 text-foreground" /> : <Copy className="size-3" />}
          </button>
        ) : null}
        <time className="shrink-0 font-mono text-[10.5px] text-muted-foreground tabular-nums">
          {new Date(log.at).toLocaleTimeString()}
        </time>
      </div>
      {open ? (
        <div className="px-3 pb-2.5 pl-8">
          {log.text ? (
            isProse ? (
              <div className="text-xs leading-relaxed text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {log.text}
              </div>
            ) : (
              <pre className="subtle-scrollbar max-h-56 overflow-y-auto overscroll-contain rounded-lg bg-muted/40 px-2.5 py-2 font-mono text-[11px] leading-relaxed text-foreground/90 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {log.text}
              </pre>
            )
          ) : (
            <p className="font-mono text-[11px] text-muted-foreground">暂无输出</p>
          )}
        </div>
      ) : null}
    </li>
  );
}

function AgentControls({
  agent,
  sessionId,
  refresh
}: {
  agent: AgentEntry;
  sessionId: string;
  refresh: () => void;
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const isIdle = agent.status === "idle";
  const submit = async (message?: string) => {
    setBusy(true);
    try {
      await controlAgent(sessionId, agent, message);
      toast.success(
        message
          ? isIdle
            ? "已提交新指令唤醒该子代理"
            : "已提交主代理转发，等待执行记录确认"
          : isIdle
            ? "已提交关闭代理请求，等待客户端更新"
            : "已提交停止请求，等待客户端更新"
      );
      setInput("");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "操作失败");
    } finally {
      setConfirm(false);
      setBusy(false);
      refresh();
    }
  };
  return (
    <div className="shrink-0 space-y-2.5 border-t border-border/70 bg-background/95 p-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] backdrop-blur-md">
      <Textarea
        aria-label="追加指令"
        placeholder={
          isIdle
            ? "子代理待命中，输入新指令立即唤醒…（Ctrl/⌘ + Enter 发送）"
            : "输入追加指令，由主代理转发给此子代理…（Ctrl/⌘ + Enter 发送）"
        }
        value={input}
        disabled={busy}
        maxLength={16000}
        className="min-h-[68px] max-h-32 resize-none rounded-xl border-border/80 bg-card/80 text-sm"
        onChange={(event) => setInput(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter" && input.trim() && !busy) {
            event.preventDefault();
            void submit(input.trim());
          }
        }}
      />
      <div className="flex items-center justify-between gap-2">
        {confirm ? (
          <div className="flex flex-1 items-center gap-2">
            <Button
              variant="destructive"
              size="sm"
              className="h-10 rounded-xl px-3 text-xs sm:h-8"
              disabled={busy}
              onClick={() => void submit()}
            >
              <Square className="size-3" />
              {isIdle ? "确认关闭此代理" : "确认停止此代理"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-10 rounded-xl px-3 text-xs sm:h-8"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              取消
            </Button>
          </div>
        ) : (
          <>
            <Button
              variant="outline"
              size="sm"
              className="h-10 rounded-xl border-destructive/30 px-3 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive sm:h-8"
              disabled={busy}
              onClick={() => setConfirm(true)}
            >
              <Square className="size-3" />
              {isIdle ? "关闭代理" : "停止任务"}
            </Button>
            <Button
              size="sm"
              className="h-10 rounded-xl px-3.5 text-xs sm:h-8"
              disabled={busy || !input.trim()}
              onClick={() => void submit(input.trim())}
            >
              {busy ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
              {isIdle ? "发送并唤醒" : "提交转发"}
              <ArrowUpRight className="size-3.5" />
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

export type AgentTeamSharedProps = ModelProps & {
  agents: AgentEntry[];
  liveStreams?: Record<string, SubagentLiveStream> | undefined;
  sessionId: string;
  refresh: () => void;
  refreshing?: boolean;
  stale: boolean;
  onInsertPrompt?: ((prompt: string) => void) | undefined;
  onMentionAgent?: ((mention: string) => void) | undefined;
};

export function AgentTeamPanel({
  agents,
  liveStreams,
  sessionId,
  refresh,
  refreshing = false,
  stale,
  onInsertPrompt,
  onMentionAgent,
  active = true,
  onCloseOverlay,
  ...modelProps
}: AgentTeamSharedProps & {
  active?: boolean;
  onCloseOverlay?: (() => void) | undefined;
}) {
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState<AgentFilter>("all");
  const [now, setNow] = useState(Date.now);
  const current = agents.find((agent) => agentKey(agent) === selected);
  const currentAlive = Boolean(current && isAgentAlive(current));
  const currentStream = current ? liveStreams?.[current.id] : undefined;
  const detail = useQuery({
    queryKey: ["session-agents", sessionId, selected],
    enabled: active && Boolean(current),
    refetchInterval: active && currentAlive ? 2000 : false,
    queryFn: ({ signal }) =>
      api<AgentEntry["logs"]>(
        `/api/sessions/${sessionId}/agents?target=${encodeURIComponent(selected)}`,
        { signal }
      ),
    gcTime: 0
  });
  const running = useMemo(
    () =>
      agents
        .filter(isAgentAlive)
        .sort(
          (left, right) =>
            (left.status === "running" ? -1 : 1) - (right.status === "running" ? -1 : 1)
        ),
    [agents]
  );
  const history = useMemo(() => agents.filter((agent) => !isAgentAlive(agent)), [agents]);
  const parentName = (agent: AgentEntry) =>
    agents.find((other) => other.runId === agent.runId && other.id === agent.parentId)?.name ??
    "主代理";

  useEffect(() => {
    if (!active || !running.length) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active, running.length]);

  const visibleGroups: Array<{
    key: string;
    title: string;
    items: AgentEntry[];
    isHistory: boolean;
  }> =
    filter === "running"
      ? [{ key: "running", title: "当前活跃", items: running, isHistory: false }]
      : filter === "history"
        ? [{ key: "history", title: "历史记录", items: history, isHistory: true }]
        : [
            { key: "running", title: "当前活跃", items: running, isHistory: false },
            { key: "history", title: "历史记录", items: history, isHistory: true }
          ];

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      {current ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-border/70 bg-background/85 px-3.5 py-2.5">
          <Button
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 rounded-lg"
            aria-label="返回代理列表"
            onClick={() => setSelected("")}
          >
            <ArrowLeft className="size-3.5" />
          </Button>
          <div className="min-w-0 flex-1" title={`${parentName(current)} → ${current.id}`}>
            <div className="flex items-center gap-2">
              <span className="truncate text-xs font-semibold text-foreground">{current.name}</span>
              <AgentStatusPill agent={current} now={now} />
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 rounded-lg text-muted-foreground hover:text-foreground"
            aria-label="刷新代理状态"
            title="刷新代理状态"
            onClick={() => {
              refresh();
              void detail.refetch();
            }}
          >
            <RefreshCw
              className={cn("size-3.5", (refreshing || detail.isFetching) && "animate-spin")}
            />
          </Button>
        </div>
      ) : agents.length > 0 ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-background/70 px-3.5 py-2">
          <div className="flex items-center gap-1">
            {(
              [
                { id: "all", label: "全部", count: agents.length },
                { id: "running", label: "活跃", count: running.length },
                { id: "history", label: "历史", count: history.length }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors",
                  filter === tab.id
                    ? "bg-foreground text-background"
                    : "bg-muted/65 text-muted-foreground hover:bg-muted hover:text-foreground"
                )}
              >
                <span>{tab.label}</span>
                <span className="font-mono text-[10px] opacity-80 tabular-nums">{tab.count}</span>
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground"
            aria-label="刷新代理状态"
            title="刷新代理状态"
            onClick={refresh}
          >
            <RefreshCw className={cn("size-3", refreshing && "animate-spin")} />
          </Button>
        </div>
      ) : null}

      {stale ? (
        <div className="flex items-center justify-between gap-2 border-b border-destructive/20 bg-destructive/8 px-3.5 py-2 text-xs text-destructive">
          <span className="inline-flex items-center gap-1.5">
            <AlertCircle className="size-3.5 shrink-0" />
            代理状态读取失败
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 rounded-md px-2 text-[11px] text-destructive hover:bg-destructive/10 hover:text-destructive"
            onClick={refresh}
          >
            点击重试
          </Button>
        </div>
      ) : null}

      <ScrollableWorkbenchPane
        key={selected}
        hintLabel="向下滚动查看更多子代理信息"
        watchKey={`${selected}:${filter}:${agents.length}:${detail.data?.length ?? 0}:${currentStream?.updatedAt ?? 0}`}
        contentClassName="space-y-0"
      >
        {!current && modelProps.providerId ? (
          <AgentModel key={modelProps.providerId} {...modelProps} />
        ) : null}

        {!current && !agents.length && !stale ? (
          <div className="rounded-xl border border-dashed border-border/80 bg-card/70 px-4 py-6 text-center">
            <span className="mx-auto mb-2.5 grid size-9 place-items-center rounded-xl border border-border/75 bg-background text-foreground">
              <Network className="size-4" />
            </span>
            <p className="text-xs font-semibold text-foreground">还没有子代理</p>
            <p className="mx-auto mt-1 max-w-xs text-[11.5px] leading-relaxed text-muted-foreground">
              在主对话中让主代理拆分子任务后，可在此实时查看执行轨迹、追加转发指令或单独停止。
            </p>
            <div className="mt-3.5 space-y-1.5 text-left">
              {QUICK_DELEGATION_EXAMPLES.map((example) => (
                <button
                  key={example.title}
                  type="button"
                  onClick={() => {
                    if (onInsertPrompt) {
                      onInsertPrompt(example.prompt);
                      onCloseOverlay?.();
                    } else {
                      void copyTextToClipboard(example.prompt).then((ok) => {
                        if (ok) toast.success("已复制分工示例，可直接粘贴到输入框");
                      });
                    }
                  }}
                  className="group flex w-full items-start gap-2 rounded-xl border border-border/75 bg-card p-2.5 text-left transition-colors hover:border-foreground/20"
                >
                  <Sparkles className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs font-medium text-foreground">
                      {example.title}
                    </span>
                    <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                      {example.prompt}
                    </span>
                  </span>
                  <ArrowUpRight className="mt-0.5 size-3 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {current ? (
          <div className="space-y-3">
            <AgentTaskSummaryCard
              key={`task:${agentKey(current)}`}
              agent={current}
              onMentionAgent={onMentionAgent}
              onCloseOverlay={onCloseOverlay}
            />

            {currentStream ? <AgentLiveStreamCard stream={currentStream} /> : null}

            <section className="space-y-1.5">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <h3 className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                  <Terminal className="size-3.5 text-muted-foreground" />
                  执行记录
                </h3>
                {detail.data?.length ? (
                  <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    共 {detail.data.length} 步
                  </span>
                ) : null}
              </div>
              {detail.isError ? (
                <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/8 px-3 py-2 text-xs text-destructive">
                  <span>执行记录读取失败</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-6 rounded-md px-2 text-xs text-destructive"
                    onClick={() => void detail.refetch()}
                  >
                    点击重试
                  </Button>
                </div>
              ) : !detail.data?.length ? (
                <div className="rounded-xl border border-dashed border-border/75 bg-card/60 px-4 py-5 text-center text-xs text-muted-foreground">
                  {detail.isPending ? (
                    <span className="inline-flex items-center gap-2">
                      <LoaderCircle className="size-3.5 animate-spin" />
                      正在读取执行记录…
                    </span>
                  ) : (
                    "暂无执行记录"
                  )}
                </div>
              ) : (
                <ol className="overflow-hidden rounded-xl border border-border/80 bg-card divide-y divide-border/70">
                  {detail.data
                    .slice()
                    .reverse()
                    .map((log) => (
                      <AgentLogItem key={log.id} log={log} />
                    ))}
                </ol>
              )}
            </section>
          </div>
        ) : (
          <div className="space-y-3.5">
            {visibleGroups.map((group) =>
              group.items.length ? (
                <section key={group.key} className="space-y-1.5">
                  <h3 className="px-0.5 font-mono text-[10.5px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {group.title} · {group.items.length}
                  </h3>
                  <div className="space-y-1.5">
                    {group.items.map((agent) => {
                      const isAlive = isAgentAlive(agent);
                      return (
                        <button
                          type="button"
                          key={agentKey(agent)}
                          className={cn(
                            "group flex w-full items-center gap-2.5 rounded-xl border p-3 text-left transition-colors",
                            isAlive
                              ? "border-foreground/20 bg-card shadow-2xs hover:border-foreground/30"
                              : "border-border/75 bg-card hover:border-foreground/20"
                          )}
                          onClick={() => setSelected(agentKey(agent))}
                        >
                          <span className="min-w-0 flex-1 space-y-1">
                            <span className="flex items-center justify-between gap-2">
                              <strong className="truncate text-xs font-semibold text-foreground">
                                {agent.name}
                              </strong>
                              <AgentStatusPill agent={agent} now={now} />
                            </span>
                            <span className="line-clamp-2 text-[11.5px] leading-relaxed text-muted-foreground">
                              {agent.prompt || agent.id}
                            </span>
                            <span className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[10.5px] text-muted-foreground">
                              {agent.model ? (
                                <span className="rounded border border-border/70 bg-background/80 px-1.5 py-0.5 text-foreground/85">
                                  {agent.model}
                                </span>
                              ) : null}
                              <span className="truncate">
                                {parentName(agent)} →{" "}
                                {group.isHistory
                                  ? new Date(agent.startedAt).toLocaleString()
                                  : (agent.logs.at(-1)?.title ?? "等待输出")}
                              </span>
                              <span className="ml-auto shrink-0 text-foreground/70 group-hover:text-foreground">
                                查看完整输入
                              </span>
                            </span>
                          </span>
                          <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null
            )}
            {agents.length > 0 && visibleGroups.every((group) => group.items.length === 0) ? (
              <div className="rounded-xl border border-dashed border-border/75 bg-card/60 px-4 py-5 text-center text-xs text-muted-foreground">
                当前筛选下暂无子代理
              </div>
            ) : null}
          </div>
        )}
      </ScrollableWorkbenchPane>

      {current?.controllable && !stale ? (
        <AgentControls
          key={`controls:${selected}`}
          agent={current}
          sessionId={sessionId}
          refresh={refresh}
        />
      ) : null}
    </div>
  );
}

export function AgentTeam({
  agents,
  liveStreams,
  sessionId,
  refresh,
  refreshing = false,
  stale,
  onInsertPrompt,
  onMentionAgent,
  ...modelProps
}: AgentTeamSharedProps) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [filter, setFilter] = useState<AgentFilter>("all");
  const [now, setNow] = useState(Date.now);
  const current = agents.find((agent) => agentKey(agent) === selected);
  const currentAlive = Boolean(current && isAgentAlive(current));
  const currentStream = current ? liveStreams?.[current.id] : undefined;
  const detail = useQuery({
    queryKey: ["session-agents", sessionId, selected],
    enabled: open && Boolean(current),
    refetchInterval: open && currentAlive ? 2000 : false,
    queryFn: ({ signal }) =>
      api<AgentEntry["logs"]>(
        `/api/sessions/${sessionId}/agents?target=${encodeURIComponent(selected)}`,
        { signal }
      ),
    gcTime: 0
  });
  const running = useMemo(
    () =>
      agents
        .filter(isAgentAlive)
        .sort(
          (left, right) =>
            (left.status === "running" ? -1 : 1) - (right.status === "running" ? -1 : 1)
        ),
    [agents]
  );
  const history = useMemo(() => agents.filter((agent) => !isAgentAlive(agent)), [agents]);
  const failedCount = useMemo(
    () => agents.filter((agent) => agent.status === "failed").length,
    [agents]
  );
  const parentName = (agent: AgentEntry) =>
    agents.find((other) => other.runId === agent.runId && other.id === agent.parentId)?.name ??
    "主代理";

  useEffect(() => {
    if (!open || !running.length) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, running.length]);

  const triggerTooltip = stale
    ? "代理协作 · 状态读取异常，点击重试"
    : running.length > 0
      ? `代理协作 · ${running.length} 个运行中，共 ${agents.length} 个子代理`
      : agents.length > 0
        ? `代理协作 · 共 ${agents.length} 条子代理记录`
        : "代理协作与子代理模型配置";

  const visibleGroups: Array<{
    key: string;
    title: string;
    items: AgentEntry[];
    isHistory: boolean;
  }> =
    filter === "running"
      ? [{ key: "running", title: "运行中", items: running, isHistory: false }]
      : filter === "history"
        ? [{ key: "history", title: "历史记录", items: history, isHistory: true }]
        : [
            { key: "running", title: "运行中", items: running, isHistory: false },
            { key: "history", title: "历史记录", items: history, isHistory: true }
          ];

  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) {
          setSelected("");
          setFilter("all");
          refresh();
        }
      }}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          <SheetTrigger asChild>
            <button
              type="button"
              aria-label={`代理协作，${running.length} 个运行中，共 ${agents.length} 个`}
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium transition-colors active:scale-[0.97] sm:h-7 sm:px-2.5",
                stale
                  ? "border-amber-500/35 bg-amber-500/10 text-amber-700 hover:bg-amber-500/15 dark:text-amber-300"
                  : running.length > 0
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-300"
                    : "border-border/70 bg-muted/45 text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Network className="size-3.5 shrink-0" />
              <span className="hidden xl:inline">协作</span>
              {stale ? (
                <span className="font-mono text-[11px] font-semibold">!</span>
              ) : agents.length > 0 ? (
                <span className="font-mono text-[11px] tabular-nums">
                  {running.length}/{agents.length}
                </span>
              ) : null}
              {running.length > 0 && !stale ? (
                <span
                  aria-hidden="true"
                  className="omni-pulse-dot hidden size-1.5 rounded-full bg-emerald-500 text-emerald-500 sm:inline-block"
                />
              ) : null}
            </button>
          </SheetTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">{triggerTooltip}</TooltipContent>
      </Tooltip>

      <SheetContent
        className="flex h-dvh w-full flex-col gap-0 p-0 sm:max-w-lg motion-reduce:animate-none"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 gap-2 border-b border-border/70 bg-background/90 px-4 py-3.5 pr-12 backdrop-blur-md">
          <div className="flex items-center gap-2">
            {current ? (
              <Button
                variant="ghost"
                size="icon"
                className="size-8 shrink-0 rounded-xl"
                aria-label="返回代理列表"
                onClick={() => setSelected("")}
              >
                <ArrowLeft className="size-4" />
              </Button>
            ) : (
              <span className="grid size-8 shrink-0 place-items-center rounded-xl border border-border/70 bg-muted/60 text-foreground">
                <Network className="size-4" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <SheetTitle className="studio-display truncate text-sm font-semibold">
                  {current?.name ?? "代理协作"}
                </SheetTitle>
                {current ? <AgentStatusPill agent={current} now={now} /> : null}
              </div>
              <SheetDescription className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
                {current
                  ? `${parentName(current)} → ${current.id}`
                  : `${running.length} 运行中 · ${history.length} 历史${failedCount ? ` · ${failedCount} 失败` : ""}`}
              </SheetDescription>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 shrink-0 rounded-xl text-muted-foreground hover:text-foreground"
              aria-label="刷新代理状态"
              title="刷新代理状态"
              onClick={() => {
                refresh();
                if (current) void detail.refetch();
              }}
            >
              <RefreshCw
                className={cn("size-3.5", (refreshing || detail.isFetching) && "animate-spin")}
              />
            </Button>
          </div>
          {!current && agents.length > 0 ? (
            <div className="flex items-center gap-1 pt-0.5">
              {(
                [
                  { id: "all", label: "全部", count: agents.length },
                  { id: "running", label: "运行中", count: running.length },
                  { id: "history", label: "历史", count: history.length }
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={cn(
                    "inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition-colors",
                    filter === tab.id
                      ? "bg-foreground text-background"
                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono text-[10.5px] opacity-80 tabular-nums">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </SheetHeader>

        {stale ? (
          <div className="flex items-center justify-between gap-2 border-b border-destructive/20 bg-destructive/8 px-4 py-2 text-xs text-destructive">
            <span className="inline-flex items-center gap-1.5">
              <AlertCircle className="size-3.5 shrink-0" />
              代理状态读取失败
            </span>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 rounded-lg px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={refresh}
            >
              状态更新失败，点击重试
            </Button>
          </div>
        ) : null}

        <ScrollableWorkbenchPane
          key={selected}
          hintLabel="向下滚动查看更多子代理信息"
          watchKey={`${selected}:${filter}:${agents.length}:${detail.data?.length ?? 0}:${currentStream?.updatedAt ?? 0}`}
          contentClassName="space-y-0"
        >
          {!current && modelProps.providerId ? (
            <AgentModel key={modelProps.providerId} {...modelProps} />
          ) : null}

          {!current && !agents.length && !stale ? (
            <div className="rounded-2xl border border-dashed border-border/80 bg-muted/25 px-5 py-7 text-center">
              <span className="mx-auto mb-3 grid size-11 place-items-center rounded-2xl border border-border/70 bg-background text-foreground shadow-2xs">
                <Network className="size-5" />
              </span>
              <p className="studio-display text-sm font-semibold text-foreground">还没有子代理</p>
              <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-muted-foreground">
                在主对话中让主代理拆分子任务，协作启动后可在这里实时查看执行轨迹、追加转发指令或单独停止。
              </p>
              <div className="mt-4 space-y-2 text-left">
                {QUICK_DELEGATION_EXAMPLES.map((example) => (
                  <button
                    key={example.title}
                    type="button"
                    onClick={() => {
                      if (onInsertPrompt) {
                        onInsertPrompt(example.prompt);
                        setOpen(false);
                      } else {
                        void copyTextToClipboard(example.prompt).then((ok) => {
                          if (ok) toast.success("已复制分工示例，可直接粘贴到输入框");
                        });
                      }
                    }}
                    className="group flex w-full items-start gap-2.5 rounded-xl border border-border/75 bg-card/90 p-2.5 text-left transition-colors hover:border-foreground/20 hover:bg-card"
                  >
                    <Sparkles className="mt-0.5 size-3.5 shrink-0 text-muted-foreground group-hover:text-foreground" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-foreground">
                        {example.title}
                      </span>
                      <span className="mt-0.5 block text-[11px] leading-relaxed text-muted-foreground">
                        {example.prompt}
                      </span>
                    </span>
                    <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-foreground" />
                  </button>
                ))}
              </div>
            </div>
          ) : null}

          {current ? (
            <div className="space-y-3">
              <AgentTaskSummaryCard
                key={`sheet-task:${agentKey(current)}`}
                agent={current}
                onMentionAgent={onMentionAgent}
                onCloseOverlay={() => setOpen(false)}
              />

              {currentStream ? <AgentLiveStreamCard stream={currentStream} /> : null}

              <section className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <h3 className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-foreground">
                    <Terminal className="size-3.5 text-muted-foreground" />
                    执行记录
                  </h3>
                  {detail.data?.length ? (
                    <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                      共 {detail.data.length} 步
                    </span>
                  ) : null}
                </div>
                {detail.isError ? (
                  <div className="flex items-center justify-between rounded-xl border border-destructive/30 bg-destructive/8 px-3 py-2 text-xs text-destructive">
                    <span>执行记录读取失败</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 rounded-lg px-2 text-xs text-destructive"
                      onClick={() => void detail.refetch()}
                    >
                      读取失败，点击重试
                    </Button>
                  </div>
                ) : !detail.data?.length ? (
                  <div className="rounded-xl border border-dashed border-border/75 bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
                    {detail.isPending ? (
                      <span className="inline-flex items-center gap-2">
                        <LoaderCircle className="size-3.5 animate-spin" />
                        正在读取执行记录…
                      </span>
                    ) : (
                      "暂无执行记录"
                    )}
                  </div>
                ) : (
                  <ol className="overflow-hidden rounded-xl border border-border/80 bg-card divide-y divide-border/70">
                    {detail.data
                      .slice()
                      .reverse()
                      .map((log) => (
                        <AgentLogItem key={log.id} log={log} />
                      ))}
                  </ol>
                )}
              </section>
            </div>
          ) : (
            <div className="space-y-4">
              {visibleGroups.map((group) =>
                group.items.length ? (
                  <section key={group.key} className="space-y-2">
                    <div className="flex items-center justify-between px-0.5">
                      <h3 className="font-mono text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                        {group.title} · {group.items.length}
                      </h3>
                    </div>
                    <div className="space-y-2">
                      {group.items.map((agent) => {
                        const isRunning = agent.status === "running";
                        return (
                          <button
                            type="button"
                            key={agentKey(agent)}
                            className={cn(
                              "group flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-all hover:shadow-xs",
                              isRunning
                                ? "border-emerald-500/35 bg-emerald-500/[0.03] hover:border-emerald-500/55"
                                : "border-border/75 bg-card/90 hover:border-foreground/20 hover:bg-card"
                            )}
                            onClick={() => setSelected(agentKey(agent))}
                          >
                            <span className="min-w-0 flex-1 space-y-1.5">
                              <span className="flex items-center justify-between gap-2">
                                <strong className="studio-display truncate text-sm font-semibold text-foreground">
                                  {agent.name}
                                </strong>
                                <AgentStatusPill agent={agent} now={now} />
                              </span>
                              <span className="line-clamp-2 text-xs leading-relaxed text-muted-foreground">
                                {agent.prompt || agent.id}
                              </span>
                              <span className="flex flex-wrap items-center gap-1.5 pt-0.5 font-mono text-[10.5px] text-muted-foreground">
                                {agent.model ? (
                                  <span className="rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 text-foreground/85">
                                    {agent.model}
                                  </span>
                                ) : null}
                                <span className="truncate">
                                  {parentName(agent)} →{" "}
                                  {group.isHistory
                                    ? new Date(agent.startedAt).toLocaleString()
                                    : (agent.logs.at(-1)?.title ?? "等待输出")}
                                </span>
                                <span className="ml-auto shrink-0 text-foreground/70 group-hover:text-foreground">
                                  查看完整输入
                                </span>
                              </span>
                            </span>
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                          </button>
                        );
                      })}
                    </div>
                  </section>
                ) : null
              )}
              {agents.length > 0 && visibleGroups.every((group) => group.items.length === 0) ? (
                <div className="rounded-xl border border-dashed border-border/75 bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
                  当前筛选下暂无子代理
                </div>
              ) : null}
            </div>
          )}
        </ScrollableWorkbenchPane>

        {current?.controllable && !stale ? (
          <AgentControls
            key={`controls:${selected}`}
            agent={current}
            sessionId={sessionId}
            refresh={refresh}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
