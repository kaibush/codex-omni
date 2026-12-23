import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FitAddon } from "@xterm/addon-fit";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import {
  Clipboard,
  Command,
  Copy,
  Delete,
  Download,
  Eraser,
  Keyboard,
  LoaderCircle,
  Maximize2,
  Minus,
  Plus,
  RefreshCw,
  Search,
  SquareTerminal
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/theme-provider";
import { api, terminalWsUrl } from "@/lib/api";
import { useRealtimeWsConnected } from "@/lib/realtime-ws";
import { copyTextToClipboard } from "@/lib/clipboard";
import type { Project, ProjectTerminal } from "@/types";
import {
  chromePointerMovedTooFar,
  encodeTerminalComposerChunks,
  isCoarsePointer,
  TERMINAL_COMPOSER_SUBMIT_DELAY_MS,
  isDuplicateChromeClick,
  isTouchLikePointer,
  joinVisibleLines,
  shouldFocusTerminalAfterChromeAction,
  shouldPreventChromePointerDefault,
  shouldSubmitTerminalKeyboard,
  terminalCopyPayload,
  terminalKeyboardFieldProps,
  attachTerminalTouchScroll,
  xtermTheme
} from "./terminal-chrome";

type TerminalList = { host: string; items: ProjectTerminal[] };
type SocketState = "connecting" | "connected" | "reconnecting" | "disconnected";

const controlCharacter = (key: string) => {
  const value = key.toUpperCase().charCodeAt(0);
  return String.fromCharCode(value & 31);
};

function TerminalViewport({
  terminal,
  compact = false,
  onTerminalChange
}: {
  terminal: ProjectTerminal;
  compact?: boolean;
  onTerminalChange: (terminalId: string, next: Partial<ProjectTerminal>) => void;
}) {
  const { resolvedTheme } = useTheme();
  const host = useRef<HTMLDivElement | null>(null);
  const xterm = useRef<Terminal | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const socket = useRef<WebSocket | null>(null);
  const [fontSize, setFontSize] = useState(() =>
    compact ? 11 : window.innerWidth < 640 ? 12 : 13
  );
  const fontSizeRef = useRef(fontSize);
  fontSizeRef.current = fontSize;
  const compactRef = useRef(compact);
  compactRef.current = compact;
  const [touchBarOpen, setTouchBarOpen] = useState(() => !compact || isCoarsePointer());
  const lastSeq = useRef(0);
  const pendingInput = useRef("");
  const reconnectTimer = useRef<number | null>(null);
  const reconnectAttempt = useRef(0);
  const pageVisibleRef = useRef(document.visibilityState === "visible");
  const ctrlRef = useRef(false);
  const altRef = useRef(false);
  const shiftRef = useRef(false);
  const stickyRef = useRef({ ctrl: false, alt: false, shift: false });
  const [ctrl, setCtrl] = useState(false);
  const [alt, setAlt] = useState(false);
  const [shift, setShift] = useState(false);
  const [sticky, setSticky] = useState({ ctrl: false, alt: false, shift: false });
  const [connection, setConnection] = useState<SocketState>("connecting");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchHits, setSearchHits] = useState<number[]>([]);
  const [searchIndex, setSearchIndex] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteDraft, setPasteDraft] = useState("");
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [keyboardDraft, setKeyboardDraft] = useState("");
  const lastPointerType = useRef<string | undefined>(undefined);
  const chromePointerStartX = useRef(0);
  const pasteAreaRef = useRef<HTMLTextAreaElement | null>(null);
  const keyboardRef = useRef<HTMLInputElement | null>(null);
  const keyboardComposing = useRef(false);
  const pendingSubmitTimer = useRef<number | null>(null);

  useEffect(() => {
    ctrlRef.current = ctrl;
  }, [ctrl]);
  useEffect(() => {
    altRef.current = alt;
  }, [alt]);
  useEffect(() => {
    shiftRef.current = shift;
  }, [shift]);
  useEffect(() => {
    stickyRef.current = sticky;
  }, [sticky]);
  useEffect(() => {
    if (pasteOpen) pasteAreaRef.current?.focus();
  }, [pasteOpen]);
  useEffect(() => {
    if (!keyboardOpen) {
      keyboardRef.current?.blur();
      return;
    }
    const timer = window.setTimeout(() => keyboardRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [keyboardOpen]);

  const sendInput = useCallback(
    (raw: string, applyLatchedModifiers = true) => {
      if (pendingSubmitTimer.current != null) {
        window.clearTimeout(pendingSubmitTimer.current);
        pendingSubmitTimer.current = null;
        const ws = socket.current;
        if (ws?.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: "terminal.input", terminalId: terminal.id, data: "\r" }));
        } else {
          pendingInput.current = `${pendingInput.current}\r`.slice(-64 * 1024);
        }
      }
      let data = raw;
      if (applyLatchedModifiers && shiftRef.current) {
        const arrows: Record<string, string> = {
          "\x1b[A": "\x1b[1;2A",
          "\x1b[B": "\x1b[1;2B",
          "\x1b[C": "\x1b[1;2C",
          "\x1b[D": "\x1b[1;2D"
        };
        if (arrows[raw]) data = arrows[raw];
        else if (raw.length === 1) data = raw.toUpperCase();
      }
      if (applyLatchedModifiers && ctrlRef.current && data.length === 1) {
        data = controlCharacter(data);
      }
      if (applyLatchedModifiers && altRef.current) data = `\x1b${data}`;
      if (applyLatchedModifiers) {
        if (ctrlRef.current && !stickyRef.current.ctrl) {
          ctrlRef.current = false;
          setCtrl(false);
        }
        if (altRef.current && !stickyRef.current.alt) {
          altRef.current = false;
          setAlt(false);
        }
        if (shiftRef.current && !stickyRef.current.shift) {
          shiftRef.current = false;
          setShift(false);
        }
      }
      const ws = socket.current;
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: "terminal.input", terminalId: terminal.id, data }));
        return;
      }
      pendingInput.current = `${pendingInput.current}${data}`.slice(-64 * 1024);
    },
    [terminal.id]
  );

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    lastSeq.current = 0;
    pendingInput.current = "";
    const instance = new Terminal({
      cursorBlink: true,
      cursorStyle: "bar",
      convertEol: false,
      fontFamily: '"JetBrains Mono", "SFMono-Regular", Consolas, "Liberation Mono", monospace',
      fontSize: fontSizeRef.current,
      lineHeight: compactRef.current ? 1.18 : 1.2,
      scrollback: 2_000,
      allowTransparency: false,
      theme: xtermTheme(resolvedTheme)
    });
    const fit = new FitAddon();
    fitAddonRef.current = fit;
    instance.loadAddon(fit);
    instance.open(element);
    xterm.current = instance;
    const detachTouchScroll = attachTerminalTouchScroll(element, () => xterm.current);
    const fitAndResize = () => {
      try {
        fit.fit();
        const ws = socket.current;
        if (ws?.readyState === WebSocket.OPEN && instance.cols >= 20 && instance.rows >= 5) {
          ws.send(
            JSON.stringify({
              type: "terminal.resize",
              terminalId: terminal.id,
              cols: instance.cols,
              rows: instance.rows
            })
          );
        }
      } catch {
        // The terminal can be momentarily hidden while switching workspace tabs.
      }
    };
    const resizeObserver = new ResizeObserver(fitAndResize);
    resizeObserver.observe(element);
    const dataSubscription = instance.onData((data) => sendInput(data));
    window.setTimeout(() => {
      fitAndResize();
      instance.focus();
    }, 0);

    let disposed = false;
    const connect = () => {
      if (disposed || !pageVisibleRef.current) return;
      setConnection(reconnectAttempt.current ? "reconnecting" : "connecting");
      const ws = new WebSocket(terminalWsUrl());
      socket.current = ws;
      ws.onopen = () => {
        if (disposed) return;
        reconnectAttempt.current = 0;
        setConnection("connected");
        ws.send(
          JSON.stringify({
            type: "terminal.subscribe",
            terminalId: terminal.id,
            lastSeq: lastSeq.current
          })
        );
        fitAndResize();
        if (pendingInput.current) {
          ws.send(
            JSON.stringify({
              type: "terminal.input",
              terminalId: terminal.id,
              data: pendingInput.current
            })
          );
          pendingInput.current = "";
        }
      };
      ws.onmessage = (event) => {
        const message = JSON.parse(String(event.data));
        if (message.terminalId && message.terminalId !== terminal.id) return;
        if (message.type === "terminal.snapshot") {
          if (!message.payload?.replay) {
            instance.reset();
            if (message.payload?.output) instance.write(String(message.payload.output));
          }
          if (typeof message.seq === "number") lastSeq.current = message.seq;
          if (message.payload?.terminal) onTerminalChange(terminal.id, message.payload.terminal);
        } else if (message.type === "terminal.output") {
          if (typeof message.seq === "number" && message.seq <= lastSeq.current) return;
          instance.write(String(message.payload?.data ?? ""));
          if (typeof message.seq === "number") lastSeq.current = message.seq;
        } else if (message.type === "terminal.exit") {
          onTerminalChange(terminal.id, {
            status: "exited",
            exitCode: message.payload?.exitCode ?? null,
            signal: message.payload?.signal ?? null,
            exitedAt: message.payload?.exitedAt ?? Date.now()
          });
          instance.write(
            `\r\n\x1b[90m[进程已退出：${message.payload?.exitCode ?? message.payload?.signal ?? "unknown"}]\x1b[0m\r\n`
          );
        } else if (message.type === "terminal.error") {
          instance.write(
            `\r\n\x1b[31m${String(message.payload?.message ?? "终端连接错误")}\x1b[0m\r\n`
          );
        }
      };
      ws.onclose = () => {
        if (disposed || !pageVisibleRef.current) return;
        socket.current = null;
        reconnectAttempt.current += 1;
        setConnection(reconnectAttempt.current >= 5 ? "disconnected" : "reconnecting");
        reconnectTimer.current = window.setTimeout(
          connect,
          Math.min(8000, 800 * 2 ** Math.min(reconnectAttempt.current - 1, 4))
        );
      };
      ws.onerror = () => {
        if (!disposed) setConnection("reconnecting");
      };
    };
    const onVisibilityChange = () => {
      const visible = document.visibilityState === "visible";
      pageVisibleRef.current = visible;
      if (!visible) {
        if (reconnectTimer.current !== null) window.clearTimeout(reconnectTimer.current);
        reconnectTimer.current = null;
        const ws = socket.current;
        socket.current = null;
        if (ws?.readyState === WebSocket.OPEN) ws.close();
        else if (ws?.readyState === WebSocket.CONNECTING) ws.onopen = () => ws.close();
        setConnection("disconnected");
      } else if (!disposed && !socket.current) {
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    connect();
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (pendingSubmitTimer.current != null) {
        window.clearTimeout(pendingSubmitTimer.current);
        pendingSubmitTimer.current = null;
      }
      if (reconnectTimer.current !== null) window.clearTimeout(reconnectTimer.current);
      resizeObserver.disconnect();
      detachTouchScroll();
      dataSubscription.dispose();
      const ws = socket.current;
      socket.current = null;
      if (ws?.readyState === WebSocket.OPEN) ws.close();
      else if (ws?.readyState === WebSocket.CONNECTING) ws.onopen = () => ws.close();
      instance.dispose();
      xterm.current = null;
    };
  }, [onTerminalChange, resolvedTheme, sendInput, terminal.id]);

  const toggleModifier = (key: "ctrl" | "alt" | "shift", stickyLock = false) => {
    const apply = (pressed: boolean, locked: boolean) => {
      setSticky((current) => ({ ...current, [key]: locked }));
      if (key === "ctrl") setCtrl(pressed);
      if (key === "alt") setAlt(pressed);
      if (key === "shift") setShift(pressed);
    };
    if (stickyLock) {
      const locked = !sticky[key];
      apply(locked, locked);
      return;
    }
    if (sticky[key]) {
      apply(false, false);
      return;
    }
    apply(!(key === "ctrl" ? ctrl : key === "alt" ? alt : shift), false);
  };

  const readBufferLines = () => {
    const buffer = xterm.current?.buffer.active;
    if (!buffer) return [];
    const lines: string[] = [];
    for (let index = 0; index < buffer.length; index += 1) {
      lines.push(buffer.getLine(index)?.translateToString(true) ?? "");
    }
    return lines;
  };

  const readVisibleBufferText = () => {
    const term = xterm.current;
    const buffer = term?.buffer.active;
    if (!term || !buffer) return "";
    const start = Math.max(0, buffer.viewportY);
    const lines: string[] = [];
    const end = Math.min(buffer.length, start + term.rows);
    for (let index = start; index < end; index += 1) {
      lines.push(buffer.getLine(index)?.translateToString(true) ?? "");
    }
    return joinVisibleLines(lines);
  };

  const focusTerminalIfAppropriate = () => {
    if (
      shouldFocusTerminalAfterChromeAction({
        pointerType: lastPointerType.current,
        coarsePointer: isCoarsePointer()
      })
    ) {
      xterm.current?.focus();
      return;
    }
    xterm.current?.blur();
  };

  const rememberChromePointer = (event: {
    preventDefault: () => void;
    pointerType: string;
    clientX: number;
  }) => {
    if (shouldPreventChromePointerDefault(event.pointerType)) event.preventDefault();
    lastPointerType.current = event.pointerType;
    chromePointerStartX.current = event.clientX;
    if (
      !shouldFocusTerminalAfterChromeAction({
        pointerType: event.pointerType,
        coarsePointer: isCoarsePointer()
      })
    ) {
      xterm.current?.blur();
    }
  };

  const chromeActivateProps = (activate: () => void, repeat = false) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      rememberChromePointer(event);
      if (isTouchLikePointer(event.pointerType) || !repeat) return;
      activate();
      const hold = window.setTimeout(() => {
        const timer = window.setInterval(activate, 50);
        const stop = () => {
          window.clearInterval(timer);
          window.clearTimeout(hold);
          event.currentTarget.releasePointerCapture(event.pointerId);
          event.currentTarget.removeEventListener("pointerup", stop);
          event.currentTarget.removeEventListener("pointercancel", stop);
          event.currentTarget.removeEventListener("pointerleave", stop);
        };
        event.currentTarget.addEventListener("pointerup", stop);
        event.currentTarget.addEventListener("pointercancel", stop);
        event.currentTarget.addEventListener("pointerleave", stop);
      }, 280);
      const cancel = () => {
        window.clearTimeout(hold);
        event.currentTarget.removeEventListener("pointerup", cancel);
        event.currentTarget.removeEventListener("pointercancel", cancel);
        event.currentTarget.removeEventListener("pointerleave", cancel);
      };
      event.currentTarget.addEventListener("pointerup", cancel);
      event.currentTarget.addEventListener("pointercancel", cancel);
      event.currentTarget.addEventListener("pointerleave", cancel);
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      if (repeat && !isTouchLikePointer(event.pointerType)) return;
      if (chromePointerMovedTooFar(chromePointerStartX.current, event.clientX)) return;
      activate();
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (repeat || event.detail > 0) return;
      activate();
    }
  });

  const modifierButtonProps = (key: "ctrl" | "alt" | "shift") => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      rememberChromePointer(event);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType === "mouse") return;
      if (chromePointerMovedTooFar(chromePointerStartX.current, event.clientX)) return;
      toggleModifier(key);
    },
    onClick: (event: MouseEvent<HTMLButtonElement>) => {
      if (isDuplicateChromeClick(event.detail, lastPointerType.current)) return;
      toggleModifier(key);
    },
    onDoubleClick: () => toggleModifier(key, true)
  });

  const copyFromTerminal = () => {
    const payload = terminalCopyPayload(
      xterm.current?.getSelection() ?? "",
      readVisibleBufferText()
    );
    if (!payload.text) {
      toast.error(payload.message);
      return;
    }
    void copyTextToClipboard(payload.text).then((copied) => {
      if (copied) toast.success(payload.message);
      else toast.error("复制失败");
    });
    focusTerminalIfAppropriate();
  };

  const openPasteOverlay = () => {
    setPasteDraft("");
    setPasteOpen(true);
  };

  const pasteIntoTerminal = () => {
    if (navigator.clipboard?.readText) {
      void navigator.clipboard
        .readText()
        .then((value) => {
          if (value) {
            sendInput(value, false);
            focusTerminalIfAppropriate();
            return;
          }
          openPasteOverlay();
        })
        .catch(() => openPasteOverlay());
      return;
    }
    openPasteOverlay();
  };

  const submitPasteOverlay = () => {
    const value = pasteDraft;
    setPasteOpen(false);
    setPasteDraft("");
    if (value) sendInput(value, false);
    focusTerminalIfAppropriate();
  };

  const submitKeyboard = () => {
    if (keyboardComposing.current) return;
    const chunks = encodeTerminalComposerChunks(keyboardDraft, true);
    setKeyboardDraft("");
    if (chunks[0]) sendInput(chunks[0], false);
    if (chunks.length > 1) {
      pendingSubmitTimer.current = window.setTimeout(() => {
        pendingSubmitTimer.current = null;
        sendInput(chunks[1]!, false);
      }, TERMINAL_COMPOSER_SUBMIT_DELAY_MS);
    }
    keyboardRef.current?.focus();
  };

  const jumpSearch = (hits: number[], index: number) => {
    const line = hits[index];
    if (line == null) return;
    xterm.current?.scrollToLine(line);
    setSearchIndex(index);
  };

  const runSearch = (value: string) => {
    setSearchQuery(value);
    const needle = value.trim().toLowerCase();
    if (!needle) {
      setSearchHits([]);
      setSearchIndex(0);
      return;
    }
    const hits = readBufferLines()
      .map((line, index) => (line.toLowerCase().includes(needle) ? index : -1))
      .filter((index) => index >= 0);
    setSearchHits(hits);
    jumpSearch(hits, 0);
  };

  const chromeKeyClass =
    "inline-flex h-10 min-w-10 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-border bg-background px-2 text-xs font-medium text-foreground select-none active:bg-muted dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:active:bg-white/15";
  const chromeIconClass =
    "inline-flex h-10 min-w-10 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-border bg-background px-2 text-foreground select-none active:bg-muted dark:border-white/15 dark:bg-white/5 dark:text-slate-200 dark:active:bg-white/15";
  const modifierClass = (pressed: boolean) =>
    `inline-flex h-10 min-w-14 shrink-0 touch-manipulation items-center justify-center gap-1 rounded-lg border px-2 text-xs font-medium select-none ${
      pressed
        ? "border-sky-500 bg-sky-500/15 text-sky-800 dark:border-sky-400 dark:bg-sky-400/20 dark:text-sky-100"
        : "border-border bg-background text-foreground dark:border-white/15 dark:bg-white/5 dark:text-slate-200"
    }`;

  const shortcut = (label: string, data: string, title?: string, repeat = false) => {
    const send = () => {
      sendInput(data, false);
      focusTerminalIfAppropriate();
    };
    return (
      <button
        type="button"
        className={chromeKeyClass}
        {...chromeActivateProps(send, repeat)}
        title={title ?? label}
        aria-label={title ?? label}
      >
        {label}
      </button>
    );
  };

  useEffect(() => {
    const instance = xterm.current;
    if (!instance) return;
    instance.options.fontSize = fontSize;
    try {
      fitAddonRef.current?.fit();
      const ws = socket.current;
      if (ws?.readyState === WebSocket.OPEN && instance.cols >= 20 && instance.rows >= 5) {
        ws.send(
          JSON.stringify({
            type: "terminal.resize",
            terminalId: terminal.id,
            cols: instance.cols,
            rows: instance.rows
          })
        );
      }
    } catch {
      // ignore if momentarily hidden
    }
  }, [fontSize, terminal.id]);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-background dark:bg-[#090d14]">
      <div
        className={
          compact
            ? "flex h-7 shrink-0 items-center justify-between gap-1 border-b border-border/80 bg-muted/65 px-2 text-[10.5px] text-muted-foreground dark:border-white/10 dark:bg-slate-950 dark:text-slate-300"
            : "flex min-h-10 shrink-0 items-center gap-2 border-b border-border bg-muted px-3 text-[11px] text-muted-foreground dark:border-white/10 dark:bg-slate-950 dark:text-slate-300"
        }
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            className={`size-1.5 shrink-0 rounded-full ${
              connection === "connected"
                ? "bg-emerald-500"
                : connection === "disconnected"
                  ? "bg-red-400"
                  : "animate-pulse bg-amber-400"
            }`}
          />
          <span className="truncate font-mono">
            {connection === "connected"
              ? compact
                ? `PID ${terminal.pid ?? "—"}`
                : `已连接 · PID ${terminal.pid ?? "—"}`
              : connection === "disconnected"
                ? "重连中"
                : "连接中"}
          </span>
        </div>
        {!compact ? (
          <span
            className="ml-auto hidden truncate font-mono text-muted-foreground sm:block dark:text-slate-500"
            title={terminal.cwd}
          >
            {terminal.cwd}
          </span>
        ) : null}
        <div className="flex shrink-0 items-center gap-0.5">
          {compact ? (
            <>
              <button
                type="button"
                className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                title="缩小字号"
                aria-label="缩小终端字号"
                onClick={() => setFontSize((s) => Math.max(9, s - 1))}
              >
                <Minus className="size-3" />
              </button>
              <span className="min-w-4 text-center font-mono text-[10px] tabular-nums">
                {fontSize}
              </span>
              <button
                type="button"
                className="grid size-5 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                title="放大字号"
                aria-label="放大终端字号"
                onClick={() => setFontSize((s) => Math.min(16, s + 1))}
              >
                <Plus className="size-3" />
              </button>
              <span aria-hidden="true" className="mx-0.5 h-3 w-px bg-border" />
              <button
                type="button"
                className="rounded px-1 py-0.5 font-mono text-[10px] text-muted-foreground hover:bg-destructive/12 hover:text-destructive"
                title="发送 Ctrl+C 中断"
                aria-label="发送 Ctrl+C"
                {...chromeActivateProps(() => {
                  sendInput(controlCharacter("C"), false);
                  focusTerminalIfAppropriate();
                })}
              >
                ^C
              </button>
              <button
                type="button"
                className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                title="清屏（Ctrl+L）"
                aria-label="清屏"
                {...chromeActivateProps(() => {
                  sendInput("\x0c", false);
                  focusTerminalIfAppropriate();
                })}
              >
                <Eraser className="size-3" />
              </button>
              <button
                type="button"
                className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                title="复制"
                aria-label="复制终端内容"
                {...chromeActivateProps(copyFromTerminal)}
              >
                <Copy className="size-3" />
              </button>
              <button
                type="button"
                className="grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                title="粘贴"
                aria-label="粘贴"
                {...chromeActivateProps(pasteIntoTerminal)}
              >
                <Clipboard className="size-3" />
              </button>
              <button
                type="button"
                aria-pressed={touchBarOpen}
                className={`grid size-6 place-items-center rounded transition-colors ${
                  touchBarOpen
                    ? "bg-primary/15 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
                title={touchBarOpen ? "收起虚拟快捷键栏" : "展开虚拟快捷键栏"}
                aria-label="切换虚拟快捷键栏"
                onClick={() => setTouchBarOpen((v) => !v)}
              >
                <Keyboard className="size-3" />
              </button>
            </>
          ) : null}
          <button
            type="button"
            className={
              compact
                ? "grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                : "grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-accent dark:text-slate-300 dark:hover:bg-white/10"
            }
            aria-label="搜索终端输出"
            {...chromeActivateProps(() => setSearchOpen((value) => !value))}
          >
            <Search className={compact ? "size-3" : "size-3.5"} />
          </button>
          <button
            type="button"
            className={
              compact
                ? "grid size-6 place-items-center rounded text-muted-foreground hover:bg-accent hover:text-foreground"
                : "grid size-7 place-items-center rounded-lg text-muted-foreground hover:bg-accent dark:text-slate-300 dark:hover:bg-white/10"
            }
            aria-label="下载终端输出"
            {...chromeActivateProps(() => {
              const blob = new Blob([readBufferLines().join("\n")], {
                type: "text/plain;charset=utf-8"
              });
              const url = URL.createObjectURL(blob);
              const link = document.createElement("a");
              link.href = url;
              link.download = `${terminal.name || "terminal"}.log`;
              document.body.append(link);
              link.click();
              link.remove();
              URL.revokeObjectURL(url);
            })}
          >
            <Download className={compact ? "size-3" : "size-3.5"} />
          </button>
        </div>
      </div>
      {searchOpen ? (
        <div className="flex items-center gap-2 border-b border-border bg-muted px-3 py-2 dark:border-white/10 dark:bg-slate-950">
          <input
            value={searchQuery}
            onChange={(event) => runSearch(event.target.value)}
            placeholder="搜索终端输出"
            className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-background px-2 text-xs text-foreground outline-none dark:border-white/15 dark:bg-white/5 dark:text-slate-100"
          />
          <span className="text-[10px] text-muted-foreground dark:text-slate-400">
            {searchHits.length ? `${searchIndex + 1}/${searchHits.length}` : "无匹配"}
          </span>
          <button
            type="button"
            className="rounded-lg px-2 text-xs text-muted-foreground dark:text-slate-300"
            {...chromeActivateProps(() =>
              jumpSearch(
                searchHits,
                (searchIndex - 1 + searchHits.length) % Math.max(searchHits.length, 1)
              )
            )}
          >
            上一个
          </button>
          <button
            type="button"
            className="rounded-lg px-2 text-xs text-muted-foreground dark:text-slate-300"
            {...chromeActivateProps(() =>
              jumpSearch(searchHits, (searchIndex + 1) % Math.max(searchHits.length, 1))
            )}
          >
            下一个
          </button>
        </div>
      ) : null}
      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={host} className="min-h-0 flex-1 touch-none overscroll-contain overflow-hidden p-2 sm:p-3" />
        {pasteOpen ? (
          <div className="absolute inset-x-2 bottom-2 z-10 rounded-lg border border-border bg-background p-3 shadow-lg dark:border-white/10 dark:bg-[#090d14]">
            <label
              className="mb-1.5 block text-xs text-muted-foreground"
              htmlFor="terminal-paste-input"
            >
              粘贴到终端
            </label>
            <textarea
              id="terminal-paste-input"
              ref={pasteAreaRef}
              value={pasteDraft}
              autoFocus
              rows={4}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="长按此处粘贴"
              onChange={(event) => setPasteDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  setPasteOpen(false);
                }
              }}
              className="h-24 w-full resize-none rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-foreground outline-none dark:border-white/15 dark:bg-white/5 dark:text-slate-100"
            />
            <div className="mt-2 flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                {...chromeActivateProps(() => {
                  setPasteOpen(false);
                  setPasteDraft("");
                })}
              >
                取消
              </Button>
              <Button type="button" size="sm" {...chromeActivateProps(submitPasteOverlay)}>
                发送
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      {touchBarOpen ? (
        <div
          className={
            compact
              ? "shrink-0 border-t border-border bg-muted/75 px-2 py-1.5 dark:border-white/10 dark:bg-slate-950"
              : "shrink-0 border-t border-border bg-muted px-2 py-2 pb-[max(.5rem,env(safe-area-inset-bottom))] dark:border-white/10 dark:bg-slate-950"
          }
        >
          <div
            className={
              compact
                ? "flex flex-wrap items-center gap-1 [&_button]:h-7 [&_button]:min-w-0 [&_button]:px-2 [&_button]:text-[11px]"
                : "flex items-center gap-1.5"
            }
          >
            <button
              type="button"
              className={modifierClass(keyboardOpen)}
              aria-pressed={keyboardOpen}
              title={keyboardOpen ? "收起输入键盘" : "打开输入键盘"}
              aria-label={keyboardOpen ? "收起输入键盘" : "打开输入键盘"}
              {...chromeActivateProps(() => setKeyboardOpen((value) => !value))}
            >
              <Keyboard className="size-3.5" /> {keyboardOpen ? "收起" : "输入"}
            </button>
            <div
              className={
                compact
                  ? "contents"
                  : "flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-contain touch-pan-x pb-1 [scrollbar-width:none] [-webkit-overflow-scrolling:touch] [&::-webkit-scrollbar]:hidden"
              }
            >
            <button
              type="button"
              className={modifierClass(ctrl)}
              aria-pressed={ctrl}
              title={sticky.ctrl ? "Ctrl 连续锁定" : "Ctrl"}
              {...modifierButtonProps("ctrl")}
            >
              Ctrl{sticky.ctrl ? " *" : ""}
            </button>
            <button
              type="button"
              className={modifierClass(alt)}
              aria-pressed={alt}
              title={sticky.alt ? "Alt 连续锁定" : "Alt"}
              {...modifierButtonProps("alt")}
            >
              <Command className="size-3.5" /> Alt{sticky.alt ? " *" : ""}
            </button>
            <button
              type="button"
              className={modifierClass(shift)}
              aria-pressed={shift}
              title={sticky.shift ? "Shift 连续锁定" : "Shift"}
              {...modifierButtonProps("shift")}
            >
              Shift{sticky.shift ? " *" : ""}
            </button>
            {shortcut("Esc", "\x1b")}
            {shortcut("Tab", "\t")}
            {shortcut("←", "\x1b[D", "方向左", true)}
            {shortcut("↑", "\x1b[A", "方向上", true)}
            {shortcut("↓", "\x1b[B", "方向下", true)}
            {shortcut("→", "\x1b[C", "方向右", true)}
            {shortcut("Home", "\x1b[H")}
            {shortcut("End", "\x1b[F")}
            {(["C", "D", "Z", "L", "A", "E", "R", "W", "U", "K"] as const).map((key) =>
              shortcut(`^${key}`, controlCharacter(key), `Ctrl+${key}`)
            )}
            <button
              type="button"
              className={chromeIconClass}
              title="复制"
              aria-label="复制终端内容"
              {...chromeActivateProps(copyFromTerminal)}
            >
              <Copy className="size-4" />
            </button>
            <button
              type="button"
              className={chromeIconClass}
              title="粘贴"
              aria-label="粘贴"
              {...chromeActivateProps(pasteIntoTerminal)}
            >
              <Clipboard className="size-4" />
            </button>
            <button
              type="button"
              className={chromeIconClass}
              title="清屏（Ctrl+L）"
              aria-label="清屏"
              {...chromeActivateProps(() => {
                sendInput("\x0c", false);
                focusTerminalIfAppropriate();
              })}
            >
              <Eraser className="size-4" />
            </button>
          </div>
        </div>
        {keyboardOpen ? (
          <form
            className="mt-1.5 flex items-center gap-1.5"
            onSubmit={(event) => {
              event.preventDefault();
              submitKeyboard();
            }}
          >
            <input
              {...terminalKeyboardFieldProps}
              ref={keyboardRef}
              value={keyboardDraft}
              placeholder="中英文输入"
              aria-label="终端输入键盘"
              className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-background px-3 text-base text-foreground outline-none dark:border-white/15 dark:bg-white/5 dark:text-slate-100"
              onChange={(event) => setKeyboardDraft(event.target.value)}
              onCompositionStart={() => {
                keyboardComposing.current = true;
              }}
              onCompositionEnd={() => {
                keyboardComposing.current = false;
              }}
              onKeyDown={(event) => {
                if (
                  !shouldSubmitTerminalKeyboard({
                    key: event.key,
                    shiftKey: event.shiftKey,
                    isComposing: event.nativeEvent.isComposing || keyboardComposing.current,
                    keyCode: event.nativeEvent.keyCode
                  })
                )
                  return;
                event.preventDefault();
                submitKeyboard();
              }}
            />
            <button type="submit" className={chromeKeyClass} aria-label="发送到终端">
              发送
            </button>
          </form>
        ) : null}
      </div>
      ) : null}
    </div>
  );
}

export function TerminalPanel({
  project,
  requestedTerminalId,
  compact = false,
  onOpenFullTerminal
}: {
  project: Project;
  requestedTerminalId?: string;
  compact?: boolean;
  onOpenFullTerminal?: (() => void) | undefined;
}) {
  const queryClient = useQueryClient();
  const wsConnected = useRealtimeWsConnected();
  const [selectedId, setSelectedId] = useState(requestedTerminalId ?? "");
  const terminals = useQuery({
    queryKey: ["terminals", project.id],
    queryFn: () => api<TerminalList>(`/api/projects/${project.id}/terminals`),
    refetchInterval: wsConnected ? false : 10_000
  });
  const create = useMutation({
    mutationFn: () =>
      api<ProjectTerminal>(`/api/projects/${project.id}/terminals`, {
        method: "POST",
        body: JSON.stringify({})
      }),
    onSuccess: (created) => {
      queryClient.setQueryData<TerminalList>(["terminals", project.id], (current) => ({
        host: current?.host ?? location.hostname,
        items: [...(current?.items ?? []), created]
      }));
      void queryClient.invalidateQueries({ queryKey: ["terminal-processes"] });
      setSelectedId(created.id);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "创建终端失败")
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<{ ok: boolean }>(`/api/terminals/${id}`, { method: "DELETE" }),
    onSuccess: (_result, id) => {
      const remaining = (terminals.data?.items ?? []).filter((terminal) => terminal.id !== id);
      queryClient.setQueryData<TerminalList>(["terminals", project.id], (current) => ({
        host: current?.host ?? location.hostname,
        items: remaining
      }));
      void queryClient.invalidateQueries({ queryKey: ["terminal-processes"] });
      if (selectedId === id) setSelectedId(remaining[0]?.id ?? "");
    }
  });
  const items = terminals.data?.items ?? [];
  const selected = items.find((terminal) => terminal.id === selectedId) ?? items[0] ?? null;

  useEffect(() => {
    if (requestedTerminalId) setSelectedId(requestedTerminalId);
  }, [requestedTerminalId]);

  useEffect(() => {
    if (!selectedId && items[0]) setSelectedId(items[0].id);
    if (selectedId && items.length && !items.some((terminal) => terminal.id === selectedId))
      setSelectedId(items[0]?.id ?? "");
  }, [items, selectedId]);

  const updateTerminal = useCallback(
    (terminalId: string, next: Partial<ProjectTerminal>) => {
      queryClient.setQueryData<TerminalList>(["terminals", project.id], (current) =>
        current
          ? {
              ...current,
              items: current.items.map((terminal) =>
                terminal.id === terminalId ? { ...terminal, ...next } : terminal
              )
            }
          : current
      );
    },
    [project.id, queryClient]
  );

  return (
    <section className="flex h-full min-h-0 flex-col bg-background">
      <div
        className={
          compact
            ? "flex h-9 shrink-0 items-center gap-1.5 border-b border-border px-2"
            : "flex h-11 shrink-0 items-center gap-2 border-b border-border px-2 sm:px-3"
        }
      >
        <SquareTerminal className={compact ? "size-3.5 shrink-0 text-primary" : "ml-1 size-4 shrink-0 text-primary"} />
        <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {items.map((terminal) => (
            <div
              key={terminal.id}
              className={`flex shrink-0 items-center rounded-lg border text-xs ${
                compact ? "h-6.5 text-[11px]" : "h-8"
              } ${
                selected?.id === terminal.id
                  ? "border-primary/30 bg-primary/10 text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-accent"
              }`}
            >
              <button
                type="button"
                className="flex h-full items-center gap-1.5 px-2"
                onClick={() => setSelectedId(terminal.id)}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    terminal.status === "running" ? "bg-emerald-500" : "bg-muted-foreground"
                  }`}
                />
                <span className="max-w-24 truncate">{terminal.name}</span>
              </button>
              <button
                type="button"
                className={`grid place-items-center rounded-r-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive ${
                  compact ? "size-6" : "size-7"
                }`}
                aria-label={`关闭 ${terminal.name}`}
                onClick={() => {
                  if (
                    terminal.status === "running" &&
                    !window.confirm(`结束「${terminal.name}」？`)
                  )
                    return;
                  remove.mutate(terminal.id);
                }}
              >
                <Delete className="size-3" />
              </button>
            </div>
          ))}
        </div>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={compact ? "size-6.5 shrink-0" : "size-8 shrink-0"}
          onClick={() => create.mutate()}
          disabled={create.isPending}
          aria-label="新建终端"
          title="新建终端"
        >
          {create.isPending ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Plus className={compact ? "size-3.5" : "size-4"} />
          )}
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className={compact ? "size-6.5 shrink-0" : "size-8 shrink-0"}
          onClick={() => void terminals.refetch()}
          aria-label="刷新终端列表"
          title="刷新终端列表"
        >
          <RefreshCw
            className={`${compact ? "size-3.5" : "size-4"} ${terminals.isFetching ? "animate-spin" : ""}`}
          />
        </Button>
        {compact && onOpenFullTerminal ? (
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="size-6.5 shrink-0"
            onClick={onOpenFullTerminal}
            aria-label="全屏终端"
            title="在全屏终端页签打开"
          >
            <Maximize2 className="size-3.5" />
          </Button>
        ) : null}
      </div>
      {terminals.isPending ? (
        <div className="grid min-h-0 flex-1 place-items-center text-sm text-muted-foreground">
          <span className="flex items-center gap-2">
            <LoaderCircle className="size-4 animate-spin" /> 正在读取终端
          </span>
        </div>
      ) : selected ? (
        <TerminalViewport
          key={selected.id}
          terminal={selected}
          compact={compact}
          onTerminalChange={updateTerminal}
        />
      ) : (
        <div className="grid min-h-0 flex-1 place-items-center px-6 text-center">
          <div>
            <span className="mx-auto grid size-14 place-items-center rounded-2xl bg-muted text-muted-foreground">
              <SquareTerminal className="size-6" />
            </span>
            <h2 className="mt-4 text-sm font-semibold">打开工程终端</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              终端进程在 Server 中持续运行，刷新或临时断网后会重新接入。
            </p>
            <Button
              className="mt-4"
              size="sm"
              onClick={() => create.mutate()}
              disabled={create.isPending}
            >
              {create.isPending ? (
                <LoaderCircle className="size-4 animate-spin" />
              ) : (
                <Plus className="size-4" />
              )}
              新建终端
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
