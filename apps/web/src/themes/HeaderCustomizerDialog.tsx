import { useState } from "react";
import {
  Activity,
  BotMessageSquare,
  Check,
  ChevronDown,
  Files,
  GitCompare,
  History,
  Menu,
  MessageSquareText,
  Monitor,
  Moon,
  MoreHorizontal,
  Palette,
  Puzzle,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sun
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { useTheme } from "@/context/theme-provider";
import { HostResourceIndicators } from "@/features/workspace/HostResourceStatus";
import { LiveWorkbenchTrigger } from "@/features/workspace/LiveWorkbench";
import { TerminalProcessesButton } from "@/features/workspace/TerminalProcessesDialog";
import { AppearanceScopeBar } from "./AppearanceScopeBar";
import {
  BUILTIN_HEADER_WIDGETS,
  HEADER_PRESETS,
  useResolvedHeaderConfig,
  type HeaderPresetId,
  type LivePulseDisplayMode,
  type MobileViewSwitchMode
} from "./header-config";

const MOBILE_VIEW_MODES: ReadonlyArray<{ id: MobileViewSwitchMode; label: string }> = [
  { id: "auto", label: "跟随预设" },
  { id: "strip", label: "一步平铺条" },
  { id: "dropdown", label: "紧凑下拉" }
];

const LIVE_PULSE_MODES: ReadonlyArray<{ id: LivePulseDisplayMode; label: string }> = [
  { id: "auto", label: "跟随预设" },
  { id: "active-only", label: "有运行才浮现" },
  { id: "always", label: "常驻显示" },
  { id: "off", label: "隐藏" }
];

/**
 * Reusable Top-Bar Customizer Panel embedded inside the unified Theme & Appearance Studio
 * (and also usable inside HeaderCustomizerDialog).
 */
export function HeaderCustomizerPanel({ onDone }: { onDone?: (() => void) | undefined }) {
  const { uiTheme, resolvedTheme } = useTheme();
  const [previewDevice, setPreviewDevice] = useState<"mobile" | "desktop">("mobile");
  const [simulateRunning, setSimulateRunning] = useState(true);
  const {
    prefs,
    effectivePreset,
    mobileViewMode,
    livePulseMode,
    isWidgetVisible,
    isCustomWidgetVisible,
    customWidgets,
    updatePrefs,
    resetToThemeAuto
  } = useResolvedHeaderConfig(uiTheme);

  const previewShowPulse =
    isWidgetVisible("live-pulse") &&
    livePulseMode !== "off" &&
    (livePulseMode === "always" || simulateRunning);
  const previewShowView = isWidgetVisible("view-switcher");
  const previewShowRecent = isWidgetVisible("recent-sessions");
  const previewShowTerminal = isWidgetVisible("terminal-processes");
  const previewShowAgent = isWidgetVisible("agent-team");
  const previewShowHost = isWidgetVisible("host-metrics");
  const previewShowTheme = isWidgetVisible("theme-studio");
  const previewTerminalSummary = {
    total: simulateRunning ? 1 : 0,
    running: simulateRunning ? 1 : 0,
    idleRunning: 0,
    inactive: 0,
    totalRssBytes: 0,
    totalCpuPercent: 0
  };

  const selectPreset = (preset: HeaderPresetId) => {
    updatePrefs((curr) => ({
      ...curr,
      preset,
      mobileViewMode: "auto",
      livePulseMode: "auto",
      widgets: {}
    }));
  };

  return (
    <div className="space-y-5">
      {/* Scope Switcher: Per-Theme Isolated Overrides vs Global Lock */}
      <AppearanceScopeBar />

      {/* 0. Live Interactive Top-Bar Preview Stage */}
      <section className="overflow-hidden rounded-2xl border border-border/85 bg-muted/30">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/65 bg-card/65 px-3.5 py-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-foreground">实时顶栏预览</span>
            <span className="rounded-full bg-[var(--live-accent-soft)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--live-accent)]">
              {HEADER_PRESETS.find((p) => p.id === effectivePreset)?.name ?? effectivePreset}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSimulateRunning((v) => !v)}
              className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 font-mono text-[10px] transition-colors ${
                simulateRunning
                  ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "border-border/75 bg-card text-muted-foreground"
              }`}
            >
              <span
                className={`size-1.5 rounded-full ${
                  simulateRunning ? "bg-emerald-500" : "bg-muted-foreground/50"
                }`}
              />
              <span>{simulateRunning ? "模拟运行中" : "模拟空闲"}</span>
            </button>
            <div className="inline-flex rounded-lg border border-border/75 bg-card p-0.5">
              <button
                type="button"
                aria-pressed={previewDevice === "mobile"}
                onClick={() => setPreviewDevice("mobile")}
                className={`inline-flex h-5 items-center gap-1 rounded-md px-2 text-[10.5px] font-medium transition-colors ${
                  previewDevice === "mobile"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Smartphone className="size-3" />
                手机
              </button>
              <button
                type="button"
                aria-pressed={previewDevice === "desktop"}
                onClick={() => setPreviewDevice("desktop")}
                className={`inline-flex h-5 items-center gap-1 rounded-md px-2 text-[10.5px] font-medium transition-colors ${
                  previewDevice === "desktop"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <Monitor className="size-3" />
                桌面
              </button>
            </div>
          </div>
        </div>

        {/* Live Rendered Header Preview Mockup */}
        <div className="flex justify-center p-3.5 sm:p-4">
          {previewDevice === "mobile" ? (
            <div className="w-full max-w-[352px] overflow-hidden rounded-2xl border border-border/90 bg-background shadow-md">
              {/* Mobile Row 1 */}
              <div className="flex items-center justify-between gap-1.5 px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Menu className="size-3.5 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 leading-tight">
                    <div className="truncate font-mono text-[9px] text-muted-foreground">
                      codex-omni
                    </div>
                    <div className="truncate text-[11px] font-semibold text-foreground">
                      重构主题引擎
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {previewShowView && mobileViewMode === "dropdown" ? (
                    <span className="inline-flex h-6 items-center gap-1 rounded-full border border-border/80 bg-card px-2 text-[10px] font-medium text-foreground">
                      <MessageSquareText className="size-2.5" />
                      对话
                      <ChevronDown className="size-2.5 opacity-60" />
                    </span>
                  ) : null}
                  {previewShowPulse ? (
                    <span
                      className={`inline-flex h-6 items-center gap-1 rounded-full border px-1.5 font-mono text-[9.5px] font-medium ${
                        simulateRunning
                          ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                          : "border-border/75 bg-muted/50 text-muted-foreground"
                      }`}
                    >
                      <span
                        className={`size-1.5 rounded-full ${
                          simulateRunning ? "bg-emerald-500" : "bg-muted-foreground/50"
                        }`}
                      />
                      {simulateRunning ? "2 运行" : "0"}
                    </span>
                  ) : null}
                  {previewShowTerminal ? (
                    <TerminalProcessesButton
                      summary={previewTerminalSummary}
                      onClick={() => undefined}
                    />
                  ) : null}
                  {previewShowRecent ? (
                    <span className="grid size-6 place-items-center rounded-full text-muted-foreground">
                      <History className="size-3.5" />
                    </span>
                  ) : null}
                  <span className="grid size-6 place-items-center rounded-full text-muted-foreground">
                    <MoreHorizontal className="size-3.5" />
                  </span>
                </div>
              </div>

              {/* Mobile Row 2: 1-Tap View Strip */}
              {previewShowView && mobileViewMode === "strip" ? (
                <div className="no-scrollbar flex items-center gap-1 overflow-x-auto border-t border-border/50 bg-muted/20 px-2 py-1">
                  {[
                    { label: "对话", icon: MessageSquareText, active: true },
                    { label: "终端对话", icon: BotMessageSquare },
                    { label: "文件 2", icon: Files },
                    { label: "Git 4", icon: GitCompare },
                    { label: "桌面", icon: Monitor }
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <span
                        key={tab.label}
                        className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2 text-[10px] font-medium ${
                          tab.active
                            ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                            : "border-transparent bg-card/70 text-muted-foreground"
                        }`}
                      >
                        <Icon className="size-2.5" />
                        {tab.label}
                      </span>
                    );
                  })}
                </div>
              ) : null}

              {/* Mobile Row 3: Host Telemetry Micro-Strip */}
              {previewShowHost ? (
                <div className="flex h-5 items-center justify-between border-t border-border/45 bg-muted/30 px-2.5 font-mono text-[9px] text-muted-foreground">
                  <span className="inline-flex items-center gap-2">
                    <HostResourceIndicators usage={{ cpu: 34, memory: 62, storage: 78 }} showLabels />
                  </span>
                  <span>{simulateRunning ? "01:18" : "2.4k tok"}</span>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="no-scrollbar flex h-12 w-full items-center justify-between gap-2 overflow-x-auto rounded-xl border border-border/90 bg-background px-3 shadow-md">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                  codex-omni
                </span>
                <span className="text-muted-foreground/40">/</span>
                <span className="truncate text-xs font-semibold text-foreground">重构主题引擎</span>
              </div>

              {previewShowView ? (
                <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-border/75 bg-card p-0.5 text-[10.5px]">
                  <span className="rounded-full bg-foreground px-2 py-0.5 font-medium text-background">
                    对话
                  </span>
                  <span className="px-2 py-0.5 text-muted-foreground">终端</span>
                  <span className="px-2 py-0.5 text-muted-foreground">文件</span>
                  <span className="px-2 py-0.5 text-muted-foreground">Git</span>
                  <span className="px-2 py-0.5 text-muted-foreground">桌面</span>
                </div>
              ) : null}

              <div className="flex shrink-0 items-center gap-1.5">
                {previewShowPulse ? (
                  <span
                    className={`inline-flex h-6 items-center gap-1 rounded-full border px-2 font-mono text-[10px] ${
                      simulateRunning
                        ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                        : "border-border/75 bg-muted/45 text-muted-foreground"
                    }`}
                  >
                    <span
                      className={`size-1.5 rounded-full ${
                        simulateRunning ? "bg-emerald-500" : "bg-muted-foreground/50"
                      }`}
                    />
                    <Activity className="size-3" />
                    {simulateRunning ? "2 运行" : "0"}
                  </span>
                ) : null}
                {previewShowAgent ? (
                  <LiveWorkbenchTrigger
                    open={false}
                    onToggle={() => undefined}
                    running={simulateRunning}
                    runningAgentsCount={simulateRunning ? 1 : 0}
                    totalAgentsCount={simulateRunning ? 1 : 0}
                    stale={false}
                  />
                ) : null}
                {previewShowHost ? (
                  <span className="inline-flex h-7 items-center gap-2 rounded-full border border-border/70 bg-muted/40 px-2 font-mono text-[9.5px] text-muted-foreground">
                    <HostResourceIndicators usage={{ cpu: 34, memory: 62, storage: 78 }} />
                  </span>
                ) : null}
                {previewShowTerminal ? (
                  <TerminalProcessesButton
                    summary={previewTerminalSummary}
                    onClick={() => undefined}
                  />
                ) : null}
                {previewShowRecent ? (
                  <History className="size-3.5 text-muted-foreground" />
                ) : null}
                {previewShowTheme ? (
                  uiTheme === "studio" ? (
                    resolvedTheme === "dark" ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />
                  ) : (
                    <Palette className="size-3.5" style={{ color: "var(--live-accent)" }} />
                  )
                ) : null}
                <MoreHorizontal className="size-3.5 text-muted-foreground" />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 1. Header Layout Presets */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-foreground">顶栏预设形态</h3>
          <span className="font-mono text-[10.5px] text-muted-foreground">
            当前生效：
            {HEADER_PRESETS.find((p) => p.id === effectivePreset)?.name ?? effectivePreset}
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {HEADER_PRESETS.map((preset) => {
            const active = prefs.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                data-header-preset={preset.id}
                onClick={() => selectPreset(preset.id)}
                className={`flex flex-col gap-1 rounded-xl border p-3 text-left transition-colors ${
                  active
                    ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)]"
                    : "border-border/80 bg-card/70 hover:border-foreground/25 hover:bg-accent/35"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">{preset.name}</span>
                  <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                    {active ? (
                      <Check className="size-2.5" style={{ color: "var(--live-accent)" }} />
                    ) : null}
                    {preset.badge}
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-muted-foreground">
                  {preset.description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* 2. Mobile View Switcher & Live Activity Pulse Mode */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2 rounded-xl border border-border/75 bg-muted/25 p-3">
          <div className="text-xs font-semibold text-foreground">移动端视图切换方式</div>
          <div className="flex flex-wrap gap-1.5">
            {MOBILE_VIEW_MODES.map((opt) => {
              const active = prefs.mobileViewMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updatePrefs((curr) => ({ ...curr, mobileViewMode: opt.id }))}
                  className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                      : "border-border/75 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border/75 bg-muted/25 p-3">
          <div className="text-xs font-semibold text-foreground">灵动运行态胶囊策略</div>
          <div className="flex flex-wrap gap-1.5">
            {LIVE_PULSE_MODES.map((opt) => {
              const active = prefs.livePulseMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => updatePrefs((curr) => ({ ...curr, livePulseMode: opt.id }))}
                  className={`h-7 rounded-lg border px-2.5 text-[11px] font-medium transition-colors ${
                    active
                      ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                      : "border-border/75 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 3. Individual Pluggable Header Widgets */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-foreground">
          顶栏组件开关（关闭后自动收进 ··· 菜单）
        </h3>
        <div className="divide-y divide-border/65 overflow-hidden rounded-xl border border-border/80 bg-card/70">
          {BUILTIN_HEADER_WIDGETS.map((widget) => {
            const checked = isWidgetVisible(widget.id);
            return (
              <label
                key={widget.id}
                className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-accent/30"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-foreground">{widget.label}</div>
                  <div className="text-[11px] text-muted-foreground">{widget.description}</div>
                </div>
                <Switch
                  checked={checked}
                  aria-label={widget.label}
                  onCheckedChange={(val) =>
                    updatePrefs((curr) => ({
                      ...curr,
                      widgets: { ...curr.widgets, [widget.id]: val }
                    }))
                  }
                />
              </label>
            );
          })}

          {customWidgets.map((widget) => {
            const checked = isCustomWidgetVisible(widget);
            return (
              <label
                key={widget.id}
                className="flex cursor-pointer items-center justify-between gap-3 px-3.5 py-2.5 transition-colors hover:bg-accent/30"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                    <Puzzle className="size-3" style={{ color: "var(--live-accent)" }} />
                    <span>{widget.label}</span>
                    <span className="rounded bg-muted px-1 py-0.5 font-mono text-[9px] text-muted-foreground">
                      第三方插件
                    </span>
                  </div>
                  {widget.description ? (
                    <div className="text-[11px] text-muted-foreground">{widget.description}</div>
                  ) : null}
                </div>
                <Switch
                  checked={checked}
                  aria-label={widget.label}
                  onCheckedChange={(val) =>
                    updatePrefs((curr) => ({
                      ...curr,
                      customWidgetVisibility: {
                        ...curr.customWidgetVisibility,
                        [widget.id]: val
                      }
                    }))
                  }
                />
              </label>
            );
          })}
        </div>
      </section>

      <div className="flex items-center justify-between gap-2 pt-1">
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 gap-1.5 text-xs"
          onClick={resetToThemeAuto}
        >
          <RotateCcw className="size-3.5" />
          恢复跟随主题默认
        </Button>
        {onDone ? (
          <Button type="button" size="sm" className="h-8 text-xs" onClick={onDone}>
            完成
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function HeaderCustomizerDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <SlidersHorizontal className="size-4" style={{ color: "var(--live-accent)" }} />
            <span>自定义顶栏形态与插槽组件</span>
          </DialogTitle>
          <DialogDescription className="text-xs">
            像切换主题一样按需定制顶栏：自由选择「一步平铺切换」或「极简聚焦」，逐项开关运行态胶囊、最近对话、终端进程、主题插件与第三方顶栏 Widget。
          </DialogDescription>
        </DialogHeader>
        <HeaderCustomizerPanel onDone={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}
