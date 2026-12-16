import { useTheme } from "@/context/theme-provider";

/**
 * Theme-aware GPU ambient backdrop mounted behind the workspace shell.
 * Zero extra DOM/paint overhead on default "studio" theme.
 */
export function WorkspaceAmbientBackdrop() {
  const { uiTheme, resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  if (uiTheme === "studio") return null;

  if (uiTheme === "aurora") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? "linear-gradient(135deg, #060b16 0%, #0e1329 48%, #071928 100%)"
            : "linear-gradient(135deg, #e7f0ff 0%, #f3ecff 48%, #e4f7f4 100%)"
        }}
      >
        <div
          className="omni-aurora-orb-a absolute -left-[12%] -top-[18%] h-[58vh] w-[58vw] rounded-full blur-[96px]"
          style={{
            background: isDark
              ? "radial-gradient(circle, rgba(56,189,248,0.28) 0%, rgba(99,102,241,0.16) 45%, transparent 72%)"
              : "radial-gradient(circle, rgba(56,189,248,0.34) 0%, rgba(129,140,248,0.22) 48%, transparent 72%)"
          }}
        />
        <div
          className="omni-aurora-orb-b absolute -bottom-[20%] -right-[10%] h-[62vh] w-[56vw] rounded-full blur-[110px]"
          style={{
            background: isDark
              ? "radial-gradient(circle, rgba(168,85,247,0.24) 0%, rgba(45,212,191,0.16) 48%, transparent 72%)"
              : "radial-gradient(circle, rgba(192,132,252,0.28) 0%, rgba(45,212,191,0.22) 50%, transparent 72%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "dock") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? "radial-gradient(120% 90% at 50% 0%, #241242 0%, #110c24 52%, #081224 100%)"
            : "radial-gradient(120% 90% at 50% 0%, #fde7f3 0%, #f1ebff 48%, #e6f4ff 100%)"
        }}
      >
        <div
          className="omni-aurora-orb-a absolute -left-[8%] top-[10%] h-[55vh] w-[52vw] rounded-full blur-[110px]"
          style={{
            background: isDark
              ? "radial-gradient(circle, rgba(244,114,182,0.26) 0%, rgba(168,85,247,0.16) 48%, transparent 72%)"
              : "radial-gradient(circle, rgba(244,114,182,0.28) 0%, rgba(192,132,252,0.2) 50%, transparent 72%)"
          }}
        />
        <div
          className="omni-aurora-orb-b absolute -bottom-[15%] right-[5%] h-[58vh] w-[54vw] rounded-full blur-[115px]"
          style={{
            background: isDark
              ? "radial-gradient(circle, rgba(56,189,248,0.22) 0%, rgba(251,146,60,0.14) 52%, transparent 72%)"
              : "radial-gradient(circle, rgba(56,189,248,0.26) 0%, rgba(251,191,36,0.18) 52%, transparent 72%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "bento") {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="omni-aurora-orb-a absolute -left-[12%] -top-[16%] h-[50vh] w-[50vw] rounded-full blur-[120px]"
          style={{
            background: isDark
              ? "radial-gradient(circle, rgba(139,92,246,0.22) 0%, transparent 70%)"
              : "radial-gradient(circle, rgba(139,92,246,0.16) 0%, transparent 70%)"
          }}
        />
        <div
          className="absolute inset-0 opacity-50"
          style={{
            backgroundImage: isDark
              ? "radial-gradient(circle at 1px 1px, rgba(167,139,250,0.11) 1px, transparent 0)"
              : "radial-gradient(circle at 1px 1px, rgba(124,58,237,0.08) 1px, transparent 0)",
            backgroundSize: "24px 24px"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "topbar") {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-x-0 top-0 h-44"
          style={{
            background: isDark
              ? "radial-gradient(60% 100% at 50% 0%, rgba(99,102,241,0.18) 0%, transparent 75%)"
              : "radial-gradient(60% 100% at 50% 0%, rgba(99,102,241,0.12) 0%, transparent 75%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "cyber") {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: isDark
              ? "linear-gradient(to right, rgba(16,185,129,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.06) 1px, transparent 1px)"
              : "linear-gradient(to right, rgba(13,148,136,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(13,148,136,0.07) 1px, transparent 1px)",
            backgroundSize: "36px 36px"
          }}
        />
        <div
          className="omni-cyber-sweep absolute inset-x-0 top-0 h-28"
          style={{
            background: isDark
              ? "linear-gradient(to bottom, transparent, rgba(16,185,129,0.08) 50%, transparent)"
              : "linear-gradient(to bottom, transparent, rgba(13,148,136,0.06) 50%, transparent)"
          }}
        />
      </div>
    );
  }

  // Zen Paper
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className="absolute -right-[10%] -top-[14%] h-[50vh] w-[50vw] rounded-full blur-[110px]"
        style={{
          background: isDark
            ? "radial-gradient(circle, rgba(224,145,69,0.1) 0%, transparent 70%)"
            : "radial-gradient(circle, rgba(217,119,6,0.1) 0%, transparent 70%)"
        }}
      />
    </div>
  );
}
