import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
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
} finally {
  if (child && child.exitCode === null) {
    child.kill("SIGTERM");
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (child.exitCode === null) child.kill("SIGKILL");
  }
  await rm(tmpRoot, { recursive: true, force: true });
}
