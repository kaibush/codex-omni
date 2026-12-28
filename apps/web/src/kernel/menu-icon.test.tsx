/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { MenuIcon } from "./menu-icon";

it("resolves Lucide names and safely falls back when a menu changes to an unknown icon", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  try {
    await act(async () => root.render(<MenuIcon name="SlidersHorizontal" />));
    expect(host.querySelector("svg.lucide-sliders-horizontal")).toBeTruthy();
    await act(async () => root.render(<MenuIcon name="sun" />));
    await act(async () => {
      await import("lucide-react");
    });
    expect(host.querySelector("svg.lucide-sun")).toBeTruthy();
    await act(async () => root.render(<MenuIcon name="unknown-plugin-icon" />));
    expect(host.querySelector("svg.lucide-puzzle")).toBeTruthy();
    await act(async () => root.render(<MenuIcon />));
    expect(host.querySelector("svg.lucide-puzzle")).toBeTruthy();
    expect(host.querySelector("svg")?.getAttribute("width")).toBe("16");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
