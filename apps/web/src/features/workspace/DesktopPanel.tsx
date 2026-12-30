import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RFB from "@novnc/novnc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  Check,
  Clipboard,
  Command,
  Copy,
  CornerDownLeft,
  Eye,
  FileText,
  Globe,
  Hand,
  Keyboard,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Monitor,
  MoreHorizontal,
  MousePointerClick,
  PanelBottomClose,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Scan,
  Send,
  Smartphone,
  SquareTerminal,
  X
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { SlidingSegmentedControl } from "@/components/ui/motion-primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api, desktopWsUrl } from "@/lib/api";
import { appHomeUrl } from "@/lib/deployment";
import { useRealtimeWsConnected } from "@/lib/realtime-ws";
import { copyTextToClipboard } from "@/lib/clipboard";
import { formatUptime } from "@/lib/utils";
import type { DesktopStatus } from "@/types";
import {
  COMPOSER_DOCK_CLASS,
  COMPOSER_ICON_BUTTON_CLASS,
  COMPOSER_SHELL_CLASS,
  COMPOSER_TEXTAREA_CLASS,
  COMPOSER_WIDTH_CLASS
} from "./composer-layout";
import {
  DESKTOP_AUTO_RESOLUTION,
  DESKTOP_INSTALL_COMMAND,
  DESKTOP_KEYSYM,
  DESKTOP_RESOLUTION_OPTIONS,
  isResolutionAspectMismatch,
  measureFitResolution,
  normalizeBrowserUrl,
  rfbViewportOptions,
  sendModifiedKey,
  sendTextKeystrokes,
  type DesktopModifierState,
  type DesktopTouchMode,
  type KeyStep
} from "./desktop-panel";
import { RemoteShortcutPad, type ShortcutModifierKey } from "./RemoteShortcutPad";
import { insertComposerNewline, shouldSubmitTerminalKeyboard } from "./terminal-chrome";

type VncConnectionState = "idle" | "connecting" | "connected" | "disconnected";

const LAUNCH_PRESETS = DESKTOP_RESOLUTION_OPTIONS.filter((item) => item.value !== "2560x1440");
const DEFAULT_PROXY_ADDRESS = "http://127.0.0.1:7890";

function browserProxyChanged(current: string | null, next: string | null) {
  if (next === null) return current !== null;
  try {
    const url = new URL(next);
    return `${url.protocol}//${url.host.toLowerCase()}` !== current;
  } catch {
    return false;
  }
}

function statusTone(status: DesktopStatus["status"] | undefined, vnc: VncConnectionState) {
  if (status === "running" && vnc === "connected") {
    return {
      dot: "bg-emerald-500",
      text: "text-emerald-700 dark:text-emerald-400",
      label: "已连接"
    };
  }
  if (status === "running") {
    return {
      dot: "bg-amber-500 animate-pulse",
      text: "text-amber-700 dark:text-amber-400",
      label: vnc === "connecting" ? "连接中" : "运行中"
    };
  }
  if (status === "starting" || status === "stopping") {
    return {
      dot: "bg-amber-500 animate-pulse",
      text: "text-amber-700 dark:text-amber-400",
      label: status === "starting" ? "启动中" : "停止中"
    };
  }
  if (status === "error") {
    return {
      dot: "bg-destructive",
      text: "text-destructive",
      label: "异常"
    };
  }
  return {
    dot: "bg-muted-foreground/45",
    text: "text-muted-foreground",
    label: "未启动"
  };
}

export function DesktopPanel({
  projectId,
  defaultResolution,
  active = true
}: {
  projectId?: string;
  defaultResolution?: string | undefined;
  active?: boolean;
}) {
  const queryClient = useQueryClient();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const vncMountRef = useRef<HTMLDivElement | null>(null);
  const rfbRef = useRef<RFB | null>(null);
  const lineRef = useRef<HTMLTextAreaElement | null>(null);
  const lineComposing = useRef(false);
  const urlInputRef = useRef<HTMLInputElement | null>(null);
  const shortcutPanelRef = useRef<HTMLDivElement | null>(null);
  const shortcutButtonRef = useRef<HTMLSpanElement | null>(null);

  const [isMobileLayout, setIsMobileLayout] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1440,
    height: typeof window !== "undefined" ? Math.max(480, window.innerHeight - 96) : 900
  }));
  const [selectedResolution, setSelectedResolution] = useState<string>(() => {
    if (
      defaultResolution &&
      defaultResolution !== "1440x900" &&
      defaultResolution !== DESKTOP_AUTO_RESOLUTION
    ) {
      return defaultResolution;
    }
    return DESKTOP_AUTO_RESOLUTION;
  });
  const [touchMode, setTouchMode] = useState<DesktopTouchMode>("tap");
  const [viewOnly, setViewOnly] = useState(false);
  const [vncState, setVncState] = useState<VncConnectionState>("idle");
  const [vncNotice, setVncNotice] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Unified composer & shortcut pad state (mirrors TerminalChatPanel)
  const [composerOpen, setComposerOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [autoEnter, setAutoEnter] = useState(true);
  const [typeByKey, setTypeByKey] = useState(false);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  const [modifiers, setModifiers] = useState<Required<DesktopModifierState>>({
    ctrl: false,
    alt: false,
    shift: false
  });

  const [browserBarOpen, setBrowserBarOpen] = useState(false);
  const workbenchUrl =
    typeof window === "undefined"
      ? "about:blank"
      : new URL(appHomeUrl(), window.location.origin).href;
  const [browserUrl, setBrowserUrl] = useState(workbenchUrl);
  const [browserMode, setBrowserMode] = useState<"direct" | "proxy">("direct");
  const [browserProxyAddress, setBrowserProxyAddress] = useState(DEFAULT_PROXY_ADDRESS);
  const [remoteClipboard, setRemoteClipboard] = useState("");
  const [logsOpen, setLogsOpen] = useState(false);
  const [desktopTitle, setDesktopTitle] = useState("");
  const [dismissedMismatchRes, setDismissedMismatchRes] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobileLayout(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const update = () => {
      const rect = node.getBoundingClientRect();
      if (rect.width >= 160 && rect.height >= 160) {
        setStageSize((prev) =>
          Math.abs(prev.width - rect.width) > 4 || Math.abs(prev.height - rect.height) > 4
            ? { width: Math.round(rect.width), height: Math.round(rect.height) }
            : prev
        );
      }
    };
    update();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [active, composerOpen]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  useEffect(() => {
    if (!shortcutOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (
        shortcutPanelRef.current?.contains(target) ||
        shortcutButtonRef.current?.contains(target)
      ) {
        return;
      }
      setShortcutOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [shortcutOpen]);

  const fitResolution = useMemo(
    () => measureFitResolution(stageSize.width, stageSize.height, isMobileLayout),
    [isMobileLayout, stageSize.height, stageSize.width]
  );

  const wsConnected = useRealtimeWsConnected();
  const statusQuery = useQuery({
    queryKey: ["desktop-status"],
    queryFn: () => api<DesktopStatus>("/api/desktop/status"),
    refetchInterval: (query) => {
      if (wsConnected) return false;
      const status = query.state.data?.status;
      return status === "running" || status === "starting" || status === "stopping" ? 4_000 : 12_000;
    },
    enabled: active
  });

  const desktop = statusQuery.data;
  const running = desktop?.status === "running";

  const resolveLaunchResolution = useCallback(
    (choice?: string) => {
      const target = choice ?? selectedResolution;
      return target === DESKTOP_AUTO_RESOLUTION ? fitResolution : target;
    },
    [fitResolution, selectedResolution]
  );

  const startDesktop = useMutation({
    mutationFn: (resolution?: string) =>
      api<DesktopStatus>("/api/desktop/start", {
        method: "POST",
        body: JSON.stringify({ resolution: resolveLaunchResolution(resolution) })
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(["desktop-status"], next);
      setVncNotice(null);
      setDismissedMismatchRes(null);
      setReconnectTick((n) => n + 1);
      toast.success(`虚拟桌面已就绪 (${next.display ?? ""})`);
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "启动虚拟桌面失败");
      void queryClient.invalidateQueries({ queryKey: ["desktop-status"] });
    }
  });

  const stopDesktop = useMutation({
    mutationFn: () => api<DesktopStatus>("/api/desktop/stop", { method: "POST", body: "{}" }),
    onSuccess: (next) => {
      queryClient.setQueryData(["desktop-status"], next);
      setBrowserBarOpen(false);
      setComposerOpen(false);
      setShortcutOpen(false);
      toast.success("虚拟桌面已停止");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "停止虚拟桌面失败")
  });

  const restartDesktop = useMutation({
    mutationFn: (resolution?: string) =>
      api<DesktopStatus>("/api/desktop/restart", {
        method: "POST",
        body: JSON.stringify({ resolution: resolveLaunchResolution(resolution) })
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(["desktop-status"], next);
      setVncNotice(null);
      setDismissedMismatchRes(null);
      setReconnectTick((n) => n + 1);
      toast.success(`已切换桌面分辨率 ${next.resolution}`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "重启虚拟桌面失败")
  });

  const openBrowserBar = () => {
    const currentProxy = desktop?.browser?.proxyServer;
    setBrowserMode(currentProxy ? "proxy" : "direct");
    if (currentProxy) setBrowserProxyAddress(currentProxy);
    setBrowserBarOpen(true);
    window.setTimeout(() => urlInputRef.current?.focus(), 0);
  };

  const proxyServer = browserMode === "proxy" ? browserProxyAddress.trim() : null;
  const restartBrowser =
    desktop?.browser && browserProxyChanged(desktop.browser.proxyServer, proxyServer);
  const launchBrowser = useMutation({
    mutationFn: () =>
      api<{ pid: number | null; url: string }>("/api/desktop/browser", {
        method: "POST",
        body: JSON.stringify({ url: normalizeBrowserUrl(browserUrl), proxyServer })
      }),
    onSuccess: (res) => {
      setBrowserBarOpen(false);
      void queryClient.invalidateQueries({ queryKey: ["desktop-status"] });
      toast.success(`已在桌面打开 ${res.url}`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "启动浏览器失败")
  });

  const launchTerminal = useMutation({
    mutationFn: () =>
      api<{ pid: number | null }>("/api/desktop/terminal", {
        method: "POST",
        body: JSON.stringify(projectId ? { projectId } : {})
      }),
    onSuccess: () => toast.success("已在桌面打开图形终端"),
    onError: (error) => toast.error(error instanceof Error ? error.message : "打开图形终端失败")
  });

  const applyRfbSettings = useCallback(
    (instance: RFB) => {
      const viewport = rfbViewportOptions(touchMode, isFullscreen);
      instance.scaleViewport = viewport.scaleViewport;
      instance.clipViewport = viewport.clipViewport;
      instance.dragViewport = viewport.dragViewport;
      instance.resizeSession = false;
      instance.viewOnly = viewOnly;
      instance.focusOnClick = !isMobileLayout;
      instance.qualityLevel = 6;
      instance.compressionLevel = 2;
      instance.background = "rgb(20, 22, 26)";
    },
    [isFullscreen, isMobileLayout, touchMode, viewOnly]
  );

  useEffect(() => {
    if (rfbRef.current) applyRfbSettings(rfbRef.current);
  }, [applyRfbSettings]);

  const stageActive = running && !restartDesktop.isPending;

  useEffect(() => {
    const mount = vncMountRef.current;
    if (!active || !stageActive || !mount) {
      if (rfbRef.current) {
        try {
          rfbRef.current.disconnect();
        } catch {
          // ignore disconnect errors
        }
        rfbRef.current = null;
      }
      setVncState("idle");
      return;
    }

    let disposed = false;
    let reconnectTimer: number | null = null;
    let retryCount = 0;

    const connect = () => {
      if (disposed || document.visibilityState === "hidden") return;
      mount.replaceChildren();
      setVncState("connecting");
      setVncNotice(null);

      const rfb = new RFB(mount, desktopWsUrl(), { shared: true, wsProtocols: [] });
      rfbRef.current = rfb;
      applyRfbSettings(rfb);

      rfb.addEventListener("connect", () => {
        if (disposed) return;
        retryCount = 0;
        setVncState("connected");
        setVncNotice(null);
      });

      rfb.addEventListener("desktopname", (event: Event) => {
        const detail = (event as CustomEvent<{ name?: string }>).detail;
        if (detail?.name) setDesktopTitle(detail.name);
      });

      rfb.addEventListener("clipboard", (event: Event) => {
        const detail = (event as CustomEvent<{ text?: string }>).detail;
        if (typeof detail?.text === "string") setRemoteClipboard(detail.text);
      });

      rfb.addEventListener("disconnect", (event: Event) => {
        if (disposed) return;
        if (rfbRef.current === rfb) rfbRef.current = null;
        const clean = (event as CustomEvent<{ clean?: boolean }>).detail?.clean;
        setVncState("disconnected");
        if (!clean) {
          setVncNotice("画面连接已断开，正在重连…");
        }
        if (document.visibilityState === "visible" && retryCount < 4) {
          retryCount += 1;
          reconnectTimer = window.setTimeout(connect, 800 * retryCount);
        }
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible" && !rfbRef.current && !disposed) {
        retryCount = 0;
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    connect();

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (rfbRef.current) {
        try {
          rfbRef.current.disconnect();
        } catch {
          // ignore
        }
        rfbRef.current = null;
      }
      mount.replaceChildren();
    };
  }, [active, applyRfbSettings, desktop?.display, desktop?.vncPort, reconnectTick, stageActive]);

  const handleResolutionSelect = (nextValue: string) => {
    setSelectedResolution(nextValue);
    if (!running) return;
    const resolved = nextValue === DESKTOP_AUTO_RESOLUTION ? fitResolution : nextValue;
    if (resolved !== desktop?.resolution) {
      restartDesktop.mutate(resolved);
    }
  };

  const clearModifiers = () => {
    setModifiers({ ctrl: false, alt: false, shift: false });
  };

  const toggleModifier = (mod: ShortcutModifierKey) => {
    setModifiers((prev) => ({ ...prev, [mod]: !prev[mod] }));
  };

  const sendShortcutKey = (step: KeyStep, extraMods?: DesktopModifierState) => {
    const rfb = rfbRef.current;
    if (!rfb) return;
    const merged: DesktopModifierState = {
      ctrl: Boolean(extraMods?.ctrl || modifiers.ctrl),
      alt: Boolean(extraMods?.alt || modifiers.alt),
      shift: Boolean(extraMods?.shift || modifiers.shift)
    };
    sendModifiedKey(rfb, step, merged);
    if (modifiers.ctrl || modifiers.alt || modifiers.shift) clearModifiers();
  };

  const sendShortcutChar = (char: string) => {
    const rfb = rfbRef.current;
    if (!rfb || !char) return;
    sendModifiedKey(rfb, char, modifiers);
    if (modifiers.ctrl || modifiers.alt || modifiers.shift) clearModifiers();
  };

  const pasteTextToDesktop = (text: string, pressEnterAfter: boolean) => {
    const rfb = rfbRef.current;
    if (!rfb || !text) return;
    rfb.clipboardPasteFrom(text);
    window.setTimeout(() => {
      if (!rfbRef.current) return;
      sendModifiedKey(rfbRef.current, { keysym: 0x0076, code: "KeyV" }, { ctrl: true });
      if (pressEnterAfter) {
        window.setTimeout(() => {
          if (rfbRef.current) {
            sendModifiedKey(rfbRef.current, { keysym: DESKTOP_KEYSYM.XK_Return, code: "Enter" });
          }
        }, 45);
      }
    }, 60);
  };

  const submitLine = () => {
    const rfb = rfbRef.current;
    if (!rfb || !draft) return;
    if (typeByKey) {
      sendTextKeystrokes(rfb, draft, autoEnter);
    } else {
      pasteTextToDesktop(draft, autoEnter);
    }
    setDraft("");
    setShortcutOpen(false);
  };

  const insertNewline = () => {
    const node = lineRef.current;
    const next = insertComposerNewline(
      draft,
      node?.selectionStart ?? draft.length,
      node?.selectionEnd ?? draft.length
    );
    setDraft(next.value);
    window.requestAnimationFrame(() => {
      if (!lineRef.current) return;
      lineRef.current.focus();
      lineRef.current.setSelectionRange(next.cursor, next.cursor);
    });
  };

  const toggleComposerOpen = () => {
    setComposerOpen((open) => {
      const next = !open;
      if (next) {
        setBrowserBarOpen(false);
        window.setTimeout(() => lineRef.current?.focus(), 0);
      } else {
        setShortcutOpen(false);
      }
      return next;
    });
  };

  const copyRemoteClipboard = () => {
    if (!remoteClipboard) {
      toast.info("远程剪贴板暂无内容");
      return;
    }
    void copyTextToClipboard(remoteClipboard).then((ok) =>
      toast[ok ? "success" : "error"](ok ? "已复制远程剪贴板" : "复制失败，请手动复制")
    );
  };

  const pasteFromLocalClipboard = async () => {
    try {
      const text = await navigator.clipboard?.readText?.();
      if (!text) {
        toast.info("本机剪贴板为空，可在输入框直接粘贴后发送");
        return;
      }
      pasteTextToDesktop(text, false);
      toast.success("已粘贴本机剪贴板到桌面");
    } catch {
      toast.info("浏览器拒绝读取剪贴板，请长按输入框直接粘贴后发送");
      lineRef.current?.focus();
    }
  };

  const handleScreenshot = () => {
    const rfb = rfbRef.current;
    if (!rfb) {
      toast.error("桌面画面尚未连接");
      return;
    }
    try {
      const dataUrl = rfb.toDataURL("image/png");
      const link = document.createElement("a");
      link.href = dataUrl;
      link.download = `desktop-${new Date().toISOString().replace(/[:.]/g, "-")}.png`;
      document.body.append(link);
      link.click();
      link.remove();
      toast.success("已保存桌面截图");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "截图失败");
    }
  };

  const toggleFullscreen = async () => {
    const container = rootRef.current;
    if (!container) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (container.requestFullscreen) {
        await container.requestFullscreen();
      }
    } catch {
      toast.error("当前浏览器不支持全屏切换");
    }
  };

  const uptimeText = useMemo(() => {
    if (!desktop?.startedAt) return "";
    return formatUptime(Math.max(1, Math.floor((Date.now() - desktop.startedAt) / 1000)));
  }, [desktop?.startedAt]);

  const tone = statusTone(
    restartDesktop.isPending
      ? "starting"
      : stopDesktop.isPending
        ? "stopping"
        : desktop?.status,
    vncState
  );
  const busy =
    startDesktop.isPending ||
    stopDesktop.isPending ||
    restartDesktop.isPending ||
    desktop?.status === "starting" ||
    desktop?.status === "stopping";

  const liveResolution = desktop?.resolution ?? "";
  const isCustomLiveResolution = Boolean(
    running &&
      liveResolution &&
      !DESKTOP_RESOLUTION_OPTIONS.some((item) => item.value === liveResolution)
  );
  const selectValue = running ? liveResolution : selectedResolution;
  const aspectMismatch = Boolean(
    running &&
      vncState === "connected" &&
      touchMode === "tap" &&
      !restartDesktop.isPending &&
      desktop?.width &&
      desktop?.height &&
      dismissedMismatchRes !== `${desktop.resolution}:${fitResolution}` &&
      isResolutionAspectMismatch(desktop.width, desktop.height, stageSize.width, stageSize.height)
  );

  const selectedLaunchLabel =
    selectedResolution === DESKTOP_AUTO_RESOLUTION
      ? `匹配窗口 · ${fitResolution.replace("x", "×")}`
      : selectedResolution.replace("x", "×");

  const anyModifierActive = modifiers.ctrl || modifiers.alt || modifiers.shift;

  return (
    <div
      ref={rootRef}
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground"
    >
      {/* Minimal Single-Row Header Bar */}
      <div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b border-border/60 bg-background/95 px-3 backdrop-blur-sm sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium whitespace-nowrap"
            title={
              running && uptimeText
                ? `运行 ${uptimeText} · ${desktop?.activeViewers ?? 0} 查看者${desktopTitle ? ` · ${desktopTitle}` : ""}`
                : undefined
            }
          >
            <span className={`size-1.5 shrink-0 rounded-full ${tone.dot}`} />
            <span className={tone.text}>{tone.label}</span>
            {desktop?.display ? (
              <span className="font-mono text-[11px] text-muted-foreground">{desktop.display}</span>
            ) : null}
          </span>

          {running ? (
            <>
              <span aria-hidden="true" className="h-3.5 w-px shrink-0 bg-border/80" />
              <Select value={selectValue} onValueChange={handleResolutionSelect}>
                <SelectTrigger
                  aria-label="桌面分辨率"
                  disabled={busy}
                  className="h-7 w-auto gap-1 rounded-md border-0 bg-transparent px-1.5 font-mono text-[11px] text-muted-foreground shadow-none hover:bg-muted/70 hover:text-foreground focus-visible:ring-1"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="start" className="rounded-xl">
                  <SelectItem value={DESKTOP_AUTO_RESOLUTION}>
                    适配当前窗口 ({fitResolution.replace("x", "×")})
                  </SelectItem>
                  {isCustomLiveResolution ? (
                    <SelectItem value={liveResolution}>
                      当前 {liveResolution.replace("x", "×")}
                    </SelectItem>
                  ) : null}
                  {DESKTOP_RESOLUTION_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {isMobileLayout ? option.shortLabel : option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {uptimeText ? (
                <span className="hidden whitespace-nowrap font-mono text-[11px] text-muted-foreground/70 xl:inline">
                  {uptimeText}
                </span>
              ) : null}
            </>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {running ? (
            <>
              {isMobileLayout ? (
                <Button
                  type="button"
                  size="icon"
                  variant={touchMode === "pan" ? "secondary" : "ghost"}
                  className="size-7 rounded-md text-muted-foreground hover:text-foreground"
                  aria-label={touchMode === "pan" ? "1:1 平移" : "点按缩放"}
                  title={touchMode === "pan" ? "当前 1:1 平移，点按切回自适应" : "当前自适应缩放，点按切 1:1 平移"}
                  onClick={() => setTouchMode((m) => (m === "tap" ? "pan" : "tap"))}
                >
                  {touchMode === "pan" ? (
                    <Hand className="size-3.5" />
                  ) : (
                    <MousePointerClick className="size-3.5" />
                  )}
                </Button>
              ) : null}

              <Button
                type="button"
                size="sm"
                variant={browserBarOpen ? "secondary" : "ghost"}
                className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
                disabled={!desktop?.binaries.browser || launchBrowser.isPending}
                aria-label="浏览器"
                onClick={() => (browserBarOpen ? setBrowserBarOpen(false) : openBrowserBar())}
                title={
                  desktop?.binaries.browser
                    ? "在虚拟桌面中打开浏览器"
                    : "宿主机未安装 Chrome / Chromium"
                }
              >
                <Globe className="size-3.5" />
                <span className="hidden sm:inline">浏览器</span>
              </Button>

              {desktop?.binaries.terminal ? (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="hidden size-7 rounded-md text-muted-foreground hover:text-foreground sm:inline-flex"
                  aria-label="打开图形终端"
                  title="打开图形终端"
                  disabled={launchTerminal.isPending}
                  onClick={() => launchTerminal.mutate()}
                >
                  <SquareTerminal className="size-3.5" />
                </Button>
              ) : null}

              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="hidden size-7 rounded-md text-muted-foreground hover:text-foreground md:inline-flex"
                aria-label={isFullscreen ? "退出全屏" : "全屏查看"}
                title={isFullscreen ? "退出全屏" : "全屏查看"}
                onClick={() => void toggleFullscreen()}
              >
                {isFullscreen ? (
                  <Minimize2 className="size-3.5" />
                ) : (
                  <Maximize2 className="size-3.5" />
                )}
              </Button>

              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-7 rounded-md text-muted-foreground hover:text-foreground"
                    aria-label="更多桌面操作"
                    title="更多操作"
                  >
                    <MoreHorizontal className="size-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 rounded-xl">
                  <DropdownMenuItem
                    disabled={busy || fitResolution === desktop?.resolution}
                    onSelect={() => restartDesktop.mutate(fitResolution)}
                  >
                    <Scan /> 适配窗口 ({fitResolution.replace("x", "×")})
                  </DropdownMenuItem>
                  {desktop?.binaries.browser ? (
                    <DropdownMenuItem onSelect={openBrowserBar}>
                      <Globe /> 打开浏览器 URL
                    </DropdownMenuItem>
                  ) : null}
                  {desktop?.binaries.terminal ? (
                    <DropdownMenuItem onSelect={() => launchTerminal.mutate()}>
                      <SquareTerminal /> 打开图形终端
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={toggleComposerOpen}>
                    <Keyboard />
                    <span className="flex-1">输入与快捷键</span>
                    {composerOpen ? <Check className="size-3.5 text-emerald-500" /> : null}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onSelect={() => setTouchMode((mode) => (mode === "tap" ? "pan" : "tap"))}
                  >
                    {touchMode === "pan" ? <MousePointerClick /> : <Hand />}
                    {touchMode === "pan" ? "切回自适应缩放" : "切换 1:1 拖拽平移"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setViewOnly((v) => !v)}>
                    <Eye /> {viewOnly ? "恢复操作控制" : "只读观察模式"}
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={handleScreenshot}>
                    <Camera /> 保存截图
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setReconnectTick((n) => n + 1)}>
                    <RefreshCw /> 重连画面
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setLogsOpen(true)}>
                    <FileText /> 诊断日志
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => restartDesktop.mutate(liveResolution)}>
                    <RotateCw /> 重启桌面
                  </DropdownMenuItem>
                  <DropdownMenuItem variant="destructive" onSelect={() => stopDesktop.mutate()}>
                    <Power /> 停止桌面（释放进程）
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                disabled={busy}
                aria-label="停止桌面"
                title="停止桌面并释放进程"
                onClick={() => stopDesktop.mutate()}
              >
                <Power className="size-3.5" />
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-7 rounded-md text-muted-foreground hover:text-foreground"
                aria-label="刷新桌面状态"
                title="刷新状态"
                onClick={() => void statusQuery.refetch()}
              >
                <RefreshCw className={`size-3.5 ${statusQuery.isFetching ? "animate-spin" : ""}`} />
              </Button>
              {desktop?.logs.length ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground"
                  onClick={() => setLogsOpen(true)}
                >
                  <FileText className="size-3.5" />
                  日志
                </Button>
              ) : null}
            </>
          )}
        </div>
      </div>

      {/* Main Viewport Stage */}
      <div
        ref={stageRef}
        className={`relative flex min-h-0 flex-1 flex-col overflow-hidden ${
          running
            ? "bg-[#14161a]"
            : "bg-background bg-[radial-gradient(circle_at_1px_1px,color-mix(in_oklab,var(--border)_60%,transparent)_1px,transparent_0)] [background-size:20px_20px]"
        }`}
      >
        {/* Keep the noVNC mount container stable so external DOM mutations never collide with React */}
        <div
          className={
            running ? "relative flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden"
          }
        >
          <div
            ref={vncMountRef}
            className="h-full min-h-0 w-full flex-1 touch-none select-none overflow-hidden"
            aria-label="虚拟桌面画布"
          />

          {running && (vncState !== "connected" || restartDesktop.isPending) ? (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3 py-1 text-xs text-white shadow-lg backdrop-blur-md">
                <LoaderCircle className="size-3.5 animate-spin text-emerald-400" />
                <span>
                  {restartDesktop.isPending
                    ? "正在调整桌面分辨率…"
                    : (vncNotice ?? "正在建立桌面画面连接…")}
                </span>
              </div>
            </div>
          ) : null}

          {aspectMismatch && !browserBarOpen ? (
            <div className="absolute right-3 top-3 z-10 flex items-center gap-1 rounded-lg border border-white/15 bg-black/70 p-1 pl-2.5 text-[11px] text-white/90 shadow-lg backdrop-blur-md">
              <span className="text-white/75">画布比例不一致</span>
              <button
                type="button"
                className="inline-flex items-center gap-1 rounded-md bg-white/15 px-2 py-0.5 font-medium text-white transition-colors hover:bg-white/25"
                onClick={() => restartDesktop.mutate(fitResolution)}
              >
                <Scan className="size-3" />
                适配窗口
              </button>
              <button
                type="button"
                aria-label="关闭适配提示"
                className="grid size-5 place-items-center rounded text-white/60 hover:bg-white/10 hover:text-white"
                onClick={() => setDismissedMismatchRes(`${desktop?.resolution}:${fitResolution}`)}
              >
                <X className="size-3" />
              </button>
            </div>
          ) : null}

          {running && viewOnly ? (
            <div className="pointer-events-none absolute left-3 top-3 z-10 rounded-md border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] text-amber-200 backdrop-blur-md">
              只读观察
            </div>
          ) : null}

          {/* Floating Browser URL Popover (top-right, does not squeeze viewport) */}
          {running && browserBarOpen ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                launchBrowser.mutate();
              }}
              className="absolute right-3 top-3 z-20 flex w-[min(27rem,calc(100%-1.5rem))] flex-wrap items-center gap-1.5 rounded-xl border border-border/80 bg-card/95 p-1.5 shadow-xl backdrop-blur-md"
            >
              <Globe className="ml-1.5 hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
              <Input
                ref={urlInputRef}
                aria-label="浏览器网址"
                value={browserUrl}
                onChange={(event) => setBrowserUrl(event.target.value)}
                placeholder="输入要打开的 URL，例如 https://example.com"
                className="h-9 min-w-0 flex-1 border-0 bg-transparent px-2 text-base shadow-none focus-visible:ring-0 sm:h-7 sm:text-xs"
                enterKeyHint="go"
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 shrink-0 rounded-lg px-2 font-mono text-[11px] text-muted-foreground sm:h-7"
                onClick={() => setBrowserUrl(workbenchUrl)}
              >
                本站
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-8 shrink-0 rounded-lg px-3 text-xs sm:h-7"
                disabled={launchBrowser.isPending || proxyServer === ""}
              >
                {launchBrowser.isPending ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : restartBrowser ? (
                  "重启并打开"
                ) : (
                  "打开"
                )}
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-8 shrink-0 rounded-lg text-muted-foreground sm:size-7"
                aria-label="关闭地址栏"
                onClick={() => setBrowserBarOpen(false)}
              >
                <X className="size-3.5" />
              </Button>
              <div className="flex w-full items-center gap-2 border-t border-border/60 pt-1.5">
                <SlidingSegmentedControl
                  ariaLabel="浏览器连接方式"
                  size="sm"
                  value={browserMode}
                  onChange={setBrowserMode}
                  options={[
                    { value: "direct", label: "直连" },
                    { value: "proxy", label: "使用代理" }
                  ]}
                />
                {browserMode === "proxy" ? (
                  <Input
                    aria-label="代理地址"
                    type="url"
                    required
                    maxLength={512}
                    value={browserProxyAddress}
                    onChange={(event) => setBrowserProxyAddress(event.target.value)}
                    placeholder={DEFAULT_PROXY_ADDRESS}
                    className="flex-1 text-base sm:text-xs"
                    enterKeyHint="go"
                  />
                ) : null}
              </div>
              {restartBrowser ? (
                <p className="px-1 pb-1 text-xs text-muted-foreground">
                  切换代理会重启此桌面的浏览器，关闭所有标签页。
                </p>
              ) : null}
            </form>
          ) : null}

          {/* Unified Floating Keyboard Trigger (same pattern as TerminalChatPanel) */}
          {running && !composerOpen ? (
            <button
              type="button"
              className="absolute bottom-3 right-3 z-20 grid size-9 place-items-center rounded-lg border border-sky-400/40 bg-card/95 text-sky-700 shadow-lg transition-colors hover:bg-card dark:border-sky-400/40 dark:bg-slate-900/90 dark:text-sky-300"
              aria-label="显示输入框"
              title="显示输入框与快捷键，发送文本给桌面"
              onClick={toggleComposerOpen}
            >
              <Keyboard className="size-4" />
            </button>
          ) : null}
        </div>

        {/* Clean, Refined Launch State */}
        {!running ? (
          <div
            key="stage-stopped"
            className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-4 sm:p-8"
          >
            <div className="w-full max-w-[480px] rounded-2xl border border-border/75 bg-card/95 p-5 text-card-foreground shadow-[0_14px_40px_-18px_rgba(0,0,0,0.16)] backdrop-blur-sm sm:p-6">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border/75 bg-muted/50">
                  <Monitor className="size-4 text-foreground" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="studio-display text-[15px] font-semibold tracking-tight text-foreground">
                    轻量虚拟桌面
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    在宿主机独立拉起隔离屏幕，切走页面或关闭网页后继续后台运行，Agent 与终端自动继承{" "}
                    <code className="font-mono text-[11px]">DISPLAY</code>。
                  </p>
                </div>
              </div>

              {statusQuery.isPending ? (
                <div className="mt-5 flex items-center gap-2 text-xs text-muted-foreground">
                  <LoaderCircle className="size-3.5 animate-spin" />
                  正在检测宿主机桌面环境…
                </div>
              ) : desktop && !desktop.supported ? (
                <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-700 dark:text-amber-300">
                  <div className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>{desktop.unsupportedReason}</span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 rounded-lg border border-border/55 bg-muted/30 px-3 py-2 font-mono text-[11px] text-muted-foreground">
                    {[
                      { name: "Xvfb", ok: Boolean(desktop?.binaries.xvfb) },
                      { name: "Openbox", ok: Boolean(desktop?.binaries.openbox) },
                      { name: "x11vnc", ok: Boolean(desktop?.binaries.x11vnc) },
                      { name: "浏览器", ok: Boolean(desktop?.binaries.browser) }
                    ].map((item) => (
                      <span key={item.name} className="inline-flex items-center gap-1.5">
                        <span
                          className={`size-1.5 rounded-full ${
                            item.ok ? "bg-emerald-500" : "bg-muted-foreground/35"
                          }`}
                        />
                        <span className={item.ok ? "text-foreground/85" : "text-muted-foreground/65"}>
                          {item.name}
                        </span>
                      </span>
                    ))}
                  </div>

                  {desktop?.lastError ? (
                    <div className="mt-3.5 rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                      {desktop.lastError}
                    </div>
                  ) : null}

                  {desktop && !desktop.available ? (
                    <div className="mt-4 space-y-2 rounded-xl border border-border/70 bg-muted/30 p-3.5">
                      <p className="text-xs font-medium text-foreground">
                        缺少系统组件：{desktop.missingBinaries.join("、")}
                      </p>
                      <div className="flex items-center gap-2 rounded-lg border border-border/70 bg-background px-2.5 py-1.5">
                        <code className="min-w-0 flex-1 overflow-x-auto font-mono text-[11px] text-foreground">
                          {DESKTOP_INSTALL_COMMAND}
                        </code>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 shrink-0 px-2 text-xs"
                          onClick={() =>
                            void copyTextToClipboard(DESKTOP_INSTALL_COMMAND).then((ok) =>
                              toast[ok ? "success" : "error"](
                                ok ? "已复制安装命令" : "复制失败，请手动复制"
                              )
                            )
                          }
                        >
                          <Copy className="size-3.5" />
                          复制
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-4 space-y-3">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-muted-foreground">画布尺寸</span>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {selectedLaunchLabel}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedResolution(DESKTOP_AUTO_RESOLUTION)}
                        className={`flex w-full items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                          selectedResolution === DESKTOP_AUTO_RESOLUTION
                            ? "border-foreground/35 bg-muted/75 text-foreground ring-1 ring-foreground/10"
                            : "border-border/70 bg-background/60 text-muted-foreground hover:border-border hover:bg-muted/35 hover:text-foreground"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Scan className="size-3.5 shrink-0" />
                          <div>
                            <div className="text-xs font-medium text-foreground">
                              自动匹配当前窗口
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              铺满画布，无左右黑边
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {fitResolution.replace("x", "×")}
                          </span>
                          {selectedResolution === DESKTOP_AUTO_RESOLUTION ? (
                            <Check className="size-3.5 text-foreground" />
                          ) : null}
                        </div>
                      </button>

                      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                        {LAUNCH_PRESETS.map((option) => {
                          const selected = selectedResolution === option.value;
                          return (
                            <button
                              key={option.value}
                              type="button"
                              onClick={() => setSelectedResolution(option.value)}
                              className={`flex min-h-[42px] flex-col justify-center rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                                selected
                                  ? "border-foreground/35 bg-muted/75 text-foreground ring-1 ring-foreground/10"
                                  : "border-border/65 bg-background/50 text-muted-foreground hover:border-border hover:bg-muted/35 hover:text-foreground"
                              }`}
                            >
                              <span className="font-mono text-[11px] font-medium">
                                {option.shortLabel}
                              </span>
                              <span className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-muted-foreground">
                                {option.mobileRecommended ? (
                                  <Smartphone className="size-2.5" />
                                ) : null}
                                {option.ratio ?? ""}
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-4">
                        <span className="text-[11px] text-muted-foreground">
                          仅监听 127.0.0.1 · 鉴权隧道访问
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-9 shrink-0 rounded-lg border-foreground/25 bg-foreground/[0.06] px-4 text-xs font-medium text-foreground shadow-xs hover:bg-foreground/[0.11]"
                          disabled={busy || !desktop?.available}
                          onClick={() => startDesktop.mutate(selectedResolution)}
                        >
                          {busy ? (
                            <LoaderCircle className="size-3.5 animate-spin" />
                          ) : (
                            <Play className="size-3.5" />
                          )}
                          启动轻量桌面
                        </Button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Unified Bottom Composer & Shortcut Pad (reuses TerminalChatPanel's exact dock/shell/pad) */}
      {running && composerOpen ? (
        <footer className={COMPOSER_DOCK_CLASS}>
          <div className={COMPOSER_WIDTH_CLASS}>
            <div className={COMPOSER_SHELL_CLASS}>
              <div className="relative">
                {shortcutOpen ? (
                  <div
                    ref={shortcutPanelRef}
                    className="absolute bottom-full left-0 z-30 mb-2 rounded-xl border border-border bg-card shadow-xl dark:border-white/15 dark:bg-slate-900"
                  >
                    <RemoteShortcutPad
                      modifiers={modifiers}
                      onToggleModifier={toggleModifier}
                      onSendKey={sendShortcutKey}
                      onSendChar={sendShortcutChar}
                      onInsertNewline={insertNewline}
                      onSendCtrlAltDel={() => rfbRef.current?.sendCtrlAltDel()}
                      onCopyClipboard={copyRemoteClipboard}
                      onPasteClipboard={() => void pasteFromLocalClipboard()}
                      hasRemoteClipboard={Boolean(remoteClipboard)}
                    />
                  </div>
                ) : null}

                <Textarea
                  ref={lineRef}
                  rows={2}
                  value={draft}
                  placeholder={
                    autoEnter
                      ? "发送到桌面并回车。换行用快捷键或 Shift+Enter。"
                      : "发送到桌面，不自动回车。换行用快捷键或 Shift+Enter。"
                  }
                  aria-label="发送到桌面"
                  inputMode="text"
                  enterKeyHint="send"
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  lang="zh-CN"
                  className={`${COMPOSER_TEXTAREA_CLASS} font-mono`}
                  onChange={(event) => setDraft(event.target.value)}
                  onCompositionStart={() => {
                    lineComposing.current = true;
                  }}
                  onCompositionEnd={() => {
                    lineComposing.current = false;
                  }}
                  onKeyDown={(event) => {
                    if (
                      (modifiers.ctrl || modifiers.alt) &&
                      !event.metaKey &&
                      !lineComposing.current &&
                      !event.nativeEvent.isComposing &&
                      event.key.length === 1
                    ) {
                      event.preventDefault();
                      sendShortcutChar(event.key);
                      return;
                    }
                    if (
                      !shouldSubmitTerminalKeyboard({
                        key: event.key,
                        shiftKey: event.shiftKey,
                        isComposing: event.nativeEvent.isComposing || lineComposing.current,
                        keyCode: event.nativeEvent.keyCode
                      })
                    ) {
                      return;
                    }
                    event.preventDefault();
                    submitLine();
                  }}
                />
              </div>

              <div className="composer-toolbar terminal-composer-toolbar">
                <div className="composer-context">
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    className={COMPOSER_ICON_BUTTON_CLASS}
                    aria-label="隐藏输入框"
                    title="隐藏输入框，桌面仍可直通操作"
                    onClick={toggleComposerOpen}
                  >
                    <PanelBottomClose className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant={autoEnter ? "secondary" : "outline"}
                    className={COMPOSER_ICON_BUTTON_CLASS}
                    aria-label={autoEnter ? "发送时自动回车" : "发送时不回车"}
                    aria-pressed={autoEnter}
                    title={
                      autoEnter
                        ? "发送时自动回车，点击改为不回车"
                        : "发送时不回车，点击改为自动回车"
                    }
                    onClick={() => setAutoEnter((value) => !value)}
                  >
                    <CornerDownLeft className="size-4" />
                  </Button>
                  <span ref={shortcutButtonRef} className="inline-flex shrink-0">
                    <Button
                      type="button"
                      size="icon"
                      variant={shortcutOpen || anyModifierActive ? "secondary" : "outline"}
                      className={COMPOSER_ICON_BUTTON_CLASS}
                      aria-label="桌面快捷键"
                      aria-haspopup="dialog"
                      aria-expanded={shortcutOpen}
                      title="桌面快捷键"
                      onClick={() => setShortcutOpen((open) => !open)}
                    >
                      <Command className="size-4" />
                    </Button>
                  </span>
                  {remoteClipboard ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-8 max-w-[11rem] gap-1.5 rounded-lg px-2 text-xs text-muted-foreground"
                      title={`点击复制远程剪贴板：${remoteClipboard}`}
                      onClick={copyRemoteClipboard}
                    >
                      <Clipboard className="size-3.5 shrink-0" />
                      <span className="truncate font-mono text-[11px]">{remoteClipboard}</span>
                    </Button>
                  ) : null}
                </div>

                <div className="composer-actions">
                  <Button
                    type="button"
                    variant={typeByKey ? "secondary" : "outline"}
                    className="h-8 shrink-0 rounded-lg px-2 text-xs"
                    aria-pressed={typeByKey}
                    title={
                      typeByKey
                        ? "当前为逐键输入（适合密码框），点击切回剪贴板粘贴（支持中文）"
                        : "当前为剪贴板粘贴（支持中文），点击切为逐键输入"
                    }
                    onClick={() => setTypeByKey((v) => !v)}
                  >
                    {typeByKey ? "逐键" : "粘贴"}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-8 shrink-0 rounded-lg px-2 text-xs"
                    aria-label="换行"
                    title="在输入框换行，不立即发送。相当于 Shift+Enter"
                    onClick={insertNewline}
                  >
                    换行
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    className={COMPOSER_ICON_BUTTON_CLASS}
                    aria-label="发送到桌面"
                    title="发送到桌面"
                    onClick={submitLine}
                    disabled={!draft}
                  >
                    <Send className="size-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </footer>
      ) : null}

      {/* Diagnostic Logs Dialog */}
      <Dialog open={logsOpen} onOpenChange={setLogsOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>虚拟桌面诊断信息</DialogTitle>
            <DialogDescription>
              展示 Xvfb / Openbox / x11vnc 进程状态与最近输出日志。
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
            <div className="rounded-xl border bg-muted/35 p-2.5">
              <div className="text-[11px] text-muted-foreground">DISPLAY</div>
              <div className="mt-0.5 font-mono font-semibold">{desktop?.display ?? "—"}</div>
            </div>
            <div className="rounded-xl border bg-muted/35 p-2.5">
              <div className="text-[11px] text-muted-foreground">VNC 端口</div>
              <div className="mt-0.5 font-mono font-semibold">
                {desktop?.vncPort ? `127.0.0.1:${desktop.vncPort}` : "—"}
              </div>
            </div>
            <div className="rounded-xl border bg-muted/35 p-2.5">
              <div className="text-[11px] text-muted-foreground">Xvfb PID</div>
              <div className="mt-0.5 font-mono font-semibold">{desktop?.pids.xvfb ?? "—"}</div>
            </div>
            <div className="rounded-xl border bg-muted/35 p-2.5">
              <div className="text-[11px] text-muted-foreground">x11vnc PID</div>
              <div className="mt-0.5 font-mono font-semibold">{desktop?.pids.x11vnc ?? "—"}</div>
            </div>
          </div>
          <pre className="max-h-72 overflow-auto rounded-2xl border bg-muted/40 p-3 font-mono text-[11px] leading-relaxed text-foreground">
            {desktop?.logs.length ? desktop.logs.join("\n") : "暂无日志"}
          </pre>
        </DialogContent>
      </Dialog>
    </div>
  );
}
