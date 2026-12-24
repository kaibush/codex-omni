import type { ExtraAmbientSceneKind } from "./ambient-scenes-catalog";
import {
  createAnnularGearSprite,
  createBalanceWheelSprite,
  createGearSprite,
  createRadialGlowSprite,
  createSkeletonClockLayers,
  createTourbillonCageSprite,
  createTourbillonDialSprite,
  type GearSpriteAsset,
  type GradientStop,
  type SkeletonClockStaticLayers
} from "./canvas-sprites";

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

  // Offscreen mechanical sprite caches (built lazily once per quantized size & polarity)
  type SkeletonClockBundle = {
    R: number;
    layers: SkeletonClockStaticLayers | null;
    gC: GearSpriteAsset | null;
    gL1: GearSpriteAsset | null;
    gL2: GearSpriteAsset | null;
    gR1: GearSpriteAsset | null;
    gR2: GearSpriteAsset | null;
    gR3: GearSpriteAsset | null;
    bal: { canvas: HTMLCanvasElement; halfSize: number } | null;
    hubs: {
      l1: { x: number; y: number };
      l2: { x: number; y: number };
      r1: { x: number; y: number };
      r2: { x: number; y: number };
      r3: { x: number; y: number };
      bal: { x: number; y: number };
    };
  };
  let skeletonCacheKey = "";
  let skeletonBundle: SkeletonClockBundle | null = null;

  const getSkeletonBundle = (rawR: number, isDark: boolean): SkeletonClockBundle => {
    const R = Math.max(54, Math.min(340, Math.round(rawR / 16) * 16));
    const key = `${R}:${isDark ? 1 : 0}`;
    if (skeletonBundle && skeletonCacheKey === key) return skeletonBundle;

    // Exact shared tooth module so every gear meshes cleanly inside inner chapter ring (0.82 R)
    const mod = 0.0102 * R;
    const rC = (mod * 38) * 0.5;
    const rL1 = (mod * 56) * 0.5;
    const rL2 = (mod * 22) * 0.5;
    const rR1 = (mod * 34) * 0.5;
    const rR2 = (mod * 30) * 0.5;
    const rR3 = (mod * 16) * 0.5;

    const phiCL1 = -2.74;
    const l1 = { x: Math.cos(phiCL1) * (rC + rL1), y: Math.sin(phiCL1) * (rC + rL1) };
    const phiL1L2 = 1.96;
    const l2 = { x: l1.x + Math.cos(phiL1L2) * (rL1 + rL2), y: l1.y + Math.sin(phiL1L2) * (rL1 + rL2) };
    const phiCR1 = -0.24;
    const r1 = { x: Math.cos(phiCR1) * (rC + rR1), y: Math.sin(phiCR1) * (rC + rR1) };
    const phiR1R2 = 0.72;
    const r2 = { x: r1.x + Math.cos(phiR1R2) * (rR1 + rR2), y: r1.y + Math.sin(phiR1R2) * (rR1 + rR2) };
    const phiR2R3 = 1.98;
    const r3 = { x: r2.x + Math.cos(phiR2R3) * (rR2 + rR3), y: r2.y + Math.sin(phiR2R3) * (rR2 + rR3) };
    const balPos = { x: R * 0.31, y: R * 0.54 };
    const hubs = { l1, l2, r1, r2, r3, bal: balPos };

    const toothDepth = mod * 1.85;
    skeletonBundle = {
      R,
      layers: createSkeletonClockLayers(R, isDark, hubs),
      gC: createGearSprite({ pitchRadius: rC, teeth: 38, toothDepth, spokes: 5, metal: "brass", isDark }),
      gL1: createGearSprite({ pitchRadius: rL1, teeth: 56, toothDepth, spokes: 6, metal: "brass", isDark }),
      gL2: createGearSprite({ pitchRadius: rL2, teeth: 22, toothDepth, spokes: 4, metal: "brass", isDark }),
      gR1: createGearSprite({ pitchRadius: rR1, teeth: 34, toothDepth, spokes: 5, metal: "brass", isDark }),
      gR2: createGearSprite({ pitchRadius: rR2, teeth: 30, toothDepth, spokes: 5, metal: "brass", isDark }),
      gR3: createGearSprite({ pitchRadius: rR3, teeth: 16, toothDepth, spokes: 4, metal: "rose-gold", isDark }),
      bal: createBalanceWheelSprite(R * 0.145, isDark),
      hubs
    };
    skeletonCacheKey = key;
    return skeletonBundle;
  };

  type TourbillonBundle = {
    R: number;
    dial: { canvas: HTMLCanvasElement; halfSize: number; radius: number } | null;
    driveRing: GearSpriteAsset | null;
    satGear: GearSpriteAsset | null;
    escapeWheel: GearSpriteAsset | null;
    balance: { canvas: HTMLCanvasElement; halfSize: number } | null;
    cage: { canvas: HTMLCanvasElement; halfSize: number } | null;
    satDist: number;
  };
  let tourbillonCacheKey = "";
  let tourbillonBundle: TourbillonBundle | null = null;

  const getTourbillonBundle = (rawR: number, isDark: boolean): TourbillonBundle => {
    const R = Math.max(54, Math.min(320, Math.round(rawR / 16) * 16));
    const key = `${R}:${isDark ? 1 : 0}`;
    if (tourbillonBundle && tourbillonCacheKey === key) return tourbillonBundle;

    const mod = (2 * R * 0.44) / 48;
    const rDrive = R * 0.44;
    const rSat = (mod * 24) * 0.5;
    const toothDepth = mod * 1.85;
    tourbillonBundle = {
      R,
      dial: createTourbillonDialSprite(R, isDark),
      driveRing: createGearSprite({
        pitchRadius: rDrive,
        teeth: 48,
        toothDepth,
        spokes: 6,
        metal: "brass",
        isDark,
        rimRatio: 0.13
      }),
      satGear: createGearSprite({
        pitchRadius: rSat,
        teeth: 24,
        toothDepth,
        spokes: 5,
        metal: "rose-gold",
        isDark
      }),
      escapeWheel: createGearSprite({
        pitchRadius: R * 0.15,
        teeth: 15,
        spokes: 3,
        metal: "steel",
        isDark
      }),
      balance: createBalanceWheelSprite(R * 0.29, isDark),
      cage: createTourbillonCageSprite(R * 0.41, isDark),
      satDist: rDrive + rSat
    };
    tourbillonCacheKey = key;
    return tourbillonBundle;
  };

  type ClockworkBundle = {
    U: number;
    ring: GearSpriteAsset | null;
    sun: GearSpriteAsset | null;
    planet: GearSpriteAsset | null;
    g1: GearSpriteAsset | null;
    g2: GearSpriteAsset | null;
    g3: GearSpriteAsset | null;
    g4: GearSpriteAsset | null;
    orbitR: number;
    trainOffsets: {
      p2: { x: number; y: number };
      p3: { x: number; y: number };
      p4: { x: number; y: number };
    };
  };
  let clockworkCacheKey = "";
  let clockworkBundle: ClockworkBundle | null = null;

  const getClockworkBundle = (rawU: number, isDark: boolean): ClockworkBundle => {
    const U = Math.max(48, Math.min(220, Math.round(rawU / 16) * 16));
    const key = `${U}:${isDark ? 1 : 0}`;
    if (clockworkBundle && clockworkCacheKey === key) return clockworkBundle;

    // Top-left planetary epicyclic set: Z_ring=54, Z_sun=18, Z_planet=18 -> (54+18)/3=24 exact 3-planet meshing!
    const rRing = U * 0.96;
    const rSun = rRing / 3;
    const rPlanet = rRing / 3;
    const pMod = (2 * rSun) / 18;

    // Bottom-right 4-gear stepped train
    const tMod = U * 0.036;
    const r1 = (tMod * 40) * 0.5;
    const r2 = (tMod * 24) * 0.5;
    const r3 = (tMod * 30) * 0.5;
    const r4 = (tMod * 18) * 0.5;
    const phi12 = -2.42;
    const p2 = { x: Math.cos(phi12) * (r1 + r2), y: Math.sin(phi12) * (r1 + r2) };
    const phi23 = -1.32;
    const p3 = { x: p2.x + Math.cos(phi23) * (r2 + r3), y: p2.y + Math.sin(phi23) * (r2 + r3) };
    const phi14 = -1.25;
    const p4 = { x: Math.cos(phi14) * (r1 + r4), y: Math.sin(phi14) * (r1 + r4) };

    clockworkBundle = {
      U,
      ring: createAnnularGearSprite({
        innerPitchRadius: rRing,
        teeth: 54,
        ringWidth: Math.max(10, U * 0.12),
        metal: "gunmetal",
        isDark
      }),
      sun: createGearSprite({
        pitchRadius: rSun,
        teeth: 18,
        toothDepth: pMod * 1.8,
        spokes: 4,
        metal: "brass",
        isDark
      }),
      planet: createGearSprite({
        pitchRadius: rPlanet,
        teeth: 18,
        toothDepth: pMod * 1.8,
        spokes: 4,
        metal: "steel",
        isDark
      }),
      g1: createGearSprite({ pitchRadius: r1, teeth: 40, toothDepth: tMod * 1.85, spokes: 6, metal: "brass", isDark }),
      g2: createGearSprite({ pitchRadius: r2, teeth: 24, toothDepth: tMod * 1.85, spokes: 5, metal: "steel", isDark }),
      g3: createGearSprite({ pitchRadius: r3, teeth: 30, toothDepth: tMod * 1.85, spokes: 5, metal: "rose-gold", isDark }),
      g4: createGearSprite({ pitchRadius: r4, teeth: 18, toothDepth: tMod * 1.85, spokes: 4, metal: "brass", isDark }),
      orbitR: rSun + rPlanet,
      trainOffsets: { p2, p3, p4 }
    };
    clockworkCacheKey = key;
    return clockworkBundle;
  };

  type PistonBundle = {
    R: number;
    flywheel: GearSpriteAsset | null;
    companion: GearSpriteAsset | null;
    escapeGear: GearSpriteAsset | null;
    flyDist: number;
  };
  let pistonCacheKey = "";
  let pistonBundle: PistonBundle | null = null;

  const getPistonBundle = (rawR: number, isDark: boolean): PistonBundle => {
    const R = Math.max(36, Math.min(130, Math.round(rawR / 12) * 12));
    const key = `${R}:${isDark ? 1 : 0}`;
    if (pistonBundle && pistonCacheKey === key) return pistonBundle;

    const mod = (2 * R) / 36;
    const rComp = (mod * 24) * 0.5;
    pistonBundle = {
      R,
      flywheel: createGearSprite({
        pitchRadius: R,
        teeth: 36,
        toothDepth: mod * 1.85,
        spokes: 6,
        metal: "brass",
        isDark
      }),
      companion: createGearSprite({
        pitchRadius: rComp,
        teeth: 24,
        toothDepth: mod * 1.85,
        spokes: 5,
        metal: "steel",
        isDark
      }),
      escapeGear: createGearSprite({
        pitchRadius: R * 0.44,
        teeth: 20,
        spokes: 5,
        metal: "rose-gold",
        isDark
      }),
      flyDist: R + rComp
    };
    pistonCacheKey = key;
    return pistonBundle;
  };

  const blitSprite = (
    ctx: CanvasRenderingContext2D,
    sprite: { canvas: HTMLCanvasElement; halfSize: number } | null,
    x: number,
    y: number,
    angle: number
  ) => {
    if (!sprite) return;
    ctx.save();
    ctx.translate(x, y);
    if (angle !== 0) ctx.rotate(angle);
    ctx.drawImage(sprite.canvas, -sprite.halfSize, -sprite.halfSize);
    ctx.restore();
  };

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

      case "skeleton-clock": {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const targetR = Math.min(w, h) * 0.43;
        const bundle = getSkeletonBundle(targetR, isDark);
        const scale = targetR / bundle.R;
        const R = bundle.R;

        // Exact mathematically meshed angular kinematics
        const aC = sec * (0.14 + energy * 0.14);
        const phiCL1 = -2.74;
        const aL1 = phiCL1 + Math.PI + Math.PI / 56 - (aC - phiCL1) * (38 / 56);
        const phiL1L2 = 1.96;
        const aL2 = phiL1L2 + Math.PI + Math.PI / 22 - (aL1 - phiL1L2) * (56 / 22);
        const phiCR1 = -0.24;
        const aR1 = phiCR1 + Math.PI + Math.PI / 34 - (aC - phiCR1) * (38 / 34);
        const phiR1R2 = 0.72;
        const aR2 = phiR1R2 + Math.PI + Math.PI / 30 - (aR1 - phiR1R2) * (34 / 30);
        const phiR2R3 = 1.98;
        const aR3 = phiR2R3 + Math.PI + Math.PI / 16 - (aR2 - phiR2R3) * (30 / 16);
        const aBal = Math.sin(sec * (5.2 + energy * 2.2)) * 0.92;

        ctx.save();
        ctx.globalAlpha = isDark ? 0.58 : 0.42;
        ctx.translate(cx, cy);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        // 1. Pre-rendered dial plate, guilloché, Roman bezel & screws (1 blit)
        if (bundle.layers) {
          ctx.drawImage(bundle.layers.bezel, -bundle.layers.halfSize, -bundle.layers.halfSize);
        }

        // 2. Six meshed gear sprites + oscillating balance wheel (7 blits)
        blitSprite(ctx, bundle.gL1, bundle.hubs.l1.x, bundle.hubs.l1.y, aL1);
        blitSprite(ctx, bundle.gL2, bundle.hubs.l2.x, bundle.hubs.l2.y, aL2);
        blitSprite(ctx, bundle.gR1, bundle.hubs.r1.x, bundle.hubs.r1.y, aR1);
        blitSprite(ctx, bundle.gR2, bundle.hubs.r2.x, bundle.hubs.r2.y, aR2);
        blitSprite(ctx, bundle.gR3, bundle.hubs.r3.x, bundle.hubs.r3.y, aR3);
        blitSprite(ctx, bundle.gC, 0, 0, aC);
        blitSprite(ctx, bundle.bal, bundle.hubs.bal.x, bundle.hubs.bal.y, aBal);

        // 3. Pre-rendered sculpted rhodium skeleton bridges & ruby axle caps (1 blit)
        if (bundle.layers) {
          ctx.drawImage(bundle.layers.bridges, -bundle.layers.halfSize, -bundle.layers.halfSize);
        }

        // 4. Real-time faceted Dauphine hour/minute hands & blued-steel sweeping second hand
        const now = new Date();
        const ms = now.getMilliseconds();
        const seconds = now.getSeconds() + ms / 1000;
        const minutes = now.getMinutes() + seconds / 60;
        const hours = (now.getHours() % 12) + minutes / 60;

        const hourAng = (hours / 12) * Math.PI * 2 - Math.PI / 2;
        const minAng = (minutes / 60) * Math.PI * 2 - Math.PI / 2;
        const secAng = (seconds / 60) * Math.PI * 2 - Math.PI / 2;

        const drawDauphineHand = (ang: number, len: number, tail: number, halfW: number) => {
          ctx.save();
          ctx.rotate(ang);
          // Bright facet
          ctx.beginPath();
          ctx.moveTo(-tail, 0);
          ctx.lineTo(0, -halfW);
          ctx.lineTo(len, 0);
          ctx.closePath();
          ctx.fillStyle = isDark ? "#f1f5f9" : "#334155";
          ctx.fill();
          // Shadow facet
          ctx.beginPath();
          ctx.moveTo(-tail, 0);
          ctx.lineTo(0, halfW);
          ctx.lineTo(len, 0);
          ctx.closePath();
          ctx.fillStyle = isDark ? "#94a3b8" : "#64748b";
          ctx.fill();
          ctx.restore();
        };

        drawDauphineHand(hourAng, R * 0.48, R * 0.08, Math.max(3, R * 0.026));
        drawDauphineHand(minAng, R * 0.72, R * 0.1, Math.max(2.4, R * 0.021));

        // Blued-steel second hand with open poise ring tail
        ctx.save();
        ctx.rotate(secAng);
        const secColor = isDark ? "#60a5fa" : "#2563eb";
        ctx.strokeStyle = secColor;
        ctx.lineWidth = Math.max(1.1, R * 0.006);
        ctx.beginPath();
        ctx.moveTo(-R * 0.18, 0);
        ctx.lineTo(R * 0.79, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-R * 0.19, 0, Math.max(2.5, R * 0.022), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Center pinion cap
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(4, R * 0.032), 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#cbd5e1" : "#475569";
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, R * 0.017), 0, Math.PI * 2);
        ctx.fillStyle = secColor;
        ctx.fill();

        ctx.restore();
        return;
      }

      case "tourbillon-cage": {
        const cx = w * 0.5;
        const cy = h * 0.5;
        const targetR = Math.min(w, h) * 0.41;
        const bundle = getTourbillonBundle(targetR, isDark);
        const scale = targetR / bundle.R;

        // 1 full carriage revolution per 60 seconds (gently boosted when AI thinks)
        const cageAng = sec * ((Math.PI * 2) / 60) * (1 + energy * 1.45);
        const balAng = cageAng + Math.sin(sec * (6.2 + energy * 2.5)) * 1.12;
        const escAng = -sec * (1.2 + energy * 1.1);

        const phiL = -2.52;
        const phiR = -0.62;
        const satLAng = phiL + Math.PI + Math.PI / 24 - (cageAng - phiL) * (48 / 24);
        const satRAng = phiR + Math.PI + Math.PI / 24 - (cageAng - phiR) * (48 / 24);

        ctx.save();
        ctx.globalAlpha = isDark ? 0.54 : 0.4;
        ctx.translate(cx, cy);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        // 1. Pre-rendered outer vernier scale plate & suspension bridge
        if (bundle.dial) {
          ctx.drawImage(bundle.dial.canvas, -bundle.dial.halfSize, -bundle.dial.halfSize);
        }

        // 2. Flanking meshed satellite power gears at 10 & 2 o'clock
        blitSprite(
          ctx,
          bundle.satGear,
          Math.cos(phiL) * bundle.satDist,
          Math.sin(phiL) * bundle.satDist,
          satLAng
        );
        blitSprite(
          ctx,
          bundle.satGear,
          Math.cos(phiR) * bundle.satDist,
          Math.sin(phiR) * bundle.satDist,
          satRAng
        );

        // 3. Coaxial drive ring + ticking escape wheel + oscillating balance wheel + titanium cage
        blitSprite(ctx, bundle.driveRing, 0, 0, cageAng);
        blitSprite(ctx, bundle.escapeWheel, 0, 0, escAng);
        blitSprite(ctx, bundle.balance, 0, 0, balAng);
        blitSprite(ctx, bundle.cage, 0, 0, cageAng);

        ctx.restore();
        return;
      }

      case "clockwork-gears": {
        const targetU = Math.min(w, h) * 0.24;
        const bundle = getClockworkBundle(targetU, isDark);
        const scale = targetU / bundle.U;

        ctx.save();
        ctx.globalAlpha = isDark ? 0.5 : 0.36;

        // --- Cluster A (Top-Left margin): Epicyclic Planetary Annular Ring Gear ---
        const ax = w * 0.11;
        const ay = h * 0.16;
        const sunAng = sec * (0.28 + energy * 0.26);
        // Exact epicyclic planetary relation with fixed annular ring (Z_ring=54, Z_sun=18, Z_planet=18)
        const carrierAng = sunAng * 0.25;

        ctx.save();
        ctx.translate(ax, ay);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        blitSprite(ctx, bundle.ring, 0, 0, 0);
        blitSprite(ctx, bundle.sun, 0, 0, sunAng);

        // 3 meshed planets orbiting simultaneously inside ring & around sun
        for (let i = 0; i < 3; i++) {
          const orbA = carrierAng + (i * Math.PI * 2) / 3;
          const px = Math.cos(orbA) * bundle.orbitR;
          const py = Math.sin(orbA) * bundle.orbitR;
          // Phase alignment so tooth sits cleanly in valley of both sun and annular ring
          const pAng = orbA + Math.PI + Math.PI / 18 - (sunAng - orbA);
          blitSprite(ctx, bundle.planet, px, py, pAng);
        }

        // Minimal 3-arm carrier spider line connecting planet axles
        ctx.strokeStyle = isDark ? "rgba(203, 213, 225, 0.38)" : "rgba(71, 85, 105, 0.36)";
        ctx.lineWidth = Math.max(2, bundle.U * 0.032);
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const orbA = carrierAng + (i * Math.PI * 2) / 3;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(orbA) * bundle.orbitR, Math.sin(orbA) * bundle.orbitR);
        }
        ctx.stroke();
        ctx.restore();

        // --- Cluster B (Bottom-Right margin): 4-Gear Meshed Stepped Train ---
        const bx = w * 0.89;
        const by = h * 0.84;
        const a1 = -sec * (0.18 + energy * 0.18);
        const phi12 = -2.42;
        const a2 = phi12 + Math.PI + Math.PI / 24 - (a1 - phi12) * (40 / 24);
        const phi23 = -1.32;
        const a3 = phi23 + Math.PI + Math.PI / 30 - (a2 - phi23) * (24 / 30);
        const phi14 = -1.25;
        const a4 = phi14 + Math.PI + Math.PI / 18 - (a1 - phi14) * (40 / 18);

        ctx.save();
        ctx.translate(bx, by);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        blitSprite(ctx, bundle.g3, bundle.trainOffsets.p3.x, bundle.trainOffsets.p3.y, a3);
        blitSprite(ctx, bundle.g2, bundle.trainOffsets.p2.x, bundle.trainOffsets.p2.y, a2);
        blitSprite(ctx, bundle.g4, bundle.trainOffsets.p4.x, bundle.trainOffsets.p4.y, a4);
        blitSprite(ctx, bundle.g1, 0, 0, a1);
        ctx.restore();

        ctx.restore();
        return;
      }

      case "piston-automaton": {
        const targetR = Math.min(w, h) * 0.145;
        const bundle = getPistonBundle(targetR, isDark);
        const scale = targetR / bundle.R;
        const R = bundle.R;

        const theta = sec * (0.95 + energy * 0.75);
        const phiComp = 2.48;
        const compAng = phiComp + Math.PI + Math.PI / 24 - (theta - phiComp) * (36 / 24);

        const steelStroke = isDark ? "rgba(203, 213, 225, 0.78)" : "rgba(51, 65, 85, 0.72)";
        const brassFill = isDark ? "#d9b05b" : "#9e7226";
        const guideStroke = isDark ? "rgba(148, 163, 184, 0.34)" : "rgba(71, 85, 105, 0.32)";

        ctx.save();
        ctx.globalAlpha = isDark ? 0.5 : 0.38;

        // --- Lower-Left: Twin Meshed Flywheels + Slider-Crank Piston Linkage ---
        const fx = w * 0.2;
        const fy = h * 0.76;
        ctx.save();
        ctx.translate(fx, fy);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        // Meshed companion gear
        blitSprite(
          ctx,
          bundle.companion,
          Math.cos(phiComp) * bundle.flyDist,
          Math.sin(phiComp) * bundle.flyDist,
          compAng
        );
        // Primary drive flywheel
        blitSprite(ctx, bundle.flywheel, 0, 0, theta);

        // Exact slider-crank kinematics: crank pin -> connecting rod -> reciprocating piston
        const crankR = R * 0.56;
        const rodL = R * 2.2;
        const pinX = Math.cos(theta) * crankR;
        const pinY = Math.sin(theta) * crankR;
        const pistonX = pinX + Math.sqrt(Math.max(1, rodL * rodL - pinY * pinY));

        // Machined horizontal twin guide rails & cylinder sleeve
        const railMin = R * 1.45;
        const railMax = R * 3.1;
        const railHalfH = R * 0.24;
        ctx.strokeStyle = guideStroke;
        ctx.lineWidth = Math.max(2, R * 0.045);
        ctx.beginPath();
        ctx.moveTo(railMin, -railHalfH);
        ctx.lineTo(railMax, -railHalfH);
        ctx.moveTo(railMin, railHalfH);
        ctx.lineTo(railMax, railHalfH);
        ctx.stroke();

        // Cylinder end cap
        ctx.strokeStyle = steelStroke;
        ctx.lineWidth = Math.max(1.8, R * 0.036);
        ctx.beginPath();
        ctx.moveTo(railMax, -railHalfH * 1.25);
        ctx.lineTo(railMax, railHalfH * 1.25);
        ctx.stroke();

        // Reciprocating crosshead piston block
        const pW = R * 0.44;
        const pH = railHalfH * 1.68;
        ctx.fillStyle = isDark ? "rgba(148, 163, 184, 0.42)" : "rgba(71, 85, 105, 0.34)";
        ctx.strokeStyle = steelStroke;
        ctx.lineWidth = 1.4;
        ctx.fillRect(pistonX - pW * 0.5, -pH * 0.5, pW, pH);
        ctx.strokeRect(pistonX - pW * 0.5, -pH * 0.5, pW, pH);

        // Piston rings
        ctx.beginPath();
        ctx.moveTo(pistonX + pW * 0.16, -pH * 0.5);
        ctx.lineTo(pistonX + pW * 0.16, pH * 0.5);
        ctx.moveTo(pistonX + pW * 0.32, -pH * 0.5);
        ctx.lineTo(pistonX + pW * 0.32, pH * 0.5);
        ctx.stroke();

        // Connecting rod
        ctx.strokeStyle = steelStroke;
        ctx.lineCap = "round";
        ctx.lineWidth = Math.max(4, R * 0.095);
        ctx.beginPath();
        ctx.moveTo(pinX, pinY);
        ctx.lineTo(pistonX, 0);
        ctx.stroke();

        ctx.strokeStyle = isDark ? "rgba(15, 23, 42, 0.55)" : "rgba(255, 255, 255, 0.5)";
        ctx.lineWidth = Math.max(1.4, R * 0.028);
        ctx.beginPath();
        ctx.moveTo(pinX, pinY);
        ctx.lineTo(pistonX, 0);
        ctx.stroke();

        // Brass crank & wrist pivot pins
        for (const [px, py] of [
          [pinX, pinY],
          [pistonX, 0]
        ] as const) {
          ctx.beginPath();
          ctx.arc(px, py, Math.max(3.5, R * 0.078), 0, Math.PI * 2);
          ctx.fillStyle = brassFill;
          ctx.fill();
          ctx.strokeStyle = steelStroke;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.restore();

        // --- Upper-Right: Escapement Wheel + Harmonic Anchor Pendulum ---
        const ex = w * 0.84;
        const ey = h * 0.18;
        ctx.save();
        ctx.translate(ex, ey);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        // Tick-stepped escape wheel advancement in sync with pendulum beat
        const beatFreq = 1.6 + energy * 0.5;
        const escStep = sec * beatFreq + 0.18 * Math.sin(sec * beatFreq * Math.PI * 2);
        const escAng = escStep * ((Math.PI * 2) / 20);
        blitSprite(ctx, bundle.escapeGear, 0, R * 0.68, escAng);

        // Swinging anchor pendulum
        const swing = Math.sin(sec * beatFreq * Math.PI) * 0.28;
        ctx.save();
        ctx.rotate(swing);
        // Anchor pallet arms straddling the escape wheel
        ctx.strokeStyle = steelStroke;
        ctx.lineWidth = Math.max(2.6, R * 0.055);
        ctx.beginPath();
        ctx.arc(0, R * 0.68, R * 0.56, -Math.PI * 0.78, -Math.PI * 0.22);
        ctx.stroke();

        // Pendulum rod
        ctx.strokeStyle = brassFill;
        ctx.lineWidth = Math.max(2, R * 0.042);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, R * 1.95);
        ctx.stroke();

        // Pendulum bob
        ctx.beginPath();
        ctx.arc(0, R * 1.95, Math.max(7, R * 0.19), 0, Math.PI * 2);
        ctx.fillStyle = brassFill;
        ctx.fill();
        ctx.strokeStyle = steelStroke;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();

        // Upper pivot pin
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(3, R * 0.065), 0, Math.PI * 2);
        ctx.fillStyle = isDark ? "#60a5fa" : "#2563eb";
        ctx.fill();
        ctx.restore();

        ctx.restore();
        return;
      }
    }
  };

  return { draw };
}
