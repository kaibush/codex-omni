/** @vitest-environment jsdom */
import { act, createRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VirtualTimeline } from "./VirtualTimeline";

type ResizeCallbackEntry = {
  target: Element;
  callback: ResizeObserverCallback;
};

describe("VirtualTimeline interactive scroll & collapse", () => {
  let root: Root | null = null;
  let host: HTMLDivElement | null = null;
  const originalResizeObserver = globalThis.ResizeObserver;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    host?.remove();
    host = null;
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  function installMockResizeObserver() {
    const entries: ResizeCallbackEntry[] = [];
    class MockResizeObserver implements ResizeObserver {
      private callback: ResizeObserverCallback;
      constructor(callback: ResizeObserverCallback) {
        this.callback = callback;
      }
      observe(target: Element) {
        entries.push({ target, callback: this.callback });
      }
      unobserve(target: Element) {
        for (let index = entries.length - 1; index >= 0; index -= 1) {
          if (entries[index]?.target === target) entries.splice(index, 1);
        }
      }
      disconnect() {
        for (let index = entries.length - 1; index >= 0; index -= 1) {
          if (entries[index]?.callback === this.callback) entries.splice(index, 1);
        }
      }
    }
    globalThis.ResizeObserver = MockResizeObserver;
    return {
      trigger(target: Element) {
        for (const entry of entries) {
          if (entry.target === target) {
            entry.callback([], {} as ResizeObserver);
          }
        }
      }
    };
  }

  it("synchronously scrolls to bottom and mounts tail cards when returning to live with unchanged items", () => {
    installMockResizeObserver();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    const scroller = document.createElement("div");
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 600 });
    Object.defineProperty(scroller, "scrollHeight", { configurable: true, value: 4200 });
    scroller.scrollTop = 0;

    const overflowHistory: string[] = [];
    const originalStyle = scroller.style;
    const setOverflowSpy = vi.spyOn(originalStyle, "overflowY", "set").mockImplementation((val) => {
      overflowHistory.push(val);
    });

    const scrollRef = createRef<HTMLElement | null>();
    scrollRef.current = scroller;
    const stickToBottom = { current: false };
    const syncedTops: number[] = [];

    // Same array reference across paused -> live return
    const items = Array.from({ length: 40 }, (_, index) => ({
      id: `m-${index}`,
      kind: "assistant" as const,
      text: `message ${index}`
    }));

    act(() => {
      root!.render(
        <VirtualTimeline
          items={items}
          scrollRef={scrollRef}
          stickToBottom={stickToBottom}
          followingLive={false}
          scrollBottomNonce={0}
          onScrollPositionSync={(top) => syncedTops.push(top)}
          renderItem={(item) => <div data-card={item.id}>{item.id}</div>}
        />
      );
    });

    expect(host.querySelector('[data-card="m-0"]')).not.toBeNull();
    expect(host.querySelector('[data-card="m-39"]')).toBeNull();
    expect(scroller.scrollTop).toBe(0);

    // User taps "返回最新" while items array reference is identical
    stickToBottom.current = true;
    act(() => {
      root!.render(
        <VirtualTimeline
          items={items}
          scrollRef={scrollRef}
          stickToBottom={stickToBottom}
          followingLive={true}
          scrollBottomNonce={1}
          onScrollPositionSync={(top) => syncedTops.push(top)}
          renderItem={(item) => <div data-card={item.id}>{item.id}</div>}
        />
      );
    });

    // Must scroll synchronously in useLayoutEffect (before paint) — never stuck at scrollTop=0 over VirtualGap
    expect(scroller.scrollTop).toBe(3600);
    expect(syncedTops.at(-1)).toBe(3600);
    expect(host.querySelector('[data-card="m-39"]')).not.toBeNull();
    // Must toggle overflowY to cancel iOS WebKit inertial momentum scrolling on large jump
    expect(overflowHistory).toContain("hidden");
    expect(overflowHistory.at(-1)).toBe("");
    setOverflowSpy.mockRestore();
  });

  it("does not slam scrollTop to 0 when collapsing a tall card intersecting the viewport", () => {
    const observer = installMockResizeObserver();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);

    const scroller = document.createElement("div");
    Object.defineProperty(scroller, "clientHeight", { configurable: true, value: 600 });
    let scrollHeight = 5000;
    Object.defineProperty(scroller, "scrollHeight", {
      configurable: true,
      get: () => scrollHeight
    });
    scroller.scrollTop = 1800;

    const scrollRef = createRef<HTMLElement | null>();
    scrollRef.current = scroller;
    const stickToBottom = { current: false };

    const items = Array.from({ length: 24 }, (_, index) => ({
      id: `m-${index}`,
      kind: "assistant" as const,
      text: `message ${index}`
    }));

    act(() => {
      root!.render(
        <VirtualTimeline
          items={items}
          scrollRef={scrollRef}
          stickToBottom={stickToBottom}
          followingLive={false}
          renderItem={(item) => <div data-card={item.id}>{item.id}</div>}
        />
      );
    });

    const targetWrapper = host.querySelector('[data-virtual-id="m-16"]') as HTMLElement | null;
    expect(targetWrapper).not.toBeNull();

    // First measure card m-16 as expanded (2400px tall), intersecting scrollTop=1800
    let cardHeight = 2400;
    vi.spyOn(targetWrapper!, "getBoundingClientRect").mockImplementation(
      () =>
        ({
          width: 600,
          height: cardHeight,
          top: 0,
          left: 0,
          right: 600,
          bottom: cardHeight,
          x: 0,
          y: 0,
          toJSON: () => ({})
        }) as DOMRect
    );

    act(() => {
      observer.trigger(targetWrapper!);
    });

    // Now collapse m-16 from 2400px down to 44px while viewport is intersecting it
    cardHeight = 44;
    scrollHeight = 2644;
    scroller.scrollTop = 1800;
    act(() => {
      observer.trigger(targetWrapper!);
    });

    // Because m-16 intersected the viewport (offset + 2400 > 1800), scrollTop must NOT be
    // shifted by -2356 down to 0, and items around the viewport must stay mounted.
    expect(scroller.scrollTop).toBe(1800);
    expect(host.querySelectorAll("[data-card]").length).toBeGreaterThan(0);
  });

  it("consumes a history jump once and leaves manual scrolling alone during streamed updates", () => {
    installMockResizeObserver();
    host = document.createElement("div");
    document.body.appendChild(host);
    root = createRoot(host);
    const scroller = document.createElement("div");
    Object.defineProperty(scroller, "clientHeight", { value: 600 });
    Object.defineProperty(scroller, "scrollHeight", { value: 5000 });
    const scrollRef = createRef<HTMLElement | null>();
    scrollRef.current = scroller;
    let items = Array.from({ length: 40 }, (_, index) => ({
      id: `m-${index}`,
      kind: "assistant",
      text: `message ${index}`
    }));
    const render = (followingLive = false) => {
      act(() =>
        root!.render(
          <VirtualTimeline
            items={items}
            scrollRef={scrollRef}
            followingLive={followingLive}
            scrollToId="m-20"
            renderItem={(item) => <div data-card={item.id}>{item.text}</div>}
          />
        )
      );
    };
    render();
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(host.querySelector('[data-card="m-20"]')).not.toBeNull();
    scroller.scrollTop = 2800;
    items = items.map((item, index) =>
      index === 39 ? { ...item, text: "streamed output" } : item
    );
    render();
    expect(scroller.scrollTop).toBe(2800);
    render(true);
    expect(scroller.scrollTop).toBe(4400);
    items = [...items, { id: "tool-new", kind: "tool", text: "tool output" }];
    render(true);
    expect(scroller.scrollTop).toBe(4400);
    expect(host.querySelector('[data-card="tool-new"]')).not.toBeNull();
  });
});
