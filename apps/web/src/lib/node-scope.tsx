import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode
} from "react";
import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";

export const LOCAL_NODE_ID = "local";

const HUB_GLOBAL_API_RE = /^\/api\/(?:hub|auth|appearance|branding)(?:[/?#]|$)/;
const NODE_SCOPED_PREFIX_RE = /^\/api\/nodes\/[^/]+(\/api(?:[/?#]|$).*)$/;
const ALREADY_NODE_SCOPED_RE = /^\/api\/nodes(?:[/?#]|$)/;

let activeNodeId = LOCAL_NODE_ID;
const listeners = new Set<(nodeId: string) => void>();
const scopeStack: Array<{ id: symbol; nodeId: string }> = [];
const nodeQueryClients = new Map<string, QueryClient>();

export function normalizeNodeId(nodeId?: string | null): string {
  const trimmed = nodeId?.trim();
  if (!trimmed || trimmed === LOCAL_NODE_ID) return LOCAL_NODE_ID;
  return trimmed;
}

export function isRemoteNodeId(nodeId?: string | null): boolean {
  return normalizeNodeId(nodeId) !== LOCAL_NODE_ID;
}

export function getActiveNodeId(): string {
  return activeNodeId;
}

function emitActiveNodeChange(next: string) {
  if (activeNodeId === next) return;
  activeNodeId = next;
  for (const listener of listeners) {
    try {
      listener(next);
    } catch {
      // Isolate subscriber errors.
    }
  }
}

export function setActiveNodeId(nodeId?: string | null): void {
  const next = normalizeNodeId(nodeId);
  emitActiveNodeChange(next);
}

export function subscribeActiveNodeId(callback: (nodeId: string) => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function pushOrUpdateScope(ownerId: symbol, nodeId: string) {
  const idx = scopeStack.findIndex((entry) => entry.id === ownerId);
  if (idx >= 0) {
    const [entry] = scopeStack.splice(idx, 1);
    if (entry) scopeStack.push({ ...entry, nodeId });
  } else {
    scopeStack.push({ id: ownerId, nodeId });
  }
  const top = scopeStack[scopeStack.length - 1]?.nodeId ?? LOCAL_NODE_ID;
  emitActiveNodeChange(top);
}

function removeScope(ownerId: symbol) {
  const idx = scopeStack.findIndex((entry) => entry.id === ownerId);
  if (idx >= 0) {
    scopeStack.splice(idx, 1);
  }
  const top = scopeStack[scopeStack.length - 1]?.nodeId ?? LOCAL_NODE_ID;
  emitActiveNodeChange(top);
}

export function isHubGlobalApiPath(path: string): boolean {
  return HUB_GLOBAL_API_RE.test(path);
}

export function nodeApiPath(path: string, nodeId?: string | null): string {
  if (!path || isHubGlobalApiPath(path) || ALREADY_NODE_SCOPED_RE.test(path)) {
    return path;
  }
  const target = nodeId !== undefined ? normalizeNodeId(nodeId) : getActiveNodeId();
  if (!isRemoteNodeId(target)) {
    return path;
  }
  if (/^\/api(?:[/?#]|$)/.test(path)) {
    return `/api/nodes/${encodeURIComponent(target)}${path}`;
  }
  return path;
}

export function stripNodeApiPrefix(pathname: string): string {
  const match = pathname.match(NODE_SCOPED_PREFIX_RE);
  return match?.[1] ?? pathname;
}

export function getNodeQueryClient(nodeId: string): QueryClient {
  const normalized = normalizeNodeId(nodeId);
  let client = nodeQueryClients.get(normalized);
  if (!client) {
    client = new QueryClient({
      defaultOptions: {
        queries: {
          staleTime: 5000,
          gcTime: 30_000,
          retry: 1
        }
      }
    });
    nodeQueryClients.set(normalized, client);
  }
  return client;
}

export function evictNodeQueryClient(nodeId: string): void {
  const normalized = normalizeNodeId(nodeId);
  const client = nodeQueryClients.get(normalized);
  if (client) {
    client.clear();
    nodeQueryClients.delete(normalized);
  }
}

export interface NodeScopeValue {
  nodeId: string;
  isRemote: boolean;
}

const NodeScopeContext = createContext<NodeScopeValue | null>(null);

export function NodeScopeProvider({
  nodeId = LOCAL_NODE_ID,
  isolateQueryClient = true,
  children
}: {
  nodeId?: string | null | undefined;
  isolateQueryClient?: boolean;
  children: ReactNode;
}) {
  const normalized = normalizeNodeId(nodeId);
  const isRemote = isRemoteNodeId(normalized);
  const ownerIdRef = useRef<symbol | null>(null);
  if (!ownerIdRef.current) {
    ownerIdRef.current = Symbol("node-scope");
  }
  const ownerId = ownerIdRef.current;

  // Child queries start in passive effects, including on a direct node link.
  useLayoutEffect(() => {
    pushOrUpdateScope(ownerId, normalized);
    return () => {
      removeScope(ownerId);
    };
  }, [ownerId, normalized]);

  const parentQueryClient = useQueryClient();
  const scopedQueryClient = useMemo(() => {
    if (!isolateQueryClient || !isRemote) return parentQueryClient;
    return getNodeQueryClient(normalized);
  }, [isolateQueryClient, isRemote, normalized, parentQueryClient]);

  const value = useMemo<NodeScopeValue>(
    () => ({
      nodeId: normalized,
      isRemote
    }),
    [normalized, isRemote]
  );

  const content = <NodeScopeContext.Provider value={value}>{children}</NodeScopeContext.Provider>;

  if (scopedQueryClient !== parentQueryClient) {
    return <QueryClientProvider client={scopedQueryClient}>{content}</QueryClientProvider>;
  }

  return content;
}

export function useActiveNodeId(): string {
  const ctx = useContext(NodeScopeContext);
  const externalNodeId = useSyncExternalStore(
    subscribeActiveNodeId,
    getActiveNodeId,
    () => LOCAL_NODE_ID
  );
  return ctx ? ctx.nodeId : externalNodeId;
}

export function useNodeScope(): NodeScopeValue {
  const nodeId = useActiveNodeId();
  return useMemo(
    () => ({
      nodeId,
      isRemote: isRemoteNodeId(nodeId)
    }),
    [nodeId]
  );
}
