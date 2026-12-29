import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, lstat, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import type { ManagedSkillRow, Store } from "@codex-omni/db";
import { skillSlugSchema } from "@codex-omni/protocol";
import { readSkillMetadata } from "./skills-mcp.js";

const execFileAsync = promisify(execFile);

export function sanitizeSlug(raw: string) {
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, "")
    .slice(0, 80);
  if (cleaned && skillSlugSchema.safeParse(cleaned).success) return cleaned;
  return `skill-${createHash("sha1").update(raw).digest("hex").slice(0, 8)}`;
}

// Compare repository identities without persisting a second URL or exposing credentials.
export function repositoryKey(repoUrl: string) {
  const url = URL.parse(repoUrl.trim().replace(/^git@([^:]+):/, "ssh://git@$1/"));
  if (!url) return repoUrl.trim();
  const name = url.pathname.replace(/\/+$/, "").replace(/\.git$/i, "");
  return url.host + (url.hostname === "github.com" ? name.toLowerCase() : name);
}

export function gitRootSlug(repoUrl: string, name?: string) {
  const fallback = path.posix.basename(repositoryKey(repoUrl));
  return sanitizeSlug(name && /[a-z0-9]/i.test(name) ? name : fallback);
}

export async function gitRevision(root: string) {
  const args = ["-C", root, "rev-parse"];
  const { stdout } = await execFileAsync("git", [...args, "HEAD", "--abbrev-ref", "HEAD"]);
  const [commit, branch] = stdout.trim().split(/\r?\n/);
  if (!commit || !/^[0-9a-f]{40,64}$/.test(commit)) throw new Error("无法读取 Git 提交");
  return { commit, branch: branch && branch !== "HEAD" ? branch : null };
}

// Old root imports copied the entire clone, naming it after mkdtemp. Only migrate
// that specific layout. An ordinary subdirectory of a multi-skill repo has no .git.
export async function migrateLegacyGitSkills(store: Store, root: string) {
  const groups = new Map<string, ManagedSkillRow[]>();
  for (const row of store.listManagedSkills()) {
    if (
      row.origin !== "git" ||
      row.sourcePath ||
      !row.repoUrl ||
      !/^codex-omni-skill-git-[a-z0-9]{6}$/.test(row.slug)
    )
      continue;
    const dir = path.join(root, row.slug);
    if (
      !(await lstat(dir).catch(() => null))?.isDirectory() ||
      !(await lstat(path.join(dir, ".git")).catch(() => null))?.isDirectory() ||
      !(await lstat(path.join(dir, "SKILL.md")).catch(() => null))?.isFile()
    )
      continue;
    const key = repositoryKey(row.repoUrl);
    const rows = groups.get(key) ?? [];
    rows.push(row);
    groups.set(key, rows);
  }

  for (const [key, rows] of groups) {
    // Toggling a switch also updates updatedAt. createdAt tracks the actual import.
    rows.sort((a, b) => b.createdAt - a.createdAt);
    const winner = rows[0]!;
    const source = path.join(root, winner.slug);
    const { frontmatter } = await readSkillMetadata(path.join(source, "SKILL.md"));
    let slug = gitRootSlug(winner.repoUrl!, frontmatter.name);
    const taken = async (id: string) =>
      store.getManagedSkill(id) || (await lstat(path.join(root, id)).catch(() => null));
    if (await taken(slug)) {
      const suffix = createHash("sha256").update(key).digest("hex").slice(0, 8);
      slug = `${slug.slice(0, 71)}-${suffix}`;
      if (await taken(slug)) continue;
    }
    const revision = await gitRevision(source).catch(() => null);
    const moves: [string, string][] = [];
    try {
      if (rows.length > 1) {
        const backups = path.join(root, ".omni-git-backups");
        await mkdir(backups, { recursive: true, mode: 0o700 });
        const backup = await mkdtemp(path.join(backups, slug + "-"));
        const bindings = store
          .listSkillBindings()
          .filter((b) => rows.some((r) => r.slug === b.skillSlug));
        await writeFile(
          path.join(backup, "migration.json"),
          JSON.stringify(
            {
              slug,
              imports: rows.map(({ slug, createdAt, enabledGlobal, clientCompat }) => ({
                slug,
                createdAt,
                enabledGlobal,
                clientCompat
              })),
              bindings
            },
            null,
            2
          )
        );
        for (const old of rows.slice(1)) {
          const from = path.join(root, old.slug);
          const to = path.join(backup, old.slug);
          await rename(from, to);
          moves.push([from, to]);
        }
      }
      const target = path.join(root, slug);
      await rename(source, target);
      moves.push([source, target]);
      store.migrateGitSkill(
        rows.map((row) => row.slug),
        slug,
        revision?.branch ?? null,
        revision?.commit ?? null
      );
    } catch (error) {
      for (const [from, to] of moves.reverse()) await rename(to, from);
      throw error;
    }
  }
}

// Finish copying before swapping an installed skill. Keep the previous directory
// available for rollback until the database write has succeeded.
export async function installGitSkill(
  source: string,
  target: string,
  exists: boolean,
  save: () => void
) {
  const staging = await mkdtemp(path.join(path.dirname(target), ".omni-import-"));
  const next = path.join(staging, "next");
  const previous = path.join(staging, "previous");
  let movedPrevious = false;
  let installed = false;
  try {
    await cp(source, next, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (file) => path.basename(file) !== ".git"
    });
    if (exists) {
      await rename(target, previous);
      movedPrevious = true;
    }
    await rename(next, target);
    installed = true;
    save();
    movedPrevious = false;
  } catch (error) {
    if (installed) await rename(target, next);
    if (movedPrevious) await rename(previous, target);
    movedPrevious = false;
    throw error;
  } finally {
    // A failed rollback must leave the previous directory recoverable.
    if (!movedPrevious) await rm(staging, { recursive: true, force: true }).catch(() => {});
  }
}
