import type { NodeTelemetry } from "@codex-omni/node-tunnel";

export interface HubLocalNodeMeta {
  name: string;
  tags: string[];
  color: string | null;
  icon: string | null;
}

export interface HubNodeSummary {
  id: string;
  name: string;
  isLocal: boolean;
  online: boolean;
  enabled: boolean;
  tags: string[];
  color: string | null;
  icon: string | null;
  platform: string | null;
  arch: string | null;
  agentVersion: string | null;
  capabilities: Record<string, unknown>;
  telemetry: NodeTelemetry | null;
  lastConnectedAt: number | null;
  lastSeenAt: number | null;
  lastIp: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface HubStatusResponse {
  hubEnabled: boolean;
  localNodeEnabled: boolean;
  mode: "standalone" | "hub";
  onlineNodes: number;
  totalNodes: number;
  remoteNodes: number;
}
