import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import Fastify from "fastify";
import { registerStaticFiles, resolveStaticDir } from "./static-dir.js";

it("serves newly published assets without restarting and keeps missing assets and API routes out of the SPA fallback", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "codex-omni-static-publish-"));
  const app = Fastify();
  try {
    writeFileSync(path.join(dir, "index.html"), "<html>first build</html>");
    app.get("/api/health", async () => ({ ok: true }));
    await registerStaticFiles(app, dir);
    await app.ready();
    mkdirSync(path.join(dir, "assets"));
    writeFileSync(path.join(dir, "assets/new-build.js"), "console.log('published')");
    writeFileSync(path.join(dir, "index.html"), "<html>new build</html>");
    const asset = await app.inject("/assets/new-build.js");
    expect(asset.statusCode).toBe(200);
    expect(asset.headers["content-type"]).toMatch(/javascript/);
    expect(asset.body).toBe("console.log('published')");
    expect((await app.inject("/settings/system-info")).body).toBe("<html>new build</html>");
    expect((await app.inject("/api/health")).json()).toEqual({ ok: true });
    for (const url of ["/assets/missing.js", "/api/missing"]) {
      const missing = await app.inject(url);
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toEqual({ error: "Not found" });
    }
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("resolveStaticDir", () => {
  it("uses CODEX_OMNI_STATIC when index.html exists", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "codex-omni-static-"));
    writeFileSync(path.join(dir, "index.html"), "<html></html>");
    expect(resolveStaticDir("/unused", { CODEX_OMNI_STATIC: dir })).toBe(dir);
  });

  it("returns empty when configured directory has no index", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "codex-omni-static-"));
    expect(resolveStaticDir("/unused", { CODEX_OMNI_STATIC: dir })).toBe("");
  });
});
