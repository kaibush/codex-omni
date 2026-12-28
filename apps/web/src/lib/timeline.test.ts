import { describe, expect, it } from "vitest";
import {
  capHistoryPreserveVisible,
  capHistoryTimelineEvents,
  capLiveTimelineEvents,
  historyAnchorId,
  capPausedTimelineEvents,
  capTimelineEvents,
  coalesceDuplicatePlanItems,
  compactTimelineEvents,
  displayTimelineEvents,
  hideSupersededStreamErrors,
  HISTORY_TIMELINE_MAX_ITEMS,
  LIVE_TIMELINE_MAX_CHARS,
  LIVE_TIMELINE_TAIL_ITEMS,
  liveTimelineHistoryCursor,
  mergeSessionTimeline
} from "./timeline";
import type { TimelineItem } from "@/types";

const item = (id: string, createdAt: number, extra: Partial<TimelineItem> = {}): TimelineItem => ({
  id,
  kind: extra.kind ?? "user",
  createdAt,
  ...extra
});

describe("empty assistant lifecycle events", () => {
  it.each(["folded", "flat", "expanded"] as const)(
    "hides whitespace history and live deltas in %s view without hiding real replies",
    (view) => {
      const reply = item("reply", 5, { kind: "assistant", text: "  Actual reply  ", streaming: true });
      const items = [
        item("started", 1, { kind: "assistant", streaming: true }),
        item("legacy-delta", 2, {
          kind: "assistant", text: " ", streaming: true, messageId: "persisted-empty"
        }),
        item("completed", 3, { kind: "assistant", text: "\n\t ", streaming: false }),
        item("empty", 4, { kind: "assistant", text: "" }),
        reply
      ];
      expect(displayTimelineEvents(items, view)).toEqual([reply]);
      expect(reply.text).toBe("  Actual reply  ");
    }
  );

  it("filters legacy streaming placeholders when merging a fetched history page", () => {
    const reply = item("reply", 3, { kind: "assistant", text: "Done" });
    expect(mergeSessionTimeline({
      historical: [
        item("legacy-delta", 1, {
          kind: "assistant", text: " ", streaming: true, messageId: "persisted-empty"
        }),
        reply
      ],
      current: [item("live-placeholder", 4, { kind: "assistant", text: "\t", streaming: true })],
      historyExpanded: false
    })).toEqual([reply]);
  });

  it("keeps adjacent tools in one rail across empty assistant placeholders", () => {
    const result = compactTimelineEvents([
      item("tool-1", 1, { kind: "tool", data: { command: "pwd" } }),
      item("placeholder", 2, { kind: "assistant", text: " ", streaming: true }),
      item("tool-2", 3, { kind: "tool", data: { command: "ls" } })
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.data?.items.map((entry: TimelineItem) => entry.id)).toEqual(["tool-1", "tool-2"]);
  });
});

describe("legacy Claude assistant snapshots", () => {
  const stale = item("assistant-run-msg_weather:1", 10, {
    kind: "assistant",
    text: "**Weather**",
    streaming: true,
    eventSeq: 640,
    data: { clientType: "claude-code" }
  });
  const final = { ...stale, id: "assistant-run-msg_weather:0", streaming: false, eventSeq: 641 };

  it.each(["folded", "flat", "expanded"] as const)(
    "shows the completed reply once in %s view, regardless of row order",
    (view) => {
      expect(displayTimelineEvents([stale, final], view)).toEqual([final]);
      expect(displayTimelineEvents([final, stale], view)).toEqual([final]);
    }
  );

  it("reconciles a live stale block with a completed history snapshot", () => {
    expect(
      mergeSessionTimeline({
        historical: [final],
        current: [stale],
        historyExpanded: false,
        settled: true
      })
    ).toEqual([final]);
  });

  it("preserves distinct blocks, other messages, clients, and newer live text", () => {
    const withoutSequence = { ...stale };
    delete withoutSequence.eventSeq;
    const distinct = [
      { ...stale, id: "assistant-another-run-msg_weather:1" },
      { ...stale, id: "assistant-run-msg_other:1" },
      { ...stale, text: "Different reply" },
      { ...stale, data: { clientType: "codex" } },
      { ...stale, data: undefined },
      { ...stale, streaming: false },
      { ...stale, eventSeq: 642 },
      { ...stale, eventSeq: 641 },
      withoutSequence,
      { ...stale, data: { clientType: "claude-code", previewTruncated: true } }
    ];
    for (const other of distinct) {
      expect(displayTimelineEvents([final, other], "flat")).toEqual([final, other]);
    }
  });
});

describe("mergeSessionTimeline", () => {
  it("drops older page leftovers after a latest-page refresh", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30), item("m4", 40), item("m5", 50)],
        current: [item("m1", 10), item("m2", 20), item("m3", 30), item("m4", 40), item("live", 60)],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["m3", "m4", "m5", "live"]);
  });

  it("keeps explicitly loaded older messages before the latest page", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30), item("m4", 40), item("m5", 50)],
        current: [item("m1", 10), item("m2", 20), item("m3", 30), item("m4", 40), item("live", 60)],
        historyExpanded: true
      }).map((entry) => entry.id)
    ).toEqual(["m1", "m2", "m3", "m4", "m5", "live"]);
  });

  it("keeps loaded rows that share the latest-page boundary timestamp", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30), item("m4", 40)],
        current: [item("m1", 30), item("m2", 30), item("m3", 30), item("m4", 40)],
        historyExpanded: true
      }).map((entry) => entry.id)
    ).toEqual(["m1", "m2", "m3", "m4"]);
  });

  it("keeps a live row after the latest overlap even when timestamps match", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30), item("m4", 40)],
        current: [item("m3", 30), item("m4", 40), item("live", 40)],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["m3", "m4", "live"]);
  });

  it("does not append old replies outside the latest page when the browser clock is ahead", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30), item("m4", 40)],
        current: [
          item("old-reply", 10_000, { kind: "assistant", text: "earlier reply" }),
          item("m3", 30),
          item("m4", 40)
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["m3", "m4"]);
  });

  it("keeps progress after a commentary reply while the turn is running", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user", 10),
          item("commentary", 20, { kind: "assistant", text: "I will check the service." })
        ],
        current: [
          item("user", 10),
          item("commentary", 20, { kind: "assistant", text: "I will check the service." }),
          item("tool", 30, { kind: "tool", streaming: true }),
          item("reasoning", 40, { kind: "reasoning" })
        ],
        historyExpanded: false,
        settled: false
      }).map((entry) => entry.id)
    ).toEqual(["user", "commentary", "tool", "reasoning"]);
  });

  it("inserts persisted backfill inside a stale history page instead of appending it", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user", 10),
          item("reply", 40, { kind: "assistant", text: "done", messageId: "msg-reply" })
        ],
        current: [
          item("user", 10),
          item("tool", 20, { kind: "tool", messageId: "msg-tool" }),
          item("reply", 40, { kind: "assistant", text: "done", messageId: "msg-reply" })
        ],
        historyExpanded: false,
        settled: true
      }).map((entry) => entry.id)
    ).toEqual(["user", "tool", "reply"]);
  });

  it("prefers a newer persisted reply over a stale live text buffer", () => {
    const result = mergeSessionTimeline({
      historical: [
        item("reply", 20, {
          kind: "assistant",
          text: "finished reply",
          streaming: false,
          eventSeq: 9
        })
      ],
      current: [
        item("reply", 2_000, {
          kind: "assistant",
          text: "partial",
          streaming: true,
          eventSeq: 7
        })
      ],
      historyExpanded: false
    });
    expect(result[0]).toMatchObject({ text: "finished reply", createdAt: 20, streaming: false });
  });

  it("drops leftover live activity after a persisted completed reply", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("tool-jsonl-1", 20, { kind: "tool", data: { command: "ruff format" } }),
          item("tool-jsonl-2", 21, { kind: "tool", data: { command: "python3" } }),
          item("assistant-1", 40, { kind: "assistant", text: "冷却区已经能同步。" })
        ],
        current: [
          item("old-user", 1, { kind: "user", text: "earlier" }),
          item("user-1", 10, { kind: "user", text: "go" }),
          item("think-1", 15, { kind: "reasoning", text: "先改去重" }),
          item("tool-live-1", 30, { kind: "tool", data: { command: "python3" } }),
          item("assistant-1", 40, { kind: "assistant", text: "提前结束需要按账号去重。" }),
          item("cmd-live", 50, { kind: "tool", data: { command: "python3 - <<'PY'" } }),
          item("think-2", 51, { kind: "reasoning", text: "继续检查" }),
          item("tool-live-2", 52, { kind: "tool", data: { command: "ruff format" } })
        ],
        historyExpanded: false,
        settled: true
      }).map((entry) => entry.id)
    ).toEqual(["user-1", "tool-jsonl-1", "tool-jsonl-2", "assistant-1"]);
  });

  it("drops streaming leftover tools after a persisted completed reply", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("assistant-1", 40, { kind: "assistant", text: "done" })
        ],
        current: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("assistant-1", 40, { kind: "assistant", text: "done" }),
          item("tool-late", 50, {
            kind: "tool",
            streaming: true,
            data: { command: "late rollout call" }
          })
        ],
        historyExpanded: false,
        settled: true
      }).map((entry) => entry.id)
    ).toEqual(["user-1", "assistant-1"]);
  });

  it("keeps live activity extras while the assistant is still streaming", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("assistant-1", 20, { kind: "assistant", text: "working", streaming: true })
        ],
        current: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("assistant-1", 20, { kind: "assistant", text: "working", streaming: true }),
          item("tool-live", 30, { kind: "tool", streaming: true, data: { command: "ls" } })
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["user-1", "assistant-1", "tool-live"]);
  });

  it("keeps a new turn's live activity after a completed historical reply", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user-1", 10, { kind: "user", text: "first" }),
          item("assistant-1", 20, { kind: "assistant", text: "done" })
        ],
        current: [
          item("user-1", 10, { kind: "user", text: "first" }),
          item("assistant-1", 20, { kind: "assistant", text: "done" }),
          item("user-2", 30, { kind: "user", text: "next" }),
          item("tool-live", 31, { kind: "tool", data: { command: "ls" } })
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["user-1", "assistant-1", "user-2", "tool-live"]);
  });

  it("keeps active streaming items but drops terminal errors older than the fetched page", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30)],
        current: [
          item("m3", 30),
          item("stream", 31, { kind: "assistant", text: "working", streaming: true }),
          item("error", 20, { kind: "error" })
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["m3", "stream"]);
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30)],
        current: [
          item("m3", 30),
          item("stream", 31, { kind: "assistant", text: "working", streaming: true }),
          item("error", 32, { kind: "error" })
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["m3", "stream", "error"]);
  });

  it("drops stale streaming reasoning that is no longer on the latest page", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("m3", 30)],
        current: [item("old-reason", 10, { kind: "reasoning", streaming: true }), item("m3", 30)],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["m3"]);
  });

  it("drops recovered stream errors that live-append after a later assistant reply", () => {
    expect(
      mergeSessionTimeline({
        historical: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("assistant-1", 41, { kind: "assistant", text: "两边都提交了。" })
        ],
        current: [
          item("user-1", 10, { kind: "user", text: "go" }),
          item("assistant-1", 41, { kind: "assistant", text: "两边都提交了。" }),
          item("error-old-run.failed", 99, {
            kind: "error",
            text: "stream disconnected before completion: stream closed before response.completed"
          })
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["user-1", "assistant-1"]);
  });

  it("keeps a current-turn stream error that still has no later assistant", () => {
    expect(
      mergeSessionTimeline({
        historical: [item("user-2", 50, { kind: "user", text: "retry" })],
        current: [
          item("user-2", 50, { kind: "user", text: "retry" }),
          item("error-new-run.failed", 60, {
            kind: "error",
            text: "stream disconnected before completion: stream closed before response.completed"
          })
        ],
        historyExpanded: false
      }).map((entry) => entry.id)
    ).toEqual(["user-2", "error-new-run.failed"]);
  });

  it("coalesces duplicate live and historical plan cards", () => {
    const merged = mergeSessionTimeline({
      historical: [
        item("tool-r1-plan-a", 20, {
          kind: "tool",
          data: {
            tool: "update_plan",
            status: "in_progress",
            items: [
              { text: "Inspect reports", status: "pending" },
              { text: "Add summary", status: "pending" }
            ]
          }
        })
      ],
      current: [
        item("tool-r1-plan-b", 21, {
          kind: "tool",
          data: {
            tool: "update_plan",
            status: "in_progress",
            items: [
              { text: "Inspect reports", status: "completed" },
              { text: "Add summary", status: "pending" }
            ]
          }
        })
      ],
      historyExpanded: false
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]?.data).toMatchObject({
      items: [
        { text: "Inspect reports", status: "completed" },
        { text: "Add summary", status: "pending" }
      ]
    });
  });

  it("keeps view_image input.path when history overwrites a live tool card", () => {
    const merged = mergeSessionTimeline({
      historical: [
        item("tool-r1-img", 30, {
          kind: "tool",
          data: { tool: "view_image", phase: "completed", output: "" }
        })
      ],
      current: [
        item("tool-r1-img", 30, {
          kind: "tool",
          data: {
            tool: "view_image",
            phase: "started",
            input: { path: "/repo/.codex-uploads/shot.png" }
          }
        })
      ],
      historyExpanded: false
    });
    expect(merged).toHaveLength(1);
    expect(merged[0]?.data).toMatchObject({
      path: "/repo/.codex-uploads/shot.png",
      input: { path: "/repo/.codex-uploads/shot.png" },
      phase: "completed"
    });
  });
});

describe("compactTimelineEvents", () => {
  it("groups reasoning and activity items by request", () => {
    const result = compactTimelineEvents([
      item("reasoning-r1-a", 1, { kind: "reasoning", text: "先检查" }),
      item("reasoning-r1-b", 2, { kind: "reasoning", text: "再修改" }),
      item("tool-r1-a", 3, { kind: "tool", data: { command: "pnpm test" } }),
      item("file-r1-b", 4, { kind: "file", data: { changes: [] } }),
      item("assistant-r1-c", 5, { kind: "assistant", text: "完成" })
    ]);
    expect(result.map((entry) => entry.kind)).toEqual(["reasoning", "activity", "assistant"]);
    expect(result[0]?.text).toContain("先检查");
    expect(result[0]?.text).toContain("再修改");
  });

  it("keeps plan and collab tools out of activity groups", () => {
    const result = compactTimelineEvents([
      item("plan-1", 1, { kind: "tool", data: { tool: "update_plan", items: [] } }),
      item("tool-1", 2, { kind: "tool", data: { command: "pnpm test" } }),
      item("file-1", 3, { kind: "file", data: { changes: [] } }),
      item("collab-1", 4, { kind: "tool", data: { tool: "spawn_agent", prompt: "go" } })
    ]);
    expect(result.map((entry) => entry.id)).toEqual([
      "plan-1",
      "activity-group-tool-1",
      "collab-1"
    ]);
  });

  it("keeps notices, user input, images and stdin out of activity groups", () => {
    const result = compactTimelineEvents([
      item("notice-1", 1, {
        kind: "tool",
        data: { tool: "runtime_error", message: "Model metadata for `grok-4.6` not found." }
      }),
      item("ask-1", 2, { kind: "tool", data: { tool: "request_user_input", questions: [] } }),
      item("img-1", 3, { kind: "tool", data: { tool: "view_image", path: "shot.png" } }),
      item("stdin-1", 4, { kind: "tool", data: { tool: "write_stdin", session_id: 1 } }),
      item("tool-1", 5, { kind: "tool", data: { command: "pnpm test" } }),
      item("file-1", 6, { kind: "file", data: { changes: [] } })
    ]);
    expect(result.map((entry) => entry.id)).toEqual([
      "notice-1",
      "ask-1",
      "img-1",
      "stdin-1",
      "activity-group-tool-1"
    ]);
  });

  it("drops empty runtime_error placeholders", () => {
    const result = compactTimelineEvents([
      item("empty-1", 1, { kind: "tool", data: { tool: "runtime_error", message: "" } }),
      item("tool-1", 2, { kind: "tool", data: { command: "pwd" } })
    ]);
    expect(result.map((entry) => entry.id)).toEqual(["tool-1"]);
  });

  it("folds interleaved reasoning and commands between assistant messages", () => {
    const result = compactTimelineEvents([
      item("assistant-1", 1, { kind: "assistant", text: "开始" }),
      item("r1", 2, { kind: "reasoning", text: "先跑测试" }),
      item("cmd-1", 3, { kind: "tool", data: { command: "pnpm test" } }),
      item("r2", 4, { kind: "reasoning", text: "再看文件" }),
      item("cmd-2", 5, { kind: "tool", data: { command: "ls" } }),
      item("assistant-2", 6, { kind: "assistant", text: "完成" })
    ]);
    expect(result.map((entry) => entry.kind)).toEqual([
      "assistant",
      "reasoning",
      "activity",
      "assistant"
    ]);
    expect(result[1]?.text).toContain("先跑测试");
    expect(result[1]?.text).toContain("再看文件");
  });

  it("keeps one thinking block around plan and sub-agent cards", () => {
    const result = compactTimelineEvents([
      item("assistant-1", 1, { kind: "assistant", text: "开两个子代理" }),
      item("plan-1", 2, { kind: "tool", data: { tool: "update_plan", items: [] } }),
      item("r1", 3, { kind: "reasoning", text: "Spawn first agent" }),
      item("spawn-1", 4, { kind: "tool", data: { tool: "spawn_agent", prompt: "date" } }),
      item("r2", 5, { kind: "reasoning", text: "Spawn second agent" }),
      item("spawn-2", 6, { kind: "tool", data: { tool: "spawn_agent", prompt: "pwd" } }),
      item("assistant-2", 7, { kind: "assistant", text: "完成" })
    ]);
    expect(result.map((entry) => entry.id)).toEqual([
      "assistant-1",
      "plan-1",
      "reasoning-group-r1",
      "spawn-1",
      "spawn-2",
      "assistant-2"
    ]);
  });

  it("keeps the original tool and thinking flow in flat and expanded views", () => {
    const items = [
      item("assistant-1", 1, { kind: "assistant", text: "开始" }),
      item("r1", 2, { kind: "reasoning", text: "先跑测试" }),
      item("cmd-1", 3, { kind: "tool", data: { command: "pnpm test" } }),
      item("r2", 4, { kind: "reasoning", text: "再看文件" }),
      item("cmd-2", 5, { kind: "tool", data: { command: "ls" } })
    ];
    expect(displayTimelineEvents(items, "flat").map((entry) => entry.id)).toEqual([
      "assistant-1",
      "r1",
      "cmd-1",
      "r2",
      "cmd-2"
    ]);
    expect(displayTimelineEvents(items, "expanded").map((entry) => entry.id)).toEqual([
      "assistant-1",
      "r1",
      "cmd-1",
      "r2",
      "cmd-2"
    ]);
    expect(displayTimelineEvents(items, "folded").map((entry) => entry.kind)).toEqual([
      "assistant",
      "reasoning",
      "activity"
    ]);
  });

  it("hides empty runtime_error placeholders in every timeline view", () => {
    const items = [
      item("empty-1", 1, { kind: "tool", data: { tool: "runtime_error", message: "" } }),
      item("r1", 2, { kind: "reasoning", text: "think" }),
      item("tool-1", 3, { kind: "tool", data: { command: "pwd" } })
    ];
    for (const view of ["folded", "flat", "expanded"] as const) {
      expect(displayTimelineEvents(items, view).some((entry) => entry.id === "empty-1")).toBe(
        false
      );
    }
  });
});

describe("capTimelineEvents", () => {
  it("keeps the tail of a long live session", () => {
    const items = Array.from({ length: 200 }, (_, index) => item(`m-${index}`, index));
    const result = capTimelineEvents(items);
    expect(result).toHaveLength(LIVE_TIMELINE_TAIL_ITEMS);
    expect(result[0]?.id).toBe(`m-${200 - LIVE_TIMELINE_TAIL_ITEMS}`);
    expect(result.at(-1)?.id).toBe("m-199");
  });

  it("snaps the tail window back to a nearby user turn", () => {
    const items = [
      ...Array.from({ length: 100 }, (_, index) => item(`tool-${index}`, index, { kind: "tool" })),
      item("user-1", 100, { kind: "user", text: "continue" }),
      ...Array.from({ length: 40 }, (_, index) =>
        item(`live-${index}`, 101 + index, { kind: "tool" })
      )
    ];
    const result = capTimelineEvents(items, { maxItems: 30 });
    expect(result[0]?.id).toBe("user-1");
    expect(result.at(-1)?.id).toBe("live-39");
  });

  it("returns the same array when the window already fits", () => {
    const items = [item("a", 1), item("b", 2)];
    expect(capTimelineEvents(items)).toBe(items);
  });

  it("keeps the default live window small enough for long-running chats", () => {
    const items = Array.from({ length: LIVE_TIMELINE_TAIL_ITEMS + 40 }, (_, index) =>
      item(`item-${index}`, index, { kind: "assistant", text: "ok" })
    );
    const result = capTimelineEvents(items);
    expect(result).toHaveLength(LIVE_TIMELINE_TAIL_ITEMS);
    expect(result[0]?.id).toBe("item-40");
    expect(LIVE_TIMELINE_MAX_CHARS).toBeLessThanOrEqual(480_000);
  });

  it("counts tool payloads so huge outputs cannot keep the whole tail", () => {
    const items = Array.from({ length: 40 }, (_, index) =>
      item(`tool-${index}`, index, {
        kind: "tool",
        text: "ok",
        data: { output: "n".repeat(80_000) }
      })
    );
    const result = capTimelineEvents(items, { maxItems: 40, maxChars: 200_000 });
    expect(result.length).toBeLessThan(items.length);
    expect(result.at(-1)?.id).toBe("tool-39");
  });
});

describe("live conversation retention", () => {
  const prompt = item("prompt", 1, { messageId: "prompt", text: "keep working" });
  const reply = item("reply", 2, {
    kind: "assistant",
    messageId: "reply",
    text: "Checking the service."
  });
  const tools = (count: number, outputSize = 0) =>
    Array.from({ length: count }, (_, index) =>
      item(`tool-${index}`, index + 3, {
        kind: "tool",
        messageId: `tool-${index}`,
        text: "x".repeat(outputSize)
      })
    );

  it("keeps the prompt and reply through repeated live tool trimming", () => {
    let current = [prompt, reply];
    for (const tool of tools(400)) current = capLiveTimelineEvents([...current, tool]);
    expect(current.slice(0, 2)).toEqual([
      { ...prompt, historyContext: true, historyBoundary: false },
      { ...reply, historyContext: true, historyBoundary: false }
    ]);
    expect(current).toHaveLength(LIVE_TIMELINE_TAIL_ITEMS + 2);
    expect(current.at(-1)?.id).toBe("tool-399");
    expect(liveTimelineHistoryCursor(current)).toEqual({ id: "tool-320", createdAt: 323 });
  });

  it("keeps conversation context and a valid cursor when the character budget trims a short list", () => {
    const current = capLiveTimelineEvents([prompt, reply, ...tools(60, 12_000)]);
    expect(current.slice(0, 2).map((entry) => entry.id)).toEqual(["prompt", "reply"]);
    expect(current.length).toBeLessThan(60);
    expect(current.at(-1)?.id).toBe("tool-59");
    expect(liveTimelineHistoryCursor(current)?.id).toBe(current[2]?.id);
    expect(
      current
        .filter((entry) => !entry.historyContext)
        .reduce((size, entry) => size + (entry.text?.length ?? 0), 0)
    ).toBeLessThanOrEqual(LIVE_TIMELINE_MAX_CHARS);
  });

  it("does not accumulate retained context across new user turns", () => {
    let current = capLiveTimelineEvents([prompt, reply, ...tools(130)]);
    const nextPrompt = item("next-prompt", 200);
    const nextReply = item("next-reply", 201, { kind: "assistant" });
    current = capLiveTimelineEvents([...current, nextPrompt, nextReply]);
    expect(current.some((entry) => entry.id === prompt.id || entry.id === reply.id)).toBe(false);
    expect(current.slice(-2)).toMatchObject([nextPrompt, nextReply]);
    expect(current.length).toBeLessThanOrEqual(LIVE_TIMELINE_TAIL_ITEMS + 2);
  });

  it("compacts oversized retained context instead of keeping full payloads in memory", () => {
    const current = capLiveTimelineEvents([
      { ...prompt, text: "x".repeat(1_000_000), data: { nested: "y".repeat(1_000_000) } },
      reply,
      ...tools(130)
    ]);
    expect(current[0]?.text?.length).toBeLessThan(40_000);
    expect(current[0]?.data.nested.length).toBeLessThan(10_000);
    expect(current[0]?.data.previewTruncated).toBe(true);
  });

  it("preserves visible conversation when the refreshed latest page contains only tools", () => {
    const history = tools(130);
    const current = capLiveTimelineEvents([prompt, reply, ...history]);
    const merged = capLiveTimelineEvents(
      mergeSessionTimeline({
        current,
        historical: history.slice(-50),
        historyExpanded: false,
        preserveConversation: true
      })
    );
    expect(merged.slice(0, 2).map((entry) => entry.id)).toEqual(["prompt", "reply"]);
    expect(merged.slice(2)).toMatchObject(history.slice(-50));
  });

  it("recovers context already outside a shorter refreshed page before the live limit is reached", () => {
    const history = tools(60);
    const merged = capLiveTimelineEvents(
      mergeSessionTimeline({
        current: [prompt, reply, ...history],
        historical: history.slice(-50),
        historyExpanded: false,
        preserveConversation: true
      })
    );
    expect(merged.slice(0, 2).map((entry) => entry.id)).toEqual(["prompt", "reply"]);
    expect(merged.slice(2)).toMatchObject(history.slice(-50));
  });

  it("merges a page back into its chronological position without duplicating retained context", () => {
    const history = tools(130);
    const current = capLiveTimelineEvents([prompt, reply, ...history]);
    const next = capHistoryPreserveVisible([prompt, reply, ...history.slice(0, 50)], current);
    expect(next.map((entry) => entry.id)).toEqual(
      [prompt, reply, ...history].map((entry) => entry.id)
    );
    expect(next.slice(0, 2)).toEqual([prompt, reply]);
    const partial = capHistoryPreserveVisible(history.slice(0, 50), current);
    expect(partial.map((entry) => entry.id)).toEqual(next.map((entry) => entry.id));
  });

  it("returns short contiguous timelines unchanged", () => {
    const current = [prompt, reply];
    expect(capLiveTimelineEvents(current)).toBe(current);
    expect(liveTimelineHistoryCursor(current)).toBeNull();
  });
});

describe("capHistoryTimelineEvents", () => {
  it("keeps a bounded oldest edge while live updates are paused", () => {
    const items = Array.from({ length: HISTORY_TIMELINE_MAX_ITEMS + 80 }, (_, index) =>
      item(`item-${index}`, index, { kind: "tool", text: `output-${index}` })
    );
    const result = capHistoryTimelineEvents(items);
    expect(result).toHaveLength(HISTORY_TIMELINE_MAX_ITEMS);
    expect(result[0]?.id).toBe("item-0");
    expect(result.at(-1)?.id).toBe(`item-${HISTORY_TIMELINE_MAX_ITEMS - 1}`);
  });
});

describe("capPausedTimelineEvents", () => {
  it("keeps the latest page when older history is already loaded", () => {
    const older = Array.from({ length: HISTORY_TIMELINE_MAX_ITEMS }, (_, index) =>
      item(`old-${index}`, index)
    );
    const historical = [
      item("latest-user", 1000, { kind: "user" }),
      item("latest-assistant", 1001, { kind: "assistant", text: "done" })
    ];
    const result = capPausedTimelineEvents([...older, ...historical], historical);
    expect(result.at(-1)?.id).toBe("latest-assistant");
    expect(result.some((entry) => entry.id === "latest-user")).toBe(true);
    expect(result[0]?.id).toBe("old-0");
  });
});

describe("historyAnchorId", () => {
  it("skips hidden reasoning so folded history can lock onto a visible card", () => {
    expect(
      historyAnchorId([
        item("reasoning-1", 1, { kind: "reasoning" }),
        item("tool-1", 2, { kind: "tool" }),
        item("assistant-1", 3, { kind: "assistant", text: "ok" })
      ])
    ).toBe("tool-1");
  });

  it("does not lock onto reasoning when no visible card exists yet", () => {
    expect(historyAnchorId([item("reasoning-1", 1, { kind: "reasoning" })])).toBeUndefined();
  });
});

describe("capHistoryPreserveVisible", () => {
  it("does not drop the currently visible tail when prepending older pages", () => {
    const older = Array.from({ length: 40 }, (_, index) => item(`old-${index}`, index));
    const visible = [item("anchor", 100), item("latest", 101, { kind: "assistant", text: "done" })];
    const result = capHistoryPreserveVisible(older, visible);
    expect(result.at(-2)?.id).toBe("anchor");
    expect(result.at(-1)?.id).toBe("latest");
    expect(result[0]?.id).toBe("old-0");
  });

  it("bounds repeated history prepends while retaining a newest context", () => {
    const older = Array.from({ length: 120 }, (_, index) => item(`old-${index}`, index));
    const visible = Array.from({ length: 180 }, (_, index) => item(`loaded-${index}`, 200 + index));
    const result = capHistoryPreserveVisible(older, visible);
    expect(result.length).toBeLessThanOrEqual(180);
    expect(result[0]?.id).toBe("old-0");
    expect(result.at(-1)?.id).toBe("loaded-179");
    expect(result.some((entry) => entry.id === "loaded-100")).toBe(false);
  });
});

describe("plan and stream-error cleanup", () => {
  it("merges duplicate plan cards that share the same steps", () => {
    const result = coalesceDuplicatePlanItems([
      item("plan-a", 1, {
        kind: "tool",
        data: {
          tool: "update_plan",
          status: "in_progress",
          items: [
            { text: "Inspect reports", status: "completed" },
            { text: "Add summary", status: "pending" }
          ]
        }
      }),
      item("plan-b", 2, {
        kind: "tool",
        data: {
          tool: "update_plan",
          status: "in_progress",
          items: [
            { text: "Inspect reports", status: "pending" },
            { text: "Add summary", status: "pending" }
          ]
        }
      })
    ]);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("plan-a");
    expect(planItemsCompleted(result[0]?.data)).toBe(1);
  });

  it("does not merge plan cards across a later user turn", () => {
    const result = coalesceDuplicatePlanItems([
      item("plan-a", 1, {
        kind: "tool",
        data: {
          tool: "update_plan",
          items: [{ text: "Inspect reports", status: "completed" }]
        }
      }),
      item("user-steer", 2, { kind: "user", text: "还有西安的" }),
      item("plan-b", 3, {
        kind: "tool",
        data: {
          tool: "update_plan",
          items: [{ text: "Inspect reports", status: "pending" }]
        }
      })
    ]);
    expect(result.map((entry) => entry.id)).toEqual(["plan-a", "user-steer", "plan-b"]);
  });

  it("hides a recovered stream error that sits after a later assistant card", () => {
    const result = hideSupersededStreamErrors([
      item("assistant-1", 41, { kind: "assistant", text: "ok" }),
      item("error-1", 32, {
        kind: "error",
        text: "stream disconnected before completion: stream closed before response.completed"
      })
    ]);
    expect(result.map((entry) => entry.id)).toEqual(["assistant-1"]);
  });

  it("still shows stream errors in folded view until a later assistant exists", () => {
    const items = [
      item("user-1", 10, { kind: "user", text: "go" }),
      item("error-1", 20, {
        kind: "error",
        text: "stream disconnected before completion: stream closed before response.completed"
      })
    ];
    expect(displayTimelineEvents(items, "folded").map((entry) => entry.id)).toEqual([
      "user-1",
      "error-1"
    ]);
  });
});

function planItemsCompleted(data: unknown) {
  const record =
    data && typeof data === "object" ? (data as { items?: Array<{ status?: string }> }) : null;
  return record?.items?.filter((item) => item.status === "completed").length ?? 0;
}
