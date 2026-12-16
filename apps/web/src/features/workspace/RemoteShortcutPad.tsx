import { useRef, useState } from "react";
import { Clipboard, Copy, Eraser } from "lucide-react";
import {
  DESKTOP_KEYSYM,
  type DesktopModifierState,
  type KeyStep
} from "./desktop-panel";

export type ShortcutModifierKey = "ctrl" | "alt" | "shift";

const chromeIconClass =
  "inline-flex h-8 min-w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-border bg-background px-2 text-foreground select-none active:bg-muted dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:active:bg-white/15";

const padKeyClass =
  "inline-flex h-8 min-w-0 w-full touch-manipulation items-center justify-center rounded-lg border border-border bg-background px-1 text-[11px] font-medium text-foreground select-none active:bg-muted dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:active:bg-white/15";

const modifierClass = (pressed: boolean) =>
  `inline-flex h-8 min-w-0 w-full shrink-0 touch-manipulation items-center justify-center gap-1 rounded-lg border px-1 text-[11px] font-medium select-none ${
    pressed
      ? "border-sky-500 bg-sky-500/15 text-sky-800 dark:border-sky-400 dark:bg-sky-400/20 dark:text-sky-100"
      : "border-border bg-background text-foreground dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
  }`;

/**
 * Shared compact shortcut pad matching TerminalChatPanel's shortcutPad design
 * (Ctrl / Alt / Shift modifiers, single-char chord input, navigation/control keys,
 * and clipboard/clear actions).
 */
export function RemoteShortcutPad({
  modifiers,
  onToggleModifier,
  onSendKey,
  onSendChar,
  onInsertNewline,
  onSendCtrlAltDel,
  onCopyClipboard,
  onPasteClipboard,
  hasRemoteClipboard = false
}: {
  modifiers: Required<DesktopModifierState>;
  onToggleModifier: (mod: ShortcutModifierKey) => void;
  onSendKey: (step: KeyStep, extraMods?: DesktopModifierState) => void;
  onSendChar: (char: string) => void;
  onInsertNewline: () => void;
  onSendCtrlAltDel: () => void;
  onCopyClipboard: () => void;
  onPasteClipboard: () => void;
  hasRemoteClipboard?: boolean;
}) {
  const [comboDraft, setComboDraft] = useState("");
  const comboComposing = useRef(false);
  const comboKeySent = useRef(false);

  const modifierChord = [
    modifiers.ctrl ? "Ctrl" : "",
    modifiers.alt ? "Alt" : "",
    modifiers.shift ? "Shift" : ""
  ]
    .filter(Boolean)
    .join("+");

  const sendComboValue = (value: string) => {
    for (const ch of value) {
      onSendChar(ch);
    }
    setComboDraft("");
  };

  return (
    <div className="flex w-[18rem] flex-col gap-1.5 p-2">
      <div className="grid grid-cols-3 gap-1">
        {(
          [
            { key: "ctrl", label: "Ctrl", title: "Ctrl：点按后输入字母，例如 A 发送 Ctrl+A" },
            { key: "alt", label: "Alt", title: "Alt：点按后输入字母，例如 Tab 切换窗口" },
            { key: "shift", label: "Shift", title: "Shift：点按后输入字母或方向键" }
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            className={modifierClass(modifiers[item.key])}
            aria-pressed={modifiers[item.key]}
            title={item.title}
            onClick={() => onToggleModifier(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <label className="flex h-8 items-center rounded-lg border border-border bg-background px-2 dark:border-white/15 dark:bg-white/5">
        {modifierChord ? (
          <span className="mr-1 shrink-0 text-[11px] font-medium text-sky-700 dark:text-sky-300">
            {modifierChord}+
          </span>
        ) : null}
        <input
          value={comboDraft}
          aria-label={
            modifierChord ? `输入字符发送 ${modifierChord} 组合键` : "输入字符立即发送到桌面"
          }
          placeholder={modifierChord ? "输入 A" : "输入字符，例如 A"}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent text-base outline-none sm:text-sm"
          onCompositionStart={() => {
            comboComposing.current = true;
          }}
          onCompositionEnd={(event) => {
            comboComposing.current = false;
            sendComboValue(event.currentTarget.value);
          }}
          onChange={(event) => {
            const next = event.target.value;
            if (comboKeySent.current) {
              comboKeySent.current = false;
              setComboDraft("");
              return;
            }
            if (comboComposing.current) {
              setComboDraft(next);
              return;
            }
            if (!next) {
              setComboDraft("");
              return;
            }
            sendComboValue(next);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || comboComposing.current) return;
            if (event.key === "Enter") {
              event.preventDefault();
              onSendKey({ keysym: DESKTOP_KEYSYM.XK_Return, code: "Enter" });
              return;
            }
            if (event.key.length === 1 && !event.metaKey) {
              event.preventDefault();
              comboKeySent.current = true;
              onSendChar(event.key);
              setComboDraft("");
            }
          }}
        />
      </label>

      <p className="px-0.5 text-[11px] leading-4 text-muted-foreground">
        {modifierChord
          ? `${modifierChord} 已按下，输入 A 即发送 ${modifierChord}+A`
          : "先点 Ctrl / Alt / Shift，再输入字符发送组合键"}
      </p>

      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          className={padKeyClass}
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Escape, code: "Escape" })}
        >
          Esc
        </button>
        <button
          type="button"
          className={padKeyClass}
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Tab, code: "Tab" })}
        >
          Tab
        </button>
        <button
          type="button"
          className={padKeyClass}
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Home, code: "Home" })}
        >
          Home
        </button>
        <button
          type="button"
          className={padKeyClass}
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_End, code: "End" })}
        >
          End
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          className={padKeyClass}
          aria-label="方向左"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Left, code: "ArrowLeft" })}
        >
          ←
        </button>
        <button
          type="button"
          className={padKeyClass}
          aria-label="方向上"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Up, code: "ArrowUp" })}
        >
          ↑
        </button>
        <button
          type="button"
          className={padKeyClass}
          aria-label="方向下"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Down, code: "ArrowDown" })}
        >
          ↓
        </button>
        <button
          type="button"
          className={padKeyClass}
          aria-label="方向右"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Right, code: "ArrowRight" })}
        >
          →
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          className={padKeyClass}
          title="在输入框换行，不立即发送。相当于 Shift+Enter"
          aria-label="换行"
          onClick={onInsertNewline}
        >
          换行
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="向桌面发送回车"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Return, code: "Enter" })}
        >
          回车
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="退格"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_BackSpace, code: "Backspace" })}
        >
          退格
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="Alt+Tab 切换窗口"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Tab, code: "Tab" }, { alt: true })}
        >
          Alt+Tab
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          className={padKeyClass}
          title="Ctrl+C 复制 / 中断"
          onClick={() => onSendKey({ keysym: 0x0063, code: "KeyC" }, { ctrl: true })}
        >
          ^C
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="Ctrl+V 粘贴"
          onClick={() => onSendKey({ keysym: 0x0076, code: "KeyV" }, { ctrl: true })}
        >
          ^V
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="Ctrl+A 全选"
          onClick={() => onSendKey({ keysym: 0x0061, code: "KeyA" }, { ctrl: true })}
        >
          ^A
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="Ctrl+L 聚焦地址栏 / 清屏"
          onClick={() => onSendKey({ keysym: 0x006c, code: "KeyL" }, { ctrl: true })}
        >
          ^L
        </button>
      </div>

      <div className="grid grid-cols-4 gap-1">
        <button
          type="button"
          className={padKeyClass}
          title="上一页"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Page_Up, code: "PageUp" })}
        >
          PgUp
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="下一页"
          onClick={() => onSendKey({ keysym: DESKTOP_KEYSYM.XK_Page_Down, code: "PageDown" })}
        >
          PgDn
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="Ctrl+Z 撤销"
          onClick={() => onSendKey({ keysym: 0x007a, code: "KeyZ" }, { ctrl: true })}
        >
          ^Z
        </button>
        <button
          type="button"
          className={padKeyClass}
          title="发送 Ctrl+Alt+Del"
          onClick={onSendCtrlAltDel}
        >
          C+A+D
        </button>
      </div>

      <div className="grid grid-cols-3 gap-1 border-t border-border pt-1 dark:border-white/10">
        <button
          type="button"
          className={`${chromeIconClass} min-w-0 w-full`}
          title={hasRemoteClipboard ? "复制远程剪贴板到本机" : "复制远程剪贴板（暂无内容）"}
          aria-label="复制远程剪贴板"
          onClick={onCopyClipboard}
        >
          <Copy className="size-4" />
        </button>
        <button
          type="button"
          className={`${chromeIconClass} min-w-0 w-full`}
          title="读取本机剪贴板并粘贴到桌面"
          aria-label="粘贴到桌面"
          onClick={onPasteClipboard}
        >
          <Clipboard className="size-4" />
        </button>
        <button
          type="button"
          className={`${chromeIconClass} min-w-0 w-full`}
          title="清屏（Ctrl+L）"
          aria-label="清屏"
          onClick={() => onSendKey({ keysym: 0x006c, code: "KeyL" }, { ctrl: true })}
        >
          <Eraser className="size-4" />
        </button>
      </div>
    </div>
  );
}
