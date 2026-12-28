import { Component, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { appHomeUrl, appStorageKey } from "@/lib/deployment";

const CHUNK_ERROR_PATTERNS = [
  /ChunkLoadError/i,
  /Loading (?:CSS )?chunk/i,
  /Failed to fetch dynamically imported module/i,
  /Importing a module script failed/i,
  /error loading dynamically imported module/i,
  /Unable to preload CSS/i
];

function extractErrorDetails(error: unknown): { name: string; message: string } {
  if (error instanceof Error) {
    return { name: error.name, message: error.message || error.name };
  }
  if (typeof error === "object" && error !== null) {
    const record = error as { name?: unknown; message?: unknown };
    const name = typeof record.name === "string" ? record.name : "";
    const message = typeof record.message === "string" ? record.message : String(error);
    return { name, message };
  }
  return { name: "", message: typeof error === "string" ? error : String(error ?? "") };
}

/** Returns true when an error looks like a stale/missing dynamic JS/CSS chunk failure. */
export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const { name, message } = extractErrorDetails(error);
  if (name === "ChunkLoadError") return true;
  return CHUNK_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export interface RouteErrorBoundaryProps {
  children: ReactNode;
  onReload?: () => void;
  onGoHome?: () => void;
}

interface RouteErrorBoundaryState {
  error: unknown;
}

const CHUNK_RELOAD_KEY = "codex-omni:chunk-reload-ts";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

function tryAutoReloadForStaleChunk(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const key = appStorageKey(CHUNK_RELOAD_KEY);
    const last = Number(window.sessionStorage.getItem(key) ?? "0");
    if (Date.now() - last < CHUNK_RELOAD_COOLDOWN_MS) return false;
    window.sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

/** Catches route chunk-load failures and unexpected render errors with recovery actions. */
export class RouteErrorBoundary extends Component<
  RouteErrorBoundaryProps,
  RouteErrorBoundaryState
> {
  override state: RouteErrorBoundaryState = {
    error: null
  };

  static getDerivedStateFromError(error: unknown): RouteErrorBoundaryState {
    return { error };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error("[RouteErrorBoundary]", error, info.componentStack);
    if (isChunkLoadError(error) && !this.props.onReload) {
      tryAutoReloadForStaleChunk();
    }
  }

  private handleReload = () => {
    if (this.props.onReload) {
      this.props.onReload();
      return;
    }
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ error: null });
    if (this.props.onGoHome) {
      this.props.onGoHome();
      return;
    }
    window.location.assign(appHomeUrl());
  };

  override render() {
    const { error } = this.state;
    if (!error) {
      return this.props.children;
    }

    const chunkError = isChunkLoadError(error);
    const { message } = extractErrorDetails(error);

    return (
      <div className="grid min-h-svh w-full place-items-center bg-background px-4 py-8 text-foreground">
        <div
          role="alert"
          className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          <div className="flex items-start gap-3.5">
            <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-border bg-muted text-foreground">
              <AlertTriangle className="size-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1.5">
              <h1 className="studio-display text-base font-semibold text-foreground">
                {chunkError ? "页面资源已更新" : "页面渲染出现异常"}
              </h1>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {chunkError
                  ? "检测到工作台已更新或页面资源加载失败，请刷新页面以加载最新版本"
                  : "当前页面遇到未预期的渲染错误，您可以刷新页面或返回首页继续使用。"}
              </p>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <Button type="button" onClick={this.handleReload}>
              <RefreshCw className="size-4" />
              立即刷新
            </Button>
            <Button type="button" variant="outline" onClick={this.handleGoHome}>
              <Home className="size-4" />
              返回首页
            </Button>
          </div>

          {message ? (
            <details className="mt-4 rounded-xl border border-border/70 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
              <summary className="cursor-pointer select-none font-medium text-foreground/80">
                查看错误详情
              </summary>
              <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-[11px] leading-relaxed text-muted-foreground">
                {message}
              </pre>
            </details>
          ) : null}
        </div>
      </div>
    );
  }
}
