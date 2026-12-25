/**
 * Curated Catalog of 15 Cinema-Grade Ambient Background Modules
 * - 12 WebGL GLSL Pixel Shaders (60fps GPU-accelerated with analog film grain
 *   and automatic 0-GPU static atmospheric fallback)
 * - 3 Minimal / Precision Modules (Chrono Halo, Atelier Grid, Matrix Rain)
 *
 * Usable on ANY theme (including Swiss Studio) or set to "theme-auto" / "none".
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
  | "shader-autumn-drift";

export type BuiltinBaseSceneKind = "chrono-halo" | "atelier-grid" | "matrix";

export type ActiveAmbientSceneId = ShaderAmbientSceneKind | BuiltinBaseSceneKind;

export type AmbientSceneCategory = "all" | "cosmic" | "nature" | "studio" | "minimal";

export type AmbientSceneCatalogEntry = {
  id: ActiveAmbientSceneId;
  name: string;
  enName: string;
  category: Exclude<AmbientSceneCategory, "all">;
  vibe: string;
  swatch: [string, string];
  isNew?: boolean | undefined;
  isShader?: boolean | undefined;
};

export const AMBIENT_SCENE_CATEGORIES: Array<{ id: AmbientSceneCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "nature", label: "自然光影" },
  { id: "cosmic", label: "宇宙深空" },
  { id: "studio", label: "质感流体" },
  { id: "minimal", label: "极简秩序" }
];

export const AMBIENT_SCENE_CATALOG: AmbientSceneCatalogEntry[] = [
  // --- 1. 自然光影 · Nature & Atmosphere (9 WebGL GLSL) ---
  {
    id: "shader-glacier-recon",
    name: "冰原行者",
    enName: "Glacier Recon",
    category: "nature",
    vibe: "梦幻极地晶簇冰山、巨型冰环行星与机械探测车沿冰原前行并发射体积极光雷达扫描波",
    swatch: ["#0ea5e9", "#2dd4bf"],
    isShader: true,
    isNew: true
  },
  {
    id: "shader-window-rain",
    name: "窗雨微澜",
    enName: "Window Rain",
    category: "nature",
    vibe: "新海诚风玻璃窗雨滴真实折射与水痕滑落，映出窗外朦胧暖琥珀与青蓝散景",
    swatch: ["#38bdf8", "#f59e0b"],
    isShader: true,
    isNew: true
  },
  {
    id: "shader-alpine-snow",
    name: "静夜初雪",
    enName: "Alpine Snowfall",
    category: "nature",
    vibe: "四层电影景深飘雪：前景虚焦大雪斑与中远景细雪随山风轻缓飞舞",
    swatch: ["#93c5fd", "#e2e8f0"],
    isShader: true,
    isNew: true
  },
  {
    id: "shader-autumn-drift",
    name: "疏林落叶",
    enName: "Autumn Drift",
    category: "nature",
    vibe: "京都暮色逆光林影与 3D 翻滚景深红枫银杏叶随风舒缓飘落",
    swatch: ["#f59e0b", "#ef4444"],
    isShader: true,
    isNew: true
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

const customAmbientScenes = new Map<string, CustomAmbientSceneDefinition>();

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
    if (!AMBIENT_SCENE_CATALOG.some((s) => s.id === id)) {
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
  if (customAmbientScenes.size === 0) return AMBIENT_SCENE_CATALOG;
  const extras: AmbientSceneCatalogEntry[] = [];
  for (const def of customAmbientScenes.values()) {
    extras.push({
      id: def.id as ActiveAmbientSceneId,
      name: def.name,
      enName: def.enName,
      category: def.category,
      vibe: def.vibe,
      swatch: def.swatch,
      isNew: def.isNew ?? true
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
