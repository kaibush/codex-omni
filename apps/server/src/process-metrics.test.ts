import { describe, expect, it } from "vitest";
import { aggregateProcessTreeMetrics, parsePsProcessTable } from "./process-metrics.js";

describe("process-metrics", () => {
  it("parses ps output and sums process tree rss, cpu, and descendant counts", () => {
    const raw = [
      "  100     1  12000  0.5",
      "  101   100  48000  3.2",
      "  102   101  20000  1.4",
      "  200     1   8000  0.0",
      "  bad  line  skip   me"
    ].join("\n");

    const parsed = parsePsProcessTable(raw);
    expect(parsed).toHaveLength(4);

    const metrics = aggregateProcessTreeMetrics(parsed, [100, 200, 999]);
    expect(metrics.get(100)).toEqual({
      rssBytes: (12000 + 48000 + 20000) * 1024,
      cpuPercent: 5.1,
      processCount: 3
    });
    expect(metrics.get(200)).toEqual({
      rssBytes: 8000 * 1024,
      cpuPercent: 0,
      processCount: 1
    });
    expect(metrics.get(999)).toEqual({
      rssBytes: 0,
      cpuPercent: 0,
      processCount: 0
    });
  });
});
