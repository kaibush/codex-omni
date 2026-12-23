/** @vitest-environment jsdom */
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  AuroraGridBackdrop,
  BorderBeam,
  FracturedWord,
  MagneticPull,
  SlidingSegmentedControl,
  SplitTextReveal,
  SpotlightCard
} from "./motion-primitives";

describe("motion-primitives", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
  });

  it("renders BorderBeam only when active and forwards custom timing and colors", () => {
    expect(renderToStaticMarkup(<BorderBeam active={false} />)).toBe("");
    const html = renderToStaticMarkup(
      <BorderBeam active duration={4.5} colorFrom="#3b82f6" colorTo="#22d3ee" />
    );
    expect(html).toContain("omni-border-beam");
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("--beam-duration:4.5s");
    expect(html).toContain("--beam-from:#3b82f6");
    expect(html).toContain("--beam-to:#22d3ee");
  });

  it("renders AuroraGridBackdrop with subtle and hero tones", () => {
    const subtle = renderToStaticMarkup(<AuroraGridBackdrop />);
    expect(subtle).toContain("omni-aurora-backdrop");
    expect(subtle).toContain("is-subtle");
    expect(subtle).toContain("omni-aurora-grid");

    const hero = renderToStaticMarkup(<AuroraGridBackdrop tone="hero" />);
    expect(hero).toContain("is-hero");
  });

  it("splits text into staggered reveal segments preserving readable content", () => {
    const html = renderToStaticMarkup(<SplitTextReveal text="开始处理" delayStepMs={20} />);
    expect(html).toContain("omni-split-text");
    expect(html).toContain("omni-split-char");
    expect(html).toContain("animation-delay:0ms");
    expect(html).toContain("animation-delay:20ms");
    expect(html).toContain("开");
    expect(html).toContain("理");

    const latin = renderToStaticMarkup(<SplitTextReveal text="Codex Omni" />);
    expect(latin).toContain(">Codex<");
    expect(latin).toContain(">Omni<");
  });

  it("renders FracturedWord with accessible label, clip slices, and pointer state", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(<FracturedWord text="OMNI DESK" shiftPx={5} durationMs={220} />);
    });

    const node = container.querySelector(".omni-fractured-word") as HTMLSpanElement;
    expect(node).toBeTruthy();
    expect(node.getAttribute("aria-label")).toBe("OMNI DESK");
    expect(node.getAttribute("data-state")).toBe("idle");
    expect(node.style.getPropertyValue("--fracture-shift")).toBe("5px");
    expect(node.style.getPropertyValue("--fracture-duration")).toBe("220ms");
    expect(node.querySelectorAll(".omni-fractured-slice")).toHaveLength(2);

    act(() => {
      const enter = new MouseEvent("pointerover", { bubbles: true });
      Object.defineProperty(enter, "pointerType", { value: "mouse" });
      node.dispatchEvent(enter);
    });
    expect(node.getAttribute("data-state")).toBe("active");
  });

  it("updates spotlight CSS variables on pointer move and hides on pointer leave", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <SpotlightCard data-testid="card" spotlightColor="rgba(59,130,246,0.2)">
          <span>卡片内容</span>
        </SpotlightCard>
      );
    });

    const card = container.querySelector('[data-testid="card"]') as HTMLDivElement;
    expect(card).toBeTruthy();
    expect(card.textContent).toContain("卡片内容");
    expect(card.style.getPropertyValue("--spot-color")).toBe("rgba(59,130,246,0.2)");

    card.getBoundingClientRect = () =>
      ({
        left: 100,
        top: 50,
        width: 200,
        height: 100,
        right: 300,
        bottom: 150,
        x: 100,
        y: 50,
        toJSON: () => ({})
      }) as DOMRect;

    act(() => {
      const moveEvent = new MouseEvent("pointermove", {
        bubbles: true,
        clientX: 164,
        clientY: 82
      });
      Object.defineProperty(moveEvent, "pointerType", { value: "mouse" });
      card.dispatchEvent(moveEvent);
    });
    expect(card.style.getPropertyValue("--spot-x")).toBe("64px");
    expect(card.style.getPropertyValue("--spot-y")).toBe("32px");
    expect(card.style.getPropertyValue("--spot-opacity")).toBe("1");

    act(() => {
      const leaveEvent = new MouseEvent("pointerout", { bubbles: true });
      card.dispatchEvent(leaveEvent);
    });
    expect(card.style.getPropertyValue("--spot-opacity")).toBe("0");
  });

  it("applies magnetic pull transform on desktop pointer move and resets on leave", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <MagneticPull strength={6}>
          <button type="button">发送</button>
        </MagneticPull>
      );
    });

    const wrapper = container.querySelector(".omni-magnetic") as HTMLSpanElement;
    expect(wrapper).toBeTruthy();
    wrapper.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        width: 100,
        height: 40,
        right: 100,
        bottom: 40,
        x: 0,
        y: 0,
        toJSON: () => ({})
      }) as DOMRect;

    act(() => {
      const move = new MouseEvent("pointermove", { bubbles: true, clientX: 100, clientY: 40 });
      Object.defineProperty(move, "pointerType", { value: "mouse" });
      wrapper.dispatchEvent(move);
    });
    expect(wrapper.style.transform).toContain("translate3d(6.00px, 6.00px, 0)");

    act(() => {
      wrapper.dispatchEvent(new MouseEvent("pointerout", { bubbles: true }));
    });
    expect(wrapper.style.transform).toContain("translate3d(0, 0, 0)");
  });

  it("renders SlidingSegmentedControl options and triggers selection", () => {
    let selected = "chat";
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <SlidingSegmentedControl
          ariaLabel="视图"
          value={selected}
          onChange={(next) => {
            selected = next;
          }}
          options={[
            { value: "chat", label: "对话" },
            { value: "files", label: "文件", badge: 2 }
          ]}
        />
      );
    });

    const buttons = container.querySelectorAll("button");
    expect(buttons).toHaveLength(2);
    expect(buttons[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(buttons[1]?.textContent).toContain("2");
    act(() => {
      buttons[1]?.click();
    });
    expect(selected).toBe("files");
  });

  it("renders FracturedWord with accessible label, custom dials, and hover state transitions", () => {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(<FracturedWord text="SPATIAL DESK" shiftPx={5} durationMs={220} />);
    });

    const word = container.querySelector(".omni-fractured-word") as HTMLSpanElement;
    expect(word).toBeTruthy();
    expect(word.getAttribute("aria-label")).toBe("SPATIAL DESK");
    expect(word.getAttribute("data-state")).toBe("idle");
    expect(word.style.getPropertyValue("--fracture-shift")).toBe("5px");
    expect(word.style.getPropertyValue("--fracture-duration")).toBe("220ms");
    expect(word.querySelectorAll(".omni-fractured-slice")).toHaveLength(2);

    act(() => {
      const enter = new MouseEvent("pointerover", { bubbles: true });
      Object.defineProperty(enter, "pointerType", { value: "mouse" });
      word.dispatchEvent(enter);
    });
    expect(word.getAttribute("data-state")).toBe("active");

    act(() => {
      word.dispatchEvent(new MouseEvent("pointerout", { bubbles: true }));
    });
    expect(word.getAttribute("data-state")).toBe("idle");
  });
});
