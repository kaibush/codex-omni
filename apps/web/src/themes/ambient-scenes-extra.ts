import type { ExtraAmbientSceneKind } from "./ambient-scenes-catalog";
import {
  createAnnularGearSprite,
  createGearSprite,
  createRadialGlowSprite,
  type GearSpriteAsset,
  type GradientStop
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

  // Offscreen CAD blueprint gear sprite cache (built lazily once per quantized size & polarity)
  type ClockworkBundle = {
    U: number;
    ring: GearSpriteAsset | null;
    sun: GearSpriteAsset | null;
    planet: GearSpriteAsset | null;
    g1: GearSpriteAsset | null;
    g2: GearSpriteAsset | null;
    g3: GearSpriteAsset | null;
    orbitR: number;
    trainOffsets: {
      p2: { x: number; y: number };
      p3: { x: number; y: number };
    };
  };
  let clockworkCacheKey = "";
  let clockworkBundle: ClockworkBundle | null = null;

  const getClockworkBundle = (rawU: number, isDark: boolean): ClockworkBundle => {
    const U = Math.max(48, Math.min(220, Math.round(rawU / 16) * 16));
    const key = `${U}:${isDark ? 1 : 0}`;
    if (clockworkBundle && clockworkCacheKey === key) return clockworkBundle;

    // Top-left planetary epicyclic set: Z_ring=54, Z_sun=18, Z_planet=18 -> (54+18)/3=24 exact 3-planet meshing
    const rRing = U * 0.96;
    const rSun = rRing / 3;
    const rPlanet = rRing / 3;
    const pMod = (2 * rSun) / 18;

    // Bottom-right 3-gear stepped CAD train
    const tMod = U * 0.036;
    const r1 = (tMod * 40) * 0.5;
    const r2 = (tMod * 24) * 0.5;
    const r3 = (tMod * 30) * 0.5;
    const phi12 = -2.42;
    const p2 = { x: Math.cos(phi12) * (r1 + r2), y: Math.sin(phi12) * (r1 + r2) };
    const phi23 = -1.32;
    const p3 = { x: p2.x + Math.cos(phi23) * (r2 + r3), y: p2.y + Math.sin(phi23) * (r2 + r3) };

    clockworkBundle = {
      U,
      ring: createAnnularGearSprite({
        innerPitchRadius: rRing,
        teeth: 54,
        ringWidth: Math.max(9, U * 0.11),
        metal: "gunmetal",
        isDark
      }),
      sun: createGearSprite({
        pitchRadius: rSun,
        teeth: 18,
        toothDepth: pMod * 1.7,
        spokes: 4,
        metal: "steel",
        isDark
      }),
      planet: createGearSprite({
        pitchRadius: rPlanet,
        teeth: 18,
        toothDepth: pMod * 1.7,
        spokes: 4,
        metal: "gunmetal",
        isDark
      }),
      g1: createGearSprite({ pitchRadius: r1, teeth: 40, toothDepth: tMod * 1.75, spokes: 6, metal: "steel", isDark }),
      g2: createGearSprite({ pitchRadius: r2, teeth: 24, toothDepth: tMod * 1.75, spokes: 5, metal: "gunmetal", isDark }),
      g3: createGearSprite({ pitchRadius: r3, teeth: 30, toothDepth: tMod * 1.75, spokes: 5, metal: "steel", isDark }),
      orbitR: rSun + rPlanet,
      trainOffsets: { p2, p3 }
    };
    clockworkCacheKey = key;
    return clockworkBundle;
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
        // "游标卡尺轨 · Precision Caliper":
        // Floating Swiss CNC / drafting micrometer tracks positioned well inside the
        // visible workspace (never hidden behind opaque sidebars or right workbench).
        const strokeMain = isDark ? "rgba(186, 200, 218, 0.34)" : "rgba(71, 85, 105, 0.28)";
        const strokeFine = isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(71, 85, 105, 0.15)";
        const accent = isDark ? "rgba(56, 189, 248, 0.68)" : "rgba(37, 99, 235, 0.56)";
        const accentSoft = isDark ? "rgba(56, 189, 248, 0.16)" : "rgba(37, 99, 235, 0.12)";
        const tickStep = 14;

        const yTop = h * 0.19;
        const yBot = h * 0.81;
        const xLeft = w * 0.19;
        const xRight = w * 0.66;

        ctx.save();

        // 1. Horizontal micrometer tracks (top & bottom of visible workspace)
        for (const [ry, dir] of [
          [yTop, 1],
          [yBot, -1]
        ] as const) {
          ctx.strokeStyle = strokeMain;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, ry);
          ctx.lineTo(w, ry);
          ctx.stroke();

          let i = 0;
          for (let x = 0; x <= w; x += tickStep) {
            const major = i % 10 === 0;
            const mid = i % 5 === 0;
            const th = major ? 10 : mid ? 6.5 : 3.5;
            ctx.strokeStyle = major ? strokeMain : strokeFine;
            ctx.beginPath();
            ctx.moveTo(x, ry);
            ctx.lineTo(x, ry + dir * th);
            ctx.stroke();
            i++;
          }
        }

        // 2. Vertical vernier tracks
        for (const [rx, dir] of [
          [xLeft, 1],
          [xRight, -1]
        ] as const) {
          ctx.strokeStyle = strokeFine;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(rx, 0);
          ctx.lineTo(rx, h);
          ctx.stroke();

          let i = 0;
          for (let y = 0; y <= h; y += tickStep) {
            const major = i % 10 === 0;
            const mid = i % 5 === 0;
            const tw = major ? 9 : mid ? 5.5 : 3;
            ctx.strokeStyle = major ? strokeMain : strokeFine;
            ctx.beginPath();
            ctx.moveTo(rx, y);
            ctx.lineTo(rx + dir * tw, y);
            ctx.stroke();
            i++;
          }
        }

        // 3. Spring-damped sliding vernier jaws & moving coordinate intersection
        const detent = (t: number) => t + 0.3 * Math.sin(t * 2);
        const speed = 0.24 + energy * 0.26;
        const targetX = xLeft + (xRight - xLeft) * (0.5 + 0.36 * Math.sin(detent(sec * speed)));
        const targetY = yTop + (yBot - yTop) * (0.5 + 0.34 * Math.cos(detent(sec * speed * 0.83 + 0.8)));

        // Faint alignment guide hairlines tracking the sliding vernier jaws
        ctx.save();
        ctx.setLineDash([4, 6]);
        ctx.strokeStyle = accentSoft;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(targetX, yTop);
        ctx.lineTo(targetX, yBot);
        ctx.moveTo(xLeft, targetY);
        ctx.lineTo(xRight, targetY);
        ctx.stroke();
        ctx.restore();

        // Top & bottom sliding vernier caliper jaws
        const jawW = 62;
        for (const [ry, dir] of [
          [yTop, 1],
          [yBot, -1]
        ] as const) {
          const jx = ry === yTop ? targetX : xLeft + xRight - targetX;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.2;
          ctx.strokeRect(jx - jawW * 0.5, dir === 1 ? ry : ry - 14, jawW, 14);
          for (let k = 1; k <= 5; k++) {
            const vx = jx - jawW * 0.5 + (jawW / 6) * k;
            ctx.beginPath();
            ctx.moveTo(vx, ry);
            ctx.lineTo(vx, ry + dir * (k === 3 ? 11 : 6));
            ctx.stroke();
          }
        }

        // Left & right sliding vertical vernier markers
        for (const [rx, dir] of [
          [xLeft, 1],
          [xRight, -1]
        ] as const) {
          const jy = rx === xLeft ? targetY : yTop + yBot - targetY;
          ctx.strokeStyle = accent;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(rx, jy - 16);
          ctx.lineTo(rx + dir * 11, jy - 16);
          ctx.lineTo(rx + dir * 11, jy + 16);
          ctx.lineTo(rx, jy + 16);
          ctx.moveTo(rx + dir * 11, jy);
          ctx.lineTo(rx + dir * 20, jy);
          ctx.stroke();
        }

        // Rotating miniature precision reticle at the moving intersection
        ctx.save();
        ctx.translate(targetX, targetY);
        ctx.strokeStyle = accent;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(0, 0, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.rotate(sec * (0.45 + energy * 0.4));
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * 7, Math.sin(a) * 7);
          ctx.lineTo(Math.cos(a) * 19, Math.sin(a) * 19);
          ctx.stroke();
        }
        ctx.restore();

        // Corner intersection registration nodes
        ctx.strokeStyle = strokeMain;
        ctx.lineWidth = 1;
        for (const cx0 of [xLeft, xRight]) {
          for (const cy0 of [yTop, yBot]) {
            ctx.beginPath();
            ctx.arc(cx0, cy0, 4.5, 0, Math.PI * 2);
            ctx.stroke();
          }
        }

        ctx.restore();
        return;
      }

      case "tourbillon-cage": {
        // "惯性陀螺环 · Inertial Gimbal":
        // Three airy 3D-projected aerospace MEMS gyro gimbals distributed naturally inside
        // the visible workspace so they are immediately visible regardless of open panels.
        const strokeMain = isDark ? "rgba(186, 200, 218, 0.38)" : "rgba(71, 85, 105, 0.3)";
        const strokeSub = isDark ? "rgba(148, 163, 184, 0.19)" : "rgba(71, 85, 105, 0.16)";
        const accent = isDark ? "rgba(56, 189, 248, 0.65)" : "rgba(37, 99, 235, 0.52)";

        const minDim = Math.min(w, h);
        const clusters = [
          { x: w * 0.25, y: h * 0.28, r: minDim * 0.145, phase: 0.2 },
          { x: w * 0.58, y: h * 0.44, r: minDim * 0.19, phase: 1.7 },
          { x: w * 0.34, y: h * 0.74, r: minDim * 0.125, phase: 3.1 }
        ];

        // Faint telemetry alignment vectors linking the 3 gyro nodes
        ctx.save();
        ctx.setLineDash([4, 7]);
        ctx.strokeStyle = strokeSub;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(clusters[0]!.x, clusters[0]!.y);
        ctx.lineTo(clusters[1]!.x, clusters[1]!.y);
        ctx.lineTo(clusters[2]!.x, clusters[2]!.y);
        ctx.stroke();
        ctx.restore();

        const speed = 0.32 + energy * 0.35;

        for (const cl of clusters) {
          ctx.save();
          ctx.translate(cl.x, cl.y);

          // Outer optical calibration circle
          ctx.save();
          ctx.setLineDash([3, 6]);
          ctx.strokeStyle = strokeSub;
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.arc(0, 0, cl.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();

          // 24 calibration ticks around outer housing
          ctx.strokeStyle = strokeSub;
          ctx.lineWidth = 0.85;
          for (let i = 0; i < 24; i++) {
            const a = (i / 24) * Math.PI * 2;
            const r0 = i % 6 === 0 ? cl.r * 0.9 : cl.r * 0.95;
            ctx.beginPath();
            ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
            ctx.lineTo(Math.cos(a) * cl.r, Math.sin(a) * cl.r);
            ctx.stroke();
          }

          // 3 nested 3D-projected precessing gimbal rings
          const rings = [
            { r: cl.r * 0.88, tilt: Math.cos(sec * speed * 0.72 + cl.phase), rot: sec * speed * 0.34 + cl.phase, lw: 1.25, col: strokeMain },
            { r: cl.r * 0.67, tilt: Math.sin(sec * speed * 0.95 + cl.phase + 1.1), rot: -sec * speed * 0.52 + cl.phase, lw: 1.1, col: strokeMain },
            { r: cl.r * 0.44, tilt: Math.cos(sec * speed * 1.25 + cl.phase + 2.3), rot: sec * speed * 0.78 + cl.phase, lw: 1.05, col: accent }
          ];

          for (const rg of rings) {
            const ry = Math.max(rg.r * 0.14, Math.abs(rg.tilt) * rg.r);
            ctx.save();
            ctx.rotate(rg.rot);
            ctx.strokeStyle = rg.col;
            ctx.lineWidth = rg.lw;
            ctx.beginPath();
            ctx.ellipse(0, 0, rg.r, ry, 0, 0, Math.PI * 2);
            ctx.stroke();

            ctx.fillStyle = rg.col;
            ctx.beginPath();
            ctx.arc(rg.r, 0, 2.2, 0, Math.PI * 2);
            ctx.arc(-rg.r, 0, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }

          // Center inertial crosshair
          ctx.strokeStyle = accent;
          ctx.lineWidth = 0.95;
          ctx.beginPath();
          ctx.moveTo(-9, 0);
          ctx.lineTo(9, 0);
          ctx.moveTo(0, -9);
          ctx.lineTo(0, 9);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(0, 0, 3, 0, Math.PI * 2);
          ctx.stroke();

          ctx.restore();
        }
        return;
      }

      case "clockwork-gears": {
        // "CAD 齿轮蓝图 · CAD Epicyclic":
        // Monochrome CAD etched-wireframe planetary gear set & stepped meshed gear train
        // positioned cleanly inside the visible workspace (never buried behind sidebars)
        // with airy hollow interiors so conversation text stays 100% crisp.
        const targetU = Math.min(w, h) * 0.175;
        const bundle = getClockworkBundle(targetU, isDark);
        const scale = targetU / bundle.U;

        const ax = w * 0.24;
        const ay = h * 0.3;
        const bx = w * 0.62;
        const by = h * 0.72;

        ctx.save();

        // Faint CAD centerline & dimension reference linking the two assemblies
        ctx.save();
        ctx.setLineDash([5, 7]);
        ctx.strokeStyle = isDark ? "rgba(148, 163, 184, 0.16)" : "rgba(71, 85, 105, 0.14)";
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.restore();

        ctx.globalAlpha = isDark ? 0.56 : 0.48;

        // --- Assembly A (Upper-Left of visible canvas): 54:18:18 Planetary CAD Ring ---
        const sunAng = sec * (0.24 + energy * 0.22);
        const carrierAng = sunAng * 0.25;

        ctx.save();
        ctx.translate(ax, ay);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        blitSprite(ctx, bundle.ring, 0, 0, 0);
        blitSprite(ctx, bundle.sun, 0, 0, sunAng);

        for (let i = 0; i < 3; i++) {
          const orbA = carrierAng + (i * Math.PI * 2) / 3;
          const px = Math.cos(orbA) * bundle.orbitR;
          const py = Math.sin(orbA) * bundle.orbitR;
          const pAng = orbA + Math.PI + Math.PI / 18 - (sunAng - orbA);
          blitSprite(ctx, bundle.planet, px, py, pAng);
        }

        // Minimal 3-arm carrier spider
        ctx.strokeStyle = isDark ? "rgba(186, 200, 218, 0.42)" : "rgba(71, 85, 105, 0.36)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const orbA = carrierAng + (i * Math.PI * 2) / 3;
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(orbA) * bundle.orbitR, Math.sin(orbA) * bundle.orbitR);
        }
        ctx.stroke();
        ctx.restore();

        // --- Assembly B (Lower-Right of visible canvas): 3-Gear Meshed CAD Train ---
        const a1 = -sec * (0.16 + energy * 0.16);
        const phi12 = -2.42;
        const a2 = phi12 + Math.PI + Math.PI / 24 - (a1 - phi12) * (40 / 24);
        const phi23 = -1.32;
        const a3 = phi23 + Math.PI + Math.PI / 30 - (a2 - phi23) * (24 / 30);

        ctx.save();
        ctx.translate(bx, by);
        if (Math.abs(scale - 1) > 0.01) ctx.scale(scale, scale);

        blitSprite(ctx, bundle.g3, bundle.trainOffsets.p3.x, bundle.trainOffsets.p3.y, a3);
        blitSprite(ctx, bundle.g2, bundle.trainOffsets.p2.x, bundle.trainOffsets.p2.y, a2);
        blitSprite(ctx, bundle.g1, 0, 0, a1);
        ctx.restore();

        ctx.restore();
        return;
      }

      case "piston-automaton": {
        // "动能机械翻板 · Kinetic Louvers":
        // Full-field sparse architectural grid of tiny rotating mechanical micro-vanes
        // (inspired by Dieter Rams / kinetic sculpture walls). Generously spaced so text
        // breathes cleanly while mechanical wave & pointer response are unmistakably alive.
        const gap = w < 640 ? 52 : 62;
        const vaneHalf = gap * 0.22;
        const waveSpeed = 0.78 + energy * 0.85;
        const ptrRadSq = 180 * 180;

        const baseRgb = isDark ? "186, 200, 218" : "71, 85, 105";
        const accentRgb = isDark ? "56, 189, 248" : "37, 99, 235";

        ctx.save();
        ctx.lineCap = "round";

        for (let y = gap * 0.5; y < h; y += gap) {
          for (let x = gap * 0.5; x < w; x += gap) {
            const rawPhase = x * 0.0046 + y * 0.0038 - sec * waveSpeed;
            const detentPhase = rawPhase + 0.28 * Math.sin(rawPhase * 2);
            let angle = Math.sin(detentPhase) * 1.1;
            const flipTilt = Math.cos(detentPhase);

            let prox = 0;
            if (pointer.active) {
              const dx = pointer.x - x;
              const dy = pointer.y - y;
              const dSq = dx * dx + dy * dy;
              if (dSq < ptrRadSq) {
                prox = 1 - Math.sqrt(dSq) / 180;
                const aim = Math.atan2(dy, dx);
                angle = angle * (1 - prox * 0.75) + aim * (prox * 0.75);
              }
            }

            const isCrest = flipTilt > 0.78 || prox > 0.25;
            const baseAlpha = isDark ? 0.34 : 0.26;
            const alpha = Math.min(0.75, baseAlpha * (0.55 + Math.abs(flipTilt) * 0.55) + prox * 0.35);

            ctx.strokeStyle = isCrest
              ? `rgba(${accentRgb}, ${Math.min(0.78, alpha * 1.45)})`
              : `rgba(${baseRgb}, ${alpha})`;
            ctx.lineWidth = isCrest ? 1.55 : 1.15;

            const halfLen = vaneHalf * (0.45 + Math.abs(flipTilt) * 0.55 + prox * 0.2);
            const ux = Math.cos(angle) * halfLen;
            const uy = Math.sin(angle) * halfLen;

            ctx.beginPath();
            ctx.moveTo(x - ux, y - uy);
            ctx.lineTo(x + ux, y + uy);
            ctx.stroke();

            // Tiny precision pivot pin at vane axle
            ctx.fillStyle = `rgba(${baseRgb}, ${alpha * 0.7})`;
            ctx.fillRect(x - 1, y - 1, 2, 2);
          }
        }

        ctx.restore();
        return;
      }
    }
  };

  return { draw };
}
