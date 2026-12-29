import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { describe, expect, it } from "vitest";
import { Store } from "@codex-omni/db";
import {
  TUNNEL_ACTOR_HEADER,
  TUNNEL_AUTH_HEADER,
  authenticate,
  createInitialAdmin,
  hasUsers,
  initAuth,
  login
} from "./auth.js";

describe("auth bootstrap", () => {
  it("creates the first admin once and then rejects extra setup", async () => {
    const store = new Store(":memory:");
    initAuth(store.db);
    expect(hasUsers(store.db)).toBe(false);
    const first = await createInitialAdmin(store.db, "admin", "password-1");
    expect(first).toBeTruthy();
    expect(hasUsers(store.db)).toBe(true);
    const second = await createInitialAdmin(store.db, "other", "password-2");
    expect(second).toBeNull();
    const session = await login(store.db, "admin", "password-1");
    expect(session?.user.username).toBe("admin");
    expect(await login(store.db, "other", "password-2")).toBeNull();
    store.db.close();
  });
});

describe("authenticate tunnel trust & cookie/CSRF", () => {
  async function createTestApp(tunnelAuthSecret?: string) {
    const store = new Store(":memory:");
    initAuth(store.db);
    await createInitialAdmin(store.db, "admin", "password-123");
    const session = await login(store.db, "admin", "password-123");
    const app = Fastify();
    await app.register(cookie);
    const auth = authenticate(
      store.db,
      tunnelAuthSecret !== undefined ? { tunnelAuthSecret } : undefined
    );
    app.get("/test", { preHandler: auth }, async (req) => ({
      user: req.user,
      authSessionId: req.authSessionId
    }));
    app.post("/test", { preHandler: auth }, async (req) => ({
      user: req.user,
      authSessionId: req.authSessionId
    }));
    return { app, store, session: session! };
  }

  it("allows matching tunnel secret without cookie or CSRF and sets actor", async () => {
    const { app, store } = await createTestApp("secret-token-xyz");
    const getRes = await app.inject({
      method: "GET",
      url: "/test",
      headers: { [TUNNEL_AUTH_HEADER]: "secret-token-xyz" }
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json()).toEqual({
      user: { id: "hub", username: "hub-admin", role: "admin" },
      authSessionId: "tunnel"
    });

    const longActor = `  ${"a".repeat(80)}  `;
    const postRes = await app.inject({
      method: "POST",
      url: "/test",
      headers: {
        [TUNNEL_AUTH_HEADER]: "secret-token-xyz",
        [TUNNEL_ACTOR_HEADER]: longActor
      }
    });
    expect(postRes.statusCode).toBe(200);
    expect(postRes.json()).toEqual({
      user: { id: "hub", username: "a".repeat(64), role: "admin" },
      authSessionId: "tunnel"
    });

    await app.close();
    store.db.close();
  });

  it("rejects mismatched or empty tunnel secret with 401", async () => {
    const { app, store, session } = await createTestApp("secret-token-xyz");
    for (const bad of ["wrong", "secret-token-xyZ", ""]) {
      const res = await app.inject({
        method: "GET",
        url: "/test",
        headers: {
          [TUNNEL_AUTH_HEADER]: bad,
          cookie: `codex_web_session=${session.token}`
        }
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toEqual({ error: "Invalid tunnel credentials" });
    }
    await app.close();
    store.db.close();
  });

  it("ignores tunnel header when tunnelAuthSecret is not configured", async () => {
    const { app, store } = await createTestApp(undefined);
    const res = await app.inject({
      method: "GET",
      url: "/test",
      headers: { [TUNNEL_AUTH_HEADER]: "anything" }
    });
    expect(res.statusCode).toBe(401);
    expect(res.json()).toEqual({ error: "Authentication required" });
    await app.close();
    store.db.close();
  });

  it("keeps standard cookie + CSRF validation intact when tunnel header is absent", async () => {
    const { app, store, session } = await createTestApp("secret-token-xyz");

    const noCookie = await app.inject({ method: "GET", url: "/test" });
    expect(noCookie.statusCode).toBe(401);

    const validGet = await app.inject({
      method: "GET",
      url: "/test",
      headers: { cookie: `codex_web_session=${session.token}` }
    });
    expect(validGet.statusCode).toBe(200);
    expect(validGet.json().user.username).toBe("admin");

    const missingCsrf = await app.inject({
      method: "POST",
      url: "/test",
      headers: { cookie: `codex_web_session=${session.token}` }
    });
    expect(missingCsrf.statusCode).toBe(403);
    expect(missingCsrf.json()).toEqual({ error: "Invalid CSRF token" });

    const validPost = await app.inject({
      method: "POST",
      url: "/test",
      headers: {
        cookie: `codex_web_session=${session.token}`,
        "x-csrf-token": session.csrf
      }
    });
    expect(validPost.statusCode).toBe(200);

    await app.close();
    store.db.close();
  });
});
