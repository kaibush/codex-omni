import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import { Store } from "@codex-omni/db";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RealtimeHub, type RealtimeSocket } from "./realtime-hub.js";
import {
  buildOmniPackage,
  PLUGIN_KV_QUOTA_BYTES,
  registerPluginHostRoutes,
  unpackOmniPackage
} from "./plugin-host.js";

function createTestPlugin(overrides?: { id?: string; version?: string; clientCode?: string }) {
  const id = overrides?.id ?? "acme.demo";
  const version = overrides?.version ?? "1.0.0";
  const clientCode =
    overrides?.clientCode ??
    `export default { activate(ctx) { ctx.onDispose(() => {}); } };\n`;
  return buildOmniPackage({
    manifest: {
      schemaVersion: 3,
      id,
      name: "Demo Plugin",
      version,
      kind: "workbench",
      author: "acme",
      description: "Test demo plugin",
      permissions: ["ui:workbench", "storage:kv"],
      entrypoints: {
        client: "dist/client.mjs"
      },
      contributes: {
        configuration: [
          {
            key: "compact",
            label: "Compact Mode",
            type: "boolean",
            default: false
          },
          {
            key: "limit",
            label: "Max Items",
            type: "number",
            default: 10,
            min: 1,
            max: 100
          }
        ]
      }
    },
    files: {
      "dist/client.mjs": { encoding: "utf8", content: clientCode },
      "assets/hello.txt": { encoding: "utf8", content: "0123456789abcdef" }
    }
  });
}

describe("plugin-host routes", () => {
  let runtime: ReturnType<typeof registerPluginHostRoutes>;
  let tmpDir: string;
  let store: Store;
  let app: FastifyInstance;
  let realtimeHub: RealtimeHub;
  let sentEvents: Array<{ type: string; payload?: unknown }>;

  beforeEach(async () => {
    tmpDir = mkdtempSync(path.join(os.tmpdir(), "omni-plugin-host-"));
    store = new Store(path.join(tmpDir, "test.db"));
    realtimeHub = new RealtimeHub();
    sentEvents = [];
    const mockSocket: RealtimeSocket = {
      OPEN: 1,
      readyState: 1,
      send(data: string) {
        sentEvents.push(JSON.parse(data) as { type: string; payload?: unknown });
      }
    };
    realtimeHub.register(mockSocket);

    app = Fastify();
    app.addContentTypeParser("application/octet-stream", { parseAs: "buffer" }, (_req, body, done) => {
      done(null, body);
    });
    runtime = registerPluginHostRoutes(app, {
      store,
      pluginsDir: path.join(tmpDir, "plugins"),
      realtimeHub,
      devToken: "secret-dev-token",
      auth: async (req, reply) => {
        if (req.headers["x-test-auth"] !== "ok") {
          return reply.code(401).send({ error: "unauthorized" });
        }
      }
    });
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
    store.db.close();
    rmSync(tmpDir, { recursive: true, force: true });
    vi.restoreAllMocks();
  });

  it("rejects tampered .omni-pkg archives and path traversal entries", () => {
    const { bundle } = createTestPlugin();
    const tampered = { ...bundle, sha256: "deadbeef" };
    expect(() => unpackOmniPackage(Buffer.from(JSON.stringify(tampered), "utf8"))).toThrow(
      /SHA-256/i
    );

    expect(() =>
      buildOmniPackage({
        manifest: bundle.manifest,
        files: { "../escape.txt": { encoding: "utf8", content: "nope" } }
      })
    ).toThrow(/Unsafe/i);
  });

  it("installs .omni-pkg, serves entry.mjs & Range assets, manages state/settings/KV, and uninstalls cleanly", async () => {
    const { archiveBuffer, bundle } = createTestPlugin();

    // Install binary .omni-pkg
    const installRes = await app.inject({
      method: "POST",
      url: "/api/plugins/install",
      headers: {
        "x-test-auth": "ok",
        "content-type": "application/octet-stream"
      },
      payload: archiveBuffer
    });
    expect(installRes.statusCode).toBe(201);
    const installed = installRes.json().plugin;
    expect(installed.id).toBe("acme.demo");
    expect(installed.sha256).toBe(bundle.sha256);
    expect(installed.entryUrl).toContain(`v=${bundle.sha256}`);
    expect(sentEvents.some((e) => e.type === "plugin:installed")).toBe(true);

    // List plugins
    const listRes = await app.inject({
      method: "GET",
      url: "/api/plugins",
      headers: { "x-test-auth": "ok" }
    });
    expect(listRes.statusCode).toBe(200);
    expect(listRes.json().plugins).toHaveLength(1);

    // Serve compiled ESM entry with immutable cache when ?v=<sha256> matches
    const entryRes = await app.inject({
      method: "GET",
      url: `/api/plugins/acme.demo/entry.mjs?v=${bundle.sha256}`
    });
    expect(entryRes.statusCode).toBe(200);
    expect(entryRes.headers["content-type"]).toContain("text/javascript");
    expect(entryRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(entryRes.headers["cache-control"]).toContain("immutable");
    expect(entryRes.body).toContain("activate(ctx)");

    // Serve asset with HTTP 206 Range support
    const rangeRes = await app.inject({
      method: "GET",
      url: "/api/plugins/acme.demo/assets/assets/hello.txt",
      headers: { range: "bytes=2-5" }
    });
    expect(rangeRes.statusCode).toBe(206);
    expect(rangeRes.headers["content-range"]).toBe("bytes 2-5/16");
    expect(rangeRes.headers["x-content-type-options"]).toBe("nosniff");
    expect(rangeRes.body).toBe("2345");

    // Disable / enable
    const stateRes = await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.demo/state",
      headers: { "x-test-auth": "ok" },
      payload: { enabled: false }
    });
    expect(stateRes.statusCode).toBe(200);
    expect(stateRes.json().plugin.enabled).toBe(false);
    expect(sentEvents.some((e) => e.type === "plugin:state-changed")).toBe(true);

    // Settings validation & persistence
    const badSettings = await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.demo/settings",
      headers: { "x-test-auth": "ok" },
      payload: { settings: { limit: 999 } }
    });
    expect(badSettings.statusCode).toBe(400);

    const okSettings = await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.demo/settings",
      headers: { "x-test-auth": "ok" },
      payload: { settings: { compact: true, limit: 25 } }
    });
    expect(okSettings.statusCode).toBe(200);
    expect(okSettings.json().plugin.settings).toEqual({ compact: true, limit: 25 });
    expect(sentEvents.some((e) => e.type === "plugin:settings-changed")).toBe(true);

    // KV CRUD & 1 MB quota enforcement
    const kvPut = await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.demo/storage/prefs",
      headers: { "x-test-auth": "ok" },
      payload: { value: { pinned: true } }
    });
    expect(kvPut.statusCode).toBe(200);

    const kvGet = await app.inject({
      method: "GET",
      url: "/api/plugins/acme.demo/storage/prefs",
      headers: { "x-test-auth": "ok" }
    });
    expect(kvGet.statusCode).toBe(200);
    expect(kvGet.json().value).toEqual({ pinned: true });

    const kvTooLarge = await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.demo/storage/blob",
      headers: { "x-test-auth": "ok" },
      payload: { value: "x".repeat(PLUGIN_KV_QUOTA_BYTES + 10) }
    });
    expect(kvTooLarge.statusCode).toBe(413);

    const kvDel = await app.inject({
      method: "DELETE",
      url: "/api/plugins/acme.demo/storage/prefs",
      headers: { "x-test-auth": "ok" }
    });
    expect(kvDel.statusCode).toBe(200);
    expect(kvDel.json().ok).toBe(true);

    // Uninstall
    const delRes = await app.inject({
      method: "DELETE",
      url: "/api/plugins/acme.demo",
      headers: { "x-test-auth": "ok" }
    });
    expect(delRes.statusCode).toBe(200);
    expect(sentEvents.some((e) => e.type === "plugin:removed")).toBe(true);
    expect(store.getInstalledPlugin("acme.demo")).toBeNull();
  });

  it("supports dev hot-push with bearer token and broadcasts plugin:hot-reload", async () => {
    const { archiveBuffer, bundle } = createTestPlugin({ id: "acme.hot", version: "0.2.0" });

    const denied = await app.inject({
      method: "PUT",
      url: "/api/plugins/_dev/hot-push",
      headers: { "content-type": "application/octet-stream" },
      payload: archiveBuffer
    });
    expect(denied.statusCode).toBe(401);

    const res = await app.inject({
      method: "PUT",
      url: "/api/plugins/_dev/hot-push",
      headers: {
        authorization: "Bearer secret-dev-token",
        "content-type": "application/octet-stream"
      },
      payload: archiveBuffer
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().pluginId).toBe("acme.hot");
    expect(res.json().sha256).toBe(bundle.sha256);
    const reloadEvt = sentEvents.find((e) => e.type === "plugin:hot-reload");
    expect(reloadEvt).toBeDefined();
    expect((reloadEvt?.payload as { pluginId: string; sha256: string }).pluginId).toBe("acme.hot");
  });

  it("installs from a remote registry URL via install-from-registry", async () => {
    const { archiveBuffer, bundle } = createTestPlugin({ id: "acme.remote", version: "1.2.3" });
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(new Uint8Array(archiveBuffer), {
        status: 200,
        headers: { "content-type": "application/octet-stream" }
      })
    );

    const res = await app.inject({
      method: "POST",
      url: "/api/plugins/install-from-registry",
      headers: { "x-test-auth": "ok" },
      payload: {
        url: "https://studio.example.com/api/packages/acme.remote/download",
        registryUrl: "https://studio.example.com"
      }
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().plugin.id).toBe("acme.remote");
    expect(res.json().plugin.sha256).toBe(bundle.sha256);
    expect(res.json().plugin.source).toBe("registry");

    // SSRF metadata address is rejected
    const ssrfRes = await app.inject({
      method: "POST",
      url: "/api/plugins/install-from-registry",
      headers: { "x-test-auth": "ok" },
      payload: {
        url: "http://169.254.169.254/latest/meta-data"
      }
    });
    expect(ssrfRes.statusCode).toBe(400);
  });

  it("isolates server state, forwards tool and model events, cancels and recovers from exit", async () => {
    const headers={"x-test-auth":"ok"};
    const url="/api/plugins/acme.agent";
    const {archiveBuffer}=buildOmniPackage({manifest:{schemaVersion:3,id:"acme.agent",name:"Example agent",kind:"fullstack",version:"1.0.0",author:"acme",description:"Integration test",
      permissions:["server:rpc","server:webhook","server:sqlite","storage:kv","server:cron","server:ai-tools"],entrypoints:{server:"main.mjs"}},files:{"main.mjs":{encoding:"utf8",content:`
      export default { async activate(ctx) {
        const db=ctx.get("server.db"), http=ctx.get("server.http"), ws=ctx.get("server.ws"), ai=ctx.get("server.ai");
        db.execSqlite("CREATE TABLE IF NOT EXISTS notes (msg TEXT); INSERT INTO notes VALUES ('hello')");
        let denied=false, deniedQuery=false, ticks=0;
        try { db.execSqlite("ATTACH DATABASE ':memory:' AS extra"); } catch { denied=true; }
        try { db.querySqlite("/* plugin query */ aTtAcH DATABASE ':memory:' AS extra"); } catch { deniedQuery=true; }
        const literal=db.querySqlite("SELECT 'ATTACH' AS word /* DETACH */")[0].word;
        await db.kvSet("test","true");
        ctx.get("server.cron").schedule(20,()=>{ticks++});
        http.route("GET","/read",async()=>({ticks,denied,deniedQuery,literal,count:db.querySqlite("SELECT count(*) n FROM notes")[0].n,kv:await db.kvGet("test")}));
        http.route("POST","/exit",()=>{setTimeout(()=>process.exit(1),30);return true});
        http.webhook("POST","/echo",req=>({body:req.body,cookie:req.headers.cookie}));
        ws.onClientMessage("input",data=>ws.publish("output",data));
        ai.registerTool({name:"echo",description:"echo",inputSchema:{},execute:(args,ctx)=>args.text+ctx.projectId});
        ai.registerAgentAdapter({id:"demo",displayName:"Demo",listModels:()=>[{id:"local",label:"Local"}],async runTurn(req){
          if(req.prompt==="wait") return new Promise(resolve=>req.signal.addEventListener("abort",()=>{ws.publish("aborted",{});resolve()}));
          req.emitEvent({kind:"assistant",content:await req.executeTool("acme.agent/echo",{text:req.prompt}),id:"a"});
        }});
      }}`}}});
    const res=await app.inject({method:"POST",url:"/api/plugins/install",headers:{...headers,"content-type":"application/octet-stream"},payload:archiveBuffer});
    expect(res.statusCode,res.body).toBe(201);
    const diagnostic=runtime.kernel.diagnostics()[0];
    expect(diagnostic,diagnostic?.lastError).toMatchObject({state:"active"});
    expect((await app.inject({url:url+"/rpc/read"})).statusCode).toBe(401);
    expect((await app.inject({url:"/ext/acme.agent/echo",method:"POST",headers:{cookie:"secret"},payload:{ok:true}})).json()).toEqual({body:{ok:true}});
    await app.inject({url:url+"/messages/input",method:"POST",headers,payload:{test:1}});
    expect(sentEvents).toContainEqual(expect.objectContaining({type:"plugin:rpc:acme.agent:output",payload:{test:1}}));
    const project=store.createProject({name:"A",displayPath:tmpDir,realPath:tmpDir});
    const session=store.createSession({projectId:project.id});
    expect((await app.inject({url:"/api/plugins/_runtime/sessions",headers})).json()[0]).toMatchObject({id:session.id,pendingApprovals:0});
    const model="omni:acme.agent/demo/local";
    expect((await app.inject({url:"/api/plugins/_runtime/agents",headers})).json().models[0].id).toBe(model);
    const turn={model,sessionId:session.id,projectId:project.id,cwd:tmpDir,prompt:"Hello",requestId:"q"};
    const emit=vi.fn(); await runtime.run(turn,emit);
    expect(emit.mock.calls[0]?.[0].payload.text).toBe("Hello"+project.id);
    expect(emit.mock.calls[1]?.[0].type).toBe("turn.completed");
    const running=runtime.run({...turn,prompt:"wait"},emit);runtime.cancel(session.id);
    await expect(running).rejects.toThrow();
    await vi.waitFor(()=>expect(sentEvents.some(e=>e.type.endsWith(":aborted"))).toBe(true));
    const read=async()=> (await app.inject({url:url+"/rpc/read",headers})).json();
    expect(await read()).toMatchObject({kv:"true",count:1,denied:true,deniedQuery:true,literal:"ATTACH"});
    await vi.waitFor(async()=>expect((await read()).ticks).toBeGreaterThan(0));
    await app.inject({url:url+"/rpc/exit",method:"POST",headers});
    await vi.waitFor(async()=>expect((await read()).count).toBe(2),{timeout:8000,interval:150});
    await runtime.kernel.setPluginEnabled("acme.agent",false);
    expect((await app.inject({url:url+"/rpc/read",headers})).statusCode).toBe(404);
  },20000);

  it("hot-loads dist/server.mjs RPC routes without restarting Fastify and unloads on disable/uninstall", async () => {
    const { archiveBuffer } = buildOmniPackage({
      manifest: {
        schemaVersion: 3,
        id: "acme.fullstack-gpu",
        name: "Fullstack GPU Probe",
        version: "1.0.0",
        kind: "fullstack",
        author: "acme",
        description: "Dynamic server RPC probe",
        permissions: ["server:rpc", "ui:statusbar"],
        entrypoints: {
          server: "dist/server.mjs"
        }
      },
      files: {
        "dist/server.mjs": {
          encoding: "utf8",
          content: `import { defineServerPlugin } from "@codex-omni/plugin-sdk";
          export default defineServerPlugin({
            activate(ctx) {
              const http = ctx.optional("server.http");
              if (http) {
                const ws = ctx.get("server.ws");
                http.route("GET", "/settings", () => {
                  ws.publish("read", {});
                  return ctx.settings.getAll();
                });
                http.route("GET", "/gpu-stats", async () => ({ ok: true, gpu: "RTX 4090", tempC: 49 }));
              }
            }
          });`
        }
      }
    });

    const installRes = await app.inject({
      method: "POST",
      url: "/api/plugins/install",
      headers: {
        "x-test-auth": "ok",
        "content-type": "application/octet-stream"
      },
      payload: archiveBuffer
    });
    expect(installRes.statusCode).toBe(201);

    const rpcOk = await app.inject({
      method: "GET",
      url: "/api/plugins/acme.fullstack-gpu/rpc/gpu-stats",
      headers: { "x-test-auth": "ok" }
    });
expect((await app.inject({url:"/api/plugins/_runtime/diagnostics", headers:{"x-test-auth":"ok"}})).json()[0].lastError).toBeUndefined();
    expect(rpcOk.statusCode).toBe(200);
    expect(rpcOk.json()).toEqual({ ok: true, gpu: "RTX 4090", tempC: 49 });

    const headers = { "x-test-auth": "ok" };
    await app.inject({ method: "PUT", url: "/api/plugins/acme.fullstack-gpu/settings", headers,
      payload: { settings: { unit: "MB" } } });
    const readSettings = () => app.inject({ method: "GET", url: "/api/plugins/acme.fullstack-gpu/rpc/settings", headers });
    expect((await readSettings()).json()).toEqual({ unit: "MB" });
    expect(sentEvents.at(-1)?.type).toBe("plugin:rpc:acme.fullstack-gpu:read");

    // Disable plugin -> server RPC route disappears immediately
    await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.fullstack-gpu/state",
      headers: { "x-test-auth": "ok" },
      payload: { enabled: false }
    });
    const rpcDisabled = await app.inject({
      method: "GET",
      url: "/api/plugins/acme.fullstack-gpu/rpc/gpu-stats",
      headers: { "x-test-auth": "ok" }
    });
    expect(rpcDisabled.statusCode).toBe(404);

    // Re-enable -> route returns immediately
    await app.inject({
      method: "PUT",
      url: "/api/plugins/acme.fullstack-gpu/state",
      headers: { "x-test-auth": "ok" },
      payload: { enabled: true }
    });
    const rpcReenabled = await app.inject({
      method: "GET",
      url: "/api/plugins/acme.fullstack-gpu/rpc/gpu-stats",
      headers: { "x-test-auth": "ok" }
    });
    expect(rpcReenabled.statusCode).toBe(200);
    expect((await readSettings()).json()).toEqual({ unit: "MB" });
  });
});
