/**
 * High-Contrast Live Region Spotlight Flash
 * When the user clicks any option in LayoutCustomizerPanel / LiveLayoutInspector,
 * briefly flashes a high-contrast spotlight frame + floating label badge over the
 * exact affected DOM region(s) in the live workspace so feedback is unmistakable.
 */

export type ThemeHighlightRegion =
  | "shell"
  | "sidebar"
  | "header"
  | "workbench"
  | "workbenchTabs"
  | "chat"
  | "execRail"
  | "composer"
  | "canvas"
  | "dial"
  | "settings";

const REGION_CONFIG: Record<
  ThemeHighlightRegion,
  { selectors: string[]; fallbackSelector?: string; label: string; maxTargets?: number }
> = {
  shell: {
    selectors: [".workspace-shell"],
    label: "整体壳层布局"
  },
  sidebar: {
    selectors: [".workspace-sidebar"],
    label: "工程侧栏"
  },
  header: {
    selectors: [".workspace-header"],
    label: "顶部导航栏"
  },
  workbench: {
    selectors: [".live-workbench-panel"],
    label: "右侧实时工作台"
  },
  workbenchTabs: {
    selectors: [".omni-segmented.is-workbench-tabs"],
    fallbackSelector: ".live-workbench-panel",
    label: "工作台页签栏"
  },
  chat: {
    selectors: [".event-card-user", ".event-card-assistant"],
    fallbackSelector: ".chat-content-width, .chat-pane",
    label: "对话排版区域",
    maxTargets: 3
  },
  execRail: {
    selectors: [".event-card.exec-rail-card", ".event-card.reasoning-card"],
    fallbackSelector: ".chat-content-width, .chat-pane",
    label: "执行过程与思考卡片",
    maxTargets: 4
  },
  composer: {
    selectors: [".composer-shell"],
    label: "底部指令输入框"
  },
  canvas: {
    selectors: [".workspace-main"],
    fallbackSelector: ".workspace-shell",
    label: "主画布背景 / 动画"
  },
  dial: {
    selectors: ["[data-chrono-mini-dial]"],
    fallbackSelector: ".live-workbench-panel, .workspace-main",
    label: "时仪表盘皮肤"
  },
  settings: {
    selectors: [".settings-surface-scope [data-slot='card']"],
    fallbackSelector: ".settings-surface-scope",
    label: "系统设置面板",
    maxTargets: 2
  }
};

let activeOverlays: HTMLDivElement[] = [];
let clearTimer: number | undefined;

function clearActiveFlashes(): void {
  if (clearTimer !== undefined) {
    window.clearTimeout(clearTimer);
    clearTimer = undefined;
  }
  for (const el of activeOverlays) {
    el.remove();
  }
  activeOverlays = [];
}

function isVisibleRect(rect: DOMRect): boolean {
  if (rect.width < 12 || rect.height < 12) return false;
  if (rect.bottom < 0 || rect.top > window.innerHeight) return false;
  if (rect.right < 0 || rect.left > window.innerWidth) return false;
  return true;
}

export function flashThemeRegion(region: ThemeHighlightRegion, detailLabel?: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const cfg = REGION_CONFIG[region];
  if (!cfg) return;

  // Delay one frame so newly applied data-ui-* layout changes have already reflowed
  window.requestAnimationFrame(() => {
    clearActiveFlashes();

    const maxTargets = cfg.maxTargets ?? 1;
    const found: HTMLElement[] = [];

    for (const sel of cfg.selectors) {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>(sel));
      for (const node of nodes) {
        if (found.length >= maxTargets) break;
        if (node.closest("[data-live-layout-inspector]")) continue;
        if (isVisibleRect(node.getBoundingClientRect())) {
          found.push(node);
        }
      }
      if (found.length >= maxTargets) break;
    }

    let usedFallback = false;
    if (found.length === 0 && cfg.fallbackSelector) {
      const fbNodes = Array.from(document.querySelectorAll<HTMLElement>(cfg.fallbackSelector));
      for (const node of fbNodes) {
        if (node.closest("[data-live-layout-inspector]")) continue;
        if (isVisibleRect(node.getBoundingClientRect())) {
          found.push(node);
          usedFallback = true;
          break;
        }
      }
    }

    if (found.length === 0) return;

    const badgeText = detailLabel
      ? `✦ ${cfg.label} · ${detailLabel}`
      : usedFallback
        ? `✦ ${cfg.label}（进入会话后立即呈现）`
        : `✦ 已生效：${cfg.label}`;

    found.forEach((target, index) => {
      const rect = target.getBoundingClientRect();
      const pad = 3;
      const top = Math.max(4, rect.top - pad);
      const left = Math.max(4, rect.left - pad);
      const width = Math.min(window.innerWidth - left - 4, rect.width + pad * 2);
      const height = Math.min(window.innerHeight - top - 4, rect.height + pad * 2);
      if (width < 12 || height < 12) return;

      const overlay = document.createElement("div");
      overlay.className = "omni-region-flash-box";
      overlay.dataset.regionFlash = region;
      overlay.style.top = `${top}px`;
      overlay.style.left = `${left}px`;
      overlay.style.width = `${width}px`;
      overlay.style.height = `${height}px`;

      if (index === 0) {
        const badge = document.createElement("span");
        badge.className = "omni-region-flash-badge";
        badge.textContent = badgeText;
        overlay.append(badge);
      }

      document.body.append(overlay);
      activeOverlays.push(overlay);
    });

    clearTimer = window.setTimeout(clearActiveFlashes, 980);
  });
}
