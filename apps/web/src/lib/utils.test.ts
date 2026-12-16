import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createId,
  formatCompactDateTime,
  formatDataSize,
  formatDateTime,
  formatMessageTime,
  formatShanghaiCompactDateTime,
  formatShanghaiDateTime,
  formatUptime,
  isScrolledToBottom
} from "./utils";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createId", () => {
  it("uses crypto.randomUUID when available", () => {
    vi.stubGlobal("crypto", { randomUUID: () => "11111111-1111-4111-8111-111111111111" });
    expect(createId()).toBe("11111111-1111-4111-8111-111111111111");
  });

  it("falls back when randomUUID is missing", () => {
    vi.stubGlobal("crypto", {
      getRandomValues: (bytes: Uint8Array) => {
        bytes.fill(7);
        return bytes;
      }
    });
    expect(createId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
  });
});

describe("isScrolledToBottom", () => {
  it("treats the viewport as sticky near the bottom", () => {
    expect(isScrolledToBottom({ scrollHeight: 1000, scrollTop: 900, clientHeight: 100 }, 96)).toBe(
      true
    );
    expect(isScrolledToBottom({ scrollHeight: 1000, scrollTop: 800, clientHeight: 100 }, 96)).toBe(
      false
    );
  });

  it("supports a tight threshold for wheel scrolling", () => {
    expect(isScrolledToBottom({ scrollHeight: 1000, scrollTop: 885, clientHeight: 100 }, 12)).toBe(
      false
    );
    expect(isScrolledToBottom({ scrollHeight: 1000, scrollTop: 895, clientHeight: 100 }, 12)).toBe(
      true
    );
  });
});

describe("formatDateTime", () => {
  it("formats timestamps in Asia/Shanghai", () => {
    expect(formatDateTime(Date.UTC(2026, 2, 12, 6, 20))).toBe("2026-03-12 14:20");
    expect(formatDateTime(null)).toBe("");
  });

  it("omits the year for compact dates in the current Shanghai year", () => {
    const currentYear = Number(formatShanghaiDateTime(Date.now()).slice(0, 4));
    const stamp = Date.UTC(currentYear, 2, 12, 6, 20);
    expect(formatCompactDateTime(stamp)).not.toContain(String(currentYear));
    expect(formatCompactDateTime(stamp)).toBe("03-12 14:20");
  });
});

describe("formatMessageTime", () => {
  it("shows hours and minutes for timestamps on the same Shanghai day", () => {
    const [year, month, day] = formatShanghaiDateTime(Date.now())
      .slice(0, 10)
      .split("-")
      .map(Number);
    const stamp = Date.UTC(year!, month! - 1, day!, 6, 5);
    expect(formatMessageTime(stamp)).toBe("14:05");
    expect(formatMessageTime(null)).toBe("");
  });

  it("falls back to compact dates for other days", () => {
    const stamp = Date.UTC(2024, 0, 2, 1, 8);
    expect(formatMessageTime(stamp)).toBe(formatCompactDateTime(stamp));
    expect(formatMessageTime(stamp)).toBe("2024-01-02 09:08");
  });
});

describe("formatDataSize", () => {
  it("formats bytes into readable units", () => {
    expect(formatDataSize(512)).toBe("512 B");
    expect(formatDataSize(10 * 1024 * 1024 * 1024)).toBe("10 GB");
    expect(formatDataSize(8.2 * 1024 * 1024 * 1024, true)).toBe("8.2G");
  });
});

describe("formatUptime", () => {
  it("summarizes seconds into days or hours", () => {
    expect(formatUptime(90)).toBe("1 分钟");
    expect(formatUptime(3700)).toBe("1 小时 1 分钟");
    expect(formatUptime(90000)).toBe("1 天 1 小时");
  });
});

describe("Shanghai timezone formatters", () => {
  it("converts UTC and offset ISO timestamps to Asia/Shanghai (UTC+8)", () => {
    expect(formatShanghaiDateTime("2026-12-16T04:50:27Z")).toBe("2026-12-16 12:50:27");
    expect(formatShanghaiDateTime("2026-12-15T20:05:09-05:00")).toBe("2026-12-16 09:05:09");
    expect(formatShanghaiDateTime("2026-12-16T16:00:00Z")).toBe("2026-12-17 00:00:00");
    expect(formatShanghaiDateTime("")).toBe("");
    expect(formatShanghaiDateTime("invalid-date")).toBe("invalid-date");
  });

  it("formats compact Shanghai date with year omitted when in the same Shanghai year", () => {
    const currentYear = formatShanghaiDateTime(Date.now()).slice(0, 4);
    expect(formatShanghaiCompactDateTime(`${currentYear}-03-05T01:08:00Z`)).toBe("03-05 09:08");
    expect(formatShanghaiCompactDateTime("2022-03-05T01:08:00Z")).toBe("2022-03-05 09:08");
  });
});
