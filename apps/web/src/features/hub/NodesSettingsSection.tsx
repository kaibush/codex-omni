import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUpRight,
  Copy,
  KeyRound,
  LayoutGrid,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Settings,
  Trash2
} from "lucide-react";
import { toast } from "sonner";
import { useNavigate } from "react-router";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SettingsCard } from "@/features/workspace/settings/settings-ui";
import { hubApi } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { evictNodeQueryClient } from "@/lib/node-scope";
import { hubPath, settingsPath } from "@/lib/routes";
import { formatDateTime } from "@/lib/utils";
import { nodeEntryPath, useHub } from "./HubProvider";
import type { EnrollmentTokenSummary, HubNodeSummary, RotateSecretResponse } from "./types";

const COLOR_PRESETS = [
  "#0f766e",
  "#2563eb",
  "#7c3aed",
  "#db2777",
  "#d97706",
  "#16a34a",
  "#dc2626"
];

export function NodesSettingsSection() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const hub = useHub();

  const [editingNode, setEditingNode] = useState<HubNodeSummary | null>(null);
  const [editName, setEditName] = useState("");
  const [editTags, setEditTags] = useState("");
  const [editColor, setEditColor] = useState<string>("");
  const [rotatedSecret, setRotatedSecret] = useState<RotateSecretResponse | null>(null);

  const tokensQuery = useQuery({
    queryKey: ["hub", "enrollment-tokens"],
    enabled: hub.hubEnabled,
    queryFn: async () => {
      const data = await hubApi<{ tokens: EnrollmentTokenSummary[] }>(
        "/api/hub/enrollment-tokens"
      );
      return Array.isArray(data.tokens) ? data.tokens : [];
    }
  });

  const updateNodeMutation = useMutation({
    mutationFn: async (input: {
      nodeId: string;
      body: {
        name?: string;
        tags?: string[];
        color?: string | null;
        enabled?: boolean;
      };
    }) =>
      hubApi<{ node: HubNodeSummary }>(`/api/hub/nodes/${encodeURIComponent(input.nodeId)}`, {
        method: "PUT",
        body: JSON.stringify(input.body)
      }),
    onSuccess: async () => {
      setEditingNode(null);
      await hub.refetch();
      toast.success("节点信息已更新");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "更新节点失败")
  });

  const rotateSecretMutation = useMutation({
    mutationFn: (nodeId: string) =>
      hubApi<RotateSecretResponse>(
        `/api/hub/nodes/${encodeURIComponent(nodeId)}/rotate-secret`,
        { method: "POST" }
      ),
    onSuccess: (result) => {
      setRotatedSecret(result);
      toast.success("节点密钥已轮换");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "轮换密钥失败")
  });

  const deleteNodeMutation = useMutation({
    mutationFn: (nodeId: string) =>
      hubApi<{ ok: boolean }>(`/api/hub/nodes/${encodeURIComponent(nodeId)}`, {
        method: "DELETE"
      }),
    onSuccess: async (_, nodeId) => {
      evictNodeQueryClient(nodeId);
      await hub.refetch();
      toast.success("节点已移除");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "删除节点失败")
  });

  const revokeTokenMutation = useMutation({
    mutationFn: (id: string) =>
      hubApi<{ ok: boolean }>(`/api/hub/enrollment-tokens/${encodeURIComponent(id)}`, {
        method: "DELETE"
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["hub", "enrollment-tokens"] });
      toast.success("已吊销接入令牌");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "吊销失败")
  });

  const openEdit = (node: HubNodeSummary) => {
    setEditingNode(node);
    setEditName(node.name);
    setEditTags(node.tags.join(", "));
    setEditColor(node.color ?? "");
  };

  const tokens = tokensQuery.data ?? [];

  return (
    <>
      <SettingsCard
        title="客户端节点管理"
        description="统一管理本地与远程客户端节点，支持重命名、标签分组、启停、轮换密钥与一键跳转。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => navigate(hubPath())}
            >
              <LayoutGrid className="size-3.5" />
              总览台
            </Button>
            {hub.hubEnabled ? (
              <Button type="button" size="sm" onClick={() => hub.setOnboardingOpen(true)}>
                <Plus className="size-4" />
                接入新客户端
              </Button>
            ) : null}
          </div>
        }
      >
        {!hub.hubEnabled ? (
          <div className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
            当前服务端以单机模式运行（未启用 Hub 多节点控制平面）。
          </div>
        ) : hub.nodes.length === 0 ? (
          <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            暂未注册任何客户端节点，点击「接入新客户端」添加远程节点。
          </div>
        ) : (
          <div className="space-y-2.5">
            {hub.nodes.map((node) => (
              <div
                key={node.id}
                className="flex flex-col gap-3 rounded-xl border border-border/80 bg-background/60 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <div className="mt-1 flex items-center gap-1.5">
                    <span
                      className={`size-2.5 shrink-0 rounded-full ${
                        !node.enabled
                          ? "bg-amber-500"
                          : node.online
                            ? "bg-emerald-500"
                            : "bg-muted-foreground/45"
                      }`}
                    />
                    {node.color ? (
                      <span
                        className="size-2.5 shrink-0 rounded-full ring-1 ring-black/10"
                        style={{ backgroundColor: node.color }}
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold">{node.name}</span>
                      {node.isLocal ? <Badge variant="secondary">本地</Badge> : null}
                      <Badge
                        variant={
                          !node.enabled ? "warning" : node.online ? "success" : "outline"
                        }
                      >
                        {!node.enabled ? "已禁用" : node.online ? "在线" : "离线"}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground">
                      <span>{node.id}</span>
                      {node.platform ? (
                        <span>
                          · {node.platform}
                          {node.arch ? `/${node.arch}` : ""}
                        </span>
                      ) : null}
                      {node.agentVersion ? <span>· v{node.agentVersion}</span> : null}
                      {node.lastIp ? <span>· {node.lastIp}</span> : null}
                    </div>
                    {node.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {node.tags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-muted px-1.5 py-0.5 text-[10.5px] text-muted-foreground"
                          >
                            #{tag}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    disabled={!node.enabled}
                    onClick={() => navigate(nodeEntryPath(node.id, hub.isMultiNode))}
                  >
                    工作台
                    <ArrowUpRight className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    title="管理该节点配置"
                    onClick={() => navigate(settingsPath("system-info", node.id))}
                  >
                    <Settings className="size-3.5" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    title="编辑节点名称与标签"
                    onClick={() => openEdit(node)}
                  >
                    <Pencil className="size-3.5" />
                  </Button>
                  {!node.isLocal ? (
                    <>
                      <Switch
                        checked={node.enabled}
                        aria-label={`${node.enabled ? "禁用" : "启用"}节点 ${node.name}`}
                        disabled={updateNodeMutation.isPending}
                        onCheckedChange={(enabled) =>
                          updateNodeMutation.mutate({ nodeId: node.id, body: { enabled } })
                        }
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8"
                        title="轮换节点密钥"
                        disabled={rotateSecretMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `确认轮换「${node.name}」的通信密钥？轮换后需在目标主机使用新命令重连。`
                            )
                          ) {
                            rotateSecretMutation.mutate(node.id);
                          }
                        }}
                      >
                        <KeyRound className="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="size-8 text-muted-foreground hover:text-destructive"
                        title="删除节点"
                        disabled={deleteNodeMutation.isPending}
                        onClick={() => {
                          if (
                            window.confirm(
                              `确认从主控台移除节点「${node.name}」（${node.id}）？此操作不会删除远程主机上的本地数据。`
                            )
                          ) {
                            deleteNodeMutation.mutate(node.id);
                          }
                        }}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </SettingsCard>

      {hub.hubEnabled ? (
        <SettingsCard
          title="活跃接入令牌"
          description="尚未过期的一次性接入令牌；如不再需要请及时吊销。"
          actions={
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void queryClient.invalidateQueries({ queryKey: ["hub", "enrollment-tokens"] })
              }
            >
              <RefreshCw className={`size-3.5 ${tokensQuery.isFetching ? "animate-spin" : ""}`} />
              刷新
            </Button>
          }
        >
          {tokens.length === 0 ? (
            <p className="rounded-xl border border-dashed py-6 text-center text-xs text-muted-foreground">
              当前没有活跃的接入令牌。
            </p>
          ) : (
            <div className="space-y-2">
              {tokens.map((token) => (
                <div
                  key={token.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border/75 bg-background/60 px-3.5 py-2.5"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Server className="size-3.5 text-muted-foreground" />
                      <span className="text-sm font-medium">
                        {token.presetName || token.presetNodeId || "未命名令牌"}
                      </span>
                      {token.presetNodeId ? (
                        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                          {token.presetNodeId}
                        </code>
                      ) : null}
                      <Badge variant="outline" className="font-mono text-[10px]">
                        {token.usedCount} / {token.maxUses} 次
                      </Badge>
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      创建于 {formatDateTime(token.createdAt)} · 过期于{" "}
                      {formatDateTime(token.expiresAt)}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs text-destructive hover:bg-destructive/10"
                    disabled={revokeTokenMutation.isPending}
                    onClick={() => revokeTokenMutation.mutate(token.id)}
                  >
                    吊销
                  </Button>
                </div>
              ))}
            </div>
          )}
        </SettingsCard>
      ) : null}

      {/* Edit Node Dialog */}
      <Dialog open={Boolean(editingNode)} onOpenChange={(open) => !open && setEditingNode(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>编辑节点信息</DialogTitle>
            <DialogDescription>
              修改节点「{editingNode?.id}」的显示名称、标签与标识色。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="edit-node-name">显示名称</Label>
              <Input
                id="edit-node-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-node-tags">标签（逗号分隔）</Label>
              <Input
                id="edit-node-tags"
                placeholder="例如 us, gpu, prod"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>节点标识色</Label>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditColor("")}
                  className={`h-7 rounded-full border px-2.5 text-xs ${
                    !editColor
                      ? "border-primary bg-primary/10 font-medium text-primary"
                      : "border-border text-muted-foreground"
                  }`}
                >
                  无
                </button>
                {COLOR_PRESETS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    aria-label={`选择颜色 ${color}`}
                    onClick={() => setEditColor(color)}
                    className={`size-6 rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-110 ${
                      editColor === color ? "ring-2 ring-primary" : ""
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setEditingNode(null)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={!editName.trim() || updateNodeMutation.isPending || !editingNode}
              onClick={() => {
                if (!editingNode) return;
                const tags = editTags
                  .split(/[,，\s]+/)
                  .map((t) => t.trim())
                  .filter(Boolean);
                updateNodeMutation.mutate({
                  nodeId: editingNode.id,
                  body: {
                    name: editName.trim(),
                    tags,
                    color: editColor || null
                  }
                });
              }}
            >
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rotated Secret Dialog */}
      <Dialog
        open={Boolean(rotatedSecret)}
        onOpenChange={(open) => !open && setRotatedSecret(null)}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="size-4 text-primary" />
              已轮换节点密钥
            </DialogTitle>
            <DialogDescription>
              旧密钥已失效。请在目标客户端（{rotatedSecret?.nodeId}）运行以下重连命令。
            </DialogDescription>
          </DialogHeader>
          {rotatedSecret ? (
            <div className="overflow-hidden rounded-xl border bg-muted/40">
              <div className="flex h-9 items-center justify-between border-b px-3">
                <span className="font-mono text-[11px] text-muted-foreground">重连命令</span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2.5 text-xs"
                  onClick={() =>
                    void copyTextToClipboard(rotatedSecret.command).then((ok) => {
                      if (ok) toast.success("重连命令已复制");
                      else toast.error("复制失败");
                    })
                  }
                >
                  <Copy className="size-3.5" />
                  复制
                </Button>
              </div>
              <pre className="overflow-x-auto p-3 font-mono text-xs leading-6 whitespace-pre-wrap break-all">
                <code>{rotatedSecret.command}</code>
              </pre>
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" onClick={() => setRotatedSecret(null)}>
              关闭
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
