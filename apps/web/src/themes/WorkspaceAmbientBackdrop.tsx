import { useTheme } from "@/context/theme-provider";

const STAR_SEEDS = [
  { x: 12, y: 18, s: 2, d: "0s" },
  { x: 24, y: 42, s: 1.5, d: "1.1s" },
  { x: 38, y: 14, s: 2.5, d: "0.6s" },
  { x: 52, y: 28, s: 1.5, d: "2.1s" },
  { x: 67, y: 12, s: 2, d: "1.6s" },
  { x: 81, y: 34, s: 2.5, d: "0.3s" },
  { x: 91, y: 20, s: 1.5, d: "2.6s" },
  { x: 16, y: 74, s: 2, d: "1.9s" },
  { x: 34, y: 66, s: 1.5, d: "0.8s" },
  { x: 58, y: 78, s: 2.5, d: "1.4s" },
  { x: 76, y: 68, s: 2, d: "2.3s" },
  { x: 88, y: 82, s: 1.5, d: "0.5s" }
] as const;

/**
 * Theme-aware GPU ambient backdrop covering all 20 themes with bespoke
 * atmospheric textures, mesh orbs, horizon grids, CRT scanlines, or starfields.
 */
export function WorkspaceAmbientBackdrop() {
  const { uiTheme, resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  if (uiTheme === "studio" || uiTheme === "swiss-print") return null;

  if (uiTheme === "aurora" || uiTheme === "liquid-prism") {
    const isPrism = uiTheme === "liquid-prism";
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? isPrism
              ? "linear-gradient(125deg, #090b18 0%, #1c1030 42%, #081e2c 74%, #1f102b 100%)"
              : "linear-gradient(135deg, #060b16 0%, #0e1329 48%, #071928 100%)"
            : isPrism
              ? "linear-gradient(125deg, #f0eaff 0%, #e4f7ff 46%, #fde8f7 100%)"
              : "linear-gradient(135deg, #e7f0ff 0%, #f3ecff 48%, #e4f7f4 100%)"
        }}
      >
        <div
          className="omni-aurora-orb-a absolute -left-[12%] -top-[18%] h-[58vh] w-[58vw] rounded-full blur-[96px]"
          style={{
            background: isPrism
              ? "radial-gradient(circle, rgba(232,121,249,0.32) 0%, rgba(56,189,248,0.22) 48%, transparent 72%)"
              : isDark
                ? "radial-gradient(circle, rgba(56,189,248,0.28) 0%, rgba(99,102,241,0.16) 45%, transparent 72%)"
                : "radial-gradient(circle, rgba(56,189,248,0.34) 0%, rgba(129,140,248,0.22) 48%, transparent 72%)"
          }}
        />
        <div
          className="omni-aurora-orb-b absolute -bottom-[20%] -right-[10%] h-[62vh] w-[56vw] rounded-full blur-[110px]"
          style={{
            background: isPrism
              ? "radial-gradient(circle, rgba(34,211,238,0.28) 0%, rgba(168,85,247,0.22) 48%, transparent 72%)"
              : isDark
                ? "radial-gradient(circle, rgba(168,85,247,0.24) 0%, rgba(45,212,191,0.16) 48%, transparent 72%)"
                : "radial-gradient(circle, rgba(192,132,252,0.28) 0%, rgba(45,212,191,0.22) 50%, transparent 72%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "dock" || uiTheme === "sakura") {
    const isSakura = uiTheme === "sakura";
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? isSakura
              ? "radial-gradient(120% 90% at 50% 0%, #341628 0%, #1a0f16 55%, #120b12 100%)"
              : "radial-gradient(120% 90% at 50% 0%, #241242 0%, #110c24 52%, #081224 100%)"
            : isSakura
              ? "linear-gradient(135deg, #fff1f5 0%, #fce7f3 48%, #f5f3ff 100%)"
              : "radial-gradient(120% 90% at 50% 0%, #fde7f3 0%, #f1ebff 48%, #e6f4ff 100%)"
        }}
      >
        <div
          className="omni-aurora-orb-a absolute -left-[8%] top-[10%] h-[55vh] w-[52vw] rounded-full blur-[110px]"
          style={{
            background:
              "radial-gradient(circle, rgba(244,114,182,0.28) 0%, rgba(168,85,247,0.16) 48%, transparent 72%)"
          }}
        />
        <div
          className="omni-aurora-orb-b absolute -bottom-[15%] right-[5%] h-[58vh] w-[54vw] rounded-full blur-[115px]"
          style={{
            background: isSakura
              ? "radial-gradient(circle, rgba(251,113,133,0.24) 0%, rgba(253,186,116,0.14) 52%, transparent 72%)"
              : "radial-gradient(circle, rgba(56,189,248,0.24) 0%, rgba(251,146,60,0.14) 52%, transparent 72%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "vaporwave") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? "linear-gradient(180deg, #0d041d 0%, #26093e 52%, #0a142c 100%)"
            : "linear-gradient(180deg, #fdf2fa 0%, #fce7f3 55%, #e0f2fe 100%)"
        }}
      >
        {/* Synthwave horizon sun glow */}
        <div
          className="absolute left-1/2 top-[38%] size-64 -translate-x-1/2 -translate-y-1/2 rounded-full blur-[50px]"
          style={{
            background: isDark
              ? "linear-gradient(180deg, rgba(251,191,36,0.34) 0%, rgba(255,46,147,0.36) 65%, transparent 100%)"
              : "linear-gradient(180deg, rgba(251,146,60,0.26) 0%, rgba(236,72,153,0.24) 65%, transparent 100%)"
          }}
        />
        {/* Perspective retro grid floor */}
        <div
          className="absolute inset-x-0 bottom-0 h-[42vh]"
          style={{
            backgroundImage: isDark
              ? "linear-gradient(to right, rgba(0,240,255,0.16) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,46,147,0.18) 1px, transparent 1px)"
              : "linear-gradient(to right, rgba(219,39,119,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(8,145,178,0.12) 1px, transparent 1px)",
            backgroundSize: "48px 28px",
            maskImage: "linear-gradient(to bottom, transparent 0%, black 75%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "cosmos" || uiTheme === "ocean") {
    const isOcean = uiTheme === "ocean";
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? isOcean
              ? "radial-gradient(110% 80% at 50% 0%, #092c42 0%, #04121d 60%, #020a12 100%)"
              : "radial-gradient(110% 80% at 30% 10%, #15224a 0%, #050814 58%, #02040a 100%)"
            : isOcean
              ? "linear-gradient(160deg, #ecfeff 0%, #e0f2fe 100%)"
              : "linear-gradient(160deg, #eef2ff 0%, #f0f9ff 100%)"
        }}
      >
        {isDark
          ? STAR_SEEDS.map((star, idx) => (
              <span
                key={idx}
                className="omni-star-twinkle absolute rounded-full bg-white"
                style={{
                  left: `${star.x}%`,
                  top: `${star.y}%`,
                  width: `${star.s}px`,
                  height: `${star.s}px`,
                  animationDelay: star.d
                }}
              />
            ))
          : null}
        <div
          className="omni-aurora-orb-a absolute -right-[10%] top-[12%] h-[48vh] w-[48vw] rounded-full blur-[110px]"
          style={{
            background: isOcean
              ? "radial-gradient(circle, rgba(34,211,238,0.22) 0%, transparent 70%)"
              : "radial-gradient(circle, rgba(96,165,250,0.22) 0%, transparent 70%)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "crt-amber") {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: isDark
              ? "repeating-linear-gradient(to bottom, rgba(245,158,11,0.045) 0px, rgba(245,158,11,0.045) 1px, transparent 1px, transparent 4px)"
              : "repeating-linear-gradient(to bottom, rgba(180,83,9,0.03) 0px, rgba(180,83,9,0.03) 1px, transparent 1px, transparent 4px)"
          }}
        />
        {isDark ? (
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 50% 45%, rgba(245,158,11,0.08) 0%, transparent 65%, rgba(0,0,0,0.45) 100%)"
            }}
          />
        ) : null}
      </div>
    );
  }

  if (uiTheme === "cyber" || uiTheme === "neon-tokyo") {
    const isTokyo = uiTheme === "neon-tokyo";
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: isTokyo
              ? "linear-gradient(to right, rgba(6,182,212,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(236,72,153,0.06) 1px, transparent 1px)"
              : isDark
                ? "linear-gradient(to right, rgba(16,185,129,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.06) 1px, transparent 1px)"
                : "linear-gradient(to right, rgba(13,148,136,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(13,148,136,0.07) 1px, transparent 1px)",
            backgroundSize: "36px 36px"
          }}
        />
        <div
          className="omni-cyber-sweep absolute inset-x-0 top-0 h-28"
          style={{
            background: isTokyo
              ? "linear-gradient(to bottom, transparent, rgba(236,72,153,0.09) 50%, transparent)"
              : "linear-gradient(to bottom, transparent, rgba(16,185,129,0.08) 50%, transparent)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "brutalist") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-45"
        style={{
          backgroundImage: isDark
            ? "radial-gradient(circle at 1px 1px, rgba(250,204,21,0.18) 1.2px, transparent 0)"
            : "radial-gradient(circle at 1px 1px, rgba(9,9,11,0.14) 1.2px, transparent 0)",
          backgroundSize: "18px 18px"
        }}
      />
    );
  }

  if (uiTheme === "clay") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? "linear-gradient(135deg, #171523 0%, #1e1a2e 55%, #161826 100%)"
            : "linear-gradient(135deg, #ede9fe 0%, #fce7f3 50%, #e0f2fe 100%)"
        }}
      />
    );
  }

  if (uiTheme === "bento" || uiTheme === "obsidian-gold" || uiTheme === "solar") {
    const glowColor =
      uiTheme === "obsidian-gold"
        ? "rgba(212,175,55,0.18)"
        : uiTheme === "solar"
          ? "rgba(249,115,22,0.22)"
          : "rgba(139,92,246,0.2)";
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="omni-aurora-orb-a absolute -left-[12%] -top-[16%] h-[50vh] w-[50vw] rounded-full blur-[120px]"
          style={{ background: `radial-gradient(circle, ${glowColor} 0%, transparent 70%)` }}
        />
        <div
          className="absolute inset-0 opacity-45"
          style={{
            backgroundImage: `radial-gradient(circle at 1px 1px, ${glowColor} 1px, transparent 0)`,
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

  // Zen Paper / Matcha Wabi-Sabi
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className="absolute -right-[10%] -top-[14%] h-[50vh] w-[50vw] rounded-full blur-[110px]"
        style={{
          background:
            uiTheme === "matcha"
              ? "radial-gradient(circle, rgba(101,163,13,0.11) 0%, transparent 70%)"
              : "radial-gradient(circle, rgba(217,119,6,0.1) 0%, transparent 70%)"
        }}
      />
    </div>
  );
}
