import type {
  ClientType,
  SkillBindingMode,
  SkillCatalogEntry,
  SkillClientCompat,
  SkillScopeType,
  SkillsSettings,
  SkillSource
} from "@codex-omni/protocol";
export type {
  SkillBindingMode,
  SkillCatalogEntry,
  SkillClientCompat,
  SkillScopeType,
  SkillsSettings,
  SkillSource
};
export type HostSkillRoot = {
  label: string;
  path: string;
  exists: boolean;
  skillCount: number;
  kind: "host" | "custom";
};
export type SkillsCatalogResponse = {
  skills: SkillCatalogEntry[];
  settings: SkillsSettings;
  managedRoot: string;
  hostRoots: HostSkillRoot[];
  clientHomes: Record<ClientType, string>;
  summary: {
    total: number;
    enabled: number;
    managed: number;
    host: number;
    project: number;
  };
};
export type SkillDetailResponse = {
  entry: SkillCatalogEntry;
  content: string;
  files: string[];
};
export type PromptTemplate = {
  id: string;
  name: string;
  command: string | null;
  content: string;
  createdAt: number;
  updatedAt: number;
};
export type TerminalProfile = {
  id: string;
  name: string;
  command: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
};
export type WorkspaceTask = {
  id: string;
  projectId: string;
  sessionId: string | null;
  session?: Pick<Session, "kind" | "clientType"> | null;
  title: string;
  description: string | null;
  status: "todo" | "doing" | "done" | "blocked";
  relatedFiles?: string[];
  relatedCommit: string | null;
  position: number;
  createdAt: number;
  updatedAt: number;
};
export type SessionCheckpoint = {
  id: string;
  sessionId: string;
  projectId: string;
  runId: string | null;
  title: string;
  gitHead: string | null;
  gitBranch: string | null;
  files: string[];
  createdAt: number;
};
export type ProjectNote = {
  id: string;
  projectId: string;
  kind: "rule" | "command" | "env" | "note";
  title: string;
  content: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
};
export type SkillInfo = {
  id: string;
  name: string;
  source: "provider" | "project";
  path: string;
  description: string;
};
export type McpServer = {
  name: string;
  enabled: boolean;
  command: string | null;
  args: string[];
  url: string | null;
  env: Record<string, string>;
};
export type OperationEvent = {
  id: string;
  projectId: string;
  sessionId: string | null;
  kind: string;
  title: string;
  detail: unknown;
  undoable: boolean;
  createdAt: number;
};
export type ScheduledJob = {
  id: string;
  projectId: string;
  sessionId: string | null;
  session?: Pick<Session, "kind" | "clientType"> | null;
  title: string;
  prompt: string;
  cadence: "interval" | "daily";
  intervalMinutes: number | null;
  dailyAt: string | null;
  enabled: boolean;
  lastRunAt: number | null;
  nextRunAt: number;
  createdAt: number;
  updatedAt: number;
};
export type RunStats = {
  turns: number;
  completed: number;
  failed: number;
  cancelled: number;
  interrupted: number;
  durationMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  lastRunAt: number | null;
};
export type ProviderHomeMode = "managed" | "api-key" | "native";
export type Provider = {
  id: string;
  name: string;
  kind: string;
  model: string | null;
  contextWindow?: number | null | undefined;
  autoCompactTokenLimit?: number | null | undefined;
  models: string[];
  baseUrl: string | null;
  apiKey: string | null;
  configToml: string | null;
  authJson: string | null;
  messageEnvVars: Record<string, string>;
  isDefault: boolean;
  homeMode?: ProviderHomeMode;
  runtimeHome?: string;
  settingsJson?: string | null;
  mcpServersJson?: string | null;
};
export type ProjectGroup = {
  id: string;
  name: string;
  color: string;
  icon: string | null;
  sortOrder: number;
  collapsed: boolean;
  createdAt: number;
  updatedAt: number;
};
export type Project = {
  id: string;
  name: string;
  displayPath: string;
  realPath: string;
  isDefault?: boolean;
  providerId: string | null;
  groupId?: string | null;
  pinnedAt?: number | null;
  lastOpenedAt?: number | null;
  createdAt: number;
  updatedAt: number;
};
export type Session = {
  id: string;
  projectId: string;
  kind?: "chat" | "terminal-chat";
  clientType?: ClientType;
  threadId: string | null;
  title: string;
  status: "idle" | "running" | "failed" | "cancelled" | "interrupted";
  providerId: string | null;
  model?: string | null;
  parentSessionId?: string | null;
  continuationMode?: string | null;
  historyRevision?: number;
  lastMessageAt?: number | null;
  pinnedAt?: number | null;
  archivedAt?: number | null;
  color?: string | null;
  icon?: string | null;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
};
export type Message = {
  id: string;
  sessionId: string;
  role:
    "user" | "assistant" | "reasoning" | "tool" | "file" | "approval" | "error" | "run" | "system";
  content: string;
  providerId: string | null;
  eventType: string | null;
  itemId: string | null;
  dataJson: string | null;
  createdAt: number;
  updatedAt: number;
};
export type MessageCursor = Pick<Message, "createdAt" | "id">;
export type SessionOutlineItem = {
  id: string;
  title: string;
  createdAt: number;
};
export type ThreadGoalStatus =
  "active" | "paused" | "blocked" | "usage_limited" | "budget_limited" | "complete";
export type ThreadGoal = {
  threadId: string;
  goalId: string;
  objective: string;
  status: ThreadGoalStatus;
  tokenBudget: number | null;
  tokensUsed: number;
  timeUsedSeconds: number;
  createdAt: number;
  updatedAt: number;
};
export type SessionDetailPage = {
  session: Session;
  messages: Message[];
  latestRun: Message | null;
  nextCursor: MessageCursor | null;
  hasMore: boolean;
  newerCursor?: MessageCursor | null;
  threadGoal?: ThreadGoal | null;
};
export type TimelineItem = {
  id: string;
  messageId?: string;
  /** Conversation context retained outside the contiguous live event window. */
  historyContext?: boolean;
  /** The first retained event after live history was trimmed. */
  historyBoundary?: boolean;
  kind:
    | "user"
    | "assistant"
    | "reasoning"
    | "tool"
    | "file"
    | "activity"
    | "approval"
    | "error"
    | "system";
  text?: string;
  data?: any;
  providerId?: string | null;
  streaming?: boolean;
  createdAt?: number;
  updatedAt?: number;
  eventSeq?: number;
};

export type QueuedTurn = {
  id: string;
  sessionId: string;
  projectId: string;
  providerId: string | null;
  message: string;
  options: Record<string, unknown>;
  position?: number;
  createdAt: number;
  updatedAt: number;
};

export type ActiveRun = {
  clientType?: ClientType;
  clientPid?: number | null;
  id: string;
  sessionId: string;
  sessionTitle: string;
  projectId: string;
  projectName: string;
  providerId: string | null;
  providerName: string | null;
  threadId: string | null;
  status: string;
  model: string | null;
  cwd: string;
  workerPid: number | null;
  codexPid: number | null;
  serviceInstanceId: string;
  startedAt: number;
  firstResponseAt: number | null;
  lastEventAt: number;
  heartbeatAt: number | null;
  lastSeq: number;
  subscriberCount: number;
  runtimeAlive: boolean;
  reconnecting: Record<string, unknown> | null;
};
export type RecentRun = Pick<Session, "kind" | "clientType"> & {
  id: string;
  sessionId: string;
  sessionTitle: string;
  projectId: string;
  projectName: string;
  providerId: string | null;
  providerName: string | null;
  threadId: string | null;
  status: "running" | "completed" | "failed" | "cancelled" | "interrupted";
  model: string | null;
  cwd: string;
  startedAt: number;
  endedAt: number | null;
  reason: string | null;
  sessionCreatedAt: number;
};

export type TerminalProcessItem = {
  id: string;
  kind: "terminal" | "terminal-chat";
  projectId: string;
  projectName: string;
  sessionId: string | null;
  title: string;
  command: string;
  cwd: string;
  status:
    | "running"
    | "provisioning"
    | "detached"
    | "exited"
    | "failed"
    | "stopped"
    | "needs_attention";
  running: boolean;
  pid: number | null;
  subscriberCount: number;
  createdAt: number;
  updatedAt: number;
  rssBytes: number;
  cpuPercent: number;
  processCount: number;
  restartPolicy: "manual" | "on-unexpected-exit" | null;
};

export type TerminalProcessOverview = {
  collectedAt: number;
  summary: {
    total: number;
    running: number;
    idleRunning: number;
    inactive: number;
    totalRssBytes: number;
    totalCpuPercent: number;
  };
  items: TerminalProcessItem[];
};

export type PendingApproval = {
  id: string;
  runId: string;
  sessionId: string;
  itemId: string | null;
  tool: string;
  command: string;
  status: string;
  decision: string | null;
  payload?: Record<string, unknown>;
  createdAt: number;
  resolvedAt: number | null;
};

export type SessionRun = {
  id: string;
  sessionId: string;
  projectId: string;
  providerId: string | null;
  threadId: string | null;
  status: "running" | "completed" | "failed" | "cancelled" | "interrupted";
  serviceInstanceId: string;
  workerPid: number | null;
  codexPid: number | null;
  workerStartedAt: number | null;
  model: string | null;
  cwd: string;
  startedAt: number;
  firstResponseAt: number | null;
  endedAt: number | null;
  lastSeq: number;
  lastEventAt: number;
  heartbeatAt: number | null;
  reason: string | null;
  usage: Record<string, number> | null;
  reconnecting: Record<string, unknown> | null;
  createdAt: number;
  updatedAt: number;
  runtimeAlive: boolean;
};

export type SessionSnapshot = {
  session: Session;
  run: SessionRun | null;
  runtime: {
    requestId: string;
    sessionId: string;
    workerPid: number | null;
    codexPid: number | null;
    startedAt: number;
    alive: boolean;
  } | null;
  approvals: PendingApproval[];
  queue: QueuedTurn[];
  replayTruncated: boolean;
  serverTime: number;
  threadGoal?: ThreadGoal | null;
};

export type ProjectTerminal = {
  id: string;
  projectId: string;
  projectName: string;
  name: string;
  cwd: string;
  shell: string;
  pid: number | null;
  status: "running" | "exited";
  cols: number;
  rows: number;
  seq: number;
  createdAt: number;
  updatedAt: number;
  exitedAt: number | null;
  exitCode: number | null;
  signal: number | null;
  subscriberCount: number;
};
export type TerminalChatSession = {
  id: string;
  sessionId: string;
  projectId: string;
  profileId: string;
  command?: string;
  title: string;
  cwd: string;
  desiredState: "running" | "stopped";
  state:
    "provisioning" | "running" | "detached" | "exited" | "failed" | "stopped" | "needs_attention";
  restartPolicy: "manual" | "on-unexpected-exit";
  pid: number | null;
  lastSeq: number;
  lastOutputAt: number | null;
  lastExitCode: number | null;
  lastSignal: number | null;
  restartCount: number;
  nextRestartAt: number | null;
  lastError: string | null;
  createdAt: number;
  updatedAt: number;
  stoppedAt: number | null;
  subscriberCount: number;
};

export type FilesystemBrowse = {
  path: string;
  parent: string | null;
  roots: Array<{ name: string; path: string }>;
  breadcrumbs: Array<{ name: string; path: string }>;
  entries: Array<{ name: string; path: string; readable: boolean; symlink: boolean }>;
};

export type HostResource = {
  total: number;
  used: number;
  free: number;
  usage: number;
};

export type HostMetricSample = {
  at: number;
  cpu: number;
  memory: number;
  storage: number;
  load1: number;
};

export type HostInfo = {
  app: { name: string; version: string };
  node: string;
  hostname: string;
  platform: string;
  arch: string;
  release: string;
  uptimeSec: number;
  sampledAt?: number | undefined;
  cpu: {
    model: string;
    cores: number;
    load1: number;
    load5: number;
    load15: number;
    usage: number;
  };
  memory: HostResource;
  storage: HostResource & { path: string };
  history?: HostMetricSample[] | undefined;
};

export type CodexRuntimeInfo = {
  sdkVersion: string;
  bundledCliVersion: string;
  pathCliVersion: string | null;
  npmLatestVersion: string | null;
  npmLatestCheckedAt: string | null;
  warnings: string[];
};

export type RuntimeInfo = {
  claude?: { sdkVersion: string; bundledCliVersion: string | null };
  defaultProjectPath?: string;
  defaultClaudeHome?: string;
  defaultCodexHome: string;
  clientsRoot: string;
  host: HostInfo;
  codex?: CodexRuntimeInfo;
};

export type DesktopRunStatus = "stopped" | "starting" | "running" | "stopping" | "error";

export type DesktopBinaries = {
  xvfb: string | null;
  openbox: string | null;
  x11vnc: string | null;
  xdpyinfo: string | null;
  browser: string | null;
  terminal: string | null;
};

export type DesktopStatus = {
  supported: boolean;
  unsupportedReason: string | null;
  available: boolean;
  missingBinaries: string[];
  binaries: DesktopBinaries;
  status: DesktopRunStatus;
  display: string | null;
  width: number;
  height: number;
  resolution: string;
  vncPort: number | null;
  startedAt: number | null;
  activeViewers: number;
  browser: { proxyServer: string | null } | null;
  lastError: string | null;
  pids: {
    xvfb: number | null;
    openbox: number | null;
    x11vnc: number | null;
  };
  logs: string[];
};
