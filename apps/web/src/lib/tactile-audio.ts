import { useCallback, useEffect, useState } from "react";

const SOUND_STORAGE_KEY = "codex-omni:tactile-sound";
const SOUND_EVENT_NAME = "omni:tactile-sound-change";

let sharedCtx: AudioContext | null = null;
let lastTickAt = 0;

/**
 * Reads default-muted Web Audio tactile micro-feedback preference.
 * Always defaults to FALSE (muted) per creative-web-craft sound discipline.
 */
export function isTactileSoundEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SOUND_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setTactileSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (enabled) {
      window.localStorage.setItem(SOUND_STORAGE_KEY, "1");
    } else {
      window.localStorage.removeItem(SOUND_STORAGE_KEY);
    }
  } catch {
    // ignore private-mode storage quotas
  }
  window.dispatchEvent(new CustomEvent(SOUND_EVENT_NAME, { detail: { enabled } }));
  if (enabled) {
    playDetentClick();
  }
}

function getGestureAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!sharedCtx) {
    sharedCtx = new Ctor();
  }
  if (sharedCtx.state === "suspended") {
    void sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

/**
 * Mechanical switch detent click: 12ms pitch-dropping sine impulse (860Hz -> 240Hz, gain <= 0.045).
 * Zero audio file bloat; strictly user-gesture-gated and default-muted.
 */
export function playDetentClick(): void {
  if (!isTactileSoundEnabled()) return;
  const ctx = getGestureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.exponentialRampToValueAtTime(230, now + 0.013);
    gain.gain.setValueAtTime(0.042, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.015);
  } catch {
    // ignore Web Audio edge errors
  }
}

/**
 * Architectural shutter / snap cue when locking spatial windows or dispatching a turn (17ms).
 */
export function playShutterSnap(): void {
  if (!isTactileSoundEnabled()) return;
  const ctx = getGestureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.018);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.019);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.02);
  } catch {
    // ignore Web Audio edge errors
  }
}

/**
 * Ultra-brief debounced rotary/slider tick (< 9ms, gain <= 0.026) so rapid scrubbing never buzzes.
 */
export function playDialTick(): void {
  if (!isTactileSoundEnabled()) return;
  const perfNow = typeof performance !== "undefined" ? performance.now() : Date.now();
  if (perfNow - lastTickAt < 38) return;
  lastTickAt = perfNow;
  const ctx = getGestureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(1120, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.008);
    gain.gain.setValueAtTime(0.024, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.009);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.01);
  } catch {
    // ignore Web Audio edge errors
  }
}

export function useTactileSound(): [boolean, () => void] {
  const [enabled, setEnabled] = useState<boolean>(isTactileSoundEnabled);

  useEffect(() => {
    const sync = () => setEnabled(isTactileSoundEnabled());
    window.addEventListener(SOUND_EVENT_NAME, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(SOUND_EVENT_NAME, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const toggle = useCallback(() => {
    setTactileSoundEnabled(!isTactileSoundEnabled());
  }, []);

  return [enabled, toggle];
}
