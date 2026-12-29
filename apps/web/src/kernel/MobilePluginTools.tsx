import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Shapes } from "lucide-react";
import type { OmniStatusbarItemSpec, OmniWorkbenchViewSpec } from "@codex-omni/plugin-sdk";
import { toast } from "sonner";
import { useTheme } from "@/context/theme-provider";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger
} from "@/components/ui/sheet";
import { useOmniKernel } from "./PluginHostProvider";
import { isSafeMode, RegionFaultBoundary, useRegionRevision } from "./region-slot";

export function MobilePluginTools({
  projectId,
  sessionId
}: {
  projectId: string | null;
  sessionId: string | null;
}) {
  const kernel = useOmniKernel();
  const { resolvedTheme } = useTheme();
  const safeMode = isSafeMode();
  useRegionRevision(safeMode ? null : kernel);
  const [open, setOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 768px)");
    const closeOnDesktop = () => {
      if (media.matches) setOpen(false);
    };
    media.addEventListener("change", closeOnDesktop);
    return () => media.removeEventListener("change", closeOnDesktop);
  }, []);
  if (!kernel || safeMode) return null;
  const views = kernel.regions.getSlotItems<OmniWorkbenchViewSpec>("views:workbench.right");
  const statuses = [
    ...kernel.regions.getSlotItems<OmniStatusbarItemSpec>("statusbar:left"),
    ...kernel.regions.getSlotItems<OmniStatusbarItemSpec>("statusbar:right")
  ];
  if (!views.length && !statuses.length) return null;
  const keyOf = (entry: { pluginId: string; id: string }) => `${entry.pluginId}:${entry.id}`;
  const selected = views.find((entry) => keyOf(entry) === selectedKey);
  const View = selected?.item.component;

  return (
    <Sheet
      open={open}
      onOpenChange={(value) => {
        setOpen(value);
        if (!value) setSelectedKey(null);
      }}
    >
      <SheetTrigger asChild>
        <button
          type="button"
          className="mobile-plugin-launcher md:hidden"
          aria-label="打开插件工具"
        >
          <Shapes className="size-5" />
          <span className="text-[10px]">插件</span>
        </button>
      </SheetTrigger>
      <SheetContent side="bottom" className="mobile-plugin-sheet gap-0 rounded-t-2xl">
        <SheetHeader className="shrink-0 pr-16">
          <SheetTitle>{selected?.item.title ?? "插件工具"}</SheetTitle>
          <SheetDescription className="sr-only">打开插件面板或使用快捷操作</SheetDescription>
        </SheetHeader>
        <div className="mobile-plugin-content min-h-0 overflow-y-auto overscroll-contain px-3">
          {selected && View ? (
            <>
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground"
                onClick={() => setSelectedKey(null)}
              >
                <ChevronLeft className="size-4" /> 返回插件列表
              </button>
              <RegionFaultBoundary
                key={keyOf(selected)}
                regionId="views:workbench.right"
                pluginId={selected.pluginId}
                fallback={<p className="p-4 text-sm">插件面板暂时无法显示，请重新启用插件。</p>}
                onFault={(pid, rid, error) => void kernel.reportPluginRenderFault(pid, rid, error)}
              >
                <View projectId={projectId} sessionId={sessionId} />
              </RegionFaultBoundary>
            </>
          ) : (
            <div className="flex flex-col gap-3 pb-3">
              {views.map((entry) => (
                <button
                  key={keyOf(entry)}
                  type="button"
                  className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 text-left text-sm font-medium"
                  onClick={() => setSelectedKey(keyOf(entry))}
                >
                  <span className="min-w-0 truncate">{entry.item.title}</span>
                  <ChevronRight className="size-4 shrink-0" />
                </button>
              ))}
              {statuses.length > 0 && <p className="text-xs text-muted-foreground">快捷操作</p>}
              {statuses.map((entry) => {
                const Status = entry.item.component;
                return (
                  <RegionFaultBoundary
                    key={keyOf(entry)}
                    regionId={`statusbar:${entry.item.alignment}`}
                    pluginId={entry.pluginId}
                    fallback={null}
                    onFault={(pid, rid, error) =>
                      void kernel.reportPluginRenderFault(pid, rid, error)
                    }
                  >
                    <div className="mobile-plugin-status rounded-xl border border-border bg-card px-3 text-sm">
                      {entry.item.command ? (
                        <button
                          type="button"
                          title={entry.item.tooltip}
                          onClick={() =>
                            void kernel
                              .executeCommand(entry.item.command!)
                              .catch((error) => toast.error(String(error)))
                          }
                        >
                          <Status isDark={resolvedTheme === "dark"} />
                        </button>
                      ) : (
                        <Status isDark={resolvedTheme === "dark"} />
                      )}
                    </div>
                  </RegionFaultBoundary>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
