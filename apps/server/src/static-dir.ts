import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { FastifyInstance } from "fastify";
import fastifyStatic from "@fastify/static";

export async function registerStaticFiles(app: FastifyInstance, root: string) {
  await app.register(fastifyStatic, { root, index: ["index.html"], wildcard: true });
  app.setNotFoundHandler((request, reply) => {
    if (request.method === "GET" && !/^\/(?:api|assets)(?:[/?]|$)/.test(request.url)) {
      return reply.sendFile("index.html");
    }
    reply.code(404).send({ error: "Not found" });
  });
}

export function resolveStaticDir(
  here = path.dirname(fileURLToPath(import.meta.url)),
  env = process.env
) {
  const configured = env.CODEX_OMNI_STATIC?.trim();
  if (configured) {
    const resolved = path.resolve(configured);
    return existsSync(path.join(resolved, "index.html")) ? resolved : "";
  }
  const candidates = [path.resolve(here, "../public"), path.resolve(here, "../../web/dist")];
  return candidates.find((dir) => existsSync(path.join(dir, "index.html"))) ?? "";
}
