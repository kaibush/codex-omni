import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import RFB from "@novnc/novnc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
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
  MousePointerClick,
  Play,
  Power,
  RefreshCw,
  RotateCw,
  Send,
  Smartphone,
  SquareTerminal,
  X,
  XCircle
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
  DESKTOP_INSTALL_COMMAND,
  DESKTOP_RESOLUTION_OPTIONS,
  DESKTOP_VIRTUAL_KEYS,
  normalizeBrowserUrl,
  rfbViewportOptions,
  sendKeySequence,
  sendTextKeystrokes,
  type DesktopTouchMode
} from "./desktop-panel";

type VncConnectionState = "idle" | "connecting" | "connected" | "disconnected";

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
      label: vnc === "connecting" ? "连接画面中" : "运行中"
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
  const vncMountRef = useRef<HTMLDivElement | null>(null);
  const rfbRef = useRef<RFB | null>(null);
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const [isMobileLayout, setIsMobileLayout] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [selectedResolution, setSelectedResolution] = useState<string>(
    () =>
      defaultResolution ||
      (typeof window !== "undefined" && window.innerWidth < 640 ? "900x1440" : "1440x900")
  );
  const [touchMode, setTouchMode] = useState<DesktopTouchMode>("tap");
  const [viewOnly, setViewOnly] = useState(false);
  const [vncState, setVncState] = useState<VncConnectionState>("idle");
  const [vncNotice, setVncNotice] = useState<string | null>(null);
  const [reconnectTick, setReconnectTick] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [keysBarOpen, setKeysBarOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth < 640 : false
  );
  const [textComposerOpen, setTextComposerOpen] = useState(false);
  const [textDraft, setTextDraft] = useState("");
  const [browserBarOpen, setBrowserBarOpen] = useState(false);
  const [browserUrl, setBrowserUrl] = useState("http://localhost:5173");
  const [remoteClipboard, setRemoteClipboard] = useState("");
  const [logsOpen, setLogsOpen] = useState(false);
  const [desktopTitle, setDesktopTitle] = useState("");

  useEffect(() => {
    const onResize = () => setIsMobileLayout(window.innerWidth < 640);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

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

  useEffect(() => {
    if (desktop?.status === "running" && desktop.resolution) {
      setSelectedResolution(desktop.resolution);
    }
  }, [desktop?.status, desktop?.resolution]);

  const startDesktop = useMutation({
    mutationFn: (resolution?: string) =>
      api<DesktopStatus>("/api/desktop/start", {
        method: "POST",
        body: JSON.stringify({ resolution: resolution ?? selectedResolution })
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(["desktop-status"], next);
      setVncNotice(null);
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
      toast.success("虚拟桌面已停止");
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "停止虚拟桌面失败")
  });

  const restartDesktop = useMutation({
    mutationFn: (resolution?: string) =>
      api<DesktopStatus>("/api/desktop/restart", {
        method: "POST",
        body: JSON.stringify({ resolution: resolution ?? selectedResolution })
      }),
    onSuccess: (next) => {
      queryClient.setQueryData(["desktop-status"], next);
      setVncNotice(null);
      setReconnectTick((n) => n + 1);
      toast.success(`桌面分辨率已切换为 ${next.resolution}`);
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
      toast.success(`已在桌面中打开浏览器 (${res.url})`);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "启动浏览器失败")
  });

  const launchTerminal = useMutation({
    mutationFn: () =>
      api<{ pid: number | null }>("/api/desktop/terminal", {
        method: "POST",
        body: JSON.stringify(projectId ? { projectId } : {})
      }),
    onSuccess: () => toast.success("已在桌面中打开图形终端"),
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
      instance.background = "rgb(12, 13, 16)";
    },
    [isFullscreen, isMobileLayout, touchMode, viewOnly]
  );

  useEffect(() => {
    if (rfbRef.current) applyRfbSettings(rfbRef.current);
  }, [applyRfbSettings]);

  const running = desktop?.status === "running";
  const stageActive = running && !restartDesktop.isPending;

  // Connect RFB whenever the backend desktop is running and this panel is active.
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
          setVncNotice("画面连接已断开，正在尝试重连…");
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

  const handleResolutionChange = (nextResolution: string) => {
    setSelectedResolution(nextResolution);
    if (desktop?.status === "running" && nextResolution !== desktop.resolution) {
      restartDesktop.mutate(nextResolution);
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

  return (
    <div
      ref={rootRef}
      className="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-background text-foreground"
    >
      {/* Top Toolbar */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/70 bg-card/60 px-3 py-2 backdrop-blur-sm sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/75 bg-background/80 px-2.5 py-1 text-xs font-medium whitespace-nowrap">
            <span className={`size-2 shrink-0 rounded-full ${tone.dot}`} />
            <span className={tone.text}>{tone.label}</span>
            {desktop?.display ? (
              <span className="font-mono text-[11px] text-muted-foreground">{desktop.display}</span>
            ) : null}
          </span>

          <Select value={selectedResolution} onValueChange={handleResolutionChange}>
            <SelectTrigger
              aria-label="桌面分辨率"
              disabled={busy}
              className="h-8 w-auto max-w-[10.5rem] rounded-full border-border/75 bg-background/80 px-2.5 font-mono text-[11px] sm:max-w-none"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DESKTOP_RESOLUTION_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {isMobileLayout ? option.shortLabel : option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {running && uptimeText ? (
            <span
              className="hidden whitespace-nowrap font-mono text-[11px] leading-none text-muted-foreground 2xl:inline"
              title={desktopTitle || undefined}
            >
              运行 {uptimeText} · {desktop.activeViewers} 查看者
            </span>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {running ? (
            <div key="toolbar-running" className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={browserBarOpen ? "secondary" : "outline"}
                className="hidden h-8 rounded-full px-2.5 text-xs sm:inline-flex"
                disabled={!desktop?.binaries.browser || launchBrowser.isPending}
                onClick={() => {
                  setBrowserBarOpen((open) => !open);
                  setTextComposerOpen(false);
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

              <Button
                type="button"
                size="sm"
                variant={touchMode === "pan" ? "secondary" : "outline"}
                className="hidden h-8 rounded-full px-2.5 text-xs sm:inline-flex"
                onClick={() => setTouchMode((mode) => (mode === "tap" ? "pan" : "tap"))}
                title={
                  touchMode === "pan"
                    ? "当前为 1:1 拖拽平移模式，点击切回自适应缩放"
                    : "当前为自适应缩放模式，点击切到 1:1 拖拽"
                }
              >
                {touchMode === "pan" ? (
                  <>
                    <Hand className="size-3.5" />
                    <span className="hidden sm:inline">1:1 拖拽</span>
                  </>
                ) : (
                  <>
                    <MousePointerClick className="size-3.5" />
                    <span className="hidden sm:inline">自适应</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                variant={textComposerOpen || keysBarOpen ? "secondary" : "outline"}
                className="hidden h-8 rounded-full px-2.5 text-xs sm:inline-flex"
                onClick={() => {
                  setKeysBarOpen((open) => !open);
                  setTextComposerOpen((open) => !open);
                  if (!textComposerOpen) {
                    window.setTimeout(() => textInputRef.current?.focus(), 0);
                  }
                }}
              >
                <Keyboard className="size-3.5" />
                输入/快捷键
              </Button>

              <Button
                type="button"
                size="icon"
                variant="outline"
                className="hidden size-8 rounded-full md:inline-flex"
                aria-label="截取桌面画面"
                title="截图下载"
                onClick={handleScreenshot}
              >
                <Camera className="size-3.5" />
              </Button>

              <Button
                type="button"
                size="icon"
                variant="outline"
                className="hidden size-8 rounded-full md:inline-flex"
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
                    size="sm"
                    variant="outline"
                    className="h-8 rounded-full px-2.5 text-xs"
                  >
                    操作
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48 rounded-xl">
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
                  <DropdownMenuItem onSelect={() => setViewOnly((v) => !v)}>
                    <Eye /> {viewOnly ? "恢复操作控制" : "切换为只读查看"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setKeysBarOpen((v) => !v)}>
                    <Keyboard /> {keysBarOpen ? "隐藏快捷键条" : "显示快捷键条"}
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={handleScreenshot}>
                    <Camera /> 保存当前截图
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setReconnectTick((n) => n + 1)}>
                    <RefreshCw /> 重连画面
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setLogsOpen(true)}>
                    <FileText /> 查看诊断日志
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onSelect={() => restartDesktop.mutate(selectedResolution)}>
                    <RotateCw /> 重启桌面
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => stopDesktop.mutate()}
                  >
                    <Power /> 停止桌面（释放进程）
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                type="button"
                size="sm"
                variant="destructive"
                className="hidden h-8 rounded-full px-3 text-xs sm:inline-flex"
                disabled={busy}
                onClick={() => stopDesktop.mutate()}
              >
                <Power className="size-3.5" />
                停止桌面
              </Button>
            </div>
          ) : (
            <div key="toolbar-stopped" className="flex shrink-0 items-center gap-1.5">
              <Button
                type="button"
                size="icon"
                variant="outline"
                className="size-8 rounded-full"
                aria-label="刷新桌面状态"
                onClick={() => void statusQuery.refetch()}
              >
                <RefreshCw className={`size-3.5 ${statusQuery.isFetching ? "animate-spin" : ""}`} />
              </Button>
              {desktop?.logs.length ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 rounded-full px-2.5 text-xs"
                  onClick={() => setLogsOpen(true)}
                >
                  <FileText className="size-3.5" />
                  日志
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="h-8 rounded-full px-3.5 text-xs"
                disabled={busy || !desktop?.available}
                onClick={() => startDesktop.mutate(selectedResolution)}
              >
                {busy ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Play className="size-3.5" />
                )}
                启动桌面
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Main Viewport Stage */}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#0c0d10]">
        {/* Keep the noVNC mount container stable so external DOM mutations inside it never collide with React reconciliation */}
        <div
          className={
            running
              ? "relative flex min-h-0 flex-1 flex-col overflow-hidden"
              : "hidden"
          }
        >
          <div
            ref={vncMountRef}
            className="h-full min-h-0 w-full flex-1 touch-none select-none overflow-hidden"
            aria-label="虚拟桌面画布"
          />

          {running && (vncState !== "connected" || restartDesktop.isPending) ? (
            <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3.5 py-1.5 text-xs text-white shadow-lg backdrop-blur-md">
                <LoaderCircle className="size-3.5 animate-spin text-emerald-400" />
                <span>
                  {restartDesktop.isPending
                    ? "正在切换分辨率并重启桌面…"
                    : (vncNotice ?? "正在建立 VNC 画面连接…")}
                </span>
              </div>
            </div>
          ) : null}

          {running && viewOnly ? (
            <div className="pointer-events-none absolute right-3 top-3 z-10 rounded-full border border-amber-400/30 bg-amber-500/15 px-2.5 py-1 font-mono text-[11px] text-amber-300 backdrop-blur-md">
              只读观察模式
            </div>
          ) : null}

          {running && isMobileLayout && vncState === "connected" && !restartDesktop.isPending ? (
            <div className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/10 bg-black/55 px-2.5 py-0.5 font-mono text-[10px] text-white/75 backdrop-blur-sm">
              {touchMode === "pan"
                ? "单指拖动平移 · 轻点左键 · 双指滚动"
                : "单指左键 · 双指轻触右键 · 双指滚动"}
            </div>
          ) : null}
        </div>

        {!running ? (
          <div
            key="stage-stopped"
            className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-4 sm:p-8"
          >
            <div className="w-full max-w-xl rounded-3xl border border-border/80 bg-card p-5 text-card-foreground shadow-xl sm:p-7">
              <div className="flex items-start gap-3.5">
                <span className="grid size-11 shrink-0 place-items-center rounded-2xl border border-border bg-muted/60">
                  <Monitor className="size-5 text-foreground" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="studio-display text-lg font-semibold tracking-tight">
                      轻量虚拟桌面
                    </h2>
                    <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground">
                      Xvfb · Openbox · x11vnc
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                    在宿主机独立拉起隔离的虚拟屏幕。切回对话、文件或关闭网页时桌面继续保持后台运行，Codex
                    / Claude Code 与终端会自动继承当前 <code className="font-mono">DISPLAY</code>
                    ，便于有头浏览器调试与人工接管。
                  </p>
                </div>
              </div>

              {statusQuery.isPending ? (
                <div className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
                  <LoaderCircle className="size-4 animate-spin" />
                  正在检测宿主机桌面环境…
                </div>
              ) : desktop && !desktop.supported ? (
                <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-700 dark:text-amber-300">
                  <div className="flex items-center gap-2 font-medium">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>{desktop.unsupportedReason}</span>
                  </div>
                </div>
              ) : (
                <>
                  {/* Dependency Matrix */}
                  <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                      { name: "Xvfb", ok: Boolean(desktop?.binaries.xvfb) },
                      { name: "Openbox", ok: Boolean(desktop?.binaries.openbox) },
                      { name: "x11vnc", ok: Boolean(desktop?.binaries.x11vnc) },
                      { name: "浏览器", ok: Boolean(desktop?.binaries.browser) }
                    ].map((item) => (
                      <div
                        key={item.name}
                        className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3 py-2 text-xs"
                      >
                        <span className="font-mono font-medium">{item.name}</span>
                        {item.ok ? (
                          <CheckCircle2 className="size-3.5 text-emerald-500" />
                        ) : (
                          <XCircle className="size-3.5 text-muted-foreground/60" />
                        )}
                      </div>
                    ))}
                  </div>

                  {desktop?.lastError ? (
                    <div className="mt-4 rounded-2xl border border-destructive/35 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive">
                      {desktop.lastError}
                    </div>
                  ) : null}

                  {desktop && !desktop.available ? (
                    <div className="mt-5 space-y-2.5 rounded-2xl border border-border bg-muted/35 p-4">
                      <p className="text-xs font-medium text-foreground">
                        缺少系统组件：{desktop.missingBinaries.join("、")}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        请在 Linux 宿主机执行以下命令安装（无需安装 Docker 或额外桌面）：
                      </p>
                      <div className="flex items-center gap-2 rounded-xl border border-border bg-background px-3 py-2">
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
                    <div className="mt-5 space-y-4">
                      <div>
                        <p className="mb-2 text-xs font-medium text-muted-foreground">
                          选择桌面分辨率
                        </p>
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {DESKTOP_RESOLUTION_OPTIONS.map((option) => {
                            const selected = selectedResolution === option.value;
                            return (
                              <button
                                key={option.value}
                                type="button"
                                onClick={() => setSelectedResolution(option.value)}
                                className={`flex min-h-[44px] items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                                  selected
                                    ? "border-foreground bg-foreground text-background"
                                    : "border-border bg-background hover:bg-muted/60"
                                }`}
                              >
                                <span className="font-mono">{option.shortLabel}</span>
                                {option.mobileRecommended ? (
                                  <Smartphone className="size-3.5 opacity-80" />
                                ) : null}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <Button
                          type="button"
                          className="h-11 flex-1 rounded-2xl text-sm font-medium sm:flex-none sm:px-6"
                          disabled={busy || !desktop?.available}
                          onClick={() => startDesktop.mutate(selectedResolution)}
                        >
                          {busy ? (
                            <LoaderCircle className="size-4 animate-spin" />
                          ) : (
                            <Play className="size-4" />
                          )}
                          启动轻量桌面
                        </Button>
                        <span className="text-[11px] text-muted-foreground">
                          仅监听 127.0.0.1，经登录鉴权隧道访问
                        </span>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {/* Browser Quick URL Bar */}
      {running && browserBarOpen ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            launchBrowser.mutate(browserUrl);
          }}
          className="flex shrink-0 flex-wrap items-center gap-2 border-t border-border/70 bg-card px-3 py-2 sm:flex-nowrap sm:px-4"
        >
          <Globe className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
          <Input
            ref={urlInputRef}
            value={browserUrl}
            onChange={(event) => setBrowserUrl(event.target.value)}
            placeholder="输入要打开的 URL，例如 http://localhost:5173"
            className="h-10 min-w-0 flex-1 rounded-xl text-base sm:h-8 sm:text-xs"
            enterKeyHint="go"
          />
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-10 rounded-xl px-2.5 font-mono text-xs sm:h-8"
              onClick={() => setBrowserUrl("http://localhost:5173")}
            >
              :5173
            </Button>
            <Button
              type="submit"
              size="sm"
              className="h-10 rounded-xl px-3.5 text-xs sm:h-8"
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
              className="size-10 rounded-xl sm:size-8"
              aria-label="关闭地址栏"
              onClick={() => setBrowserBarOpen(false)}
            >
              <X className="size-4" />
            </Button>
          </div>
        </form>
      ) : null}

      {/* iOS / Desktop Text Input & Clipboard Sync Bar */}
      {running && textComposerOpen ? (
        <div className="shrink-0 space-y-2 border-t border-border/70 bg-card px-3 py-2.5 sm:px-4">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleSendTextPaste(true);
            }}
            className="flex flex-col gap-2 sm:flex-row sm:items-center"
          >
            <Input
              ref={textInputRef}
              value={textDraft}
              onChange={(event) => setTextDraft(event.target.value)}
              placeholder="输入中文/英文或命令（支持 iOS 输入法）…"
              className="h-11 w-full min-w-0 rounded-xl text-base sm:h-8 sm:w-auto sm:flex-1 sm:text-xs"
              enterKeyHint="send"
            />
            <div className="flex shrink-0 items-center justify-end gap-1.5">
              <Button
                type="submit"
                size="sm"
                className="h-11 flex-1 rounded-xl px-3 text-xs sm:h-8 sm:flex-none"
                disabled={!textDraft}
              >
                <Send className="size-3.5" />
                粘贴+回车
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-11 rounded-xl px-3 text-xs sm:h-8 sm:px-2.5"
                disabled={!textDraft}
                onClick={() => handleSendTextPaste(false)}
              >
                仅粘贴
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-11 rounded-xl px-3 text-xs sm:h-8 sm:px-2.5"
                disabled={!textDraft}
                onClick={() => handleSendTextKeys(false)}
                title="逐键发送（适合无粘贴的输入框或终端密码）"
              >
                逐键
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="size-11 rounded-xl sm:size-8"
                aria-label="收起输入框"
                onClick={() => setTextComposerOpen(false)}
              >
                <X className="size-4" />
              </Button>
            </div>
          </form>

          {remoteClipboard ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/40 px-3 py-1.5 text-xs">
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

      {/* Virtual Keys & Mobile Touch Dock */}
      {running && (keysBarOpen || isMobileLayout) ? (
        <div className="shrink-0 border-t border-border/70 bg-card/95 px-2.5 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-md sm:px-4 sm:py-2">
          {/* Mobile primary touch actions (44px tap targets) */}
          <div className="mb-2 flex items-center gap-1.5 sm:hidden">
            <Button
              type="button"
              size="sm"
              variant={touchMode === "pan" ? "default" : "outline"}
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
              variant={textComposerOpen ? "default" : "outline"}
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
              size="sm"
              variant={browserBarOpen ? "default" : "outline"}
              className="h-11 rounded-xl px-3 text-xs"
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
              size="sm"
              variant="destructive"
              className="h-11 rounded-xl px-3 text-xs"
              disabled={busy}
              onClick={() => stopDesktop.mutate()}
              aria-label="停止桌面"
            >
              <Power className="size-4" />
            </Button>
          </div>

          {/* Horizontal scrollable virtual key rail */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
            {DESKTOP_VIRTUAL_KEYS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                title={preset.title}
                onClick={() => {
                  if (rfbRef.current) sendKeySequence(rfbRef.current, preset.sequence);
                }}
                className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl border border-border/80 bg-background px-3 font-mono text-xs font-medium text-foreground transition-colors active:scale-95 active:bg-muted sm:min-h-[30px] sm:rounded-lg sm:px-2.5 sm:text-[11px]"
              >
                {preset.label}
              </button>
            ))}
            <button
              type="button"
              title="发送 Ctrl+Alt+Del"
              onClick={() => rfbRef.current?.sendCtrlAltDel()}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl border border-border/80 bg-background px-3 font-mono text-xs font-medium text-muted-foreground transition-colors active:scale-95 active:bg-muted sm:min-h-[30px] sm:rounded-lg sm:px-2.5 sm:text-[11px]"
            >
              Ctrl+Alt+Del
            </button>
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
