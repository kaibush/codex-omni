import { ExtensionViews } from "@/kernel/extensions";
import { useEffect, useMemo, useState } from "react";
import { clientName, clientType, type ClientType } from "@codex-omni/protocol";
import { ClientIcon } from "@/components/ClientIcon";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Blocks,
  BookOpen,
  Clock3,
  Database,
  Folder,
  KeyRound,
  LayoutGrid,
  ListChecks,
  LogOut,
  Menu,
  Monitor,
  Pencil,
  Plus,
  RotateCcw,
  Save,
  Send,
  ShieldQuestion,
  Trash2
} from "lucide-react";
import { toast } from "sonner";
import { useNavigate, useParams } from "react-router";
import { appHomeUrl } from "@/lib/deployment";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { ThemeSwitch } from "@/components/theme-switch";
import { useTheme } from "@/context/theme-provider";
import { api, hubApi } from "@/lib/api";
import {
  LOCAL_NODE_ID,
  NodeScopeProvider,
  isRemoteNodeId,
  normalizeNodeId
} from "@/lib/node-scope";
import { useRealtimeWsConnected } from "@/lib/realtime-ws";
import { syncVisoraUser } from "@/lib/visora";
import { joinDocumentTitle, useDocumentTitle } from "@/lib/document-title";
import { desktopPath, hubPath, settingsPath, workspacePath } from "@/lib/routes";
import {
  readSessionListSort,
  writeSessionListSort,
  type SessionListSort
} from "@/lib/session-title";
import { formatDataSize, formatUptime } from "@/lib/utils";
import type {
  DesktopStatus,
  Project,
  PromptTemplate,
  Provider,
  ProviderHomeMode,
  RuntimeInfo
} from "@/types";
import { useHub } from "@/features/hub/HubProvider";
import { NodesSettingsSection } from "@/features/hub/NodesSettingsSection";
import { ProviderDistributeDialog } from "@/features/hub/ProviderDistributeDialog";
import { DESKTOP_RESOLUTION_OPTIONS } from "./desktop-panel";
import { ExternalStudioBridgeCard } from "@/themes/ExternalStudioBridgeCard";
import { LayoutCustomizerPanel } from "@/themes/LayoutCustomizerPanel";
import { ThemeGallery } from "@/themes/ThemeGallery";
import { getUiThemeMeta } from "@/themes/registry";
import { ApprovalAuditDialog } from "./ApprovalAuditDialog";
import { RecentSessionsOverlay, RecentSessionsToggle } from "./RecentSessionsSwitcher";
import { ProjectKnowledgeDialog } from "./ProjectKnowledgeDialog";
import { ProviderDialog } from "./ProviderDialog";
import { ScheduleDialog } from "./ScheduleDialog";
import { RuntimeSettingsTabs } from "./RuntimeSettingsTabs";
import { defaultWorkspaceSettings, type WorkspaceSettings } from "./SettingsDialog";
import { normalizeTemplateCommand } from "./prompt-templates";
import { findSettingsSection, type SettingsLeaf } from "./settings-navigation";
import { BrandIconSettings } from "./settings/BrandIconSettings";
import { SettingsUpdatesSection } from "./SettingsUpdatesSection";
import { SettingsMobileNav, SettingsSidebar } from "./settings/settings-sidebar";
import { PluginManagerPanel } from "@/plugins/PluginManagerPanel";
import {
  SettingsCard,
  SettingsField,
  SettingsFormGrid,
  SettingsInfoRow,
  SettingsProjectSelect,
  SettingsSelect,
  SettingsSwitchField,
  SettingsUsageBar
} from "./settings/settings-ui";
import { SkillsMcpDialog } from "./SkillsMcpDialog";
import { SkillsManagerPanel } from "./SkillsManagerPanel";
import { TaskBoardDialog } from "./TaskBoardDialog";
import { writeDiffViewPreference } from "./git-diff";

const sandboxLabel: Record<WorkspaceSettings["sandbox"], string> = {
  "read-only": "只读",
  "workspace-write": "工作区可写",
  "danger-full-access": "完全访问"
};

const approvalLabel: Record<WorkspaceSettings["approvalPolicy"], string> = {
  untrusted: "建议模式",
  "on-request": "平衡模式",
  never: "全自动"
};

const homeModeLabel: Record<ProviderHomeMode, string> = {
  "api-key": "API Key",
  native: "客户端原生配置",
  managed: "运行配置"
};

export function SystemSettingsPage() {
  const { section, nodeId: routeNodeId } = useParams<{ section?: string; nodeId?: string }>();
  const active = findSettingsSection(section);
  const navigate = useNavigate();
  const hub = useHub();

  const defaultNodeId = useMemo(() => {
    if (routeNodeId) return normalizeNodeId(routeNodeId);
    if (hub.nodes.some((n) => n.id === LOCAL_NODE_ID)) return LOCAL_NODE_ID;
    const firstOnline = hub.nodes.find((n) => n.online && n.enabled);
    return firstOnline?.id ?? hub.nodes[0]?.id ?? LOCAL_NODE_ID;
  }, [routeNodeId, hub.nodes]);

  const [selectedNodeId, setSelectedNodeId] = useState<string>(defaultNodeId);

  useEffect(() => {
    if (routeNodeId) {
      setSelectedNodeId(normalizeNodeId(routeNodeId));
    } else if (
      hub.nodes.length > 0 &&
      !hub.nodes.some((n) => n.id === selectedNodeId)
    ) {
      setSelectedNodeId(defaultNodeId);
    }
  }, [routeNodeId, hub.nodes, selectedNodeId, defaultNodeId]);

  const handleSelectNode = (nextNodeId: string) => {
    const normalized = normalizeNodeId(nextNodeId);
    setSelectedNodeId(normalized);
    if (active.scope === "node-scoped") {
      navigate(settingsPath(active.id, normalized));
    }
  };

  const scopeNodeId = active.scope === "node-scoped" ? selectedNodeId : LOCAL_NODE_ID;

  return (
    <NodeScopeProvider nodeId={scopeNodeId} key={scopeNodeId}>
      <SystemSettingsContent
        active={active}
        selectedNodeId={selectedNodeId}
        onSelectNode={handleSelectNode}
      />
    </NodeScopeProvider>
  );
}

function SystemSettingsContent({
  active,
  selectedNodeId,
  onSelectNode
}: {
  active: SettingsLeaf;
  selectedNodeId: string;
  onSelectNode: (nodeId: string) => void;
}) {
  const navigate = useNavigate();
  const hub = useHub();
  useDocumentTitle(joinDocumentTitle([active.title]));
  const queryClient = useQueryClient();
  const { theme, uiTheme } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [providerOpen, setProviderOpen] = useState(false);
  const [distributeOpen, setDistributeOpen] = useState(false);
  const [runtimeClient, setRuntimeClient] = useState<ClientType>("codex");
  const [settingsProjectId, setSettingsProjectId] = useState("");
  const [taskBoardOpen, setTaskBoardOpen] = useState(false);
  const [knowledgeOpen, setKnowledgeOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [sessionSort, setSessionSortState] = useState<SessionListSort>(() => readSessionListSort());

  const isNodeScoped = active.scope === "node-scoped";
  const selectedNode = hub.getNode(selectedNodeId);
  const showTargetNodeBar =
    isNodeScoped && (hub.nodes.length > 1 || isRemoteNodeId(selectedNodeId));
  const selectedNodeOffline = Boolean(
    isNodeScoped && selectedNode && !selectedNode.isLocal && !selectedNode.online
  );

  const settingsQuery = useQuery({
    queryKey: ["settings"],
    enabled: !selectedNodeOffline,
    queryFn: () =>
      isNodeScoped
        ? api<WorkspaceSettings>("/api/settings")
        : hubApi<WorkspaceSettings>("/api/settings")
  });
  useEffect(() => {
    const serverSort = settingsQuery.data?.sidebarSessionSort;
    if (!serverSort) return;
    setSessionSortState(serverSort);
    writeSessionListSort(serverSort);
  }, [settingsQuery.data?.sidebarSessionSort]);
  const saveSessionSortPreference = useMutation({
    mutationFn: (sidebarSessionSort: SessionListSort) =>
      api<WorkspaceSettings>("/api/settings/preferences", {
        method: "PUT",
        body: JSON.stringify({ sidebarSessionSort })
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(["settings"], updated);
    }
  });
  const setSessionSort = (next: SessionListSort) => {
    setSessionSortState(next);
    writeSessionListSort(next);
    saveSessionSortPreference.mutate(next);
  };
  const providersQuery = useQuery({
    queryKey: ["providers"],
    enabled: isNodeScoped && !selectedNodeOffline,
    queryFn: () => api<Provider[]>("/api/providers")
  });
  const templatesQuery = useQuery({
    queryKey: ["templates"],
    enabled: active.id === "templates",
    queryFn: () => hubApi<PromptTemplate[]>("/api/templates")
  });
  const wsConnected = useRealtimeWsConnected();
  const runtimeQuery = useQuery({
    queryKey: ["runtime"],
    enabled: active.id === "system-info" && !selectedNodeOffline,
    queryFn: () => api<RuntimeInfo>("/api/runtime"),
    refetchInterval: wsConnected ? false : 30_000
  });
  const desktopQuery = useQuery({
    queryKey: ["desktop-status"],
    enabled: active.id === "system-info" && !selectedNodeOffline,
    queryFn: () => api<DesktopStatus>("/api/desktop/status"),
    refetchInterval: wsConnected ? false : 15_000
  });
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    enabled: isNodeScoped && !selectedNodeOffline,
    queryFn: () => api<Project[]>("/api/projects")
  });
  const sessionQuery = useQuery({
    queryKey: ["auth", "settings"],
    queryFn: () => hubApi<{ user?: { username: string; role: string } }>("/api/auth/session")
  });
  const [draft, setDraft] = useState<WorkspaceSettings>(defaultWorkspaceSettings);
  const [templateName, setTemplateName] = useState("");
  const [templateCommand, setTemplateCommand] = useState("");
  const [templateContent, setTemplateContent] = useState("");
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const settings = useMemo(
    () => ({ ...defaultWorkspaceSettings, ...(settingsQuery.data ?? {}) }),
    [settingsQuery.data]
  );
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);
  const projects = projectsQuery.data ?? [];
  useEffect(() => {
    if (settingsProjectId && projects.some((p) => p.id === settingsProjectId)) return;
    if (!projects.length) {
      if (settingsProjectId) setSettingsProjectId("");
      return;
    }
    const latest = [...projects].sort(
      (left, right) =>
        (right.lastOpenedAt ?? right.updatedAt) - (left.lastOpenedAt ?? left.updatedAt)
    )[0];
    if (latest) setSettingsProjectId(latest.id);
  }, [projects, settingsProjectId]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = useMutation({
    mutationFn: () =>
      isNodeScoped
        ? api("/api/settings", { method: "PUT", body: JSON.stringify(draft) })
        : hubApi("/api/settings", { method: "PUT", body: JSON.stringify(draft) }),
    onSuccess: () => {
      queryClient.setQueryData(["settings"], draft);
      if (draft.diffViewMode) writeDiffViewPreference(draft.diffViewMode);
      toast.success("设置已保存");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "保存失败")
  });
  const resetTemplateForm = () => {
    setEditingTemplateId(null);
    setTemplateName("");
    setTemplateCommand("");
    setTemplateContent("");
  };
  const saveTemplate = useMutation({
    mutationFn: () => {
      const payload = {
        name: templateName.trim(),
        command: normalizeTemplateCommand(templateCommand) ?? "",
        content: templateContent.trim()
      };
      return editingTemplateId
        ? hubApi(`/api/templates/${editingTemplateId}`, {
            method: "PUT",
            body: JSON.stringify(payload)
          })
        : hubApi("/api/templates", { method: "POST", body: JSON.stringify(payload) });
    },
    onSuccess: async () => {
      const wasEdit = Boolean(editingTemplateId);
      resetTemplateForm();
      await queryClient.invalidateQueries({ queryKey: ["templates"] });
      toast.success(wasEdit ? "已更新 Prompt 模板" : "已保存 Prompt 模板");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "保存模板失败")
  });
  const deleteTemplate = useMutation({
    mutationFn: (id: string) => hubApi(`/api/templates/${id}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["templates"] })
  });
  const updateProviderModel = async (provider: Provider, model: string) => {
    await api(`/api/providers/${provider.id}`, {
      method: "PUT",
      body: JSON.stringify({ ...provider, model: model || null })
    });
    await queryClient.invalidateQueries({ queryKey: ["providers"] });
  };

  const showSave =
    active.id === "runtime" || active.id === "appearance" || active.id === "providers";
  const providers = providersQuery.data ?? [];
  const defaultProvider = providers.find((item) => item.isDefault) ?? providers[0];

  return (
    <div className="settings-surface-scope relative z-[1] flex min-h-svh bg-background text-foreground">
      <aside className="hidden w-60 shrink-0 border-r lg:block">
        <SettingsSidebar activeId={active.id} selectedNodeId={selectedNodeId} />
      </aside>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-72 gap-0 p-0">
          <SheetTitle className="sr-only">系统设置菜单</SheetTitle>
          <SettingsSidebar
            activeId={active.id}
            selectedNodeId={selectedNodeId}
            onNavigate={() => setMenuOpen(false)}
          />
        </SheetContent>
      </Sheet>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="settings-page-header flex shrink-0 flex-wrap items-center gap-2 border-b sm:flex-nowrap">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Button
              type="button"
              size="icon"
              variant="ghost"
              className="size-8 shrink-0 lg:hidden"
              aria-label="打开设置菜单"
              onClick={() => setMenuOpen(true)}
            >
              <Menu className="size-4" />
            </Button>
            <h1 className="min-w-0 flex-1 truncate text-base font-bold tracking-tight sm:text-lg">
              {active.title}
            </h1>
            {hub.isMultiNode ? (
              <Badge
                variant={isNodeScoped ? "secondary" : "outline"}
                className="hidden shrink-0 text-[10.5px] sm:inline-flex"
              >
                {isNodeScoped ? "客户端节点配置" : "主控全局"}
              </Badge>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <RecentSessionsToggle
              tone="header"
              open={recentOpen}
              onToggle={() => setRecentOpen((open) => !open)}
            />
            <ThemeSwitch />
          </div>
          {dirty || showSave ? (
            <div className="flex w-full min-w-0 flex-wrap items-center justify-end gap-2 sm:w-auto sm:flex-nowrap">
              {dirty ? <Badge variant="warning">有未保存修改</Badge> : null}
              {showSave ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!dirty || save.isPending}
                    onClick={() => setDraft(settings)}
                  >
                    <RotateCcw className="size-4" />
                    重置
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      !dirty || save.isPending || settingsQuery.isPending || selectedNodeOffline
                    }
                    onClick={() => save.mutate()}
                  >
                    <Save className="size-4" />
                    保存
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
        </header>

        {/* Target Node Selector Bar for Node-Scoped Settings */}
        {showTargetNodeBar ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-muted/35 px-3 py-2 sm:px-4">
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <Database className="size-3.5 shrink-0 text-primary" />
                目标客户端数据库:
              </span>
              <Select value={selectedNodeId} onValueChange={onSelectNode}>
                <SelectTrigger className="h-8 w-56 bg-background text-xs">
                  <SelectValue placeholder="选择客户端节点" />
                </SelectTrigger>
                <SelectContent>
                  {hub.nodes.map((node) => (
                    <SelectItem key={node.id} value={node.id}>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className={`size-2 rounded-full ${
                            node.online && node.enabled
                              ? "bg-emerald-500"
                              : "bg-muted-foreground/45"
                          }`}
                        />
                        <span>{node.name}</span>
                        <span className="text-muted-foreground">
                          ({!node.enabled ? "已禁用" : node.online ? "在线" : "离线"})
                        </span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Badge variant={isRemoteNodeId(selectedNodeId) ? "info" : "secondary"}>
                {isRemoteNodeId(selectedNodeId) ? "远程客户端 SQLite" : "本地 SQLite"}
              </Badge>
            </div>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
              onClick={() => navigate(hubPath())}
            >
              <LayoutGrid className="size-3.5" />
              主控总览台
            </Button>
          </div>
        ) : null}

        <div className="relative flex min-h-0 flex-1 flex-col">
          <RecentSessionsOverlay
            open={recentOpen}
            sort={sessionSort}
            onSort={setSessionSort}
            onClose={() => setRecentOpen(false)}
            onOpen={(nextProjectId, nextSessionId) => {
              setRecentOpen(false);
              navigate(workspacePath(nextProjectId, nextSessionId, selectedNodeId));
            }}
          />
          <SettingsMobileNav activeId={active.id} selectedNodeId={selectedNodeId} />
          <div className="min-h-0 flex-1 overflow-auto px-3 py-4 sm:px-4 sm:py-5">
            <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
              {selectedNodeOffline ? (
                <div className="flex items-center gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="size-5 shrink-0 text-amber-500" />
                  <div>
                    <p className="font-semibold">
                      客户端节点「{selectedNode?.name ?? selectedNodeId}」当前离线
                    </p>
                    <p className="mt-0.5 text-xs opacity-85">
                      无法读取或修改离线客户端的本地 SQLite 数据库。请在上方切换其他在线节点，或等待该客户端重新上线。
                    </p>
                  </div>
                </div>
              ) : null}

              {active.id === "nodes" ? <NodesSettingsSection /> : null}

              {active.id === "system-info" && !selectedNodeOffline ? (
                <>
                  {!isRemoteNodeId(selectedNodeId) ? <BrandIconSettings /> : null}
                  <SettingsCard title="当前版本" description="后续检查更新时会对照这个版本号。">
                    <SettingsFormGrid>
                      <SettingsInfoRow label="应用" value="Codex Omni" />
                      <SettingsInfoRow
                        label="版本"
                        value={runtimeQuery.data?.host.app.version || "未读取"}
                      />
                      <SettingsInfoRow
                        label="Node.js"
                        value={runtimeQuery.data?.host.node || "未读取"}
                      />
                      <SettingsInfoRow
                        label="主机名"
                        value={runtimeQuery.data?.host.hostname || "未读取"}
                      />
                    </SettingsFormGrid>
                  </SettingsCard>
                  <SettingsCard
                    title="Codex 运行时"
                    actions={<ClientIcon client="codex" className="size-5" />}
                    description="对话使用工作台内置的 Codex SDK 和 CLI。PATH 上的 codex 只做对照，不会接管当前对话。"
                  >
                    <SettingsFormGrid>
                      <SettingsInfoRow
                        label="内置 SDK"
                        value={runtimeQuery.data?.codex?.sdkVersion || "未读取"}
                      />
                      <SettingsInfoRow
                        label="内置 CLI"
                        value={runtimeQuery.data?.codex?.bundledCliVersion || "未读取"}
                      />
                      <SettingsInfoRow
                        label="PATH codex"
                        value={runtimeQuery.data?.codex?.pathCliVersion || "未安装"}
                      />
                      <SettingsInfoRow
                        label="npm 最新稳定版"
                        value={runtimeQuery.data?.codex?.npmLatestVersion || "未读取"}
                      />
                    </SettingsFormGrid>
                    {runtimeQuery.data?.codex?.warnings.length ? (
                      <div className="mt-6 rounded-lg border bg-muted/40 p-3">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
                          <div className="space-y-2 text-sm leading-6">
                            {runtimeQuery.data.codex.warnings.map((warning) => (
                              <p key={warning}>{warning}</p>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </SettingsCard>
                  <SettingsCard
                    title="Claude Code 运行时"
                    actions={<ClientIcon client="claude-code" className="size-5" />}
                    description="对话通过内置 Claude Agent SDK 调用，供应商配置相互独立。"
                  >
                    <SettingsFormGrid>
                      <SettingsInfoRow
                        label="内置 SDK"
                        value={runtimeQuery.data?.claude?.sdkVersion || "未读取"}
                      />
                      <SettingsInfoRow
                        label="内置 CLI"
                        value={runtimeQuery.data?.claude?.bundledCliVersion || "未读取"}
                      />
                      <SettingsInfoRow
                        icon={Folder}
                        label="系统 Claude 配置目录"
                        value={runtimeQuery.data?.defaultClaudeHome || "未读取"}
                      />
                    </SettingsFormGrid>
                  </SettingsCard>
                  <SettingsCard
                    title="主机资源"
                    description="当前节点的 CPU、内存和存储，每 30 秒自动刷新。"
                  >
                    <SettingsFormGrid>
                      <SettingsUsageBar
                        label="CPU"
                        value={runtimeQuery.data?.host.cpu.usage ?? 0}
                        detail={
                          runtimeQuery.data
                            ? `${runtimeQuery.data.host.cpu.cores} 核 · ${runtimeQuery.data.host.cpu.model} · 负载 ${runtimeQuery.data.host.cpu.load1.toFixed(2)}`
                            : "未读取"
                        }
                      />
                      <SettingsUsageBar
                        label="内存"
                        value={runtimeQuery.data?.host.memory.usage ?? 0}
                        detail={
                          runtimeQuery.data
                            ? `${formatDataSize(runtimeQuery.data.host.memory.used)} / ${formatDataSize(runtimeQuery.data.host.memory.total)}`
                            : "未读取"
                        }
                      />
                      <SettingsUsageBar
                        label="存储"
                        value={runtimeQuery.data?.host.storage.usage ?? 0}
                        detail={
                          runtimeQuery.data
                            ? `${formatDataSize(runtimeQuery.data.host.storage.used)} / ${formatDataSize(runtimeQuery.data.host.storage.total)}`
                            : "未读取"
                        }
                      />
                      <SettingsInfoRow
                        label="系统"
                        value={
                          runtimeQuery.data
                            ? `${runtimeQuery.data.host.platform} ${runtimeQuery.data.host.arch} · ${runtimeQuery.data.host.release} · 已运行 ${formatUptime(runtimeQuery.data.host.uptimeSec)}`
                            : "未读取"
                        }
                      />
                    </SettingsFormGrid>
                  </SettingsCard>
                  <SettingsCard title="系统信息" description="当前工作台标识和运行目录。">
                    <SettingsFormGrid>
                      <SettingsInfoRow label="工作台" value="Codex Omni" />
                      <SettingsInfoRow
                        label="供应商"
                        value={
                          defaultProvider ? (
                            <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <span>{providers.length} 个</span>
                              {providers
                                .filter((provider) => provider.isDefault)
                                .map((provider) => (
                                  <span
                                    key={provider.id}
                                    className="inline-flex items-center gap-1.5"
                                  >
                                    <ClientIcon client={clientType(provider.kind)} />
                                    {clientName(provider.kind)} 默认 {provider.name}
                                  </span>
                                ))}
                            </span>
                          ) : (
                            "尚未配置"
                          )
                        }
                      />
                      <SettingsInfoRow
                        icon={Folder}
                        label="系统 CODEX_HOME"
                        value={runtimeQuery.data?.defaultCodexHome || "未读取"}
                      />
                      <SettingsInfoRow
                        icon={Folder}
                        label="客户端目录"
                        value={runtimeQuery.data?.clientsRoot || "未读取"}
                      />
                      <SettingsInfoRow
                        icon={Monitor}
                        label="轻量虚拟桌面"
                        value={
                          desktopQuery.data?.status === "running"
                            ? `运行中 (${desktopQuery.data.display} · ${desktopQuery.data.resolution})`
                            : desktopQuery.data?.supported === false
                              ? "当前系统不支持"
                              : desktopQuery.data?.available
                                ? "已就绪（按需启动）"
                                : desktopQuery.data?.missingBinaries.length
                                  ? `缺少依赖：${desktopQuery.data.missingBinaries.join("、")}`
                                  : "检测中"
                        }
                      />
                    </SettingsFormGrid>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(desktopPath(selectedNodeId))}
                      >
                        <Monitor className="size-4" />
                        打开虚拟桌面
                      </Button>
                    </div>
                  </SettingsCard>
                  <SettingsCard title="当前运行策略" description="这些值可在「运行与权限」中修改。">
                    <SettingsFormGrid>
                      <SettingsInfoRow label="文件权限" value={sandboxLabel[settings.sandbox]} />
                      <SettingsInfoRow
                        label="审批策略"
                        value={approvalLabel[settings.approvalPolicy]}
                      />
                      <SettingsInfoRow
                        label="Plan / Execute"
                        value={settings.executionMode === "plan" ? "Plan" : "Execute"}
                      />
                      <SettingsInfoRow
                        label="网络访问"
                        value={settings.networkAccessEnabled ? "允许" : "禁止"}
                      />
                    </SettingsFormGrid>
                  </SettingsCard>
                  <SettingsCard
                    title="对话工具"
                    description="任务看板和审批审计以小弹框打开，不进入独立设置页。"
                  >
                    <div className="space-y-3">
                      <SettingsField label="当前工程">
                        <SettingsProjectSelect
                          projects={projects}
                          value={settingsProjectId}
                          onValueChange={setSettingsProjectId}
                        />
                      </SettingsField>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          disabled={!settingsProjectId}
                          onClick={() => setTaskBoardOpen(true)}
                        >
                          <ListChecks className="size-4" />
                          任务看板
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setApprovalOpen(true)}
                        >
                          <ShieldQuestion className="size-4" />
                          审批审计
                        </Button>
                      </div>
                    </div>
                  </SettingsCard>
                  <SettingsCard
                    title="项目工具"
                    description="项目规则、Skills/MCP 和定时任务也用小弹框打开，不做成设置子菜单。"
                  >
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!settingsProjectId}
                        onClick={() => setKnowledgeOpen(true)}
                      >
                        <BookOpen className="size-4" />
                        项目规则
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!settingsProjectId}
                        onClick={() => setSkillsOpen(true)}
                      >
                        <Blocks className="size-4" />
                        Skills / MCP
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!settingsProjectId}
                        onClick={() => setScheduleOpen(true)}
                      >
                        <Clock3 className="size-4" />
                        定时任务
                      </Button>
                    </div>
                  </SettingsCard>
                </>
              ) : null}

              {active.id === "runtime" && !selectedNodeOffline ? (
                <>
                  <SettingsCard
                    title="运行与权限"
                    description="按客户端设置工具权限与能力，发送和重试策略由两种客户端共用。"
                  >
                    <Tabs
                      value={runtimeClient}
                      onValueChange={(value) => setRuntimeClient(clientType(value))}
                      className="mb-3"
                    >
                      <TabsList className="h-8 rounded-lg">
                        <TabsTrigger value="codex">
                          <ClientIcon client="codex" /> Codex
                        </TabsTrigger>
                        <TabsTrigger value="claude-code">
                          <ClientIcon client="claude-code" /> Claude Code
                        </TabsTrigger>
                      </TabsList>
                    </Tabs>
                    <RuntimeSettingsTabs
                      settings={draft}
                      onChange={setDraft}
                      clientType={runtimeClient}
                    />
                  </SettingsCard>
                  <SettingsCard
                    title="轻量虚拟桌面"
                    description="桌面默认按需启动，切走页面不会停止后台进程；仅手动停止或服务退出时回收。"
                  >
                    <SettingsFormGrid>
                      <SettingsSwitchField
                        label="服务启动时自动开启虚拟桌面"
                        description="关闭时仅在点击「启动桌面」后拉起；开启后随 codex-omni 自启。"
                        checked={Boolean(draft.desktopAutoStart)}
                        onCheckedChange={(checked) =>
                          setDraft({ ...draft, desktopAutoStart: checked })
                        }
                      />
                      <SettingsSelect
                        label="默认分辨率"
                        hint="在 iPhone 竖屏访问时推荐选择 900 × 1440，也可在桌面工具栏随时切换。"
                        value={draft.desktopResolution || "1440x900"}
                        onValueChange={(value) => setDraft({ ...draft, desktopResolution: value })}
                        options={DESKTOP_RESOLUTION_OPTIONS.map((item) => ({
                          value: item.value,
                          label: item.label
                        }))}
                      />
                    </SettingsFormGrid>
                  </SettingsCard>
                </>
              ) : null}

              {active.id === "appearance" ? (
                <>
                  <SettingsCard
                    title="主题风格与布局"
                    description="自由切换不同的界面风格、布局结构与交互动效；所有后端与会话功能完全保持一致。"
                  >
                    <ThemeGallery />
                  </SettingsCard>
                  <SettingsCard
                    title="布局与工作台微调"
                    description="支持按每个主题独立保存微调（切主题不串味），也可一键切换全局锁定；覆盖壳层、侧栏、顶栏、工作台、对话排版、5 区域背景、自定义壁纸与 26 套动效。"
                  >
                    <LayoutCustomizerPanel />
                  </SettingsCard>
                  <SettingsCard
                    title="独立主题工坊与微内核插件"
                    description="从零创作新主题、编写 WebGL 着色器与全栈插件请使用独立 Codex Omni Studio，一键导出 .omni-pkg 在本站热加载。"
                  >
                    <ExternalStudioBridgeCard />
                  </SettingsCard>
                  <SettingsCard title="界面与对话" description="只影响当前浏览器中的工作台显示。">
                    <SettingsFormGrid>
                      <SettingsSelect
                        label="工作区字号"
                        hint="应用到侧栏、时间线和输入区。"
                        value={String(draft.uiFontSize) as `${WorkspaceSettings["uiFontSize"]}`}
                        onValueChange={(value) =>
                          setDraft({
                            ...draft,
                            uiFontSize: Number(value) as WorkspaceSettings["uiFontSize"]
                          })
                        }
                        options={[
                          { value: "13", label: "13 · 紧凑" },
                          { value: "14", label: "14 · 默认" },
                          { value: "15", label: "15 · 稍大" },
                          { value: "16", label: "16 · 大" },
                          { value: "18", label: "18 · 更大" }
                        ]}
                      />
                      <SettingsInfoRow
                        label="当前主题"
                        value={`${getUiThemeMeta(uiTheme).name} · ${theme === "system" ? "跟随系统" : theme === "dark" ? "深色" : "浅色"}`}
                      />
                      <SettingsSelect
                        label="时间线"
                        hint="折叠合并思考和执行；平铺列出全部原始事件；展开则同时打开卡片。"
                        value={draft.timelineView}
                        onValueChange={(value) => setDraft({ ...draft, timelineView: value })}
                        options={[
                          { value: "folded", label: "折叠 · 合并思考和连续执行" },
                          { value: "flat", label: "平铺 · 列出全部原始 Think 和工具" },
                          { value: "expanded", label: "展开 · 列出并打开全部原始事件" }
                        ]}
                      />
                      <SettingsSelect
                        label="Git Diff 默认视角"
                        hint="可在 Diff 工具栏随时点击「左右 / 统一」实时切换并自动记住，也可在此设为自动。"
                        value={draft.diffViewMode ?? "auto"}
                        onValueChange={(value) => {
                          setDraft({ ...draft, diffViewMode: value });
                          writeDiffViewPreference(value);
                        }}
                        options={[
                          { value: "auto", label: "自动 · 宽屏左右对比，窄屏统一视图" },
                          { value: "split", label: "始终左右对比（Split）" },
                          { value: "unified", label: "始终统一视图（Unified）" }
                        ]}
                      />
                      <SettingsSwitchField
                        label="显示模型思考过程"
                        description="流式实时显示模型思考（若模型未输出思考则自动隐藏）。"
                        checked={draft.showReasoning}
                        onCheckedChange={(checked) =>
                          setDraft({ ...draft, showReasoning: checked })
                        }
                      />
                      <SettingsSwitchField
                        label="思考完成后自动折叠"
                        description="正在思考时自动展开查看，开始回复或回合结束后自动收起为一行。"
                        checked={draft.autoCollapseReasoning !== false}
                        onCheckedChange={(checked) =>
                          setDraft({ ...draft, autoCollapseReasoning: checked })
                        }
                      />
                      <SettingsSwitchField
                        label="默认展开工具调用"
                        description="平铺模式下，新的工具卡片默认展开详细输出；折叠模式始终默认收起。"
                        checked={draft.expandToolCalls}
                        onCheckedChange={(checked) =>
                          setDraft({ ...draft, expandToolCalls: checked })
                        }
                      />
                      <SettingsSwitchField
                        label="显示 Provider 标签"
                        description="在消息上标注当前供应商。"
                        checked={draft.showProviderLabels}
                        onCheckedChange={(checked) =>
                          setDraft({ ...draft, showProviderLabels: checked })
                        }
                      />
                      <SettingsSwitchField
                        label="Enter 发送消息"
                        description="关闭后使用 Ctrl/Cmd + Enter 发送。"
                        checked={draft.sendWithEnter}
                        onCheckedChange={(checked) =>
                          setDraft({ ...draft, sendWithEnter: checked })
                        }
                      />
                    </SettingsFormGrid>
                  </SettingsCard>
                </>
              ) : null}

              {active.id === "updates" && !selectedNodeOffline ? (
                <SettingsUpdatesSection />
              ) : null}

              {active.id === "providers" && !selectedNodeOffline ? (
                <>
                  <SettingsCard
                    title="供应商与模型"
                    description="在此选择默认模型，或打开供应商管理进行新增、编辑和测试连接。"
                    actions={
                      <div className="flex flex-wrap items-center gap-2">
                        {hub.nodes.length > 1 && providers.length > 0 ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setDistributeOpen(true)}
                          >
                            <Send className="size-3.5" />
                            分发到其他节点
                          </Button>
                        ) : null}
                        <Button type="button" size="sm" onClick={() => setProviderOpen(true)}>
                          <KeyRound className="size-4" />
                          管理供应商
                        </Button>
                      </div>
                    }
                  >
                    {providers.length ? (
                      <div className="space-y-2">
                        {providers.map((provider) => (
                          <div
                            key={provider.id}
                            className="flex flex-wrap items-center gap-3 rounded-xl border px-3 py-3"
                          >
                            <ClientIcon client={clientType(provider.kind)} labelled />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-medium">{provider.name}</p>
                                {provider.isDefault ? (
                                  <Badge variant="secondary">默认</Badge>
                                ) : null}
                                <Badge variant="outline">
                                  {homeModeLabel[provider.homeMode ?? "managed"]}
                                </Badge>
                              </div>
                              <p className="truncate text-xs text-muted-foreground">
                                {provider.baseUrl || provider.runtimeHome || "未配置 Base URL"}
                              </p>
                            </div>
                            <label className="grid min-w-40 gap-1">
                              <span className="text-[11px] text-muted-foreground">默认模型</span>
                              <Select
                                value={provider.model || "__none__"}
                                onValueChange={(value) =>
                                  void updateProviderModel(
                                    provider,
                                    value === "__none__" ? "" : value
                                  )
                                }
                              >
                                <SelectTrigger className="w-full min-w-40">
                                  <SelectValue placeholder="未设置模型" />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__none__">未设置模型</SelectItem>
                                  {provider.models.map((model) => (
                                    <SelectItem key={model} value={model}>
                                      {model}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </label>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="rounded-xl border border-dashed py-10 text-center text-sm text-muted-foreground">
                        还没有供应商，点击「管理供应商」添加。
                      </p>
                    )}
                  </SettingsCard>
                  <SettingsCard
                    title="供应商配置模板"
                    description="新增托管供应商时使用。支持 {{name}}、{{model}}、{{baseUrl}}、{{apiKey}} 占位符，不要把真实密钥写进模板。"
                  >
                    <div className="grid gap-3 lg:grid-cols-2">
                      <label className="grid gap-1 text-sm font-medium">
                        config.toml 模板
                        <Textarea
                          className="min-h-48 font-mono text-xs"
                          value={draft.providerConfigTemplate}
                          onChange={(event) =>
                            setDraft({ ...draft, providerConfigTemplate: event.target.value })
                          }
                        />
                      </label>
                      <label className="grid gap-1 text-sm font-medium">
                        auth.json 模板
                        <Textarea
                          className="min-h-48 font-mono text-xs"
                          value={draft.providerAuthTemplate}
                          onChange={(event) =>
                            setDraft({ ...draft, providerAuthTemplate: event.target.value })
                          }
                        />
                      </label>
                    </div>
                  </SettingsCard>
                </>
              ) : null}

              {active.id === "skills" && !selectedNodeOffline ? (
                <SkillsManagerPanel
                  projects={projects}
                  providers={providers}
                  initialProjectId={settingsProjectId}
                />
              ) : null}

              {active.id === "plugins" ? (
                <>
                  <ExtensionViews container="settings.drilldown" />
                  <PluginManagerPanel />
                </>
              ) : null}

              {active.id === "templates" ? (
                <>
                  <SettingsCard
                    title="已保存模板"
                    description="保存后可在输入框用斜杠命令展开。模板可用 {{input}}、{{date}}、{{project}}、{{session}}。"
                  >
                    {(templatesQuery.data ?? []).length ? (
                      <div className="space-y-2">
                        {(templatesQuery.data ?? []).map((template) => (
                          <div
                            key={template.id}
                            className="flex items-start gap-3 rounded-xl border px-3 py-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <strong className="text-sm font-medium">{template.name}</strong>
                                {template.command ? (
                                  <code className="rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground">
                                    {template.command}
                                  </code>
                                ) : null}
                              </div>
                              <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                                {template.content}
                              </p>
                            </div>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`编辑模板 ${template.name}`}
                              onClick={() => {
                                setEditingTemplateId(template.id);
                                setTemplateName(template.name);
                                setTemplateCommand(template.command ?? "");
                                setTemplateContent(template.content);
                              }}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              aria-label={`删除模板 ${template.name}`}
                              onClick={() => {
                                if (editingTemplateId === template.id) resetTemplateForm();
                                deleteTemplate.mutate(template.id);
                              }}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-sm text-muted-foreground">还没有模板。</p>
                    )}
                  </SettingsCard>
                  <SettingsCard title={editingTemplateId ? "编辑模板" : "新建模板"}>
                    <SettingsFormGrid>
                      <SettingsField label="名称">
                        <Input
                          value={templateName}
                          onChange={(event) => setTemplateName(event.target.value)}
                          placeholder="代码审查"
                        />
                      </SettingsField>
                      <SettingsField label="斜杠命令" hint="例如 /review">
                        <Input
                          className="font-mono"
                          value={templateCommand}
                          onChange={(event) => setTemplateCommand(event.target.value)}
                          placeholder="/review"
                        />
                      </SettingsField>
                      <SettingsField label="模板内容" span="full">
                        <Textarea
                          className="min-h-28"
                          value={templateContent}
                          onChange={(event) => setTemplateContent(event.target.value)}
                          placeholder="请审查 {{project}} 在 {{date}} 的变更"
                        />
                      </SettingsField>
                    </SettingsFormGrid>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {editingTemplateId ? (
                        <Button type="button" variant="outline" onClick={resetTemplateForm}>
                          取消编辑
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        disabled={
                          !templateName.trim() || !templateContent.trim() || saveTemplate.isPending
                        }
                        onClick={() => saveTemplate.mutate()}
                      >
                        <Plus className="size-4" />
                        {editingTemplateId ? "更新模板" : "保存模板"}
                      </Button>
                    </div>
                  </SettingsCard>
                </>
              ) : null}

              {active.id === "account" ? (
                <SettingsCard title="当前账户" description="退出后需要重新登录才能访问工作区。">
                  <SettingsFormGrid>
                    <SettingsInfoRow
                      label="用户名"
                      value={sessionQuery.data?.user?.username || "已登录"}
                    />
                    <SettingsInfoRow
                      label="角色"
                      value={sessionQuery.data?.user?.role === "admin" ? "管理员" : "用户"}
                    />
                  </SettingsFormGrid>
                  <Button
                    type="button"
                    variant="destructive"
                    className="mt-6"
                    onClick={async () => {
                      await hubApi("/api/auth/logout", { method: "POST" });
                      syncVisoraUser(null);
                      window.location.assign(appHomeUrl());
                    }}
                  >
                    <LogOut className="size-4" />
                    退出登录
                  </Button>
                </SettingsCard>
              ) : null}
            </div>
          </div>
        </div>
      </div>
      <TaskBoardDialog
        open={taskBoardOpen}
        onOpenChange={setTaskBoardOpen}
        projectId={settingsProjectId}
        onOpenSession={(id) => navigate(workspacePath(settingsProjectId, id, selectedNodeId))}
      />
      <ApprovalAuditDialog
        open={approvalOpen}
        onOpenChange={setApprovalOpen}
        projectId={settingsProjectId || undefined}
        onOpenSession={(nextProjectId, nextSessionId) => {
          navigate(workspacePath(nextProjectId, nextSessionId, selectedNodeId));
        }}
      />
      <ProjectKnowledgeDialog
        open={knowledgeOpen}
        onOpenChange={setKnowledgeOpen}
        projectId={settingsProjectId}
      />
      <SkillsMcpDialog
        open={skillsOpen}
        onOpenChange={setSkillsOpen}
        projectId={settingsProjectId}
        providers={providers}
      />
      <ScheduleDialog
        open={scheduleOpen}
        onOpenChange={setScheduleOpen}
        projectId={settingsProjectId}
      />
      <ProviderDialog
        open={providerOpen}
        onOpenChange={setProviderOpen}
        providers={providers}
        onSelect={() => undefined}
        onDelete={async (id) => {
          const result = await api<{ ok: boolean }>(`/api/providers/${id}`, { method: "DELETE" });
          if (!result.ok) throw new Error("Provider 不存在或已删除");
          await queryClient.invalidateQueries({ queryKey: ["providers"] });
        }}
        onSave={async (body) => {
          const result = await api<Provider>(
            body.id ? `/api/providers/${body.id}` : "/api/providers",
            {
              method: body.id ? "PUT" : "POST",
              body: JSON.stringify(body)
            }
          );
          await queryClient.invalidateQueries({ queryKey: ["providers"] });
          return result;
        }}
        onRefresh={async () => {
          await queryClient.invalidateQueries({ queryKey: ["providers"] });
        }}
      />
      <ProviderDistributeDialog
        open={distributeOpen}
        onOpenChange={setDistributeOpen}
        sourceNodeId={selectedNodeId}
        providers={providers}
      />
    </div>
  );
}
