import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { hubApi } from "@/lib/api";
import { LOCAL_NODE_ID, useActiveNodeId } from "@/lib/node-scope";
import type { HubNodesResponse, HubNodeSummary, HubStatus } from "./types";

const DEFAULT_LOCAL_NODE: HubNodeSummary = {
  id: LOCAL_NODE_ID,
  name: "本地工作台",
  isLocal: true,
  online: true,
  enabled: true,
  tags: [],
  color: null,
  icon: null,
  platform: null,
  arch: null,
  agentVersion: null,
  capabilities: { codex: true, claude: true, desktop: true, serverPlugins: true },
  telemetry: null,
  lastConnectedAt: null,
  lastSeenAt: null,
  lastIp: null,
  sortOrder: 0,
  createdAt: 0,
  updatedAt: 0
};

const STANDALONE_STATUS: HubStatus = {
  hubEnabled: false,
  localNodeEnabled: true,
  mode: "standalone",
  onlineNodes: 1,
  totalNodes: 1,
  remoteNodes: 0
};

function isValidHubStatus(value: unknown): value is HubStatus {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<HubStatus>;
  return (
    typeof candidate.hubEnabled === "boolean" &&
    typeof candidate.localNodeEnabled === "boolean" &&
    (candidate.mode === "standalone" || candidate.mode === "hub")
  );
}

function isValidHubNodesResponse(value: unknown): value is HubNodesResponse {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<HubNodesResponse>;
  return Array.isArray(candidate.nodes);
}

export interface HubContextValue {
  status: HubStatus;
  nodes: HubNodeSummary[];
  hubEnabled: boolean;
  localNodeEnabled: boolean;
  isMultiNode: boolean;
  activeNode: HubNodeSummary | null;
  getNode: (nodeId: string) => HubNodeSummary | undefined;
  refetch: () => Promise<void>;
  isLoading: boolean;
  onboardingOpen: boolean;
  setOnboardingOpen: (open: boolean) => void;
}

const defaultHubContext: HubContextValue = {
  status: STANDALONE_STATUS,
  nodes: [DEFAULT_LOCAL_NODE],
  hubEnabled: false,
  localNodeEnabled: true,
  isMultiNode: false,
  activeNode: DEFAULT_LOCAL_NODE,
  getNode: (nodeId) => (nodeId === LOCAL_NODE_ID ? DEFAULT_LOCAL_NODE : undefined),
  refetch: async () => {},
  isLoading: false,
  onboardingOpen: false,
  setOnboardingOpen: () => {}
};

const HubContext = createContext<HubContextValue>(defaultHubContext);

export const HUB_STATUS_QUERY_KEY = ["hub", "status"] as const;
export const HUB_NODES_QUERY_KEY = ["hub", "nodes"] as const;

export function HubProvider({
  enabled = true,
  children
}: {
  enabled?: boolean;
  children: ReactNode;
}) {
  const queryClient = useQueryClient();
  const [onboardingOpen, setOnboardingOpen] = useState(false);

  const statusQuery = useQuery({
    queryKey: HUB_STATUS_QUERY_KEY,
    enabled,
    staleTime: 10_000,
    retry: false,
    queryFn: async (): Promise<HubStatus> => {
      try {
        const data = await hubApi<unknown>("/api/hub/status");
        return isValidHubStatus(data) ? data : STANDALONE_STATUS;
      } catch {
        return STANDALONE_STATUS;
      }
    }
  });

  const status = statusQuery.data ?? STANDALONE_STATUS;
  const hubEnabled = status.hubEnabled;

  const nodesQuery = useQuery({
    queryKey: HUB_NODES_QUERY_KEY,
    enabled: enabled && hubEnabled,
    staleTime: 5_000,
    retry: false,
    refetchInterval: hubEnabled ? 15_000 : false,
    queryFn: async (): Promise<HubNodesResponse> => {
      try {
        const data = await hubApi<unknown>("/api/hub/nodes");
        if (isValidHubNodesResponse(data)) return data;
        return { nodes: [DEFAULT_LOCAL_NODE], localNodeEnabled: status.localNodeEnabled };
      } catch {
        return { nodes: [DEFAULT_LOCAL_NODE], localNodeEnabled: status.localNodeEnabled };
      }
    }
  });

  const applyNodesSnapshot = useCallback(
    (nextNodes: HubNodeSummary[]) => {
      queryClient.setQueryData<HubNodesResponse>(HUB_NODES_QUERY_KEY, (prev) => ({
        nodes: nextNodes,
        localNodeEnabled: prev?.localNodeEnabled ?? status.localNodeEnabled
      }));
      const onlineNodes = nextNodes.filter((n) => n.online && n.enabled).length;
      const remoteNodes = nextNodes.filter((n) => !n.isLocal).length;
      queryClient.setQueryData<HubStatus>(HUB_STATUS_QUERY_KEY, (prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          onlineNodes,
          totalNodes: nextNodes.length,
          remoteNodes,
          mode: remoteNodes > 0 || !prev.localNodeEnabled ? "hub" : prev.mode
        };
      });
    },
    [queryClient, status.localNodeEnabled]
  );

  // Listen for hub.nodes.changed forwarded by the Hub RealtimeWsProvider.
  useEffect(() => {
    if (!enabled) return;
    const onHubNodesChanged = (event: Event) => {
      const detail = (event as CustomEvent<HubNodeSummary[]>).detail;
      if (Array.isArray(detail)) {
        applyNodesSnapshot(detail);
      }
    };
    window.addEventListener("omni:hub-nodes-changed", onHubNodesChanged);
    return () => window.removeEventListener("omni:hub-nodes-changed", onHubNodesChanged);
  }, [enabled, applyNodesSnapshot]);

  const nodes = useMemo(() => {
    if (!hubEnabled) return [DEFAULT_LOCAL_NODE];
    const list = nodesQuery.data?.nodes;
    if (list && list.length > 0) {
      return [...list].sort((a, b) => {
        if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
        if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    }
    return status.localNodeEnabled ? [DEFAULT_LOCAL_NODE] : [];
  }, [hubEnabled, nodesQuery.data?.nodes, status.localNodeEnabled]);

  const localNodeEnabled = nodesQuery.data?.localNodeEnabled ?? status.localNodeEnabled;
  const isMultiNode =
    hubEnabled && (status.mode === "hub" || nodes.length > 1 || !localNodeEnabled);

  const refetch = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: HUB_STATUS_QUERY_KEY }),
      queryClient.invalidateQueries({ queryKey: HUB_NODES_QUERY_KEY })
    ]);
  }, [queryClient]);

  const getNode = useCallback(
    (nodeId: string) => nodes.find((node) => node.id === nodeId),
    [nodes]
  );

  const value = useMemo<HubContextValue>(
    () => ({
      status,
      nodes,
      hubEnabled,
      localNodeEnabled,
      isMultiNode,
      activeNode: null,
      getNode,
      refetch,
      isLoading: statusQuery.isLoading,
      onboardingOpen,
      setOnboardingOpen
    }),
    [
      status,
      nodes,
      hubEnabled,
      localNodeEnabled,
      isMultiNode,
      getNode,
      refetch,
      statusQuery.isLoading,
      onboardingOpen
    ]
  );

  return <HubContext.Provider value={value}>{children}</HubContext.Provider>;
}

export function useHub(): HubContextValue {
  const ctx = useContext(HubContext);
  const activeNodeId = useActiveNodeId();
  const activeNode = useMemo(
    () => ctx.nodes.find((node) => node.id === activeNodeId) ?? null,
    [ctx.nodes, activeNodeId]
  );
  return useMemo(
    () => ({
      ...ctx,
      activeNode
    }),
    [ctx, activeNode]
  );
}

export function nodeEntryPath(nodeId: string, isMultiNode: boolean): string {
  if (!isMultiNode && nodeId === LOCAL_NODE_ID) return "/";
  return `/nodes/${encodeURIComponent(nodeId)}`;
}
