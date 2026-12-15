import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function ScrollableWorkbenchPane({
  children,
  hintLabel = "向下滚动查看更多内容",
  watchKey,
  contentClassName
}: {
  children: ReactNode;
  hintLabel?: string;
  watchKey?: string | number;
  contentClassName?: string;
}) {
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const scrollBoxRef = useRef<HTMLDivElement | null>(null);

  const syncScrollHint = useCallback(() => {
    const node = scrollBoxRef.current;
    if (!node) return;
    const remaining = node.scrollHeight - node.scrollTop - node.clientHeight;
    setHasMoreBelow(remaining > 24);
  }, []);

  useEffect(() => {
    syncScrollHint();
    const node = scrollBoxRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncScrollHint);
    observer.observe(node);
    const firstChild = node.firstElementChild;
    if (firstChild) observer.observe(firstChild);
    return () => observer.disconnect();
  }, [syncScrollHint, watchKey]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
      <div
        ref={scrollBoxRef}
        onScroll={syncScrollHint}
        className="no-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain p-3.5"
      >
        <div className={cn("space-y-3", contentClassName)}>{children}</div>
      </div>
      {hasMoreBelow ? (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-sidebar via-sidebar/85 to-transparent pt-6 pb-2.5">
          <button
            type="button"
            aria-label={hintLabel}
            title="向下查看更多"
            onClick={() => {
              const node = scrollBoxRef.current;
              if (!node) return;
              node.scrollBy({ top: Math.max(220, node.clientHeight * 0.72), behavior: "smooth" });
            }}
            className="pointer-events-auto inline-flex size-7 items-center justify-center rounded-full border border-border/90 bg-background/95 text-muted-foreground shadow-sm backdrop-blur-sm transition-all hover:-translate-y-0.5 hover:border-foreground/25 hover:text-foreground active:scale-95"
          >
            <ArrowDown className="size-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
