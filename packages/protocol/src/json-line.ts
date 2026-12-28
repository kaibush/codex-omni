/** Encode one JSONL record without exposing Unicode line boundaries to readers. */
export function encodeJsonLine(value: unknown): string {
  const json = JSON.stringify(value);
  if (json === undefined) throw new TypeError("Value cannot be encoded as a JSON line");
  // JSON.stringify already escapes ASCII control characters. Unicode-aware line
  // readers also split on NEL, LINE SEPARATOR and PARAGRAPH SEPARATOR, including
  // inside JSON strings. Escape them on the wire while preserving the payload.
  return (
    json.replace(
      /[\u0085\u2028\u2029]/g,
      (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`
    ) + "\n"
  );
}
