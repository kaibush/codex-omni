import { registerHub, startAgentMode, type AgentRunnerHandle } from "./hub/index.js";
import { createNodeServer } from "./server-app.js";
import { resolveStaticDir } from "./static-dir.js";

const staticDir = resolveStaticDir() || null;
const hubEnabled = process.env.CODEX_OMNI_HUB !== "false";
const localNodeEnabled = process.env.CODEX_OMNI_LOCAL_NODE !== "false";
const remoteHubUrl = process.env.CODEX_OMNI_HUB_URL?.trim() || "";
const remoteHubToken = process.env.CODEX_OMNI_HUB_TOKEN?.trim() || undefined;

const server = await createNodeServer({
  staticDir,
  localNodeEnabled,
  ...(hubEnabled
    ? {
        registerExtraRoutes: async (ctx) => {
          await registerHub(ctx, { localNodeEnabled });
        }
      }
    : {})
});

const address = await server.listen();

let hybridAgent: AgentRunnerHandle | null = null;
if (remoteHubUrl) {
  const listenTarget = server.getListenTarget();
  if (listenTarget) {
    hybridAgent = await startAgentMode({
      hubUrl: remoteHubUrl,
      ...(remoteHubToken ? { token: remoteHubToken } : {}),
      dataPath: server.dataPath,
      existingLocalTarget: {
        ...listenTarget,
        tunnelAuthSecret: server.localTunnelAuthSecret,
        getTelemetry: server.getTelemetrySnapshot
      },
      logger: true
    });
  }
}

let shuttingDown = false;
const shutdownOnSignal = (signal: NodeJS.Signals) => {
  if (shuttingDown) return;
  shuttingDown = true;
  server.app.log.info({ signal }, "shutting down codex-omni");
  void (async () => {
    if (hybridAgent) {
      await hybridAgent.stop().catch(() => undefined);
    }
    await server.close();
  })().finally(() => process.exit(0));
};
process.once("SIGINT", shutdownOnSignal);
process.once("SIGTERM", shutdownOnSignal);

server.app.log.info(
  {
    url: address.url,
    dataPath: server.dataPath,
    staticDir,
    hubEnabled,
    localNodeEnabled,
    connectedHubUrl: remoteHubUrl || null,
    instance: process.env.CODEX_OMNI_INSTANCE?.trim() || null
  },
  "codex-omni started"
);
