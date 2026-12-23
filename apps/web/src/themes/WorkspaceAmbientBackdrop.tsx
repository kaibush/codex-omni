import { useTheme } from "@/context/theme-provider";
import { getUiThemeMeta } from "./registry";
import { ThemeSceneCanvas, type ActiveSceneKind } from "./ThemeSceneCanvas";

/**
 * Materiality & Atmospheric Backdrop Layer:
 * - `dock`: rich architectural coastal-mist / midnight-basalt light field so frosted glass genuinely refracts.
 * - `zen`: subtle archival cotton paper fiber grain overlay (2.8% SVG fractal noise, pointer-events none).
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
            ? [
                "radial-gradient(62% 54% at 18% 12%, rgba(56, 189, 248, 0.22) 0%, transparent 62%)",
                "radial-gradient(56% 52% at 84% 18%, rgba(99, 102, 241, 0.2) 0%, transparent 64%)",
                "radial-gradient(68% 58% at 52% 96%, rgba(16, 185, 129, 0.14) 0%, transparent 62%)",
                "linear-gradient(155deg, #060913 0%, #0b1222 50%, #08101c 100%)"
              ].join(", ")
            : [
                "radial-gradient(58% 50% at 14% 10%, rgba(59, 130, 246, 0.22) 0%, transparent 64%)",
                "radial-gradient(54% 48% at 86% 16%, rgba(14, 165, 233, 0.18) 0%, transparent 62%)",
                "radial-gradient(64% 52% at 50% 96%, rgba(99, 102, 241, 0.12) 0%, transparent 62%)",
                "linear-gradient(145deg, #d3e1f3 0%, #e9f0f8 48%, #d4e4ec 100%)"
              ].join(", ")
        }}
      />
    );
  }

  if (uiTheme === "zen") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          opacity: isDark ? 0.045 : 0.032,
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23n)'/%3E%3C/svg%3E\")"
        }}
      />
    );
  }

  return null;
}
