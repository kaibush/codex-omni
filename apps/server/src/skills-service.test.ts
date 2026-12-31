import { lstat, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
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
  it("projects nested skills under their declared names and follows the package binding", async () => {
    vi.stubEnv("CODEX_OMNI_CODEX_HOME", "");
    vi.stubEnv("CODEX_OMNI_CLAUDE_HOME", "");
    const root = await makeTempDir("omni-nested-skills-");
    const projectRoot = path.join(root, "project");
    const parent = path.join(projectRoot, ".agents", "skills", "taste-skill");
    const original = path.join(root, "original");
    await mkdir(original);
    await mkdir(path.dirname(parent), { recursive: true });
    await symlink(original, parent, "dir");
    const child = path.join(parent, "subskills", "workspace", "SKILL.md");
    const name = "taste-style-workspace";
    const content = `---\nname: ${name}\ndescription: Style a workspace\n---\n`;
    await mkdir(path.dirname(child), { recursive: true });
    await writeFile(child, content);
    await writeFile(path.join(parent, "SKILL.md"), "---\nname: design-taste\ndescription: Design\n---\n");
    const store = new Store(":memory:");
    try {
      const service = new SkillsService(store, path.join(root, "runtime"), { hostHome: path.join(root, "host") });
      const codex = { projectId: "project", projectRoot, clientType: "codex" } as const;
      const claude = { ...codex, clientType: "claude-code" } as const;
      expect((await service.getCatalog(codex)).skills).toHaveLength(1);
      const catalog = await service.getCatalog({ ...claude, includeNested: true });
      expect(catalog.skills[1]).toMatchObject({
        slug: name, parentSlug: "taste-skill", path: child, commandName: `omni-project:${name}`, editable: false
      });
      const runtime = await service.resolveRuntimeSkills({ ...codex, message: `$design-taste $${name}` });
      expect(runtime.invoked).toEqual([
        { name: "design-taste", path: await realpath(path.join(original, "SKILL.md")) },
        { name, path: await realpath(child) }
      ]);
      expect(runtime.implicitSkillContext).toContain(name);
      const plugin = await service.resolveRuntimeSkills(claude);
      const pluginFile = path.join(plugin.pluginDirs![0]!, "skills", name, "SKILL.md");
      expect(await readFile(pluginFile, "utf8")).toBe(content);
      await service.updateSettings({ crossClientProjectSkills: false });
      expect((await service.resolveRuntimeSkills(claude)).pluginDirs).toBeUndefined();
      await service.updateSettings({ crossClientProjectSkills: true });
      await service.setBinding({ scopeType: "project", scopeId: "project", skillSlug: "taste-skill", mode: "disable" });
      const disabled = await service.resolveRuntimeSkills({ ...codex, message: `$${name}` });
      expect(disabled.disabledPaths).toContain(child);
      expect(disabled.invoked).toBeUndefined();
      expect(disabled.implicitSkillContext).toBeUndefined();
      expect((await service.resolveRuntimeSkills(claude)).pluginDirs).toBeUndefined();
    } finally {
      store.db.close();
    }
  });

  it("discovers command tables and client-local skills while respecting invocation policies", async () => {
    vi.stubEnv("CODEX_OMNI_CODEX_HOME", "");
    vi.stubEnv("CODEX_OMNI_CLAUDE_HOME", "");
    const root = await makeTempDir("omni-skill-commands-");
    const runtimeRoot = path.join(root, "runtime");
    const projectRoot = path.join(root, "project");
    const projectSkill = path.join(projectRoot, ".agents", "skills", "design");
    const systemSkill = path.join(runtimeRoot, "clients", "codex", "skills", ".system", "manual");
    await mkdir(projectSkill, { recursive: true });
    await mkdir(path.join(systemSkill, "agents"), { recursive: true });
    await writeFile(path.join(systemSkill, "SKILL.md"), "---\nname: manual\ndescription: Manual only\n---\n");
    await writeFile(path.join(systemSkill, "agents", "openai.yaml"), "policy:\n  allow_implicit_invocation: false\n");
    await writeFile(path.join(projectSkill, "SKILL.md"), [
      "---", "name: design", "description: Improve UI", "---",
      "## Commands", "", "| Command | Playbook |", "|---|---|",
      "| `audit` | [Review accessibility](reference/audit.md) |",
      "| `/polish` | Final pass |", "| `../ignore` | Ignore |",
      "## Other", "| `ignored` | Not a command |"
    ].join("\r\n"));
    const store = new Store(":memory:");
    try {
      const service = new SkillsService(store, runtimeRoot, { hostHome: path.join(root, "host") });
      const options = { projectId: "project", projectRoot, clientType: "codex" } as const;
      const catalog = await service.getCatalog(options);
      expect(catalog.skills.map((item) => item.slug)).toEqual(["design", "manual"]);
      expect(catalog.skills[0]?.commands).toEqual([
        { name: "audit", description: "Review accessibility" },
        { name: "polish", description: "Final pass" }
      ]);
      const claude = await service.getCatalog({ ...options, clientType: "claude-code" });
      expect(claude.skills).toMatchObject([{ commandName: "omni-project:design" }]);
      const config = await service.resolveRuntimeSkills({ ...options, message: "$design audit app" });
      expect(config.invoked).toEqual([{ name: "design", path: path.join(projectSkill, "SKILL.md") }]);
      expect(config.implicitSkillContext).toContain("Improve UI");
      expect(config.implicitSkillContext).not.toContain("Manual only");
      await service.setBinding({ scopeType: "project", scopeId: "project", skillSlug: "design", mode: "disable" });
      const disabled = await service.resolveRuntimeSkills({ ...options, message: "$design audit" });
      expect(disabled.invoked).toBeUndefined();
      expect(disabled.implicitSkillContext).toBeUndefined();
    } finally {
      store.db.close();
    }
  });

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
