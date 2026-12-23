import { useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeftRight,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  X
} from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { useLayoutPreferences } from "./layout-config";
import { LayoutCustomizerPanel } from "./LayoutCustomizerPanel";
import { getUiThemeMeta } from "./registry";

/**
 * Non-blocking Floating Live Layout Inspector:
 * Floats cleanly in the left or right corner with ZERO dark backdrop overlay,
 * allowing users to watch the REAL Sidebar, Header, Chat, and Right Workbench
 * morph in real time with every single click.
 */
export function LiveLayoutInspector({
  open,
  onClose,
  onOpenStudioTab
}: {
  open: boolean;
  onClose: () => void;
  onOpenStudioTab?: (tab: "themes" | "header" | "plugins") => void;
}) {
  const { uiTheme } = useTheme();
  const { hasCustomOverrides, reset } = useLayoutPreferences();
  const [dockSide, setDockSide] = useState<"left" | "right">("left");
  const [minimized, setMinimized] = useState(false);

  if (!open || typeof document === "undefined") return null;
  const meta = getUiThemeMeta(uiTheme);

  const content = (
    <aside
      aria-label="无遮挡实时布局调节器"
      className={`fixed z-50 flex flex-col overflow-hidden rounded-2xl border border-border bg-popover text-popover-foreground shadow-[0_24px_64px_-16px_rgba(0,0,0,0.35)] transition-all duration-200 ${
        dockSide === "left" ? "left-3 sm:left-4" : "right-3 sm:right-4"
      } ${
        minimized
          ? "bottom-4 w-auto"
          : "bottom-3 max-h-[min(82dvh,42rem)] w-[min(23rem,calc(100vw-1.5rem))] sm:bottom-4"
      }`}
    >
      {/* Inspector Header Bar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-card px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <LayoutGrid className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
          <span className="truncate text-xs font-semibold text-foreground">实时布局调节</span>
          {!minimized ? (
            <span className="hidden truncate rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground sm:inline">
              {meta.name}
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {hasCustomOverrides && !minimized ? (
            <button
              type="button"
              onClick={reset}
              title="全部恢复跟随主题推荐"
              aria-label="重置为跟随主题"
              className="grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <RotateCcw className="size-3.5" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setDockSide((s) => (s === "left" ? "right" : "left"))}
            title={dockSide === "left" ? "移到右侧（避免遮挡左侧栏）" : "移到左侧（避免遮挡右侧工作台）"}
            aria-label="切换浮窗停靠左右侧"
            className="inline-flex h-6 items-center gap-1 rounded-md px-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeftRight className="size-3" />
            <span className="hidden sm:inline">{dockSide === "left" ? "移右" : "移左"}</span>
          </button>
          <button
            type="button"
            onClick={() => setMinimized((v) => !v)}
            title={minimized ? "展开调节面板" : "暂时收起看完整画面"}
            aria-label={minimized ? "展开布局调节" : "收起布局调节"}
            className="grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            {minimized ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="关闭实时布局调节"
            aria-label="关闭实时布局调节"
            className="grid size-6 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        </div>
      </div>

      {/* Live Controls Body (Scrollable, zero fake wireframe — user watches the REAL workspace live!) */}
      {!minimized ? (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-3">
            <LayoutCustomizerPanel
              liveFloating
              onOpenHeaderTab={
                onOpenStudioTab
                  ? () => {
                      onClose();
                      onOpenStudioTab("header");
                    }
                  : undefined
              }
            />
          </div>
          {onOpenStudioTab ? (
            <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/80 bg-card/85 px-3 py-2 text-[11px]">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenStudioTab("themes");
                }}
                className="inline-flex items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                <Palette className="size-3" />
                <span>切换主题</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenStudioTab("header");
                }}
                className="inline-flex items-center gap-1 font-medium text-[var(--live-accent)] hover:underline"
              >
                <SlidersHorizontal className="size-3" />
                <span>顶栏组件开关 →</span>
              </button>
            </div>
          ) : null}
        </>
      ) : null}
    </aside>
  );

  return createPortal(content, document.body);
}
