import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/context/theme-provider";
import { nodeApiUrl } from "@/lib/deployment";
import {
  BG_MEDIA_BLUR_PX,
  BG_MEDIA_OPACITY_VALUES,
  resolveCanvasBgMediaKind,
  type CanvasBgMediaBlur,
  type CanvasBgMediaFit,
  type CanvasBgMediaKind,
  type CanvasBgMediaOpacity
} from "./layout-config";
import { useLocalRenderMode, useReducedMotion } from "./local-render-mode";
import {
  isShaderSceneKind,
  WebGLShaderCanvas
} from "./ambient-shaders-webgl";
import { getUiThemeMeta } from "./registry";
import { ThemeSceneCanvas, type ActiveSceneKind } from "./ThemeSceneCanvas";

/**
 * Lightweight image / GIF / looping video backdrop layer.
 * - Automatically pauses `<video>` when the tab is hidden, `prefers-reduced-motion` is set,
 *   or local render mode is `"static"` so zero decode CPU is wasted.
 * - Suppresses CSS blur automatically on software-rendered / eco browsers to avoid repaint lag.
 */
function CanvasMediaBackdrop({
  url,
  kind,
  fit,
  opacity,
  blur,
  disableBlur,
  pauseMotion
}: {
  url: string;
  kind: CanvasBgMediaKind;
  fit: CanvasBgMediaFit;
  opacity: CanvasBgMediaOpacity;
  blur: CanvasBgMediaBlur;
  disableBlur: boolean;
  pauseMotion: boolean;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const mediaKind = resolveCanvasBgMediaKind(url, kind);
  const opacityNum = BG_MEDIA_OPACITY_VALUES[opacity] ?? 0.28;
  const blurPx = disableBlur ? 0 : (BG_MEDIA_BLUR_PX[blur] ?? 0);

  useEffect(() => {
    setLoadFailed(false);
  }, [url, mediaKind]);

  useEffect(() => {
    if (mediaKind !== "video") return;
    const video = videoRef.current;
    if (!video) return;

    const syncPlayback = () => {
      if (pauseMotion || document.hidden) {
        video.pause();
      } else {
        void video.play().catch(() => {
          // Ignore autoplay restriction errors silently
        });
      }
    };

    syncPlayback();
    document.addEventListener("visibilitychange", syncPlayback);
    return () => {
      document.removeEventListener("visibilitychange", syncPlayback);
      video.pause();
    };
  }, [mediaKind, url, pauseMotion]);

  const filterStyle =
    blurPx > 0
      ? { filter: `blur(${blurPx}px)`, transform: "scale(1.04)" }
      : undefined;

  if (loadFailed) return null;

  return (
    <div
      aria-hidden="true"
      data-canvas-bg-media={mediaKind}
      className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      style={{ contain: "strict" }}
    >
      {mediaKind === "video" ? (
        <video
          ref={videoRef}
          key={url}
          src={url}
          muted
          loop
          playsInline
          preload="metadata"
          onError={() => setLoadFailed(true)}
          className={`size-full transition-opacity duration-300 ${
            fit === "contain" ? "object-contain" : "object-cover"
          }`}
          style={{ opacity: opacityNum, ...filterStyle }}
        />
      ) : fit === "tile" ? (
        <div
          className="size-full transition-opacity duration-300"
          style={{
            backgroundImage: `url("${url}")`,
            backgroundRepeat: "repeat",
            backgroundPosition: "center",
            opacity: opacityNum,
            ...filterStyle
          }}
        />
      ) : (
        <img
          key={url}
          src={url}
          alt=""
          decoding="async"
          loading="eager"
          onError={() => setLoadFailed(true)}
          className={`size-full select-none transition-opacity duration-300 ${
            fit === "contain" ? "object-contain" : "object-cover"
          }`}
          style={{ opacity: opacityNum, ...filterStyle }}
        />
      )}
    </div>
  );
}

/**
 * Theme-aware GPU + 60fps Generative Canvas ambient backdrop driven by theme
 * metadata (`meta.scene`) so BOTH all 30 built-in themes and third-party
 * plugins automatically render live procedural worlds.
 */
export function WorkspaceAmbientBackdrop() {
  const { uiTheme, resolvedTheme, resolvedLayout } = useTheme();
  const { mode: localRenderMode, isSoftwareGpu } = useLocalRenderMode();
  const reducedMotion = useReducedMotion();
  const isDark = resolvedTheme === "dark";
  const meta = getUiThemeMeta(uiTheme);

  const activeScene = resolvedLayout.ambientScene;
  const activeMedia = nodeApiUrl(resolvedLayout.canvasBgMedia);
  const hasMedia = Boolean(activeMedia && activeMedia !== "none");
  const illustrated = hasMedia && activeMedia === meta.layoutConfig?.canvasBgMedia &&
    /\/illustrations\/[a-z0-9-]+\.svg(?:\?|$)/.test(activeMedia);
  const forceEco = localRenderMode === "eco" || localRenderMode === "static";

  // Keep `data-omni-perf-tier` synced at root even when Canvas is unmounted (e.g. "static" mode
  // or software-rendered browser with no ambient scene).
  useEffect(() => {
    const root = document.documentElement;
    if (localRenderMode === "static" || localRenderMode === "eco" || isSoftwareGpu) {
      root.dataset.omniPerfTier = "eco";
    } else {
      delete root.dataset.omniPerfTier;
    }
  }, [localRenderMode, isSoftwareGpu, activeScene]);

  useEffect(() => {
    if (!illustrated) return;
    const root = document.documentElement;
    root.dataset.omniIllustrated = "true";
    return () => { delete root.dataset.omniIllustrated; };
  }, [illustrated]);

  const animateIllustration = !reducedMotion && !forceEco && (!isSoftwareGpu || localRenderMode === "dynamic");
  const variant = isDark ? (animateIllustration ? "night-live" : "night") : (animateIllustration ? "live" : "day");
  // Fragment-only switches can reuse a decoded, still animating SVG. Keep the
  // package version in the URL and give each rendering its own image resource.
  const mediaUrl = illustrated
    ? `${activeMedia}${activeMedia.includes("?") ? "&" : "?"}variant=${variant}#${variant}`
    : activeMedia;
  const mediaLayer = hasMedia ? (
    <CanvasMediaBackdrop
      url={mediaUrl}
      kind={resolvedLayout.canvasBgMediaKind}
      fit={resolvedLayout.canvasBgMediaFit}
      opacity={resolvedLayout.canvasBgMediaOpacity}
      blur={resolvedLayout.canvasBgMediaBlur}
      disableBlur={forceEco || isSoftwareGpu}
      pauseMotion={localRenderMode === "static" || reducedMotion}
    />
  ) : null;

  const canvasLayer =
    activeScene !== "none" && localRenderMode !== "static" ? (
      isShaderSceneKind(activeScene) ? (
        <WebGLShaderCanvas
          key="webgl-shader"
          allowSoftwareAnimation={localRenderMode === "dynamic"}
          scene={activeScene}
          resolvedTheme={resolvedTheme}
          intensity={resolvedLayout.sceneIntensity}
          forceEco={forceEco}
        />
      ) : (
        <ThemeSceneCanvas
          key="canvas-2d"
          scene={activeScene as ActiveSceneKind}
          resolvedTheme={resolvedTheme}
          dialSkin={resolvedLayout.dialSkin}
          intensity={resolvedLayout.sceneIntensity}
          forceEco={forceEco}
        />
      )
    ) : null;

  // On default Swiss Studio, stay 100% invisible unless user explicitly enabled a wallpaper or ambient scene.
  if (uiTheme === "studio") {
    return (
      <>
        {mediaLayer}
        {canvasLayer}
      </>
    );
  }

  // If user explicitly overrode the main canvas background (studio-default or custom),
  // suppress the opaque theme base backdrop so their chosen background color sits cleanly
  // behind the wallpaper & ambient canvas animation.
  if (resolvedLayout.canvasBg !== "theme-auto") {
    return (
      <>
        {mediaLayer}
        {canvasLayer}
      </>
    );
  }

  // Atmospheric gradient backdrop keyed by theme or scene
  const baseBackdrop = (() => {
    if (uiTheme === "optical-prism") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "radial-gradient(110% 85% at 50% 0%, #111829 0%, #090d16 58%, #070a10 100%)"
              : "radial-gradient(110% 85% at 50% 0%, #ffffff 0%, #f3f6fb 60%, #e9f0fa 100%)"
          }}
        />
      );
    }

    if (uiTheme === "monolith-lens") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark ? "#0c0c0e" : "#f6f6f7"
          }}
        />
      );
    }

    if (uiTheme === "chrono-studio") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "linear-gradient(160deg, #0b0e15 0%, #090c12 100%)"
              : "linear-gradient(160deg, #edf1f6 0%, #e7ecf3 100%)"
          }}
        />
      );
    }

    if (uiTheme === "kinetic-draft") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "radial-gradient(110% 85% at 50% 0%, #131b2c 0%, #0b0e16 58%, #07090e 100%)"
              : "radial-gradient(110% 85% at 50% 0%, #ffffff 0%, #f5f8fd 62%, #eef3fb 100%)"
          }}
        />
      );
    }

    if (uiTheme === "aurora" || uiTheme === "liquid-prism" || uiTheme === "apple-vision") {
      const isPrism = uiTheme === "liquid-prism";
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isPrism
                ? "linear-gradient(125deg, #090b1a 0%, #1d0e36 42%, #072030 74%, #220e2e 100%)"
                : uiTheme === "apple-vision"
                  ? "radial-gradient(120% 90% at 50% 0%, #1d2538 0%, #111521 55%, #0b0e16 100%)"
                  : "linear-gradient(135deg, #060b18 0%, #0e1430 48%, #071b2b 100%)"
              : isPrism
                ? "linear-gradient(125deg, #f3e8ff 0%, #e0f7ff 46%, #fde8f7 100%)"
                : "linear-gradient(135deg, #e7f0ff 0%, #f3ecff 48%, #e4f7f4 100%)"
          }}
        />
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
                ? "radial-gradient(120% 90% at 50% 0%, #3a162b 0%, #1b0e17 55%, #120911 100%)"
                : "radial-gradient(120% 90% at 50% 0%, #261248 0%, #110c24 52%, #081224 100%)"
              : isSakura
                ? "linear-gradient(135deg, #fff1f5 0%, #fce7f3 48%, #f5f3ff 100%)"
                : "radial-gradient(120% 90% at 50% 0%, #fde7f3 0%, #f1ebff 48%, #e6f4ff 100%)"
          }}
        />
      );
    }

    if (uiTheme === "vaporwave" || uiTheme === "arcade-8bit") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "linear-gradient(180deg, #0b031a 0%, #260740 50%, #09132b 100%)"
              : "linear-gradient(180deg, #fdf2fa 0%, #fce7f3 54%, #e0f2fe 100%)"
          }}
        />
      );
    }

    if (uiTheme === "matrix-core") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "radial-gradient(circle at 50% 35%, #061c0b 0%, #020a04 68%, #010502 100%)"
              : "linear-gradient(160deg, #ecfdf3 0%, #dcfce7 100%)"
          }}
        />
      );
    }

    if (uiTheme === "nordic-frost") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "radial-gradient(120% 90% at 50% 0%, #14324c 0%, #0a1826 58%, #060e18 100%)"
              : "linear-gradient(160deg, #e0f2fe 0%, #f0f9ff 52%, #e6f4ff 100%)"
          }}
        />
      );
    }

    if (uiTheme === "rainy-lo-fi") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "linear-gradient(160deg, #0c1220 0%, #191826 52%, #211612 100%)"
              : "linear-gradient(160deg, #f6efe6 0%, #ece9f2 55%, #e6eef5 100%)"
          }}
        />
      );
    }

    if (uiTheme === "warp-hyper" || uiTheme === "cosmos" || uiTheme === "ocean") {
      const isOcean = uiTheme === "ocean";
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? isOcean
                ? "radial-gradient(110% 80% at 50% 0%, #09304a 0%, #04121e 60%, #020912 100%)"
                : "radial-gradient(110% 80% at 50% 45%, #161d4a 0%, #050816 58%, #02030a 100%)"
              : isOcean
                ? "linear-gradient(160deg, #ecfeff 0%, #dbeafe 100%)"
                : "linear-gradient(160deg, #eef2ff 0%, #e0f2fe 100%)"
          }}
        />
      );
    }

    if (uiTheme === "emerald-forest") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "radial-gradient(120% 90% at 60% 10%, #103523 0%, #06160f 58%, #030b07 100%)"
              : "linear-gradient(160deg, #ecfdf5 0%, #e4f7ec 52%, #f0fdf4 100%)"
          }}
        />
      );
    }

    if (uiTheme === "ink-shan") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? "radial-gradient(100% 80% at 50% 0%, #1c1d1e 0%, #101112 70%, #0a0a0b 100%)"
              : "linear-gradient(170deg, #f6f3ec 0%, #efeae0 100%)"
          }}
        />
      );
    }

    if (uiTheme === "dune-sand" || uiTheme === "solar") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? uiTheme === "dune-sand"
                ? "radial-gradient(110% 80% at 50% 90%, #38200d 0%, #160e08 58%, #0c0704 100%)"
                : "radial-gradient(100% 80% at 50% 100%, #2c1207 0%, #120805 60%, #0b0503 100%)"
              : uiTheme === "dune-sand"
                ? "linear-gradient(165deg, #f7efe2 0%, #efe0c8 100%)"
                : "linear-gradient(155deg, #fff7ed 0%, #ffedd5 100%)"
          }}
        />
      );
    }

    if (uiTheme === "obsidian-gold" || uiTheme === "vogue-noir") {
      return (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
          style={{
            background: isDark
              ? uiTheme === "vogue-noir"
                ? "radial-gradient(100% 70% at 50% 0%, #181818 0%, #080808 68%, #040404 100%)"
                : "radial-gradient(100% 80% at 50% 0%, #1c180f 0%, #0b0a08 62%, #070605 100%)"
              : uiTheme === "vogue-noir"
                ? "linear-gradient(160deg, #faf9f6 0%, #f3f2ee 100%)"
                : "linear-gradient(155deg, #fbf7ee 0%, #f5eddb 100%)"
          }}
        />
      );
    }

    if (uiTheme === "cyber" || uiTheme === "neon-tokyo") {
      const isTokyo = uiTheme === "neon-tokyo";
      return (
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
                : "linear-gradient(to right, rgba(16,185,129,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(16,185,129,0.07) 1px, transparent 1px)",
              backgroundSize: "36px 36px"
            }}
          />
        </div>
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
        </div>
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
            className="omni-aurora-orb-a absolute -left-[12%] -top-[16%] h-[54vh] w-[54vw] rounded-full"
            style={{ background: "radial-gradient(circle, rgba(139,92,246,0.24) 0%, transparent 70%)" }}
          />
          <div
            className="absolute inset-0 opacity-50"
            style={{
              backgroundImage: "radial-gradient(circle at 1px 1px, rgba(139,92,246,0.22) 1px, transparent 0)",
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

    // Zen / Matcha / Custom plugin subtle atmospheric backdrop
    return (
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          className="absolute -right-[10%] -top-[14%] h-[54vh] w-[54vw] rounded-full"
          style={{
            background: `radial-gradient(circle, color-mix(in oklab, ${meta.preview.accent} 14%, transparent) 0%, transparent 70%)`
          }}
        />
      </div>
    );
  })();

  return (
    <>
      {baseBackdrop}
      {mediaLayer}
      {canvasLayer}
    </>
  );
}
