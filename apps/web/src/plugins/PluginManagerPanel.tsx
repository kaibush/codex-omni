import type {
  OmniMarketplacePackageSummary,
  OmniPluginManifest,
  OmniSettingField
} from "@codex-omni/plugin-sdk";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Database,
  Download,
  ExternalLink,
  Loader2,
  Package,
  Palette,
  PanelLeft,
  RefreshCw,
  Search,
  Shield,
  Sliders,
  Sparkles,
  Store,
  Trash2,
  Upload,
  X
} from "lucide-react";
import * as React from "react";
import { Switch } from "@/components/ui/switch";
import { useTheme } from "@/context/theme-provider";
import { usePluginHost } from "@/kernel/PluginHostProvider";
import { api, getCsrf } from "@/lib/api";
import { PackagePreviewArt } from "./PackagePreviewArt";

export interface InstalledPluginView {
  id: string;
  version: string;
  kind: string;
  manifest: OmniPluginManifest;
  enabled: boolean;
  sha256: string;
  source: string;
  registryUrl: string | null;
  settings: Record<string, unknown>;
  entryUrl: string | null;
  assetBaseUrl: string;
  installedAt: number;
  updatedAt: number;
}

const REGISTRY_STORAGE_KEY = "codex-omni:plugin-registry-url";
const DEFAULT_REGISTRY_URL = "https://space.lvyrix.com/omni-studio";

type MarketFilterId = "all" | "theme" | "ui-region" | "workbench" | "fullstack";

const MARKET_FILTERS: ReadonlyArray<{
  id: MarketFilterId;
  label: string;
  icon: typeof Package;
}> = [
  { id: "all", label: "全部", icon: Package },
  { id: "theme", label: "主题包", icon: Palette },
  { id: "ui-region", label: "侧栏与壳层", icon: PanelLeft },
  { id: "workbench", label: "工作台视图", icon: Database },
  { id: "fullstack", label: "状态栏与全栈", icon: Activity }
];

const KIND_META: Record<string, { label: string; icon: typeof Package; className: string }> = {
  theme: {
    label: "主题包",
    icon: Palette,
    className:
      "border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
  },
  "ui-region": {
    label: "界面接管",
    icon: PanelLeft,
    className:
      "border-teal-500/25 bg-teal-500/10 text-teal-700 dark:border-teal-400/30 dark:text-teal-300"
  },
  workbench: {
    label: "工作台视图",
    icon: Database,
    className:
      "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:border-emerald-400/30 dark:text-emerald-300"
  },
  fullstack: {
    label: "全栈扩展",
    icon: Activity,
    className:
      "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:border-amber-400/30 dark:text-amber-300"
  }
};

function resolveRegistryDownloadUrl(baseUrl: string, downloadPath: string): string {
  if (/^https?:\/\//i.test(downloadPath)) return downloadPath;
  const normalizedBase = baseUrl.trim().replace(/\/+$/, "");
  const cleanPath = downloadPath.replace(/^\/+/, "");
  return `${normalizedBase}/${cleanPath}`;
}

function readInitialRegistryUrl(): string {
  try {
    return localStorage.getItem(REGISTRY_STORAGE_KEY) || DEFAULT_REGISTRY_URL;
  } catch {
    return DEFAULT_REGISTRY_URL;
  }
}

function cleanDisplayTitle(pkg: OmniMarketplacePackageSummary): string {
  const theme = pkg.manifest?.contributes?.themes?.[0];
  if (theme?.name) return theme.name;
  return pkg.name.replace(/\s*·\s*官方主题包$/, "");
}

function cleanDisplayDesc(pkg: OmniMarketplacePackageSummary): string {
  const theme = pkg.manifest?.contributes?.themes?.[0];
  if (theme?.description) return theme.description;
  return pkg.description.replace(/（[^（）]*）\s*$/, "");
}

export function PluginManagerPanel(): React.ReactElement {
  const pluginHost = usePluginHost();
  const { uiTheme, setUiTheme } = useTheme();
  const [plugins, setPlugins] = React.useState<InstalledPluginView[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [registryUrl, setRegistryUrl] = React.useState<string>(readInitialRegistryUrl);
  const [remotePackages, setRemotePackages] = React.useState<OmniMarketplacePackageSummary[]>([]);
  const [remoteLoading, setRemoteLoading] = React.useState(false);
  const [remoteLoadedOnce, setRemoteLoadedOnce] = React.useState(false);
  const [marketFilter, setMarketFilter] = React.useState<MarketFilterId>("all");
  const [marketQuery, setMarketQuery] = React.useState("");
  const [hideInstalled, setHideInstalled] = React.useState(false);
  const [busyPluginId, setBusyPluginId] = React.useState<string | null>(null);

  const [editingSettingsId, setEditingSettingsId] = React.useState<string | null>(null);
  const [draftSettings, setDraftSettings] = React.useState<Record<string, unknown>>({});

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const fetchInstalled = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await api<{ plugins?: InstalledPluginView[] }>("/api/plugins");
      setPlugins(Array.isArray(data.plugins) ? data.plugins : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  const browseRegistry = React.useCallback(
    async (options?: { silent?: boolean; urlOverride?: string }) => {
      const base = (options?.urlOverride ?? registryUrl).trim().replace(/\/+$/, "");
      if (!base) {
        if (!options?.silent) setError("请输入插件市场地址");
        return;
      }
      setRemoteLoading(true);
      if (!options?.silent) {
        setError(null);
        setNotice(null);
      }
      try {
        // Avoid literal "/api" so subpath prefix proxies (e.g. /us) do not rewrite external registry URLs.
        const registryPath = ["api", "registry", "packages"].join("/");
        const res = await fetch(`${base}/${registryPath}`);
        if (!res.ok) throw new Error(`拉取插件市场失败（HTTP ${res.status}）`);
        const payload = (await res.json()) as
          | OmniMarketplacePackageSummary[]
          | { packages?: OmniMarketplacePackageSummary[]; items?: OmniMarketplacePackageSummary[] };
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload.packages)
            ? payload.packages
            : Array.isArray(payload.items)
              ? payload.items
              : [];
        setRemotePackages(list);
        setRemoteLoadedOnce(true);
        if (!options?.silent) {
          setNotice(`已同步 Studio 广场，共 ${list.length} 个可用扩展包`);
        }
      } catch (err) {
        if (!options?.silent) {
          setError(err instanceof Error ? err.message : String(err));
        }
        setRemotePackages([]);
        setRemoteLoadedOnce(true);
      } finally {
        setRemoteLoading(false);
      }
    },
    [registryUrl]
  );

  React.useEffect(() => {
    void fetchInstalled();
    void browseRegistry({ silent: true });
  }, []);

  const persistRegistryUrl = (nextUrl: string) => {
    setRegistryUrl(nextUrl);
    try {
      localStorage.setItem(REGISTRY_STORAGE_KEY, nextUrl);
    } catch {
      // Ignore storage errors
    }
  };

  const installFromRegistry = async (pkg: OmniMarketplacePackageSummary) => {
    setBusyPluginId(pkg.id);
    setError(null);
    setNotice(null);
    try {
      const base = registryUrl.trim().replace(/\/+$/, "");
      const resolvedDownloadUrl = resolveRegistryDownloadUrl(base, pkg.downloadUrl);
      await api<{ plugin?: InstalledPluginView }>("/api/plugins/install-from-registry", {
        method: "POST",
        body: JSON.stringify({
          url: resolvedDownloadUrl,
          registryUrl: base
        })
      });
      await fetchInstalled();
      await pluginHost?.refreshPlugins();
      const firstThemeId = pkg.manifest?.contributes?.themes?.[0]?.id;
      setNotice(
        firstThemeId
          ? `已安装主题包「${cleanDisplayTitle(pkg)}」，点击卡片上的「应用主题」即可切换`
          : `已热安装「${pkg.name}」(${pkg.version})`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError(null);
    setNotice(null);
    setBusyPluginId("__upload__");
    try {
      const isJson = file.name.toLowerCase().endsWith(".json");
      const headers = new Headers();
      const csrf = getCsrf();
      if (csrf) headers.set("x-csrf-token", csrf);
      headers.set("content-type", isJson ? "application/json" : "application/octet-stream");
      const res = await fetch("/api/plugins/install", {
        method: "POST",
        credentials: "include",
        headers,
        body: isJson ? await file.text() : await file.arrayBuffer()
      });
      const data = (await res.json().catch(() => ({}))) as {
        plugin?: InstalledPluginView;
        error?: string;
        message?: string;
      };
      if (!res.ok) throw new Error(data.message || data.error || `上传安装失败（HTTP ${res.status}）`);
      setNotice(`已热安装本地插件「${data.plugin?.manifest.name ?? file.name}」`);
      await fetchInstalled();
      await pluginHost?.refreshPlugins();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const toggleEnabled = async (plugin: InstalledPluginView) => {
    setBusyPluginId(plugin.id);
    setError(null);
    try {
      await api(`/api/plugins/${encodeURIComponent(plugin.id)}/state`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !plugin.enabled })
      });
      await fetchInstalled();
      await pluginHost?.refreshPlugins();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const uninstallPlugin = async (pluginId: string, displayName: string, themeId?: string) => {
    setBusyPluginId(pluginId);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/plugins/${encodeURIComponent(pluginId)}`, {
        method: "DELETE"
      });
      if (editingSettingsId === pluginId) setEditingSettingsId(null);
      if (themeId && uiTheme === themeId) {
        setUiTheme("studio");
      }
      setNotice(`已卸载「${displayName}」`);
      await fetchInstalled();
      await pluginHost?.refreshPlugins();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const openSettings = (plugin: InstalledPluginView) => {
    if (editingSettingsId === plugin.id) {
      setEditingSettingsId(null);
      return;
    }
    setEditingSettingsId(plugin.id);
    setDraftSettings({ ...plugin.settings });
  };

  const saveSettings = async (plugin: InstalledPluginView) => {
    setBusyPluginId(plugin.id);
    setError(null);
    setNotice(null);
    try {
      await api(`/api/plugins/${encodeURIComponent(plugin.id)}/settings`, {
        method: "PUT",
        body: JSON.stringify({ settings: draftSettings })
      });
      setNotice(`已保存「${plugin.manifest.name}」的配置`);
      setEditingSettingsId(null);
      await fetchInstalled();
      await pluginHost?.refreshPlugins();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const installedIdSet = React.useMemo(
    () => new Set(plugins.map((p) => p.id)),
    [plugins]
  );

  const enabledCount = React.useMemo(
    () => plugins.filter((p) => p.enabled).length,
    [plugins]
  );

  const categoryCounts = React.useMemo(() => {
    const counts: Record<MarketFilterId, number> = {
      all: remotePackages.length,
      theme: 0,
      "ui-region": 0,
      workbench: 0,
      fullstack: 0
    };
    for (const pkg of remotePackages) {
      if (pkg.kind === "theme") counts.theme += 1;
      else if (pkg.kind === "ui-region") counts["ui-region"] += 1;
      else if (pkg.kind === "workbench") counts.workbench += 1;
      else counts.fullstack += 1;
    }
    return counts;
  }, [remotePackages]);

  const filteredRemotePackages = React.useMemo(() => {
    const q = marketQuery.trim().toLowerCase();
    return remotePackages.filter((pkg) => {
      if (hideInstalled && installedIdSet.has(pkg.id)) return false;
      if (marketFilter !== "all") {
        if (marketFilter === "fullstack") {
          if (pkg.kind === "theme" || pkg.kind === "ui-region" || pkg.kind === "workbench") {
            return false;
          }
        } else if (pkg.kind !== marketFilter) {
          return false;
        }
      }
      if (!q) return true;
      const theme0 = pkg.manifest?.contributes?.themes?.[0];
      return `${pkg.name} ${pkg.enName ?? ""} ${pkg.id} ${pkg.description} ${theme0?.name ?? ""} ${theme0?.badge ?? ""} ${theme0?.layoutHint ?? ""} ${(pkg.tags ?? []).join(" ")}`
        .toLowerCase()
        .includes(q);
    });
  }, [remotePackages, marketFilter, marketQuery, hideInstalled, installedIdSet]);

  const renderSettingField = (field: OmniSettingField) => {
    const value = draftSettings[field.key] ?? field.default;
    const setValue = (next: unknown) =>
      setDraftSettings((prev) => ({ ...prev, [field.key]: next }));

    if (field.type === "boolean") {
      return (
        <div
          key={field.key}
          className="flex items-center justify-between gap-3 rounded-xl border border-border/65 bg-background/70 px-3 py-2.5 text-sm"
        >
          <div className="min-w-0">
            <div className="text-xs font-semibold text-foreground">{field.label}</div>
            {field.description ? (
              <div className="text-[11px] text-muted-foreground">{field.description}</div>
            ) : null}
          </div>
          <Switch checked={Boolean(value)} onCheckedChange={(checked) => setValue(checked)} />
        </div>
      );
    }

    if (field.type === "select" && field.options) {
      return (
        <label key={field.key} className="block space-y-1.5 text-sm">
          <div className="text-xs font-semibold text-foreground">{field.label}</div>
          {field.description ? (
            <div className="text-[11px] text-muted-foreground">{field.description}</div>
          ) : null}
          <select
            value={String(value)}
            onChange={(e) => setValue(e.target.value)}
            className="h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none transition-colors focus:border-[var(--live-accent)]"
          >
            {field.options.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      );
    }

    return (
      <label key={field.key} className="block space-y-1.5 text-sm">
        <div className="text-xs font-semibold text-foreground">{field.label}</div>
        {field.description ? (
          <div className="text-[11px] text-muted-foreground">{field.description}</div>
        ) : null}
        <input
          type={
            field.type === "number"
              ? "number"
              : field.type === "secret"
                ? "password"
                : field.type === "color"
                  ? "color"
                  : "text"
          }
          value={String(value ?? "")}
          min={field.min}
          max={field.max}
          onChange={(e) =>
            setValue(field.type === "number" ? Number(e.target.value) : e.target.value)
          }
          className="h-9 w-full rounded-xl border border-border bg-background px-3 text-xs text-foreground outline-none transition-colors focus:border-[var(--live-accent)]"
        />
      </label>
    );
  };

  return (
    <div className="w-full min-w-0 max-w-full space-y-5">
      <input
        ref={fileInputRef}
        type="file"
        accept=".omni-pkg,.zip,.json"
        className="hidden"
        onChange={(e) => void handleFileUpload(e)}
      />

      {/* Top Rounded Overview Card */}
      <section className="min-w-0 overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-2xs sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-semibold tracking-tight text-foreground">
                扩展微内核与插件市场
              </h3>
              <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-border/75 bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                <Sparkles className="size-3 shrink-0" style={{ color: "var(--live-accent)" }} />
                已装 {plugins.length} · 启用 {enabledCount}
                {remotePackages.length > 0 ? ` · 广场 ${remotePackages.length}` : ""}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              支持安装{" "}
              <code className="whitespace-nowrap rounded-md border border-border/70 bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                .omni-pkg
              </code>{" "}
              扩展包与{" "}
              <code className="whitespace-nowrap rounded-md border border-border/70 bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                .omni-theme.json
              </code>{" "}
              主题包，内置崩溃自动隔离与安全模式（
              <code className="whitespace-nowrap rounded-md border border-border/70 bg-muted/70 px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                ?safeMode=1
              </code>
              ）。
            </p>
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyPluginId === "__upload__"}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-4 text-xs font-semibold text-[var(--live-accent)] transition-opacity hover:opacity-85 disabled:opacity-50"
            >
              {busyPluginId === "__upload__" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              <span>上传本地包</span>
            </button>
            <a
              href={registryUrl.trim() || DEFAULT_REGISTRY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70"
            >
              <ExternalLink className="size-3.5 text-muted-foreground" />
              <span>打开 Studio</span>
            </a>
            <button
              type="button"
              onClick={() => {
                void fetchInstalled();
                void browseRegistry({ silent: false });
              }}
              disabled={loading || remoteLoading}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted/70 disabled:opacity-50"
            >
              <RefreshCw
                className={`size-3.5 text-muted-foreground ${loading || remoteLoading ? "animate-spin" : ""}`}
              />
              <span>刷新</span>
            </button>
          </div>
        </div>
      </section>

      {/* Accessible High-Contrast Feedback Banners */}
      {error ? (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-400/35 dark:bg-rose-500/15 dark:text-rose-200"
        >
          <span className="flex min-w-0 items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            <span className="truncate">{error}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="关闭错误提示"
            className="rounded-full p-1 hover:bg-rose-500/15"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {notice ? (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-600/25 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-400/30 dark:bg-emerald-500/15 dark:text-emerald-200"
        >
          <span className="flex min-w-0 items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="关闭提示"
            className="rounded-full p-1 hover:bg-emerald-500/15"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      {/* Installed Plugins Section */}
      <section className="min-w-0 space-y-3 overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-2xs sm:p-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Package className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
            <h4 className="text-sm font-semibold text-foreground">已安装扩展与主题</h4>
            <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
              {plugins.length}
            </span>
          </div>
          {plugins.length > 0 ? (
            <span className="text-[11px] text-muted-foreground">
              停用或卸载即时热生效，无需重启服务
            </span>
          ) : null}
        </div>

        {plugins.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border/80 bg-muted/25 px-4 py-7 text-center">
            <Package className="size-5 text-muted-foreground/65" />
            <p className="text-xs font-medium text-foreground">暂未安装任何外部插件或主题</p>
            <p className="text-[11px] text-muted-foreground">
              可从下方 Studio 广场一键安装，或点击右上角「上传本地包」导入{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10.5px]">.omni-pkg</code>
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {plugins.map((plugin) => {
              const fields = plugin.manifest.contributes.configuration ?? [];
              const theme0 = plugin.manifest.contributes.themes?.[0];
              const isEditing = editingSettingsId === plugin.id;
              const isBusy = busyPluginId === plugin.id;
              const km = KIND_META[plugin.kind] ?? {
                label: plugin.kind,
                icon: Package,
                className: "border-border bg-muted text-muted-foreground"
              };
              const KindIcon = km.icon;
              const isThemeActive = Boolean(theme0 && uiTheme === theme0.id);

              return (
                <div
                  key={plugin.id}
                  className="rounded-2xl border border-border/75 bg-background/60 p-3.5 transition-colors hover:border-border"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      {theme0?.preview ? (
                        <div
                          aria-hidden="true"
                          className="grid size-10 shrink-0 place-items-center rounded-xl border shadow-2xs"
                          style={{
                            background: theme0.preview.canvas,
                            borderColor: theme0.preview.border
                          }}
                        >
                          <span
                            className="size-4 rounded-full shadow-xs ring-2 ring-white/40"
                            style={{ background: theme0.preview.accent }}
                          />
                        </div>
                      ) : (
                        <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-border/75 bg-muted/60 text-muted-foreground">
                          <KindIcon className="size-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {theme0?.name ?? plugin.manifest.name}
                          </span>
                          <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                            v{plugin.version}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${km.className}`}
                          >
                            <KindIcon className="size-2.5" />
                            {km.label}
                          </span>
                          {isThemeActive ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                              <Check className="size-2.5" />
                              当前主题
                            </span>
                          ) : null}
                        </div>
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                          {theme0?.description ?? plugin.manifest.description}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10.5px] text-muted-foreground">
                          <span className="rounded-md bg-muted/70 px-1.5 py-0.5 font-mono">
                            {plugin.id}
                          </span>
                          {plugin.manifest.permissions.length > 0 ? (
                            <span className="inline-flex items-center gap-1 rounded-md bg-muted/70 px-1.5 py-0.5">
                              <Shield className="size-2.5" />
                              {plugin.manifest.permissions.join(" · ")}
                            </span>
                          ) : null}
                          {plugin.manifest.overrides.length > 0 ? (
                            <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-amber-700 dark:text-amber-300">
                              接管: {plugin.manifest.overrides.join(", ")}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/60 pt-2.5 sm:border-t-0 sm:pt-0">
                      {theme0 && plugin.enabled && !isThemeActive ? (
                        <button
                          type="button"
                          onClick={() => setUiTheme(theme0.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-3 text-xs font-semibold text-[var(--live-accent)] transition-opacity hover:opacity-85"
                        >
                          应用主题
                        </button>
                      ) : null}
                      {fields.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => openSettings(plugin)}
                          className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted/70"
                        >
                          <Sliders className="size-3" />
                          配置
                        </button>
                      ) : null}
                      <div className="flex items-center gap-1.5 pl-1">
                        <Switch
                          checked={plugin.enabled}
                          disabled={isBusy}
                          aria-label={`${plugin.enabled ? "禁用" : "启用"} ${plugin.manifest.name}`}
                          onCheckedChange={() => void toggleEnabled(plugin)}
                        />
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void uninstallPlugin(
                            plugin.id,
                            theme0?.name ?? plugin.manifest.name,
                            theme0?.id
                          )
                        }
                        aria-label={`卸载 ${plugin.manifest.name}`}
                        title="彻底卸载"
                        className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50 dark:hover:text-rose-300"
                      >
                        {isBusy ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="size-3.5" />
                        )}
                      </button>
                    </div>
                  </div>

                  {isEditing && fields.length > 0 ? (
                    <div className="mt-3 space-y-3 rounded-xl border border-border/70 bg-muted/25 p-3.5">
                      <div className="grid gap-2.5 sm:grid-cols-2">
                        {fields.map(renderSettingField)}
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingSettingsId(null)}
                          className="h-8 rounded-full border border-border bg-card px-3.5 text-xs font-medium text-foreground hover:bg-muted/70"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void saveSettings(plugin)}
                          className="h-8 rounded-full border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-4 text-xs font-semibold text-[var(--live-accent)] hover:opacity-85 disabled:opacity-50"
                        >
                          保存配置
                        </button>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Studio Marketplace Discovery Section */}
      <section className="w-full min-w-0 max-w-full space-y-4 overflow-hidden rounded-2xl border border-border/80 bg-card p-4 shadow-2xs sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Store className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
            <h4 className="text-sm font-semibold text-foreground">Studio 插件与主题广场</h4>
            {remotePackages.length > 0 ? (
              <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[10.5px] font-medium text-muted-foreground">
                {filteredRemotePackages.length} / {remotePackages.length}
              </span>
            ) : null}
          </div>
        </div>

        {/* Source URL Bar */}
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center">
          <input
            type="text"
            value={registryUrl}
            onChange={(e) => persistRegistryUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void browseRegistry({ silent: false });
            }}
            placeholder="https://space.lvyrix.com/omni-studio"
            aria-label="Studio 插件市场源地址"
            className="h-9 w-full min-w-0 flex-1 rounded-full border border-border bg-background px-4 font-mono text-xs text-foreground outline-none transition-colors focus:border-[var(--live-accent)]"
          />
          <button
            type="button"
            onClick={() => void browseRegistry({ silent: false })}
            disabled={remoteLoading}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-4 text-xs font-semibold text-[var(--live-accent)] transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {remoteLoading ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            <span>{remoteLoading ? "同步中..." : "同步市场"}</span>
          </button>
        </div>

        {/* Search & Rounded Filter Pills */}
        {remotePackages.length > 0 ? (
          <div className="flex min-w-0 flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
            <div className="no-scrollbar flex w-full min-w-0 max-w-full items-center gap-1.5 overflow-x-auto pb-0.5">
              {MARKET_FILTERS.map((f) => {
                const active = marketFilter === f.id;
                const Icon = f.icon;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMarketFilter(f.id)}
                    className={`inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors ${
                      active
                        ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] font-semibold text-[var(--live-accent)]"
                        : "border-border/75 bg-background text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                    }`}
                  >
                    <Icon className="size-3" />
                    <span>{f.label}</span>
                    <span className="font-mono text-[10px] opacity-75">
                      {categoryCounts[f.id]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex w-full min-w-0 items-center gap-2 lg:w-auto">
              <label className="relative min-w-0 flex-1 lg:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="text"
                  value={marketQuery}
                  onChange={(e) => setMarketQuery(e.target.value)}
                  placeholder="搜索名称、动效或 ID..."
                  className="h-8 w-full min-w-0 rounded-full border border-border bg-background pr-7 pl-8 text-xs text-foreground outline-none transition-colors focus:border-[var(--live-accent)]"
                />
                {marketQuery ? (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => setMarketQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="size-3.5" />
                  </button>
                ) : null}
              </label>

              {plugins.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setHideInstalled((v) => !v)}
                  className={`inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-[11px] font-medium transition-colors ${
                    hideInstalled
                      ? "border-[var(--live-accent)] bg-[var(--live-accent-soft)] text-[var(--live-accent)]"
                      : "border-border/75 bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  仅未安装
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Cards Grid */}
        {remoteLoading && remotePackages.length === 0 ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-border/75 bg-muted/20 py-12 text-xs text-muted-foreground">
            <Loader2 className="size-4 animate-spin" style={{ color: "var(--live-accent)" }} />
            <span>正在连接 Omni Studio 插件与主题广场...</span>
          </div>
        ) : filteredRemotePackages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border/75 bg-muted/20 px-4 py-10 text-center text-xs text-muted-foreground">
            {remoteLoadedOnce && remotePackages.length === 0
              ? "未能获取远程扩展列表，请检查市场地址后点击「同步市场」"
              : "没有匹配的扩展包，试试清空搜索或切换分类"}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {filteredRemotePackages.map((pkg) => {
              const installedItem = plugins.find((p) => p.id === pkg.id);
              const hasUpdate = Boolean(installedItem && installedItem.version !== pkg.version);
              const isBusy = busyPluginId === pkg.id;
              const theme0 = pkg.manifest?.contributes?.themes?.[0];
              const title = cleanDisplayTitle(pkg);
              const desc = cleanDisplayDesc(pkg);
              const isThemeActive = Boolean(theme0 && uiTheme === theme0.id);

              return (
                <article
                  key={pkg.id}
                  className="group flex min-w-0 flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-border/80 bg-background/60 p-3 shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--live-accent-border)] hover:bg-card hover:shadow-sm"
                >
                  <div className="space-y-2.5">
                    <PackagePreviewArt registryUrl={registryUrl} pkg={pkg} className="h-[104px]" />

                    <div className="space-y-1 px-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <h5 className="truncate text-sm font-semibold text-foreground">
                          {title}
                        </h5>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
                          v{pkg.version}
                        </span>
                      </div>

                      <p className="line-clamp-2 min-h-[2.25rem] text-xs leading-relaxed text-muted-foreground">
                        {desc}
                      </p>

                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                        <span className="max-w-full truncate rounded-md bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                          {pkg.id}
                        </span>
                        {pkg.overrides.length > 0 ? (
                          <span className="rounded-md border border-amber-500/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
                            接管 {pkg.overrides.join(", ")}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 border-t border-border/60 px-0.5 pt-2.5">
                    <span className="truncate text-[11px] text-muted-foreground">
                      {isThemeActive ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-700 dark:text-emerald-300">
                          <Check className="size-3" />
                          使用中
                        </span>
                      ) : installedItem ? (
                        <span className="inline-flex items-center gap-1 text-foreground/80">
                          <CheckCircle2 className="size-3 text-emerald-600 dark:text-emerald-400" />
                          已安装
                        </span>
                      ) : (
                        theme0?.layoutHint ?? pkg.author
                      )}
                    </span>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {installedItem ? (
                        <>
                          {hasUpdate ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void installFromRegistry(pkg)}
                              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--live-accent)] hover:opacity-85 disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2 className="size-3 animate-spin" />
                              ) : (
                                <Download className="size-3" />
                              )}
                              <span>更新</span>
                            </button>
                          ) : theme0 && !isThemeActive ? (
                            <button
                              type="button"
                              onClick={() => setUiTheme(theme0.id)}
                              className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--live-accent-border)] bg-[var(--live-accent-soft)] px-2.5 text-[11px] font-semibold text-[var(--live-accent)] hover:opacity-85"
                            >
                              应用
                            </button>
                          ) : null}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void uninstallPlugin(pkg.id, title, theme0?.id)}
                            className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-card px-2.5 text-[11px] font-medium text-muted-foreground transition-colors hover:border-rose-500/40 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50 dark:hover:text-rose-300"
                          >
                            {isBusy ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : (
                              <Trash2 className="size-3" />
                            )}
                            <span>卸载</span>
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void installFromRegistry(pkg)}
                          className="inline-flex h-7 items-center gap-1 rounded-full border border-[var(--live-accent)] bg-[var(--live-accent-soft)] px-3 text-[11px] font-semibold text-[var(--live-accent)] transition-all hover:opacity-85 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2 className="size-3 animate-spin" />
                          ) : (
                            <Download className="size-3" />
                          )}
                          <span>{isBusy ? "安装中" : "安装"}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
