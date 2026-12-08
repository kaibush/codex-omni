import {
  useCallback,
  useId,
  useRef,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode
} from "react";
import { ArrowUp, ListPlus, LoaderCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { cn } from "@/lib/utils";

export const KOKONUT_EASE = [0.23, 1, 0.32, 1] as const;

/**
 * Magic UI-style 1px animated conic light beam (reserved strictly for dark hero showcase panels).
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
 * Aceternity UI / React Bits-inspired cursor-following radial spotlight card.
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
 * Subtle dot-grid backdrop (restrained monochrome editorial texture).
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
 * React Bits-inspired staggered blur-to-sharp text reveal for hero headings.
 */
export function SplitTextReveal({
  text,
  className,
  delayStepMs = 24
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
        const delay = `${Math.min(visibleIndex * delayStepMs, 420)}ms`;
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
 * React Bits-inspired magnetic pull wrapper for desktop flagship actions.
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
 * Animate UI / Kokonut UI 2.0 spring-physics Sliding Segmented Control using motion/react layoutId.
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
                transition={{ type: "spring", stiffness: 460, damping: 36, mass: 0.75 }}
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
 * Kokonut UI 2.0 `ai-text-loading` inspired crisp letter-by-letter opacity wave.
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
 * Animate UI-inspired spring-height collapsible container powered by motion/react.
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
 * Kokonut UI 2.0 `ai-prompt` monochrome circular Send / Stop button with blur crossfade.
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
    "absolute inset-0 flex items-center justify-center transition-[opacity,filter,transform] duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]";

  return (
    <button
      type="button"
      aria-label={showStop ? "停止当前任务" : label}
      disabled={!active}
      onClick={showStop ? onStop : onSend}
      className={cn(
        "relative inline-flex size-8 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-95 disabled:pointer-events-none",
        active
          ? "bg-foreground text-background hover:opacity-85"
          : "bg-foreground/[0.07] text-foreground/30",
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(face, showStop ? "scale-75 opacity-0 blur-[2px]" : "scale-100 opacity-100 blur-0")}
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
        className={cn(face, showStop ? "scale-100 opacity-100 blur-0" : "scale-75 opacity-0 blur-[2px]")}
      >
        <span className="size-2.5 rounded-[2px] bg-current" />
      </span>
    </button>
  );
}
