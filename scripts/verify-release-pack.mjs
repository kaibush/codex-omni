import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rootPkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const version = rootPkg.version;
const tarball = path.join(root, "release", `codex-omni-${version}.tgz`);
const packedManifest = JSON.parse(
  await readFile(path.join(root, "release", "codex-omni", "package.json"), "utf8")
);

if (!existsSync(tarball)) {
  throw new Error(`release tarball not found: ${tarball}`);
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr === "string") {
        srv.close(() => reject(new Error("failed to allocate ephemeral port")));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

const tmpRoot = await mkdtemp(path.join(os.tmpdir(), "codex-omni-verify-global-"));
const prefix = path.join(tmpRoot, "prefix");
const dataDir = path.join(tmpRoot, "data");

// Keep the smoke test independent of the operator's live Hub and client homes.
const cliEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith("CODEX_OMNI_"))
);

async function stopProcess(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  const exited = once(proc, "exit");
  proc.kill("SIGTERM");
  const timer = setTimeout(() => proc.kill("SIGKILL"), 5000);
  try {
    await exited;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyRemoteNode(binPath, hubUrl) {
  const headers = { "content-type": "application/json" };
  const post = (route, payload) =>
    fetch(hubUrl + route, { method: "POST", headers, body: JSON.stringify(payload) });
  const setup = await post("/api/auth/setup", { username: "admin", password: randomUUID() });
  if (!setup.ok) throw new Error(`Hub setup failed: HTTP ${setup.status}`);
  headers.cookie = setup.headers.get("set-cookie").split(";")[0];
  headers["x-csrf-token"] = (await setup.json()).csrfToken;
  const enrollment = await post("/api/hub/enrollment-tokens", {
    nodeId: "pack-test",
    name: "Release verification",
    maxUses: 1
  });
  if (!enrollment.ok) throw new Error(`Hub enrollment failed: HTTP ${enrollment.status}`);
  const { token } = await enrollment.json();
  const args = ["agent", "--hub", hubUrl, "--data", path.join(tmpRoot, "agent", "agent.db")];
  const projectsUrl = `${hubUrl}/api/nodes/pack-test/api/projects`;
  for (const initial of [true, false]) {
    const agent = spawn(binPath, args, {
      cwd: tmpRoot,
      env: initial ? { ...cliEnv, CODEX_OMNI_HUB_TOKEN: token } : cliEnv,
      stdio: "ignore"
    });
    try {
      let connected = false;
      for (let i = 0; i < 60; i += 1) {
        if (agent.exitCode !== null || agent.signalCode !== null) {
          throw new Error(`Agent exited early on ${initial ? "enrollment" : "restart"}`);
        }
        const response = await fetch(projectsUrl, { headers });
        if (response.ok && Array.isArray(await response.json())) {
          connected = true;
          break;
        }
        await delay(250);
      }
      if (!connected) throw new Error("Agent did not serve projects via Hub");
    } finally {
      await stopProcess(agent);
    }
  }
  console.log("Verified Hub enrollment, remote projects and Agent restart without a token.");
}

let child;
try {
  console.log(`Installing ${tarball} into isolated global prefix ${prefix}...`);
  execFileSync("npm", ["install", "-g", "--prefix", prefix, tarball], {
    stdio: "inherit",
    env: { ...process.env, npm_config_audit: "false", npm_config_fund: "false" }
  });

  const binPath = path.join(
    prefix,
    process.platform === "win32" ? "codex-omni.cmd" : "bin/codex-omni"
  );
  if (!existsSync(binPath)) {
    throw new Error(`installed binary missing: ${binPath}`);
  }

  const pkgRoot = path.join(
    prefix,
    process.platform === "win32" ? "node_modules" : "lib/node_modules",
    "@kaibush/codex-omni"
  );
  const missingDeps = [];
  for (const dep of Object.keys(packedManifest.dependencies ?? {})) {
    const depPkgJson = path.join(pkgRoot, "node_modules", dep, "package.json");
    if (!existsSync(depPkgJson)) {
      missingDeps.push(dep);
    }
  }
  if (missingDeps.length) {
    throw new Error(
      `global npm install left missing dependencies inside ${pkgRoot}/node_modules: ${missingDeps.join(", ")}`
    );
  }

  const reportedVersion = execFileSync(binPath, ["--version"], { encoding: "utf8" }).trim();
  if (reportedVersion !== version) {
    throw new Error(`expected --version ${version}, got ${reportedVersion}`);
  }
  console.log(`Verified codex-omni --version => ${reportedVersion}`);

  const port = await getFreePort();
  const dbPath = path.join(dataDir, "codex-omni.db");
  child = spawn(binPath, ["start", "--host", "127.0.0.1", "--port", String(port), "--data", dbPath], {
    cwd: tmpRoot,
    env: cliEnv,
    stdio: ["ignore", "pipe", "pipe"]
  });
  let logs = "";
  child.stdout.on("data", (chunk) => {
    logs += chunk.toString();
  });
  child.stderr.on("data", (chunk) => {
    logs += chunk.toString();
  });

  const healthUrl = `http://127.0.0.1:${port}/api/health`;
  let healthy = false;
  for (let i = 0; i < 60; i += 1) {
    if (child.exitCode !== null) {
      throw new Error(`codex-omni exited early (${child.exitCode}):\n${logs}`);
    }
    try {
      const res = await fetch(healthUrl);
      if (res.ok) {
        const body = await res.json();
        if (body?.ok === true) {
          healthy = true;
          break;
        }
      }
    } catch {
      // Wait for startup.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  if (!healthy) {
    throw new Error(`codex-omni did not become healthy on ${healthUrl}:\n${logs}`);
  }

  const indexRes = await fetch(`http://127.0.0.1:${port}/`);
  const indexHtml = await indexRes.text();
  if (!indexRes.ok || !indexHtml.toLowerCase().includes("<!doctype html")) {
    throw new Error(`expected frontend HTML at /, got status ${indexRes.status}`);
  }

  console.log(
    `Verified global npm install: ${Object.keys(packedManifest.dependencies ?? {}).length} deps present, /api/health ok, / serves frontend HTML.`
  );
  await verifyRemoteNode(binPath, new URL(healthUrl).origin);
} finally {
  await stopProcess(child);
  await rm(tmpRoot, { recursive: true, force: true });
}
