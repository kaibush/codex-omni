import { HostRegion } from "@/kernel/extensions";
import { useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, LayoutGrid } from "lucide-react";
import { Navigate, Route, Routes, useNavigate, useParams } from "react-router";
import { hubApi, setCsrf } from "@/lib/api";
import { useBrandIcon } from "@/lib/branding";
import { LOCAL_NODE_ID, NodeScopeProvider, isRemoteNodeId, normalizeNodeId } from "@/lib/node-scope";
import { RealtimeWsProvider } from "@/lib/realtime-ws";
import { hubPath } from "@/lib/routes";
import { syncVisoraUser } from "@/lib/visora";
import { Login } from "@/features/auth/Login";
import { HubControlCenter } from "@/features/hub/HubControlCenter";
import { HubProvider, useHub } from "@/features/hub/HubProvider";
import { NodeOnboardingDialog } from "@/features/hub/NodeOnboardingDialog";
import { Workspace } from "@/features/workspace/Workspace";
import { DesktopPage } from "@/features/workspace/DesktopPage";
import { SystemSettingsPage } from "@/features/workspace/SystemSettingsPage";
import { SystemUpdateDialog } from "@/features/workspace/SystemUpdateDialog";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { WorkspaceAmbientBackdrop } from "@/themes/WorkspaceAmbientBackdrop";
import { ThemeSwitchBanner } from "@/themes/ThemeSwitchBanner";
import { requestAppearanceResync } from "@/themes/appearance-sync";
import { PluginHostProvider } from "@/kernel/PluginHostProvider";
import { useTheme } from "@/context/theme-provider";
import { AppLoading } from "@/components/AppLoading";

function isAuthenticationError(error: unknown) {
  return (
    error instanceof Error &&
    ["Authentication required", "Session expired", "HTTP 401"].includes(error.message)
  );
}

function OfflineNodeBanner({ nodeId }: { nodeId: string }) {
  const navigate = useNavigate();
  const hub = useHub();
  if (!isRemoteNodeId(nodeId)) return null;
  const node = hub.getNode(nodeId);
  if (!node || (node.online && node.enabled)) return null;

  return (
    <div
      role="status"
      className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/35 bg-amber-500/12 px-4 py-2 text-xs text-amber-900 dark:text-amber-200"
    >
      <div className="flex min-w-0 items-center gap-2">
        <AlertTriangle className="size-4 shrink-0 text-amber-500" />
        <span className="truncate font-medium">
          {!node.enabled
            ? `客户端节点「${node.name}」已被禁用，暂时无法收发消息。`
            : `客户端节点「${node.name}」当前离线，正在等待客户端重新连接…`}
        </span>
      </div>
      <button
        type="button"
        onClick={() => navigate(hubPath())}
        className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-600/30 bg-background/70 px-2.5 py-0.5 text-[11px] font-medium hover:bg-background"
      >
        <LayoutGrid className="size-3" />
        返回主控总览台
      </button>
    </div>
  );
}

function NodeWorkspaceRoute({
  forcedNodeId,
  children
}: {
  forcedNodeId?: string;
  children: ReactNode;
}) {
  const { nodeId: paramNodeId } = useParams<{ nodeId?: string }>();
  const nodeId = normalizeNodeId(forcedNodeId ?? paramNodeId ?? LOCAL_NODE_ID);
  const isRemote = isRemoteNodeId(nodeId);
  const hub = useHub();
  const node = hub.getNode(nodeId);
  const isOffline = Boolean(isRemote && node && (!node.online || !node.enabled));
  const wsEnabled = !isRemote || !isOffline;

  const content = isOffline ? (
    <div className="flex h-full min-h-0 w-full flex-col">
      <OfflineNodeBanner nodeId={nodeId} />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  ) : (
    children
  );

  return (
    <NodeScopeProvider nodeId={nodeId} key={nodeId}>
      {isRemote ? (
        <RealtimeWsProvider key={nodeId} nodeId={nodeId} enabled={wsEnabled}>
          {content}
        </RealtimeWsProvider>
      ) : (
        content
      )}
    </NodeScopeProvider>
  );
}

function HomeEntryRoute() {
  const hub = useHub();
  if (hub.isMultiNode || !hub.localNodeEnabled) {
    return <HubControlCenter />;
  }
  return (
    <NodeWorkspaceRoute forcedNodeId={LOCAL_NODE_ID}>
      <Workspace />
    </NodeWorkspaceRoute>
  );
}

function HubGlobalOverlays() {
  const hub = useHub();
  return (
    <>
      <SystemUpdateDialog />
      <NodeOnboardingDialog open={hub.onboardingOpen} onOpenChange={hub.setOnboardingOpen} />
    </>
  );
}

export function App() {
  useBrandIcon();
  const { appearanceReady } = useTheme();
  const [nonce, setNonce] = useState(0);
  const session = useQuery({
    queryKey: ["auth", nonce],
    queryFn: async () => {
      try {
        const result = await hubApi<{
          csrfToken: string;
          user?: { id: string; username: string };
        }>("/api/auth/session");
        setCsrf(result.csrfToken);
        requestAppearanceResync();
        if (result.user?.id) {
          syncVisoraUser({ id: result.user.id, name: result.user.username });
        }
        return result;
      } catch (error) {
        if (isAuthenticationError(error)) {
          syncVisoraUser(null);
        }
        throw error;
      }
    },
    retry: (failureCount, error) => !isAuthenticationError(error) && failureCount < 2
  });
  if (session.isLoading || !appearanceReady) return <AppLoading />;
  if (session.isError && isAuthenticationError(session.error))
    return <Login onLogin={() => setNonce((x) => x + 1)} />;
  if (!session.data)
    return (
      <div className="grid min-h-svh place-items-center text-sm text-muted-foreground">
        <div className="space-y-3 text-center">
          <p>暂时无法连接服务器，请检查网络后重试。</p>
          <button className="h-8 rounded-lg border px-3" onClick={() => void session.refetch()}>
            重新连接
          </button>
        </div>
      </div>
    );
  return (
    <HubProvider>
      <RealtimeWsProvider nodeId={LOCAL_NODE_ID}>
        <PluginHostProvider key={session.data.user?.id} userId={session.data.user?.id}>
          <HostRegion name="app.shell">
            <HostRegion name="shell.backdrop">
              <WorkspaceAmbientBackdrop />
            </HostRegion>
            <ThemeSwitchBanner />
            <RouteErrorBoundary>
              <Routes>
                <Route path="/" element={<HomeEntryRoute />} />
                <Route path="/hub" element={<HubControlCenter />} />

                {/* Node-scoped routes */}
                <Route
                  path="/nodes/:nodeId"
                  element={
                    <NodeWorkspaceRoute>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/nodes/:nodeId/extensions/*"
                  element={
                    <NodeWorkspaceRoute>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/nodes/:nodeId/desktop"
                  element={
                    <NodeWorkspaceRoute>
                      <DesktopPage />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/nodes/:nodeId/projects/:projectId"
                  element={
                    <NodeWorkspaceRoute>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/nodes/:nodeId/projects/:projectId/sessions/:sessionId"
                  element={
                    <NodeWorkspaceRoute>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/nodes/:nodeId/settings"
                  element={<Navigate to="system-info" replace />}
                />
                <Route
                  path="/nodes/:nodeId/settings/:section"
                  element={
                    <HostRegion name="settings.page">
                      <SystemSettingsPage />
                    </HostRegion>
                  }
                />

                {/* Legacy local routes */}
                <Route
                  path="/extensions/*"
                  element={
                    <NodeWorkspaceRoute forcedNodeId={LOCAL_NODE_ID}>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/desktop"
                  element={
                    <NodeWorkspaceRoute forcedNodeId={LOCAL_NODE_ID}>
                      <DesktopPage />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/projects/:projectId"
                  element={
                    <NodeWorkspaceRoute forcedNodeId={LOCAL_NODE_ID}>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route
                  path="/projects/:projectId/sessions/:sessionId"
                  element={
                    <NodeWorkspaceRoute forcedNodeId={LOCAL_NODE_ID}>
                      <Workspace />
                    </NodeWorkspaceRoute>
                  }
                />
                <Route path="/settings" element={<Navigate to="/settings/system-info" replace />} />
                <Route
                  path="/settings/:section"
                  element={
                    <HostRegion name="settings.page">
                      <SystemSettingsPage />
                    </HostRegion>
                  }
                />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </RouteErrorBoundary>
            <HostRegion name="shell.overlays">
              <HubGlobalOverlays />
            </HostRegion>
          </HostRegion>
        </PluginHostProvider>
      </RealtimeWsProvider>
    </HubProvider>
  );
}
