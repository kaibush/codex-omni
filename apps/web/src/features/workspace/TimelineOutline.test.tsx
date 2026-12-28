/** @vitest-environment jsdom */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { TimelineOutline, TimelineOutlinePanel } from "./TimelineOutline";
import { TIMELINE_OUTLINE_STORAGE_KEY } from "./timeline-outline";

describe("TimelineOutline", () => {
  it("lists every user question and hides empty outlines", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    localStorage.setItem(TIMELINE_OUTLINE_STORAGE_KEY, "open");
    const html = renderToStaticMarkup(
      <TimelineOutline
        items={[
          { id: "u1", title: "第一个问题", createdAt: 1 },
          { id: "u2", title: "第二个问题", createdAt: 2 }
        ]}
        activeId="u2"
        onJump={() => undefined}
      />
    );
    expect(html).toContain('aria-label="对话大纲"');
    expect(html).toContain("timeline-outline-scrim");
    expect(html).toContain("timeline-outline-heading");
    expect(html).toContain("第一个问题");
    expect(html).toContain("第二个问题");
    expect(html).toContain("kind-user");
    expect(html).not.toContain("Codex：");
    expect(html).not.toContain("思考：");
    expect(renderToStaticMarkup(<TimelineOutline items={[]} onJump={() => undefined} />)).toBe("");
  });

  it("still renders the mobile toggle when the outline starts closed", () => {
    localStorage.setItem(TIMELINE_OUTLINE_STORAGE_KEY, "closed");
    const html = renderToStaticMarkup(
      <TimelineOutline
        items={[{ id: "u1", title: "第一个问题", createdAt: 1 }]}
        onJump={() => undefined}
      />
    );
    expect(html).toContain("打开对话大纲");
    expect(html).not.toContain('aria-label="对话大纲"');
  });

  it("keeps a thin scrollbar and offers page scrolling and jumping to the bottom on overflow", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root: Root = createRoot(host);
    try {
      const items = Array.from({ length: 16 }, (_, index) => ({
        id: `u-${index + 1}`,
        title: `问题 ${index + 1}`,
        createdAt: index + 1
      }));
      act(() => {
        root.render(
          <TimelineOutlinePanel
            open={true}
            items={items}
            activeId="u-1"
            onJump={() => undefined}
            onClose={() => undefined}
          />
        );
      });
      const list = host.querySelector(
        ".timeline-outline-list.subtle-scrollbar"
      ) as HTMLDivElement | null;
      expect(list).not.toBeNull();
      expect(host.querySelector('button[aria-label="向下滚动查看更多大纲"]')).toBeNull();

      const scrollBySpy = vi.fn();
      list!.scrollBy = scrollBySpy;
      const scrollToSpy = vi.fn();
      list!.scrollTo = scrollToSpy;
      Object.defineProperty(list!, "clientHeight", { configurable: true, value: 220 });
      Object.defineProperty(list!, "scrollHeight", { configurable: true, value: 580 });
      Object.defineProperty(list!, "scrollTop", { configurable: true, writable: true, value: 0 });

      await act(async () => {
        list!.dispatchEvent(new Event("scroll"));
      });
      const downBtn = host.querySelector(
        'button[aria-label="向下滚动查看更多大纲"]'
      ) as HTMLButtonElement | null;
      expect(downBtn).not.toBeNull();

      await act(async () => {
        downBtn?.click();
      });
      expect(scrollBySpy).toHaveBeenCalledWith({
        top: Math.max(140, 220 * 0.72),
        behavior: "smooth"
      });

      const bottomBtn = host.querySelector(
        'button[aria-label="滚动到大纲底部"]'
      ) as HTMLButtonElement | null;
      expect(bottomBtn).not.toBeNull();
      await act(async () => {
        bottomBtn?.click();
      });
      expect(scrollToSpy).toHaveBeenCalledWith({ top: 360, behavior: "smooth" });

      list!.scrollTop = 360;
      await act(async () => {
        list!.dispatchEvent(new Event("scroll"));
      });
      expect(host.querySelector('button[aria-label="向下滚动查看更多大纲"]')).toBeNull();
      expect(host.querySelector('button[aria-label="滚动到大纲底部"]')).toBeNull();
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });

  it("jumps to previous and next user prompts from panel header controls", async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root: Root = createRoot(host);
    const onJump = vi.fn();
    try {
      const items = [
        { id: "u-1", title: "第一条提问", createdAt: 1 },
        { id: "u-2", title: "第二条提问", createdAt: 2 },
        { id: "u-3", title: "第三条提问", createdAt: 3 }
      ];
      act(() => {
        root.render(
          <TimelineOutlinePanel
            open={true}
            items={items}
            activeId="u-2"
            onJump={onJump}
            onClose={() => undefined}
          />
        );
      });
      const prevBtn = host.querySelector('button[aria-label="上一条提问"]') as HTMLButtonElement;
      const nextBtn = host.querySelector('button[aria-label="下一条提问"]') as HTMLButtonElement;
      expect(prevBtn?.disabled).toBe(false);
      expect(nextBtn?.disabled).toBe(false);
      await act(async () => {
        prevBtn.click();
        nextBtn.click();
      });
      expect(onJump).toHaveBeenNthCalledWith(1, "u-1");
      expect(onJump).toHaveBeenNthCalledWith(2, "u-3");
    } finally {
      act(() => root.unmount());
      host.remove();
    }
  });
});

describe("timeline chrome layout", () => {
  it("keeps mobile fold/outline controls out of the message copy row", () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const timeline = readFileSync(join(dir, "WorkspaceTimeline.tsx"), "utf8");
    const css = readFileSync(join(dir, "../../styles/index.css"), "utf8");
    expect(timeline).toContain("timeline-chrome");
    expect(timeline).toContain("TimelineOutlineToggle");
    expect(timeline).not.toContain("RecentSessionsToggle");
    expect(timeline).toContain("全部最近对话");
    expect(timeline).toContain("timeline-view-toggle");
    expect(timeline).not.toMatch(/chat-content-width[\s\S]*timeline-view-float/);
    expect(css).toContain(".chat-pane:has(.timeline-chrome) .chat-scroll");
    expect(css).toContain("padding-top: 2.35rem;");
    expect(css).toContain(
      ".timeline-chrome:has(.timeline-outline-toggle, .timeline-recent-toggle) .timeline-view-float"
    );
    expect(css).toContain("width: max-content;");
    expect(css).toMatch(/\.timeline-view-toggle button \{[\s\S]*white-space: nowrap;/);
    expect(css).toMatch(/\.timeline-outline-toggle \{[\s\S]*flex: none;/);
    expect(css).toMatch(/\.timeline-recent-toggle \{[\s\S]*flex: none;/);
    expect(css).toMatch(/\.timeline-recent-toggle \{[\s\S]*min-width: 2rem;/);
    expect(css).toContain(".timeline-chrome .timeline-recent-toggle");
    expect(css).toContain("width: min(26rem, calc(100vw - 2rem));");
    expect(css).toMatch(/\.timeline-recent\.timeline-outline \{[\s\S]*width: auto;/);
    expect(css).toContain(".workspace-shell.is-sidebar-open .timeline-chrome");
    const workspace = readFileSync(join(dir, "Workspace.tsx"), "utf8");
    expect(workspace).toContain("is-sidebar-open");
  });
});
