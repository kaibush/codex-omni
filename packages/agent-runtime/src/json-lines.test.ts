import { once } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onJsonRecord } from "./json-lines.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("JSONL framing", () => {
  it.each([
    ["23 line separators", Array(24).fill("测试").join("\u2028")],
    ["paragraph separator", "前\u2029后"],
    ["next line", "前\u0085后"],
    ["Chinese and emoji", "中文🌍"],
    ["newlines", "前\n中\r\n后"],
    ["literal escape", "前\\u2028后"]
  ])("preserves %s across UTF-8 byte boundaries", async (_, preview) => {
    const input = new PassThrough();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handle = vi.fn();
    const stop = onJsonRecord(input, "run", handle);
    const response = { id: 2, result: { thread: { id: "demo", preview } } };
    const bytes = Buffer.from(JSON.stringify(response) + "\r\n");
    for (const byte of bytes) input.write(Buffer.of(byte));
    input.end();
    await once(input, "end");
    stop();
    expect(handle.mock.calls).toEqual([[response]]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("uses only LF as a delimiter and flushes the last record once at EOF", async () => {
    const input = new PassThrough();
    const handle = vi.fn();
    const stop = onJsonRecord(input, "run", handle);
    input.write('{"id":\r1}\r\n\n{"id":2}\n{"id":3}');
    expect(handle.mock.calls).toEqual([[{ id: 1 }], [{ id: 2 }]]);
    input.end();
    await once(input, "end");
    stop();
    expect(handle.mock.calls).toEqual([[{ id: 1 }], [{ id: 2 }], [{ id: 3 }]]);
  });

  it("reports only the category, byte length and request ID, then reads the next response", () => {
    const input = new PassThrough();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const handle = vi.fn();
    const stop = onJsonRecord(input, "run", handle);
    const bad = '{"preview":"私密消息","config":"secret",}';
    input.end(bad + '\r\nnull\n{"id":2}\n');
    stop();
    expect(warn.mock.calls).toEqual([
      ["Invalid JSONL syntax", { bytes: Buffer.byteLength(bad), requestId: "run" }],
      ["Invalid JSONL record", { bytes: 4, requestId: "run" }]
    ]);
    expect(handle.mock.calls).toEqual([[null], [null], [{ id: 2 }]]);
  });
});
