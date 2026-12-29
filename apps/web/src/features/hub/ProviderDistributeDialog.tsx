import { useEffect, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, LoaderCircle, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { hubApi } from "@/lib/api";
import type { Provider } from "@/types";
import { useHub } from "./HubProvider";
import type { ProviderDistributeResult } from "./types";

export function ProviderDistributeDialog({
  open,
  onOpenChange,
  sourceNodeId,
  providers
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceNodeId: string;
  providers: Provider[];
}) {
  const hub = useHub();
  const [selectedTargets, setSelectedTargets] = useState<string[]>([]);
  const [selectedProviderIds, setSelectedProviderIds] = useState<string[]>([]);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [results, setResults] = useState<ProviderDistributeResult[] | null>(null);

  const targetCandidates = useMemo(
    () => hub.nodes.filter((n) => n.id !== sourceNodeId && n.online && n.enabled),
    [hub.nodes, sourceNodeId]
  );

  const sourceNodeName =
    hub.getNode(sourceNodeId)?.name ?? (sourceNodeId === "local" ? "本地节点" : sourceNodeId);

  useEffect(() => {
    if (!open) return;
    setSelectedTargets(targetCandidates.map((n) => n.id));
    setSelectedProviderIds(providers.map((p) => p.id));
    setMode("merge");
    setResults(null);
  }, [open, targetCandidates, providers]);

  const distributeMutation = useMutation({
    mutationFn: () =>
      hubApi<{ results: ProviderDistributeResult[] }>("/api/hub/providers/distribute", {
        method: "POST",
        body: JSON.stringify({
          sourceNodeId,
          providerIds:
            selectedProviderIds.length === providers.length ? undefined : selectedProviderIds,
          targetNodeIds: selectedTargets,
          mode
        })
      }),
    onSuccess: (data) => {
      const list = Array.isArray(data.results) ? data.results : [];
      setResults(list);
      const okCount = list.filter((r) => r.ok).length;
      if (okCount === list.length) {
        toast.success(`已向 ${okCount} 个节点同步供应商配置`);
      } else {
        toast.warning(`同步完成：${okCount}/${list.length} 个节点成功`);
      }
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "分发供应商配置失败")
  });

  const toggleTarget = (id: string) => {
    setSelectedTargets((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleProvider = (id: string) => {
    setSelectedProviderIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="size-4 text-primary" />
            分发供应商配置到其他节点
          </DialogTitle>
          <DialogDescription>
            从当前节点「{sourceNodeName}」同步供应商与模型配置到选中的在线客户端节点。
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Providers to distribute */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>要同步的供应商（{selectedProviderIds.length}/{providers.length}）</span>
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() =>
                  setSelectedProviderIds(
                    selectedProviderIds.length === providers.length
                      ? []
                      : providers.map((p) => p.id)
                  )
                }
              >
                {selectedProviderIds.length === providers.length ? "取消全选" : "全选"}
              </button>
            </div>
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-xl border border-border/75 bg-muted/20 p-2.5">
              {providers.map((provider) => {
                const checked = selectedProviderIds.includes(provider.id);
                return (
                  <label
                    key={provider.id}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/60"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProvider(provider.id)}
                        className="size-3.5 rounded accent-primary"
                      />
                      <span className="truncate font-medium">{provider.name}</span>
                      {provider.isDefault ? <Badge variant="secondary">默认</Badge> : null}
                    </span>
                    <span className="truncate font-mono text-[10.5px] text-muted-foreground">
                      {provider.model || provider.kind}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Target nodes */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-medium">
              <span>目标在线节点（{selectedTargets.length}/{targetCandidates.length}）</span>
              {targetCandidates.length > 0 ? (
                <button
                  type="button"
                  className="text-primary hover:underline"
                  onClick={() =>
                    setSelectedTargets(
                      selectedTargets.length === targetCandidates.length
                        ? []
                        : targetCandidates.map((n) => n.id)
                    )
                  }
                >
                  {selectedTargets.length === targetCandidates.length ? "取消全选" : "全选"}
                </button>
              ) : null}
            </div>
            {targetCandidates.length === 0 ? (
              <p className="rounded-xl border border-dashed py-5 text-center text-xs text-muted-foreground">
                当前没有其他在线节点可接收同步。
              </p>
            ) : (
              <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-border/75 bg-muted/20 p-2.5">
                {targetCandidates.map((node) => {
                  const checked = selectedTargets.includes(node.id);
                  return (
                    <label
                      key={node.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-muted/60"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTarget(node.id)}
                          className="size-3.5 rounded accent-primary"
                        />
                        <span className="size-2 shrink-0 rounded-full bg-emerald-500" />
                        <span className="truncate font-medium">{node.name}</span>
                      </span>
                      <span className="font-mono text-[10.5px] text-muted-foreground">
                        {node.id}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mode */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["merge", "合并模式（推荐）", "保留目标节点现有供应商，按配置合并新增或更新"],
                ["replace", "覆盖模式", "用选中的供应商列表覆盖目标节点的供应商配置"]
              ] as const
            ).map(([id, title, desc]) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={`rounded-xl border p-2.5 text-left transition-colors ${
                  mode === id
                    ? "border-primary bg-primary/8"
                    : "border-border/75 hover:bg-muted/50"
                }`}
              >
                <div className="text-xs font-semibold">{title}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">{desc}</div>
              </button>
            ))}
          </div>

          {/* Results */}
          {results ? (
            <div className="space-y-1.5 rounded-xl border border-border/80 bg-muted/30 p-3">
              <div className="text-xs font-semibold">分发结果</div>
              {results.map((row) => {
                const nodeName = hub.getNode(row.nodeId)?.name ?? row.nodeId;
                return (
                  <div
                    key={row.nodeId}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      {row.ok ? (
                        <CheckCircle2 className="size-3.5 text-emerald-500" />
                      ) : (
                        <AlertTriangle className="size-3.5 text-destructive" />
                      )}
                      {nodeName}
                    </span>
                    <span className={row.ok ? "text-muted-foreground" : "text-destructive"}>
                      {row.ok
                        ? `成功${typeof row.imported === "number" ? `（同步 ${row.imported} 项）` : ""}`
                        : row.error || "同步失败"}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            关闭
          </Button>
          <Button
            type="button"
            disabled={
              selectedTargets.length === 0 ||
              selectedProviderIds.length === 0 ||
              distributeMutation.isPending
            }
            onClick={() => distributeMutation.mutate()}
          >
            {distributeMutation.isPending ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Send className="size-3.5" />
            )}
            开始分发
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
