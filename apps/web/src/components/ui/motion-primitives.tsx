import {
  useCallback,
  useRef,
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
