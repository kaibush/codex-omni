import { createHash, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createPluginRuntime } from "./plugin-runtime.js";
import path from "node:path";

import { gunzipSync, gzipSync } from "node:zlib";
import {
  PLUGIN_ID_REGEX,
  validateOmniPluginManifest,
  type OmniPluginManifest,
  type OmniSettingField,
  type OmniThemeContribution
} from "@codex-omni/plugin-sdk";
import type { InstalledPluginRow, Store } from "@codex-omni/db";
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { z } from "zod";
import type { RealtimeHub } from "./realtime-hub.js";
import { parseByteRange } from "./wallpaper.js";

export const MAX_PLUGIN_ARCHIVE_BYTES = 48 * 1024 * 1024;
export const PLUGIN_KV_QUOTA_BYTES = 1024 * 1024; // 1 MB default per-plugin KV quota

export interface OmniPackageFileEntry {
  encoding: "utf8" | "base64";
  content: string;
}

export interface OmniPackageBundle {
  format: "omni-pkg-v1";
  manifest: OmniPluginManifest;
  files: Record<string, OmniPackageFileEntry>;
  sha256: string;
  builtAt: string;
}

export interface InstalledPluginDto {
  id: string;
  version: string;
  kind: string;
  manifest: OmniPluginManifest;
  enabled: boolean;
  sha256: string;
  source: string;
  registryUrl: string | null;
  settings: Record<string, unknown>;
  entryUrl: string | null;
  assetBaseUrl: string;
  installedAt: number;
  updatedAt: number;
}

export interface PluginHostOptions {
  store: Store;
  pluginsDir: string;
  auth: preHandlerHookHandler;
  realtimeHub: RealtimeHub;
  devToken?: string | undefined;
}

const SAFE_REL_PATH = /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*$/;
const SAFE_KV_KEY = /^[A-Za-z0-9_.:-]{1,128}$/;

const MIME_TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".gif": "image/gif",
  ".glsl": "text/plain; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".jpeg": "image/jpeg",
  ".jpg": "image/jpeg",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".wasm": "application/wasm",
  ".webm": "video/webm",
  ".webp": "image/webp",
  ".woff2": "font/woff2"
};

function httpError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode });
}

export function sanitizePackageRelativePath(relPath: string): string {
  const norm = relPath.replace(/\\/g, "/").replace(/^\/+/, "").trim();
  if (!norm || norm.includes("..") || norm.startsWith(".") || !SAFE_REL_PATH.test(norm)) {
    throw new Error(`Unsafe or invalid package file path: "${relPath}"`);
  }
  return norm;
}

export function computeBundleSha256(
  manifest: OmniPluginManifest,
  files: Record<string, OmniPackageFileEntry>
): string {
  const hash = createHash("sha256");
  hash.update(JSON.stringify(manifest));
  for (const key of Object.keys(files).sort()) {
    const entry = files[key];
    if (!entry) continue;
    hash.update(`\n---FILE:${key}:${entry.encoding}---\n`);
    hash.update(entry.content);
  }
  return hash.digest("hex");
}

export function buildOmniPackage(input: {
  manifest: unknown;
  files: Record<string, OmniPackageFileEntry>;
}): { archiveBuffer: Buffer; bundle: OmniPackageBundle } {
  const check = validateOmniPluginManifest(input.manifest);
  if (!check.ok) {
    throw new Error(`Manifest validation failed: ${check.error}`);
  }
  const cleanFiles: Record<string, OmniPackageFileEntry> = {};
  for (const [rawPath, entry] of Object.entries(input.files)) {
    const safePath = sanitizePackageRelativePath(rawPath);
    cleanFiles[safePath] = {
      encoding: entry.encoding,
      content: entry.content
    };
  }
  const sha256 = computeBundleSha256(check.manifest, cleanFiles);
  const bundle: OmniPackageBundle = {
    format: "omni-pkg-v1",
    manifest: check.manifest,
    files: cleanFiles,
    sha256,
    builtAt: new Date().toISOString()
  };
  const archiveBuffer = gzipSync(Buffer.from(JSON.stringify(bundle), "utf8"), { level: 9 });
  return { archiveBuffer, bundle };
}

export function unpackOmniPackage(archiveBuffer: Buffer): OmniPackageBundle {
  if (archiveBuffer.byteLength === 0) {
    throw new Error("Empty .omni-pkg archive");
  }
  if (archiveBuffer.byteLength > MAX_PLUGIN_ARCHIVE_BYTES) {
    throw new Error("Package exceeds 48 MB maximum archive limit");
  }
  const jsonText =
    archiveBuffer[0] === 0x1f && archiveBuffer[1] === 0x8b
      ? gunzipSync(archiveBuffer).toString("utf8")
      : archiveBuffer.toString("utf8");
  let raw: Partial<OmniPackageBundle>;
  try {
    raw = JSON.parse(jsonText) as Partial<OmniPackageBundle>;
  } catch {
    throw new Error("Invalid .omni-pkg JSON payload");
  }
  if (raw.format !== "omni-pkg-v1" || !raw.files || typeof raw.files !== "object") {
    throw new Error("Invalid .omni-pkg archive header");
  }
  const check = validateOmniPluginManifest(raw.manifest);
  if (!check.ok) {
    throw new Error(`Invalid package manifest: ${check.error}`);
  }
  const cleanFiles: Record<string, OmniPackageFileEntry> = {};
  for (const [k, v] of Object.entries(raw.files)) {
    const safePath = sanitizePackageRelativePath(k);
    if (!v || (v.encoding !== "utf8" && v.encoding !== "base64") || typeof v.content !== "string") {
      throw new Error(`Corrupted file entry "${safePath}" in package`);
    }
    cleanFiles[safePath] = { encoding: v.encoding, content: v.content };
  }
  const expectedHash = computeBundleSha256(check.manifest, cleanFiles);
  if (raw.sha256 !== expectedHash) {
    throw new Error(
      "Package SHA-256 integrity verification failed (tampered or corrupted archive)"
    );
  }
  return {
    format: "omni-pkg-v1",
    manifest: check.manifest,
    files: cleanFiles,
    sha256: expectedHash,
    builtAt: typeof raw.builtAt === "string" ? raw.builtAt : new Date().toISOString()
  };
}

function normalizePluginIdFromThemeId(rawId: string): string {
  const cleaned = rawId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (PLUGIN_ID_REGEX.test(cleaned)) return cleaned;
  return `theme.${cleaned.replace(/[^a-z0-9-]+/g, "") || "custom"}`;
}

export function jsonInputToBundle(input: unknown): OmniPackageBundle {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("插件 JSON 内容必须是对象");
  }
  const obj = input as Record<string, unknown>;

  // Case 1: Full v3 manifest (or `{ manifest, files }` uncompressed bundle)
  if (obj.schemaVersion === 3) {
    const { bundle } = buildOmniPackage({ manifest: obj, files: {} });
    return bundle;
  }
  if (obj.format === "omni-pkg-v1") {
    return unpackOmniPackage(Buffer.from(JSON.stringify(obj), "utf8"));
  }

  // Case 2: `.omni-theme.json` wrapping `{ theme: ... }` or direct theme contribution object
  const rawTheme =
    obj.theme && typeof obj.theme === "object"
      ? (obj.theme as Record<string, unknown>)
      : obj;
  const rawId = typeof rawTheme.id === "string" ? rawTheme.id : "";
  const rawName = typeof rawTheme.name === "string" ? rawTheme.name : "";
  if (!rawId || !rawName) {
    throw new Error("无法识别的插件 manifest 或 .omni-theme.json");
  }

  const pluginId = normalizePluginIdFromThemeId(rawId);
  const manifestInput = {
    schemaVersion: 3,
    id: pluginId,
    name: rawName,
    enName: typeof rawTheme.enName === "string" ? rawTheme.enName : undefined,
    version: typeof obj.version === "string" ? obj.version : "1.0.0",
    kind: "theme",
    author: typeof obj.author === "string" ? obj.author : "local",
    description:
      typeof obj.description === "string"
        ? obj.description
        : `Custom theme plugin: ${rawName}`,
    permissions: ["ui:theme"],
    contributes: {
      themes: [rawTheme as unknown as OmniThemeContribution]
    },
    marketplace: {
      category: "theme-shader"
    }
  };
  const { bundle } = buildOmniPackage({ manifest: manifestInput, files: {} });
  return bundle;
}

function defaultSettingsFromManifest(manifest: OmniPluginManifest): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const field of manifest.contributes.configuration) {
    out[field.key] = field.default;
  }
  return out;
}

function validateSettingsPatch(
  fields: OmniSettingField[],
  existing: Record<string, unknown>,
  patch: Record<string, unknown>
): Record<string, unknown> {
  if (fields.length === 0) {
    return { ...existing, ...patch };
  }
  const byKey = new Map(fields.map((f) => [f.key, f]));
  const next: Record<string, unknown> = { ...existing };
  for (const [key, value] of Object.entries(patch)) {
    const spec = byKey.get(key);
    if (!spec) {
      throw httpError(400, `未知配置项: ${key}`);
    }
    if (spec.type === "boolean") {
      if (typeof value !== "boolean") throw httpError(400, `配置项 ${key} 必须是布尔值`);
      next[key] = value;
    } else if (spec.type === "number") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        throw httpError(400, `配置项 ${key} 必须是数字`);
      }
      if (spec.min !== undefined && value < spec.min) {
        throw httpError(400, `配置项 ${key} 不能小于 ${spec.min}`);
      }
      if (spec.max !== undefined && value > spec.max) {
        throw httpError(400, `配置项 ${key} 不能大于 ${spec.max}`);
      }
      next[key] = value;
    } else if (spec.type === "select") {
      if (typeof value !== "string") throw httpError(400, `配置项 ${key} 必须是字符串`);
      if (spec.options && !spec.options.some((opt) => opt.value === value)) {
        throw httpError(400, `配置项 ${key} 的选项值无效`);
      }
      next[key] = value;
    } else {
      if (typeof value !== "string") throw httpError(400, `配置项 ${key} 必须是字符串`);
      next[key] = value;
    }
  }
  return next;
}

export function serializeInstalledPlugin(row: InstalledPluginRow): InstalledPluginDto {
  const parsedManifest = JSON.parse(row.manifestJson) as OmniPluginManifest;
  let parsedSettings: Record<string, unknown> = {};
  try {
    const raw = JSON.parse(row.settingsJson) as unknown;
    if (raw && typeof raw === "object" && !Array.isArray(raw)) {
      parsedSettings = raw as Record<string, unknown>;
    }
  } catch {
    parsedSettings = {};
  }
  const hasClientEntry = Boolean(parsedManifest.entrypoints?.client);
  return {
    id: row.id,
    version: row.version,
    kind: row.kind,
    manifest: parsedManifest,
    enabled: Boolean(row.enabled),
    sha256: row.sha256,
    source: row.source,
    registryUrl: row.registryUrl,
    settings: { ...defaultSettingsFromManifest(parsedManifest), ...parsedSettings },
    entryUrl: hasClientEntry
      ? `/api/plugins/${encodeURIComponent(row.id)}/entry.mjs?v=${row.sha256}`
      : null,
    assetBaseUrl: `/api/plugins/${encodeURIComponent(row.id)}/assets`,
    installedAt: row.installedAt,
    updatedAt: row.updatedAt
  };
}

function assertSafePluginId(id: string): string {
  if (!id || id.includes("/") || id.includes("\\") || id.includes("..") || !PLUGIN_ID_REGEX.test(id)) {
    throw httpError(400, "插件 ID 格式无效");
  }
  return id;
}

function resolvePluginVersionDir(pluginsDir: string, id: string, version: string): string {
  const root = path.resolve(pluginsDir);
  const target = path.resolve(root, id, version);
  if (!target.startsWith(`${root}${path.sep}`)) {
    throw httpError(400, "非法的插件路径");
  }
  return target;
}

async function writeBundleFilesToDisk(
  pluginsDir: string,
  bundle: OmniPackageBundle
): Promise<string> {
  const versionDir = resolvePluginVersionDir(pluginsDir, bundle.manifest.id, bundle.manifest.version);
  await rm(versionDir, { recursive: true, force: true });
  await mkdir(versionDir, { recursive: true });
  await writeFile(
    path.join(versionDir, "manifest.json"),
    JSON.stringify(bundle.manifest, null, 2),
    "utf8"
  );
  for (const [relPath, entry] of Object.entries(bundle.files)) {
    const safeRel = sanitizePackageRelativePath(relPath);
    const absPath = path.resolve(versionDir, safeRel);
    if (!absPath.startsWith(`${versionDir}${path.sep}`)) {
      throw httpError(400, "插件包含非法路径");
    }
    await mkdir(path.dirname(absPath), { recursive: true });
    const content =
      entry.encoding === "base64"
        ? Buffer.from(entry.content, "base64")
        : Buffer.from(entry.content, "utf8");
    await writeFile(absPath, content);
  }
  return versionDir;
}

function mimeTypeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MIME_TYPES[ext] ?? "application/octet-stream";
}

function verifyDevBearerToken(req: FastifyRequest, devToken?: string): boolean {
  if (!devToken || !devToken.trim()) return false;
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) return false;
  const provided = authHeader.slice(7).trim();
  const expectedBuf = Buffer.from(devToken.trim(), "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.byteLength !== providedBuf.byteLength) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

const installFromRegistrySchema = z.object({
  url: z.string().url(),
  registryUrl: z.string().url().optional()
});

const updateStateSchema = z.object({
  enabled: z.boolean()
});

const updateSettingsSchema = z.object({
  settings: z.record(z.string(), z.unknown())
});

const putStorageSchema = z.object({
  value: z.unknown()
});

function assertSafeRegistryUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw httpError(400, "仅支持 http:// 或 https:// 插件下载地址");
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === "169.254.169.254" ||
    host === "metadata.google.internal" ||
    host === "0.0.0.0" ||
    host.startsWith("fe80:")
  ) {
    throw httpError(400, "禁止访问云元数据或链路本地保留地址");
  }
  return parsed;
}


export function registerPluginHostRoutes(app: FastifyInstance, options: PluginHostOptions) {
  const { store, pluginsDir, auth, realtimeHub } = options;
  const devToken = options.devToken ?? process.env.CODEX_OMNI_PLUGIN_DEV_TOKEN;
  const allowServerPlugins = process.env.CODEX_OMNI_ALLOW_SERVER_PLUGINS !== "false";

  function storage(id:string,op:string,key:string,value?:unknown) {
    if (typeof key !== "string" || !SAFE_KV_KEY.test(key) || key === "." || key === "..") throw httpError(400,"存储键格式无效");
    const row=store.getInstalledPlugin(id);
    if(!row) throw httpError(404,"未找到该插件");
    if (!serializeInstalledPlugin(row).manifest.permissions.includes("storage:kv")) throw httpError(403,"缺少 storage:kv 权限");
    if (op === "delete") return store.deletePluginKv(id,key);
    const old=store.getPluginKv(id,key);
    if (op === "get") {
      if(!old) return null;
      try { return JSON.parse(old.value); } catch { return old.value; }
    }
    const encoded=JSON.stringify(value);
    if(encoded===undefined) throw httpError(400,"缺少 value");
    if(store.getPluginKvUsageBytes(id)-(old?.sizeBytes??0)+Buffer.byteLength(encoded)>PLUGIN_KV_QUOTA_BYTES) throw httpError(413,"超出插件 1 MB 存储配额");
    return store.setPluginKv(id,key,encoded);
  }
  const runtime=createPluginRuntime(app,options,storage);
  const serverKernel=runtime.kernel;
  async function syncServerPluginLifecycle(dto:InstalledPluginDto) {
    const entry=dto.manifest.entrypoints.server;
    await runtime.install(dto,allowServerPlugins && entry ? path.join(resolvePluginVersionDir(pluginsDir,dto.id,dto.version),sanitizePackageRelativePath(entry)) : "");
  }

  app.addHook("onReady", async () => {
    await serverKernel.start();
    for (const row of store.listInstalledPlugins()) {
      const dto = serializeInstalledPlugin(row);
      if (dto.enabled && dto.manifest.entrypoints?.server) await syncServerPluginLifecycle(dto);
    }
  });

  app.addHook("onClose", async () => {
    await serverKernel.dispose();

  });

  async function persistInstalledBundle(
    bundle: OmniPackageBundle,
    meta: { source: string; registryUrl?: string | null }
  ): Promise<InstalledPluginDto> {
    assertSafePluginId(bundle.manifest.id);
    if (bundle.manifest.kind === "builtin") throw httpError(400, "内置模块不能作为外部插件安装");
    await writeBundleFilesToDisk(pluginsDir, bundle);
    const existing = store.getInstalledPlugin(bundle.manifest.id);
    const defaults = defaultSettingsFromManifest(bundle.manifest);
    let mergedSettings: Record<string, unknown> = defaults;
    if (existing) {
      try {
        const prev = JSON.parse(existing.settingsJson) as unknown;
        if (prev && typeof prev === "object" && !Array.isArray(prev)) {
          mergedSettings = { ...defaults, ...(prev as Record<string, unknown>) };
        }
      } catch {
        mergedSettings = defaults;
      }
    }
    const row = store.upsertInstalledPlugin({
      id: bundle.manifest.id,
      version: bundle.manifest.version,
      kind: bundle.manifest.kind,
      manifestJson: JSON.stringify(bundle.manifest),
      sha256: bundle.sha256,
      source: meta.source,
      registryUrl: meta.registryUrl ?? null,
      settingsJson: JSON.stringify(mergedSettings)
    });
    const dto = serializeInstalledPlugin(row);
    await syncServerPluginLifecycle(dto);
    return dto;
  }

  // List installed plugins
  app.get("/api/plugins", { preHandler: auth }, async () => {
    const plugins = store.listInstalledPlugins().map(serializeInstalledPlugin);
    return { plugins };
  });

  // Install local .omni-pkg binary or JSON manifest / .omni-theme.json
  app.post(
    "/api/plugins/install",
    { preHandler: auth, bodyLimit: MAX_PLUGIN_ARCHIVE_BYTES + 128 * 1024 },
    async (req, reply) => {
      let bundle: OmniPackageBundle;
      try {
        if (Buffer.isBuffer(req.body)) {
          bundle = unpackOmniPackage(req.body);
        } else {
          bundle = jsonInputToBundle(req.body);
        }
      } catch (error) {
        throw httpError(400, error instanceof Error ? error.message : "插件包校验失败");
      }
      const plugin = await persistInstalledBundle(bundle, { source: "upload" });
      realtimeHub.broadcastGlobal({
        type: "plugin:installed",
        payload: { plugin }
      });
      return reply.code(201).send({ plugin });
    }
  );

  // Download and install .omni-pkg from a remote Studio registry URL
  app.post(
    "/api/plugins/install-from-registry",
    { preHandler: auth },
    async (req, reply) => {
      const parsed = installFromRegistrySchema.safeParse(req.body);
      if (!parsed.success) {
        throw httpError(400, parsed.error.issues[0]?.message ?? "无效的插件源地址");
      }
      const targetUrl = assertSafeRegistryUrl(parsed.data.url).toString();

      let response: Response;
      try {
        response = await fetch(targetUrl, {
          signal: AbortSignal.timeout(20_000),
          headers: { accept: "application/octet-stream, application/json, */*" }
        });
      } catch (error) {
        throw httpError(
          502,
          `下载插件包失败: ${error instanceof Error ? error.message : String(error)}`
        );
      }
      if (!response.ok) {
        throw httpError(502, `插件源返回 HTTP ${response.status}`);
      }
      const contentLength = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(contentLength) && contentLength > MAX_PLUGIN_ARCHIVE_BYTES) {
        throw httpError(413, "插件包超过 48 MB 上限");
      }
      const arrayBuf = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuf);
      if (buffer.byteLength > MAX_PLUGIN_ARCHIVE_BYTES) {
        throw httpError(413, "插件包超过 48 MB 上限");
      }

      let bundle: OmniPackageBundle;
      try {
        bundle = unpackOmniPackage(buffer);
      } catch (error) {
        throw httpError(400, error instanceof Error ? error.message : "远程插件包校验失败");
      }
      const plugin = await persistInstalledBundle(bundle, {
        source: "registry",
        registryUrl: parsed.data.registryUrl ?? new URL(targetUrl).origin
      });
      realtimeHub.broadcastGlobal({
        type: "plugin:installed",
        payload: { plugin }
      });
      return reply.code(201).send({ plugin });
    }
  );

  // Enable / disable plugin
  app.put("/api/plugins/:id/state", { preHandler: auth }, async (req) => {
    const id = assertSafePluginId((req.params as { id: string }).id);
    const parsed = updateStateSchema.safeParse(req.body);
    if (!parsed.success) {
      throw httpError(400, "请求体必须包含布尔值 enabled");
    }
    const row = store.setInstalledPluginEnabled(id, parsed.data.enabled);
    if (!row) throw httpError(404, "未找到该插件");
    const plugin = serializeInstalledPlugin(row);
    await syncServerPluginLifecycle(plugin);
    realtimeHub.broadcastGlobal({
      type: "plugin:state-changed",
      payload: { pluginId: id, enabled: plugin.enabled, plugin }
    });
    return { plugin };
  });

  // Update plugin settings (validated against manifest.contributes.configuration)
  app.put("/api/plugins/:id/settings", { preHandler: auth }, async (req) => {
    const id = assertSafePluginId((req.params as { id: string }).id);
    const parsed = updateSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      throw httpError(400, "请求体必须包含 settings 对象");
    }
    const currentRow = store.getInstalledPlugin(id);
    if (!currentRow) throw httpError(404, "未找到该插件");
    const currentDto = serializeInstalledPlugin(currentRow);
    const nextSettings = validateSettingsPatch(
      currentDto.manifest.contributes.configuration,
      currentDto.settings,
      parsed.data.settings
    );
    const updatedRow = store.updateInstalledPluginSettings(id, JSON.stringify(nextSettings));
    if (!updatedRow) throw httpError(404, "未找到该插件");
    const plugin = serializeInstalledPlugin(updatedRow);
    serverKernel.updatePluginSettings(id, plugin.settings);
    realtimeHub.broadcastGlobal({
      type: "plugin:settings-changed",
      payload: { pluginId: id, settings: plugin.settings }
    });
    return { plugin };
  });

  // Uninstall plugin, cascade KV rows, and clean disk directory
  app.delete("/api/plugins/:id", { preHandler: auth }, async (req) => {
    const id = assertSafePluginId((req.params as { id: string }).id);
    const existing = store.getInstalledPlugin(id);
    const removed = store.deleteInstalledPlugin(id);
    if (!removed) throw httpError(404, "未找到该插件");
    await runtime.install(serializeInstalledPlugin(existing!), "");
    const root = path.resolve(pluginsDir);
    const pluginRoot = path.resolve(root, id);
    if (pluginRoot.startsWith(`${root}${path.sep}`)) {
      await rm(pluginRoot, { recursive: true, force: true });
    }
    realtimeHub.broadcastGlobal({
      type: "plugin:removed",
      payload: { pluginId: id }
    });
    return { ok: true, pluginId: id };
  });

  // Serve compiled client ESM entry
  app.get("/api/plugins/:id/entry.mjs", async (req, reply) => {
    const id = assertSafePluginId((req.params as { id: string }).id);
    const row = store.getInstalledPlugin(id);
    if (!row) return reply.code(404).send({ error: "未找到该插件" });
    const manifest = JSON.parse(row.manifestJson) as OmniPluginManifest;
    const entryRel = manifest.entrypoints?.client;
    if (!entryRel) return reply.code(404).send({ error: "该插件未提供客户端入口" });
    const safeRel = sanitizePackageRelativePath(entryRel);
    const versionDir = resolvePluginVersionDir(pluginsDir, row.id, row.version);
    const filePath = path.resolve(versionDir, safeRel);
    if (!filePath.startsWith(`${versionDir}${path.sep}`)) {
      return reply.code(400).send({ error: "非法入口路径" });
    }
    let buffer: Buffer;
    try {
      buffer = await readFile(filePath);
    } catch {
      return reply.code(404).send({ error: "客户端入口文件不存在" });
    }
    const queryVersion = (req.query as Record<string, unknown> | undefined)?.v;
    reply.header("content-type", "text/javascript; charset=utf-8");
    reply.header("x-content-type-options", "nosniff");
    reply.header(
      "cache-control",
      typeof queryVersion === "string" && queryVersion === row.sha256
        ? "public, max-age=31536000, immutable"
        : "no-cache"
    );
    return reply.send(buffer);
  });

  // Safe static asset serving with HTTP 206 Range support
  app.get("/api/plugins/:id/assets/*", async (req, reply) => {
    const params = req.params as { id: string; "*": string };
    const id = assertSafePluginId(params.id);
    const rawRel = params["*"] ?? "";
    let safeRel: string;
    try {
      safeRel = sanitizePackageRelativePath(rawRel);
    } catch {
      return reply.code(400).send({ error: "非法资源路径" });
    }
    const row = store.getInstalledPlugin(id);
    if (!row) return reply.code(404).send({ error: "未找到该插件" });
    const versionDir = resolvePluginVersionDir(pluginsDir, row.id, row.version);
    const filePath = path.resolve(versionDir, safeRel);
    if (!filePath.startsWith(`${versionDir}${path.sep}`)) {
      return reply.code(400).send({ error: "非法资源路径" });
    }
    let buffer: Buffer;
    try {
      buffer = await readFile(filePath);
    } catch {
      return reply.code(404).send({ error: "资源文件不存在" });
    }
    reply.header("content-type", mimeTypeForPath(filePath));
    reply.header("x-content-type-options", "nosniff");
    reply.header("accept-ranges", "bytes");
    reply.header("cache-control", "public, max-age=3600");

    const rangeHeader =
      typeof req.headers.range === "string" ? req.headers.range : undefined;
    const parsedRange = parseByteRange(rangeHeader, buffer.byteLength);
    if (parsedRange === "invalid") {
      reply.header("content-range", `bytes */${buffer.byteLength}`);
      return reply.code(416).send();
    }
    if (parsedRange) {
      const chunk = buffer.subarray(parsedRange.start, parsedRange.end + 1);
      reply.header(
        "content-range",
        `bytes ${parsedRange.start}-${parsedRange.end}/${buffer.byteLength}`
      );
      reply.header("content-length", String(chunk.byteLength));
      return reply.code(206).send(chunk);
    }
    reply.header("content-length", String(buffer.byteLength));
    return reply.send(buffer);
  });

  app.get("/api/plugins/:id/storage/:key", { preHandler: auth }, async (req,reply) => {
    const {id,key} = req.params as {id:string;key:string};
    const value = storage(id,"get",key);
    const row = store.getPluginKv(id,key);
    if (!row && (req.query as {optional?:string}).optional !== "1") return reply.code(404).send({error:"键不存在"});
    return {key,value,sizeBytes:row?.sizeBytes,updatedAt:row?.updatedAt};
  });
  app.put("/api/plugins/:id/storage/:key", { preHandler: auth }, async (req) => {
    const {id,key}=req.params as {id:string;key:string};
    const parsed=putStorageSchema.safeParse(req.body);
    if(!parsed.success) throw httpError(400,"缺少 value");
    const saved=storage(id,"set",key,parsed.data.value);
    return {key,sizeBytes:saved.sizeBytes,updatedAt:saved.updatedAt};
  });
  app.delete("/api/plugins/:id/storage/:key", { preHandler: auth }, async (req) => {
    const {id,key}=req.params as {id:string;key:string};
    return {ok:storage(id,"delete",key),key};
  });

  // Dev hot-push endpoint (accepts CODEX_OMNI_PLUGIN_DEV_TOKEN bearer OR normal auth)
  const devHotPushAuth = async (req: FastifyRequest, reply: FastifyReply) => {
    if (verifyDevBearerToken(req, devToken)) {
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const done = (err?: Error) => (err ? reject(err) : resolve());
      const res: unknown = auth.call(app, req, reply, done);
      if (res && typeof (res as { then?: unknown }).then === "function") {
        (res as Promise<unknown>).then(() => resolve(), reject);
      }
    });
  };

  app.put(
    "/api/plugins/_dev/hot-push",
    { preHandler: devHotPushAuth, bodyLimit: MAX_PLUGIN_ARCHIVE_BYTES + 128 * 1024 },
    async (req) => {
      let bundle: OmniPackageBundle;
      try {
        if (Buffer.isBuffer(req.body)) {
          bundle = unpackOmniPackage(req.body);
        } else {
          bundle = jsonInputToBundle(req.body);
        }
      } catch (error) {
        throw httpError(400, error instanceof Error ? error.message : "热推送插件包校验失败");
      }
      const plugin = await persistInstalledBundle(bundle, { source: "dev" });
      realtimeHub.broadcastGlobal({
        type: "plugin:hot-reload",
        payload: { pluginId: plugin.id, sha256: plugin.sha256, plugin }
      });
      return { ok: true, pluginId: plugin.id, sha256: plugin.sha256, plugin };
    }
  );
  return runtime;
}
