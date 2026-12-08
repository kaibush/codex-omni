/** @vitest-environment jsdom */
import { createRoot, type Root } from "react-dom/client";
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";
import {
  AuroraGridBackdrop,
  BorderBeam,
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
});
