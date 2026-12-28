import readline from "node:readline";
import {
  approvalResponseSchema,
  bridgeRequestSchema,
  encodeJsonLine,
  type ApprovalResponse,
  type TurnAttachment
} from "@codex-omni/protocol";
import {
  runCodexAppServerSession,
  type ApprovalPromptRequest
} from "./app-server-session.js";

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const line = await new Promise<string>((resolve, reject) => {
  rl.once("line", resolve);
  rl.once("close", () => reject(new Error("Bridge request missing")));
});
const request = bridgeRequestSchema.parse(JSON.parse(line));
const send = (event: unknown) => process.stdout.write(encodeJsonLine(event));

const approvalResponses = new Map<string, (response: ApprovalResponse) => void>();
const steerInputs: Array<{ message: string; attachments?: TurnAttachment[] }> = [];
const steerListeners = new Set<() => void>();
const approveForSession = new Set<string>();
let stopTask: ((id: string) => Promise<void>) | undefined;

rl.on("line", (input) => {
  try {
    const response = JSON.parse(input);
    if (response.type === "task.stop") {
      const reply = { type: "command.response", commandId: response.commandId };
      if (!stopTask) return send({ ...reply, accepted: false });
      void stopTask(response.taskId).then(
        () => send({ ...reply, accepted: true }),
        (error) => send({ ...reply, accepted: false, error: String(error) })
      );
      return;
    }
    if (response.type === "approval.respond") {
      const parsed = approvalResponseSchema.safeParse(response);
      const decision: ApprovalResponse = parsed.success
        ? parsed.data
        : { decision: response.decision === "accept" ? "accept" : "decline" };
      approvalResponses.get(response.requestId)?.(decision);
      return;
    }
    if (
      response.type === "turn.steer" &&
      typeof response.message === "string" &&
      response.message.trim()
    ) {
      steerInputs.push({
        message: response.message,
        ...(Array.isArray(response.attachments) && response.attachments.length
          ? { attachments: response.attachments }
          : {})
      });
      for (const listener of steerListeners) {
        listener();
      }
    }
  } catch {
    // Ignore malformed response lines; the active approval remains pending.
  }
});

const requestApproval = (prompt: ApprovalPromptRequest): Promise<ApprovalResponse> => {
  if (prompt.kind !== "question" && approveForSession.has(prompt.tool)) {
    return Promise.resolve({ decision: "acceptForSession" });
  }
  return new Promise<ApprovalResponse>((resolve) => {
    const timeout = setTimeout(
      () => {
        approvalResponses.delete(prompt.approvalId);
        resolve({ decision: "decline" });
      },
      5 * 60 * 1000
    );
    timeout.unref();
    approvalResponses.set(prompt.approvalId, (response) => {
      clearTimeout(timeout);
      approvalResponses.delete(prompt.approvalId);
      if (prompt.kind !== "question" && response.decision === "acceptForSession") {
        approveForSession.add(prompt.tool);
      }
      resolve(response);
    });
  });
};

try {
  const result = await runCodexAppServerSession(request, {
    send,
    onStopTask: (handler) => {
      stopTask = handler;
    },
    requestApproval,
    hasSteerInput: () => steerInputs.length > 0,
    pullSteerInput: () => steerInputs.shift(),
    onSteerInput: (listener) => {
      steerListeners.add(listener);
      return () => {
        steerListeners.delete(listener);
      };
    }
  });
  if (result.exitCode !== 0) process.exitCode = result.exitCode;
} finally {
  rl.close();
  process.stdin.destroy();
}
