import { execFileSync } from "node:child_process";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Store } from "@codex-omni/db";
import { importGitSkillsInputSchema } from "@codex-omni/protocol";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { gitRootSlug, repositoryKey } from "./git-skills.js";
import { SkillsService } from "./skills-service.js";

const repoUrl = "https://example.invalid/skill-project";
const context = { projectId: "demo", clientType: "codex" as const };
let root: string;
let repo: string;
let store: Store;
let service: SkillsService;

function git(...args: string[]) {
  return execFileSync(
    "git",
    ["-C", repo, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", ...args],
    { encoding: "utf8" }
  ).trim();
}

async function skill(dir: string, name: string, version: string) {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${version}\n---\n`);
}

function commit() {
  git("add", ".");
  git("commit", "-qm", "fixture");
  return git("rev-parse", "HEAD");
}

function makeService() {
  return new SkillsService(store, path.join(root, "runtime"), {
    hostHome: path.join(root, "host")
  });
}

beforeEach(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "omni-git-skill-test-"));
  repo = path.join(root, "repo");
  await mkdir(repo);
  vi.stubEnv("CODEX_OMNI_CODEX_HOME", "");
  vi.stubEnv("CODEX_OMNI_CLAUDE_HOME", "");
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  vi.stubEnv("GIT_CONFIG_GLOBAL", path.join(root, "empty-config"));
  vi.stubEnv("GIT_ALLOW_PROTOCOL", "file");
  vi.stubEnv("GIT_CONFIG_COUNT", "1");
  vi.stubEnv("GIT_CONFIG_KEY_0", `url.${pathToFileURL(repo).href}.insteadOf`);
  vi.stubEnv("GIT_CONFIG_VALUE_0", repoUrl);
  git("init", "-q", "-b", "main");
  store = new Store(path.join(root, "test.db"));
  service = makeService();
});

afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  store.db.close();
  await rm(root, { recursive: true, force: true });
});

describe("Git skill identity", () => {
  it("selects canonical hidden paths, keeps support files and preserves existing enablement", async () => {
    const canonical = path.join(repo, ".agents", "skills", "design");
    await skill(canonical, "design", "canonical");
    await skill(path.join(repo, ".claude", "skills", "design"), "design", "duplicate");
    await skill(path.join(repo, "skills", "unrelated"), "unrelated", "unrelated");
    await mkdir(path.join(canonical, "scripts"));
    await mkdir(path.join(canonical, "references"));
    await writeFile(path.join(canonical, "scripts", "search.py"), "print('local data')");
    await writeFile(path.join(canonical, "references", "rules.md"), "Local rules");
    commit();
    const input = { repoUrl, sourcePaths: [".agents/skills/design"], enabledGlobal: false };
    expect(await service.importGitSkills(input)).toMatchObject({
      imported: ["design"],
      skipped: [],
      conflicts: [],
      totalFound: 1
    });
    expect(store.listManagedSkills()).toMatchObject([
      { slug: "design", sourcePath: ".agents/skills/design", enabledGlobal: 0 }
    ]);
    const detail = await service.getSkillDetail("design");
    expect(detail?.entry).toMatchObject({ description: "canonical", globalEnabled: false });
    expect(detail?.files).toEqual(
      expect.arrayContaining(["scripts/search.py", "references/rules.md"])
    );
    const catalog = await service.getCatalog();
    for (const home of Object.values(catalog.clientHomes)) {
      expect(await realpath(path.join(home, "skills", "design"))).toBe(
        path.join(service.managedRoot, "design")
      );
    }
    await service.setBinding({
      scopeType: "global",
      scopeId: "global",
      skillSlug: "design",
      mode: "enable"
    });
    await writeFile(path.join(service.managedRoot, "design", "SKILL.md"), "# Local edit");
    expect((await service.importGitSkills(input)).skipped).toEqual(["design"]);
    expect((await service.getSkillDetail("design"))?.content).toBe("# Local edit");
    await service.importGitSkills({ ...input, overwrite: true });
    expect((await service.getSkillDetail("design"))?.entry.globalEnabled).toBe(true);
    expect((await service.updateGitSkill("design")).skipped).toEqual(["design"]);
    await service.deleteManagedSkill("design");
    expect(store.listManagedSkills()).toEqual([]);
    expect(store.listSkillBindings()).toEqual([]);
    for (const home of Object.values(catalog.clientHomes)) {
      await expect(lstat(path.join(home, "skills", "design"))).rejects.toMatchObject({
        code: "ENOENT"
      });
    }
  });

  it("fails before installing anything if a requested path is missing", async () => {
    await skill(path.join(repo, "skills", "one"), "one", "v1");
    commit();
    await expect(
      service.importGitSkills({
        repoUrl,
        sourcePaths: ["skills/one", "skills/missing"]
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      message: expect.stringContaining("skills/missing")
    });
    expect(store.listManagedSkills()).toEqual([]);
  });

  it("rejects escaping and empty path selections but accepts a repository root skill", () => {
    for (const sourcePath of [
      "../outside",
      "/absolute",
      "skills/../outside",
      "C:\\skills",
      "skills//one",
      ""
    ]) {
      expect(
        importGitSkillsInputSchema.safeParse({ repoUrl, sourcePaths: [sourcePath] }).success
      ).toBe(false);
    }
    expect(importGitSkillsInputSchema.safeParse({ repoUrl, sourcePaths: [] }).success).toBe(false);
    expect(importGitSkillsInputSchema.safeParse({ repoUrl, sourcePaths: ["."] }).success).toBe(
      true
    );
  });

  it("uses a stable repository fallback and treats GitHub HTTPS and SSH as the same source", () => {
    const url = "git@github.com:Example/Skill-Project.git";
    expect(repositoryKey(url)).toBe(repositoryKey("https://github.com/example/skill-project/"));
    expect(gitRootSlug(url)).toBe("skill-project");
    expect(gitRootSlug(url, "中文")).toBe("skill-project");
    expect(gitRootSlug(url, "Web Design")).toBe("web-design");
  });

  it("keeps one root skill across concurrent imports, overwrite and branch updates", async () => {
    await skill(repo, "creative-web-craft", "v1");
    const initial = commit();
    const [first, second] = await Promise.all([
      service.importGitSkills({ repoUrl, clientCompat: "codex" }),
      service.importGitSkills({ repoUrl })
    ]);
    const slug = "creative-web-craft";
    expect(first.imported).toEqual([slug]);
    expect(second.skipped).toEqual([slug]);
    const dir = path.join(service.managedRoot, slug);
    await expect(lstat(path.join(dir, ".git"))).rejects.toMatchObject({ code: "ENOENT" });
    expect((await service.getSkillDetail(slug))?.entry.git).toEqual({
      branch: "main",
      commit: initial
    });
    await service.setBinding({
      scopeType: "global",
      scopeId: "global",
      skillSlug: slug,
      mode: "disable"
    });
    await service.setBinding({
      scopeType: "project",
      scopeId: "demo",
      skillSlug: slug,
      mode: "enable"
    });
    await skill(repo, "new-name", "v2");
    const next = commit();
    expect(
      (await service.importGitSkills({ repoUrl, overwrite: true, clientCompat: "all" })).imported
    ).toEqual([slug]);
    expect(store.listManagedSkills()).toMatchObject([
      { slug, sourcePath: ".", gitCommit: next, clientCompat: "codex", enabledGlobal: 0 }
    ]);
    expect((await service.getSkillDetail(slug, context))?.entry).toMatchObject({
      description: "v2",
      effectiveEnabled: true
    });
    expect((await service.updateGitSkill(slug)).skipped).toEqual([slug]);
    await skill(repo, slug, "v3");
    const latest = commit();
    expect((await service.updateGitSkill(slug)).imported).toEqual([slug]);
    const catalog = await service.getCatalog(context);
    expect(catalog.skills).toMatchObject([
      { slug, description: "v3", git: { branch: "main", commit: latest } }
    ]);
    expect(await readdir(service.managedRoot)).toEqual([slug]);
    expect(await realpath(path.join(catalog.clientHomes.codex, "skills", slug))).toBe(dir);
  });

  it("updates only the selected path in a multi-skill repository and refuses unrelated replacements", async () => {
    const first = path.join(repo, "skills", "one");
    const other = path.join(repo, "skills", "two");
    await skill(first, "two", "v1");
    await skill(other, "two", "v1");
    await skill(path.join(repo, "blocked"), "blocked", "other");
    commit();
    await service.createManagedSkill({ slug: "blocked", content: "# Local" });
    const res = await service.importGitSkills({ repoUrl, overwrite: true });
    expect(res.conflicts).toEqual(["blocked"]);
    expect((await service.getSkillDetail("blocked"))?.content).toBe("# Local");
    expect(res.imported.sort()).toEqual(["one", "two"]);
    await skill(first, "two", "v2");
    await skill(other, "two", "v2");
    await skill(path.join(repo, "additional", "one"), "one", "unrelated");
    commit();
    await service.updateGitSkill("one");
    expect((await service.getSkillDetail("one"))?.entry.description).toBe("v2");
    expect((await service.getSkillDetail("two"))?.entry.description).toBe("v1");
    const runtime = await service.resolveRuntimeSkills({
      ...context,
      projectRoot: root,
      message: "$two"
    });
    expect(runtime.invoked?.map((entry) => entry.name)).toEqual(["two"]);
    await rm(first, { recursive: true });
    commit();
    await expect(service.updateGitSkill("one")).rejects.toMatchObject({ statusCode: 409 });
    expect((await service.getSkillDetail("one"))?.entry.description).toBe("v2");
  });

  it("retries a failed migration without losing the old directories or bindings", async () => {
    await skill(repo, "demo", "v1");
    commit();
    const slugs = ["codex-omni-skill-git-111111", "codex-omni-skill-git-222222"];
    for (const slug of slugs) {
      await cp(repo, path.join(service.managedRoot, slug), { recursive: true });
      store.upsertManagedSkill({ slug, origin: "git", repoUrl });
    }
    store.setSkillBinding("project", "other", slugs[0]!, "disable");
    vi.spyOn(store, "migrateGitSkill").mockImplementationOnce(() => {
      throw new Error("migration failed");
    });
    await expect(service.syncClientProjections()).rejects.toThrow("migration failed");
    expect(await readdir(service.managedRoot)).toEqual(expect.arrayContaining(slugs));
    expect(store.listManagedSkills().map((row) => row.slug)).toEqual(slugs);
    expect(store.listSkillBindings()[0]?.skillSlug).toBe(slugs[0]);
    await service.syncClientProjections();
    expect(store.listManagedSkills().map((row) => row.slug)).toEqual(["demo"]);
    expect(store.listSkillBindings()[0]?.skillSlug).toBe("demo");
  });

  it("restores the old files if the metadata write fails and permits retry", async () => {
    await skill(repo, "demo", "v1");
    const old = commit();
    await service.importGitSkills({ repoUrl });
    await skill(repo, "demo", "v2");
    commit();
    vi.spyOn(store, "upsertManagedSkill").mockImplementationOnce(() => {
      throw new Error("save error");
    });
    await expect(service.updateGitSkill("demo")).rejects.toThrow("save error");
    expect((await service.getSkillDetail("demo"))?.entry).toMatchObject({
      description: "v1",
      git: { commit: old }
    });
    await service.updateGitSkill("demo");
    expect((await service.getSkillDetail("demo"))?.entry.description).toBe("v2");
  });

  it("archives legacy root clones and rewrites bindings and both manifests once, offline", async () => {
    const slugs = [
      "codex-omni-skill-git-zzzzzz",
      "codex-omni-skill-git-aaaaaa",
      "codex-omni-skill-git-mmmmmm"
    ];
    let latest = "";
    for (const [i, slug] of slugs.entries()) {
      await skill(repo, "creative-web-craft", "v" + i);
      latest = commit();
      await cp(repo, path.join(service.managedRoot, slug), { recursive: true });
      store.upsertManagedSkill({
        slug,
        origin: "git",
        repoUrl: i === 0 ? repoUrl + ".git" : repoUrl
      });
      store.db.prepare("UPDATE managed_skills SET created_at=? WHERE slug=?").run(i + 1, slug);
    }
    store.setSkillBinding("project", "other", slugs[0]!, "disable");
    store.setSkillBinding("client", "codex", slugs[1]!, "disable");
    store.setSkillBinding("client", "codex", slugs[2]!, "enable");
    store.upsertManagedSkill({ slug: slugs[0]!, enabledGlobal: false });
    const clients = ["codex", "claude-code"].map((client) =>
      path.join(root, "runtime", "clients", client, "skills")
    );
    for (const dir of clients) {
      await mkdir(dir, { recursive: true });
      for (const slug of slugs)
        await symlink(path.join(service.managedRoot, slug), path.join(dir, slug), "dir");
      await writeFile(
        path.join(dir, ".omni-managed.json"),
        JSON.stringify({ version: 1, entries: slugs })
      );
    }
    const name = "creative-web-craft";
    await Promise.all([service.syncClientProjections(), service.getCatalog()]);
    expect(store.listManagedSkills()).toMatchObject([
      { slug: name, enabledGlobal: 1, gitCommit: latest, gitBranch: "main" }
    ]);
    expect(store.listSkillBindings()).toMatchObject([
      { skillSlug: name, scopeType: "client", mode: "enable" },
      { skillSlug: name, scopeType: "project", mode: "disable" }
    ]);
    expect((await service.getSkillDetail(name))?.entry.description).toBe("v2");
    const archive = path.join(service.managedRoot, ".omni-git-backups");
    const [backup] = await readdir(archive);
    expect(await readdir(path.join(archive, backup!))).toEqual(
      expect.arrayContaining(slugs.slice(0, 2))
    );
    for (const dir of clients) {
      expect((await readdir(dir)).sort()).toEqual([".omni-managed.json", name]);
      expect(
        JSON.parse(await readFile(path.join(dir, ".omni-managed.json"), "utf8")).entries
      ).toEqual([name]);
    }
    const restarted = makeService();
    expect((await restarted.importGitSkills({ repoUrl })).skipped).toEqual([name]);
    const rt = await restarted.resolveRuntimeSkills({
      ...context,
      projectRoot: root,
      message: "$creative-web-craft /creative-web-craft"
    });
    expect(rt.invoked?.map((item) => item.name)).toEqual([name]);
    expect(await readdir(archive)).toEqual([backup]);
  });
});
