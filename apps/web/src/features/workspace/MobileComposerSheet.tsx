import {
  CLIENTS,
  clientName,
  clientType as normalizeClientType,
  type ClaudeOptions,
  type ClientType,
  type CodexReasoningEffort
} from "@codex-omni/protocol";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from "react";
import { createPortal } from "react-dom";
import { motion } from "motion/react";
import {
  Brain,
  Check,
  Cpu,
  Globe,
  Lock,
  Paperclip,
  Pencil,
  Search,
  Send,
  Shield,
  Sparkles,
  Unlock,
  X
} from "lucide-react";
import { Drawer } from "vaul";
import { ClientIcon } from "@/components/ClientIcon";
import { SlidingSegmentedControl } from "@/components/ui/motion-primitives";
import { Switch } from "@/components/ui/switch";
import type { Provider } from "@/types";
import { ClaudeRuntimeFields } from "./ClaudeRuntimeFields";
import { FailureRetrySettingsFields } from "./FailureRetrySettingsFields";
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

function useIsDesktopPopover(enabled: boolean): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(min-width: 640px)").matches
      : false
  );
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(min-width: 640px)");
    const update = () => setDesktop(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [enabled]);
  return desktop;
}

/**
 * Adaptive Composer Surface:
 * - Mobile (< 640px): Vaul swipe-to-dismiss iOS bottom drawer
 * - Desktop (>= 640px with anchorRef): Floating popover anchored cleanly above the composer chip
 */
export function MobileBottomSheet({
  open,
  title,
  subtitle,
  headerExtra,
  onClose,
  anchorRef,
  align = "start",
  panelWidth = 380,
  children
}: {
  open: boolean;
  title: string;
  subtitle?: string | undefined;
  headerExtra?: ReactNode;
  onClose: () => void;
  anchorRef?: RefObject<HTMLElement | null> | undefined;
  align?: "start" | "end";
  panelWidth?: number;
  children: ReactNode;
}) {
  const isDesktop = useIsDesktopPopover(Boolean(anchorRef));
  const usePopover = Boolean(isDesktop && anchorRef);
  const panelRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{
    top: number;
    left: number;
    width: number;
    maxHeight: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!open || !usePopover) {
      setBox(null);
      return;
    }
    const sync = () => {
      const anchor = anchorRef?.current;
      if (!anchor) return;
      const rect = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const margin = 12;
      const gap = 8;
      const width = Math.min(panelWidth, vw - margin * 2);
      const rawLeft = align === "end" ? rect.right - width : rect.left;
      const left = Math.max(margin, Math.min(rawLeft, vw - width - margin));
      const roomAbove = rect.top - margin - gap;
      const roomBelow = vh - rect.bottom - margin - gap;
      const preferredMax = Math.min(540, Math.round(vh * 0.72));
      const measured = panelRef.current?.offsetHeight ?? Math.min(420, preferredMax);
      const placeAbove = roomAbove >= Math.min(measured, 260) || roomAbove >= roomBelow;
      const maxHeight = Math.max(200, Math.min(preferredMax, placeAbove ? roomAbove : roomBelow));
      const clampedHeight = Math.min(measured, maxHeight);
      const top = placeAbove
        ? Math.max(margin, rect.top - gap - clampedHeight)
        : Math.min(vh - margin - clampedHeight, rect.bottom + gap);
      setBox({ top, left, width, maxHeight });
    };
    sync();
    const frame = window.requestAnimationFrame(sync);
    window.addEventListener("resize", sync);
    const panel = panelRef.current;
    const observer =
      typeof ResizeObserver !== "undefined" && panel ? new ResizeObserver(sync) : null;
    if (panel) observer?.observe(panel);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", sync);
      observer?.disconnect();
    };
  }, [align, anchorRef, open, panelWidth, usePopover]);

  useEffect(() => {
    if (!open || !usePopover) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (anchorRef?.current?.contains(target) || panelRef.current?.contains(target)) return;
      if (
        target instanceof Element &&
        target.closest(
          "[data-slot='select-content'], [data-radix-popper-content-wrapper], [role='listbox']"
        )
      ) {
        return;
      }
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [anchorRef, onClose, open, usePopover]);

  if (usePopover) {
    if (!open || typeof document === "undefined") return null;
    return createPortal(
      <motion.div
        ref={panelRef}
        role="dialog"
        aria-label={title}
        initial={{ opacity: 0, y: 6, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
        className="fixed z-[46] flex flex-col overflow-hidden rounded-2xl border border-border/85 bg-popover text-popover-foreground shadow-[0_20px_50px_-14px_rgba(0,0,0,0.24)] backdrop-blur-xl outline-none"
        style={{
          top: box?.top ?? 0,
          left: box?.left ?? 12,
          width: box?.width ?? panelWidth,
          maxHeight: box?.maxHeight ?? 520,
          visibility: box ? "visible" : "hidden"
        }}
      >
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
          <div className="min-w-0">
            <h2 className="studio-display truncate text-[14px] font-semibold text-foreground">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 truncate text-[11.5px] text-muted-foreground">{subtitle}</p>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {headerExtra}
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭抽屉"
              className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
        </header>
        <div className="omni-sheet-scroll px-3.5 py-3">{children}</div>
      </motion.div>,
      document.body
    );
  }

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
  anchorRef,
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
  anchorRef?: RefObject<HTMLElement | null> | undefined;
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
      anchorRef={anchorRef}
      align="start"
      panelWidth={390}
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
  anchorRef,
  clientType,
  settings,
  onChange
}: {
  open: boolean;
  onClose: () => void;
  anchorRef?: RefObject<HTMLElement | null> | undefined;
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
      anchorRef={anchorRef}
      align="start"
      panelWidth={330}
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

type MobileToolsTab = "permissions" | "send" | "retry";

export function MobileToolsSheet({
  open,
  onClose,
  anchorRef,
  clientType,
  settings,
  onChange,
  canEnhance,
  onEnhance,
  onAttach,
  homePath
}: {
  open: boolean;
  onClose: () => void;
  anchorRef?: RefObject<HTMLElement | null> | undefined;
  clientType: ClientType;
  settings: WorkspaceSettings;
  onChange: (settings: WorkspaceSettings) => Promise<void>;
  canEnhance: boolean;
  onEnhance: () => void;
  onAttach: () => void;
  homePath?: string | undefined;
}) {
  const [tab, setTab] = useState<MobileToolsTab>("permissions");
  const isClaude = clientType === "claude-code";
  const patch = (next: Partial<WorkspaceSettings>) => void onChange({ ...settings, ...next });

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

  const codexApprovals: Array<{
    value: WorkspaceSettings["approvalPolicy"];
    label: string;
    hint: string;
  }> = [
    { value: "untrusted", label: "建议模式", hint: "非可信操作请求人工确认" },
    { value: "on-request", label: "平衡模式（推荐）", hint: "工作区内正常编辑，提权时确认" },
    { value: "never", label: "全自动", hint: "不弹窗拦截，自动执行操作" }
  ];

  return (
    <MobileBottomSheet
      open={open}
      onClose={onClose}
      anchorRef={anchorRef}
      align="end"
      panelWidth={410}
      title="运行权限与工具"
      subtitle={`${clientName(clientType)} · 修改后立即保存`}
    >
      <div className="flex flex-col gap-4">
        {/* Quick composer tools */}
        <section className="grid grid-cols-2 gap-2">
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

        {/* Full 3-tab runtime controls matching desktop RuntimeSettingsTabs */}
        <SlidingSegmentedControl
          ariaLabel="运行设置分组"
          size="md"
          className="w-full"
          value={tab}
          onChange={setTab}
          options={[
            { value: "permissions", label: "权限", shortLabel: "权限" },
            { value: "send", label: "发送与显示", shortLabel: "发送" },
            { value: "retry", label: "失败重试", shortLabel: "重试" }
          ]}
        />

        {tab === "permissions" ? (
          isClaude ? (
            <ClaudeRuntimeFields
              settings={settings}
              onChange={(next) => void onChange(next)}
            />
          ) : (
            <div className="flex flex-col gap-4">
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
                        onClick={() => patch({ executionMode: mode })}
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
                  文件权限
                </p>
                <div className="flex flex-col gap-1.5">
                  {codexSandboxes.map(({ value, label, hint, icon: Icon }) => {
                    const active = settings.sandbox === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => patch({ sandbox: value })}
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
                  审批策略
                </p>
                <div className="flex flex-col gap-1.5">
                  {codexApprovals.map(({ value, label, hint }) => {
                    const active = settings.approvalPolicy === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => patch({ approvalPolicy: value })}
                        className={`omni-sheet-option ${active ? "is-active" : "bg-muted/40"}`}
                      >
                        <Shield className="size-4 shrink-0 text-muted-foreground" />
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
                <label className="omni-sheet-option justify-between bg-muted/40">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Globe className="size-4 shrink-0 text-muted-foreground" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium">允许命令访问网络</span>
                      <span className="mt-0.5 block text-xs text-muted-foreground">
                        关闭后命令和工具默认无法访问外网
                      </span>
                    </span>
                  </span>
                  <Switch
                    checked={settings.networkAccessEnabled}
                    onCheckedChange={(checked) => patch({ networkAccessEnabled: checked })}
                  />
                </label>
              </section>
            </div>
          )
        ) : null}

        {tab === "send" ? (
          <div className="flex flex-col gap-4">
            <section className="flex flex-col gap-2">
              <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                消息发送方式
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["queue", "排队等待", "任务结束后自动发送"],
                    ["steer", "直接插入", "运行中立即插入下一轮"]
                  ] as const
                ).map(([mode, label, hint]) => {
                  const active = settings.sendMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => patch({ sendMode: mode })}
                      className={`omni-sheet-option flex-col items-start gap-0.5 py-2.5 ${active ? "is-active" : "bg-muted/45"}`}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <Send className="size-3.5 shrink-0" />
                        {label}
                      </span>
                      <span className="text-[11px] text-muted-foreground">{hint}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="flex flex-col gap-2">
              <p className="font-mono text-[11px] font-medium tracking-[0.12em] text-muted-foreground uppercase">
                对话与流式展示
              </p>
              <div className="flex flex-col gap-1.5">
                <label className="omni-sheet-option justify-between bg-muted/40">
                  <span className="min-w-0 pr-2">
                    <span className="block text-sm font-medium">启用继续执行提示词</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      输入「继续」等触发词时自动追加执行指令
                    </span>
                  </span>
                  <Switch
                    checked={settings.continuationEnabled}
                    onCheckedChange={(checked) => patch({ continuationEnabled: checked })}
                  />
                </label>
                <label className="omni-sheet-option justify-between bg-muted/40">
                  <span className="text-sm font-medium">显示实时思考过程</span>
                  <Switch
                    checked={settings.showReasoning}
                    onCheckedChange={(checked) => patch({ showReasoning: checked })}
                  />
                </label>
                <label className="omni-sheet-option justify-between bg-muted/40">
                  <span className="text-sm font-medium">完成后自动收起思考与过程</span>
                  <Switch
                    checked={settings.autoCollapseReasoning !== false}
                    onCheckedChange={(checked) => patch({ autoCollapseReasoning: checked })}
                  />
                </label>
                <label className="omni-sheet-option justify-between bg-muted/40">
                  <span className="text-sm font-medium">在消息头展示供应商标签</span>
                  <Switch
                    checked={settings.showProviderLabels}
                    onCheckedChange={(checked) => patch({ showProviderLabels: checked })}
                  />
                </label>
              </div>
            </section>
          </div>
        ) : null}

        {tab === "retry" ? (
          <div className="pt-0.5">
            <FailureRetrySettingsFields
              compact
              settings={settings}
              onChange={(nextPatch) => patch(nextPatch)}
            />
          </div>
        ) : null}

        {homePath ? (
          <p
            className="truncate rounded-xl border border-border/65 bg-muted/30 px-3 py-2 font-mono text-[11px] text-muted-foreground"
            title={homePath}
          >
            {isClaude ? "Claude 配置" : "CODEX_HOME"} · {homePath}
          </p>
        ) : null}
      </div>
    </MobileBottomSheet>
  );
}
