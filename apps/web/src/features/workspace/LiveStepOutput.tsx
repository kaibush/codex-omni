import { ArrowDownToLine, ChevronDown, ChevronUp } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { LiveWorkbenchStep } from "./live-workbench";

// One scroll position for a command and its result. The filter and card actions
// stay outside this viewport, including when the full command is expanded.
export function LiveStepOutput({ step, text }: { step: LiveWorkbenchStep; text: string }) {
  const viewport = useRef<HTMLDivElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);
  const [following, setFollowing] = useState(true);

  useLayoutEffect(() => {
    const node = preview.current;
    if (!node || expanded) return;
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [expanded, step.request]);

  useLayoutEffect(() => {
    const node = viewport.current;
    if (!node || !step.running) return;
    if (following) node.scrollTop = node.scrollHeight;
    else if (node.scrollHeight <= node.clientHeight) setFollowing(true);
  }, [step.running, text, following, expanded]);

  const label = step.command ? "命令" : "请求";
  const toggleLabel = expanded ? "收起" + label : "展开完整" + label;
  return (
    <div className="relative">
      <div
        ref={viewport}
        role="region"
        aria-label={label + "与输出"}
        tabIndex={0}
        className="max-h-[clamp(10rem,38dvh,28rem)] overflow-y-auto bg-muted/30 font-mono text-[11px] leading-relaxed [overflow-wrap:anywhere] focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring/70"
        onScroll={(event) => {
          if (!step.running) return;
          const node = event.currentTarget;
          setFollowing(node.scrollHeight - node.clientHeight - node.scrollTop < 16);
        }}
      >
        {step.request ? (
          <div className="flex items-start gap-1 border-b border-border/60 px-3 py-2 text-muted-foreground">
            <div
              ref={preview}
              className={expanded ? "whitespace-pre-wrap" : "line-clamp-3 whitespace-pre-wrap"}
            >
              {step.command ? `$ ${step.request}` : step.request}
            </div>
            {clipped ? (
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={toggleLabel}
                title={toggleLabel}
                onClick={() => {
                  if (!expanded && step.running) setFollowing(false);
                  setExpanded(!expanded);
                }}
                className="ml-auto grid size-5 shrink-0 place-items-center rounded hover:bg-muted hover:text-foreground"
              >
                {expanded ? (
                  <ChevronUp className="size-3.5" />
                ) : (
                  <ChevronDown className="size-3.5" />
                )}
              </button>
            ) : null}
          </div>
        ) : null}
        {text ? (
          <pre className="px-3 py-2.5 whitespace-pre-wrap text-foreground/90">{text}</pre>
        ) : (
          <div className="px-3 py-2.5 text-muted-foreground">
            {step.output
              ? "没有匹配当前筛选条件的日志行"
              : step.running
                ? "正在等待输出…"
                : "无输出内容"}
          </div>
        )}
      </div>
      {step.running && !following ? (
        <button
          type="button"
          className="absolute right-5 bottom-2 grid size-7 place-items-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-foreground"
          aria-label="跟随最新输出"
          title="跟随最新输出"
          onClick={() => {
            viewport.current?.focus({ preventScroll: true });
            setFollowing(true);
          }}
        >
          <ArrowDownToLine className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}
