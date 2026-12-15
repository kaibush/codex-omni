import { describe, expect, it } from "vitest";
import type { TimelineItem } from "@/types";
import { clampLiveWorkbenchWidth, extractLiveTurnSummary } from "./live-workbench";

describe("live-workbench helpers", () => {
  it("clamps workbench width within desktop ergonomics bounds", () => {
    expect(clampLiveWorkbenchWidth(120)).toBe(320);
    expect(clampLiveWorkbenchWidth(400)).toBe(400);
    expect(clampLiveWorkbenchWidth(900)).toBe(520);
  });

  it("extracts latest turn reasoning, active tool step, and deduplicated file changes", () => {
    const events: TimelineItem[] = [
      { id: "u-1", kind: "user", text: "first turn", createdAt: 10 },
      { id: "r-old", kind: "reasoning", text: "old thinking", createdAt: 11 },
      { id: "u-2", kind: "user", text: "second turn", createdAt: 20 },
      { id: "r-1", kind: "reasoning", text: "checking timeline", streaming: false, createdAt: 21 },
      { id: "r-2", kind: "reasoning", text: "running vitest", streaming: true, createdAt: 22 },
      {
        id: "t-1",
        kind: "tool",
        text: "ok",
        data: { command: "pnpm test", status: "in_progress", output: "PASS 2 tests" },
        streaming: true,
        createdAt: 23
      },
      {
        id: "f-1",
        kind: "file",
        data: {
          changes: [
            {
              path: "apps/web/src/App.tsx",
              kind: "update",
              diff: "@@ -1,2 +1,3 @@\n-old\n+new1\n+new2"
            }
          ]
        },
        createdAt: 24
      }
    ];

    const summary = extractLiveTurnSummary(events);
    expect(summary.reasoningCount).toBe(2);
    expect(summary.reasoningSegments).toHaveLength(2);
    expect(summary.reasoningSegments[0]).toMatchObject({
      id: "r-1",
      index: 1,
      title: "checking timeline"
    });
    expect(summary.reasoningSegments[1]).toMatchObject({
      id: "r-2",
      index: 2,
      title: "running vitest",
      streaming: true,
      nextStepTitle: "pnpm test"
    });
    expect(summary.reasoningStreaming).toBe(true);
    expect(summary.reasoningText).toContain("checking timeline");
    expect(summary.reasoningText).toContain("running vitest");
    expect(summary.steps).toHaveLength(2);
    expect(summary.activeStep?.id).toBe("t-1");
    expect(summary.activeStep?.running).toBe(true);
    expect(summary.files).toHaveLength(1);
    expect(summary.files[0]).toMatchObject({
      path: "apps/web/src/App.tsx",
      added: 2,
      removed: 1
    });
    expect(summary.totalAdded).toBe(2);
    expect(summary.totalRemoved).toBe(1);
  });

  it("falls back to previous turn process items when the newest user turn has no events yet", () => {
    const events: TimelineItem[] = [
      { id: "u-1", kind: "user", text: "first", createdAt: 10 },
      { id: "t-1", kind: "tool", text: "done", data: { command: "ls" }, createdAt: 11 },
      { id: "u-2", kind: "user", text: "next", createdAt: 20 }
    ];
    const summary = extractLiveTurnSummary(events);
    expect(summary.steps.map((step) => step.id)).toEqual(["t-1"]);
  });
});
