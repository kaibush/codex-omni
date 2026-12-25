/**
 * Curated Catalog of 59 Procedural Background Animation Modules
 * Includes 4 Cinema-Grade WebGL GLSL Shaders + 55 Canvas 2D scenes.
 * Usable on ANY theme (including Swiss Studio) or set to "theme-auto" / "none".
 */

export type ShaderAmbientSceneKind =
  | "shader-silk-mesh"
  | "shader-borealis-veil"
  | "shader-abyss-caustics"
  | "shader-cosmic-nebula";

export type ExtraAmbientSceneKind =
  // Minimal Craft
  | "pearl-bokeh"
  | "breathing-mesh"
  | "silk-caustics"
  | "zen-ripples"
  // Nature & Atmosphere
  | "forest-godrays"
  | "twilight-clouds"
  | "sunlit-abyss"
  | "bamboo-shadows"
  | "dandelion-drift"
  | "autumn-ginkgo"
  | "mist-lanterns"
  | "bioluminescent-tide"
  // Cosmic & Orbital
  | "event-horizon"
  | "saturn-rings"
  | "perseid-shower"
  | "celestial-astrolabe"
  | "constellation-web"
  | "eclipse-corona"
  | "nebula-bloom"
  | "lunar-orbits"
  // Optical & Geometry
  | "floating-prisms"
  | "magnetic-dots"
  | "voronoi-glass"
  | "orbit-rings"
  | "lissajous-silk"
  // Editorial & Art
  | "watercolor-bloom"
  | "gold-kintsugi"
  | "paper-origami"
  | "calligraphy-ribbons"
  // Cyber & Telemetry
  | "radar-sweep"
  | "circuit-pulses"
  | "holo-cubes";

export type BuiltinBaseSceneKind =
  | "optical-prism"
  | "monolith-aura"
  | "chrono-halo"
  | "aurora"
  | "liquid-prism"
  | "dock"
  | "sakura"
  | "snowfall"
  | "rain-glass"
  | "fireflies"
  | "ocean"
  | "cosmos"
  | "solar"
  | "warp-speed"
  | "kinetic-field"
  | "atelier-grid"
  | "ink-wash"
  | "kyoto-mist"
  | "obsidian-gold"
  | "cyber"
  | "neon-tokyo"
  | "vaporwave"
  | "matrix";

export type ActiveAmbientSceneId =
  | ShaderAmbientSceneKind
  | BuiltinBaseSceneKind
  | ExtraAmbientSceneKind;

export type AmbientSceneCategory =
  | "all"
  | "shader"
  | "cosmic"
  | "nature"
  | "minimal"
  | "optical"
  | "art"
  | "cyber";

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
  { id: "shader", label: "✦ 电影光影" },
  { id: "cosmic", label: "宇宙星象" },
  { id: "nature", label: "自然光影" },
  { id: "minimal", label: "极简微动" },
  { id: "optical", label: "几何光学" },
  { id: "art", label: "艺术笔触" },
  { id: "cyber", label: "未来秩序" }
];

export const AMBIENT_SCENE_CATALOG: AmbientSceneCatalogEntry[] = [
  // --- 0. 电影光影 · Cinema WebGL GLSL Shaders (4) ---
  {
    id: "shader-silk-mesh",
    name: "液态丝绸",
    enName: "Liquid Silk Mesh",
    category: "shader",
    vibe: "WebGL 像素级域翘曲流体丝绸，Apple / Stripe 级柔光折皱与胶片细颗粒",
    swatch: ["#1e3a5f", "#b89f86"],
    isShader: true
  },
  {
    id: "shader-borealis-veil",
    name: "极光织幕",
    enName: "Borealis Veil",
    category: "shader",
    vibe: "WebGL 三层体积大气极光幕帘，真实海拔光谱渐变与垂向磁场微纹",
    swatch: ["#14b8a6", "#6366f1"],
    isShader: true
  },
  {
    id: "shader-abyss-caustics",
    name: "光学焦散",
    enName: "Optical Caustics",
    category: "shader",
    vibe: "WebGL 水下折射光学焦散干涉场，自带微弱 RGB 色散与柔缓涌动",
    swatch: ["#0891b2", "#67e8f9"],
    isShader: true
  },
  {
    id: "shader-cosmic-nebula",
    name: "深空星雾",
    enName: "Cosmic Nebula",
    category: "shader",
    vibe: "WebGL 连续体积星际尘雾丝带、偏心引力星辉与极微远景星芒",
    swatch: ["#312e81", "#c28b59"],
    isShader: true
  },

  // --- 1. 宇宙星象 · Cosmic & Orbital (11) ---
  {
    id: "event-horizon",
    name: "视界吸积",
    enName: "Event Horizon",
    category: "cosmic",
    vibe: "静谧低饱和黑洞暗核与倾斜暖金引力透镜光弧，深空微尘环绕漂移",
    swatch: ["#f59e0b", "#38bdf8"],
    isNew: true
  },
  {
    id: "saturn-rings",
    name: "冰环星尘",
    enName: "Saturn Rings",
    category: "cosmic",
    vibe: "大尺度斜倾行星冰环只露一角留白，百颗冰晶微粒沿椭圆带静谧公转",
    swatch: ["#cbd5e1", "#fbbf24"],
    isNew: true
  },
  {
    id: "perseid-shower",
    name: "英仙流星雨",
    enName: "Perseid Shower",
    category: "cosmic",
    vibe: "极淡斜银河云带与繁星呼吸闪烁，偶发柔光长尾流星静静划过天际",
    swatch: ["#6366f1", "#38bdf8"],
    isNew: true
  },
  {
    id: "celestial-astrolabe",
    name: "天球星仪",
    enName: "Celestial Astrolabe",
    category: "cosmic",
    vibe: "极简黄道星图弧线、星宿坐标点与缓慢盈亏的微光月相，秩序优雅",
    swatch: ["#94a3b8", "#f59e0b"],
    isNew: true
  },
  {
    id: "constellation-web",
    name: "星宿连线",
    enName: "Constellation Web",
    category: "cosmic",
    vibe: "星点漫游，近邻与指针附近浮现极细银丝",
    swatch: ["#818cf8", "#38bdf8"],
    isNew: true
  },
  {
    id: "eclipse-corona",
    name: "日蚀光冕",
    enName: "Eclipse Corona",
    category: "cosmic",
    vibe: "克制环蚀日冕光环，思考态微光脉动",
    swatch: ["#f97316", "#facc15"],
    isNew: true
  },
  {
    id: "nebula-bloom",
    name: "星云轻绽",
    enName: "Nebula Bloom",
    category: "cosmic",
    vibe: "三层低饱和星云云团缓慢旋绕呼吸",
    swatch: ["#a855f7", "#38bdf8"],
    isNew: true
  },
  {
    id: "lunar-orbits",
    name: "月相轨道",
    enName: "Lunar Orbits",
    category: "cosmic",
    vibe: "极简椭圆行星细轨与微光卫星平稳公转",
    swatch: ["#94a3b8", "#e2e8f0"],
    isNew: true
  },
  {
    id: "cosmos",
    name: "深空流星",
    enName: "Cosmos Meteors",
    category: "cosmic",
    vibe: "繁星闪烁与偶发流星划过夜空",
    swatch: ["#6366f1", "#c084fc"]
  },
  {
    id: "solar",
    name: "日冕微尘",
    enName: "Solar Dust",
    category: "cosmic",
    vibe: "温暖日照微尘粒子缓缓升腾",
    swatch: ["#f59e0b", "#fb7185"]
  },
  {
    id: "warp-speed",
    name: "超光速星轨",
    enName: "Warp Starfield",
    category: "cosmic",
    vibe: "径向深空星线跃迁推进感",
    swatch: ["#38bdf8", "#a855f7"]
  },

  // --- 2. 自然光影 · Nature & Atmosphere (14) ---
  {
    id: "forest-godrays",
    name: "林隙晨光",
    enName: "Forest Godrays",
    category: "nature",
    vibe: "斜倾柔和丁达尔体积光柱缓缓呼吸摇曳，金色微尘在光束中轻舞",
    swatch: ["#fbbf24", "#34d399"],
    isNew: true
  },
  {
    id: "twilight-clouds",
    name: "暮色云海",
    enName: "Twilight Clouds",
    category: "nature",
    vibe: "低饱和暖橘、玫瑰紫与暮蓝软云层极缓平流，如高空舷窗外的宁静晚霞",
    swatch: ["#fb923c", "#818cf8"],
    isNew: true
  },
  {
    id: "sunlit-abyss",
    name: "浅海光幕",
    enName: "Sunlit Abyss",
    category: "nature",
    vibe: "水面折射的摇曳青蓝体积光幕与极稀疏慢升微气泡，静谧通透",
    swatch: ["#06b6d4", "#38bdf8"],
    isNew: true
  },
  {
    id: "bamboo-shadows",
    name: "窗畔竹影",
    enName: "Bamboo Shadows",
    category: "nature",
    vibe: "极柔和失焦的窗边竹叶光影随微风轻晃，东方极简书房静雅氛围",
    swatch: ["#0f766e", "#94a3b8"],
    isNew: true
  },
  {
    id: "dandelion-drift",
    name: "蒲公英絮",
    enName: "Dandelion Drift",
    category: "nature",
    vibe: "轻盈绒羽随风斜飘，光标拂过温柔散开",
    swatch: ["#a3e635", "#fef3c7"],
    isNew: true
  },
  {
    id: "autumn-ginkgo",
    name: "银杏浮叶",
    enName: "Autumn Ginkgo",
    category: "nature",
    vibe: "温润金色扇形小叶舒缓旋落",
    swatch: ["#f59e0b", "#fde68a"],
    isNew: true
  },
  {
    id: "mist-lanterns",
    name: "雾中暖灯",
    enName: "Mist Lanterns",
    category: "nature",
    vibe: "柔和暖琥珀浮灯冉冉升起，安静治愈",
    swatch: ["#fb923c", "#fde047"],
    isNew: true
  },
  {
    id: "bioluminescent-tide",
    name: "荧光潮汐",
    enName: "Bioluminescent Tide",
    category: "nature",
    vibe: "青蓝生物微光群随深海暗流起伏",
    swatch: ["#06b6d4", "#2dd4bf"],
    isNew: true
  },
  {
    id: "aurora",
    name: "北极极光",
    enName: "Polar Aurora",
    category: "nature",
    vibe: "柔滑流光丝带在天际缓缓舒展",
    swatch: ["#34d399", "#60a5fa"]
  },
  {
    id: "sakura",
    name: "落樱轻舞",
    enName: "Sakura Drift",
    category: "nature",
    vibe: "淡粉花瓣随风摇曳飘落",
    swatch: ["#f472b6", "#fbcfe8"]
  },
  {
    id: "snowfall",
    name: "初雪微落",
    enName: "Soft Snowfall",
    category: "nature",
    vibe: "静谧细雪轻柔降落，清爽无噪点",
    swatch: ["#93c5fd", "#f1f5f9"]
  },
  {
    id: "rain-glass",
    name: "雨窗微滴",
    enName: "Rain Glass",
    category: "nature",
    vibe: "微雨轻划窗面，适合深夜专注编程",
    swatch: ["#64748b", "#94a3b8"]
  },
  {
    id: "fireflies",
    name: "林间萤火",
    enName: "Forest Fireflies",
    category: "nature",
    vibe: "暖翠微光萤虫在林影间明灭游弋",
    swatch: ["#4ade80", "#fde047"]
  },
  {
    id: "ocean",
    name: "深海浮光",
    enName: "Deep Ocean",
    category: "nature",
    vibe: "蔚蓝水下浮游光点轻柔上浮",
    swatch: ["#0284c7", "#38bdf8"]
  },

  // --- 3. 极简微动 · Minimal Craft (7) ---
  {
    id: "pearl-bokeh",
    name: "珍珠散景",
    enName: "Pearl Bokeh",
    category: "minimal",
    vibe: "柔焦珍珠大光斑缓慢呼吸，阅读极度护眼",
    swatch: ["#94a3b8", "#e0f2fe"],
    isNew: true
  },
  {
    id: "breathing-mesh",
    name: "流态色网",
    enName: "Breathing Mesh",
    category: "minimal",
    vibe: "多节点有机渐变云膜，随思考轻缓流动",
    swatch: ["#60a5fa", "#c084fc"],
    isNew: true
  },
  {
    id: "silk-caustics",
    name: "浅水焦散",
    enName: "Silk Caustics",
    category: "minimal",
    vibe: "淡雅阳光穿透浅水的轻柔折射波光",
    swatch: ["#38bdf8", "#bae6fd"],
    isNew: true
  },
  {
    id: "zen-ripples",
    name: "禅意水纹",
    enName: "Zen Ripples",
    category: "minimal",
    vibe: "缓慢扩散的极细同心水涟漪",
    swatch: ["#64748b", "#cbd5e1"],
    isNew: true
  },
  {
    id: "optical-prism",
    name: "棱镜柔云",
    enName: "Optical Prism",
    category: "minimal",
    vibe: "体积光感双棱镜色云，AI 响应提亮",
    swatch: ["#0284c7", "#818cf8"]
  },
  {
    id: "monolith-aura",
    name: "单焦点光晕",
    enName: "Monolith Aura",
    category: "minimal",
    vibe: "居中克制呼吸光环与朱砂微脉冲",
    swatch: ["#d94826", "#f4f4f5"]
  },
  {
    id: "chrono-halo",
    name: "时仪呼吸环",
    enName: "Chrono Halo",
    category: "minimal",
    vibe: "球球式星环呼吸表盘与低干扰氛围光",
    swatch: ["#334155", "#67e8f9"]
  },

  // --- 4. 几何光学 · Optical & Geometry (8) ---
  {
    id: "floating-prisms",
    name: "悬浮晶棱",
    enName: "Floating Prisms",
    category: "optical",
    vibe: "半透玻璃多面体微旋，折射细腻高光边",
    swatch: ["#38bdf8", "#a78bfa"],
    isNew: true
  },
  {
    id: "magnetic-dots",
    name: "磁感点阵",
    enName: "Magnetic Dots",
    category: "optical",
    vibe: "克制圆点阵列随光标与 AI 能量泛起柔和波峰",
    swatch: ["#475569", "#38bdf8"],
    isNew: true
  },
  {
    id: "voronoi-glass",
    name: "晶格琉璃",
    enName: "Voronoi Glass",
    category: "optical",
    vibe: "低对比度几何多边形晶面缓慢明暗呼吸",
    swatch: ["#2dd4bf", "#818cf8"],
    isNew: true
  },
  {
    id: "orbit-rings",
    name: "同心星环",
    enName: "Orbit Rings",
    category: "optical",
    vibe: "多组偏心细环以黄金角速度平稳旋转",
    swatch: ["#64748b", "#0ea5e9"],
    isNew: true
  },
  {
    id: "lissajous-silk",
    name: "利萨如光丝",
    enName: "Lissajous Silk",
    category: "optical",
    vibe: "数学谐振曲线勾勒极细发光轨迹",
    swatch: ["#6366f1", "#ec4899"],
    isNew: true
  },
  {
    id: "liquid-prism",
    name: "液态棱镜",
    enName: "Liquid Prism",
    category: "optical",
    vibe: "虹彩丝带折射流动",
    swatch: ["#ec4899", "#38bdf8"]
  },
  {
    id: "kinetic-field",
    name: "磁感矢量场",
    enName: "Kinetic Field",
    category: "optical",
    vibe: "随光标偏转的光学矢量短针",
    swatch: ["#0284c7", "#94a3b8"]
  },
  {
    id: "atelier-grid",
    name: "精工准星网",
    enName: "Atelier Grid",
    category: "optical",
    vibe: "精密工程坐标刻度与微光扫描点",
    swatch: ["#3b82f6", "#64748b"]
  },

  // --- 5. 艺术笔触 · Editorial & Art (6) ---
  {
    id: "watercolor-bloom",
    name: "水彩轻晕",
    enName: "Watercolor Bloom",
    category: "art",
    vibe: "柔和宣纸水彩色块缓慢绽开交融",
    swatch: ["#f472b6", "#93c5fd"],
    isNew: true
  },
  {
    id: "gold-kintsugi",
    name: "金缮微纹",
    enName: "Gold Kintsugi",
    category: "art",
    vibe: "墨玉/素宣底上极细流动金脉微光流转",
    swatch: ["#d97706", "#fde68a"],
    isNew: true
  },
  {
    id: "paper-origami",
    name: "折纸轻影",
    enName: "Paper Origami",
    category: "art",
    vibe: "半透柔和几何纸片如风铃般轻盈漂移",
    swatch: ["#fb7185", "#cbd5e1"],
    isNew: true
  },
  {
    id: "calligraphy-ribbons",
    name: "飞白墨带",
    enName: "Calligraphy Ribbons",
    category: "art",
    vibe: "优雅弧线水墨笔触缓慢流淌",
    swatch: ["#334155", "#94a3b8"],
    isNew: true
  },
  {
    id: "ink-wash",
    name: "水墨晕染",
    enName: "Ink Wash",
    category: "art",
    vibe: "东方山水淡墨云气舒缓弥散",
    swatch: ["#475569", "#cbd5e1"]
  },
  {
    id: "kyoto-mist",
    name: "京都素雾",
    enName: "Kyoto Mist",
    category: "art",
    vibe: "青松冷雾与纸面微粒的静雅画境",
    swatch: ["#0f766e", "#d6d3d1"]
  },

  // --- 6. 未来秩序 · Cyber & Telemetry (9) ---
  {
    id: "radar-sweep",
    name: "声呐轻扫",
    enName: "Radar Sweep",
    category: "cyber",
    vibe: "极低对比度雷达微光扇面与回波光点",
    swatch: ["#10b981", "#34d399"],
    isNew: true
  },
  {
    id: "circuit-pulses",
    name: "电路光脉",
    enName: "Circuit Pulses",
    category: "cyber",
    vibe: "45° 精微印制电路走线上偶尔滑过微光信号",
    swatch: ["#0ea5e9", "#22d3ee"],
    isNew: true
  },
  {
    id: "holo-cubes",
    name: "全息晶块",
    enName: "Holo Cubes",
    category: "cyber",
    vibe: "等轴测半透微光立方体轻盈呼吸起伏",
    swatch: ["#8b5cf6", "#38bdf8"],
    isNew: true
  },
  {
    id: "obsidian-gold",
    name: "黑金微粒",
    enName: "Obsidian Gold",
    category: "cyber",
    vibe: "细腻流金微粒缓慢浮沉，奢华克制",
    swatch: ["#d97706", "#facc15"]
  },
  {
    id: "cyber",
    name: "赛博微雨",
    enName: "Cyber Rain",
    category: "cyber",
    vibe: "冷青光雨垂落，工程感十足",
    swatch: ["#06b6d4", "#0284c7"]
  },
  {
    id: "neon-tokyo",
    name: "霓虹夜雨",
    enName: "Neon Tokyo",
    category: "cyber",
    vibe: "粉青双色霓虹细雨氛围",
    swatch: ["#ec4899", "#06b6d4"]
  },
  {
    id: "vaporwave",
    name: "复古落日",
    enName: "Vaporwave Sun",
    category: "cyber",
    vibe: "经典 80 年代复古合成波光晕",
    swatch: ["#f43f5e", "#a855f7"]
  },
  {
    id: "matrix",
    name: "数字代码雨",
    enName: "Matrix Rain",
    category: "cyber",
    vibe: "经典绿光字符瀑布流",
    swatch: ["#10b981", "#22c55e"]
  },
  {
    id: "dock",
    name: "暮光流丝",
    enName: "Twilight Ribbons",
    category: "cyber",
    vibe: "柔滑紫蓝渐变光带",
    swatch: ["#818cf8", "#ec4899"]
  }
];

export const ACTIVE_AMBIENT_SCENE_IDS = new Set<string>(
  AMBIENT_SCENE_CATALOG.map((entry) => entry.id)
);

export const SHADER_AMBIENT_SCENE_IDS = new Set<string>(
  AMBIENT_SCENE_CATALOG.filter((entry) => entry.isShader).map((entry) => entry.id)
);

export const EXTRA_AMBIENT_SCENE_IDS = new Set<string>(
  AMBIENT_SCENE_CATALOG.filter((entry) => entry.isNew && !entry.isShader).map((entry) => entry.id)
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
