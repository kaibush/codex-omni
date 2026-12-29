import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Cpu,
  FolderKanban,
  HardDrive,
  MemoryStick,
  Monitor,
  Plus,
  RefreshCw,
  Search,
  Server,
  Settings,
  ShieldAlert,
  TerminalSquare,
  X
} from "lucide-react";
import { useNavigate } from "react-router";
import { BrandMark } from "@/components/BrandMark";
import { ClientIcon } from "@/components/ClientIcon";
import { ThemeSwitch } from "@/components/theme-switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { joinDocumentTitle, useDocumentTitle } from "@/lib/document-title";
import { desktopPath, settingsPath, workspacePath } from "@/lib/routes";
import { formatDataSize, formatDateTime } from "@/lib/utils";
import { nodeEntryPath, useHub } from "./HubProvider";
import type { HubNodeSummary } from "./types";

type StatusFilter = "all" | "online" | "offline";

function clampPercent(value?: number | null): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

function calcUsedPercent(used?: number, total?: number): number | null {
  if (typeof used !== "number" || typeof total !== "number" || total <= 0) return null;
  return clampPercent((used / total) * 100);
}

function calcDiskPercent(free?: number, total?: number): number | null {
  if (typeof free !== "number" || typeof total !== "number" || total <= 0) return null;
  return clampPercent(((total - free) / total) * 100);
}

function MiniUsageBar({
  label,
  percent,
  detail,
  icon: Icon
}: {
  label: string;
  percent: number | null;
  detail: string;
  icon: typeof Cpu;
}) {
  const safe = percent ?? 0;
  const tone =
    safe >= 90 ? "bg-rose-500" : safe >= 75 ? "bg-amber-500" : "bg-primary";
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1 text-muted-foreground">
          <Icon className="size-3 shrink-0" />
          {label}
        </span>
        <span className="truncate font-mono text-[10.5px] text-foreground/85">{detail}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all duration-300 ${tone}`}
          style={{ width: `${safe}%` }}
        />
      </div>
    </div>
  );
}

export function HubControlCenter() {
  const navigate = useNavigate();
  const hub = useHub();
  useDocumentTitle(joinDocumentTitle(["主控总览台"]));

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const allTags = useMemo(() => {
    const tags = new Set<string>();
    for (const node of hub.nodes) {
      for (const tag of node.tags) {
        if (tag.trim()) tags.add(tag.trim());
      }
    }
    return [...tags].sort((a, b) => a.localeCompare(b));
  }, [hub.nodes]);

  const filteredNodes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return hub.nodes.filter((node) => {
      if (statusFilter === "online" && !(node.online && node.enabled)) return false;
      if (statusFilter === "offline" && node.online && node.enabled) return false;
      if (activeTag && !node.tags.includes(activeTag)) return false;
      if (!q) return true;
      return `${node.name} ${node.id} ${node.tags.join(" ")} ${node.platform ?? ""} ${node.arch ?? ""} ${node.lastIp ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [hub.nodes, query, statusFilter, activeTag]);

  const kpis = useMemo(() => {
    let online = 0;
    let activeRuns = 0;
    let pendingApprovals = 0;
    let activeTerminals = 0;
    for (const node of hub.nodes) {
      if (node.online && node.enabled) online += 1;
      if (node.online && node.telemetry) {
        activeRuns += node.telemetry.activeRuns ?? 0;
        pendingApprovals += node.telemetry.pendingApprovals ?? 0;
        activeTerminals += node.telemetry.activeTerminals ?? 0;
      }
    }
    return {
      online,
      total: hub.nodes.length,
      activeRuns,
      pendingApprovals,
      activeTerminals
    };
  }, [hub.nodes]);

  const aggregatedApprovals = useMemo(() => {
    const items: Array<{
      node: HubNodeSummary;
      id: string;
      projectId: string;
      projectName: string;
      sessionId: string;
      sessionTitle: string;
      tool: string;
    }> = [];
    for (const node of hub.nodes) {
      if (!node.online || !node.telemetry?.highlights?.pendingApprovals) continue;
      for (const item of node.telemetry.highlights.pendingApprovals) {
        items.push({ node, ...item });
      }
    }
    return items;
  }, [hub.nodes]);

  const aggregatedSessions = useMemo(() => {
    const items: Array<{
      node: HubNodeSummary;
      projectId: string;
      projectName: string;
      sessionId: string;
      title: string;
      clientType: string;
    }> = [];
    for (const node of hub.nodes) {
      if (!node.online || !node.telemetry?.highlights?.activeSessions) continue;
      for (const item of node.telemetry.highlights.activeSessions) {
        items.push({ node, ...item });
      }
    }
    return items;
  }, [hub.nodes]);

  const remoteCount = useMemo(
    () => hub.nodes.filter((node) => !node.isLocal).length,
    [hub.nodes]
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await hub.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div
      role="region"
      aria-label="主控总览台"
      tabIndex={0}
      className="relative z-[1] h-full min-h-0 overflow-x-hidden overflow-y-auto overscroll-y-contain bg-background pb-[env(safe-area-inset-bottom)] text-foreground"
    >
      {/* Top Header */}
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-border/70 bg-background px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <BrandMark className="size-8 shrink-0 rounded-xl" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="studio-display truncate text-base font-bold tracking-tight sm:text-lg">
                主控总览台
              </h1>
              <Badge variant="secondary" className="font-mono text-[10.5px]">
                {hub.hubEnabled ? "Hub" : "Standalone"}
              </Badge>
            </div>
            <p className="hidden text-xs text-muted-foreground sm:block">
              统一调度本地与远程客户端节点的工作区、会话、审批与运行状态
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
          >
            <RefreshCw className={`size-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">刷新</span>
          </Button>
          {hub.hubEnabled ? (
            <Button type="button" size="sm" onClick={() => hub.setOnboardingOpen(true)}>
              <Plus className="size-4" />
              接入新客户端
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(settingsPath("nodes"))}
          >
            <Settings className="size-3.5" />
            <span className="hidden sm:inline">全局设置</span>
          </Button>
          <ThemeSwitch />
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-5 sm:px-6 sm:py-6">
        {/* KPI Strip */}
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>在线节点</span>
              <Server className="size-4 text-emerald-500" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tracking-tight">{kpis.online}</span>
              <span className="font-mono text-xs text-muted-foreground">/ {kpis.total}</span>
            </div>
          </div>

          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>活跃运行对话</span>
              <Activity className="size-4 text-primary" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tracking-tight">{kpis.activeRuns}</span>
              <span className="text-xs text-muted-foreground">个运行中</span>
            </div>
          </div>

          <div
            className={`rounded-2xl border p-4 shadow-2xs ${
              kpis.pendingApprovals > 0
                ? "border-amber-500/45 bg-amber-500/8"
                : "border-border/80 bg-card"
            }`}
          >
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span
                className={
                  kpis.pendingApprovals > 0
                    ? "font-medium text-amber-700 dark:text-amber-300"
                    : undefined
                }
              >
                待审批请求
              </span>
              <ShieldAlert
                className={`size-4 ${
                  kpis.pendingApprovals > 0 ? "text-amber-500" : "text-muted-foreground"
                }`}
              />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span
                className={`font-mono text-2xl font-bold tracking-tight ${
                  kpis.pendingApprovals > 0 ? "text-amber-700 dark:text-amber-300" : ""
                }`}
              >
                {kpis.pendingApprovals}
              </span>
              <span className="text-xs text-muted-foreground">项待处理</span>
            </div>
          </div>

          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>活跃终端</span>
              <TerminalSquare className="size-4 text-muted-foreground" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="font-mono text-2xl font-bold tracking-tight">
                {kpis.activeTerminals}
              </span>
              <span className="text-xs text-muted-foreground">个会话</span>
            </div>
          </div>
        </section>

        {/* Filter Bar */}
        <section className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <div className="relative min-w-52 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索节点名称、ID、标签或系统…"
                aria-label="搜索节点"
                className="h-9 rounded-full pl-8 pr-8 text-xs"
              />
              {query ? (
                <button
                  type="button"
                  aria-label="清空搜索"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              ) : null}
            </div>

            <div className="flex items-center gap-1 rounded-full border border-border/80 bg-muted/40 p-0.5 text-xs">
              {(
                [
                  ["all", "全部"],
                  ["online", "在线"],
                  ["offline", "离线"]
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setStatusFilter(id)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    statusFilter === id
                      ? "bg-card text-foreground shadow-2xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {allTags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {allTags.map((tag) => {
                const selected = activeTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setActiveTag(selected ? null : tag)}
                    className={`rounded-full border px-2.5 py-0.5 text-xs transition-colors ${
                      selected
                        ? "border-primary bg-primary/10 font-medium text-primary"
                        : "border-border/75 bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    #{tag}
                  </button>
                );
              })}
            </div>
          ) : null}
        </section>

        {/* Node Cards Grid */}
        <section className="space-y-3">
          {filteredNodes.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border/80 bg-muted/20 px-6 py-12 text-center">
              <Server className="size-7 text-muted-foreground/60" />
              <div className="space-y-1">
                <p className="text-sm font-medium">
                  {hub.nodes.length === 0 ? "尚未接入任何客户端节点" : "没有符合筛选条件的节点"}
                </p>
                <p className="text-xs text-muted-foreground">
                  {hub.nodes.length === 0
                    ? "点击「接入新客户端」生成一次性接入命令，将远程主机注册到当前主控台。"
                    : "尝试清空搜索关键字或切换状态筛选。"}
                </p>
              </div>
              {hub.hubEnabled && hub.nodes.length === 0 ? (
                <Button size="sm" onClick={() => hub.setOnboardingOpen(true)}>
                  <Plus className="size-4" />
                  接入新客户端
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {filteredNodes.map((node) => {
                const isOnline = node.online && node.enabled;
                const telemetry = node.telemetry;
                const cpuPct =
                  typeof telemetry?.cpuPercent === "number"
                    ? clampPercent(telemetry.cpuPercent)
                    : null;
                const memPct = calcUsedPercent(
                  telemetry?.memUsedBytes,
                  telemetry?.memTotalBytes
                );
                const diskPct = calcDiskPercent(
                  telemetry?.diskFreeBytes,
                  telemetry?.diskTotalBytes
                );
                const statusLabel = !node.enabled ? "已禁用" : node.online ? "在线" : "离线";
                const statusDotClass = !node.enabled
                  ? "bg-amber-500"
                  : node.online
                    ? "bg-emerald-500"
                    : "bg-muted-foreground/45";

                return (
                  <article
                    key={node.id}
                    className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xs transition-all hover:border-border hover:shadow-sm"
                  >
                    {node.color ? (
                      <div
                        className="h-1 w-full shrink-0"
                        style={{ backgroundColor: node.color }}
                        aria-hidden="true"
                      />
                    ) : null}

                    <div className="flex flex-1 flex-col gap-3.5 p-4">
                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`size-2 shrink-0 rounded-full ${statusDotClass}`}
                              aria-label={statusLabel}
                            />
                            <h2 className="truncate text-sm font-semibold text-foreground">
                              {node.name}
                            </h2>
                            {node.isLocal ? (
                              <Badge variant="secondary" className="text-[10px]">
                                本地
                              </Badge>
                            ) : null}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
                            <span className="truncate">{node.id}</span>
                            {node.platform ? (
                              <span>
                                · {node.platform}
                                {node.arch ? `/${node.arch}` : ""}
                              </span>
                            ) : null}
                            {node.agentVersion ? <span>· v{node.agentVersion}</span> : null}
                          </div>
                        </div>

                        <Badge
                          variant={
                            !node.enabled ? "warning" : node.online ? "success" : "outline"
                          }
                          className="shrink-0 text-[10.5px]"
                        >
                          {statusLabel}
                        </Badge>
                      </div>

                      {/* Tags */}
                      {node.tags.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {node.tags.map((tag) => (
                            <span
                              key={tag}
                              className="rounded-md bg-muted px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground"
                            >
                              #{tag}
                            </span>
                          ))}
                        </div>
                      ) : null}

                      {/* Telemetry */}
                      {isOnline && telemetry ? (
                        <div className="space-y-2 rounded-xl border border-border/60 bg-muted/25 p-3">
                          <MiniUsageBar
                            icon={Cpu}
                            label="CPU"
                            percent={cpuPct}
                            detail={cpuPct !== null ? `${cpuPct}%` : "—"}
                          />
                          <MiniUsageBar
                            icon={MemoryStick}
                            label="内存"
                            percent={memPct}
                            detail={
                              telemetry.memUsedBytes !== undefined &&
                              telemetry.memTotalBytes !== undefined
                                ? `${formatDataSize(telemetry.memUsedBytes)} / ${formatDataSize(telemetry.memTotalBytes)}`
                                : memPct !== null
                                  ? `${memPct}%`
                                  : "—"
                            }
                          />
                          <MiniUsageBar
                            icon={HardDrive}
                            label="磁盘"
                            percent={diskPct}
                            detail={
                              telemetry.diskFreeBytes !== undefined &&
                              telemetry.diskTotalBytes !== undefined
                                ? `可用 ${formatDataSize(telemetry.diskFreeBytes)}`
                                : diskPct !== null
                                  ? `${diskPct}%`
                                  : "—"
                            }
                          />
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 rounded-xl border border-dashed border-border/70 bg-muted/20 px-3 py-3 text-xs text-muted-foreground">
                          <AlertTriangle className="size-3.5 shrink-0" />
                          <span className="truncate">
                            {!node.enabled
                              ? "该节点已在主控台被禁用"
                              : node.lastSeenAt
                                ? `上次在线：${formatDateTime(node.lastSeenAt)}`
                                : "尚未收到节点心跳"}
                          </span>
                        </div>
                      )}

                      {/* Counters */}
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5">
                          <FolderKanban className="size-3" />
                          {telemetry?.projects ?? 0} 项目
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                            (telemetry?.activeRuns ?? 0) > 0
                              ? "bg-emerald-500/12 font-medium text-emerald-700 dark:text-emerald-300"
                              : "bg-muted/60"
                          }`}
                        >
                          <Activity className="size-3" />
                          {telemetry?.activeRuns ?? 0} 运行
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 ${
                            (telemetry?.pendingApprovals ?? 0) > 0
                              ? "bg-amber-500/15 font-medium text-amber-700 dark:text-amber-300"
                              : "bg-muted/60"
                          }`}
                        >
                          <ShieldAlert className="size-3" />
                          {telemetry?.pendingApprovals ?? 0} 审批
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-md bg-muted/60 px-2 py-0.5">
                          <TerminalSquare className="size-3" />
                          {telemetry?.activeTerminals ?? 0} 终端
                        </span>
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="flex flex-wrap items-center gap-2 border-t border-border/65 bg-muted/20 px-4 py-2.5">
                      <Button
                        type="button"
                        size="sm"
                        className="h-8 flex-1 text-xs"
                        disabled={!node.enabled}
                        onClick={() => navigate(nodeEntryPath(node.id, hub.isMultiNode))}
                      >
                        进入工作台
                        <ArrowUpRight className="size-3.5" />
                      </Button>
                      {node.capabilities?.desktop ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-8 px-2.5 text-xs"
                          disabled={!isOnline}
                          title="打开虚拟桌面"
                          onClick={() => navigate(desktopPath(node.id))}
                        >
                          <Monitor className="size-3.5" />
                          <span className="hidden sm:inline">桌面</span>
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 px-2.5 text-xs"
                        title="节点设置"
                        onClick={() => navigate(settingsPath("system-info", node.id))}
                      >
                        <Settings className="size-3.5" />
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {hub.hubEnabled && remoteCount === 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-border/80 bg-muted/20 px-5 py-4">
              <div className="space-y-0.5">
                <p className="text-sm font-medium">还没有接入远程客户端节点</p>
                <p className="text-xs text-muted-foreground">
                  可以将其他 Linux/macOS/GPU 开发机作为客户端接入当前主控台，随时切换工作区与分发配置。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {hub.localNodeEnabled ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(nodeEntryPath("local", hub.isMultiNode))}
                  >
                    进入本地工作台
                  </Button>
                ) : null}
                <Button type="button" size="sm" onClick={() => hub.setOnboardingOpen(true)}>
                  <Plus className="size-4" />
                  接入新客户端
                </Button>
              </div>
            </div>
          ) : null}
        </section>

        {/* Cross-Node Live Activity */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Pending Approvals */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-amber-500" />
                <h2 className="text-sm font-semibold">跨节点待审批汇总</h2>
              </div>
              <Badge variant={aggregatedApprovals.length > 0 ? "warning" : "secondary"}>
                {aggregatedApprovals.length}
              </Badge>
            </div>

            {aggregatedApprovals.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/70 py-6 text-center text-xs text-muted-foreground">
                当前所有在线节点均无待处理审批。
              </p>
            ) : (
              <div className="space-y-2">
                {aggregatedApprovals.map((item) => (
                  <button
                    key={`${item.node.id}:${item.id}`}
                    type="button"
                    onClick={() =>
                      navigate(workspacePath(item.projectId, item.sessionId, item.node.id))
                    }
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/75 bg-background/60 px-3 py-2.5 text-left transition-colors hover:border-amber-500/45 hover:bg-amber-500/5"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {item.node.name}
                        </Badge>
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-[10.5px] font-medium text-amber-700 dark:text-amber-300">
                          {item.tool}
                        </span>
                      </div>
                      <p className="truncate text-xs font-medium text-foreground">
                        {item.sessionTitle}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {item.projectName}
                      </p>
                    </div>
                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Active Running Sessions */}
          <div className="rounded-2xl border border-border/80 bg-card p-4 shadow-2xs">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="size-4 text-emerald-500" />
                <h2 className="text-sm font-semibold">正在运行的对话</h2>
              </div>
              <Badge variant={aggregatedSessions.length > 0 ? "success" : "secondary"}>
                {aggregatedSessions.length}
              </Badge>
            </div>

            {aggregatedSessions.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border/70 py-6 text-center text-xs text-muted-foreground">
                当前所有在线节点均无正在执行的对话。
              </p>
            ) : (
              <div className="space-y-2">
                {aggregatedSessions.map((item) => (
                  <button
                    key={`${item.node.id}:${item.sessionId}`}
                    type="button"
                    onClick={() =>
                      navigate(workspacePath(item.projectId, item.sessionId, item.node.id))
                    }
                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-border/75 bg-background/60 px-3 py-2.5 text-left transition-colors hover:border-primary/45 hover:bg-muted/40"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline" className="text-[10px]">
                          {item.node.name}
                        </Badge>
                        <ClientIcon
                          client={item.clientType === "claude-code" ? "claude-code" : "codex"}
                          className="size-3.5"
                        />
                        <span className="truncate text-[11px] text-muted-foreground">
                          {item.projectName}
                        </span>
                      </div>
                      <p className="truncate text-xs font-medium text-foreground">{item.title}</p>
                    </div>
                    <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
