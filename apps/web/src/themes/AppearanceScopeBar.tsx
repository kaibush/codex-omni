import { Globe, Layers, Share2 } from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { useAppearanceScope } from "./appearance-sync";
import {
  promoteThemeHeaderToGlobal,
  useResolvedHeaderConfig
} from "./header-config";
import {
  promoteThemeLayoutToGlobal,
  useLayoutPreferences
} from "./layout-config";
import { getUiThemeMeta } from "./registry";

/**
 * Unified Scope Switcher for Layout, Workbench, Wallpaper/Animations & Header fine-tuning:
 * - "per-theme" (default): saves overrides per theme so switching themes never bleeds tweaks.
 * - "global": locks one shared override profile across all themes.
 */
export function AppearanceScopeBar({ compact = false }: { compact?: boolean }) {
  const { uiTheme } = useTheme();
  const { scope, setScope } = useAppearanceScope();
  const { hasCustomOverrides: hasLayoutCustom, customizedThemeCount } =
    useLayoutPreferences(uiTheme);
  const { hasCustomOverrides: hasHeaderCustom } = useResolvedHeaderConfig(uiTheme);
  const meta = getUiThemeMeta(uiTheme);
  const currentHasCustom = hasLayoutCustom || hasHeaderCustom;

  const handlePromoteAllToGlobal = () => {
    promoteThemeLayoutToGlobal(uiTheme);
    promoteThemeHeaderToGlobal(uiTheme);
  };

  return (
    <div
      className={`rounded-xl border border-border/80 bg-muted/30 ${
        compact ? "p-2.5" : "p-3"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label="微调作用域"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-border/75 bg-card p-1"
        >
          <button
            type="button"
            role="radio"
            aria-checked={scope === "per-theme"}
            onClick={() => setScope("per-theme")}
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              scope === "per-theme"
                ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)] shadow-2xs"
                : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            <Layers className="size-3" />
            <span>仅当前主题（{meta.name}）</span>
            {scope === "per-theme" && currentHasCustom ? (
              <span
                className="size-1.5 rounded-full"
                style={{ backgroundColor: "var(--live-accent)" }}
              />
            ) : null}
          </button>
          <button
            type="button"
            role="radio"
            aria-checked={scope === "global"}
            onClick={() => setScope("global")}
            className={`inline-flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
              scope === "global"
                ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)] shadow-2xs"
                : "border-transparent text-muted-foreground hover:bg-muted/60 hover:text-foreground"
            }`}
          >
            <Globe className="size-3" />
            <span>全局锁定（全部主题）</span>
          </button>
        </div>

        {scope === "per-theme" && currentHasCustom ? (
          <button
            type="button"
            onClick={handlePromoteAllToGlobal}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-card px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-[var(--live-accent)] hover:text-foreground"
            title="把当前主题的布局、壁纸、动效与顶栏微调复制到全局锁定档案"
          >
            <Share2 className="size-3" />
            <span>应用到全局</span>
          </button>
        ) : null}
      </div>

      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">
        {scope === "per-theme" ? (
          <>
            当前修改仅保存给「<strong className="font-medium text-foreground">{meta.name}</strong>
            」，切换到其他主题不会串味，切回时自动恢复
            {customizedThemeCount > 0 ? `（已有 ${customizedThemeCount} 套主题含独立微调）` : ""}。
          </>
        ) : (
          <>
            当前处于<strong className="font-medium text-foreground">全局锁定</strong>
            模式：以下布局、区域背景、壁纸/动效与顶栏微调会跨所有主题持续生效；随时可切回「仅当前主题」恢复各自独立微调。
          </>
        )}
      </p>
    </div>
  );
}
