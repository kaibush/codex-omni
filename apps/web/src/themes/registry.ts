import { flushSync } from "react-dom";

export type UiThemeId =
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
  | "solar";

export type UiLayoutMode = "left-rail" | "dock" | "topbar" | "right-rail";

export type UiThemeCategory = "all" | "spatial" | "glass" | "scifi" | "avant" | "minimal";

export type UiHomeStyle =
  | "studio"
  | "dock"
  | "topbar"
  | "bento"
  | "aurora"
  | "cyber"
  | "zen"
  | "brutalist"
  | "cosmos";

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
  description: string;
  layoutHint: string;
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
    isDarkBias?: boolean;
  };
};

export const UI_THEME_CATEGORIES: ReadonlyArray<{ id: UiThemeCategory; label: string }> = [
  { id: "all", label: "全部" },
  { id: "spatial", label: "空间布局" },
  { id: "glass", label: "流光拟态" },
  { id: "scifi", label: "赛博科幻" },
  { id: "avant", label: "先锋艺术" },
  { id: "minimal", label: "人文极简" }
];

export const DEFAULT_UI_THEME: UiThemeId = "studio";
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
    description: "瑞士单色秩序、去框排版与克制微动效",
    layoutHint: "经典左侧栏 · 沉浸对话",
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
    id: "dock",
    name: "浮岛桌面 OS",
    enName: "Floating Dock OS",
    badge: "底部灵动坞",
    category: "spatial",
    layoutMode: "dock",
    homeStyle: "dock",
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
    description: "战术网格、雷达扫描微光、等宽指令流与 LED 仪表面板",
    layoutHint: "硬核 HUD 框 · 遥测总控台",
    themeColorLight: "#eef4f7",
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
    description: "80 年代复古电音霓虹洋红/电光青、透视落日网格地平线与底部 Dock",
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
    description: "复古示波器琥珀磷光、细微 CRT 扫描线与硬核黑金终端质感",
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
    description: "哑光曜石黑 + 拉丝香槟金细线 + 衬线标题，右侧反转尊贵布局",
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
    description: "雨夜涩谷电光樱粉与青蓝霓虹双辉光，顶栏横向工程速切",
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
    description: "动态闪烁星海与轨道星环、底部悬浮玻璃 Dock 与居中星际指令台",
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
    description: "全息彩虹折射描边、液态流动光斑与虹彩流光输入框",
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
    description: "柔雾浅樱毛玻璃、轻盈花霞光晕与底部灵动 Dock",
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
    description: "深海生物荧光青蓝、水下柔波光影，右栏反转沉浸驾驶舱",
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
    description: "经典国际主义平面排版：包豪斯正红、锐利细线网格与超大字号标题",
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
    description: "炽热熔岩橙与日冕琥珀辉光、暖黑工业基底与右栏控制塔",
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
  }
];

const VALID_UI_THEME_SET = new Set<string>(UI_THEMES.map((item) => item.id));

export function isValidUiTheme(value: string | null | undefined): value is UiThemeId {
  return typeof value === "string" && VALID_UI_THEME_SET.has(value);
}

export function getUiThemeMeta(id: UiThemeId): UiThemeMeta {
  return UI_THEMES.find((item) => item.id === id) ?? UI_THEMES[0]!;
}

export function pickRandomUiTheme(current: UiThemeId): UiThemeMeta {
  const candidates = UI_THEMES.filter((item) => item.id !== current);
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
