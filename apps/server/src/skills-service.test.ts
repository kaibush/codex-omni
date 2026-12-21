import { lstat, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Store } from "@codex-omni/db";
import { parseSkillFrontmatter } from "./skills-mcp.js";
import { SkillsService } from "./skills-service.js";

const cleanups: string[] = [];

afterEach(async () => {
  vi.unstubAllEnvs();
  for (const dir of cleanups.splice(0)) {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
});

async function makeTempDir(prefix: string) {
  const dir = await mkdtemp(path.join(os.tmpdir(), prefix));
  cleanups.push(dir);
  return dir;
}

describe("SkillsService unified loading & projection", () => {
  it("parses YAML frontmatter including multiline description and client compatibility", () => {
    const fm = parseSkillFrontmatter(`---
name: Deploy Helper
description: >
  Helps deploy services safely
  with preflight checks.
clients:
  - claude-code
---

# Deploy Helper
`);
    expect(fm.name).toBe("Deploy Helper");
    expect(fm.description).toBe("Helps deploy services safely with preflight checks.");
    expect(fm.clientCompat).toBe("claude-code");
  });

  it("projects managed & host skills to both client homes without touching .system and supports project precedence", async () => {
    vi.stubEnv("CODEX_OMNI_CODEX_HOME", "");
    vi.stubEnv("CODEX_OMNI_CLAUDE_HOME", "");
    const root = await makeTempDir("omni-skills-service-");
    const dbPath = path.join(root, "omni.db");
    const runtimeRoot = path.join(root, "runtime");
    const hostHome = path.join(root, "host-home");
    const projectRoot = path.join(root, "project-a");

    await mkdir(path.join(hostHome, ".agents", "skills", "shared-host"), { recursive: true });
    await writeFile(
      path.join(hostHome, ".agents", "skills", "shared-host", "SKILL.md"),
      "---\nname: shared-host\ndescription: Host skill from ~/.agents\n---\n# Host\n"
    );
    await mkdir(path.join(runtimeRoot, "clients", "codex", "skills", ".system"), { recursive: true });
    await writeFile(
      path.join(runtimeRoot, "clients", "codex", "skills", ".system", "keep.txt"),
      "keep"
    );

    await mkdir(path.join(projectRoot, ".agents", "skills", "shared-host"), { recursive: true });
    await writeFile(
      path.join(projectRoot, ".agents", "skills", "shared-host", "SKILL.md"),
      "---\nname: shared-host\ndescription: Project override version\n---\n# Project override\n"
    );
    await mkdir(path.join(projectRoot, ".claude", "skills", "claude-only-proj"), {
      recursive: true
    });
    await writeFile(
      path.join(projectRoot, ".claude", "skills", "claude-only-proj", "SKILL.md"),
      "---\nname: claude-only-proj\ndescription: Project skill in .claude/skills\n---\n"
    );

    const store = new Store(dbPath);
    try {
      const service = new SkillsService(store, runtimeRoot, {
        managedRoot: path.join(root, "skills"),
        hostHome
      });

      const created = await service.createManagedSkill({
        slug: "global-review",
        name: "Global Review",
        description: "Managed global skill"
      });
      expect(created.entry.source).toBe("managed");
      expect(created.entry.effectiveEnabled).toBe(true);

      // Both client homes should receive projected symlinks for managed + host skills
      const codexLink = await lstat(
        path.join(runtimeRoot, "clients", "codex", "skills", "global-review")
      );
      const claudeLink = await lstat(
        path.join(runtimeRoot, "clients", "claude-code", "skills", "global-review")
      );
      expect(codexLink.isSymbolicLink()).toBe(true);
      expect(claudeLink.isSymbolicLink()).toBe(true);
      // .system must remain intact
      expect(
        await readFile(
          path.join(runtimeRoot, "clients", "codex", "skills", ".system", "keep.txt"),
          "utf8"
        )
      ).toBe("keep");

      // Project skill shadows host skill with same slug
      const catalog = await service.getCatalog({
        projectId: "proj-1",
        projectRoot,
        clientType: "claude-code"
      });
      const shadowed = catalog.skills.find((item) => item.slug === "shared-host");
      expect(shadowed?.source).toBe("project");
      expect(shadowed?.overrides).toContain("host");
      expect(shadowed?.description).toBe("Project override version");

      // Disabling global-review for proj-1 only filters runtime without deleting files
      await service.setBinding({
        scopeType: "project",
        scopeId: "proj-1",
        skillSlug: "global-review",
        mode: "disable"
      });

      // Claude runtime gets filtered enabledNames + virtual plugin dir bridging .agents/skills without polluting project
      const claudeRuntime = await service.resolveRuntimeSkills({
        projectId: "proj-1",
        projectRoot,
        clientType: "claude-code",
        message: "/shared-host please check"
      });
      expect(claudeRuntime.mode).toBe("filtered");
      expect(claudeRuntime.enabledNames).not.toContain("global-review");
      expect(claudeRuntime.enabledNames).toContain("omni-project:shared-host");
      expect(claudeRuntime.pluginDirs?.length).toBe(1);
      expect(claudeRuntime.invoked?.map((item) => item.name)).toEqual(["shared-host"]);
      // Plugin manifest exists inside runtime cache
      const pluginManifest = JSON.parse(
        await readFile(
          path.join(claudeRuntime.pluginDirs![0]!, ".claude-plugin", "plugin.json"),
          "utf8"
        )
      );
      expect(pluginManifest.name).toBe("omni-project");

      // Codex runtime gets disabledPaths + .claude/skills in extraRoots + invoked skill
      const codexRuntime = await service.resolveRuntimeSkills({
        projectId: "proj-1",
        projectRoot,
        clientType: "codex",
        message: "$claude-only-proj run check"
      });
      expect(codexRuntime.mode).toBe("filtered");
      expect(codexRuntime.disabledPaths?.some((p) => p.includes("global-review"))).toBe(true);
      expect(codexRuntime.extraRoots).toContain(path.join(projectRoot, ".claude", "skills"));
      expect(codexRuntime.invoked?.map((item) => item.name)).toEqual(["claude-only-proj"]);

      // Local import copies skill cleanly
      const externalDir = await makeTempDir("omni-skill-import-");
      await mkdir(path.join(externalDir, "imported-one"), { recursive: true });
      await writeFile(
        path.join(externalDir, "imported-one", "SKILL.md"),
        "---\nname: imported-one\ndescription: Imported from local folder\n---\n"
      );
      const importRes = await service.importLocalSkills({
        sourcePath: externalDir,
        mode: "copy"
      });
      expect(importRes.imported).toEqual(["imported-one"]);

      // Deleting managed skill cleans up symlinks
      await service.deleteManagedSkill("global-review");
      await expect(
        lstat(path.join(runtimeRoot, "clients", "codex", "skills", "global-review"))
      ).rejects.toThrow();
    } finally {
      store.db.close();
    }
  });
});
