import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { forwardedPrefix } from "./branding.js";

export const MAX_WALLPAPER_BYTES = 12 * 1024 * 1024;

export type WallpaperMediaKind = "image" | "video";

export type WallpaperMetadata = {
  url: string | null;
  contentType: string | null;
  mediaKind: WallpaperMediaKind | null;
  updatedAt: number | null;
  size: number | null;
};

export type WallpaperFile = {
  buffer: Buffer;
  contentType: string;
  mediaKind: WallpaperMediaKind;
  updatedAt: number;
  size: number;
};

const MEDIA_NAME = "media";
const META_NAME = "meta.json";
const MP4_MAJOR_BRANDS = new Set([
  "isom",
  "iso2",
  "iso3",
  "iso4",
  "iso5",
  "iso6",
  "mp41",
  "mp42",
  "avc1",
  "M4V ",
  "dash",
  "msnv"
]);

export function emptyWallpaper(): WallpaperMetadata {
  return {
    url: null,
    contentType: null,
    mediaKind: null,
    updatedAt: null,
    size: null
  };
}

export function wallpaperForRequest(meta: WallpaperMetadata, header?: unknown): WallpaperMetadata {
  const prefix = forwardedPrefix(header);
  if (!prefix || meta.updatedAt == null || !meta.url) return meta;
  return {
    ...meta,
    url: `${prefix}/api/appearance/wallpaper?v=${meta.updatedAt}`
  };
}

export function detectWallpaperMedia(buffer: Buffer): {
  contentType: string;
  mediaKind: WallpaperMediaKind;
} {
  if (buffer.byteLength === 0) throw new Error("背景文件是空的");
  if (buffer.byteLength > MAX_WALLPAPER_BYTES) {
    throw new Error("背景文件不能超过 12 MB");
  }
  if (startsWith(buffer, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return { contentType: "image/png", mediaKind: "image" };
  }
  if (startsWith(buffer, [0xff, 0xd8, 0xff])) {
    return { contentType: "image/jpeg", mediaKind: "image" };
  }
  if (
    startsWith(buffer, [0x47, 0x49, 0x46, 0x38, 0x37, 0x61]) ||
    startsWith(buffer, [0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
  ) {
    return { contentType: "image/gif", mediaKind: "image" };
  }
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { contentType: "image/webp", mediaKind: "image" };
  }
  // ISO Base Media File Format (MP4 / AVIF) — box type `ftyp` at offset 4..8
  if (buffer.byteLength >= 12 && buffer.subarray(4, 8).toString("ascii") === "ftyp") {
    const majorBrand = buffer.subarray(8, 12).toString("ascii");
    if (majorBrand === "avif" || majorBrand === "avis") {
      return { contentType: "image/avif", mediaKind: "image" };
    }
    const compatRange = buffer.subarray(8, Math.min(buffer.byteLength, 32)).toString("ascii");
    if (compatRange.includes("avif")) {
      return { contentType: "image/avif", mediaKind: "image" };
    }
    if (MP4_MAJOR_BRANDS.has(majorBrand)) {
      return { contentType: "video/mp4", mediaKind: "video" };
    }
  }
  // Matroska / WebM EBML header
  if (startsWith(buffer, [0x1a, 0x45, 0xdf, 0xa3])) {
    return { contentType: "video/webm", mediaKind: "video" };
  }
  throw new Error("只支持 PNG、JPG、WEBP、AVIF、GIF 动图或 MP4 / WEBM 短视频");
}

export async function readWallpaperFile(directory: string): Promise<WallpaperFile | null> {
  const buffer = await readOptional(path.join(directory, MEDIA_NAME));
  if (!buffer || buffer.byteLength === 0) return null;
  let detected: { contentType: string; mediaKind: WallpaperMediaKind };
  try {
    detected = detectWallpaperMedia(buffer);
  } catch {
    return null;
  }
  const updatedAt = await readUpdatedAt(directory);
  return {
    buffer,
    contentType: detected.contentType,
    mediaKind: detected.mediaKind,
    updatedAt,
    size: buffer.byteLength
  };
}

export async function saveWallpaper(
  directory: string,
  buffer: Buffer
): Promise<WallpaperMetadata> {
  const detected = detectWallpaperMedia(buffer);
  const updatedAt = Date.now();
  await mkdir(directory, { recursive: true });
  const temporary = path.join(directory, `.${MEDIA_NAME}-${randomBytes(6).toString("hex")}.tmp`);
  await writeFile(temporary, buffer);
  try {
    await rename(temporary, path.join(directory, MEDIA_NAME));
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  await writeFile(
    path.join(directory, META_NAME),
    JSON.stringify({
      contentType: detected.contentType,
      mediaKind: detected.mediaKind,
      updatedAt,
      size: buffer.byteLength
    })
  );
  return {
    url: `/api/appearance/wallpaper?v=${updatedAt}`,
    contentType: detected.contentType,
    mediaKind: detected.mediaKind,
    updatedAt,
    size: buffer.byteLength
  };
}

export async function clearWallpaper(directory: string): Promise<WallpaperMetadata> {
  await rm(path.join(directory, MEDIA_NAME), { force: true });
  await rm(path.join(directory, META_NAME), { force: true });
  return emptyWallpaper();
}

export function parseByteRange(
  rangeHeader: string | undefined,
  totalLength: number
): { start: number; end: number } | "invalid" | null {
  if (!rangeHeader || !rangeHeader.startsWith("bytes=")) return null;
  const spec = rangeHeader.slice(6).split(",")[0]?.trim();
  if (!spec) return "invalid";
  const match = /^(\d*)-(\d*)$/.exec(spec);
  if (!match) return "invalid";
  const rawStart = match[1] ?? "";
  const rawEnd = match[2] ?? "";
  if (!rawStart && !rawEnd) return "invalid";

  let start: number;
  let end: number;
  if (!rawStart) {
    const suffix = Number.parseInt(rawEnd, 10);
    if (!Number.isFinite(suffix) || suffix <= 0) return "invalid";
    start = Math.max(0, totalLength - suffix);
    end = totalLength - 1;
  } else {
    start = Number.parseInt(rawStart, 10);
    end = rawEnd ? Number.parseInt(rawEnd, 10) : totalLength - 1;
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "invalid";
  }
  if (start < 0 || start >= totalLength || end < start) return "invalid";
  return { start, end: Math.min(end, totalLength - 1) };
}

async function readUpdatedAt(directory: string): Promise<number> {
  try {
    const parsed = JSON.parse(await readFile(path.join(directory, META_NAME), "utf8")) as {
      updatedAt?: unknown;
    };
    return typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
      ? parsed.updatedAt
      : 0;
  } catch {
    return 0;
  }
}

async function readOptional(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function startsWith(buffer: Buffer, bytes: number[]) {
  if (buffer.byteLength < bytes.length) return false;
  return bytes.every((byte, index) => buffer[index] === byte);
}
