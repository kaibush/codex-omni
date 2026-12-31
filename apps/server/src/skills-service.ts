import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rm,
  stat,
  symlink,
  writeFile
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { ManagedSkillRow, Store } from "@codex-omni/db";
import {
  importGitSkillsInputSchema,
  skillSlugSchema,
  type ClientType,
  type CreateSkillInput,
  type ImportGitSkillsInput,
  type RuntimeSkillsConfig,
  type SkillBindingMode,
  type SkillCatalogEntry,
  type SkillClientCompat,
  type SkillScopeType,
  type SkillsSettings,
  type SkillSource,
  type UpdateSkillInput
} from "@codex-omni/protocol";
import { clientRuntimeHome, ensureClientHome } from "./client-home.js";
import {
  gitRevision,
  gitRootSlug,
  installGitSkill,
  migrateLegacyGitSkills,
  repositoryKey,
  sanitizeSlug
} from "./git-skills.js";
import { parseSkillFrontmatter, readSkillMetadata, type ParsedSkillFrontmatter } from "./skills-mcp.js";

const execFileAsync = promisify(execFile);

const MANAGED_MANIFEST_FILE = ".omni-managed.json";
const PROJECT_PLUGIN_NAME = "omni-project";

type GitImportInput = ImportGitSkillsInput;

type DiscoveredSkill = {
  slug: string;
  name: string;
  description: string;
  commands: NonNullable<SkillCatalogEntry["commands"]>;
  userInvocable: boolean;
  allowImplicitInvocation: boolean;
  source: SkillSource;
  sourceDetail: string;
  origin: string;
  clientCompat: SkillClientCompat;
  path: string;
  dirPath: string;
  relativePath: string;
  editable: boolean;
  hasScripts: boolean;
  hasReferences: boolean;
  hasAssets: boolean;
  updatedAt: number | null;
};

type HostRootDescriptor = {
  label: string;
  path: string;
  exists: boolean;
  skillCount: number;
  kind: "host" | "custom";
};

export type SkillsCatalogResponse = {
  skills: SkillCatalogEntry[];
  settings: SkillsSettings;
  managedRoot: string;
  hostRoots: HostRootDescriptor[];
  clientHomes: Record<ClientType, string>;
  summary: {
    total: number;
    enabled: number;
    managed: number;
    host: number;
    project: number;
  };
};

export type SkillDetailResponse = {
  entry: SkillCatalogEntry;
  content: string;
  files: string[];
};

function defaultHostRoots(hostHome: string) {
  return [
    { label: "~/.agents/skills", path: path.join(hostHome, ".agents", "skills") },
    { label: "~/.codex/skills", path: path.join(hostHome, ".codex", "skills") },
    { label: "~/.claude/skills", path: path.join(hostHome, ".claude", "skills") }
  ];
}

function supportedClientsFor(compat: SkillClientCompat): ClientType[] {
  if (compat === "codex") return ["codex"];
  if (compat === "claude-code") return ["claude-code"];
  return ["codex", "claude-code"];
}

function isCompatibleWithClient(compat: SkillClientCompat, client?: ClientType) {
  if (!client || compat === "all") return true;
  return compat === client;
}

async function pathExists(target: string) {
  try {
    await stat(target);
    return true;
  } catch {
    return false;
  }
}

async function dirHasSubdir(dir: string, name: string) {
  try {
    return (await stat(path.join(dir, name))).isDirectory();
  } catch {
    return false;
  }
}

async function listSkillFiles(root: string, prefix = "", depth = 0, out: string[] = []) {
  if (depth > 3 || out.length >= 120) return out;
  const entries = await readdir(root, { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    if (out.length >= 120) break;
    if (entry.name === ".git" || entry.name === "node_modules") continue;
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      await listSkillFiles(path.join(root, entry.name), rel, depth + 1, out);
    } else {
      out.push(rel);
    }
  }
  return out;
}

async function invocationPolicy(dir: string, frontmatter: ParsedSkillFrontmatter) {
  const config = await readFile(path.join(dir, "agents", "openai.yaml"), "utf8").catch(() => "");
  return {
    userInvocable: frontmatter.raw["user-invocable"]?.toLowerCase() !== "false",
    allowImplicitInvocation:
      frontmatter.raw["disable-model-invocation"]?.toLowerCase() !== "true" &&
      !/^\s*allow_implicit_invocation\s*:\s*["']?false\b/im.test(config)
  };
}

// A nested SKILL.md belongs to its installed package. Keep the binding, import and
// uninstall surface on the parent, and expose children only in the invocation catalog.
async function nestedSkills(parent: SkillCatalogEntry, client: ClientType) {
  const children: SkillCatalogEntry[] = [];
  const directories = [{ dir: parent.dirPath, depth: 0 }];
  for (const { dir, depth } of directories) {
    const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
    if (depth < 5) {
      for (const entry of entries) {
        if (directories.length >= 256) break;
        if (!entry.isDirectory() || entry.name.startsWith(".") || entry.name === "node_modules") continue;
        directories.push({ dir: path.join(dir, entry.name), depth: depth + 1 });
      }
    }
    if (!depth || !entries.some((entry) => entry.isFile() && entry.name === "SKILL.md")) continue;
    const file = path.join(dir, "SKILL.md");
    const meta = await readSkillMetadata(file);
    const declared = skillSlugSchema.safeParse(meta.frontmatter.name);
    const parsed = declared.success ? declared : skillSlugSchema.safeParse(path.basename(dir));
    if (!parsed.success) continue;
    const slug = parsed.data;
    const policy = await invocationPolicy(dir, meta.frontmatter);
    const compat = meta.frontmatter.clientCompat ?? parent.clientCompat;
    children.push({
      ...parent,
      id: `${parent.id}:${slug}`,
      parentSlug: parent.slug,
      slug,
      name: slug,
      description: meta.description,
      commands: meta.commands,
      ...(client === "claude-code" ? { commandName: `${PROJECT_PLUGIN_NAME}:${slug}` } : {}),
      path: file,
      dirPath: dir,
      relativePath: path.posix.join(
        path.posix.dirname(parent.relativePath),
        path.relative(parent.dirPath, file).split(path.sep).join("/")
      ),
      editable: false,
      clientCompat: compat,
      supportedClients: supportedClientsFor(compat),
      effectiveEnabled: parent.effectiveEnabled && isCompatibleWithClient(compat, client),
      userInvocable: parent.userInvocable !== false && policy.userInvocable,
      allowImplicitInvocation: policy.allowImplicitInvocation && parent.allowImplicitInvocation !== false
    });
  }
  return children;
}

async function scanSkillsDirectory(
  directory: string,
  options: {
    source: SkillSource;
    sourceDetail: string;
    origin: string;
    editable: boolean;
    relativePrefix: string;
    defaultCompat?: SkillClientCompat;
    managedBySlug?: Map<string, ManagedSkillRow>;
    exclude?: Set<string>;
  }
): Promise<DiscoveredSkill[]> {
  let entries: string[] = [];
  try {
    entries = await readdir(directory);
  } catch {
    return [];
  }
  const found: DiscoveredSkill[] = [];
  for (const name of entries) {
    if (name.startsWith(".") || options.exclude?.has(name)) continue;
    const skillDir = path.join(directory, name);
    let dirInfo;
    try {
      dirInfo = await stat(skillDir);
    } catch {
      continue;
    }
    if (!dirInfo.isDirectory()) continue;
    const skillFile = path.join(skillDir, "SKILL.md");
    let fileInfo;
    try {
      fileInfo = await stat(skillFile);
      if (!fileInfo.isFile()) continue;
    } catch {
      continue;
    }
    const meta = await readSkillMetadata(skillFile);
    const managed = options.managedBySlug?.get(name);
    const compat: SkillClientCompat =
      managed?.clientCompat ?? meta.frontmatter.clientCompat ?? options.defaultCompat ?? "all";
    const [hasScripts, hasReferences, hasAssets, policy] = await Promise.all([
      dirHasSubdir(skillDir, "scripts"),
      dirHasSubdir(skillDir, "references"),
      dirHasSubdir(skillDir, "assets"),
      invocationPolicy(skillDir, meta.frontmatter)
    ]);
    found.push({
      slug: name,
      name: meta.frontmatter.name?.trim() || name,
      description: meta.description,
      commands: meta.commands,
      ...policy,
      source: options.source,
      sourceDetail: options.sourceDetail,
      origin: managed?.origin ?? options.origin,
      clientCompat: compat,
      path: skillFile,
      dirPath: skillDir,
      relativePath: path.posix.join(options.relativePrefix, name, "SKILL.md"),
      editable: options.editable,
      hasScripts,
      hasReferences,
      hasAssets,
      updatedAt: Math.round(fileInfo.mtimeMs)
    });
  }
  return found.sort((left, right) => left.slug.localeCompare(right.slug));
}

async function findSkillDirsRecursive(root: string, maxDepth = 4, repoUrl?: string) {
  const results: Array<{ slug: string; dirPath: string }> = [];
  const seen = new Set<string>();
  const walk = async (current: string, depth: number) => {
    if (depth > maxDepth || results.length >= 200) return;
    const skillFile = path.join(current, "SKILL.md");
    if (
      repoUrl ? (await lstat(skillFile).catch(() => null))?.isFile() : await pathExists(skillFile)
    ) {
      const slug =
        repoUrl && depth === 0
          ? gitRootSlug(repoUrl, (await readSkillMetadata(skillFile)).frontmatter.name)
          : sanitizeSlug(path.basename(current));
      if (repoUrl || !seen.has(slug)) {
        seen.add(slug);
        results.push({ slug, dirPath: current });
      }
      return;
    }
    const entries = await readdir(current, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (
        entry.name === ".git" ||
        entry.name === "node_modules" ||
        entry.name === ".system" ||
        entry.name.startsWith(".omni-")
      )
        continue;
      if (!entry.isDirectory() && (repoUrl || !entry.isSymbolicLink())) continue;
      const target = path.join(current, entry.name);
      const info = await stat(target).catch(() => null);
      if (!info?.isDirectory()) continue;
      await walk(target, depth + 1);
    }
  };
  await walk(root, 0);
  return results;
}

async function createDirectoryLink(target: string, linkPath: string) {
  const type = process.platform === "win32" ? "junction" : "dir";
  await symlink(target, linkPath, type);
}

async function readManagedManifest(skillsDir: string): Promise<string[]> {
  try {
    const raw = await readFile(path.join(skillsDir, MANAGED_MANIFEST_FILE), "utf8");
    const parsed = JSON.parse(raw) as { entries?: unknown };
    return Array.isArray(parsed.entries)
      ? parsed.entries.filter((item): item is string => typeof item === "string")
      : [];
  } catch {
    return [];
  }
}

async function writeManagedManifest(skillsDir: string, entries: string[]) {
  await writeFile(
    path.join(skillsDir, MANAGED_MANIFEST_FILE),
    JSON.stringify({ version: 1, entries: [...new Set(entries)].sort() }, null, 2),
    "utf8"
  );
}

function buildStarterSkillMarkdown(input: { slug: string; name?: string; description?: string }) {
  const name = input.name?.trim() || input.slug;
  const description =
    input.description?.trim() || `当用户需要执行 ${name} 相关任务时使用此技能。`;
  return `---
name: ${input.slug}
description: ${description}
---

# ${name}

在此编写清晰的触发场景、执行步骤与注意事项。

## 执行步骤
1. 先了解当前上下文与目标文件。
2. 按照规范执行具体操作。
3. 输出简洁的结果与验证信息。
`;
}

export class SkillsService {
  readonly managedRoot: string;
  readonly pluginCacheRoot: string;
  private readonly hostHome: string;
  private migration: Promise<void> | undefined;
  private pendingGitImport = Promise.resolve();
  private pendingProjection = Promise.resolve();

  private ensureGitMigration() {
    return (this.migration ??= migrateLegacyGitSkills(this.store, this.managedRoot).catch(
      (error) => {
        this.migration = undefined;
        throw error;
      }
    ));
  }

  constructor(
    private readonly store: Store,
    private readonly runtimeRoot: string,
    options: { managedRoot?: string; hostHome?: string } = {}
  ) {
    this.managedRoot = path.resolve(options.managedRoot ?? path.join(path.dirname(runtimeRoot), "skills"));
    this.pluginCacheRoot = path.resolve(runtimeRoot, "cache", "project-skill-plugins");
    this.hostHome = path.resolve(options.hostHome ?? os.homedir());
  }

  getSettings(): SkillsSettings {
    return this.store.getSkillsSettings();
  }

  async updateSettings(patch: {
    hostSyncEnabled?: boolean | undefined;
    crossClientProjectSkills?: boolean | undefined;
    customRoots?: string[] | undefined;
  }): Promise<SkillsSettings> {
    const next = this.store.updateSkillsSettings({
      ...(patch.hostSyncEnabled !== undefined ? { hostSyncEnabled: patch.hostSyncEnabled } : {}),
      ...(patch.crossClientProjectSkills !== undefined
        ? { crossClientProjectSkills: patch.crossClientProjectSkills }
        : {}),
      ...(patch.customRoots !== undefined ? { customRoots: patch.customRoots } : {})
    });
    await this.syncClientProjections();
    return next;
  }

  private async discoverHostSkills(settings: SkillsSettings) {
    const hostDescriptors: HostRootDescriptor[] = [];
    const discoveredBySlug = new Map<string, DiscoveredSkill>();
    const clientHomes = new Set([
      path.resolve(clientRuntimeHome("codex", this.runtimeRoot)),
      path.resolve(clientRuntimeHome("claude-code", this.runtimeRoot))
    ]);

    const candidates: Array<{ label: string; path: string; kind: "host" | "custom" }> = [
      ...defaultHostRoots(this.hostHome).map((item) => ({ ...item, kind: "host" as const })),
      ...settings.customRoots.map((customPath) => ({
        label: customPath,
        path: path.resolve(customPath),
        kind: "custom" as const
      }))
    ];

    const seenRealDirs = new Set<string>();
    for (const candidate of candidates) {
      const resolved = path.resolve(candidate.path);
      // Avoid feedback loop if CODEX_OMNI_*_HOME is pointed directly at ~/.codex or ~/.claude
      if ([...clientHomes].some((home) => path.join(home, "skills") === resolved)) {
        hostDescriptors.push({
          label: candidate.label,
          path: resolved,
          exists: await pathExists(resolved),
          skillCount: 0,
          kind: candidate.kind
        });
        continue;
      }
      const exists = await pathExists(resolved);
      if (!exists) {
        hostDescriptors.push({
          label: candidate.label,
          path: resolved,
          exists: false,
          skillCount: 0,
          kind: candidate.kind
        });
        continue;
      }
      const real = await realpath(resolved).catch(() => resolved);
      const scanned = await scanSkillsDirectory(resolved, {
        source: "host",
        sourceDetail: candidate.label,
        origin: candidate.kind === "custom" ? "custom-root" : "host-link",
        editable: false,
        relativePrefix: candidate.label
      });
      hostDescriptors.push({
        label: candidate.label,
        path: resolved,
        exists: true,
        skillCount: scanned.length,
        kind: candidate.kind
      });
      if (!settings.hostSyncEnabled && candidate.kind === "host") continue;
      if (seenRealDirs.has(real)) continue;
      seenRealDirs.add(real);
      for (const skill of scanned) {
        if (!discoveredBySlug.has(skill.slug)) {
          discoveredBySlug.set(skill.slug, skill);
        }
      }
    }

    return { hostDescriptors, hostSkills: [...discoveredBySlug.values()] };
  }

  private async discoverManagedSkills() {
    await this.ensureGitMigration();
    await mkdir(this.managedRoot, { recursive: true, mode: 0o700 }).catch(() => {});
    const rows = this.store.listManagedSkills();
    const managedBySlug = new Map(rows.map((row) => [row.slug, row]));
    const scanned = await scanSkillsDirectory(this.managedRoot, {
      source: "managed",
      sourceDetail: "Omni 全局库",
      origin: "managed",
      editable: true,
      relativePrefix: "skills",
      managedBySlug
    });
    return { scanned, managedBySlug };
  }

  private async discoverClientSkills(client: ClientType) {
    const root = path.join(clientRuntimeHome(client, this.runtimeRoot), "skills");
    // Projected symlinks are already represented by the managed or host layer.
    const projected = new Set(await readManagedManifest(root));
    const scan = (directory: string, exclude: Set<string>) => scanSkillsDirectory(directory, {
      source: "host",
      sourceDetail: directory,
      origin: "client",
      editable: false,
      relativePrefix: path.relative(path.dirname(root), directory),
      defaultCompat: client,
      exclude
    });
    const installed = await scan(root, projected);
    if (client === "claude-code") return installed;
    return [...(await scan(path.join(root, ".system"), new Set())), ...installed];
  }

  private async discoverProjectSkills(projectRoot: string, client?: ClientType) {
    const dirs =
      client === "claude-code"
        ? [".claude/skills", ".agents/skills", ".codex/skills"]
        : [".codex/skills", ".agents/skills", ".claude/skills"];
    const bySlug = new Map<string, DiscoveredSkill>();
    for (const relDir of dirs) {
      const scanned = await scanSkillsDirectory(path.join(projectRoot, relDir), {
        source: "project",
        sourceDetail: relDir,
        origin: `project:${relDir}`,
        editable: true,
        relativePrefix: relDir
      });
      for (const skill of scanned) {
        if (!bySlug.has(skill.slug)) bySlug.set(skill.slug, skill);
      }
    }
    return [...bySlug.values()];
  }

  private resolveBindingsMap() {
    const all = this.store.listSkillBindings();
    const lookup = new Map<string, SkillBindingMode>();
    for (const row of all) {
      lookup.set(`${row.scopeType}:${row.scopeId}:${row.skillSlug}`, row.mode);
    }
    return lookup;
  }

  private evaluateEnabled(
    slug: string,
    managedRow: ManagedSkillRow | undefined,
    bindings: Map<string, SkillBindingMode>,
    context: { clientType?: ClientType; projectId?: string; providerId?: string }
  ) {
    let enabled = managedRow ? Boolean(managedRow.enabledGlobal) : true;
    const globalMode = bindings.get(`global:global:${slug}`);
    if (globalMode === "enable") enabled = true;
    else if (globalMode === "disable") enabled = false;

    const scopes: Array<[SkillScopeType, string | undefined]> = [
      ["client", context.clientType],
      ["project", context.projectId],
      ["provider", context.providerId]
    ];
    for (const [scopeType, scopeId] of scopes) {
      if (!scopeId) continue;
      const mode = bindings.get(`${scopeType}:${scopeId}:${slug}`);
      if (mode === "enable") enabled = true;
      else if (mode === "disable") enabled = false;
    }
    return enabled;
  }

  syncClientProjections() {
    const result = this.pendingProjection.then(() => this.projectClients());
    this.pendingProjection = result.catch(() => {});
    return result;
  }

  private async projectClients() {
    const settings = this.getSettings();
    const [{ scanned: managedSkills }, { hostSkills }] = await Promise.all([
      this.discoverManagedSkills(),
      this.discoverHostSkills(settings)
    ]);

    // Managed skills override host skills on same slug.
    const combined = new Map<string, DiscoveredSkill>();
    for (const skill of hostSkills) combined.set(skill.slug, skill);
    for (const skill of managedSkills) combined.set(skill.slug, skill);

    for (const client of ["codex", "claude-code"] as const) {
      const home = await ensureClientHome(client, this.runtimeRoot);
      const skillsDir = path.join(home, "skills");
      await mkdir(skillsDir, { recursive: true, mode: 0o700 });

      const previouslyManaged = new Set(await readManagedManifest(skillsDir));
      const desired = new Map<string, string>();
      for (const skill of combined.values()) {
        if (!isCompatibleWithClient(skill.clientCompat, client)) continue;
        desired.set(skill.slug, skill.dirPath);
      }

      // Remove stale omni-managed symlinks only.
      for (const oldSlug of previouslyManaged) {
        if (desired.has(oldSlug)) continue;
        const linkPath = path.join(skillsDir, oldSlug);
        const info = await lstat(linkPath).catch(() => null);
        if (info?.isSymbolicLink()) {
          await rm(linkPath, { force: true }).catch(() => {});
        }
      }

      const activeManaged: string[] = [];
      for (const [slug, targetDir] of desired) {
        const linkPath = path.join(skillsDir, slug);
        const existing = await lstat(linkPath).catch(() => null);
        if (existing) {
          if (existing.isSymbolicLink()) {
            const currentTarget = await readlink(linkPath).catch(() => "");
            const resolvedCurrent = path.resolve(skillsDir, currentTarget);
            if (resolvedCurrent === path.resolve(targetDir)) {
              activeManaged.push(slug);
              continue;
            }
            await rm(linkPath, { force: true });
          } else {
            // Respect user-placed real directories inside client home; don't overwrite them.
            continue;
          }
        }
        try {
          await createDirectoryLink(targetDir, linkPath);
          activeManaged.push(slug);
        } catch {
          // Ignore symlink failure on restricted filesystems.
        }
      }
      await writeManagedManifest(skillsDir, activeManaged);
    }
  }

  /**
   * Builds a lightweight local Claude plugin in runtime cache so project skills in
   * `.agents/skills` or `.codex/skills` are natively loaded by Claude Code without
   * writing any files inside the user's project repository.
   */
  private async ensureClaudeProjectSkillPlugin(
    projectRoot: string,
    skills: SkillCatalogEntry[]
  ): Promise<{ pluginDir: string; pluginSlugs: Set<string> } | null> {
    const bridged = skills.filter((skill) => skill.commandName === `${PROJECT_PLUGIN_NAME}:${skill.slug}`);
    if (!bridged.length) return null;
    // Two providers can run concurrently with different bindings in the same project.
    const desired = new Map(bridged.map((skill) => [skill.slug, skill.dirPath]));
    const hash = createHash("sha256")
      .update(JSON.stringify([path.resolve(projectRoot), ...desired]))
      .digest("hex")
      .slice(0, 16);
    const pluginDir = path.join(this.pluginCacheRoot, hash);
    const manifestDir = path.join(pluginDir, ".claude-plugin");
    const skillsDir = path.join(pluginDir, "skills");
    await mkdir(manifestDir, { recursive: true, mode: 0o700 });
    await mkdir(skillsDir, { recursive: true, mode: 0o700 });

    await writeFile(
      path.join(manifestDir, "plugin.json"),
      JSON.stringify(
        {
          name: PROJECT_PLUGIN_NAME,
          version: "1.0.0",
          description: "Codex Omni bridged project skills (.agents/skills & .codex/skills)"
        },
        null,
        2
      ),
      "utf8"
    );

    const pluginSlugs = new Set<string>();
    for (const [slug, targetDir] of desired) {
      const linkPath = path.join(skillsDir, slug);
      const info = await lstat(linkPath).catch(() => null);
      if (info) {
        if (info.isSymbolicLink()) {
          const current = path.resolve(skillsDir, await readlink(linkPath).catch(() => ""));
          if (current === path.resolve(targetDir)) {
            pluginSlugs.add(slug);
            continue;
          }
        }
        await rm(linkPath, { recursive: true, force: true }).catch(() => {});
      }
      try {
        await createDirectoryLink(targetDir, linkPath);
        pluginSlugs.add(slug);
      } catch {
        // Another request can create the same link between lstat and symlink.
        const target = await readlink(linkPath).catch(() => undefined);
        if (target && path.resolve(skillsDir, target) === path.resolve(targetDir)) pluginSlugs.add(slug);
      }
    }
    if (!pluginSlugs.size) return null;
    return { pluginDir, pluginSlugs };
  }

  async getCatalog(options: {
    projectId?: string;
    projectRoot?: string;
    clientType?: ClientType;
    providerId?: string;
    scopeType?: SkillScopeType;
    scopeId?: string;
    includeNested?: boolean;
  } = {}): Promise<SkillsCatalogResponse> {
    const settings = this.getSettings();
    const [{ scanned: managedSkills, managedBySlug }, { hostDescriptors, hostSkills }] =
      await Promise.all([this.discoverManagedSkills(), this.discoverHostSkills(settings)]);
    const clientSkills = options.clientType ? await this.discoverClientSkills(options.clientType) : [];
    const projectSkills = options.projectRoot
      ? await this.discoverProjectSkills(options.projectRoot, options.clientType)
      : [];

    const bindings = this.resolveBindingsMap();
    const layers = new Map<string, { winner: DiscoveredSkill; overrides: SkillSource[] }>();

    const applyLayer = (items: DiscoveredSkill[]) => {
      for (const item of items) {
        const current = layers.get(item.slug);
        if (!current) {
          layers.set(item.slug, { winner: item, overrides: [] });
        } else {
          layers.set(item.slug, {
            winner: item,
            overrides: [...new Set([...current.overrides, current.winner.source])]
          });
        }
      }
    };

    // Precedence: project > managed > host
    applyLayer(clientSkills);
    applyLayer(hostSkills);
    applyLayer(managedSkills);
    applyLayer(projectSkills);

    const activeScopeType = options.scopeType ?? "global";
    const activeScopeId = options.scopeId ?? "global";

    const skills: SkillCatalogEntry[] = [];
    for (const { winner, overrides } of layers.values()) {
      const managedRow = managedBySlug.get(winner.slug);
      const compat = winner.clientCompat;
      const bridgedProject = winner.source === "project" && (
        options.clientType === "claude-code"
          ? winner.sourceDetail !== ".claude/skills"
          : options.clientType === "codex" && winner.sourceDetail === ".claude/skills"
      );
      const globalEnabled = this.evaluateEnabled(winner.slug, managedRow, bindings, {});
      const effectiveEnabled =
        (!bridgedProject || settings.crossClientProjectSkills) &&
        isCompatibleWithClient(compat, options.clientType) &&
        this.evaluateEnabled(winner.slug, managedRow, bindings, {
          ...(options.clientType ? { clientType: options.clientType } : {}),
          ...(options.projectId ? { projectId: options.projectId } : {}),
          ...(options.providerId ? { providerId: options.providerId } : {})
        });
      const scopeMode: SkillBindingMode =
        activeScopeType === "global"
          ? globalEnabled
            ? "enable"
            : "disable"
          : (bindings.get(`${activeScopeType}:${activeScopeId}:${winner.slug}`) ?? "inherit");

      skills.push({
        id: `${winner.source}:${winner.slug}`,
        slug: winner.slug,
        name: winner.name,
        description: winner.description,
        ...(winner.userInvocable ? {} : { userInvocable: false }),
        allowImplicitInvocation: winner.allowImplicitInvocation,
        ...(winner.commands.length ? { commands: winner.commands } : {}),
        ...(bridgedProject && options.clientType === "claude-code"
          ? { commandName: `${PROJECT_PLUGIN_NAME}:${winner.slug}` }
          : {}),
        source: winner.source,
        sourceDetail: winner.sourceDetail,
        origin: winner.origin,
        ...(winner.source === "managed" && managedRow?.origin === "git" && managedRow.gitCommit
          ? { git: { branch: managedRow.gitBranch, commit: managedRow.gitCommit } }
          : {}),
        clientCompat: compat,
        path: winner.path,
        dirPath: winner.dirPath,
        relativePath: winner.relativePath,
        editable: winner.editable,
        globalEnabled,
        effectiveEnabled,
        scopeMode,
        overrides,
        hasScripts: winner.hasScripts,
        hasReferences: winner.hasReferences,
        hasAssets: winner.hasAssets,
        supportedClients: supportedClientsFor(compat),
        updatedAt: winner.updatedAt
      });
    }

    skills.sort((left, right) => {
      const order = (source: SkillSource) => (source === "project" ? 0 : source === "managed" ? 1 : 2);
      return order(left.source) - order(right.source) || left.slug.localeCompare(right.slug);
    });

    if (options.includeNested && options.clientType) {
      const client = options.clientType;
      const seen = new Set(skills.map((skill) => skill.slug));
      const children = await Promise.all(skills.map((skill) => nestedSkills(skill, client)));
      for (const child of children.flat()) {
        if (seen.has(child.slug)) continue;
        seen.add(child.slug);
        skills.push(child);
      }
    }
    if (options.clientType === "codex") {
      // Codex invokes the declared name. Keep explicit directory slugs unambiguous.
      const slugs = new Set(skills.map((entry) => entry.slug));
      const names = new Map<string, number>();
      for (const { name } of skills) names.set(name, (names.get(name) ?? 0) + 1);
      for (const entry of skills) {
        const distinct = !slugs.has(entry.name) && names.get(entry.name) === 1;
        entry.commandName = distinct && skillSlugSchema.safeParse(entry.name).success
          ? entry.name
          : entry.slug;
      }
    }
    return {
      skills,
      settings,
      managedRoot: this.managedRoot,
      hostRoots: hostDescriptors,
      clientHomes: {
        codex: clientRuntimeHome("codex", this.runtimeRoot),
        "claude-code": clientRuntimeHome("claude-code", this.runtimeRoot)
      },
      summary: {
        total: skills.length,
        enabled: skills.filter((item) => item.effectiveEnabled).length,
        managed: skills.filter((item) => item.source === "managed").length,
        host: skills.filter((item) => item.source === "host").length,
        project: skills.filter((item) => item.source === "project").length
      }
    };
  }

  async resolveRuntimeSkills(options: {
    projectId: string;
    projectRoot: string;
    clientType: ClientType;
    providerId?: string;
    message?: string;
    invokedSkills?: string[];
  }): Promise<RuntimeSkillsConfig> {
    await this.syncClientProjections();
    const settings = this.getSettings();
    const catalog = await this.getCatalog({
      includeNested: true,
      projectId: options.projectId,
      projectRoot: options.projectRoot,
      clientType: options.clientType,
      ...(options.providerId ? { providerId: options.providerId } : {})
    });

    // Extract explicit $slug or /slug skill references from message + invokedSkills array
    const requestedSlugs = new Set<string>(
      (options.invokedSkills ?? []).map((item) => item.trim().replace(/^[$|/]/, "")).filter(Boolean)
    );
    if (options.message) {
      for (const match of options.message.matchAll(/(?:^|\s)[$/]([a-zA-Z0-9][a-zA-Z0-9._-]{0,79})(?=\s|$|[.,!?;:，。！？；：])/g)) {
        if (match[1]) requestedSlugs.add(match[1]);
      }
    }

    const enabledEntries = catalog.skills.filter((entry) => entry.effectiveEnabled);
    const disabledEntries = catalog.skills.filter((entry) => !entry.effectiveEnabled);
    // An explicit slug always wins (even if disabled). Only resolve an alias
    // when it identifies a single enabled skill, never submit multiple versions.
    const selected = new Set<SkillCatalogEntry>();
    for (const requested of requestedSlugs) {
      const exact = catalog.skills.find((entry) => entry.slug === requested);
      const matches = exact ? [exact] : enabledEntries.filter((entry) => entry.name === requested);
      if (matches.length === 1 && matches[0]?.effectiveEnabled && matches[0].userInvocable !== false) {
        selected.add(matches[0]);
      }
      if (selected.size === 16) break;
    }
    // App-server matches explicit skill inputs against canonical paths. An unmatched
    // symlink path also suppresses its fallback detection of the $name in the text.
    const invoked = await Promise.all(
      [...selected].map(async (entry) => ({
        name: options.clientType === "codex" ? entry.commandName ?? entry.slug : entry.slug,
        path: await realpath(entry.path).catch(() => entry.path)
      }))
    );

    if (options.clientType === "claude-code") {
      const bridged = await this.ensureClaudeProjectSkillPlugin(options.projectRoot, enabledEntries);
      const pluginDirs = bridged ? [bridged.pluginDir] : [];
      if (!disabledEntries.length) {
        return {
          mode: "all",
          ...(pluginDirs.length ? { pluginDirs } : {}),
          ...(invoked.length ? { invoked } : {})
        };
      }
      const enabledNames = enabledEntries.flatMap((entry) => {
        if (bridged?.pluginSlugs.has(entry.slug)) {
          return [`${PROJECT_PLUGIN_NAME}:${entry.slug}`, entry.slug];
        }
        return [entry.slug];
      });
      return {
        mode: "filtered",
        enabledNames: [...new Set(enabledNames)],
        ...(pluginDirs.length ? { pluginDirs } : {}),
        ...(invoked.length ? { invoked } : {})
      };
    }

    // Codex runtime
    const extraRoots: string[] = [];
    if (settings.crossClientProjectSkills) {
      const claudeProjectSkills = path.join(options.projectRoot, ".claude", "skills");
      if (await pathExists(claudeProjectSkills)) {
        extraRoots.push(claudeProjectSkills);
      }
    }
    const clientSkillsDir = path.join(clientRuntimeHome("codex", this.runtimeRoot), "skills");
    const disabledPaths: string[] = [];
    for (const entry of disabledEntries) {
      disabledPaths.push(entry.path);
      const canonical = await realpath(entry.path).catch(() => entry.path);
      if (canonical !== entry.path) disabledPaths.push(canonical);
      if (entry.source !== "project" && !entry.parentSlug) {
        const projectedFile = path.join(clientSkillsDir, entry.slug, "SKILL.md");
        if (projectedFile !== entry.path) disabledPaths.push(projectedFile);
      }
    }
    // The app-server's compact skill list can omit descriptions. Keep discovery metadata
    // bounded and separate from the user's message. The CLI loads the actual skill on demand.
    const hints: string[] = [];
    let remaining = 12000;
    for (const entry of enabledEntries) {
      if (!entry.allowImplicitInvocation || !entry.description) continue;
      const hint = JSON.stringify({
        skill: entry.commandName ?? entry.slug,
        description: entry.description,
        commands: entry.commands?.map((command) => command.name)
      });
      if (hint.length + 1 > remaining) continue;
      hints.push(hint);
      remaining -= hint.length + 1;
    }
    return {
      mode: disabledPaths.length ? "filtered" : "all",
      ...(hints.length ? { implicitSkillContext: hints.join("\n") } : {}),
      ...(disabledPaths.length ? { disabledPaths: [...new Set(disabledPaths)] } : {}),
      ...(extraRoots.length ? { extraRoots } : {}),
      ...(invoked.length ? { invoked } : {})
    };
  }

  async getSkillDetail(
    slug: string,
    options: { projectId?: string; projectRoot?: string; clientType?: ClientType; providerId?: string } = {}
  ): Promise<SkillDetailResponse | null> {
    const catalog = await this.getCatalog(options);
    const entry = catalog.skills.find((item) => item.slug === slug);
    if (!entry) return null;
    const [content, files] = await Promise.all([
      readFile(entry.path, "utf8").catch(() => ""),
      listSkillFiles(entry.dirPath)
    ]);
    return { entry, content, files };
  }

  async createManagedSkill(input: CreateSkillInput): Promise<SkillDetailResponse> {
    await this.ensureGitMigration();
    const slug = skillSlugSchema.parse(input.slug);
    await mkdir(this.managedRoot, { recursive: true, mode: 0o700 });
    const skillDir = path.join(this.managedRoot, slug);
    if (await pathExists(skillDir)) {
      throw Object.assign(new Error(`技能 ${slug} 已存在`), { statusCode: 409 });
    }
    await mkdir(skillDir, { recursive: true, mode: 0o700 });
    const content =
      input.content?.trim()
        ? input.content
        : buildStarterSkillMarkdown({
            slug,
            ...(input.name ? { name: input.name } : {}),
            ...(input.description ? { description: input.description } : {})
          });
    await writeFile(path.join(skillDir, "SKILL.md"), content, "utf8");
    const fm = parseSkillFrontmatter(content);
    this.store.upsertManagedSkill({
      slug,
      origin: "managed",
      clientCompat: input.clientCompat ?? fm.clientCompat ?? "all",
      enabledGlobal: input.enabledGlobal ?? true
    });
    await this.syncClientProjections();
    return (await this.getSkillDetail(slug))!;
  }

  async updateManagedSkill(slug: string, input: UpdateSkillInput): Promise<SkillDetailResponse> {
    await this.ensureGitMigration();
    const safeSlug = skillSlugSchema.parse(slug);
    const skillDir = path.join(this.managedRoot, safeSlug);
    const skillFile = path.join(skillDir, "SKILL.md");
    const existsInManaged = await pathExists(skillFile);

    if (input.content !== undefined) {
      if (!existsInManaged) {
        throw Object.assign(new Error("仅支持直接编辑 Omni 全局受管技能，请先导入或复制为受管技能"), {
          statusCode: 400
        });
      }
      await writeFile(skillFile, input.content, "utf8");
    }

    const existingRow = this.store.getManagedSkill(safeSlug);
    this.store.upsertManagedSkill({
      slug: safeSlug,
      origin: existingRow?.origin ?? (existsInManaged ? "managed" : "host-link"),
      ...(input.clientCompat !== undefined ? { clientCompat: input.clientCompat } : {}),
      ...(input.enabledGlobal !== undefined ? { enabledGlobal: input.enabledGlobal } : {})
    });
    if (input.enabledGlobal !== undefined) {
      this.store.setSkillBinding("global", "global", safeSlug, input.enabledGlobal ? "enable" : "disable");
    }
    await this.syncClientProjections();
    const detail = await this.getSkillDetail(safeSlug);
    if (!detail) throw Object.assign(new Error("Skill 不存在"), { statusCode: 404 });
    return detail;
  }

  async deleteManagedSkill(slug: string) {
    await this.ensureGitMigration();
    const safeSlug = skillSlugSchema.parse(slug);
    const skillDir = path.join(this.managedRoot, safeSlug);
    const info = await lstat(skillDir).catch(() => null);
    if (info) {
      await rm(skillDir, { recursive: true, force: true });
    }
    const deleted = this.store.deleteManagedSkill(safeSlug);
    await this.syncClientProjections();
    return { deleted: deleted || Boolean(info), slug: safeSlug };
  }

  async setBinding(input: {
    scopeType: SkillScopeType;
    scopeId: string;
    skillSlug: string;
    mode: SkillBindingMode;
  }) {
    await this.ensureGitMigration();
    const slug = skillSlugSchema.parse(input.skillSlug);
    if (input.scopeType === "global") {
      const enabled = input.mode !== "disable";
      this.store.setSkillBinding("global", "global", slug, enabled ? "enable" : "disable");
      const existing = this.store.getManagedSkill(slug);
      if (existing) {
        this.store.upsertManagedSkill({ slug, enabledGlobal: enabled });
      }
    } else {
      this.store.setSkillBinding(input.scopeType, input.scopeId, slug, input.mode);
    }
    return { ok: true };
  }

  async importLocalSkills(input: {
    sourcePath: string;
    mode?: "copy" | "link" | undefined;
    overwrite?: boolean | undefined;
    clientCompat?: SkillClientCompat | undefined;
  }) {
    await this.ensureGitMigration();
    const rawPath = input.sourcePath.trim();
    if (!rawPath) throw Object.assign(new Error("请输入本地路径"), { statusCode: 400 });
    const resolved = path.resolve(rawPath.replace(/^~(?=\/|$)/, this.hostHome));
    if (!(await pathExists(resolved))) {
      throw Object.assign(new Error(`路径不存在：${resolved}`), { statusCode: 404 });
    }
    const candidates = await findSkillDirsRecursive(resolved, 3);
    if (!candidates.length) {
      throw Object.assign(new Error("未在指定目录中找到包含 SKILL.md 的技能目录"), { statusCode: 400 });
    }
    await mkdir(this.managedRoot, { recursive: true, mode: 0o700 });
    const imported: string[] = [];
    const skipped: string[] = [];
    const mode = input.mode ?? "copy";

    for (const candidate of candidates) {
      const target = path.join(this.managedRoot, candidate.slug);
      const exists = await lstat(target).catch(() => null);
      if (exists) {
        if (!input.overwrite) {
          skipped.push(candidate.slug);
          continue;
        }
        await rm(target, { recursive: true, force: true });
      }
      if (mode === "link") {
        await createDirectoryLink(candidate.dirPath, target);
      } else {
        await cp(candidate.dirPath, target, { recursive: true, dereference: true });
      }
      const meta = await readSkillMetadata(path.join(target, "SKILL.md"));
      this.store.upsertManagedSkill({
        slug: candidate.slug,
        origin: mode === "link" ? "local-link" : "local-copy",
        sourcePath: candidate.dirPath,
        clientCompat: input.clientCompat ?? meta.frontmatter.clientCompat ?? "all",
        enabledGlobal: true
      });
      imported.push(candidate.slug);
    }

    await this.syncClientProjections();
    return { imported, skipped, totalFound: candidates.length };
  }

  importGitSkills(input: GitImportInput) {
    return this.queueGitImport(importGitSkillsInputSchema.parse(input));
  }

  async updateGitSkill(slug: string) {
    await this.ensureGitMigration();
    const row = this.store.getManagedSkill(skillSlugSchema.parse(slug));
    if (row?.origin !== "git" || !row.repoUrl || !row.sourcePath || !row.gitBranch) {
      throw Object.assign(new Error("未记录 Git 分支，请使用仓库地址重新导入"), {
        statusCode: 400
      });
    }
    return this.queueGitImport(
      { repoUrl: row.repoUrl, branch: row.gitBranch, sourcePaths: [row.sourcePath], overwrite: true },
      row
    );
  }

  private queueGitImport(input: GitImportInput, update?: ManagedSkillRow) {
    const result = this.pendingGitImport.then(() => this.runGitImport(input, update));
    this.pendingGitImport = result.then(
      () => {},
      () => {}
    );
    return result;
  }

  private async runGitImport(input: GitImportInput, update?: ManagedSkillRow) {
    await this.ensureGitMigration();
    const repoUrl = input.repoUrl.trim();
    if (!/^(https?:\/\/|git@|ssh:\/\/)/i.test(repoUrl)) {
      throw Object.assign(new Error("请输入有效的 Git 仓库地址（https:// 或 git@）"), { statusCode: 400 });
    }
    const tempDir = await mkdtemp(path.join(os.tmpdir(), "codex-omni-skill-git-"));
    try {
      const cloneArgs = ["clone", "--depth", "1"];
      const sparse = input.sourcePaths?.length && !input.sourcePaths.includes(".");
      if (sparse) cloneArgs.push("--filter=blob:none", "--sparse");
      if (input.branch?.trim()) cloneArgs.push("--branch", input.branch.trim());
      cloneArgs.push(repoUrl, tempDir);
      await execFileAsync("git", cloneArgs, {
        timeout: 90_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }
      }).catch(() => {
        // The raw git error can contain the saved repository credentials.
        throw new Error("克隆失败，请检查仓库地址、分支和访问权限");
      });
      if (sparse) {
        await execFileAsync(
          "git",
          ["-C", tempDir, "sparse-checkout", "set", "--", ...input.sourcePaths!],
          { timeout: 90_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }
        ).catch(() => {
          throw new Error("读取指定技能目录失败，请检查目录和访问权限");
        });
      }
      const { commit, branch } = await gitRevision(tempDir);
      const key = repositoryKey(repoUrl);
      const allCandidates = await findSkillDirsRecursive(tempDir, 4, repoUrl);
      const selectedPaths = input.sourcePaths ? new Set(input.sourcePaths) : undefined;
      const relativePath = (dir: string) =>
        path.relative(tempDir, dir).split(path.sep).join("/") || ".";
      if (selectedPaths) {
        const foundPaths = new Set(allCandidates.map((candidate) => relativePath(candidate.dirPath)));
        const missing = [...selectedPaths].filter((source) => !foundPaths.has(source));
        if (missing.length) {
          if (update) {
            throw Object.assign(new Error("原技能目录已从仓库移除，请检查仓库结构"), { statusCode: 409 });
          }
          throw Object.assign(new Error(`仓库中未找到指定技能目录：${missing.join("、")}`), {
            statusCode: 400
          });
        }
      }
      const candidates = selectedPaths
        ? allCandidates.filter((candidate) => selectedPaths.has(relativePath(candidate.dirPath)))
        : allCandidates;
      if (!candidates.length) {
        throw Object.assign(new Error("仓库中未找到包含 SKILL.md 的技能目录"), { statusCode: 400 });
      }
      await mkdir(this.managedRoot, { recursive: true, mode: 0o700 });
      const imported: string[] = [];
      const skipped: string[] = [];
      const conflicts: string[] = [];
      const sameRepo = this.store
        .listManagedSkills()
        .filter((row) => row.origin === "git" && row.repoUrl && repositoryKey(row.repoUrl) === key);
      for (const candidate of candidates) {
        const sourcePath =
          path.relative(tempDir, candidate.dirPath).split(path.sep).join("/") || ".";
        if (update && update.sourcePath !== sourcePath) continue;
        // Before v0.2.3, nested skills only recorded their directory basename.
        const legacy = this.store.getManagedSkill(candidate.slug);
        const existing =
          sameRepo.find((row) => row.sourcePath === sourcePath) ??
          (legacy?.origin === "git" &&
          legacy.repoUrl &&
          repositoryKey(legacy.repoUrl) === key &&
          !legacy.sourcePath &&
          sourcePath !== "."
            ? legacy
            : undefined);
        if (update && (existing?.slug !== update.slug || existing.gitBranch !== update.gitBranch)) {
          throw Object.assign(new Error("Git 技能来源已变更，请刷新后重试"), { statusCode: 409 });
        }
        const slug = existing?.slug ?? candidate.slug;
        const target = path.join(this.managedRoot, slug);
        const exists = Boolean(await lstat(target).catch(() => null));
        if (!existing && (exists || legacy)) {
          conflicts.push(slug);
          skipped.push(slug);
          continue;
        }
        if (exists && (!input.overwrite || (update && existing?.gitCommit === commit))) {
          skipped.push(slug);
          continue;
        }
        const meta = await readSkillMetadata(path.join(candidate.dirPath, "SKILL.md"));
        await installGitSkill(candidate.dirPath, target, exists, () => {
          this.store.upsertManagedSkill({
            slug,
            origin: "git",
            repoUrl,
            sourcePath,
            gitCommit: commit,
            gitBranch: input.branch?.trim() || branch,
            ...(!existing && input.enabledGlobal !== undefined
              ? { enabledGlobal: input.enabledGlobal }
              : {}),
            clientCompat:
              existing?.clientCompat ?? input.clientCompat ?? meta.frontmatter.clientCompat ?? "all"
          });
        });
        imported.push(slug);
      }
      if (update && !imported.length && !skipped.length) {
        throw Object.assign(new Error("原技能目录已从仓库移除，请检查仓库结构"), {
          statusCode: 409
        });
      }
      await this.syncClientProjections();
      return { imported, skipped, conflicts, commit, totalFound: update ? 1 : candidates.length };
    } catch (error) {
      if ((error as { statusCode?: number })?.statusCode) throw error;
      const msg = error instanceof Error ? error.message : String(error);
      throw Object.assign(new Error(`拉取 Git 技能失败：${msg}`), { statusCode: 400 });
    } finally {
      await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}
