import { useRef, useState, type ComponentType } from "react";
import { motion, useMotionValue, useSpring, useTransform, type MotionValue } from "motion/react";
import {
  Activity,
  Command,
  FolderKanban,
  FolderPlus,
  Home,
  KeyRound,
  Monitor,
  Settings,
  Sparkles
} from "lucide-react";

type DockItemConfig = {
  id: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
  active?: boolean;
  badge?: number;
  accent?: string;
  onClick: () => void;
};

function MagneticDockIcon({
  item,
  mouseX
}: {
  item: DockItemConfig;
  mouseX: MotionValue<number>;
}) {
  const ref = useRef<HTMLButtonElement | null>(null);
  const distance = useTransform(mouseX, (val) => {
    const bounds = ref.current?.getBoundingClientRect();
    if (!bounds) return 200;
    return val - (bounds.x + bounds.width / 2);
  });

  const widthSync = useTransform(distance, [-120, 0, 120], [42, 60, 42]);
  const width = useSpring(widthSync, { mass: 0.14, stiffness: 260, damping: 18 });
  const Icon = item.icon;

  return (
    <motion.button
      ref={ref}
      type="button"
      style={{ width, height: width }}
      onClick={item.onClick}
      aria-label={item.label}
      className="group relative flex shrink-0 items-center justify-center rounded-2xl border border-white/20 bg-white/15 text-foreground shadow-sm transition-colors hover:bg-white/25 dark:border-white/15 dark:bg-white/10 dark:hover:bg-white/20"
    >
      {/* Floating Tooltip */}
      <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border/80 bg-popover px-2 py-0.5 text-[11px] font-medium text-popover-foreground opacity-0 shadow-md transition-all duration-150 group-hover:-translate-y-0.5 group-hover:opacity-100">
        {item.label}
      </span>

      <Icon className="size-5 transition-transform duration-150 group-hover:scale-105" />

      {item.badge && item.badge > 0 ? (
        <span
          className="absolute -right-1 -top-1 grid min-w-4 place-items-center rounded-full px-1 font-mono text-[9.5px] font-bold shadow-sm"
          style={{
            backgroundColor: "var(--live-accent)",
            color: "var(--live-accent-fg, #ffffff)"
          }}
        >
          {item.badge}
        </span>
      ) : null}

      {item.active ? (
        <span
          aria-hidden="true"
          className="absolute -bottom-1.5 size-1.5 rounded-full"
          style={{ backgroundColor: "var(--live-accent)" }}
        />
      ) : null}
    </motion.button>
  );
}

/**
 * macOS-inspired Floating Glass Dock with pointer-proximity spring magnification.
 * Anchored bottom-center on Home; collapses into a compact expandable floating pill
 * inside active sessions so it never collides with the Chat Composer.
 */
export function FloatingOsDock({
  hasActiveProject,
  sidebarOpen,
  activeRunsCount,
  onGoHome,
  onToggleDrawer,
  onOpenPalette,
  onNewProject,
  onOpenRunningCenter,
  onOpenDesktop,
  onOpenProviders,
  onOpenSettings
}: {
  hasActiveProject: boolean;
  sidebarOpen: boolean;
  activeRunsCount: number;
  onGoHome: () => void;
  onToggleDrawer: () => void;
  onOpenPalette: () => void;
  onNewProject: () => void;
  onOpenRunningCenter: () => void;
  onOpenDesktop: () => void;
  onOpenProviders: () => void;
  onOpenSettings: () => void;
}) {
  const mouseX = useMotionValue(Infinity);
  const [expandedInSession, setExpandedInSession] = useState(false);

  const items: DockItemConfig[] = [
    { id: "home", label: "桌面总览", icon: Home, active: !hasActiveProject, onClick: onGoHome },
    {
      id: "drawer",
      label: "工程与对话抽屉",
      icon: FolderKanban,
      active: sidebarOpen,
      onClick: onToggleDrawer
    },
    { id: "search", label: "全局检索 (⌘K)", icon: Command, onClick: onOpenPalette },
    { id: "new", label: "新建项目", icon: FolderPlus, onClick: onNewProject },
    {
      id: "runs",
      label: "运行中心",
      icon: Activity,
      badge: activeRunsCount,
      onClick: onOpenRunningCenter
    },
    { id: "desktop", label: "虚拟桌面", icon: Monitor, onClick: onOpenDesktop },
    { id: "providers", label: "供应商与模型", icon: KeyRound, onClick: onOpenProviders },
    { id: "settings", label: "系统设置", icon: Settings, onClick: onOpenSettings }
  ];

  // Inside an active project, show a non-intrusive floating pill at bottom-left to summon the full Dock or Drawer
  if (hasActiveProject && !expandedInSession) {
    return (
      <div className="fixed bottom-4 left-4 z-30 hidden items-center gap-1.5 rounded-2xl border border-border/80 bg-card/85 p-1.5 shadow-2xl backdrop-blur-2xl sm:flex">
        <button
          type="button"
          onClick={onToggleDrawer}
          title="展开工程与对话抽屉"
          aria-label="展开工程与对话抽屉"
          className="inline-flex h-8 items-center gap-1.5 rounded-xl px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent/70"
        >
          <FolderKanban className="size-4" style={{ color: "var(--live-accent)" }} />
          <span>工程</span>
        </button>
        <button
          type="button"
          onClick={onGoHome}
          title="返回浮岛桌面"
          aria-label="返回浮岛桌面"
          className="grid size-8 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground"
        >
          <Home className="size-4" />
        </button>
        <button
          type="button"
          onClick={() => setExpandedInSession(true)}
          title="展开灵动 Dock"
          aria-label="展开灵动 Dock"
          className="grid size-8 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-accent/70 hover:text-foreground"
        >
          <Sparkles className="size-3.5" />
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-3.5 z-30 hidden justify-center px-4 sm:flex">
      <motion.nav
        aria-label="灵动桌面 Dock"
        initial={{ opacity: 0, y: 20, scale: 0.94 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 26 }}
        onMouseMove={(event) => mouseX.set(event.pageX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className="pointer-events-auto flex h-[3.75rem] items-end gap-2 rounded-3xl border border-white/25 bg-card/75 px-3 pb-2 shadow-[0_24px_64px_-16px_rgba(15,23,42,0.45)] backdrop-blur-2xl dark:border-white/15"
      >
        {items.map((item, idx) => (
          <div key={item.id} className="flex items-end gap-2">
            {idx === 4 ? (
              <span aria-hidden="true" className="mb-2 h-6 w-px bg-border/80" />
            ) : null}
            <MagneticDockIcon item={item} mouseX={mouseX} />
          </div>
        ))}
        {hasActiveProject ? (
          <button
            type="button"
            onClick={() => setExpandedInSession(false)}
            className="mb-1.5 ml-1 rounded-xl border border-border/70 bg-background/60 px-2 py-1 text-[10px] font-medium text-muted-foreground hover:text-foreground"
          >
            收起
          </button>
        ) : null}
      </motion.nav>
    </div>
  );
}
