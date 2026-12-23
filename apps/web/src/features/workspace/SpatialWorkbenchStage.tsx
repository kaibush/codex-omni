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
import {
  Activity,
  ArrowUpRight,
  Command,
  FolderPlus,
  GripHorizontal,
  KeyRound,
  LayoutGrid,
  Monitor,
  Settings,
  Star
} from "lucide-react";
import { SessionIcon } from "@/components/SessionIcon";
import { playDetentClick, playDialTick, playShutterSnap } from "@/lib/tactile-audio";
import { formatCompactDateTime } from "@/lib/utils";
import type { DesktopStatus, HostInfo, Project, RecentRun } from "@/types";

/**
 * Spatial Workbench Stage — Framerate-Independent 2D Inertial Specimen Desk
 *
 * Feel spec (creative-web-craft signature contract):
 * - What moves: Architectural specimen panes (repositories + live host/run telemetry station) drag
 *   across a calibrated drafting plane with pointer capture and release into per-frame exponential
 *   friction (`v *= exp(-7.2 * dt)`) + velocity-coupled micro-tilt (`clamp(vx * 0.0045, -3.5deg, 3.5deg)`).
 * - Single physics family: Semi-implicit Euler integration with clamped `dt <= 0.05s`; hard-clamped
 *   zero-bounce perimeter bounds; crisp architectural snap-to-grid reset.
 * - Exposed dials: `--desk-scale` (calibrated 0.85..1.12 slider), `--desk-grid-size` (32px),
 *   `data-state="idle | dragging | inertia"`.
 * - Invariants: Keyboard arrows move focused panes (`16px` detents), `Enter` opens target,
 *   `prefers-reduced-motion: reduce` disables inertia/tilt while preserving instant static layout.
 */

type PaneKind = "telemetry" | "project" | "live-run" | "command-deck";

type PaneSpec = {
  id: string;
  kind: PaneKind;
  w: number;
  h: number;
  homeX: number;
  homeY: number;
  project?: Project;
  run?: RecentRun;
};

type PanePhysics = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  tilt: number;
  z: number;
};

const FRICTION = 7.2;
const STOP_SPEED = 6;
const MAX_TILT_DEG = 3.5;
const STAGE_MIN_HEIGHT = 356;
const DESK_LAYOUT_STORAGE_KEY = "codex-omni:spatial-desk-layout:v1";

type SavedPaneCoords = Record<string, { x: number; y: number }>;

function loadSavedDeskCoords(): SavedPaneCoords {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(DESK_LAYOUT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const result: SavedPaneCoords = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        val &&
        typeof val === "object" &&
        typeof (val as { x?: unknown }).x === "number" &&
        typeof (val as { y?: unknown }).y === "number" &&
        Number.isFinite((val as { x: number }).x) &&
        Number.isFinite((val as { y: number }).y)
      ) {
        result[key] = { x: (val as { x: number }).x, y: (val as { y: number }).y };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function saveDeskCoords(panes: Record<string, PanePhysics>): void {
  if (typeof window === "undefined") return;
  try {
    const payload: SavedPaneCoords = {};
    for (const [id, phys] of Object.entries(panes)) {
      payload[id] = { x: Math.round(phys.x), y: Math.round(phys.y) };
    }
    window.localStorage.setItem(DESK_LAYOUT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function clearSavedDeskCoords(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(DESK_LAYOUT_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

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

function StepMeter({ label, percent }: { label: string; percent: number }) {
  const clamped = clamp(Math.round(percent), 0, 100);
  const lit = Math.round((clamped / 100) * 12);
  return (
    <div className="flex items-center gap-2 font-mono text-[10px]">
      <span className="w-8 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex flex-1 items-center gap-[2px]" aria-label={`${label} ${clamped}%`}>
        {Array.from({ length: 12 }).map((_, idx) => (
          <span
            key={idx}
            className="h-2 flex-1 rounded-[1px]"
            style={{
              backgroundColor:
                idx < lit
                  ? idx >= 9
                    ? "var(--live-accent)"
                    : "var(--foreground)"
                  : "color-mix(in srgb, var(--ink) 12%, transparent)"
            }}
          />
        ))}
      </div>
      <span className="w-8 shrink-0 text-right tabular-nums text-foreground">{clamped}%</span>
    </div>
  );
}

export function SpatialWorkbenchStage({
  projects,
  sessions,
  runningSessions,
  host,
  desktopStatus,
  activeRunsCount,
  providersCount,
  onOpenProject,
  onOpenSession,
  onNewProject,
  onOpenPalette,
  onOpenRunningCenter,
  onOpenProviders,
  onOpenDesktop,
  onOpenSettings
}: {
  projects: Project[];
  sessions: RecentRun[];
  runningSessions: RecentRun[];
  host?: HostInfo | undefined;
  desktopStatus?: DesktopStatus | undefined;
  activeRunsCount: number;
  providersCount: number;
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
  const [stageSize, setStageSize] = useState({ width: 980, height: STAGE_MIN_HEIGHT });
  const [deskScale, setDeskScale] = useState(100);
  const [stageState, setStageState] = useState<"idle" | "dragging" | "inertia">("idle");
  const [focusedId, setFocusedId] = useState<string>("telemetry");
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const zCounterRef = useRef(10);

  const reducedMotion =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const sync = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 120) {
        setStageSize({
          width: Math.round(rect.width),
          height: Math.max(STAGE_MIN_HEIGHT, Math.round(rect.height))
        });
      }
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

  const specs = useMemo<PaneSpec[]>(() => {
    const W = Math.max(680, stageSize.width);
    const featuredProjects = projects.slice(0, 4);
    const featuredRun = runningSessions[0] ?? sessions[0];
    const items: PaneSpec[] = [];

    // Primary Telemetry & Instrument Hub anchored upper-left architectural coordinate
    items.push({
      id: "telemetry",
      kind: "telemetry",
      w: 292,
      h: 222,
      homeX: 24,
      homeY: 22
    });

    // Featured Project Specimen Windows fanned neatly across right-center drafting plane
    const projectBaseX = Math.min(344, Math.max(326, Math.round(W * 0.34)));
    const colGap = Math.max(248, Math.min(286, Math.round((W - projectBaseX - 32) / 2)));
    featuredProjects.forEach((project, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const jitterX = row === 1 ? 18 : 0;
      const jitterY = col === 1 ? 16 : 0;
      const x = clamp(projectBaseX + col * colGap + jitterX, 24, Math.max(24, W - 268));
      const y = clamp(24 + row * 144 + jitterY, 18, STAGE_MIN_HEIGHT - 126);
      items.push({
        id: `project:${project.id}`,
        kind: "project",
        w: 248,
        h: 118,
        homeX: x,
        homeY: y,
        project
      });
    });

    // Live / Latest Conversation Dispatch Specimen anchored lower-left
    if (featuredRun) {
      items.push({
        id: `run:${featuredRun.sessionId}`,
        kind: "live-run",
        w: 292,
        h: 82,
        homeX: 24,
        homeY: 256,
        run: featuredRun
      });
    }

    // Command & Keyboard Spec Window fills lower-right drafting quadrant cleanly when <= 2 projects
    if (featuredProjects.length > 0 && featuredProjects.length <= 2) {
      items.push({
        id: "command-deck",
        kind: "command-deck",
        w: 336,
        h: 132,
        homeX: clamp(projectBaseX + 26, 24, Math.max(24, W - 360)),
        homeY: 184
      });
    }

    return items;
  }, [projects, runningSessions, sessions, stageSize.width]);

  const [panes, setPanes] = useState<Record<string, PanePhysics>>({});
  const panesRef = useRef<Record<string, PanePhysics>>({});
  panesRef.current = panes;
  const savedCoordsRef = useRef<SavedPaneCoords>(loadSavedDeskCoords());

  // Synchronize newly arriving specs while preserving user-dragged / persisted coordinates
  useEffect(() => {
    setPanes((prev) => {
      const next: Record<string, PanePhysics> = {};
      specs.forEach((spec, idx) => {
        const existing = prev[spec.id];
        const saved = savedCoordsRef.current[spec.id];
        if (existing) {
          next[spec.id] = {
            ...existing,
            x: clamp(existing.x, 12, Math.max(12, stageSize.width - spec.w - 12)),
            y: clamp(existing.y, 12, Math.max(12, stageSize.height - spec.h - 12))
          };
        } else if (saved) {
          next[spec.id] = {
            x: clamp(saved.x, 12, Math.max(12, stageSize.width - spec.w - 12)),
            y: clamp(saved.y, 12, Math.max(12, stageSize.height - spec.h - 12)),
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
  }, [specs, stageSize.height, stageSize.width]);

  // Single rAF ticker for framerate-independent exponential friction inertia
  const rafRef = useRef<number>(0);
  const lastFrameRef = useRef<number>(0);
  const dragRef = useRef<{
    id: string;
    pointerId: number;
    startPointerX: number;
    startPointerY: number;
    startPaneX: number;
    startPaneY: number;
    lastPointerX: number;
    lastPointerY: number;
    lastTime: number;
    vx: number;
    vy: number;
    moved: boolean;
  } | null>(null);

  const stopInertiaLoop = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }
  }, []);

  const startInertiaLoop = useCallback(() => {
    if (reducedMotion || rafRef.current) return;
    lastFrameRef.current = performance.now();
    setStageState("inertia");

    const tick = (now: number) => {
      if (document.hidden) {
        stopInertiaLoop();
        setStageState("idle");
        return;
      }
      const dt = Math.min(Math.max((now - lastFrameRef.current) / 1000, 0.001), 0.05);
      lastFrameRef.current = now;
      const damp = Math.exp(-FRICTION * dt);
      let anyMoving = false;
      const specById = new Map(specs.map((s) => [s.id, s]));

      setPanes((prev) => {
        const next: Record<string, PanePhysics> = { ...prev };
        for (const [id, state] of Object.entries(prev)) {
          if (dragRef.current?.id === id) continue;
          const speed = Math.hypot(state.vx, state.vy);
          if (speed < STOP_SPEED && Math.abs(state.tilt) < 0.06) {
            if (state.vx !== 0 || state.vy !== 0 || state.tilt !== 0) {
              next[id] = { ...state, vx: 0, vy: 0, tilt: 0 };
            }
            continue;
          }
          anyMoving = true;
          const spec = specById.get(id);
          const maxX = Math.max(12, stageSize.width - (spec?.w ?? 248) - 12);
          const maxY = Math.max(12, stageSize.height - (spec?.h ?? 118) - 12);
          let nx = state.x + state.vx * dt;
          let ny = state.y + state.vy * dt;
          let nvx = state.vx * damp;
          let nvy = state.vy * damp;
          if (nx < 12) {
            nx = 12;
            nvx = 0;
          } else if (nx > maxX) {
            nx = maxX;
            nvx = 0;
          }
          if (ny < 12) {
            ny = 12;
            nvy = 0;
          } else if (ny > maxY) {
            ny = maxY;
            nvy = 0;
          }
          const tilt = clamp(nvx * 0.0045, -MAX_TILT_DEG, MAX_TILT_DEG);
          next[id] = { ...state, x: nx, y: ny, vx: nvx, vy: nvy, tilt };
        }
        return next;
      });

      if (anyMoving) {
        rafRef.current = requestAnimationFrame(tick);
      } else {
        rafRef.current = 0;
        setStageState("idle");
        saveDeskCoords(panesRef.current);
      }
    };

    rafRef.current = requestAnimationFrame(tick);
  }, [reducedMotion, specs, stageSize.height, stageSize.width, stopInertiaLoop]);

  useEffect(() => stopInertiaLoop, [stopInertiaLoop]);

  const bringToFront = useCallback((id: string) => {
    zCounterRef.current += 1;
    const nextZ = zCounterRef.current;
    setFocusedId(id);
    setPanes((prev) => {
      const target = prev[id];
      if (!target) return prev;
      return { ...prev, [id]: { ...target, z: nextZ } };
    });
  }, []);

  const snapAllToGrid = useCallback(() => {
    stopInertiaLoop();
    playShutterSnap();
    clearSavedDeskCoords();
    savedCoordsRef.current = {};
    setStageState("idle");
    setPanes((prev) => {
      const next: Record<string, PanePhysics> = {};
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
  }, [specs, stopInertiaLoop]);

  const beginDrag = useCallback(
    (spec: PaneSpec, event: ReactPointerEvent<HTMLElement>) => {
      if (event.button !== 0) return;
      // Do not hijack clicks on interactive buttons inside the pane
      if ((event.target as HTMLElement).closest("button, a, input")) return;
      const current = panesRef.current[spec.id];
      if (!current) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      bringToFront(spec.id);
      setDraggingId(spec.id);
      setStageState("dragging");
      dragRef.current = {
        id: spec.id,
        pointerId: event.pointerId,
        startPointerX: event.clientX,
        startPointerY: event.clientY,
        startPaneX: current.x,
        startPaneY: current.y,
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
    (spec: PaneSpec, event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== spec.id || drag.pointerId !== event.pointerId) return;
      const now = performance.now();
      const dt = Math.max((now - drag.lastTime) / 1000, 0.004);
      const instVx = (event.clientX - drag.lastPointerX) / dt;
      const instVy = (event.clientY - drag.lastPointerY) / dt;
      drag.vx = drag.vx * 0.55 + instVx * 0.45;
      drag.vy = drag.vy * 0.55 + instVy * 0.45;
      drag.lastPointerX = event.clientX;
      drag.lastPointerY = event.clientY;
      drag.lastTime = now;
      if (
        Math.abs(event.clientX - drag.startPointerX) > 3 ||
        Math.abs(event.clientY - drag.startPointerY) > 3
      ) {
        drag.moved = true;
      }

      const maxX = Math.max(12, stageSize.width - spec.w - 12);
      const maxY = Math.max(12, stageSize.height - spec.h - 12);
      const nx = clamp(drag.startPaneX + (event.clientX - drag.startPointerX), 12, maxX);
      const ny = clamp(drag.startPaneY + (event.clientY - drag.startPointerY), 12, maxY);
      const tilt = reducedMotion ? 0 : clamp(drag.vx * 0.0045, -MAX_TILT_DEG, MAX_TILT_DEG);

      setPanes((prev) => {
        const curr = prev[spec.id];
        if (!curr) return prev;
        return { ...prev, [spec.id]: { ...curr, x: nx, y: ny, vx: 0, vy: 0, tilt } };
      });
    },
    [reducedMotion, stageSize.height, stageSize.width]
  );

  const endDrag = useCallback(
    (spec: PaneSpec, event: ReactPointerEvent<HTMLElement>) => {
      const drag = dragRef.current;
      if (!drag || drag.id !== spec.id || drag.pointerId !== event.pointerId) return;
      event.currentTarget.releasePointerCapture?.(event.pointerId);
      const throwVx = clamp(drag.vx, -1200, 1200);
      const throwVy = clamp(drag.vy, -1200, 1200);
      const moved = drag.moved;
      dragRef.current = null;
      setDraggingId(null);

      if (moved) playDetentClick();

      if (!reducedMotion && Math.hypot(throwVx, throwVy) > 32) {
        setPanes((prev) => {
          const curr = prev[spec.id];
          if (!curr) return prev;
          return { ...prev, [spec.id]: { ...curr, vx: throwVx, vy: throwVy } };
        });
        startInertiaLoop();
      } else {
        setPanes((prev) => {
          const curr = prev[spec.id];
          if (!curr) return prev;
          const next = { ...prev, [spec.id]: { ...curr, vx: 0, vy: 0, tilt: 0 } };
          if (moved) saveDeskCoords(next);
          return next;
        });
        setStageState("idle");
      }
    },
    [reducedMotion, startInertiaLoop]
  );

  const handlePaneKeyDown = useCallback(
    (spec: PaneSpec, event: ReactKeyboardEvent<HTMLElement>) => {
      if ((event.target as HTMLElement).closest("button, a, input")) return;
      const step = event.shiftKey ? 32 : 16;
      const deltas: Record<string, [number, number]> = {
        ArrowLeft: [-step, 0],
        ArrowRight: [step, 0],
        ArrowUp: [0, -step],
        ArrowDown: [0, step]
      };
      const delta = deltas[event.key];
      if (delta) {
        event.preventDefault();
        bringToFront(spec.id);
        playDialTick();
        setPanes((prev) => {
          const curr = prev[spec.id];
          if (!curr) return prev;
          const maxX = Math.max(12, stageSize.width - spec.w - 12);
          const maxY = Math.max(12, stageSize.height - spec.h - 12);
          const next = {
            ...prev,
            [spec.id]: {
              ...curr,
              x: clamp(curr.x + delta[0], 12, maxX),
              y: clamp(curr.y + delta[1], 12, maxY)
            }
          };
          saveDeskCoords(next);
          return next;
        });
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        if (spec.kind === "project" && spec.project) {
          event.preventDefault();
          onOpenProject(spec.project.id);
        } else if (spec.kind === "live-run" && spec.run) {
          event.preventDefault();
          onOpenSession(spec.run);
        }
      }
    },
    [bringToFront, onOpenProject, onOpenSession, stageSize.height, stageSize.width]
  );

  const telemetryPane = panes["telemetry"];
  const scaleFactor = deskScale / 100;

  return (
    <div
      data-state={stageState}
      style={
        {
          "--desk-scale": String(scaleFactor),
          "--desk-grid-size": "32px"
        } as CSSProperties
      }
      className="hidden flex-col border border-border bg-card lg:flex"
    >
      {/* Top Calibrated Instrument Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-background px-3.5 py-2 font-mono text-[10.5px]">
        <div className="flex items-center gap-3 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.14em] text-foreground uppercase">
            <span
              aria-hidden="true"
              className="size-1.5 rounded-[1px]"
              style={{ backgroundColor: "var(--live-accent)" }}
            />
            SPATIAL DESK // 01
          </span>
          <span className="text-border">|</span>
          <span>拖拽或方向键移动标本窗口 · 点击置顶 · 释放带惯性阻尼</span>
        </div>

        <div className="flex items-center gap-3">
          {/* Calibrated Scale Dial (Playable Spec Twist) */}
          <label className="flex items-center gap-2 text-muted-foreground">
            <span className="text-[10px] tracking-[0.1em] uppercase">SCALE</span>
            <input
              type="range"
              role="slider"
              aria-label="桌面标本缩放比例"
              aria-valuemin={85}
              aria-valuemax={112}
              aria-valuenow={deskScale}
              min={85}
              max={112}
              step={1}
              value={deskScale}
              onChange={(event) => {
                setDeskScale(Number(event.target.value));
                playDialTick();
              }}
              className="h-1 w-20 cursor-pointer accent-foreground"
            />
            <span className="w-9 text-right tabular-nums text-foreground">{deskScale}%</span>
          </label>

          <button
            type="button"
            onClick={snapAllToGrid}
            className="inline-flex h-6 items-center gap-1 border border-border bg-card px-2 font-mono text-[10px] font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-muted"
          >
            <LayoutGrid className="size-3" />
            <span>整理归位</span>
          </button>
        </div>
      </div>

      {/* Calibrated 2D Coordinate Drafting Plane */}
      <div
        ref={stageRef}
        className="omni-spatial-desk-plane relative min-h-[356px] w-full overflow-hidden select-none"
      >
        {/* Corner Registration Crosshairs & Coordinate Stamps */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2.5 top-2 font-mono text-[9px] text-muted-foreground/55 tabular-nums"
        >
          + 000,000
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-2 right-2.5 font-mono text-[9px] text-muted-foreground/55 tabular-nums"
        >
          {stageSize.width}×{stageSize.height} // {stageState.toUpperCase()}
        </span>

        {/* Live Orthogonal Hairline Coordinate Connectors + Active Axis Guides */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full"
          viewBox={`0 0 ${stageSize.width} ${stageSize.height}`}
          preserveAspectRatio="none"
        >
          {draggingId && panes[draggingId] ? (
            <g>
              <line
                x1={panes[draggingId]!.x}
                y1={0}
                x2={panes[draggingId]!.x}
                y2={stageSize.height}
                stroke="var(--live-accent)"
                strokeWidth="0.75"
                strokeDasharray="2 4"
                opacity="0.55"
              />
              <line
                x1={0}
                y1={panes[draggingId]!.y}
                x2={stageSize.width}
                y2={panes[draggingId]!.y}
                stroke="var(--live-accent)"
                strokeWidth="0.75"
                strokeDasharray="2 4"
                opacity="0.55"
              />
            </g>
          ) : null}
          {telemetryPane
            ? specs
                .filter((spec) => spec.kind === "project")
                .map((spec) => {
                  const target = panes[spec.id];
                  if (!target) return null;
                  const x1 = telemetryPane.x + 292;
                  const y1 = telemetryPane.y + 111;
                  const x2 = target.x;
                  const y2 = target.y + spec.h / 2;
                  const midX = (x1 + x2) / 2;
                  const isFocused = focusedId === spec.id || draggingId === spec.id;
                  return (
                    <g key={`link:${spec.id}`}>
                      <path
                        d={`M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2} ${y2}`}
                        fill="none"
                        stroke={isFocused ? "var(--live-accent)" : "var(--border)"}
                        strokeWidth={isFocused ? 1.5 : 1}
                        strokeDasharray={isFocused ? undefined : "3 3"}
                      />
                      <rect
                        x={x2 - 2.5}
                        y={y2 - 2.5}
                        width={5}
                        height={5}
                        fill={isFocused ? "var(--live-accent)" : "var(--card)"}
                        stroke={isFocused ? "var(--live-accent)" : "var(--border)"}
                        strokeWidth={1}
                      />
                    </g>
                  );
                })
            : null}
        </svg>

        {/* Draggable Specimen Panes */}
        {specs.map((spec) => {
          const phys = panes[spec.id] ?? {
            x: spec.homeX,
            y: spec.homeY,
            vx: 0,
            vy: 0,
            tilt: 0,
            z: 1
          };
          const isFocused = focusedId === spec.id;
          const isDragging = draggingId === spec.id;
          const paneStyle: CSSProperties = {
            width: `${spec.w}px`,
            zIndex: phys.z,
            transform: `translate3d(${phys.x.toFixed(1)}px, ${phys.y.toFixed(1)}px, 0) scale(${scaleFactor}) rotate(${phys.tilt.toFixed(2)}deg)`,
            transformOrigin: "top left",
            willChange: isDragging || stageState === "inertia" ? "transform" : undefined
          };

          if (spec.kind === "telemetry") {
            return (
              <div
                key={spec.id}
                role="group"
                tabIndex={0}
                aria-label="主机遥测与快捷仪表窗口"
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={paneStyle}
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handlePaneKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 cursor-grab rounded-[4px] active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between border-b border-border bg-muted/45 px-2.5 py-1.5 font-mono text-[10px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.12em] text-foreground uppercase">
                    <GripHorizontal className="size-3 text-muted-foreground" />
                    STATION // TELEMETRY
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {host?.app.version ? `v${host.app.version}` : "ONLINE"}
                  </span>
                </div>
                <div className="space-y-2.5 p-3">
                  {host ? (
                    <div className="space-y-1.5">
                      <StepMeter label="CPU" percent={host.cpu.usage} />
                      <StepMeter label="MEM" percent={host.memory.usage} />
                      <StepMeter label="DSK" percent={host.storage.usage} />
                    </div>
                  ) : (
                    <div className="font-mono text-[10.5px] text-muted-foreground">
                      等待主机遥测采样…
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-px border border-border bg-border">
                    <button
                      type="button"
                      onClick={() => {
                        playDetentClick();
                        onOpenRunningCenter?.();
                      }}
                      className="flex items-center justify-between bg-card px-2 py-1.5 text-left text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Activity className="size-3 text-muted-foreground" />
                        运行中心
                      </span>
                      <span className="font-mono text-[10.5px] tabular-nums">{activeRunsCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playDetentClick();
                        onOpenProviders?.();
                      }}
                      className="flex items-center justify-between bg-card px-2 py-1.5 text-left text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <KeyRound className="size-3 text-muted-foreground" />
                        供应商
                      </span>
                      <span className="font-mono text-[10.5px] tabular-nums">{providersCount}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playDetentClick();
                        onOpenDesktop?.();
                      }}
                      className="flex items-center justify-between bg-card px-2 py-1.5 text-left text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Monitor className="size-3 text-muted-foreground" />
                        虚拟桌面
                      </span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {desktopStatus?.status === "running" ? desktopStatus.display : "按需"}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        playDetentClick();
                        onOpenSettings?.();
                      }}
                      className="flex items-center justify-between bg-card px-2 py-1.5 text-left text-[11px] font-medium text-foreground transition-colors hover:bg-muted"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Settings className="size-3 text-muted-foreground" />
                        系统设置
                      </span>
                      <ArrowUpRight className="size-3 text-muted-foreground" />
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          if (spec.kind === "live-run" && spec.run) {
            const run = spec.run;
            const isLive = run.status === "running";
            return (
              <div
                key={spec.id}
                role="group"
                tabIndex={0}
                aria-label={`最近会话标本 ${run.sessionTitle}`}
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={paneStyle}
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handlePaneKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 cursor-grab rounded-[4px] active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between border-b border-border bg-muted/45 px-2.5 py-1 font-mono text-[9.5px]">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.12em] uppercase">
                    <span
                      className={`size-1.5 rounded-full ${isLive ? "omni-pulse-dot" : ""}`}
                      style={{
                        backgroundColor: isLive ? "var(--live-accent)" : "var(--muted-foreground)"
                      }}
                    />
                    {isLive ? "LIVE DISPATCH" : "LATEST THREAD"}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatCompactDateTime(run.startedAt)}
                  </span>
                </div>
                <div className="flex items-center gap-2.5 px-2.5 py-2">
                  <span className="grid size-7 shrink-0 place-items-center rounded-[3px] border border-border bg-muted/45">
                    <SessionIcon session={run} className="size-3.5" labelled />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-foreground">
                      {run.sessionTitle}
                    </div>
                    <div className="truncate font-mono text-[10px] text-muted-foreground">
                      {run.projectName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      playShutterSnap();
                      onOpenSession(run);
                    }}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[3px] border border-border bg-foreground px-2 font-mono text-[10px] font-medium text-background transition-opacity hover:opacity-85"
                  >
                    <span>接管</span>
                    <ArrowUpRight className="size-3" />
                  </button>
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
                aria-label={`工程标本窗口 ${project.name}`}
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={paneStyle}
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handlePaneKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 cursor-grab rounded-[4px] active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between border-b border-border bg-muted/45 px-2.5 py-1.5 font-mono text-[9.5px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.1em] text-foreground uppercase">
                    <GripHorizontal className="size-3 text-muted-foreground" />
                    REPO // {projectMonogram(project.name)}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    {project.pinnedAt ? (
                      <Star className="size-2.5 fill-current text-foreground" />
                    ) : null}
                    {count} 会话
                  </span>
                </div>
                <div className="flex flex-col justify-between gap-2.5 p-2.5">
                  <div className="min-w-0">
                    <div className="studio-display truncate text-[13.5px] font-bold tracking-tight text-foreground">
                      {project.name}
                    </div>
                    <div
                      className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground"
                      title={project.displayPath}
                    >
                      {project.displayPath}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-border/70 pt-2">
                    <span className="font-mono text-[9.5px] text-muted-foreground tabular-nums">
                      X:{Math.round(phys.x)} Y:{Math.round(phys.y)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        playShutterSnap();
                        onOpenProject(project.id);
                      }}
                      className="inline-flex h-6 items-center gap-1 rounded-[3px] border border-border bg-background px-2 font-mono text-[10px] font-semibold text-foreground transition-colors hover:border-foreground hover:bg-foreground hover:text-background"
                    >
                      <span>进入工程</span>
                      <ArrowUpRight className="size-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          if (spec.kind === "command-deck") {
            return (
              <div
                key={spec.id}
                role="group"
                tabIndex={0}
                aria-label="快捷指令与键盘索引窗口"
                data-pane-id={spec.id}
                data-focused={isFocused ? "true" : "false"}
                data-dragging={isDragging ? "true" : "false"}
                style={paneStyle}
                onPointerDown={(e) => beginDrag(spec, e)}
                onPointerMove={(e) => moveDrag(spec, e)}
                onPointerUp={(e) => endDrag(spec, e)}
                onPointerCancel={(e) => endDrag(spec, e)}
                onKeyDown={(e) => handlePaneKeyDown(spec, e)}
                className="omni-specimen-window absolute left-0 top-0 cursor-grab rounded-[4px] active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="flex items-center justify-between border-b border-border bg-muted/45 px-2.5 py-1.5 font-mono text-[9.5px] text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5 font-semibold tracking-[0.1em] text-foreground uppercase">
                    <GripHorizontal className="size-3 text-muted-foreground" />
                    DISPATCH // KEYS
                  </span>
                  <span className="tabular-nums">
                    {projects.length} REPO · {sessions.length} LOG
                  </span>
                </div>
                <div className="space-y-2.5 p-2.5">
                  <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px]">
                    <div className="border border-border/75 bg-muted/35 px-2 py-1">
                      <span className="block font-semibold text-foreground">⌘K</span>
                      <span className="text-[9.5px] text-muted-foreground">全局跳转</span>
                    </div>
                    <div className="border border-border/75 bg-muted/35 px-2 py-1">
                      <span className="block font-semibold text-foreground">/</span>
                      <span className="text-[9.5px] text-muted-foreground">聚焦筛选</span>
                    </div>
                    <div className="border border-border/75 bg-muted/35 px-2 py-1">
                      <span className="block font-semibold text-foreground">←↑↓→</span>
                      <span className="text-[9.5px] text-muted-foreground">微调标本</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {onOpenPalette ? (
                      <button
                        type="button"
                        onClick={() => {
                          playDetentClick();
                          onOpenPalette();
                        }}
                        className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[3px] border border-border bg-background px-2.5 font-mono text-[10.5px] font-medium text-foreground transition-colors hover:border-foreground hover:bg-muted"
                      >
                        <Command className="size-3" />
                        <span>全局命令面板</span>
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => {
                        playShutterSnap();
                        onNewProject();
                      }}
                      className="inline-flex h-7 flex-1 items-center justify-center gap-1.5 rounded-[3px] bg-foreground px-2.5 font-mono text-[10.5px] font-medium text-background transition-opacity hover:opacity-88"
                    >
                      <FolderPlus className="size-3" />
                      <span>挂载新工程</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          return null;
        })}

        {/* Empty-Projects Direct Action Plate inside Drafting Plane */}
        {projects.length === 0 ? (
          <div className="absolute left-[348px] top-[56px] w-[300px] border border-dashed border-border bg-card/95 p-5">
            <p className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
              00 // EMPTY REPOSITORY SLOT
            </p>
            <p className="mt-1.5 text-sm font-semibold text-foreground">挂载第一个本地代码目录</p>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              添加工程后，仓库将以可拖拽标本窗口呈现在当前空间桌台。
            </p>
            <button
              type="button"
              onClick={onNewProject}
              className="mt-3.5 inline-flex h-8 items-center gap-1.5 rounded-[3px] bg-foreground px-3 text-xs font-medium text-background hover:opacity-90"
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
