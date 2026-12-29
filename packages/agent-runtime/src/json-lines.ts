import type { Readable } from "node:stream";

// Native Codex writes raw Unicode separators inside JSON strings. Only LF
// delimits records. setEncoding on the stream handles split UTF-8 characters.
function createDecoder(requestId: string | undefined) {
  let remainder = "";
  return function* decode(chunk: string) {
    const lines = chunk.split("\n");
    lines[0] = remainder + lines[0];
    remainder = lines.pop()!;
    for (const raw of lines) {
      const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
      if (!line.trim()) continue;
      let value;
      try {
        value = JSON.parse(line);
      } catch {
        // SyntaxError can contain user text or configuration from the record.
        console.warn("Invalid JSONL syntax", { bytes: Buffer.byteLength(line), requestId });
        yield null;
        continue;
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        console.warn("Invalid JSONL record", { bytes: Buffer.byteLength(line), requestId });
        yield null;
        continue;
      }
      yield value as Record<string, any>;
    }
  };
}

export function onJsonRecord(
  input: Readable,
  requestId: string | undefined,
  handle: (message: Record<string, unknown> | null) => void
) {
  const decode = createDecoder(requestId);
  const onData = (chunk: string) => {
    for (const message of decode(chunk)) handle(message);
  };
  // Deliver a final unterminated response synchronously before child.close.
  const onEnd = () => onData("\n");
  input.setEncoding("utf8").on("data", onData).once("end", onEnd);
  return () => {
    input.off("data", onData).off("end", onEnd);
  };
}

export async function* readJsonRecords(input: Readable, requestId: string) {
  const decode = createDecoder(requestId);
  for await (const chunk of input.setEncoding("utf8")) yield* decode(chunk);
  yield* decode("\n");
}
