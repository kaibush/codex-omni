import { describe, expect, it } from "vitest";
import { encodeJsonLine } from "./json-line.js";

describe("JSON line transport", () => {
  it.each(["\u0085", "\u2028", "\u2029"])(
    "keeps Unicode line separator %j inside one record without changing the payload",
    (separator) => {
      const text = `English prompt${separator}继续 🌍\n普通换行\r\n"quoted" \\u2028`;
      const payload = {
        message: "继续",
        history: [{ role: "user", content: text }],
        [text]: { answer: text }
      };
      const encoded = encodeJsonLine(payload);

      // Emulate the extra Unicode boundaries recognized by Python's splitlines().
      const records = encoded.split(/\r\n|[\n\r\u0085\u2028\u2029]/);
      expect(records).toHaveLength(2);
      expect(records[1]).toBe("");
      expect(JSON.parse(records[0]!)).toEqual(payload);
    }
  );

  it("keeps ordinary JSON escaping and does not double-escape literal Unicode escapes", () => {
    const payload = { text: "\u0000\t\v\f\u001c\u001d\u001e\r\n\\u2028", enabled: true };
    expect(encodeJsonLine(payload)).toBe(`${JSON.stringify(payload)}\n`);
    expect(JSON.parse(encodeJsonLine(payload))).toEqual(payload);
  });

  it("rejects values that cannot form a JSON record", () => {
    expect(() => encodeJsonLine(undefined)).toThrow(TypeError);
  });
});
