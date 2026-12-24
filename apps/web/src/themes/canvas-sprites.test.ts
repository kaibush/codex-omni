/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { AMBIENT_SCENE_CATALOG, EXTRA_AMBIENT_SCENE_IDS } from "./ambient-scenes-catalog";
import {
  AmbientPerformanceGovernor,
  computeAmbientRenderScale,
  createAnnularGearSprite,
  createBalanceWheelSprite,
  createGearSprite,
  createSkeletonClockLayers,
  createTourbillonCageSprite,
  createTourbillonDialSprite
} from "./canvas-sprites";
import {
  getLocalRenderMode,
  LOCAL_RENDER_MODE_STORAGE_KEY,
  resetLocalRenderModeForTests,
  setLocalRenderMode
} from "./local-render-mode";

afterEach(() => {
  localStorage.clear();
  resetLocalRenderModeForTests();
});

describe("ambient canvas performance helpers", () => {
  it("caps backing store resolution on high-DPI / 2K / 4K viewports to prevent fill-rate stalls", () => {
    // 1440x900 @ 2x DPR with 1.4M pixel budget -> stays crisp at ~1.0x
    const laptopScale = computeAmbientRenderScale(1440, 900, 2, 1, 1_400_000);
    expect(laptopScale).toBe(1);

    // 2560x1440 @ 2x DPR -> automatically downscales within pixel budget (~0.616)
    const monitor2kScale = computeAmbientRenderScale(2560, 1440, 2, 1.25, 1_400_000);
    expect(monitor2kScale).toBeLessThan(0.7);
    expect(monitor2kScale).toBeGreaterThan(0.5);
    expect(Math.round(2560 * monitor2kScale) * Math.round(1440 * monitor2kScale)).toBeLessThanOrEqual(
      1_420_000
    );

    // Never drops below 0.5x floor even on ultra-wide 8K screens
    const ultraScale = computeAmbientRenderScale(7680, 4320, 2, 1, 1_400_000);
    expect(ultraScale).toBe(0.5);
  });

  it("uses VSync-aligned 13.5ms normal cadence (never 35ms) and adapts cleanly under sustained lag", () => {
    const gov = new AmbientPerformanceGovernor();
    expect(gov.tier).toBe("normal");
    // 13.5ms hits every 60Hz VSync (16.67ms) and every 2nd 120Hz VSync (16.67ms) cleanly
    expect(gov.frameIntervalMs).toBeLessThan(16);
    expect(gov.pixelBudgetMultiplier).toBe(1);

    // Healthy 60fps frames stay in normal tier
    for (let i = 0; i < 40; i++) {
      expect(gov.recordFrame(16.7, 0.8)).toBe(false);
    }
    expect(gov.tier).toBe("normal");

    // Sustained slow frames (~30ms compositor turnaround) step down to clean 30fps reduced tier
    let degraded = false;
    for (let i = 0; i < 30; i++) {
      if (gov.recordFrame(30, 4)) degraded = true;
    }
    expect(degraded).toBe(true);
    expect(gov.tier).toBe("reduced");
    expect(gov.frameIntervalMs).toBe(29);
    expect(gov.pixelBudgetMultiplier).toBeLessThan(1);

    // Persistently sluggish software rendering (~42ms / ~24fps) escalates to eco tier
    let escalatedEco = false;
    for (let i = 0; i < 30; i++) {
      if (gov.recordFrame(42, 11)) escalatedEco = true;
    }
    expect(escalatedEco).toBe(true);
    expect(gov.tier).toBe("eco");
    expect(gov.frameIntervalMs).toBe(29);
    expect(gov.pixelBudgetMultiplier).toBeLessThan(0.5);

    // If CPU still stalls inside eco tier (>42ms), automatically backs off to clean 20fps
    let backedOff = false;
    for (let i = 0; i < 20; i++) {
      if (gov.recordFrame(55, 14)) backedOff = true;
    }
    expect(backedOff).toBe(true);
    expect(gov.frameIntervalMs).toBe(48);
    expect(gov.pixelBudgetMultiplier).toBeLessThanOrEqual(0.25);
  });

  it("starts immediately in eco tier when software GPU rendering (e.g. SwiftShader) is detected", () => {
    const gov = new AmbientPerformanceGovernor({ softwareRenderer: true });
    expect(gov.tier).toBe("eco");
    expect(gov.frameIntervalMs).toBe(29);
    expect(gov.pixelBudgetMultiplier).toBe(0.35);
  });

  it("ignores background tab sleep spikes (>250ms) so switching tabs never falsely degrades", () => {
    const gov = new AmbientPerformanceGovernor();
    for (let i = 0; i < 30; i++) {
      expect(gov.recordFrame(5000, 1)).toBe(false);
    }
    expect(gov.tier).toBe("normal");
  });

  it("persists local render mode strictly in browser localStorage without touching server sync", () => {
    expect(getLocalRenderMode()).toBe("auto");
    setLocalRenderMode("static");
    expect(getLocalRenderMode()).toBe("static");
    expect(localStorage.getItem(`${LOCAL_RENDER_MODE_STORAGE_KEY}::root`)).toBe("static");

    // Re-hydrates cleanly from localStorage on reload
    resetLocalRenderModeForTests();
    expect(getLocalRenderMode()).toBe("static");

    setLocalRenderMode("eco");
    expect(getLocalRenderMode()).toBe("eco");
    expect(localStorage.getItem(`${LOCAL_RENDER_MODE_STORAGE_KEY}::root`)).toBe("eco");
  });

  it("registers the 4 mechanical horology scenes and guards offscreen sprite builders safely in jsdom", () => {
    const mechanicalIds = [
      "skeleton-clock",
      "tourbillon-cage",
      "clockwork-gears",
      "piston-automaton"
    ];
    for (const id of mechanicalIds) {
      expect(EXTRA_AMBIENT_SCENE_IDS.has(id)).toBe(true);
      const entry = AMBIENT_SCENE_CATALOG.find((item) => item.id === id);
      expect(entry?.category).toBe("mechanical");
    }

    // In jsdom (no 2d context), all mechanical offscreen sprite builders fail gracefully with null
    expect(createGearSprite({ pitchRadius: 40, teeth: 24, isDark: true })).toBeNull();
    expect(
      createAnnularGearSprite({ innerPitchRadius: 80, teeth: 54, ringWidth: 12, isDark: true })
    ).toBeNull();
    expect(createBalanceWheelSprite(36, false)).toBeNull();
    expect(createTourbillonCageSprite(60, true)).toBeNull();
    expect(createTourbillonDialSprite(120, true)).toBeNull();
    expect(
      createSkeletonClockLayers(140, true, {
        l1: { x: -60, y: -24 },
        l2: { x: -75, y: 24 },
        r1: { x: 48, y: -12 },
        r2: { x: 80, y: 18 },
        r3: { x: 68, y: 46 },
        bal: { x: 42, y: 74 }
      })
    ).toBeNull();
  });
});
