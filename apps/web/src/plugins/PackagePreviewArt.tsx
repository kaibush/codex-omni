import type { OmniMarketplacePackageSummary } from "@codex-omni/plugin-sdk";
import { Activity, Database, PanelLeft, Sparkles } from "lucide-react";
import { useState } from "react";

const LAYOUT_LABELS: Record<string, string> = {
  "left-rail": "左栏",
  "right-rail": "右栏反转",
  dock: "底部 Dock",
  topbar: "顶栏导航",
  "zen-focus": "无框聚焦",
  "command-split": "指令双栏"
};

const IMAGE_ASSET =
  /^asset:\/\/([a-z0-9_-]+(?:\/[a-z0-9_-][a-z0-9._-]*)*\.(?:svg|webp|png|jpe?g|gif|avif))$/i;

function previewImageSources(registryUrl: string | undefined, pkg: OmniMarketplacePackageSummary) {
  const media = pkg.manifest?.contributes?.themes?.[0]?.layoutConfig?.canvasBgMedia;
  if (!registryUrl || typeof media !== "string") return [];
  const file = IMAGE_ASSET.exec(media)?.[1];
  if (!file || file.includes("..")) return [];

  const base = registryUrl.replace(/\/+$/, "");
  const sources: string[] = [];
  if (pkg.id && pkg.version) {
    const id = encodeURIComponent(pkg.id);
    const version = encodeURIComponent(pkg.version);
    const hash = pkg.sha256 ? `?h=${encodeURIComponent(pkg.sha256.slice(0, 8))}` : "";
    sources.push(`${base}/api/registry/packages/${id}/${version}/assets/${file}${hash}`);
  }
  // Older Studio deployments only served bundled illustrations as static files.
  if (/^illustrations\/[a-z0-9-]+\.svg$/.test(file)) sources.push(`${base}/${file}`);
  return sources;
}

export function PackagePreviewArt({
  pkg,
  registryUrl,
  className = "h-24"
}: {
  pkg: OmniMarketplacePackageSummary;
  registryUrl?: string;
  className?: string;
}) {
  const theme = pkg.manifest?.contributes?.themes?.[0];
  // Each catalog sync supplies fresh package objects, so failed previews can retry.
  const [retry, setRetry] = useState<{ pkg: OmniMarketplacePackageSummary; index: number }>();
  const index = retry?.pkg === pkg ? retry.index : 0;
  const src = previewImageSources(registryUrl, pkg)[index];
  if (src) {
    return (
      <img
        key={src}
        loading="lazy"
        src={src}
        alt=""
        onError={() => setRetry({ pkg, index: index + 1 })}
        className={`w-full rounded-xl object-cover ${className}`}
      />
    );
  }

  // Real mini-shell preview for Theme packages
  if (theme?.preview) {
    const p = theme.preview;
    const layoutText = LAYOUT_LABELS[theme.layoutMode] ?? theme.layoutMode;
    return (
      <div
        aria-hidden="true"
        className={`relative flex w-full items-stretch overflow-hidden rounded-xl border p-2.5 ${className}`}
        style={{
          background: p.canvas,
          borderColor: p.border
        }}
      >
        {/* Subtle decorative ambient glow */}
        <span
          className="pointer-events-none absolute -right-6 -top-8 size-24 rounded-full opacity-55 blur-xl"
          style={{ background: p.accentSoft }}
        />

        {/* Mini App Window */}
        <div
          className={`relative z-[1] flex w-full gap-1.5 overflow-hidden rounded-lg border p-1.5 shadow-sm ${
            theme.layoutMode === "right-rail" ? "flex-row-reverse" : ""
          }`}
          style={{
            background: p.surface,
            borderColor: p.border
          }}
        >
          {/* Sidebar rail (for left/right/command-split) */}
          {theme.layoutMode === "left-rail" ||
          theme.layoutMode === "right-rail" ||
          theme.layoutMode === "command-split" ? (
            <div
              className="flex w-[26%] shrink-0 flex-col gap-1 rounded-md border p-1.5"
              style={{
                background: p.sidebar,
                borderColor: p.border
              }}
            >
              <span
                className="h-1.5 w-3/4 rounded-full"
                style={{ background: p.accent }}
              />
              <span
                className="h-1 w-full rounded-full opacity-30"
                style={{ background: p.text }}
              />
              <span
                className="h-1 w-4/5 rounded-full opacity-20"
                style={{ background: p.text }}
              />
              <span
                className="mt-auto h-1.5 w-2/3 rounded-full opacity-25"
                style={{ background: p.text }}
              />
            </div>
          ) : null}

          {/* Main Workspace Area */}
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 px-1 py-0.5">
            {theme.layoutMode === "topbar" ? (
              <div
                className="flex h-3 items-center justify-between rounded-full border px-1.5"
                style={{ background: p.sidebar, borderColor: p.border }}
              >
                <span className="size-1.5 rounded-full" style={{ background: p.accent }} />
                <div className="flex items-center gap-1">
                  <span className="h-1 w-4 rounded-full opacity-35" style={{ background: p.text }} />
                  <span className="h-1 w-4 rounded-full opacity-20" style={{ background: p.text }} />
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-1">
                <span
                  className="truncate text-[10px] font-semibold leading-none"
                  style={{ color: p.text }}
                >
                  {theme.name}
                </span>
                <span
                  className="shrink-0 rounded-full px-1.5 py-0.5 text-[8.5px] font-semibold leading-none"
                  style={{
                    background: p.accentSoft,
                    color: p.accent
                  }}
                >
                  {theme.badge ?? layoutText}
                </span>
              </div>
            )}

            <div className="space-y-1">
              <span
                className="block h-1.5 w-4/5 rounded-full opacity-28"
                style={{ background: p.text }}
              />
              <span
                className="block h-1 w-3/5 rounded-full opacity-18"
                style={{ background: p.text }}
              />
            </div>

            {theme.layoutMode === "dock" ? (
              <div
                className="mx-auto flex h-3.5 w-2/3 items-center justify-center gap-1.5 rounded-full border px-2"
                style={{ background: p.sidebar, borderColor: p.border }}
              >
                <span className="size-1.5 rounded-full" style={{ background: p.accent }} />
                <span className="size-1.5 rounded-full opacity-35" style={{ background: p.text }} />
                <span className="size-1.5 rounded-full opacity-35" style={{ background: p.text }} />
                <span className="size-1.5 rounded-full opacity-35" style={{ background: p.text }} />
              </div>
            ) : (
              <div
                className="flex h-3.5 items-center justify-end rounded-full border px-0.5"
                style={{ background: p.accentSoft, borderColor: p.border }}
              >
                <span
                  className="h-2.5 w-5 rounded-full"
                  style={{ background: p.accent }}
                />
              </div>
            )}
          </div>
        </div>

        {/* Bottom-left live FX tag when declared */}
        {theme.liveFxLabel ? (
          <span
            className="absolute bottom-2 left-2 z-[2] inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-medium leading-none backdrop-blur-sm"
            style={{
              background: p.isDarkBias ? "rgba(10,12,18,0.68)" : "rgba(255,255,255,0.82)",
              borderColor: p.border,
              color: p.isDarkBias ? "#f8fafc" : "#0f172a"
            }}
          >
            <Sparkles className="size-2.5" style={{ color: p.accent }} />
            <span>{theme.liveFxLabel.replace(/^✦\s*/, "")}</span>
          </span>
        ) : null}
      </div>
    );
  }

  // Bespoke mini-UI preview for Sidebar / Region Override packages
  if (pkg.kind === "ui-region" || pkg.category === "layout-sidebar") {
    return (
      <div
        aria-hidden="true"
        className={`relative flex w-full items-stretch overflow-hidden rounded-xl border border-border/70 bg-gradient-to-br from-teal-500/10 via-card to-muted/60 p-2.5 ${className}`}
      >
        <div className="flex w-full gap-2 rounded-lg border border-border/75 bg-card/90 p-1.5 shadow-2xs">
          <div className="flex w-[34%] flex-col gap-1 rounded-md border border-teal-500/30 bg-teal-500/10 p-1.5">
            <div className="flex items-center gap-1">
              <PanelLeft className="size-2.5 text-teal-600 dark:text-teal-300" />
              <span className="h-1.5 flex-1 rounded-full bg-teal-600/70 dark:bg-teal-400/70" />
            </div>
            <div className="flex gap-1 pt-0.5">
              <span className="size-2 rounded-full bg-teal-500/75" />
              <span className="size-2 rounded-full bg-amber-500/70" />
              <span className="size-2 rounded-full bg-rose-500/65" />
            </div>
            <span className="mt-auto h-1.5 w-full rounded-full bg-foreground/15" />
          </div>
          <div className="flex flex-1 flex-col justify-center gap-1.5 px-1">
            <span className="h-2 w-3/4 rounded-full bg-foreground/15" />
            <span className="h-1.5 w-1/2 rounded-full bg-foreground/10" />
            <span className="h-3 w-full rounded-full bg-muted" />
          </div>
        </div>
      </div>
    );
  }

  // Bespoke mini-UI preview for Right Workbench View packages
  if (pkg.kind === "workbench" || pkg.category === "workbench-tool") {
    return (
      <div
        aria-hidden="true"
        className={`relative flex w-full items-stretch overflow-hidden rounded-xl border border-border/70 bg-gradient-to-br from-emerald-500/10 via-card to-muted/60 p-2.5 ${className}`}
      >
        <div className="flex w-full flex-col justify-between rounded-lg border border-border/75 bg-card/95 p-2 shadow-2xs">
          <div className="flex items-center gap-1">
            <span className="rounded-full bg-muted px-2 py-0.5 text-[9px] text-muted-foreground">文件</span>
            <span className="rounded-full bg-muted px-2 py-0.5 text-[9px] text-muted-foreground">终端</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[9px] font-semibold text-emerald-700 dark:text-emerald-300">
              <Database className="size-2.5" />
              SQL / HTTP
            </span>
          </div>
          <div className="space-y-1 font-mono text-[9px] text-muted-foreground">
            <div className="truncate text-foreground/80">SELECT id, status FROM sessions LIMIT 8;</div>
            <div className="font-semibold text-emerald-600 dark:text-emerald-400">200 OK · 4.2ms · 8 rows</div>
          </div>
        </div>
      </div>
    );
  }

  // Bespoke mini-UI preview for Statusbar / Full-Stack Telemetry packages
  return (
    <div
      aria-hidden="true"
      className={`relative flex w-full items-stretch overflow-hidden rounded-xl border border-border/70 bg-gradient-to-br from-slate-900 via-slate-800 to-zinc-900 p-2.5 ${className}`}
    >
      <div className="flex w-full flex-col justify-between rounded-lg border border-white/10 bg-white/5 p-2 text-white">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2 py-0.5 text-[9px] font-semibold text-emerald-300">
            <Activity className="size-2.5" />
            LIVE TELEMETRY
          </span>
          <span className="font-mono text-[9px] text-white/60">CLIENT + RPC</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="rounded-md bg-white/5 p-1.5">
            <div className="text-[8px] text-white/55">GPU VRAM</div>
            <div className="font-mono text-[10px] font-semibold text-white">18.4 / 24 GB</div>
          </div>
          <div className="rounded-md bg-white/5 p-1.5">
            <div className="text-[8px] text-white/55">THROUGHPUT</div>
            <div className="font-mono text-[10px] font-semibold text-amber-300">142 tok/s</div>
          </div>
        </div>
      </div>
    </div>
  );
}
