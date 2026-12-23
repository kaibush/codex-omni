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

describe("SpatialWorkbenchStage", () => {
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

  it("renders telemetry and repository specimen panes with scale slider and snap reset", () => {
    const onOpenProject = vi.fn();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);

    act(() => {
      root?.render(
        <SpatialWorkbenchStage
          projects={sampleProjects}
          sessions={[]}
          runningSessions={[]}
          activeRunsCount={0}
          providersCount={2}
          onOpenProject={onOpenProject}
          onOpenSession={vi.fn()}
          onNewProject={vi.fn()}
        />
      );
    });

    const repoPane = container.querySelector('[data-pane-id="project:p1"]') as HTMLElement;
    expect(repoPane).toBeTruthy();
    expect(repoPane.textContent).toContain("codex-omni");

    // Keyboard arrow nudge updates transform coordinates
    const beforeTransform = repoPane.style.transform;
    act(() => {
      repoPane.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(repoPane.style.transform).not.toBe(beforeTransform);

    // Click snap reset restores home alignment
    const snapBtn = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("整理归位")
    );
    expect(snapBtn).toBeTruthy();
    act(() => {
      snapBtn?.click();
    });
    expect(repoPane.style.transform).toBe(beforeTransform);

    // Enter project action opens the selected repository
    const enterBtn = Array.from(repoPane.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("进入工程")
    );
    act(() => {
      enterBtn?.click();
    });
    expect(onOpenProject).toHaveBeenCalledWith("p1");
  });
});
