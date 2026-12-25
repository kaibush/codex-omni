import type { ExtraAmbientSceneKind } from "./ambient-scenes-catalog";
import { createRadialGlowSprite, type GradientStop } from "./canvas-sprites";

export type ExtraSceneFrameState = {
  width: number;
  height: number;
  sec: number;
  frame: number;
  dt?: number | undefined;
  isDark: boolean;
  energy: number;
  pointer: { x: number; y: number; active: boolean };
};

type SeedItem = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  speed: number;
  hue: number;
  alt: number;
};

export type ExtraSceneRuntime = {
  draw: (ctx: CanvasRenderingContext2D, scene: ExtraAmbientSceneKind, s: ExtraSceneFrameState) => void;
};

/**
 * Modular 60fps Canvas Renderer for the 24 curated Extra Ambient Scene Modules.
 * Every module is tuned for calm readability behind long conversations, respects
 * light/dark polarity, reacts smoothly to live AI energy, and avoids harsh stripes.
 */
export function createExtraSceneRuntime(initialWidth: number, initialHeight: number): ExtraSceneRuntime {
  let seed = 42071;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const w0 = Math.max(320, initialWidth);
  const h0 = Math.max(320, initialHeight);
  const density = w0 < 640 ? 0.6 : 1;

  // Shared deterministic particle pools (re-used across scenes cleanly)
  const makePool = (count: number): SeedItem[] =>
    Array.from({ length: Math.max(6, Math.round(count * density)) }, () => ({
      x: rand() * w0,
      y: rand() * h0,
      vx: (rand() - 0.5) * 0.45,
      vy: (rand() - 0.5) * 0.45,
      r: 0.35 + rand() * 0.65,
      phase: rand() * Math.PI * 2,
      speed: 0.4 + rand() * 0.9,
      hue: rand(),
      alt: rand()
    }));

  const bokehOrbs = makePool(14);
  const dandelionSeeds = makePool(34);
  const ginkgoLeaves = makePool(24);
  const lanterns = makePool(18);
  const bioNodes = makePool(40);
  const starNodes = makePool(56);
  const prismShapes = makePool(12);
  const origamiPieces = makePool(18);
  const saturnParticles = makePool(108);
  const eventHorizonDust = makePool(44);
  const perseidStars = makePool(68);
  const godrayMotes = makePool(26);
  const abyssBubbles = makePool(24);
  const twilightPuffs = Array.from({ length: Math.max(6, Math.round(10 * density)) }, (_, i) => ({
    x: (i / 10 + rand() * 0.08) * w0,
    y: (i % 2 === 0 ? 0.14 + rand() * 0.24 : 0.66 + rand() * 0.24) * h0,
    rx: 180 + rand() * 190,
    ry: 65 + rand() * 65,
    speed: 0.09 + rand() * 0.11,
    phase: rand() * Math.PI * 2,
    tint: i % 3
  }));
  const perseidMeteors = Array.from({ length: 5 }, (_, i) => ({
    startX: 0.18 + rand() * 0.72,
    startY: 0.04 + rand() * 0.36,
    angle: 2.38 + (rand() - 0.5) * 0.16,
    length: 110 + rand() * 120,
    travel: 260 + rand() * 260,
    cycle: 5.4 + i * 1.65 + rand() * 1.8,
    offset: rand() * 7.5
  }));
  const ripples = Array.from({ length: 6 }, (_, i) => ({
    x: (0.18 + rand() * 0.64) * w0,
    y: (0.18 + rand() * 0.64) * h0,
    born: -i * 1.4,
    maxR: 130 + rand() * 140
  }));
  const kintsugiBranches = Array.from({ length: 5 }, (_, idx) => {
    const startX = idx % 2 === 0 ? 0 : w0 * (0.15 + rand() * 0.7);
    const startY = idx % 2 === 0 ? h0 * (0.15 + idx * 0.16) : 0;
    const pts: Array<{ x: number; y: number }> = [{ x: startX, y: startY }];
    let cx = startX;
    let cy = startY;
    for (let step = 0; step < 9; step++) {
      cx += (idx % 2 === 0 ? 1 : 0.4) * (w0 / 8) * (0.7 + rand() * 0.6);
      cy += (rand() - 0.35) * (h0 / 7);
      pts.push({ x: cx, y: cy });
    }
    return { pts, phase: rand() * Math.PI * 2 };
  });
  const circuitTraces = Array.from({ length: Math.round(14 * density) }, () => {
    const x0 = rand() * w0;
    const y0 = rand() * h0;
    const len1 = 70 + rand() * 140;
    const len2 = 40 + rand() * 90;
    const len3 = 60 + rand() * 130;
    const dir = rand() > 0.5 ? 1 : -1;
    return {
      pts: [
        { x: x0, y: y0 },
        { x: x0 + len1 * dir, y: y0 },
        { x: x0 + (len1 + len2) * dir, y: y0 + len2 * (rand() > 0.5 ? 1 : -1) },
        { x: x0 + (len1 + len2 + len3) * dir, y: y0 + len2 * (rand() > 0.5 ? 1 : -1) }
      ],
      speed: 0.14 + rand() * 0.22,
      phase: rand()
    };
  });

  const glowSpriteCache = new Map<string, HTMLCanvasElement | null>();
  const getGlowSprite = (key: string, size: number, stops: readonly GradientStop[]) => {
    if (!glowSpriteCache.has(key)) {
      glowSpriteCache.set(key, createRadialGlowSprite(size, stops));
    }
    return glowSpriteCache.get(key) ?? null;
  };

  /** Cached helper for bespoke soft volumetric beams, meteor streaks, and defocused bamboo fronds. */
  const customSpriteCache = new Map<string, HTMLCanvasElement | null>();
  const getCustomSprite = (
    key: string,
    wPx: number,
    hPx: number,
    painter: (cctx: CanvasRenderingContext2D, cw: number, ch: number) => void
  ): HTMLCanvasElement | null => {
    if (customSpriteCache.has(key)) return customSpriteCache.get(key) ?? null;
    if (typeof document === "undefined") {
      customSpriteCache.set(key, null);
      return null;
    }
    const c = document.createElement("canvas");
    c.width = wPx;
    c.height = hPx;
    const cctx = c.getContext("2d");
    if (!cctx) {
      customSpriteCache.set(key, null);
      return null;
    }
    painter(cctx, wPx, hPx);
    customSpriteCache.set(key, c);
    return c;
  };

  const getVolumetricBeamSprite = (key: string, rgb: string) =>
    getCustomSprite(key, 96, 220, (cctx, cw, ch) => {
      // Soft horizontal bell-curve cross-section modulated by vertical fade
      const hGrad = cctx.createLinearGradient(0, 0, cw, 0);
      hGrad.addColorStop(0, `rgba(${rgb}, 0)`);
      hGrad.addColorStop(0.28, `rgba(${rgb}, 0.28)`);
      hGrad.addColorStop(0.5, `rgba(${rgb}, 0.85)`);
      hGrad.addColorStop(0.72, `rgba(${rgb}, 0.28)`);
      hGrad.addColorStop(1, `rgba(${rgb}, 0)`);
      cctx.fillStyle = hGrad;
      cctx.fillRect(0, 0, cw, ch);

      cctx.globalCompositeOperation = "destination-in";
      const vGrad = cctx.createLinearGradient(0, 0, 0, ch);
      vGrad.addColorStop(0, "rgba(0,0,0,0.08)");
      vGrad.addColorStop(0.18, "rgba(0,0,0,0.92)");
      vGrad.addColorStop(0.65, "rgba(0,0,0,0.42)");
      vGrad.addColorStop(1, "rgba(0,0,0,0)");
      cctx.fillStyle = vGrad;
      cctx.fillRect(0, 0, cw, ch);
      cctx.globalCompositeOperation = "source-over";
    });

  const getBambooFrondSprite = (key: string, rgb: string) =>
    getCustomSprite(key, 180, 240, (cctx, cw, ch) => {
      // Simulate optical defocus with 3 soft layered passes — zero ctx.filter overhead!
      const passes: Array<[number, number, number]> = [
        [0, 0, 0.36],
        [2.2, 1.4, 0.2],
        [-2.2, -1.2, 0.2]
      ];
      for (const [ox, oy, alpha] of passes) {
        cctx.save();
        cctx.translate(ox, oy);
        cctx.strokeStyle = `rgba(${rgb}, ${alpha * 0.72})`;
        cctx.fillStyle = `rgba(${rgb}, ${alpha})`;
        cctx.lineCap = "round";

        // Slender curved bamboo culm
        cctx.lineWidth = 3.2;
        cctx.beginPath();
        cctx.moveTo(cw * 0.22, ch * 0.96);
        cctx.quadraticCurveTo(cw * 0.34, ch * 0.5, cw * 0.62, ch * 0.08);
        cctx.stroke();

        // Clusters of graceful lance-shaped bamboo leaves
        const leaves: Array<[number, number, number, number, number]> = [
          [0.32, 0.72, -0.42, 46, 7.5],
          [0.34, 0.69, 0.16, 52, 8],
          [0.39, 0.54, -0.68, 44, 7],
          [0.42, 0.52, -0.05, 58, 8.5],
          [0.43, 0.5, 0.44, 48, 7.5],
          [0.5, 0.34, -0.55, 42, 7],
          [0.52, 0.32, 0.08, 54, 8],
          [0.54, 0.31, 0.56, 42, 6.8],
          [0.59, 0.16, -0.35, 38, 6.2],
          [0.61, 0.14, 0.28, 44, 6.8]
        ];
        for (const [nx, ny, ang, len, wid] of leaves) {
          cctx.save();
          cctx.translate(cw * nx, ch * ny);
          cctx.rotate(ang);
          cctx.beginPath();
          cctx.moveTo(0, 0);
          cctx.quadraticCurveTo(len * 0.42, -wid, len, 0);
          cctx.quadraticCurveTo(len * 0.42, wid, 0, 0);
          cctx.closePath();
          cctx.fill();
          cctx.restore();
        }
        cctx.restore();
      }
    });

  const draw = (
    ctx: CanvasRenderingContext2D,
    scene: ExtraAmbientSceneKind,
    s: ExtraSceneFrameState
  ) => {
    const { width: w, height: h, sec, isDark, energy, pointer } = s;
    const step = Math.min(2.5, Math.max(0.25, (s.dt ?? 1 / 48) * 48));
    const boost = 1 + energy * 0.65;
    ctx.clearRect(0, 0, w, h);

    switch (scene) {
      case "pearl-bokeh": {
        const palettes = isDark
          ? [
              [148, 163, 184],
              [125, 211, 252],
              [196, 181, 253]
            ]
          : [
              [186, 230, 253],
              [226, 232, 240],
              [221, 214, 254]
            ];
        const alpha = (isDark ? 0.095 : 0.18) * (0.85 + energy * 0.35);
        ctx.globalAlpha = alpha;
        for (const p of bokehOrbs) {
          const x = ((p.x + Math.sin(sec * 0.18 * p.speed + p.phase) * 70) % (w + 180) + w + 180) % (w + 180) - 90;
          const y = ((p.y + Math.cos(sec * 0.14 * p.speed + p.phase) * 55) % (h + 180) + h + 180) % (h + 180) - 90;
          const radius = (65 + p.r * 130) * (1 + Math.sin(sec * 0.5 + p.phase) * 0.08);
          const colIdx = Math.floor(p.hue * palettes.length) % palettes.length;
          const col = palettes[colIdx]!;
          const sprite = getGlowSprite(`pearl-${isDark ? "d" : "l"}-${colIdx}`, 128, [
            [0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, 1)`],
            [0.6, `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.35)`],
            [1, "rgba(0,0,0,0)"]
          ]);
          if (sprite) {
            ctx.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
          }
        }
        ctx.globalAlpha = 1;
        return;
      }

      case "breathing-mesh": {
        const blobs = isDark
          ? [
              { x: 0.22, y: 0.24, r: 0.42, c: [59, 130, 246], a: 0.14 },
              { x: 0.78, y: 0.32, r: 0.44, c: [168, 85, 247], a: 0.12 },
              { x: 0.52, y: 0.78, r: 0.46, c: [45, 212, 191], a: 0.11 }
            ]
          : [
              { x: 0.22, y: 0.24, r: 0.42, c: [147, 197, 253], a: 0.24 },
              { x: 0.78, y: 0.32, r: 0.44, c: [216, 180, 254], a: 0.2 },
              { x: 0.52, y: 0.78, r: 0.46, c: [153, 246, 228], a: 0.2 }
            ];
        const minDim = Math.min(w, h);
        blobs.forEach((b, i) => {
          const ox = Math.sin(sec * 0.24 * boost + i * 2.1) * w * 0.09;
          const oy = Math.cos(sec * 0.19 * boost + i * 1.7) * h * 0.08;
          const bx = b.x * w + ox;
          const by = b.y * h + oy;
          const br = minDim * b.r * (1 + Math.sin(sec * 0.4 + i) * 0.07 + energy * 0.08);
          const sprite = getGlowSprite(`mesh-${isDark ? "d" : "l"}-${i}`, 128, [
            [0, `rgba(${b.c[0]}, ${b.c[1]}, ${b.c[2]}, 1)`],
            [1, "rgba(0,0,0,0)"]
          ]);
          if (sprite) {
            ctx.globalAlpha = b.a * (1 + energy * 0.3);
            ctx.drawImage(sprite, bx - br, by - br, br * 2, br * 2);
          }
        });
        ctx.globalAlpha = 1;
        return;
      }

      case "silk-caustics": {
        ctx.save();
        const col = isDark ? "56, 189, 248" : "14, 165, 233";
        for (let i = 0; i < 9; i++) {
          const cx = w * (0.12 + (i % 3) * 0.38) + Math.sin(sec * 0.32 + i * 1.3) * 70;
          const cy = h * (0.18 + Math.floor(i / 3) * 0.32) + Math.cos(sec * 0.27 + i * 1.1) * 55;
          const rx = 110 + (i % 4) * 35 + Math.sin(sec * 0.5 + i) * 24;
          const ry = 60 + (i % 3) * 28 + Math.cos(sec * 0.45 + i) * 18;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(sec * 0.08 * (i % 2 === 0 ? 1 : -1) + i);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${col}, ${(isDark ? 0.09 : 0.11) * (1 + energy * 0.4)})`;
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
        return;
      }

      case "zen-ripples": {
        const col = isDark ? "203, 213, 225" : "71, 85, 105";
        for (const r of ripples) {
          const age = (sec * (0.26 + energy * 0.15) - r.born) % 5.5;
          const norm = ((age + 5.5) % 5.5) / 5.5;
          const radius = 14 + norm * r.maxR;
          const alpha = Math.sin(norm * Math.PI) * (isDark ? 0.16 : 0.13);
          ctx.beginPath();
          ctx.arc(r.x % w, r.y % h, radius, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${col}, ${alpha})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();

          if (norm > 0.14) {
            const inner = 14 + (norm - 0.14) * r.maxR;
            ctx.beginPath();
            ctx.arc(r.x % w, r.y % h, inner, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(${col}, ${alpha * 0.55})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
        return;
      }

      case "event-horizon": {
        const cx = w * 0.73;
        const cy = h * 0.35;
        const coreR = Math.min(w, h) * 0.105;
        const pulse = 1 + Math.sin(sec * 0.55) * 0.025 + energy * 0.06;

        // 1. Pre-baked gravitational lensing halo (single drawImage)
        const halo = getGlowSprite(
          `eh-halo-${isDark ? "d" : "l"}`,
          192,
          isDark
            ? [
                [0, "rgba(251, 191, 36, 0.02)"],
                [0.34, "rgba(251, 146, 60, 0.24)"],
                [0.56, "rgba(56, 189, 248, 0.11)"],
                [0.82, "rgba(99, 102, 241, 0.04)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
            : [
                [0, "rgba(217, 119, 6, 0.02)"],
                [0.36, "rgba(245, 158, 11, 0.16)"],
                [0.6, "rgba(14, 165, 233, 0.09)"],
                [0.85, "rgba(99, 102, 241, 0.03)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
        );
        if (halo) {
          const hr = coreR * 3.1 * pulse;
          ctx.drawImage(halo, cx - hr, cy - hr, hr * 2, hr * 2);
        }

        // 2. Back half of tilted relativistic accretion arcs
        const tilt = -0.26;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);

        const arcs: Array<{ rx: number; ry: number; color: string; lw: number }> = isDark
          ? [
              { rx: coreR * 2.55, ry: coreR * 0.56, color: "rgba(56, 189, 248, 0.14)", lw: 2.2 },
              { rx: coreR * 2.15, ry: coreR * 0.45, color: "rgba(251, 146, 60, 0.22)", lw: 3.4 },
              { rx: coreR * 1.72, ry: coreR * 0.34, color: "rgba(253, 224, 71, 0.28)", lw: 2.0 }
            ]
          : [
              { rx: coreR * 2.55, ry: coreR * 0.56, color: "rgba(2, 132, 199, 0.11)", lw: 2.2 },
              { rx: coreR * 2.15, ry: coreR * 0.45, color: "rgba(217, 119, 6, 0.17)", lw: 3.2 },
              { rx: coreR * 1.72, ry: coreR * 0.34, color: "rgba(245, 158, 11, 0.22)", lw: 1.8 }
            ];

        for (const a of arcs) {
          ctx.beginPath();
          ctx.ellipse(0, 0, a.rx * pulse, a.ry * pulse, 0, Math.PI, Math.PI * 2);
          ctx.strokeStyle = a.color;
          ctx.lineWidth = a.lw;
          ctx.stroke();
        }
        ctx.restore();

        // 3. Event horizon shadow core + delicate Einstein photon ring
        ctx.beginPath();
        ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(6, 9, 18, 0.72)" : "rgba(30, 41, 59, 0.12)";
        ctx.fill();
        ctx.strokeStyle = isDark
          ? `rgba(253, 224, 71, ${0.32 + energy * 0.16})`
          : `rgba(217, 119, 6, ${0.24 + energy * 0.12})`;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        // Upper lensed light arch
        ctx.beginPath();
        ctx.arc(cx, cy, coreR * 1.18, Math.PI * 1.08, Math.PI * 1.92);
        ctx.strokeStyle = isDark ? "rgba(251, 191, 36, 0.2)" : "rgba(217, 119, 6, 0.14)";
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // 4. Front half of accretion arcs + orbiting stardust (2 batched fills)
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        for (const a of arcs) {
          ctx.beginPath();
          ctx.ellipse(0, 0, a.rx * pulse, a.ry * pulse, 0, 0, Math.PI);
          ctx.strokeStyle = a.color;
          ctx.lineWidth = a.lw;
          ctx.stroke();
        }

        const warmDust: Array<[number, number, number]> = [];
        const coolDust: Array<[number, number, number]> = [];
        for (const p of eventHorizonDust) {
          const band = 1.32 + p.r * 1.55;
          const ang = p.phase + sec * (0.24 + (1 - p.r) * 0.34) * boost;
          const px = Math.cos(ang) * coreR * band * pulse;
          const py = Math.sin(ang) * coreR * band * 0.23 * pulse;
          const rad = 0.85 + p.alt * 1.35;
          if (p.hue > 0.35) warmDust.push([px, py, rad]);
          else coolDust.push([px, py, rad]);
        }
        ctx.beginPath();
        for (const [px, py, rad] of warmDust) {
          ctx.moveTo(px + rad, py);
          ctx.arc(px, py, rad, 0, Math.PI * 2);
        }
        ctx.fillStyle = isDark ? "rgba(253, 224, 71, 0.42)" : "rgba(217, 119, 6, 0.3)";
        ctx.fill();

        ctx.beginPath();
        for (const [px, py, rad] of coolDust) {
          ctx.moveTo(px + rad, py);
          ctx.arc(px, py, rad, 0, Math.PI * 2);
        }
        ctx.fillStyle = isDark ? "rgba(125, 211, 252, 0.34)" : "rgba(2, 132, 199, 0.24)";
        ctx.fill();
        ctx.restore();
        return;
      }

      case "saturn-rings": {
        // Asymmetric corner planetary composition so rings sweep gracefully across negative space
        const minDim = Math.min(w, h);
        const cx = w * 0.88;
        const cy = h * 0.22;
        const planetR = minDim * 0.21;
        const tilt = -0.36;

        // Soft planetary atmospheric glow (pre-baked sprite)
        const limb = getGlowSprite(
          `saturn-limb-${isDark ? "d" : "l"}`,
          160,
          isDark
            ? [
                [0, "rgba(251, 191, 36, 0.16)"],
                [0.52, "rgba(148, 163, 184, 0.08)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
            : [
                [0, "rgba(217, 119, 6, 0.12)"],
                [0.55, "rgba(100, 116, 139, 0.06)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
        );
        if (limb) {
          const lr = planetR * 2.15;
          ctx.drawImage(limb, cx - lr, cy - lr, lr * 2, lr * 2);
        }

        // Subtle planetary crescent outline
        ctx.beginPath();
        ctx.arc(cx, cy, planetR, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(15, 23, 42, 0.28)" : "rgba(148, 163, 184, 0.08)";
        ctx.fill();
        ctx.strokeStyle = isDark ? "rgba(226, 232, 240, 0.16)" : "rgba(71, 85, 105, 0.14)";
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Concentric ring guides & orbiting ice crystals
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);

        const ringScales = [1.42, 1.68, 1.98, 2.34, 2.75];
        for (let i = 0; i < ringScales.length; i++) {
          const sc = ringScales[i]!;
          ctx.beginPath();
          ctx.ellipse(0, 0, planetR * sc, planetR * sc * 0.31, 0, 0, Math.PI * 2);
          ctx.strokeStyle = isDark
            ? `rgba(226, 232, 240, ${i === 2 ? 0.14 : 0.075})`
            : `rgba(71, 85, 105, ${i === 2 ? 0.12 : 0.065})`;
          ctx.lineWidth = i === 2 ? 1.3 : 0.85;
          ctx.stroke();
        }

        // Batched ice-ring dust particles (2 fills: cool ice + warm amber)
        const iceDots: Array<[number, number, number]> = [];
        const goldDots: Array<[number, number, number]> = [];
        for (const p of saturnParticles) {
          // Leave subtle Cassini gap around band ~1.88
          const rawBand = 1.38 + p.r * 1.48;
          const band = rawBand > 1.82 && rawBand < 1.94 ? rawBand + 0.14 : rawBand;
          const omega = (0.045 + (1 - p.r) * 0.075) * boost;
          const ang = p.phase + sec * omega;
          const px = Math.cos(ang) * planetR * band;
          const py = Math.sin(ang) * planetR * band * 0.31;
          const rad = 0.8 + p.alt * 1.45;
          if (p.hue > 0.28) iceDots.push([px, py, rad]);
          else goldDots.push([px, py, rad]);
        }

        ctx.beginPath();
        for (const [px, py, rad] of iceDots) {
          ctx.moveTo(px + rad, py);
          ctx.arc(px, py, rad, 0, Math.PI * 2);
        }
        ctx.fillStyle = isDark ? "rgba(226, 232, 240, 0.36)" : "rgba(71, 85, 105, 0.26)";
        ctx.fill();

        ctx.beginPath();
        for (const [px, py, rad] of goldDots) {
          ctx.moveTo(px + rad, py);
          ctx.arc(px, py, rad, 0, Math.PI * 2);
        }
        ctx.fillStyle = isDark ? "rgba(251, 191, 36, 0.34)" : "rgba(217, 119, 6, 0.25)";
        ctx.fill();

        // Single serene shepherd moon gliding outside the outer ring
        const moonA = sec * 0.11 * boost + 2.4;
        const mx = Math.cos(moonA) * planetR * 3.05;
        const my = Math.sin(moonA) * planetR * 3.05 * 0.31;
        ctx.beginPath();
        ctx.arc(mx, my, 2.8, 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "rgba(248, 250, 252, 0.65)" : "rgba(51, 65, 85, 0.45)";
        ctx.fill();
        ctx.restore();
        return;
      }

      case "perseid-shower": {
        // 1. Diagonal ultra-soft Milky Way haze (3 pre-baked glow blits)
        const mwGlow = getGlowSprite(
          `perseid-mw-${isDark ? "d" : "l"}`,
          128,
          isDark
            ? [
                [0, "rgba(129, 140, 248, 0.12)"],
                [0.5, "rgba(56, 189, 248, 0.05)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
            : [
                [0, "rgba(99, 102, 241, 0.08)"],
                [0.5, "rgba(56, 189, 248, 0.04)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
        );
        if (mwGlow) {
          const minDim = Math.min(w, h);
          const anchors: Array<[number, number, number]> = [
            [0.2, 0.78, 0.42],
            [0.52, 0.48, 0.48],
            [0.82, 0.22, 0.4]
          ];
          for (const [ax, ay, ar] of anchors) {
            const rad = minDim * ar;
            ctx.drawImage(mwGlow, w * ax - rad, h * ay - rad, rad * 2, rad * 2);
          }
        }

        // 2. Twinkling deep-sky starfield (2 batched fills)
        const dimStars: Array<[number, number, number]> = [];
        const brightStars: Array<[number, number, number]> = [];
        for (const p of perseidStars) {
          const sx = (p.x / w0) * w;
          const sy = (p.y / h0) * h;
          const tw = 0.5 + 0.5 * Math.sin(sec * (0.9 + p.speed) + p.phase);
          const rad = 0.75 + p.r * 1.15;
          if (tw > 0.62) brightStars.push([sx, sy, rad]);
          else dimStars.push([sx, sy, rad * 0.85]);
        }
        ctx.beginPath();
        for (const [sx, sy, r] of dimStars) {
          ctx.moveTo(sx + r, sy);
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
        }
        ctx.fillStyle = isDark ? "rgba(203, 213, 225, 0.22)" : "rgba(71, 85, 105, 0.16)";
        ctx.fill();

        ctx.beginPath();
        for (const [sx, sy, r] of brightStars) {
          ctx.moveTo(sx + r, sy);
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
        }
        ctx.fillStyle = isDark ? "rgba(224, 242, 254, 0.52)" : "rgba(79, 70, 229, 0.34)";
        ctx.fill();

        // 3. Occasional smooth Perseid meteors using a pre-baked tapered tail sprite
        const meteorSprite = getCustomSprite(
          `perseid-tail-${isDark ? "d" : "l"}`,
          128,
          8,
          (cctx, cw, ch) => {
            const g = cctx.createLinearGradient(0, ch * 0.5, cw, ch * 0.5);
            g.addColorStop(0, "rgba(0, 0, 0, 0)");
            g.addColorStop(
              0.65,
              isDark ? "rgba(125, 211, 252, 0.45)" : "rgba(59, 130, 246, 0.32)"
            );
            g.addColorStop(
              1,
              isDark ? "rgba(248, 250, 252, 0.95)" : "rgba(79, 70, 229, 0.72)"
            );
            cctx.fillStyle = g;
            cctx.fillRect(0, ch * 0.3, cw, ch * 0.4);
          }
        );
        if (meteorSprite) {
          for (const m of perseidMeteors) {
            const localT = (sec * (0.9 + energy * 0.45) + m.offset) % m.cycle;
            const activeDur = 1.05;
            if (localT > activeDur) continue;
            const u = localT / activeDur;
            const fade = Math.sin(u * Math.PI);
            const dist = u * m.travel;
            const hx = w * m.startX + Math.cos(m.angle) * dist;
            const hy = h * m.startY + Math.sin(m.angle) * dist;
            const len = m.length * (0.55 + fade * 0.55);

            ctx.save();
            ctx.globalAlpha = fade * (isDark ? 0.82 : 0.65);
            ctx.translate(hx, hy);
            ctx.rotate(m.angle);
            ctx.drawImage(meteorSprite, -len, -3.5, len, 7);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        }
        return;
      }

      case "celestial-astrolabe": {
        const minDim = Math.min(w, h);
        const cx = w * 0.77;
        const cy = h * 0.44;
        const R = minDim * 0.31;
        const ink = isDark ? "203, 213, 225" : "71, 85, 105";
        const gold = isDark ? "251, 191, 36" : "180, 83, 9";

        // Outer celestial sphere & graduated degree ticks (batched)
        const slowRot = sec * 0.035 * boost;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.arc(cx, cy, R * 0.86, 0, Math.PI * 2);
        for (let i = 0; i < 36; i++) {
          const a = slowRot + (i / 36) * Math.PI * 2;
          const inner = i % 3 === 0 ? R * 0.9 : R * 0.94;
          ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
          ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
        }
        ctx.strokeStyle = `rgba(${ink}, ${isDark ? 0.14 : 0.12})`;
        ctx.lineWidth = 0.9;
        ctx.stroke();

        // Tilted golden ecliptic ring + slowly precessing meridian
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(-0.34 + Math.sin(sec * 0.08) * 0.04);
        ctx.beginPath();
        ctx.ellipse(0, 0, R * 0.96, R * 0.42, 0, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${gold}, ${isDark ? 0.24 : 0.19})`;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        // Constellation chord & nodes along the ecliptic
        ctx.beginPath();
        const nodes: Array<[number, number]> = [];
        for (let i = 0; i < 8; i++) {
          const a = -slowRot * 1.4 + (i / 8) * Math.PI * 2;
          const nx = Math.cos(a) * R * 0.96;
          const ny = Math.sin(a) * R * 0.42;
          nodes.push([nx, ny]);
        }
        for (let i = 0; i < nodes.length; i += 2) {
          const a = nodes[i]!;
          const b = nodes[(i + 1) % nodes.length]!;
          ctx.moveTo(a[0], a[1]);
          ctx.lineTo(b[0], b[1]);
        }
        ctx.strokeStyle = `rgba(${ink}, ${isDark ? 0.1 : 0.08})`;
        ctx.lineWidth = 0.75;
        ctx.stroke();

        ctx.beginPath();
        for (const [nx, ny] of nodes) {
          ctx.moveTo(nx + 2.2, ny);
          ctx.arc(nx, ny, 2.2, 0, Math.PI * 2);
        }
        ctx.fillStyle = `rgba(${gold}, ${isDark ? 0.52 : 0.4})`;
        ctx.fill();
        ctx.restore();

        // Subtle waxing/waning moon phase dial in opposite upper-left negative space
        const mx = w * 0.15;
        const my = h * 0.24;
        const mr = Math.max(14, minDim * 0.032);
        const moonHalo = getGlowSprite(
          `astro-moon-${isDark ? "d" : "l"}`,
          64,
          isDark
            ? [
                [0, "rgba(226, 232, 240, 0.16)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
            : [
                [0, "rgba(148, 163, 184, 0.14)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
        );
        if (moonHalo) {
          ctx.drawImage(moonHalo, mx - mr * 2.6, my - mr * 2.6, mr * 5.2, mr * 5.2);
        }
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${ink}, ${isDark ? 0.22 : 0.18})`;
        ctx.lineWidth = 0.9;
        ctx.stroke();

        const phaseOffset = Math.sin(sec * 0.18) * mr * 0.85;
        ctx.save();
        ctx.beginPath();
        ctx.arc(mx, my, mr - 1, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = `rgba(${gold}, ${isDark ? 0.22 : 0.16})`;
        ctx.beginPath();
        ctx.arc(mx + phaseOffset, my, mr * 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        return;
      }

      case "forest-godrays": {
        const beamSprite = getVolumetricBeamSprite(
          `godray-${isDark ? "d" : "l"}`,
          isDark ? "253, 224, 130" : "245, 180, 72"
        );
        const moteSprite = getGlowSprite(
          `godray-mote-${isDark ? "d" : "l"}`,
          24,
          isDark
            ? [
                [0, "rgba(254, 243, 199, 0.62)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
            : [
                [0, "rgba(217, 119, 6, 0.36)"],
                [1, "rgba(0, 0, 0, 0)"]
              ]
        );

        // 5 diagonal volumetric Tyndall light beams (only 5 drawImage calls!)
        if (beamSprite) {
          const beams: Array<[number, number, number]> = [
            [0.08, 0.17, 0.24],
            [0.24, 0.22, 0.29],
            [0.44, 0.16, 0.22],
            [0.62, 0.24, 0.27],
            [0.82, 0.15, 0.2]
          ];
          const beamH = Math.hypot(w, h) * 0.95;
          for (let i = 0; i < beams.length; i++) {
            const [nx, bwFrac, baseAngle] = beams[i]!;
            const sway = Math.sin(sec * 0.22 + i * 1.45) * 0.035;
            const breath = 0.65 + 0.35 * Math.sin(sec * 0.34 + i * 1.9);
            const bw = Math.max(90, w * bwFrac);
            ctx.save();
            ctx.globalAlpha = (isDark ? 0.13 : 0.15) * breath * (1 + energy * 0.28);
            ctx.translate(w * nx, -h * 0.08);
            ctx.rotate(baseAngle + sway);
            ctx.drawImage(beamSprite, -bw * 0.5, 0, bw, beamH);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        }

        // Floating sunlit pollen dust motes
        if (moteSprite) {
          for (const p of godrayMotes) {
            p.x += (0.12 + Math.sin(sec * 0.45 + p.phase) * 0.16) * boost * step;
            p.y -= (0.09 + p.speed * 0.12) * step;
            if (p.x > w + 16) p.x = -16;
            if (p.x < -16) p.x = w + 16;
            if (p.y < -16) {
              p.y = h + 16;
              p.x = (p.x + w * 0.31) % w;
            }
            const twinkle = 0.38 + 0.62 * (0.5 + 0.5 * Math.sin(sec * 1.1 + p.phase));
            const r = 3.5 + p.r * 5.5;
            ctx.globalAlpha = twinkle;
            ctx.drawImage(moteSprite, p.x - r, p.y - r, r * 2, r * 2);
          }
          ctx.globalAlpha = 1;
        }
        return;
      }

      case "twilight-clouds": {
        const palettes: readonly [number, number, number][] = isDark
          ? [
              [251, 146, 60],
              [192, 132, 252],
              [96, 165, 250]
            ]
          : [
              [253, 186, 116],
              [244, 114, 182],
              [147, 197, 253]
            ];
        const baseAlpha = (isDark ? 0.1 : 0.16) * (0.9 + energy * 0.25);

        for (let i = 0; i < twilightPuffs.length; i++) {
          const puff = twilightPuffs[i]!;
          const col = palettes[puff.tint % palettes.length]!;
          const sprite = getGlowSprite(`twilight-${isDark ? "d" : "l"}-${puff.tint}`, 128, [
            [0, `rgba(${col[0]}, ${col[1]}, ${col[2]}, 1)`],
            [0.52, `rgba(${col[0]}, ${col[1]}, ${col[2]}, 0.35)`],
            [1, "rgba(0, 0, 0, 0)"]
          ]);
          if (!sprite) continue;
          const spanW = w + puff.rx * 2.4;
          const x =
            (((puff.x + sec * puff.speed * 18 * boost) % spanW) + spanW) % spanW - puff.rx * 1.2;
          const y =
            (puff.y / h0) * h + Math.sin(sec * 0.18 + puff.phase) * 14;
          ctx.globalAlpha = baseAlpha * (0.78 + 0.22 * Math.sin(sec * 0.25 + puff.phase));
          ctx.drawImage(sprite, x - puff.rx, y - puff.ry, puff.rx * 2, puff.ry * 2);
        }
        ctx.globalAlpha = 1;
        return;
      }

      case "sunlit-abyss": {
        const curtainSprite = getVolumetricBeamSprite(
          `abyss-curtain-${isDark ? "d" : "l"}`,
          isDark ? "56, 189, 248" : "14, 165, 233"
        );
        if (curtainSprite) {
          const curtainH = h * 0.92;
          for (let i = 0; i < 6; i++) {
            const nx = 0.08 + i * 0.17;
            const wave = Math.sin(sec * 0.35 + i * 1.3);
            const bw = Math.max(85, w * (0.14 + (i % 3) * 0.04));
            ctx.save();
            ctx.globalAlpha =
              (isDark ? 0.11 : 0.12) * (0.65 + 0.35 * wave) * (1 + energy * 0.25);
            ctx.translate(w * nx + wave * 24, -h * 0.06);
            ctx.rotate(-0.14 + Math.cos(sec * 0.26 + i) * 0.06);
            ctx.drawImage(curtainSprite, -bw * 0.5, 0, bw, curtainH);
            ctx.restore();
          }
          ctx.globalAlpha = 1;
        }

        // Sparse slow-rising translucent micro-bubbles (batched stroke + glint)
        const strokeCol = isDark ? "125, 211, 252" : "2, 132, 199";
        ctx.beginPath();
        for (const p of abyssBubbles) {
          p.y -= (0.2 + p.speed * 0.28) * boost * step;
          p.x += Math.sin(sec * 0.7 + p.phase) * 0.22 * step;
          if (p.y < -14) {
            p.y = h + 14;
            p.x = (p.x + w * 0.27) % w;
          }
          if (p.x < -14) p.x = w + 14;
          if (p.x > w + 14) p.x = -14;
          const r = 1.6 + p.r * 3.4;
          ctx.moveTo(p.x + r, p.y);
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        }
        ctx.strokeStyle = `rgba(${strokeCol}, ${isDark ? 0.26 : 0.22})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
        return;
      }

      case "bamboo-shadows": {
        const frond = getBambooFrondSprite(
          `bamboo-frond-${isDark ? "d" : "l"}`,
          isDark ? "148, 163, 184" : "51, 65, 85"
        );
        if (!frond) return;

        const minDim = Math.min(w, h);
        const scale = Math.max(0.75, minDim / 640);
        const fw = 180 * scale;
        const fh = 240 * scale;

        // 5 edge-framed soft bamboo shadows gently swaying in window breeze (5 drawImage calls!)
        const placements: Array<{
          x: number;
          y: number;
          baseRot: number;
          flipX: number;
          sz: number;
          phase: number;
          alpha: number;
        }> = [
          { x: -fw * 0.14, y: h * 0.34, baseRot: 0.42, flipX: 1, sz: 1.12, phase: 0.2, alpha: 0.28 },
          { x: w * 0.04, y: h * 0.76, baseRot: 0.22, flipX: 1, sz: 0.92, phase: 1.6, alpha: 0.22 },
          { x: w + fw * 0.12, y: h * 0.28, baseRot: -0.36, flipX: -1, sz: 1.18, phase: 2.8, alpha: 0.26 },
          { x: w * 0.96, y: h * 0.84, baseRot: -0.18, flipX: -1, sz: 0.96, phase: 4.1, alpha: 0.22 },
          { x: w * 0.78, y: -fh * 0.06, baseRot: 2.55, flipX: 1, sz: 0.86, phase: 5.2, alpha: 0.18 }
        ];

        for (const item of placements) {
          const gust =
            Math.sin(sec * 0.42 * boost + item.phase) * 0.048 +
            Math.sin(sec * 0.95 + item.phase * 1.7) * 0.014;
          ctx.save();
          ctx.globalAlpha = item.alpha * (isDark ? 0.72 : 0.82);
          ctx.translate(item.x, item.y);
          ctx.rotate(item.baseRot + gust);
          ctx.scale(item.flipX * item.sz, item.sz);
          // Pivot around stem base (0.22, 0.96)
          ctx.drawImage(frond, -fw * 0.22, -fh * 0.96, fw, fh);
          ctx.restore();
        }
        ctx.globalAlpha = 1;
        return;
      }

      case "dandelion-drift": {
        const col = isDark ? "226, 232, 240" : "100, 116, 139";
        for (const p of dandelionSeeds) {
          p.x += (0.28 + p.speed * 0.25) * boost * step;
          p.y -= (0.14 + Math.sin(sec * 0.8 + p.phase) * 0.22) * step;
          if (pointer.active) {
            const dx = p.x - pointer.x;
            const dy = p.y - pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 12100 && distSq > 1) {
              const dist = Math.sqrt(distSq);
              p.x += (dx / dist) * 0.9 * step;
              p.y += (dy / dist) * 0.9 * step;
            }
          }
          if (p.x > w + 24) p.x = -20;
          if (p.y < -24) p.y = h + 20;
          if (p.y > h + 24) p.y = -20;

          const size = 4 + p.r * 5;
          const alpha = isDark ? 0.24 : 0.22;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.sin(sec * 0.6 + p.phase) * 0.35);
          ctx.strokeStyle = `rgba(${col}, ${alpha})`;
          ctx.lineWidth = 0.85;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(0, size * 1.45);
          for (let k = -2; k <= 2; k++) {
            const a = -Math.PI / 2 + k * 0.32;
            ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * size, Math.sin(a) * size);
          }
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

      case "autumn-ginkgo": {
        for (const p of ginkgoLeaves) {
          p.x += (0.22 + Math.sin(sec * 0.7 + p.phase) * 0.35) * boost * step;
          p.y += (0.34 + p.speed * 0.28) * boost * step;
          if (p.x > w + 30) p.x = -24;
          if (p.y > h + 30) {
            p.y = -24;
            p.x = (p.x + w * 0.37) % w;
          }
          const sz = 7 + p.r * 8;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(sec * 0.45 * (p.alt > 0.5 ? 1 : -1) + p.phase);
          ctx.scale(1, 0.72 + Math.sin(sec + p.phase) * 0.24);
          ctx.beginPath();
          ctx.moveTo(0, sz * 0.45);
          ctx.arc(0, 0, sz, -Math.PI * 0.82, -Math.PI * 0.18);
          ctx.closePath();
          ctx.fillStyle = isDark
            ? `rgba(251, 191, 36, ${0.14 + p.hue * 0.14})`
            : `rgba(217, 119, 6, ${0.14 + p.hue * 0.14})`;
          ctx.fill();
          ctx.restore();
        }
        return;
      }

      case "mist-lanterns": {
        const sprite = getGlowSprite(
          `lantern-${isDark ? "d" : "l"}`,
          64,
          isDark
            ? [
                [0, "rgba(253, 224, 71, 0.24)"],
                [0.45, "rgba(251, 146, 60, 0.09)"],
                [1, "rgba(0,0,0,0)"]
              ]
            : [
                [0, "rgba(249, 115, 22, 0.18)"],
                [0.45, "rgba(251, 191, 36, 0.08)"],
                [1, "rgba(0,0,0,0)"]
              ]
        );
        for (const p of lanterns) {
          p.y -= (0.22 + p.speed * 0.24) * boost * step;
          p.x += Math.sin(sec * 0.45 + p.phase) * 0.18 * step;
          if (p.y < -40) {
            p.y = h + 36;
            p.x = (p.x + w * 0.29) % w;
          }
          if (sprite) {
            const glowR = 22 + p.r * 36;
            const flicker = 0.86 + Math.sin(sec * 2.2 + p.phase) * 0.14;
            ctx.globalAlpha = flicker;
            ctx.drawImage(sprite, p.x - glowR, p.y - glowR, glowR * 2, glowR * 2);
          }
        }
        ctx.globalAlpha = 1;
        return;
      }

      case "bioluminescent-tide": {
        const spriteTeal = getGlowSprite(`bio-teal-${isDark ? "d" : "l"}`, 48, [
          [0, `rgba(45, 212, 191, ${isDark ? 0.36 : 0.24})`],
          [1, "rgba(0,0,0,0)"]
        ]);
        const spriteSky = getGlowSprite(`bio-sky-${isDark ? "d" : "l"}`, 48, [
          [0, `rgba(56, 189, 248, ${isDark ? 0.36 : 0.24})`],
          [1, "rgba(0,0,0,0)"]
        ]);
        for (const p of bioNodes) {
          p.x += (0.28 + Math.cos(sec * 0.4 + p.phase) * 0.25) * boost * step;
          p.y += Math.sin(sec * 0.55 + p.x * 0.008 + p.phase) * 0.35 * step;
          if (p.x > w + 18) p.x = -18;
          if (p.y < -18) p.y = h + 18;
          if (p.y > h + 18) p.y = -18;

          const pulse = 0.5 + 0.5 * Math.sin(sec * 1.4 + p.phase);
          const rad = (2.5 + p.r * 5.5) * 3.2;
          const sprite = p.alt > 0.5 ? spriteTeal : spriteSky;
          if (sprite) {
            ctx.globalAlpha = pulse;
            ctx.drawImage(sprite, p.x - rad, p.y - rad, rad * 2, rad * 2);
          }
        }
        ctx.globalAlpha = 1;
        return;
      }

      case "constellation-web": {
        const dotCol = isDark ? "165, 180, 252" : "79, 70, 229";
        const linkDist = w < 640 ? 95 : 135;
        const linkDistSq = linkDist * linkDist;
        const ptrDist = linkDist * 1.2;
        const ptrDistSq = ptrDist * ptrDist;

        for (const p of starNodes) {
          p.x += p.vx * boost * step;
          p.y += p.vy * boost * step;
          if (p.x < 0 || p.x > w) p.vx *= -1;
          if (p.y < 0 || p.y > h) p.vy *= -1;
          p.x = Math.max(0, Math.min(w, p.x));
          p.y = Math.max(0, Math.min(h, p.y));
        }

        const nearLines: Array<[number, number, number, number]> = [];
        const farLines: Array<[number, number, number, number]> = [];
        for (let i = 0; i < starNodes.length; i++) {
          const a = starNodes[i]!;
          for (let j = i + 1; j < starNodes.length; j++) {
            const b = starNodes[j]!;
            const dx = a.x - b.x;
            const dy = a.y - b.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < linkDistSq) {
              if (dSq < linkDistSq * 0.35) {
                nearLines.push([a.x, a.y, b.x, b.y]);
              } else {
                farLines.push([a.x, a.y, b.x, b.y]);
              }
            }
          }
          if (pointer.active) {
            const dx = a.x - pointer.x;
            const dy = a.y - pointer.y;
            if (dx * dx + dy * dy < ptrDistSq) {
              nearLines.push([a.x, a.y, pointer.x, pointer.y]);
            }
          }
        }

        ctx.lineWidth = 0.75;
        if (farLines.length > 0) {
          ctx.beginPath();
          for (const [x1, y1, x2, y2] of farLines) {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
          }
          ctx.strokeStyle = `rgba(${dotCol}, ${isDark ? 0.08 : 0.065})`;
          ctx.stroke();
        }
        if (nearLines.length > 0) {
          ctx.beginPath();
          for (const [x1, y1, x2, y2] of nearLines) {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
          }
          ctx.strokeStyle = `rgba(${dotCol}, ${isDark ? 0.17 : 0.14})`;
          ctx.stroke();
        }

        ctx.beginPath();
        for (const a of starNodes) {
          const r = 1.2 + a.r * 1.4;
          ctx.moveTo(a.x + r, a.y);
          ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
        }
        ctx.fillStyle = `rgba(${dotCol}, ${isDark ? 0.42 : 0.3})`;
        ctx.fill();
        return;
      }

      case "eclipse-corona": {
        const cx = w * 0.72;
        const cy = h * 0.28;
        const baseR = Math.min(w, h) * 0.16;
        const pulse = 1 + Math.sin(sec * 0.9) * 0.03 + energy * 0.08;
        const g = ctx.createRadialGradient(cx, cy, baseR * 0.85, cx, cy, baseR * 2.5 * pulse);
        g.addColorStop(
          0,
          isDark ? `rgba(251, 146, 60, ${0.18 + energy * 0.12})` : `rgba(249, 115, 22, ${0.12 + energy * 0.08})`
        );
        g.addColorStop(
          0.45,
          isDark ? "rgba(250, 204, 21, 0.06)" : "rgba(251, 191, 36, 0.05)"
        );
        g.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(cx, cy, baseR * 2.5 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
        ctx.strokeStyle = isDark
          ? `rgba(253, 186, 116, ${0.26 + energy * 0.18})`
          : `rgba(234, 88, 12, ${0.18 + energy * 0.12})`;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        return;
      }

      case "nebula-bloom": {
        const layers = [
          { x: 0.3, y: 0.35, r: 0.38, c: isDark ? [139, 92, 246] : [196, 181, 253] },
          { x: 0.68, y: 0.62, r: 0.4, c: isDark ? [14, 165, 233] : [186, 230, 253] },
          { x: 0.52, y: 0.22, r: 0.34, c: isDark ? [236, 72, 153] : [251, 207, 232] }
        ];
        const minDim = Math.min(w, h);
        ctx.globalAlpha = isDark ? 0.12 : 0.18;
        layers.forEach((l, i) => {
          const ang = sec * 0.16 * (i % 2 === 0 ? 1 : -1) + i * 2;
          const x = l.x * w + Math.cos(ang) * 65;
          const y = l.y * h + Math.sin(ang) * 50;
          const rad = minDim * l.r * (1 + energy * 0.12);
          const sprite = getGlowSprite(`nebula-${isDark ? "d" : "l"}-${i}`, 128, [
            [0, `rgba(${l.c[0]}, ${l.c[1]}, ${l.c[2]}, 1)`],
            [1, "rgba(0,0,0,0)"]
          ]);
          if (sprite) {
            ctx.drawImage(sprite, x - rad, y - rad, rad * 2, rad * 2);
          }
        });
        ctx.globalAlpha = 1;
        return;
      }

      case "lunar-orbits": {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const col = isDark ? "203, 213, 225" : "71, 85, 105";
        const minDim = Math.min(w, h);
        for (let i = 0; i < 4; i++) {
          const rx = minDim * (0.2 + i * 0.11);
          const ry = rx * (0.52 + i * 0.06);
          const tilt = -0.22 + i * 0.15;
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(tilt);
          ctx.beginPath();
          ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${col}, ${isDark ? 0.1 : 0.085})`;
          ctx.lineWidth = 0.9;
          ctx.stroke();

          const theta = sec * (0.28 - i * 0.045) * boost + i * 1.9;
          const mx = Math.cos(theta) * rx;
          const my = Math.sin(theta) * ry;
          ctx.fillStyle = `rgba(${col}, ${isDark ? 0.45 : 0.34})`;
          ctx.beginPath();
          ctx.arc(mx, my, 2.5 + (i % 2), 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        return;
      }

      case "floating-prisms": {
        const stroke = isDark ? "125, 211, 252" : "56, 189, 248";
        for (const p of prismShapes) {
          p.x += p.vx * 0.5 * boost * step;
          p.y += p.vy * 0.5 * boost * step;
          if (p.x < -50) p.x = w + 50;
          if (p.x > w + 50) p.x = -50;
          if (p.y < -50) p.y = h + 50;
          if (p.y > h + 50) p.y = -50;

          const sides = p.alt > 0.5 ? 6 : 4;
          const rad = 18 + p.r * 30;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(sec * 0.18 * (p.hue > 0.5 ? 1 : -1) + p.phase);
          ctx.beginPath();
          for (let k = 0; k < sides; k++) {
            const a = (k / sides) * Math.PI * 2;
            const px = Math.cos(a) * rad;
            const py = Math.sin(a) * rad;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fillStyle = `rgba(${stroke}, ${isDark ? 0.04 : 0.055})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${stroke}, ${isDark ? 0.2 : 0.18})`;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

      case "magnetic-dots": {
        const gap = w < 640 ? 40 : 48;
        const col = isDark ? "148, 163, 184" : "100, 116, 139";
        const accent = isDark ? "56, 189, 248" : "2, 132, 199";
        const lowDots: Array<[number, number, number]> = [];
        const highDots: Array<[number, number, number]> = [];
        const accentDots: Array<[number, number, number]> = [];
        const ptrRadSq = 150 * 150;

        for (let x = gap * 0.5; x < w; x += gap) {
          for (let y = gap * 0.5; y < h; y += gap) {
            const wave = Math.sin(x * 0.012 + y * 0.01 + sec * 1.1 * boost) * 0.5 + 0.5;
            let prox = 0;
            if (pointer.active) {
              const dx = x - pointer.x;
              const dy = y - pointer.y;
              const dSq = dx * dx + dy * dy;
              if (dSq < ptrRadSq) prox = 1 - Math.sqrt(dSq) / 150;
            }
            const r = 1.1 + wave * 0.8 + prox * 2.1 + energy * 0.5;
            if (prox > 0.15) {
              accentDots.push([x, y, r]);
            } else if (wave > 0.55) {
              highDots.push([x, y, r]);
            } else {
              lowDots.push([x, y, r]);
            }
          }
        }
        const drawDotBatch = (dots: Array<[number, number, number]>, fill: string) => {
          if (dots.length === 0) return;
          ctx.beginPath();
          for (const [x, y, r] of dots) {
            ctx.moveTo(x + r, y);
            ctx.arc(x, y, r, 0, Math.PI * 2);
          }
          ctx.fillStyle = fill;
          ctx.fill();
        };
        drawDotBatch(lowDots, `rgba(${col}, ${isDark ? 0.14 : 0.12})`);
        drawDotBatch(highDots, `rgba(${col}, ${isDark ? 0.21 : 0.19})`);
        drawDotBatch(accentDots, `rgba(${accent}, 0.45)`);
        return;
      }

      case "voronoi-glass": {
        const col = isDark ? "129, 140, 248" : "99, 102, 241";
        const cols = w < 640 ? 4 : 7;
        const rows = w < 640 ? 5 : 5;
        const cw = w / cols;
        const ch = h / rows;
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const pulse = 0.5 + 0.5 * Math.sin(sec * 0.45 + idx * 0.9);
            const x = c * cw + Math.sin(idx * 1.7 + sec * 0.2) * 14;
            const y = r * ch + Math.cos(idx * 1.3 + sec * 0.18) * 12;
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(x + cw * 0.88, y + ch * 0.15);
            ctx.lineTo(x + cw * 0.72, y + ch * 0.92);
            ctx.lineTo(x + cw * 0.08, y + ch * 0.78);
            ctx.closePath();
            ctx.fillStyle = `rgba(${col}, ${(isDark ? 0.032 : 0.036) * pulse * (1 + energy * 0.4)})`;
            ctx.fill();
            ctx.strokeStyle = `rgba(${col}, ${isDark ? 0.075 : 0.065})`;
            ctx.lineWidth = 0.8;
            ctx.stroke();
          }
        }
        return;
      }

      case "orbit-rings": {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const col = isDark ? "148, 163, 184" : "71, 85, 105";
        const accent = isDark ? "56, 189, 248" : "2, 132, 199";
        const minDim = Math.min(w, h);
        for (let i = 0; i < 6; i++) {
          const rad = minDim * (0.14 + i * 0.095);
          const ox = Math.cos(sec * 0.14 + i * 1.1) * 18;
          const oy = Math.sin(sec * 0.12 + i * 1.4) * 18;
          const start = sec * (0.18 + i * 0.05) * (i % 2 === 0 ? 1 : -1) * boost;
          ctx.beginPath();
          ctx.arc(cx + ox, cy + oy, rad, start, start + Math.PI * 1.35);
          ctx.strokeStyle = i === 2 ? `rgba(${accent}, ${isDark ? 0.2 : 0.16})` : `rgba(${col}, ${isDark ? 0.11 : 0.09})`;
          ctx.lineWidth = i === 2 ? 1.5 : 0.9;
          ctx.stroke();
        }
        return;
      }

      case "lissajous-silk": {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const rx = Math.min(w * 0.36, 420);
        const ry = Math.min(h * 0.34, 300);
        const c1 = isDark ? "129, 140, 248" : "99, 102, 241";
        const c2 = isDark ? "244, 114, 182" : "236, 72, 153";
        for (let strand = 0; strand < 2; strand++) {
          ctx.beginPath();
          const phase = sec * 0.26 * boost + strand * 1.25;
          for (let i = 0; i <= 140; i++) {
            const u = (i / 140) * Math.PI * 2;
            const px = cx + Math.sin(3 * u + phase) * rx;
            const py = cy + Math.sin(2 * u + strand * 0.7) * ry;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.strokeStyle = `rgba(${strand === 0 ? c1 : c2}, ${(isDark ? 0.15 : 0.13) * (1 + energy * 0.4)})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }
        return;
      }

      case "watercolor-bloom": {
        const tones = isDark
          ? [
              [244, 114, 182],
              [96, 165, 250],
              [192, 132, 252],
              [52, 211, 153]
            ]
          : [
              [251, 207, 232],
              [191, 219, 254],
              [233, 213, 255],
              [167, 243, 208]
            ];
        for (let i = 0; i < 6; i++) {
          const toneIdx = i % tones.length;
          const tCol = tones[toneIdx]!;
          const x = w * (0.16 + ((i * 0.19) % 0.72)) + Math.sin(sec * 0.16 + i * 1.7) * 55;
          const y = h * (0.2 + ((i * 0.27) % 0.65)) + Math.cos(sec * 0.14 + i * 1.3) * 45;
          const rad = Math.min(w, h) * (0.22 + (i % 3) * 0.06) * (0.94 + Math.sin(sec * 0.35 + i) * 0.09);
          const sprite = getGlowSprite(`watercolor-${isDark ? "d" : "l"}-${toneIdx}`, 128, [
            [0, `rgba(${tCol[0]}, ${tCol[1]}, ${tCol[2]}, ${isDark ? 0.1 : 0.24})`],
            [0.65, `rgba(${tCol[0]}, ${tCol[1]}, ${tCol[2]}, ${isDark ? 0.04 : 0.1})`],
            [1, "rgba(0,0,0,0)"]
          ]);
          if (sprite) {
            ctx.drawImage(sprite, x - rad, y - rad, rad * 2, rad * 2);
          }
        }
        return;
      }

      case "gold-kintsugi": {
        const baseGold = isDark ? "250, 204, 21" : "180, 83, 9";
        const sparkSprite = getGlowSprite(`kintsugi-spark-${isDark ? "d" : "l"}`, 32, [
          [0, `rgba(253, 224, 71, ${isDark ? 0.5 : 0.36})`],
          [1, "rgba(0,0,0,0)"]
        ]);
        for (const b of kintsugiBranches) {
          ctx.beginPath();
          b.pts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          const shimmer = 0.72 + 0.28 * Math.sin(sec * 0.9 + b.phase);
          ctx.strokeStyle = `rgba(${baseGold}, ${(isDark ? 0.16 : 0.13) * shimmer * (1 + energy * 0.4)})`;
          ctx.lineWidth = 1.25;
          ctx.stroke();

          // Moving gold spark along seam
          const prog = (sec * 0.12 * boost + b.phase) % 1;
          const segFloat = prog * (b.pts.length - 1);
          const segIdx = Math.min(b.pts.length - 2, Math.floor(segFloat));
          const segT = segFloat - segIdx;
          const pA = b.pts[segIdx]!;
          const pB = b.pts[segIdx + 1]!;
          const sx = pA.x + (pB.x - pA.x) * segT;
          const sy = pA.y + (pB.y - pA.y) * segT;
          if (sparkSprite) {
            ctx.drawImage(sparkSprite, sx - 14, sy - 14, 28, 28);
          }
        }
        return;
      }

      case "paper-origami": {
        for (const p of origamiPieces) {
          p.x += (0.2 + p.vx * 0.4) * boost * step;
          p.y += (0.18 + Math.sin(sec * 0.5 + p.phase) * 0.25) * step;
          if (p.x > w + 40) p.x = -35;
          if (p.y > h + 40) p.y = -35;
          if (p.y < -40) p.y = h + 35;

          const sz = 11 + p.r * 14;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(sec * 0.22 * (p.alt > 0.5 ? 1 : -1) + p.phase);
          // Two folded facets
          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(sz * 0.85, sz * 0.45);
          ctx.lineTo(0, sz * 0.2);
          ctx.closePath();
          ctx.fillStyle = isDark ? "rgba(226, 232, 240, 0.08)" : "rgba(100, 116, 139, 0.09)";
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(0, -sz);
          ctx.lineTo(-sz * 0.72, sz * 0.55);
          ctx.lineTo(0, sz * 0.2);
          ctx.closePath();
          ctx.fillStyle = isDark ? "rgba(244, 114, 182, 0.07)" : "rgba(244, 63, 94, 0.065)";
          ctx.fill();
          ctx.restore();
        }
        return;
      }

      case "calligraphy-ribbons": {
        const ink = isDark ? "226, 232, 240" : "30, 41, 59";
        for (let k = 0; k < 4; k++) {
          ctx.beginPath();
          const baseY = h * (0.22 + k * 0.2);
          const amp = 42 + k * 14;
          for (let x = -40; x <= w + 40; x += 28) {
            const y =
              baseY +
              Math.sin(x * 0.0045 + sec * 0.28 * boost + k * 1.4) * amp +
              Math.cos(x * 0.0022 - sec * 0.18 + k) * (amp * 0.45);
            if (x === -40) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.strokeStyle = `rgba(${ink}, ${isDark ? 0.075 : 0.065})`;
          ctx.lineWidth = 3.2 - k * 0.4;
          ctx.lineCap = "round";
          ctx.stroke();
        }
        return;
      }

      case "radar-sweep": {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const maxR = Math.min(w, h) * 0.44;
        const col = isDark ? "52, 211, 153" : "5, 150, 105";
        for (let i = 1; i <= 4; i++) {
          ctx.beginPath();
          ctx.arc(cx, cy, (maxR * i) / 4, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${col}, ${isDark ? 0.09 : 0.075})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();
        }
        const angle = sec * 0.55 * boost;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, maxR, -0.45, 0);
        ctx.closePath();
        ctx.fillStyle = `rgba(${col}, ${(isDark ? 0.09 : 0.07) * (1 + energy * 0.5)})`;
        ctx.fill();
        ctx.restore();
        return;
      }

      case "circuit-pulses": {
        const col = isDark ? "56, 189, 248" : "2, 132, 199";
        for (const tr of circuitTraces) {
          ctx.beginPath();
          tr.pts.forEach((pt, idx) => {
            if (idx === 0) ctx.moveTo(pt.x, pt.y);
            else ctx.lineTo(pt.x, pt.y);
          });
          ctx.strokeStyle = `rgba(${col}, ${isDark ? 0.1 : 0.085})`;
          ctx.lineWidth = 1;
          ctx.stroke();

          // Endpoints
          const last = tr.pts[tr.pts.length - 1]!;
          ctx.fillStyle = `rgba(${col}, ${isDark ? 0.22 : 0.18})`;
          ctx.beginPath();
          ctx.arc(last.x, last.y, 2.2, 0, Math.PI * 2);
          ctx.fill();

          // Signal packet
          const prog = (sec * tr.speed * boost + tr.phase) % 1;
          const segFloat = prog * (tr.pts.length - 1);
          const idx = Math.min(tr.pts.length - 2, Math.floor(segFloat));
          const u = segFloat - idx;
          const a = tr.pts[idx]!;
          const b = tr.pts[idx + 1]!;
          const px = a.x + (b.x - a.x) * u;
          const py = a.y + (b.y - a.y) * u;
          ctx.fillStyle = `rgba(${col}, ${(isDark ? 0.55 : 0.42) * (0.8 + energy * 0.4)})`;
          ctx.beginPath();
          ctx.arc(px, py, 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }

      case "holo-cubes": {
        const col = isDark ? "139, 92, 246" : "99, 102, 241";
        const edge = isDark ? "56, 189, 248" : "14, 165, 233";
        for (const p of prismShapes) {
          const x = (p.x + w) % w;
          const y = ((p.y + Math.sin(sec * 0.65 * p.speed + p.phase) * 18) + h) % h;
          const sLen = 14 + p.r * 16;
          const dx = sLen * 0.866;
          const dy = sLen * 0.5;
          ctx.save();
          ctx.translate(x, y);
          // Top face
          ctx.beginPath();
          ctx.moveTo(0, -sLen);
          ctx.lineTo(dx, -dy);
          ctx.lineTo(0, 0);
          ctx.lineTo(-dx, -dy);
          ctx.closePath();
          ctx.fillStyle = `rgba(${edge}, ${isDark ? 0.065 : 0.06})`;
          ctx.fill();
          ctx.strokeStyle = `rgba(${edge}, ${isDark ? 0.19 : 0.15})`;
          ctx.lineWidth = 0.85;
          ctx.stroke();

          // Left & right side faces
          ctx.beginPath();
          ctx.moveTo(-dx, -dy);
          ctx.lineTo(0, 0);
          ctx.lineTo(0, sLen);
          ctx.lineTo(-dx, dy);
          ctx.closePath();
          ctx.fillStyle = `rgba(${col}, ${isDark ? 0.055 : 0.045})`;
          ctx.fill();
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(dx, -dy);
          ctx.lineTo(0, 0);
          ctx.lineTo(0, sLen);
          ctx.lineTo(dx, dy);
          ctx.closePath();
          ctx.stroke();
          ctx.restore();
        }
        return;
      }

    }
  };

  return { draw };
}
