import { clientName, clientType } from "@codex-omni/protocol";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Blocks, ExternalLink, Plus, RefreshCw, Sparkles } from "lucide-react";
import { ClientIcon } from "@/components/ClientIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { api } from "@/lib/api";
import type { McpServer, Provider, SkillCatalogEntry, SkillInfo } from "@/types";

const SOURCE_LABEL: Record<SkillCatalogEntry["source"], string> = {
  project: "项目自有",
  managed: "全局受管",
  host: "宿主机"
};

export function SkillsMcpDialog({
  open,
  onOpenChange,
  projectId,
  providers
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  projectId: string;
  providers: Provider[];
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [providerId, setProviderId] = useState(providers[0]?.id ?? "");
  const [name, setName] = useState("");
  const [command, setCommand] = useState("npx");
  const [args, setArgs] = useState("");
  const selected = providerId || providers[0]?.id || "";
  const skills = useQuery({
    queryKey: ["skills", projectId, selected],
    queryFn: () =>
      api<{
        project: SkillInfo[];
        provider: SkillInfo[];
        catalog?: SkillCatalogEntry[];
      }>(`/api/projects/${projectId}/skills?providerId=${encodeURIComponent(selected)}`),
    enabled: open && Boolean(projectId)
  });
  const mcp = useQuery({
    queryKey: ["mcp", selected],
    queryFn: () => api<{ servers: McpServer[] }>(`/api/providers/${selected}/mcp`),
    enabled: open && Boolean(selected)
  });
  const toggleProjectSkill = useMutation({
    mutationFn: (skill: SkillCatalogEntry) =>
      api("/api/skills/bindings", {
        method: "PUT",
        body: JSON.stringify({
          scopeType: "project",
          scopeId: projectId,
          skillSlug: skill.slug,
          mode: skill.effectiveEnabled ? "disable" : "enable"
        })
      }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["skills", projectId, selected] });
      await qc.invalidateQueries({ queryKey: ["skills-catalog"] });
      await qc.invalidateQueries({ queryKey: ["active-skills"] });
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "切换 Skill 失败")
  });
  const syncSkills = useMutation({
    mutationFn: () => api("/api/skills/sync", { method: "POST" }),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["skills", projectId, selected] });
      await qc.invalidateQueries({ queryKey: ["active-skills"] });
      toast.success("已同步 Skills 投影到全部客户端");
    }
  });
  const saveMcp = useMutation({
    mutationFn: () =>
      api(`/api/providers/${selected}/mcp`, {
        method: "POST",
        body: JSON.stringify({
          name,
          command,
          args: args
            .split(/\s+/)
            .map((item) => item.trim())
            .filter(Boolean)
        })
      }),
    onSuccess: async () => {
      setName("");
      setArgs("");
      await qc.invalidateQueries({ queryKey: ["mcp", selected] });
      toast.success("已保存 MCP 服务器");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "保存 MCP 失败")
  });
  const toggleMcp = useMutation({
    mutationFn: (server: McpServer) =>
      api(`/api/providers/${selected}/mcp/${encodeURIComponent(server.name)}/toggle`, {
        method: "POST",
        body: JSON.stringify({ enabled: !server.enabled })
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mcp", selected] })
  });
  const removeMcp = useMutation({
    mutationFn: (serverName: string) =>
      api(`/api/providers/${selected}/mcp/${encodeURIComponent(serverName)}`, { method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["mcp", selected] })
  });

  const catalogSkills = skills.data?.catalog ?? [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88dvh] overflow-auto sm:w-[min(92vw,780px)]">
        <DialogTitle className="flex items-center gap-2">
          <Blocks className="size-4" /> Skills / MCP
        </DialogTitle>
        <DialogDescription>
          Skills 已升级为跨供应商共享的统一资产中心（项目自有 ＞ 全局受管 ＞ 宿主机映射）；下方可按当前项目快速开关，或管理供应商 MCP。
        </DialogDescription>
        <section className="mt-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              当前项目生效 Skills ({catalogSkills.filter((item) => item.effectiveEnabled).length}/{catalogSkills.length})
            </h3>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-7 px-2 text-xs"
                disabled={syncSkills.isPending}
                onClick={() => syncSkills.mutate()}
              >
                <RefreshCw className="size-3" /> 同步投影
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  onOpenChange(false);
                  navigate("/settings/skills");
                }}
              >
                <ExternalLink className="size-3" /> 打开 Skills 技能中心
              </Button>
            </div>
          </div>

          {catalogSkills.length > 0 ? (
            <div className="max-h-64 space-y-2 overflow-auto pr-1">
              {catalogSkills.map((skill) => (
                <div
                  key={skill.id}
                  className="flex items-start justify-between gap-3 rounded-xl border bg-card p-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Sparkles className="size-3.5 text-primary" />
                      <span className="font-mono text-sm font-medium">{skill.slug}</span>
                      <Badge
                        variant={skill.source === "project" ? "default" : "secondary"}
                        className="text-[10px]"
                      >
                        {SOURCE_LABEL[skill.source]}
                      </Badge>
                      {skill.overrides.length > 0 ? (
                        <Badge variant="outline" className="text-[10px]">
                          覆盖全局
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {skill.description || skill.relativePath}
                    </p>
                  </div>
                  <Switch
                    checked={skill.effectiveEnabled}
                    disabled={toggleProjectSkill.isPending}
                    aria-label={`在本项目开关 ${skill.slug}`}
                    onCheckedChange={() => toggleProjectSkill.mutate(skill)}
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              未发现 SKILL.md。点击右上角「打开 Skills 技能中心」可新建、导入本地/Git 技能或启用宿主机目录映射；项目内支持
              .agents/skills、.codex/skills 与 .claude/skills。
            </p>
          )}
        </section>

        <section className="mt-5 space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            MCP 服务器
          </h3>
          <Select value={selected} onValueChange={setProviderId} disabled={!providers.length}>
            <SelectTrigger className="w-full min-w-0" aria-label="Skills / MCP 供应商">
              <SelectValue placeholder="选择供应商" />
            </SelectTrigger>
            <SelectContent>
              {providers.map((provider) => (
                <SelectItem key={provider.id} value={provider.id}>
                  <ClientIcon client={clientType(provider.kind)} />
                  <span className="truncate">
                    {clientName(provider.kind)} · {provider.name}
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {(mcp.data?.servers ?? []).map((server) => (
            <div key={server.name} className="flex items-start gap-2 rounded-xl border bg-card p-3">
              <Switch
                checked={server.enabled}
                onCheckedChange={() => toggleMcp.mutate(server)}
                aria-label={`启用 ${server.name}`}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{server.name}</p>
                <p className="mt-1 font-mono text-[11px] text-muted-foreground">
                  {server.command
                    ? `${server.command} ${server.args.join(" ")}`.trim()
                    : server.url}
                </p>
              </div>
              <button
                type="button"
                className="text-[11px] text-destructive"
                onClick={() => removeMcp.mutate(server.name)}
              >
                删除
              </button>
            </div>
          ))}
          <div className="rounded-xl border bg-muted/40 p-3">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className="field-label">
                名称
                <input
                  className="field"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="github"
                />
              </label>
              <label className="field-label">
                命令
                <input
                  className="field font-mono"
                  value={command}
                  onChange={(event) => setCommand(event.target.value)}
                  placeholder="npx"
                />
              </label>
            </div>
            <label className="field-label mt-2">
              参数
              <input
                className="field font-mono"
                value={args}
                onChange={(event) => setArgs(event.target.value)}
                placeholder="-y @modelcontextprotocol/server-github"
              />
            </label>
            <Button
              type="button"
              variant="outline"
              className="mt-2"
              disabled={!selected || !name.trim() || saveMcp.isPending}
              onClick={() => saveMcp.mutate()}
            >
              <Plus className="size-4" /> 添加 MCP
            </Button>
          </div>
        </section>
      </DialogContent>
    </Dialog>
  );
}
