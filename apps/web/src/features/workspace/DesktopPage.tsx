import { lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, LoaderCircle, Monitor } from "lucide-react";
import { useNavigate } from "react-router";
import { ThemeSwitch } from "@/components/theme-switch";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useRealtimeWsConnected } from "@/lib/realtime-ws";
import { joinDocumentTitle, useDocumentTitle } from "@/lib/document-title";
import { workspacePath } from "@/lib/routes";
import { HostResourceStatus } from "./HostResourceStatus";
import type { WorkspaceSettings } from "./SettingsDialog";
import type { RuntimeInfo } from "@/types";

const DesktopPanel = lazy(() =>
  import("./DesktopPanel").then((module) => ({ default: module.DesktopPanel }))
);

export function DesktopPage() {
  const navigate = useNavigate();
  useDocumentTitle(joinDocumentTitle(["虚拟桌面"]));
  const settingsQuery = useQuery({
    queryKey: ["settings"],
    queryFn: () => api<WorkspaceSettings>("/api/settings")
  });
  const wsConnected = useRealtimeWsConnected();
  const runtimeQuery = useQuery({
    queryKey: ["runtime"],
    queryFn: () => api<RuntimeInfo>("/api/runtime"),
    refetchInterval: wsConnected ? false : 30_000
  });

  return (
    <div className="workspace-shell flex h-full min-h-0 flex-col overflow-hidden bg-background text-foreground">
      <header className="workspace-header flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border/55 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-8 rounded-full px-2.5 text-xs"
            onClick={() => navigate(workspacePath())}
          >
            <ArrowLeft className="size-4" />
            <span className="hidden sm:inline">返回工作台</span>
          </Button>
          <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-xs font-semibold tracking-tight text-foreground">
            <Monitor className="size-4 shrink-0" />
            <span className="truncate">轻量虚拟桌面</span>
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <HostResourceStatus
            host={runtimeQuery.data?.host}
            className="hidden h-7 rounded-full border border-border/70 bg-muted/45 px-2.5 sm:inline-flex"
          />
          <ThemeSwitch />
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-hidden">
        <Suspense
          fallback={
            <div className="grid h-full place-items-center text-sm text-muted-foreground">
              <span className="flex items-center gap-2">
                <LoaderCircle className="size-4 animate-spin" /> 正在加载虚拟桌面
              </span>
            </div>
          }
        >
          <DesktopPanel defaultResolution={settingsQuery.data?.desktopResolution} />
        </Suspense>
      </div>
    </div>
  );
}
