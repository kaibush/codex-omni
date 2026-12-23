import { useTheme } from "@/context/theme-provider";
import { getUiThemeMeta } from "./registry";
import { ThemeSceneCanvas, type ActiveSceneKind } from "./ThemeSceneCanvas";

/**
 * Restrained ambient backdrop:
 * - Curated built-in themes keep clean flat/stepped surfaces (zero rainbow/neon noise).
 * - Spatial Dock uses a subtle single-hue architectural tonal light field (<= 6% contrast).
 * - Third-party theme plugins declaring a `scene` still render full generative Canvas worlds.
 */
export function WorkspaceAmbientBackdrop() {
  const { uiTheme, resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";
  const meta = getUiThemeMeta(uiTheme);

  if (meta.scene !== "none") {
    return (
      <ThemeSceneCanvas scene={meta.scene as ActiveSceneKind} resolvedTheme={resolvedTheme} />
    );
  }

  if (uiTheme === "dock") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? "radial-gradient(100% 70% at 50% 0%, rgba(148, 163, 184, 0.08) 0%, transparent 65%), #0f1219"
            : "radial-gradient(100% 70% at 50% 0%, rgba(37, 99, 235, 0.05) 0%, transparent 65%), #eef2f6"
        }}
      />
    );
  }

  return null;
}
