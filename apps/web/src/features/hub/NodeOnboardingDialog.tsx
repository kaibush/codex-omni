import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import {
  ArrowRight,
  CheckCircle2,
  Copy,
  LoaderCircle,
  Radio,
  Server,
  Terminal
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { hubApi } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { nodeEntryPath, useHub } from "./HubProvider";
import type { CreatedEnrollmentToken } from "./types";

const EXPIRY_OPTIONS = [
  { value: "15", label: "15 分钟" },
  { value: "60", label: "1 小时" },
  { value: "1440", label: "24 小时" }
];

export function NodeOnboardingDialog({
  open,
  onOpenChange,
  onCreated
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: () => void;
}) {
  const navigate = useNavigate();
  const hub = useHub();
  const [name, setName] = useState("");
  const [nodeId, setNodeId] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [expiresInMinutes, setExpiresInMinutes] = useState("60");
  const [created, setCreated] = useState<CreatedEnrollmentToken | null>(null);
  const baselineNodeIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    // Reset form state only when dialog reopens cleanly without an active token
    if (!created) {
      baselineNodeIdsRef.current = new Set(hub.nodes.map((n) => n.id));
    }
  }, [open, created, hub.nodes]);

  const createMutation = useMutation({
    mutationFn: async () => {
      const tags = tagsText
        .split(/[,，\s]+/)
        .map((t) => t.trim())
        .filter(Boolean);
      const body: Record<string, unknown> = {
        name: name.trim(),
        expiresInMinutes: Number(expiresInMinutes) || 60,
        maxUses: 1
      };
      if (nodeId.trim()) body.nodeId = nodeId.trim();
      if (tags.length > 0) body.tags = tags;
      return hubApi<CreatedEnrollmentToken>("/api/hub/enrollment-tokens", {
        method: "POST",
        body: JSON.stringify(body)
      });
    },
    onSuccess: (result) => {
      baselineNodeIdsRef.current = new Set(hub.nodes.map((n) => n.id));
      setCreated(result);
      onCreated?.();
      toast.success("已生成客户端接入命令");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "生成接入令牌失败");
    }
  });

  // Watch hub.nodes for the newly enrolled client coming online.
  const connectedNode = useMemo(() => {
    if (!created) return null;
    if (created.presetNodeId) {
      const byId = hub.nodes.find((n) => n.id === created.presetNodeId && n.online);
      if (byId) return byId;
    }
    const newlyJoined = hub.nodes.find(
      (n) =>
        !n.isLocal &&
        n.online &&
        (!baselineNodeIdsRef.current.has(n.id) ||
          (created.presetName && n.name === created.presetName && (n.lastConnectedAt ?? 0) >= created.createdAt - 5000))
    );
    return newlyJoined ?? null;
  }, [created, hub.nodes]);

  // Poll Hub nodes every 4s while waiting for connection after token generation.
  useEffect(() => {
    if (!open || !created || connectedNode) return;
    const timer = window.setInterval(() => {
      void hub.refetch();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [open, created, connectedNode, hub]);

  const resetForm = () => {
    setCreated(null);
    setName("");
    setNodeId("");
    setTagsText("");
    setExpiresInMinutes("60");
  };

  const handleClose = (nextOpen: boolean) => {
    if (!nextOpen) {
      resetForm();
    }
    onOpenChange(nextOpen);
  };

  const copyText = (text: string, label: string) => {
    void copyTextToClipboard(text).then((ok) => {
      if (ok) toast.success(`${label}已复制`);
      else toast.error("复制失败");
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Server className="size-5 text-primary" />
            接入新客户端节点
          </DialogTitle>
          <DialogDescription>
            在目标服务器上运行一次性接入命令，即可通过反向隧道安全连接到当前主控台。
          </DialogDescription>
        </DialogHeader>

        {!created ? (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!name.trim()) return;
              createMutation.mutate();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="hub-node-name">节点名称 *</Label>
                <Input
                  id="hub-node-name"
                  required
                  autoFocus
                  placeholder="例如 US-West GPU 服务器"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hub-node-id">自定义节点 ID（可选）</Label>
                <Input
                  id="hub-node-id"
                  className="font-mono text-xs"
                  placeholder="留空自动生成，如 us-west-gpu"
                  value={nodeId}
                  onChange={(e) => setNodeId(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hub-node-tags">标签（逗号分隔，可选）</Label>
                <Input
                  id="hub-node-tags"
                  placeholder="例如 us, gpu, prod"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hub-node-expiry">令牌有效期</Label>
                <Select value={expiresInMinutes} onValueChange={setExpiresInMinutes}>
                  <SelectTrigger id="hub-node-expiry">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPIRY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => handleClose(false)}>
                取消
              </Button>
              <Button type="submit" disabled={!name.trim() || createMutation.isPending}>
                {createMutation.isPending ? (
                  <LoaderCircle className="size-4 animate-spin" />
                ) : null}
                生成接入命令
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="space-y-4">
            {connectedNode ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-sm">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="size-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <div>
                    <p className="font-semibold text-emerald-900 dark:text-emerald-100">
                      客户端「{connectedNode.name}」已成功上线！
                    </p>
                    <p className="text-xs text-emerald-700/90 dark:text-emerald-300/90">
                      节点 ID: <span className="font-mono">{connectedNode.id}</span>
                      {connectedNode.platform ? ` · ${connectedNode.platform}/${connectedNode.arch ?? ""}` : ""}
                    </p>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => {
                    const targetPath = nodeEntryPath(connectedNode.id, true);
                    handleClose(false);
                    navigate(targetPath);
                  }}
                >
                  立即进入该节点
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/80 bg-muted/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                <div className="flex items-center gap-2">
                  <Radio className="size-4 animate-pulse text-primary" />
                  <span>正在等待客户端「{created.presetName || created.presetNodeId || "新节点"}」上线连接…</span>
                </div>
                <Badge variant="outline" className="font-mono text-[10.5px]">
                  单次令牌
                </Badge>
              </div>
            )}

            <Tabs defaultValue="command">
              <TabsList className="h-8">
                <TabsTrigger value="command" className="gap-1.5 text-xs">
                  <Terminal className="size-3.5" />
                  一行快速启动
                </TabsTrigger>
                <TabsTrigger value="systemd" className="gap-1.5 text-xs">
                  systemd 常驻服务
                </TabsTrigger>
              </TabsList>

              <TabsContent value="command" className="mt-3 space-y-2">
                <div className="overflow-hidden rounded-xl border bg-muted/35">
                  <div className="flex h-9 items-center justify-between border-b px-3">
                    <span className="font-mono text-[11px] text-muted-foreground">bash</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => copyText(created.command, "接入命令")}
                    >
                      <Copy className="size-3.5" />
                      复制命令
                    </Button>
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-xs leading-6 whitespace-pre-wrap break-all">
                    <code>{created.command}</code>
                  </pre>
                </div>
                <p className="text-[11.5px] text-muted-foreground">
                  首次运行将自动向主控台完成注册并持久化独立密钥，后续重启无需再次输入令牌。
                </p>
              </TabsContent>

              <TabsContent value="systemd" className="mt-3 space-y-2">
                <p className="text-xs leading-5 text-muted-foreground">
                  先用服务账号在工作目录执行接入命令，节点上线后停止前台进程。按实际情况修改
                  User、WorkingDirectory 和 PATH。若注册时指定了 --data，请在 ExecStart 中使用同一路径。
                  重启时服务会读取已保存的凭据，请勿再次传入注册令牌。
                </p>
                <div className="overflow-hidden rounded-xl border bg-muted/35">
                  <div className="flex h-9 items-center justify-between border-b px-3">
                    <span className="font-mono text-[11px] text-muted-foreground">
                      codex-omni-agent.service
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2.5 text-xs"
                      onClick={() => copyText(created.systemdUnit, "systemd 配置")}
                    >
                      <Copy className="size-3.5" />
                      复制配置
                    </Button>
                  </div>
                  <pre className="max-h-60 overflow-auto p-3 font-mono text-[11.5px] leading-5 whitespace-pre">
                    <code>{created.systemdUnit}</code>
                  </pre>
                </div>
              </TabsContent>
            </Tabs>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={resetForm}>
                继续添加其他节点
              </Button>
              <Button type="button" onClick={() => handleClose(false)}>
                完成
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
