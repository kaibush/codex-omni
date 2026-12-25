/**
 * Cinema-Grade WebGL GLSL Ambient Shader Engine
 *
 * Designed after Apple macOS Sequoia, Stripe, and Linear aesthetic principles:
 * - Continuous pixel-level mathematical fields (Domain-Warped FBM, volumetric
 *   curtain aurora, chromatic optical caustics, interstellar dust filaments)
 *   instead of Canvas 2D circles or clip-art shapes.
 * - Analog film grain + interleaved gradient noise dithering to eliminate 8-bit
 *   color banding on Retina / OLED displays.
 * - Low-saturation editorial color grading tuned independently for Light & Dark modes.
 * - Renders onto a single fullscreen triangle at 0.5x–0.65x resolution (upscaled
 *   smoothly by CSS/GPU bilinear filter) for <2% GPU usage at 60fps.
 * - Zero-GPU / SwiftShader / eco-mode safety: automatically skips WebGL and paints
 *   a single static high-craft atmospheric gradient + fine grain frame (0% CPU/frame).
 */

import { useEffect, useRef } from "react";
import type { ResolvedTheme } from "@/context/theme-provider";
import { getThemeActivitySnapshot, subscribeThemeActivity } from "./activity-signal";
import type { ShaderAmbientSceneKind } from "./ambient-scenes-catalog";
import { detectSoftwareRenderer } from "./canvas-sprites";
import type { SceneIntensityMode } from "./layout-config";

export type { ShaderAmbientSceneKind };

export function isShaderSceneKind(scene: string): scene is ShaderAmbientSceneKind {
  return (
    scene === "shader-silk-mesh" ||
    scene === "shader-borealis-veil" ||
    scene === "shader-abyss-caustics" ||
    scene === "shader-cosmic-nebula" ||
    scene === "shader-sunset-clouds" ||
    scene === "shader-molten-gold" ||
    scene === "shader-rain-bokeh" ||
    scene === "shader-darkroom-aura" ||
    scene === "shader-ink-mist" ||
    scene === "shader-event-horizon" ||
    scene === "shader-solar-corona" ||
    scene === "shader-chromatic-prism" ||
    scene === "shader-glacier-recon" ||
    scene === "shader-window-rain" ||
    scene === "shader-alpine-snow" ||
    scene === "shader-autumn-drift"
  );
}

const INTENSITY_OPACITY: Record<SceneIntensityMode, number> = {
  subtle: 0.52,
  balanced: 0.88,
  vivid: 1
};

const VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/** Shared high-precision Simplex 2D noise, FBM, dithering, and vignette utilities. */
const GLSL_COMMON = `
precision highp float;

varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dark;
uniform float u_energy;
uniform vec2 u_pointer;

vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

float snoise(vec2 v) {
  const vec4 C = vec4(
    0.211324865405187,
    0.366025403784439,
    -0.577350269189626,
    0.024390243902439
  );
  vec2 i = floor(v + dot(v, C.yy));
  vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz;
  x12.xy -= i1;
  i = mod289(i);
  vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
  m = m * m;
  m = m * m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0;
  vec3 h = abs(x) - 0.5;
  vec3 ox = floor(x + 0.5);
  vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
  vec3 g;
  g.x = a0.x * x0.x + h.x * x0.y;
  g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

float fbm4(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    sum += amp * snoise(p);
    p = m * p * 2.03 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return sum;
}

float fbm3(vec2 p) {
  float sum = 0.0;
  float amp = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 3; i++) {
    sum += amp * snoise(p);
    p = m * p * 2.04 + vec2(2.1, 7.4);
    amp *= 0.5;
  }
  return sum;
}

// Interleaved gradient noise for clean dithering & subtle analog film grain
float ign(vec2 fragCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(fragCoord, magic.xy)));
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

vec2 aspectUv(vec2 uv) {
  vec2 p = uv - 0.5;
  p.x *= u_resolution.x / max(1.0, u_resolution.y);
  return p;
}
`;

/** 1. Liquid Silk Mesh — Giant sweeping satin ribbons (Apple Sequoia / Stripe aesthetic) */
const FRAG_SILK_MESH = `
${GLSL_COMMON}

// Ultra-smooth broad satin ribbon heightfield (zero busy plastic wrinkles!)
float silkRibbon(vec2 p, float t, vec2 ptr) {
  vec2 q = vec2(
    snoise(p * 0.52 + vec2(t * 0.24, -t * 0.16) + ptr),
    snoise(p * 0.48 + vec2(-t * 0.18 + 3.1, t * 0.21 + 1.4))
  );
  vec2 wp = p * 0.62 + 0.52 * q;
  float wave1 = sin(wp.x * 2.1 - wp.y * 1.65 + t * 0.55);
  float wave2 = snoise(wp * 0.85 + vec2(t * 0.15, -t * 0.12)) * 0.75;
  return wave1 * 0.55 + wave2 * 0.45;
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.22 + u_energy * 0.12);
  vec2 ptr = (u_pointer - 0.5) * 0.16;

  // Broad sculptural satin folds (large eps = velvety soft highlights, zero jitter)
  float eps = 0.045;
  float hC = silkRibbon(p, t, ptr);
  float hX = silkRibbon(p + vec2(eps, 0.0), t, ptr);
  float hY = silkRibbon(p + vec2(0.0, eps), t, ptr);
  vec3 N = normalize(vec3((hC - hX) / eps, (hC - hY) / eps, 3.6));

  vec3 L1 = normalize(vec3(0.45 + 0.22 * sin(t * 0.4), 0.65, 0.85));
  vec3 V = vec3(0.0, 0.0, 1.0);

  float shade = clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0);
  float sheen = pow(max(dot(N, normalize(L1 + V)), 0.0), 6.0);
  float band = clamp(hC * 0.5 + 0.5, 0.0, 1.0);

  // Diagonal luminous ribbon mask so calm negative space frames the sweeping silk
  float diag = p.y * 0.78 - p.x * 0.36 + hC * 0.28;
  float ribbonMask = exp(-pow(diag * 1.45, 2.0));

  // Dark palette: deep midnight indigo -> satin cobalt -> smoked teal -> warm rose-champagne crest
  vec3 dShadow = vec3(0.05, 0.08, 0.18);
  vec3 dBlue   = vec3(0.14, 0.30, 0.62);
  vec3 dTeal   = vec3(0.14, 0.54, 0.66);
  vec3 dRose   = vec3(0.56, 0.30, 0.56);
  vec3 dGold   = vec3(0.95, 0.84, 0.74);

  vec3 darkCol = mix(dShadow, dBlue, smoothstep(0.15, 0.85, shade));
  darkCol = mix(darkCol, dTeal, smoothstep(0.25, 0.90, band) * 0.55);
  darkCol = mix(darkCol, dRose, smoothstep(0.45, 0.95, 1.0 - shade) * 0.45);
  darkCol += dGold * sheen * (0.34 + 0.22 * ribbonMask);

  // Light palette: sculpted satin veil in sapphire-mist, lilac & warm rose-apricot clearly visible on white
  vec3 lBase  = vec3(0.72, 0.83, 0.98);
  vec3 lAzure = vec3(0.28, 0.54, 0.94);
  vec3 lLilac = vec3(0.62, 0.44, 0.88);
  vec3 lPeach = vec3(0.96, 0.62, 0.56);

  vec3 lightCol = mix(lBase, lAzure, smoothstep(0.14, 0.82, shade) * 0.84);
  lightCol = mix(lightCol, lLilac, smoothstep(0.28, 0.88, band) * 0.55);
  lightCol = mix(lightCol, lPeach, smoothstep(0.42, 0.92, sheen) * 0.72);

  vec3 col = mix(lightCol, darkCol, u_dark);

  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * mix(0.016, 0.024, u_dark);
  col += grain;

  // Sweeping silk presence: luminous across the diagonal ribbon, breathing softly into edges
  float alpha = clamp(
    (0.18 + 0.64 * ribbonMask + 0.22 * sheen) * mix(0.52, 0.78, u_dark),
    0.0,
    0.84
  );
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 2. Borealis Veil — Volumetric atmospheric aurora curtains with altitude falloff */
const FRAG_BOREALIS_VEIL = `
${GLSL_COMMON}
void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.11 + u_energy * 0.055);
  vec2 ptr = (u_pointer - 0.5) * 0.1;

  vec3 accum = vec3(0.0);
  float density = 0.0;

  // 3 depth-layered volumetric aurora curtains
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float depth = 1.0 + fi * 0.42;
    vec2 cp = vec2(p.x * (1.25 + fi * 0.35) + ptr.x * (1.2 - fi * 0.25), uv.y);

    float wave =
      sin(cp.x * 1.45 + t * (0.85 - fi * 0.18) + fi * 2.1) * 0.11 +
      snoise(vec2(cp.x * 0.95 - t * 0.22, fi * 3.7 + t * 0.12)) * 0.14;

    float horizon = 0.36 + fi * 0.11 + wave;
    float dy = uv.y - horizon;

    float lowerEdge = smoothstep(-0.08, 0.04, dy);
    float upperFade = exp(-max(0.0, dy) * (3.5 + fi * 0.75));
    float verticalMask = lowerEdge * upperFade;

    float rays = fbm4(vec2(cp.x * (4.6 + fi * 1.4) + t * 0.2, uv.y * 1.2 - t * 0.1));
    rays = smoothstep(-0.35, 0.72, rays);

    float curtain = verticalMask * (0.48 + 0.75 * rays) * (1.0 / depth);
    density += curtain;

    float alt = clamp(dy * 2.4, 0.0, 1.0);
    vec3 cDarkLow  = vec3(0.12, 0.80, 0.64);
    vec3 cDarkMid  = vec3(0.18, 0.58, 0.90);
    vec3 cDarkHigh = vec3(0.50, 0.30, 0.78);
    vec3 cDark = mix(mix(cDarkLow, cDarkMid, smoothstep(0.0, 0.48, alt)), cDarkHigh, smoothstep(0.38, 1.0, alt));

    vec3 cLightLow  = vec3(0.08, 0.62, 0.56);
    vec3 cLightMid  = vec3(0.18, 0.48, 0.86);
    vec3 cLightHigh = vec3(0.52, 0.36, 0.84);
    vec3 cLight = mix(mix(cLightLow, cLightMid, smoothstep(0.0, 0.5, alt)), cLightHigh, smoothstep(0.4, 1.0, alt));

    accum += mix(cLight, cDark, u_dark) * curtain;
  }

  float mist = exp(-pow((uv.y - 0.55) * 2.1, 2.0)) * 0.16;
  vec3 skyGlow = mix(vec3(0.66, 0.84, 0.95), vec3(0.05, 0.11, 0.20), u_dark);
  vec3 col = skyGlow * mist + accum * (0.72 + u_energy * 0.22);

  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 13.0) - 0.5) * 0.024;
  col += grain;

  float alpha = clamp(density * mix(0.46, 0.72, u_dark) + mist * 0.48, 0.0, 0.88);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 3. Optical Caustics — True dual-layer Voronoi water-refraction web with chromatic dispersion */
const FRAG_ABYSS_CAUSTICS = `
${GLSL_COMMON}

// Returns crisp glowing cellular caustic web intensity via 2nd-minus-1st Voronoi distance
float voronoiCaustic(vec2 x, float t) {
  vec2 n = floor(x);
  vec2 f = fract(x);
  float d1 = 8.0;
  float d2 = 8.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = hash22(n + g);
      o = 0.5 + 0.42 * sin(t + 6.2831 * o);
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) {
        d2 = d1;
        d1 = d;
      } else if (d < d2) {
        d2 = d;
      }
    }
  }
  float edge = sqrt(d2) - sqrt(d1);
  // Delicate sunlit filament along cell boundaries (soft airy falloff, never chunky)
  return pow(1.0 - smoothstep(0.0, 0.24, edge), 3.4);
}

float causticField(vec2 p, float t) {
  vec2 w1 = p * 2.8 + vec2(t * 0.14, -t * 0.09);
  vec2 w2 = rot2(0.55) * p * 4.3 + vec2(-t * 0.12, t * 0.16);
  float c1 = voronoiCaustic(w1, t * 1.05);
  float c2 = voronoiCaustic(w2, t * 0.88 + 1.7);
  return clamp(c1 * 0.65 + c2 * 0.45 + c1 * c2 * 0.65, 0.0, 1.15);
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.36 + u_energy * 0.16);
  vec2 ptr = (u_pointer - 0.5) * 0.16;

  vec2 swell = vec2(
    snoise(p * 1.1 + vec2(t * 0.12, 0.0)),
    snoise(p * 1.1 + vec2(4.2, t * 0.11))
  ) * 0.11;
  vec2 q = p + swell + ptr;

  // Subtle prism RGB dispersion
  float disp = 0.007;
  float cR = causticField(q + vec2(disp, 0.0), t);
  float cG = causticField(q, t);
  float cB = causticField(q - vec2(disp, disp * 0.4), t);
  vec3 web = vec3(cR, cG, cB);

  // Soft sunlit pool falloff from upper half into serene lower negative space
  float sunShaft = smoothstep(0.08, 0.96, v_uv.y) * smoothstep(1.28, 0.12, length(p * vec2(0.72, 0.88)));
  float webStrength = max(cG, max(cR, cB));

  // Dark abyssal teal with refined crystalline cyan filaments
  vec3 dWash = vec3(0.03, 0.16, 0.26) * (0.28 + 0.72 * sunShaft);
  vec3 dWeb  = vec3(0.26, 0.80, 0.92) * web * 0.88 + vec3(0.76, 0.94, 1.00) * pow(cG, 2.2) * 0.42;
  vec3 darkCol = dWash + dWeb * (0.35 + 0.65 * sunShaft);

  // Light sunlit shallow water: airy soft glacier-aqua light ribbons (no harsh outlines!)
  vec3 lightCol = mix(vec3(0.56, 0.84, 0.95), vec3(0.22, 0.68, 0.84), clamp(webStrength * 0.65, 0.0, 1.0));

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 11.0) - 0.5) * 0.016;
  col += grain;

  float alpha = clamp(
    mix(0.05 + webStrength * 0.34, 0.14 + webStrength * 0.56, u_dark) * (0.32 + 0.68 * sunShaft),
    0.0,
    0.72
  );
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 4. Cosmic Nebula — Diagonal sweeping interstellar dust band & crisp deep-sky starlight */
const FRAG_COSMIC_NEBULA = `
${GLSL_COMMON}

float starField(vec2 uv, float scale, float threshold, float t) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale);
  vec2 rnd = hash22(id);
  if (rnd.x < threshold) return 0.0;
  vec2 offs = (rnd - 0.5) * 0.68;
  vec2 d = gv - offs;
  float dist = length(d);
  float twinkle = 0.58 + 0.42 * sin(t * (1.5 + rnd.y * 2.6) + rnd.x * 60.0);
  float core = exp(-dist * 28.0);
  float spike = exp(-abs(d.x) * 42.0) * exp(-abs(d.y) * 11.0) + exp(-abs(d.y) * 42.0) * exp(-abs(d.x) * 11.0);
  return (core + spike * 0.2) * twinkle;
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.11 + u_energy * 0.06);
  vec2 ptr = (u_pointer - 0.5) * 0.11;

  // Broad diagonal Milky Way / Orion nebula sweep from lower-left to upper-right
  vec2 sp = rot2(-0.42) * (p + ptr);
  vec2 warp = vec2(
    fbm3(sp * 0.85 + vec2(t * 0.25, -t * 0.16)),
    fbm3(sp * 0.85 + vec2(-t * 0.20 + 3.7, t * 0.22 + 1.9))
  );

  // Soft billowing volumetric cloud layers (smooth FBM, zero harsh lava squiggles)
  float cloudA = smoothstep(-0.32, 0.72, fbm4(sp * 1.05 + 0.95 * warp + vec2(t * 0.10, 0.0)));
  float cloudB = smoothstep(-0.20, 0.78, fbm3(sp * 1.65 - 0.85 * warp + vec2(-t * 0.12, t * 0.08)));

  // Soft diagonal galactic band envelope leaving calm dark/clean sky on opposite corners
  float bandDist = sp.y + warp.x * 0.22;
  float galacticBand = exp(-pow(bandDist * 2.15, 2.0));
  float dustCore = exp(-pow((sp.y + warp.y * 0.15) * 3.8, 2.0)) * cloudB;

  // Subtle off-center warm stellar nursery glow along the upper-right arm
  float nursery = exp(-length(p - vec2(0.32, 0.18) - ptr) * 2.2) * (0.55 + u_energy * 0.25);

  // Dark deep-space editorial palette: velvety indigo, cyan-sapphire haze, muted amethyst, warm starlight ochre
  vec3 dIndigo = vec3(0.14, 0.28, 0.74);
  vec3 dCyan   = vec3(0.14, 0.58, 0.82);
  vec3 dViolet = vec3(0.48, 0.24, 0.74);
  vec3 dGold   = vec3(0.95, 0.64, 0.36);

  vec3 darkNeb = mix(dIndigo, dViolet, smoothstep(0.2, 0.85, cloudA)) * galacticBand * (0.45 + 0.75 * cloudA);
  darkNeb += dCyan * dustCore * 0.48;
  darkNeb += dGold * (dustCore * nursery * 0.85 + nursery * 0.34);

  // Light serene astral watercolor haze
  vec3 lIndigo = vec3(0.36, 0.54, 0.92);
  vec3 lViolet = vec3(0.64, 0.48, 0.86);
  vec3 lGold   = vec3(0.92, 0.68, 0.46);

  vec3 lightNeb = mix(lIndigo, lViolet, smoothstep(0.2, 0.85, cloudA)) * galacticBand;
  lightNeb = mix(lightNeb, lGold, clamp(nursery * 0.68 + dustCore * 0.28, 0.0, 0.75));

  vec3 col = mix(lightNeb, darkNeb, u_dark);

  // Multi-depth crisp pinpoint starlight
  float stars =
    starField(p + ptr * 0.28, 15.0, 0.935, u_time) * 0.95 +
    starField(p + ptr * 0.14 + 4.7, 28.0, 0.96, u_time * 0.75) * 0.65;
  col += mix(vec3(0.34, 0.44, 0.78), vec3(0.95, 0.97, 1.0), u_dark) * stars * mix(0.28, 0.92, u_dark);

  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 19.0) - 0.5) * mix(0.016, 0.024, u_dark);
  col += grain;

  float lum = clamp(galacticBand * (0.28 + 0.62 * cloudA) + nursery * 0.42 + stars * 0.78, 0.0, 1.0);
  float alpha = clamp(lum * mix(0.46, 0.84, u_dark), 0.0, 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 5. Sunset Clouds — High-altitude sunlit twilight cloud decks drifting over horizon */
const FRAG_SUNSET_CLOUDS = `
${GLSL_COMMON}
void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.14 + u_energy * 0.06);
  vec2 ptr = (u_pointer - 0.5) * 0.1;

  // Horizontally stretched cloud strata gliding smoothly across the sky
  vec2 cp = vec2(p.x * 0.75 + t * 0.22 + ptr.x, p.y * 1.95 + ptr.y * 0.4);
  vec2 w = vec2(
    fbm3(cp * 0.75 + vec2(t * 0.12, 0.0)),
    fbm3(cp * 0.75 + vec2(3.2, -t * 0.08))
  );
  float cloud1 = smoothstep(-0.22, 0.72, fbm4(cp * 1.05 + 0.75 * w));
  float cloud2 = smoothstep(-0.15, 0.78, fbm3(cp * 1.65 - 0.6 * w + vec2(t * 0.18, 1.5)));

  // Soft horizon glow band peaking around lower-middle sky
  float horizonGlow = exp(-pow((uv.y - 0.34) * 2.35, 2.0));
  float upperSky = smoothstep(0.15, 0.92, uv.y);

  // Cloud rim lighting from the low sunset horizon
  float sunRim = smoothstep(0.28, 0.85, cloud1 - cloud2 * 0.38) * (0.45 + 0.55 * horizonGlow);

  // Dark twilight palette: deep dusk slate-indigo -> dusty rose -> warm apricot-gold rim
  vec3 dSky   = vec3(0.08, 0.11, 0.24);
  vec3 dRose  = vec3(0.56, 0.28, 0.46);
  vec3 dPeach = vec3(0.96, 0.54, 0.34);
  vec3 dGold  = vec3(1.00, 0.80, 0.52);

  vec3 darkCol = mix(dSky, dRose, cloud1 * (0.55 + 0.45 * horizonGlow));
  darkCol = mix(darkCol, dPeach, smoothstep(0.2, 0.85, sunRim) * 0.78);
  darkCol += dGold * pow(sunRim, 2.0) * horizonGlow * 0.55;
  darkCol = mix(darkCol, dSky * 0.75, upperSky * 0.42);

  // Light dawn palette: soft warm rose-apricot & periwinkle clouds on airy white
  vec3 lPeriwinkle = vec3(0.56, 0.64, 0.90);
  vec3 lRose       = vec3(0.92, 0.62, 0.68);
  vec3 lApricot    = vec3(0.98, 0.72, 0.48);

  vec3 lightCol = mix(lPeriwinkle, lRose, smoothstep(0.2, 0.8, cloud1) * 0.72);
  lightCol = mix(lightCol, lApricot, clamp(horizonGlow * 0.65 + sunRim * 0.48, 0.0, 0.85));

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 15.0) - 0.5) * 0.018;
  col += grain;

  float presence = clamp(0.18 + cloud1 * 0.52 + horizonGlow * 0.34, 0.0, 1.0);
  float alpha = clamp(presence * mix(0.46, 0.78, u_dark), 0.0, 0.84);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 6. Molten Gold — Sculptural brushed liquid gold & champagne satin folds */
const FRAG_MOLTEN_GOLD = `
${GLSL_COMMON}

float goldSurface(vec2 p, float t, vec2 ptr) {
  vec2 q = vec2(
    snoise(p * 0.65 + vec2(t * 0.22, -t * 0.14) + ptr),
    snoise(p * 0.60 + vec2(-t * 0.16 + 2.7, t * 0.19 + 4.1))
  );
  vec2 wp = p * 0.72 + 0.58 * q;
  return sin(wp.x * 2.4 + wp.y * 1.5 - t * 0.45) * 0.52 + fbm3(wp * 0.95) * 0.48;
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.20 + u_energy * 0.10);
  vec2 ptr = (u_pointer - 0.5) * 0.16;

  float eps = 0.038;
  float hC = goldSurface(p, t, ptr);
  float hX = goldSurface(p + vec2(eps, 0.0), t, ptr);
  float hY = goldSurface(p + vec2(0.0, eps), t, ptr);
  vec3 N = normalize(vec3((hC - hX) / eps, (hC - hY) / eps, 3.0));

  vec3 L1 = normalize(vec3(0.5 + 0.25 * cos(t * 0.4), 0.65, 0.82));
  vec3 V = vec3(0.0, 0.0, 1.0);
  float diff = clamp(dot(N, L1) * 0.5 + 0.5, 0.0, 1.0);
  float spec = pow(max(dot(N, normalize(L1 + V)), 0.0), 10.0);
  float vein = pow(clamp(1.0 - abs(hC * 1.65), 0.0, 1.0), 3.2);

  // Diagonal luxury band leaving quiet obsidian/ivory space
  float flowMask = exp(-pow((p.y * 0.72 + p.x * 0.34 + hC * 0.26) * 1.35, 2.0));

  // Dark obsidian + liquid bronze + champagne gold highlight
  vec3 dObsidian = vec3(0.07, 0.06, 0.05);
  vec3 dBronze   = vec3(0.46, 0.30, 0.14);
  vec3 dGold     = vec3(0.92, 0.72, 0.38);
  vec3 dChamp    = vec3(1.00, 0.92, 0.76);

  vec3 darkCol = mix(dObsidian, dBronze, smoothstep(0.18, 0.82, diff));
  darkCol = mix(darkCol, dGold, smoothstep(0.32, 0.92, vein * 0.75 + spec * 0.85));
  darkCol += dChamp * spec * 0.48;

  // Light warm marble ivory + translucent honey-gold leaf veining
  vec3 lSand = vec3(0.92, 0.87, 0.78);
  vec3 lGold = vec3(0.84, 0.60, 0.24);
  vec3 lGlow = vec3(0.98, 0.88, 0.68);

  vec3 lightCol = mix(lSand, lGold, smoothstep(0.22, 0.88, vein * 0.65 + (1.0 - diff) * 0.45));
  lightCol = mix(lightCol, lGlow, spec * 0.55);

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.02;
  col += grain;

  float alpha = clamp((0.18 + 0.58 * flowMask + 0.26 * vein + 0.22 * spec) * mix(0.46, 0.80, u_dark), 0.0, 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 7. Rain Bokeh — Cinematic out-of-focus wet-window bokeh circles with optical aperture rims */
const FRAG_RAIN_BOKEH = `
${GLSL_COMMON}

vec3 bokehLayer(vec2 uv, float scale, float t, float seedOff, float isDark) {
  vec2 gv = fract(uv * scale) - 0.5;
  vec2 id = floor(uv * scale);
  vec3 acc = vec3(0.0);

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 nb = vec2(float(i), float(j));
      vec2 cid = id + nb;
      vec2 h = hash22(cid + seedOff);
      if (h.x < 0.58) continue;
      vec2 drift = vec2(
        sin(t * (0.28 + h.y * 0.22) + h.x * 20.0) * 0.14,
        cos(t * (0.22 + h.x * 0.20) + h.y * 20.0) * 0.14
      );
      vec2 pos = nb + (h - 0.5) * 0.72 + drift;
      float d = length(gv - pos);
      float rad = 0.18 + fract(h.x * 13.7) * 0.26;
      // Authentic cinema anamorphic lens bokeh: lush softly filled optical disc with gentle rim
      float disc = smoothstep(rad + 0.07, rad * 0.45, d);
      float rim = smoothstep(rad * 0.55, rad * 0.92, d) * smoothstep(rad + 0.04, rad * 0.88, d);
      float shape = disc * 0.82 + rim * 0.35;
      float breathe = 0.68 + 0.32 * sin(t * (0.55 + h.y * 0.6) + h.x * 31.0);

      float huePick = fract(h.y * 7.3);
      vec3 cDark = huePick < 0.42
        ? vec3(1.00, 0.66, 0.28)
        : (huePick < 0.76 ? vec3(0.22, 0.76, 0.94) : vec3(0.92, 0.44, 0.66));
      vec3 cLight = huePick < 0.42
        ? vec3(0.96, 0.62, 0.30)
        : (huePick < 0.76 ? vec3(0.26, 0.64, 0.90) : vec3(0.84, 0.50, 0.78));
      acc += mix(cLight, cDark, isDark) * shape * breathe * (0.48 + 0.52 * fract(h.x * 5.1));
    }
  }
  return acc;
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.45 + u_energy * 0.2);
  vec2 ptr = (u_pointer - 0.5) * 0.08;

  // 2 focal depth planes (near lush bokeh + far dreamy bokeh)
  vec3 nearB = bokehLayer(p + ptr * 1.2 + vec2(0.0, t * 0.018), 2.3, t, 1.3, u_dark);
  vec3 midB  = bokehLayer(p + ptr * 0.6 - vec2(t * 0.014, 0.0), 3.9, t * 0.82, 7.1, u_dark) * 0.68;

  // Soft city-horizon ambient haze (no harsh vertical stripes!)
  float horizonHaze = exp(-pow((v_uv.y - 0.35) * 2.2, 2.0)) * 0.22;
  vec3 hazeCol = mix(vec3(0.76, 0.84, 0.94), vec3(0.10, 0.16, 0.28), u_dark);

  vec3 col = nearB * 0.92 + midB * 0.72 + hazeCol * horizonHaze;
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 13.0) - 0.5) * 0.018;
  col += grain;

  float lum = max(col.r, max(col.g, col.b));
  float alpha = clamp(lum * mix(0.56, 0.86, u_dark) + horizonHaze * 0.35, 0.0, 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 8. Darkroom Aura — Linear / Leica studio breathing rim-light & anamorphic glow */
const FRAG_DARKROOM_AURA = `
${GLSL_COMMON}
void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.28 + u_energy * 0.18);
  vec2 ptr = (u_pointer - 0.5) * 0.18;

  // Two large breathing studio key lights orbiting softly around opposite edges
  vec2 k1 = vec2(-0.42 + sin(t * 0.45) * 0.18, 0.26 + cos(t * 0.38) * 0.14) + ptr * 0.6;
  vec2 k2 = vec2(0.46 + cos(t * 0.42) * 0.16, -0.22 + sin(t * 0.34) * 0.14) - ptr * 0.4;

  // Anamorphic elliptical falloff (wider horizontally like cinema lens flare)
  float g1 = exp(-length((p - k1) * vec2(0.88, 1.42)) * 2.15);
  float g2 = exp(-length((p - k2) * vec2(0.92, 1.38)) * 2.25);

  // Subtle horizontal anamorphic studio light streak across upper horizon
  float streak = exp(-abs(p.y - 0.24 - sin(t * 0.35) * 0.05) * 11.0) * exp(-abs(p.x - k1.x * 0.5) * 1.4) * 0.38;

  // Subtle organic air drift modulation so it feels alive, never a static CSS gradient
  float breath = 0.86 + 0.14 * sin(t * 0.85) + 0.08 * snoise(p * 1.6 + vec2(t * 0.2, 0.0));

  vec3 dKey1 = vec3(0.32, 0.54, 0.96);
  vec3 dKey2 = vec3(0.88, 0.42, 0.34);
  vec3 dStreak = vec3(0.76, 0.86, 1.00);
  vec3 darkCol = (dKey1 * g1 + dKey2 * g2 * 0.82 + dStreak * streak) * breath;

  vec3 lKey1 = vec3(0.28, 0.52, 0.92);
  vec3 lKey2 = vec3(0.90, 0.48, 0.38);
  vec3 lightCol = (lKey1 * g1 * 0.85 + lKey2 * g2 * 0.72 + vec3(0.45, 0.64, 0.95) * streak) * breath;

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 11.0) - 0.5) * 0.022;
  col += grain;

  float energy = clamp((g1 + g2 * 0.85 + streak) * breath, 0.0, 1.0);
  float alpha = clamp(energy * mix(0.48, 0.78, u_dark), 0.0, 0.82);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 9. Ink Mist — Song-dynasty layered mountain ridges & drifting valley cloud vapor */
const FRAG_INK_MIST = `
${GLSL_COMMON}
void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.10 + u_energy * 0.04);
  vec2 ptr = (u_pointer - 0.5) * 0.08;

  vec3 inkAccum = vec3(0.0);
  float alphaAccum = 0.0;

  // 3 receding ink-wash mountain silhouettes with drifting mist separating each ridge
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float baseH = 0.46 - fi * 0.13;
    float freq = 1.15 + fi * 0.55;
    float mx = p.x * freq + fi * 2.7 + ptr.x * (0.4 + fi * 0.25);

    // Smooth calligraphic mountain contour
    float ridge = baseH
      + snoise(vec2(mx * 0.75, fi * 1.9)) * (0.12 - fi * 0.02)
      + snoise(vec2(mx * 1.9 + 4.2, fi * 3.1)) * (0.045 - fi * 0.008);

    // Soft ink wash edge (slightly diffused like wet Xuan paper)
    float mtnMask = smoothstep(ridge + 0.024, ridge - 0.022, uv.y);

    // Drifting valley mist dissolving the lower base of each mountain range
    float valleyMist = smoothstep(ridge - 0.24, ridge - 0.02, uv.y);
    float cloudDrift = 0.55 + 0.45 * fbm3(vec2(p.x * 1.4 - t * (0.24 + fi * 0.08), uv.y * 2.8 + fi * 2.1));
    float wash = mtnMask * mix(0.32, 1.0, valleyMist * cloudDrift);

    // Receding ink tonal density: distant = moonlit jade-mist, near = deep pine-ink with faint rim light
    float shade = 0.36 + fi * 0.26;
    float ridgeRim = exp(-abs(uv.y - ridge) * 42.0) * (0.45 - fi * 0.1);
    vec3 dInk = mix(vec3(0.24, 0.42, 0.46), vec3(0.10, 0.20, 0.24), fi * 0.5) + vec3(0.42, 0.64, 0.66) * ridgeRim;
    vec3 lInk = mix(vec3(0.46, 0.56, 0.58), vec3(0.20, 0.28, 0.31), fi * 0.5);

    vec3 layerCol = mix(lInk, dInk, u_dark);
    float layerAlpha = clamp(wash * shade * mix(0.68, 0.90, u_dark) + ridgeRim * 0.45 * u_dark, 0.0, 0.92);

    // Painter's over-blending from back ridge to front ridge
    inkAccum = mix(inkAccum, layerCol, layerAlpha);
    alphaAccum = clamp(alphaAccum + layerAlpha * (1.0 - alphaAccum), 0.0, 0.88);
  }

  // Subtle drifting upper cloud veil
  float skyMist = smoothstep(0.1, 0.9, fbm3(vec2(p.x * 0.9 - t * 0.16, uv.y * 1.6))) * smoothstep(0.3, 0.95, uv.y) * 0.18;
  vec3 skyTint = mix(vec3(0.62, 0.72, 0.72), vec3(0.18, 0.30, 0.34), u_dark);
  vec3 col = mix(skyTint, inkAccum, clamp(alphaAccum * 1.25, 0.0, 1.0));

  // Fine Xuan paper grain texture
  float grain = (ign(gl_FragCoord.xy) - 0.5) * 0.026;
  col += grain;

  float finalAlpha = clamp(alphaAccum + skyMist * 0.5, 0.0, 0.82);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * finalAlpha, finalAlpha);
}
`;

/** 10. Event Horizon — Interstellar-inspired gravitational lensing black hole & golden accretion disk */
const FRAG_EVENT_HORIZON = `
${GLSL_COMMON}

float bhStars(vec2 uv, float t) {
  vec2 gv = fract(uv * 18.0) - 0.5;
  vec2 id = floor(uv * 18.0);
  vec2 rnd = hash22(id);
  if (rnd.x < 0.945) return 0.0;
  float d = length(gv - (rnd - 0.5) * 0.65);
  return exp(-d * 28.0) * (0.6 + 0.4 * sin(t * 2.0 + rnd.y * 40.0));
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.28 + u_energy * 0.14);
  vec2 ptr = (u_pointer - 0.5) * 0.09;

  // Off-center asymmetric composition in upper-right negative space
  vec2 bhPos = vec2(0.28, 0.08) + ptr;
  vec2 rel = rot2(-0.18) * (p - bhPos);
  float r = length(rel);
  float ang = atan(rel.y, rel.x);

  // Event horizon shadow radius
  float rs = 0.155;

  // 1. Razor-soft Einstein photon ring right outside the shadow sphere
  float photonRing = exp(-abs(r - rs * 1.06) * 42.0) * 1.15;

  // 2. Relativistic horizontal accretion disk (flat elliptical plane with orbiting plasma streaks)
  float diskY = abs(rel.y) / max(0.06, 0.16 + r * 0.12);
  float diskRadial = smoothstep(rs * 0.92, rs * 1.25, r) * exp(-max(0.0, r - rs * 1.15) * 3.4);
  float swirlNoise = 0.55 + 0.45 * fbm3(vec2(r * 10.0 - t * 0.65, ang * 2.5 - t * 1.1));
  float mainDisk = exp(-diskY * diskY * 4.5) * diskRadial * swirlNoise;

  // 3. Gravitationally lensed upper & lower light arches bending around the back of the shadow
  float lensedR = abs(r - rs * 1.24 - 0.04 * abs(sin(ang)));
  float lensedArch = exp(-lensedR * 18.0) * smoothstep(0.15, 0.85, abs(sin(ang))) * (0.55 + 0.45 * swirlNoise);

  // Doppler beaming: left approaching side slightly brighter & warmer-white, right side deeper amber
  float doppler = 0.78 + 0.34 * smoothstep(0.45, -0.45, rel.x);
  float glow = (photonRing * 0.85 + mainDisk * 1.35 + lensedArch * 0.82) * doppler;

  // Soft outer amber/sapphire scattering corona
  float halo = exp(-r * 2.4) * 0.32;

  // Event horizon shadow occludes background behind the black disc (but front disk passes in front!)
  float shadowMask = smoothstep(rs * 1.03, rs * 0.95, r);
  float frontDiskOcclusion = clamp(mainDisk * smoothstep(0.04, -0.02, rel.y) * 1.4, 0.0, 1.0);
  float blackHoleCore = shadowMask * (1.0 - frontDiskOcclusion);

  vec3 dAmber = vec3(1.00, 0.62, 0.24);
  vec3 dWhite = vec3(1.00, 0.93, 0.80);
  vec3 dBlue  = vec3(0.28, 0.54, 0.92);
  vec3 darkCol = dAmber * glow + dWhite * pow(clamp(glow, 0.0, 1.4), 2.4) * 0.55 + dBlue * halo;
  darkCol = mix(darkCol, vec3(0.015, 0.018, 0.03), blackHoleCore * 0.95);

  vec3 lAmber = vec3(0.90, 0.48, 0.14);
  vec3 lIndigo = vec3(0.26, 0.44, 0.82);
  vec3 lightCol = mix(lIndigo, lAmber, clamp(glow * 1.25, 0.0, 1.0));
  lightCol = mix(lightCol, vec3(0.12, 0.14, 0.20), blackHoleCore * 0.72);

  vec3 col = mix(lightCol, darkCol, u_dark);

  // Distant lensed starfield (occluded by event horizon)
  float stars = bhStars(p + ptr * 0.2, u_time) * (1.0 - shadowMask);
  col += mix(vec3(0.3, 0.38, 0.68), vec3(0.95, 0.97, 1.0), u_dark) * stars * mix(0.25, 0.85, u_dark);

  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.018;
  col += grain;

  float presence = clamp(glow * 0.82 + halo + blackHoleCore * 0.88 + stars * 0.7, 0.0, 1.0);
  float alpha = clamp(presence * mix(0.58, 0.92, u_dark), 0.0, 0.92);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 11. Solar Corona — Corner-framed eclipsing solar limb with flowing radial plasma streamers */
const FRAG_SOLAR_CORONA = `
${GLSL_COMMON}
void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.22 + u_energy * 0.12);
  vec2 ptr = (u_pointer - 0.5) * 0.08;

  // Solar eclipse limb peeking gracefully from top-right corner
  vec2 sunPos = vec2(0.56, 0.36) + ptr * 0.6;
  vec2 rel = p - sunPos;
  float r = length(rel);
  float ang = atan(rel.y, rel.x);

  float limbR = 0.26;
  float dr = max(0.0, r - limbR);

  // Flowing radial corona rays modulated by polar noise
  float rays = fbm4(vec2(ang * 3.8 + sin(t * 0.25) * 0.3, r * 3.2 - t * 0.55));
  float fineRays = snoise(vec2(ang * 9.5, r * 4.5 - t * 0.85)) * 0.5 + 0.5;
  float corona = exp(-dr * 3.1) * (0.52 + 0.62 * smoothstep(-0.25, 0.75, rays) + 0.22 * fineRays);
  float rim = exp(-abs(r - limbR) * 34.0) * 1.15;
  float inside = smoothstep(limbR + 0.012, limbR - 0.015, r);

  float intensity = (corona + rim) * (1.0 - inside * 0.88);

  vec3 dDeep = vec3(0.68, 0.20, 0.12);
  vec3 dGold = vec3(1.00, 0.62, 0.22);
  vec3 dHot  = vec3(1.00, 0.94, 0.82);
  vec3 darkCol = mix(dDeep, dGold, smoothstep(0.08, 0.72, intensity)) + dHot * pow(clamp(intensity, 0.0, 1.3), 2.4) * 0.65;
  darkCol = mix(darkCol, vec3(0.02, 0.02, 0.03), inside * 0.92);

  vec3 lCoral = vec3(0.94, 0.44, 0.22);
  vec3 lGold  = vec3(0.98, 0.72, 0.30);
  vec3 lightCol = mix(lGold, lCoral, smoothstep(0.15, 0.85, intensity));

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 13.0) - 0.5) * 0.018;
  col += grain;

  float alpha = clamp((intensity * 0.88 + inside * 0.65 * u_dark) * mix(0.54, 0.90, u_dark), 0.0, 0.90);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/** 12. Chromatic Prism — Apple Vision glass dispersion light ribbon with crisp spectral edges */
const FRAG_CHROMATIC_PRISM = `
${GLSL_COMMON}

float prismWave(vec2 p, float t, float yOff, float phaseOff) {
  float curve =
    sin(p.x * 1.65 + t * 0.42 + phaseOff) * 0.20 +
    cos(p.x * 0.92 - t * 0.26 + phaseOff * 0.6) * 0.12 +
    snoise(vec2(p.x * 0.75 + t * 0.14, phaseOff)) * 0.07;
  float dist = abs((p.y - yOff) - curve);
  return exp(-dist * dist * 52.0);
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.28 + u_energy * 0.16);
  vec2 ptr = (u_pointer - 0.5) * 0.15;
  vec2 q = rot2(0.26) * (p + ptr);

  // Clean vertical + phase spectral split so Amber / Cyan / Violet ribbons refract cleanly without washing to white
  float bandR = prismWave(q, t, -0.095, -0.28);
  float bandG = prismWave(q, t,  0.000,  0.00);
  float bandB = prismWave(q, t,  0.095,  0.28);

  // Secondary delicate counter-ribbon
  vec2 q2 = rot2(-0.30) * (p - ptr * 0.5) + vec2(0.0, 0.10);
  float secR = prismWave(q2 * 1.1, -t * 0.72, -0.08, -0.22) * 0.48;
  float secG = prismWave(q2 * 1.1, -t * 0.72,  0.00,  0.00) * 0.48;
  float secB = prismWave(q2 * 1.1, -t * 0.72,  0.08,  0.22) * 0.48;

  float rCh = clamp(bandR + secR, 0.0, 1.0);
  float gCh = clamp(bandG + secG, 0.0, 1.0);
  float bCh = clamp(bandB + secB, 0.0, 1.0);

  vec3 cWarm = vec3(0.98, 0.48, 0.46);
  vec3 cCyan = vec3(0.18, 0.80, 0.92);
  vec3 cIris = vec3(0.52, 0.38, 0.96);

  vec3 darkCol = cWarm * rCh * 0.85 + cCyan * gCh * 0.88 + cIris * bCh * 0.92;
  vec3 lightCol = vec3(0.94, 0.42, 0.46) * rCh + vec3(0.12, 0.66, 0.86) * gCh + vec3(0.46, 0.34, 0.90) * bCh;
  float normSum = max(1.0, (rCh + gCh + bCh) * 0.95);
  darkCol /= normSum;
  lightCol /= normSum;

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.018;
  col += grain;

  float energy = clamp(max(rCh, max(gCh, bCh)), 0.0, 1.0);
  float alpha = clamp(energy * mix(0.58, 0.86, u_dark), 0.0, 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/**
 * 13. Glacier Recon — Dreamy crystalline iceberg world + terrain-hugging sci-fi rover + LiDAR scan
 * Pure analytic SDF + faceted heightfield shading (zero raymarching loops -> <1.5% GPU, 60fps!).
 */
const FRAG_GLACIER_RECON = `
${GLSL_COMMON}

// Sharp alpine crystalline iceberg silhouette (irregular jagged peaks + glacial saddles, zero sine-wave repetition)
float glacierRidge(float x, float seed) {
  float n1 = 1.0 - abs(snoise(vec2(x * 0.55, seed)));
  float n2 = 1.0 - abs(snoise(vec2(x * 1.25 + 3.7, seed * 1.9)));
  float n3 = 1.0 - abs(snoise(vec2(x * 2.80 - 1.4, seed * 2.7)));
  float n4 = 1.0 - abs(snoise(vec2(x * 5.60 + 2.1, seed * 3.5)));
  return pow(n1, 1.35) * 0.54 + n2 * 0.27 + n3 * 0.13 + n4 * 0.06;
}

// Diagonal 3D facet shading across crystalline ice slopes (eliminates artificial vertical banding!)
float glacierFacet(float x, float y, float h, float seed) {
  float depth = max(0.0, h - y);
  // Diagonal arête spine sweeping down and right from each jagged peak
  float diagX = x + depth * 0.72;
  float hA = glacierRidge(diagX, seed);
  float hB = glacierRidge(diagX + 0.04, seed);
  float slope = clamp((hB - hA) * 18.0, -1.0, 1.0);
  // Subtle translucent crystalline ice strata inside the glacier face
  float strata = snoise(vec2(x * 4.5 + depth * 3.2, depth * 12.0 + seed)) * 0.22;
  return clamp(slope * 0.78 + strata, -1.0, 1.0);
}

// Smooth undulating foreground glacier shelf the rover drives across
float iceRoad(float x) {
  return -0.345
    + sin(x * 1.15) * 0.026
    + snoise(vec2(x * 0.45, 2.3)) * 0.028
    + sin(x * 2.45 + 1.4) * 0.008;
}

// Signed distance to a rounded box
float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

// Signed distance to a line segment
float sdSegment(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(0.0001, dot(ba, ba)), 0.0, 1.0);
  return length(pa - ba * h);
}

// Distant ice-crystal stars & drifting snow motes
float snowField(vec2 p, float t, float scale, float thresh) {
  vec2 uv = p * scale;
  vec2 id = floor(uv);
  vec2 gv = fract(uv) - 0.5;
  vec2 h = hash22(id);
  if (h.x < thresh) return 0.0;
  vec2 pos = (h - 0.5) * 0.65 + vec2(sin(t * 0.9 + h.y * 20.0) * 0.1, cos(t * 0.7 + h.x * 18.0) * 0.1);
  return exp(-length(gv - pos) * 22.0) * (0.55 + 0.45 * sin(t * 2.1 + h.x * 40.0));
}

void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float speed = 0.28 + u_energy * 0.18;
  float travel = u_time * speed;
  vec2 ptr = (u_pointer - 0.5) * 0.06;

  // -------------------------------------------------------------------------
  // 1. Dreamy Polar Fantasy Sky + Giant Ethereal Ringed Ice Moon + Aurora Mist
  // -------------------------------------------------------------------------
  float skyGrad = smoothstep(0.05, 0.95, uv.y);
  vec3 dSkyLow  = vec3(0.07, 0.18, 0.28);
  vec3 dSkyHigh = vec3(0.03, 0.05, 0.12);
  vec3 lSkyLow  = vec3(0.76, 0.90, 0.96);
  vec3 lSkyHigh = vec3(0.92, 0.95, 0.99);
  vec3 col = mix(mix(lSkyLow, lSkyHigh, skyGrad), mix(dSkyLow, dSkyHigh, skyGrad), u_dark);

  // Dreamy polar fantasy aurora curtains glowing softly behind the distant icebergs
  float auroraWave = 0.64 + sin(p.x * 1.5 + u_time * 0.14) * 0.06 + snoise(vec2(p.x * 0.9 - u_time * 0.05, 1.7)) * 0.06;
  float auroraDy = uv.y - auroraWave;
  float auroraCurtain = smoothstep(-0.08, 0.05, auroraDy) * exp(-max(0.0, auroraDy) * 4.8);
  float skyRays = smoothstep(-0.25, 0.72, fbm3(vec2(p.x * 4.2 + u_time * 0.06, uv.y * 1.4)));
  vec3 auroraCol = mix(
    mix(vec3(0.18, 0.64, 0.86), vec3(0.56, 0.44, 0.88), clamp(auroraDy * 2.8, 0.0, 1.0)),
    mix(vec3(0.14, 0.84, 0.78), vec3(0.52, 0.34, 0.84), clamp(auroraDy * 2.8, 0.0, 1.0)),
    u_dark
  );
  col += auroraCol * auroraCurtain * (0.45 + 0.65 * skyRays) * mix(0.26, 0.44, u_dark);

  // Giant ethereal ringed ice-planet suspended in upper-right fantasy sky (smooth gas-giant bands!)
  vec2 moonPos = vec2(0.42, 0.24) + ptr * 0.35;
  vec2 mp = p - moonPos;
  vec2 rp = rot2(-0.30) * mp;
  float mr = length(mp);
  float moonR = 0.142;
  float moonDisc = smoothstep(moonR + 0.004, moonR - 0.004, mr);
  // Smooth crescent lighting + delicate atmospheric latitude bands (zero blotchy grey noise!)
  float moonCrescent = smoothstep(-0.09, 0.13, mp.x * 0.78 + mp.y * 0.62);
  float atmBands = 0.88 + 0.12 * sin(rp.y * 36.0 + snoise(rp * 5.0) * 1.6);
  float limbHighlight = exp(-abs(mr - moonR) * 48.0) * smoothstep(-0.04, 0.10, mp.x + mp.y);
  vec3 dMoonCol = mix(vec3(0.06, 0.12, 0.22), vec3(0.58, 0.84, 0.98), moonCrescent) * atmBands;
  vec3 lMoonCol = mix(vec3(0.58, 0.74, 0.90), vec3(0.94, 0.98, 1.00), moonCrescent) * atmBands;
  float moonHalo = exp(-mr * 4.6) * mix(0.22, 0.30, u_dark);
  col += mix(vec3(0.32, 0.66, 0.88), vec3(0.26, 0.72, 0.92), u_dark) * (moonHalo + limbHighlight * 0.25);
  col = mix(col, mix(lMoonCol, dMoonCol, u_dark), moonDisc * mix(0.68, 0.82, u_dark));

  // Delicate double-band tilted planetary ice ring passing across the giant moon
  float ringEll = length(vec2(rp.x, rp.y * 4.3));
  float ringOuter = exp(-abs(ringEll - moonR * 1.66) * 65.0);
  float ringInner = exp(-abs(ringEll - moonR * 1.44) * 85.0) * 0.55;
  float ringBand = (ringOuter + ringInner) * (1.0 - moonDisc * step(0.0, rp.y));
  col += mix(vec3(0.18, 0.54, 0.80), vec3(0.66, 0.92, 1.00), u_dark) * ringBand * mix(0.55, 0.56, u_dark);

  // Subtle distant sky stars (dark mode)
  float stars = snowField(p + vec2(travel * 0.01, 0.0), u_time * 0.5, 16.0, 0.94) * smoothstep(0.38, 0.85, uv.y);
  col += vec3(0.86, 0.94, 1.0) * stars * mix(0.08, 0.65, u_dark);

  // -------------------------------------------------------------------------
  // 2. Rover Kinematics & Volumetric LiDAR Scanning Beam Parameters
  // -------------------------------------------------------------------------
  float roverScreenX = -0.22;
  float wheelHalf = 0.042;
  float yRear = iceRoad(roverScreenX - wheelHalf + travel * 0.65);
  float yFront = iceRoad(roverScreenX + wheelHalf + travel * 0.65);
  vec2 roverBase = vec2(roverScreenX, (yRear + yFront) * 0.5);
  float roverPitch = atan(yFront - yRear, wheelHalf * 2.0);

  // Scanner turret origin in world aspect-space
  vec2 turretLocal = vec2(0.012, 0.056);
  vec2 scanOrigin = roverBase + rot2(roverPitch) * turretLocal;

  // Sweeping LiDAR fan angle + periodic radial topographic scan wave expanding forward
  float sweepTilt = 0.06 + sin(u_time * (0.95 + u_energy * 0.45)) * 0.14;
  float scanDirAngle = roverPitch + sweepTilt;
  vec2 toPixel = p - scanOrigin;
  float distFromScan = length(toPixel);
  float pixAngle = atan(toPixel.y, toPixel.x);
  float angDiff = pixAngle - scanDirAngle;

  // Volumetric translucent scanning cone extending rightward ahead of rover
  float coneHalfWidth = 0.20 + u_energy * 0.04;
  float inCone = smoothstep(coneHalfWidth, coneHalfWidth * 0.18, abs(angDiff))
    * smoothstep(0.015, 0.06, distFromScan)
    * exp(-distFromScan * 1.15);
  // Sweeping internal laser hairlines inside the cone
  float scanLines = 0.65 + 0.35 * sin(angDiff * 42.0 - u_time * 4.5);
  float coneBeam = inCone * scanLines;

  // Expanding LiDAR topographic pulse wave rippling forward over mountains & glacier
  float pulsePeriod = 3.2 / (1.0 + u_energy * 0.35);
  float pulsePhase = fract(u_time / pulsePeriod);
  float pulseRadius = pulsePhase * 1.45;
  float pulseFade = (1.0 - pulsePhase) * smoothstep(0.0, 0.08, pulsePhase);
  float forwardMask = smoothstep(-0.08, 0.12, toPixel.x);
  float pulseWave = exp(-abs(distFromScan - pulseRadius) * 32.0) * pulseFade * forwardMask;

  vec3 scanCyan = mix(vec3(0.02, 0.56, 0.86), vec3(0.18, 0.96, 0.94), u_dark);
  vec3 scanMint = mix(vec3(0.04, 0.68, 0.80), vec3(0.56, 1.00, 0.92), u_dark);

  // -------------------------------------------------------------------------
  // 3. Multi-Parallax Crystalline Icebergs & Dreamy Fantasy Mountains (3 Layers)
  // -------------------------------------------------------------------------
  float sceneMask = 0.0;

  // Layer A: Far Cathedral Glacier Spires (true jagged alpine peaks + diagonal 3D crystal facets!)
  float xFar = p.x * 1.05 + travel * 0.10 + ptr.x * 0.4;
  float hFar = -0.17 + glacierRidge(xFar, 1.4) * 0.40;
  float facetFar = glacierFacet(xFar, p.y, hFar, 1.4);
  float maskFar = smoothstep(hFar + 0.004, hFar - 0.003, p.y);
  float rimFar = exp(-abs(p.y - hFar) * 90.0);

  vec3 dFarIce = mix(vec3(0.05, 0.13, 0.25), vec3(0.20, 0.44, 0.62), facetFar * 0.5 + 0.5);
  vec3 lFarIce = mix(vec3(0.56, 0.74, 0.89), vec3(0.84, 0.93, 0.99), facetFar * 0.5 + 0.5);
  vec3 farCol = mix(lFarIce, dFarIce, u_dark);
  farCol += mix(vec3(0.34, 0.68, 0.90), vec3(0.46, 0.86, 0.98), u_dark) * rimFar * 0.36;
  // LiDAR topographic scan illuminates crystalline ridge contours on far peaks!
  float farGrid = pow(abs(sin(xFar * 18.0) * sin(p.y * 42.0)), 6.0);
  farCol += scanCyan * (pulseWave * (0.48 + 0.72 * rimFar + 0.48 * farGrid) + coneBeam * 0.24);
  col = mix(col, farCol, maskFar * 0.90);
  sceneMask = max(sceneMask, maskFar * 0.80);

  // Dreamy drifting glacier valley mist separating far & mid icebergs
  float mist1 = exp(-pow((p.y + 0.19) * 6.2, 2.0)) * (0.55 + 0.45 * fbm3(vec2(p.x * 1.8 + travel * 0.22, u_time * 0.08)));
  vec3 mistCol = mix(vec3(0.84, 0.93, 0.98), vec3(0.16, 0.38, 0.54), u_dark);
  col = mix(col, mistCol, mist1 * mix(0.46, 0.36, u_dark));

  // Layer B: Mid Sculpted Crystalline Icebergs (crisp faceted diagonal crystal planes + subsurface glow)
  float xMid = p.x * 1.48 + travel * 0.26 + ptr.x * 0.8;
  float hMid = -0.29 + glacierRidge(xMid, 5.2) * 0.29;
  float facetMid = glacierFacet(xMid, p.y, hMid, 5.2);
  float maskMid = smoothstep(hMid + 0.004, hMid - 0.003, p.y);
  float rimMid = exp(-abs(p.y - hMid) * 105.0);

  vec3 dMidIce = mix(vec3(0.03, 0.10, 0.20), vec3(0.16, 0.42, 0.58), facetMid * 0.5 + 0.5);
  vec3 lMidIce = mix(vec3(0.44, 0.64, 0.82), vec3(0.76, 0.90, 0.98), facetMid * 0.5 + 0.5);
  vec3 midCol = mix(lMidIce, dMidIce, u_dark);
  // Subtle icy subsurface glow near peak crest
  float peakGlow = exp(-max(0.0, hMid - p.y) * 15.0);
  midCol += mix(vec3(0.28, 0.66, 0.88), vec3(0.26, 0.78, 0.92), u_dark) * (rimMid * 0.48 + peakGlow * 0.20);
  // LiDAR scan wave lights up holographic grid & ridge highlights as it sweeps over icebergs
  float midTopo = exp(-abs(fract((p.y - hMid) * 18.0) - 0.5) * 14.0);
  midCol += scanMint * (pulseWave * (0.72 + 0.90 * rimMid + 0.58 * midTopo) + coneBeam * (0.30 + 0.44 * rimMid));
  col = mix(col, midCol, maskMid * 0.95);
  sceneMask = max(sceneMask, maskMid * 0.88);

  // -------------------------------------------------------------------------
  // 4. Foreground Ice Shelf Terrain + Glowing Scanned Terrain Grid
  // -------------------------------------------------------------------------
  float roadX = p.x + travel * 0.65;
  float hRoad = iceRoad(roadX);
  float maskRoad = smoothstep(hRoad + 0.004, hRoad - 0.003, p.y);
  float roadRim = exp(-abs(p.y - hRoad) * 120.0);

  vec3 dGround = mix(vec3(0.03, 0.08, 0.15), vec3(0.08, 0.20, 0.30), exp(-max(0.0, hRoad - p.y) * 12.0));
  vec3 lGround = mix(vec3(0.42, 0.56, 0.70), vec3(0.68, 0.82, 0.92), exp(-max(0.0, hRoad - p.y) * 10.0));
  vec3 groundCol = mix(lGround, dGround, u_dark);
  groundCol += mix(vec3(0.32, 0.64, 0.82), vec3(0.36, 0.80, 0.94), u_dark) * roadRim * 0.42;

  // Perspective sci-fi topographic scan lines revealed on the ice crust ahead of the rover!
  float groundGridX = exp(-abs(fract(roadX * 9.0) - 0.5) * 20.0);
  float groundGridY = exp(-abs(fract((hRoad - p.y) * 24.0) - 0.5) * 18.0);
  float groundGrid = max(groundGridX, groundGridY);
  float scanReveal = clamp(pulseWave * 1.15 + coneBeam * 0.75, 0.0, 1.3);
  groundCol += scanMint * (scanReveal * (0.45 + 0.75 * groundGrid) + roadRim * scanReveal * 0.9);

  // Soft headlight reflection pool on the ice right in front of the rover
  float headPool = exp(-length((p - (roverBase + vec2(0.11, 0.0))) * vec2(5.5, 22.0))) * maskRoad;
  groundCol += scanCyan * headPool * 0.55;

  col = mix(col, groundCol, maskRoad);
  sceneMask = max(sceneMask, maskRoad * 0.95);

  // -------------------------------------------------------------------------
  // 5. Autonomous Sci-Fi Mechanical Rover (Sleek Multi-Wheel Armored SDF)
  // -------------------------------------------------------------------------
  vec2 rpLocal = rot2(-roverPitch) * (p - roverBase);

  // Soft ambient contact shadow under chassis on the ice
  float roverShadow = exp(-length((rpLocal - vec2(0.0, 0.004)) * vec2(15.0, 75.0))) * maskRoad;
  col *= 1.0 - roverShadow * mix(0.28, 0.52, u_dark);

  // 3 articulated heavy bogie wheels hugging terrain (rear, mid, front)
  float wheelR = 0.0155;
  float w1 = length(rpLocal - vec2(-0.044, 0.015)) - wheelR;
  float w2 = length(rpLocal - vec2( 0.000, 0.014)) - wheelR;
  float w3 = length(rpLocal - vec2( 0.044, 0.015)) - wheelR;
  float wheelsD = min(w1, min(w2, w3));

  // Glowing wheel rim hubs rotating with travel!
  float hub1 = abs(length(rpLocal - vec2(-0.044, 0.015)) - wheelR * 0.45);
  float hub2 = abs(length(rpLocal - vec2( 0.000, 0.014)) - wheelR * 0.45);
  float hub3 = abs(length(rpLocal - vec2( 0.044, 0.015)) - wheelR * 0.45);
  float hubRing = smoothstep(0.0028, 0.0008, min(hub1, min(hub2, hub3)));

  // Lower armored undercarriage + sloped angular cyber-recon hull + rear spoiler deck
  float hullLower = sdRoundBox(rpLocal - vec2(0.0, 0.030), vec2(0.062, 0.012), 0.005);
  // Sloped upper cockpit cabin
  vec2 cabP = rpLocal - vec2(0.004, 0.044);
  cabP.x += cabP.y * 0.55;
  float hullCabin = sdRoundBox(cabP, vec2(0.036, 0.010), 0.004);
  // Top LiDAR sensor mast + dome
  float mast = sdSegment(rpLocal, vec2(0.002, 0.050), vec2(0.010, 0.058)) - 0.003;
  float turret = length(rpLocal - vec2(0.012, 0.057)) - 0.0065;
  float bodyD = min(min(hullLower, hullCabin), min(mast, turret));
  float roverD = min(bodyD, wheelsD);

  float roverMask = smoothstep(0.003, -0.001, roverD);
  vec3 roverMetal = mix(vec3(0.20, 0.25, 0.32), vec3(0.11, 0.16, 0.23), u_dark);
  // Top specular rim along armored hull roof
  float roofHi = smoothstep(0.006, 0.0, abs(bodyD)) * smoothstep(0.025, 0.052, rpLocal.y);
  roverMetal += mix(vec3(0.28, 0.44, 0.58), vec3(0.32, 0.62, 0.78), u_dark) * roofHi * 0.75;

  // Glowing cyan cockpit visor slit (front right of cabin)
  float visor = smoothstep(0.0035, 0.0005, sdSegment(rpLocal, vec2(0.014, 0.045), vec2(0.036, 0.041)));
  // Warm amber rear tail-beacon light
  float tailLight = exp(-length((rpLocal - vec2(-0.060, 0.033)) * 85.0));
  // Front high-beam LED lamp
  float headLight = exp(-length((rpLocal - vec2(0.061, 0.031)) * 75.0));
  // LiDAR emitter core pulse
  float emitterCore = exp(-length((rpLocal - turretLocal) * 90.0)) * (0.85 + 0.35 * sin(u_time * 4.0));

  col = mix(col, roverMetal, roverMask);
  col += scanCyan * (visor * 0.95 + hubRing * 0.42 * roverMask);
  col += vec3(1.0, 0.46, 0.22) * tailLight * 1.15;
  col += vec3(0.75, 0.96, 1.0) * headLight * 1.1;
  col += scanMint * emitterCore * 1.35;

  // Subtle trailing ice-mist kicked up behind rear wheel
  vec2 kickP = rpLocal - vec2(-0.088, 0.016);
  float kickCloud = exp(-length(kickP * vec2(12.0, 36.0))) * (0.55 + 0.45 * snoise(vec2(roadX * 14.0, p.y * 28.0)));
  col += mix(vec3(0.76, 0.88, 0.96), vec3(0.36, 0.68, 0.84), u_dark) * kickCloud * 0.34;

  // -------------------------------------------------------------------------
  // 6. Volumetric LiDAR Scanning Fan Overlay + Drifting Ice-Crystal Flurries
  // -------------------------------------------------------------------------
  // Soft volumetric beam cone glowing through the frigid air in front of the rover
  col += scanCyan * coneBeam * mix(0.32, 0.40, u_dark);
  // Crisp thin leading laser ray along the center of the scanning sweep
  float centerRay = exp(-abs(angDiff) * 55.0) * smoothstep(0.01, 0.05, distFromScan) * exp(-distFromScan * 1.35);
  col += scanMint * centerRay * mix(0.46, 0.64, u_dark);
  // Subtle airy ring echo of the expanding pulse in the mist
  col += scanCyan * pulseWave * 0.16;

  // Gentle wind-drifted micro ice-crystal sparkles across lower atmosphere
  float crystals = snowField(p + vec2(travel * 0.55, -u_time * 0.04), u_time, 11.0, 0.955) * smoothstep(0.85, 0.12, uv.y);
  col += mix(vec3(0.45, 0.74, 0.92), vec3(0.82, 0.96, 1.0), u_dark) * crystals * mix(0.28, 0.55, u_dark);

  // Analog film grain (zero color banding)
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * mix(0.016, 0.022, u_dark);
  col += grain;

  // Balanced alpha: lower glacial world + moon + aurora + scan cone stay crisp; upper sky stays calm for chat text!
  float upperPresence = clamp(auroraCurtain * 0.55 + moonDisc * 0.78 + moonHalo + ringBand * 0.55 + stars * 0.5, 0.0, 1.0);
  float beamPresence = clamp(coneBeam * 0.55 + pulseWave * 0.55 + roverMask + emitterCore * 0.6, 0.0, 1.0);
  float presence = clamp(max(sceneMask, max(upperPresence, beamPresence)) + 0.14 * (1.0 - skyGrad), 0.0, 1.0);
  float alpha = clamp(presence * mix(0.76, 0.94, u_dark), 0.0, 0.94);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/**
 * 14. Window Rain — Shinkai-inspired glossy raindrop refraction sliding down glass
 * with soft out-of-focus twilight/emerald bokeh & trailing condensation tracks.
 */
const FRAG_WINDOW_RAIN = `
${GLSL_COMMON}

// Returns vec3(refractionOffset.xy, trailAndDropMask) for one glass raindrop layer
vec3 rainDropLayer(vec2 uv, float t, vec2 grid) {
  vec2 st = uv * grid;
  float colShift = fract(sin(floor(st.x) * 127.1) * 43758.5453);
  st.y += t * (0.42 + colShift * 0.25) + colShift * 12.0;

  vec2 id = floor(st);
  vec2 gv = fract(st) - 0.5;
  vec2 rnd = hash22(id);

  // Stop-and-slide realistic raindrop stick-slip gravity motion
  float phase = t * (0.55 + rnd.y * 0.35) + rnd.x * 6.2831;
  float w = (gv.x - (rnd.x - 0.5) * 0.65) + sin(st.y * 2.4 + rnd.y * 10.0) * 0.08 * (1.0 - abs(gv.y));
  float dropY = -sin(phase + sin(phase + sin(phase) * 0.5)) * 0.36;

  vec2 dropVec = vec2(w, (gv.y - dropY) * (grid.x / grid.y));
  float dropR = 0.095 + rnd.y * 0.045;
  float drop = smoothstep(dropR, dropR * 0.45, length(dropVec));

  // Fine trailing micro-beads clinging above the sliding drop
  vec2 trailVec = vec2(w, (fract(gv.y * 5.0) - 0.5) * 0.22);
  float trailMask = smoothstep(-0.02, 0.04, gv.y - dropY) * smoothstep(0.48, dropY, gv.y);
  float trailBeads = smoothstep(0.055, 0.015, length(trailVec)) * trailMask * 0.65;
  float wetTrack = smoothstep(0.06, 0.0, abs(w)) * trailMask * 0.35;

  vec2 normalOff = dropVec * drop * 2.8 + trailVec * trailBeads * 1.2;
  float mask = clamp(drop + trailBeads * 0.75 + wetTrack, 0.0, 1.0);
  return vec3(normalOff, mask);
}

void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.72 + u_energy * 0.35);
  vec2 ptr = (u_pointer - 0.5) * 0.05;

  // 2 multi-scale sliding glass raindrop layers (large foreground drops + fine droplets)
  vec3 r1 = rainDropLayer(p + ptr, t, vec2(8.5, 2.3));
  vec3 r2 = rainDropLayer(p * 1.35 + vec2(3.1, 1.7) + ptr * 0.5, t * 0.78, vec2(12.0, 3.4));
  vec2 refractOff = r1.xy * 0.85 + r2.xy * 0.45;
  float dropMask = clamp(r1.z + r2.z * 0.65, 0.0, 1.0);

  // Soft out-of-focus twilight / rainy garden backdrop refracted inside each glossy drop
  vec2 bgP = p + refractOff * 0.16;
  float bokehA = exp(-length((bgP - vec2(-0.34, 0.22)) * 1.65) * 2.2);
  float bokehB = exp(-length((bgP - vec2( 0.36, -0.10)) * 1.55) * 2.0);
  float bokehC = exp(-length((bgP - vec2( 0.08, 0.34)) * 1.85) * 2.4);

  vec3 dBg = vec3(0.04, 0.08, 0.14)
    + vec3(0.14, 0.46, 0.58) * bokehA * 0.85
    + vec3(0.88, 0.56, 0.28) * bokehB * 0.62
    + vec3(0.28, 0.56, 0.48) * bokehC * 0.55;
  vec3 lBg = vec3(0.76, 0.84, 0.90)
    + vec3(-0.22, 0.02, 0.08) * bokehA * 0.55
    + vec3(0.18, 0.04, -0.10) * bokehB * 0.45
    + vec3(-0.14, 0.04, 0.02) * bokehC * 0.45;

  vec3 col = mix(lBg, dBg, u_dark);

  // Crisp glossy specular highlight on top-left rim of each raindrop + deeper cool rim in light mode
  float spec1 = smoothstep(0.02, 0.18, dot(normalize(vec2(-0.6, 0.8)), r1.xy)) * r1.z;
  float spec2 = smoothstep(0.02, 0.16, dot(normalize(vec2(-0.6, 0.8)), r2.xy)) * r2.z;
  float edgeGlow = smoothstep(0.03, 0.20, length(refractOff));

  vec3 dropSpecCol = mix(vec3(0.10, 0.44, 0.72), vec3(0.82, 0.94, 1.00), u_dark);
  col += dropSpecCol * (spec1 * 0.82 + spec2 * 0.56 + edgeGlow * 0.36);

  // Crisp cool glass-bead refraction shadow around light-mode drops so droplets read clearly on white
  col -= vec3(0.28, 0.38, 0.48) * (edgeGlow * 0.65 + dropMask * 0.22) * (1.0 - u_dark);

  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 13.0) - 0.5) * 0.016;
  col += grain;

  float ambient = clamp((bokehA + bokehB * 0.8 + bokehC * 0.7) * 0.42 + dropMask * 0.85 + edgeGlow * 0.52, 0.0, 1.0);
  float alpha = clamp(ambient * mix(0.68, 0.84, u_dark), 0.0, 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/**
 * 15. Alpine Snowfall — 4-plane depth-of-field cinema snowfall with soft foreground bokeh flakes,
 * gentle alpine wind gusts, and moonlit winter mist.
 */
const FRAG_ALPINE_SNOW = `
${GLSL_COMMON}

float snowPlane(vec2 p, float t, float scale, float fallSpeed, float wind, float softness, float seed) {
  vec2 uv = p * scale;
  uv.y += t * fallSpeed;
  uv.x -= t * wind + sin(uv.y * 0.45 + t * 0.65 + seed) * 0.42;

  vec2 id = floor(uv);
  vec2 gv = fract(uv) - 0.5;
  float acc = 0.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 nb = vec2(float(i), float(j));
      vec2 cid = id + nb;
      vec2 h = hash22(cid + seed);
      if (h.x < 0.62) continue;
      vec2 pos = nb + (h - 0.5) * 0.72 + vec2(sin(t * (0.9 + h.y) + h.x * 20.0) * 0.12, 0.0);
      float d = length(gv - pos);
      float r = 0.065 + fract(h.x * 13.3) * 0.085;
      float flake = smoothstep(r + softness, max(0.001, r - softness * 0.5), d);
      float shimmer = 0.65 + 0.35 * sin(t * 2.2 + h.y * 35.0);
      acc += flake * shimmer * (0.45 + 0.55 * fract(h.y * 7.1));
    }
  }
  return acc;
}

void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.58 + u_energy * 0.25);
  vec2 ptr = (u_pointer - 0.5) * 0.12;

  // Soft moonlit winter alpine twilight glow at upper edge
  float topMist = exp(-pow((1.0 - uv.y) * 2.1, 2.0)) * 0.32;
  float windGust = 0.28 + 0.14 * sin(t * 0.35);

  // 4 optical focal planes: far fine powder -> mid crisp flakes -> near large soft-bokeh flakes
  float sFar  = snowPlane(p + ptr * 0.2, t, 18.0, 0.65, windGust * 0.6, 0.035, 1.1) * 0.42;
  float sMid1 = snowPlane(p + ptr * 0.5, t, 11.0, 1.05, windGust * 0.9, 0.045, 4.7) * 0.72;
  float sMid2 = snowPlane(p + ptr * 0.8, t,  6.5, 1.45, windGust * 1.2, 0.065, 9.3) * 0.88;
  float sNear = snowPlane(p + ptr * 1.3, t,  3.2, 1.95, windGust * 1.5, 0.140, 15.8) * 0.62;

  float snow = clamp(sFar + sMid1 + sMid2 + sNear, 0.0, 1.35);

  // Dark: deep Nordic midnight indigo mist + luminous ice-white & glacier-blue snowflakes
  vec3 dMist = vec3(0.09, 0.17, 0.30) * topMist;
  vec3 dSnow = mix(vec3(0.76, 0.89, 1.00), vec3(0.98, 0.99, 1.00), clamp(sMid1 + sMid2, 0.0, 1.0));
  vec3 darkCol = dMist + dSnow * snow;

  // Light: crisp frosted winter sky tint + cool periwinkle-silver snow crystals clearly visible on white!
  vec3 lMist = vec3(0.74, 0.84, 0.95);
  vec3 lSnow = mix(vec3(0.32, 0.52, 0.78), vec3(0.18, 0.42, 0.72), clamp(sMid1 + sMid2, 0.0, 1.0));
  vec3 lightCol = mix(lMist, lSnow, clamp(snow * 0.85, 0.0, 1.0));

  vec3 col = mix(lightCol, darkCol, u_dark);
  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 11.0) - 0.5) * 0.015;
  col += grain;

  float alpha = clamp(topMist * mix(0.45, 0.55, u_dark) + snow * mix(0.55, 0.88, u_dark), 0.0, 0.88);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

/**
 * 16. Autumn Drift — Kyoto golden-hour sunlit canopy bokeh + 3D tumbling perspective autumn leaves
 * rendered analytically in GLSL with realistic foreshortening & focal-plane blur.
 */
const FRAG_AUTUMN_DRIFT = `
${GLSL_COMMON}

// Graceful pointed autumn leaf silhouette (tapered tip + delicate stem + 3D wind-roll foreshortening)
vec2 leafShape(vec2 p, float tilt, float size) {
  float scaleX = max(0.28, abs(cos(tilt)));
  vec2 q = vec2(p.x / scaleX, p.y) / max(0.001, size);
  // Subtle organic wind arch along the leaf spine
  q.x += q.y * q.y * 0.18;
  // Classic pointed ovate/maple-blade envelope: wide at base-mid, sharp tapered apex at +y
  float yNorm = clamp((q.y + 0.55) / 1.15, 0.0, 1.0);
  float halfWidth = sin(pow(yNorm, 0.72) * 3.14159) * 0.44;
  float edgeDist = abs(q.x) - halfWidth;
  float inY = smoothstep(-0.58, -0.50, q.y) * smoothstep(0.64, 0.56, q.y);
  float blade = smoothstep(0.045, -0.025, edgeDist) * inY;
  // Tiny delicate petiole stem at bottom
  float stem = smoothstep(0.025, 0.005, abs(q.x)) * smoothstep(-0.76, -0.70, q.y) * smoothstep(-0.48, -0.56, q.y);
  // Subtle backlit midrib vein highlight along center spine
  float vein = exp(-abs(q.x) * 18.0) * blade;
  return vec2(clamp(blade + stem * 0.85, 0.0, 1.0), vein);
}

vec4 autumnLayer(vec2 p, float t, float scale, float speed, float blur, float seed, float isDark) {
  vec2 uv = p * scale;
  uv.y += t * speed;
  uv.x -= t * speed * 0.65 + sin(uv.y * 0.35 + t * 0.5 + seed) * 0.55;

  vec2 id = floor(uv);
  vec2 gv = fract(uv) - 0.5;
  vec3 colAcc = vec3(0.0);
  float aAcc = 0.0;

  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 nb = vec2(float(i), float(j));
      vec2 cid = id + nb;
      vec2 h = hash22(cid + seed);
      if (h.x < 0.70) continue;

      float sway = sin(t * (1.1 + h.y * 0.7) + h.x * 25.0);
      vec2 pos = nb + (h - 0.5) * 0.65 + vec2(sway * 0.18, cos(t * 0.9 + h.y * 15.0) * 0.08);
      vec2 lp = gv - pos;
      float rotAng = t * (0.45 + h.y * 0.55) * (h.x > 0.85 ? 1.0 : -1.0) + h.x * 12.0;
      lp = rot2(rotAng) * lp;

      float tilt = t * (1.2 + h.y * 0.9) + h.x * 20.0;
      float sz = 0.22 + fract(h.x * 9.7) * 0.15;
      vec2 lv = leafShape(lp, tilt, sz);
      float m = lv.x;
      float vein = lv.y;
      // Soft optical depth-of-field bokeh halo on foreground/far planes
      if (blur > 0.01) {
        m = clamp(m * (1.0 - blur * 0.45) + exp(-length(lp) / (sz * 0.62)) * blur * 0.42, 0.0, 1.0);
      }

      // Rich Kyoto autumn palette: sunlit ginkgo gold -> warm maple amber -> deep crimson
      float tone = fract(h.y * 5.7);
      vec3 cGold    = mix(vec3(0.88, 0.58, 0.10), vec3(0.98, 0.78, 0.30), isDark);
      vec3 cAmber   = mix(vec3(0.84, 0.40, 0.12), vec3(0.96, 0.52, 0.20), isDark);
      vec3 cCrimson = mix(vec3(0.74, 0.22, 0.20), vec3(0.92, 0.34, 0.28), isDark);
      vec3 leafCol = tone < 0.42 ? cGold : (tone < 0.76 ? cAmber : cCrimson);
      // Warm golden-hour rim & midrib translucency
      leafCol += vec3(0.24, 0.16, 0.05) * (vein * 0.6 + abs(sin(tilt)) * 0.45);

      colAcc += leafCol * m;
      aAcc = clamp(aAcc + m * 0.88, 0.0, 1.0);
    }
  }
  return vec4(colAcc, aAcc);
}

void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.48 + u_energy * 0.20);
  vec2 ptr = (u_pointer - 0.5) * 0.10;

  // Golden-hour sunlit autumn canopy warmth softly illuminating upper-left sky
  float sunGlow = exp(-length((p - vec2(-0.38, 0.32)) * vec2(0.85, 1.15)) * 1.85);
  vec3 sunCol = mix(vec3(0.98, 0.80, 0.54), vec3(0.56, 0.32, 0.14), u_dark);

  // 3 parallax depth planes of tumbling autumn leaves
  vec4 lFar  = autumnLayer(p + ptr * 0.3, t, 6.2, 0.42, 0.20, 2.1, u_dark);
  vec4 lMid  = autumnLayer(p + ptr * 0.6, t, 3.8, 0.68, 0.00, 6.9, u_dark);
  vec4 lNear = autumnLayer(p + ptr * 1.1, t, 2.2, 0.96, 0.55, 13.4, u_dark);

  vec3 col = sunCol * sunGlow * mix(0.45, 0.52, u_dark);
  col = mix(col, lFar.rgb / max(0.001, lFar.a), lFar.a * 0.55);
  col = mix(col, lMid.rgb / max(0.001, lMid.a), lMid.a * 0.85);
  col = mix(col, lNear.rgb / max(0.001, lNear.a), lNear.a * 0.55);

  float grain = (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.016;
  col += grain;

  float leafAlpha = clamp(lFar.a * 0.42 + lMid.a * 0.78 + lNear.a * 0.48, 0.0, 1.0);
  float alpha = clamp(sunGlow * mix(0.28, 0.38, u_dark) + leafAlpha * mix(0.66, 0.84, u_dark), 0.0, 0.86);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0) * alpha, alpha);
}
`;

const FRAGMENT_SHADERS: Record<ShaderAmbientSceneKind, string> = {
  "shader-silk-mesh": FRAG_SILK_MESH,
  "shader-borealis-veil": FRAG_BOREALIS_VEIL,
  "shader-abyss-caustics": FRAG_ABYSS_CAUSTICS,
  "shader-cosmic-nebula": FRAG_COSMIC_NEBULA,
  "shader-sunset-clouds": FRAG_SUNSET_CLOUDS,
  "shader-molten-gold": FRAG_MOLTEN_GOLD,
  "shader-rain-bokeh": FRAG_RAIN_BOKEH,
  "shader-darkroom-aura": FRAG_DARKROOM_AURA,
  "shader-ink-mist": FRAG_INK_MIST,
  "shader-event-horizon": FRAG_EVENT_HORIZON,
  "shader-solar-corona": FRAG_SOLAR_CORONA,
  "shader-chromatic-prism": FRAG_CHROMATIC_PRISM,
  "shader-glacier-recon": FRAG_GLACIER_RECON,
  "shader-window-rain": FRAG_WINDOW_RAIN,
  "shader-alpine-snow": FRAG_ALPINE_SNOW,
  "shader-autumn-drift": FRAG_AUTUMN_DRIFT
};

function compileShader(
  gl: WebGLRenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vertexSrc: string,
  fragmentSrc: string
): WebGLProgram | null {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vertexSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSrc);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }
  return program;
}

/**
 * Zero-CPU fallback painter for software-rendered / eco browsers or environments
 * without WebGL: renders a single refined multi-stop atmospheric backdrop once.
 */
function paintStaticFallback(
  canvas: HTMLCanvasElement,
  scene: ShaderAmbientSceneKind,
  isDark: boolean,
  embedded = false
): void {
  const ctx = canvas.getContext("2d", { alpha: true });
  if (!ctx) return;
  const w = embedded
    ? Math.max(180, Math.round(canvas.clientWidth || 360))
    : Math.max(320, Math.round(window.innerWidth * 0.5));
  const h = embedded
    ? Math.max(140, Math.round(canvas.clientHeight || 260))
    : Math.max(200, Math.round(window.innerHeight * 0.5));
  canvas.width = w;
  canvas.height = h;
  ctx.clearRect(0, 0, w, h);

  const presets: Record<
    ShaderAmbientSceneKind,
    Array<{ x: number; y: number; r: number; dark: string; light: string }>
  > = {
    "shader-silk-mesh": [
      { x: 0.25, y: 0.28, r: 0.65, dark: "rgba(38, 72, 118, 0.34)", light: "rgba(186, 212, 246, 0.36)" },
      { x: 0.78, y: 0.68, r: 0.62, dark: "rgba(92, 58, 92, 0.26)", light: "rgba(242, 212, 206, 0.34)" }
    ],
    "shader-borealis-veil": [
      { x: 0.35, y: 0.34, r: 0.65, dark: "rgba(28, 168, 140, 0.26)", light: "rgba(128, 212, 204, 0.28)" },
      { x: 0.72, y: 0.26, r: 0.58, dark: "rgba(96, 72, 168, 0.24)", light: "rgba(184, 172, 232, 0.26)" }
    ],
    "shader-abyss-caustics": [
      { x: 0.52, y: 0.22, r: 0.68, dark: "rgba(36, 152, 184, 0.28)", light: "rgba(148, 214, 232, 0.30)" },
      { x: 0.28, y: 0.76, r: 0.54, dark: "rgba(14, 72, 108, 0.26)", light: "rgba(196, 232, 242, 0.28)" }
    ],
    "shader-cosmic-nebula": [
      { x: 0.72, y: 0.32, r: 0.62, dark: "rgba(156, 112, 74, 0.26)", light: "rgba(240, 210, 178, 0.32)" },
      { x: 0.32, y: 0.64, r: 0.66, dark: "rgba(72, 56, 128, 0.28)", light: "rgba(192, 198, 238, 0.30)" }
    ],
    "shader-sunset-clouds": [
      { x: 0.35, y: 0.66, r: 0.68, dark: "rgba(240, 128, 86, 0.28)", light: "rgba(248, 178, 128, 0.34)" },
      { x: 0.72, y: 0.30, r: 0.60, dark: "rgba(128, 72, 118, 0.26)", light: "rgba(220, 168, 198, 0.30)" }
    ],
    "shader-molten-gold": [
      { x: 0.48, y: 0.48, r: 0.64, dark: "rgba(218, 162, 78, 0.28)", light: "rgba(228, 176, 92, 0.30)" },
      { x: 0.78, y: 0.26, r: 0.52, dark: "rgba(112, 72, 34, 0.24)", light: "rgba(236, 214, 176, 0.32)" }
    ],
    "shader-rain-bokeh": [
      { x: 0.28, y: 0.36, r: 0.45, dark: "rgba(245, 168, 86, 0.24)", light: "rgba(235, 168, 102, 0.26)" },
      { x: 0.74, y: 0.58, r: 0.52, dark: "rgba(56, 172, 212, 0.24)", light: "rgba(108, 178, 218, 0.26)" }
    ],
    "shader-darkroom-aura": [
      { x: 0.26, y: 0.30, r: 0.62, dark: "rgba(76, 132, 238, 0.26)", light: "rgba(132, 174, 240, 0.28)" },
      { x: 0.76, y: 0.72, r: 0.56, dark: "rgba(220, 102, 86, 0.22)", light: "rgba(236, 152, 138, 0.24)" }
    ],
    "shader-ink-mist": [
      { x: 0.42, y: 0.72, r: 0.68, dark: "rgba(38, 72, 82, 0.34)", light: "rgba(120, 146, 152, 0.28)" },
      { x: 0.72, y: 0.44, r: 0.56, dark: "rgba(24, 48, 56, 0.28)", light: "rgba(164, 182, 184, 0.26)" }
    ],
    "shader-event-horizon": [
      { x: 0.70, y: 0.42, r: 0.52, dark: "rgba(246, 156, 62, 0.30)", light: "rgba(232, 142, 68, 0.30)" },
      { x: 0.68, y: 0.44, r: 0.72, dark: "rgba(56, 112, 208, 0.20)", light: "rgba(132, 162, 224, 0.24)" }
    ],
    "shader-solar-corona": [
      { x: 0.86, y: 0.16, r: 0.66, dark: "rgba(248, 148, 56, 0.32)", light: "rgba(246, 152, 72, 0.30)" },
      { x: 0.74, y: 0.28, r: 0.78, dark: "rgba(176, 56, 38, 0.22)", light: "rgba(246, 198, 128, 0.24)" }
    ],
    "shader-chromatic-prism": [
      { x: 0.36, y: 0.42, r: 0.62, dark: "rgba(56, 202, 232, 0.26)", light: "rgba(112, 196, 232, 0.28)" },
      { x: 0.68, y: 0.54, r: 0.62, dark: "rgba(154, 108, 240, 0.26)", light: "rgba(186, 146, 236, 0.28)" }
    ],
    "shader-glacier-recon": [
      { x: 0.72, y: 0.24, r: 0.58, dark: "rgba(56, 189, 248, 0.26)", light: "rgba(125, 211, 252, 0.30)" },
      { x: 0.48, y: 0.78, r: 0.66, dark: "rgba(20, 184, 166, 0.24)", light: "rgba(103, 232, 249, 0.26)" }
    ],
    "shader-window-rain": [
      { x: 0.30, y: 0.34, r: 0.56, dark: "rgba(38, 122, 152, 0.26)", light: "rgba(136, 178, 206, 0.28)" },
      { x: 0.72, y: 0.62, r: 0.54, dark: "rgba(212, 134, 68, 0.22)", light: "rgba(224, 178, 138, 0.24)" }
    ],
    "shader-alpine-snow": [
      { x: 0.50, y: 0.14, r: 0.68, dark: "rgba(86, 142, 218, 0.24)", light: "rgba(156, 196, 238, 0.28)" },
      { x: 0.26, y: 0.68, r: 0.52, dark: "rgba(148, 192, 238, 0.16)", light: "rgba(186, 214, 242, 0.22)" }
    ],
    "shader-autumn-drift": [
      { x: 0.26, y: 0.24, r: 0.64, dark: "rgba(218, 128, 48, 0.26)", light: "rgba(246, 188, 112, 0.32)" },
      { x: 0.72, y: 0.64, r: 0.54, dark: "rgba(186, 68, 56, 0.20)", light: "rgba(232, 146, 124, 0.24)" }
    ]
  };

  const minD = Math.min(w, h);
  for (const blob of presets[scene]) {
    const gx = w * blob.x;
    const gy = h * blob.y;
    const gr = minD * blob.r;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
    g.addColorStop(0, isDark ? blob.dark : blob.light);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
}

function targetEnergyForPhase(phase: string): number {
  if (phase === "thinking") return 0.9;
  if (phase === "tool") return 0.65;
  if (phase === "streaming") return 0.5;
  return 0.08;
}

/**
 * Full-viewport WebGL GLSL ambient canvas with automatic 0-GPU fallback.
 */
export function WebGLShaderCanvas({
  scene,
  resolvedTheme,
  intensity = "balanced",
  forceEco = false,
  className,
  embedded = false
}: {
  scene: ShaderAmbientSceneKind;
  resolvedTheme: ResolvedTheme;
  intensity?: SceneIntensityMode | undefined;
  forceEco?: boolean | undefined;
  className?: string | undefined;
  embedded?: boolean | undefined;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDark = resolvedTheme === "dark";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const isSoftware = detectSoftwareRenderer();
    if (isSoftware || forceEco) {
      paintStaticFallback(canvas, scene, isDark, embedded);
      const onResize = () => paintStaticFallback(canvas, scene, isDark, embedded);
      window.addEventListener("resize", onResize, { passive: true });
      return () => window.removeEventListener("resize", onResize);
    }

    const gl =
      (canvas.getContext("webgl", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: "low-power",
        preserveDrawingBuffer: false
      }) as WebGLRenderingContext | null) ||
      (canvas.getContext("experimental-webgl", {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false
      }) as WebGLRenderingContext | null);

    if (!gl) {
      paintStaticFallback(canvas, scene, isDark, embedded);
      return;
    }

    const program = createProgram(gl, VERTEX_SHADER_SRC, FRAGMENT_SHADERS[scene]);
    if (!program) {
      paintStaticFallback(canvas, scene, isDark, embedded);
      return;
    }

    // Single fullscreen triangle covering clip space (-1..3) — minimal vertex cost
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW
    );

    const aPos = gl.getAttribLocation(program, "a_pos");
    const uResolution = gl.getUniformLocation(program, "u_resolution");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uDark = gl.getUniformLocation(program, "u_dark");
    const uEnergy = gl.getUniformLocation(program, "u_energy");
    const uPointer = gl.getUniformLocation(program, "u_pointer");

    gl.useProgram(program);
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    gl.clearColor(0, 0, 0, 0);

    // Render at ~0.55x logical resolution (capped at 960px wide) — ultra-fast on GPU & naturally cinematic
    const resize = () => {
      const cssW = embedded ? Math.max(180, canvas.clientWidth || 360) : window.innerWidth;
      const cssH = embedded ? Math.max(140, canvas.clientHeight || 260) : window.innerHeight;
      const scale = embedded ? 0.75 : cssW > 1440 ? 0.5 : 0.58;
      const maxW = embedded ? 480 : 960;
      const w = Math.max(120, Math.min(maxW, Math.round(cssW * scale)));
      const h = Math.max(80, Math.round(w * (cssH / Math.max(1, cssW))));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();

    const reducedMotion =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let activity = getThemeActivitySnapshot();
    const unsubActivity = subscribeThemeActivity((next) => {
      activity = next;
    });

    const targetPtr = { x: 0.5, y: 0.5 };
    const smoothPtr = { x: 0.5, y: 0.5 };
    const onPointerMove = (e: PointerEvent) => {
      if (embedded) return;
      targetPtr.x = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
      targetPtr.y = 1 - Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
    };

    window.addEventListener("resize", resize, { passive: true });
    if (!embedded) {
      window.addEventListener("pointermove", onPointerMove, { passive: true });
    }

    let smoothEnergy = targetEnergyForPhase(activity.phase);
    let rafId = 0;
    let disposed = false;
    let lastDraw = 0;
    const startMs = performance.now();
    // Cap embedded previews at ~24fps; full-screen smoothly glides at ~48-60fps
    const minIntervalMs = embedded ? 40 : 16;

    const drawFrame = (now = performance.now()) => {
      if (disposed) return;
      if (!document.hidden && (lastDraw === 0 || now - lastDraw >= minIntervalMs)) {
        const dt = lastDraw === 0 ? 0.016 : Math.min(0.08, (now - lastDraw) / 1000);
        lastDraw = now;

        const targetE = targetEnergyForPhase(activity.phase);
        smoothEnergy += (targetE - smoothEnergy) * Math.min(1, dt * 3.0);
        smoothPtr.x += (targetPtr.x - smoothPtr.x) * Math.min(1, dt * 2.2);
        smoothPtr.y += (targetPtr.y - smoothPtr.y) * Math.min(1, dt * 2.2);

        const sec = reducedMotion ? 12.0 : (now - startMs) * 0.001 + 12.0;

        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(uResolution, canvas.width, canvas.height);
        gl.uniform1f(uTime, sec);
        gl.uniform1f(uDark, isDark ? 1.0 : 0.0);
        gl.uniform1f(uEnergy, smoothEnergy);
        gl.uniform2f(uPointer, smoothPtr.x, smoothPtr.y);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame();

    return () => {
      disposed = true;
      unsubActivity();
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      if (!embedded) {
        window.removeEventListener("pointermove", onPointerMove);
      }
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
    };
  }, [scene, isDark, forceEco, embedded]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-ambient-scene={scene}
      data-ambient-renderer="webgl-shader"
      style={{
        opacity: INTENSITY_OPACITY[intensity] ?? 0.88,
        contain: "strict"
      }}
      className={
        className ??
        "pointer-events-none fixed inset-0 z-0 size-full transition-opacity duration-500"
      }
    />
  );
}
