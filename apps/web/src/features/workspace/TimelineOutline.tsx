import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowDownToLine, ArrowUp, ListTree } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { SessionOutlineItem } from "@/types";
import {
  defaultOutlineOpen,
  isCompactOutlineViewport,
  TIMELINE_OUTLINE_STORAGE_KEY
} from "@/features/workspace/timeline-outline";

function persistOutlineOpen(next: boolean) {
  try {
    localStorage.setItem(TIMELINE_OUTLINE_STORAGE_KEY, next ? "open" : "closed");
  } catch {
    // Ignore private-mode / storage failures.
  }
}

export function useTimelineOutline(items: SessionOutlineItem[]) {
  const [open, setOpen] = useState(() => defaultOutlineOpen());
  const setOutlineOpen = (next: boolean) => {
    setOpen(next);
    persistOutlineOpen(next);
  };
  const jump = (id: string, onJump: (id: string) => void) => {
    onJump(id);
    if (isCompactOutlineViewport()) setOutlineOpen(false);
  };
  return {
    open,
    hasItems: items.length > 0,
    setOutlineOpen,
    jump
  };
}

export function TimelineOutlineToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <Button
      type="button"
      size="icon"
      variant="outline"
      className={`timeline-outline-toggle ${open ? "is-open" : ""}`}
      aria-pressed={open}
      aria-label={open ? "收起对话大纲" : "打开对话大纲"}
      title={open ? "收起大纲" : "对话大纲"}
      onClick={onToggle}
    >
      <ListTree className="size-4" />
    </Button>
  );
}

export function TimelineOutlinePanel({
  open,
  items,
  activeId,
  onJump,
  onClose
}: {
  open: boolean;
  items: SessionOutlineItem[];
  activeId?: string | undefined;
  onJump: (id: string) => void;
  onClose: () => void;
}) {
  const listRef = useRef<HTMLDivElement | null>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const [hasLongContent, setHasLongContent] = useState(false);

  const syncScrollHint = useCallback(() => {
    const node = listRef.current;
    if (!node) return;
    const remaining = node.scrollHeight - node.scrollTop - node.clientHeight;
    setHasMoreBelow(remaining > 12);
    setHasLongContent(node.clientHeight > 0 && node.scrollHeight > node.clientHeight * 2);
  }, []);

  useEffect(() => {
    if (!open || items.length === 0) {
      setHasMoreBelow(false);
      return;
    }
    syncScrollHint();
    const node = listRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(syncScrollHint);
    observer.observe(node);
    const firstChild = node.firstElementChild;
    if (firstChild) observer.observe(firstChild);
    return () => observer.disconnect();
  }, [open, items.length, syncScrollHint]);

  if (!open || items.length === 0) return null;

  const activeIndex = activeId ? items.findIndex((item) => item.id === activeId) : -1;
  const stepJump = (delta: -1 | 1) => {
    if (!items.length) return;
    const base = activeIndex >= 0 ? activeIndex : delta < 0 ? items.length - 1 : 0;
    const targetIndex = Math.max(
      0,
      Math.min(items.length - 1, base + (activeIndex >= 0 ? delta : 0))
    );
    const target = items[targetIndex];
    if (target) onJump(target.id);
  };

  return (
    <>
      <button
        type="button"
        className="timeline-outline-scrim"
        aria-label="关闭对话大纲"
        onClick={onClose}
      />
      <nav className="timeline-outline timeline-outline-compact is-open" aria-label="对话大纲">
        <div className="timeline-outline-header">
          <p className="timeline-outline-heading">对话大纲</p>
          <div className="flex items-center gap-1">
            {items.length > 1 ? (
              <>
                <button
                  type="button"
                  aria-label="上一条提问"
                  title="上一条提问"
                  onClick={() => stepJump(-1)}
                  className="grid size-5 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ArrowUp className="size-3" />
                </button>
                <button
                  type="button"
                  aria-label="下一条提问"
                  title="下一条提问"
                  onClick={() => stepJump(1)}
                  className="grid size-5 place-items-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <ArrowDown className="size-3" />
                </button>
              </>
            ) : null}
            <span className="font-mono text-[10px] text-muted-foreground/80 tabular-nums">
              {items.length}
            </span>
          </div>
        </div>
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            ref={listRef}
            onScroll={syncScrollHint}
            tabIndex={0}
            className="timeline-outline-list subtle-scrollbar focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
          >
            <div className="flex flex-col gap-0.5 pb-1">
              {items.map((item, index) => (
                <button
                  key={item.id}
                  type="button"
                  className={item.id === activeId ? "is-active" : undefined}
                  title={item.title}
                  onClick={() => onJump(item.id)}
                >
                  <span className="timeline-outline-index kind-user">{index + 1}</span>
                  <span className="min-w-0 truncate">{item.title}</span>
                </button>
              ))}
            </div>
          </div>
          {hasMoreBelow ? (
            <div className="timeline-outline-scroll-fade gap-1.5">
              <button
                type="button"
                aria-label="向下滚动查看更多大纲"
                title="向下查看更多"
                className="timeline-outline-scroll-btn"
                onClick={() => {
                  const node = listRef.current;
                  if (!node) return;
                  node.scrollBy({
                    top: Math.max(140, node.clientHeight * 0.72),
                    behavior: "smooth"
                  });
                }}
              >
                <ArrowDown className="size-3" />
              </button>
              {hasLongContent ? (
                <button
                  type="button"
                  aria-label="滚动到大纲底部"
                  title="直接滚动到大纲底部"
                  className="timeline-outline-scroll-btn"
                  onClick={() => {
                    const node = listRef.current;
                    if (!node) return;
                    node.scrollTo({
                      top: node.scrollHeight - node.clientHeight,
                      behavior: "smooth"
                    });
                  }}
                >
                  <ArrowDownToLine className="size-3" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </nav>
    </>
  );
}

export function TimelineOutline({
  items,
  activeId,
  onJump
}: {
  items: SessionOutlineItem[];
  activeId?: string | undefined;
  onJump: (id: string) => void;
}) {
  const outline = useTimelineOutline(items);
  if (!outline.hasItems) return null;
  return (
    <>
      <TimelineOutlineToggle
        open={outline.open}
        onToggle={() => outline.setOutlineOpen(!outline.open)}
      />
      <TimelineOutlinePanel
        open={outline.open}
        items={items}
        activeId={activeId}
        onJump={(id) => outline.jump(id, onJump)}
        onClose={() => outline.setOutlineOpen(false)}
      />
    </>
  );
}
