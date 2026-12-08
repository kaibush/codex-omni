import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type PointerEvent,
  type ReactNode
} from "react";
import { cn } from "@/lib/utils";

/**
 * Magic UI-style 1px animated conic light beam along a container border.
 * Pure CSS GPU-composited mask, zero layout shift, respects prefers-reduced-motion.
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
 * Aceternity / Magic UI ambient dot-grid + softly drifting OKLCH aurora glow.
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
  // Split by whitespace for Latin text, or short chunks for CJK so rhythm stays fluid.
  const segments = /\s/.test(text) ? text.split(/(\s+)/) : [...text];
  let visibleIndex = 0;
  return (
    <span className={cn("omni-split-text", className)}>
      {segments.map((segment, index) => {
        if (!segment.trim()) return <span key={index}>{segment}</span>;
        const delay = `${Math.min(visibleIndex * delayStepMs, 420)}ms`;
        visibleIndex += 1;
        return (
          <span
            key={index}
            className="omni-split-char"
            style={{ animationDelay: delay }}
          >
            {segment}
          </span>
        );
      })}
    </span>
  );
}

/**
 * React Bits / Aceternity-inspired magnetic pull wrapper for flagship buttons.
 * Uses direct DOM transform writes (zero React re-renders) and disables itself on touch.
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
 * Animate UI / Watermelon UI-inspired springy sliding segmented control.
 * Measures active button geometry to glide a single physical indicator pill smoothly.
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
  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement>());
  const [indicator, setIndicator] = useState<{ left: number; width: number } | null>(null);

  const syncIndicator = useCallback(() => {
    const track = trackRef.current;
    const active = itemRefs.current.get(value);
    if (!track || !active) {
      setIndicator(null);
      return;
    }
    const left = active.offsetLeft;
    const width = active.offsetWidth;
    if (width > 0) setIndicator({ left, width });
  }, [value]);

  useLayoutEffect(() => {
    syncIndicator();
    if (typeof ResizeObserver === "undefined" || !trackRef.current) return;
    const observer = new ResizeObserver(syncIndicator);
    observer.observe(trackRef.current);
    return () => observer.disconnect();
  }, [syncIndicator, options.length]);

  return (
    <div
      ref={trackRef}
      role="group"
      aria-label={ariaLabel}
      className={cn("omni-segmented", size === "sm" ? "is-sm" : "is-md", className)}
    >
      {indicator ? (
        <span
          aria-hidden="true"
          className="omni-segmented-indicator"
          style={{
            width: `${indicator.width}px`,
            transform: `translate3d(${indicator.left}px, 0, 0)`
          }}
        />
      ) : null}
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              if (node) itemRefs.current.set(option.value, node);
              else itemRefs.current.delete(option.value);
            }}
            type="button"
            aria-pressed={active}
            aria-label={option.title ?? option.label}
            title={option.title ?? option.label}
            onClick={() => onChange(option.value)}
            className={cn("omni-segmented-btn", active && "is-active")}
          >
            {option.icon}
            <span className={option.shortLabel ? "hidden sm:inline" : undefined}>
              {option.label}
            </span>
            {option.shortLabel ? <span className="sm:hidden">{option.shortLabel}</span> : null}
            {option.badge ? <span className="omni-segmented-badge">{option.badge}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
