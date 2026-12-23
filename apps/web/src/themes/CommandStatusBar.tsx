import { Activity, Command, Cpu, FolderPlus, Monitor, Settings } from "lucide-react";
import { useTheme } from "@/context/theme-provider";
import { getUiThemeMeta } from "./registry";
import type { HostInfo } from "@/types";

/**
 * Sleek 28px IDE / Command-Bridge bottom status bar rendered by
 * `layoutMode: "command-split"` themes (Matrix Core, Hyperdrive, Retro Arcade,
 * and third-party plugins choosing `command-split`).
 */
export function CommandStatusBar({
  host,
  activeRunsCount,
  projectName,
  onOpenPalette,
  onOpenRunningCenter,
  onOpenDesktop,
  onNewProject,
  onOpenSettings
}: {
  host?: HostInfo | undefined;
  activeRunsCount: number;
  projectName?: string | undefined;
  onOpenPalette: () => void;
  onOpenRunningCenter: () => void;
  onOpenDesktop: () => void;
  onNewProject: () => void;
  onOpenSettings: () => void;
}) {
  const { uiTheme } = useTheme();
  const meta = getUiThemeMeta(uiTheme);

  return (
    <footer
      aria-label="底部指令状态栏"
      className="relative z-20 flex h-7 w-full max-w-full shrink-0 items-center justify-between gap-2 overflow-hidden border-t border-[var(--live-accent-border)] bg-card/85 px-2.5 font-mono text-[10.5px] text-muted-foreground backdrop-blur-xl sm:px-4"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[9.5px] font-bold uppercase"
          style={{
            backgroundColor: "var(--live-accent-soft)",
            color: "var(--live-accent)"
          }}
        >
          <span className="inline-flex h-3 items-end gap-[2px]" aria-hidden="true">
            {[0, 1, 2, 3].map((idx) => (
              <span
                key={idx}
                className={activeRunsCount > 0 ? "omni-eq-bar w-[2px] rounded-full" : "w-[2px] rounded-full opacity-60"}
                style={{
                  height: activeRunsCount > 0 ? "10px" : `${4 + (idx % 2) * 3}px`,
                  backgroundColor: "var(--live-accent)",
                  animationDelay: `${idx * 140}ms`
                }}
              />
            ))}
          </span>
          {meta.enName}
        </span>
        {projectName ? (
          <span className="truncate text-foreground/90">WS:{projectName}</span>
        ) : (
          <span className="hidden truncate sm:inline">READY // COMMAND_SPLIT</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
        {host ? (
          <span className="hidden items-center gap-1 md:inline-flex">
            <Cpu className="size-3" style={{ color: "var(--live-accent)" }} />
            <span>
              CPU {Math.round(host.cpu.usage)}% · MEM {Math.round(host.memory.usage)}%
            </span>
          </span>
        ) : null}

        <button
          type="button"
          onClick={onOpenRunningCenter}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent/70 hover:text-foreground"
        >
          <Activity className="size-3" style={{ color: "var(--live-accent)" }} />
          <span>RUN:{activeRunsCount}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPalette}
          className="hidden items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent/70 hover:text-foreground sm:inline-flex"
        >
          <Command className="size-3" />
          <span>⌘K</span>
        </button>

        <button
          type="button"
          onClick={onNewProject}
          aria-label="新建工程"
          title="新建工程"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent/70 hover:text-foreground"
        >
          <FolderPlus className="size-3" />
        </button>

        <button
          type="button"
          onClick={onOpenDesktop}
          aria-label="虚拟桌面"
          title="虚拟桌面"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent/70 hover:text-foreground"
        >
          <Monitor className="size-3" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="系统设置"
          title="系统设置"
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-accent/70 hover:text-foreground"
        >
          <Settings className="size-3" />
        </button>
      </div>
    </footer>
  );
}
