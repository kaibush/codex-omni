import type {
  OmniMarketplacePackageSummary,
  OmniPluginManifest,
  OmniSettingField
} from "@codex-omni/plugin-sdk";
import {
  AlertTriangle,
  Download,
  ExternalLink,
  Package,
  RefreshCw,
  Shield,
  Sliders,
  Trash2,
  Upload
} from "lucide-react";
import * as React from "react";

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
const DEFAULT_REGISTRY_URL = "/omni-studio";

function readInitialRegistryUrl(): string {
  try {
    return localStorage.getItem(REGISTRY_STORAGE_KEY) || DEFAULT_REGISTRY_URL;
  } catch {
    return DEFAULT_REGISTRY_URL;
  }
}

export function PluginManagerPanel(): React.ReactElement {
  const [plugins, setPlugins] = React.useState<InstalledPluginView[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  const [registryUrl, setRegistryUrl] = React.useState<string>(readInitialRegistryUrl);
  const [remotePackages, setRemotePackages] = React.useState<OmniMarketplacePackageSummary[]>([]);
  const [remoteLoading, setRemoteLoading] = React.useState(false);
  const [busyPluginId, setBusyPluginId] = React.useState<string | null>(null);

  const [editingSettingsId, setEditingSettingsId] = React.useState<string | null>(null);
  const [draftSettings, setDraftSettings] = React.useState<Record<string, unknown>>({});

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const fetchInstalled = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/plugins", { credentials: "same-origin" });
      if (!res.ok) throw new Error(`加载已安装插件失败（HTTP ${res.status}）`);
      const data = (await res.json()) as { plugins?: InstalledPluginView[] };
      setPlugins(Array.isArray(data.plugins) ? data.plugins : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void fetchInstalled();
  }, [fetchInstalled]);

  const persistRegistryUrl = (nextUrl: string) => {
    setRegistryUrl(nextUrl);
    try {
      localStorage.setItem(REGISTRY_STORAGE_KEY, nextUrl);
    } catch {
      // Ignore storage errors
    }
  };

  const browseRegistry = async () => {
    const base = registryUrl.trim().replace(/\/+$/, "");
    if (!base) {
      setError("请输入插件市场地址");
      return;
    }
    setRemoteLoading(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`${base}/api/packages`, { credentials: "same-origin" });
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
      setNotice(`已从插件市场获取 ${list.length} 个扩展包`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setRemotePackages([]);
    } finally {
      setRemoteLoading(false);
    }
  };

  const installFromRegistry = async (pkg: OmniMarketplacePackageSummary) => {
    setBusyPluginId(pkg.id);
    setError(null);
    setNotice(null);
    try {
      const base = registryUrl.trim().replace(/\/+$/, "");
      const resolvedDownloadUrl = /^https?:\/\//i.test(pkg.downloadUrl)
        ? pkg.downloadUrl
        : new URL(pkg.downloadUrl, new URL(base, window.location.origin)).toString();
      const resolvedRegistryUrl = /^https?:\/\//i.test(base)
        ? base
        : new URL(base, window.location.origin).toString();
      const res = await fetch("/api/plugins/install-from-registry", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          url: resolvedDownloadUrl,
          registryUrl: resolvedRegistryUrl
        })
      });
      const data = (await res.json()) as { plugin?: InstalledPluginView; error?: string };
      if (!res.ok) throw new Error(data.error || `安装失败（HTTP ${res.status}）`);
      setNotice(`已安装 ${pkg.name} (${pkg.version})`);
      await fetchInstalled();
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
    try {
      const isJson = file.name.toLowerCase().endsWith(".json");
      const res = isJson
        ? await fetch("/api/plugins/install", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/json" },
            body: await file.text()
          })
        : await fetch("/api/plugins/install", {
            method: "POST",
            credentials: "same-origin",
            headers: { "content-type": "application/octet-stream" },
            body: await file.arrayBuffer()
          });
      const data = (await res.json()) as { plugin?: InstalledPluginView; error?: string };
      if (!res.ok) throw new Error(data.error || `上传安装失败（HTTP ${res.status}）`);
      setNotice(`已安装本地插件 ${data.plugin?.manifest.name ?? file.name}`);
      await fetchInstalled();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleEnabled = async (plugin: InstalledPluginView) => {
    setBusyPluginId(plugin.id);
    setError(null);
    try {
      const res = await fetch(`/api/plugins/${encodeURIComponent(plugin.id)}/state`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ enabled: !plugin.enabled })
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || `切换状态失败（HTTP ${res.status}）`);
      await fetchInstalled();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const uninstallPlugin = async (plugin: InstalledPluginView) => {
    setBusyPluginId(plugin.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/plugins/${encodeURIComponent(plugin.id)}`, {
        method: "DELETE",
        credentials: "same-origin"
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || `卸载失败（HTTP ${res.status}）`);
      if (editingSettingsId === plugin.id) setEditingSettingsId(null);
      setNotice(`已卸载 ${plugin.manifest.name}`);
      await fetchInstalled();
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
      const res = await fetch(`/api/plugins/${encodeURIComponent(plugin.id)}/settings`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ settings: draftSettings })
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || `保存设置失败（HTTP ${res.status}）`);
      setNotice(`已保存 ${plugin.manifest.name} 的配置`);
      setEditingSettingsId(null);
      await fetchInstalled();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyPluginId(null);
    }
  };

  const renderSettingField = (field: OmniSettingField) => {
    const value = draftSettings[field.key] ?? field.default;
    const setValue = (next: unknown) =>
      setDraftSettings((prev) => ({ ...prev, [field.key]: next }));

    if (field.type === "boolean") {
      return (
        <label key={field.key} className="flex items-center justify-between gap-3 py-1.5 text-sm">
          <div>
            <div className="font-medium">{field.label}</div>
            {field.description ? (
              <div className="text-xs opacity-65">{field.description}</div>
            ) : null}
          </div>
          <input
            type="checkbox"
            checked={Boolean(value)}
            onChange={(e) => setValue(e.target.checked)}
            className="h-4 w-4 accent-indigo-500"
          />
        </label>
      );
    }

    if (field.type === "select" && field.options) {
      return (
        <label key={field.key} className="block space-y-1 py-1.5 text-sm">
          <div className="font-medium">{field.label}</div>
          {field.description ? (
            <div className="text-xs opacity-65">{field.description}</div>
          ) : null}
          <select
            value={String(value)}
            onChange={(e) => setValue(e.target.value)}
            className="w-full rounded-md border border-white/15 bg-black/20 px-2.5 py-1.5 text-sm"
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
      <label key={field.key} className="block space-y-1 py-1.5 text-sm">
        <div className="font-medium">{field.label}</div>
        {field.description ? (
          <div className="text-xs opacity-65">{field.description}</div>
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
          className="w-full rounded-md border border-white/15 bg-black/20 px-2.5 py-1.5 text-sm"
        />
      </label>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold tracking-tight">扩展微内核与插件市场</h3>
          <p className="text-xs opacity-70">
            支持安装 `.omni-pkg` 扩展包与 `.omni-theme.json` 主题包，内置崩溃自动隔离与安全模式（`?safeMode=1`）。
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".omni-pkg,.json"
            className="hidden"
            onChange={(e) => void handleFileUpload(e)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/10"
          >
            <Upload className="h-3.5 w-3.5" />
            上传本地插件
          </button>
          <button
            type="button"
            onClick={() => void fetchInstalled()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 px-3 py-1.5 text-xs font-medium hover:bg-white/10 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新
          </button>
        </div>
      </div>

      {error ? (
        <div className="flex items-center gap-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {notice}
        </div>
      ) : null}

      {/* Studio Marketplace URL */}
      <section className="space-y-3 rounded-lg border border-white/10 bg-white/[0.02] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <ExternalLink className="h-4 w-4 opacity-75" />
          <span className="text-sm font-medium">Studio 插件市场源</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={registryUrl}
            onChange={(e) => persistRegistryUrl(e.target.value)}
            placeholder="/omni-studio 或 https://studio.example.com"
            className="min-w-[220px] flex-1 rounded-md border border-white/15 bg-black/20 px-3 py-1.5 text-xs font-mono"
          />
          <button
            type="button"
            onClick={() => void browseRegistry()}
            disabled={remoteLoading}
            className="inline-flex items-center gap-1.5 rounded-md bg-indigo-500/90 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {remoteLoading ? "拉取中..." : "浏览市场"}
          </button>
        </div>

        {remotePackages.length > 0 ? (
          <div className="grid gap-2 pt-2 sm:grid-cols-2">
            {remotePackages.map((pkg) => {
              const alreadyInstalled = plugins.some((p) => p.id === pkg.id);
              return (
                <div
                  key={pkg.id}
                  className="flex flex-col justify-between gap-2 rounded-md border border-white/10 bg-black/20 p-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">{pkg.name}</span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                        v{pkg.version}
                      </span>
                    </div>
                    <p className="text-xs opacity-70">{pkg.description}</p>
                    <div className="flex flex-wrap gap-1 pt-1">
                      <span className="rounded bg-white/5 px-1.5 py-0.5 font-mono text-[10px] opacity-80">
                        {pkg.id}
                      </span>
                      {pkg.overrides.length > 0 ? (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                          overrides: {pkg.overrides.join(", ")}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyPluginId === pkg.id}
                      onClick={() => void installFromRegistry(pkg)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-xs hover:bg-white/10 disabled:opacity-50"
                    >
                      <Download className="h-3 w-3" />
                      {busyPluginId === pkg.id
                        ? "安装中..."
                        : alreadyInstalled
                          ? "更新"
                          : "安装"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </section>

      {/* Installed Plugins */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Package className="h-4 w-4 opacity-75" />
          <span>已安装插件（{plugins.length}）</span>
        </div>

        {plugins.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/15 p-6 text-center text-xs opacity-65">
            暂未安装扩展插件，可通过上方上传 `.omni-pkg` / `.omni-theme.json` 或从 Studio 市场安装。
          </div>
        ) : (
          <div className="space-y-2.5">
            {plugins.map((plugin) => {
              const fields = plugin.manifest.contributes.configuration ?? [];
              const isEditing = editingSettingsId === plugin.id;
              return (
                <div
                  key={plugin.id}
                  className="rounded-lg border border-white/10 bg-white/[0.02] p-3.5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{plugin.manifest.name}</span>
                        <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                          v{plugin.version}
                        </span>
                        <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[10px] text-indigo-200">
                          {plugin.kind}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] ${
                            plugin.enabled
                              ? "bg-emerald-500/15 text-emerald-200"
                              : "bg-white/10 opacity-70"
                          }`}
                        >
                          {plugin.enabled ? "已启用" : "已禁用"}
                        </span>
                      </div>
                      <p className="text-xs opacity-70">{plugin.manifest.description}</p>
                      <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px]">
                        <span className="font-mono opacity-60">{plugin.id}</span>
                        {plugin.manifest.permissions.length > 0 ? (
                          <span className="inline-flex items-center gap-1 rounded bg-white/5 px-1.5 py-0.5 opacity-80">
                            <Shield className="h-3 w-3" />
                            {plugin.manifest.permissions.join(", ")}
                          </span>
                        ) : null}
                        {plugin.manifest.overrides.length > 0 ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-amber-200">
                            overrides: {plugin.manifest.overrides.join(", ")}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {fields.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => openSettings(plugin)}
                          className="inline-flex items-center gap-1 rounded-md border border-white/15 px-2.5 py-1 text-xs hover:bg-white/10"
                        >
                          <Sliders className="h-3 w-3" />
                          配置
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busyPluginId === plugin.id}
                        onClick={() => void toggleEnabled(plugin)}
                        className="rounded-md border border-white/15 px-2.5 py-1 text-xs hover:bg-white/10 disabled:opacity-50"
                      >
                        {plugin.enabled ? "禁用" : "启用"}
                      </button>
                      <button
                        type="button"
                        disabled={busyPluginId === plugin.id}
                        onClick={() => void uninstallPlugin(plugin)}
                        aria-label={`卸载 ${plugin.manifest.name}`}
                        className="inline-flex items-center rounded-md border border-rose-500/30 p-1.5 text-rose-300 hover:bg-rose-500/15 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing && fields.length > 0 ? (
                    <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
                      {fields.map(renderSettingField)}
                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingSettingsId(null)}
                          className="rounded-md border border-white/15 px-2.5 py-1 text-xs hover:bg-white/10"
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          disabled={busyPluginId === plugin.id}
                          onClick={() => void saveSettings(plugin)}
                          className="rounded-md bg-indigo-500/90 px-2.5 py-1 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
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
    </div>
  );
}
