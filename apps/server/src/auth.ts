import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import type { SqliteDatabase } from "@codex-omni/db";
import type { FastifyReply, FastifyRequest } from "fastify";

export const TUNNEL_AUTH_HEADER = "x-omni-tunnel-auth";
export const TUNNEL_ACTOR_HEADER = "x-omni-actor";

export type AuthenticateOptions = {
  tunnelAuthSecret?: string;
};

function safeSecretEqual(actual: string, expected: string): boolean {
  const actualBuf = Buffer.from(actual, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return timingSafeEqual(actualBuf, expectedBuf);
}

declare module "fastify" {
  interface FastifyRequest {
    user?: { id: string; username: string; role: "admin" | "user" };
    authSessionId?: string;
  }
}
export function initAuth(db: SqliteDatabase) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,username TEXT NOT NULL UNIQUE COLLATE NOCASE,password_hash TEXT NOT NULL,role TEXT NOT NULL,created_at INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS login_sessions(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT NOT NULL UNIQUE,csrf_token TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at INTEGER NOT NULL);`
  );
}
export const LOGIN_SESSION_MAX_AGE = 14 * 86400;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
// Precomputed so a missing account still pays for Argon2 and does not reveal itself by timing.
const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=65536,t=3,p=1$EOQinFmyp/oqFuvSRAyACg$1WQBdd8g0IvjL9czFmNKVKgNiLVVOyBDmymXjbTTydM";
export function hasUsers(db: SqliteDatabase) {
  return Boolean(db.prepare("SELECT 1 FROM users LIMIT 1").get());
}
export async function createUser(
  db: SqliteDatabase,
  username: string,
  password: string,
  role: "admin" | "user" = "admin"
) {
  const id = randomBytes(12).toString("hex");
  const passwordHash = await hash(password, { memoryCost: 65536, timeCost: 3, parallelism: 1 });
  db.prepare("INSERT INTO users(id,username,password_hash,role,created_at) VALUES(?,?,?,?,?)").run(
    id,
    username,
    passwordHash,
    role,
    Date.now()
  );
  return id;
}
export async function createInitialAdmin(
  db: SqliteDatabase,
  username: string,
  password: string
) {
  const passwordHash = await hash(password, { memoryCost: 65536, timeCost: 3, parallelism: 1 });
  const insert = db.transaction(() => {
    if (hasUsers(db)) return null;
    const id = randomBytes(12).toString("hex");
    db.prepare(
      "INSERT INTO users(id,username,password_hash,role,created_at) VALUES(?,?,?,?,?)"
    ).run(id, username, passwordHash, "admin", Date.now());
    return id;
  });
  return insert();
}
export async function login(db: SqliteDatabase, username: string, password: string) {
  const user = db
    .prepare("SELECT id,username,password_hash as passwordHash,role FROM users WHERE username=?")
    .get(username) as any;
  if (!user) {
    await verify(DUMMY_PASSWORD_HASH, password).catch(() => false);
    return null;
  }
  if (!(await verify(user.passwordHash, password))) return null;
  const token = randomBytes(32).toString("base64url"),
    csrf = randomBytes(24).toString("base64url"),
    id = randomBytes(12).toString("hex");
  db.prepare(
    "INSERT INTO login_sessions(id,user_id,token_hash,csrf_token,expires_at,created_at) VALUES(?,?,?,?,?,?)"
  ).run(id, user.id, digest(token), csrf, Date.now() + LOGIN_SESSION_MAX_AGE * 1000, Date.now());
  return { token, csrf, user: { id: user.id, username: user.username, role: user.role } };
}
export function authenticate(db: SqliteDatabase, options?: AuthenticateOptions) {
  const tunnelAuthSecret =
    typeof options?.tunnelAuthSecret === "string" && options.tunnelAuthSecret.length > 0
      ? options.tunnelAuthSecret
      : undefined;
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const rawTunnelAuth = request.headers[TUNNEL_AUTH_HEADER];
    if (tunnelAuthSecret && rawTunnelAuth !== undefined) {
      const provided = typeof rawTunnelAuth === "string" ? rawTunnelAuth : "";
      if (!provided || !safeSecretEqual(provided, tunnelAuthSecret)) {
        reply.code(401).send({ error: "Invalid tunnel credentials" });
        return;
      }
      const rawActor = request.headers[TUNNEL_ACTOR_HEADER];
      const actor = typeof rawActor === "string" ? rawActor.trim() : "";
      request.user = {
        id: "hub",
        username: actor ? actor.slice(0, 64) : "hub-admin",
        role: "admin"
      };
      request.authSessionId = "tunnel";
      return;
    }
    const token = request.cookies.codex_web_session;
    if (!token) {
      reply.code(401).send({ error: "Authentication required" });
      return;
    }
    const row = db
      .prepare(
        "SELECT s.id as sessionId,s.csrf_token as csrf,s.expires_at as expiresAt,u.id,u.username,u.role FROM login_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=?"
      )
      .get(digest(token)) as any;
    if (!row || row.expiresAt < Date.now()) {
      reply.code(401).send({ error: "Session expired" });
      return;
    }
    request.user = { id: row.id, username: row.username, role: row.role };
    request.authSessionId = row.sessionId;
    if (
      !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
      request.headers["x-csrf-token"] !== row.csrf
    ) {
      reply.code(403).send({ error: "Invalid CSRF token" });
    }
  };
}
