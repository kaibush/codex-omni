import { useEffect, useState } from "react";
import { ArrowRight, GitFork, MessageSquareText } from "lucide-react";
import { clientName, clientType } from "@codex-omni/protocol";
import { ClientIcon } from "@/components/ClientIcon";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Provider, Session } from "@/types";

export function ProviderContinuationDialog({
  open,
  onOpenChange,
  source,
  target,
  onConfirm,
  busy
}: {
  open: boolean;
  onOpenChange: (value: boolean) => void;
  source: Session | null;
  target: Provider | null;
  onConfirm: (mode: "same-session" | "new-session") => void;
  busy: boolean;
}) {
  const [mode, setMode] = useState<"same-session" | "new-session">("same-session");
  useEffect(() => {
    if (open) setMode("same-session");
  }, [open, target?.id]);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-2xl border-border/80 sm:max-w-md">
        <DialogTitle className="studio-display text-base font-semibold">切换供应商</DialogTitle>
        <DialogDescription className="text-xs leading-relaxed">
          选择如何使用新的供应商继续当前工作。
        </DialogDescription>
        <div className="my-3 flex min-w-0 items-center gap-2.5 rounded-xl border border-border/75 bg-muted/45 px-3 py-2.5 text-xs">
          <span className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
            <ClientIcon client={source?.clientType} />
            <span className="truncate">{source?.title}</span>
          </span>
          <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-1 items-center gap-1.5 font-medium">
            <ClientIcon client={clientType(target?.kind)} />
            <span className="truncate">
              {clientName(target?.kind)} · {target?.name}
            </span>
          </span>
        </div>
        <div className="space-y-2" role="radiogroup" aria-label="继续方式">
          <button
            type="button"
            role="radio"
            aria-checked={mode === "same-session"}
            onClick={() => setMode("same-session")}
            className={`flex w-full gap-3 rounded-xl border p-3.5 text-left transition-colors ${mode === "same-session" ? "border-foreground bg-foreground/[0.04]" : "border-border/80 hover:bg-muted/50"}`}
          >
            <MessageSquareText className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="block text-sm font-medium">在当前对话继续</span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                延续当前客户端的原生会话，保留已有消息与工具上下文。
              </span>
            </span>
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={mode === "new-session"}
            onClick={() => setMode("new-session")}
            className={`flex w-full gap-3 rounded-xl border p-3.5 text-left transition-colors ${mode === "new-session" ? "border-foreground bg-foreground/[0.04]" : "border-border/80 hover:bg-muted/50"}`}
          >
            <GitFork className="mt-0.5 size-4 shrink-0" />
            <span>
              <span className="block text-sm font-medium">新建分叉对话</span>
              <span className="mt-1 block text-xs leading-5 text-muted-foreground">
                {source?.clientType === "codex" && source?.threadId
                  ? "分叉独立原生会话，完整保留历史消息与工具上下文，不改变原对话。"
                  : "按分叉方式创建独立对话，保留已有消息记录，不改变原对话。"}
              </span>
            </span>
          </button>
        </div>
        <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
          当前对话使用 {clientName(source?.clientType)}，只能切换同一客户端的供应商。
          {source?.clientType === "codex" && source?.threadId
            ? "新建分叉对话会直接克隆原生会话线程，不再拼接截断摘要提示词。"
            : "新建分叉对话会保留已有消息并独立延续，原对话保持不变。"}
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button
            className="h-9 rounded-full px-4"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            取消
          </Button>
          <Button className="h-9 rounded-full px-4" disabled={busy} onClick={() => onConfirm(mode)}>
            {busy ? "正在切换…" : mode === "same-session" ? "在当前对话继续" : "创建分叉对话"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
