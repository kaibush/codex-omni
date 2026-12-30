import { useEffect, useMemo, useState } from "react";
import { Highlight, themes } from "prism-react-renderer";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Maximize2,
  Monitor,
  RefreshCw,
  Search,
  Smartphone,
  Tablet,
  ZoomIn,
  ZoomOut
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { copyTextToClipboard } from "@/lib/clipboard";
import { cn, formatDataSize } from "@/lib/utils";
import { BoundedImage } from "./BoundedImage";
import { FILE_PREVIEW_IMAGE_MAX_HEIGHT, FILE_PREVIEW_IMAGE_MAX_WIDTH } from "./bounded-image";
import { ChatPreviewImage, ChatPreviewLink } from "./ChatPreview";
import {
  fileDownloadUrl,
  fileName,
  isMarkdownFile,
  languageFor,
  mediaUrl,
  type EditorTab
} from "./file-workspace";
import { ImagePreviewDialog } from "./ImagePreviewDialog";
import type { HtmlPreview } from "./preview-html";

type PreviewTab = Pick<EditorTab, "path" | "draft" | "previewKind" | "size">;
type BackdropStyle = "checker" | "light" | "dark";
type HtmlViewport = "full" | "tablet" | "mobile";

const CHECKER_STYLE = {
  backgroundImage:
    "linear-gradient(45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.14) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.14) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.14) 75%)",
  backgroundSize: "16px 16px",
  backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0"
} as const;

export function parseDelimitedTable(text: string, delimiter: "," | "\t", maxRows = 1000) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let truncated = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.length > 1 || row[0] !== "") {
        rows.push(row);
        if (rows.length >= maxRows) {
          truncated = true;
          break;
        }
      }
      row = [];
    } else {
      field += ch;
    }
  }
  if (!truncated && (field !== "" || row.length > 0)) {
    row.push(field);
    rows.push(row);
  }
  const colCount = rows.reduce((max, item) => Math.max(max, item.length), 0);
  return { rows, colCount, truncated };
}

function HtmlWorkspacePreview({ tab, projectId }: { tab: PreviewTab; projectId: string }) {
  const [html, setHtml] = useState<HtmlPreview | null>(null);
  const [approved, setApproved] = useState<HtmlPreview | null>(null);
  const [runNonce, setRunNonce] = useState(0);
  const [viewport, setViewport] = useState<HtmlViewport>("full");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setLoading(true);
      setError("");
      void (async () => {
        try {
          const { previewHtml } = await import("./preview-html");
          const mediaHref = new URL(mediaUrl(projectId, tab.path), location.origin).href;
          const prepared = await previewHtml(tab.draft, mediaHref, controller.signal);
          if (!controller.signal.aborted) {
            setHtml(prepared);
            setLoading(false);
          }
        } catch (reason) {
          if (!controller.signal.aborted) {
            setError(reason instanceof Error ? reason.message : "HTML 预览准备失败");
            setLoading(false);
          }
        }
      })();
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [projectId, tab.path, tab.draft]);

  const previewToken = useMemo(
    () => `file-${Math.random().toString(36).slice(2)}`,
    [html, approved, runNonce]
  );
  const srcDoc = useMemo(
    () => html?.render(approved === html, previewToken),
    [html, approved, previewToken]
  );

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
    <div className="flex h-full min-h-0 w-full flex-1 flex-col bg-background">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-3 py-1.5 text-xs">
        <span className="font-mono text-[11px] text-muted-foreground">HTML 实时运行预览</span>
        <div className="inline-flex items-center rounded-lg border border-border bg-background p-0.5">
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px]",
              viewport === "full" ? "bg-muted font-medium text-foreground" : "text-muted-foreground"
            )}
            onClick={() => setViewport("full")}
            title="自适应宽度"
          >
            <Monitor className="size-3" /> 桌面
          </button>
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px]",
              viewport === "tablet"
                ? "bg-muted font-medium text-foreground"
                : "text-muted-foreground"
            )}
            onClick={() => setViewport("tablet")}
            title="平板视口 (768px)"
          >
            <Tablet className="size-3" /> 768px
          </button>
          <button
            type="button"
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px]",
              viewport === "mobile"
                ? "bg-muted font-medium text-foreground"
                : "text-muted-foreground"
            )}
            onClick={() => setViewport("mobile")}
            title="手机视口 (390px)"
          >
            <Smartphone className="size-3" /> 390px
          </button>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {html && html.origins.length > 0 ? (
            <>
              <span
                className="max-w-52 truncate text-[11px] text-muted-foreground"
                title={html.origins.join(", ")}
              >
                外部源：{html.origins.map((origin) => new URL(origin).host).join("、")}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                aria-pressed={approved === html}
                onClick={() => setApproved(approved === html ? null : html)}
              >
                {approved === html ? "停用外部资源" : "允许外部资源"}
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => setRunNonce((prev) => prev + 1)}
          >
            <RefreshCw className="size-3" /> 重新运行
          </Button>
        </div>
      </div>
      {html && html.missing.length > 0 ? (
        <div
          role="status"
          className="border-b border-border bg-amber-500/10 px-3 py-1 text-[11px] text-amber-700 dark:text-amber-300"
        >
          未载入 {html.missing.length} 项相对资源：{html.missing.slice(0, 4).join("、")}
          {html.missing.length > 4 ? "…" : ""}
        </div>
      ) : null}
      {runtimeErrors.length > 0 ? (
        <div
          role="alert"
          className="border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-800 dark:text-amber-300"
        >
          预览运行报错：{runtimeErrors[0]}
          {html && html.origins.length > 0 && approved !== html
            ? "（请先点击上方「允许外部资源」）"
            : html && html.origins.length > 0
              ? "（可能是当前浏览器网络无法访问外部 CDN，如 cdn.jsdelivr.net）"
              : ""}
        </div>
      ) : null}
      {error ? (
        <div role="alert" className="m-auto p-6 text-sm text-destructive">
          HTML 预览失败：{error}
        </div>
      ) : loading && !srcDoc ? (
        <div role="status" className="m-auto p-6 text-sm text-muted-foreground">
          正在构建 HTML 运行环境（内联本地脚本与样式）…
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-stretch justify-center overflow-auto bg-muted/20 p-2">
          <iframe
            key={`${runNonce}-${approved === html ? "ext" : "local"}`}
            sandbox="allow-scripts"
            referrerPolicy="no-referrer"
            title={tab.path}
            className={cn(
              "min-h-full border border-border bg-white shadow-sm transition-all",
              viewport === "full"
                ? "w-full border-0 shadow-none"
                : viewport === "tablet"
                  ? "w-[768px] max-w-full rounded-xl"
                  : "w-[390px] max-w-full rounded-2xl"
            )}
            srcDoc={srcDoc}
          />
        </div>
      )}
    </div>
  );
}

function ImageOrSvgPreview({
  tab,
  projectId,
  svgSource
}: {
  tab: PreviewTab;
  projectId: string;
  svgSource?: string;
}) {
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [backdrop, setBackdrop] = useState<BackdropStyle>("checker");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [svgBlobUrl, setSvgBlobUrl] = useState("");

  useEffect(() => {
    setMediaError(false);
    setZoom("fit");
  }, [tab.path, projectId]);

  useEffect(() => {
    if (svgSource === undefined) return;
    const blob = new Blob([svgSource], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    setSvgBlobUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [svgSource]);

  const src = svgSource !== undefined ? svgBlobUrl : mediaUrl(projectId, tab.path);
  const zoomPercent = zoom === "fit" ? 100 : zoom;

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-3 py-1.5 text-xs">
        <span className="font-mono text-[11px] text-muted-foreground">
          {svgSource !== undefined ? "SVG 实时预览" : "图片预览"}
          {tab.size ? ` · ${formatDataSize(tab.size)}` : ""}
        </span>
        <div className="ml-auto flex flex-wrap items-center gap-1">
          <div className="inline-flex rounded-lg border border-border bg-background p-0.5 text-[11px]">
            {(
              [
                ["checker", "棋盘"],
                ["light", "浅底"],
                ["dark", "深底"]
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={cn(
                  "rounded px-1.5 py-0.5",
                  backdrop === key
                    ? "bg-muted font-medium text-foreground"
                    : "text-muted-foreground"
                )}
                onClick={() => setBackdrop(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => setZoom((prev) => Math.max(25, (prev === "fit" ? 100 : prev) - 25))}
            aria-label="缩小"
          >
            <ZoomOut className="size-3" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant={zoom === "fit" ? "secondary" : "outline"}
            className="h-7 px-2 text-[11px]"
            onClick={() => setZoom(zoom === "fit" ? 100 : "fit")}
          >
            {zoom === "fit" ? "适应" : `${zoom}%`}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => setZoom((prev) => Math.min(400, (prev === "fit" ? 100 : prev) + 25))}
            aria-label="放大"
          >
            <ZoomIn className="size-3" />
          </Button>
          {src ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[11px]"
              onClick={() => setLightboxOpen(true)}
            >
              <Maximize2 className="size-3" /> 全屏
            </Button>
          ) : null}
        </div>
      </div>
      <div
        className={cn(
          "flex min-h-0 flex-1 items-center justify-center overflow-auto p-6",
          backdrop === "light" && "bg-white",
          backdrop === "dark" && "bg-zinc-950"
        )}
        style={backdrop === "checker" ? CHECKER_STYLE : undefined}
      >
        {mediaError || !src ? (
          <p className="text-sm text-muted-foreground">
            {svgSource !== undefined ? "SVG 内容无效，无法渲染预览" : "图片无法显示"}
          </p>
        ) : zoom === "fit" && svgSource === undefined ? (
          <button
            type="button"
            className="max-h-full max-w-full cursor-zoom-in"
            onClick={() => setLightboxOpen(true)}
          >
            <BoundedImage
              src={src}
              alt={tab.path}
              className="max-h-full max-w-full rounded-lg border border-border/60 shadow-sm object-contain"
              maxWidth={FILE_PREVIEW_IMAGE_MAX_WIDTH}
              maxHeight={FILE_PREVIEW_IMAGE_MAX_HEIGHT}
              onError={() => setMediaError(true)}
            />
          </button>
        ) : (
          <img
            src={src}
            alt={tab.path}
            className={cn(
              "rounded-lg border border-border/60 shadow-sm object-contain",
              zoom === "fit" ? "max-h-full max-w-full" : "max-w-none"
            )}
            style={
              zoom === "fit"
                ? undefined
                : { transform: `scale(${zoomPercent / 100})`, transformOrigin: "center" }
            }
            onError={() => setMediaError(true)}
            onClick={() => setLightboxOpen(true)}
          />
        )}
      </div>
      {src ? (
        <ImagePreviewDialog
          open={lightboxOpen}
          src={src}
          alt={tab.path}
          onOpenChange={setLightboxOpen}
        />
      ) : null}
    </div>
  );
}

function PdfWorkspacePreview({ tab, projectId }: { tab: PreviewTab; projectId: string }) {
  const [blobUrl, setBlobUrl] = useState("");
  const [error, setError] = useState("");
  const rawUrl = mediaUrl(projectId, tab.path);
  const downloadHref = fileDownloadUrl(projectId, tab.path);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    setBlobUrl("");
    setError("");
    void (async () => {
      try {
        const res = await fetch(rawUrl, {
          signal: controller.signal,
          credentials: "same-origin"
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(new Blob([blob], { type: "application/pdf" }));
        setBlobUrl(objectUrl);
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "PDF 加载失败");
        }
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [rawUrl]);

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border bg-muted/20 px-3 py-1.5 text-xs">
        <span className="font-mono text-[11px] text-muted-foreground">
          PDF 文档预览{tab.size ? ` · ${formatDataSize(tab.size)}` : ""}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          {blobUrl ? (
            <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
              <a href={blobUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="size-3" /> 新窗口打开
              </a>
            </Button>
          ) : null}
          <Button asChild size="sm" variant="outline" className="h-7 px-2 text-[11px]">
            <a href={downloadHref} download={fileName(tab.path)}>
              <Download className="size-3" /> 下载
            </a>
          </Button>
        </div>
      </div>
      {error ? (
        <div className="m-auto p-6 text-center text-sm text-muted-foreground">
          无法内嵌预览 PDF（{error}），请点击右上角下载查看。
        </div>
      ) : !blobUrl ? (
        <div className="m-auto p-6 text-sm text-muted-foreground">正在加载 PDF 文档…</div>
      ) : (
        <iframe title={tab.path} src={blobUrl} className="min-h-0 w-full flex-1 border-0 bg-muted" />
      )}
    </div>
  );
}

function CsvWorkspacePreview({ tab }: { tab: PreviewTab }) {
  const [query, setQuery] = useState("");
  const delimiter: "," | "\t" = /\.tsv$/i.test(tab.path) ? "\t" : ",";
  const parsed = useMemo(() => parseDelimitedTable(tab.draft, delimiter, 1000), [tab.draft, delimiter]);
  const header = parsed.rows[0] ?? [];
  const body = parsed.rows.slice(1);
  const filteredBody = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return body;
    return body.filter((row) => row.some((cell) => cell.toLowerCase().includes(q)));
  }, [body, query]);

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border bg-muted/20 px-3 py-1.5 text-xs">
        <span className="font-mono text-[11px] text-muted-foreground">
          {delimiter === "\t" ? "TSV" : "CSV"} 表格预览 · {body.length} 行 × {parsed.colCount} 列
          {parsed.truncated ? "（仅展示前 1000 行）" : ""}
        </span>
        <div className="relative ml-auto w-56 max-w-full">
          <Search className="pointer-events-none absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="筛选表格内容…"
            className="h-7 pl-7 text-xs"
          />
        </div>
      </div>
      {parsed.rows.length === 0 ? (
        <div className="m-auto p-6 text-sm text-muted-foreground">表格内容为空</div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-muted/90 backdrop-blur">
              <tr>
                <th className="w-10 border-b border-r border-border px-2 py-1.5 text-right font-mono text-[10px] text-muted-foreground">
                  #
                </th>
                {Array.from({ length: parsed.colCount }).map((_, colIdx) => (
                  <th
                    key={colIdx}
                    className="max-w-[280px] truncate border-b border-r border-border px-2.5 py-1.5 font-semibold"
                    title={header[colIdx] ?? ""}
                  >
                    {header[colIdx] || `Col ${colIdx + 1}`}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredBody.map((row, rowIdx) => (
                <tr key={rowIdx} className="hover:bg-muted/40">
                  <td className="border-b border-r border-border/60 px-2 py-1 text-right font-mono text-[10px] text-muted-foreground">
                    {rowIdx + 1}
                  </td>
                  {Array.from({ length: parsed.colCount }).map((_, colIdx) => (
                    <td
                      key={colIdx}
                      className="max-w-[320px] truncate border-b border-r border-border/60 px-2.5 py-1 font-mono text-[11px]"
                      title={row[colIdx] ?? ""}
                    >
                      {row[colIdx] ?? ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function JsonNode({
  label,
  value,
  depth,
  defaultExpandDepth
}: {
  label?: string | undefined;
  value: unknown;
  depth: number;
  defaultExpandDepth: number;
}) {
  const [expanded, setExpanded] = useState(depth < defaultExpandDepth);
  useEffect(() => {
    setExpanded(depth < defaultExpandDepth);
  }, [defaultExpandDepth, depth]);

  const isArray = Array.isArray(value);
  const isObject = Boolean(value) && typeof value === "object" && !isArray;

  if (!isArray && !isObject) {
    const colorClass =
      typeof value === "string"
        ? "text-emerald-700 dark:text-emerald-400"
        : typeof value === "number"
          ? "text-sky-700 dark:text-sky-400"
          : typeof value === "boolean"
            ? "text-amber-700 dark:text-amber-400"
            : "text-muted-foreground";
    return (
      <div className="flex items-start gap-1 py-0.5 font-mono text-xs leading-5">
        {label !== undefined ? (
          <span className="shrink-0 text-violet-700 dark:text-violet-400">
            {JSON.stringify(label)}:{" "}
          </span>
        ) : null}
        <span className={cn("break-all", colorClass)}>{JSON.stringify(value)}</span>
      </div>
    );
  }

  const entries: Array<[string, unknown]> = isArray
    ? (value as unknown[]).map((item, idx) => [String(idx), item])
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-xs leading-5">
      <button
        type="button"
        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-muted/60"
        onClick={() => setExpanded((prev) => !prev)}
      >
        {expanded ? <ChevronDown className="size-3" /> : <ChevronRight className="size-3" />}
        {label !== undefined ? (
          <span className="text-violet-700 dark:text-violet-400">{JSON.stringify(label)}:</span>
        ) : null}
        <span className="text-muted-foreground">
          {isArray ? `Array(${entries.length})` : `Object(${entries.length})`}
        </span>
      </button>
      {expanded ? (
        <div className="ml-4 border-l border-border/60 pl-3">
          {entries.slice(0, 500).map(([key, item]) => (
            <JsonNode
              key={key}
              label={isArray ? undefined : key}
              value={item}
              depth={depth + 1}
              defaultExpandDepth={defaultExpandDepth}
            />
          ))}
          {entries.length > 500 ? (
            <div className="py-1 text-[11px] text-muted-foreground">
              … 其余 {entries.length - 500} 项已折叠
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function JsonWorkspacePreview({ tab, theme }: { tab: PreviewTab; theme: "light" | "dark" }) {
  const [expandDepth, setExpandDepth] = useState(2);
  const parsed = useMemo(() => {
    const trimmed = tab.draft.trim();
    if (!trimmed) return { ok: true as const, value: null, formatted: "" };
    if (/\.ndjson$|\.jsonl$/i.test(tab.path)) {
      try {
        const items = trimmed
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
          .map((line) => JSON.parse(line));
        return { ok: true as const, value: items, formatted: JSON.stringify(items, null, 2) };
      } catch (error) {
        return { ok: false as const, error: error instanceof Error ? error.message : "JSONL 解析失败" };
      }
    }
    try {
      const value = JSON.parse(trimmed);
      return { ok: true as const, value, formatted: JSON.stringify(value, null, 2) };
    } catch (error) {
      return { ok: false as const, error: error instanceof Error ? error.message : "JSON 解析失败" };
    }
  }, [tab.draft, tab.path]);

  if (!parsed.ok) {
    return (
      <div className="flex h-full min-h-0 flex-1 flex-col">
        <div className="border-b border-border bg-amber-500/10 px-3 py-1.5 text-xs text-amber-700 dark:text-amber-300">
          JSON 语法暂无效（{parsed.error}），以下展示代码高亮：
        </div>
        <div className="min-h-0 flex-1 overflow-auto">
          <CodeSyntaxPreview tab={tab} theme={theme} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-muted/20 px-3 py-1.5 text-xs">
        <span className="font-mono text-[11px] text-muted-foreground">JSON 结构化预览</span>
        <div className="ml-auto flex items-center gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => setExpandDepth(8)}
          >
            展开全部
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() => setExpandDepth(1)}
          >
            折叠
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px]"
            onClick={() =>
              void copyTextToClipboard(parsed.formatted).then((ok) =>
                ok ? toast.success("已复制格式化 JSON") : toast.error("复制失败")
              )
            }
          >
            <Copy className="size-3" /> 复制格式化
          </Button>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <JsonNode value={parsed.value} depth={0} defaultExpandDepth={expandDepth} />
      </div>
    </div>
  );
}

function CodeSyntaxPreview({ tab, theme }: { tab: PreviewTab; theme: "light" | "dark" }) {
  return (
    <Highlight
      theme={theme === "dark" ? themes.oneDark : themes.oneLight}
      code={tab.draft}
      language={languageFor(tab.path)}
    >
      {({ className, style, tokens, getLineProps, getTokenProps }) => (
        <pre
          className={`${className} min-h-full min-w-max p-4 text-[12px] leading-5 sm:text-[13px]`}
          style={style}
        >
          {tokens.map((line, lineIndex) => (
            <div key={lineIndex} {...getLineProps({ line })} className="table-row">
              <span className="table-cell select-none pr-5 text-right opacity-45">
                {lineIndex + 1}
              </span>
              <span className="table-cell">
                {line.map((token, tokenIndex) => (
                  <span key={tokenIndex} {...getTokenProps({ token })} />
                ))}
              </span>
            </div>
          ))}
        </pre>
      )}
    </Highlight>
  );
}

function markdownResourceHref(base: URL, href?: string) {
  if (!href || /^(?:[/\\?#]|[a-z][\w+.-]*:)/i.test(href)) return href;
  const url = new URL(href, base);
  return url.pathname.slice(1) + url.search + url.hash;
}

export function RichFilePreview({
  tab,
  theme,
  projectId,
  binaryFallback
}: {
  tab: PreviewTab;
  theme: "light" | "dark";
  projectId: string;
  binaryFallback: React.ReactNode;
}) {
  const [mediaError, setMediaError] = useState(false);
  useEffect(() => {
    setMediaError(false);
  }, [tab.path, tab.previewKind, projectId]);

  if (mediaError) return <>{binaryFallback}</>;

  if (tab.previewKind === "html") {
    return <HtmlWorkspacePreview tab={tab} projectId={projectId} />;
  }
  if (tab.previewKind === "svg") {
    return <ImageOrSvgPreview tab={tab} projectId={projectId} svgSource={tab.draft} />;
  }
  if (tab.previewKind === "image") {
    return <ImageOrSvgPreview tab={tab} projectId={projectId} />;
  }
  if (tab.previewKind === "pdf") {
    return <PdfWorkspacePreview tab={tab} projectId={projectId} />;
  }
  if (tab.previewKind === "audio") {
    return (
      <div className="flex h-full min-h-0 w-full flex-1 flex-col items-center justify-center gap-3 p-6">
        <p className="font-mono text-xs text-muted-foreground">
          {fileName(tab.path)} {tab.size ? `· ${formatDataSize(tab.size)}` : ""}
        </p>
        <audio
          controls
          src={mediaUrl(projectId, tab.path)}
          className="w-full max-w-xl"
          onError={() => setMediaError(true)}
        />
      </div>
    );
  }
  if (tab.previewKind === "video") {
    return (
      <div className="flex h-full min-h-0 w-full flex-1 flex-col items-center justify-center gap-2 overflow-auto bg-black/5 p-4">
        <video
          onError={() => setMediaError(true)}
          controls
          src={mediaUrl(projectId, tab.path)}
          className="max-h-full max-w-full rounded-lg bg-black shadow-sm"
        />
      </div>
    );
  }
  if (tab.previewKind === "binary") {
    return <>{binaryFallback}</>;
  }
  if (tab.previewKind === "csv") {
    return <CsvWorkspacePreview tab={tab} />;
  }
  if (tab.previewKind === "json") {
    return <JsonWorkspacePreview tab={tab} theme={theme} />;
  }
  if (isMarkdownFile(tab.path) || tab.previewKind === "markdown") {
    // A virtual base lets the browser resolve relative paths without using the chat page URL.
    const path = tab.path.split("/").map(encodeURIComponent).join("/");
    const base = new URL(`https://preview.invalid/${path}`);
    return (
      <div className="markdown mx-auto w-full max-w-5xl px-5 py-6 sm:px-8 sm:py-8 [&_th]:whitespace-nowrap [&_td]:align-top">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            a: ({ href, children }) => (
              <ChatPreviewLink href={markdownResourceHref(base, href)}>{children}</ChatPreviewLink>
            ),
            img: ({ src, alt }) => (
              <ChatPreviewImage src={markdownResourceHref(base, src)} alt={alt} />
            )
          }}
        >
          {tab.draft}
        </ReactMarkdown>
      </div>
    );
  }
  return <CodeSyntaxPreview tab={tab} theme={theme} />;
}
