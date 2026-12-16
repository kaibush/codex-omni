// Standard X11 KeySym constants (matching X11/keysymdef.h & noVNC core/input/keysym.js).
export const DESKTOP_KEYSYM = {
  XK_BackSpace: 0xff08,
  XK_Tab: 0xff09,
  XK_Return: 0xff0d,
  XK_Escape: 0xff1b,
  XK_Home: 0xff50,
  XK_Left: 0xff51,
  XK_Up: 0xff52,
  XK_Right: 0xff53,
  XK_Down: 0xff54,
  XK_Page_Up: 0xff55,
  XK_Page_Down: 0xff56,
  XK_End: 0xff57,
  XK_Shift_L: 0xffe1,
  XK_Control_L: 0xffe3,
  XK_Alt_L: 0xffe9
} as const;
const KeyTable = DESKTOP_KEYSYM;

export const DESKTOP_AUTO_RESOLUTION = "auto";

export type DesktopResolutionOption = {
  value: string;
  label: string;
  shortLabel: string;
  ratio?: string;
  mobileRecommended?: boolean;
};

export const DESKTOP_RESOLUTION_OPTIONS: readonly DesktopResolutionOption[] = [
  { value: "1920x1080", label: "1920 × 1080（16:9 全高清）", shortLabel: "1920×1080", ratio: "16:9" },
  { value: "1440x900", label: "1440 × 900（16:10 宽屏）", shortLabel: "1440×900", ratio: "16:10" },
  { value: "1280x800", label: "1280 × 800（轻量省流）", shortLabel: "1280×800", ratio: "16:10" },
  {
    value: "900x1440",
    label: "900 × 1440（iPhone 竖屏）",
    shortLabel: "900×1440",
    ratio: "竖屏",
    mobileRecommended: true
  },
  { value: "2560x1440", label: "2560 × 1440（2K 高分）", shortLabel: "2560×1440", ratio: "16:9" }
];

function clampEven(value: number, min: number, max: number): number {
  const clamped = Math.min(max, Math.max(min, Math.round(value)));
  return clamped % 2 === 0 ? clamped : clamped - 1;
}

/**
 * Compute an even Xvfb resolution matching the visible stage aspect ratio so the
 * virtual desktop fills the viewport without left/right pillarbox black bars.
 */
export function measureFitResolution(
  stageWidth: number,
  stageHeight: number,
  isMobile = false
): string {
  if (!Number.isFinite(stageWidth) || !Number.isFinite(stageHeight) || stageWidth < 200 || stageHeight < 200) {
    return isMobile ? "900x1440" : "1920x1080";
  }
  const aspect = stageWidth / stageHeight;
  if (isMobile) {
    const targetWidth = Math.max(840, Math.min(1080, Math.round(stageWidth * 2.2)));
    const width = clampEven(targetWidth, 640, 1440);
    const height = clampEven(width / aspect, 640, 2160);
    return `${width}x${height}`;
  }
  const targetWidth = stageWidth < 1100 ? Math.round(stageWidth * 1.25) : Math.round(stageWidth);
  const width = clampEven(targetWidth, 960, 2560);
  const height = clampEven(width / aspect, 540, 1440);
  return `${width}x${height}`;
}

export function isResolutionAspectMismatch(
  desktopWidth: number,
  desktopHeight: number,
  stageWidth: number,
  stageHeight: number
): boolean {
  if (desktopWidth <= 0 || desktopHeight <= 0 || stageWidth < 240 || stageHeight < 240) return false;
  const desktopRatio = desktopWidth / desktopHeight;
  const stageRatio = stageWidth / stageHeight;
  const diff = Math.abs(desktopRatio - stageRatio) / Math.max(desktopRatio, stageRatio);
  return diff > 0.14;
}

export const DESKTOP_INSTALL_COMMAND = "sudo apt update && sudo apt install -y xvfb openbox x11vnc";

export type DesktopTouchMode = "tap" | "pan";

export function rfbViewportOptions(touchMode: DesktopTouchMode, isFullscreen = false) {
  if (touchMode === "pan" && !isFullscreen) {
    return { scaleViewport: false, clipViewport: true, dragViewport: true };
  }
  if (touchMode === "pan") {
    return { scaleViewport: false, clipViewport: true, dragViewport: true };
  }
  return { scaleViewport: true, clipViewport: false, dragViewport: false };
}

export type KeyStep = { keysym: number; code: string | null };

export type VirtualKeyPreset = {
  id: string;
  label: string;
  title: string;
  sequence: KeyStep[];
};

const CTRL_L: KeyStep = { keysym: KeyTable.XK_Control_L ?? 0xffe3, code: "ControlLeft" };
const ALT_L: KeyStep = { keysym: KeyTable.XK_Alt_L ?? 0xffe9, code: "AltLeft" };

export const DESKTOP_VIRTUAL_KEYS: readonly VirtualKeyPreset[] = [
  {
    id: "esc",
    label: "Esc",
    title: "发送 Escape",
    sequence: [{ keysym: KeyTable.XK_Escape ?? 0xff1b, code: "Escape" }]
  },
  {
    id: "tab",
    label: "Tab",
    title: "发送 Tab",
    sequence: [{ keysym: KeyTable.XK_Tab ?? 0xff09, code: "Tab" }]
  },
  {
    id: "enter",
    label: "Enter",
    title: "发送回车",
    sequence: [{ keysym: KeyTable.XK_Return ?? 0xff0d, code: "Enter" }]
  },
  {
    id: "backspace",
    label: "⌫",
    title: "退格删除",
    sequence: [{ keysym: KeyTable.XK_BackSpace ?? 0xff08, code: "Backspace" }]
  },
  {
    id: "up",
    label: "↑",
    title: "方向上",
    sequence: [{ keysym: KeyTable.XK_Up ?? 0xff52, code: "ArrowUp" }]
  },
  {
    id: "down",
    label: "↓",
    title: "方向下",
    sequence: [{ keysym: KeyTable.XK_Down ?? 0xff54, code: "ArrowDown" }]
  },
  {
    id: "left",
    label: "←",
    title: "方向左",
    sequence: [{ keysym: KeyTable.XK_Left ?? 0xff51, code: "ArrowLeft" }]
  },
  {
    id: "right",
    label: "→",
    title: "方向右",
    sequence: [{ keysym: KeyTable.XK_Right ?? 0xff53, code: "ArrowRight" }]
  },
  {
    id: "ctrl-c",
    label: "Ctrl+C",
    title: "复制 / 中断",
    sequence: [CTRL_L, { keysym: 0x0063, code: "KeyC" }]
  },
  {
    id: "ctrl-v",
    label: "Ctrl+V",
    title: "粘贴",
    sequence: [CTRL_L, { keysym: 0x0076, code: "KeyV" }]
  },
  {
    id: "ctrl-a",
    label: "Ctrl+A",
    title: "全选",
    sequence: [CTRL_L, { keysym: 0x0061, code: "KeyA" }]
  },
  {
    id: "ctrl-l",
    label: "Ctrl+L",
    title: "聚焦浏览器地址栏",
    sequence: [CTRL_L, { keysym: 0x006c, code: "KeyL" }]
  },
  {
    id: "alt-tab",
    label: "Alt+Tab",
    title: "切换窗口",
    sequence: [ALT_L, { keysym: KeyTable.XK_Tab ?? 0xff09, code: "Tab" }]
  },
  {
    id: "pgup",
    label: "PgUp",
    title: "向上翻页",
    sequence: [{ keysym: KeyTable.XK_Page_Up ?? 0xff55, code: "PageUp" }]
  },
  {
    id: "pgdn",
    label: "PgDn",
    title: "向下翻页",
    sequence: [{ keysym: KeyTable.XK_Page_Down ?? 0xff56, code: "PageDown" }]
  }
];

export type KeySender = {
  sendKey(keysym: number, code: string | null, down?: boolean): void;
};

export function sendKeySequence(sender: KeySender, sequence: readonly KeyStep[]): void {
  if (!sequence.length) return;
  for (let i = 0; i < sequence.length - 1; i += 1) {
    const mod = sequence[i]!;
    sender.sendKey(mod.keysym, mod.code, true);
  }
  const target = sequence[sequence.length - 1]!;
  sender.sendKey(target.keysym, target.code, true);
  sender.sendKey(target.keysym, target.code, false);
  for (let i = sequence.length - 2; i >= 0; i -= 1) {
    const mod = sequence[i]!;
    sender.sendKey(mod.keysym, mod.code, false);
  }
}

export type DesktopModifierState = {
  ctrl?: boolean;
  alt?: boolean;
  shift?: boolean;
};

export function sendModifiedKey(
  sender: KeySender,
  target: KeyStep | string,
  mods: DesktopModifierState = {}
): boolean {
  const step: KeyStep | null =
    typeof target === "string"
      ? (() => {
          const normalized =
            (mods.ctrl || mods.alt) && !mods.shift && target.length === 1
              ? target.toLowerCase()
              : target;
          const keysym = charToX11Keysym(normalized);
          if (keysym === null) return null;
          const code =
            normalized.length === 1 && /^[a-z]$/i.test(normalized)
              ? `Key${normalized.toUpperCase()}`
              : null;
          return { keysym, code };
        })()
      : target;
  if (!step) return false;

  const sequence: KeyStep[] = [];
  if (mods.ctrl) sequence.push({ keysym: KeyTable.XK_Control_L, code: "ControlLeft" });
  if (mods.alt) sequence.push({ keysym: KeyTable.XK_Alt_L, code: "AltLeft" });
  if (mods.shift) sequence.push({ keysym: KeyTable.XK_Shift_L, code: "ShiftLeft" });
  sequence.push(step);
  sendKeySequence(sender, sequence);
  return true;
}

export function charToX11Keysym(char: string): number | null {
  if (!char) return null;
  if (char === "\n" || char === "\r") return KeyTable.XK_Return ?? 0xff0d;
  if (char === "\t") return KeyTable.XK_Tab ?? 0xff09;
  const codePoint = char.codePointAt(0);
  if (codePoint === undefined) return null;
  if (codePoint >= 0x20 && codePoint <= 0xff) return codePoint;
  if (codePoint > 0xff && codePoint <= 0x10ffff) return 0x01000000 + codePoint;
  return null;
}

export function sendTextKeystrokes(sender: KeySender, text: string, pressEnter = false): number {
  let count = 0;
  for (const char of text) {
    const keysym = charToX11Keysym(char);
    if (keysym === null) continue;
    sender.sendKey(keysym, null, true);
    sender.sendKey(keysym, null, false);
    count += 1;
  }
  if (pressEnter) {
    const enterKeysym = KeyTable.XK_Return ?? 0xff0d;
    sender.sendKey(enterKeysym, "Enter", true);
    sender.sendKey(enterKeysym, "Enter", false);
  }
  return count;
}

export function normalizeBrowserUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "about:blank";
  if (/^(https?:\/\/|about:blank$)/i.test(trimmed)) return trimmed;
  if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\d{1,3}(?:\.\d{1,3}){3})(:\d+)?(\/.*)?$/i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return `https://${trimmed}`;
}
