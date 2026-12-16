import { useTheme } from "@/context/theme-provider";
import { hasCanvasScene, ThemeSceneCanvas } from "./ThemeSceneCanvas";

/**
 * Theme-aware GPU + 60fps Generative Canvas ambient backdrop covering all 20 themes:
 * - Atmospheric base gradient / texture layer
 * - Live procedural canvas scenes (starfield + meteors, scrolling synthwave grid + sun,
 *   3D tumbling cherry petals, cyber/tokyo digital rain, bioluminescent ocean caustics,
 *   rising solar embers, fluid aurora/prism ribbons, Art Deco gold dust)
 */
export function WorkspaceAmbientBackdrop() {
  const { uiTheme, resolvedTheme } = useTheme();
  const isDark = resolvedTheme === "dark";

  if (uiTheme === "studio") return null;

  const canvasLayer = hasCanvasScene(uiTheme) ? (
    <ThemeSceneCanvas theme={uiTheme} resolvedTheme={resolvedTheme} />
  ) : null;

  // Base atmospheric gradients & specialty overlays paired with the live canvas layer
  if (uiTheme === "aurora" || uiTheme === "liquid-prism") {
    const isPrism = uiTheme === "liquid-prism";
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isPrism
                ? "linear-gradient(125deg, #090b1a 0%, #1d0e36 42%, #072030 74%, #220e2e 100%)"
                : "linear-gradient(135deg, #060b18 0%, #0e1430 48%, #071b2b 100%)"
              : isPrism
                ? "linear-gradient(125deg, #f3e8ff 0%, #e0f7ff 46%, #fde8f7 100%)"
                : "linear-gradient(135deg, #e7f0ff 0%, #f3ecff 48%, #e4f7f4 100%)"
          }}
        >
          <div
            className="omni-aurora-orb-a absolute -left-[12%] -top-[18%] h-[58vh] w-[58vw] rounded-full blur-[96px]"
            style={{
              background: isPrism
                ? "radial-gradient(circle, rgba(232,121,249,0.34) 0%, rgba(56,189,248,0.22) 48%, transparent 72%)"
                : isDark
                  ? "radial-gradient(circle, rgba(56,189,248,0.3) 0%, rgba(99,102,241,0.16) 45%, transparent 72%)"
                  : "radial-gradient(circle, rgba(56,189,248,0.34) 0%, rgba(129,140,248,0.22) 48%, transparent 72%)"
            }}
          />
          <div
            className="omni-aurora-orb-b absolute -bottom-[20%] -right-[10%] h-[62vh] w-[56vw] rounded-full blur-[110px]"
            style={{
              background: isPrism
                ? "radial-gradient(circle, rgba(34,211,238,0.3) 0%, rgba(168,85,247,0.22) 48%, transparent 72%)"
                : isDark
                  ? "radial-gradient(circle, rgba(168,85,247,0.26) 0%, rgba(45,212,191,0.18) 48%, transparent 72%)"
                  : "radial-gradient(circle, rgba(192,132,252,0.28) 0%, rgba(45,212,191,0.22) 50%, transparent 72%)"
            }}
          />
        </div>
        {canvasLayer}
      </>
    );
  }

  if (uiTheme === "dock" || uiTheme === "sakura") {
    const isSakura = uiTheme === "sakura";
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isSakura
                ? "radial-gradient(120% 90% at 50% 0%, #3a162b 0%, #1b0e17 55%, #120911 100%)"
                : "radial-gradient(120% 90% at 50% 0%, #261248 0%, #110c24 52%, #081224 100%)"
              : isSakura
                ? "linear-gradient(135deg, #fff1f5 0%, #fce7f3 48%, #f5f3ff 100%)"
                : "radial-gradient(120% 90% at 50% 0%, #fde7f3 0%, #f1ebff 48%, #e6f4ff 100%)"
          }}
        />
        {canvasLayer}
      </>
    );
  }

  if (uiTheme === "vaporwave") {
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "linear-gradient(180deg, #0b031a 0%, #260740 50%, #09132b 100%)"
              : "linear-gradient(180deg, #fdf2fa 0%, #fce7f3 54%, #e0f2fe 100%)"
          }}
        />
        {canvasLayer}
      </>
    );
  }

  if (uiTheme === "cosmos" || uiTheme === "ocean") {
    const isOcean = uiTheme === "ocean";
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isOcean
                ? "radial-gradient(110% 80% at 50% 0%, #09304a 0%, #04121e 60%, #020912 100%)"
                : "radial-gradient(110% 80% at 30% 10%, #152452 0%, #050816 58%, #02040a 100%)"
              : isOcean
                ? "linear-gradient(160deg, #ecfeff 0%, #dbeafe 100%)"
                : "linear-gradient(160deg, #eef2ff 0%, #e0f2fe 100%)"
          }}
        />
        {canvasLayer}
      </>
    );
  }

  if (uiTheme === "cyber" || uiTheme === "neon-tokyo") {
    const isTokyo = uiTheme === "neon-tokyo";
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isTokyo
                ? "linear-gradient(135deg, #080716 0%, #190929 52%, #071a2b 100%)"
                : "linear-gradient(160deg, #060b0f 0%, #091318 55%, #060a0e 100%)"
              : isTokyo
                ? "linear-gradient(135deg, #f5f3ff 0%, #fdf2f8 52%, #ecfeff 100%)"
                : "linear-gradient(160deg, #eaf4f5 0%, #eff7f6 100%)"
          }}
        >
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: isTokyo
                ? "linear-gradient(to right, rgba(6,182,212,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(236,72,153,0.07) 1px, transparent 1px)"
                : isDark
                  ? "linear-gradient(to right, rgba(16,185,129,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.07) 1px, transparent 1px)"
                  : "linear-gradient(to right, rgba(13,148,136,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(13,148,136,0.07) 1px, transparent 1px)",
              backgroundSize: "36px 36px"
            }}
          />
        </div>
        {canvasLayer}
      </>
    );
  }

  if (uiTheme === "crt-amber") {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          background: isDark
            ? "radial-gradient(circle at 50% 42%, #1d1406 0%, #0e0a04 68%, #060401 100%)"
            : "linear-gradient(160deg, #fef8e7 0%, #fdf1d4 100%)"
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: isDark
              ? "repeating-linear-gradient(to bottom, rgba(245,158,11,0.065) 0px, rgba(245,158,11,0.065) 1px, transparent 1px, transparent 4px)"
              : "repeating-linear-gradient(to bottom, rgba(180,83,9,0.04) 0px, rgba(180,83,9,0.04) 1px, transparent 1px, transparent 4px)"
          }}
        />
        <div
          className="omni-cyber-sweep absolute inset-x-0 top-0 h-24"
          style={{
            background: isDark
              ? "linear-gradient(to bottom, transparent, rgba(245,158,11,0.12) 50%, transparent)"
              : "linear-gradient(to bottom, transparent, rgba(217,119,6,0.07) 50%, transparent)"
          }}
        />
      </div>
    );
  }

  if (uiTheme === "obsidian-gold" || uiTheme === "solar") {
    const isGold = uiTheme === "obsidian-gold";
    return (
      <>
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isGold
                ? "radial-gradient(100% 80% at 50% 0%, #1c180f 0%, #0b0a08 62%, #070605 100%)"
                : "radial-gradient(100% 80% at 50% 100%, #2c1207 0%, #120805 60%, #0b0503 100%)"
              : isGold
                ? "linear-gradient(155deg, #fbf7ee 0%, #f5eddb 100%)"
                : "linear-gradient(155deg, #fff7ed 0%, #ffedd5 100%)"
          }}
        />
        {canvasLayer}
      </>
    );
  }

  if (uiTheme === "brutalist" || uiTheme === "swiss-print") {
    const isSwiss = uiTheme === "swiss-print";
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
        style={{
          backgroundImage: isSwiss
            ? isDark
              ? "linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)"
              : "linear-gradient(to right, rgba(17,17,17,0.055) 1px, transparent 1px), linear-gradient(to bottom, rgba(17,17,17,0.055) 1px, transparent 1px)"
            : isDark
              ? "radial-gradient(circle at 1px 1px, rgba(250,204,21,0.22) 1.3px, transparent 0)"
              : "radial-gradient(circle at 1px 1px, rgba(9,9,11,0.16) 1.3px, transparent 0)",
          backgroundSize: isSwiss ? "48px 48px" : "18px 18px"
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
            ? "linear-gradient(135deg, #161425 0%, #211b33 52%, #151a2a 100%)"
            : "linear-gradient(135deg, #ece8ff 0%, #fce7f3 50%, #dff3ff 100%)"
        }}
      />
    );
  }

  if (uiTheme === "bento") {
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="omni-aurora-orb-a absolute -left-[12%] -top-[16%] h-[54vh] w-[54vw] rounded-full blur-[110px]"
          style={{
            background: "radial-gradient(circle, rgba(139,92,246,0.26) 0%, transparent 70%)"
          }}
        />
        <div
          className="omni-aurora-orb-b absolute -bottom-[14%] -right-[10%] h-[48vh] w-[48vw] rounded-full blur-[110px]"
          style={{
            background: "radial-gradient(circle, rgba(56,189,248,0.2) 0%, transparent 70%)"
          }}
        />
        <div
          className="absolute inset-0 opacity-50"
          style={{
            backgroundImage:
              "radial-gradient(circle at 1px 1px, rgba(139,92,246,0.22) 1px, transparent 0)",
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
          className="absolute inset-x-0 top-0 h-56"
          style={{
            background: isDark
              ? "radial-gradient(65% 100% at 50% 0%, rgba(99,102,241,0.24) 0%, transparent 75%)"
              : "radial-gradient(65% 100% at 50% 0%, rgba(99,102,241,0.16) 0%, transparent 75%)"
          }}
        />
      </div>
    );
  }

  // Zen Paper / Matcha Wabi-Sabi: warm organic paper glow + subtle linen crosshatch
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className="absolute -right-[10%] -top-[14%] h-[54vh] w-[54vw] rounded-full blur-[110px]"
        style={{
          background:
            uiTheme === "matcha"
              ? "radial-gradient(circle, rgba(101,163,13,0.16) 0%, transparent 70%)"
              : "radial-gradient(circle, rgba(217,119,6,0.14) 0%, transparent 70%)"
        }}
      />
      <div
        className="absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            "repeating-linear-gradient(0deg, transparent 0px, transparent 23px, rgba(120,100,70,0.06) 24px)"
        }}
      />
    </div>
  );
}
