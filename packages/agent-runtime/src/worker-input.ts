import { bridgeRequestSchema, type BridgeRequest } from "@codex-omni/protocol";
import { onJsonRecord } from "./json-lines.js";

// Keep one reader for the initial request and all commands. A single stdin
// chunk can contain both, so install the command handler before reading.
export function runBridgeWorker(
  run: (request: BridgeRequest) => Promise<void>,
  onCommand: (command: Record<string, unknown>) => void
) {
  const requestId = process.env.CODEX_OMNI_RUN_ID;
  let state: "waiting" | "running" | "closed" = "waiting";

  const close = () => {
    state = "closed";
    stopReading();
    process.stdin.destroy();
  };
  const fail = (category: string) => {
    // Neither JSON.parse nor schema diagnostics are safe to echo to the parent.
    console.error(category, { requestId });
    process.exitCode = 1;
    close();
  };

  const stopReading = onJsonRecord(process.stdin, requestId, (record) => {
    if (state === "closed") return;
    if (state === "running") {
      if (record) onCommand(record);
      return;
    }
    const request = bridgeRequestSchema.safeParse(record);
    if (!request.success) return fail("Invalid bridge request");
    state = "running";
    void run(request.data).then(close, () => fail("Bridge worker failed"));
  });
  process.stdin.once("end", () => {
    if (state === "waiting") fail("Bridge request missing");
  });
  process.stdin.once("error", () => fail("Bridge input failed"));
}
