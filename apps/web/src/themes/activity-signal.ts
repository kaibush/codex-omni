import { useEffect, useState } from "react";

export type ThemeActivityPhase = "idle" | "thinking" | "tool" | "streaming" | "done";

export type ThemeActivitySnapshot = {
  phase: ThemeActivityPhase;
  label: string;
  activeRunsCount: number;
  updatedAt: number;
};

let currentSnapshot: ThemeActivitySnapshot = {
  phase: "idle",
  label: "READY",
  activeRunsCount: 0,
  updatedAt: 0
};

let doneResetTimer: ReturnType<typeof setTimeout> | null = null;
const LISTENERS = new Set<(snapshot: ThemeActivitySnapshot) => void>();

function syncDomPhase(phase: ThemeActivityPhase): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.dataset.aiPhase = phase;
  }
}

export function getThemeActivitySnapshot(): ThemeActivitySnapshot {
  return currentSnapshot;
}

export function subscribeThemeActivity(
  listener: (snapshot: ThemeActivitySnapshot) => void
): () => void {
  LISTENERS.add(listener);
  return () => LISTENERS.delete(listener);
}

/**
 * Publishes real-time AI execution lifecycle signals into the Theme Engine SDK
 * so any built-in theme, 60fps canvas backdrop, or third-party plugin can react
 * smoothly (`idle` -> `thinking` -> `tool` -> `streaming` -> `done`) with zero
 * coupling to core workspace components.
 */
export function publishThemeActivity(
  patch: Partial<Omit<ThemeActivitySnapshot, "updatedAt">> & { phase: ThemeActivityPhase }
): void {
  if (doneResetTimer) {
    clearTimeout(doneResetTimer);
    doneResetTimer = null;
  }

  const nextLabel =
    patch.label ??
    (patch.phase === "thinking"
      ? "THINKING"
      : patch.phase === "tool"
        ? "TOOL"
        : patch.phase === "streaming"
          ? "STREAMING"
          : patch.phase === "done"
            ? "DONE"
            : "READY");

  const next: ThemeActivitySnapshot = {
    phase: patch.phase,
    label: nextLabel,
    activeRunsCount: patch.activeRunsCount ?? currentSnapshot.activeRunsCount,
    updatedAt: Date.now()
  };

  if (
    next.phase === currentSnapshot.phase &&
    next.label === currentSnapshot.label &&
    next.activeRunsCount === currentSnapshot.activeRunsCount
  ) {
    syncDomPhase(next.phase);
    return;
  }

  currentSnapshot = next;
  syncDomPhase(next.phase);
  LISTENERS.forEach((fn) => fn(next));

  // Auto-settle completion bloom back to calm idle after 3.6s
  if (next.phase === "done" && typeof window !== "undefined") {
    doneResetTimer = setTimeout(() => {
      doneResetTimer = null;
      if (currentSnapshot.phase === "done" && currentSnapshot.activeRunsCount === 0) {
        publishThemeActivity({ phase: "idle", label: "READY", activeRunsCount: 0 });
      }
    }, 3600);
  }
}

export function useThemeActivity(): ThemeActivitySnapshot {
  const [snapshot, setSnapshot] = useState<ThemeActivitySnapshot>(getThemeActivitySnapshot);
  useEffect(() => subscribeThemeActivity(setSnapshot), []);
  return snapshot;
}
