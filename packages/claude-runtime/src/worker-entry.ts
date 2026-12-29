import { runBridgeWorker } from "@codex-omni/agent-runtime";
import { approvalResponseSchema, encodeJsonLine } from "@codex-omni/protocol";
import { ClaudeTurn } from "./turn.js";

let turn: ClaudeTurn | undefined;

runBridgeWorker(
  async (request) => {
    const send = (event: unknown) => process.stdout.write(encodeJsonLine(event));
    turn = new ClaudeTurn(request, send);
    try {
      await turn.run();
    } catch (error) {
      turn.fail(error);
      process.exitCode = 1;
    }
  },
  (command) => {
    if (command.type === "approval.respond") {
      const response = approvalResponseSchema.safeParse(command);
      if (response.success) turn?.respond(String(command.requestId), response.data);
    } else if (command.type === "turn.steer") {
      void turn
        ?.steer(
          String(command.message),
          Array.isArray(command.attachments) ? command.attachments : undefined
        )
        .then((accepted) => {
          process.stdout.write(
            encodeJsonLine({ type: "command.response", commandId: command.commandId, accepted })
          );
        })
        .catch((error) => {
          process.stdout.write(
            encodeJsonLine({
              type: "command.response",
              commandId: command.commandId,
              accepted: false,
              error: String(error)
            })
          );
        });
    } else if (command.type === "task.stop") {
      void turn
        ?.stopTask(String(command.taskId))
        .then(() => {
          process.stdout.write(
            encodeJsonLine({
              type: "command.response",
              commandId: command.commandId,
              accepted: true
            })
          );
        })
        .catch((error) => {
          process.stdout.write(
            encodeJsonLine({
              type: "command.response",
              commandId: command.commandId,
              accepted: false,
              error: String(error)
            })
          );
        });
    }
  }
);
process.once("SIGTERM", () => turn?.cancel());
process.once("SIGINT", () => turn?.cancel());
process.stdin.once("end", () => turn?.cancel());
