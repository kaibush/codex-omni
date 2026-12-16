import { Check, Puzzle, RotateCcw, SlidersHorizontal } from "lucide-react";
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

export function HeaderCustomizerDialog({
  open,
  onOpenChange
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { uiTheme } = useTheme();
  const {
    prefs,
    effectivePreset,
    isWidgetVisible,
    isCustomWidgetVisible,
    customWidgets,
    updatePrefs,
    resetToThemeAuto
  } = useResolvedHeaderConfig(uiTheme);

  const selectPreset = (preset: HeaderPresetId) => {
    updatePrefs((curr) => ({
      ...curr,
      preset,
      // Reset per-widget overrides when switching presets so the preset takes effect cleanly
      widgets: {}
    }));
  };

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

        <div className="space-y-5">
          {/* 1. Header Layout Presets */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-foreground">顶栏预设形态</h3>
              <span className="font-mono text-[10.5px] text-muted-foreground">
                当前生效：{HEADER_PRESETS.find((p) => p.id === effectivePreset)?.name ?? effectivePreset}
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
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
                        {active ? <Check className="size-2.5" style={{ color: "var(--live-accent)" }} /> : null}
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
                      onClick={() =>
                        updatePrefs((curr) => ({ ...curr, mobileViewMode: opt.id }))
                      }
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
                      onClick={() =>
                        updatePrefs((curr) => ({ ...curr, livePulseMode: opt.id }))
                      }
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
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-foreground">顶栏组件开关（关闭后自动收进 ··· 菜单）</h3>
            </div>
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
            <Button type="button" size="sm" className="h-8 text-xs" onClick={() => onOpenChange(false)}>
              完成
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
