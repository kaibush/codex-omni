import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject
} from "react";
import {
  estimateTimelineItemSize,
  findTimelineAnchorIndex,
  shouldUpdateMeasuredHeight,
  shouldVirtualizeTimeline,
  stickyVisibleRange,
  visibleWindow
} from "./virtual-window";
import { TimelineErrorBoundary } from "./TimelineErrorBoundary";

const DEFAULT_THRESHOLD = 8;
const DEFAULT_OVERSCAN = 2;
const DEFAULT_OVERSCAN_PX = 480;
const ITEM_GAP = 12;
const PROCESS_ITEM_GAP = 2;
const STICKY_MAX = 12;
const PROCESS_KINDS = new Set(["reasoning", "activity", "tool", "file"]);

function isProcessKind(kind: string | undefined): boolean {
  return Boolean(kind && PROCESS_KINDS.has(kind));
}

function pinScrollerToBottom(
  scroller: HTMLElement,
  options?: { cancelMomentum?: boolean }
) {
  const initialTarget = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  if (options?.cancelMomentum && Math.abs(scroller.scrollTop - initialTarget) > 64) {
    // iOS Safari / WebKit ignores or overwrites programmatic scrollTop updates
    // while inertial momentum scrolling is active, which can strand the viewport
    // over a virtual gap (white screen). Temporarily toggling overflow-y with a
    // synchronous reflow cleanly cancels UIKit momentum deceleration.
    const previousOverflowY = scroller.style.overflowY;
    scroller.style.overflowY = "hidden";
    void scroller.offsetHeight;
    scroller.style.overflowY = previousOverflowY;
  }
  const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
  if (Math.abs(scroller.scrollTop - maxScroll) >= 1) {
    scroller.scrollTop = maxScroll;
  }
}

export function VirtualTimeline<
  T extends { id: string; kind: string; text?: string | undefined; data?: unknown }
>({
  items,
  scrollRef,
  stickToBottom,
  followingLive,
  scrollBottomNonce = 0,
  onScrollPositionSync,
  scrollToId,
  lockItemId,
  onLockHandled,
  renderItem,
  overscan = DEFAULT_OVERSCAN,
  overscanPx = DEFAULT_OVERSCAN_PX,
  threshold = DEFAULT_THRESHOLD
}: {
  items: T[];
  scrollRef: RefObject<HTMLElement | null>;
  stickToBottom?: { current: boolean } | undefined;
  followingLive?: boolean | undefined;
  scrollBottomNonce?: number | undefined;
  onScrollPositionSync?: ((scrollTop: number) => void) | undefined;
  scrollToId?: string | undefined;
  lockItemId?: string | undefined;
  onLockHandled?: (() => void) | undefined;
  renderItem: (
    item: T,
    index: number,
    meta: { lite: boolean; height: number | undefined }
  ) => ReactNode;
  overscan?: number | undefined;
  overscanPx?: number | undefined;
  threshold?: number | undefined;
}) {
  const isFollowingBottom = followingLive ?? Boolean(stickToBottom?.current);
  const listRef = useRef<HTMLDivElement | null>(null);
  const sizeMap = useRef(new Map<string, number>());
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const stickyRef = useRef({ start: 0, end: 0 });
  const previousItemsRef = useRef(items);
  const previousItems = previousItemsRef.current;
  const previousScrollBottomNonceRef = useRef(scrollBottomNonce);
  const scrollBottomRequested = previousScrollBottomNonceRef.current !== scrollBottomNonce;
  const previousFollowingRef = useRef(isFollowingBottom);
  const handledScrollToId = useRef<string | undefined>(undefined);
  const jumpIndex =
    scrollToId && !isFollowingBottom && handledScrollToId.current !== scrollToId
      ? items.findIndex((item) => item.id === scrollToId || item.id.endsWith(`-${scrollToId}`))
      : -1;
  const resumedFollowing = !previousFollowingRef.current && isFollowingBottom;
  const headChanged = previousItems[0]?.id !== items[0]?.id;
  const anchorIndex = findTimelineAnchorIndex(items, {
    lockItemId,
    ...(lockItemId || headChanged ? { previousItems } : {})
  });
  const pinToAnchor =
    anchorIndex >= 0 && (Boolean(lockItemId) || (headChanged && !isFollowingBottom));
  // Keep the previous visible window during a history prepend. Clearing it
  // immediately can leave one blank frame while the new measurements settle.
  // Always clear stale sticky cards when explicitly jumping back to live tail.
  if ((headChanged && !pinToAnchor) || scrollBottomRequested || resumedFollowing) {
    stickyRef.current = { start: 0, end: 0 };
  }
  const frameRef = useRef<number | null>(null);
  const [version, setVersion] = useState(0);

  const bump = useCallback((sync = false) => {
    if (sync) {
      setVersion((value) => value + 1);
      return;
    }
    if (frameRef.current != null) return;
    frameRef.current = window.requestAnimationFrame(() => {
      frameRef.current = null;
      setVersion((value) => value + 1);
    });
  }, []);

  useEffect(() => {
    const ids = new Set(items.map((item) => item.id));
    for (const id of sizeMap.current.keys()) {
      if (!ids.has(id)) sizeMap.current.delete(id);
    }
  }, [items]);

  useEffect(
    () => () => {
      if (frameRef.current != null) window.cancelAnimationFrame(frameRef.current);
    },
    []
  );

  const sizeOf = useCallback((index: number) => {
    const item = itemsRef.current[index];
    if (!item) return 72 + ITEM_GAP;
    const base = sizeMap.current.get(item.id) ?? estimateTimelineItemSize(item);
    if (index === itemsRef.current.length - 1) return base;
    const nextItem = itemsRef.current[index + 1];
    const gap = isProcessKind(item.kind) && isProcessKind(nextItem?.kind) ? PROCESS_ITEM_GAP : ITEM_GAP;
    return base + gap;
  }, []);

  const measure = useCallback(
    (id: string, height: number) => {
      const next = Math.round(height);
      const previous = sizeMap.current.get(id);
      if (!shouldUpdateMeasuredHeight(previous, next)) return;
      const index = itemsRef.current.findIndex((item) => item.id === id);
      const scroller = scrollRef.current;
      const listTop = listRef.current?.offsetTop ?? 0;
      const delta = previous != null ? next - previous : 0;
      const followingNow = stickToBottom ? stickToBottom.current : isFollowingBottom;
      if (
        scroller &&
        index >= 0 &&
        previous &&
        !followingNow &&
        !pinToAnchor &&
        scroller.scrollTop > 0
      ) {
        let offset = listTop;
        for (let cursor = 0; cursor < index; cursor += 1) offset += sizeOf(cursor);
        // Only adjust scrollTop when the resized card sits completely above the
        // viewport. Compensating for a card currently intersecting the viewport
        // (e.g. collapsing a tall Thinking/tool card) jumps scrollTop violently
        // upward into blank space or distant history.
        if (offset + previous <= scroller.scrollTop) {
          scroller.scrollTop = Math.max(0, scroller.scrollTop + delta);
        }
      }
      sizeMap.current.set(id, next);
      if (scroller && followingNow) {
        pinScrollerToBottom(scroller);
        onScrollPositionSync?.(scroller.scrollTop);
      }
      // Re-window synchronously when a card expands or collapses significantly
      // so newly exposed space fills immediately without a blank frame.
      bump(Math.abs(delta) >= 80);
    },
    [bump, isFollowingBottom, onScrollPositionSync, pinToAnchor, scrollRef, sizeOf, stickToBottom]
  );

  const virtualized = shouldVirtualizeTimeline(items, { threshold });
  const range = (() => {
    void version;
    if (!virtualized) {
      return {
        start: 0,
        end: items.length,
        tightStart: 0,
        tightEnd: items.length,
        paddingTop: 0,
        paddingBottom: 0,
        totalHeight: 0,
        virtualized: false
      };
    }
    const scroller = scrollRef.current;
    const viewportHeight = scroller?.clientHeight ?? 800;
    const effectiveOverscanPx = scroller
      ? Math.max(DEFAULT_OVERSCAN_PX, viewportHeight * 1.5)
      : overscanPx;
    const listTop = listRef.current?.offsetTop ?? 0;
    const realScrollTop = Math.max(0, (scroller?.scrollTop ?? 0) - listTop);
    // Pinning to the bottom must not wait for scrollTop. The first paint (and
    // the first 折叠/平铺/展开 remount) still has scrollTop=0, which would
    // window the oldest cards and leave a huge empty padding below.
    // History prepend is the opposite: keep the previous card even if live
    // follow is still true or the lock id was grouped/filtered away.
    let scrollTop = realScrollTop;
    if (jumpIndex >= 0 || pinToAnchor) {
      let offset = 0;
      const targetIndex = jumpIndex >= 0 ? jumpIndex : anchorIndex;
      for (let cursor = 0; cursor < targetIndex; cursor += 1) offset += sizeOf(cursor);
      scrollTop = Math.max(0, offset - (jumpIndex >= 0 ? viewportHeight / 3 : 0));
    } else if (isFollowingBottom) {
      scrollTop = Number.MAX_SAFE_INTEGER;
    }
    let nextWindow = visibleWindow({
      itemCount: items.length,
      itemSize: sizeOf,
      scrollTop,
      viewportHeight,
      overscan,
      overscanPx: effectiveOverscanPx
    });
    if (
      jumpIndex < 0 &&
      !pinToAnchor &&
      !isFollowingBottom &&
      realScrollTop < 8 &&
      nextWindow.paddingTop > viewportHeight
    ) {
      nextWindow = visibleWindow({
        itemCount: items.length,
        itemSize: sizeOf,
        scrollTop: 0,
        viewportHeight,
        overscan,
        overscanPx: effectiveOverscanPx
      });
    }
    if (nextWindow.end <= nextWindow.start && items.length) {
      const fallback = Math.max(
        0,
        pinToAnchor ? anchorIndex : isFollowingBottom ? items.length - 1 : 0
      );
      const start = Math.max(0, fallback - overscan);
      const end = Math.min(items.length, fallback + 1 + overscan);
      let paddingTop = 0;
      for (let index = 0; index < start; index += 1) paddingTop += sizeOf(index);
      let rendered = 0;
      for (let index = start; index < end; index += 1) rendered += sizeOf(index);
      nextWindow = {
        start,
        end,
        paddingTop,
        paddingBottom: Math.max(0, nextWindow.totalHeight - paddingTop - rendered),
        totalHeight: nextWindow.totalHeight
      };
    }
    const sticky = stickyVisibleRange(nextWindow, stickyRef.current, STICKY_MAX);
    stickyRef.current = sticky;
    let paddingTop = 0;
    for (let index = 0; index < sticky.start; index += 1) paddingTop += sizeOf(index);
    let rendered = 0;
    for (let index = sticky.start; index < sticky.end; index += 1) rendered += sizeOf(index);
    return {
      start: sticky.start,
      end: sticky.end,
      tightStart: nextWindow.start,
      tightEnd: nextWindow.end,
      paddingTop,
      paddingBottom: Math.max(0, nextWindow.totalHeight - paddingTop - rendered),
      totalHeight: nextWindow.totalHeight,
      virtualized: true
    };
  })();

  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const onScroll = () => bump();
    scroller.addEventListener("scroll", onScroll, { passive: true });
    const observer = new ResizeObserver(() => bump());
    observer.observe(scroller);
    return () => {
      scroller.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, [bump, scrollRef]);

  useLayoutEffect(() => {
    previousItemsRef.current = items;
    const explicitReturn =
      previousScrollBottomNonceRef.current !== scrollBottomNonce ||
      (!previousFollowingRef.current && isFollowingBottom);
    previousScrollBottomNonceRef.current = scrollBottomNonce;
    previousFollowingRef.current = isFollowingBottom;
    const scroller = scrollRef.current;
    if (pinToAnchor) {
      if (!scroller) return;
      let offset = listRef.current?.offsetTop ?? 0;
      for (let cursor = 0; cursor < anchorIndex; cursor += 1) offset += sizeOf(cursor);
      if (Math.abs(scroller.scrollTop - offset) >= 2) scroller.scrollTop = offset;
      onScrollPositionSync?.(scroller.scrollTop);
      onLockHandled?.();
      return;
    }
    if (!scroller || !isFollowingBottom) return;
    pinScrollerToBottom(scroller, { cancelMomentum: explicitReturn });
    onScrollPositionSync?.(scroller.scrollTop);
  }, [
    anchorIndex,
    isFollowingBottom,
    items,
    onLockHandled,
    onScrollPositionSync,
    pinToAnchor,
    range.end,
    range.start,
    range.totalHeight,
    scrollBottomNonce,
    scrollRef,
    sizeOf
  ]);

  useEffect(() => {
    if (!isFollowingBottom || scrollBottomNonce === 0) return;
    const scroller = scrollRef.current;
    if (!scroller) return;
    let raf1: number | null = null;
    let raf2: number | null = null;
    const verify = (allowCancelMomentum: boolean) => {
      const followingNow = stickToBottom ? stickToBottom.current : isFollowingBottom;
      if (!followingNow) return;
      const node = scrollRef.current;
      if (!node) return;
      const maxScroll = Math.max(0, node.scrollHeight - node.clientHeight);
      if (Math.abs(node.scrollTop - maxScroll) >= 2) {
        pinScrollerToBottom(node, {
          cancelMomentum:
            allowCancelMomentum && Math.abs(node.scrollTop - maxScroll) > node.clientHeight * 0.4
        });
        onScrollPositionSync?.(node.scrollTop);
        bump();
      }
    };
    raf1 = window.requestAnimationFrame(() => {
      raf1 = null;
      verify(true);
      raf2 = window.requestAnimationFrame(() => {
        raf2 = null;
        verify(true);
      });
    });
    return () => {
      if (raf1 != null) window.cancelAnimationFrame(raf1);
      if (raf2 != null) window.cancelAnimationFrame(raf2);
    };
  }, [bump, isFollowingBottom, onScrollPositionSync, scrollBottomNonce, scrollRef, stickToBottom]);

  useLayoutEffect(() => {
    // Highlighting is persistent UI state; jumping is a one-time action. Do
    // not replay the jump on streamed text, tool output or history pagination.
    if (!scrollToId || isFollowingBottom) {
      handledScrollToId.current = undefined;
      return;
    }
    const scroller = scrollRef.current;
    if (jumpIndex < 0 || !scroller) return;
    let offset = listRef.current?.offsetTop ?? 0;
    for (let cursor = 0; cursor < jumpIndex; cursor += 1) offset += sizeOf(cursor);
    scroller.scrollTop = Math.max(0, offset - scroller.clientHeight / 3);
    handledScrollToId.current = scrollToId;
    onScrollPositionSync?.(scroller.scrollTop);
    bump();
  }, [bump, isFollowingBottom, jumpIndex, onScrollPositionSync, scrollRef, scrollToId, sizeOf]);

  const visible = items.slice(range.start, range.end);

  return (
    <div
      ref={listRef}
      className="flex min-w-0 flex-col"
      data-virtualized={range.virtualized ? "1" : "0"}
      data-virtual-start={String(range.start)}
      data-virtual-end={String(range.end)}
    >
      {range.virtualized ? <VirtualGap height={range.paddingTop} position="before" /> : null}
      {visible.map((item, offset) => {
        const index = range.start + offset;
        const nextItem = items[index + 1];
        const compactGap = isProcessKind(item.kind) && isProcessKind(nextItem?.kind);
        return (
          <VirtualTimelineItem
            key={item.id}
            id={item.id}
            last={index === items.length - 1}
            compactGap={compactGap}
            onMeasure={measure}
          >
            <TimelineErrorBoundary resetKey={item.id}>
              {renderItem(item, index, {
                lite: range.virtualized && (index < range.tightStart || index >= range.tightEnd),
                height: sizeMap.current.get(item.id)
              })}
            </TimelineErrorBoundary>
          </VirtualTimelineItem>
        );
      })}
      {range.virtualized ? <VirtualGap height={range.paddingBottom} position="after" /> : null}
    </div>
  );
}

function VirtualGap({ height, position }: { height: number; position: "before" | "after" }) {
  if (height <= 0) return null;
  return (
    <div
      className="virtual-timeline-gap"
      style={{ height }}
      aria-hidden
      data-virtual-gap={position}
    />
  );
}

function VirtualTimelineItem({
  id,
  last,
  compactGap,
  onMeasure,
  children
}: {
  id: string;
  last: boolean;
  compactGap: boolean;
  onMeasure: (id: string, height: number) => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const publish = () => onMeasure(id, node.getBoundingClientRect().height);
    publish();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(publish);
    observer.observe(node);
    return () => observer.disconnect();
  }, [id, onMeasure]);
  return (
    <div
      ref={ref}
      data-virtual-id={id}
      className={last ? "min-w-0" : compactGap ? "mb-0.5 min-w-0" : "mb-2.5 min-w-0 sm:mb-3"}
    >
      {children}
    </div>
  );
}
