/**
 * Complete Client, Server & AI Runtime Service Contracts for Codex Omni Microkernel.
 *
 * Every built-in capability of Codex Omni is exposed as an injectable IoC Service Token.
 * Any plugin (built-in or external `.omni-pkg`) can consume, wrap, or override any service.
 */

import type { OmniShaderContribution, OmniThemeContribution } from "./manifest.js";
import type { GenericUIComponent } from "./regions.js";
import type { Disposer } from "./scope.js";

/** Branded phantom token providing end-to-end TypeScript inference on `ctx.get(token)`. */
export interface ServiceToken<TService> {
  readonly id: string;
  readonly __type?: TService;
}

export function createServiceToken<TService>(id: string): ServiceToken<TService> {
  return { id };
}

// ============================================================================
// 1. CLIENT / WORKBENCH DOMAIN SERVICES (`omni.*`)
// ============================================================================

export interface OmniProjectSummary {
  id: string;
  name: string;
  path: string;
  groupId?: string | undefined;
  pinned?: boolean | undefined;
  updatedAt: string;
}

export interface OmniSessionSummary {
  id: string;
  projectId: string;
  title: string;
  client: "codex" | "claude" | (string & {});
  model?: string | undefined;
  providerId?: string | undefined;
  archived: boolean;
  isRunning: boolean;
  unread: boolean;
  runStatus?: "running" | "completed" | "cancelled" | "failed" | "interrupted" | undefined;
  stopReason?: string | undefined;
  pendingApprovals?: number | undefined;
  lastRunId?: string | undefined;
  updatedAt: string;
}

export interface OmniRouterService {
  readonly currentPath: string;
  readonly activeProjectId: string | null;
  readonly activeSessionId: string | null;
  navigate(path: string): void;
  openHome(): void;
  openProject(projectId: string): void;
  openSession(projectId: string, sessionId: string): void;
  openSettings(section?: string): void;
  subscribe(listener: () => void): Disposer;
}

export interface OmniProjectsService {
  list(): OmniProjectSummary[];
  getActive(): OmniProjectSummary | null;
  create(input: { name: string; path: string; groupId?: string }): Promise<OmniProjectSummary>;
  remove(projectId: string): Promise<void>;
  updatePath(projectId: string, nextPath: string): Promise<void>;
  subscribe(listener: () => void): Disposer;
}

export interface OmniSessionDeletionResult {
  deleted: string[];
  purgedFiles: number;
  purgedBytes: number;
  skippedSharedThreads: number;
}

export interface OmniSessionsService {
  /** Only pass forkFromSessionId if true. Earlier hosts ignore unknown create options. */
  readonly supportsFork?: boolean;
  /** Hosts with this capability accept up to 200 IDs per call and return cleanup statistics. */
  readonly supportsPurgeSource?: boolean;
  listByProject(projectId: string, options?: { includeArchived?: boolean }): OmniSessionSummary[];
  getActive(): OmniSessionSummary | null;
  create(
    projectId: string,
    options?: { title?: string; client?: string; forkFromSessionId?: string }
  ): Promise<OmniSessionSummary>;
  rename(sessionId: string, title: string): Promise<void>;
  /** Follows AGENTS.md rule: Session archive updates strictly use HTTP PUT. */
  setArchived(sessionId: string, archived: boolean): Promise<void>;
  /** Omit options to keep original client data. Require user confirmation before purging it. */
  removeMany(
    sessionIds: string[],
    options?: { purgeSource: boolean }
  ): Promise<void | OmniSessionDeletionResult>;
  rewindToTurn(sessionId: string, turnId: string): Promise<void>;
  subscribe(listener: () => void): Disposer;
}

export type OmniAiExecutionPhase = "idle" | "thinking" | "tool" | "streaming" | "awaiting-approval";

export interface OmniTimelineEvent {
  id: string;
  kind: "user" | "assistant" | "reasoning" | "tool_call" | "tool_result" | "approval" | "system";
  content: string;
  toolName?: string | undefined;
  metadata?: Record<string, unknown> | undefined;
  createdAt: string;
}

export interface OmniConversationService {
  loadEvents?(sessionId: string): Promise<OmniTimelineEvent[]>;
  getPhase(sessionId?: string): OmniAiExecutionPhase;
  getEvents(sessionId?: string): OmniTimelineEvent[];
  getComposerDraft(sessionId?: string): string;
  setComposerDraft(text: string, sessionId?: string): void;
  sendPrompt(input: {
    sessionId?: string;
    prompt: string;
    attachments?: string[];
    model?: string;
    reasoningEffort?: string;
  }): Promise<void>;
  abortRun(sessionId?: string): Promise<void>;
  resolveApproval(approvalId: string, decision: "approve" | "deny"): Promise<void>;
  subscribe(listener: () => void): Disposer;
}

export interface OmniFilesService {
  listDirectory(
    projectId: string,
    relPath?: string
  ): Promise<Array<{ name: string; path: string; isDir: boolean }>>;
  search(
    projectId: string,
    query: string,
    scope: "tree" | "filename" | "content"
  ): Promise<unknown[]>;
  readFile(projectId: string, relPath: string): Promise<{ content: string; encoding: string }>;
  writeFile(projectId: string, relPath: string, content: string): Promise<void>;
  openInWorkbench(projectId: string, relPath: string, line?: number): void;
}

export interface OmniGitService {
  getStatus(
    projectId: string
  ): Promise<{ branch: string; changedFiles: Array<{ path: string; status: string }> }>;
  getDiff(projectId: string, relPath?: string): Promise<string>;
  stage(projectId: string, paths: string[]): Promise<void>;
  unstage(projectId: string, paths: string[]): Promise<void>;
  commit(projectId: string, message: string): Promise<{ commitHash: string }>;
}

export interface OmniTerminalService {
  listProcesses(
    projectId?: string
  ): Promise<Array<{ id: string; title: string; cwd: string; pid: number }>>;
  createTerminal(
    projectId: string,
    options?: { cwd?: string; command?: string }
  ): Promise<{ id: string }>;
  sendInput(terminalId: string, data: string): Promise<void>;
  killTerminal(terminalId: string): Promise<void>;
}

export interface OmniHostRuntimeTelemetry {
  version: string;
  cpuPercent: number;
  memoryPercent: number;
  diskPercent: number;
  wsConnected: boolean;
}

export interface OmniRuntimeService {
  getSnapshot(): OmniHostRuntimeTelemetry;
  subscribe(listener: (snap: OmniHostRuntimeTelemetry) => void): Disposer;
}

export interface OmniStatusbarItemSpec {
  id: string;
  alignment: "left" | "right";
  priority?: number | undefined;
  tooltip?: string | undefined;
  command?: string | undefined;
  component: GenericUIComponent<{ isDark: boolean }>;
}

export interface OmniWorkbenchViewSpec {
  id: string;
  container: "workbench.right" | "sidebar.primary" | "settings.drilldown" | "page.route";
  title: string;
  icon?: GenericUIComponent<{ className?: string }> | string | undefined;
  order?: number | undefined;
  routePath?: string | undefined;
  component: GenericUIComponent<{ projectId: string | null; sessionId: string | null }>;
}

export interface OmniMenuContributionSpec {
  id: string;
  menuId:
    | "session/item/context"
    | "project/item/context"
    | "file/tree/context"
    | "chat/message/context"
    | "git/file/context"
    | "composer/toolbar"
    | "header/actions"
    | (string & {});
  label: string;
  icon?: string | undefined;
  command: string;
  group?: string | undefined;
}

export interface OmniThemeService {
  readonly resolvedPolarity: "light" | "dark";
  readonly activeThemeId: string;
  setActiveTheme(themeId: string): void;
  registerTheme(theme: OmniThemeContribution): Disposer;
  registerShader(shader: OmniShaderContribution): Disposer;
  injectCss(cssText: string): Disposer;
}

export interface OmniStorageService {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
}
export interface OmniWindowService {
  notify(message: string, level?: "success" | "info" | "error"): void;
  confirm(message: string): Promise<boolean>;
  input(message: string, initial?: string): Promise<string | null>;
  openView(id: string): void;
}
export interface OmniDocument {
  projectId: string;
  path: string;
  content: string;
  line?: number;
  column?: number;
}
export interface OmniLanguageResult {
  diagnostics: Array<{
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
    severity: "error" | "warning" | "info";
    message: string;
    source: string;
  }>;
  definition: { path: string; line: number; column: number } | null;
  symbols: Array<{ name: string; kind: string; line: number; column: number }>;
  completions?: string[];
}
export interface OmniLanguageService {
  analyze(document: OmniDocument): Promise<OmniLanguageResult>;
  registerProvider(
    extension: string,
    provide: (
      document: OmniDocument,
      signal: AbortSignal
    ) => Partial<OmniLanguageResult> | Promise<Partial<OmniLanguageResult>>
  ): Disposer;
}
export interface OmniAgentService {
  list(): Promise<{
    tools: Array<{ id: string; description: string; inputSchema: Record<string, unknown> }>;
    models: Array<{ id: string; label: string }>;
  }>;
  executeTool(id: string, sessionId: string, args: Record<string, unknown>): Promise<unknown>;
}
export interface OmniClientRpcClient {
  send(channel: string, payload: unknown): Promise<void>;
  get<TRes = unknown>(path: string): Promise<TRes>;
  post<TRes = unknown>(path: string, body?: unknown): Promise<TRes>;
  put<TRes = unknown>(path: string, body?: unknown): Promise<TRes>;
  delete<TRes = unknown>(path: string): Promise<TRes>;
  subscribeChannel<TPayload = unknown>(channel: string, cb: (payload: TPayload) => void): Disposer;
}

// ============================================================================
// 2. SERVER & AI AGENT RUNTIME SERVICES (`server.*`)
// ============================================================================

export interface OmniServerHttpRouteContext {
  params: Record<string, string>;
  query: Record<string, string | undefined>;
  headers: Record<string, string | string[] | undefined>;
  body: unknown;
  signal?: AbortSignal;
  userId?: string | undefined;
}

export interface OmniServerHttpRouterService {
  /** Mounts namespaced route under `/api/plugins/<pluginId>/rpc<path>` (hot-swappable, zero Fastify restart). */
  route(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    handler: (req: OmniServerHttpRouteContext) => Promise<unknown> | unknown,
    options?: { public?: boolean | undefined }
  ): Disposer;

  /** Mounts external webhook endpoint under `/ext/<pluginId><path>` (requires `server:webhook`). */
  webhook(
    method: "GET" | "POST" | "PUT",
    path: string,
    handler: (req: OmniServerHttpRouteContext) => Promise<unknown> | unknown
  ): Disposer;
}

export interface OmniServerRealtimeService {
  /** Broadcasts real-time JSON payload to subscribed browser plugin instances over existing RealtimeHub WS. */
  publish(channel: string, payload: unknown, scope?: { projectId?: string }): void;
  onClientMessage(
    channel: string,
    handler: (payload: unknown, clientInfo: { userId?: string }) => void
  ): Disposer;
}

export interface OmniServerAiToolDefinition {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
  execute(
    args: Record<string, unknown>,
    context: { projectId: string; sessionId: string; cwd: string }
  ): Promise<unknown>;
}

export interface OmniServerAiAdapterDefinition {
  id: string;
  displayName: string;
  listModels(): Promise<Array<{ id: string; label: string }>>;
  runTurn(input: {
    sessionId: string;
    cwd: string;
    prompt: string;
    model: string;
    executeTool: (id: string, args: Record<string, unknown>) => Promise<unknown>;
    emitEvent: (evt: OmniTimelineEvent) => void;
    signal: AbortSignal;
  }): Promise<void>;
}

export interface OmniServerAiRuntimeService {
  /** Dynamically expose a new tool to Codex / Claude / Custom Agents! */
  registerTool(tool: OmniServerAiToolDefinition): Disposer;
  /** Register an entirely new AI Agent / LLM CLI / API runtime provider! */
  registerAgentAdapter(adapter: OmniServerAiAdapterDefinition): Disposer;
}

export interface OmniServerDatabaseService {
  kvGet<T = unknown>(key: string): Promise<T | null>;
  kvSet(key: string, value: unknown): Promise<void>;
  kvDelete(key: string): Promise<void>;
  /** Executes SQL inside this plugin's isolated `data/plugins/<pluginId>/data.sqlite` database. */
  querySqlite<TRow = Record<string, unknown>>(sql: string, params?: unknown[]): TRow[];
  execSqlite(sql: string): void;
}

export interface OmniServerCronService {
  schedule(cronOrIntervalMs: string | number, task: () => Promise<void> | void): Disposer;
}

// ============================================================================
// 3. STANDARD SERVICE TOKENS REGISTRY
// ============================================================================

export const OmniServices = {
  // Client tokens
  Router: createServiceToken<OmniRouterService>("omni.router"),
  Projects: createServiceToken<OmniProjectsService>("omni.projects"),
  JobsSessions: createServiceToken<OmniSessionsService>("omni.sessions"),
  Conversation: createServiceToken<OmniConversationService>("omni.conversation"),
  Files: createServiceToken<OmniFilesService>("omni.files"),
  Git: createServiceToken<OmniGitService>("omni.git"),
  Terminal: createServiceToken<OmniTerminalService>("omni.terminal"),
  Runtime: createServiceToken<OmniRuntimeService>("omni.runtime"),
  Theme: createServiceToken<OmniThemeService>("omni.theme"),
  Rpc: createServiceToken<OmniClientRpcClient>("omni.rpc"),
  Storage: createServiceToken<OmniStorageService>("omni.storage"),
  Window: createServiceToken<OmniWindowService>("omni.window"),
  Language: createServiceToken<OmniLanguageService>("omni.language"),
  Agents: createServiceToken<OmniAgentService>("omni.agents"),
  // Server tokens
  ServerHttp: createServiceToken<OmniServerHttpRouterService>("server.http"),
  ServerRealtime: createServiceToken<OmniServerRealtimeService>("server.ws"),
  ServerAi: createServiceToken<OmniServerAiRuntimeService>("server.ai"),
  ServerDb: createServiceToken<OmniServerDatabaseService>("server.db"),
  ServerCron: createServiceToken<OmniServerCronService>("server.cron")
} as const;
