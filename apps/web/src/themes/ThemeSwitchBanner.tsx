import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Sparkles } from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { getUiThemeMeta, type UiThemeMeta } from "./registry";

const LAYOUT_SHORT: Record<UiThemeMeta["layoutMode"], string> = {
  "left-rail": "经典左栏",
  dock: "零侧栏 · Dock",
  topbar: "顶栏工程",
  "right-rail": "右栏镜像",
  "zen-focus": "无框聚焦",
  "command-split": "指令双栏"
};

/**
 * Cinematic "drive-mode" HUD announcement pill that glides in briefly at
 * top-center whenever the user switches uiTheme, reinforcing each theme's
 * visual identity, material signature, and layout architecture.
 */
export function ThemeSwitchBanner() {
  const { uiTheme, uiThemeSwitchVersion } = useTheme();
  const prevTheme = useRef(uiTheme);
  const prevSwitchVersion = useRef(uiThemeSwitchVersion);
  const [shownMeta, setShownMeta] = useState<UiThemeMeta | null>(null);

  useEffect(() => {
    const userSwitched = prevSwitchVersion.current !== uiThemeSwitchVersion;
    prevSwitchVersion.current = uiThemeSwitchVersion;
    const themeChanged = prevTheme.current !== uiTheme;
    prevTheme.current = uiTheme;
    if (!userSwitched || !themeChanged) {
      setShownMeta(null);
      return;
    }
    const meta = getUiThemeMeta(uiTheme);
    setShownMeta(meta);
    const timer = window.setTimeout(() => {
      setShownMeta((curr) => (curr?.id === meta.id ? null : curr));
    }, 1850);
    return () => window.clearTimeout(timer);
  }, [uiTheme, uiThemeSwitchVersion]);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-14 z-50 flex justify-center px-4 sm:top-16"
    >
      <AnimatePresence mode="wait">
        {shownMeta ? (
          <motion.div
            key={shownMeta.id}
            initial={{ opacity: 0, y: -14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            className="flex max-w-full items-center gap-2.5 rounded-full border border-border/85 bg-popover/92 px-3.5 py-1.5 shadow-2xl backdrop-blur-xl"
            style={{
              boxShadow: `0 16px 40px -12px color-mix(in oklab, ${shownMeta.preview.accent} 45%, rgba(0,0,0,0.45))`
            }}
          >
            <span
              className="grid size-6 shrink-0 place-items-center rounded-full"
              style={{
                background: shownMeta.preview.accentSoft,
                color: shownMeta.preview.accent
              }}
            >
              <Sparkles className="size-3.5" />
            </span>
            <div className="flex min-w-0 items-baseline gap-2">
              <span className="truncate text-xs font-semibold text-foreground">
                {shownMeta.name}
              </span>
              <span className="hidden truncate font-mono text-[10px] uppercase tracking-wider text-muted-foreground sm:inline">
                {shownMeta.enName}
              </span>
            </div>
            <span
              className="shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium"
              style={{
                background: shownMeta.preview.accentSoft,
                color: shownMeta.preview.accent
              }}
            >
              {LAYOUT_SHORT[shownMeta.layoutMode]}
            </span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
