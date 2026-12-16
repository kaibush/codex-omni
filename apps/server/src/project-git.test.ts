import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import {
  discoverGitRepositories,
  resolveGitRepository,
  applyGitHunk,
  checkoutGitBranch,
  createGitBranch,
  deleteGitBranch,
  discardGitFiles,
  firstNewLine,
  gitDiff,
  gitStatus,
  listGitBranches,
  listGitLog,
  parseDiffHunks,
  captureGitCheckpoint,
  gitBlame,
  listGitLogPage,
  parseGitBlame,
  restoreGitCheckpoint
} from "./project-git.js";

const execFileAsync = promisify(execFile);
const temps: string[] = [];

afterEach(async () => {
  await Promise.all(
    temps.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

async function git(cwd: string, args: string[]) {
  await execFileAsync("git", args, { cwd, encoding: "utf8" });
}

async function repo() {
  const root = await mkdtemp(path.join(os.tmpdir(), "codex-omni-git-"));
  temps.push(root);
  await git(root, ["init"]);
  await git(root, ["config", "user.email", "dev@example.com"]);
  await git(root, ["config", "user.name", "Dev"]);
  await mkdir(path.join(root, "src"));
  await writeFile(path.join(root, "src", "a.ts"), "one\ntwo\nthree\n");
  await git(root, ["add", "."]);
  await git(root, ["commit", "-m", "init"]);
  return root;
}

describe("project git helpers", () => {
  it("parses hunks and reports the first new line", () => {
    const diff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1,3 +1,4 @@",
      " one",
      "+added",
      " two",
      " three"
    ].join("\n");
    const hunks = parseDiffHunks(diff);
    expect(hunks).toHaveLength(1);
    expect(firstNewLine(hunks[0]!.header)).toBe(1);
    expect(hunks[0]!.lines).toContain("+added");
  });

  it("stages a single hunk and lists branches and history", async () => {
    const root = await repo();
    await writeFile(path.join(root, "src", "a.ts"), "one\nadded\ntwo\nthree\n");
    const status = await gitStatus(root);
    expect(status.isRepository).toBe(true);
    expect(status.files[0]).toMatchObject({ path: "src/a.ts", unstaged: true, staged: false });

    const diff = await gitDiff(root, "src/a.ts", false);
    expect(diff.hunks.length).toBeGreaterThan(0);
    await applyGitHunk({
      rootPath: root,
      relativePath: "src/a.ts",
      staged: false,
      hunkIndex: 0,
      action: "stage"
    });
    const staged = await gitStatus(root);
    expect(staged.files[0]?.staged).toBe(true);

    const initialBranch = status.branch ?? "master";
    await createGitBranch(root, "feature/test", false);
    const branches = await listGitBranches(root);
    expect(branches.some((branch) => branch.name === "feature/test")).toBe(true);
    await checkoutGitBranch(root, "feature/test");
    await checkoutGitBranch(root, initialBranch);
    await deleteGitBranch(root, "feature/test");
    expect((await listGitBranches(root)).some((branch) => branch.name === "feature/test")).toBe(
      false
    );

    const log = await listGitLog(root);
    expect(log[0]?.subject).toBe("init");
  });

  it("pages history and includes commits from other branches", async () => {
    const root = await repo();
    await writeFile(path.join(root, "src", "a.ts"), "one\nsecond\nthree\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "second"]);
    await writeFile(path.join(root, "src", "a.ts"), "one\nsecond\nthird\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "third"]);
    const branch = (await gitStatus(root)).branch ?? "master";
    await git(root, ["checkout", "-b", "feature/history"]);
    await writeFile(path.join(root, "src", "a.ts"), "side\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "side"]);
    await git(root, ["checkout", branch]);

    const page = await listGitLogPage(root, { limit: 1 });
    expect(page.commits.map((commit) => commit.subject)).toEqual(["third"]);
    expect(page.hasMore).toBe(true);
    const oldest = await listGitLogPage(root, { limit: 1, skip: 2 });
    expect(oldest.commits[0]?.subject).toBe("init");
    expect(oldest.hasMore).toBe(false);
    expect(
      (await listGitLogPage(root, { limit: 20 })).commits.some(
        (commit) => commit.subject === "side"
      )
    ).toBe(false);
    expect(
      (await listGitLogPage(root, { limit: 20, all: true })).commits.some(
        (commit) => commit.subject === "side"
      )
    ).toBe(true);
  });

  it("filters git log commits by hash prefix, author, subject and paginates matches", async () => {
    const root = await repo();
    await git(root, ["config", "user.name", "Alice"]);
    await writeFile(path.join(root, "src", "a.ts"), "v1\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "feat: 桌面模式第一版"]);

    await git(root, ["config", "user.name", "Bob"]);
    await writeFile(path.join(root, "src", "a.ts"), "v2\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "fix: 修复滚动"]);

    await git(root, ["config", "user.name", "Alice"]);
    await writeFile(path.join(root, "src", "a.ts"), "v3\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "feat: 桌面模式第二版"]);

    const all = await listGitLogPage(root, { limit: 10 });
    const target = all.commits.find((commit) => commit.subject === "fix: 修复滚动")!;
    expect(target).toBeTruthy();

    // Hash prefix match (case-insensitive)
    const byHash = await listGitLogPage(root, { q: target.shortHash.slice(0, 5).toUpperCase() });
    expect(byHash.commits.map((commit) => commit.hash)).toContain(target.hash);

    // Author match (case-insensitive)
    const byAuthor = await listGitLogPage(root, { q: "alice" });
    expect(byAuthor.commits.map((commit) => commit.subject)).toEqual([
      "feat: 桌面模式第二版",
      "feat: 桌面模式第一版"
    ]);
    expect(byAuthor.hasMore).toBe(false);

    // Subject match + pagination
    const page1 = await listGitLogPage(root, { q: "  桌面模式 ", limit: 1, skip: 0 });
    expect(page1.commits.map((commit) => commit.subject)).toEqual(["feat: 桌面模式第二版"]);
    expect(page1.hasMore).toBe(true);

    const page2 = await listGitLogPage(root, { q: "桌面模式", limit: 1, skip: 1 });
    expect(page2.commits.map((commit) => commit.subject)).toEqual(["feat: 桌面模式第一版"]);
    expect(page2.hasMore).toBe(false);

    // Non-flag injection safety: query starting with "--" does not get interpreted as git CLI option
    const safeDash = await listGitLogPage(root, { q: "--version" });
    expect(safeDash).toEqual({ commits: [], hasMore: false });
  });

  it("blames committed lines and marks buffer edits as uncommitted", async () => {
    const root = await repo();
    const blame = await gitBlame(root, "src/a.ts");
    expect(blame.available).toBe(true);
    expect(blame.lines).toHaveLength(3);
    expect(blame.lines.every((line) => line.committed && line.summary === "init")).toBe(true);

    const edited = await gitBlame(root, "src/a.ts", "one\ncustom\nthree\n");
    expect(edited.lines[1]?.committed).toBe(false);
    expect(edited.lines[0]?.summary).toBe("init");
    expect(await gitBlame(root, "src/missing.ts")).toMatchObject({
      available: false,
      lines: []
    });
  });

  it("returns a commit file patch instead of the working tree", async () => {
    const root = await repo();
    await writeFile(path.join(root, "src", "a.ts"), "one\nadded\ntwo\nthree\n");
    await git(root, ["add", "."]);
    await git(root, ["commit", "-m", "second"]);
    await writeFile(path.join(root, "src", "a.ts"), "working tree\n");
    const log = await listGitLog(root);
    const second = log[0];
    expect(second?.subject).toBe("second");
    const diff = await gitDiff(root, "src/a.ts", false, { commit: second!.hash });
    expect(diff.diff).toContain("+added");
    expect(diff.diff).not.toContain("working tree");
  });

  it("discards unstaged tracked changes", async () => {
    const root = await repo();
    await writeFile(path.join(root, "src", "a.ts"), "changed\n");
    await discardGitFiles(root, ["src/a.ts"]);
    const status = await gitStatus(root);
    expect(status.files).toEqual([]);
  });
});

describe("git blame porcelain", () => {
  it("keeps commit metadata for abbreviated follow-up lines", () => {
    const hash = "a".repeat(40);
    const stdout = [
      `${hash} 1 1 2`,
      "author Ada",
      "author-time 1700000000",
      "summary init",
      "filename src/a.ts",
      "\tone",
      `${hash} 2 2`,
      "\ttwo",
      `${"0".repeat(40)} 3 3 1`,
      "author Not Committed Yet",
      "author-time 1700001000",
      "summary local",
      "filename src/a.ts",
      "\tthree"
    ].join("\n");
    const lines = parseGitBlame(stdout);
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatchObject({ author: "Ada", summary: "init", committed: true });
    expect(lines[2]?.committed).toBe(false);
  });
});

describe("git checkpoints", () => {
  it("captures and restores a working tree checkpoint", async () => {
    const root = await repo();
    await writeFile(path.join(root, "src", "a.ts"), "one\nchanged\nthree\n");
    await writeFile(path.join(root, "src", "new.ts"), "created\n");
    const snapshot = await captureGitCheckpoint(root);
    expect(snapshot.isRepository).toBe(true);
    expect(snapshot.files.join(" ")).toContain("src/a.ts");
    expect(snapshot.patch).toContain("changed");
    await writeFile(path.join(root, "src", "a.ts"), "one\nlater\nthree\n");
    await restoreGitCheckpoint(root, snapshot);
    const restored = await readFile(path.join(root, "src", "a.ts"), "utf8");
    expect(restored).toContain("changed");
  });
});

describe("project Git repository selection", () => {
  it("discovers independent, nested and ignored repositories without following symlinks", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "codex-omni-repositories-"));
    temps.push(root);
    const first = path.join(root, "apps", "first");
    const nested = path.join(first, "nested");
    const ignored = path.join(root, ".reference", "other");
    const dependency = path.join(root, "node_modules", "dependency");
    for (const directory of [first, nested, ignored, dependency]) {
      await mkdir(directory, { recursive: true });
      await git(directory, ["init"]);
    }
    const outside = await repo();
    await symlink(outside, path.join(root, "linked"));
    const result = await discoverGitRepositories(root);
    expect(result.truncated).toBe(false);
    expect(result.repositories.map((item) => item.relativePath).sort()).toEqual([
      ".reference/other",
      "apps/first",
      "apps/first/nested"
    ]);
    await writeFile(path.join(first, "first.txt"), "first");
    await writeFile(path.join(ignored, "other.txt"), "other");
    const selected = await resolveGitRepository(root, "apps/first");
    expect(selected).toBe(first);
    expect((await gitStatus(selected)).files.map((file) => file.path)).toContain("first.txt");
    expect(
      (await gitStatus(await resolveGitRepository(root, ignored))).files.map((file) => file.path)
    ).toEqual(["other.txt"]);
    await expect(resolveGitRepository(root, outside)).rejects.toMatchObject({ statusCode: 403 });
    await expect(resolveGitRepository(root, "linked")).rejects.toMatchObject({ statusCode: 403 });
    await mkdir(path.join(first, "src"));
    await expect(resolveGitRepository(root, "apps/first/src")).rejects.toMatchObject({
      statusCode: 400
    });
  });

  it("recognizes a parent repository and worktrees with a .git file", async () => {
    const root = await repo();
    const workspace = path.join(root, "workspace");
    await mkdir(workspace);
    const worktree = path.join(workspace, "worktree");
    await git(root, ["worktree", "add", "-b", "workspace-test", worktree]);
    const result = await discoverGitRepositories(workspace);
    expect(result.repositories.map((item) => item.path)).toEqual([root, worktree]);
    expect(await resolveGitRepository(workspace, root)).toBe(root);
    expect(await resolveGitRepository(workspace, "worktree")).toBe(worktree);
    const blame = await gitBlame(workspace, "worktree/src/a.ts");
    expect(blame.available).toBe(true);
    expect(blame.path).toBe("worktree/src/a.ts");
    expect(blame.lines).toHaveLength(3);
  });
});
