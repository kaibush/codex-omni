/**
 * True-3D Raymarched Cinema WebGL GLSL Shaders (AAA Sci-Fi & Nature Worlds)
 *
 * Visually verified in Chromium WebGL across both Dark & Light polarities:
 * 1. Glacier Recon   — True 3D chase-cam icy canyon + articulated 6-wheel cyber rover + 3D LiDAR sphere scan
 * 2. Hellfire Rider  — Ghost Rider VFX charred obsidian skull + roaring volumetric blackbody hellfire + blazing chain
 * 3. Cyber Megacity  — Blade Runner 2049 cell-exact 3D skyscraper canyon + volumetric searchlights + spinner traffic
 * 4. Quantum Wormhole— Interstellar curved relativistic spacetime vortex + high-energy light ribbons
 * 5. Tron Horizon    — Tron: Legacy infinite reflective grid + floating monolith + floor mirror reflection
 * 6. Golden Ocean    — Seascape 3D multi-octave wave normals + Fresnel reflections + glittering sunset path
 * 7. Alpine Cathedral— High-altitude 3D Himalayan snow peaks piercing a rolling sea of clouds
 * 8. Abyssal Trench  — 3D volumetric underwater Tyndall light shafts + bioluminescent deep-sea plankton
 */

export const GLSL_3D_COMMON = `
precision highp float;

varying vec2 v_uv;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dark;
uniform float u_energy;
uniform vec2 u_pointer;

mat2 rot2(float a) {
  float s = sin(a);
  float c = cos(a);
  return mat2(c, -s, s, c);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float hash13(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 31.32);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash12(i + vec2(0.0, 0.0)), hash12(i + vec2(1.0, 0.0)), f.x),
    mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 0.0)), hash13(i + vec3(1.0, 0.0, 0.0)), f.x),
      mix(hash13(i + vec3(0.0, 1.0, 0.0)), hash13(i + vec3(1.0, 1.0, 0.0)), f.x),
      f.y
    ),
    mix(
      mix(hash13(i + vec3(0.0, 0.0, 1.0)), hash13(i + vec3(1.0, 0.0, 1.0)), f.x),
      mix(hash13(i + vec3(0.0, 1.0, 1.0)), hash13(i + vec3(1.0, 1.0, 1.0)), f.x),
      f.y
    ),
    f.z
  );
}

float fbm2(vec2 p) {
  float s = 0.0;
  float a = 0.5;
  mat2 m = mat2(0.80, 0.60, -0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    s += a * vnoise2(p);
    p = m * p * 2.04 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return s;
}

float fbm3d(vec3 p) {
  float s = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise3(p);
    p = p * 2.03 + vec3(3.1, 1.7, 5.3);
    a *= 0.5;
  }
  return s;
}

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float sdBox3(vec3 p, vec3 b) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0);
}

float sdRoundBox3(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}

float ign(vec2 fragCoord) {
  vec3 magic = vec3(0.06711056, 0.00583715, 52.9829189);
  return fract(magic.z * fract(dot(fragCoord, magic.xy)));
}

vec2 aspectUv(vec2 uv) {
  vec2 p = uv - 0.5;
  p.x *= u_resolution.x / max(1.0, u_resolution.y);
  return p;
}

vec3 acesFilm(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
`;

/**
 * 1. TRUE-3D GLACIER RECON (冰原行者 · 真 3D 追尾视角晶簇冰川峡谷 + 3D 装甲探测车 + 3D 球面激光雷达扫描)
 */
export const FRAG_3D_GLACIER_RECON = `
${GLSL_3D_COMMON}

float iceTerrainH(vec2 xz) {
  float roadMeander = sin(xz.y * 0.12) * 2.1;
  float dx = abs(xz.x - roadMeander);
  // Smooth glacial corridor flanked by towering faceted crystalline icebergs
  float canyonWall = smoothstep(2.2, 8.8, dx);
  float r1 = 1.0 - abs(vnoise2(xz * 0.16) - 0.5) * 2.0;
  float r2 = 1.0 - abs(vnoise2(xz * 0.36 + vec2(3.2, 1.7)) - 0.5) * 2.0;
  float spires = pow(r1, 1.8) * 6.4 + pow(r2, 1.5) * 1.9;
  float floorRipple = (vnoise2(xz * 0.48) - 0.5) * 0.16;
  return floorRipple + canyonWall * spires;
}

float sdRover3D(vec3 p, out float partId) {
  partId = 1.0;
  vec3 symP = vec3(abs(p.x), p.y, p.z);

  // Sleek cyber-armored wide chassis + raked canopy + twin roof rails
  float lowerHull = sdRoundBox3(p - vec3(0.0, 0.34, 0.0), vec3(0.66, 0.15, 1.12), 0.06);
  vec3 cabP = p - vec3(0.0, 0.55, 0.06);
  cabP.z -= cabP.y * 0.6;
  float cabin = sdRoundBox3(cabP, vec3(0.46, 0.14, 0.64), 0.05);
  // Sleek radar mast & spinning turret head
  float mast = sdBox3(p - vec3(0.0, 0.74, 0.05), vec3(0.04, 0.08, 0.04));
  float turret = length(p - vec3(0.0, 0.83, 0.08)) - 0.095;
  float body = min(smin(lowerHull, cabin, 0.06), min(mast, turret));

  // 6 armored polar wheels
  float wDist = 1e5;
  for (int i = -1; i <= 1; i++) {
    float wz = float(i) * 0.68;
    vec3 wp = symP - vec3(0.68, 0.21, wz);
    float cyl = max(length(wp.yz) - 0.21, abs(wp.x) - 0.11);
    wDist = min(wDist, cyl);
  }

  // Twin cyberpunk rear light bar + glowing roof LiDAR emitter
  float tailD = sdBox3(symP - vec3(0.42, 0.38, -1.11), vec3(0.18, 0.032, 0.025));
  float lidarCore = length(p - vec3(0.0, 0.85, 0.14)) - 0.055;

  float d = body;
  if (wDist < d) { d = wDist; partId = 2.0; }
  if (lidarCore < d) { d = lidarCore; partId = 3.0; }
  if (tailD < d) { d = tailD; partId = 4.0; }
  return d;
}

vec3 terrainNormal(vec2 xz) {
  vec2 e = vec2(0.07, 0.0);
  float h = iceTerrainH(xz);
  return normalize(vec3(h - iceTerrainH(xz + e.xy), 0.14, h - iceTerrainH(xz + e.yx)));
}

void main() {
  vec2 p = aspectUv(v_uv);
  float speed = 2.5 + u_energy * 1.4;
  float travelZ = u_time * speed;
  vec2 ptr = (u_pointer - 0.5) * 0.32;

  float roverZ = travelZ + 4.3;
  float roverX = sin(roverZ * 0.12) * 2.1;
  float roverY = iceTerrainH(vec2(roverX, roverZ));
  float aheadX = sin((roverZ + 1.0) * 0.12) * 2.1;
  float aheadY = iceTerrainH(vec2(aheadX, roverZ + 1.0));
  vec3 roverPos = vec3(roverX, roverY, roverZ);
  float roverYaw = atan(aheadX - roverX, 1.0);
  float roverPitch = atan(aheadY - roverY, 1.0) * 0.65;

  // Hero 3D chase camera framing rover in lower-left/center & soaring ice cathedrals ahead
  vec3 ro = vec3(
    sin(travelZ * 0.12) * 2.1 - 0.68 + ptr.x * 1.4,
    iceTerrainH(vec2(roverX, travelZ)) + 1.95 + sin(u_time * 0.35) * 0.10 + ptr.y * 0.6,
    travelZ
  );
  vec3 ta = vec3(roverX + 0.32, roverY + 0.88, roverZ + 6.8);
  vec3 fw = normalize(ta - ro);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw * 1.40 + rt * p.x + up * p.y);

  // Polar fantasy sky + aurora + giant ringed ice planet
  float skyT = clamp(rd.y * 1.9 + 0.15, 0.0, 1.0);
  vec3 dSky = mix(vec3(0.05, 0.16, 0.28), vec3(0.012, 0.028, 0.08), pow(skyT, 0.65));
  vec3 lSky = mix(vec3(0.70, 0.86, 0.96), vec3(0.92, 0.96, 1.00), pow(skyT, 0.6));
  vec3 skyCol = mix(lSky, dSky, u_dark);

  if (rd.y > -0.05) {
    vec2 skyUv = rd.xz / max(0.18, rd.y + 0.22);
    float aurWave = sin(skyUv.x * 1.3 + u_time * 0.18) * 0.6 + fbm2(skyUv * 0.42 + vec2(0.0, u_time * 0.05)) * 1.3;
    float aurBand = exp(-abs(skyUv.y * 0.42 - 1.15 + aurWave * 0.32) * 2.8) * smoothstep(0.0, 0.30, rd.y);
    vec3 aurC = mix(vec3(0.10, 0.78, 0.76), vec3(0.46, 0.34, 0.88), clamp(rd.y * 2.2, 0.0, 1.0));
    skyCol += aurC * aurBand * mix(0.28, 0.65, u_dark);
  }

  // Ringed Ice Giant centered cleanly in upper-right sky
  vec3 moonDir = normalize(vec3(0.26, 0.26, 0.93));
  if (dot(rd, moonDir) > 0.90) {
    vec3 mRt = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0)));
    vec3 mUp = cross(mRt, moonDir);
    vec2 mLocal = vec2(dot(rd - moonDir, mRt), dot(rd - moonDir, mUp));
    float mr = length(mLocal);
    float mDisc = smoothstep(0.115, 0.110, mr);
    float crescent = smoothstep(-0.07, 0.10, mLocal.x * 0.75 + mLocal.y * 0.65);
    vec2 mRingP = rot2(-0.32) * mLocal;
    float ringBand = exp(-abs(length(vec2(mRingP.x, mRingP.y * 4.2)) - 0.185) * 62.0) * (1.0 - mDisc * step(0.0, mRingP.y));
    vec3 dMoon = mix(vec3(0.06, 0.14, 0.26), vec3(0.68, 0.90, 1.00), crescent);
    vec3 lMoon = mix(vec3(0.46, 0.66, 0.86), vec3(0.92, 0.97, 1.00), crescent);
    skyCol = mix(skyCol, mix(lMoon, dMoon, u_dark), mDisc * 0.88);
    skyCol += mix(vec3(0.16, 0.52, 0.82), vec3(0.66, 0.94, 1.00), u_dark) * ringBand * 0.75;
  }

  // High-precision Lipschitz-safe 3D raymarch + binary bisection refinement (zero cliff banding!)
  float t = 0.4;
  float prevT = 0.4;
  float maxT = 46.0;
  float hitType = 0.0;
  float roverPart = 0.0;
  vec3 hitPos = vec3(0.0);

  vec3 lidarOrigin = roverPos + vec3(0.0, 0.86, 0.14);
  float scanPeriod = 3.0 / (1.0 + u_energy * 0.35);
  float scanPhase = fract(u_time / scanPeriod);
  float scanRadius = 1.6 + scanPhase * 28.0;
  float scanStrength = (1.0 - scanPhase * 0.78) * smoothstep(0.0, 0.05, scanPhase);

  vec3 volGlow = vec3(0.0);
  vec3 scanDir = normalize(vec3(sin(roverYaw + sin(u_time * 1.15) * 0.32), -0.05 + sin(u_time * 0.8) * 0.07, cos(roverYaw)));

  for (int i = 0; i < 64; i++) {
    vec3 pos = ro + rd * t;
    float h = iceTerrainH(pos.xz);
    float dTerr = (pos.y - h) * 0.32;

    float dRover = 1e5;
    float rp = 0.0;
    vec3 toRover = pos - roverPos;
    if (dot(toRover, toRover) < 4.5) {
      vec3 localP = toRover;
      localP.xz = rot2(-roverYaw) * localP.xz;
      localP.yz = rot2(roverPitch) * localP.yz;
      dRover = sdRover3D(localP, rp);
    }

    // Accumulate volumetric LiDAR fan + glowing 3D scan dome shell in the cold air!
    vec3 fromLidar = pos - lidarOrigin;
    float dLidar = length(fromLidar);
    if (dLidar > 0.3 && dLidar < 30.0) {
      float align = dot(fromLidar / dLidar, scanDir);
      float cone = smoothstep(0.86, 0.985, align) * exp(-dLidar * 0.08);
      float domeAir = exp(-abs(dLidar - scanRadius) * 2.4) * scanStrength * smoothstep(-0.2, 0.3, fromLidar.z / dLidar);
      volGlow += vec3(0.12, 0.94, 0.98) * (cone * 0.028 + domeAir * 0.036);
    }

    float d = min(dTerr, dRover);
    if (d < 0.014 + t * 0.0025) {
      hitType = (dRover < dTerr) ? 2.0 : 1.0;
      roverPart = rp;
      if (hitType < 1.5) {
        // 4-step bisection eliminates all horizontal cliff-slice banding cleanly
        float lo = prevT;
        float hi = t;
        for (int b = 0; b < 4; b++) {
          float mid = 0.5 * (lo + hi);
          vec3 mp = ro + rd * mid;
          if (mp.y - iceTerrainH(mp.xz) < 0.0) hi = mid;
          else lo = mid;
        }
        t = 0.5 * (lo + hi);
      }
      hitPos = ro + rd * t;
      break;
    }
    prevT = t;
    t += clamp(d, 0.035 + t * 0.007, 0.62);
    if (t > maxT) break;
  }

  vec3 col = skyCol;
  vec3 sunDir = normalize(vec3(0.45, 0.42, 0.78));
  vec3 scanCyan = mix(vec3(0.00, 0.52, 0.92), vec3(0.16, 0.98, 0.96), u_dark);

  if (hitType > 1.5) {
    vec3 localP = hitPos - roverPos;
    localP.xz = rot2(-roverYaw) * localP.xz;
    localP.yz = rot2(roverPitch) * localP.yz;
    float tmp;
    vec2 e = vec2(0.01, 0.0);
    vec3 n = normalize(vec3(
      sdRover3D(localP + e.xyy, tmp) - sdRover3D(localP - e.xyy, tmp),
      sdRover3D(localP + e.yxy, tmp) - sdRover3D(localP - e.yxy, tmp),
      sdRover3D(localP + e.yyx, tmp) - sdRover3D(localP - e.yyx, tmp)
    ));
    n.xz = rot2(roverYaw) * n.xz;
    float diff = max(dot(n, sunDir), 0.0);
    float rim = pow(1.0 - max(dot(n, -rd), 0.0), 2.5);
    if (roverPart > 3.5) {
      col = vec3(2.2, 0.32, 0.10);
    } else if (roverPart > 2.5) {
      col = scanCyan * 2.2;
    } else if (roverPart > 1.5) {
      col = vec3(0.05, 0.07, 0.10) + scanCyan * rim * 0.45;
    } else {
      vec3 armor = mix(vec3(0.14, 0.22, 0.34), vec3(0.09, 0.14, 0.22), u_dark);
      col = armor * (0.42 + 0.75 * diff) + scanCyan * rim * 0.68;
    }
  } else if (hitType > 0.5) {
    vec3 n = terrainNormal(hitPos.xz);
    float diff = max(dot(n, sunDir), 0.0);
    float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 2.8);
    float spec = pow(max(dot(reflect(-sunDir, n), -rd), 0.0), 24.0);

    float iceCrest = smoothstep(0.4, 4.6, hitPos.y);
    vec3 dBase = mix(vec3(0.025, 0.08, 0.16), vec3(0.18, 0.48, 0.72), diff * 0.72 + iceCrest * 0.38);
    // Crisp glacial sapphire shadows vs luminous snow-ice facets in Light mode
    vec3 lBase = mix(vec3(0.20, 0.38, 0.62), vec3(0.84, 0.93, 0.99), diff * 0.65 + iceCrest * 0.38);
    vec3 iceCol = mix(lBase, dBase, u_dark);

    iceCol += mix(vec3(0.16, 0.52, 0.86), vec3(0.46, 0.88, 1.00), u_dark) * (fresnel * 0.45 + spec * 0.55);

    // 3D Volumetric Headlight Beam + Blazing 3D Spherical LiDAR Scan Wave illuminating 3D Iceberg Mesh!
    vec3 toHit = hitPos - lidarOrigin;
    float distR = length(toHit);
    float headSpot = smoothstep(0.84, 0.975, dot(toHit / max(0.01, distR), scanDir)) * exp(-distR * 0.085);

    float waveShell = exp(-abs(distR - scanRadius) * 1.45) * scanStrength * step(0.5, distR);
    float trailWake = smoothstep(scanRadius - 8.5, scanRadius, distR) * step(distR, scanRadius) * scanStrength * 0.62;
    float gridX = exp(-abs(fract(hitPos.x * 0.85) - 0.5) * 22.0);
    float gridZ = exp(-abs(fract(hitPos.z * 0.85) - 0.5) * 22.0);
    float elevContour = exp(-abs(fract(hitPos.y * 1.55) - 0.5) * 20.0);
    float holoMesh = max(max(gridX, gridZ) * 0.72, elevContour * 1.35);

    vec3 scanHighlight = scanCyan * (
      waveShell * (1.05 + 1.95 * holoMesh)
      + trailWake * holoMesh * 1.25
      + headSpot * (0.48 + 0.90 * holoMesh)
    );
    iceCol = mix(
      mix(iceCol, scanCyan * 0.95, clamp(waveShell * 0.78 + trailWake * holoMesh * 0.62, 0.0, 0.86)),
      iceCol + scanHighlight,
      u_dark
    );

    // Red brake light reflection on frozen floor behind rover
    vec3 behindR = hitPos - (roverPos + vec3(0.0, 0.1, -1.35));
    float tailRefl = exp(-dot(behindR.xz, behindR.xz) * 1.1) * (1.0 - iceCrest);
    iceCol += vec3(1.0, 0.26, 0.10) * tailRefl * 0.48;

    float fog = 1.0 - exp(-t * t * mix(0.00052, 0.0011, u_dark));
    col = mix(iceCol, skyCol, clamp(fog, 0.0, 1.0));
  }

  col += volGlow * mix(0.55, 1.0, u_dark);
  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.016;

  float alpha = clamp(mix(0.80, 0.95, u_dark) * (0.58 + 0.42 * smoothstep(0.95, 0.25, v_uv.y)), 0.0, 0.95);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 2. HELLFIRE RIDER (恶灵骑士 · 电影级 3D 灼黑骸骨 + 狂暴卷腾体积地狱烈焰 + 熔融锁链!)
 */
export const FRAG_3D_HELLFIRE_RIDER = `
${GLSL_3D_COMMON}

float sdHellSkull(vec3 p) {
  p.y -= sin(u_time * 1.6) * 0.03;
  p.xz = rot2(sin(u_time * 0.45) * 0.26) * p.xz;

  // Classic anatomical Ghost Rider skull: smooth dome cranium + sharp cheekbones + sculpted jaw
  vec3 cP = p - vec3(0.0, 0.24, -0.05);
  float cranium = (length(cP / vec3(0.84, 0.94, 0.96)) - 0.58) * 0.84;

  // Fierce overhanging brow ridge
  float brow = sdRoundBox3(p - vec3(0.0, 0.24, 0.36), vec3(0.32, 0.065, 0.14), 0.055);

  // Prominent flaring cheekbones (zygomatic arches)
  vec3 cheekP = vec3(abs(p.x) - 0.31, p.y - 0.01, p.z - 0.26);
  float cheeks = sdRoundBox3(cheekP, vec3(0.095, 0.095, 0.15), 0.065);

  // Sculpted upper maxilla + tapered lower jawbone (mandible)
  vec3 maxP = p - vec3(0.0, -0.17, 0.24);
  float maxilla = sdRoundBox3(maxP, vec3(0.22, 0.13, 0.20), 0.08);
  vec3 jawP = p - vec3(0.0, -0.37, 0.14);
  jawP.x *= 1.0 + max(0.0, -jawP.y) * 0.7;
  float mandible = sdRoundBox3(jawP, vec3(0.19, 0.14, 0.21), 0.075);

  float skull = smin(cranium, brow, 0.10);
  skull = smin(skull, cheeks, 0.12);
  skull = smin(skull, maxilla, 0.10);
  skull = smin(skull, mandible, 0.10);

  // Deep hollowed eye sockets (clean CSG subtraction!)
  vec3 eyeP = vec3(abs(p.x) - 0.185, p.y - 0.08, p.z - 0.44);
  float eyes = length(eyeP * vec3(1.0, 1.15, 0.78)) - 0.155;
  skull = max(skull, -eyes);

  // Hollow temple/cheek indents under cheekbones for gaunt skeletal silhouette
  vec3 gauntP = vec3(abs(p.x) - 0.39, p.y + 0.19, p.z - 0.18);
  float gaunt = length(gauntP * vec3(1.0, 0.85, 0.9)) - 0.16;
  skull = max(skull, -gaunt);

  // Classic inverted-V skeletal nasal cavity
  vec3 noseP = p - vec3(0.0, -0.09, 0.48);
  noseP.x *= 1.0 + max(0.0, noseP.y + 0.09) * 3.0;
  float nose = length(noseP * vec3(1.45, 0.95, 0.75)) - 0.11;
  skull = max(skull, -nose);

  // Fierce clenched jaw seam + subtle tooth grooves (strictly localized to front teeth!)
  float mouthGap = sdBox3(p - vec3(0.0, -0.295, 0.41), vec3(0.17, 0.018, 0.10));
  skull = max(skull, -mouthGap);
  if (p.z > 0.25 && abs(p.y + 0.28) < 0.10 && abs(p.x) < 0.20) {
    skull += sin(p.x * 58.0) * 0.008;
  }

  return skull;
}

vec3 hellfireBlackbody(float heat) {
  vec3 c0 = vec3(0.18, 0.01, 0.005);
  vec3 c1 = vec3(0.94, 0.14, 0.01);
  vec3 c2 = vec3(1.00, 0.52, 0.04);
  vec3 c3 = vec3(1.00, 0.95, 0.78);
  vec3 col = mix(c0, c1, smoothstep(0.05, 0.34, heat));
  col = mix(col, c2, smoothstep(0.30, 0.68, heat));
  col = mix(col, c3, smoothstep(0.66, 1.12, heat));
  return col;
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (1.75 + u_energy * 0.85);
  vec2 ptr = (u_pointer - 0.5) * 0.22;

  vec2 screenP = p - vec2(0.16, -0.07);
  vec3 ro = vec3(ptr.x * 0.6, ptr.y * 0.30 - 0.02, 2.75);
  vec3 rd = normalize(vec3(screenP, -1.55));

  // Pass 1: Crisp 3D SDF raymarch for the iconic Ghost Rider skull!
  float skullT = 0.8;
  bool hitSkull = false;
  vec3 hitPos = vec3(0.0);
  for (int i = 0; i < 52; i++) {
    vec3 pos = ro + rd * skullT;
    float d = sdHellSkull(pos);
    if (d < 0.005) {
      hitSkull = true;
      hitPos = pos;
      break;
    }
    skullT += d * 0.78;
    if (skullT > 4.2) break;
  }

  // Pass 2: Volumetric roaring hellfire tongues wrapping the cranium and whipping skyward!
  vec3 fireAccum = vec3(0.0);
  float fireTrans = 1.0;
  float maxFireT = hitSkull ? (skullT + 0.08) : 4.2;
  float ft = 1.15;
  for (int i = 0; i < 34; i++) {
    if (ft > maxFireT || fireTrans < 0.04) break;
    vec3 pos = ro + rd * ft;

    // Dramatic upward-billowing turbulent flame mane streaming behind and above the skull
    float hUp = max(0.0, pos.y + 0.25);
    vec3 fp = pos;
    fp.x += sin(pos.y * 4.5 - t * 3.1 + pos.z * 2.0) * 0.13 * hUp;
    fp.z += 0.12 * hUp;
    // Domain-warped 3D noise creates sharp licking fire wisps (not a smooth egg!)
    vec3 q = fp * vec3(2.5, 1.45, 2.5) - vec3(0.0, t * 2.8, 0.0);
    float w = fbm3d(q);
    float tongues = fbm3d(q * 1.9 + vec3(w * 1.6, -t * 2.2, w * 1.4));

    // Crown flame plume + cheek/collar fire lick
    vec3 plumeP = (pos - vec3(0.0, 0.56, -0.14)) / vec3(0.68 - hUp * 0.16, 1.12, 0.65);
    float plumeMask = exp(-dot(plumeP, plumeP) * 2.2) * smoothstep(-0.32, 0.22, pos.y);
    float rHead = length((pos - vec3(0.0, 0.12, -0.05)) / vec3(0.62, 0.74, 0.62));
    float haloMask = exp(-abs(rHead - 0.92) * 5.2) * smoothstep(-0.42, 0.08, pos.y);

    float rawFlame = (plumeMask * 1.35 + haloMask * 0.92) * (0.45 + 1.05 * tongues);
    float density = max(0.0, rawFlame - 0.42);
    if (density > 0.005) {
      float heat = clamp(density * 2.6 + haloMask * 0.45 - hUp * 0.30, 0.0, 1.35);
      vec3 fc = hellfireBlackbody(heat);
      float stepA = clamp(density * 0.34, 0.0, 0.58);
      fireAccum += fc * stepA * fireTrans * 1.95;
      fireTrans *= (1.0 - stepA * 0.80);
    }
    ft += 0.085;
  }

  // Charred volcanic obsidian skull + glowing magma cracks + BLAZING HOLLOW EMBER EYES!
  vec3 skullCol = vec3(0.0);
  if (hitSkull) {
    vec2 e = vec2(0.008, 0.0);
    vec3 n = normalize(vec3(
      sdHellSkull(hitPos + e.xyy) - sdHellSkull(hitPos - e.xyy),
      sdHellSkull(hitPos + e.yxy) - sdHellSkull(hitPos - e.yxy),
      sdHellSkull(hitPos + e.yyx) - sdHellSkull(hitPos - e.yyx)
    ));
    vec3 rotHit = hitPos;
    rotHit.y -= sin(u_time * 1.6) * 0.03;
    rotHit.xz = rot2(sin(u_time * 0.45) * 0.26) * rotHit.xz;

    float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 2.1);
    float topFire = max(dot(n, normalize(vec3(0.0, 1.0, 0.35))), 0.0);
    float sideKey = max(dot(n, normalize(vec3(-0.6, 0.5, 0.6))), 0.0);

    // Pitch-dark hollow sockets + intense pinpoint hellfire iris inside each eye!
    vec3 eyeSym = vec3(abs(rotHit.x) - 0.185, rotHit.y - 0.08, rotHit.z - 0.32);
    float inSocket = smoothstep(0.18, 0.09, length(eyeSym.xy * vec2(1.0, 1.18)));
    float emberEye = exp(-length(eyeSym.xy) * 26.0) * (1.35 + 0.45 * sin(t * 6.5));
    float inNose = smoothstep(0.11, 0.05, length((rotHit.xy - vec2(0.0, -0.09)) * vec2(1.4, 1.0)));

    vec3 scorchedBone = mix(vec3(0.12, 0.09, 0.08), vec3(0.055, 0.042, 0.038), u_dark) * (1.0 - max(inSocket, inNose) * 0.90);
    float crack = pow(1.0 - abs(vnoise3(rotHit * 10.5) - 0.5) * 2.0, 10.0) * (1.0 - inSocket);

    skullCol = scorchedBone * (0.45 + 0.65 * sideKey)
      + vec3(1.0, 0.36, 0.03) * (fresnel * 1.55 + topFire * 0.85) * (1.0 - inSocket * 0.72)
      + vec3(1.0, 0.66, 0.12) * crack * 0.72
      + vec3(1.0, 0.72, 0.14) * emberEye * 2.8;
  }

  // Sweeping molten Hellfire Chain (interlocking glowing steel links across lower frame!)
  float chainCurveY = -0.35 + sin(p.x * 2.2 - u_time * 0.75) * 0.085;
  float cy = p.y - chainCurveY;
  float cx = fract(p.x * 11.0 - u_time * 1.35) - 0.5;
  float linkOuter = abs(length(vec2(cx * 0.75, cy * 13.0)) - 0.30);
  float linkGlow = exp(-linkOuter * 11.5) * smoothstep(0.075, 0.0, abs(cy));
  float chainCore = exp(-abs(cy) * 52.0) * (0.45 + 0.55 * sin(p.x * 22.0 - u_time * 2.7));
  vec3 chainCol = hellfireBlackbody(0.76 + linkGlow * 0.50) * (linkGlow * 0.85 + chainCore * 0.42);

  // Blazing upward-drifting spark embers (2 parallax depths)
  float sparks = 0.0;
  for (int s = 0; s < 2; s++) {
    float fs = float(s);
    vec2 spUv = p * (8.5 + fs * 7.0) + vec2(sin(p.y * 2.8 + u_time * 1.2 + fs) * 0.4, -u_time * (1.8 + fs * 0.9));
    vec2 spId = floor(spUv);
    vec2 spGv = fract(spUv) - 0.5;
    vec2 sh = hash22(spId + fs * 17.0);
    if (sh.x > 0.78) {
      sparks += exp(-length(spGv - (sh - 0.5) * 0.65) * 24.0) * (0.55 + 0.45 * sin(u_time * 8.0 + sh.y * 40.0));
    }
  }

  vec3 col = fireAccum + skullCol * fireTrans + chainCol + vec3(1.0, 0.64, 0.18) * sparks * 1.35;
  float heatAura = exp(-length(screenP * vec2(0.85, 0.85)) * 1.85);
  col += vec3(0.42, 0.08, 0.01) * heatAura * mix(0.14, 0.42, u_dark);

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 19.0) - 0.5) * 0.018;

  float lum = max(col.r, max(col.g, col.b));
  float alpha = clamp((lum * 1.15 + (hitSkull ? 0.96 : 0.0) + heatAura * 0.24) * mix(0.76, 0.96, u_dark), 0.0, 0.96);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 3. CYBER MEGACITY (赛博巨构 · 银翼杀手 2049 风格 · 严格网格 DDA 零伪影 3D 摩天楼峡谷 + 飞车流光!)
 */
export const FRAG_3D_CYBER_MEGACITY = `
${GLSL_3D_COMMON}

float towerH(vec2 id) {
  // Open central Blade Runner grand skyway along x = 0 & x = -1
  float avenue = smoothstep(0.5, 1.5, abs(id.x + 0.5));
  float h = hash12(id);
  return avenue * (2.2 + pow(h, 1.25) * 8.5);
}

void main() {
  vec2 p = aspectUv(v_uv);
  float flyZ = u_time * (2.4 + u_energy * 1.5);
  vec2 ptr = (u_pointer - 0.5) * 0.28;

  // Smooth drone flight gliding through the misty Blade Runner canyon
  vec3 ro = vec3(sin(u_time * 0.20) * 0.45 + ptr.x * 0.9, 3.6 + cos(u_time * 0.25) * 0.22 + ptr.y * 0.6, flyZ);
  vec3 rd = normalize(vec3(p.x, p.y - 0.06, 1.35));
  rd.xy = rot2(sin(u_time * 0.20) * 0.025) * rd.xy;

  // Blade Runner 2049 rain-smog sky: deep slate cyan + warm dusty amber horizon haze
  vec3 dSky = mix(vec3(0.08, 0.16, 0.24), vec3(0.015, 0.025, 0.055), clamp(rd.y * 2.2 + 0.22, 0.0, 1.0));
  dSky += vec3(0.82, 0.34, 0.16) * exp(-abs(rd.y - 0.02) * 8.0) * 0.48;
  vec3 lSky = mix(vec3(0.68, 0.78, 0.88), vec3(0.90, 0.94, 0.98), clamp(rd.y * 2.0 + 0.20, 0.0, 1.0));
  vec3 skyCol = mix(lSky, dSky, u_dark);

  // Sweeping atmospheric searchlights slicing across the rain smog
  for (int k = 0; k < 2; k++) {
    float fk = float(k);
    float beamX = (fk == 0.0 ? -0.34 : 0.36) + sin(u_time * (0.32 + fk * 0.15) + fk * 2.1) * 0.22;
    float slant = (p.x - beamX) - (p.y + 0.42) * (fk == 0.0 ? 0.34 : -0.32);
    float beam = exp(-abs(slant) * 19.0) * smoothstep(-0.22, 0.65, p.y);
    skyCol += (fk == 0.0 ? vec3(0.14, 0.78, 0.94) : vec3(0.96, 0.48, 0.22)) * beam * mix(0.16, 0.34, u_dark);
  }

  // Exact 2D Grid DDA Traversal -> 100% RAZOR-SHARP vertical skyscraper walls with ZERO marching artifacts!
  float cellScale = 2.6;
  vec2 posXZ = ro.xz / cellScale;
  vec2 dirXZ = rd.xz / cellScale;
  vec2 mapPos = floor(posXZ);
  vec2 deltaDist = abs(1.0 / (dirXZ + sign(dirXZ) * 0.00001 + vec2(0.00001)));
  vec2 stepDir = sign(dirXZ);
  vec2 sideDist = (stepDir * (mapPos - posXZ) + (stepDir * 0.5) + 0.5) * deltaDist;

  float hitT = 1e5;
  vec2 hitCell = vec2(0.0);
  float hitH = 0.0;
  vec3 hitNorm = vec3(0.0, 1.0, 0.0);
  bool hitBldg = false;

  float curT = 0.0;
  for (int i = 0; i < 28; i++) {
    float nextT = min(sideDist.x, sideDist.y);
    float bh = towerH(mapPos);
    if (bh > 0.2) {
      // Check if ray enters this tower column below its roof height
      float entryY = ro.y + rd.y * curT;
      if (entryY <= bh) {
        hitT = curT;
        hitCell = mapPos;
        hitH = bh;
        hitBldg = true;
        break;
      }
      // Or check if ray descends onto the tower roof inside this cell
      float exitY = ro.y + rd.y * nextT;
      if (exitY <= bh && rd.y < -0.001) {
        hitT = (bh - ro.y) / rd.y;
        hitCell = mapPos;
        hitH = bh;
        hitNorm = vec3(0.0, 1.0, 0.0);
        hitBldg = true;
        break;
      }
    }
    if (sideDist.x < sideDist.y) {
      curT = sideDist.x;
      sideDist.x += deltaDist.x;
      mapPos.x += stepDir.x;
      hitNorm = vec3(-stepDir.x, 0.0, 0.0);
    } else {
      curT = sideDist.y;
      sideDist.y += deltaDist.y;
      mapPos.y += stepDir.y;
      hitNorm = vec3(0.0, 0.0, -stepDir.y);
    }
    if (curT > 46.0) break;
  }

  // Check ground plane y = 0 intersection
  float groundT = (rd.y < -0.002) ? (-ro.y / rd.y) : 1e5;
  vec3 col = skyCol;

  if (hitBldg && hitT < groundT && hitT < 46.0) {
    vec3 hitPos = ro + rd * hitT;
    vec3 wallBase = mix(vec3(0.24, 0.30, 0.40), vec3(0.025, 0.04, 0.07), u_dark);
    if (hitNorm.y > 0.5) {
      // Clean dark architectural rooftop with subtle cyan/amber beacon pad
      vec2 rUv = fract(hitPos.xz / cellScale) - 0.5;
      float pad = exp(-abs(length(rUv) - 0.22) * 32.0);
      float beacon = exp(-length(rUv) * 14.0) * (0.5 + 0.5 * sin(u_time * 3.0 + hash12(hitCell) * 20.0));
      col = wallBase * 1.15 + vec3(0.16, 0.84, 0.98) * pad * 0.35 + vec3(1.0, 0.28, 0.16) * beacon * 0.9;
    } else {
      // Crisp horizontal cyberpunk glass-curtain office floor bands & warm/cyan architectural lighting!
      float faceCoord = abs(hitNorm.x) > 0.5 ? hitPos.z : hitPos.x;
      vec2 winGrid = vec2(faceCoord * 2.2, hitPos.y * 2.8);
      vec2 winId = floor(winGrid);
      vec2 winUv = fract(winGrid);
      float floorLit = step(0.48, hash12(vec2(winId.y, hitCell.x * 13.0 + hitCell.y * 7.0)));
      float paneOn = step(0.35, hash12(winId + hitCell * 5.1)) * floorLit;
      float paneMask = step(0.14, winUv.x) * step(winUv.x, 0.86) * step(0.26, winUv.y) * step(winUv.y, 0.72);

      float sideShade = abs(hitNorm.x) > 0.5 ? 0.85 : 1.05;
      float huePick = hash12(hitCell + 2.9);
      vec3 winCol = huePick > 0.55
        ? vec3(0.22, 0.84, 0.98)
        : (huePick > 0.22 ? vec3(1.00, 0.64, 0.28) : vec3(0.95, 0.38, 0.58));
      // Sleek glowing rooftop neon cornice trim
      float cornice = exp(-abs(hitPos.y - hitH) * 16.0);
      col = wallBase * sideShade + winCol * (paneOn * paneMask * 0.85 + cornice * 1.1);
    }
    float fog = 1.0 - exp(-hitT * hitT * 0.0014);
    col = mix(col, skyCol, clamp(fog, 0.0, 1.0));
  } else if (groundT < 46.0) {
    vec3 gp = ro + rd * groundT;
    float lane = exp(-abs(fract(gp.x * 0.75) - 0.5) * 28.0);
    vec3 wetRoad = mix(vec3(0.32, 0.38, 0.46), vec3(0.02, 0.035, 0.06), u_dark);
    wetRoad += vec3(0.14, 0.76, 0.94) * lane * 0.45;
    float fog = 1.0 - exp(-groundT * groundT * 0.0016);
    col = mix(wetRoad, skyCol, clamp(fog, 0.0, 1.0));
  }

  // Flying Blade Runner spinner traffic light streaks cruising down the misty skyway!
  for (int s = 0; s < 5; s++) {
    float fs = float(s);
    float laneY = -0.18 + fs * 0.075;
    float dir = mod(fs, 2.0) == 0.0 ? 1.0 : -1.0;
    float carX = fract(u_time * (0.24 + fs * 0.07) * dir + fs * 0.41) * 2.4 - 1.2;
    vec2 dp = p - vec2(carX, laneY);
    float streak = exp(-abs(dp.y) * 95.0) * exp(-max(0.0, -dp.x * dir) * 8.5) * smoothstep(0.025, 0.0, dp.x * dir);
    vec3 trailC = dir > 0.0 ? vec3(1.0, 0.24, 0.14) : vec3(0.20, 0.92, 1.0);
    col += trailC * streak * 1.35;
  }

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.016;
  float alpha = clamp(mix(0.72, 0.94, u_dark), 0.0, 0.94);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 4. QUANTUM WORMHOLE (曲率虫洞 · 星际穿越风高能 3D 弯曲时空折跃隧道!)
 */
export const FRAG_3D_QUANTUM_WORMHOLE = `
${GLSL_3D_COMMON}

vec2 tunnelCenter(float z) {
  return vec2(sin(z * 0.26) * 0.82, cos(z * 0.21) * 0.52);
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (2.2 + u_energy * 1.8);
  vec2 ptr = (u_pointer - 0.5) * 0.35;

  vec2 camXY = tunnelCenter(t) + ptr * 0.35;
  vec2 aheadXY = tunnelCenter(t + 2.4);
  vec3 ro = vec3(camXY, t);
  vec3 fw = normalize(vec3(aheadXY - camXY, 2.4));
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  vec3 rd = normalize(fw * 1.18 + rt * p.x + up * p.y);

  // High-contrast volumetric relativistic spacetime vortex
  vec3 accum = vec3(0.0);
  float rayT = 0.5;
  for (int i = 0; i < 38; i++) {
    vec3 pos = ro + rd * rayT;
    vec2 center = tunnelCenter(pos.z);
    vec2 rel = pos.xy - center;
    float r = length(rel);
    float ang = atan(rel.y, rel.x);

    float twist = ang + pos.z * 0.34 - u_time * 0.45;
    float wallDist = abs(r - 1.42 - 0.16 * sin(twist * 3.0 + pos.z * 0.6));
    float shell = exp(-wallDist * 7.5);

    // Crisp luminous spacetime plasma veins & racing relativistic rings!
    float veins = pow(1.0 - abs(vnoise2(vec2(twist * 3.0, pos.z * 0.55 - u_time * 1.1)) - 0.5) * 2.0, 3.2);
    float rings = exp(-abs(fract(pos.z * 0.42) - 0.5) * 16.0) * 0.85;

    float depthFade = exp(-rayT * 0.075);
    vec3 cCyan   = mix(vec3(0.06, 0.44, 0.92), vec3(0.14, 0.82, 1.00), u_dark);
    vec3 cViolet = mix(vec3(0.56, 0.24, 0.88), vec3(0.68, 0.30, 0.98), u_dark);
    vec3 cGold   = mix(vec3(0.95, 0.52, 0.18), vec3(1.00, 0.72, 0.32), u_dark);

    vec3 layerC = mix(cCyan, cViolet, 0.5 + 0.5 * sin(twist * 2.0 + pos.z * 0.2));
    layerC = mix(layerC, cGold, smoothstep(0.45, 0.95, veins));
    accum += layerC * (veins * 1.45 + rings * 0.95 + 0.15) * shell * depthFade * 0.26;
    rayT += 0.42;
  }

  // Radiant warp exit horizon at the core of the curving tunnel
  vec2 coreOff = p - ptr * 0.14;
  float exitCore = exp(-length(coreOff) * 3.8) * (0.95 + u_energy * 0.35);
  vec3 exitCol = mix(vec3(0.28, 0.48, 0.96), vec3(0.92, 0.94, 1.00), u_dark);
  vec3 col = accum + exitCol * exitCore * 0.95;

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 13.0) - 0.5) * 0.016;

  float lum = max(col.r, max(col.g, col.b));
  float alpha = clamp((0.18 + lum * 0.95) * mix(0.72, 0.94, u_dark), 0.0, 0.94);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 5. TRON HORIZON (创界地平线 · 创战纪 Tron: Legacy 3D 镜面反光网格 + 悬浮发光巨构!)
 */
export const FRAG_3D_TRON_HORIZON = `
${GLSL_3D_COMMON}

float sdOctahedron(vec3 p, float s) {
  p = abs(p);
  return (p.x + p.y + p.z - s) * 0.57735027;
}

float sdMonolith(vec3 p) {
  vec3 mp = p - vec3(0.0, 2.35 + sin(u_time * 0.9) * 0.18, 9.5);
  mp.xz = rot2(u_time * 0.38) * mp.xz;
  mp.xy = rot2(0.22 * sin(u_time * 0.5)) * mp.xy;
  float core = sdOctahedron(mp, 1.45);
  vec3 rp = p - vec3(0.0, 2.35 + sin(u_time * 0.9) * 0.18, 9.5);
  rp.yz = rot2(0.45) * rp.yz;
  rp.xz = rot2(-u_time * 0.55) * rp.xz;
  float ring = length(vec2(length(rp.xz) - 2.05, rp.y)) - 0.045;
  return min(core, ring);
}

void main() {
  vec2 p = aspectUv(v_uv);
  float moveZ = u_time * (3.2 + u_energy * 2.0);
  vec2 ptr = (u_pointer - 0.5) * 0.25;

  vec3 ro = vec3(ptr.x * 1.4, 1.55 + ptr.y * 0.4, 0.0);
  vec3 rd = normalize(vec3(p.x, p.y - 0.05, 1.38));

  vec3 cyan = mix(vec3(0.02, 0.52, 0.88), vec3(0.10, 0.90, 1.00), u_dark);
  vec3 amber = mix(vec3(0.92, 0.42, 0.12), vec3(1.00, 0.52, 0.14), u_dark);

  vec3 dSky = mix(vec3(0.03, 0.09, 0.16), vec3(0.01, 0.02, 0.05), clamp(rd.y * 2.6 + 0.15, 0.0, 1.0));
  vec3 lSky = mix(vec3(0.82, 0.91, 0.98), vec3(0.95, 0.98, 1.00), clamp(rd.y * 2.4 + 0.15, 0.0, 1.0));
  vec3 col = mix(lSky, dSky, u_dark);

  float horGlow = exp(-abs(rd.y) * 14.0);
  col += cyan * horGlow * mix(0.28, 0.55, u_dark);

  if (rd.y < -0.002) {
    float floorT = -ro.y / rd.y;
    vec3 fp = ro + rd * floorT;
    vec2 gUv = vec2(fp.x, fp.z + moveZ);
    float fade = exp(-floorT * 0.048);
    float gx = exp(-abs(fract(gUv.x * 0.65) - 0.5) * 32.0);
    float gz = exp(-abs(fract(gUv.y * 0.65) - 0.5) * 32.0);
    float grid = max(gx, gz);
    float pulse = exp(-abs(fract((fp.z - u_time * 9.0) * 0.08) - 0.5) * 28.0) * exp(-abs(fp.x) * 0.35);

    vec3 floorBase = mix(vec3(0.84, 0.90, 0.96), vec3(0.015, 0.03, 0.06), u_dark);
    vec3 floorCol = floorBase + cyan * grid * fade * 0.88 + amber * pulse * fade * 1.1;

    vec3 refRd = reflect(rd, vec3(0.0, 1.0, 0.0));
    float rt = 0.5;
    for (int j = 0; j < 24; j++) {
      vec3 rp = fp + refRd * rt;
      float dr = sdMonolith(rp);
      if (dr < 0.04) {
        floorCol += (cyan * 0.55 + amber * 0.25) * fade * 0.65;
        break;
      }
      rt += max(dr * 0.8, 0.12);
      if (rt > 22.0) break;
    }
    col = mix(col, floorCol, clamp(fade * 1.4, 0.0, 1.0));
  }

  float mt = 1.0;
  float minGlow = 1e5;
  for (int i = 0; i < 42; i++) {
    vec3 mp = ro + rd * mt;
    float dm = sdMonolith(mp);
    minGlow = min(minGlow, dm);
    if (dm < 0.008) {
      vec2 e = vec2(0.010, 0.0);
      vec3 n = normalize(vec3(
        sdMonolith(mp + e.xyy) - sdMonolith(mp - e.xyy),
        sdMonolith(mp + e.yxy) - sdMonolith(mp - e.yxy),
        sdMonolith(mp + e.yyx) - sdMonolith(mp - e.yyx)
      ));
      float fres = pow(1.0 - max(dot(n, -rd), 0.0), 2.4);
      float edgeWire = smoothstep(0.16, 0.0, abs(n.x) * abs(n.y) + abs(n.y) * abs(n.z));
      vec3 shellC = mix(vec3(0.16, 0.34, 0.52), vec3(0.02, 0.04, 0.08), u_dark);
      col = shellC + cyan * (fres * 1.25 + edgeWire * 0.68) + amber * pow(fres, 3.0) * 0.65;
      break;
    }
    mt += max(dm * 0.72, 0.04);
    if (mt > 22.0) break;
  }
  col += cyan * exp(-minGlow * 4.2) * 0.42;

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.016;
  float alpha = clamp(mix(0.70, 0.92, u_dark), 0.0, 0.92);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 6. GOLDEN OCEAN HORIZON (落日沧海 · Seascape 电影级 3D 物理海浪 + 菲涅尔反射 + 落日金光!)
 */
export const FRAG_3D_GOLDEN_OCEAN = `
${GLSL_3D_COMMON}

float waveHeight(vec2 p, float t) {
  float h = 0.0;
  float amp = 0.22;
  vec2 q = p;
  for (int i = 0; i < 5; i++) {
    float w1 = sin(q.x * 1.25 + t * 1.35 + vnoise2(q * 0.75) * 2.0);
    float w2 = cos(q.y * 1.05 - t * 1.10 + q.x * 0.55);
    h += (1.0 - abs(w1)) * 0.55 * amp + w2 * 0.45 * amp;
    q = mat2(0.80, 0.60, -0.60, 0.80) * q * 1.82 + vec2(t * 0.20, -t * 0.14);
    amp *= 0.48;
  }
  return h;
}

void main() {
  vec2 p = aspectUv(v_uv);
  float t = u_time * (0.78 + u_energy * 0.35);
  vec2 ptr = (u_pointer - 0.5) * 0.18;

  vec3 ro = vec3(ptr.x * 1.2, 2.5 + sin(t * 0.45) * 0.10, t * 1.5);
  vec3 rd = normalize(vec3(p.x, p.y - 0.10 + ptr.y * 0.12, 1.38));

  vec3 sunDir = normalize(vec3(0.16 + ptr.x * 0.2, 0.085, 0.98));
  float sunCos = max(dot(rd, sunDir), 0.0);

  float skyY = clamp(rd.y * 2.4, 0.0, 1.0);
  vec3 dSky = mix(vec3(0.88, 0.36, 0.18), vec3(0.04, 0.07, 0.18), pow(skyY, 0.50));
  vec3 lSky = mix(vec3(0.98, 0.72, 0.50), vec3(0.46, 0.70, 0.94), pow(skyY, 0.56));
  vec3 skyCol = mix(lSky, dSky, u_dark);
  skyCol += vec3(1.0, 0.74, 0.34) * pow(sunCos, 16.0) * 0.68;
  skyCol += vec3(1.0, 0.96, 0.84) * smoothstep(0.9975, 0.9992, sunCos) * 1.85;

  if (rd.y > 0.02) {
    vec2 cloudUv = rd.xz / (rd.y + 0.14) * 0.45 + vec2(t * 0.04, 0.0);
    float cl = smoothstep(0.42, 0.78, fbm2(cloudUv));
    vec3 clCol = mix(vec3(1.0, 0.88, 0.78), vec3(0.96, 0.50, 0.28), u_dark);
    skyCol = mix(skyCol, clCol, cl * smoothstep(0.02, 0.22, rd.y) * 0.45);
  }

  vec3 col = skyCol;
  if (rd.y < 0.02) {
    float seaT = max(0.5, -(ro.y - 0.45) / min(-0.025, rd.y));
    vec3 sp = ro + rd * seaT;
    for (int k = 0; k < 3; k++) {
      float wh = waveHeight(sp.xz * 0.48, t);
      seaT += (sp.y - wh) / max(0.06, -rd.y);
      sp = ro + rd * seaT;
    }

    float eps = 0.045 + seaT * 0.0035;
    float hC = waveHeight(sp.xz * 0.48, t);
    float hX = waveHeight((sp.xz + vec2(eps, 0.0)) * 0.48, t);
    float hZ = waveHeight((sp.xz + vec2(0.0, eps)) * 0.48, t);
    vec3 n = normalize(vec3(hC - hX, eps * 0.72, hC - hZ));

    float fresnel = pow(1.0 - max(dot(n, -rd), 0.0), 3.8);
    fresnel = clamp(0.05 + fresnel * 0.92, 0.0, 1.0);

    vec3 refDir = reflect(rd, n);
    float refSun = max(dot(refDir, sunDir), 0.0);
    vec3 refSky = mix(
      mix(vec3(0.98, 0.68, 0.46), vec3(0.36, 0.64, 0.90), clamp(refDir.y * 2.0, 0.0, 1.0)),
      mix(vec3(0.84, 0.34, 0.16), vec3(0.04, 0.09, 0.22), clamp(refDir.y * 2.0, 0.0, 1.0)),
      u_dark
    );
    vec3 sunGlint = vec3(1.0, 0.80, 0.38) * (pow(refSun, 140.0) * 4.5 + pow(refSun, 20.0) * 0.65);

    vec3 deepSea = mix(vec3(0.04, 0.26, 0.44), vec3(0.01, 0.05, 0.11), u_dark);
    vec3 crestScatter = vec3(0.04, 0.32, 0.42) * clamp(hC * 1.4, 0.0, 1.0) * 0.42;
    vec3 seaCol = mix(deepSea + crestScatter, refSky, fresnel * 0.82) + sunGlint;

    float fog = 1.0 - exp(-seaT * 0.022);
    col = mix(seaCol, skyCol, clamp(fog, 0.0, 1.0));
  }

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 17.0) - 0.5) * 0.016;
  float alpha = clamp(mix(0.74, 0.92, u_dark), 0.0, 0.92);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 7. ALPINE CATHEDRAL (圣山云海 · 3D 高空航拍喜马拉雅雪山巅峰 + 翻涌云海 + 日照金山/月照银峰!)
 */
export const FRAG_3D_ALPINE_CATHEDRAL = `
${GLSL_3D_COMMON}

float alpineH(vec2 xz) {
  // Open central glacial valley along x = 0 so the aerial camera NEVER flies into a cliff!
  float valleyClear = smoothstep(0.6, 5.2, abs(xz.x - sin(xz.y * 0.08) * 3.0));
  float ridge1 = 1.0 - abs(vnoise2(xz * 0.12) - 0.5) * 2.0;
  float ridge2 = 1.0 - abs(vnoise2(xz * 0.28 + vec2(4.1, 2.3)) - 0.5) * 2.0;
  float detail = vnoise2(xz * 0.72) * 0.32;
  float peaks = (pow(ridge1, 1.65) * 5.6 + pow(ridge2, 1.4) * 1.9) * (0.28 + 0.72 * valleyClear);
  return peaks + detail;
}

vec3 alpineNormal(vec2 xz) {
  vec2 e = vec2(0.08, 0.0);
  float h = alpineH(xz);
  return normalize(vec3(h - alpineH(xz + e.xy), 0.16, h - alpineH(xz + e.yx)));
}

void main() {
  vec2 p = aspectUv(v_uv);
  float drift = u_time * (1.2 + u_energy * 0.55);
  vec2 ptr = (u_pointer - 0.5) * 0.22;

  // Safe high-altitude aerial flyover above the valley corridor gazing across panoramic snow peaks!
  float camX = sin(drift * 0.08) * 3.0 + ptr.x * 1.6;
  float safeY = max(5.6, alpineH(vec2(camX, drift)) + 2.8);
  vec3 ro = vec3(camX, safeY + ptr.y * 0.6, drift);
  vec3 rd = normalize(vec3(p.x, p.y - 0.16, 1.42));

  vec3 sunDir = normalize(vec3(0.65, 0.22, 0.72));
  float sunAmt = max(dot(rd, sunDir), 0.0);

  vec3 dSky = mix(vec3(0.08, 0.15, 0.26), vec3(0.015, 0.025, 0.065), clamp(rd.y * 2.2 + 0.22, 0.0, 1.0));
  vec3 lSky = mix(vec3(0.98, 0.80, 0.66), vec3(0.52, 0.74, 0.96), clamp(rd.y * 2.0 + 0.20, 0.0, 1.0));
  vec3 skyCol = mix(lSky, dSky, u_dark);
  skyCol += mix(vec3(1.0, 0.80, 0.54), vec3(0.36, 0.62, 0.94), u_dark) * pow(sunAmt, 10.0) * 0.55;

  // Starfield in upper dark alpine sky
  if (u_dark > 0.5 && rd.y > 0.05) {
    vec2 sUv = rd.xz / max(0.2, rd.y + 0.2) * 14.0;
    vec2 sh = hash22(floor(sUv));
    if (sh.x > 0.92) {
      float sd = length(fract(sUv) - 0.5 - (sh - 0.5) * 0.6);
      skyCol += vec3(0.9, 0.95, 1.0) * exp(-sd * 24.0) * smoothstep(0.05, 0.35, rd.y) * 0.85;
    }
  }

  float t = 1.0;
  float prevT = 1.0;
  float maxT = 56.0;
  bool hit = false;
  vec3 hitPos = vec3(0.0);

  for (int i = 0; i < 62; i++) {
    vec3 pos = ro + rd * t;
    float h = alpineH(pos.xz);
    float d = (pos.y - h) * 0.34;
    if (d < 0.016 + t * 0.004) {
      // 4-step bisection removes all ridge stair-stepping
      float lo = prevT;
      float hi = t;
      for (int b = 0; b < 4; b++) {
        float mid = 0.5 * (lo + hi);
        vec3 mp = ro + rd * mid;
        if (mp.y - alpineH(mp.xz) < 0.0) hi = mid;
        else lo = mid;
      }
      t = 0.5 * (lo + hi);
      hit = true;
      hitPos = ro + rd * t;
      break;
    }
    prevT = t;
    t += clamp(d, 0.07 + t * 0.011, 0.82);
    if (t > maxT) break;
  }

  vec3 col = skyCol;
  if (hit) {
    vec3 n = alpineNormal(hitPos.xz);
    float diff = max(dot(n, sunDir), 0.0);
    float snowMask = smoothstep(0.42, 0.70, n.y + smoothstep(2.2, 4.8, hitPos.y) * 0.34);

    vec3 dRock = vec3(0.055, 0.085, 0.15);
    vec3 dSnow = vec3(0.60, 0.78, 0.96);
    vec3 lRock = vec3(0.20, 0.24, 0.38);
    vec3 lSnow = vec3(1.00, 0.94, 0.88);

    vec3 surf = mix(mix(lRock, lSnow, snowMask), mix(dRock, dSnow, snowMask), u_dark);
    // Golden Alpenglow (日照金山) in light mode, crisp moonlit silver-blue in dark mode!
    vec3 sunTint = mix(vec3(1.18, 0.72, 0.42), vec3(0.66, 0.86, 1.08), u_dark);
    vec3 ambTint = mix(vec3(0.36, 0.54, 0.82), vec3(0.11, 0.19, 0.32), u_dark);
    vec3 mtnCol = surf * (ambTint * 0.52 + sunTint * diff * 1.30);

    // Dreamy rolling sea of clouds filling the valleys below altitude y = 2.6
    float cloudBand = smoothstep(2.9, 1.4, hitPos.y);
    float cloudTex = fbm2(hitPos.xz * 0.24 + vec2(u_time * 0.09, -u_time * 0.05));
    vec3 cloudCol = mix(vec3(1.00, 0.93, 0.88), vec3(0.18, 0.28, 0.42), u_dark);
    mtnCol = mix(mtnCol, cloudCol, clamp(cloudBand * (0.58 + 0.52 * cloudTex), 0.0, 0.92));

    float fog = 1.0 - exp(-t * t * mix(0.00058, 0.00088, u_dark));
    col = mix(mtnCol, skyCol, clamp(fog, 0.0, 1.0));
  }

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 13.0) - 0.5) * 0.016;
  float alpha = clamp(mix(0.76, 0.92, u_dark), 0.0, 0.92);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;

/**
 * 8. ABYSSAL TRENCH (深渊神光 · 3D 体积水下丁达尔神光柱 + 荧光深海微尘 + 幽蓝海底山脊!)
 */
export const FRAG_3D_ABYSSAL_TRENCH = `
${GLSL_3D_COMMON}

void main() {
  vec2 uv = v_uv;
  vec2 p = aspectUv(uv);
  float t = u_time * (0.45 + u_energy * 0.22);
  vec2 ptr = (u_pointer - 0.5) * 0.14;

  float depthY = clamp(uv.y, 0.0, 1.0);
  vec3 dWater = mix(vec3(0.01, 0.04, 0.09), vec3(0.04, 0.26, 0.38), pow(depthY, 1.35));
  vec3 lWater = mix(vec3(0.36, 0.64, 0.82), vec3(0.76, 0.92, 0.98), pow(depthY, 1.25));
  vec3 col = mix(lWater, dWater, u_dark);

  // Volumetric 3D underwater Tyndall light shafts piercing from rippled surface above!
  vec2 sunApex = vec2(0.08 + ptr.x * 0.4, 0.92);
  vec2 rel = p - sunApex;
  float rayAng = atan(rel.x, -rel.y);
  float rayDist = length(rel);

  float shafts1 = fbm2(vec2(rayAng * 4.8 + sin(t * 0.4) * 0.35, t * 0.32));
  float shafts2 = fbm2(vec2(rayAng * 9.2 - t * 0.22, rayDist * 0.8 - t * 0.25));
  float godRays = pow(clamp(shafts1 * 0.65 + shafts2 * 0.5, 0.0, 1.0), 1.75)
    * exp(-rayDist * 0.95)
    * smoothstep(-0.15, 0.55, uv.y);

  // Vivid turquoise-cyan god rays in dark mode, luminous sunlit azure-white beams in light mode
  vec3 dShaft = vec3(0.24, 0.90, 0.98) * godRays * 0.98;
  vec3 lShaft = vec3(0.38, 0.72, 0.84) * godRays * 0.95;
  col += mix(lShaft, dShaft, u_dark);

  float surfaceShimmer = exp(-pow((1.0 - uv.y) * 9.0, 2.0)) * (0.6 + 0.4 * fbm2(vec2(p.x * 5.0 + t * 0.8, t * 0.5)));
  col += mix(vec3(0.18, 0.62, 0.84), vec3(0.68, 0.96, 1.0), u_dark) * surfaceShimmer * mix(0.42, 0.68, u_dark);

  float floorH = -0.36 + fbm2(vec2(p.x * 1.6 + u_time * 0.05, 1.4)) * 0.16;
  float floorMask = smoothstep(floorH + 0.02, floorH - 0.02, p.y);
  vec3 trenchCol = mix(vec3(0.26, 0.48, 0.62), vec3(0.015, 0.05, 0.09), u_dark);
  col = mix(col, trenchCol, floorMask * 0.84);

  for (int layer = 0; layer < 2; layer++) {
    float fl = float(layer);
    vec2 bUv = p * (7.5 + fl * 5.5) + vec2(sin(p.y * 2.5 + t + fl) * 0.28, -t * (0.45 + fl * 0.25));
    vec2 bId = floor(bUv);
    vec2 bGv = fract(bUv) - 0.5;
    vec2 bh = hash22(bId + fl * 13.0);
    if (bh.x > 0.78) {
      float bd = length(bGv - (bh - 0.5) * 0.65);
      float pulse = 0.5 + 0.5 * sin(t * 3.0 + bh.y * 40.0);
      vec3 dBio = bh.y > 0.5 ? vec3(0.22, 0.98, 0.86) : vec3(0.34, 0.78, 1.0);
      vec3 lBio = bh.y > 0.5 ? vec3(0.02, 0.56, 0.68) : vec3(0.08, 0.44, 0.78);
      col += mix(lBio, dBio, u_dark) * exp(-bd * 18.0) * pulse * mix(0.62, 0.88, u_dark);
    }
  }

  col = acesFilm(col);
  col += (ign(gl_FragCoord.xy + fract(u_time) * 15.0) - 0.5) * 0.016;
  float alpha = clamp(mix(0.72, 0.92, u_dark), 0.0, 0.92);
  gl_FragColor = vec4(col * alpha, alpha);
}
`;
