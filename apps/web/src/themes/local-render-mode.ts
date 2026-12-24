import { useSyncExternalStore } from "react";
import { readScopedStorage, writeScopedStorage } from "./appearance-sync";
import { detectSoftwareRenderer } from "./canvas-sprites";

export type LocalRenderMode = "auto" | "eco" | "static";

export const LOCAL_RENDER_MODE_STORAGE_KEY = "codex-omni-local-render-mode-v1";

export const LOCAL_RENDER_MODE_OPTIONS: ReadonlyArray<{
  id: LocalRenderMode;
  label: string;
  shortDesc: string;
}> = [
  {
    id: "auto",
    label: "自动",
    shortDesc: "有 GPU 全特效；纯软件渲染（云桌面）自动降载"
  },
  {
    id: "eco",
    label: "低负载",
    shortDesc: "保留轻量背景动效，关闭毛玻璃模糊降低 CPU 占用"
  },
  {
    id: "static",
    label: "静态",
    shortDesc: "仅本机浏览器关闭动态画布与毛玻璃（云桌面最流畅）"
  }
];

function sanitizeLocalRenderMode(raw: unknown): LocalRenderMode {
  return raw === "auto" || raw === "eco" || raw === "static" ? raw : "auto";
}

let currentMode: LocalRenderMode | null = null;
const listeners = new Set<() => void>();

function loadFromStorage(): LocalRenderMode {
  return sanitizeLocalRenderMode(readScopedStorage(LOCAL_RENDER_MODE_STORAGE_KEY));
}

export function getLocalRenderMode(): LocalRenderMode {
  if (currentMode === null) {
    currentMode = loadFromStorage();
  }
  return currentMode;
}

export function setLocalRenderMode(next: LocalRenderMode): void {
  const sanitized = sanitizeLocalRenderMode(next);
  currentMode = sanitized;
  // Strictly persisted ONLY in this browser's localStorage — NEVER synced to server DB
  writeScopedStorage(LOCAL_RENDER_MODE_STORAGE_KEY, sanitized);
  for (const listener of listeners) listener();
}

export function resetLocalRenderModeForTests(): void {
  currentMode = null;
}

export function subscribeLocalRenderMode(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (event: StorageEvent) => {
    if (!event.key || event.key.startsWith(`${LOCAL_RENDER_MODE_STORAGE_KEY}::`)) {
      currentMode = loadFromStorage();
      listener();
    }
  };
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(listener);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

export function useLocalRenderMode(): {
  mode: LocalRenderMode;
  setMode: (next: LocalRenderMode) => void;
  isSoftwareGpu: boolean;
} {
  const mode = useSyncExternalStore(
    subscribeLocalRenderMode,
    getLocalRenderMode,
    () => "auto" as LocalRenderMode
  );
  return {
    mode,
    setMode: setLocalRenderMode,
    isSoftwareGpu: detectSoftwareRenderer()
  };
}
