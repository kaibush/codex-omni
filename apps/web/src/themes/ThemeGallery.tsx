import { Check, Monitor, Moon, Sparkles, Sun } from "lucide-react";
import { motion } from "motion/react";
import { useTheme, type Theme } from "@/context/theme-provider";
import {
  extractClickOrigin,
  UI_THEMES,
  type UiThemeId,
  type UiThemeMeta
} from "@/themes/registry";

function MiniThemeWireframe({ meta }: { meta: UiThemeMeta }) {
  const { preview, id } = meta;

  if (id === "dock") {
    return (
      <div
        className="relative flex h-16 w-full flex-col items-center justify-between overflow-hidden rounded-lg p-1.5"
        style={{ background: preview.canvas }}
      >
        <div className="flex flex-col items-center gap-0.5 pt-0.5">
          <span className="h-2 w-10 rounded-full bg-white/80" />
          <div className="mt-1 flex gap-1">
            <span className="size-3 rounded-[4px]" style={{ background: preview.accent }} />
            <span className="size-3 rounded-[4px] bg-sky-400/80" />
            <span className="size-3 rounded-[4px] bg-amber-400/80" />
            <span className="size-3 rounded-[4px] bg-emerald-400/80" />
          </div>
        </div>
        {/* Bottom Floating Dock Bar */}
        <div
          className="flex h-3.5 items-center gap-1 rounded-full border px-2"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-1.5 rounded-full bg-white/75" />
          <span className="size-2 rounded-full" style={{ background: preview.accent }} />
          <span className="size-1.5 rounded-full bg-white/60" />
          <span className="size-1.5 rounded-full bg-white/60" />
        </div>
      </div>
    );
  }

  if (id === "topbar") {
    return (
      <div
        className="flex h-16 w-full flex-col overflow-hidden rounded-lg border"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        {/* Full-Width Top Navigation Bar (NO left sidebar!) */}
        <div
          className="flex h-4 w-full items-center gap-1 border-b px-1.5"
          style={{ background: preview.surface, borderColor: preview.border }}
        >
          <span className="size-2 rounded-sm" style={{ background: preview.accent }} />
          <span className="h-1.5 w-6 rounded-sm" style={{ background: preview.accentSoft }} />
          <span className="h-1.5 w-5 rounded-sm bg-black/15" />
          <span className="ml-auto h-1.5 w-4 rounded-sm bg-black/15" />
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

  if (id === "bento") {
    return (
      <div
        className="flex h-16 w-full overflow-hidden rounded-lg border"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        {/* Main stage on LEFT */}
        <div className="flex flex-1 flex-col justify-between p-1.5">
          <div className="flex items-center gap-1.5">
            <span
              className="size-4 rounded-full border-2"
              style={{ borderColor: preview.accent }}
            />
            <div className="space-y-1">
              <span className="block h-1.5 w-12 rounded-full bg-white/60" />
              <span className="block h-1 w-8 rounded-full bg-white/25" />
            </div>
          </div>
          <span
            className="block h-3 w-full rounded border"
            style={{ background: preview.surface, borderColor: preview.border }}
          />
        </div>
        {/* Reversed Control Tower on RIGHT */}
        <div
          className="flex h-full w-6 shrink-0 flex-col gap-1 border-l p-1"
          style={{ background: preview.sidebar, borderColor: preview.border }}
        >
          <span className="h-1.5 w-full rounded-sm" style={{ background: preview.accent }} />
          <span className="h-1 w-3/4 rounded-sm bg-white/25" />
          <span className="h-1 w-3/4 rounded-sm bg-white/15" />
        </div>
      </div>
    );
  }

  if (id === "aurora") {
    return (
      <div
        className="relative flex h-16 w-full gap-1.5 overflow-hidden rounded-lg p-1.5"
        style={{ background: preview.canvas }}
      >
        <div
          className="pointer-events-none absolute -right-3 -top-3 size-12 rounded-full blur-md"
          style={{ background: "rgba(56,189,248,0.55)" }}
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
            <span className="h-1 w-10 rounded-full bg-white/50" />
          </div>
          <div className="space-y-1">
            <span className="block h-1.5 w-3/4 rounded-full bg-white/30" />
            <span
              className="block h-2.5 w-full rounded-md border"
              style={{ background: preview.accentSoft, borderColor: preview.border }}
            />
          </div>
        </div>
      </div>
    );
  }

  if (id === "cyber") {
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

  if (id === "zen") {
    return (
      <div
        className="flex h-16 w-full flex-col justify-between overflow-hidden rounded-lg border px-3 py-2"
        style={{ background: preview.canvas, borderColor: preview.border }}
      >
        <div className="space-y-1">
          <span className="block h-1.5 w-1/2 rounded-full" style={{ background: preview.text, opacity: 0.7 }} />
          <span className="block h-px w-full" style={{ background: preview.border }} />
        </div>
        <div
          className="space-y-1 border-l-2 pl-2"
          style={{ borderColor: preview.accent }}
        >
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
  { id: "system", label: "跟随系统", icon: Monitor }
];

export function ThemeGallery({
  compact = false,
  onSelectComplete
}: {
  compact?: boolean;
  onSelectComplete?: () => void;
}) {
  const { theme, setTheme, uiTheme, setUiTheme } = useTheme();

  const handleSelectColor = (
    next: Theme,
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    setTheme(next, extractClickOrigin(event));
  };

  const handleSelectUiTheme = (
    next: UiThemeId,
    event: React.MouseEvent<HTMLButtonElement>
  ) => {
    setUiTheme(next, extractClickOrigin(event));
    onSelectComplete?.();
  };

  return (
    <div className={compact ? "space-y-3 p-1" : "space-y-4"}>
      {/* Color Mode Segmented Control */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <Sparkles className="size-3.5" style={{ color: "var(--live-accent)" }} />
          <span>明暗模式</span>
        </span>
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
                className={`relative inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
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

      {/* Multi-Theme Visual Cards */}
      <div className={compact ? "grid grid-cols-2 gap-2" : "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"}>
        {UI_THEMES.map((meta) => {
          const active = uiTheme === meta.id;
          return (
            <button
              key={meta.id}
              type="button"
              aria-pressed={active}
              data-theme-card={meta.id}
              onClick={(event) => handleSelectUiTheme(meta.id, event)}
              className={`group relative flex flex-col gap-2 rounded-xl border p-2 text-left transition-all duration-200 hover:-translate-y-0.5 ${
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
    </div>
  );
}
