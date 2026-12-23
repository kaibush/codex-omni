/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import {
  isTactileSoundEnabled,
  playDetentClick,
  playDialTick,
  playShutterSnap,
  setTactileSoundEnabled
} from "./tactile-audio";

describe("tactile-audio", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("defaults to muted and persists explicit user opt-in", () => {
    expect(isTactileSoundEnabled()).toBe(false);

    setTactileSoundEnabled(true);
    expect(isTactileSoundEnabled()).toBe(true);
    expect(window.localStorage.getItem("codex-omni:tactile-sound")).toBe("1");

    setTactileSoundEnabled(false);
    expect(isTactileSoundEnabled()).toBe(false);
    expect(window.localStorage.getItem("codex-omni:tactile-sound")).toBeNull();
  });

  it("safely degrades when Web Audio API is unavailable", () => {
    setTactileSoundEnabled(true);
    expect(() => {
      playDetentClick();
      playShutterSnap();
      playDialTick();
    }).not.toThrow();
  });
});
