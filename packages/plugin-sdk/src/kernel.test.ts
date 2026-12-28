import { describe, expect, it } from "vitest";
import {
  parseCron, OmniServices,
  createServiceToken,
  defineOmniPlugin,
  OmniKernel,
  validateOmniPluginManifest,
  type OmniPluginManifest
} from "./index.js";

function makeManifest(partial: Partial<OmniPluginManifest> & { id: string; name: string }): OmniPluginManifest {
  const res = validateOmniPluginManifest({
    schemaVersion: 3,
    version: "1.0.0",
    kind: "workbench",
    author: "kaibush",
    description: "Test plugin",
    ...partial
  });
  if (!res.ok) throw new Error(res.error);
  return res.manifest;
}

describe("OmniKernel — Cordis/VSCode Universal Plugin Microkernel", () => {
  it("allows an external plugin to completely replace @omni-builtin/sidebar and cleanly restores built-in on disable, fault, or uninstall", async () => {
    const kernel = new OmniKernel();
    const BuiltinSidebar = () => "BUILTIN_SIDEBAR";
    const ArcSpacesSidebar = () => "ARC_SPACES_SIDEBAR";

    kernel.registerPlugin({
      manifest: makeManifest({
        id: "@omni-builtin/sidebar",
        name: "Default Sidebar",
        kind: "builtin"
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.ui.mountBuiltinRegion("shell.sidebar", BuiltinSidebar);
          }
        })
    });

    await kernel.start();
    expect(kernel.regions.resolveRegion("shell.sidebar").component?.({})).toBe("BUILTIN_SIDEBAR");

    // External plugin overrides @omni-builtin/sidebar and mounts ArcSpacesSidebar
    kernel.registerPlugin({
      manifest: makeManifest({
        id: "community.arc-sidebar",
        name: "Arc Spaces Sidebar",
        kind: "ui-region",
        overrides: ["@omni-builtin/sidebar"],
        permissions: ["ui:regions:override"]
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.ui.replaceRegion("shell.sidebar", ArcSpacesSidebar);
          }
        })
    });
    await kernel.reconcileGraph();

    const activeResolved = kernel.regions.resolveRegion("shell.sidebar");
    expect(activeResolved.activeOwnerPluginId).toBe("community.arc-sidebar");
    expect(activeResolved.component?.({})).toBe("ARC_SPACES_SIDEBAR");
    expect(
      kernel.listPlugins().find((p) => p.id === "@omni-builtin/sidebar")?.state
    ).toBe("suspended");

    // Simulating a render crash inside ArcSpacesSidebar -> automatically quarantines & restores BuiltinSidebar!
    await kernel.reportPluginRenderFault(
      "community.arc-sidebar",
      "shell.sidebar",
      new Error("Arc render crash")
    );
    const recovered = kernel.regions.resolveRegion("shell.sidebar");
    expect(recovered.activeOwnerPluginId).toBe("@omni-builtin/sidebar");
    expect(recovered.component?.({})).toBe("BUILTIN_SIDEBAR");

    // Hot-reload fixed v1.0.1 of ArcSpacesSidebar -> takes back control cleanly without restarting host!
    const ArcSpacesSidebarV2 = () => "ARC_SPACES_SIDEBAR_V2";
    await kernel.hotReloadPlugin(
      makeManifest({
        id: "community.arc-sidebar",
        name: "Arc Spaces Sidebar",
        version: "1.0.1",
        kind: "ui-region",
        overrides: ["@omni-builtin/sidebar"],
        permissions: ["ui:regions:override"]
      }),
      () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.ui.replaceRegion("shell.sidebar", ArcSpacesSidebarV2);
          }
        })
    );
    expect(kernel.regions.resolveRegion("shell.sidebar").component?.({})).toBe(
      "ARC_SPACES_SIDEBAR_V2"
    );

    // Uninstall external plugin -> built-in sidebar immediately restored
    await kernel.uninstallPlugin("community.arc-sidebar");
    expect(kernel.regions.resolveRegion("shell.sidebar").component?.({})).toBe("BUILTIN_SIDEBAR");
  });

  it("supports region onion wrappers, statusbar priority contributions, and automatic EffectScope cleanup", async () => {
    const kernel = new OmniKernel();

    kernel.registerPlugin({
      manifest: makeManifest({
        id: "@omni-builtin/composer",
        name: "Default Composer",
        kind: "builtin"
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.ui.mountBuiltinRegion("shell.composer", () => "[CORE_COMPOSER]");
          }
        })
    });

    kernel.registerPlugin({
      manifest: makeManifest({
        id: "kaibush.voice-and-gpu-bar",
        name: "Voice Wrapper & GPU Statusbar",
        permissions: ["ui:regions:wrap", "ui:statusbar"]
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.ui.wrapRegion("shell.composer", (Inner) => (props) => `<VoiceBar>${Inner(props)}</VoiceBar>`);
            ctx.ui.registerStatusbarItem({
              id: "gpu-vram",
              alignment: "right",
              priority: 100,
              component: () => "GPU 42°C"
            });
            ctx.ui.registerStatusbarItem({
              id: "token-speed",
              alignment: "right",
              priority: 50,
              component: () => "98 tok/s"
            });
          }
        })
    });

    await kernel.start();
    expect(kernel.regions.resolveRegion("shell.composer").component?.({})).toBe(
      "<VoiceBar>[CORE_COMPOSER]</VoiceBar>"
    );

    const rightItems = kernel.regions.getSlotItems<{ id: string }>("statusbar:right");
    expect(rightItems.map((i) => i.id)).toEqual(["gpu-vram", "token-speed"]);

    await kernel.setPluginEnabled("kaibush.voice-and-gpu-bar", false);
    expect(kernel.regions.resolveRegion("shell.composer").component?.({})).toBe("[CORE_COMPOSER]");
    expect(kernel.regions.getSlotItems("statusbar:right")).toHaveLength(0);
  });

  it("resolves cross-plugin IoC service dependencies, service decorators, onion middleware, and lazy slash commands", async () => {
    const kernel = new OmniKernel();
    const GreetingToken = createServiceToken<{ greet(name: string): string }>("demo.greeting");

    // Consumer registered BEFORE provider -> waits cleanly until provider activates!
    let lazyActivated = false;
    kernel.registerPlugin({
      manifest: makeManifest({
        id: "demo.slash-consumer",
        name: "Slash Consumer",
        activationEvents: ["onSlash:/hello"],
        inject: ["demo.greeting"]
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            lazyActivated = true;
            const svc = ctx.get(GreetingToken);
            ctx.commands.register({
              id: "demo.sayHello",
              slash: "/hello",
              run: (who) => svc.greet(String(who))
            });
          }
        })
    });

    kernel.registerPlugin({
      manifest: makeManifest({
        id: "demo.greeting-provider",
        name: "Greeting Provider",
        provides: ["demo.greeting"]
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.provide(GreetingToken, {
              greet: (name) => `Hello, ${name}`
            });
          }
        })
    });

    kernel.registerPlugin({
      manifest: makeManifest({
        id: "demo.greeting-decorator",
        name: "Greeting Decorator",
        inject: ["demo.greeting"]
      }),
      loader: () =>
        defineOmniPlugin({
          activate(ctx) {
            ctx.wrapService(GreetingToken, (base) => ({
              greet: (name) => `${base.greet(name)} [via OmniPlugin]`
            }));
            ctx.hooks.around<{ commandId: string; args: unknown[] }, string>(
              "command:execute",
              async (payload, next) => {
                const res = await next(payload);
                return `✦ ${res}`;
              }
            );
          }
        })
    });

    await kernel.start();
    // Lazy plugin should NOT be active yet before `/hello` is invoked!
    expect(lazyActivated).toBe(false);

    const output = await kernel.executeSlashCommand<string>("/hello Omni");
    expect(lazyActivated).toBe(true);
    expect(output).toBe("✦ Hello, Omni [via OmniPlugin]");
  });
});

describe("plugin lifecycle across hosts", () => {
  it("keeps the original active until a lazy override is ready and restores it if its provider stops", async () => {
    const kernel = new OmniKernel();
    kernel.registerPlugin({
      manifest: makeManifest({ id: "demo.original", name: "Original" }),
      loader: () => ({ activate() {} })
    });
    kernel.registerPlugin({
      manifest: makeManifest({ id: "demo.lazy", name: "Lazy", inject: ["dep"],
        activationEvents: ["onRegion:shell.sidebar"], overrides: ["demo.original"] }),
      loader: () => ({ activate() {} })
    });
    const states = () => kernel.listPlugins().map(p => p.state);
    await kernel.start();
    expect(states()).toEqual(["active", "registered"]);
    await kernel.triggerActivationEvent("onRegion:shell.sidebar");
    expect(states()).toEqual(["active", "registered"]);
    kernel.registerPlugin({
      manifest: makeManifest({ id: "demo.dep", name: "Dependency" }),
      loader: () => ({ activate(ctx) { ctx.provide("dep", 1); } })
    });
    await kernel.reconcileGraph();
    expect(states()).toEqual(["suspended", "active", "active"]);
    await kernel.uninstallPlugin("demo.dep");
    expect(states()).toEqual(["active", "registered"]);
  });

  it("cancels pending imports and uses persisted settings when explicitly re-enabled", async () => {
    const kernel = new OmniKernel();
    const manifest = makeManifest({ id: "demo.slow", name: "Slow" });
    let resume!: () => void;
    const gate = new Promise<void>(resolve => { resume = resolve; });
    const seen: unknown[] = [];
    kernel.registerPlugin({ manifest, loader: async () => {
      await gate;
      return { activate() { seen.push("stale"); } };
    } });
    const boot = kernel.start();
    await kernel.setPluginEnabled(manifest.id, false);
    resume();
    await boot;
    expect(kernel.listPlugins()[0]?.state).toBe("disabled");
    await kernel.hotReloadPlugin(manifest, () => ({
      activate(ctx) { seen.push(ctx.settings.getAll().color); }
    }), { enabled: true, settings: { color: "blue" } });
    expect(seen).toEqual(["blue"]);
  });

  it("releases scoped services exactly once even if the handle is also disposed manually", async () => {
    const kernel = new OmniKernel();
    const token = createServiceToken<() => void>("demo.scoped");
    const released: string[] = [];
    kernel.provideScopedService(token, (id, scope) => scope.onDispose(() => { released.push(id); }));
    let release!: () => void;
    kernel.registerPlugin({ manifest: makeManifest({ id: "demo.user", name: "User", inject: [token.id] }),
      loader: () => ({ activate(ctx) { release = ctx.get(token); } }) });
    await kernel.start();
    await kernel.dispose();
    release();
    expect(released).toEqual(["demo.user"]);
  });
});


describe("host capabilities",()=>{
  it("applies operation grants, rejects stale calls and recovers a faulted extension",async()=>{
    const kernel=new OmniKernel({target:"client",activationTimeoutMs:80, commandTimeoutMs:30});
    const manifest=makeManifest({id:"test.control",name:"control",inject:["server.db"],permissions:["storage:kv"]});
    let get!:()=>Promise<unknown>, fault=true;
    kernel.provideScopedService(OmniServices.Storage,()=>({get:async()=>null,set:async()=>{},delete:async()=>{}}));
    kernel.registerPlugin({manifest,grantedPermissions:[],loader:()=>({activate(ctx){
      if(fault) return new Promise<void>(()=>{});
      get=()=>ctx.get(OmniServices.Storage).get("key");
      ctx.commands.register({id:"wait",run:()=>new Promise(()=>{})});
    }})});
    await kernel.start(); expect(kernel.diagnostics()[0]?.lastError).toContain("timed out");
    fault=false; await kernel.restartPlugin(manifest.id);
    expect(get).toThrow("storage:kv");
    await expect(kernel.executeCommand("wait")).rejects.toThrow("timed out");
    await kernel.dispose(); expect(get).toThrow();
  });
  it("waits for compatible versions and handles declared lazy slash commands",async()=>{
    const kernel=new OmniKernel();
    const manifest=makeManifest({id:"test.consumer",name:"consumer",dependencies:{"test.provider":"^1.1.0"},activationEvents:["onCommand:greet"]});
    manifest.contributes.commands.push({command:"greet",title:"Hello",slash:"hi"});
    const seen:unknown[]=[];
    kernel.registerPlugin({manifest,loader:()=>({activate(ctx){ctx.commands.register({id:"greet",run:value=>seen.push(value)});}})});
    const provider=makeManifest({id:"test.provider",name:"provider"});
    const loader=()=>({activate(){}});
    await kernel.hotReloadPlugin(provider,loader);
    expect(kernel.diagnostics()[0]?.missing).toEqual(["test.provider@^1.1.0"]);
    await kernel.hotReloadPlugin({...provider,version:"1.2.0"},loader);
    expect(kernel.commandCatalog()[0]?.title).toBe("Hello");
    expect(await kernel.trySlash("/other")).toBe(false);
    expect(await kernel.trySlash("/hi world")).toBe(true); expect(seen).toEqual(["world"]);
    await kernel.hotReloadPlugin(makeManifest({id:"test.conflict",name:"duplicate"}),()=>({activate(ctx){ctx.commands.register({id:"greet",run:()=>0});}}));
    expect(kernel.diagnostics().at(-1)?.lastError).toContain("Duplicate");
    await kernel.uninstallPlugin(provider.id); expect(kernel.listCommands()).toEqual([]);
    await kernel.dispose();
  });
  it("handles cron ranges, steps and sunday aliases",()=>{
    expect(parseCron("*/15 1-4 * * 7")(new Date(2026,11,27,2,45))).toBe(true);
    expect(()=>parseCron("0 24 * * *")).toThrow();expect(()=>parseCron("*/0 * * * *")).toThrow();
  });
});
