/**
 * Curated Catalog of 26 Cinema-Grade Ambient Background Modules + Open Plugin Shader Registry
 * - 23 Built-in WebGL GLSL Pixel Shaders (8 true-3D raymarched sci-fi & nature worlds +
 *   15 cinema atmospheric/cosmic/fluid shaders with analog film grain and 0-GPU static fallback)
 * - 3 Minimal / Precision Modules (Chrono Halo, Atelier Grid, Matrix Rain)
 * - Open External Plugin Registry: third-party `.omni-theme.json` plugins can ship
 *   arbitrary GPU-sandboxed GLSL fragment shaders (`customShaders`) and hot-load immediately
 *   on import with zero code edits or rebuilds.
 */

export type ShaderAmbientSceneKind =
  | "shader-silk-mesh"
  | "shader-borealis-veil"
  | "shader-abyss-caustics"
  | "shader-cosmic-nebula"
  | "shader-sunset-clouds"
  | "shader-molten-gold"
  | "shader-rain-bokeh"
  | "shader-darkroom-aura"
  | "shader-ink-mist"
  | "shader-event-horizon"
  | "shader-solar-corona"
  | "shader-chromatic-prism"
  | "shader-glacier-recon"
  | "shader-window-rain"
  | "shader-alpine-snow"
  | "shader-autumn-drift"
  | "shader-hellfire-rider"
  | "shader-cyber-megacity"
  | "shader-quantum-wormhole"
  | "shader-tron-horizon"
  | "shader-golden-ocean"
  | "shader-alpine-cathedral"
  | "shader-abyssal-trench";

export type BuiltinBaseSceneKind = "chrono-halo" | "atelier-grid" | "matrix";

export type ActiveAmbientSceneId = ShaderAmbientSceneKind | BuiltinBaseSceneKind;

export type AmbientSceneCategory = "all" | "scifi" | "nature" | "cosmic" | "studio" | "minimal";

export type AmbientSceneCatalogEntry = {
  id: ActiveAmbientSceneId;
  name: string;
  enName: string;
  category: Exclude<AmbientSceneCategory, "all">;
  vibe: string;
  swatch: [string, string];
  isNew?: boolean | undefined;
  isShader?: boolean | undefined;
  is3D?: boolean | undefined;
  isPlugin?: boolean | undefined;
};

export const AMBIENT_SCENE_CATEGORIES: Array<{ id: AmbientSceneCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "scifi", label: "科幻视效" },
  { id: "nature", label: "自然光影" },
  { id: "cosmic", label: "宇宙深空" },
  { id: "studio", label: "质感流体" },
  { id: "minimal", label: "极简秩序" }
];

export const AMBIENT_SCENE_CATALOG: AmbientSceneCatalogEntry[] = [
  // --- 1. 科幻视效 · True-3D Cinema Sci-Fi VFX (5 Raymarched WebGL GLSL) ---
  {
    id: "shader-glacier-recon",
    name: "冰原行者 · 3D",
    enName: "Glacier Recon 3D",
    category: "scifi",
    vibe: "真 3D 追尾视角晶簇冰川峡谷、6 轮装甲探测车前行与 3D 球面体积极光雷达扫描波",
    swatch: ["#0ea5e9", "#2dd4bf"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-hellfire-rider",
    name: "恶灵骑士",
    enName: "Hellfire Rider 3D",
    category: "scifi",
    vibe: "电影级 3D 灼黑骸骨、狂暴卷腾黑体体积地狱烈焰、熔融铁链与漫天火星",
    swatch: ["#ea580c", "#facc15"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-cyber-megacity",
    name: "赛博巨构 · 2049",
    enName: "Cyber Megacity 3D",
    category: "scifi",
    vibe: "银翼杀手风 3D 摩天大楼峡谷、体积探照光束与赛博霓虹飞车光轨",
    swatch: ["#ec4899", "#06b6d4"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-quantum-wormhole",
    name: "曲率虫洞",
    enName: "Quantum Wormhole 3D",
    category: "scifi",
    vibe: "星际穿越风 3D 弯曲相对论时空隧道与高能光丝流场",
    swatch: ["#6366f1", "#f59e0b"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-tron-horizon",
    name: "创界地平线",
    enName: "Tron Horizon 3D",
    category: "scifi",
    vibe: "创战纪风 3D 镜面光格大地、悬浮晶体巨碑与实时地面倒影",
    swatch: ["#06b6d4", "#f97316"],
    isShader: true,
    is3D: true,
    isNew: true
  },

  // --- 2. 自然光影 · Cinema 3D & Atmospheric Nature (11 WebGL GLSL) ---
  {
    id: "shader-golden-ocean",
    name: "落日沧海",
    enName: "Golden Ocean 3D",
    category: "nature",
    vibe: "Seascape 级 3D 多重物理海浪法线、菲涅尔天空反射与碎金落日光路",
    swatch: ["#f59e0b", "#0284c7"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-alpine-cathedral",
    name: "圣山云海",
    enName: "Alpine Cathedral 3D",
    category: "nature",
    vibe: "3D 高空航拍喜马拉雅雪山尖峰刺破翻涌云海（浅色日照金山 / 深色月照银峰）",
    swatch: ["#fb923c", "#38bdf8"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-abyssal-trench",
    name: "深渊神光",
    enName: "Abyssal Trench 3D",
    category: "nature",
    vibe: "3D 体积水下丁达尔神光柱穿透深海海沟与幽蓝荧光浮游微尘",
    swatch: ["#0891b2", "#2dd4bf"],
    isShader: true,
    is3D: true,
    isNew: true
  },
  {
    id: "shader-window-rain",
    name: "窗雨微澜",
    enName: "Window Rain",
    category: "nature",
    vibe: "新海诚风玻璃窗雨滴真实折射与水痕滑落，映出窗外朦胧暖琥珀与青蓝散景",
    swatch: ["#38bdf8", "#f59e0b"],
    isShader: true
  },
  {
    id: "shader-alpine-snow",
    name: "静夜初雪",
    enName: "Alpine Snowfall",
    category: "nature",
    vibe: "四层电影景深飘雪：前景虚焦大雪斑与中远景细雪随山风轻缓飞舞",
    swatch: ["#93c5fd", "#e2e8f0"],
    isShader: true
  },
  {
    id: "shader-autumn-drift",
    name: "疏林落叶",
    enName: "Autumn Drift",
    category: "nature",
    vibe: "京都暮色逆光林影与 3D 翻滚景深红枫银杏叶随风舒缓飘落",
    swatch: ["#f59e0b", "#ef4444"],
    isShader: true
  },
  {
    id: "shader-borealis-veil",
    name: "极光织幕",
    enName: "Borealis Veil",
    category: "nature",
    vibe: "三层体积大气极光幕帘，真实海拔光谱渐变与垂向磁场微纹",
    swatch: ["#14b8a6", "#6366f1"],
    isShader: true
  },
  {
    id: "shader-abyss-caustics",
    name: "光学焦散",
    enName: "Optical Caustics",
    category: "nature",
    vibe: "双层 Voronoi 水下折射光学焦散网，自带微弱 RGB 棱镜色散",
    swatch: ["#0891b2", "#67e8f9"],
    isShader: true
  },
  {
    id: "shader-sunset-clouds",
    name: "暖光暮云",
    enName: "Sunset Clouds",
    category: "nature",
    vibe: "高空舷窗外被低斜夕阳镶边的柔雾云海，暖杏与暮紫舒缓平流",
    swatch: ["#fb923c", "#818cf8"],
    isShader: true
  },
  {
    id: "shader-ink-mist",
    name: "墨韵流雾",
    enName: "Ink Mist",
    category: "nature",
    vibe: "宋画三叠远山墨韵与流动谷雾，配宣纸微颗粒质感",
    swatch: ["#0f766e", "#94a3b8"],
    isShader: true
  },
  {
    id: "shader-rain-bokeh",
    name: "雨夜散景",
    enName: "Rain Bokeh",
    category: "nature",
    vibe: "电影镜头浅景深散景光斑，暖琥珀与青蓝柔焦缓慢呼吸",
    swatch: ["#f59e0b", "#38bdf8"],
    isShader: true
  },

  // --- 2. 宇宙深空 · Cosmic & Relativistic (3 WebGL GLSL) ---
  {
    id: "shader-cosmic-nebula",
    name: "深空星雾",
    enName: "Cosmic Nebula",
    category: "cosmic",
    vibe: "斜贯屏幕的猎户座/银河云气带与极微远景星芒，留白克制",
    swatch: ["#312e81", "#a855f7"],
    isShader: true
  },
  {
    id: "shader-event-horizon",
    name: "视界光环",
    enName: "Event Horizon",
    category: "cosmic",
    vibe: "引力透镜弯曲的爱因斯坦光环与多普勒琥珀吸积盘，深空史诗感",
    swatch: ["#f59e0b", "#1e3a8a"],
    isShader: true
  },
  {
    id: "shader-solar-corona",
    name: "日冕曜辉",
    enName: "Solar Corona",
    category: "cosmic",
    vibe: "屏幕右上角半掩日蚀边缘，径向流动的炽金日冕等离子光流",
    swatch: ["#ea580c", "#fde047"],
    isShader: true
  },

  // --- 3. 质感流体 · Studio Material & Optics (4 WebGL GLSL) ---
  {
    id: "shader-silk-mesh",
    name: "液态丝绸",
    enName: "Liquid Silk Mesh",
    category: "studio",
    vibe: "大尺度 3D 法线光照缎面绸带，Apple / Stripe 级柔滑折光与胶片颗粒",
    swatch: ["#1e3a5f", "#b89f86"],
    isShader: true
  },
  {
    id: "shader-chromatic-prism",
    name: "棱镜色散",
    enName: "Chromatic Prism",
    category: "studio",
    vibe: "光学玻璃折射光带，青蓝、鸢尾紫与暖玫金清晰光谱色散",
    swatch: ["#06b6d4", "#ec4899"],
    isShader: true
  },
  {
    id: "shader-molten-gold",
    name: "熔金流体",
    enName: "Molten Gold",
    category: "studio",
    vibe: "深色为曜石熔金缎面、浅色为暖玉大理石金脉，奢华克制",
    swatch: ["#d97706", "#fde68a"],
    isShader: true
  },
  {
    id: "shader-darkroom-aura",
    name: "暗房呼吸光",
    enName: "Darkroom Aura",
    category: "studio",
    vibe: "Linear / Leica 暗房极简双主光与电影级水平变形镜头微光",
    swatch: ["#3b82f6", "#e11d48"],
    isShader: true
  },

  // --- 4. 极简秩序 · Minimal Precision (3) ---
  {
    id: "chrono-halo",
    name: "时仪呼吸环",
    enName: "Chrono Halo",
    category: "minimal",
    vibe: "极简星环呼吸表盘与低干扰氛围光",
    swatch: ["#334155", "#67e8f9"]
  },
  {
    id: "atelier-grid",
    name: "精工准星网",
    enName: "Atelier Grid",
    category: "minimal",
    vibe: "精密工程坐标刻度与微光扫描点",
    swatch: ["#3b82f6", "#64748b"]
  },
  {
    id: "matrix",
    name: "数字代码雨",
    enName: "Matrix Rain",
    category: "minimal",
    vibe: "经典绿光等宽字符瀑布流",
    swatch: ["#10b981", "#22c55e"]
  }
];

export const ACTIVE_AMBIENT_SCENE_IDS = new Set<string>(
  AMBIENT_SCENE_CATALOG.map((entry) => entry.id)
);

export const SHADER_AMBIENT_SCENE_IDS = new Set<string>(
  AMBIENT_SCENE_CATALOG.filter((entry) => entry.isShader).map((entry) => entry.id)
);

export type CustomAmbientSceneFrameState = {
  width: number;
  height: number;
  sec: number;
  frame: number;
  isDark: boolean;
  energy: number;
  pointer: { x: number; y: number; active: boolean };
};

export type CustomAmbientSceneRenderer = (
  ctx: CanvasRenderingContext2D,
  state: CustomAmbientSceneFrameState
) => void;

export type CustomAmbientSceneDefinition = Omit<AmbientSceneCatalogEntry, "id"> & {
  id: string;
  render: CustomAmbientSceneRenderer;
};

export type CustomWebGLShaderFallbackBlob = {
  x: number;
  y: number;
  r: number;
  dark: string;
  light: string;
};

/**
 * Declarative GPU-sandboxed WebGL GLSL Fragment Shader packaged inside an external
 * `.omni-theme.json` plugin manifest — works immediately on import with zero code edits.
 */
export type CustomWebGLShaderDefinition = {
  id: string;
  name: string;
  enName?: string | undefined;
  category?: Exclude<AmbientSceneCategory, "all"> | undefined;
  vibe?: string | undefined;
  swatch?: [string, string] | undefined;
  /** True for 3D raymarched scenes so the engine applies the power-saving 3D resolution governor. */
  is3D?: boolean | undefined;
  /** When true (default), auto-prepends the Codex Omni GLSL common library & uniform declarations. */
  includeCommon?: boolean | undefined;
  /** Pure GLSL ES 1.0 fragment shader source (must define `void main()`). */
  fragmentShader: string;
  posters?: { light: string; dark: string } | undefined;
  /** Optional static fallback blobs for 0-GPU / eco / software-rendered browsers. */
  fallbackBlobs?: CustomWebGLShaderFallbackBlob[] | undefined;
};

const customAmbientScenes = new Map<string, CustomAmbientSceneDefinition>();
const customWebGLShaders = new Map<string, CustomWebGLShaderDefinition>();
const customShaderListeners = new Set<() => void>();

function notifyCustomWebGLShaderChange(): void {
  for (const listener of customShaderListeners) {
    try {
      listener();
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeCustomWebGLShaders(listener: () => void): () => void {
  customShaderListeners.add(listener);
  return () => {
    customShaderListeners.delete(listener);
  };
}

/**
 * Register a declarative GPU-sandboxed WebGL GLSL fragment shader at runtime
 * (used by imported external JSON theme plugins so third-party authors can ship
 * arbitrary 2D/3D cinema shaders outside Codex Omni and hot-load on import).
 */
export function registerCustomWebGLShader(def: CustomWebGLShaderDefinition): () => void {
  const id = def.id.trim().toLowerCase();
  if (!id || id === "none" || id === "theme-auto") return () => {};
  if (AMBIENT_SCENE_CATALOG.some((s) => s.id === id)) return () => {};
  const registered = { ...def, id };
  customWebGLShaders.set(id, registered);
  ACTIVE_AMBIENT_SCENE_IDS.add(id);
  SHADER_AMBIENT_SCENE_IDS.add(id);
  notifyCustomWebGLShaderChange();
  return () => { if (customWebGLShaders.get(id) === registered) unregisterCustomWebGLShader(id); };
}

export function unregisterCustomWebGLShader(id: string): void {
  const normalized = id.trim().toLowerCase();
  if (!customWebGLShaders.has(normalized)) return;
  customWebGLShaders.delete(normalized);
  if (!AMBIENT_SCENE_CATALOG.some((s) => s.id === normalized) && !customAmbientScenes.has(normalized)) {
    ACTIVE_AMBIENT_SCENE_IDS.delete(normalized);
    SHADER_AMBIENT_SCENE_IDS.delete(normalized);
  }
  notifyCustomWebGLShaderChange();
}

export function getCustomWebGLShader(id: string): CustomWebGLShaderDefinition | undefined {
  return customWebGLShaders.get(id.trim().toLowerCase());
}

export function listCustomWebGLShaders(): CustomWebGLShaderDefinition[] {
  return Array.from(customWebGLShaders.values());
}

/**
 * Third-party Theme Engine Code Plugin SDK hook:
 * Register a custom 60fps Canvas ambient conversation background animation module.
 * Automatically appears in the Theme Engine "主对话背景动画设计模块" picker and works on any theme.
 */
export function registerCustomAmbientScene(def: CustomAmbientSceneDefinition): () => void {
  const id = def.id.trim().toLowerCase();
  if (!id || id === "none" || id === "theme-auto") return () => {};
  customAmbientScenes.set(id, { ...def, id });
  ACTIVE_AMBIENT_SCENE_IDS.add(id);
  return () => {
    customAmbientScenes.delete(id);
    if (!AMBIENT_SCENE_CATALOG.some((s) => s.id === id) && !customWebGLShaders.has(id)) {
      ACTIVE_AMBIENT_SCENE_IDS.delete(id);
    }
  };
}

export function getCustomAmbientSceneRenderer(
  id: string
): CustomAmbientSceneRenderer | undefined {
  return customAmbientScenes.get(id)?.render;
}

export function getAllAmbientScenes(): AmbientSceneCatalogEntry[] {
  if (customAmbientScenes.size === 0 && customWebGLShaders.size === 0) {
    return AMBIENT_SCENE_CATALOG;
  }
  const extras: AmbientSceneCatalogEntry[] = [];
  for (const def of customWebGLShaders.values()) {
    extras.push({
      id: def.id as ActiveAmbientSceneId,
      name: def.name,
      enName: def.enName || def.name,
      category: def.category ?? "scifi",
      vibe: def.vibe || "由外部主题插件热加载的自定义 WebGL GLSL 着色器",
      swatch: def.swatch ?? ["#38bdf8", "#a855f7"],
      isNew: true,
      isShader: true,
      is3D: def.is3D ?? false,
      isPlugin: true
    });
  }
  for (const def of customAmbientScenes.values()) {
    extras.push({
      id: def.id as ActiveAmbientSceneId,
      name: def.name,
      enName: def.enName,
      category: def.category,
      vibe: def.vibe,
      swatch: def.swatch,
      isNew: def.isNew ?? true,
      isPlugin: true
    });
  }
  return [...extras, ...AMBIENT_SCENE_CATALOG];
}

export function getAmbientSceneEntry(
  id: string | undefined
): AmbientSceneCatalogEntry | undefined {
  if (!id) return undefined;
  return getAllAmbientScenes().find((entry) => entry.id === id);
}
