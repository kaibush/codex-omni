import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  MAX_WALLPAPER_BYTES,
  clearWallpaper,
  detectWallpaperMedia,
  parseByteRange,
  readWallpaperFile,
  saveWallpaper,
  wallpaperForRequest
} from "./wallpaper.js";

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00]);
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const GIF_HEADER = Buffer.from("GIF89a\x01\x00\x01\x00", "latin1");
const WEBP_HEADER = Buffer.from("RIFF\x24\x00\x00\x00WEBPVP8 ", "ascii");
const AVIF_HEADER = Buffer.from("\x00\x00\x00\x1cftypavif\x00\x00\x00\x00mif1avif", "latin1");
const MP4_HEADER = Buffer.from("\x00\x00\x00\x18ftypmp42\x00\x00\x00\x00mp42isom", "latin1");
const WEBM_HEADER = Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81]);

const tempDirs: string[] = [];

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) await rm(dir, { recursive: true, force: true });
  }
});

describe("wallpaper media storage and detection", () => {
  it("detects supported static images, animated GIF/WebP, and MP4/WebM videos", () => {
    expect(detectWallpaperMedia(PNG_HEADER)).toEqual({
      contentType: "image/png",
      mediaKind: "image"
    });
    expect(detectWallpaperMedia(JPEG_HEADER)).toEqual({
      contentType: "image/jpeg",
      mediaKind: "image"
    });
    expect(detectWallpaperMedia(GIF_HEADER)).toEqual({
      contentType: "image/gif",
      mediaKind: "image"
    });
    expect(detectWallpaperMedia(WEBP_HEADER)).toEqual({
      contentType: "image/webp",
      mediaKind: "image"
    });
    expect(detectWallpaperMedia(AVIF_HEADER)).toEqual({
      contentType: "image/avif",
      mediaKind: "image"
    });
    expect(detectWallpaperMedia(MP4_HEADER)).toEqual({
      contentType: "video/mp4",
      mediaKind: "video"
    });
    expect(detectWallpaperMedia(WEBM_HEADER)).toEqual({
      contentType: "video/webm",
      mediaKind: "video"
    });
  });

  it("rejects empty files, SVG/HTML payloads, unsupported ftyp containers (HEIC/M4A), and oversized buffers", () => {
    expect(() => detectWallpaperMedia(Buffer.alloc(0))).toThrow("背景文件是空的");
    expect(() => detectWallpaperMedia(Buffer.from("<svg><script>alert(1)</script></svg>"))).toThrow(
      "只支持"
    );
    expect(() =>
      detectWallpaperMedia(Buffer.from("\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic", "latin1"))
    ).toThrow("只支持");
    expect(() => detectWallpaperMedia(Buffer.alloc(MAX_WALLPAPER_BYTES + 1))).toThrow("12 MB");
  });

  it("saves, reads, prefixes, and clears uploaded wallpaper files atomically", async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), "codex-omni-wallpaper-"));
    tempDirs.push(dir);

    expect(await readWallpaperFile(dir)).toBeNull();

    const saved = await saveWallpaper(dir, MP4_HEADER);
    expect(saved.mediaKind).toBe("video");
    expect(saved.contentType).toBe("video/mp4");
    expect(saved.url).toMatch(/^\/api\/appearance\/wallpaper\?v=\d+$/);
    expect(saved.size).toBe(MP4_HEADER.byteLength);

    const prefixed = wallpaperForRequest(saved, "/us");
    expect(prefixed.url).toBe(`/us/api/appearance/wallpaper?v=${saved.updatedAt}`);

    const loaded = await readWallpaperFile(dir);
    expect(loaded).not.toBeNull();
    expect(loaded?.mediaKind).toBe("video");
    expect(loaded?.buffer.equals(MP4_HEADER)).toBe(true);

    const cleared = await clearWallpaper(dir);
    expect(cleared.url).toBeNull();
    expect(await readWallpaperFile(dir)).toBeNull();
  });

  it("parses HTTP byte ranges accurately for Safari/Chrome video streaming", () => {
    expect(parseByteRange(undefined, 1000)).toBeNull();
    expect(parseByteRange("bytes=0-499", 1000)).toEqual({ start: 0, end: 499 });
    expect(parseByteRange("bytes=500-", 1000)).toEqual({ start: 500, end: 999 });
    expect(parseByteRange("bytes=-200", 1000)).toEqual({ start: 800, end: 999 });
    expect(parseByteRange("bytes=0-9999", 1000)).toEqual({ start: 0, end: 999 });
    expect(parseByteRange("bytes=1000-1200", 1000)).toBe("invalid");
    expect(parseByteRange("bytes=500-100", 1000)).toBe("invalid");
    expect(parseByteRange("bytes=-0", 1000)).toBe("invalid");
  });
});
