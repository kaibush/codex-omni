import {
  CLIENTS,
  clientName,
  clientType as normalizeClientType,
  type ClaudeOptions,
  type ClientType,
  type CodexReasoningEffort
} from "@codex-omni/protocol";
import { ClientIcon } from "@/components/ClientIcon";
import { claudePermissionLabels } from "./ClaudeRuntimeFields";
import { CODEX_EFFORT_OPTIONS } from "./RuntimeSettingsTabs";
import {
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction
} from "react";
import {
  Brain,
  ChevronDown,
  Cpu,
  FileText,
  Image,
  ListPlus,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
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
import { RunSummary, RuntimeOptionsPanel, sandboxMeta, StatusChip } from "./WorkspaceStatus";
import type { ConnectionState, RunState } from "./workspace-model";
import type { WorkspaceSettings } from "./SettingsDialog";
import { PromptEnhanceDialog } from "./PromptEnhanceDialog";
import { PromptTemplatePicker } from "./PromptTemplatePicker";
import { RefreshModelsButton } from "./RefreshModelsButton";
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
  continuationOpen = false
}: {
  clientType?: ClientType;
  onClientChange?: (client: ClientType) => void;
  workspaceView: "chat" | "files" | "git" | "terminal" | "terminal-chat";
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
  insertingQueueId: string;
  selectedProvider: Provider | undefined;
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
  const [enhanceBusy, setEnhanceBusy] = useState(false);
  const preview = useChatPreview();
  const [enhanceOriginal, setEnhanceOriginal] = useState("");
  const [enhanceText, setEnhanceText] = useState("");
  const [enhanceError, setEnhanceError] = useState("");
  const [enhanceModel, setEnhanceModel] = useState("");
  const [mobileSheet, setMobileSheet] = useState<"none" | "model" | "effort" | "tools">("none");
  const queueOnly = workspaceSettings.sendMode === "queue";
  const sendLabel = queueOnly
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
  useEffect(() => {
    if (continuationOpen) setMobileSheet("none");
  }, [continuationOpen]);
  const sandbox = sandboxMeta(workspaceSettings.sandbox);
  const SandboxIcon = sandbox.icon;
  const runtimeButtonRef = useRef<HTMLButtonElement>(null);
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
                insertingId={insertingQueueId}
                connected={connection === "connected"}
              />
            )}
            {runState && runState.status !== "running" && <RunSummary state={runState} />}
            {(mentionRange || slashOpen) && (
              <div className="mb-2 max-h-40 overflow-y-auto rounded-lg border border-border bg-background p-1 text-xs shadow-sm">
                {slashOpen &&
                  sortSlashCommands([...SLASH_COMMANDS, ...extraSlashCommands])
                    .filter((item) =>
                      item.name.startsWith(
                        slashQuery(input, inputRef.current?.selectionStart ?? input.length) ?? "/"
                      )
                    )
                    .map((item) => (
                      <button
                        key={item.name}
                        type="button"
                        className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-muted"
                        onClick={() => {
                          setInput(`${item.name} `);
                          setSlashOpen(false);
                          inputRef.current?.focus();
                        }}
                      >
                        <span className="font-medium">{item.name}</span>
                        <span className="text-[10px] text-muted-foreground">{item.title}</span>
                      </button>
                    ))}
                {mentionRange &&
                  mentionItems.map((item) => (
                    <button
                      key={`${item.kind}:${item.path}:${item.line ?? 0}`}
                      type="button"
                      className="flex w-full flex-col items-start rounded-md px-2 py-1.5 text-left hover:bg-muted"
                      onClick={() => {
                        const caret = inputRef.current?.selectionStart ?? input.length;
                        setInput(insertAt(input, mentionRange.start, caret, `@${item.path} `));
                        setMentionRange(null);
                        setMentionItems([]);
                        inputRef.current?.focus();
                      }}
                    >
                      <span className="font-medium">{item.path}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {item.kind === "content" ? `L${item.line}` : "文件"}
                      </span>
                    </button>
                  ))}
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
            {/* Mobile / iOS Native-Feel Control Bar (< 640px) */}
            <div className="composer-mobile-bar mt-2 flex-col gap-1.5">
              {(connection !== "connected" ||
                approvalNotice ||
                queuedTurns.length > 0 ||
                (sendNotice && !runState)) && (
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
                  {queuedTurns.length > 0 ? (
                    <StatusChip
                      icon={ListPlus}
                      title={`待发送队列 ${queuedTurns.length} 条`}
                      label={`队列 ${queuedTurns.length}`}
                    />
                  ) : null}
                  {sendNotice && !runState ? (
                    <span className="min-w-0 truncate text-xs text-primary">{sendNotice}</span>
                  ) : null}
                </div>
              )}
              <div className="flex items-center gap-1">
                <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
                  <button
                    type="button"
                    aria-label="选择模型与供应商"
                    onClick={() => setMobileSheet("model")}
                    className="omni-mobile-chip min-w-0 max-w-[68%] shrink"
                  >
                    <ClientIcon client={clientType} className="size-3.5 shrink-0" />
                    <span className="min-w-0 truncate font-mono text-[12px]">
                      {model || selectedProvider?.model || selectedProvider?.name || "模型"}
                    </span>
                    <ChevronDown className="size-3 shrink-0 opacity-50" />
                  </button>
                  <button
                    type="button"
                    aria-label="选择思考等级"
                    onClick={() => setMobileSheet("effort")}
                    className="omni-mobile-chip shrink-0 px-2"
                  >
                    <Brain className="size-3.5 shrink-0 opacity-75" />
                    <span className="text-[12px]">
                      {mobileEffortChipLabel(clientType, workspaceSettings)}
                    </span>
                  </button>
                </div>
                <div className="flex shrink-0 items-center gap-0.5">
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
                    disabled={preparingAttachments}
                    onClick={() => attachInputRef.current?.click()}
                  >
                    <Paperclip className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="relative size-8 rounded-full"
                    aria-label="运行权限与更多工具"
                    onClick={() => setMobileSheet("tools")}
                  >
                    <SlidersHorizontal className="size-4" />
                    {workspaceSettings.executionMode === "plan" ? (
                      <span
                        aria-hidden="true"
                        className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-foreground"
                      />
                    ) : null}
                  </Button>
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
                </div>
              </div>
            </div>

            {/* Desktop Kinetic Command Deck Toolbar (>= 640px) */}
            <div className="composer-toolbar composer-toolbar-desktop">
              <div className="composer-context">
                <Select
                  value={clientType}
                  onValueChange={(value) => onClientChange?.(value as ClientType)}
                  disabled={Boolean(activeSession) || runState?.status === "running"}
                >
                  <SelectTrigger
                    className="composer-select h-8 w-auto min-w-0 rounded-lg"
                    aria-label="客户端"
                    title={activeSession ? "对话客户端已固定；切换客户端请新建对话" : "选择客户端"}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CLIENTS.map((client) => (
                      <SelectItem key={client.id} value={client.id}>
                        <ClientIcon client={client.id} className="size-3.5" />
                        <span className="truncate">{client.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select
                  value={providerId}
                  onValueChange={setProviderId}
                  disabled={runState?.status === "running"}
                >
                  <SelectTrigger
                    aria-label="供应商"
                    className="composer-select w-auto min-w-0 max-w-[7.5rem] overflow-hidden sm:max-w-[11rem]"
                    title={
                      selectedProvider?.name ? `供应商：${selectedProvider.name}` : "选择供应商"
                    }
                  >
                    <SelectValue placeholder="供应商" />
                  </SelectTrigger>
                  <SelectContent>
                    {providers?.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <ClientIcon client={normalizeClientType(p.kind)} className="size-3.5" />
                        <span className="truncate">{p.name}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={model} onValueChange={setModel} disabled={!availableModels.length}>
                  <SelectTrigger
                    aria-label="模型"
                    className="composer-select w-auto min-w-0 max-w-[8.5rem] overflow-hidden sm:max-w-[13rem]"
                    title={model ? `模型：${model}` : "选择模型"}
                  >
                    <Cpu className="size-3.5 shrink-0 text-muted-foreground" />
                    <SelectValue placeholder={selectedProvider?.model || "模型"} />
                  </SelectTrigger>
                  <SelectContent>
                    {(model && !availableModels.includes(model)
                      ? [model, ...availableModels]
                      : availableModels
                    ).map((item) => (
                      <SelectItem key={item} value={item}>
                        <span className="truncate">{item}</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <RefreshModelsButton
                  providerId={selectedProvider?.id}
                  providerName={selectedProvider?.name}
                />
                {clientType === "claude-code" ? (
                  <Select
                    value={
                      workspaceSettings.claude?.thinking === "disabled"
                        ? "disabled"
                        : (workspaceSettings.claude?.effort ?? "high")
                    }
                    onValueChange={(value) => {
                      const currentClaude = workspaceSettings.claude ?? {};
                      const nextClaude: ClaudeOptions =
                        value === "disabled"
                          ? { ...currentClaude, thinking: "disabled" }
                          : {
                              ...currentClaude,
                              thinking: "adaptive",
                              effort: value as NonNullable<ClaudeOptions["effort"]>
                            };
                      void saveWorkspaceSettings({
                        ...workspaceSettings,
                        claude: nextClaude
                      });
                    }}
                  >
                    <SelectTrigger
                      aria-label="思考等级"
                      className="composer-select composer-effort-select h-8 w-auto min-w-0 rounded-lg"
                      title="思考等级（Claude Code）"
                    >
                      <Brain className="size-3.5 shrink-0 text-muted-foreground" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="disabled">关闭思考</SelectItem>
                      <SelectItem value="low">思考 · 低</SelectItem>
                      <SelectItem value="medium">思考 · 中</SelectItem>
                      <SelectItem value="high">思考 · 高</SelectItem>
                      <SelectItem value="xhigh">思考 · 更高</SelectItem>
                      <SelectItem value="max">思考 · 最高</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <Select
                    value={workspaceSettings.reasoningEffort || "default"}
                    onValueChange={(value) => {
                      void saveWorkspaceSettings({
                        ...workspaceSettings,
                        reasoningEffort:
                          value === "default" ? "" : (value as CodexReasoningEffort)
                      });
                    }}
                  >
                    <SelectTrigger
                      aria-label="思考等级"
                      className="composer-select composer-effort-select h-8 w-auto min-w-0 rounded-lg"
                      title="思考等级（Codex；选择默认时跟随配置或模型默认）"
                    >
                      <Brain className="size-3.5 shrink-0 text-muted-foreground" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CODEX_EFFORT_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.value === "default" || option.value === "none"
                            ? option.label
                            : `思考 · ${option.shortLabel}`}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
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
                {queuedTurns.length > 0 ? (
                  <StatusChip
                    icon={ListPlus}
                    title={`待发送队列 ${queuedTurns.length} 条`}
                    label={`队列 ${queuedTurns.length}`}
                  />
                ) : null}
                {sendNotice && !runState ? (
                  <span className="min-w-0 truncate text-xs text-primary">{sendNotice}</span>
                ) : null}
              </div>
              <div className="composer-actions">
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
                  <span className="composer-meta" title={contextEstimate}>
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
                  className="size-8 rounded-lg"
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
                  className="size-8 rounded-lg"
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
                <div className="relative z-10 shrink-0">
                  <Button
                    ref={runtimeButtonRef}
                    aria-label="运行设置"
                    type="button"
                    variant="outline"
                    className="composer-runtime-btn h-8 rounded-lg px-2.5"
                    title={`${workspaceSettings.executionMode === "plan" ? "Plan：只读规划" : "Execute：按当前权限执行"} · ${clientType === "claude-code" ? claudePermissionLabels[workspaceSettings.claude?.permissionMode ?? "default"] : sandbox.label}`}
                    aria-haspopup="dialog"
                    aria-expanded={runtimeOptionsOpen}
                    onClick={() => setRuntimeOptionsOpen((value) => !value)}
                  >
                    <SandboxIcon className="size-3.5" />
                    <span className="composer-runtime-label">
                      {workspaceSettings.executionMode === "plan" ? "Plan" : "Execute"}
                      <span className="text-muted-foreground">
                        {" "}
                        ·{" "}
                        {clientType === "claude-code"
                          ? claudePermissionLabels[
                              workspaceSettings.claude?.permissionMode ?? "default"
                            ]
                          : sandbox.label}
                      </span>
                    </span>
                  </Button>
                  {runtimeOptionsOpen && (
                    <RuntimeOptionsPanel
                      clientType={clientType}
                      settings={workspaceSettings}
                      onChange={saveWorkspaceSettings}
                      onClose={() => setRuntimeOptionsOpen(false)}
                      homePath={selectedProvider?.runtimeHome || runtimeClientHome}
                      anchorRef={runtimeButtonRef}
                    />
                  )}
                </div>
                {runState?.status === "running" && !blockReason && (
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 rounded-full text-destructive hover:bg-destructive/10"
                    aria-label="停止当前任务"
                    onClick={cancelTurn}
                  >
                    <Square className="size-3.5 fill-current" />
                  </Button>
                )}
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      tabIndex={0}
                      className="inline-flex"
                      aria-label={blockReason ?? sendLabel}
                    >
                      <MagneticPull disabled={Boolean(blockReason) && runState?.status !== "running"}>
                        <KokonutSendButton
                          responding={runState?.status === "running"}
                          canSend={!blockReason}
                          preparing={preparingAttachments}
                          queueOnly={queueOnly}
                          label={blockReason ?? sendLabel}
                          onSend={send}
                          onStop={cancelTurn}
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
      </footer>
      <MobileModelProviderSheet
        open={mobileSheet === "model"}
        onClose={() => setMobileSheet("none")}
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
        open={mobileSheet === "effort"}
        onClose={() => setMobileSheet("none")}
        clientType={clientType}
        settings={workspaceSettings}
        onChange={saveWorkspaceSettings}
      />
      <MobileToolsSheet
        open={mobileSheet === "tools"}
        onClose={() => setMobileSheet("none")}
        clientType={clientType}
        settings={workspaceSettings}
        onChange={saveWorkspaceSettings}
        canEnhance={Boolean(input.trim()) && !enhanceBusy}
        onEnhance={() => openEnhance()}
        onAttach={() => attachInputRef.current?.click()}
        homePath={selectedProvider?.runtimeHome || runtimeClientHome}
      />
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
