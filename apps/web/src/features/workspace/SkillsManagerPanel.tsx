import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clientName, clientType, type ClientType } from "@codex-omni/protocol";
import { toast } from "sonner";
import {
  Blocks,
  Download,
  FileCode2,
  FolderGit2,
  FolderOpen,
  GitBranch,
  Globe,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2
} from "lucide-react";
import { ClientIcon } from "@/components/ClientIcon";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import type {
  Project,
  Provider,
  SkillBindingMode,
  SkillCatalogEntry,
  SkillClientCompat,
  SkillDetailResponse,
  SkillScopeType,
  SkillsCatalogResponse,
  SkillSource
} from "@/types";
import { SettingsCard } from "./settings/settings-ui";
import { RecommendedSkillsPanel } from "./RecommendedSkillsPanel";

const SOURCE_LABELS: Record<SkillSource, string> = {
  project: "项目自有",
  managed: "全局受管",
  host: "宿主机映射"
};

const COMPAT_LABELS: Record<SkillClientCompat, string> = {
  all: "Codex + Claude 通用",
  codex: "仅 Codex",
  "claude-code": "仅 Claude Code"
};

export function SkillsManagerPanel({
  projects,
  providers,
  initialProjectId
}: {
  projects: Project[];
  providers: Provider[];
  initialProjectId?: string;
}) {
  const qc = useQueryClient();
  const [scopeType, setScopeType] = useState<SkillScopeType>("global");
  const [scopeClient, setScopeClient] = useState<ClientType>("codex");
  // `null` means user has not explicitly picked a project yet -> fall back to `initialProjectId`.
  // Once user selects a project (or "" for "不限定工程"), their explicit choice always wins.
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<"all" | SkillSource>("all");
  const [query, setQuery] = useState("");
  const [customRootDraft, setCustomRootDraft] = useState("");

  // Create dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [createSlug, setCreateSlug] = useState("");
  const [createName, setCreateName] = useState("");
  const [createDesc, setCreateDesc] = useState("");
  const [createCompat, setCreateCompat] = useState<SkillClientCompat>("all");
  const [createContent, setCreateContent] = useState("");

  // Import dialog
  const [importOpen, setImportOpen] = useState(false);
  const [importTab, setImportTab] = useState<"local" | "git">("local");
  const [localPath, setLocalPath] = useState("");
  const [localMode, setLocalMode] = useState<"copy" | "link">("copy");
  const [gitRepoUrl, setGitRepoUrl] = useState("");
  const [gitBranch, setGitBranch] = useState("");
  const [importOverwrite, setImportOverwrite] = useState(false);
  const [importCompat, setImportCompat] = useState<SkillClientCompat>("all");

  // Detail / editor dialog
  const [editingSlug, setEditingSlug] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [editCompat, setEditCompat] = useState<SkillClientCompat>("all");

  const effectiveProjectId =
    scopeType === "project"
      ? (selectedProjectId ?? initialProjectId ?? projects[0]?.id ?? "") || projects[0]?.id || ""
      : selectedProjectId ?? initialProjectId ?? "";
  const effectiveProviderId = selectedProviderId ?? providers[0]?.id ?? "";
  const effectiveScopeId =
    scopeType === "global"
      ? "global"
      : scopeType === "client"
        ? scopeClient
        : scopeType === "project"
          ? effectiveProjectId || "global"
          : effectiveProviderId || "global";

  const catalogUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (effectiveProjectId) params.set("projectId", effectiveProjectId);
    if (scopeType === "client") params.set("clientType", scopeClient);
    if (scopeType === "provider" && effectiveScopeId !== "global") {
      params.set("providerId", effectiveScopeId);
    }
    params.set("scopeType", scopeType);
    params.set("scopeId", effectiveScopeId);
    return `/api/skills?${params.toString()}`;
  }, [effectiveProjectId, scopeType, scopeClient, effectiveScopeId]);

  const catalogQuery = useQuery({
    queryKey: ["skills-catalog", catalogUrl],
    queryFn: () => api<SkillsCatalogResponse>(catalogUrl)
  });

  const detailQuery = useQuery({
    queryKey: ["skill-detail", editingSlug, effectiveProjectId],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (effectiveProjectId) params.set("projectId", effectiveProjectId);
      const data = await api<SkillDetailResponse>(
        `/api/skills/${encodeURIComponent(editingSlug!)}?${params.toString()}`
      );
      setEditContent(data.content);
      setEditCompat(data.entry.clientCompat);
      return data;
    },
    enabled: Boolean(editingSlug)
  });

  const invalidateSkills = async () => {
    await qc.invalidateQueries({ queryKey: ["skills-catalog"] });
    await qc.invalidateQueries({ queryKey: ["skills"] });
    await qc.invalidateQueries({ queryKey: ["active-skills"] });
  };

  const syncMutation = useMutation({
    mutationFn: () => api<SkillsCatalogResponse>("/api/skills/sync", { method: "POST" }),
    onSuccess: async () => {
      await invalidateSkills();
      toast.success("已重新投影 Skills 到 Codex 与 Claude Code 运行目录");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "同步失败")
  });

  const settingsMutation = useMutation({
    mutationFn: (patch: Partial<SkillsCatalogResponse["settings"]>) =>
      api("/api/skills/settings", { method: "PUT", body: JSON.stringify(patch) }),
    onSuccess: async () => {
      await invalidateSkills();
      toast.success("Skills 同步设置已更新");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "保存设置失败")
  });

  const bindingMutation = useMutation({
    mutationFn: (payload: {
      scopeType: SkillScopeType;
      scopeId: string;
      skillSlug: string;
      mode: SkillBindingMode;
    }) => api("/api/skills/bindings", { method: "PUT", body: JSON.stringify(payload) }),
    onSuccess: () => invalidateSkills(),
    onError: (err) => toast.error(err instanceof Error ? err.message : "更新开关失败")
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api<SkillDetailResponse>("/api/skills", {
        method: "POST",
        body: JSON.stringify({
          slug: createSlug.trim(),
          ...(createName.trim() ? { name: createName.trim() } : {}),
          ...(createDesc.trim() ? { description: createDesc.trim() } : {}),
          ...(createContent.trim() ? { content: createContent } : {}),
          clientCompat: createCompat,
          enabledGlobal: true
        })
      }),
    onSuccess: async (created) => {
      await invalidateSkills();
      setCreateOpen(false);
      setCreateSlug("");
      setCreateName("");
      setCreateDesc("");
      setCreateContent("");
      setCreateCompat("all");
      toast.success(`已创建全局 Skill：${created.entry.slug}`);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "创建失败")
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      api<SkillDetailResponse>(`/api/skills/${encodeURIComponent(editingSlug!)}`, {
        method: "PUT",
        body: JSON.stringify({
          ...(detailQuery.data?.entry.source === "managed" ? { content: editContent } : {}),
          clientCompat: editCompat
        })
      }),
    onSuccess: async () => {
      await invalidateSkills();
      await qc.invalidateQueries({ queryKey: ["skill-detail", editingSlug] });
      toast.success("Skill 已保存并同步投影");
      setEditingSlug(null);
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "保存失败")
  });

  const deleteMutation = useMutation({
    mutationFn: (slug: string) =>
      api(`/api/skills/${encodeURIComponent(slug)}`, { method: "DELETE" }),
    onSuccess: async () => {
      await invalidateSkills();
      setEditingSlug(null);
      toast.success("已删除受管 Skill");
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "删除失败")
  });

  const importLocalMutation = useMutation({
    mutationFn: (payload: {
      sourcePath: string;
      mode: "copy" | "link";
      overwrite: boolean;
      clientCompat: SkillClientCompat;
    }) =>
      api<{ imported: string[]; skipped: string[]; totalFound: number }>(
        "/api/skills/import/local",
        { method: "POST", body: JSON.stringify(payload) }
      ),
    onSuccess: async (res) => {
      await invalidateSkills();
      setImportOpen(false);
      setLocalPath("");
      toast.success(
        `发现 ${res.totalFound} 个技能，成功导入 ${res.imported.length} 个${
          res.skipped.length ? `，跳过已存在 ${res.skipped.length} 个` : ""
        }`
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "本地导入失败")
  });

  const importGitMutation = useMutation({
    mutationFn: () =>
      api<{ imported: string[]; skipped: string[]; conflicts?: string[]; totalFound: number }>(
        "/api/skills/import/git",
        {
          method: "POST",
          body: JSON.stringify({
            repoUrl: gitRepoUrl.trim(),
            ...(gitBranch.trim() ? { branch: gitBranch.trim() } : {}),
            overwrite: importOverwrite,
            clientCompat: importCompat
          })
        }
      ),
    onSuccess: async (res) => {
      await invalidateSkills();
      setImportOpen(false);
      setGitRepoUrl("");
      setGitBranch("");
      if (res.conflicts?.length) {
        toast.warning(
          `已导入 ${res.imported.length} 个技能。以下标识已被其他来源占用，已跳过：${res.conflicts.join("、")}`
        );
        return;
      }
      toast.success(
        `从 Git 仓库发现 ${res.totalFound} 个技能，已导入 ${res.imported.length} 个${
          res.skipped.length ? `，跳过已存在 ${res.skipped.length} 个` : ""
        }`
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Git 导入失败")
  });

  const updateGitMutation = useMutation({
    mutationFn: (slug: string) =>
      api<{ imported: string[]; commit: string }>(
        `/api/skills/${encodeURIComponent(slug)}/update-git`,
        {
          method: "POST"
        }
      ),
    onSuccess: async (res, slug) => {
      await invalidateSkills();
      await qc.invalidateQueries({ queryKey: ["skill-detail", slug] });
      const version = res.commit.slice(0, 7);
      toast.success(
        res.imported.length
          ? `${slug} 已更新至 ${version}`
          : `${slug} 的导入版本已是最新提交 ${version}`
      );
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Git 更新失败")
  });

  const catalog = catalogQuery.data;
  const filteredSkills = useMemo(() => {
    const items = catalog?.skills ?? [];
    const q = query.trim().toLowerCase();
    return items.filter((skill) => {
      if (sourceFilter !== "all" && skill.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        skill.slug.toLowerCase().includes(q) ||
        skill.name.toLowerCase().includes(q) ||
        skill.description.toLowerCase().includes(q) ||
        skill.sourceDetail.toLowerCase().includes(q)
      );
    });
  }, [catalog?.skills, sourceFilter, query]);

  const setMode = (skill: SkillCatalogEntry, mode: SkillBindingMode) => {
    bindingMutation.mutate({
      scopeType,
      scopeId: effectiveScopeId,
      skillSlug: skill.slug,
      mode
    });
  };

  return (
    <div className="space-y-4">
      <RecommendedSkillsPanel
        skills={catalog?.skills ?? []}
        loading={!catalog || catalogQuery.isFetching}
        onChanged={invalidateSkills}
      />
      <SettingsCard
        title="统一 Skills 资产中心"
        description="技能统一存放在中央库并自动软链投影到 Codex 与 Claude Code；所有供应商默认共享，无需重复安装。项目自有 Skills 自动优先生效，且跨客户端互通不污染项目仓库。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncMutation.isPending}
              onClick={() => syncMutation.mutate()}
            >
              <RefreshCw className={cn("size-3.5", syncMutation.isPending && "animate-spin")} />
              立即同步投影
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setImportOpen(true)}
            >
              <Download className="size-3.5" />
              导入技能
            </Button>
            <Button type="button" size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="size-3.5" />
              新建 Skill
            </Button>
          </div>
        }
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {[
            { label: "已发现", value: catalog?.summary.total ?? 0 },
            { label: "当前生效", value: catalog?.summary.enabled ?? 0 },
            { label: "全局受管", value: catalog?.summary.managed ?? 0 },
            { label: "宿主机映射", value: catalog?.summary.host ?? 0 },
            { label: "项目自有", value: catalog?.summary.project ?? 0 }
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-xl border border-border/70 bg-muted/30 px-3 py-2"
            >
              <div className="text-[11px] text-muted-foreground">{stat.label}</div>
              <div className="mt-0.5 font-mono text-lg font-semibold">{stat.value}</div>
            </div>
          ))}
        </div>

        <div className="mt-4 space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">自动映射宿主机 Skills 目录</div>
              <p className="text-xs text-muted-foreground">
                自动扫描并软链挂载 <code>~/.agents/skills</code>、<code>~/.codex/skills</code>、
                <code>~/.claude/skills</code> 到所有客户端运行目录。
              </p>
            </div>
            <Switch
              checked={catalog?.settings.hostSyncEnabled ?? true}
              disabled={settingsMutation.isPending}
              onCheckedChange={(checked) =>
                settingsMutation.mutate({ hostSyncEnabled: checked })
              }
            />
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(catalog?.hostRoots ?? []).map((root) => (
              <span
                key={root.path}
                title={root.path}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 font-mono text-[11px]",
                  root.exists
                    ? "border-border bg-background text-foreground"
                    : "border-dashed border-border/60 text-muted-foreground"
                )}
              >
                <FolderOpen className="size-3" />
                {root.label}
                <span className="text-muted-foreground">
                  {root.exists ? `(${root.skillCount})` : "(未创建)"}
                </span>
                {root.kind === "custom" ? (
                  <button
                    type="button"
                    className="ml-0.5 text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      settingsMutation.mutate({
                        customRoots: (catalog?.settings.customRoots ?? []).filter(
                          (item) => item !== root.label
                        )
                      })
                    }
                    title="移除自定义目录"
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ))}
          </div>

          <div className="flex items-start justify-between gap-3 border-t border-border/60 pt-3">
            <div className="min-w-0">
              <div className="text-sm font-medium">跨客户端桥接项目自有 Skills</div>
              <p className="text-xs text-muted-foreground">
                让项目内的 <code>.agents/skills</code>、<code>.codex/skills</code>、
                <code>.claude/skills</code> 在 Codex 和 Claude Code 之间互通生效，不往项目写入任何脏文件。
              </p>
            </div>
            <Switch
              checked={catalog?.settings.crossClientProjectSkills ?? true}
              disabled={settingsMutation.isPending}
              onCheckedChange={(checked) =>
                settingsMutation.mutate({ crossClientProjectSkills: checked })
              }
            />
          </div>

          <div className="flex flex-col gap-2 border-t border-border/60 pt-3 sm:flex-row">
            <Input
              value={customRootDraft}
              onChange={(event) => setCustomRootDraft(event.target.value)}
              placeholder="添加额外本地 Skills 根目录，例如 /opt/team-skills"
              className="h-8 flex-1 font-mono text-xs"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={!customRootDraft.trim() || settingsMutation.isPending}
              onClick={() => {
                const next = [
                  ...(catalog?.settings.customRoots ?? []),
                  customRootDraft.trim()
                ];
                settingsMutation.mutate({ customRoots: next });
                setCustomRootDraft("");
              }}
            >
              <Link2 className="size-3.5" /> 添加外部源
            </Button>
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title="作用域与技能清单"
        description="默认在全局开启即全供应商生效；如需针对特定客户端、项目或供应商精细屏蔽/启用，切换下方作用域即可覆写。"
      >
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Select
            value={scopeType}
            onValueChange={(value) => setScopeType(value as SkillScopeType)}
          >
            <SelectTrigger className="h-9 w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="global">作用域：全局默认</SelectItem>
              <SelectItem value="client">作用域：按客户端</SelectItem>
              <SelectItem value="project">作用域：按项目</SelectItem>
              <SelectItem value="provider">作用域：按供应商</SelectItem>
            </SelectContent>
          </Select>

          {scopeType === "client" ? (
            <Select
              value={scopeClient}
              onValueChange={(value) => setScopeClient(clientType(value))}
            >
              <SelectTrigger className="h-9 w-full sm:w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="codex">
                  <ClientIcon client="codex" /> Codex
                </SelectItem>
                <SelectItem value="claude-code">
                  <ClientIcon client="claude-code" /> Claude Code
                </SelectItem>
              </SelectContent>
            </Select>
          ) : null}

          {scopeType === "project" ? (
            <Select value={effectiveProjectId} onValueChange={setSelectedProjectId}>
              <SelectTrigger className="h-9 w-full sm:w-56">
                <SelectValue placeholder="选择工程" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    {project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {scopeType === "provider" ? (
            <Select value={effectiveProviderId} onValueChange={setSelectedProviderId}>
              <SelectTrigger className="h-9 w-full sm:w-60">
                <SelectValue placeholder="选择供应商" />
              </SelectTrigger>
              <SelectContent>
                {providers.map((provider) => (
                  <SelectItem key={provider.id} value={provider.id}>
                    <ClientIcon client={clientType(provider.kind)} />
                    <span>
                      {clientName(provider.kind)} · {provider.name}
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          {scopeType !== "project" && projects.length > 0 ? (
            <Select
              value={effectiveProjectId || "__none__"}
              onValueChange={(v) => setSelectedProjectId(v === "__none__" ? "" : v)}
            >
              <SelectTrigger className="h-9 w-full sm:w-52">
                <SelectValue placeholder="附带查看某项目 Skills" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">不限定工程</SelectItem>
                {projects.map((project) => (
                  <SelectItem key={project.id} value={project.id}>
                    工程：{project.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}

          <div className="relative ml-auto w-full sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索 Skill 名称或描述…"
              className="h-9 pl-8 text-xs"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {(["all", "project", "managed", "host"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setSourceFilter(key)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-xs transition-colors",
                sourceFilter === key
                  ? "border-primary bg-primary/10 font-medium text-primary"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              )}
            >
              {key === "all" ? "全部来源" : SOURCE_LABELS[key]}
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-2">
          {filteredSkills.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border p-8 text-center text-xs text-muted-foreground">
              {catalogQuery.isLoading
                ? "正在扫描 Skills…"
                : "暂无匹配的 Skill。可以点击右上角「新建 Skill」或「导入技能」，或在项目内放入 .agents/skills/<name>/SKILL.md。"}
            </div>
          ) : (
            filteredSkills.map((skill) => (
              <div
                key={skill.id}
                className={cn(
                  "flex flex-col gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-start sm:justify-between",
                  skill.effectiveEnabled
                    ? "border-border bg-card"
                    : "border-border/60 bg-muted/30 opacity-75"
                )}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Sparkles className="size-3.5 shrink-0 text-primary" />
                    <span className="font-mono text-sm font-semibold">{skill.slug}</span>
                    {skill.name !== skill.slug ? (
                      <span className="text-xs text-muted-foreground">({skill.name})</span>
                    ) : null}
                    <Badge
                      variant={skill.source === "project" ? "default" : "secondary"}
                      className="text-[10px]"
                    >
                      {SOURCE_LABELS[skill.source]}
                    </Badge>
                    {skill.overrides.length > 0 ? (
                      <Badge variant="outline" className="border-amber-500/50 text-[10px] text-amber-600 dark:text-amber-400">
                        覆盖全局
                      </Badge>
                    ) : null}
                    {skill.supportedClients.map((client) => (
                      <Badge key={client} variant="outline" className="gap-1 text-[10px]">
                        <ClientIcon client={client} />
                        {client === "codex" ? "Codex" : "Claude"}
                      </Badge>
                    ))}
                    {skill.hasScripts ? (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        scripts
                      </Badge>
                    ) : null}
                    {skill.hasReferences ? (
                      <Badge variant="outline" className="font-mono text-[10px]">
                        references
                      </Badge>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {skill.description || "无描述（建议在 SKILL.md 顶部添加 YAML frontmatter description）"}
                  </p>
                  <p className="truncate font-mono text-[10px] text-muted-foreground/80" title={skill.path}>
                    {skill.sourceDetail} · {skill.relativePath}
                  </p>
                  {skill.git ? (
                    <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                      <GitBranch className="size-3 shrink-0" />
                      <span className="truncate" title={skill.git.commit}>
                        导入版本 {skill.git.branch ?? "HEAD"} ·{" "}
                        <code>{skill.git.commit.slice(0, 7)}</code>
                      </span>
                      {skill.git.branch ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-6 shrink-0 px-2 text-xs"
                          disabled={updateGitMutation.isPending || importGitMutation.isPending}
                          onClick={() => {
                            if (
                              window.confirm(
                                `检查 ${skill.slug} 的 ${skill.git?.branch} 分支。发现新提交时将覆盖此技能的本地文件和编辑，保留启用设置。继续吗？`
                              )
                            ) {
                              updateGitMutation.mutate(skill.slug);
                            }
                          }}
                        >
                          {updateGitMutation.isPending && updateGitMutation.variables === skill.slug
                            ? "正在检查…"
                            : "检查并更新"}
                        </Button>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {scopeType === "global" ? (
                    <Switch
                      checked={skill.globalEnabled}
                      disabled={bindingMutation.isPending}
                      aria-label={`全局开关 ${skill.slug}`}
                      onCheckedChange={(checked) =>
                        setMode(skill, checked ? "enable" : "disable")
                      }
                    />
                  ) : (
                    <div className="inline-flex rounded-lg border border-border bg-muted/40 p-0.5 text-[11px]">
                      {(
                        [
                          ["inherit", "继承"],
                          ["enable", "启用"],
                          ["disable", "禁用"]
                        ] as const
                      ).map(([mode, label]) => (
                        <button
                          key={mode}
                          type="button"
                          disabled={bindingMutation.isPending}
                          onClick={() => setMode(skill, mode)}
                          className={cn(
                            "rounded px-2 py-0.5 transition-colors",
                            skill.scopeMode === mode
                              ? mode === "disable"
                                ? "bg-destructive/15 font-medium text-destructive"
                                : mode === "enable"
                                  ? "bg-primary/15 font-medium text-primary"
                                  : "bg-background font-medium text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2 text-xs"
                    onClick={() => setEditingSlug(skill.slug)}
                  >
                    {skill.source === "managed" ? (
                      <>
                        <Pencil className="size-3" /> 编辑
                      </>
                    ) : (
                      <>
                        <FileCode2 className="size-3" /> 查看
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </SettingsCard>

      {/* Create Skill Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-h-[88dvh] sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Blocks className="size-4" /> 新建全局 Skill
            </DialogTitle>
            <DialogDescription>
              将保存到 Omni 中央技能库并自动软链投影到所选客户端，所有供应商自动共享。
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 overflow-auto pr-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="field-label">
                标识 Slug（必填，目录名）
                <Input
                  value={createSlug}
                  onChange={(e) => setCreateSlug(e.target.value)}
                  placeholder="例如：deploy-release"
                  className="mt-1 font-mono"
                />
              </label>
              <label className="field-label">
                兼容客户端
                <Select
                  value={createCompat}
                  onValueChange={(value) => setCreateCompat(value as SkillClientCompat)}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(COMPAT_LABELS) as Array<[SkillClientCompat, string]>).map(
                      ([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
              </label>
            </div>
            <label className="field-label">
              显示名称（可选）
              <Input
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder="例如：生产发布助手"
                className="mt-1"
              />
            </label>
            <label className="field-label">
              触发描述（写入 frontmatter description，决定模型自动召回）
              <Input
                value={createDesc}
                onChange={(e) => setCreateDesc(e.target.value)}
                placeholder="当用户要求打包、校验并发布版本时使用"
                className="mt-1"
              />
            </label>
            <label className="field-label">
              SKILL.md 正文（留空则自动生成标准模板）
              <Textarea
                value={createContent}
                onChange={(e) => setCreateContent(e.target.value)}
                rows={10}
                className="mt-1 font-mono text-xs"
                placeholder="---\nname: my-skill\ndescription: ...\n---\n\n# 指南"
              />
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              取消
            </Button>
            <Button
              type="button"
              disabled={!createSlug.trim() || createMutation.isPending}
              onClick={() => createMutation.mutate()}
            >
              创建并同步
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Import Skills Dialog */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="size-4" /> 导入 Skills 到中央库
            </DialogTitle>
            <DialogDescription>
              自动递归发现目标目录下的所有 SKILL.md 技能并投影至全部客户端。
            </DialogDescription>
          </DialogHeader>
          <Tabs value={importTab} onValueChange={(v) => setImportTab(v as "local" | "git")}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="local">
                <FolderOpen className="mr-1.5 size-3.5" /> 本地目录
              </TabsTrigger>
              <TabsTrigger value="git">
                <FolderGit2 className="mr-1.5 size-3.5" /> Git 仓库
              </TabsTrigger>
            </TabsList>
            <TabsContent value="local" className="mt-3 space-y-3">
              <label className="field-label">
                本地目录路径（支持单个 Skill 目录或包含多个 Skill 的目录）
                <Input
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                  placeholder="例如：~/.agents/skills 或 /root/my-skills"
                  className="mt-1 font-mono text-xs"
                />
              </label>
              <label className="field-label">
                导入方式
                <Select
                  value={localMode}
                  onValueChange={(v) => setLocalMode(v as "copy" | "link")}
                >
                  <SelectTrigger className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="copy">复制到中央库（可在线编辑，独立管理）</SelectItem>
                    <SelectItem value="link">软链映射（实时同步原目录改动）</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            </TabsContent>
            <TabsContent value="git" className="mt-3 space-y-3">
              <label className="field-label">
                Git 仓库地址
                <Input
                  value={gitRepoUrl}
                  onChange={(e) => setGitRepoUrl(e.target.value)}
                  placeholder="https://github.com/org/agent-skills.git"
                  className="mt-1 font-mono text-xs"
                />
              </label>
              <label className="field-label">
                分支（可选，默认主分支）
                <Input
                  value={gitBranch}
                  onChange={(e) => setGitBranch(e.target.value)}
                  placeholder="main"
                  className="mt-1 font-mono text-xs"
                />
              </label>
            </TabsContent>
          </Tabs>

          <div className="grid grid-cols-1 gap-3 border-t border-border pt-3 sm:grid-cols-2">
            <label className="field-label">
              兼容客户端
              <Select
                value={importCompat}
                onValueChange={(v) => setImportCompat(v as SkillClientCompat)}
              >
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.entries(COMPAT_LABELS) as Array<[SkillClientCompat, string]>).map(
                    ([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    )
                  )}
                </SelectContent>
              </Select>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs">
              <span>
                {importTab === "git"
                  ? "覆盖同一仓库同一路径的技能，保留启用设置"
                  : "覆盖同名受管 Skill"}
              </span>
              <Switch checked={importOverwrite} onCheckedChange={setImportOverwrite} />
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
              取消
            </Button>
            {importTab === "local" ? (
              <Button
                type="button"
                disabled={!localPath.trim() || importLocalMutation.isPending}
                onClick={() =>
                  importLocalMutation.mutate({
                    sourcePath: localPath,
                    mode: localMode,
                    overwrite: importOverwrite,
                    clientCompat: importCompat
                  })
                }
              >
                <Globe className="size-3.5" /> 开始导入
              </Button>
            ) : (
              <Button
                type="button"
                disabled={!gitRepoUrl.trim() || importGitMutation.isPending}
                onClick={() => importGitMutation.mutate()}
              >
                <GitBranch className="size-3.5" /> 克隆并导入
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Inspect / Edit Skill Dialog */}
      <Dialog open={Boolean(editingSlug)} onOpenChange={(open) => !open && setEditingSlug(null)}>
        <DialogContent className="max-h-[88dvh] sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 font-mono">
              <Sparkles className="size-4 text-primary" /> {editingSlug}
            </DialogTitle>
            <DialogDescription>
              {detailQuery.data?.entry.path || "正在读取 SKILL.md…"}
            </DialogDescription>
          </DialogHeader>
          {detailQuery.isLoading || !detailQuery.data ? (
            <div className="py-10 text-center text-sm text-muted-foreground">正在加载技能详情…</div>
          ) : (
            <div className="space-y-3 overflow-auto pr-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary">{SOURCE_LABELS[detailQuery.data.entry.source]}</Badge>
                <Select
                  value={editCompat}
                  onValueChange={(v) => setEditCompat(v as SkillClientCompat)}
                >
                  <SelectTrigger className="h-8 w-52 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.entries(COMPAT_LABELS) as Array<[SkillClientCompat, string]>).map(
                      ([value, label]) => (
                        <SelectItem key={value} value={value}>
                          {label}
                        </SelectItem>
                      )
                    )}
                  </SelectContent>
                </Select>
                {detailQuery.data.entry.source !== "managed" ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    disabled={importLocalMutation.isPending}
                    onClick={() =>
                      importLocalMutation.mutate({
                        sourcePath: detailQuery.data!.entry.dirPath,
                        mode: "copy",
                        overwrite: true,
                        clientCompat: editCompat
                      })
                    }
                  >
                    复制到全局受管库以便编辑
                  </Button>
                ) : null}
              </div>

              {detailQuery.data.files.length > 1 ? (
                <div className="rounded-lg border border-border/70 bg-muted/20 p-2.5">
                  <div className="mb-1 text-[11px] font-medium text-muted-foreground">
                    附带文件 ({detailQuery.data.files.length})
                  </div>
                  <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                    {detailQuery.data.files.map((file) => (
                      <span key={file} className="rounded bg-background px-1.5 py-0.5 border border-border/60">
                        {file}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              <Textarea
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                readOnly={detailQuery.data.entry.source !== "managed"}
                rows={16}
                className="font-mono text-xs leading-5"
              />
            </div>
          )}
          <DialogFooter className="flex-wrap justify-between gap-2">
            <div>
              {detailQuery.data?.entry.source === "managed" ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  disabled={deleteMutation.isPending}
                  onClick={() => editingSlug && deleteMutation.mutate(editingSlug)}
                >
                  <Trash2 className="size-3.5" /> 删除受管 Skill
                </Button>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingSlug(null)}>
                关闭
              </Button>
              <Button
                type="button"
                disabled={updateMutation.isPending || !detailQuery.data}
                onClick={() => updateMutation.mutate()}
              >
                保存配置
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
