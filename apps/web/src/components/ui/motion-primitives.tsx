import {
  useCallback,
  useId,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode
} from "react";
import { ArrowUp, ListPlus, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

export const KOKONUT_EASE = [0.22, 1, 0.36, 1] as const;

/**
 * 1px animated conic light beam (reserved strictly for active execution steps).
 */
export function BorderBeam({
  active = true,
  className,
  duration = 5.5,
  colorFrom,
  colorTo
}: {
  active?: boolean;
  className?: string;
  duration?: number;
  colorFrom?: string;
  colorTo?: string;
}) {
  if (!active) return null;
  const style = {
    "--beam-duration": `${duration}s`,
    ...(colorFrom ? { "--beam-from": colorFrom } : {}),
    ...(colorTo ? { "--beam-to": colorTo } : {})
  } as CSSProperties;
  return <span aria-hidden="true" className={cn("omni-border-beam", className)} style={style} />;
}

/**
 * Cursor-following radial spotlight plate.
 * Writes CSS custom properties directly to the DOM node so pointer movement
 * triggers zero React re-renders.
 */
export function SpotlightCard({
  children,
  className,
  spotlightColor,
  onPointerMove,
  onPointerLeave,
  ...props
}: HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  spotlightColor?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const handlePointerMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const node = ref.current;
      if (node && event.pointerType !== "touch") {
        const rect = node.getBoundingClientRect();
        node.style.setProperty("--spot-x", `${event.clientX - rect.left}px`);
        node.style.setProperty("--spot-y", `${event.clientY - rect.top}px`);
        node.style.setProperty("--spot-opacity", "1");
      }
      onPointerMove?.(event);
    },
    [onPointerMove]
  );

  const handlePointerLeave = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      ref.current?.style.setProperty("--spot-opacity", "0");
      onPointerLeave?.(event);
    },
    [onPointerLeave]
  );

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className={cn("omni-spotlight-card", className)}
      style={
        spotlightColor
          ? ({ "--spot-color": spotlightColor, ...props.style } as CSSProperties)
          : props.style
      }
      {...props}
    >
      <span aria-hidden="true" className="omni-spotlight-glow" />
      <div className="relative z-[1]">{children}</div>
    </div>
  );
}

/**
 * Architectural drafting grid backdrop (restrained monochrome hairline coordinate matrix).
 */
export function AuroraGridBackdrop({
  className,
  tone = "subtle"
}: {
  className?: string;
  tone?: "subtle" | "hero";
}) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "omni-aurora-backdrop pointer-events-none absolute inset-0 overflow-hidden",
        tone === "hero" ? "is-hero" : "is-subtle",
        className
      )}
    >
      <div className="omni-aurora-grid" />
      <div className="omni-aurora-orb omni-aurora-orb-a" />
      <div className="omni-aurora-orb omni-aurora-orb-b" />
    </div>
  );
}

/**
 * Crisp baseline-settle text reveal — passes the Frozen-Frame Test (never hides or blurs text at frame 0).
 */
export function SplitTextReveal({
  text,
  className,
  delayStepMs = 20
}: {
  text: string;
  className?: string;
  delayStepMs?: number;
}) {
  const segments = /\s/.test(text) ? text.split(/(\s+)/) : [...text];
  let visibleIndex = 0;
  return (
    <span className={cn("omni-split-text", className)}>
      {segments.map((segment, index) => {
        if (!segment.trim()) return <span key={index}>{segment}</span>;
        const delay = `${Math.min(visibleIndex * delayStepMs, 360)}ms`;
        visibleIndex += 1;
        return (
          <span key={index} className="omni-split-char" style={{ animationDelay: delay }}>
            {segment}
          </span>
        );
      })}
    </span>
  );
}

/**
 * Diagonal Fractured-Word Kinetic Display Primitive (creative-web-craft signature effect):
 * What moves: upper & lower clip-path slices offset along opposite horizontal vectors on fine-pointer hover/focus.
 * Single easing: cubic-bezier(0.22, 1, 0.36, 1) (taut architectural brake).
 * Invariants: real accessible text remains unclipped for screen readers & reduced-motion; slices settle back to 0px at rest.
 */
export function FracturedWord({
  text,
  className,
  shiftPx = 4,
  durationMs = 240
}: {
  text: string;
  className?: string;
  shiftPx?: number;
  durationMs?: number;
}) {
  const [active, setActive] = useState(false);
  const style = {
    "--fracture-shift": `${shiftPx}px`,
    "--fracture-duration": `${durationMs}ms`
  } as CSSProperties;

  return (
    <span
      data-state={active ? "active" : "idle"}
      aria-label={text}
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch") setActive(true);
      }}
      onPointerLeave={() => setActive(false)}
      className={cn("omni-fractured-word", className)}
      style={style}
    >
      <span className="omni-fractured-base">{text}</span>
      <span aria-hidden="true" className="omni-fractured-slice is-upper">
        {text}
      </span>
      <span aria-hidden="true" className="omni-fractured-slice is-lower">
        {text}
      </span>
    </span>
  );
}

/**
 * Magnetic pull wrapper for desktop primary actions (fine pointers only).
 */
export function MagneticPull({
  children,
  className,
  strength = 4,
  disabled = false
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLSpanElement>) => {
      if (disabled || event.pointerType === "touch") return;
      const node = ref.current;
      if (!node) return;
      const rect = node.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      node.style.transform = `translate3d(${(nx * strength * 2).toFixed(2)}px, ${(ny * strength * 2).toFixed(2)}px, 0)`;
    },
    [disabled, strength]
  );

  const onPointerLeave = useCallback(() => {
    const node = ref.current;
    if (node) node.style.transform = "translate3d(0, 0, 0)";
  }, []);

  return (
    <span
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={cn("omni-magnetic inline-flex", className)}
    >
      {children}
    </span>
  );
}

/**
 * Spring-physics Sliding Segmented Control using motion/react layoutId.
 */
export function SlidingSegmentedControl<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  size = "md"
}: {
  value: T;
  options: Array<{
    value: T;
    label: string;
    shortLabel?: string;
    icon?: ReactNode;
    title?: string;
    badge?: string | number | null;
  }>;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  size?: "sm" | "md";
}) {
  const layoutGroupId = useId();

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn("omni-segmented", size === "sm" ? "is-sm" : "is-md", className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            aria-label={option.title ?? option.label}
            title={option.title ?? option.label}
            onClick={() => onChange(option.value)}
            className={cn("omni-segmented-btn", active && "is-active")}
          >
            {active ? (
              <motion.span
                layoutId={`omni-seg-${layoutGroupId}`}
                aria-hidden="true"
                className="omni-segmented-pill"
                transition={{ type: "spring", stiffness: 480, damping: 38, mass: 0.72 }}
              />
            ) : null}
            <span className="relative z-[1] inline-flex items-center gap-1.5">
              {option.icon}
              <span className={option.shortLabel ? "hidden sm:inline" : undefined}>
                {option.label}
              </span>
              {option.shortLabel ? <span className="sm:hidden">{option.shortLabel}</span> : null}
              {option.badge ? <span className="omni-segmented-badge">{option.badge}</span> : null}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Crisp letter-by-letter opacity wave for live streaming states.
 */
export function KokonutWaveText({
  text,
  className,
  paused = false
}: {
  text: string;
  className?: string;
  paused?: boolean;
}) {
  if (paused) return <span className={className}>{text}</span>;
  return (
    <span className={cn("inline-flex flex-wrap items-baseline", className)} aria-label={text}>
      {[...text].map((char, index) => (
        <span
          key={`${index}-${char}`}
          aria-hidden="true"
          className="kokonut-ai-wave"
          style={{ animationDelay: `${Math.min(index * 45, 900)}ms` }}
        >
          {char === " " ? "\u00A0" : char}
        </span>
      ))}
    </span>
  );
}

/**
 * Spring-height collapsible container powered by motion/react.
 */
export function SmoothCollapse({
  open,
  children,
  className
}: {
  open: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <AnimatePresence initial={false}>
      {open ? (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: KOKONUT_EASE }}
          className={cn("overflow-hidden", className)}
        >
          {children}
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/**
 * Architectural chamfered Send / Stop actuator button with crisp state morph.
 */
export function KokonutSendButton({
  responding,
  canSend,
  preparing = false,
  queueOnly = false,
  label,
  onSend,
  onStop,
  className
}: {
  responding: boolean;
  canSend: boolean;
  preparing?: boolean;
  queueOnly?: boolean;
  label: string;
  onSend: () => void;
  onStop?: (() => void) | undefined;
  className?: string;
}) {
  const showStop = responding && !canSend && Boolean(onStop);
  const active = showStop || canSend;
  const face =
    "absolute inset-0 flex items-center justify-center transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)]";

  return (
    <button
      type="button"
      aria-label={showStop ? "停止当前任务" : label}
      disabled={!active}
      onClick={showStop ? onStop : onSend}
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded-md border transition-[background-color,color,transform,border-color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-95 disabled:pointer-events-none",
        active
          ? "border-foreground bg-foreground text-background hover:opacity-88"
          : "border-border/80 bg-muted/60 text-foreground/30",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(face, showStop ? "scale-75 opacity-0" : "scale-100 opacity-100")}
      >
        {preparing ? (
          <LoaderCircle className="size-4 animate-spin" />
        ) : queueOnly ? (
          <ListPlus className="size-4" />
        ) : (
          <ArrowUp className="size-4" strokeWidth={2.25} />
        )}
      </span>
      <span
        aria-hidden="true"
        className={cn(face, showStop ? "scale-100 opacity-100" : "scale-75 opacity-0")}
      >
        <span className="size-2.5 rounded-[1.5px] bg-current" />
      </span>
    </button>
  );
}
