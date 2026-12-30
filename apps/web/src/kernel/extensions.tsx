import { useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router";
import { toast } from "sonner";
import { type OmniMenuContributionSpec, type OmniWorkbenchViewSpec } from "@codex-omni/plugin-sdk";
import { MoreHorizontal, Puzzle, Shapes } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActiveNodeId } from "@/lib/node-scope";
import { nodeHomePath } from "@/lib/routes";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { useOmniKernel } from "./PluginHostProvider";
import { MobilePluginToolsContext } from "./MobilePluginTools";
import { OmniRegion, RegionFaultBoundary, useRegionRevision } from "./region-slot";
import { MenuIcon } from "./menu-icon";

export function HostRegion({
  name,
  children,
  data
}: {
  name: string;
  children: ReactNode;
  data?: Record<string, unknown>;
}) {
  return (
    <OmniRegion
      kernel={useOmniKernel()}
      regionId={name}
      fallback={children}
      componentProps={data}
    />
  );
}
export function ExtensionMenu({
  id,
  context,
  dropdown = false,
  groupLabel,
  children,
  standalone = false
}: {
  id: string;
  context: Record<string, unknown>;
  dropdown?: boolean;
  groupLabel?: string;
  children?: ReactNode;
  standalone?: boolean;
}) {
  const kernel = useOmniKernel();
  useRegionRevision(kernel);
  useSyncExternalStore(
    (cb) => kernel?.subscribe(cb) ?? (() => {}),
    () => kernel?.getRevision() ?? 0,
    () => 0
  );
  if (!kernel) return null;
  const items = new Map<string, { label: string; icon?: string | undefined }>();
  for (const p of kernel.listPlugins()) {
    if (
      !p.enabled ||
      !["registered", "active"].includes(p.state) ||
      !p.manifest.permissions.includes("ui:workbench")
    )
      continue;
    for (const m of p.manifest.contributes.menus[id] ?? []) {
      if (
        m.when &&
        !m.when
          .split("&&")
          .every((t) =>
            t.trim().startsWith("!") ? !context[t.trim().slice(1)] : Boolean(context[t.trim()])
          )
      )
        continue;
      items.set(m.command, {
        label:
          p.manifest.contributes.commands.find((c) => c.command === m.command)?.title ?? m.command
      });
    }
  }
  for (const { item } of kernel.regions.getSlotItems<OmniMenuContributionSpec>("menu:" + id))
    items.set(item.command, { label: item.label, icon: item.icon });
  if (!items.size && !children) return null;
  const content = (
    <>
      {groupLabel && (
        <>
          {!standalone && <DropdownMenuSeparator />}
          <DropdownMenuLabel className="flex items-center gap-2 text-xs text-muted-foreground">
            <Puzzle className="size-4" />
            {groupLabel}
          </DropdownMenuLabel>
        </>
      )}
      {children}
      {[...items].map(([command, { label, icon }]) => {
        const run = () =>
          void kernel.executeCommand(command, context).catch((e) => toast.error(String(e)));
        return dropdown ? (
          <DropdownMenuItem key={command} onSelect={run}>
            <MenuIcon name={icon} />
            {label}
          </DropdownMenuItem>
        ) : (
          <button
            key={command}
            type="button"
            className="mx-1 inline-flex w-fit items-center gap-2 rounded-md border border-border bg-background px-2 py-1 text-xs hover:bg-muted"
            onClick={run}
          >
            <MenuIcon name={icon} />
            {label}
          </button>
        );
      })}
    </>
  );
  if (!standalone) return content;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-11 shrink-0 rounded-full md:size-8"
          aria-label="更多操作"
          title="插件工具"
        >
          <MoreHorizontal className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52 rounded-xl">
        {content}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function HeaderPluginTools({
  projectId = "",
  sessionId = ""
}: {
  projectId?: string;
  sessionId?: string;
}) {
  const openTools = useContext(MobilePluginToolsContext);
  return (
    <ExtensionMenu
      dropdown
      id="header/more"
      context={{ projectId, sessionId }}
      groupLabel="插件工具"
      standalone={!sessionId}
    >
      {openTools && (
        <DropdownMenuItem className="min-h-11" onSelect={openTools}>
          <Shapes /> 插件面板与快捷操作
        </DropdownMenuItem>
      )}
    </ExtensionMenu>
  );
}

type Container = OmniWorkbenchViewSpec["container"];
export function ExtensionViews({
  container,
  projectId = null,
  sessionId = null
}: {
  container: Container;
  projectId?: string | null;
  sessionId?: string | null;
}) {
  const kernel = useOmniKernel();
  useRegionRevision(kernel);
  const location = useLocation(),
    navigate = useNavigate();
  const views = kernel?.regions.getSlotItems<OmniWorkbenchViewSpec>("views:" + container) ?? [];
  const page = container === "page.route";
  const home = nodeHomePath(useActiveNodeId());
  const pathFor = useCallback(
    (item: OmniWorkbenchViewSpec) =>
      (home === "/" ? "" : home) + "/extensions/" + (item.routePath ?? item.id).replace(/^\/+/, ""),
    [home]
  );
  const selected = views.find((v) => pathFor(v.item) === location.pathname);
  useEffect(() => {
    if (!kernel) return;
    const open = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      const view = kernel.regions
        .getSlotItems<OmniWorkbenchViewSpec>("views:" + container)
        .find((v) => v.id === id);
      if (!view) return;
      if (page) navigate(pathFor(view.item));
      else {
        const el = document.getElementById("extension-" + id);
        el?.setAttribute("open", "");
        el?.scrollIntoView?.({ block: "nearest" });
      }
    };
    window.addEventListener("omni:open-view", open);
    return () => window.removeEventListener("omni:open-view", open);
  }, [container, kernel, page, navigate, pathFor]);
  useEffect(() => {
    if (!kernel) return;
    for (const p of kernel.listPlugins())
      if (p.enabled)
        for (const v of p.manifest.contributes.views) {
          if (
            v.container === container &&
            (!page || pathFor(v as OmniWorkbenchViewSpec) === location.pathname)
          )
            void kernel.triggerActivationEvent("onView:" + v.id);
        }
  }, [kernel, container, location.pathname, page, pathFor, kernel?.getRevision()]);
  return (
    <>
      {views.map(({ id, pluginId, item }) => {
        const View = item.component;
        const content = (
          <RegionFaultBoundary
            regionId={"views:" + container}
            pluginId={pluginId}
            fallback={null}
            onFault={(pid, r, e) => void kernel?.reportPluginRenderFault(pid, r, e)}
          >
            <View projectId={projectId} sessionId={sessionId} />
          </RegionFaultBoundary>
        );
        if (page)
          return selected?.item === item ? (
            <section key={id} className="fixed inset-0 z-50 overflow-auto bg-background p-4">
              <button
                type="button"
                className="mb-3 rounded-md border px-3 py-1"
                onClick={() => navigate(home)}
              >
                返回工作台
              </button>
              {content}
            </section>
          ) : null;
        return (
          <details
            key={pluginId + id}
            id={"extension-" + id}
            className="my-2 rounded-lg border p-2 text-sm"
          >
            <summary className="cursor-pointer font-medium">{item.title}</summary>
            {content}
          </details>
        );
      })}
    </>
  );
}
