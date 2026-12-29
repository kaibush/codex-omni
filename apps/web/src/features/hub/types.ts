export interface HubStatus {
  hubEnabled: boolean;
  localNodeEnabled: boolean;
  mode: "standalone" | "hub";
  onlineNodes: number;
  totalNodes: number;
  remoteNodes: number;
}

export interface HubNodeCapabilities {
  codex?: boolean;
  claude?: boolean;
  desktop?: boolean;
  serverPlugins?: boolean;
}

export interface HubNodeHighlightApproval {
  id: string;
  projectId: string;
  projectName: string;
  sessionId: string;
  sessionTitle: string;
  tool: string;
}

export interface HubNodeHighlightSession {
  projectId: string;
  projectName: string;
  sessionId: string;
  title: string;
  clientType: string;
}

export interface HubNodeTelemetry {
  timestamp: number;
  cpuPercent?: number;
  memUsedBytes?: number;
  memTotalBytes?: number;
  diskFreeBytes?: number;
  diskTotalBytes?: number;
  projects: number;
  activeRuns: number;
  pendingApprovals: number;
  activeTerminals: number;
  desktopRunning: boolean;
  highlights?: {
    pendingApprovals: HubNodeHighlightApproval[];
    activeSessions: HubNodeHighlightSession[];
  };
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
  capabilities: HubNodeCapabilities;
  telemetry: HubNodeTelemetry | null;
  lastConnectedAt: number | null;
  lastSeenAt: number | null;
  lastIp: string | null;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface HubNodesResponse {
  nodes: HubNodeSummary[];
  localNodeEnabled: boolean;
}

export interface EnrollmentTokenSummary {
  id: string;
  presetNodeId: string | null;
  presetName: string | null;
  presetTags: string[];
  maxUses: number;
  usedCount: number;
  expiresAt: number;
  createdAt: number;
  lastUsedAt: number | null;
}

export interface CreatedEnrollmentToken {
  id: string;
  token: string;
  presetNodeId: string | null;
  presetName: string | null;
  presetTags: string[];
  maxUses: number;
  usedCount: number;
  expiresAt: number;
  createdAt: number;
  hubUrl: string;
  command: string;
  systemdUnit: string;
}

export interface RotateSecretResponse {
  nodeId: string;
  nodeSecret: string;
  command: string;
}

export interface ProviderDistributeResult {
  nodeId: string;
  ok: boolean;
  imported?: number;
  error?: string;
}

export interface PluginDistributeResult {
  nodeId: string;
  ok: boolean;
  pluginId?: string;
  error?: string;
}
