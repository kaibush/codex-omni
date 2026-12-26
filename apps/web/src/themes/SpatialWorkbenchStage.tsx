import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent
} from "react";
import { ArrowUpRight, FolderPlus, RotateCcw, Sparkles, Star } from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { playDetentClick, playDialTick, playShutterSnap } from "@/lib/tactile-audio";
import type { DesktopStatus, HostInfo, Project, RecentRun } from "@/types";

/**
 * Spatial Workbench Stage — Interactive 2D Inertial Node Constellation
 *
 * Feel spec (creative-web-craft signature contract):
 * - What moves: Sculpted repository & conversation orbital nodes drag across a luminous field
 *   with pointer capture and release into framerate-independent exponential damping
 *   (`v *= exp(-6.8 * dt)`) while smooth cubic-bezier light threads connect Hub -> Repo -> Session live.
 * - Single physics family: Semi-implicit Euler integration (`dt <= 0.05s`), soft perimeter clamping.
 * - Invariants: Keyboard arrows nudge focused nodes (`16px`), `Enter` opens target,
 *   `prefers-reduced-motion: reduce` disables inertia/tilt and renders harmonic orbital layout at rest.
 */

type NodeKind = "core" | "project" | "session";

type ConstellationNodeSpec = {
  id: string;
  kind: NodeKind;
  parentId?: string;
  w: number;
  h: number;
  homeX: number;
  homeY: number;
  project?: Project;
  session?: RecentRun;
};

type NodePhysics = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: number;
  z: number;
};

const FRICTION = 6.8;
const STOP_SPEED = 6;
const MAX_TILT_DEG = 2.8;
const STAGE_HEIGHT = 410;
const LAYOUT_STORAGE_KEY = "codex-omni:kinetic-constellation:v1";

type SavedCoords = Record<string, { x: number; y: number }>;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function projectMonogram(name: string): string {
  const clean = name.trim();
  if (!clean) return "PR";
  const parts = clean.split(/[-_\s/]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

function loadSavedCoords(): SavedCoords {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: SavedCoords = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        v &&
        typeof v === "object" &&
        typeof (v as { x?: unknown }).x === "number" &&
        typeof (v as { y?: unknown }).y === "number"
      ) {
        out[k] = { x: (v as { x: number }).x, y: (v as { y: number }).y };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function saveCoords(nodes: Record<string, NodePhysics>): void {
  if (typeof window === "undefined") return;
  try {
    const out: SavedCoords = {};
    for (const [id, phys] of Object.entries(nodes)) {
      out[id] = { x: Math.round(phys.x), y: Math.round(phys.y) };
    }
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(out));
  } catch {
    // ignore storage errors
  }
}

function clearSavedCoords(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(LAYOUT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function SpatialWorkbenchStage({
  projects,
  sessions,
  activeRunsCount,
  host,
  onOpenProject,
  onOpenSession,
  onNewProject
}: {
  projects: Project[];
  sessions: RecentRun[];
  runningSessions?: RecentRun[];
  host?: HostInfo | undefined;
  desktopStatus?: DesktopStatus | undefined;
  activeRunsCount: number;
  providersCount?: number;
  onOpenProject: (id: string) => void;
  onOpenSession: (session: RecentRun) => void;
  onNewProject: () => void;
  onOpenPalette?: (() => void) | undefined;
  onOpenRunningCenter?: (() => void) | undefined;
  onOpenProviders?: (() => void) | undefined;
  onOpenDesktop?: (() => void) | undefined;
  onOpenSettings?: (() => void) | undefined;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageWidth, setStageWidth] = useState(1040);
  const [stageState, setStageState] = useState<"idle" | "dragging" | "inertia">("idle");
  const [hoveredProjectId, setHoveredProjectId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string>("core");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const zCounterRef = useRef(12);

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 160) setStageWidth(Math.round(rect.width));
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sessionCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      map.set(s.projectId, (map.get(s.projectId) ?? 0) + 1);
    }
    return map;
  }, [sessions]);

  const specs = useMemo<ConstellationNodeSpec[]>(() => {
    const W = Math.max(680, stageWidth);
    const H = STAGE_HEIGHT;
    const cx = Math.round(W * 0.48);
    const cy = Math.round(H * 0.48);
    const list: ConstellationNodeSpec[] = [];

    // Central Omni Core Hub
    list.push({
      id: "core",
      kind: "core",
      w: 164,
      h: 64,
      homeX: cx - 82,
      homeY: cy - 32
    });

    const featuredProjects = projects.slice(0, 5);
    const count = Math.max(1, featuredProjects.length);
    const rx = Math.min(310, Math.round(W * 0.31));
    const ry = 128;

    featuredProjects.forEach((project, idx) => {
      // Distribute around harmonic orbital angles avoiding overlap with center core
      const baseAngle = count === 2 ? (idx === 0 ? -2.65 : -0.48) : -Math.PI * 0.78 + (idx / count) * Math.PI * 1.65;
      const px = clamp(Math.round(cx + Math.cos(baseAngle) * rx - 122), 18, W - 260);
      const py = clamp(Math.round(cy + Math.sin(baseAngle) * ry - 44), 18, H - 104);
      const nodeId = `project:${project.id}`;
      list.push({
        id: nodeId,
        kind: "project",
        parentId: "core",
        w: 244,
        h: 88,
        homeX: px,
        homeY: py,
        project
      });
    });

    // Satellite Conversation Nodes linked to their parent repository
    const featuredSessions = sessions.slice(0, 4);
    featuredSessions.forEach((session, idx) => {
      const parentSpec = list.find((n) => n.id === `project:${session.projectId}`);
      const anchorX = parentSpec ? parentSpec.homeX : cx;
      const anchorY = parentSpec ? parentSpec.homeY : cy;
      const offsetSide = anchorX < cx ? -24 : 24;
      const sx = clamp(anchorX + offsetSide + (idx % 2) * 32, 18, W - 232);
      const sy = clamp(anchorY + (anchorY < cy ? 98 : -84), 18, H - 76);
      list.push({
        id: `session:${session.sessionId}`,
        kind: "session",
        parentId: parentSpec ? parentSpec.id : "core",
        w: 214,
        h: 58,
        homeX: sx,
        homeY: sy,
        session
      });
    });

    return list;
  }, [projects, sessions, stageWidth]);

  const [nodes, setNodes] = useState<Record<string, NodePhysics>>({});
  const nodesRef = useRef<Record<string, NodePhysics>>({});
  nodesRef.current = nodes;
  const savedRef = useRef<SavedCoords>(loadSavedCoords());

  useEffect(() => {
    setNodes((prev) => {
      const next: Record<string, NodePhysics> = {};
      specs.forEach((spec, idx) => {
        const existing = prev[spec.id];
        const saved = savedRef.current[spec.id];
        const maxX = Math.max(14, stageWidth - spec.w - 14);
        const maxY = Math.max(14, STAGE_HEIGHT - spec.h - 14);
        if (existing) {
          next[spec.id] = {
            ...existing,
            x: clamp(existing.x, 14, maxX),
            y: clamp(existing.y, 14, maxY)
          };
        } else if (saved) {
          next[spec.id] = {
            x: clamp(saved.x, 14, maxX),
            y: clamp(saved.y, 14, maxY),
            vx: 0,
            vy: 0,
            tilt: 0,
            z: idx + 1
          };
        } else {
          next[spec.id] = {
            x: spec.homeX,
            y: spec.homeY,
            vx: 0,
            vy: 0,
            tilt: 0,
            z: idx + 1
          };
        }
      });
      return next;
    });
  }, [specs, stageWidth]);

  const rafRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startPointerX: number;
    startPointerY: number;
    startNodeX: number;
    startNodeY: number;
    lastPointerX: number;
    lastPointerY: number;
    lastTime: number;
    vx: number;
    vy: number;
    moved: boolean;
  } | null>(null);

  const stopInertia = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const startInertia = useCallback(() => {
    if (reducedMotion || rafRef.current) return;
    lastFrameRef.current = performance.now();
    setStageState("inertia");

    const tick = (now: number) => {
      if (document.hidden) {
        stopInertia();
        setStageState("idle");
        return;
      }
      const dt = Math.min(Math.max((now - lastFrameRef.current) / 1000, 0.001), 0.05);
      lastFrameRef.current = now;
      const damp = Math.exp(-FRICTION * dt);
      let moving = false;
      const specMap = new Map(specs.map((s) => [s.id, s]));

      setNodes((prev) => {
        const next: Record<string, NodePhysics> = { ...prev };
        for (const [id, st] of Object.entries(prev)) {
          if (dragRef.current?.id === id) continue;
          const speed = Math.hypot(st.vx, st.vy);
          if (speed < STOP_SPEED && Math.abs(st.tilt) < 0.06) {
            if (st.vx !== 0 || st.vy !== 0 || st.tilt !== 0) {
              next[id] = { ...st, vx: 0, vy: 0, tilt: 0 };
            }
            continue;
          }
          moving = true;
          const spec = specMap.get(id);
          const maxX = Math.max(14, stageWidth - (spec?.w ?? 216) - 14);
          const maxY = Math.max(14, STAGE_HEIGHT - (spec?.h ?? 74) - 14);
          let nx = st.x + st.vx * dt;
          let ny = st.y + st.vy * dt;
          let nvx = st.vx * damp;
          let nvy = st.vy * damp;
          if (nx < 14 || nx > maxX) {
            nx = clamp(nx, 14, maxX);
            nvx = 0;
          }
          if (ny < 14 || ny > maxY) {
            ny = clamp(ny, 14, maxY);
            nvy = 0;
          }
          const tilt = clamp(nvx * 0.0038, -MAX_TILT_DEG, MAX_TILT_DEG);
          next[id] = { ...st, x: nx, y: ny, vx: nvx, vy: nvy, tilt };
        }
        return next;
      });

      if (moving) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        setStageState("idle");
        saveCoords(nodesRef.current);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [reducedMotion, specs, stageWidth, stopInertia]);

  useEffect(() => stopInertia, [stopInertia]);

  const bringToFront = useCallback((id: string) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setFocusedId(id);
    setNodes((prev) => {
      const target = prev[id];
      if (!target) return prev;
      return { ...prev, [id]: { ...target, z: nextZ } };
    });
  }, []);

  const resetConstellation = useCallback(() => {
    stopInertia();
    playShutterSnap();
    clearSavedCoords();
    savedRef.current = {};
    setStageState("idle");
    setNodes((prev) => {
      const next: Record<string, NodePhysics> = {};
      specs.forEach((spec, idx) => {
        next[spec.id] = {
          x: spec.homeX,
          y: spec.homeY,
          vx: 0,
          vy: 0,
          tilt: 0,
          z: prev[spec.id]?.z ?? idx + 1
        };
      });
      return next;
    });
  }, [specs, stopInertia]);

  const beginDrag = useCallback(
    (spec: ConstellationNodeSpec, event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      if ((event.target as HTMLElement).closest("button, a, input")) return;
      const curr = nodesRef.current[spec.id];
      if (!curr) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      bringToFront(spec.id);
      setDraggingId(spec.id);
      setStageState("dragging");
      dragRef.current = {
        id: spec.id,
        pointerId: event.pointerId,
        startPointerX: event.clientX,
        startPointerY: event.clientY,
        startNodeX: curr.x,
        startNodeY: curr.y,
        lastPointerX: event.clientX,
        lastPointerY: event.clientY,
        lastTime: performance.now(),
        vx: 0,
        vy: 0,
        moved: false
      };
    },
    [bringToFront]
  );

  const moveDrag = useCallback(
    (spec: ConstellationNodeSpec, event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== spec.id || drag.pointerId !== event.pointerId) return;
      const now = performance.now();
      const dt = Math.max((now - drag.lastTime) / 1000, 0.004);
      drag.vx = drag.vx * 0.55 + ((event.clientX - drag.lastPointerX) / dt) * 0.45;
      drag.vy = drag.vy * 0.55 + ((event.clientY - drag.lastPointerY) / dt) * 0.45;
      drag.lastPointerX = event.clientX;
      drag.lastPointerY = event.clientY;
      drag.lastTime = now;
      if (
        Math.abs(event.clientX - drag.startPointerX) > 3 ||
        Math.abs(event.clientY - drag.startPointerY) > 3
      ) {
        drag.moved = true;
      }
      const maxX = Math.max(14, stageWidth - spec.w - 14);
      const maxY = Math.max(14, STAGE_HEIGHT - spec.h - 14);
      const nx = clamp(drag.startNodeX + (event.clientX - drag.startPointerX), 14, maxX);
      const ny = clamp(drag.startNodeY + (event.clientY - drag.startPointerY), 14, maxY);
      const tilt = reducedMotion ? 0 : clamp(drag.vx * 0.0038, -MAX_TILT_DEG, MAX_TILT_DEG);

      setNodes((prev) => {
        const curr = prev[spec.id];
        if (!curr) return prev;
        return { ...prev, [spec.id]: { ...curr, x: nx, y: ny, vx: 0, vy: 0, tilt } };
      });
    },
    [reducedMotion, stageWidth]
  );

  const endDrag = useCallback(
    (spec: ConstellationNodeSpec, event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== spec.id || drag.pointerId !== event.pointerId) return;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      const throwVx = clamp(drag.vx, -1150, 1150);
      const throwVy = clamp(drag.vy, -1150, 1150);
      const moved = drag.moved;
      dragRef.current = null;
      setDraggingId(null);

      if (moved) playDetentClick();

      if (!reducedMotion && Math.hypot(throwVx, throwVy) > 32) {
        setNodes((prev) => {
          const curr = prev[spec.id];
          if (!curr) return prev;
          return { ...prev, [spec.id]: { ...curr, vx: throwVx, vy: throwVy } };
        });
        startInertia();
      } else {
        setNodes((prev) => {
          const curr = prev[spec.id];
          if (!curr) return prev;
          const next = { ...prev, [spec.id]: { ...curr, vx: 0, vy: 0, tilt: 0 } };
          if (moved) saveCoords(next);
          return next;
        });
        setStageState("idle");
      }
    },
    [reducedMotion, startInertia]
  );

  const handleKeyDown = useCallback(
    (spec: ConstellationNodeSpec, event: ReactKeyboardEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest("button, a, input")) return;
      const step = event.shiftKey ? 32 : 16;
      const map: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step]
      };
      const delta = map[event.key];
      if (delta) {
        event.preventDefault();
        bringToFront(spec.id);
        playDialTick();
        setNodes((prev) => {
          const curr = prev[spec.id];
          if (!curr) return prev;
          const maxX = Math.max(14, stageWidth - spec.w - 14);
          const maxY = Math.max(14, STAGE_HEIGHT - spec.h - 14);
          const next = {
            ...prev,
            [spec.id]: {
              ...curr,
              x: clamp(curr.x + delta[0], 14, maxX),
              y: clamp(curr.y + delta[1], 14, maxY)
            }
          };
          saveCoords(next);
          return next;
        });
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        if (spec.kind === "project" && spec.project) {
          event.preventDefault();
          onOpenProject(spec.project.id);
        } else if (spec.kind === "session" && spec.session) {
          event.preventDefault();
          onOpenSession(spec.session);
        }
      }
    },
    [bringToFront, onOpenProject, onOpenSession, stageWidth]
  );

  const specById = useMemo(() => new Map(specs.map((s) => [s.id, s])), [specs]);

  return (
    <div
      data-state={stageState}
      className="kinetic-gallery-plate overflow-hidden rounded-3xl"
    >
      {/* Whisper-quiet Gallery Stage Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-3">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="size-2 rounded-full"
            style={{ backgroundColor: "var(--live-accent)" }}
          />
          <span className="studio-display text-xs font-semibold tracking-tight text-foreground">
            空间星轨拓扑
          </span>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            拖拽任意节点重组空间 · 释放赋予惯性阻尼 · 悬停高亮关联对话
          </span>
        </div>

        <button
          type="button"
          onClick={resetConstellation}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-background/80 px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
        >
          <RotateCcw className="size-3" />
          <span>整理归位</span>
        </button>
      </div>

      {/* Luminous Orbital Canvas */}
      <div
        ref={stageRef}
        className="relative h-[410px] w-full overflow-hidden select-none"
      >
        {/* Concentric Gossamer Orbital Guides & Smooth Cubic-Bezier Light Threads */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
          viewBox={`0 0 ${stageWidth} ${STAGE_HEIGHT}`}
          preserveAspectRatio="none"
        >
          <circle
            cx={stageWidth * 0.48}
            cy={STAGE_HEIGHT * 0.48}
            r={126}
            fill="none"
            stroke="var(--border)"
            strokeWidth="1"
            strokeDasharray="3 6"
            opacity="0.65"
          />
          <circle
            cx={stageWidth * 0.48}
            cy={STAGE_HEIGHT * 0.48}
            r={252}
            fill="none"
            stroke="var(--border)"
            strokeWidth="1"
            strokeDasharray="2 8"
            opacity="0.45"
          />

          {specs.map((spec) => {
            if (!spec.parentId) return null;
            const fromSpec = specById.get(spec.parentId);
            const fromNode = nodes[spec.parentId];
            const toNode = nodes[spec.id];
            if (!fromSpec || !fromNode || !toNode) return null;

            const x1 = fromNode.x + fromSpec.w / 2;
            const y1 = fromNode.y + fromSpec.h / 2;
            const x2 = toNode.x + spec.w / 2;
            const y2 = toNode.y + spec.h / 2;
            const cx1 = x1 + (x2 - x1) * 0.52;
            const cy1 = y1;
            const cx2 = x1 + (x2 - x1) * 0.48;
            const cy2 = y2;

            const highlighted =
              draggingId === spec.id ||
              focusedId === spec.id ||
              (hoveredProjectId !== null &&
                (spec.id === `project:${hoveredProjectId}` ||
                  spec.parentId === `project:${hoveredProjectId}`));

            return (
              <path
                key={`edge:${spec.id}`}
                d={`M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`}
                fill="none"
                stroke={highlighted ? "var(--live-accent)" : "var(--border)"}
                strokeWidth={highlighted ? 1.75 : 1.1}
                opacity={highlighted ? 0.9 : 0.75}
              />
            );
          })}
        </svg>

        {/* Interactive Nodes */}
        {specs.map((spec) => {
          const phys = nodes[spec.id] ?? {
            x: spec.homeX,
            y: spec.homeY,
            vx: 0,
            vy: 0,
            tilt: 0,
            z: 1
          };
          const isFocused = focusedId === spec.id;
          const isDragging = draggingId === spec.id;
          const style: CSSProperties = {
            width: `${spec.w}px`,
            zIndex: phys.z,
            transform: `translate3d(${phys.x.toFixed(1)}px, ${phys.y.toFixed(1)}px, 0) rotate(${phys.tilt.toFixed(2)}deg)`,
            transformOrigin: "center center",
            willChange: isDragging || stageState === "inertia" ? "transform" : undefined
          };

          if (spec.kind === "core") {
            return (
              <div
                key={spec.id}
                role="group"
                tabIndex={0}
                aria-label="Omni 核心中枢节点"
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={style}
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handleKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 flex h-16 cursor-grab items-center gap-3 rounded-full px-4 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span
                  className="grid size-9 shrink-0 place-items-center rounded-full shadow-sm"
                  style={{
                    backgroundColor: "var(--live-accent)",
                    color: "var(--live-accent-fg, #ffffff)"
                  }}
                >
                  <Sparkles className="size-4" />
                </span>
                <div className="min-w-0">
                  <div className="studio-display text-xs font-bold tracking-tight text-foreground">
                    Omni Core
                  </div>
                  <div className="font-mono text-[10px] text-muted-foreground tabular-nums">
                    {activeRunsCount > 0
                      ? `${activeRunsCount} 任务运行中`
                      : host?.app.version
                        ? `v${host.app.version}`
                        : `${projects.length} 工程挂载`}
                  </div>
                </div>
              </div>
            );
          }

          if (spec.kind === "project" && spec.project) {
            const project = spec.project;
            const count = sessionCountByProject.get(project.id) ?? 0;
            return (
              <div
                key={spec.id}
                role="group"
                tabIndex={0}
                aria-label={`工程节点 ${project.name}`}
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={style}
                onPointerEnter={() => setHoveredProjectId(project.id)}
                onPointerLeave={() =>
                  setHoveredProjectId((curr) => (curr === project.id ? null : curr))
                }
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handleKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 flex cursor-grab flex-col gap-2.5 rounded-2xl p-3 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-border/80 bg-muted/65 font-mono text-[11px] font-bold text-foreground">
                    {projectMonogram(project.name)}
                  </span>
                  <span className="studio-display min-w-0 flex-1 truncate text-[13.5px] font-bold tracking-tight text-foreground">
                    {project.name}
                  </span>
                  {project.pinnedAt ? (
                    <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" />
                  ) : null}
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-border/55 pt-2">
                  <span className="font-mono text-[10.5px] text-muted-foreground tabular-nums">
                    {count} 条关联会话
                  </span>
                  <button
                    type="button"
                    aria-label={`进入工程 ${project.name}`}
                    onClick={() => {
                      playShutterSnap();
                      onOpenProject(project.id);
                    }}
                    className="inline-flex h-6 shrink-0 items-center gap-0.5 rounded-full bg-foreground px-2.5 text-[10.5px] font-medium text-background transition-opacity hover:opacity-85"
                  >
                    <span>进入工程</span>
                    <ArrowUpRight className="size-3" />
                  </button>
                </div>
              </div>
            );
          }

          if (spec.kind === "session" && spec.session) {
            const session = spec.session;
            const live = session.status === "running";
            return (
              <div
                key={spec.id}
                role="group"
                tabIndex={0}
                aria-label={`会话节点 ${session.sessionTitle}`}
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={style}
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handleKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 flex cursor-grab items-center gap-2.5 rounded-full px-3 py-2 active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted/70">
                  <SessionIcon session={session} className="size-3.5" labelled />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-medium text-foreground">
                    {session.sessionTitle}
                  </div>
                  <div className="flex items-center gap-1 font-mono text-[9.5px] text-muted-foreground">
                    {live ? (
                      <span
                        className="size-1.5 rounded-full"
                        style={{ backgroundColor: "var(--live-accent)" }}
                      />
                    ) : null}
                    <span className="truncate">{session.projectName}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    playShutterSnap();
                    onOpenSession(session);
                  }}
                  className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-foreground hover:text-foreground"
                  aria-label={`打开会话 ${session.sessionTitle}`}
                >
                  <ArrowUpRight className="size-3" />
                </button>
              </div>
            );
          }

          return null;
        })}

        {projects.length === 0 ? (
          <div className="kinetic-gallery-plate absolute right-8 top-12 w-72 rounded-2xl p-5">
            <p className="text-sm font-semibold text-foreground">挂载第一个工程空间</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              添加本地代码仓库后，工程与实时对话将以星轨节点自动展开。
            </p>
            <button
              type="button"
              onClick={onNewProject}
              className="mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-full bg-foreground px-3.5 text-xs font-medium text-background hover:opacity-90"
            >
              <FolderPlus className="size-3.5" />
              打开工程
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
