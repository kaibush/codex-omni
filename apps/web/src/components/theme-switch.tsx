import { useEffect, useState } from "react";
import { LayoutGrid, Moon, Palette, Puzzle, SlidersHorizontal, Sun } from "lucide-react";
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
import { HeaderCustomizerPanel } from "@/themes/HeaderCustomizerDialog";
import { LayoutCustomizerPanel } from "@/themes/LayoutCustomizerPanel";
import { LiveLayoutInspector } from "@/themes/LiveLayoutInspector";
import { ThemeGallery } from "@/themes/ThemeGallery";
import { ExternalStudioBridgeCard } from "@/themes/ExternalStudioBridgeCard";
import { getUiThemeMeta } from "@/themes/registry";

export type AppearanceStudioTab = "themes" | "layout" | "header" | "plugins";

const OPEN_STUDIO_EVENT = "omni:open-theme-studio";

/**
 * Programmatically opens the unified Appearance Studio Dialog
 * (Themes / Top-Bar Customizer / Third-Party Plugins) from anywhere.
 */
export function requestOpenThemeStudio(tab: AppearanceStudioTab = "themes"): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(OPEN_STUDIO_EVENT, { detail: { tab } }));
}

export function ThemeSwitch() {
  const { resolvedTheme, uiTheme, allUiThemes } = useTheme();
  const [open, setOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [liveInspectorOpen, setLiveInspectorOpen] = useState(false);
  const [studioTab, setStudioTab] = useState<AppearanceStudioTab>("themes");
  const currentMeta = getUiThemeMeta(uiTheme);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ tab?: AppearanceStudioTab }>).detail;
      setOpen(false);
      if (detail?.tab === "layout") {
        setStudioOpen(false);
        setLiveInspectorOpen(true);
        return;
      }
      setLiveInspectorOpen(false);
      setStudioTab(detail?.tab ?? "themes");
      setStudioOpen(true);
    };
    window.addEventListener(OPEN_STUDIO_EVENT, handler);
    return () => window.removeEventListener(OPEN_STUDIO_EVENT, handler);
  }, []);

  const openStudioTo = (tab: AppearanceStudioTab) => {
    setOpen(false);
    if (tab === "layout") {
      setStudioOpen(false);
      setLiveInspectorOpen(true);
      return;
    }
    setLiveInspectorOpen(false);
    setStudioTab(tab);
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
            title={`外观与顶栏：${currentMeta.name}（${resolvedTheme === "dark" ? "深色" : "浅色"}）`}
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
          <ThemeGallery
            compact
            onOpenStudio={(tab) => openStudioTo(tab ?? "themes")}
          />
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={studioOpen} onOpenChange={setStudioOpen}>
        <DialogContent size="wide" className="max-w-5xl rounded-2xl">
          <DialogHeader className="pr-7 text-left">
            <DialogTitle className="flex items-center gap-2 text-base">
              <Palette className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
              <span>外观与布局工坊</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              统一控制 30+ 套主题、侧栏/顶栏/右侧工作台/对话区布局样式与第三方 JSON 插件，实时生效并自动持久化。
            </DialogDescription>
          </DialogHeader>

          {/* Unified Studio Navigation Tabs: Themes | Layout & Workbench | Top Bar | Plugins */}
          <div
            role="tablist"
            aria-label="外观工坊功能页签"
            className="flex flex-wrap items-center gap-1.5 border-b border-border/75 pb-3"
          >
            {(
              [
                { id: "themes", label: `主题风格 (${allUiThemes.length})`, icon: Palette },
                { id: "layout", label: "布局与工作台", icon: LayoutGrid },
                { id: "header", label: "自定义顶栏", icon: SlidersHorizontal },
                { id: "plugins", label: "第三方插件", icon: Puzzle }
              ] as const
            ).map((tab) => {
              const active = studioTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setStudioTab(tab.id)}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors ${
                    active
                      ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                      : "border-border/75 bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Icon className="size-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {studioTab === "themes" ? (
            <ThemeGallery />
          ) : studioTab === "layout" ? (
            <LayoutCustomizerPanel
              onOpenHeaderTab={() => setStudioTab("header")}
              onOpenLiveInspector={() => {
                setStudioOpen(false);
                setLiveInspectorOpen(true);
              }}
            />
          ) : studioTab === "header" ? (
            <HeaderCustomizerPanel onDone={() => setStudioOpen(false)} />
          ) : (
            <div className="space-y-4">
              <ExternalStudioBridgeCard onNavigate={() => setStudioOpen(false)} />
            </div>
          )}
        </DialogContent>
      </Dialog>

      <LiveLayoutInspector
        open={liveInspectorOpen}
        onClose={() => setLiveInspectorOpen(false)}
        onOpenStudioTab={(tab) => {
          setLiveInspectorOpen(false);
          setStudioTab(tab);
          setStudioOpen(true);
        }}
      />
    </>
  );
}
