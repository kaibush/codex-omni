import { ExternalLink, Palette, Puzzle } from "lucide-react";
import { useNavigate } from "react-router";
import { settingsPath } from "@/lib/routes";
import { studioIntegration } from "@/lib/studio-integration";

/**
 * Slim host-side bridge replacing the legacy in-app 125KB theme authoring editor.
 * Keeps `codex-omni` focused purely on fast theme/plugin runtime execution while
 * delegating visual theme creation, 3D GLSL shaders & packaging to Codex Omni Studio.
 */
export function ExternalStudioBridgeCard({ onNavigate }: { onNavigate?: () => void }) {
  const navigate = useNavigate();
  const { studioUrl } = studioIntegration();

  return (
    <div className="rounded-xl border border-border/80 bg-card/90 p-4 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
            <Palette className="size-4 shrink-0" style={{ color: "var(--live-accent)" }} />
            <span>主题创作与插件开发已独立至 Codex Omni Studio</span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            在「Studio 广场与插件」直接安装、配置和管理主题与插件。要创作或预览自己的扩展包，请打开
            Studio 创作台。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {studioUrl ? (
            <a
              href={studioUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-opacity hover:opacity-90"
              style={{
                backgroundColor: "var(--live-accent)",
                color: "var(--live-accent-fg, #ffffff)"
              }}
            >
              <ExternalLink className="size-3.5" />
              <span>打开 Studio 创作台</span>
            </a>
          ) : null}
          <button
            type="button"
            onClick={() => {
              onNavigate?.();
              navigate(settingsPath("plugins"));
            }}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-accent"
          >
            <Puzzle className="size-3.5" />
            <span>前往 Studio 广场与插件</span>
          </button>
        </div>
      </div>
    </div>
  );
}
