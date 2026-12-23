import { useRef, useState } from "react";
import { Check, Copy, Download, Puzzle, Sparkles, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/context/theme-provider";
import { exportThemeAsPluginTemplate, registerCustomThemePlugin } from "./plugin-sdk";
import type { UiThemeId } from "./registry";

/**
 * Interactive Third-Party Theme Plugin Creator & Importer panel.
 * Allows theme authors to fork any of the 30 built-in themes into a JSON plugin
 * manifest, customize layoutMode/homeStyle/chatStyle/scene/tokens/customCss,
 * install it at runtime with zero backend changes, or export `.omni-theme.json`.
 */
export function ThemePluginStudioPanel({
  onInstalled
}: {
  onInstalled?: (pluginId: UiThemeId) => void;
}) {
  const { uiTheme, setUiTheme, allUiThemes } = useTheme();
  const [templateBase, setTemplateBase] = useState<UiThemeId>(uiTheme);
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(exportThemeAsPluginTemplate(uiTheme), null, 2)
  );
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleLoadTemplate = (baseId: UiThemeId) => {
    setTemplateBase(baseId);
    setJsonText(JSON.stringify(exportThemeAsPluginTemplate(baseId), null, 2));
    setError(null);
    setStatus(null);
  };

  const handleInstall = () => {
    setError(null);
    setStatus(null);
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch (err) {
      setError(`JSON 语法错误：${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const result = registerCustomThemePlugin(parsed);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setUiTheme(result.manifest.id);
    setStatus(`已安装并启用主题插件「${result.manifest.name}」(${result.manifest.id})`);
    onInstalled?.(result.manifest.id);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError("复制失败，请手动全选文本框内容");
    }
  };

  const handleDownload = () => {
    try {
      const parsed = JSON.parse(jsonText) as { id?: string };
      const filename = `${parsed.id || "custom-theme"}.omni-theme.json`;
      const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("请先确保 JSON 格式有效再导出文件");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setJsonText(text);
      setError(null);
      setStatus(`已载入文件 ${file.name}，点击「安装并启用」即可实时生效`);
    } catch {
      setError("读取插件文件失败");
    } finally {
      e.target.value = "";
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border/80 bg-muted/25 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Puzzle className="size-4" style={{ color: "var(--live-accent)" }} />
          <div>
            <div className="text-xs font-semibold text-foreground">
              第三方主题插件创作与导入（Schema v1）
            </div>
            <div className="text-[11px] text-muted-foreground">
              低耦合全前端 SDK：可一键切换登录页、首页展台、工程/会话启动台、6 种壳层拓扑、右侧工作台、7 种对话形态、20 种 60fps 画布与设置质感。
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="基于内置主题生成模板"
            value={templateBase}
            onChange={(e) => handleLoadTemplate(e.target.value as UiThemeId)}
            className="h-8 rounded-lg border border-border/80 bg-card px-2 text-xs text-foreground outline-none"
          >
            {allUiThemes.map((t) => (
              <option key={t.id} value={t.id}>
                Fork 模板：{t.name}
              </option>
            ))}
          </select>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.omni-theme.json,application/json"
            onChange={handleFileUpload}
            className="hidden"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload className="size-3.5" />
            导入文件
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
            {copied ? "已复制" : "复制 JSON"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 text-xs"
            onClick={handleDownload}
          >
            <Download className="size-3.5" />
            导出插件
          </Button>
        </div>
      </div>

      <textarea
        aria-label="主题插件 JSON 清单"
        value={jsonText}
        onChange={(e) => setJsonText(e.target.value)}
        spellCheck={false}
        rows={11}
        className="w-full rounded-lg border border-border/80 bg-background p-3 font-mono text-[11.5px] leading-relaxed text-foreground outline-none focus:border-[var(--live-accent)]"
      />

      {error ? (
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {error}
        </div>
      ) : null}

      {status ? (
        <div
          className="rounded-lg border px-3 py-2 text-xs"
          style={{
            borderColor: "var(--live-accent-border)",
            backgroundColor: "var(--live-accent-soft)",
            color: "var(--live-accent)"
          }}
        >
          {status}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] text-muted-foreground">
          layoutMode: left-rail | dock | topbar | right-rail | zen-focus | command-split
        </span>
        <Button type="button" size="sm" className="h-8 gap-1.5 text-xs" onClick={handleInstall}>
          <Sparkles className="size-3.5" />
          安装并立即启用
        </Button>
      </div>
    </div>
  );
}
