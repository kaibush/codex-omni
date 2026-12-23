/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpatialWorkbenchStage } from "./SpatialWorkbenchStage";
import type { Project } from "@/types";

const sampleProjects: Project[] = [
  {
    id: "p1",
    name: "codex-omni",
    realPath: "/repo/codex-omni",
    displayPath: "/repo/codex-omni",
    providerId: null,
    createdAt: 1000,
    updatedAt: 2000,
    pinnedAt: 1500
  }
];

describe("SpatialWorkbenchStage constellation", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  afterEach(() => {
    if (root) {
      act(() => root?.unmount());
      root = null;
    }
    container?.remove();
    container = null;
    window.localStorage.clear();
  });

  it("renders orbital nodes, persists keyboard nudges, and resets cleanly", () => {
    const onOpenProject = vi.fn();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <SpatialWorkbenchStage
          projects={sampleProjects}
          sessions={[]}
          activeRunsCount={0}
          onOpenProject={onOpenProject}
          onOpenSession={vi.fn()}
          onNewProject={vi.fn()}
        />
      );
    });

    const repoNode = container.querySelector('[data-pane-id="project:p1"]') as HTMLElement;
    expect(repoNode).toBeTruthy();
    expect(repoNode.textContent).toContain("codex-omni");

    const beforeTransform = repoNode.style.transform;
    act(() => {
      repoNode.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(repoNode.style.transform).not.toBe(beforeTransform);
    expect(window.localStorage.getItem("codex-omni:kinetic-constellation:v1")).toContain(
      "project:p1"
    );

    const resetBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("整理归位")
    );
    expect(resetBtn).toBeTruthy();
    act(() => {
      resetBtn?.click();
    });
    expect(repoNode.style.transform).toBe(beforeTransform);
    expect(window.localStorage.getItem("codex-omni:kinetic-constellation:v1")).toBeNull();

    const enterBtn = Array.from(repoNode.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("进入工程")
    );
    act(() => {
      enterBtn?.click();
    });
    expect(onOpenProject).toHaveBeenCalledWith("p1");
  });
});
