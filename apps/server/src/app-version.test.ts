import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { currentAppVersion, normalizeVersion, resolveAppVersion } from "./app-version.js";

const serverPkg = JSON.parse(
  readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../package.json"), "utf8")
) as { version: string };

describe("normalizeVersion", () => {
  it("keeps empty and dev values, otherwise adds a v prefix", () => {
    expect(normalizeVersion("")).toBe("");
    expect(normalizeVersion("   ")).toBe("");
    expect(normalizeVersion("dev")).toBe("dev");
    expect(normalizeVersion("DEV")).toBe("dev");
    expect(normalizeVersion("0.1.0")).toBe("v0.1.0");
    expect(normalizeVersion("v1.2.3")).toBe("v1.2.3");
    expect(normalizeVersion("V1.2.3")).toBe("V1.2.3");
  });
});

describe("resolveAppVersion", () => {
  it("prefers CODEX_OMNI_VERSION over package.json", () => {
    expect(resolveAppVersion({ CODEX_OMNI_VERSION: " v2.5.0-hotfix.1 " })).toBe("v2.5.0-hotfix.1");
    expect(resolveAppVersion({})).toBe(serverPkg.version);
  });
});

describe("currentAppVersion", () => {
  it("normalizes the resolved version", () => {
    expect(currentAppVersion({ CODEX_OMNI_VERSION: "0.1.0" })).toBe("v0.1.0");
    expect(currentAppVersion({ CODEX_OMNI_VERSION: "v2.5.0-hotfix.1" })).toBe("v2.5.0-hotfix.1");
    expect(currentAppVersion({})).toBe(normalizeVersion(serverPkg.version));
  });
});
