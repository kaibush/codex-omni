import { ExternalLink, Palette, Puzzle } from "lucide-react";
import { useNavigate } from "react-router";
import { settingsPath } from "@/lib/routes";

const STUDIO_URL = "https://space.lvyrix.com/omni-studio/";

/**
 * Slim host-side bridge replacing the legacy in-app 125KB theme authoring editor.
 * Keeps `codex-omni` focused purely on fast theme/plugin runtime execution while
 * delegating visual theme creation, 3D GLSL shaders & packaging to Codex Omni Studio.
 */
export function ExternalStudioBridgeCard({ onNavigate }: { onNavigate?: () => void }) {
  const navigate = useNavigate();

  return (
    <div className="rounded-xl border border-border/80 bg-card/90 p-4 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Palette className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
            <span>主题创作与插件开发已独立至 Codex Omni Studio</span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            主工作台仅内置 1 套「极简工作室」保底主题与轻量微调引擎。前往独立的 <strong>Omni Studio</strong>{" "}
            浏览全部 36 套主题包、自由创作双极性配色、壳层布局、壁纸与 26 套 WebGL 动效，导出{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">.omni-pkg</code>{" "}
            后直接在本站「主题风格」或「微内核插件中心」一键导入、管理与删除。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={STUDIO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-opacity hover:opacity-90"
            style={{
              backgroundColor: "var(--live-accent)",
              color: "var(--live-accent-fg, #ffffff)"
            }}
          >
            <ExternalLink className="size-3.5" />
            <span>打开 Omni Studio 主题工坊</span>
          </a>
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              navigate(settingsPath("plugins"));
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Puzzle className="size-3.5" />
            <span>前往微内核插件中心</span>
          </button>
        </div>
      </div>
    </div>
  );
}
