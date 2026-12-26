import { useEffect, useState } from "react";
import { Moon, Palette, Puzzle, Sun } from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { ExternalStudioBridgeCard } from "@/themes/ExternalStudioBridgeCard";
import { ThemeGallery } from "@/themes/ThemeGallery";
import { getUiThemeMeta } from "@/themes/registry";

export type AppearanceStudioTab = "themes" | "layout" | "header" | "plugins";

const OPEN_STUDIO_EVENT = "omni:open-theme-studio";

/**
 * Programmatically opens the slim host Theme & Plugin Switcher Dialog.
 * Deep visual layout, header & 26-shader authoring lives in standalone Codex Omni Studio.
 */
export function requestOpenThemeStudio(tab: AppearanceStudioTab = "themes"): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_STUDIO_EVENT, { detail: { tab } }));
}

export function ThemeSwitch() {
  const { resolvedTheme, uiTheme, allUiThemes } = useTheme();
  const [open, setOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<"themes" | "studio">("themes");
  const currentMeta = getUiThemeMeta(uiTheme);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: AppearanceStudioTab }>).detail;
      setOpen(false);
      setStudioTab(detail?.tab === "themes" || !detail?.tab ? "themes" : "studio");
      setStudioOpen(true);
    };
    window.addEventListener(OPEN_STUDIO_EVENT, handler);
    return () => window.removeEventListener(OPEN_STUDIO_EVENT, handler);
  }, []);

  const openDialogTo = (tab: AppearanceStudioTab = "themes") => {
    setOpen(false);
    setStudioTab(tab === "themes" ? "themes" : "studio");
    setStudioOpen(true);
  };

  return (
    <>
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative scale-95 rounded-full"
            title={`主题外观：${currentMeta.name}（${resolvedTheme === "dark" ? "深色" : "浅色"}）`}
            aria-label="切换主题"
          >
            {uiTheme === "studio" ? (
              <>
                <Sun className="size-[1.15rem] scale-100 rotate-0 transition-all dark:scale-0 dark:-rotate-90" />
                <Moon className="absolute size-[1.15rem] scale-0 rotate-90 transition-all dark:scale-100 dark:rotate-0" />
              </>
            ) : (
              <Palette className="size-[1.1rem]" style={{ color: "var(--live-accent)" }} />
            )}
            {uiTheme !== "studio" ? (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 size-1.5 rounded-full"
                style={{ backgroundColor: "var(--live-accent)" }}
              />
            ) : null}
            <span className="sr-only">切换主题</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="flex max-h-[80dvh] w-[min(23.5rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-2xl border-border/85 bg-popover p-0 shadow-2xl"
        >
          <ThemeGallery compact onOpenStudio={(tab) => openDialogTo(tab ?? "themes")} />
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={studioOpen} onOpenChange={setStudioOpen}>
        <DialogContent size="wide" className="max-w-4xl rounded-2xl">
          <DialogHeader className="pr-7 text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Palette className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
              <span>主题切换与独立工坊</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              宿主仅保留轻量主题渲染引擎；全套布局、顶栏组件、26 动效与 3D 主题创作请使用独立 Codex Omni Studio 并通过 .omni-pkg 热导入。
            </DialogDescription>
          </DialogHeader>

          <div
            role="tablist"
            aria-label="主题切换功能页签"
            className="flex flex-wrap items-center gap-1.5 border-b border-border/75 pb-3"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === "themes"}
              onClick={() => setStudioTab("themes")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                studioTab === "themes"
                  ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                  : "border-border/75 bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              <Palette className="size-3.5" />
              <span>已载入主题 ({allUiThemes.length})</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={studioTab === "studio"}
              onClick={() => setStudioTab("studio")}
              className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                studioTab === "studio"
                  ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                  : "border-border/75 bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              <Puzzle className="size-3.5" />
              <span>独立创作工坊与插件中心</span>
            </button>
          </div>

          {studioTab === "themes" ? (
            <ThemeGallery />
          ) : (
            <ExternalStudioBridgeCard onNavigate={() => setStudioOpen(false)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
