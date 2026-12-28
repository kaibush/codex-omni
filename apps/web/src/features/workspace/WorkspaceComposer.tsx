import {HostRegion} from "@/kernel/extensions";
import { clientName, type AgentEntry, type ClientType } from "@codex-omni/protocol";
import { agentDirective, agentKey, agentMention } from "./agent-team";
import { ClientIcon } from "@/components/ClientIcon";
import { claudePermissionLabels } from "./ClaudeRuntimeFields";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction
} from "react";
import {
  Brain,
  ChevronDown,
  FileText,
  Image,
  LoaderCircle,
  Paperclip,
  SlidersHorizontal,
  Sparkles,
  ShieldQuestion,
  Square,
  WifiOff,
  X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { KokonutSendButton, MagneticPull } from "@/components/ui/motion-primitives";
import { api } from "@/lib/api";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  filesFromClipboard,
  filesFromDataTransfer,
  formatBytes,
  queueDisplayMessage,
  type ComposerAttachment
} from "@/features/workspace/composer-attachments";
import {
  insertAt,
  mentionQuery,
  slashQuery,
  sortSlashCommands,
  SLASH_COMMANDS,
  type SlashCommand
} from "@/features/workspace/composer-mentions";
import type { FileSearchMatch } from "@/features/workspace/file-workspace";
import type { Project, Provider, QueuedTurn } from "@/types";
import { QueuedTurnsPanel } from "./QueuedTurnsPanel";
import { useChatPreview } from "./ChatPreview";
import { draftResource } from "./chat-preview";
import { RunSummary, sandboxMeta, StatusChip } from "./WorkspaceStatus";
import type { ConnectionState, RunState } from "./workspace-model";
import type { WorkspaceSettings } from "./SettingsDialog";
import { PromptEnhanceDialog } from "./PromptEnhanceDialog";
import { PromptTemplatePicker } from "./PromptTemplatePicker";
import {
  MobileEffortSheet,
  MobileModelProviderSheet,
  MobileToolsSheet,
  mobileEffortChipLabel
} from "./MobileComposerSheet";
import { joinInsertedTemplate } from "./prompt-templates";
import {
  COMPOSER_DOCK_CLASS,
  COMPOSER_SHELL_CLASS,
  COMPOSER_TEXTAREA_CLASS,
  COMPOSER_WIDTH_CLASS
} from "./composer-layout";

export function WorkspaceComposer({
  agents,
  clientType = "codex",
  onClientChange,
  workspaceView,
  activeSession,
  dragActive,
  setDragActive,
  addAttachments,
  queuedTurns,
  runState,
  editingQueueId,
  queueDraft,
  setQueueDraft,
  setEditingQueueId,
  updateQueuedTurn,
  removeQueuedTurn,
  moveQueuedTurn,
  insertQueuedTurn,
  restoreQueuedTurn,
  insertingQueueId,
  selectedProvider,
  mentionRange,
  slashOpen,
  extraSlashCommands,
  input,
  setInput,
  inputRef,
  mentionItems,
  setMentionRange,
  setMentionItems,
  setSlashOpen,
  attachments,
  setAttachments,
  attachError,
  preparingAttachments,
  attachInputRef,
  projectId,
  providerId,
  setProviderId,
  providers,
  connection,
  reconnectAttempt,
  runtimeClientHome,
  workspaceSettings,
  approvalNotice,
  pendingApprovalsCount,
  contextEstimate,
  runtimeOptionsOpen,
  setRuntimeOptionsOpen,
  saveWorkspaceSettings,
  model,
  setModel,
  availableModels,
  cancelTurn,
  blockReason,
  send,
  sendNotice,
  activeProject,
  enhanceNonce = 0,
  hasConversation = false,
  continuationOpen = false,
  promptHistory = []
}: {
  promptHistory?: string[];
  clientType?: ClientType;
  onClientChange?: (client: ClientType) => void;
  workspaceView: "chat" | "files" | "git" | "terminal" | "terminal-chat" | "desktop";
  activeSession: { id: string } | undefined;
  dragActive: boolean;
  setDragActive: Dispatch<SetStateAction<boolean>>;
  addAttachments: (
    files: Array<{
      name: string;
      type?: string;
      size: number;
      arrayBuffer: () => Promise<ArrayBuffer>;
    }>
  ) => void;
  queuedTurns: QueuedTurn[];
  runState: RunState | null;
  editingQueueId: string;
  queueDraft: string;
  setQueueDraft: Dispatch<SetStateAction<string>>;
  setEditingQueueId: Dispatch<SetStateAction<string>>;
  updateQueuedTurn: (id: string, message: string) => void;
  removeQueuedTurn: (id: string) => void;
  moveQueuedTurn: (id: string, direction: "up" | "down") => void;
  insertQueuedTurn: (id: string) => void;
  restoreQueuedTurn: (item: QueuedTurn) => void;
  insertingQueueId: string;
  selectedProvider: Provider | undefined;
  agents: AgentEntry[];
  mentionRange: { start: number; query: string } | null;
  slashOpen: boolean;
  extraSlashCommands: SlashCommand[];
  input: string;
  setInput: Dispatch<SetStateAction<string>>;
  inputRef: RefObject<HTMLTextAreaElement | null>;
  mentionItems: FileSearchMatch[];
  setMentionRange: Dispatch<SetStateAction<{ start: number; query: string } | null>>;
  setMentionItems: Dispatch<SetStateAction<FileSearchMatch[]>>;
  setSlashOpen: Dispatch<SetStateAction<boolean>>;
  attachments: ComposerAttachment[];
  setAttachments: Dispatch<SetStateAction<ComposerAttachment[]>>;
  attachError: string;
  preparingAttachments: boolean;
  attachInputRef: RefObject<HTMLInputElement | null>;
  projectId: string;
  providerId: string;
  setProviderId: (id: string) => void;
  providers: Provider[] | undefined;
  connection: ConnectionState;
  reconnectAttempt: number;
  runtimeClientHome: string | undefined;
  workspaceSettings: WorkspaceSettings;
  approvalNotice: string | null;
  pendingApprovalsCount: number;
  contextEstimate: string;
  runtimeOptionsOpen: boolean;
  setRuntimeOptionsOpen: Dispatch<SetStateAction<boolean>>;
  saveWorkspaceSettings: (settings: WorkspaceSettings) => Promise<void>;
  model: string;
  setModel: (value: string) => void;
  availableModels: string[];
  cancelTurn: () => void;
  blockReason: string | null;
  send: () => void;
  sendNotice: string;
  activeProject: Project | undefined;
  enhanceNonce?: number;
  hasConversation?: boolean;
  continuationOpen?: boolean;
}) {
  const pendingApprovals = { length: pendingApprovalsCount };
  const [enhanceOpen, setEnhanceOpen] = useState(false);
  const [completionIndex, setCompletionIndex] = useState(0);
  const completionListRef = useRef<HTMLDivElement>(null);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const historyDraftRef = useRef("");

  const slashSuggestions = useMemo(() => {
    if (!slashOpen) return [];
    const query = slashQuery(input, inputRef.current?.selectionStart ?? input.length) ?? "/";
    const prefix = query[0] ?? "/";
    const needle = query.slice(1).toLowerCase();
    return sortSlashCommands([...SLASH_COMMANDS, ...extraSlashCommands]).filter((item) => {
      if (prefix === "$") {
        if (!item.name.startsWith("$")) return false;
      } else if (!item.name.startsWith("/")) {
        return false;
      }
      if (!needle) return true;
      return (
        item.name.slice(1).toLowerCase().includes(needle) ||
        item.title.toLowerCase().includes(needle)
      );
    });
  }, [extraSlashCommands, input, inputRef, slashOpen]);

  const controllableAgents = useMemo(() => {
    if (mentionRange?.start !== 0) return [];
    const q = mentionRange.query.toLowerCase();
    return agents.filter(
      (agent) =>
        agent.controllable && `${agent.name} ${agent.prompt}`.toLowerCase().includes(q)
    );
  }, [agents, mentionRange]);

  const completionItems = useMemo(
    () => [
      ...slashSuggestions.map((item) => ({
        kind: "slash" as const,
        key: `slash:${item.name}`,
        item
      })),
      ...controllableAgents.map((agent) => ({
        kind: "agent" as const,
        key: `agent:${agentKey(agent)}`,
        agent
      })),
      ...(mentionRange
        ? mentionItems.map((item) => ({
            kind: "file" as const,
            key: `file:${item.kind}:${item.path}:${item.line ?? 0}`,
            item
          }))
        : [])
    ],
    [controllableAgents, mentionItems, mentionRange, slashSuggestions]
  );

  const completionOpen = Boolean(mentionRange || slashOpen) && completionItems.length > 0;
  const activeCompletionIndex = completionOpen
    ? Math.min(completionIndex, completionItems.length - 1)
    : 0;

  useEffect(() => {
    setCompletionIndex(0);
  }, [completionItems.length, mentionRange?.query, slashOpen]);

  useEffect(() => {
    if (!completionOpen) return;
    const row = completionListRef.current?.querySelector<HTMLElement>(
      `[data-completion-index="${activeCompletionIndex}"]`
    );
    row?.scrollIntoView?.({ block: "nearest" });
  }, [activeCompletionIndex, completionOpen]);

  useEffect(() => {
    if (historyIndex !== null && input !== promptHistory[historyIndex]) {
      setHistoryIndex(null);
    }
  }, [historyIndex, input, promptHistory]);

  function applyCompletion(entry: (typeof completionItems)[number]) {
    if (entry.kind === "slash") {
      setInput(`${entry.item.name} `);
      setSlashOpen(false);
      inputRef.current?.focus();
      return;
    }
    if (entry.kind === "agent" && mentionRange) {
      setInput(
        insertAt(input, 0, mentionRange.query.length + 1, `${agentMention(entry.agent)} `)
      );
      setMentionRange(null);
      setMentionItems([]);
      inputRef.current?.focus();
      return;
    }
    if (entry.kind === "file" && mentionRange) {
      const caret = inputRef.current?.selectionStart ?? input.length;
      setInput(insertAt(input, mentionRange.start, caret, `@${entry.item.path} `));
      setMentionRange(null);
      setMentionItems([]);
      inputRef.current?.focus();
    }
  }
  const [enhanceBusy, setEnhanceBusy] = useState(false);
  const preview = useChatPreview();
  const [enhanceOriginal, setEnhanceOriginal] = useState("");
  const [enhanceText, setEnhanceText] = useState("");
  const [enhanceError, setEnhanceError] = useState("");
  const [enhanceModel, setEnhanceModel] = useState("");
  const [activeSheet, setActiveSheet] = useState<"none" | "model" | "effort" | "tools">("none");

  const modelBtnRef = useRef<HTMLButtonElement>(null);
  const effortBtnRef = useRef<HTMLButtonElement>(null);
  const toolsBtnRef = useRef<HTMLButtonElement>(null);

  const openPanel = (next: "none" | "model" | "effort" | "tools") => {
    setActiveSheet(next);
    setRuntimeOptionsOpen(next === "tools");
  };

  useEffect(() => {
    if (runtimeOptionsOpen) setActiveSheet("tools");
    else setActiveSheet((current) => (current === "tools" ? "none" : current));
  }, [runtimeOptionsOpen]);

  useEffect(() => {
    if (continuationOpen) openPanel("none");
  }, [continuationOpen]);

  const directive = agentDirective(input, agents);
  const queueOnly = !directive && workspaceSettings.sendMode === "queue";
  const sendLabel = directive
    ? "提交主代理转发"
    : queueOnly
      ? "加入消息队列"
      : runState?.status === "running"
        ? "直接插入消息"
        : "发送消息";

  const openEnhance = (source = input) => {
    const text = source.trim();
    if (!text) {
      setEnhanceError("请先输入要强化的提示词");
      setEnhanceOpen(true);
      return;
    }
    if (!selectedProvider?.id) {
      setEnhanceError("请先选择供应商");
      setEnhanceOpen(true);
      return;
    }
    setEnhanceOpen(true);
    setEnhanceOriginal(text);
    setEnhanceText("");
    setEnhanceError("");
    setEnhanceModel(model || selectedProvider.model || "");
  };

  const runEnhance = async () => {
    const text = enhanceOriginal.trim();
    if (!text || !selectedProvider?.id) return;
    setEnhanceBusy(true);
    setEnhanceError("");
    try {
      const result = await api<{ text: string; model: string }>(
        `/api/providers/${selectedProvider.id}/enhance`,
        {
          method: "POST",
          body: JSON.stringify({ text, model: model || selectedProvider.model || undefined })
        }
      );
      setEnhanceText(result.text);
      setEnhanceModel(result.model);
    } catch (error) {
      setEnhanceError(error instanceof Error ? error.message : "强化失败");
    } finally {
      setEnhanceBusy(false);
    }
  };

  useEffect(() => {
    if (!enhanceNonce) return;
    openEnhance();
  }, [enhanceNonce]);

  const sandbox = sandboxMeta(workspaceSettings.sandbox);
  const SandboxIcon = sandbox.icon;
  const permissionSummary =
    clientType === "claude-code"
      ? claudePermissionLabels[workspaceSettings.claude?.permissionMode ?? "default"]
      : sandbox.label;
  const effortShort = mobileEffortChipLabel(clientType, workspaceSettings);
  const hasStatusStrip =
    connection !== "connected" ||
    Boolean(approvalNotice) ||
    Boolean(sendNotice && !runState);

  return (
    <>
      <footer
        className={`${COMPOSER_DOCK_CLASS} ${workspaceView === "chat" && activeSession ? "" : "hidden"}`}
      >
        <div className={COMPOSER_WIDTH_CLASS}>
          <div
            className={`${COMPOSER_SHELL_CLASS}${runState?.status === "running" ? " is-running" : ""}`}
            data-drop={dragActive ? "true" : "false"}
            onDragEnter={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              setDragActive(true);
            }}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes("Files")) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              setDragActive(true);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node)) return;
              setDragActive(false);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setDragActive(false);
              void addAttachments(filesFromDataTransfer(event.dataTransfer));
            }}
          >
            {queuedTurns.length > 0 && (
              <QueuedTurnsPanel
                items={queuedTurns}
                editingId={editingQueueId}
                editValue={queueDraft}
                onEditValue={setQueueDraft}
                onBeginEdit={(item) => {
                  setEditingQueueId(item.id);
                  setQueueDraft(queueDisplayMessage(item));
                }}
                onCancelEdit={() => {
                  setEditingQueueId("");
                  setQueueDraft("");
                }}
                onSaveEdit={(id, value) => void updateQueuedTurn(id, value)}
                onRemove={removeQueuedTurn}
                onMove={moveQueuedTurn}
                onInsert={insertQueuedTurn}
                onRestore={restoreQueuedTurn}
                insertingId={insertingQueueId}
                connected={connection === "connected"}
              />
            )}
            {queuedTurns.length === 0 && runState && runState.status !== "running" && (
              <RunSummary state={runState} />
            )}
            {completionOpen && (
              <div
                ref={completionListRef}
                role="listbox"
                aria-label="命令与引用补全"
                className="no-scrollbar mb-2 max-h-40 overflow-y-auto rounded-xl border border-border bg-background p-1 text-xs shadow-sm"
              >
                {completionItems.map((entry, index) => {
                  const selected = index === activeCompletionIndex;
                  if (entry.kind === "slash") {
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-completion-index={index}
                        className={`flex w-full flex-col items-start rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                          selected ? "bg-muted ring-1 ring-border/70" : "hover:bg-muted"
                        }`}
                        onMouseEnter={() => setCompletionIndex(index)}
                        onClick={() => applyCompletion(entry)}
                      >
                        <span className="font-medium">{entry.item.name}</span>
                        <span className="text-[10px] text-muted-foreground">
                          {entry.item.title}
                        </span>
                      </button>
                    );
                  }
                  if (entry.kind === "agent") {
                    return (
                      <button
                        key={entry.key}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        data-completion-index={index}
                        className={`flex min-h-11 w-full flex-col items-start rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                          selected ? "bg-muted ring-1 ring-border/70" : "hover:bg-muted"
                        }`}
                        onMouseEnter={() => setCompletionIndex(index)}
                        onClick={() => applyCompletion(entry)}
                      >
                        <span className="flex max-w-full items-center gap-1.5 font-medium">
                          <span
                            aria-hidden="true"
                            className="omni-pulse-dot size-1.5 shrink-0 rounded-full bg-emerald-500 text-emerald-500"
                          />
                          <span className="truncate">
                            代理 · {entry.agent.name} · {entry.agent.id.slice(-8)}
                          </span>
                        </span>
                        <span className="max-w-full truncate text-[11px] text-muted-foreground">
                          主代理转发 · {entry.agent.prompt}
                        </span>
                      </button>
                    );
                  }
                  return (
                    <button
                      key={entry.key}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      data-completion-index={index}
                      className={`flex w-full flex-col items-start rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                        selected ? "bg-muted ring-1 ring-border/70" : "hover:bg-muted"
                      }`}
                      onMouseEnter={() => setCompletionIndex(index)}
                      onClick={() => applyCompletion(entry)}
                    >
                      <span className="font-medium">{entry.item.path}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {entry.item.kind === "content" ? `L${entry.item.line}` : "文件"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
            {dragActive && <div className="composer-drop-hint">松开鼠标即可添加附件</div>}
            {attachments.length > 0 && (
              <div className="composer-attachments">
                {attachments.map((item) => (
                  <div key={item.id} className="composer-attachment">
                    <button
                      type="button"
                      className="flex min-w-0 items-center gap-1.5"
                      aria-label={`预览 ${item.name}`}
                      onClick={() =>
                        preview.open(draftResource(item, preview.project, attachments))
                      }
                    >
                      {item.kind === "image" && item.previewUrl ? (
                        <img src={item.previewUrl} alt="" />
                      ) : item.kind === "image" ? (
                        <Image className="size-4" />
                      ) : (
                        <FileText className="size-4" />
                      )}
                      <span className="min-w-0 truncate" title={item.name}>
                        {item.name}
                      </span>
                    </button>
                    <span className="text-[10px] text-muted-foreground">
                      {item.existingPath ? "已保存" : formatBytes(item.size)}
                    </span>
                    <button
                      type="button"
                      className="grid size-5 place-items-center rounded-full hover:bg-destructive/10 hover:text-destructive"
                      aria-label={`移除 ${item.name}`}
                      onClick={() =>
                        setAttachments((current) => current.filter((file) => file.id !== item.id))
                      }
                    >
                      <X className="size-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {attachError ? (
              <p className="px-2 pb-1 text-[11px] text-destructive">{attachError}</p>
            ) : null}
            {preparingAttachments ? (
              <p
                role="status"
                className="flex items-center gap-1.5 px-2 pb-1 text-xs text-muted-foreground"
              >
                <LoaderCircle className="size-3.5 animate-spin" />
                正在处理附件，大图片会自动压缩…
              </p>
            ) : null}
            <Textarea
              ref={inputRef}
              rows={2}
              value={input}
              onChange={(e) => {
                const value = e.target.value;
                const caret = e.target.selectionStart ?? value.length;
                setInput(value);
                const mention = mentionQuery(value, caret);
                setMentionRange(mention);
                setSlashOpen(Boolean(slashQuery(value, caret)));
                if (mention && projectId) {
                  void api<{ matches: FileSearchMatch[] }>(
                    `/api/projects/${projectId}/files/search?q=${encodeURIComponent(mention.query || ".")}&content=false`
                  )
                    .then((result) =>
                      setMentionItems(
                        result.matches.filter((item) => item.type !== "directory").slice(0, 8)
                      )
                    )
                    .catch(() => setMentionItems([]));
                } else {
                  setMentionItems([]);
                }
              }}
              onPaste={(event) => {
                const files = filesFromClipboard(event.clipboardData);
                if (!files.length) return;
                event.preventDefault();
                void addAttachments(files);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent?.isComposing) return;
                if (completionOpen) {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCompletionIndex((index) => (index + 1) % completionItems.length);
                    return;
                  }
                  if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCompletionIndex(
                      (index) => (index - 1 + completionItems.length) % completionItems.length
                    );
                    return;
                  }
                  if (
                    e.key === "Tab" ||
                    (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey)
                  ) {
                    const active = completionItems[activeCompletionIndex];
                    if (active) {
                      e.preventDefault();
                      applyCompletion(active);
                      return;
                    }
                  }
                  if (e.key === "Escape") {
                    e.preventDefault();
                    setSlashOpen(false);
                    setMentionRange(null);
                    setMentionItems([]);
                    return;
                  }
                }
                if (
                  !e.shiftKey &&
                  !e.ctrlKey &&
                  !e.metaKey &&
                  !e.altKey &&
                  promptHistory.length > 0 &&
                  !mentionRange &&
                  !slashOpen
                ) {
                  const target = e.currentTarget;
                  const selectionStart = target.selectionStart ?? input.length;
                  const selectionEnd = target.selectionEnd ?? input.length;
                  const recalling = historyIndex !== null && input === promptHistory[historyIndex];
                  if (e.key === "ArrowUp") {
                    const onFirstLine =
                      selectionStart === selectionEnd &&
                      !input.slice(0, selectionStart).includes("\n");
                    if (input === "" || (recalling && onFirstLine)) {
                      const nextIndex = recalling
                        ? Math.min(historyIndex + 1, promptHistory.length - 1)
                        : 0;
                      const nextText = promptHistory[nextIndex];
                      if (nextText !== undefined) {
                        e.preventDefault();
                        if (!recalling) historyDraftRef.current = input;
                        setHistoryIndex(nextIndex);
                        setInput(nextText);
                        return;
                      }
                    }
                  } else if (e.key === "ArrowDown" && recalling) {
                    const onLastLine =
                      selectionStart === selectionEnd &&
                      !input.slice(selectionEnd).includes("\n");
                    if (onLastLine) {
                      e.preventDefault();
                      if (historyIndex === 0) {
                        setHistoryIndex(null);
                        setInput(historyDraftRef.current);
                      } else {
                        const nextIndex = historyIndex - 1;
                        setHistoryIndex(nextIndex);
                        setInput(promptHistory[nextIndex] ?? historyDraftRef.current);
                      }
                      return;
                    }
                  }
                }
                const sendKey = workspaceSettings.sendWithEnter
                  ? e.key === "Enter" && !e.shiftKey
                  : e.key === "Enter" && (e.ctrlKey || e.metaKey);
                if (sendKey) {
                  e.preventDefault();
                  send();
                }
              }}
              className={COMPOSER_TEXTAREA_CLASS}
              title={
                workspaceSettings.sendWithEnter
                  ? "Enter 发送，Shift+Enter 换行"
                  : "Ctrl/Cmd+Enter 发送"
              }
              placeholder={`在 ${activeProject?.name ?? "当前工程"} 中询问 ${clientName(clientType)}...`}
            />

            {/* Unified Responsive Command Bar (100% feature & visual parity across Desktop and Mobile) */}
            <div className="mt-2 flex flex-col gap-1.5">
              {hasStatusStrip ? (
                <div className="flex flex-wrap items-center gap-1.5 px-0.5">
                  {connection !== "connected" ? (
                    <StatusChip
                      icon={
                        connection === "connecting" || connection === "reconnecting"
                          ? LoaderCircle
                          : WifiOff
                      }
                      iconClassName={
                        connection === "connecting" || connection === "reconnecting"
                          ? "animate-spin text-amber-500"
                          : "text-red-500"
                      }
                      title={
                        connection === "connecting"
                          ? "WebSocket 连接中"
                          : connection === "reconnecting"
                            ? `正在恢复连接（第 ${Math.max(1, reconnectAttempt)} 次）`
                            : "连接多次未恢复，仍会继续重试"
                      }
                      label={connection === "reconnecting" ? "重连中" : "未连接"}
                    />
                  ) : null}
                  {approvalNotice ? (
                    <StatusChip
                      icon={ShieldQuestion}
                      iconClassName="text-amber-600"
                      title={approvalNotice}
                      label={`待审批 ${pendingApprovals.length}`}
                    />
                  ) : null}
                  {sendNotice && !runState ? (
                    <span className="min-w-0 truncate text-xs text-foreground/80">
                      {sendNotice}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="flex items-center gap-1.5">
                {/* Left Unified Tactile Pills */}
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto">
                  <button
                    ref={modelBtnRef}
                    type="button"
                    aria-label="选择模型与供应商"
                    aria-haspopup="dialog"
                    aria-expanded={activeSheet === "model"}
                    title={
                      selectedProvider?.name
                        ? `${clientName(clientType)} · ${selectedProvider.name}${model ? ` · ${model}` : ""}`
                        : "选择模型与供应商"
                    }
                    onClick={() => openPanel(activeSheet === "model" ? "none" : "model")}
                    className={`omni-mobile-chip min-w-0 max-w-[66%] shrink sm:max-w-[22rem]${activeSheet === "model" ? " is-open" : ""}`}
                  >
                    <ClientIcon client={clientType} className="size-3.5 shrink-0" />
                    <span className="min-w-0 truncate font-mono text-[12px] font-medium">
                      {model || selectedProvider?.model || selectedProvider?.name || "模型"}
                    </span>
                    {selectedProvider?.name && (model || selectedProvider.model) ? (
                      <span className="hidden max-w-[8.5rem] truncate text-[11px] font-normal text-muted-foreground sm:inline">
                        · {selectedProvider.name}
                      </span>
                    ) : null}
                    <ChevronDown className="size-3 shrink-0 opacity-50" />
                  </button>

                  <button
                    ref={effortBtnRef}
                    type="button"
                    aria-label="选择思考等级"
                    aria-haspopup="dialog"
                    aria-expanded={activeSheet === "effort"}
                    title={`思考等级：${effortShort}`}
                    onClick={() => openPanel(activeSheet === "effort" ? "none" : "effort")}
                    className={`omni-mobile-chip shrink-0 px-2.5${activeSheet === "effort" ? " is-open" : ""}`}
                  >
                    <Brain className="size-3.5 shrink-0 opacity-75" />
                    <span className="hidden text-[12px] text-muted-foreground sm:inline">思考</span>
                    <span className="text-[12px]">{effortShort}</span>
                    <ChevronDown className="hidden size-3 shrink-0 opacity-50 sm:inline" />
                  </button>
                </div>

                {/* Right Unified Action Cluster */}
                <div className="flex shrink-0 items-center gap-1">
                  <input
                    ref={attachInputRef}
                    type="file"
                    multiple
                    className="hidden"
                    onChange={(event) => {
                      const files = event.target.files ? [...event.target.files] : [];
                      event.target.value = "";
                      void addAttachments(files);
                    }}
                  />
                  {(input.trim() || attachments.length > 0) && (
                    <span
                      className="composer-meta hidden font-mono text-[11px] md:inline"
                      title={contextEstimate}
                    >
                      {contextEstimate}
                    </span>
                  )}
                  <PromptTemplatePicker
                    disabled={!activeSession}
                    onInsert={(text) => setInput((current) => joinInsertedTemplate(current, text))}
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-8 rounded-full"
                    aria-label="添加附件"
                    title="添加附件，也可拖入或粘贴图片"
                    disabled={preparingAttachments}
                    onClick={() => attachInputRef.current?.click()}
                  >
                    <Paperclip className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className={
                      input.trim() ? "inline-flex size-8 rounded-full" : "hidden size-8 rounded-full sm:inline-flex"
                    }
                    aria-label="强化提示词"
                    title="强化提示词，让请求更具体"
                    disabled={!input.trim() || enhanceBusy}
                    onClick={() => openEnhance()}
                  >
                    {enhanceBusy ? (
                      <LoaderCircle className="size-4 animate-spin" />
                    ) : (
                      <Sparkles className="size-4" />
                    )}
                  </Button>
                  <button
                    ref={toolsBtnRef}
                    type="button"
                    aria-label="运行权限与更多工具"
                    aria-haspopup="dialog"
                    aria-expanded={activeSheet === "tools"}
                    title={`${workspaceSettings.executionMode === "plan" ? "Plan：只读规划" : "Execute：按当前权限执行"} · ${permissionSummary}`}
                    onClick={() => openPanel(activeSheet === "tools" ? "none" : "tools")}
                    className={`relative inline-flex h-8 shrink-0 items-center justify-center rounded-full text-foreground transition-all sm:gap-1.5 sm:px-2.5 ${
                      activeSheet === "tools"
                        ? "omni-mobile-chip is-open w-8 sm:w-auto"
                        : "w-8 hover:bg-muted sm:w-auto sm:bg-foreground/[0.05] sm:hover:bg-foreground/[0.085]"
                    }`}
                  >
                    <SlidersHorizontal className="size-4 sm:hidden" />
                    <SandboxIcon className="hidden size-3.5 shrink-0 opacity-75 sm:inline" />
                    <span className="hidden max-w-[10.5rem] truncate text-[12px] font-medium sm:inline">
                      {workspaceSettings.executionMode === "plan" ? "Plan" : "Execute"}
                      <span className="hidden font-normal text-muted-foreground lg:inline">
                        {" "}
                        · {permissionSummary}
                      </span>
                    </span>
                    <ChevronDown className="hidden size-3 shrink-0 opacity-50 sm:inline" />
                    {workspaceSettings.executionMode === "plan" ? (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-foreground sm:hidden"
                      />
                    ) : null}
                  </button>
                  {runState?.status === "running" && !blockReason ? (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-8 rounded-full text-destructive hover:bg-destructive/10"
                      aria-label="停止当前任务"
                      onClick={cancelTurn}
                    >
                      <Square className="size-3.5 fill-current" />
                    </Button>
                  ) : null}
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span
                        tabIndex={0}
                        className="inline-flex"
                        aria-label={blockReason ?? sendLabel}
                      >
                        <MagneticPull
                          disabled={Boolean(blockReason) && runState?.status !== "running"}
                        >
                          <KokonutSendButton
                            responding={runState?.status === "running"}
                            canSend={!blockReason}
                            preparing={preparingAttachments}
                            queueOnly={queueOnly}
                            label={blockReason ?? sendLabel}
                            onSend={send}
                            onStop={cancelTurn}
                            className="ml-0.5"
                          />
                        </MagneticPull>
                      </span>
                    </TooltipTrigger>
                    <TooltipContent>
                      {blockReason ??
                        (queueOnly ? "加入队列，当前任务结束后自动发送；空闲时立即发送" : sendLabel)}
                    </TooltipContent>
                  </Tooltip>
                </div>
              </div>
            </div>
          </div>
        </div>
      </footer>

      <HostRegion name="shell.mobileComposer">
      <MobileModelProviderSheet
        open={activeSheet === "model"}
        onClose={() => openPanel("none")}
        anchorRef={modelBtnRef}
        clientType={clientType}
        onClientChange={onClientChange}
        clientLocked={Boolean(activeSession)}
        hasConversation={hasConversation}
        running={runState?.status === "running"}
        providerId={providerId}
        setProviderId={setProviderId}
        providers={providers}
        selectedProvider={selectedProvider}
        model={model}
        setModel={setModel}
        availableModels={availableModels}
      />
      <MobileEffortSheet
        open={activeSheet === "effort"}
        onClose={() => openPanel("none")}
        anchorRef={effortBtnRef}
        clientType={clientType}
        settings={workspaceSettings}
        onChange={saveWorkspaceSettings}
      />
      <MobileToolsSheet
        open={activeSheet === "tools"}
        onClose={() => openPanel("none")}
        anchorRef={toolsBtnRef}
        clientType={clientType}
        settings={workspaceSettings}
        onChange={saveWorkspaceSettings}
        canEnhance={Boolean(input.trim()) && !enhanceBusy}
        onEnhance={() => openEnhance()}
        onAttach={() => attachInputRef.current?.click()}
        homePath={selectedProvider?.runtimeHome || runtimeClientHome}
      />
      </HostRegion>
      <PromptEnhanceDialog
        open={enhanceOpen}
        original={enhanceOriginal}
        enhanced={enhanceText}
        busy={enhanceBusy}
        error={enhanceError}
        model={enhanceModel}
        clientType={clientType}
        onOpenChange={setEnhanceOpen}
        onChangeEnhanced={setEnhanceText}
        onApply={() => {
          if (!enhanceText.trim()) return;
          setInput(enhanceText.trim());
          setEnhanceOpen(false);
        }}
        onStart={() => void runEnhance()}
        onRetry={() => void runEnhance()}
      />
    </>
  );
}
