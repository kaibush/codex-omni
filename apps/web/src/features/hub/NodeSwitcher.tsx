import {
  Activity,
  Check,
  ChevronDown,
  LayoutGrid,
  Plus,
  ShieldAlert
} from "lucide-react";
import { useNavigate } from "react-router";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { hubPath } from "@/lib/routes";
import { useNodeScope } from "@/lib/node-scope";
import { cn, formatDataSize } from "@/lib/utils";
import { nodeEntryPath, useHub } from "./HubProvider";

export function useHasNodeSwitcher(): boolean {
  const hub = useHub();
  const { isRemote } = useNodeScope();
  return hub.hubEnabled && (hub.nodes.length > 1 || isRemote || !hub.localNodeEnabled);
}

export function NodeSwitcher({
  compact = false,
  className
}: {
  compact?: boolean;
  className?: string;
}) {
  const navigate = useNavigate();
  const hub = useHub();
  const { nodeId, isRemote } = useNodeScope();
  const shouldRender = useHasNodeSwitcher();
  if (!shouldRender) return null;

  const currentNode =
    hub.activeNode ??
    hub.nodes.find((n) => n.id === nodeId) ?? {
      id: nodeId,
      name: isRemote ? nodeId : "本地工作台",
      isLocal: !isRemote,
      online: !isRemote,
      enabled: true,
      color: null,
      telemetry: null
    };

  const totalPendingApprovals = hub.nodes.reduce(
    (sum, n) => sum + (n.online ? (n.telemetry?.pendingApprovals ?? 0) : 0),
    0
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`切换客户端节点，当前 ${currentNode.name}`}
          className={cn(
            "inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border/75 bg-background/80 px-2.5 text-xs font-medium text-foreground shadow-2xs transition-colors hover:bg-muted/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            compact ? "h-7 max-w-[9.5rem]" : "h-8 w-full justify-between px-3",
            className
          )}
        >
          <span className="flex min-w-0 flex-1 items-center gap-1.5">
            <span
              className={cn(
                "shrink-0 rounded-full",
                compact ? "size-1.5" : "size-2",
                currentNode.online && currentNode.enabled
                  ? "bg-emerald-500"
                  : "bg-muted-foreground/45"
              )}
              style={
                currentNode.color && currentNode.online && currentNode.enabled
                  ? { backgroundColor: currentNode.color }
                  : undefined
              }
            />
            <span className="truncate">{currentNode.name}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            {totalPendingApprovals > 0 ? (
              <span className="inline-flex min-w-4 items-center justify-center rounded-full bg-amber-500/20 px-1 font-mono text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                {totalPendingApprovals}
              </span>
            ) : null}
            <ChevronDown className="size-3.5 text-muted-foreground" />
          </span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72 rounded-xl">
        <DropdownMenuLabel className="flex items-center justify-between text-[11px] font-medium text-muted-foreground">
          <span>客户端节点</span>
          <span className="font-mono">
            {hub.nodes.filter((n) => n.online && n.enabled).length}/{hub.nodes.length} 在线
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <div className="max-h-72 overflow-y-auto">
          {hub.nodes.map((node) => {
            const active = node.id === nodeId;
            const t = node.telemetry;
            const cpuText =
              typeof t?.cpuPercent === "number" ? `CPU ${Math.round(t.cpuPercent)}%` : null;
            const memText =
              typeof t?.memUsedBytes === "number" && typeof t?.memTotalBytes === "number"
                ? `${formatDataSize(t.memUsedBytes)}/${formatDataSize(t.memTotalBytes)}`
                : null;
            return (
              <DropdownMenuItem
                key={node.id}
                disabled={!node.enabled}
                onSelect={() => {
                  if (!active) {
                    navigate(nodeEntryPath(node.id, hub.isMultiNode));
                  }
                }}
                className="flex items-center justify-between gap-2 py-2"
              >
                <div className="flex min-w-0 flex-1 items-start gap-2">
                  <span
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      node.online && node.enabled ? "bg-emerald-500" : "bg-muted-foreground/45"
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      {node.color ? (
                        <span
                          className="size-2 shrink-0 rounded-full"
                          style={{ backgroundColor: node.color }}
                        />
                      ) : null}
                      <span className="truncate text-xs font-medium">{node.name}</span>
                      {node.isLocal ? (
                        <span className="rounded bg-muted px-1 py-0.2 font-mono text-[9.5px] text-muted-foreground">
                          本地
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[10.5px] text-muted-foreground">
                      {node.online && (cpuText || memText) ? (
                        <span>{[cpuText, memText].filter(Boolean).join(" · ")}</span>
                      ) : (
                        <span>{!node.enabled ? "已禁用" : node.online ? "在线" : "离线"}</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {node.online && (t?.activeRuns ?? 0) > 0 ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-700 dark:text-emerald-300">
                      <Activity className="size-2.5" />
                      {t!.activeRuns}
                    </span>
                  ) : null}
                  {node.online && (t?.pendingApprovals ?? 0) > 0 ? (
                    <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10px] text-amber-700 dark:text-amber-300">
                      <ShieldAlert className="size-2.5" />
                      {t!.pendingApprovals}
                    </span>
                  ) : null}
                  {active ? <Check className="size-3.5 text-primary" /> : null}
                </div>
              </DropdownMenuItem>
            );
          })}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate(hubPath())}>
          <LayoutGrid className="size-4" />
          主控总览台
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => hub.setOnboardingOpen(true)}>
          <Plus className="size-4" />
          接入新客户端
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
