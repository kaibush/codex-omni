import type { OmniMarketplacePackageSummary } from "@codex-omni/plugin-sdk";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Cpu,
  Download,
  ExternalLink,
  LayoutGrid,
  Loader2,
  Maximize2,
  Monitor,
  Moon,
  Puzzle,
  RefreshCw,
  Search,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Store,
  Sun,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { motion } from "motion/react";
import { useTheme, type Theme } from "@/context/theme-provider";
import { usePluginHost } from "@/kernel/PluginHostProvider";
import { api, getCsrf } from "@/lib/api";
import {
  LOCAL_RENDER_MODE_OPTIONS,
  useLocalRenderMode
} from "@/themes/local-render-mode";
import {
  registerCustomThemePlugin,
  removeCustomThemePlugin
} from "@/themes/plugin-sdk";
import {
  extractClickOrigin,
  pickRandomUiTheme,
  UI_THEME_CATEGORIES,
  type UiThemeCategory,
  type UiThemeId,
  type UiThemeMeta
} from "@/themes/registry";

const DEFAULT_STUDIO_REGISTRY_URL = "https://space.lvyrix.com/omni-studio";
const REGISTRY_STORAGE_KEY = "codex-omni:plugin-registry-url";

function readStudioRegistryUrl(): string {
  try {
    return localStorage.getItem(REGISTRY_STORAGE_KEY)?.trim() || DEFAULT_STUDIO_REGISTRY_URL;
  } catch {
    return DEFAULT_STUDIO_REGISTRY_URL;
  }
}

function resolveRemoteDownloadUrl(baseUrl: string, downloadPath: string): string {
  if (/^https?:\/\//i.test(downloadPath)) return downloadPath;
  const base = baseUrl.trim().replace(/\/+$/, "");
  const clean = downloadPath.replace(/^\/+/, "");
  return `${base}/${clean}`;
}

function MiniThemeWireframe({ meta }: { meta: UiThemeMeta }) {
  const { preview, id, layoutMode, homeStyle } = meta;

  // 01 Optical Prism — Floating Glass Pill Header + Asymmetric Frosted Glass Islands
  if (id === "optical-prism" || homeStyle === "optical-prism") {
    return (
      <div
        className="relative flex h-16 w-full flex-col gap-1.5 overflow-hidden rounded-xl border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div
          className="mx-auto flex h-2.5 w-11/12 items-center justify-between rounded-full border px-1.5"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-1.5 rounded-full" style={{ background: preview.accent }} />
          <span className="h-1 w-6 rounded-full" style={{ background: preview.text, opacity: 0.45 }} />
        </div>
        <div className="grid flex-1 grid-cols-5 gap-1.5">
          <div
            className="col-span-3 flex flex-col justify-between rounded-lg border p-1.5"
            style={{ background: preview.surface, borderColor: preview.accentSoft }}
          >
            <span className="h-1.5 w-10 rounded-full" style={{ background: preview.text, opacity: 0.8 }} />
            <span className="h-2 w-full rounded-full" style={{ background: preview.accentSoft }} />
          </div>
          <div
            className="col-span-2 flex flex-col gap-1 rounded-lg border p-1.5"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="h-1.5 w-full rounded-full" style={{ background: preview.text, opacity: 0.35 }} />
            <span className="h-1.5 w-3/4 rounded-full" style={{ background: preview.text, opacity: 0.22 }} />
          </div>
        </div>
      </div>
    );
  }

  // 02 Monolith Lens — 70% Zen Negative Space + Centered Dynamic Morphing Pill
  if (id === "monolith-lens" || homeStyle === "monolith-lens") {
    return (
      <div
        className="relative flex h-16 w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl border p-2"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <span className="h-1.5 w-12 rounded-full" style={{ background: preview.text, opacity: 0.85 }} />
        <div
          className="flex h-5 w-4/5 items-center justify-between rounded-full border px-2 shadow-2xs"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-1.5 rounded-full" style={{ background: preview.accent }} />
          <span className="h-1 w-10 rounded-full" style={{ background: preview.text, opacity: 0.35 }} />
          <span className="h-2.5 w-4 rounded-full" style={{ background: preview.text }} />
        </div>
        <div className="flex items-center gap-1">
          <span className="h-1.5 w-5 rounded-full" style={{ background: preview.surface, border: `1px solid ${preview.border}` }} />
          <span className="h-1.5 w-6 rounded-full" style={{ background: preview.surface, border: `1px solid ${preview.border}` }} />
          <span className="h-1.5 w-5 rounded-full" style={{ background: preview.surface, border: `1px solid ${preview.border}` }} />
        </div>
      </div>
    );
  }

  // 03 Chrono Studio — Dual-Pane Rounded Titanium Cockpit + Lower-Right Breathing Halo Ring
  if (id === "chrono-studio" || homeStyle === "chrono-studio") {
    return (
      <div
        className="relative flex h-16 w-full gap-1.5 overflow-hidden rounded-xl border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div
          className="flex h-full w-7 shrink-0 flex-col gap-1 rounded-lg border p-1"
          style={{ background: preview.sidebar, borderColor: preview.border }}
        >
          <span className="h-1.5 w-full rounded-full" style={{ background: preview.text, opacity: 0.7 }} />
          <span className="h-1 w-4/5 rounded-full" style={{ background: preview.text, opacity: 0.3 }} />
          <span className="h-1 w-3/4 rounded-full" style={{ background: preview.text, opacity: 0.22 }} />
        </div>
        <div
          className="relative flex flex-1 flex-col justify-between overflow-hidden rounded-lg border p-1.5"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="h-1.5 w-10 rounded-full" style={{ background: preview.text, opacity: 0.8 }} />
          <div className="grid grid-cols-2 gap-1">
            <span className="h-3 rounded-md border" style={{ borderColor: preview.border }} />
            <span className="h-3 rounded-md border" style={{ borderColor: preview.border }} />
          </div>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-2 -right-2 size-7 rounded-full border-2"
            style={{
              borderColor: "rgba(96,165,250,0.55)",
              boxShadow: "0 0 8px rgba(96,165,250,0.45)"
            }}
          />
        </div>
      </div>
    );
  }

  // Kinetic Atelier optical constellation & 3D gallery plates wireframe
  if (id === "kinetic-draft" || homeStyle === "kinetic-draft") {
    return (
      <div
        className="relative flex h-16 w-full flex-col justify-between overflow-hidden rounded-lg border p-2"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-12 rounded-full" style={{ background: preview.text, opacity: 0.85 }} />
          <span
            className="size-3 rounded-full border"
            style={{ borderColor: preview.accent, background: preview.accentSoft }}
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <div
            className="col-span-2 rounded-md border p-1.5 shadow-2xs"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="block h-1.5 w-8 rounded-full" style={{ background: preview.accent }} />
            <span
              className="mt-1 block h-1 w-11 rounded-full"
              style={{ background: preview.text, opacity: 0.35 }}
            />
          </div>
          <div
            className="flex items-center justify-center rounded-md border"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span
              className="size-4 rounded-full border-2"
              style={{ borderColor: preview.accent }}
            />
          </div>
        </div>
      </div>
    );
  }

  // Atelier Silver precision drafting instrument wireframe
  if (id === "atelier-noir" || homeStyle === "atelier-noir") {
    return (
      <div
        className="relative flex h-16 w-full overflow-hidden rounded-[4px] border"
        style={{
          background: preview.canvas,
          borderColor: preview.border,
          backgroundImage:
            "radial-gradient(rgba(15,23,42,0.12) 0.75px, transparent 0.75px)",
          backgroundSize: "9px 9px"
        }}
      >
        <div
          className="flex h-full w-5 shrink-0 flex-col gap-1 border-r p-1"
          style={{ background: preview.sidebar, borderColor: preview.border }}
        >
          <span className="h-1.5 w-full rounded-[1px]" style={{ background: preview.accent }} />
          <span className="h-1 w-3/4 rounded-[1px]" style={{ background: preview.text, opacity: 0.35 }} />
          <span className="h-1 w-2/3 rounded-[1px]" style={{ background: preview.text, opacity: 0.2 }} />
        </div>
        <div className="flex flex-1 flex-col justify-between p-1.5">
          <div className="flex items-center justify-between">
            <span className="h-1.5 w-10 rounded-[1px]" style={{ background: preview.text, opacity: 0.75 }} />
            <span className="flex gap-0.5">
              <span className="h-2 w-1 rounded-[1px]" style={{ background: preview.text, opacity: 0.45 }} />
              <span className="h-2 w-1 rounded-[1px]" style={{ background: preview.text, opacity: 0.45 }} />
              <span className="h-2 w-1 rounded-[1px]" style={{ background: preview.accent }} />
            </span>
          </div>
          <div
            className="flex h-6 items-center justify-between rounded-[2px] border px-1.5"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="h-1 w-10 rounded-[1px]" style={{ background: preview.text, opacity: 0.35 }} />
            <span className="h-2.5 w-4 rounded-[1px]" style={{ background: preview.accent }} />
          </div>
        </div>
      </div>
    );
  }

  // Kyoto Editorial museum print monograph wireframe
  if (id === "kyoto-editorial" || homeStyle === "kyoto-editorial") {
    return (
      <div
        className="relative flex h-16 w-full flex-col justify-between overflow-hidden rounded-[3px] border px-2.5 py-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div
          className="flex items-center justify-between pb-1"
          style={{ borderBottom: `2px double ${preview.border}` }}
        >
          <span
            className="h-2 w-2.5 rounded-[1px]"
            style={{ background: preview.accent }}
          />
          <span className="h-1 w-10" style={{ background: preview.text, opacity: 0.45 }} />
        </div>
        <div className="flex items-end justify-between gap-2">
          <div className="flex-1 space-y-1">
            <span className="block h-2 w-3/4" style={{ background: preview.text, opacity: 0.82 }} />
            <span className="block h-1 w-1/2" style={{ background: preview.text, opacity: 0.35 }} />
          </div>
          <span
            className="h-6 w-1 shrink-0"
            style={{ borderLeft: `1px solid ${preview.border}` }}
          />
        </div>
      </div>
    );
  }

  // Interactive Terminal OS / Matrix / Arcade wireframe
  if (homeStyle === "terminal-os") {
    return (
      <div
        className="relative flex h-16 w-full flex-col justify-between overflow-hidden rounded-md border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-12 rounded-[1px]" style={{ background: preview.accent }} />
          <span className="h-1.5 w-4 rounded-[1px]" style={{ background: preview.accentSoft }} />
        </div>
        <div className="space-y-1">
          <span className="block h-1 w-4/5 rounded-[1px]" style={{ background: preview.accent, opacity: 0.78 }} />
          <span className="block h-1 w-3/5 rounded-[1px]" style={{ background: preview.text, opacity: 0.4 }} />
        </div>
        {/* Bottom IDE Command Status Bar */}
        <div
          className="flex h-2.5 w-full items-center justify-between rounded-[2px] border px-1"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="h-1 w-5 rounded-[1px]" style={{ background: preview.accent }} />
          <span className="h-1 w-6 rounded-[1px]" style={{ background: preview.text, opacity: 0.45 }} />
        </div>
      </div>
    );
  }

  // Spatial Computing Window Canvas wireframe (VisionOS / Nordic Frost / Rainy Lo-Fi)
  if (homeStyle === "canvas-spatial") {
    return (
      <div
        className="relative flex h-16 w-full flex-col items-center justify-between overflow-hidden rounded-xl border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <span
          className="h-2.5 w-4/5 rounded-full border"
          style={{ background: preview.surface, borderColor: preview.border }}
        />
        <div className="grid w-full flex-1 grid-cols-5 gap-1 pt-1">
          <div
            className="col-span-3 rounded-lg border p-1"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="block h-1 w-6 rounded-full" style={{ background: preview.accent }} />
          </div>
          <div
            className="col-span-2 rounded-lg border p-1"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="block size-2 rounded-full" style={{ background: preview.accent }} />
          </div>
        </div>
      </div>
    );
  }

  // Editorial Luxury Gallery Magazine wireframe (Vogue / Ink Wash / Dune)
  if (homeStyle === "gallery-magazine") {
    return (
      <div
        className="flex h-16 w-full flex-col justify-between overflow-hidden rounded-sm border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="border-y py-1" style={{ borderColor: preview.border }}>
          <span className="block h-2 w-3/4" style={{ background: preview.text, opacity: 0.82 }} />
        </div>
        <div className="grid grid-cols-3 gap-1">
          <span
            className="col-span-2 h-6 border p-1"
            style={{ background: preview.surface, borderColor: preview.border }}
          />
          <span
            className="h-6 border"
            style={{ background: preview.accentSoft, borderColor: preview.accent }}
          />
        </div>
      </div>
    );
  }

  // Neo-Brutalist & Swiss Print poster wireframes
  if (id === "brutalist" || id === "swiss-print" || homeStyle === "brutalist") {
    const isBrutal = id === "brutalist";
    return (
      <div
        className="flex h-16 w-full flex-col overflow-hidden rounded-md p-1.5"
        style={{
          background: preview.canvas,
          border: `${isBrutal ? "2px" : "1px"} solid ${preview.border}`
        }}
      >
        <div
          className="mb-1 flex h-3 w-full items-center gap-1 px-1"
          style={{
            background: preview.sidebar,
            borderBottom: `${isBrutal ? "2px" : "1px"} solid ${preview.border}`
          }}
        >
          <span className="size-1.5" style={{ background: preview.accent }} />
          <span className="h-1 w-8" style={{ background: preview.text, opacity: 0.75 }} />
        </div>
        <div className="grid flex-1 grid-cols-3 gap-1">
          <div
            className="col-span-2 flex flex-col justify-between p-1"
            style={{
              background: preview.surface,
              border: `${isBrutal ? "1.5px" : "1px"} solid ${preview.border}`,
              boxShadow: isBrutal ? `2px 2px 0 ${preview.border}` : undefined
            }}
          >
            <span className="h-2 w-10" style={{ background: preview.text }} />
            <span className="h-1 w-12" style={{ background: preview.accent }} />
          </div>
          <div
            style={{
              background: isBrutal ? preview.sidebar : preview.surface,
              border: `${isBrutal ? "1.5px" : "1px"} solid ${preview.border}`,
              boxShadow: isBrutal ? `2px 2px 0 ${preview.border}` : undefined
            }}
          />
        </div>
      </div>
    );
  }

  // Synthwave 84 Vaporwave horizon wireframe
  if (id === "vaporwave") {
    return (
      <div
        className="relative flex h-16 w-full flex-col items-center justify-between overflow-hidden rounded-lg border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <span
          className="pointer-events-none absolute top-2 size-7 rounded-full"
          style={{
            background: "linear-gradient(180deg, #fbbf24 0%, #ff2e93 70%, transparent 100%)",
            opacity: 0.85
          }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-7"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(0,240,255,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,46,147,0.38) 1px, transparent 1px)",
            backgroundSize: "9px 6px"
          }}
        />
        <span className="relative z-[1] h-1.5 w-10 rounded-full bg-white/85" />
        <div
          className="relative z-[1] flex h-3.5 items-center gap-1 rounded-full border px-2"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-1.5 rounded-full bg-cyan-300" />
          <span className="size-2 rounded-full" style={{ background: preview.accent }} />
          <span className="size-1.5 rounded-full bg-amber-300" />
        </div>
      </div>
    );
  }

  // Retro CRT Amber scanlines wireframe
  if (id === "crt-amber") {
    return (
      <div
        className="relative flex h-16 w-full flex-col justify-between overflow-hidden rounded-md border p-1.5"
        style={{
          background: preview.canvas,
          borderColor: preview.border,
          backgroundImage:
            "repeating-linear-gradient(to bottom, rgba(245,158,11,0.12) 0px, rgba(245,158,11,0.12) 1px, transparent 1px, transparent 3px)"
        }}
      >
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-11 rounded-[1px]" style={{ background: preview.accent }} />
          <span className="size-1.5 rounded-full" style={{ background: preview.accent }} />
        </div>
        <div className="space-y-1">
          <span className="block h-1 w-4/5 rounded-[1px]" style={{ background: preview.accent, opacity: 0.75 }} />
          <span className="block h-1 w-3/5 rounded-[1px]" style={{ background: preview.accent, opacity: 0.45 }} />
          <span className="block h-2 w-full rounded-[2px] border" style={{ background: preview.surface, borderColor: preview.border }} />
        </div>
      </div>
    );
  }

  // Soft 3D Claymorphism wireframe
  if (id === "clay") {
    return (
      <div
        className="flex h-16 w-full gap-1.5 overflow-hidden rounded-xl p-1.5"
        style={{ background: preview.canvas }}
      >
        <div
          className="h-full w-6 shrink-0 rounded-xl"
          style={{
            background: preview.sidebar,
            boxShadow:
              "inset 2px 2px 4px rgba(255,255,255,0.9), 2px 3px 8px rgba(139,92,246,0.18)"
          }}
        />
        <div
          className="flex flex-1 flex-col justify-between rounded-xl p-1.5"
          style={{
            background: preview.surface,
            boxShadow:
              "inset 2px 2px 4px rgba(255,255,255,0.9), 3px 4px 10px rgba(139,92,246,0.2)"
          }}
        >
          <span className="h-2 w-10 rounded-full" style={{ background: preview.accent }} />
          <div className="flex gap-1">
            <span className="h-3 flex-1 rounded-lg" style={{ background: preview.accentSoft }} />
            <span className="h-3 w-5 rounded-lg" style={{ background: preview.accent }} />
          </div>
        </div>
      </div>
    );
  }

  // Cosmos / Ocean / Hyperdrive orbital wireframe
  if (homeStyle === "cosmos") {
    const isRightRail = layoutMode === "right-rail";
    return (
      <div
        className="relative flex h-16 w-full overflow-hidden rounded-lg border"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="relative flex flex-1 flex-col items-center justify-between p-1.5">
          <svg
            aria-hidden="true"
            viewBox="0 0 60 60"
            className="pointer-events-none absolute -right-2 -top-2 size-12 opacity-60"
          >
            <circle cx="30" cy="30" r="22" fill="none" stroke={preview.accent} strokeDasharray="3 3" strokeWidth="1.2" />
            <circle cx="30" cy="30" r="13" fill="none" stroke={preview.accent} strokeWidth="0.9" opacity="0.65" />
            <circle cx="30" cy="8" r="2.2" fill={preview.accent} />
          </svg>
          <span className="h-1.5 w-10 self-start rounded-full bg-white/80" />
          {!isRightRail ? (
            <div
              className="flex h-3 items-center gap-1 rounded-full border px-2"
              style={{ background: preview.surface, borderColor: preview.border }}
            >
              <span className="size-1.5 rounded-full" style={{ background: preview.accent }} />
              <span className="size-1.5 rounded-full bg-white/65" />
              <span className="size-1.5 rounded-full bg-white/50" />
            </div>
          ) : (
            <span
              className="block h-3 w-full rounded border"
              style={{ background: preview.surface, borderColor: preview.border }}
            />
          )}
        </div>
        {isRightRail ? (
          <div
            className="flex h-full w-6 shrink-0 flex-col gap-1 border-l p-1"
            style={{ background: preview.sidebar, borderColor: preview.border }}
          >
            <span className="h-1.5 w-full rounded-sm" style={{ background: preview.accent }} />
            <span className="h-1 w-3/4 rounded-sm bg-white/25" />
          </div>
        ) : null}
      </div>
    );
  }

  // Dock OS & Sakura Mist bottom dock wireframe
  if (layoutMode === "dock") {
    return (
      <div
        className="relative flex h-16 w-full flex-col items-center justify-between overflow-hidden rounded-lg border p-1.5"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="flex flex-col items-center gap-0.5 pt-0.5">
          <span className="h-2 w-10 rounded-full" style={{ background: preview.text, opacity: 0.75 }} />
          <div className="mt-1 flex gap-1">
            <span className="size-3 rounded-[4px]" style={{ background: preview.accent }} />
            <span className="size-3 rounded-[4px] bg-sky-400/80" />
            <span className="size-3 rounded-[4px] bg-amber-400/80" />
            <span className="size-3 rounded-[4px] bg-emerald-400/80" />
          </div>
        </div>
        <div
          className="flex h-3.5 items-center gap-1 rounded-full border px-2"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-1.5 rounded-full" style={{ background: preview.text, opacity: 0.65 }} />
          <span className="size-2 rounded-full" style={{ background: preview.accent }} />
          <span className="size-1.5 rounded-full" style={{ background: preview.text, opacity: 0.45 }} />
          <span className="size-1.5 rounded-full" style={{ background: preview.text, opacity: 0.45 }} />
        </div>
      </div>
    );
  }

  // Top-Nav Shell & Neon Tokyo top bar wireframe
  if (layoutMode === "topbar") {
    return (
      <div
        className="flex h-16 w-full flex-col overflow-hidden rounded-lg border"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div
          className="flex h-4 w-full items-center gap-1 border-b px-1.5"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-2 rounded-sm" style={{ background: preview.accent }} />
          <span className="h-1.5 w-6 rounded-sm" style={{ background: preview.accentSoft }} />
          <span className="h-1.5 w-5 rounded-sm" style={{ background: preview.text, opacity: 0.25 }} />
          <span className="ml-auto h-1.5 w-4 rounded-sm" style={{ background: preview.text, opacity: 0.25 }} />
        </div>
        <div className="grid flex-1 grid-cols-3 gap-1 p-1.5">
          <span className="col-span-2 rounded border" style={{ background: preview.surface, borderColor: preview.border }} />
          <span className="rounded border" style={{ background: preview.surface, borderColor: preview.border }} />
        </div>
      </div>
    );
  }

  // Right-Rail mirrored layout wireframe
  if (layoutMode === "right-rail") {
    return (
      <div
        className="flex h-16 w-full overflow-hidden rounded-lg border"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="flex flex-1 flex-col justify-between p-1.5">
          <div className="flex items-center gap-1.5">
            <span className="size-4 rounded-full border-2" style={{ borderColor: preview.accent }} />
            <div className="space-y-1">
              <span className="block h-1.5 w-12 rounded-full" style={{ background: preview.text, opacity: 0.65 }} />
              <span className="block h-1 w-8 rounded-full" style={{ background: preview.text, opacity: 0.3 }} />
            </div>
          </div>
          <span className="block h-3 w-full rounded border" style={{ background: preview.surface, borderColor: preview.border }} />
        </div>
        <div
          className="flex h-full w-6 shrink-0 flex-col gap-1 border-l p-1"
          style={{ background: preview.sidebar, borderColor: preview.border }}
        >
          <span className="h-1.5 w-full rounded-sm" style={{ background: preview.accent }} />
          <span className="h-1 w-3/4 rounded-sm" style={{ background: preview.text, opacity: 0.3 }} />
          <span className="h-1 w-3/4 rounded-sm" style={{ background: preview.text, opacity: 0.18 }} />
        </div>
      </div>
    );
  }

  // Spatial Glass / Liquid Prism floating islands wireframe
  if (homeStyle === "aurora") {
    return (
      <div
        className="relative flex h-16 w-full gap-1.5 overflow-hidden rounded-lg p-1.5"
        style={{ background: preview.canvas }}
      >
        <div
          className="pointer-events-none absolute -right-3 -top-3 size-12 rounded-full blur-md"
          style={{ background: preview.accent, opacity: 0.55 }}
        />
        <div
          className="relative h-full w-6 shrink-0 rounded-md border"
          style={{ background: preview.sidebar, borderColor: preview.border }}
        />
        <div
          className="relative flex flex-1 flex-col justify-between rounded-md border p-1.5"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <div className="flex items-center gap-1">
            <span className="size-1.5 rounded-full" style={{ background: preview.accent }} />
            <span className="h-1 w-10 rounded-full bg-white/55" />
          </div>
          <div className="space-y-1">
            <span className="block h-1.5 w-3/4 rounded-full bg-white/35" />
            <span className="block h-2.5 w-full rounded-md border" style={{ background: preview.accentSoft, borderColor: preview.border }} />
          </div>
        </div>
      </div>
    );
  }

  // Tactical HUD wireframe
  if (homeStyle === "cyber") {
    return (
      <div
        className="relative flex h-16 w-full flex-col justify-between overflow-hidden rounded-md border p-1.5"
        style={{
          background: preview.canvas,
          borderColor: preview.border,
          backgroundImage:
            "linear-gradient(to right, rgba(16,185,129,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.12) 1px, transparent 1px)",
          backgroundSize: "10px 10px"
        }}
      >
        <div className="flex items-center justify-between">
          <span className="h-1.5 w-10 rounded-[1px]" style={{ background: preview.accent }} />
          <div className="flex gap-0.5">
            <span className="h-1.5 w-2 rounded-[1px]" style={{ background: preview.accent }} />
            <span className="h-1.5 w-2 rounded-[1px]" style={{ background: preview.accent }} />
            <span className="h-1.5 w-2 rounded-[1px] bg-white/15" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1">
          <div className="h-7 rounded-[2px] border p-1" style={{ background: preview.surface, borderColor: preview.border }}>
            <span className="block h-1 w-3/4 rounded-[1px]" style={{ background: preview.accent }} />
            <span className="mt-1 block h-1 w-1/2 rounded-[1px] bg-white/25" />
          </div>
          <div className="h-7 rounded-[2px] border p-1" style={{ background: preview.surface, borderColor: preview.border }}>
            <span className="block h-1 w-2/3 rounded-[1px] bg-white/40" />
            <span className="mt-1 block h-1 w-1/2 rounded-[1px] bg-white/20" />
          </div>
        </div>
      </div>
    );
  }

  // Zen Paper / Matcha editorial wireframe
  if (homeStyle === "zen") {
    return (
      <div
        className="flex h-16 w-full flex-col justify-between overflow-hidden rounded-lg border px-3 py-2"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="space-y-1">
          <span className="block h-1.5 w-1/2 rounded-full" style={{ background: preview.text, opacity: 0.7 }} />
          <span className="block h-px w-full" style={{ background: preview.border }} />
        </div>
        <div className="space-y-1 border-l-2 pl-2" style={{ borderColor: preview.accent }}>
          <span className="block h-1.5 w-4/5 rounded-full" style={{ background: preview.text, opacity: 0.55 }} />
          <span className="block h-1 w-3/5 rounded-full" style={{ background: preview.text, opacity: 0.3 }} />
        </div>
      </div>
    );
  }

  // Swiss Studio default wireframe
  return (
    <div
      className="flex h-16 w-full overflow-hidden rounded-lg border"
      style={{ background: preview.canvas, borderColor: preview.border }}
    >
      <div
        className="flex h-full w-6 shrink-0 flex-col gap-1 border-r p-1"
        style={{ background: preview.sidebar, borderColor: preview.border }}
      >
        <span className="h-1.5 w-full rounded-sm" style={{ background: preview.accent }} />
        <span className="h-1 w-3/4 rounded-sm bg-black/15" />
        <span className="h-1 w-3/4 rounded-sm bg-black/10" />
      </div>
      <div className="flex flex-1 flex-col justify-between p-1.5" style={{ background: preview.surface }}>
        <div className="space-y-1">
          <span className="block h-1.5 w-2/3 rounded-full bg-black/75" />
          <span className="block h-1 w-4/5 rounded-full bg-black/20" />
        </div>
        <span className="block h-2.5 w-full rounded-md border" style={{ background: preview.canvas, borderColor: preview.border }} />
      </div>
    </div>
  );
}

const COLOR_MODE_OPTIONS: ReadonlyArray<{ id: Theme; label: string; icon: typeof Sun }> = [
  { id: "light", label: "浅色", icon: Sun },
  { id: "dark", label: "深色", icon: Moon },
  { id: "system", label: "系统", icon: Monitor }
];

const LAYOUT_BADGE_LABEL: Record<UiThemeMeta["layoutMode"], string> = {
  "left-rail": "左栏",
  dock: "底部 Dock",
  topbar: "顶栏",
  "right-rail": "右栏反转",
  "zen-focus": "无框聚焦",
  "command-split": "指令双栏"
};

export function ThemeGallery({
  compact = false,
  defaultPluginStudioOpen = false,
  onSelectComplete,
  onOpenStudio
}: {
  compact?: boolean;
  defaultPluginStudioOpen?: boolean;
  onSelectComplete?: () => void;
  onOpenStudio?: (tab?: "themes" | "layout" | "header" | "plugins") => void;
}) {
  const { theme, setTheme, uiTheme, setUiTheme, allUiThemes } = useTheme();
  const pluginHost = usePluginHost();
  const { mode: localRenderMode, setMode: setLocalRenderMode, isSoftwareGpu } =
    useLocalRenderMode();
  const [category, setCategory] = useState<UiThemeCategory>("all");
  const [search, setSearch] = useState("");
  const [showStudioMarket, setShowStudioMarket] = useState(defaultPluginStudioOpen);
  const [remoteThemes, setRemoteThemes] = useState<OmniMarketplacePackageSummary[]>([]);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [remoteSearch, setRemoteSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const installedPluginIds = useMemo(() => {
    const ids = new Set<string>();
    for (const m of allUiThemes) {
      if (m.sourcePluginId) ids.add(m.sourcePluginId);
    }
    for (const p of pluginHost?.installedPlugins ?? []) {
      ids.add(p.id);
    }
    return ids;
  }, [allUiThemes, pluginHost?.installedPlugins]);

  const fetchStudioThemes = useCallback(async () => {
    const base = readStudioRegistryUrl().replace(/\/+$/, "");
    setRemoteLoading(true);
    setStatusMsg(null);
    try {
      // Avoid literal "/api" so subpath prefix proxies (e.g. /us) never rewrite external Studio URLs
      const registryPath = ["api", "registry", "packages"].join("/");
      const res = await fetch(`${base}/${registryPath}`);
      if (!res.ok) throw new Error(`连接 Studio 主题广场失败（HTTP ${res.status}）`);
      const data = (await res.json()) as { packages?: OmniMarketplacePackageSummary[] };
      const list = Array.isArray(data.packages) ? data.packages : [];
      setRemoteThemes(
        list.filter((pkg) => pkg.kind === "theme" || (pkg.manifest?.contributes?.themes?.length ?? 0) > 0)
      );
    } catch (err) {
      setStatusMsg({
        kind: "err",
        text: err instanceof Error ? err.message : "拉取 Studio 主题广场失败"
      });
    } finally {
      setRemoteLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showStudioMarket && !compact && remoteThemes.length === 0 && !remoteLoading) {
      void fetchStudioThemes();
    }
  }, [showStudioMarket, compact, remoteThemes.length, remoteLoading, fetchStudioThemes]);

  const handleUploadPackage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setStatusMsg(null);
    setBusyId("__upload__");
    try {
      if (file.name.toLowerCase().endsWith(".json")) {
        const text = await file.text();
        const res = registerCustomThemePlugin(JSON.parse(text));
        if (!res.ok) throw new Error(res.error);
        setUiTheme(res.manifest.id);
        setStatusMsg({ kind: "ok", text: `已导入并启用主题「${res.manifest.name}」` });
      } else {
        const buf = await file.arrayBuffer();
        const csrf = getCsrf();
        const res = await fetch("/api/plugins/install", {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "content-type": "application/octet-stream",
            ...(csrf ? { "x-csrf-token": csrf } : {})
          },
          body: buf
        });
        const body = (await res.json().catch(() => ({}))) as {
          error?: string;
          plugin?: { id: string; manifest?: { name?: string; contributes?: { themes?: Array<{ id: string }> } } };
        };
        if (!res.ok) throw new Error(body.error || `安装失败（HTTP ${res.status}）`);
        await pluginHost?.refreshPlugins();
        const firstThemeId = body.plugin?.manifest?.contributes?.themes?.[0]?.id;
        if (firstThemeId) setUiTheme(firstThemeId);
        setStatusMsg({
          kind: "ok",
          text: `已热安装主题包「${body.plugin?.manifest?.name ?? file.name}」`
        });
      }
    } catch (err) {
      setStatusMsg({
        kind: "err",
        text: err instanceof Error ? err.message : "导入主题包失败"
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleInstallFromStudio = async (pkg: OmniMarketplacePackageSummary) => {
    setBusyId(pkg.id);
    setStatusMsg(null);
    try {
      const base = readStudioRegistryUrl().replace(/\/+$/, "");
      const resolvedUrl = resolveRemoteDownloadUrl(base, pkg.downloadUrl);
      await api("/api/plugins/install-from-registry", {
        method: "POST",
        body: JSON.stringify({ url: resolvedUrl, registryUrl: base })
      });
      await pluginHost?.refreshPlugins();
      const firstThemeId = pkg.manifest?.contributes?.themes?.[0]?.id;
      if (firstThemeId) setUiTheme(firstThemeId);
      setStatusMsg({ kind: "ok", text: `已从 Studio 安装并切换「${pkg.name}」` });
    } catch (err) {
      setStatusMsg({
        kind: "err",
        text: err instanceof Error ? err.message : "安装主题失败"
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleUninstallTheme = async (meta: UiThemeMeta) => {
    setBusyId(meta.sourcePluginId ?? meta.id);
    setStatusMsg(null);
    try {
      if (meta.sourcePluginId) {
        await api(`/api/plugins/${encodeURIComponent(meta.sourcePluginId)}`, {
          method: "DELETE"
        });
        await pluginHost?.refreshPlugins();
      } else {
        removeCustomThemePlugin(meta.id);
      }
      if (uiTheme === meta.id) {
        setUiTheme("studio");
      }
      setStatusMsg({ kind: "ok", text: `已删除主题「${meta.name}」` });
    } catch (err) {
      setStatusMsg({
        kind: "err",
        text: err instanceof Error ? err.message : "删除主题失败"
      });
    } finally {
      setBusyId(null);
    }
  };

  const filteredThemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allUiThemes.filter((meta) => {
      if (category === "custom") {
        if (!meta.isCustom) return false;
      } else if (category !== "all" && meta.category !== category) {
        return false;
      }
      if (!q) return true;
      return `${meta.name} ${meta.enName} ${meta.badge} ${meta.description} ${meta.layoutHint} ${meta.author ?? ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [allUiThemes, category, search]);

  const filteredRemoteThemes = useMemo(() => {
    const q = remoteSearch.trim().toLowerCase();
    if (!q) return remoteThemes;
    return remoteThemes.filter((pkg) => {
      const theme0 = pkg.manifest?.contributes?.themes?.[0];
      return `${pkg.name} ${pkg.enName ?? ""} ${pkg.description} ${theme0?.name ?? ""} ${theme0?.id ?? ""} ${(pkg.tags ?? []).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [remoteThemes, remoteSearch]);

  const handleSelectColor = (next: Theme, event: React.MouseEvent<HTMLButtonElement>) => {
    setTheme(next, extractClickOrigin(event));
  };

  const handleSelectUiTheme = (next: UiThemeId, event: React.MouseEvent<HTMLButtonElement>) => {
    setUiTheme(next, extractClickOrigin(event));
    onSelectComplete?.();
  };

  const handleShuffle = (event: React.MouseEvent<HTMLButtonElement>) => {
    const picked = pickRandomUiTheme(uiTheme);
    setUiTheme(picked.id, extractClickOrigin(event));
  };

  const installedCustomCount = allUiThemes.filter((item) => item.isCustom).length;

  return (
    <div
      className={
        compact
          ? "flex min-h-0 flex-1 flex-col overflow-hidden"
          : "space-y-4"
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".omni-pkg,.zip,.json"
        className="hidden"
        onChange={(e) => void handleUploadPackage(e)}
      />

      {/* Top Controls (Pinned in compact popover so mode, shuffle & categories never scroll away) */}
      <div
        className={
          compact
            ? "shrink-0 space-y-2 border-b border-border/75 bg-popover px-3 pt-2.5 pb-2"
            : "space-y-4"
        }
      >
        {/* Header: Color Mode Segmented Control + Import .omni-pkg + Studio Marketplace */}
        <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
          <span className="text-xs font-medium text-muted-foreground">
            {compact
              ? `已载入主题 (${allUiThemes.length})`
              : `已载入主题 · 共 ${allUiThemes.length} 套（1 保底 + ${installedCustomCount} 已安装）`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {!compact ? (
            <>
              <button
                type="button"
                disabled={busyId === "__upload__"}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-card px-2.5 text-[11px] font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55 disabled:opacity-50"
              >
                {busyId === "__upload__" ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Upload className="size-3" />
                )}
                <span>导入 .omni-pkg</span>
              </button>
              <button
                type="button"
                onClick={() => setShowStudioMarket((v) => !v)}
                className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[11px] font-semibold transition-colors ${
                  showStudioMarket
                    ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                    : "border-border/80 bg-card text-foreground hover:border-[var(--live-accent-border)] hover:bg-accent/55"
                }`}
              >
                <Store className="size-3" />
                <span>{showStudioMarket ? "收起 Studio 广场" : "从 Studio 广场安装主题"}</span>
              </button>
            </>
          ) : null}

          <button
            type="button"
            onClick={handleShuffle}
            title="随机切换一套灵感主题"
            className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-card px-2 text-[11px] font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
          >
            <Shuffle className="size-3" style={{ color: "var(--live-accent)" }} />
            <span>随机</span>
          </button>

          <div
            role="radiogroup"
            aria-label="明暗模式"
            className="inline-flex rounded-lg border border-border/75 bg-muted/45 p-0.5"
          >
            {COLOR_MODE_OPTIONS.map((option) => {
              const active = theme === option.id;
              const Icon = option.icon;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={(event) => handleSelectColor(option.id, event)}
                  className={`relative inline-flex h-6 items-center gap-1 rounded-md px-2 text-[11px] font-medium transition-colors ${
                    active ? "text-foreground" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId={compact ? "theme-mode-pill-compact" : "theme-mode-pill-settings"}
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-md bg-background shadow-xs ring-1 ring-border/70"
                    />
                  ) : null}
                  <Icon className="relative z-[1] size-3" />
                  <span className="relative z-[1]">{option.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Per-Browser Local Render Performance Mode (saved ONLY in localStorage, never synced) */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-border/70 bg-muted/30 px-2 py-1">
        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          <Cpu className="size-3 shrink-0" style={{ color: "var(--live-accent)" }} />
          <span className="font-medium text-foreground">本机渲染</span>
          <span
            className={`rounded px-1 py-px font-mono text-[9.5px] ${
              isSoftwareGpu
                ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                : "bg-muted text-muted-foreground"
            }`}
            title={
              isSoftwareGpu
                ? "当前浏览器处于纯 CPU 软件渲染（无 GPU），推荐选择「自动」或「静态」，仅本机生效不同步"
                : "仅保存在当前浏览器本地，不会同步到其他电脑或手机"
            }
          >
            {isSoftwareGpu ? "无GPU · 仅本机" : "仅本机"}
          </span>
        </div>
        <div
          role="radiogroup"
          aria-label="本机浏览器渲染模式"
          className="inline-flex rounded-md border border-border/70 bg-background/70 p-0.5"
        >
          {LOCAL_RENDER_MODE_OPTIONS.map((opt) => {
            const active = localRenderMode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                data-local-render-mode={opt.id}
                title={opt.shortDesc}
                onClick={() => setLocalRenderMode(opt.id)}
                className={`rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                  active
                    ? "bg-foreground text-background shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Toast */}
      {!compact && statusMsg ? (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
            statusMsg.kind === "err"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
          }`}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="关闭提示"
            className="rounded p-0.5 opacity-75 hover:opacity-100"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Inline Studio Theme Marketplace Browser (1-click install / uninstall any of 35+ official & custom themes) */}
      {!compact && showStudioMarket ? (
        <div className="space-y-3 rounded-2xl border border-border/85 bg-muted/25 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Store className="size-4" style={{ color: "var(--live-accent)" }} />
              <span className="text-xs font-semibold text-foreground">
                Codex Omni Studio 主题广场（按需一键安装 / 卸载）
              </span>
              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                {remoteThemes.length} 套可用
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void fetchStudioThemes()}
                disabled={remoteLoading}
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-card px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                <RefreshCw className={`size-3 ${remoteLoading ? "animate-spin" : ""}`} />
                <span>刷新</span>
              </button>
              <a
                href={readStudioRegistryUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-7 items-center gap-1 rounded-lg border border-border/80 bg-card px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                <ExternalLink className="size-3" />
                <span>打开 Studio 创作台</span>
              </a>
            </div>
          </div>

          <label className="relative block">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <input
              type="text"
              value={remoteSearch}
              onChange={(e) => setRemoteSearch(e.target.value)}
              placeholder="搜索 Studio 广场 35+ 套官方与 3D 主题（如：时仪、冰原、京都、曜镜、赛博）..."
              className="h-8 w-full rounded-lg border border-border/80 bg-card pr-8 pl-8 text-xs text-foreground outline-none focus:border-[var(--live-accent)]"
            />
            {remoteSearch ? (
              <button
                type="button"
                onClick={() => setRemoteSearch("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </label>

          {remoteLoading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              <span>正在连接 Omni Studio 主题广场...</span>
            </div>
          ) : filteredRemoteThemes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/75 py-6 text-center text-xs text-muted-foreground">
              未找到匹配的远程主题包
            </div>
          ) : (
            <div className="grid max-h-[340px] grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-3">
              {filteredRemoteThemes.map((pkg) => {
                const t = pkg.manifest?.contributes?.themes?.[0];
                const installed = installedPluginIds.has(pkg.id);
                const isBusy = busyId === pkg.id;
                const matchedInstalled = installed
                  ? allUiThemes.find((m) => m.sourcePluginId === pkg.id || (t && m.id === t.id))
                  : undefined;
                return (
                  <div
                    key={pkg.id}
                    className="flex flex-col justify-between gap-2 rounded-xl border border-border/80 bg-card p-2.5"
                  >
                    <div className="space-y-1.5">
                      {t?.preview ? (
                        <div
                          className="flex h-10 items-center justify-between rounded-lg border px-2.5"
                          style={{
                            background: t.preview.canvas,
                            borderColor: t.preview.border
                          }}
                        >
                          <span
                            className="h-2 w-8 rounded-full"
                            style={{ background: t.preview.accent }}
                          />
                          <span
                            className="rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold"
                            style={{
                              background: t.preview.accentSoft,
                              color: t.preview.accent
                            }}
                          >
                            {t.badge ?? "THEME"}
                          </span>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-semibold text-foreground">
                          {t?.name ?? pkg.name}
                        </span>
                        <span className="shrink-0 font-mono text-[9.5px] text-muted-foreground">
                          v{pkg.version}
                        </span>
                      </div>
                      <p className="line-clamp-2 text-[10.5px] leading-relaxed text-muted-foreground">
                        {t?.description ?? pkg.description}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 pt-1">
                      {installed ? (
                        <>
                          {matchedInstalled ? (
                            <button
                              type="button"
                              onClick={(e) => handleSelectUiTheme(matchedInstalled.id, e)}
                              className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-2 text-[11px] font-semibold text-[var(--live-accent)]"
                            >
                              <Check className="size-3" />
                              <span>{uiTheme === matchedInstalled.id ? "使用中" : "切换使用"}</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleUninstallTheme(
                                matchedInstalled ?? {
                                  id: t?.id ?? pkg.id,
                                  name: t?.name ?? pkg.name,
                                  enName: pkg.enName ?? pkg.name,
                                  badge: "插件",
                                  category: "custom",
                                  layoutMode: "left-rail",
                                  homeStyle: "studio",
                                  chatStyle: "editorial",
                                  scene: "none",
                                  description: pkg.description,
                                  layoutHint: "",
                                  isCustom: true,
                                  sourcePluginId: pkg.id,
                                  themeColorLight: "#ffffff",
                                  themeColorDark: "#161618",
                                  preview: {
                                    canvas: "#fff",
                                    surface: "#fff",
                                    sidebar: "#fff",
                                    accent: "#111",
                                    accentSoft: "#eee",
                                    text: "#111",
                                    border: "#ddd"
                                  }
                                }
                              )
                            }
                            className="inline-flex h-7 items-center justify-center gap-1 rounded-lg border border-border/80 bg-background px-2 text-[11px] font-medium text-muted-foreground hover:border-destructive/50 hover:text-destructive disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Trash2 className="size-3" />
                            )}
                            <span>卸载</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleInstallFromStudio(pkg)}
                          className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-lg border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-2 text-[11px] font-semibold text-[var(--live-accent)] transition-opacity hover:opacity-85 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Download className="size-3" />
                          )}
                          <span>一键安装</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* Category Filter Pills + Full-Mode Search */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="主题分类筛选"
          className={
            compact
              ? "flex flex-wrap items-center gap-1"
              : "no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5"
          }
        >
          {UI_THEME_CATEGORIES.map((cat) => {
            const count =
              cat.id === "all"
                ? allUiThemes.length
                : cat.id === "custom"
                  ? allUiThemes.filter((item) => item.isCustom).length
                  : allUiThemes.filter((item) => item.category === cat.id).length;
            if (cat.id !== "all" && count === 0 && compact) return null;
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border font-medium transition-colors ${
                  compact ? "h-6 px-2 text-[10.5px]" : "h-7 px-2.5 text-[11px]"
                } ${
                  active
                    ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                    : "border-border/70 bg-card/70 text-muted-foreground hover:border-foreground/25 hover:text-foreground"
                }`}
              >
                <span>{cat.label}</span>
                <span className="font-mono text-[9.5px] opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        {!compact ? (
          <label className="flex h-8 w-full items-center gap-2 rounded-lg border border-border/80 bg-card px-2.5 text-xs focus-within:border-[var(--live-accent)] sm:w-56">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="搜索风格、配色或布局…"
              className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-xs"
            />
            {search ? (
              <button
                type="button"
                aria-label="清空主题搜索"
                onClick={() => setSearch("")}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-3" />
              </button>
            ) : null}
          </label>
        ) : null}
      </div>
      </div>

      {/* Multi-Theme Visual Cards (Only this middle region scrolls in compact popover) */}
      <div
        className={
          compact
            ? "min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2.5"
            : ""
        }
      >
      {filteredThemes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 py-8 text-center text-xs text-muted-foreground">
          {category === "custom"
            ? "还没有安装第三方主题插件，点击右上角「创作/导入插件」即可一键生成模板或导入 JSON"
            : "没有找到匹配的主题风格"}
        </div>
      ) : (
        <div
          className={
            compact
              ? "grid grid-cols-2 gap-2"
              : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
          }
        >
          {filteredThemes.map((meta) => {
            const active = uiTheme === meta.id;
            return (
              <div key={meta.id} className="group relative min-w-0">
                <button
                  type="button"
                  aria-pressed={active}
                  data-theme-card={meta.id}
                  onClick={(event) => handleSelectUiTheme(meta.id, event)}
                  className={`relative flex w-full min-w-0 flex-col gap-2 rounded-xl border p-2 text-left transition-all duration-200 hover:-translate-y-0.5 ${
                    active
                      ? "border-[var(--live-accent)] bg-accent/40 ring-1 ring-[var(--live-accent-border)] shadow-sm"
                      : "border-border/75 bg-card/70 hover:border-foreground/25 hover:bg-accent/25"
                  }`}
                >
                  <div className="relative w-full">
                    <MiniThemeWireframe meta={meta} />
                    {active ? (
                      <span
                        className="absolute right-1.5 top-1.5 grid size-5 place-items-center rounded-full text-white shadow-sm"
                        style={{ backgroundColor: "var(--live-accent)" }}
                      >
                        <Check className="size-3 stroke-[2.5]" />
                      </span>
                    ) : null}
                    {!compact ? (
                      <span className="absolute bottom-1 left-1.5 rounded bg-black/55 px-1.5 py-0.5 font-mono text-[9px] text-white backdrop-blur-xs">
                        {LAYOUT_BADGE_LABEL[meta.layoutMode]}
                      </span>
                    ) : null}
                    {meta.liveFxLabel ? (
                      <span
                        className="absolute bottom-1 right-1.5 rounded px-1.5 py-0.5 font-mono text-[8.5px] font-medium text-white backdrop-blur-xs"
                        style={{ background: "rgba(0,0,0,0.58)" }}
                      >
                        {meta.liveFxLabel}
                      </span>
                    ) : null}
                  </div>
                  <div className="min-w-0 space-y-0.5 px-0.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-semibold text-foreground">
                        {meta.name}
                      </span>
                      <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">
                        {meta.badge}
                      </span>
                    </div>
                    <p className="line-clamp-1 text-[10.5px] text-muted-foreground">
                      {compact ? meta.layoutHint : meta.description}
                    </p>
                  </div>
                </button>

                {meta.isCustom ? (
                  <button
                    type="button"
                    disabled={busyId === (meta.sourcePluginId ?? meta.id)}
                    aria-label={`卸载主题插件 ${meta.name}`}
                    title="删除并卸载该主题"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleUninstallTheme(meta);
                    }}
                    className="absolute left-3 top-3 inline-flex h-6 items-center gap-1 rounded-full bg-black/70 px-2 text-[10px] font-medium text-white opacity-95 shadow-xs backdrop-blur-xs transition-colors hover:bg-destructive disabled:opacity-50"
                  >
                    {busyId === (meta.sourcePluginId ?? meta.id) ? (
                      <Loader2 className="size-3 animate-spin" />
                    ) : (
                      <Trash2 className="size-3" />
                    )}
                    {!compact ? <span>删除</span> : null}
                  </button>
                ) : null}
              </div>
            );
          })}

          {!compact && installedCustomCount === 0 && !showStudioMarket ? (
            <button
              type="button"
              onClick={() => setShowStudioMarket(true)}
              className="flex min-h-[132px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border/85 bg-muted/20 p-4 text-center transition-colors hover:border-[var(--live-accent)] hover:bg-[var(--live-accent-soft)]/40 sm:col-span-2 lg:col-span-3"
            >
              <Store className="size-5" style={{ color: "var(--live-accent)" }} />
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-foreground">
                  从 Codex Omni Studio 安装更多主题（35+ 套官方与 3D 视效）
                </div>
                <p className="text-[11px] text-muted-foreground">
                  宿主仅内置 1 套保底「极简工作室」，所有其他主题均按需安装、自由管理、随时一键删除
                </p>
              </div>
            </button>
          ) : null}
        </div>
      )}

      </div>

      {/* Fixed Bottom Action Dock in Compact Popover: Always visible without scrolling! */}
      {compact && onOpenStudio ? (
        <div
          data-theme-popover-dock="true"
          className="grid shrink-0 grid-cols-[minmax(0,1fr)_auto_auto_auto] gap-1.5 border-t border-border/80 bg-popover px-3 py-2.5"
        >
          <button
            type="button"
            onClick={() => onOpenStudio("themes")}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-muted/50 px-2 py-2 text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
          >
            <Maximize2 className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
            <span className="truncate">{allUiThemes.length} 套工坊</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio("layout")}
            title="控制侧栏、顶栏、工作台与对话布局样式"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-card px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
          >
            <LayoutGrid className="size-3.5" style={{ color: "var(--live-accent)" }} />
            <span>布局</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio("header")}
            title="自定义顶栏形态与组件"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-card px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
          >
            <SlidersHorizontal className="size-3.5" style={{ color: "var(--live-accent)" }} />
            <span>顶栏</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenStudio("plugins")}
            title="创作或导入第三方主题插件"
            className="inline-flex items-center gap-1 rounded-xl border border-border/80 bg-card px-2.5 py-2 text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
          >
            <Puzzle className="size-3.5" style={{ color: "var(--live-accent)" }} />
            <span>插件</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
