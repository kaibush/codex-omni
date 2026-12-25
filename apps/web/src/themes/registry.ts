import { flushSync } from "react-dom";
import type {
  ActiveAmbientSceneId,
  CustomWebGLShaderDefinition
} from "./ambient-scenes-catalog";
import type { ThemePluginLayoutDefaults } from "./layout-config";

export type BuiltinUiThemeId =
  | "studio"
  | "dock"
  | "topbar"
  | "bento"
  | "aurora"
  | "cyber"
  | "zen"
  | "brutalist"
  | "clay"
  | "vaporwave"
  | "crt-amber"
  | "obsidian-gold"
  | "neon-tokyo"
  | "cosmos"
  | "liquid-prism"
  | "matcha"
  | "sakura"
  | "ocean"
  | "swiss-print"
  | "solar"
  // Wave 2 — 10 Deep Transformative Flagship Suites (#21-#30)
  | "matrix-core"
  | "nordic-frost"
  | "ink-shan"
  | "rainy-lo-fi"
  | "warp-hyper"
  | "emerald-forest"
  | "apple-vision"
  | "vogue-noir"
  | "arcade-8bit"
  | "dune-sand"
  // Wave 3 — Creative Web Craft Flagship Suites (#31-#36)
  | "optical-prism"
  | "monolith-lens"
  | "chrono-studio"
  | "kinetic-draft"
  | "atelier-noir"
  | "kyoto-editorial";

/** Supports all 30 built-in themes plus any third-party installed theme plugin ID. */
export type UiThemeId = BuiltinUiThemeId | (string & {});

export type UiLayoutMode =
  | "left-rail"
  | "dock"
  | "topbar"
  | "right-rail"
  | "zen-focus"
  | "command-split";

export type UiThemeCategory =
  | "all"
  | "spatial"
  | "glass"
  | "scifi"
  | "avant"
  | "minimal"
  | "custom";

export type UiHomeStyle =
  | "studio"
  | "dock"
  | "topbar"
  | "bento"
  | "aurora"
  | "cyber"
  | "zen"
  | "brutalist"
  | "cosmos"
  | "terminal-os"
  | "canvas-spatial"
  | "gallery-magazine"
  | "optical-prism"
  | "monolith-lens"
  | "chrono-studio"
  | "kinetic-draft"
  | "atelier-noir"
  | "kyoto-editorial"
  | (string & {});

export type UiLoginStyle = "studio" | "kinetic-atelier" | (string & {});

export type UiEmptyStageStyle = "studio" | "kinetic-atelier" | (string & {});

export type UiChatStyle =
  | "editorial"
  | "architectural"
  | "terminal"
  | "messenger"
  | "magazine"
  | "brutal-zine"
  | "cyber-hud";

export type UiSceneKind = "none" | ActiveAmbientSceneId | (string & {});

export type ThemeTransitionOrigin = {
  x: number;
  y: number;
};

export type UiThemeMeta = {
  id: UiThemeId;
  name: string;
  enName: string;
  badge: string;
  category: Exclude<UiThemeCategory, "all">;
  layoutMode: UiLayoutMode;
  homeStyle: UiHomeStyle;
  loginStyle?: UiLoginStyle | undefined;
  emptyStageStyle?: UiEmptyStageStyle | undefined;
  chatStyle: UiChatStyle;
  scene: UiSceneKind;
  headerPreset?: "strip" | "adaptive" | "minimal" | "telemetry" | undefined;
  layoutConfig?: ThemePluginLayoutDefaults | undefined;
  description: string;
  layoutHint: string;
  liveFxLabel?: string | undefined;
  author?: string | undefined;
  version?: string | undefined;
  isCustom?: boolean | undefined;
  themeColorLight: string;
  themeColorDark: string;
  preview: {
    canvas: string;
    surface: string;
    sidebar: string;
    accent: string;
    accentSoft: string;
    text: string;
    border: string;
    isDarkBias?: boolean | undefined;
  };
};

export type ThemePluginManifest = {
  schemaVersion: 1 | 2;
  id: string;
  name: string;
  enName: string;
  author?: string | undefined;
  version?: string | undefined;
  badge?: string | undefined;
  category?: Exclude<UiThemeCategory, "all"> | undefined;
  layoutMode: UiLayoutMode;
  homeStyle: UiHomeStyle;
  loginStyle?: UiLoginStyle | undefined;
  emptyStageStyle?: UiEmptyStageStyle | undefined;
  chatStyle: UiChatStyle;
  scene?: UiSceneKind | undefined;
  headerPreset?: "strip" | "adaptive" | "minimal" | "telemetry" | undefined;
  layoutConfig?: ThemePluginLayoutDefaults | undefined;
  description: string;
  layoutHint?: string | undefined;
  liveFxLabel?: string | undefined;
  themeColorLight: string;
  themeColorDark: string;
  preview: UiThemeMeta["preview"];
  tokens: {
    light: Record<string, string>;
    dark: Record<string, string>;
  };
  customCss?: string | undefined;
  /** Declarative GPU-sandboxed WebGL GLSL fragment shaders bundled inside this external plugin. */
  customShaders?: CustomWebGLShaderDefinition[] | undefined;
};

export const UI_THEME_CATEGORIES: ReadonlyArray<{ id: UiThemeCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "spatial", label: "空间布局" },
  { id: "glass", label: "流光拟态" },
  { id: "scifi", label: "赛博科幻" },
  { id: "avant", label: "先锋艺术" },
  { id: "minimal", label: "人文极简" },
  { id: "custom", label: "我的插件" }
];

export const DEFAULT_UI_THEME: BuiltinUiThemeId = "studio";
export const UI_THEME_COOKIE_NAME = "codex-omni-ui-theme";

export const UI_THEMES: readonly UiThemeMeta[] = [
  {
    id: "studio",
    name: "极简工作室",
    enName: "Swiss Studio",
    badge: "默认",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "studio",
    chatStyle: "editorial",
    scene: "none",
    description: "瑞士单色秩序、去框排版与克制微动效",
    layoutHint: "经典左栏 · 去框排版",
    themeColorLight: "#ffffff",
    themeColorDark: "#161618",
    preview: {
      canvas: "#f7f7f8",
      surface: "#ffffff",
      sidebar: "#f1f2f4",
      accent: "#111215",
      accentSoft: "rgba(17,18,21,0.08)",
      text: "#18181b",
      border: "rgba(24,24,27,0.14)"
    }
  },
  {
    id: "optical-prism",
    name: "曜镜 · 孤岛",
    enName: "Spatial Glass",
    badge: "✦ 琉璃孤岛",
    category: "glass",
    layoutMode: "zen-focus",
    homeStyle: "optical-prism",
    loginStyle: "kinetic-atelier",
    emptyStageStyle: "kinetic-atelier",
    chatStyle: "editorial",
    scene: "shader-chromatic-prism",
    headerPreset: "adaptive",
    layoutConfig: {
      sidebarSurface: "glass",
      headerSurface: "floating-glass",
      workbenchSurface: "glass",
      workbenchTabStyle: "pill",
      composerStyle: "floating",
      settingsSurface: "glass"
    },
    liveFxLabel: "✦ 体积棱镜折光",
    description: "独立悬浮胶囊顶栏、非对称磨砂玻璃孤岛与柔和圆角秩序；AI 运行时棱镜柔光沿岛屿边缘平滑唤醒",
    layoutHint: "无框孤岛 · 非对称琉璃展台",
    themeColorLight: "#f3f6fb",
    themeColorDark: "#080b12",
    preview: {
      canvas: "linear-gradient(145deg, #f3f6fb 0%, #e7effa 100%)",
      surface: "rgba(255,255,255,0.82)",
      sidebar: "rgba(255,255,255,0.72)",
      accent: "#0284c7",
      accentSoft: "rgba(2,132,199,0.12)",
      text: "#0d121b",
      border: "rgba(15,23,42,0.1)"
    }
  },
  {
    id: "monolith-lens",
    name: "玄台 · 单焦点",
    enName: "Monolith Lens",
    badge: "✦ 灵动焦点",
    category: "spatial",
    layoutMode: "zen-focus",
    homeStyle: "monolith-lens",
    loginStyle: "kinetic-atelier",
    emptyStageStyle: "kinetic-atelier",
    chatStyle: "editorial",
    scene: "shader-darkroom-aura",
    headerPreset: "minimal",
    layoutConfig: {
      sidebarSurface: "minimal",
      headerSurface: "minimal",
      workbenchSurface: "floating",
      workbenchTabStyle: "pill",
      chatWidth: "narrow",
      composerStyle: "floating",
      settingsSurface: "classic"
    },
    liveFxLabel: "✦ 灵动焦点光环",
    description: "70% 呼吸留白的单焦点居中指令透镜；运行态如灵动岛般平滑展开实时状态托盘，背后扩散克制微光环",
    layoutHint: "极致留白 · 单焦点灵动台",
    themeColorLight: "#f6f6f7",
    themeColorDark: "#0c0c0e",
    preview: {
      canvas: "#f6f6f7",
      surface: "#ffffff",
      sidebar: "#f1f2f4",
      accent: "#d94826",
      accentSoft: "rgba(217,72,38,0.12)",
      text: "#111214",
      border: "rgba(17,18,20,0.12)"
    }
  },
  {
    id: "chrono-studio",
    name: "时仪 · 双栏舱",
    enName: "Chrono Studio",
    badge: "✦ 呼吸星环",
    category: "spatial",
    layoutMode: "left-rail",
    homeStyle: "chrono-studio",
    loginStyle: "kinetic-atelier",
    emptyStageStyle: "kinetic-atelier",
    chatStyle: "editorial",
    scene: "chrono-halo",
    headerPreset: "adaptive",
    layoutConfig: {
      sidebarSurface: "glass",
      headerSurface: "flat",
      workbenchSurface: "floating",
      workbenchTabStyle: "pill",
      composerStyle: "floating",
      settingsSurface: "glass",
      dialSkin: "vernier"
    },
    liveFxLabel: "✦ 3 款可切表盘 + 呼吸光环",
    description: "柔和圆角钛银双栏驾驶舱，内置游标环 / 弧光环 / 星轨环 3 套可切表盘皮肤与外圈呼吸星云光环特效",
    layoutHint: "双栏精密舱 · 3 款呼吸光环表盘",
    themeColorLight: "#e9edf3",
    themeColorDark: "#090c12",
    preview: {
      canvas: "#e9edf3",
      surface: "#ffffff",
      sidebar: "#f4f6f9",
      accent: "#18202c",
      accentSoft: "rgba(100,116,139,0.14)",
      text: "#10151f",
      border: "rgba(16,21,31,0.12)"
    }
  },
  {
    id: "kinetic-draft",
    name: "光影星枢",
    enName: "Kinetic Atelier",
    badge: "✦ 创意旗舰",
    category: "spatial",
    layoutMode: "zen-focus",
    homeStyle: "kinetic-draft",
    loginStyle: "kinetic-atelier",
    emptyStageStyle: "kinetic-atelier",
    chatStyle: "architectural",
    scene: "atelier-grid",
    headerPreset: "adaptive",
    layoutConfig: {
      sidebarSurface: "glass",
      headerSurface: "floating-glass",
      workbenchSurface: "floating",
      workbenchTabStyle: "pill",
      composerStyle: "floating",
      settingsSurface: "glass"
    },
    liveFxLabel: "✦ 磁感光学矢量场",
    description: "无侧栏全幅瓷白画境、鼠标磁感光学矢量场、3D 视差仓库展牌与可拖拽惯性节点星图",
    layoutHint: "全幅无框 · 3D 展台 & 节点星图",
    themeColorLight: "#f6f8fc",
    themeColorDark: "#090c12",
    preview: {
      canvas: "linear-gradient(145deg, #f8faff 0%, #eef3fb 100%)",
      surface: "#ffffff",
      sidebar: "rgba(255,255,255,0.86)",
      accent: "#2563eb",
      accentSoft: "rgba(37,99,235,0.11)",
      text: "#0b1120",
      border: "rgba(15,23,42,0.1)"
    }
  },
  {
    id: "atelier-noir",
    name: "银曜工坊",
    enName: "Atelier Silver",
    badge: "✦ 旗舰精工",
    category: "scifi",
    layoutMode: "command-split",
    homeStyle: "atelier-noir",
    chatStyle: "terminal",
    scene: "atelier-grid",
    headerPreset: "telemetry",
    layoutConfig: {
      sidebarSurface: "solid",
      headerSurface: "bordered",
      workbenchSurface: "console",
      workbenchTabStyle: "segmented",
      composerStyle: "sharp"
    },
    liveFxLabel: "✦ 光学准星网",
    description: "拉丝银灰浅色机身、宝石蓝/电光青 LED 电平表、光学坐标准星画布与精密控制台工作台",
    layoutHint: "银曜精密台 · 蓝青光学准星",
    themeColorLight: "#f4f6fa",
    themeColorDark: "#0c1017",
    preview: {
      canvas: "#f4f6fa",
      surface: "#ffffff",
      sidebar: "#edf0f5",
      accent: "#2563eb",
      accentSoft: "rgba(37,99,235,0.12)",
      text: "#0f172a",
      border: "rgba(15,23,42,0.13)"
    }
  },
  {
    id: "kyoto-editorial",
    name: "京都画报",
    enName: "Kyoto Editorial",
    badge: "✦ 旗舰画册",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "kyoto-editorial",
    chatStyle: "magazine",
    scene: "shader-ink-mist",
    headerPreset: "minimal",
    layoutConfig: {
      sidebarSurface: "minimal",
      headerSurface: "minimal",
      workbenchSurface: "floating",
      workbenchTabStyle: "underline",
      chatWidth: "narrow",
      composerStyle: "minimal"
    },
    liveFxLabel: "✦ 素纸浮墨",
    description: "冷润美术馆宣石白、黛青松绿印章、印刷双线报头、竖排边注与全站宋体衬线排印",
    layoutHint: "建筑画册 · 黛青衬线留白",
    themeColorLight: "#f6f7f5",
    themeColorDark: "#111413",
    preview: {
      canvas: "#f6f7f5",
      surface: "#ffffff",
      sidebar: "#eff1ee",
      accent: "#1d6354",
      accentSoft: "rgba(29,99,84,0.12)",
      text: "#151a18",
      border: "rgba(21,26,24,0.14)"
    }
  },
  {
    id: "dock",
    name: "浮岛桌面 OS",
    enName: "Floating Dock OS",
    badge: "底部灵动坞",
    category: "spatial",
    layoutMode: "dock",
    homeStyle: "dock",
    chatStyle: "messenger",
    scene: "shader-sunset-clouds",
    liveFxLabel: "✦ 暮光流丝",
    description: "零侧栏全幅视口、底部 macOS 磁吸放大玻璃 Dock 与 Spotlight 桌面",
    layoutHint: "零侧栏 · 底部磁吸 Dock",
    themeColorLight: "#f6effa",
    themeColorDark: "#120c24",
    preview: {
      canvas: "linear-gradient(135deg, #1b1138 0%, #311548 52%, #132a46 100%)",
      surface: "rgba(255,255,255,0.14)",
      sidebar: "rgba(255,255,255,0.12)",
      accent: "#f472b6",
      accentSoft: "rgba(244,114,182,0.24)",
      text: "#fdf4ff",
      border: "rgba(255,255,255,0.26)",
      isDarkBias: true
    }
  },
  {
    id: "topbar",
    name: "顶栏工作台",
    enName: "Top-Nav Shell",
    badge: "顶部双层栏",
    category: "spatial",
    layoutMode: "topbar",
    homeStyle: "topbar",
    chatStyle: "editorial",
    scene: "none",
    description: "零左侧栏全宽视图，顶部直接横向切工程，右侧滑出式会话抽屉",
    layoutHint: "顶部工程栏 · 右滑抽屉",
    themeColorLight: "#f4f6fb",
    themeColorDark: "#0b0e17",
    preview: {
      canvas: "#f4f6fb",
      surface: "#ffffff",
      sidebar: "#eef2ff",
      accent: "#4f46e5",
      accentSoft: "rgba(79,70,229,0.14)",
      text: "#0f172a",
      border: "rgba(79,70,229,0.22)"
    }
  },
  {
    id: "bento",
    name: "右栏驾驶舱",
    enName: "Right-Rail Cockpit",
    badge: "右侧反转栏",
    category: "spatial",
    layoutMode: "right-rail",
    homeStyle: "bento",
    chatStyle: "editorial",
    scene: "none",
    description: "左右完全镜像反转，左全幅主舞台 + 右侧控制塔 + 极光紫流光环表",
    layoutHint: "左主舞台 · 右侧控制塔",
    themeColorLight: "#f5f3ff",
    themeColorDark: "#0e0a1a",
    preview: {
      canvas: "#0e0a1a",
      surface: "#17112b",
      sidebar: "#130e24",
      accent: "#a78bfa",
      accentSoft: "rgba(167,139,250,0.22)",
      text: "#f3e8ff",
      border: "rgba(167,139,250,0.32)",
      isDarkBias: true
    }
  },
  {
    id: "aurora",
    name: "空间流光",
    enName: "Spatial Glass",
    badge: "悬浮玻璃",
    category: "glass",
    layoutMode: "left-rail",
    homeStyle: "aurora",
    chatStyle: "messenger",
    scene: "shader-borealis-veil",
    liveFxLabel: "✦ 流动极光",
    description: "流动极光底幕、磨砂悬浮孤岛与折射高光",
    layoutHint: "悬浮孤岛 · Bento 首页",
    themeColorLight: "#eef4ff",
    themeColorDark: "#0b1120",
    preview: {
      canvas: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 48%, #0f2942 100%)",
      surface: "rgba(255,255,255,0.14)",
      sidebar: "rgba(255,255,255,0.1)",
      accent: "#38bdf8",
      accentSoft: "rgba(56,189,248,0.22)",
      text: "#f8fafc",
      border: "rgba(255,255,255,0.24)",
      isDarkBias: true
    }
  },
  {
    id: "cyber",
    name: "战术控制台",
    enName: "Tactical HUD",
    badge: "赛博仪表",
    category: "scifi",
    layoutMode: "left-rail",
    homeStyle: "cyber",
    chatStyle: "cyber-hud",
    scene: "shader-chromatic-prism",
    liveFxLabel: "✦ 数字光雨",
    description: "战术网格、数字光雨、雷达扫描微光与 LED 仪表面板",
    layoutHint: "硬核 HUD 框 · 遥测总控台",
    themeColorLight: "#ebf4f5",
    themeColorDark: "#070b0f",
    preview: {
      canvas: "#080c10",
      surface: "#0d141b",
      sidebar: "#0a1016",
      accent: "#10b981",
      accentSoft: "rgba(16,185,129,0.2)",
      text: "#d1fae5",
      border: "rgba(16,185,129,0.36)",
      isDarkBias: true
    }
  },
  {
    id: "zen",
    name: "静谧纸墨",
    enName: "Zen Paper",
    badge: "书卷专注",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "zen",
    chatStyle: "magazine",
    scene: "none",
    description: "暖宣纸质感、衬线标题、宽适阅读栏与留白书签",
    layoutHint: "专注单栏 · 日志首页",
    themeColorLight: "#f7f3eb",
    themeColorDark: "#151210",
    preview: {
      canvas: "#f7f3eb",
      surface: "#fcfaf5",
      sidebar: "#f1ebe0",
      accent: "#b45309",
      accentSoft: "rgba(180,83,9,0.12)",
      text: "#29221c",
      border: "rgba(87,70,52,0.18)"
    }
  },
  {
    id: "brutalist",
    name: "新野兽主义",
    enName: "Neo-Brutalism",
    badge: "粗边硬影",
    category: "avant",
    layoutMode: "topbar",
    homeStyle: "brutalist",
    chatStyle: "brutal-zine",
    scene: "none",
    description: "2px 粗黑描边、硬派偏移投影、实体按压位移与高饱和电黄撞色",
    layoutHint: "顶部双栏 · 海报风首页",
    themeColorLight: "#fff8d6",
    themeColorDark: "#141414",
    preview: {
      canvas: "#fff7cc",
      surface: "#ffffff",
      sidebar: "#facc15",
      accent: "#ef4444",
      accentSoft: "rgba(250,204,21,0.5)",
      text: "#09090b",
      border: "#09090b"
    }
  },
  {
    id: "clay",
    name: "拟态陶土",
    enName: "Soft Clay",
    badge: "3D 浮雕",
    category: "glass",
    layoutMode: "left-rail",
    homeStyle: "aurora",
    chatStyle: "messenger",
    scene: "none",
    description: "柔和 3D 陶土浮雕内外双阴影、奶油柔和渐层与弹性圆润触感",
    layoutHint: "柔和浮雕岛 · 奶油触感",
    themeColorLight: "#f2effa",
    themeColorDark: "#1b1a24",
    preview: {
      canvas: "linear-gradient(135deg, #ede9fe 0%, #fce7f3 52%, #e0f2fe 100%)",
      surface: "#f8f7ff",
      sidebar: "#f3f0ff",
      accent: "#8b5cf6",
      accentSoft: "rgba(139,92,246,0.16)",
      text: "#2e1065",
      border: "rgba(139,92,246,0.22)"
    }
  },
  {
    id: "vaporwave",
    name: "落日合成波",
    enName: "Synthwave 84",
    badge: "复古霓虹",
    category: "scifi",
    layoutMode: "dock",
    homeStyle: "dock",
    chatStyle: "cyber-hud",
    scene: "shader-sunset-clouds",
    liveFxLabel: "✦ 3D 霓虹网格",
    description: "80 年代复古电音霓虹洋红/电光青、3D 推进落日地平线与底部 Dock",
    layoutHint: "零侧栏 · 落日霓虹 Dock",
    themeColorLight: "#fdf2f8",
    themeColorDark: "#130720",
    preview: {
      canvas: "linear-gradient(180deg, #1b0731 0%, #3a0b4a 58%, #0a1b34 100%)",
      surface: "rgba(38,14,66,0.78)",
      sidebar: "rgba(28,10,50,0.8)",
      accent: "#ff2e93",
      accentSoft: "rgba(0,240,255,0.22)",
      text: "#fdf4ff",
      border: "rgba(255,46,147,0.45)",
      isDarkBias: true
    }
  },
  {
    id: "crt-amber",
    name: "琥珀终端",
    enName: "Retro CRT Amber",
    badge: "磷光扫描",
    category: "scifi",
    layoutMode: "left-rail",
    homeStyle: "cyber",
    chatStyle: "terminal",
    scene: "none",
    description: "复古示波器琥珀磷光、细微 CRT 扫描线与硬核黑金终端对话流",
    layoutHint: "等宽扫描线 · 磷光指令台",
    themeColorLight: "#fef6e4",
    themeColorDark: "#0d0904",
    preview: {
      canvas: "#0e0a04",
      surface: "#171107",
      sidebar: "#120d05",
      accent: "#f59e0b",
      accentSoft: "rgba(245,158,11,0.22)",
      text: "#fef3c7",
      border: "rgba(245,158,11,0.38)",
      isDarkBias: true
    }
  },
  {
    id: "obsidian-gold",
    name: "黑金奢华",
    enName: "Art Deco Gold",
    badge: "装饰艺术",
    category: "avant",
    layoutMode: "right-rail",
    homeStyle: "bento",
    chatStyle: "magazine",
    scene: "shader-molten-gold",
    liveFxLabel: "✦ 浮金流光",
    description: "哑光曜石黑 + 拉丝香槟金流光 + 浮金微尘，右侧反转尊贵布局",
    layoutHint: "右栏反转 · 香槟金辉光",
    themeColorLight: "#faf6ee",
    themeColorDark: "#0c0b09",
    preview: {
      canvas: "#0d0c0a",
      surface: "#171511",
      sidebar: "#12100d",
      accent: "#d4af37",
      accentSoft: "rgba(212,175,55,0.2)",
      text: "#f8f1dc",
      border: "rgba(212,175,55,0.36)",
      isDarkBias: true
    }
  },
  {
    id: "neon-tokyo",
    name: "霓虹东京",
    enName: "Neon Tokyo",
    badge: "赛博夜雨",
    category: "scifi",
    layoutMode: "topbar",
    homeStyle: "cyber",
    chatStyle: "cyber-hud",
    scene: "shader-rain-bokeh",
    liveFxLabel: "✦ 涩谷霓虹雨",
    description: "雨夜涩谷电光樱粉与青蓝霓虹光雨，顶栏横向工程速切",
    layoutHint: "顶部工程栏 · 赛博双光晕",
    themeColorLight: "#f5f3ff",
    themeColorDark: "#090814",
    preview: {
      canvas: "linear-gradient(135deg, #090814 0%, #1b0b28 55%, #07192a 100%)",
      surface: "#121124",
      sidebar: "#0e0d1d",
      accent: "#06b6d4",
      accentSoft: "rgba(236,72,153,0.24)",
      text: "#ecfeff",
      border: "rgba(6,182,212,0.4)",
      isDarkBias: true
    }
  },
  {
    id: "cosmos",
    name: "深空星海",
    enName: "Midnight Cosmos",
    badge: "星轨脉冲",
    category: "spatial",
    layoutMode: "dock",
    homeStyle: "cosmos",
    chatStyle: "messenger",
    scene: "shader-cosmic-nebula",
    liveFxLabel: "✦ 实时星海流星",
    description: "动态星海流星与交互星座连线、底部悬浮玻璃 Dock 与居中星际指令台",
    layoutHint: "零侧栏 · 星海轨道首页",
    themeColorLight: "#eef2ff",
    themeColorDark: "#050814",
    preview: {
      canvas: "radial-gradient(circle at 30% 20%, #1d2b53 0%, #070b18 65%, #03050c 100%)",
      surface: "rgba(17,24,48,0.72)",
      sidebar: "rgba(12,18,38,0.78)",
      accent: "#60a5fa",
      accentSoft: "rgba(96,165,250,0.22)",
      text: "#eff6ff",
      border: "rgba(147,197,253,0.28)",
      isDarkBias: true
    }
  },
  {
    id: "liquid-prism",
    name: "液态棱镜",
    enName: "Liquid Prism",
    badge: "全息虹彩",
    category: "glass",
    layoutMode: "left-rail",
    homeStyle: "aurora",
    chatStyle: "messenger",
    scene: "shader-chromatic-prism",
    liveFxLabel: "✦ 旋转虹彩光环",
    description: "360° 旋转全息虹彩输入框光环、液态流动光斑与棱镜玻璃气泡",
    layoutHint: "全息孤岛 · 折射光晕",
    themeColorLight: "#f5f7ff",
    themeColorDark: "#0c0f1d",
    preview: {
      canvas: "linear-gradient(125deg, #10162f 0%, #24153d 38%, #0e2d3b 72%, #291834 100%)",
      surface: "rgba(255,255,255,0.13)",
      sidebar: "rgba(255,255,255,0.09)",
      accent: "#c084fc",
      accentSoft: "rgba(34,211,238,0.22)",
      text: "#faf5ff",
      border: "rgba(232,121,249,0.34)",
      isDarkBias: true
    }
  },
  {
    id: "matcha",
    name: "侘寂抹茶",
    enName: "Matcha Wabi-Sabi",
    badge: "东方自然",
    category: "minimal",
    layoutMode: "left-rail",
    homeStyle: "zen",
    chatStyle: "magazine",
    scene: "none",
    description: "日式竹青与抹茶纸感、自然松弛留白、衬线阅读与温润绿意",
    layoutHint: "极简书卷 · 自然禅意",
    themeColorLight: "#f2f5ee",
    themeColorDark: "#101712",
    preview: {
      canvas: "#f1f5ec",
      surface: "#f9fbf6",
      sidebar: "#e7eee0",
      accent: "#4d7c0f",
      accentSoft: "rgba(77,124,15,0.14)",
      text: "#1a2e05",
      border: "rgba(77,124,15,0.2)"
    }
  },
  {
    id: "sakura",
    name: "樱吹雪雾",
    enName: "Sakura Mist",
    badge: "柔雾粉霞",
    category: "glass",
    layoutMode: "dock",
    homeStyle: "dock",
    chatStyle: "messenger",
    scene: "shader-sunset-clouds",
    liveFxLabel: "✦ 实时落樱",
    description: "3D 翻转飘落樱花花瓣雨、柔雾浅樱毛玻璃与底部灵动 Dock",
    layoutHint: "零侧栏 · 樱雾浮岛",
    themeColorLight: "#fff1f5",
    themeColorDark: "#1b1016",
    preview: {
      canvas: "linear-gradient(135deg, #fff1f5 0%, #fce7f3 50%, #f5f3ff 100%)",
      surface: "rgba(255,255,255,0.78)",
      sidebar: "rgba(255,241,245,0.8)",
      accent: "#e11d48",
      accentSoft: "rgba(244,63,94,0.16)",
      text: "#4c0519",
      border: "rgba(244,114,182,0.32)"
    }
  },
  {
    id: "ocean",
    name: "深海极渊",
    enName: "Abyssal Ocean",
    badge: "生物荧光",
    category: "spatial",
    layoutMode: "right-rail",
    homeStyle: "cosmos",
    chatStyle: "messenger",
    scene: "shader-abyss-caustics",
    liveFxLabel: "✦ 深海光柱",
    description: "水下体积丁达尔光柱、深海生物荧光青蓝浮游，右栏反转沉浸驾驶舱",
    layoutHint: "右栏反转 · 深海星环",
    themeColorLight: "#ecfeff",
    themeColorDark: "#04111a",
    preview: {
      canvas: "linear-gradient(160deg, #041524 0%, #07293c 55%, #03101b 100%)",
      surface: "#092133",
      sidebar: "#061a29",
      accent: "#22d3ee",
      accentSoft: "rgba(34,211,238,0.22)",
      text: "#cffafe",
      border: "rgba(34,211,238,0.3)",
      isDarkBias: true
    }
  },
  {
    id: "swiss-print",
    name: "瑞士平面刊",
    enName: "Editorial Print",
    badge: "国际网格",
    category: "minimal",
    layoutMode: "topbar",
    homeStyle: "brutalist",
    chatStyle: "brutal-zine",
    scene: "none",
    description: "经典国际主义平面排版：包豪斯正红、0 圆角锐利细线网格与超大标题",
    layoutHint: "顶栏网格 · 刊物版式",
    themeColorLight: "#f6f5f0",
    themeColorDark: "#121212",
    preview: {
      canvas: "#f6f4ee",
      surface: "#ffffff",
      sidebar: "#ebe8e0",
      accent: "#dc2626",
      accentSoft: "rgba(220,38,38,0.12)",
      text: "#111111",
      border: "rgba(17,17,17,0.24)"
    }
  },
  {
    id: "solar",
    name: "熔岩赤日",
    enName: "Solar Flare",
    badge: "高能日冕",
    category: "avant",
    layoutMode: "right-rail",
    homeStyle: "bento",
    chatStyle: "cyber-hud",
    scene: "shader-solar-corona",
    liveFxLabel: "✦ 熔岩余烬",
    description: "炽热熔岩橙日冕辉光、上浮发光火星余烬与右栏控制塔",
    layoutHint: "右栏反转 · 熔岩光环",
    themeColorLight: "#fff7ed",
    themeColorDark: "#130b07",
    preview: {
      canvas: "linear-gradient(135deg, #170b06 0%, #2a1207 55%, #120906 100%)",
      surface: "#21120b",
      sidebar: "#1a0e08",
      accent: "#f97316",
      accentSoft: "rgba(249,115,22,0.24)",
      text: "#ffedd5",
      border: "rgba(251,146,60,0.35)",
      isDarkBias: true
    }
  },

  // =========================================================================
  // WAVE 2 — 10 Deep Transformative Flagship Suites (#21 - #30)
  // Introducing zen-focus & command-split architectures, 3 new bespoke Home
  // views (terminal-os, canvas-spatial, gallery-magazine), 6 Chat stage modes,
  // and 6 brand-new 60fps procedural Canvas scenes.
  // =========================================================================
  {
    id: "matrix-core",
    name: "矩阵母体",
    enName: "Matrix Core",
    badge: "黑客终端",
    category: "scifi",
    layoutMode: "command-split",
    homeStyle: "terminal-os",
    chatStyle: "terminal",
    scene: "matrix",
    liveFxLabel: "✦ 矩阵代码雨",
    description: "黑客帝国绿色片假名/十六进制代码瀑布 + 交互式 Unix 命令行 OS 首页与 CLI 对话流",
    layoutHint: "指令双栏 · 终端 OS 首页",
    themeColorLight: "#ecf8f0",
    themeColorDark: "#020a04",
    preview: {
      canvas: "#020b04",
      surface: "#06190a",
      sidebar: "#041207",
      accent: "#22c55e",
      accentSoft: "rgba(34,197,94,0.24)",
      text: "#bbf7d0",
      border: "rgba(34,197,94,0.42)",
      isDarkBias: true
    }
  },
  {
    id: "nordic-frost",
    name: "北欧极雪",
    enName: "Nordic Frost",
    badge: "极地冰晶",
    category: "spatial",
    layoutMode: "zen-focus",
    homeStyle: "canvas-spatial",
    chatStyle: "messenger",
    scene: "shader-alpine-snow",
    liveFxLabel: "✦ 3D 景深飘雪",
    description: "零常驻侧栏聚焦画布、3D 景深冬日飘雪、冰川雾面玻璃浮窗与冰晶对话气泡",
    layoutHint: "极简无框 · 空间冰窗",
    themeColorLight: "#eef6fc",
    themeColorDark: "#0a1520",
    preview: {
      canvas: "linear-gradient(155deg, #dbeeff 0%, #eef6ff 50%, #e0f2fe 100%)",
      surface: "rgba(255,255,255,0.72)",
      sidebar: "rgba(240,249,255,0.78)",
      accent: "#0284c7",
      accentSoft: "rgba(2,132,199,0.16)",
      text: "#0c2d48",
      border: "rgba(56,189,248,0.34)"
    }
  },
  {
    id: "ink-shan",
    name: "水墨丹青",
    enName: "Ink Wash",
    badge: "东方画卷",
    category: "minimal",
    layoutMode: "zen-focus",
    homeStyle: "gallery-magazine",
    chatStyle: "magazine",
    scene: "shader-ink-mist",
    liveFxLabel: "✦ 水墨烟云",
    description: "宣纸留白无框聚焦、流动水墨云烟晕染、朱砂印章徽记与画册封面式典雅排版",
    layoutHint: "无框禅意 · 东方画册",
    themeColorLight: "#f5f2ea",
    themeColorDark: "#121314",
    preview: {
      canvas: "#f4f1e8",
      surface: "#faf8f2",
      sidebar: "#ebe6da",
      accent: "#b91c1c",
      accentSoft: "rgba(185,28,28,0.14)",
      text: "#1c1917",
      border: "rgba(28,25,23,0.18)"
    }
  },
  {
    id: "rainy-lo-fi",
    name: "雨夜爵士",
    enName: "Rainy Lo-Fi",
    badge: "窗景咖啡",
    category: "glass",
    layoutMode: "dock",
    homeStyle: "canvas-spatial",
    chatStyle: "messenger",
    scene: "shader-window-rain",
    liveFxLabel: "✦ 玻璃雨痕散景",
    description: "深夜落地窗雨滴滑落与暖琥珀街灯散景，空间玻璃桌面卡片 + 温暖气泡对话",
    layoutHint: "零侧栏 · 雨夜浮窗",
    themeColorLight: "#f5efe6",
    themeColorDark: "#0e1118",
    preview: {
      canvas: "linear-gradient(160deg, #0d1321 0%, #1c1b29 55%, #241914 100%)",
      surface: "rgba(28,31,44,0.72)",
      sidebar: "rgba(18,21,31,0.78)",
      accent: "#f59e0b",
      accentSoft: "rgba(245,158,11,0.22)",
      text: "#fef3c7",
      border: "rgba(251,191,36,0.28)",
      isDarkBias: true
    }
  },
  {
    id: "warp-hyper",
    name: "星际跃迁",
    enName: "Hyperdrive",
    badge: "曲速舰桥",
    category: "scifi",
    layoutMode: "command-split",
    homeStyle: "cosmos",
    chatStyle: "cyber-hud",
    scene: "shader-event-horizon",
    liveFxLabel: "✦ 曲速星束穿梭",
    description: "实时 3D 曲速光束迎面跃迁、舰桥指挥双栏+底态仪表条与蓝紫高能战术 HUD 对话",
    layoutHint: "指令双栏 · 曲速舰桥",
    themeColorLight: "#eef2ff",
    themeColorDark: "#040614",
    preview: {
      canvas: "radial-gradient(circle at 50% 50%, #1e1b4b 0%, #07091e 65%, #02030a 100%)",
      surface: "rgba(15,20,52,0.76)",
      sidebar: "rgba(10,14,38,0.82)",
      accent: "#38bdf8",
      accentSoft: "rgba(99,102,241,0.28)",
      text: "#e0f2fe",
      border: "rgba(56,189,248,0.42)",
      isDarkBias: true
    }
  },
  {
    id: "emerald-forest",
    name: "萤火秘境",
    enName: "Firefly Glade",
    badge: "幽林呼吸",
    category: "glass",
    layoutMode: "right-rail",
    homeStyle: "aurora",
    chatStyle: "messenger",
    scene: "shader-rain-bokeh",
    liveFxLabel: "✦ 森林萤火虫群",
    description: "深林苔绿暮雾中漫舞的呼吸萤火虫光点、右栏反转布局与柔光翡翠玻璃气泡",
    layoutHint: "右栏反转 · 秘境浮岛",
    themeColorLight: "#edf7f1",
    themeColorDark: "#06140e",
    preview: {
      canvas: "radial-gradient(circle at 60% 30%, #123624 0%, #071911 60%, #040d09 100%)",
      surface: "rgba(16,42,30,0.72)",
      sidebar: "rgba(10,28,20,0.78)",
      accent: "#34d399",
      accentSoft: "rgba(163,230,53,0.22)",
      text: "#d1fae5",
      border: "rgba(52,211,153,0.34)",
      isDarkBias: true
    }
  },
  {
    id: "apple-vision",
    name: "空间视界",
    enName: "Spatial Vision",
    badge: "空间计算",
    category: "spatial",
    layoutMode: "dock",
    homeStyle: "canvas-spatial",
    chatStyle: "messenger",
    scene: "shader-borealis-veil",
    liveFxLabel: "✦ 空间光折射",
    description: "VisionOS 灵感立体高光玻璃浮窗、极细白色折射镜边、底部磁吸 Dock 与胶囊消息流",
    layoutHint: "零侧栏 · 空间浮窗 OS",
    themeColorLight: "#eef2f8",
    themeColorDark: "#10131a",
    preview: {
      canvas: "linear-gradient(135deg, #1b2234 0%, #2a243d 48%, #152b38 100%)",
      surface: "rgba(255,255,255,0.18)",
      sidebar: "rgba(255,255,255,0.12)",
      accent: "#ffffff",
      accentSoft: "rgba(255,255,255,0.22)",
      text: "#ffffff",
      border: "rgba(255,255,255,0.38)",
      isDarkBias: true
    }
  },
  {
    id: "vogue-noir",
    name: "时尚大刊",
    enName: "Editorial Vogue",
    badge: "高定画报",
    category: "avant",
    layoutMode: "topbar",
    homeStyle: "gallery-magazine",
    chatStyle: "magazine",
    scene: "shader-molten-gold",
    liveFxLabel: "✦ 鎏金暗房",
    description: "奢侈品大刊级高对比黑白摄影美学、超大衬线刊头封面首页与细金分栏排版",
    layoutHint: "顶栏刊头 · 封面故事首页",
    themeColorLight: "#faf9f6",
    themeColorDark: "#090909",
    preview: {
      canvas: "#0a0a0a",
      surface: "#141414",
      sidebar: "#101010",
      accent: "#e5e5e5",
      accentSoft: "rgba(255,255,255,0.14)",
      text: "#fafafa",
      border: "rgba(255,255,255,0.22)",
      isDarkBias: true
    }
  },
  {
    id: "arcade-8bit",
    name: "像素街机",
    enName: "Retro Arcade",
    badge: "8-BIT 电玩",
    category: "avant",
    layoutMode: "command-split",
    homeStyle: "terminal-os",
    chatStyle: "brutal-zine",
    scene: "shader-sunset-clouds",
    liveFxLabel: "✦ 霓虹街机格",
    description: "80 年代霓虹电玩厅能量条、硬派像素双层彩影、指令双栏与街机任务大厅首页",
    layoutHint: "指令双栏 · 街机控制台",
    themeColorLight: "#f5f0ff",
    themeColorDark: "#0c061c",
    preview: {
      canvas: "#0d0620",
      surface: "#190c38",
      sidebar: "#13082c",
      accent: "#facc15",
      accentSoft: "rgba(236,72,153,0.3)",
      text: "#fef08a",
      border: "#ec4899",
      isDarkBias: true
    }
  },
  {
    id: "dune-sand",
    name: "沙丘赤漠",
    enName: "Dune Arrakis",
    badge: "史诗电影",
    category: "minimal",
    layoutMode: "zen-focus",
    homeStyle: "gallery-magazine",
    chatStyle: "magazine",
    scene: "shader-solar-corona",
    liveFxLabel: "✦ 香料金沙飘移",
    description: "维伦纽瓦电影级赭石暖沙调色、漫天香料微粒、无框宽幅聚焦与史诗海报首页",
    layoutHint: "无框史诗 · 电影画报",
    themeColorLight: "#f6ede0",
    themeColorDark: "#150e08",
    preview: {
      canvas: "linear-gradient(155deg, #27170b 0%, #1a0f08 55%, #0f0905 100%)",
      surface: "#23150c",
      sidebar: "#1b1008",
      accent: "#d97706",
      accentSoft: "rgba(217,119,6,0.24)",
      text: "#fde68a",
      border: "rgba(217,119,6,0.34)",
      isDarkBias: true
    }
  }
];

const BUILTIN_THEME_MAP = new Map<string, UiThemeMeta>(UI_THEMES.map((item) => [item.id, item]));
const CUSTOM_THEME_PLUGINS = new Map<string, { meta: UiThemeMeta; manifest: ThemePluginManifest }>();
const REGISTRY_LISTENERS = new Set<() => void>();

export function subscribeThemeRegistry(listener: () => void): () => void {
  REGISTRY_LISTENERS.add(listener);
  return () => REGISTRY_LISTENERS.delete(listener);
}

export function notifyThemeRegistryListeners(): void {
  REGISTRY_LISTENERS.forEach((fn) => fn());
}

export function setCustomThemePluginInternal(meta: UiThemeMeta, manifest: ThemePluginManifest): void {
  CUSTOM_THEME_PLUGINS.set(meta.id, { meta, manifest });
  notifyThemeRegistryListeners();
}

export function removeCustomThemePluginInternal(id: string): void {
  if (CUSTOM_THEME_PLUGINS.delete(id)) {
    notifyThemeRegistryListeners();
  }
}

export function clearCustomThemePluginsInternal(): void {
  if (CUSTOM_THEME_PLUGINS.size > 0) {
    CUSTOM_THEME_PLUGINS.clear();
    notifyThemeRegistryListeners();
  }
}

export function getCustomThemePluginEntry(
  id: string
): { meta: UiThemeMeta; manifest: ThemePluginManifest } | undefined {
  return CUSTOM_THEME_PLUGINS.get(id);
}

export function getAllUiThemes(): UiThemeMeta[] {
  if (CUSTOM_THEME_PLUGINS.size === 0) return [...UI_THEMES];
  return [...UI_THEMES, ...Array.from(CUSTOM_THEME_PLUGINS.values()).map((entry) => entry.meta)];
}

export function isValidUiTheme(value: string | null | undefined): value is UiThemeId {
  return (
    typeof value === "string" &&
    (BUILTIN_THEME_MAP.has(value) || CUSTOM_THEME_PLUGINS.has(value))
  );
}

export function getUiThemeMeta(id: UiThemeId): UiThemeMeta {
  return (
    BUILTIN_THEME_MAP.get(id) ??
    CUSTOM_THEME_PLUGINS.get(id)?.meta ??
    UI_THEMES[0]!
  );
}

export function pickRandomUiTheme(current: UiThemeId): UiThemeMeta {
  const all = getAllUiThemes();
  const candidates = all.filter((item) => item.id !== current);
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  return chosen ?? UI_THEMES[0]!;
}

export function extractClickOrigin(
  event?: { clientX?: number; clientY?: number } | null
): ThemeTransitionOrigin | undefined {
  if (!event || typeof event.clientX !== "number" || typeof event.clientY !== "number") {
    return undefined;
  }
  if (event.clientX === 0 && event.clientY === 0) return undefined;
  return { x: event.clientX, y: event.clientY };
}

type ViewTransitionLike = {
  ready: Promise<void>;
  finished: Promise<void>;
};

export function runThemeTransition(
  apply: () => void,
  origin?: ThemeTransitionOrigin
): void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    apply();
    return;
  }
  const prefersReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const doc = document as Document & {
    startViewTransition?: (cb: () => void) => ViewTransitionLike;
  };
  if (prefersReduced || typeof doc.startViewTransition !== "function") {
    apply();
    return;
  }

  const x = origin?.x ?? window.innerWidth / 2;
  const y = origin?.y ?? window.innerHeight / 2;
  const maxRadius = Math.hypot(
    Math.max(x, window.innerWidth - x),
    Math.max(y, window.innerHeight - y)
  );

  const root = document.documentElement;
  root.classList.add("omni-theme-transitioning");
  try {
    const transition = doc.startViewTransition(() => {
      flushSync(apply);
    });
    void transition.ready
      .then(() => {
        root.animate(
          {
            clipPath: [
              `circle(0px at ${x}px ${y}px)`,
              `circle(${Math.ceil(maxRadius)}px at ${x}px ${y}px)`
            ]
          },
          {
            duration: 520,
            easing: "cubic-bezier(0.22, 1, 0.36, 1)",
            pseudoElement: "::view-transition-new(root)"
          }
        );
      })
      .catch(() => undefined);
    void transition.finished
      .catch(() => undefined)
      .finally(() => {
        root.classList.remove("omni-theme-transitioning");
      });
  } catch {
    root.classList.remove("omni-theme-transitioning");
    apply();
  }
}
