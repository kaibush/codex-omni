import {
  CLIENTS,
  clientName,
  clientType as normalizeClientType,
  type ClaudeOptions,
  type ClientType,
  type CodexReasoningEffort
} from "@codex-omni/protocol";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Brain,
  Check,
  Cpu,
  Lock,
  Paperclip,
  Pencil,
  Search,
  Shield,
  Sparkles,
  Unlock,
  X
} from "lucide-react";
import { Drawer } from "vaul";
import { ClientIcon } from "@/components/ClientIcon";
import { Switch } from "@/components/ui/switch";
import type { Provider } from "@/types";
import { claudePermissionLabels } from "./ClaudeRuntimeFields";
import { RefreshModelsButton } from "./RefreshModelsButton";
import { CODEX_EFFORT_OPTIONS } from "./RuntimeSettingsTabs";
import type { WorkspaceSettings } from "./SettingsDialog";

const CODEX_EFFORT_HINTS: Record<string, string> = {
  default: "跟随模型或 config.toml 默认值",
  none: "直接回复，不输出思考链，延迟最低",
  minimal: "极简推理，适合轻量问答与单行修改",
  low: "轻度推理，响应快、开销低",
  medium: "速度与深度的均衡选择",
  high: "深度思考，适合多文件排查与架构设计",
  xhigh: "最高强度推理，攻克复杂疑难问题"
};

const CLAUDE_EFFORT_ITEMS: Array<{
  value: "disabled" | NonNullable<ClaudeOptions["effort"]>;
  label: string;
  shortLabel: string;
  hint: string;
}> = [
  { value: "disabled", label: "关闭思考", shortLabel: "关", hint: "不启用思考块，响应最快" },
  { value: "low", label: "思考 · 低", shortLabel: "低", hint: "轻度推理，快速定位" },
  { value: "medium", label: "思考 · 中", shortLabel: "中", hint: "均衡速度与代码质量" },
  { value: "high", label: "思考 · 高", shortLabel: "高", hint: "推荐：深入分析复杂工程任务" },
  { value: "xhigh", label: "思考 · 更高", shortLabel: "更高", hint: "更长推理链，适合重构与排障" },
  { value: "max", label: "思考 · 最高", shortLabel: "最高", hint: "最大预算深度推理" }
];

export function mobileEffortChipLabel(
  clientType: ClientType,
  settings: WorkspaceSettings
): string {
  if (clientType === "claude-code") {
    const current =
      settings.claude?.thinking === "disabled" ? "disabled" : (settings.claude?.effort ?? "high");
    const found = CLAUDE_EFFORT_ITEMS.find((item) => item.value === current);
    return found?.shortLabel ?? "高";
  }
  const current = settings.reasoningEffort || "default";
  const found = CODEX_EFFORT_OPTIONS.find((item) => item.value === current);
  if (!found || found.value === "default") return "默认";
  if (found.value === "none") return "关";
  return found.shortLabel;
}

/**
 * Kokonut UI `smooth-drawer` / Vaul swipe-to-dismiss iOS native bottom drawer.
 */
export function MobileBottomSheet({
  open,
  title,
  subtitle,
  headerExtra,
  onClose,
  children
}: {
  open: boolean;
  title: string;
  subtitle?: string | undefined;
  headerExtra?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Drawer.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-[45] bg-black/45 backdrop-blur-[2px] data-[state=closed]:pointer-events-none" />
        <Drawer.Content
          aria-label={title}
          className="fixed inset-x-0 bottom-0 z-[46] mx-auto flex max-h-[84dvh] w-full max-w-[540px] flex-col rounded-t-[20px] border-t border-border bg-background outline-none shadow-[0_-12px_40px_-10px_rgba(0,0,0,0.22)] pb-[max(0.9rem,env(safe-area-inset-bottom))] data-[state=closed]:pointer-events-none"
        >
          <div className="flex h-6 shrink-0 items-center justify-center" aria-hidden="true">
            <span className="h-1 w-9 rounded-full bg-foreground/20" />
          </div>
          <header className="flex items-center justify-between gap-2 border-b border-border/70 px-4 pb-3 pt-0.5">
            <div className="min-w-0">
              <Drawer.Title className="studio-display truncate text-[15px] font-semibold text-foreground">
                {title}
              </Drawer.Title>
              {subtitle ? (
                <Drawer.Description className="mt-0.5 truncate text-xs text-muted-foreground">
                  {subtitle}
                </Drawer.Description>
              ) : (
                <Drawer.Description className="sr-only">{title}</Drawer.Description>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1">
              {headerExtra}
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭抽屉"
                className="grid size-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </div>
          </header>
          <div className="omni-sheet-scroll px-4 py-3.5">{children}</div>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}

export function MobileModelProviderSheet({
  open,
  onClose,
  clientType,
  onClientChange,
  clientLocked,
  hasConversation = false,
  running,
  providerId,
  setProviderId,
  providers,
  selectedProvider,
  model,
  setModel,
  availableModels
}: {
  open: boolean;
  onClose: () => void;
  clientType: ClientType;
  onClientChange?: ((client: ClientType) => void) | undefined;
  clientLocked: boolean;
  hasConversation?: boolean;
  running: boolean;
  providerId: string;
  setProviderId: (id: string) => void;
  providers: Provider[] | undefined;
  selectedProvider: Provider | undefined;
  model: string;
  setModel: (value: string) => void;
  availableModels: string[];
}) {
  const [search, setSearch] = useState("");
  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  const modelList = useMemo(() => {
    const base =
      model && !availableModels.includes(model) ? [model, ...availableModels] : availableModels;
    const query = search.trim().toLowerCase();
    if (!query) return base;
    return base.filter((entry) => entry.toLowerCase().includes(query));
  }, [availableModels, model, search]);

  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      title="模型与供应商"
      subtitle={
        selectedProvider?.name
          ? `${clientName(clientType)} · ${selectedProvider.name}`
          : clientName(clientType)
      }
      headerExtra={
        <RefreshModelsButton
          providerId={selectedProvider?.id}
          providerName={selectedProvider?.name}
        />
      }
    >
      <div className="flex flex-col gap-5">
        {!clientLocked && onClientChange ? (
          <section className="flex flex-col gap-2">
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
              客户端引擎
            </p>
            <div className="grid grid-cols-2 gap-2">
              {CLIENTS.map((client) => {
                const active = client.id === clientType;
                return (
                  <button
                    key={client.id}
                    type="button"
                    disabled={running}
                    onClick={() => onClientChange(client.id)}
                    className={`omni-sheet-option justify-center ${active ? "is-active" : "bg-muted/50"}`}
                  >
                    <ClientIcon client={client.id} className="size-4" />
                    <span className="text-sm font-medium">{client.name}</span>
                  </button>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
              供应商
            </p>
            {running ? (
              <span className="text-[11px] text-muted-foreground">运行中不可切换</span>
            ) : hasConversation ? (
              <span className="text-[11px] text-muted-foreground">切换将选择续接方式</span>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            {(providers ?? []).map((provider) => {
              const active = provider.id === providerId;
              return (
                <button
                  key={provider.id}
                  type="button"
                  disabled={running}
                  onClick={() => {
                    if (provider.id === providerId) return;
                    if (hasConversation) onClose();
                    setProviderId(provider.id);
                  }}
                  className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                >
                  <ClientIcon
                    client={normalizeClientType(provider.kind)}
                    className="size-4 shrink-0"
                  />
                  <span className="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                    {provider.name}
                  </span>
                  {active ? <Check className="size-4 shrink-0 text-foreground" /> : null}
                </button>
              );
            })}
            {!providers?.length ? (
              <p className="rounded-xl bg-muted/40 px-3 py-3 text-center text-xs text-muted-foreground">
                暂无可用供应商
              </p>
            ) : null}
          </div>
        </section>

        <section className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
              模型 ({modelList.length})
            </p>
          </div>
          {availableModels.length > 5 ? (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="搜索模型名称…"
                aria-label="搜索模型"
                className="h-10 w-full rounded-xl border border-border bg-muted/40 pl-9 pr-3 text-base text-foreground outline-none focus:border-foreground/40 focus:bg-background"
              />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            {modelList.map((item) => {
              const active = item === model;
              return (
                <button
                  key={item}
                  type="button"
                  onClick={() => {
                    setModel(item);
                    onClose();
                  }}
                  className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                >
                  <Cpu className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-medium text-foreground">
                    {item}
                  </span>
                  {active ? <Check className="size-4 shrink-0 text-foreground" /> : null}
                </button>
              );
            })}
            {!modelList.length ? (
              <p className="rounded-xl bg-muted/40 px-3 py-4 text-center text-xs text-muted-foreground">
                {search.trim() ? "没有匹配的模型" : "暂无可选模型，点右上角刷新"}
              </p>
            ) : null}
          </div>
        </section>
      </div>
    </MobileBottomSheet>
  );
}

export function MobileEffortSheet({
  open,
  onClose,
  clientType,
  settings,
  onChange
}: {
  open: boolean;
  onClose: () => void;
  clientType: ClientType;
  settings: WorkspaceSettings;
  onChange: (settings: WorkspaceSettings) => Promise<void>;
}) {
  const isClaude = clientType === "claude-code";
  const activeValue = isClaude
    ? settings.claude?.thinking === "disabled"
      ? "disabled"
      : (settings.claude?.effort ?? "high")
    : settings.reasoningEffort || "default";

  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      title="思考等级"
      subtitle={isClaude ? "Claude Code 推理深度" : "Codex 推理强度"}
    >
      <div className="flex flex-col gap-1.5">
        {isClaude
          ? CLAUDE_EFFORT_ITEMS.map((option) => {
              const active = activeValue === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    const currentClaude = settings.claude ?? {};
                    const nextClaude: ClaudeOptions =
                      option.value === "disabled"
                        ? { ...currentClaude, thinking: "disabled" }
                        : {
                            ...currentClaude,
                            thinking: "adaptive",
                            effort: option.value
                          };
                    void onChange({ ...settings, claude: nextClaude });
                    onClose();
                  }}
                  className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                >
                  <Brain
                    className={`size-4 shrink-0 ${active ? "text-foreground" : "text-muted-foreground"}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">
                      {option.label}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {option.hint}
                    </span>
                  </span>
                  {active ? <Check className="size-4 shrink-0 text-foreground" /> : null}
                </button>
              );
            })
          : CODEX_EFFORT_OPTIONS.map((option) => {
              const active = activeValue === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    void onChange({
                      ...settings,
                      reasoningEffort:
                        option.value === "default" ? "" : (option.value as CodexReasoningEffort)
                    });
                    onClose();
                  }}
                  className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                >
                  <Brain
                    className={`size-4 shrink-0 ${active ? "text-foreground" : "text-muted-foreground"}`}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-foreground">
                      {option.value === "default" || option.value === "none"
                        ? option.label
                        : `思考 · ${option.shortLabel}`}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {CODEX_EFFORT_HINTS[option.value] ?? ""}
                    </span>
                  </span>
                  {active ? <Check className="size-4 shrink-0 text-foreground" /> : null}
                </button>
              );
            })}
      </div>
    </MobileBottomSheet>
  );
}

export function MobileToolsSheet({
  open,
  onClose,
  clientType,
  settings,
  onChange,
  canEnhance,
  onEnhance,
  onAttach
}: {
  open: boolean;
  onClose: () => void;
  clientType: ClientType;
  settings: WorkspaceSettings;
  onChange: (settings: WorkspaceSettings) => Promise<void>;
  canEnhance: boolean;
  onEnhance: () => void;
  onAttach: () => void;
}) {
  const isClaude = clientType === "claude-code";
  const codexSandboxes: Array<{
    value: WorkspaceSettings["sandbox"];
    label: string;
    hint: string;
    icon: typeof Lock;
  }> = [
    { value: "read-only", label: "只读", hint: "仅浏览和分析，不改文件", icon: Lock },
    { value: "workspace-write", label: "工作区可写", hint: "可修改当前项目文件", icon: Pencil },
    { value: "danger-full-access", label: "完全访问", hint: "完整命令与系统访问权限", icon: Unlock }
  ];
  const claudePermissions = Object.entries(claudePermissionLabels) as Array<
    [NonNullable<ClaudeOptions["permissionMode"]>, string]
  >;

  return (
    <MobileBottomSheet open={open} onClose={onClose} title="运行权限与工具">
      <div className="flex flex-col gap-5">
        <section className="flex flex-col gap-2">
          <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
            执行模式
          </p>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ["execute", "Execute · 执行"],
                ["plan", "Plan · 只读规划"]
              ] as const
            ).map(([mode, label]) => {
              const active = settings.executionMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => void onChange({ ...settings, executionMode: mode })}
                  className={`omni-sheet-option justify-center ${active ? "is-active" : "bg-muted/45"}`}
                >
                  <span className="text-sm font-medium">{label}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
            {isClaude ? "Claude 权限策略" : "Codex 沙箱权限"}
          </p>
          <div className="flex flex-col gap-1.5">
            {isClaude
              ? claudePermissions.map(([mode, label]) => {
                  const active = (settings.claude?.permissionMode ?? "default") === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        void onChange({
                          ...settings,
                          claude: { ...settings.claude, permissionMode: mode }
                        })
                      }
                      className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                    >
                      <Shield className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
                      {active ? <Check className="size-4 shrink-0 text-foreground" /> : null}
                    </button>
                  );
                })
              : codexSandboxes.map(({ value, label, hint, icon: Icon }) => {
                  const active = settings.sandbox === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => void onChange({ ...settings, sandbox: value })}
                      className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                    >
                      <Icon className="size-4 shrink-0 text-muted-foreground" />
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{label}</span>
                        <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
                      </span>
                      {active ? <Check className="size-4 shrink-0 text-foreground" /> : null}
                    </button>
                  );
                })}
          </div>
        </section>

        <section className="flex flex-col gap-2">
          <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
            流式展示偏好
          </p>
          <div className="flex flex-col gap-1.5">
            <label className="omni-sheet-option justify-between bg-muted/40">
              <span className="text-sm font-medium">显示实时思考过程</span>
              <Switch
                checked={settings.showReasoning}
                onCheckedChange={(checked) => void onChange({ ...settings, showReasoning: checked })}
              />
            </label>
            <label className="omni-sheet-option justify-between bg-muted/40">
              <span className="text-sm font-medium">完成后自动收起思考与过程</span>
              <Switch
                checked={settings.autoCollapseReasoning !== false}
                onCheckedChange={(checked) =>
                  void onChange({ ...settings, autoCollapseReasoning: checked })
                }
              />
            </label>
          </div>
        </section>

        <section className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              onClose();
              onAttach();
            }}
            className="omni-sheet-option justify-center bg-muted/50"
          >
            <Paperclip className="size-4 text-foreground" />
            <span className="text-sm font-medium">添加附件</span>
          </button>
          <button
            type="button"
            disabled={!canEnhance}
            onClick={() => {
              onClose();
              onEnhance();
            }}
            className="omni-sheet-option justify-center bg-muted/50 disabled:opacity-45"
          >
            <Sparkles className="size-4 text-foreground" />
            <span className="text-sm font-medium">强化提示词</span>
          </button>
        </section>
      </div>
    </MobileBottomSheet>
  );
}
