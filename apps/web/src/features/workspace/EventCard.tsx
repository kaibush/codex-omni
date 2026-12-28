import {HostRegion} from "@/kernel/extensions";
import { ApprovalPrompt, type ApprovalHandler } from "./ApprovalPrompt";
import { clientName, type ClientType } from "@codex-omni/protocol";
import { ClientIcon } from "@/components/ClientIcon";
import { KokonutWaveText } from "@/components/ui/motion-primitives";
import {
  Children,
  isValidElement,
  memo,
  useMemo,
  useEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode
} from "react";
import {
  Brain,
  Check,
  ChevronRight,
  CircleAlert,
  CircleHelp,
  Copy,
  CornerUpLeft,
  Download,
  FileCode2,
  FilePlus,
  GitFork,
  Image,
  Info,
  Keyboard,
  Link2,
  ListChecks,
  LoaderCircle,
  MoreHorizontal,
  Pencil,
  Quote,
  RotateCcw,
  ScrollText,
  SquareTerminal,
  User,
  Wrench,
  type LucideIcon
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Highlight, themes, type Language } from "prism-react-renderer";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import "katex/dist/katex.min.css";
import { copyTextToClipboard } from "@/lib/clipboard";
import { toast } from "sonner";
import { useTheme } from "@/context/theme-provider";
import { formatDateTime, formatMessageTime } from "@/lib/utils";
import {
  classifyRuntimeNotice,
  collabCardDetails,
  collabToolLabel,
  isCollabTool,
  isCommandTool,
  isCompactionTool,
  isPlanTool,
  isRuntimePlaceholder,
  isUserInputTool,
  isViewImageTool,
  isWriteStdinTool,
  parsePlanItems,
  parseUserInputQuestions,
  toolCallOutput,
  toolCallRequest,
  toolCallTitle,
  viewImagePath,
  writeStdinDetails
} from "@/lib/tool-event";
import type { TimelineItem } from "@/types";
import { BoundedImage } from "./BoundedImage";
import { ChatPreviewImage, ChatPreviewLink, useChatPreview } from "./ChatPreview";
import { chatFileResource } from "./chat-preview";
import { GitDiffView } from "./GitDiffView";
import { MermaidBlock } from "./MermaidBlock";
import { VirtualLog } from "./VirtualLog";
import { fileChangeEntries } from "./file-change";
import { mediaUrl, resolveOpenableFilePath } from "./file-workspace";
import { downloadTextFile, linkFileRefs, snippetFileName } from "./markdown-refs";
import {
  timelineAttachments,
  visibleUserMessageText,
  type QueuedAttachmentMeta
} from "./composer-attachments";

function EventTime({ value, className }: { value: number; className?: string }) {
  const date = new Date(value);
  if (!Number.isFinite(value) || Number.isNaN(date.getTime())) return null;
  return (
    <time
      className={["event-time", className].filter(Boolean).join(" ")}
      dateTime={date.toISOString()}
      title={formatDateTime(value)}
    >
      {formatMessageTime(value)}
    </time>
  );
}

function CollapseIcon({ open }: { open: boolean }) {
  return (
    <span className="collapse-icon" aria-hidden="true">
      <ChevronRight className={`transition-transform ${open ? "rotate-90" : ""}`} />
    </span>
  );
}

type CopyButtonVariant = "message" | "code" | "tool";

function CopyButton({ text, variant = "tool" }: { text: string; variant?: CopyButtonVariant }) {
  const [copied, setCopied] = useState(false);
  const resetTimer = useRef<number | null>(null);
  useEffect(
    () => () => {
      if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
    },
    []
  );
  const label = variant === "message" ? "复制整条消息" : variant === "code" ? "复制代码" : "复制";
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      className={variant === "tool" ? "tool-copy-btn" : `copy-button copy-button-${variant}`}
      aria-label={copied ? `${label}成功` : label}
      title={copied ? "已复制" : label}
      disabled={!text}
      onClick={(event) => {
        event.stopPropagation();
        void copyTextToClipboard(text).then((success) => {
          if (!success) {
            toast.error("复制失败，可长按文字选择后复制");
            return;
          }
          setCopied(true);
          if (resetTimer.current !== null) window.clearTimeout(resetTimer.current);
          resetTimer.current = window.setTimeout(() => setCopied(false), 1400);
        });
      }}
    >
      <Icon aria-hidden="true" />
      {variant !== "message" ? <span>{copied ? "已复制" : "复制"}</span> : null}
    </button>
  );
}

function reactNodeText(node: ReactNode): string {
  return Children.toArray(node)
    .map((child) => {
      if (typeof child === "string" || typeof child === "number") return String(child);
      if (isValidElement<{ children?: ReactNode }>(child))
        return reactNodeText(child.props.children);
      return "";
    })
    .join("");
}

function hastNodeText(node: unknown): string {
  if (!node || typeof node !== "object") return "";
  const value = node as { value?: unknown; children?: unknown[] };
  if (typeof value.value === "string") return value.value;
  return Array.isArray(value.children) ? value.children.map(hastNodeText).join("") : "";
}

function codeLanguage(children: ReactNode) {
  for (const child of Children.toArray(children)) {
    if (!isValidElement<{ className?: string }>(child)) continue;
    const match = /(?:^|\s)language-([^\s]+)/.exec(child.props.className ?? "");
    if (match?.[1]) return match[1];
  }
  return "代码";
}

const PRISM_LANGUAGE: Record<string, Language> = {
  ts: "typescript",
  typescript: "typescript",
  js: "javascript",
  javascript: "javascript",
  jsx: "jsx",
  tsx: "tsx",
  sh: "bash",
  bash: "bash",
  shell: "bash",
  zsh: "bash",
  py: "python",
  python: "python",
  json: "json",
  css: "css",
  html: "markup",
  xml: "markup",
  md: "markdown",
  markdown: "markdown",
  yml: "yaml",
  yaml: "yaml",
  diff: "diff",
  go: "go",
  sql: "sql"
};

function MarkdownCodeBlock(props:Parameters<typeof OriginalCodeBlock>[0]){
  return <HostRegion name="chat.codeBlock" data={{code:props.rawCode??(hastNodeText(props.node)||reactNodeText(props.children)),language:props.rawLanguage??codeLanguage(props.children)}}><OriginalCodeBlock {...props}/></HostRegion>;
}
function OriginalCodeBlock({
  children,
  node,
  onCreateFile,
  rawCode,
  rawLanguage
}: ComponentProps<"pre"> &
  ExtraProps & {
    onCreateFile?: ((content: string, language: string) => void) | undefined;
    rawCode?: string | undefined;
    rawLanguage?: string | undefined;
  }) {
  const { resolvedTheme } = useTheme();
  const preview = useChatPreview();
  const [expanded, setExpanded] = useState(false);
  const code = (rawCode ?? (hastNodeText(node) || reactNodeText(children))).replace(/\n$/, "");
  const language = rawLanguage ?? codeLanguage(children);
  const lines = code.split("\n");
  const collapsed = lines.length > 24 && !expanded;
  const shown = collapsed ? lines.slice(0, 24).join("\n") : code;
  const compactSingleLine = lines.length === 1 && code.length <= 160;
  if (language.toLowerCase() === "mermaid") {
    return (
      <div className="markdown-code-block mermaid-code-block">
        <div className="markdown-code-head">
          <span className="markdown-code-language">mermaid</span>
          <CopyButton text={code} variant="code" />
        </div>
        <MermaidBlock code={code} />
      </div>
    );
  }
  const html = /^html?$/i.test(language);
  if (compactSingleLine && !html) {
    return (
      <div className="markdown-code-inline-block">
        <code>{code}</code>
        <CopyButton text={code} variant="code" />
      </div>
    );
  }
  return (
    <div className="markdown-code-block">
      <div className="markdown-code-head">
        <span className="markdown-code-language">{language}</span>
        <span className="flex items-center gap-1">
          <span className="text-[10px] text-muted-foreground">{lines.length} 行</span>
          {html && (
            <button
              type="button"
              className="copy-button copy-button-code"
              onClick={() => preview.open({ kind: "html", title: "snippet.html", content: code })}
            >
              预览 HTML
            </button>
          )}
          {lines.length > 24 ? (
            <button
              type="button"
              className="copy-button copy-button-code"
              onClick={() => setExpanded((value) => !value)}
            >
              {collapsed ? `展开 ${lines.length} 行` : "收起"}
            </button>
          ) : null}
          <button
            type="button"
            className="copy-button copy-button-code"
            aria-label="下载代码"
            onClick={() => downloadTextFile(snippetFileName(language), code)}
          >
            <Download className="size-3" />
            下载
          </button>
          {onCreateFile ? (
            <button
              type="button"
              className="copy-button copy-button-code"
              aria-label="在项目中创建文件"
              title="在项目中创建文件"
              onClick={() => onCreateFile(code, language)}
            >
              <FilePlus className="size-3" />
              创建
            </button>
          ) : null}
          <CopyButton text={code} variant="code" />
        </span>
      </div>
      <Highlight
        theme={resolvedTheme === "dark" ? themes.oneDark : themes.oneLight}
        code={shown}
        language={PRISM_LANGUAGE[language.toLowerCase()] ?? "markup"}
      >
        {({ className, style, tokens, getLineProps, getTokenProps }) => (
          <div className={collapsed ? "markdown-code-fade" : undefined}>
            <pre className={className} style={{ ...style, backgroundColor: "transparent" }}>
              {tokens.map((line, lineIndex) => (
                <div key={lineIndex} {...getLineProps({ line })}>
                  {line.map((token, tokenIndex) => (
                    <span key={tokenIndex} {...getTokenProps({ token })} />
                  ))}
                </div>
              ))}
            </pre>
            {collapsed ? (
              <div className="pointer-events-auto relative z-[1] flex justify-center pb-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setExpanded(true)}
                  className="inline-flex h-6 items-center gap-1 rounded-full border border-border bg-background/98 px-3 font-mono text-[11px] font-medium text-foreground shadow-sm transition-transform hover:-translate-y-0.5 active:scale-95"
                >
                  展开剩余 {lines.length - 24} 行
                </button>
              </div>
            ) : null}
          </div>
        )}
      </Highlight>
    </div>
  );
}

function hasMarkdownMath(text: string) {
  return /\$\$[\s\S]+?\$\$|\$[^$\n]+\$|\\\[|\\\(/.test(text);
}

/** Close an unclosed fenced code block temporarily so streaming Markdown stays readable. */
function stabilizeStreamingMarkdown(text: string) {
  const fences = text.match(/^[ \t]{0,3}```/gm);
  if (fences && fences.length % 2 === 1) {
    return `${text}\n\`\`\``;
  }
  return text;
}

/**
 * Detects when an assistant replied with a raw, unfenced standalone code document
 * (e.g. "只输出完整 HTML 代码" producing `<!DOCTYPE html>...</html>` without ``` fences).
 * Rendering it directly via MarkdownCodeBlock preserves newlines, syntax highlighting,
 * 24-line folding, copy/download/create-file actions, and live HTML preview.
 */
function detectStandaloneRawDocument(
  text: string,
  streaming = false
): { language: string; code: string } | null {
  const trimmed = text.trim();
  if (!trimmed || /^(`{3,}|~{3,})/.test(trimmed)) return null;

  // 1. Standalone HTML document
  if (/^<!doctype\s+html\b/i.test(trimmed) || /^<html[\s>]/i.test(trimmed)) {
    if (
      streaming ||
      trimmed.includes("\n") ||
      /<\/?(head|body|style|script|html|meta|title|canvas|div)\b/i.test(trimmed)
    ) {
      return { language: "html", code: trimmed };
    }
  }

  // 2. Standalone SVG document
  if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(trimmed)) {
    if (streaming || /<\/svg>\s*$/i.test(trimmed)) {
      return { language: "svg", code: trimmed };
    }
  }

  // 3. Standalone XML document
  if (/^<\?xml\s+/i.test(trimmed) && (streaming || /<\/[a-zA-Z][\w:.-]*>\s*$/.test(trimmed))) {
    return { language: "xml", code: trimmed };
  }

  // 4. Standalone multi-line JSON document (completed only to avoid partial parse cost)
  if (
    !streaming &&
    trimmed.length >= 40 &&
    trimmed.includes("\n") &&
    ((trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]")))
  ) {
    try {
      JSON.parse(trimmed);
      return { language: "json", code: trimmed };
    } catch {
      return null;
    }
  }

  return null;
}

const STREAM_MARKDOWN_MAX_CHARS = 24_000;

const STREAM_MARKDOWN_COMPONENTS: Components = {
  pre: ({ children }) => <pre className="markdown-stream-code">{children}</pre>,
  img: ChatPreviewImage,
  a: ChatPreviewLink
};

const MarkdownContent = memo(function MarkdownContent({
  text,
  streaming = false,
  onCreateFile
}: {
  text: string;
  streaming?: boolean | undefined;
  onCreateFile?: ((content: string, language: string) => void) | undefined;
}) {
  const components = useMemo<Components>(
    () => ({
      pre: (props) => <MarkdownCodeBlock {...props} onCreateFile={onCreateFile} />,
      img: ChatPreviewImage,
      a: ChatPreviewLink
    }),
    [onCreateFile]
  );
  const rawDoc = useMemo(
    () => detectStandaloneRawDocument(text, streaming),
    [text, streaming]
  );
  if (streaming) {
    if (rawDoc) {
      const source =
        rawDoc.code.length > STREAM_MARKDOWN_MAX_CHARS
          ? rawDoc.code.slice(rawDoc.code.length - 16_000)
          : rawDoc.code;
      return (
        <div className="markdown-streaming">
          <pre className="markdown-stream-code">
            <code>{source}</code>
          </pre>
          <span className="stream-cursor" aria-hidden="true" />
        </div>
      );
    }
    if (text.length > STREAM_MARKDOWN_MAX_CHARS) {
      const source = text.slice(text.length - 16_000);
      return (
        <div className="markdown-streaming">
          <pre className="markdown-stream-pre">{source}</pre>
          <span className="stream-cursor" aria-hidden="true" />
        </div>
      );
    }
    return (
      <div className="markdown-streaming">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          urlTransform={(url) => url}
          components={STREAM_MARKDOWN_COMPONENTS}
        >
          {stabilizeStreamingMarkdown(text)}
        </ReactMarkdown>
        <span className="stream-cursor" aria-hidden="true" />
      </div>
    );
  }
  if (rawDoc) {
    return (
      <MarkdownCodeBlock
        rawCode={rawDoc.code}
        rawLanguage={rawDoc.language}
        onCreateFile={onCreateFile}
      />
    );
  }
  const enableMath = hasMarkdownMath(text);
  return (
    <ReactMarkdown
      remarkPlugins={enableMath ? [remarkGfm, remarkMath] : [remarkGfm]}
      rehypePlugins={enableMath ? [[rehypeKatex, { throwOnError: false, strict: "ignore" }]] : []}
      urlTransform={(url) => url}
      components={components}
    >
      {linkFileRefs(text)}
    </ReactMarkdown>
  );
});

function ToolSection({
  icon: Icon,
  label,
  text,
  variant,
  live = false
}: {
  icon: LucideIcon;
  label: string;
  text: string;
  variant: "request" | "output";
  live?: boolean;
}) {
  const liveRef = useRef<HTMLPreElement | null>(null);
  useEffect(() => {
    if (!live) return;
    const node = liveRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [live, text]);
  return (
    <section
      className={`tool-shell${variant === "output" ? " tool-shell-output" : ""}${live ? " is-live" : ""}`}
    >
      <header className="tool-shell-head">
        <span className="tool-label">
          <Icon className="size-4" />
          {label}
          {live ? <span className="omni-pulse-dot ml-1 size-1.5 rounded-full bg-primary" /> : null}
        </span>
        <CopyButton text={text} />
      </header>
      {live ? (
        <pre ref={liveRef} className="tool-shell-body tool-shell-live">
          {text}
        </pre>
      ) : variant === "output" || text.length > 4000 || text.split("\n").length >= 80 ? (
        <VirtualLog text={text} label={label} />
      ) : (
        <pre className="tool-shell-body">{text}</pre>
      )}
    </section>
  );
}

function PlanCard({ data }: { data: unknown }) {
  const items = parsePlanItems(data);
  return (
    <div className="plan-card">
      {items.length ? (
        <ul className="plan-card-list">
          {items.map((item, index) => (
            <li key={`${item.text}-${index}`} className={`plan-card-item is-${item.status}`}>
              {item.status === "completed" ? (
                <Check className="size-3.5" />
              ) : item.status === "in_progress" ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <span className="plan-card-dot" />
              )}
              <span className="plan-card-text">{item.text}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="plan-card-empty">暂无计划步骤。</p>
      )}
    </div>
  );
}

function CollabCard({
  data,
  onOpenThread
}: {
  data: unknown;
  onOpenThread?: ((threadId: string) => boolean | void) | undefined;
}) {
  const details = collabCardDetails(data);
  if (!details.prompt && !details.receivers.length && !details.result) return null;
  return (
    <div className="plan-card">
      {details.receivers.length ? (
        <div className="flex flex-wrap gap-1.5">
          {details.receivers.map((threadId) => (
            <button
              key={threadId}
              type="button"
              className="h-8 max-w-full truncate rounded-lg border border-border bg-card px-2.5 font-mono text-xs text-muted-foreground"
              title={onOpenThread ? "打开子代理线程" : "复制线程 ID"}
              onClick={() => {
                if (!onOpenThread?.(threadId)) void copyTextToClipboard(threadId);
              }}
            >
              {threadId}
            </button>
          ))}
        </div>
      ) : null}
      {details.prompt ? <p className="plan-card-prompt">{details.prompt}</p> : null}
      {details.result && details.result !== details.prompt ? (
        <p className="plan-card-prompt">{details.result}</p>
      ) : null}
    </div>
  );
}

function projectImageSrc(
  projectId: string | undefined,
  path: string,
  projectPath?: string | undefined,
  projectDisplayPath?: string | undefined
) {
  if (!path) return "";
  const opened = resolveOpenableFilePath(path, projectPath, projectDisplayPath);
  if (!opened) return "";
  return opened.external || projectId ? mediaUrl(projectId ?? "", opened.path) : "";
}

function openableFilePath(
  path: string,
  projectPath?: string | undefined,
  projectDisplayPath?: string | undefined
) {
  return resolveOpenableFilePath(path, projectPath, projectDisplayPath)?.path ?? "";
}

function UserAttachmentList({
  attachments,
  projectId,
  projectPath,
  projectDisplayPath
}: {
  attachments: QueuedAttachmentMeta[];
  projectId?: string | undefined;
  projectPath?: string | undefined;
  projectDisplayPath?: string | undefined;
}) {
  const preview = useChatPreview();
  if (!attachments.length) return null;
  return (
    <div className="user-attachments">
      {attachments.map((item) => {
        const relative = openableFilePath(item.path, projectPath, projectDisplayPath) || item.path;
        const src =
          item.kind === "image"
            ? projectImageSrc(projectId, item.path, projectPath, projectDisplayPath)
            : "";
        const open = () =>
          preview.open(
            src
              ? { kind: "image", title: item.name, src }
              : chatFileResource(item.path, null, preview.project, attachments)
          );
        return (
          <figure key={`${item.kind}:${item.path}`} className="user-attachment">
            {src ? (
              <button
                type="button"
                className="max-w-full cursor-zoom-in"
                aria-label={`预览 ${item.name}`}
                onClick={open}
              >
                <BoundedImage src={src} alt={item.name} className="notice-image" />
              </button>
            ) : null}
            <figcaption>
              <button type="button" className="user-attachment-path" onClick={open}>
                {relative}
              </button>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}

function ViewImageCard({
  path,
  projectId,
  projectPath,
  projectDisplayPath,
  onOpenFile,
  onPreview
}: {
  path: string;
  projectId?: string | undefined;
  projectPath?: string | undefined;
  projectDisplayPath?: string | undefined;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  onPreview?: (() => void) | undefined;
}) {
  const [failed, setFailed] = useState(false);
  const src = projectImageSrc(projectId, path, projectPath, projectDisplayPath);
  const name = path.split("/").filter(Boolean).at(-1) || path;
  const openPath = openableFilePath(path, projectPath, projectDisplayPath);
  return (
    <div className="plan-card">
      {src && !failed ? (
        <button
          type="button"
          className="block w-fit max-w-full cursor-zoom-in border-0 bg-transparent p-0"
          aria-label={`预览 ${name}`}
          onClick={() => onPreview?.()}
        >
          <BoundedImage
            src={src}
            alt={name}
            className="notice-image"
            onError={() => setFailed(true)}
          />
        </button>
      ) : null}
      <p className="plan-card-prompt font-mono text-xs text-muted-foreground">{path}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="h-8 self-start rounded-lg border border-border bg-card px-3 text-xs disabled:opacity-50"
          disabled={!src}
          onClick={() => onPreview?.()}
        >
          预览图片
        </button>
        {onOpenFile ? (
          <button
            type="button"
            className="h-8 self-start rounded-lg border border-border bg-card px-3 text-xs disabled:opacity-50"
            disabled={!openPath.trim()}
            onClick={() => {
              if (openPath.trim()) onOpenFile(path, null);
            }}
          >
            在文件中打开
          </button>
        ) : null}
      </div>
    </div>
  );
}

function UserInputCard({
  data,
  onReply
}: {
  data: unknown;
  onReply?: ((text: string) => void) | undefined;
}) {
  const questions = parseUserInputQuestions(data);
  if (!questions.length) return <p className="plan-card-empty">暂无选项。</p>;
  return (
    <div className="plan-card">
      {questions.map((question) => (
        <section key={question.id || question.question} className="space-y-2">
          {question.header ? (
            <p className="text-xs font-medium text-muted-foreground">{question.header}</p>
          ) : null}
          <p className="plan-card-prompt">{question.question}</p>
          <div className="flex flex-col gap-1.5">
            {question.options.map((option) => (
              <button
                key={option.label}
                type="button"
                className="h-auto min-h-8 rounded-lg border border-border bg-card px-3 py-1.5 text-left text-xs"
                onClick={() => {
                  const answer = option.label;
                  if (onReply) onReply(answer);
                  else void copyTextToClipboard(answer);
                }}
              >
                <span className="font-medium">{option.label}</span>
                {option.description ? (
                  <span className="mt-0.5 block text-muted-foreground">{option.description}</span>
                ) : null}
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function NoticeCard({ message, level }: { message: string; level: "info" | "warning" | "error" }) {
  return <p className={`notice-card-body${level === "error" ? " is-error" : ""}`}>{message}</p>;
}

function truncatedLabel(originalLength: unknown) {
  const size = typeof originalLength === "number" ? originalLength : Number(originalLength);
  if (!Number.isFinite(size) || size <= 0) return "加载完整内容";
  return `加载完整内容（${Math.round(size).toLocaleString()} 字符）`;
}

function TruncatedNotice({
  item,
  onLoadFull
}: {
  item: TimelineItem;
  onLoadFull?: (() => void) | undefined;
}) {
  if (!item.data?.previewTruncated || !onLoadFull) return null;
  return (
    <div className="px-3 pb-3">
      <button
        type="button"
        className="h-8 rounded-lg border border-border bg-background px-3 text-xs text-muted-foreground"
        onClick={onLoadFull}
      >
        {truncatedLabel(item.data.originalLength)}
      </button>
    </div>
  );
}

function EventCardLite({
  item,
  height,
  client
}: {
  item: TimelineItem;
  height: number | undefined;
  client: ClientType | undefined;
}) {
  const label =
    item.kind === "user"
      ? "你"
      : item.kind === "assistant"
        ? clientName(client)
        : item.kind === "reasoning"
          ? "Thinking"
          : item.kind === "activity"
            ? "执行过程"
            : item.kind === "approval"
              ? "等待操作确认"
              : item.kind === "file"
                ? "File changes"
                : item.kind === "error"
                  ? "运行失败"
                  : item.kind === "system"
                    ? "系统"
                    : "调用";
  return (
    <article
      data-message-id={item.id}
      data-lite="1"
      className="event-card event-card-lite overflow-hidden"
      style={height ? { height } : undefined}
    >
      <header className="event-title min-w-0">
        {item.kind === "assistant" ? <ClientIcon client={client} /> : null}
        <span className="min-w-0 truncate text-muted-foreground">{label}</span>
      </header>
    </article>
  );
}

type EventCardProps = {
  item: TimelineItem;
  clientType?: ClientType | undefined;
  providerName?: string | undefined;
  defaultOpen?: boolean;
  autoCollapseReasoning?: boolean;
  offloadLiveStream?: boolean;
  hidden?: boolean;
  showProviderLabel?: boolean;
  highlighted?: boolean | undefined;
  projectId?: string | undefined;
  projectPath?: string | undefined;
  projectDisplayPath?: string | undefined;
  onApproval?: ApprovalHandler;
  onStopTask?: ((taskId: string) => void) | undefined;
  onFork?: (() => void) | undefined;
  onRewind?: (() => void) | undefined;
  onOpenFile?: ((path: string, line: number | null) => void) | undefined;
  onOpenThread?: ((threadId: string) => boolean | void) | undefined;
  onReply?: ((text: string) => void) | undefined;
  onEdit?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onQuote?: (() => void) | undefined;
  onCopyLink?: (() => void) | undefined;
  onCreateFile?: ((content: string, language: string) => void) | undefined;
  lite?: boolean | undefined;
  liteHeight?: number | undefined;
  onLoadFull?: (() => void) | undefined;
};

function sameHandler<T>(left: T | undefined, right: T | undefined) {
  return Boolean(left) === Boolean(right);
}

function areEventCardPropsEqual(prev: EventCardProps, next: EventCardProps) {
  return (
    prev.item.id === next.item.id &&
    prev.item.kind === next.item.kind &&
    prev.item.text === next.item.text &&
    prev.item.streaming === next.item.streaming &&
    prev.item.providerId === next.item.providerId &&
    prev.item.messageId === next.item.messageId &&
    prev.item.createdAt === next.item.createdAt &&
    prev.item.data === next.item.data &&
    prev.clientType === next.clientType &&
    prev.highlighted === next.highlighted &&
    prev.defaultOpen === next.defaultOpen &&
    prev.autoCollapseReasoning === next.autoCollapseReasoning &&
    prev.offloadLiveStream === next.offloadLiveStream &&
    prev.hidden === next.hidden &&
    prev.showProviderLabel === next.showProviderLabel &&
    prev.providerName === next.providerName &&
    prev.projectId === next.projectId &&
    prev.projectPath === next.projectPath &&
    prev.projectDisplayPath === next.projectDisplayPath &&
    sameHandler(prev.onApproval, next.onApproval) &&
    sameHandler(prev.onStopTask, next.onStopTask) &&
    sameHandler(prev.onFork, next.onFork) &&
    sameHandler(prev.onRewind, next.onRewind) &&
    sameHandler(prev.onOpenFile, next.onOpenFile) &&
    sameHandler(prev.onOpenThread, next.onOpenThread) &&
    sameHandler(prev.onReply, next.onReply) &&
    sameHandler(prev.onEdit, next.onEdit) &&
    sameHandler(prev.onRetry, next.onRetry) &&
    sameHandler(prev.onQuote, next.onQuote) &&
    sameHandler(prev.onCopyLink, next.onCopyLink) &&
    sameHandler(prev.onCreateFile, next.onCreateFile) &&
    prev.lite === next.lite &&
    prev.liteHeight === next.liteHeight &&
    sameHandler(prev.onLoadFull, next.onLoadFull)
  );
}

function ReasoningCard({
  item,
  defaultOpen,
  autoCollapse,
  offloadLiveStream = false,
  highlightClass,
  onLoadFull
}: {
  item: TimelineItem;
  defaultOpen: boolean;
  autoCollapse: boolean;
  offloadLiveStream?: boolean;
  highlightClass: string;
  onLoadFull?: (() => void) | undefined;
}) {
  const text = item.text ?? "";
  const isStreaming = item.streaming === true;
  const userToggledRef = useRef(false);
  const wasStreamingRef = useRef(isStreaming);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(() => (isStreaming && !offloadLiveStream ? true : defaultOpen));

  useEffect(() => {
    if (isStreaming) {
      wasStreamingRef.current = true;
      if (!userToggledRef.current && !offloadLiveStream) setOpen(true);
      return;
    }
    if (wasStreamingRef.current && autoCollapse && !userToggledRef.current) {
      setOpen(false);
    }
    wasStreamingRef.current = false;
  }, [autoCollapse, isStreaming, offloadLiveStream]);

  useEffect(() => {
    if (!isStreaming || !open) return;
    const node = bodyRef.current;
    if (!node) return;
    node.scrollTop = node.scrollHeight;
  }, [isStreaming, open, text]);

  if (!text.trim()) return null;
  const charCount = text.trim().length;
  const groupedCount =
    item.data?.grouped && Array.isArray(item.data.items) ? item.data.items.length : 0;
  const toggle = () => {
    userToggledRef.current = true;
    setOpen((current) => !current);
  };

  return (
    <article
      data-message-id={item.id}
      data-streaming={isStreaming ? "1" : "0"}
      className={`event-card event-card-bot timeline-stream-row exec-rail-card reasoning-card${isStreaming ? " is-streaming" : ""}${highlightClass}`}
    >
      <button type="button" className="event-title reasoning-head w-full min-w-0" onClick={toggle}>
        <CollapseIcon open={open} />
        <span className={`reasoning-brain${isStreaming ? " is-streaming" : ""}`}>
          <Brain className="size-3.5" />
        </span>
        <span className="flex min-w-0 items-center gap-2 truncate">
          {isStreaming ? (
            <KokonutWaveText text="正在思考…" className="font-medium text-foreground" />
          ) : (
            <span className="font-medium">Thinking</span>
          )}
          <span className="font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
            {groupedCount > 1 ? `${groupedCount} 段 · ` : ""}
            {charCount.toLocaleString()} 字
          </span>
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {isStreaming ? (
            <LoaderCircle className="size-3.5 animate-spin text-muted-foreground" />
          ) : null}
          {item.createdAt ? <EventTime value={item.createdAt} /> : null}
        </span>
      </button>
      {open ? (
        <div ref={bodyRef} className="reasoning-body">
          <div className="reasoning-content">
            {text}
            {isStreaming ? <span className="stream-cursor" aria-hidden="true" /> : null}
          </div>
        </div>
      ) : null}
      <TruncatedNotice item={item} onLoadFull={onLoadFull} />
    </article>
  );
}

function activityStepSummary(entry: TimelineItem) {
  if (entry.kind === "file") {
    const files = fileChangeEntries(entry.data, entry.text);
    return files.map((file) => file.path).join("、") || "文件变更";
  }
  return toolCallTitle(entry.data) || "工具调用";
}

function ActivityRailStep({
  entry,
  defaultStepOpen
}: {
  entry: TimelineItem;
  defaultStepOpen: boolean;
}) {
  const preview = useChatPreview();
  const status = typeof entry.data?.status === "string" ? entry.data.status : "";
  const isStepLive = entry.streaming === true || status === "in_progress";
  const isStepFailed = status === "failed";
  const userToggledRef = useRef(false);
  const wasLiveRef = useRef(isStepLive);
  const [stepOpen, setStepOpen] = useState(() => (isStepLive ? true : defaultStepOpen));

  useEffect(() => {
    if (isStepLive) {
      wasLiveRef.current = true;
      if (!userToggledRef.current) setStepOpen(true);
      return;
    }
    if (wasLiveRef.current && !defaultStepOpen && !userToggledRef.current) {
      setStepOpen(false);
    }
    wasLiveRef.current = false;
  }, [defaultStepOpen, isStepLive]);

  const isTool = entry.kind === "tool";
  const commandTool = isTool && isCommandTool(entry.data);
  const request = isTool ? toolCallRequest(entry.data) : "";
  const output = isTool ? toolCallOutput(entry.data, entry.text) : "";
  const fileEntries = entry.kind === "file" ? fileChangeEntries(entry.data, entry.text) : [];
  const label = activityStepSummary(entry);
  const verb = entry.kind === "file" ? "文件" : commandTool ? "命令" : "工具";
  const StepIcon = entry.kind === "file" ? FileCode2 : commandTool ? SquareTerminal : Wrench;

  return (
    <div
      className={`exec-rail-step${isStepLive ? " is-live" : isStepFailed ? " is-failed" : " is-done"}`}
    >
      <span className="exec-rail-node" aria-hidden="true">
        {isStepLive ? (
          <span className="omni-pulse-dot size-2 rounded-full bg-primary text-primary" />
        ) : isStepFailed ? (
          <CircleAlert className="size-3 text-destructive" />
        ) : (
          <Check className="size-2.5 text-emerald-500" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <button
          type="button"
          className="exec-rail-step-head"
          aria-expanded={stepOpen}
          onClick={() => {
            userToggledRef.current = true;
            setStepOpen((current) => !current);
          }}
        >
          <CollapseIcon open={stepOpen} />
          <StepIcon className="size-3.5 shrink-0 text-muted-foreground" />
          <span className="exec-rail-step-verb">{verb}</span>
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-foreground/90" title={request || label}>
            {label}
          </span>
          {isStepLive ? (
            <LoaderCircle className="size-3 shrink-0 animate-spin text-primary" />
          ) : null}
        </button>
        {stepOpen ? (
          <div className="exec-rail-step-detail">
            {isTool ? (
              <div className="tool-panel">
                {request ? (
                  <ToolSection
                    icon={commandTool ? SquareTerminal : Wrench}
                    label={commandTool ? "执行命令" : "调用"}
                    text={request}
                    variant="request"
                  />
                ) : null}
                {output ? (
                  <ToolSection
                    icon={ScrollText}
                    label={commandTool ? "输出" : "结果"}
                    text={output}
                    variant="output"
                    live={isStepLive}
                  />
                ) : isStepLive ? (
                  <p className="px-1 py-0.5 font-mono text-[11px] text-muted-foreground">
                    正在执行…
                  </p>
                ) : null}
                {!request && !output && !isStepLive ? (
                  <pre className="tool-pre">{JSON.stringify(entry.data, null, 2)}</pre>
                ) : null}
              </div>
            ) : entry.kind === "file" ? (
              <div className="space-y-2.5">
                {fileEntries.length ? (
                  fileEntries.map((file) =>
                    file.diff ? (
                      <GitDiffView
                        key={file.path}
                        diff={file.diff}
                        path={file.path}
                        onOpenFile={(path, line) =>
                          preview.open(chatFileResource(path, line, preview.project))
                        }
                      />
                    ) : (
                      <p key={file.path} className="font-mono text-xs text-muted-foreground">
                        {file.kind}{" "}
                        <button
                          type="button"
                          className="file-ref-link"
                          onClick={() =>
                            preview.open(chatFileResource(file.path, null, preview.project))
                          }
                        >
                          {file.path}
                        </button>
                      </p>
                    )
                  )
                ) : (
                  <pre className="tool-pre">{entry.text ?? JSON.stringify(entry.data, null, 2)}</pre>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function ActivityRailCard({
  item,
  defaultOpen,
  autoCollapse,
  offloadLiveStream = false,
  highlightClass
}: {
  item: TimelineItem;
  defaultOpen: boolean;
  autoCollapse: boolean;
  offloadLiveStream?: boolean;
  highlightClass: string;
}) {
  const groupedItems = Array.isArray(item.data?.items) ? (item.data.items as TimelineItem[]) : [];
  const isStreaming =
    item.streaming === true ||
    groupedItems.some(
      (entry) => entry.streaming === true || entry.data?.status === "in_progress"
    );
  const hasFailed = groupedItems.some((entry) => entry.data?.status === "failed");
  const userToggledRef = useRef(false);
  const wasStreamingRef = useRef(isStreaming);
  const [open, setOpen] = useState(() => (isStreaming && !offloadLiveStream ? true : defaultOpen));

  useEffect(() => {
    if (isStreaming) {
      wasStreamingRef.current = true;
      if (!userToggledRef.current && !offloadLiveStream) setOpen(true);
      return;
    }
    if (wasStreamingRef.current && autoCollapse && !userToggledRef.current) {
      setOpen(false);
    }
    wasStreamingRef.current = false;
  }, [autoCollapse, isStreaming, offloadLiveStream]);

  const toolCount = groupedItems.filter((entry) => entry.kind === "tool").length;
  const fileCount = groupedItems.filter((entry) => entry.kind === "file").length;
  const activeStep = [...groupedItems]
    .reverse()
    .find((entry) => entry.streaming === true || entry.data?.status === "in_progress");
  const previews = groupedItems
    .map(activityStepSummary)
    .filter(Boolean)
    .slice(0, 2);

  return (
    <article
      data-message-id={item.id}
      data-streaming={isStreaming ? "1" : "0"}
      className={`event-card event-card-bot timeline-stream-row exec-rail-card activity-rail-card compact${isStreaming ? " is-streaming" : ""}${hasFailed ? " is-failed" : ""}${highlightClass}`}
    >
      <button
        type="button"
        className="event-title exec-rail-head w-full min-w-0"
        aria-expanded={open}
        onClick={() => {
          userToggledRef.current = true;
          setOpen((value) => !value);
        }}
      >
        <CollapseIcon open={open} />
        <span className={`exec-rail-icon${isStreaming ? " is-streaming" : ""}`}>
          {isStreaming ? (
            <LoaderCircle className="size-3.5 animate-spin text-foreground" />
          ) : hasFailed ? (
            <CircleAlert className="size-3.5 text-destructive" />
          ) : (
            <Wrench className="size-3.5" />
          )}
        </span>
        {isStreaming ? (
          <KokonutWaveText text="执行过程" className="shrink-0 font-medium text-foreground" />
        ) : (
          <span className="shrink-0 font-medium">执行过程</span>
        )}
        <span className="shrink-0 font-mono text-[11px] font-normal text-muted-foreground tabular-nums">
          {toolCount ? `${toolCount} 个工具` : ""}
          {toolCount && fileCount ? " · " : ""}
          {fileCount ? `${fileCount} 个文件变更` : ""}
        </span>
        {!open && (activeStep || previews.length > 0) ? (
          <span className="hidden min-w-0 truncate font-mono text-[11px] font-normal text-muted-foreground/80 sm:inline">
            · {activeStep ? activityStepSummary(activeStep) : previews.join(" · ")}
          </span>
        ) : null}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {isStreaming ? <span className="stream-dot" /> : null}
          {item.createdAt ? <EventTime value={item.createdAt} /> : null}
        </span>
      </button>
      {open ? (
        <div className="exec-rail-list">
          {groupedItems.map((entry, index) => (
            <ActivityRailStep
              key={`${entry.id}-${index}`}
              entry={entry}
              defaultStepOpen={defaultOpen}
            />
          ))}
        </div>
      ) : null}
    </article>
  );
}

function MessageActionsMenu({
  copyText,
  exportId,
  createdAt,
  providerName,
  onEdit,
  onRetry,
  onQuote,
  onFork,
  onRewind,
  onCopyLink
}: {
  copyText: string;
  exportId: string;
  createdAt?: number | undefined;
  providerName?: string | undefined;
  onEdit?: (() => void) | undefined;
  onRetry?: (() => void) | undefined;
  onQuote?: (() => void) | undefined;
  onFork?: (() => void) | undefined;
  onRewind?: (() => void) | undefined;
  onCopyLink?: (() => void) | undefined;
}) {
  const charCount = copyText.trim().length;
  const metaParts = [
    charCount > 0 ? `${charCount.toLocaleString()} 字` : "",
    providerName || "",
    createdAt ? formatMessageTime(createdAt) : ""
  ].filter(Boolean);

  const handleCopy = () => {
    void copyTextToClipboard(copyText).then((copied) => {
      if (copied) toast.success("已复制消息内容");
      else toast.error("复制失败，请长按选择文本");
    });
  };

  return (
    <span className="message-actions">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="copy-button copy-button-message message-more-trigger"
            aria-label="消息操作"
            title="消息操作"
          >
            <MoreHorizontal aria-hidden="true" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52 rounded-xl">
          {metaParts.length > 0 ? (
            <>
              <div className="px-2 py-1.5 font-mono text-[10.5px] text-muted-foreground">
                {metaParts.join(" · ")}
              </div>
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem disabled={!copyText} onSelect={handleCopy}>
            <Copy /> 复制整条消息
          </DropdownMenuItem>
          {onEdit ? (
            <DropdownMenuItem onSelect={onEdit}>
              <Pencil /> 编辑并重新发送
            </DropdownMenuItem>
          ) : null}
          {onRetry ? (
            <DropdownMenuItem onSelect={onRetry}>
              <RotateCcw /> 重试本 turn
            </DropdownMenuItem>
          ) : null}
          {onQuote ? (
            <DropdownMenuItem onSelect={onQuote}>
              <Quote /> 引用到输入框
            </DropdownMenuItem>
          ) : null}
          {onFork || onRewind || onCopyLink || copyText ? <DropdownMenuSeparator /> : null}
          {onFork ? (
            <DropdownMenuItem onSelect={onFork}>
              <GitFork /> 从此处分叉
            </DropdownMenuItem>
          ) : null}
          {onRewind ? (
            <DropdownMenuItem onSelect={onRewind}>
              <CornerUpLeft /> 回退到此处
            </DropdownMenuItem>
          ) : null}
          {onCopyLink ? (
            <DropdownMenuItem onSelect={onCopyLink}>
              <Link2 /> 复制消息链接
            </DropdownMenuItem>
          ) : null}
          {copyText ? (
            <DropdownMenuItem onSelect={() => downloadTextFile(`${exportId}.md`, copyText)}>
              <Download /> 导出消息
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}

function EventCardComponent({
  item,
  clientType,
  providerName,
  defaultOpen = true,
  autoCollapseReasoning = true,
  offloadLiveStream = false,
  hidden = false,
  showProviderLabel = true,
  highlighted = false,
  projectId,
  projectPath,
  projectDisplayPath,
  onApproval,
  onStopTask,
  onFork,
  onRewind,
  onOpenFile,
  onOpenThread,
  onReply,
  onEdit,
  onRetry,
  onQuote,
  onCopyLink,
  onCreateFile,
  lite = false,
  liteHeight,
  onLoadFull
}: EventCardProps) {
  const client = item.data?.clientType ?? clientType;
  const notice = classifyRuntimeNotice(item.data, item.text, item.kind);
  const preview = useChatPreview();
  const isLiveTool =
    (item.kind === "tool" || item.kind === "file") &&
    (item.streaming === true || item.data?.status === "in_progress");
  const userToggledRef = useRef(false);
  const wasLiveToolRef = useRef(isLiveTool);
  const [open, setOpen] = useState(() => {
    if (isLiveTool && !offloadLiveStream) return true;
    if (!defaultOpen) return false;
    if (item.kind === "reasoning") return defaultOpen;
    if (isRuntimePlaceholder(item.data, item.text)) return false;
    if (notice && notice.level !== "error") return false;
    if (item.kind === "tool" && isWriteStdinTool(item.data))
      return Boolean(writeStdinDetails(item.data).text);
    if (
      item.kind === "tool" &&
      (isPlanTool(item.data) ||
        isCollabTool(item.data) ||
        isUserInputTool(item.data) ||
        isViewImageTool(item.data))
    )
      return true;
    return defaultOpen;
  });
  useEffect(() => {
    if (isLiveTool) {
      wasLiveToolRef.current = true;
      if (!userToggledRef.current && !offloadLiveStream) setOpen(true);
      return;
    }
    if (wasLiveToolRef.current && !defaultOpen && !userToggledRef.current) {
      setOpen(false);
    }
    wasLiveToolRef.current = false;
  }, [defaultOpen, isLiveTool, offloadLiveStream]);
  const toggleOpen = () => {
    userToggledRef.current = true;
    setOpen((value) => !value);
  };
  if (hidden) return null;
  if (lite) return <EventCardLite item={item} height={liteHeight} client={client} />;
  if (isRuntimePlaceholder(item.data, item.text)) return null;
  const highlightClass = highlighted ? " is-highlighted" : "";
  const userAttachments = item.kind === "user" ? timelineAttachments(item.data) : [];
  const userVisibleText =
    item.kind === "user" ? visibleUserMessageText(item.text ?? "", item.data) : (item.text ?? "");
  if (item.kind === "user")
    return (
      <article data-message-id={item.id} className={`event-card event-card-user${highlightClass}`}>
        <header className="event-title message-event-title min-w-0">
          <User className="size-4" />
          <span>你</span>
          {item.data?.continuation === true ? (
            <span className="provider-pill" title="本轮已应用继续执行指令">
              继续执行
            </span>
          ) : null}
          {item.data?.failureRetry === true ? (
            <span className="provider-pill" title="因限流或临时错误自动继续执行">
              自动重试
            </span>
          ) : null}
          {showProviderLabel && providerName && (
            <span className="provider-pill max-w-40 truncate">{providerName}</span>
          )}
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            <MessageActionsMenu
              copyText={
                userVisibleText ||
                userAttachments.map((file) => file.path).join("\n") ||
                item.text ||
                ""
              }
              exportId={item.id}
              createdAt={item.createdAt}
              providerName={providerName}
              onEdit={onEdit}
              onRetry={onRetry}
              onQuote={onQuote}
              onFork={onFork}
              onRewind={onRewind}
              onCopyLink={onCopyLink}
            />
            {item.createdAt ? <EventTime value={item.createdAt} /> : null}
          </span>
        </header>
        <div className="markdown">
          {userVisibleText ? (
            <MarkdownContent
              text={userVisibleText}
              streaming={item.streaming}
              onCreateFile={onCreateFile}
            />
          ) : null}
          <UserAttachmentList
            attachments={userAttachments}
            projectId={projectId}
            projectPath={projectPath}
            projectDisplayPath={projectDisplayPath}
          />
        </div>
        <TruncatedNotice item={item} onLoadFull={onLoadFull} />
      </article>
    );
  if (item.kind === "assistant")
    return (
      <article
        data-message-id={item.id}
        data-streaming={item.streaming ? "1" : "0"}
        className={`event-card event-card-bot event-card-assistant${item.streaming ? " is-streaming" : ""}${highlightClass}`}
      >
        <header className="event-title message-event-title min-w-0">
          <span className="assistant-avatar">
            <ClientIcon client={client} />
          </span>
          <span className="assistant-name">{clientName(client)}</span>
          {showProviderLabel && providerName && (
            <span className="provider-pill max-w-40 truncate">{providerName}</span>
          )}
          {item.streaming && <span className="stream-dot" />}
          <span className="ml-auto flex shrink-0 items-center gap-1.5">
            <MessageActionsMenu
              copyText={item.text ?? ""}
              exportId={item.id}
              createdAt={item.createdAt}
              providerName={providerName}
              onQuote={onQuote}
              onRewind={onRewind}
              onCopyLink={onCopyLink}
            />
            {item.createdAt ? <EventTime value={item.createdAt} /> : null}
          </span>
        </header>
        <div className="markdown">
          <MarkdownContent
            text={item.text ?? ""}
            streaming={item.streaming}
            onCreateFile={onCreateFile}
          />
        </div>
        <TruncatedNotice item={item} onLoadFull={onLoadFull} />
      </article>
    );
  if (item.kind === "reasoning") {
    return (
      <ReasoningCard
        item={item}
        defaultOpen={defaultOpen}
        autoCollapse={autoCollapseReasoning}
        offloadLiveStream={offloadLiveStream}
        highlightClass={highlightClass}
        onLoadFull={onLoadFull}
      />
    );
  }
  if (item.kind === "approval")
    return <ApprovalPrompt item={item} onApproval={onApproval} className={highlightClass} />;
  if (item.kind === "activity") {
    return (
      <HostRegion name="chat.execRail" data={{item}}><ActivityRailCard
        item={item}
        defaultOpen={defaultOpen}
        autoCollapse={autoCollapseReasoning}
        offloadLiveStream={offloadLiveStream}
        highlightClass={highlightClass}
      /></HostRegion>
    );
  }
  const isTool = item.kind === "tool";
  if (notice) {
    const failed = notice.level === "error";
    const Icon = failed ? CircleAlert : Info;
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot timeline-stream-row compact notice-card${failed ? " is-error" : ""}${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className={`icon-muted${failed ? " text-red-500" : ""}`}>
            <Icon />
          </span>
          <span className="min-w-0 truncate">{notice.title}</span>
          {!open ? (
            <span className="min-w-0 truncate text-xs font-normal text-muted-foreground">
              {notice.message}
            </span>
          ) : null}
          {item.createdAt ? <EventTime value={item.createdAt} className="ml-auto" /> : null}
        </button>
        {open ? <NoticeCard message={notice.message} level={notice.level} /> : null}
      </article>
    );
  }
  if (isTool && isUserInputTool(item.data)) {
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot compact${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className="icon-muted">
            <CircleHelp />
          </span>
          <span className="min-w-0 truncate">需要你选择</span>
          {item.createdAt ? <EventTime value={item.createdAt} className="ml-auto" /> : null}
        </button>
        {open ? <UserInputCard data={item.data} onReply={onReply} /> : null}
      </article>
    );
  }
  if (isTool && isViewImageTool(item.data)) {
    const path = viewImagePath(item.data);
    const name = path.split("/").filter(Boolean).at(-1) || path || "图片";
    const src = projectImageSrc(projectId, path, projectPath, projectDisplayPath);
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot timeline-stream-row compact${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className="icon-muted">
            <Image />
          </span>
          <span className="min-w-0 truncate">查看图片</span>
          <span className="min-w-0 truncate font-mono text-[13px] font-normal text-muted-foreground">
            {name}
          </span>
          {item.createdAt ? <EventTime value={item.createdAt} className="ml-auto" /> : null}
        </button>
        {open ? (
          <ViewImageCard
            path={path}
            projectId={projectId}
            projectPath={projectPath}
            projectDisplayPath={projectDisplayPath}
            onOpenFile={onOpenFile}
            onPreview={() => {
              if (src) preview.open({ kind: "image", title: name, src });
            }}
          />
        ) : null}
      </article>
    );
  }
  if (isTool && isWriteStdinTool(item.data)) {
    const details = writeStdinDetails(item.data);
    const status = typeof item.data?.status === "string" ? item.data.status : "";
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot timeline-stream-row compact${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className="icon-muted">
            <Keyboard />
          </span>
          <span className="min-w-0 truncate">向命令输入</span>
          {details.sessionId ? (
            <span className="font-mono text-[13px] font-normal text-muted-foreground">
              #{details.sessionId}
            </span>
          ) : null}
          {status === "in_progress" ? (
            <LoaderCircle className="ml-auto size-3.5 animate-spin text-muted-foreground" />
          ) : item.createdAt ? (
            <EventTime value={item.createdAt} className="ml-auto" />
          ) : null}
        </button>
        {open ? (
          <div className="plan-card">
            {details.text ? (
              <pre className="plan-card-prompt">{details.text}</pre>
            ) : (
              <p className="plan-card-empty">等待命令输出</p>
            )}
          </div>
        ) : null}
      </article>
    );
  }
  if (isTool && isCompactionTool(item.data)) {
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot timeline-stream-row compact notice-card${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className="icon-muted">
            <Info />
          </span>
          <span className="min-w-0 truncate">上下文压缩</span>
          {item.createdAt ? <EventTime value={item.createdAt} className="ml-auto" /> : null}
        </button>
        {open ? (
          <NoticeCard message="上下文已压缩。长会话会降低准确性，建议新开对话。" level="warning" />
        ) : null}
      </article>
    );
  }
  if (isTool && isPlanTool(item.data)) {
    const status = typeof item.data?.status === "string" ? item.data.status : "";
    const items = parsePlanItems(item.data);
    const completed = items.filter((entry) => entry.status === "completed").length;
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot timeline-stream-row compact${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className="icon-muted">
            <ListChecks />
          </span>
          <span className="min-w-0 truncate">计划</span>
          {items.length ? (
            <span className="text-xs font-normal text-muted-foreground">
              {completed}/{items.length}
            </span>
          ) : null}
          {status === "in_progress" ? (
            <LoaderCircle className="ml-auto size-3.5 animate-spin text-muted-foreground" />
          ) : item.createdAt ? (
            <EventTime value={item.createdAt} className="ml-auto" />
          ) : null}
        </button>
        {open ? <PlanCard data={item.data} /> : null}
      </article>
    );
  }
  if (isTool && isCollabTool(item.data)) {
    const status = typeof item.data?.status === "string" ? item.data.status : "";
    const details = collabCardDetails(item.data);
    const title = details.nickname
      ? `${collabToolLabel(item.data)} · ${details.nickname}`
      : collabToolLabel(item.data);
    return (
      <article
        data-message-id={item.id}
        className={`event-card event-card-bot timeline-stream-row compact${highlightClass}`}
      >
        <button className="event-title w-full min-w-0" onClick={() => setOpen((value) => !value)}>
          <CollapseIcon open={open} />
          <span className="icon-muted">
            <ClientIcon client={client} labelled />
          </span>
          <span className="min-w-0 truncate">{title}</span>
          {status === "in_progress" ? (
            <LoaderCircle className="ml-auto size-3.5 animate-spin text-muted-foreground" />
          ) : item.createdAt ? (
            <EventTime value={item.createdAt} className="ml-auto" />
          ) : null}
        </button>
        {open ? (
          <>
            <CollabCard data={item.data} onOpenThread={onOpenThread} />
            {item.data?.description ? (
              <p className="text-xs text-muted-foreground">{item.data.description}</p>
            ) : null}
            {item.data?.usage ? (
              <p className="text-xs text-muted-foreground">
                {Number(item.data.usage.tool_uses ?? 0)} 次工具调用 ·{" "}
                {Number(item.data.usage.total_tokens ?? 0).toLocaleString()} tokens
              </p>
            ) : null}
            {item.data?.taskId &&
            (status === "in_progress" || status === "running") &&
            onStopTask ? (
              <button
                type="button"
                className="h-8 rounded-lg border px-3 text-xs text-destructive"
                onClick={() => onStopTask(item.data.taskId)}
              >
                停止此子任务
              </button>
            ) : null}
          </>
        ) : null}
      </article>
    );
  }
  const commandTool = isTool && isCommandTool(item.data);
  const request = isTool ? toolCallRequest(item.data) : "";
  const output = isTool ? toolCallOutput(item.data, item.text) : "";
  const fileEntries = item.kind === "file" ? fileChangeEntries(item.data, item.text) : [];
  const icon =
    item.kind === "file" ? (
      <FileCode2 />
    ) : item.kind === "error" ? (
      <CircleAlert />
    ) : item.kind === "system" ? (
      <User />
    ) : commandTool ? (
      <SquareTerminal />
    ) : (
      <Wrench />
    );
  const title =
    item.kind === "file"
      ? "File changes"
      : item.kind === "error"
        ? "运行失败"
        : item.kind === "system"
          ? "Provider continuation"
          : commandTool
            ? "执行命令"
            : "调用";
  const summary = isTool
    ? toolCallTitle(item.data)
    : item.kind === "file"
      ? fileEntries.map((entry) => entry.path).join("、")
      : "";
  const status = typeof item.data?.status === "string" ? item.data.status : "";

  return (
    <article
      data-message-id={item.id}
      data-streaming={isLiveTool ? "1" : "0"}
      className={`event-card event-card-bot timeline-stream-row exec-rail-card compact${isLiveTool ? " is-streaming" : ""} ${item.kind === "error" ? "is-error-row" : ""}${highlightClass}`}
    >
      <button type="button" className="event-title w-full min-w-0" onClick={toggleOpen}>
        <CollapseIcon open={open} />
        <span className="icon-muted">{icon}</span>
        <span className="min-w-0 truncate" title={isTool ? request || summary : title}>
          {isLiveTool ? (
            <KokonutWaveText text={title} className="font-medium text-foreground" />
          ) : (
            <span>{title}</span>
          )}
          {summary && summary !== title ? (
            <span className="ml-2 font-mono text-[12px] font-normal text-muted-foreground">
              {summary}
            </span>
          ) : null}
        </span>
        {showProviderLabel && providerName && (
          <span className="provider-pill max-w-28 truncate">{providerName}</span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5">
          {isLiveTool ? (
            <LoaderCircle className="size-3.5 animate-spin text-foreground" />
          ) : status === "failed" ? (
            <CircleAlert className="size-3.5 text-destructive" />
          ) : null}
          {item.createdAt ? <EventTime value={item.createdAt} /> : null}
        </span>
      </button>
      {open &&
        (isTool ? (
          <div className="tool-panel">
            {request ? (
              <ToolSection
                icon={commandTool ? SquareTerminal : Wrench}
                label={commandTool ? "执行命令" : "调用"}
                text={request}
                variant="request"
              />
            ) : null}
            {output ? (
              <ToolSection
                icon={ScrollText}
                label={commandTool ? "输出" : "结果"}
                text={output}
                variant="output"
                live={isLiveTool}
              />
            ) : isLiveTool ? (
              <p className="font-mono text-xs text-muted-foreground">正在执行…</p>
            ) : null}
            {!request && !output && !isLiveTool ? (
              <pre className="tool-pre">{JSON.stringify(item.data, null, 2)}</pre>
            ) : null}
          </div>
        ) : item.kind === "file" ? (
          <div className="space-y-3">
            {fileEntries.length ? (
              fileEntries.map((entry) =>
                entry.diff ? (
                  <GitDiffView
                    key={entry.path}
                    diff={entry.diff}
                    path={entry.path}
                    onOpenFile={(path, line) =>
                      preview.open(chatFileResource(path, line, preview.project))
                    }
                  />
                ) : (
                  <p key={entry.path} className="font-mono text-xs text-muted-foreground">
                    {entry.kind}{" "}
                    <button
                      type="button"
                      className="file-ref-link"
                      onClick={() =>
                        preview.open(chatFileResource(entry.path, null, preview.project))
                      }
                    >
                      {entry.path}
                    </button>
                  </p>
                )
              )
            ) : (
              <pre className="tool-pre">{item.text ?? JSON.stringify(item.data, null, 2)}</pre>
            )}
          </div>
        ) : (
          <pre className="tool-pre">{item.text ?? JSON.stringify(item.data, null, 2)}</pre>
        ))}
      <TruncatedNotice item={item} onLoadFull={onLoadFull} />
    </article>
  );
}

export const EventCard = memo(EventCardComponent, areEventCardPropsEqual);
EventCard.displayName = "EventCard";
