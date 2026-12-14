import type { AgentEntry, ClientType } from "@codex-omni/protocol";
import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { ArrowLeft, ArrowUpRight, ChevronRight, Network, Square } from "lucide-react";
import { toast } from "sonner";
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
import { formatDuration } from "./workspace-model";
import { agentKey, agentModelKey, agentModelPreset, controlAgent } from "./agent-team";

type ModelProps = {
  providerId: string;
  providerName: string;
  client: ClientType;
  models: string[];
  mainModel: string;
};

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
    <section className="mb-5 space-y-2 rounded-xl bg-muted/50 p-3">
      <div className="flex items-center justify-between gap-3 text-xs">
        <label htmlFor="agent-model" className="shrink-0 font-semibold">
          子代理模型
        </label>
        <span className="truncate text-muted-foreground">
          {providerName} · {codex ? "Codex" : "Claude Code"}
        </span>
      </div>
      <select
        id="agent-model"
        className="h-11 w-full rounded-lg border bg-background px-2 text-base sm:h-9 sm:text-sm"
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
      <p className="text-xs leading-relaxed text-muted-foreground">
        本机按供应商保存，从下次新任务生效。
        {codex
          ? "分工时可单独指定其他模型。"
          : preset
            ? "覆盖普通子代理的角色模型。"
            : "Explore 等角色可使用独立模型。"}
      </p>
      {codex && catalog.isError ? (
        <button
          type="button"
          className="text-xs text-destructive"
          onClick={() => void catalog.refetch()}
        >
          内置模型目录读取失败，点击重试
        </button>
      ) : (
        custom && (
          <p className="text-xs text-amber-600 dark:text-amber-400">
            请确认供应商支持此模型，否则子任务可能启动失败。
          </p>
        )
      )}
    </section>
  );
}

const labels = {
  running: "运行中",
  completed: "已完成",
  stopped: "已停止",
  failed: "失败",
  unknown: "状态未知"
};

function AgentStatus({ agent, now }: { agent: AgentEntry; now: number }) {
  const running = agent.status === "running";
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-xs text-muted-foreground">
      <span
        className={`size-1.5 rounded-full ${running ? "omni-pulse-dot bg-emerald-500 text-emerald-500" : agent.status === "failed" ? "bg-destructive" : "bg-muted-foreground/60"}`}
      />
      {labels[agent.status]} ·{" "}
      {formatDuration(Math.max(0, (running ? now : agent.updatedAt) - agent.startedAt))}
    </span>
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
  const submit = async (message?: string) => {
    setBusy(true);
    try {
      await controlAgent(sessionId, agent, message);
      toast.success(
        message ? "已提交主代理转发，等待执行记录确认" : "已提交停止请求，等待客户端更新"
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
    <div className="shrink-0 space-y-2 border-t border-border/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <Textarea
        aria-label="追加指令"
        placeholder="由主代理转发给此代理…"
        value={input}
        disabled={busy}
        maxLength={16000}
        className="max-h-32 resize-none rounded-xl"
        onChange={(event) => setInput(event.target.value)}
      />
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="destructive"
          className="h-11 sm:h-8"
          disabled={busy}
          onClick={() => (confirm ? void submit() : setConfirm(true))}
        >
          <Square />
          {confirm ? "确认停止此代理" : "停止任务"}
        </Button>
        {confirm ? (
          <Button variant="ghost" className="h-11 sm:h-8" onClick={() => setConfirm(false)}>
            取消
          </Button>
        ) : (
          <Button
            className="h-11 sm:h-8"
            disabled={busy || !input.trim()}
            onClick={() => void submit(input.trim())}
          >
            提交转发 <ArrowUpRight />
          </Button>
        )}
      </div>
    </div>
  );
}

export function AgentTeam({
  agents,
  sessionId,
  refresh,
  stale,
  ...modelProps
}: ModelProps & {
  agents: AgentEntry[];
  sessionId: string;
  refresh: () => void;
  stale: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState("");
  const [now, setNow] = useState(Date.now);
  const current = agents.find((agent) => agentKey(agent) === selected);
  const detail = useQuery({
    queryKey: ["session-agents", sessionId, selected],
    enabled: open && Boolean(current),
    queryFn: ({ signal }) =>
      api<AgentEntry["logs"]>(
        `/api/sessions/${sessionId}/agents?target=${encodeURIComponent(selected)}`,
        { signal }
      ),
    gcTime: 0
  });
  const running = agents.filter((agent) => agent.status === "running");
  const history = agents.filter((agent) => agent.status !== "running");
  const parentName = (agent: AgentEntry) =>
    agents.find((other) => other.runId === agent.runId && other.id === agent.parentId)?.name ??
    "主代理";
  useEffect(() => {
    if (!open || !running.length) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [open, running.length]);
  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (value) {
          setSelected("");
          refresh();
        }
      }}
    >
      <SheetTrigger asChild>
        <Button
          variant="outline"
          className="h-11 min-w-11 gap-1 rounded-full px-2 text-xs sm:h-8"
          title="代理协作与子代理模型"
          aria-label={`代理协作，${running.length} 个运行中，共 ${agents.length} 个`}
        >
          <Network className={running.length ? "text-emerald-500" : ""} />
          <span className="hidden lg:inline">代理协作</span>
          {stale
            ? "!"
            : agents.length > 0 && (
                <span className="font-mono">
                  {running.length}/{agents.length}
                </span>
              )}
        </Button>
      </SheetTrigger>
      <SheetContent
        className="h-dvh w-full gap-0 sm:max-w-md motion-reduce:animate-none"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <SheetHeader className="shrink-0 border-b border-border/60 pr-12">
          <div className="flex items-center gap-2">
            {current && (
              <Button
                variant="ghost"
                size="icon"
                className="size-11 sm:size-8"
                aria-label="返回代理列表"
                onClick={() => setSelected("")}
              >
                <ArrowLeft />
              </Button>
            )}
            <SheetTitle className="truncate">{current?.name ?? "代理协作"}</SheetTitle>
            {current && <AgentStatus agent={current} now={now} />}
          </div>
          <SheetDescription className="truncate text-xs">
            {current
              ? `${parentName(current)} → ${current.id}`
              : `${running.length} 个运行中 · ${history.length} 条历史记录`}
          </SheetDescription>
        </SheetHeader>
        {stale && (
          <Button variant="ghost" onClick={refresh}>
            状态更新失败，点击重试
          </Button>
        )}
        <div key={selected} className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">
          {!current && modelProps.providerId && (
            <AgentModel key={modelProps.providerId} {...modelProps} />
          )}
          {!current && !agents.length && !stale && (
            <div className="mx-auto max-w-xs space-y-2 py-8 text-center text-sm text-muted-foreground">
              <Network className="mx-auto mb-4 size-7" />
              <p className="font-semibold text-foreground">还没有子代理</p>
              <p>
                试着在对话中说“请拆给两个子代理，分别检查前端和后端”。分工后可在这里查看进度、追加指令或停止任务。
              </p>
            </div>
          )}
          {current ? (
            <>
              <p className="mb-4 break-all font-mono text-xs text-muted-foreground">
                运行模型 · {current.model || "客户端未报告"}
              </p>
              <h3 className="mb-2 text-xs font-semibold text-muted-foreground">
                分配任务 · {new Date(current.startedAt).toLocaleString()}
              </h3>
              <p className="mb-6 text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">
                {current.prompt || "未提供任务描述"}
              </p>
              <h3 className="mb-3 text-xs font-semibold text-muted-foreground">
                执行记录 · 最新在前
              </h3>
              {detail.isError && (
                <Button variant="ghost" onClick={() => void detail.refetch()}>
                  读取失败，点击重试
                </Button>
              )}
              {!detail.isError && !detail.data?.length && (
                <p className="text-sm text-muted-foreground">
                  {detail.isPending ? "正在读取…" : "暂无执行记录"}
                </p>
              )}
              <ol className="ml-1 border-l border-border pl-4">
                {detail.data
                  ?.slice()
                  .reverse()
                  .map((log) => (
                    <li
                      key={log.id}
                      className="relative pb-4 before:absolute before:top-2 before:-left-[19px] before:size-1.5 before:rounded-full before:bg-muted-foreground"
                    >
                      <details
                        open={
                          log.status === "in_progress" ||
                          log.title === "代理回复" ||
                          log.title === "任务结果" ||
                          log.title === "代理结果"
                        }
                      >
                        <summary className="cursor-pointer text-sm [overflow-wrap:anywhere]">
                          <time className="mr-2 font-mono text-xs text-muted-foreground">
                            {new Date(log.at).toLocaleTimeString()}
                          </time>
                          {log.title}
                          {log.status === "failed" && (
                            <span className="ml-2 text-destructive">失败</span>
                          )}
                        </summary>
                        <pre className="mt-2 max-h-64 overflow-y-auto rounded-xl bg-muted/50 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
                          {log.text || "暂无输出"}
                        </pre>
                      </details>
                    </li>
                  ))}
              </ol>
            </>
          ) : (
            [running, history].map((group, index) =>
              group.length ? (
                <section key={index} className="mb-5">
                  <h3 className="mb-2 text-xs font-semibold text-muted-foreground">
                    {index ? "历史记录" : "运行中"} · {group.length}
                  </h3>
                  {group.map((agent) => (
                    <button
                      type="button"
                      key={agentKey(agent)}
                      className="flex w-full items-center gap-2 rounded-xl px-2 py-3 text-left hover:bg-muted"
                      onClick={() => setSelected(agentKey(agent))}
                    >
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="flex items-center justify-between gap-2">
                          <strong className="truncate text-sm">{agent.name}</strong>
                          <AgentStatus agent={agent} now={now} />
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {parentName(agent)} → {agent.prompt || agent.id}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          {agent.model && <span className="text-foreground">{agent.model} · </span>}
                          {index
                            ? new Date(agent.startedAt).toLocaleString()
                            : (agent.logs.at(-1)?.title ?? "等待输出")}
                        </span>
                      </span>
                      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                    </button>
                  ))}
                </section>
              ) : null
            )
          )}
        </div>
        {current?.controllable && !stale && (
          <AgentControls
            key={`controls:${selected}`}
            agent={current}
            sessionId={sessionId}
            refresh={refresh}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
