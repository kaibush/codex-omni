import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RFB from "@novnc/novnc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  Check,
  Clipboard,
  Copy,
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
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Scan,
  Send,
  SlidersHorizontal,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { api, desktopWsUrl } from "@/lib/api";
import { copyTextToClipboard } from "@/lib/clipboard";
import { formatUptime } from "@/lib/utils";
import type { DesktopStatus } from "@/types";
import {
  DESKTOP_AUTO_RESOLUTION,
  DESKTOP_INSTALL_COMMAND,
  DESKTOP_RESOLUTION_OPTIONS,
  DESKTOP_VIRTUAL_KEYS,
  isResolutionAspectMismatch,
  measureFitResolution,
  normalizeBrowserUrl,
  rfbViewportOptions,
  sendKeySequence,
  sendTextKeystrokes,
  type DesktopTouchMode
} from "./desktop-panel";

type VncConnectionState = "idle" | "connecting" | "connected" | "disconnected";

const LAUNCH_PRESETS = DESKTOP_RESOLUTION_OPTIONS.filter((item) => item.value !== "2560x1440");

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
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const [isMobileLayout, setIsMobileLayout] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [stageSize, setStageSize] = useState<{ width: number; height: number }>(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1440,
    height: typeof window !== "undefined" ? Math.max(480, window.innerHeight - 96) : 900
  }));
  const [selectedResolution, setSelectedResolution] = useState<string>(() => {
    if (defaultResolution && defaultResolution !== "1440x900" && defaultResolution !== DESKTOP_AUTO_RESOLUTION) {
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
  const [keysBarOpen, setKeysBarOpen] = useState(false);
  const [textComposerOpen, setTextComposerOpen] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [browserBarOpen, setBrowserBarOpen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState("http://localhost:5173");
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
  }, [active]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const fitResolution = useMemo(
    () => measureFitResolution(stageSize.width, stageSize.height, isMobileLayout),
    [isMobileLayout, stageSize.height, stageSize.width]
  );

  const statusQuery = useQuery({
    queryKey: ["desktop-status"],
    queryFn: () => api<DesktopStatus>("/api/desktop/status"),
    refetchInterval: (query) => {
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
      setTextComposerOpen(false);
      setKeysBarOpen(false);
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

  const launchBrowser = useMutation({
    mutationFn: (url?: string) =>
      api<{ pid: number | null; url: string }>("/api/desktop/browser", {
        method: "POST",
        body: JSON.stringify({ url: normalizeBrowserUrl(url ?? browserUrl) })
      }),
    onSuccess: (res) => {
      setBrowserBarOpen(false);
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

  const handleSendTextPaste = (pressEnterAfter: boolean) => {
    const rfb = rfbRef.current;
    if (!rfb || !textDraft) return;
    rfb.clipboardPasteFrom(textDraft);
    const ctrlV = DESKTOP_VIRTUAL_KEYS.find((item) => item.id === "ctrl-v")!;
    window.setTimeout(() => {
      if (!rfbRef.current) return;
      sendKeySequence(rfbRef.current, ctrlV.sequence);
      if (pressEnterAfter) {
        const enterKey = DESKTOP_VIRTUAL_KEYS.find((item) => item.id === "enter")!;
        window.setTimeout(() => {
          if (rfbRef.current) sendKeySequence(rfbRef.current, enterKey.sequence);
        }, 40);
      }
    }, 60);
    setTextDraft("");
    toast.success("已粘贴发送到桌面");
  };

  const handleSendTextKeys = (pressEnterAfter: boolean) => {
    const rfb = rfbRef.current;
    if (!rfb || !textDraft) return;
    sendTextKeystrokes(rfb, textDraft, pressEnterAfter);
    setTextDraft("");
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
              <Button
                type="button"
                size="sm"
                variant={browserBarOpen ? "secondary" : "ghost"}
                className="hidden h-7 rounded-md px-2 text-xs text-muted-foreground hover:text-foreground sm:inline-flex"
                disabled={!desktop?.binaries.browser || launchBrowser.isPending}
                onClick={() => {
                  setBrowserBarOpen((open) => !open);
                  window.setTimeout(() => urlInputRef.current?.focus(), 0);
                }}
                title={
                  desktop?.binaries.browser
                    ? "在虚拟桌面中打开浏览器"
                    : "宿主机未安装 Chrome / Chromium"
                }
              >
                <Globe className="size-3.5" />
                浏览器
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
                    <DropdownMenuItem
                      onSelect={() => {
                        setBrowserBarOpen(true);
                        window.setTimeout(() => urlInputRef.current?.focus(), 0);
                      }}
                    >
                      <Globe /> 打开浏览器 URL
                    </DropdownMenuItem>
                  ) : null}
                  {desktop?.binaries.terminal ? (
                    <DropdownMenuItem onSelect={() => launchTerminal.mutate()}>
                      <SquareTerminal /> 打开图形终端
                    </DropdownMenuItem>
                  ) : null}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onSelect={() => {
                      setTextComposerOpen((open) => !open);
                      if (!textComposerOpen) {
                        window.setTimeout(() => textInputRef.current?.focus(), 0);
                      }
                    }}
                  >
                    <Keyboard />
                    <span className="flex-1">辅助输入与剪贴板</span>
                    {textComposerOpen ? <Check className="size-3.5 text-emerald-500" /> : null}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setKeysBarOpen((open) => !open)}>
                    <SlidersHorizontal />
                    <span className="flex-1">快捷键栏</span>
                    {keysBarOpen ? <Check className="size-3.5 text-emerald-500" /> : null}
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
                className="hidden size-7 rounded-md text-muted-foreground hover:bg-destructive/10 hover:text-destructive sm:inline-flex"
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
                launchBrowser.mutate(browserUrl);
              }}
              className="absolute right-3 top-3 z-20 flex w-[min(27rem,calc(100%-1.5rem))] items-center gap-1.5 rounded-xl border border-border/80 bg-card/95 p-1.5 shadow-xl backdrop-blur-md"
            >
              <Globe className="ml-1.5 hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
              <Input
                ref={urlInputRef}
                value={browserUrl}
                onChange={(event) => setBrowserUrl(event.target.value)}
                placeholder="输入要打开的 URL，例如 http://localhost:5173"
                className="h-9 min-w-0 flex-1 border-0 bg-transparent px-2 text-base shadow-none focus-visible:ring-0 sm:h-7 sm:text-xs"
                enterKeyHint="go"
              />
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 shrink-0 rounded-lg px-2 font-mono text-[11px] text-muted-foreground sm:h-7"
                onClick={() => setBrowserUrl("http://localhost:5173")}
              >
                :5173
              </Button>
              <Button
                type="submit"
                size="sm"
                className="h-8 shrink-0 rounded-lg px-3 text-xs sm:h-7"
                disabled={launchBrowser.isPending}
              >
                {launchBrowser.isPending ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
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
            </form>
          ) : null}

          {/* Floating Desktop Overlays (only shown on demand, never cluttering default desktop view) */}
          {running && !isMobileLayout && (textComposerOpen || keysBarOpen) ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-2 px-3">
              {textComposerOpen ? (
                <div className="pointer-events-auto w-full max-w-xl space-y-1.5 rounded-xl border border-border/80 bg-card/95 p-2 shadow-xl backdrop-blur-md">
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      handleSendTextPaste(true);
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <Input
                      ref={textInputRef}
                      value={textDraft}
                      onChange={(event) => setTextDraft(event.target.value)}
                      placeholder="输入中文/英文或命令（支持 iOS 输入法）…"
                      className="h-8 min-w-0 flex-1 rounded-lg text-xs"
                      enterKeyHint="send"
                    />
                    <Button
                      type="submit"
                      size="sm"
                      className="h-8 rounded-lg px-2.5 text-xs"
                      disabled={!textDraft}
                    >
                      <Send className="size-3" />
                      粘贴+回车
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 rounded-lg px-2 text-xs"
                      disabled={!textDraft}
                      onClick={() => handleSendTextPaste(false)}
                    >
                      仅粘贴
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 rounded-lg px-2 text-xs"
                      disabled={!textDraft}
                      onClick={() => handleSendTextKeys(false)}
                      title="逐键发送（适合无粘贴输入框或密码提示）"
                    >
                      逐键
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="size-8 rounded-lg text-muted-foreground"
                      aria-label="收起输入框"
                      onClick={() => setTextComposerOpen(false)}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </form>
                  {remoteClipboard ? (
                    <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1 text-xs">
                      <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
                        <Clipboard className="size-3 shrink-0" />
                        <span className="truncate font-mono text-[11px]">{remoteClipboard}</span>
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 shrink-0 px-2 text-[11px]"
                        onClick={() =>
                          void copyTextToClipboard(remoteClipboard).then((ok) =>
                            toast[ok ? "success" : "error"](
                              ok ? "已复制远程剪贴板" : "复制失败，请手动复制"
                            )
                          )
                        }
                      >
                        <Copy className="size-3" />
                        复制
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {keysBarOpen ? (
                <div className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-xl border border-border/80 bg-card/95 px-2 py-1.5 shadow-xl backdrop-blur-md no-scrollbar">
                  {DESKTOP_VIRTUAL_KEYS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.title}
                      onClick={() => {
                        if (rfbRef.current) sendKeySequence(rfbRef.current, preset.sequence);
                      }}
                      className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-background px-2 font-mono text-[11px] font-medium text-foreground transition-colors hover:bg-muted active:scale-95"
                    >
                      {preset.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    title="发送 Ctrl+Alt+Del"
                    onClick={() => rfbRef.current?.sendCtrlAltDel()}
                    className="inline-flex h-7 shrink-0 items-center justify-center rounded-md border border-border/70 bg-background px-2 font-mono text-[11px] font-medium text-muted-foreground transition-colors hover:bg-muted active:scale-95"
                  >
                    Ctrl+Alt+Del
                  </button>
                  <button
                    type="button"
                    aria-label="关闭快捷键栏"
                    onClick={() => setKeysBarOpen(false)}
                    className="ml-0.5 grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Clean, Refined Launch State (matches OMNI KINETIC STUDIO light & dark themes) */}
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
                  {/* Compact inline dependency bar */}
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

                      {/* Primary Auto-fit option (eliminates black bars) */}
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

                      {/* Compact preset row */}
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

      {/* Mobile-only Compact Bottom Touch Dock & On-Demand Drawers (< 640px / iOS) */}
      {running && isMobileLayout ? (
        <div className="shrink-0 border-t border-border/70 bg-card/95 backdrop-blur-md">
          {textComposerOpen ? (
            <div className="space-y-2 border-b border-border/60 px-3 py-2.5">
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  handleSendTextPaste(true);
                }}
                className="flex flex-col gap-2"
              >
                <Input
                  ref={textInputRef}
                  value={textDraft}
                  onChange={(event) => setTextDraft(event.target.value)}
                  placeholder="输入中文/英文或命令（支持 iOS 输入法）…"
                  className="h-11 w-full rounded-xl text-base"
                  enterKeyHint="send"
                />
                <div className="flex items-center gap-1.5">
                  <Button
                    type="submit"
                    size="sm"
                    className="h-10 flex-1 rounded-xl text-xs"
                    disabled={!textDraft}
                  >
                    <Send className="size-3.5" />
                    粘贴+回车
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-10 rounded-xl px-3 text-xs"
                    disabled={!textDraft}
                    onClick={() => handleSendTextPaste(false)}
                  >
                    仅粘贴
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-10 rounded-xl px-3 text-xs"
                    disabled={!textDraft}
                    onClick={() => handleSendTextKeys(false)}
                  >
                    逐键
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-10 rounded-xl"
                    aria-label="收起输入框"
                    onClick={() => setTextComposerOpen(false)}
                  >
                    <X className="size-4" />
                  </Button>
                </div>
              </form>
              {remoteClipboard ? (
                <div className="flex items-center justify-between gap-2 rounded-lg bg-muted/45 px-2.5 py-1.5 text-xs">
                  <span className="inline-flex min-w-0 flex-1 items-center gap-1.5 text-muted-foreground">
                    <Clipboard className="size-3.5 shrink-0" />
                    <span className="truncate font-mono text-[11px]">{remoteClipboard}</span>
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-7 shrink-0 px-2 text-xs"
                    onClick={() =>
                      void copyTextToClipboard(remoteClipboard).then((ok) =>
                        toast[ok ? "success" : "error"](
                          ok ? "已复制远程剪贴板" : "复制失败，请手动复制"
                        )
                      )
                    }
                  >
                    <Copy className="size-3" />
                    复制
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}

          {keysBarOpen ? (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto border-b border-border/60 px-2.5 py-2">
              {DESKTOP_VIRTUAL_KEYS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.title}
                  onClick={() => {
                    if (rfbRef.current) sendKeySequence(rfbRef.current, preset.sequence);
                  }}
                  className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-lg border border-border/80 bg-background px-3 font-mono text-xs font-medium text-foreground active:scale-95 active:bg-muted"
                >
                  {preset.label}
                </button>
              ))}
              <button
                type="button"
                title="发送 Ctrl+Alt+Del"
                onClick={() => rfbRef.current?.sendCtrlAltDel()}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center rounded-lg border border-border/80 bg-background px-3 font-mono text-xs font-medium text-muted-foreground active:scale-95 active:bg-muted"
              >
                Ctrl+Alt+Del
              </button>
            </div>
          ) : null}

          <div className="flex items-center gap-1.5 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
            <Button
              type="button"
              size="sm"
              variant={touchMode === "pan" ? "secondary" : "outline"}
              className="h-11 flex-1 rounded-xl text-xs"
              onClick={() => setTouchMode((m) => (m === "tap" ? "pan" : "tap"))}
            >
              {touchMode === "pan" ? (
                <>
                  <Hand className="size-4" /> 1:1 平移
                </>
              ) : (
                <>
                  <MousePointerClick className="size-4" /> 点按缩放
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={textComposerOpen ? "secondary" : "outline"}
              className="h-11 flex-1 rounded-xl text-xs"
              onClick={() => {
                setTextComposerOpen((open) => !open);
                setBrowserBarOpen(false);
                if (!textComposerOpen) {
                  window.setTimeout(() => textInputRef.current?.focus(), 0);
                }
              }}
            >
              <Keyboard className="size-4" /> 键盘输入
            </Button>
            <Button
              type="button"
              size="icon"
              variant={keysBarOpen ? "secondary" : "outline"}
              className="size-11 shrink-0 rounded-xl"
              aria-label="快捷键栏"
              onClick={() => setKeysBarOpen((open) => !open)}
            >
              <SlidersHorizontal className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant={browserBarOpen ? "secondary" : "outline"}
              className="size-11 shrink-0 rounded-xl"
              aria-label="浏览器"
              disabled={!desktop?.binaries.browser}
              onClick={() => {
                setBrowserBarOpen((open) => !open);
                setTextComposerOpen(false);
                window.setTimeout(() => urlInputRef.current?.focus(), 0);
              }}
            >
              <Globe className="size-4" />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="outline"
              className="size-11 shrink-0 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive"
              disabled={busy}
              onClick={() => stopDesktop.mutate()}
              aria-label="停止桌面"
            >
              <Power className="size-4" />
            </Button>
          </div>
        </div>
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
