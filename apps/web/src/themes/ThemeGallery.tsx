import { useMemo, useState } from "react";
import {
  Check,
  Maximize2,
  Monitor,
  Moon,
  Search,
  Shuffle,
  Sparkles,
  Sun,
  X
} from "lucide-react";
import { motion } from "motion/react";
import { useTheme, type Theme } from "@/context/theme-provider";
import {
  extractClickOrigin,
  pickRandomUiTheme,
  UI_THEME_CATEGORIES,
  UI_THEMES,
  type UiThemeCategory,
  type UiThemeId,
  type UiThemeMeta
} from "@/themes/registry";

function MiniThemeWireframe({ meta }: { meta: UiThemeMeta }) {
  const { preview, id, layoutMode, homeStyle } = meta;

  // Neo-Brutalist & Swiss Print poster wireframes
  if (id === "brutalist" || id === "swiss-print") {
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
        {/* Horizon Sun */}
        <span
          className="pointer-events-none absolute top-2 size-7 rounded-full"
          style={{
            background: "linear-gradient(180deg, #fbbf24 0%, #ff2e93 70%, transparent 100%)",
            opacity: 0.85
          }}
        />
        {/* Retro Grid Floor */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-7"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(0,240,255,0.35) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,46,147,0.38) 1px, transparent 1px)",
            backgroundSize: "9px 6px"
          }}
        />
        <span className="relative z-[1] h-1.5 w-10 rounded-full bg-white/85" />
        {/* Bottom Floating Dock */}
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

  // Midnight Cosmos & Abyssal Ocean orbital wireframe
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
          <span className="self-start h-1.5 w-10 rounded-full bg-white/80" />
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
          <span
            className="h-2 w-10 rounded-full"
            style={{ background: preview.text, opacity: 0.75 }}
          />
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
          <span
            className="h-1.5 w-5 rounded-sm"
            style={{ background: preview.text, opacity: 0.25 }}
          />
          <span
            className="ml-auto h-1.5 w-4 rounded-sm"
            style={{ background: preview.text, opacity: 0.25 }}
          />
        </div>
        <div className="grid flex-1 grid-cols-3 gap-1 p-1.5">
          <span
            className="col-span-2 rounded border"
            style={{ background: preview.surface, borderColor: preview.border }}
          />
          <span
            className="rounded border"
            style={{ background: preview.surface, borderColor: preview.border }}
          />
        </div>
      </div>
    );
  }

  // Right-Rail Cockpit, Obsidian Gold & Solar Flare mirrored layout wireframe
  if (layoutMode === "right-rail") {
    return (
      <div
        className="flex h-16 w-full overflow-hidden rounded-lg border"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="flex flex-1 flex-col justify-between p-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className="size-4 rounded-full border-2"
              style={{ borderColor: preview.accent }}
            />
            <div className="space-y-1">
              <span
                className="block h-1.5 w-12 rounded-full"
                style={{ background: preview.text, opacity: 0.65 }}
              />
              <span
                className="block h-1 w-8 rounded-full"
                style={{ background: preview.text, opacity: 0.3 }}
              />
            </div>
          </div>
          <span
            className="block h-3 w-full rounded border"
            style={{ background: preview.surface, borderColor: preview.border }}
          />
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

  // Spatial Glass & Liquid Prism floating islands wireframe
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
            <span
              className="block h-2.5 w-full rounded-md border"
              style={{ background: preview.accentSoft, borderColor: preview.border }}
            />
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
          <div
            className="h-7 rounded-[2px] border p-1"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="block h-1 w-3/4 rounded-[1px]" style={{ background: preview.accent }} />
            <span className="mt-1 block h-1 w-1/2 rounded-[1px] bg-white/25" />
          </div>
          <div
            className="h-7 rounded-[2px] border p-1"
            style={{ background: preview.surface, borderColor: preview.border }}
          >
            <span className="block h-1 w-2/3 rounded-[1px] bg-white/40" />
            <span className="mt-1 block h-1 w-1/2 rounded-[1px] bg-white/20" />
          </div>
        </div>
      </div>
    );
  }

  // Zen Paper & Matcha Wabi-Sabi editorial wireframe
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
      <div
        className="flex flex-1 flex-col justify-between p-1.5"
        style={{ background: preview.surface }}
      >
        <div className="space-y-1">
          <span className="block h-1.5 w-2/3 rounded-full bg-black/75" />
          <span className="block h-1 w-4/5 rounded-full bg-black/20" />
        </div>
        <span
          className="block h-2.5 w-full rounded-md border"
          style={{ background: preview.canvas, borderColor: preview.border }}
        />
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
  "right-rail": "右栏反转"
};

const LIVE_FX_LABEL: Partial<Record<UiThemeId, string>> = {
  cosmos: "✦ 实时星海流星",
  vaporwave: "✦ 3D 霓虹网格",
  sakura: "✦ 实时落樱",
  cyber: "✦ 数字光雨",
  "neon-tokyo": "✦ 涩谷霓虹雨",
  ocean: "✦ 深海光柱",
  solar: "✦ 熔岩余烬",
  aurora: "✦ 流动极光",
  "liquid-prism": "✦ 旋转虹彩光环",
  dock: "✦ 暮光流丝",
  "obsidian-gold": "✦ 浮金流光"
};

export function ThemeGallery({
  compact = false,
  onSelectComplete,
  onOpenStudio
}: {
  compact?: boolean;
  onSelectComplete?: () => void;
  onOpenStudio?: () => void;
}) {
  const { theme, setTheme, uiTheme, setUiTheme } = useTheme();
  const [category, setCategory] = useState<UiThemeCategory>("all");
  const [search, setSearch] = useState("");

  const filteredThemes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return UI_THEMES.filter((meta) => {
      if (category !== "all" && meta.category !== category) return false;
      if (!q) return true;
      return `${meta.name} ${meta.enName} ${meta.badge} ${meta.description} ${meta.layoutHint}`
        .toLowerCase()
        .includes(q);
    });
  }, [category, search]);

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

  return (
    <div className={compact ? "space-y-2.5 p-1" : "space-y-4"}>
      {/* Header: Color Mode Segmented Control + Random Shuffle */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="size-3.5 shrink-0" style={{ color: "var(--live-accent)" }} />
          <span className="text-xs font-medium text-muted-foreground">
            {compact ? `主题 (${UI_THEMES.length})` : `外观与主题工坊 · 共 ${UI_THEMES.length} 套`}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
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

      {/* Category Filter Pills + Full-Mode Search */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="主题分类筛选"
          className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5"
        >
          {UI_THEME_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            const count =
              cat.id === "all"
                ? UI_THEMES.length
                : UI_THEMES.filter((item) => item.category === cat.id).length;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-full border px-2.5 text-[11px] font-medium transition-colors ${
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

      {/* Multi-Theme Visual Cards */}
      {filteredThemes.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border/80 py-8 text-center text-xs text-muted-foreground">
          没有找到匹配的主题风格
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
              <button
                key={meta.id}
                type="button"
                aria-pressed={active}
                data-theme-card={meta.id}
                onClick={(event) => handleSelectUiTheme(meta.id, event)}
                className={`group relative flex min-w-0 flex-col gap-2 rounded-xl border p-2 text-left transition-all duration-200 hover:-translate-y-0.5 ${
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
                  {LIVE_FX_LABEL[meta.id] ? (
                    <span
                      className="absolute bottom-1 right-1.5 rounded px-1.5 py-0.5 font-mono text-[8.5px] font-medium text-white backdrop-blur-xs"
                      style={{ background: "rgba(0,0,0,0.58)" }}
                    >
                      {LIVE_FX_LABEL[meta.id]}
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
            );
          })}
        </div>
      )}

      {/* Compact Popover Footer: Open Full 20-Theme Studio */}
      {compact && onOpenStudio ? (
        <button
          type="button"
          onClick={onOpenStudio}
          className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-border/80 bg-muted/45 py-2 text-xs font-medium text-foreground transition-colors hover:border-[var(--live-accent-border)] hover:bg-accent/55"
        >
          <Maximize2 className="size-3.5" style={{ color: "var(--live-accent)" }} />
          <span>展开 {UI_THEMES.length} 套主题工坊</span>
        </button>
      ) : null}
    </div>
  );
}
