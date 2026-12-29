import type { NodeServerContext } from "../server-app.js";
import { HubStore } from "./hub-store.js";
import { readHubLocalNodeMeta, registerHubRoutes } from "./hub-routes.js";
import { registerNodeGateway } from "./node-gateway.js";
import { TunnelBroker } from "./tunnel-broker.js";

export * from "./types.js";
export * from "./hub-store.js";
export * from "./tunnel-broker.js";
export * from "./node-gateway.js";
export * from "./hub-routes.js";
export * from "./agent-runner.js";

export interface RegisterHubOptions {
  localNodeEnabled?: boolean;
  devToken?: string;
}

export interface RegisteredHub {
  hubStore: HubStore;
  broker: TunnelBroker;
}

export async function registerHub(
  ctx: NodeServerContext,
  options: RegisterHubOptions = {}
): Promise<RegisteredHub> {
  const localNodeEnabled = options.localNodeEnabled ?? ctx.localNodeEnabled;
  const hubStore = new HubStore(ctx.store.db);

  const broker = new TunnelBroker({
    hubStore,
    realtimeHub: ctx.realtimeHub,
    localNodeEnabled,
    getLocalTelemetry: ctx.getTelemetrySnapshot,
    getLocalMeta: () => readHubLocalNodeMeta(ctx.store),
    logger: ctx.app.log
  });

  registerHubRoutes(ctx.app, {
    store: ctx.store,
    hubStore,
    broker,
    auth: ctx.auth,
    localNodeEnabled,
    getLocalListenTarget: ctx.getListenTarget,
    localTunnelAuthSecret: ctx.localTunnelAuthSecret
  });

  await registerNodeGateway(ctx.app, {
    hubStore,
    broker,
    auth: ctx.auth,
    localNodeEnabled,
    getLocalListenTarget: ctx.getListenTarget,
    localTunnelAuthSecret: ctx.localTunnelAuthSecret,
    ...(options.devToken !== undefined ? { devToken: options.devToken } : {})
  });

  ctx.app.addHook("onClose", async () => {
    broker.closeAll();
  });

  return { hubStore, broker };
}
