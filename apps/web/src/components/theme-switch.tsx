import { useEffect, useState } from "react";
import { Moon, Palette, Sun } from "lucide-react";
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
import { ThemeGallery } from "@/themes/ThemeGallery";
import { getUiThemeMeta } from "@/themes/registry";

const OPEN_STUDIO_EVENT = "omni:open-theme-studio";

/**
 * Programmatically opens the full 30+ Theme & Third-Party Plugin Studio Dialog
 * from anywhere (e.g. mobile overflow menu or command palette).
 */
export function requestOpenThemeStudio(openPluginCreator = false): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(OPEN_STUDIO_EVENT, { detail: { openPluginCreator } })
  );
}

export function ThemeSwitch() {
  const { resolvedTheme, uiTheme, allUiThemes } = useTheme();
  const [open, setOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [initialPluginCreator, setInitialPluginCreator] = useState(false);
  const currentMeta = getUiThemeMeta(uiTheme);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ openPluginCreator?: boolean }>).detail;
      setOpen(false);
      setInitialPluginCreator(Boolean(detail?.openPluginCreator));
      setStudioOpen(true);
    };
    window.addEventListener(OPEN_STUDIO_EVENT, handler);
    return () => window.removeEventListener(OPEN_STUDIO_EVENT, handler);
  }, []);

  return (
    <>
      <DropdownMenu modal={false} open={open} onOpenChange={setOpen}>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="relative scale-95 rounded-full"
            title={`主题风格：${currentMeta.name}（${resolvedTheme === "dark" ? "深色" : "浅色"}）`}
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
          className="max-h-[80dvh] w-[min(23.5rem,calc(100vw-1rem))] overflow-y-auto rounded-2xl border-border/85 bg-popover p-2.5 shadow-2xl"
        >
          <ThemeGallery
            compact
            onOpenStudio={(openPlugin) => {
              setOpen(false);
              setInitialPluginCreator(Boolean(openPlugin));
              setStudioOpen(true);
            }}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog
        open={studioOpen}
        onOpenChange={(next) => {
          setStudioOpen(next);
          if (!next) setInitialPluginCreator(false);
        }}
      >
        <DialogContent size="wide" className="max-w-5xl rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Palette className="size-4" style={{ color: "var(--live-accent)" }} />
              <span>Codex Omni 主题工坊（{allUiThemes.length} 套主题 · 支持第三方插件）</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              支持 6 种结构布局（左栏 / 零侧栏 Dock / 顶栏 / 右栏镜像 / 无框聚焦 / 指令双栏）、12 种定制首页、6 种对话形态与 17 种 60fps 实时画布，支持导出与导入第三方 JSON 插件。
            </DialogDescription>
          </DialogHeader>
          <ThemeGallery defaultPluginStudioOpen={initialPluginCreator} />
        </DialogContent>
      </Dialog>
    </>
  );
}
