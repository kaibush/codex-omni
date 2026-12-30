import {
  createContext,
  lazy,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from "react";
import { CodeXml, Copy, Download, Eye, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTheme } from "@/context/theme-provider";
import { api } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { BoundedImage } from "./BoundedImage";
import { ImagePreviewDialog } from "./ImagePreviewDialog";
import {
  chatImageSource,
  chatLinkResource,
  type ChatResource,
  type PreviewProject
} from "./chat-preview";
import { copyFileContent } from "./file-clipboard";
import { fileName, isMediaPreview, type FilePreview, type PreviewKind } from "./file-workspace";
import { parseProjectFileHref } from "./markdown-refs";
import type { HtmlPreview } from "./preview-html";

const RichFilePreview = lazy(() =>
  import("./RichFilePreview").then((module) => ({ default: module.RichFilePreview }))
);

const PreviewContext = createContext<{
  project: PreviewProject | undefined;
  open: (resource: ChatResource | null) => void;
}>({ project: undefined, open: () => {} });
const InsidePreviewLink = createContext(false);
export const useChatPreview = () => useContext(PreviewContext);

export function ChatPreviewProvider({
  project,
  children
}: {
  project: PreviewProject | undefined;
  children: ReactNode;
}) {
  const [preview, setPreview] = useState<{
    resource: ChatResource;
    trigger: HTMLElement | null;
    key: number;
  } | null>(null);
  const open = useCallback((next: ChatResource | null) => {
    if (!next) {
      toast.error("无法预览这个资源");
      return;
    }
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // A link inside a Markdown preview opens a fresh document from the same chat trigger.
    setPreview((current) => ({
      resource: next,
      trigger: current?.trigger ?? trigger,
      key: (current?.key ?? 0) + 1
    }));
  }, []);
  const context = useMemo(() => ({ project, open }), [project, open]);
  const restoreFocus = (event: Event) => {
    event.preventDefault();
    if (preview?.trigger?.isConnected) preview.trigger.focus({ preventScroll: true });
  };
  return (
    <PreviewContext.Provider value={context}>
      {children}
      {preview && (
        <ResourceDialog
          key={preview.key}
          resource={preview.resource}
          onClose={() => setPreview(null)}
          restoreFocus={restoreFocus}
        />
      )}
    </PreviewContext.Provider>
  );
}

export function ChatPreviewLink({
  href,
  children,
  className
}: {
  href?: string | undefined;
  children?: ReactNode;
  className?: string | undefined;
}) {
  const { open, project } = useChatPreview();
  const resource = href ? chatLinkResource(href, project) : null;
  const label = <InsidePreviewLink.Provider value>{children}</InsidePreviewLink.Provider>;
  if (resource && href && /^(?:https?:\/\/|\/\/|\/api\/)/i.test(href)) {
    return (
      <a
        href={href}
        className={className}
        onClick={(event) => {
          event.preventDefault();
          open(resource);
        }}
      >
        {label}
      </a>
    );
  }
  if (resource) {
    return (
      <button type="button" className={className ?? "file-ref-link"} onClick={() => open(resource)}>
        {label}
      </button>
    );
  }
  return <span className={parseProjectFileHref(href) ? "file-ref-link" : undefined}>{label}</span>;
}

export function ChatPreviewImage({
  src,
  alt = ""
}: {
  src?: string | undefined;
  alt?: string | undefined;
}) {
  const { open, project } = useChatPreview();
  const linked = useContext(InsidePreviewLink);
  const [failedSource, setFailedSource] = useState<string>();
  const source = src && chatImageSource(src, project);
  if (!source) return <span>{alt}</span>;
  const name = alt || "图片";
  const image =
    failedSource === source ? (
      <span className="text-sm underline">{alt || "查看原图"}</span>
    ) : /^https?:\/\//i.test(source) ? (
      <img
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        src={source}
        alt={alt}
        className="notice-image"
        onError={() => setFailedSource(source)}
      />
    ) : (
      <BoundedImage
        src={source}
        alt={alt}
        className="notice-image"
        onError={() => setFailedSource(source)}
      />
    );
  if (linked) return image;
  return (
    <button
      type="button"
      className="max-w-full cursor-zoom-in"
      aria-label={`预览 ${name}`}
      onClick={() => open({ kind: "image", src: source, title: name })}
    >
      {image}
    </button>
  );
}

type ChatDocument = ChatResource & { kind: PreviewKind };

function isDocument(resource: ChatResource): resource is ChatDocument {
  return resource.kind !== "web" && !isMediaPreview(resource.kind);
}

function DocumentPreview({
  resource,
  downloadButton
}: {
  resource: ChatDocument;
  downloadButton: ReactNode;
}) {
  const { project, open } = useChatPreview();
  const { resolvedTheme } = useTheme();
  const [file, setFile] = useState<FilePreview>();
  const content = file?.content ?? resource.content;
  const [html, setHtml] = useState<HtmlPreview | null>(null);
  const [approved, setApproved] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const file = resource.textUrl ? await api<FilePreview>(resource.textUrl, { signal }) : null;
      if (signal.aborted) return;
      if (file) setFile(file);
      if (resource.kind === "html") {
        const text = file?.content ?? resource.content ?? "";
        const { previewHtml } = await import("./preview-html");
        const media = resource.src ? new URL(resource.src, location.origin) : null;
        if (file?.path) media?.searchParams.set("path", file.path);
        const prepared = await previewHtml(text, media?.href, signal, resource.files);
        if (!signal.aborted) setHtml(prepared);
      }
    }
    void load().catch((reason: Error) => {
      if (signal.aborted) return;
      // SVGs over the text API limit can still open in the image viewer.
      if (resource.kind === "svg" && resource.src) {
        open({ kind: "image", src: resource.src, title: resource.title });
        return;
      }
      setError(reason.message || "文件读取失败");
    });
    return () => controller.abort();
  }, [resource, open]);

  const status = error ? (
    <p role="alert" className="m-auto p-4 text-sm">
      无法预览：{error}
    </p>
  ) : (
    <p role="status" className="m-auto text-sm text-muted-foreground">
      正在读取文件…
    </p>
  );
  const pane =
    "flex min-h-0 min-w-0 flex-col overflow-auto overscroll-contain rounded-lg border bg-muted/30";
  return (
    <Tabs defaultValue={resource.line ? "source" : "preview"} className="min-h-0 flex-1 gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <TabsList aria-label="文件视图" className="mr-auto">
          <TabsTrigger value="preview">
            <Eye className="hidden sm:block" />
            预览
          </TabsTrigger>
          <TabsTrigger value="source">
            <CodeXml className="hidden sm:block" />
            源码
          </TabsTrigger>
        </TabsList>
        <Button
          variant="outline"
          title="复制全部内容"
          aria-label="复制全部内容"
          disabled={content === undefined}
          onClick={() => void copyFileContent(content ?? "")}
        >
          <Copy />
          <span className="hidden sm:inline">复制全部内容</span>
        </Button>
        {downloadButton}
      </div>
      <TabsContent value="preview" className={pane}>
        {html ? (
          <HtmlDocument
            title={resource.title}
            html={html}
            approved={approved}
            onApprove={setApproved}
          />
        ) : content === undefined || resource.kind === "html" ? (
          status
        ) : (
          <Suspense fallback={status}>
            <RichFilePreview
              tab={{
                path: resource.title,
                previewKind: resource.kind,
                draft: content,
                size: file?.size ?? 0
              }}
              theme={resolvedTheme}
              projectId={project?.id ?? ""}
              binaryFallback={null}
            />
          </Suspense>
        )}
      </TabsContent>
      <TabsContent value="source" className={pane}>
        {content === undefined ? (
          status
        ) : (
          <DocumentSource content={content} line={resource.line ?? null} />
        )}
      </TabsContent>
    </Tabs>
  );
}

function HtmlDocument({
  title,
  html,
  approved,
  onApprove
}: {
  title: string;
  html: HtmlPreview;
  approved: boolean;
  onApprove: (value: boolean) => void;
}) {
  const [run, setRun] = useState(0);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const previewToken = useMemo(
    () => `chat-${Math.random().toString(36).slice(2)}`,
    [html, approved, run]
  );
  const srcDoc = useMemo(() => html.render(approved, previewToken), [html, approved, previewToken]);
  useEffect(() => {
    setRuntimeErrors([]);
    const onMessage = (event: MessageEvent) => {
      const data = event.data as { type?: string; token?: string; message?: string } | null;
      if (data?.type !== "omni-html-preview-error" || data.token !== previewToken || !data.message)
        return;
      setRuntimeErrors((prev) =>
        prev.includes(data.message!) || prev.length >= 3 ? prev : [...prev, data.message!]
      );
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [previewToken]);
  return (
    <div className="flex size-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center justify-end gap-2 border-b bg-background px-2 py-1.5">
        {html.origins.length > 0 && (
          <>
            <span className="mr-auto min-w-0 break-all text-xs text-muted-foreground">
              外部资源：{html.origins.map((origin) => new URL(origin).host).join("、")}
            </span>
            <Button variant="outline" aria-pressed={approved} onClick={() => onApprove(!approved)}>
              {approved ? "停用外部资源" : "允许加载外部资源"}
            </Button>
          </>
        )}
        <Button variant="outline" onClick={() => setRun((previous) => previous + 1)}>
          重新运行
        </Button>
      </div>
      {html.missing.length > 0 && (
        <p
          role="status"
          className="max-h-16 overflow-auto break-all px-3 py-1 text-xs text-muted-foreground"
        >
          未载入 {html.missing.length} 项资源：{html.missing.slice(0, 3).join("、")}
          {html.missing.length > 3 ? "…" : ""}
          。请确认本地依赖位于 HTML 所在目录或其子目录；浏览器里的文件需作为附件一起选择。
        </p>
      )}
      {runtimeErrors.length > 0 && (
        <p
          role="alert"
          className="max-h-20 overflow-auto border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300"
        >
          预览运行报错：{runtimeErrors[0]}
          {html.origins.length > 0 && !approved
            ? "（请先点击上方「允许加载外部资源」）"
            : html.origins.length > 0
              ? "（可能是当前浏览器网络无法访问外部 CDN，如 cdn.jsdelivr.net，建议下载或使用离线打包版打开）"
              : ""}
        </p>
      )}
      <iframe
        key={`${run}-${approved ? "ext" : "local"}`}
        sandbox="allow-scripts"
        referrerPolicy="no-referrer"
        title={title}
        className="min-h-0 w-full flex-1 border-0 bg-white"
        srcDoc={srcDoc}
      />
    </div>
  );
}

function DocumentSource({ content, line }: { content: string; line: number | null }) {
  const marker = useRef<HTMLElement>(null);
  useEffect(() => {
    marker.current?.scrollIntoView?.({ block: "center" });
  }, [content, line]);
  const lines = line ? content.split("\n") : [];
  const index = (line ?? 0) - 1;
  return (
    <pre className="min-w-max select-text p-4 text-xs leading-5">
      {index >= 0 && index < lines.length ? (
        <>
          {lines.slice(0, index).join("\n")}
          {index > 0 ? "\n" : ""}
          <mark ref={marker}>{lines[index] || " "}</mark>
          {index + 1 < lines.length ? "\n" : ""}
          {lines.slice(index + 1).join("\n")}
        </>
      ) : (
        content
      )}
    </pre>
  );
}

function ResourceDialog({
  resource,
  onClose,
  restoreFocus
}: {
  resource: ChatResource;
  onClose: () => void;
  restoreFocus: (event: Event) => void;
}) {
  const [blobUrl, setBlobUrl] = useState("");
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!resource.blob && resource.kind !== "pdf") return;
    const controller = new AbortController();
    let url = "";
    async function loadBlob() {
      let blob = resource.blob;
      if (!blob && resource.src) {
        const response = await fetch(resource.src, {
          signal: controller.signal,
          credentials: "same-origin"
        });
        if (!response.ok) throw new Error("无法读取 PDF");
        blob = await response.blob();
      }
      if (!blob || controller.signal.aborted) return;
      url = URL.createObjectURL(
        resource.kind === "pdf" ? new Blob([blob], { type: "application/pdf" }) : blob
      );
      setBlobUrl(url);
    }
    void loadBlob().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [resource]);
  const src = resource.kind === "pdf" ? blobUrl : resource.src || blobUrl;
  const download = resource.download || blobUrl;
  if (resource.kind === "image" && src) {
    return (
      <ImagePreviewDialog
        open
        src={src}
        alt={resource.title}
        onOpenChange={onClose}
        onCloseAutoFocus={restoreFocus}
      />
    );
  }
  const web = resource.kind === "web";
  const downloadButton = download && (
    <Button asChild variant="outline">
      <a href={download} download={fileName(resource.title)} title="下载文件" aria-label="下载文件">
        <Download />
        <span className="hidden sm:inline">下载文件</span>
      </a>
    </Button>
  );
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        size="wide"
        showCloseButton={false}
        className="h-[85dvh] gap-3 overflow-hidden"
        onCloseAutoFocus={restoreFocus}
      >
        <DialogClose asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute end-3 top-3"
            aria-label="关闭预览"
          >
            <X />
          </Button>
        </DialogClose>
        <DialogHeader className="min-w-0 gap-1 pr-8 text-start">
          <DialogTitle className="truncate" title={resource.title}>
            {web ? "网页预览" : "文件预览"} · {fileName(resource.title)}
          </DialogTitle>
          <DialogDescription className="truncate" title={web ? src : resource.title}>
            {web ? src : resource.title}
            {resource.line ? `:${resource.line}` : ""}
          </DialogDescription>
        </DialogHeader>
        {isDocument(resource) ? (
          <DocumentPreview resource={resource} downloadButton={downloadButton} />
        ) : (
          <>
            <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-lg border bg-muted/30">
              {resource.kind === "binary" || failed ? (
                <p role="status" className="p-4 text-sm text-muted-foreground">
                  此文件无法在当前浏览器中预览。
                </p>
              ) : !src ? (
                <p role="status" className="text-sm text-muted-foreground">
                  正在加载…
                </p>
              ) : resource.kind === "audio" ? (
                <audio
                  controls
                  src={src}
                  className="w-full max-w-xl"
                  onError={() => setFailed(true)}
                />
              ) : resource.kind === "video" ? (
                <video
                  controls
                  playsInline
                  src={src}
                  className="max-h-full max-w-full"
                  onError={() => setFailed(true)}
                />
              ) : resource.kind === "pdf" ? (
                <object
                  type="application/pdf"
                  data={src}
                  aria-label={resource.title}
                  className="size-full"
                >
                  <p className="p-4 text-sm">浏览器无法显示 PDF，请下载查看。</p>
                </object>
              ) : (
                <iframe
                  title={resource.title}
                  sandbox="allow-scripts"
                  referrerPolicy="no-referrer"
                  src={src}
                  className="size-full border-0 bg-white"
                />
              )}
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {web && (
                <>
                  <p className="mr-auto text-xs text-muted-foreground">
                    若网站不允许嵌入，可复制链接到浏览器查看。
                  </p>
                  <Button
                    variant="outline"
                    onClick={() =>
                      void copyTextToClipboard(src).then((ok) =>
                        ok ? toast.success("已复制链接") : toast.error("复制失败")
                      )
                    }
                  >
                    <Copy />
                    复制链接
                  </Button>
                </>
              )}
              {downloadButton}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
