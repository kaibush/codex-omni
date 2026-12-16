import { flushSync } from "react-dom";

export type UiThemeId =
  | "studio"
  | "aurora"
  | "cyber"
  | "zen"
  | "dock"
  | "topbar"
  | "bento";

export type UiLayoutMode = "left-rail" | "dock" | "topbar" | "right-rail";

export type ThemeTransitionOrigin = {
  x: number;
  y: number;
};

export type UiThemeMeta = {
  id: UiThemeId;
  name: string;
  enName: string;
  badge: string;
  layoutMode: UiLayoutMode;
  description: string;
  layoutHint: string;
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

export const DEFAULT_UI_THEME: UiThemeId = "studio";
export const UI_THEME_COOKIE_NAME = "codex-omni-ui-theme";

export const UI_THEMES: readonly UiThemeMeta[] = [
  {
    id: "studio",
    name: "极简工作室",
    enName: "Swiss Studio",
    badge: "默认",
    layoutMode: "left-rail",
    description: "瑞士单色秩序、去框排版与克制微动效",
    layoutHint: "经典左侧栏 · 沉浸对话",
    preview: {
      canvas: "#f7f7f8",
      surface: "#ffffff",
      sidebar: "#f1f2f4",
      accent: "#111215",
      accentSoft: "rgba(17,18,21,0.08)",
      text: "#18181b",
      border: "rgba(24,24,27,0.12)"
    }
  },
  {
    id: "dock",
    name: "浮岛桌面 OS",
    enName: "Floating Dock OS",
    badge: "底部灵动坞",
    layoutMode: "dock",
    description: "彻底隐藏左侧栏，全幅视口 + 底部磁吸放大玻璃 Dock 与 Spotlight 桌面",
    layoutHint: "零侧栏 · 底部磁吸 Dock",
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
    layoutMode: "topbar",
    description: "零左侧栏全宽视图，顶部直接横向切工程，右侧滑出式会话抽屉",
    layoutHint: "顶部工程栏 · 右滑抽屉",
    preview: {
      canvas: "#f4f6fb",
      surface: "#ffffff",
      sidebar: "#eef2ff",
      accent: "#4f46e5",
      accentSoft: "rgba(79,70,229,0.14)",
      text: "#0f172a",
      border: "rgba(79,70,229,0.2)"
    }
  },
  {
    id: "bento",
    name: "右栏驾驶舱",
    enName: "Right-Rail Cockpit",
    badge: "右侧反转栏",
    layoutMode: "right-rail",
    description: "左右完全镜像反转，左全幅主舞台 + 右侧控制塔 + 极光紫流光环表",
    layoutHint: "左主舞台 · 右侧控制塔",
    preview: {
      canvas: "#0e0a1a",
      surface: "#17112b",
      sidebar: "#130e24",
      accent: "#a78bfa",
      accentSoft: "rgba(167,139,250,0.22)",
      text: "#f3e8ff",
      border: "rgba(167,139,250,0.3)",
      isDarkBias: true
    }
  },
  {
    id: "aurora",
    name: "空间流光",
    enName: "Spatial Glass",
    badge: "悬浮玻璃",
    layoutMode: "left-rail",
    description: "流动极光底幕、磨砂悬浮孤岛与折射高光",
    layoutHint: "悬浮孤岛 · Bento 首页",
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
    layoutMode: "left-rail",
    description: "战术网格、扫描微光、等宽指令流与仪表面板",
    layoutHint: "硬核 HUD 框 · 遥测总控台",
    preview: {
      canvas: "#080c10",
      surface: "#0d141b",
      sidebar: "#0a1016",
      accent: "#10b981",
      accentSoft: "rgba(16,185,129,0.2)",
      text: "#d1fae5",
      border: "rgba(16,185,129,0.34)",
      isDarkBias: true
    }
  },
  {
    id: "zen",
    name: "静谧纸墨",
    enName: "Zen Paper",
    badge: "书卷专注",
    layoutMode: "left-rail",
    description: "暖纸质感、衬线标题、宽适阅读栏与留白书签",
    layoutHint: "专注单栏 · 极简日志首页",
    preview: {
      canvas: "#f7f3eb",
      surface: "#fcfaf5",
      sidebar: "#f1ebe0",
      accent: "#b45309",
      accentSoft: "rgba(180,83,9,0.12)",
      text: "#29221c",
      border: "rgba(87,70,52,0.16)"
    }
  }
];

export function isValidUiTheme(value: string | null | undefined): value is UiThemeId {
  return (
    value === "studio" ||
    value === "aurora" ||
    value === "cyber" ||
    value === "zen" ||
    value === "dock" ||
    value === "topbar" ||
    value === "bento"
  );
}

export function getUiThemeMeta(id: UiThemeId): UiThemeMeta {
  return UI_THEMES.find((item) => item.id === id) ?? UI_THEMES[0]!;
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
