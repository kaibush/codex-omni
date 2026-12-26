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
            主工作台仅保留轻量主题渲染引擎与热加载宿主。前往独立的 <strong>Omni Studio</strong>{" "}
            可视化定制双极性配色、壳层布局、顶栏组件、自定义背景图与 8 套真 3D WebGL 着色器，发布为{" "}
            <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">.omni-pkg</code>{" "}
            后在本站「微内核插件中心」一键导入热生效。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={STUDIO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-white transition-opacity hover:opacity-90"
            style={{ backgroundColor: "var(--live-accent)" }}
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
